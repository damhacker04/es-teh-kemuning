import type { ContentReader, PublicContent } from '../application/storefront'
import type { SettingsEditor, PromotionEditor, StoreSettings } from '../application/manage'
import {
  settingsInput,
  policiesInput,
  faqList,
  type Policies,
  type PromotionInput,
  type Promotion,
} from '../../../contracts/management'
import { MutationError } from '../../../shared/errors'
import { commitChange } from '../../catalog/adapters/management-batch'

interface StoreRow {
  name: string
  contact: string
  contentJson: string
  policiesJson: string
  settingsVersion: number
  catalogVersion: number
  policyVersion: number
}

function parseStore(row: StoreRow) {
  const info = JSON.parse(row.contentJson)
  const settings = settingsInput.parse({
    version: row.settingsVersion,
    name: row.name,
    whatsappNumber: row.contact || null,
    opensAt: info.opensAt,
    closesAt: info.closesAt,
    orderCutoff: info.orderCutoff,
    location: info.location,
  })
  const faq = faqList.parse(info.faq ?? [])
  return { settings, faq }
}

export class D1Content implements ContentReader, SettingsEditor, PromotionEditor {
  constructor(private readonly db: D1Database) {}

  private storeQuery() {
    return this.db.prepare(`
      SELECT name,whatsapp_number AS contact,content_json AS contentJson,policies_json AS policiesJson,
        settings_version AS settingsVersion,policy_version AS policyVersion,catalog_version AS catalogVersion
      FROM site_settings WHERE id='public'
    `)
  }

  private async store() {
    const row = await this.storeQuery().first<StoreRow>()
    if (!row) throw new Error('Pengaturan toko belum tersedia')
    return row
  }

  async published(): Promise<PublicContent> {
    type PublicPromo = PublicContent['promotions'][number]
    const [settings, promotions] = await this.db.batch<StoreRow | PublicPromo>([
      this.storeQuery(),
      this.db.prepare(`
        SELECT p.title,p.description,m.id AS photoId FROM promotions p
        LEFT JOIN media m ON m.id=p.photo_id AND m.archived_at IS NULL
        WHERE p.archived_at IS NULL AND p.published_at<=unixepoch()
          AND p.starts_at<=unixepoch() AND p.ends_at>unixepoch()
        ORDER BY p.starts_at DESC,p.id LIMIT 8
      `),
    ])
    const row = settings?.results[0]
    if (!row || !('contentJson' in row) || !promotions)
      throw new Error('Pengaturan toko belum tersedia')
    const { settings: fields, faq } = parseStore(row)
    return {
      catalogVersion: row.catalogVersion,
      policyVersion: row.policyVersion,
      name: fields.name,
      whatsappNumber: fields.whatsappNumber,
      location: fields.location,
      opensAt: fields.opensAt,
      closesAt: fields.closesAt,
      orderCutoff: fields.orderCutoff,
      faq,
      promotions: promotions.results as PublicPromo[],
    }
  }

  async settings() {
    return parseStore(await this.store()).settings
  }

  async policies(): Promise<Policies> {
    const row = await this.store()
    return policiesInput.parse({
      version: row.policyVersion,
      policies: JSON.parse(row.policiesJson),
      faq: parseStore(row).faq,
    })
  }

  async saveSettings(actorId: string, value: StoreSettings, changing: boolean) {
    const statement = this.db
      .prepare(
        `
      UPDATE site_settings SET name=?,whatsapp_number=?,settings_version=settings_version+1,
        content_json=json_set(content_json,'$.opensAt',?,'$.closesAt',?,'$.orderCutoff',?,'$.location',?)
      WHERE id='public' AND settings_version=?
    `,
      )
      .bind(
        value.name,
        value.whatsappNumber ?? '',
        value.opensAt,
        value.closesAt,
        value.orderCutoff,
        value.location,
        value.version,
      )
    return commitChange(
      this.db,
      {
        actorId,
        action: changing ? 'changeContact' : 'update',
        entity: 'settings',
        id: 'public',
        version: value.version + 1,
        refreshCatalog: true,
      },
      statement,
    )
  }

  savePolicies(actorId: string, value: Policies) {
    const statement = this.db
      .prepare(
        `
      UPDATE site_settings SET policies_json=?,policy_version=policy_version+1,
        content_json=json_set(content_json,'$.faq',json(?))
      WHERE id='public' AND policy_version=?
    `,
      )
      .bind(JSON.stringify(value.policies), JSON.stringify(value.faq), value.version)
    return commitChange(
      this.db,
      {
        actorId,
        action: 'update',
        entity: 'policies',
        id: 'public',
        version: value.version + 1,
        refreshCatalog: false,
      },
      statement,
    )
  }

  async promotions(id?: string): Promise<Promotion[]> {
    const { results } = await this.db
      .prepare(
        `
      SELECT id,title,description,starts_at AS startsAt,ends_at AS endsAt,photo_id AS photoId,
        published_at IS NOT NULL AS published,version
      FROM promotions WHERE archived_at IS NULL AND (?1 IS NULL OR id=?1)
      ORDER BY starts_at DESC,id
    `,
      )
      .bind(id ?? null)
      .all<Omit<Promotion, 'published'> & { published: number }>()
    return results.map((row) => ({ ...row, published: !!row.published }))
  }

  async promotion(id: string) {
    const [promotion] = await this.promotions(id)
    if (!promotion) throw new MutationError(404, 'Promo tidak ditemukan.')
    return promotion
  }

  savePromotion(actorId: string, value: PromotionInput, previous?: Promotion) {
    const id = previous?.id ?? crypto.randomUUID()
    const version = previous?.version ?? 0
    const args = [
      value.title,
      value.description,
      value.startsAt,
      value.endsAt,
      value.photoId,
      Number(value.published),
      id,
    ]
    const statement = previous
      ? this.db
          .prepare(
            `
        UPDATE promotions SET title=?,description=?,starts_at=?,ends_at=?,photo_id=?,
          published_at=CASE WHEN ? THEN coalesce(published_at,unixepoch()) END,version=version+1
        WHERE id=? AND version=? AND archived_at IS NULL
      `,
          )
          .bind(...args, version)
      : this.db
          .prepare(
            `
        INSERT INTO promotions(title,description,starts_at,ends_at,photo_id,published_at,id)
        VALUES(?,?,?,?,?,CASE WHEN ? THEN unixepoch() END,?)
      `,
          )
          .bind(...args)
    return commitChange(
      this.db,
      {
        actorId,
        entity: 'promotion',
        action: previous ? 'update' : 'create',
        id,
        version: version + 1,
        refreshCatalog: value.published || !!previous?.published,
      },
      statement,
    )
  }

  archivePromotion(actorId: string, previous: Promotion) {
    const { id, version, published } = previous
    const statement = this.db
      .prepare(
        `
      UPDATE promotions SET archived_at=unixepoch(),photo_id=NULL,version=version+1
      WHERE id=? AND version=? AND archived_at IS NULL
    `,
      )
      .bind(id, version)
    return commitChange(
      this.db,
      {
        actorId,
        entity: 'promotion',
        action: 'archive',
        id,
        version: version + 1,
        refreshCatalog: published,
      },
      statement,
    )
  }
}
