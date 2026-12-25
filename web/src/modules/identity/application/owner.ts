export interface Owner {
  id: string
  displayName: string
  role: 'owner'
}

export interface OwnerSession {
  fingerprint: string
  issuedAt: number
  expiresAt: number
  authenticatedAt?: number
}

export interface OwnerDirectory {
  activeOwner(subject: string, session: OwnerSession): Promise<Owner | 'revoked' | null>
  revoke(ownerId: string, session: OwnerSession): Promise<void>
}

export interface IdentityProvider {
  verify(
    request: Request,
  ): Promise<(Omit<OwnerSession, 'fingerprint'> & { subject: string; sessionKey: string }) | null>
}

export async function authenticateOwner(
  request: Request,
  identity: IdentityProvider,
  directory: OwnerDirectory,
  fingerprint: (value: string) => Promise<string>,
) {
  const proof = await identity.verify(request)
  if (!proof) return { kind: 'unauthenticated' } as const
  const { subject, sessionKey, issuedAt, expiresAt, authenticatedAt } = proof
  if (
    !subject ||
    !sessionKey ||
    !issuedAt ||
    !expiresAt ||
    expiresAt <= Date.now() / 1000 ||
    issuedAt >= expiresAt
  )
    return { kind: 'unauthenticated' } as const

  const session = {
    issuedAt,
    expiresAt,
    authenticatedAt,
    fingerprint: await fingerprint(sessionKey),
  }
  const owner = await directory.activeOwner(subject, session)
  if (owner === 'revoked') return { kind: 'unauthenticated' } as const
  if (!owner || owner.role !== 'owner') return { kind: 'forbidden' } as const
  return { kind: 'authorized', owner, session } as const
}
