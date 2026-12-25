import { expect, test } from '@playwright/test'

test.use({
  reducedMotion: 'no-preference',
  launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader'] },
})

test('pergantian cepat langsung memperbarui semua tautan dan jeda menghentikan putaran', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'WebGL2RenderingContext', { value: undefined })
  })
  await page.goto('/')
  const art = page.locator('#art')
  await expect(art).toHaveAttribute('data-motion', 'active')
  await expect(art).toHaveAttribute('data-flavor', 'original')
  // Baca keadaan dalam satu tugas agar hasilnya tidak bergantung pada kecepatan mesin CI.
  const snapshot = await art.evaluate((node) => {
    const click = (id: string) => document.getElementById(id)!.click()
    const angle = () => document.querySelector('#scenery')!.getAttribute('transform')
    click('prev')
    const backward = angle()
    click('next')
    click('next')
    const state = {
      backward,
      forward: angle(),
      phase: node.dataset.transition,
      retiring: node.querySelectorAll('.former').length,
      captions: document.querySelectorAll('.former-label[aria-hidden=true]').length,
      selected: document.querySelectorAll('#dots [aria-pressed=true]').length,
      links: Array.from(
        document.querySelectorAll<HTMLAnchorElement>('#order,[data-order]'),
        (link) => link.search,
      ),
    }
    click('motion')
    return state
  })
  expect(snapshot.backward).toMatch(/^rotate\(-/)
  expect(snapshot.forward).toMatch(/^rotate\(\d/)
  expect(snapshot).toMatchObject({ phase: 'running', retiring: 1, captions: 1, selected: 1 })
  expect(snapshot.links.length).toBeGreaterThan(1)
  expect(new Set(snapshot.links)).toEqual(new Set(['?rasa=hijau']))
  await expect(art).toHaveAttribute('data-motion', 'still')
  await expect(art).toHaveAttribute('data-transition', 'idle')
  await expect(page.locator('.former, .former-label, #scenery[transform]')).toHaveCount(0)
  await expect(page.locator('#flavorName')).toHaveText('Es Teh Hijau')
  await page.locator('#prev').press('ArrowLeft')
  await expect(page.locator('#order')).toHaveAttribute('href', '/pesan?rasa=original')
  await expect(art).toHaveAttribute('data-transition', 'idle')
  await page.locator('#motion').click()
  await expect(art).toHaveAttribute('data-motion', 'active')
  await page.locator('.moments').scrollIntoViewIfNeeded()
  await expect(art).toHaveAttribute('data-motion', 'still')
  await art.scrollIntoViewIfNeeded()
  await expect(art).toHaveAttribute('data-motion', 'active')
})

test('mode minim gerak menghindari modul berat dan kegagalan WebGL tetap menyediakan menu', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const modules: string[] = []
  page.on('request', (request) => {
    if (/\/_astro\/(model|three-core|motion)\..*\.js$/.test(request.url()))
      modules.push(request.url())
  })
  await page.addInitScript(() => {
    const canvas = HTMLCanvasElement.prototype
    canvas.getContext = new Proxy(canvas.getContext, {
      apply(target, element, args) {
        if (args[0] === 'webgl2') {
          element.dataset.blocked = 'true'
          return null
        }
        return Reflect.apply(target, element, args)
      },
    })
  })
  await page.goto('/')
  const model = page.locator('#model')
  const art = page.locator('#art')
  await expect(art).toHaveAttribute('data-motion', 'still')
  await expect(page.locator('#motion')).toBeDisabled()
  await page.locator('#next').click()
  await expect(page.locator('#tea')).toHaveAttribute('src', '/brand/hijau.svg')
  await expect(art).toHaveAttribute('data-transition', 'idle')
  expect(modules).toEqual([])
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(model).toHaveAttribute('data-blocked', 'true')
  await expect(model).toBeHidden()
  await expect(page.locator('#tea')).toBeVisible()
  await page.locator('#prev').click()
  await expect(art).toHaveAttribute('data-transition', 'idle')
  await expect(page.locator('#order')).toHaveAttribute('href', '/pesan?rasa=original')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(art).toHaveAttribute('data-motion', 'still')
  await expect(page.locator('#tea')).toBeVisible()
})

test('hemat data melewati Three.js dan GSAP, termasuk setelah menggulir ke ilustrasi', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
  })
  const optional: string[] = []
  page.on('request', (request) => {
    if (/\/_astro\/(model|three-core|motion)\..*\.js$/.test(request.url()))
      optional.push(request.url())
  })
  await page.goto('/')
  await expect(page.locator('#art')).toHaveAttribute('data-motion', 'active')
  await page.locator('#next').click()
  await expect(page.locator('#order')).toHaveAttribute('href', '/pesan?rasa=hijau')
  await page.locator('.moments').scrollIntoViewIfNeeded()
  await expect(page.locator('#art')).toHaveAttribute('data-motion', 'still')
  await page.locator('.moments [data-order]').click()
  await expect(page.locator('#flavor')).toHaveValue('hijau')
  expect(optional).toEqual([])
})

test('modul 3D yang gagal diunduh tidak menghalangi pesanan', async ({ page }) => {
  const failure = page.waitForEvent('requestfailed', (request) =>
    /\/_astro\/model\..*\.js$/.test(request.url()),
  )
  await page.route('**/_astro/model.*.js', (route) => route.abort())
  await page.goto('/')
  await failure
  await expect(page.locator('#tea')).toBeVisible()
  await page.locator('#prev').click()
  await page.locator('#order').click()
  await expect(page.locator('#flavor')).toHaveValue('blackcurrant')
})

test.describe('rasterisasi WebGL 2 dengan SwiftShader', () => {
  test.use({ deviceScaleFactor: 3 })
  test('setiap rasa dapat digambar tanpa memuat gambar pengganti di balik model', async ({
    page,
  }) => {
    const posters = new Set<string>()
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname
      if (path.startsWith('/brand/tea-')) posters.add(path)
    })
    await page.goto('/')
    const model = page.locator('#model')
    await expect(model).toBeVisible({ timeout: 12000 })
    await page.locator('#motion').click()
    // Pilih rasa kedua agar tombol pertama juga menghasilkan frame baru.
    await page.locator('#next').click()
    const rendered = await model.evaluate((canvas: HTMLCanvasElement) => {
      const gl = canvas.getContext('webgl2')!
      const center = new Uint8Array(4)
      return Array.from(document.querySelectorAll<HTMLButtonElement>('#dots button'), (button) => {
        button.click()
        gl.readPixels(
          Math.floor(canvas.width / 2),
          Math.floor(canvas.height / 2),
          1,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          center,
        )
        return !canvas.hidden && gl.getError() === gl.NO_ERROR && center[3] === 255
      })
    })
    expect(rendered).toEqual(Array(8).fill(true))
    expect([...posters]).toEqual(['/brand/tea-original.webp'])
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(page.locator('#tea')).toHaveAttribute('srcset', '/brand/tea-blackcurrant.webp')
    await expect(page.locator('#tea')).toBeVisible()
  })
  test('model 3D pulih sesudah konteks hilang dan mengikuti rasa serta preferensi terbaru', async ({
    page,
  }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto('/')
    const model = page.locator('#model')
    const tea = page.locator('#tea')
    await expect(model).toBeVisible({ timeout: 12_000 })
    await expect(tea).toBeHidden()
    const pixels = await model.evaluate((canvas: HTMLCanvasElement) => {
      const gl = canvas.getContext('webgl2')!
      const loss = gl.getExtension('WEBGL_lose_context')!
      const count = gl.drawingBufferWidth * gl.drawingBufferHeight
      canvas.addEventListener('test-restore', () => loss.restoreContext(), { once: true })
      loss.loseContext()
      return count
    })
    expect(pixels).toBeGreaterThan(0)
    expect(pixels).toBeLessThanOrEqual(1_200_000)
    await expect(model).toBeHidden()
    await expect(tea).toBeVisible()
    await page.locator('#prev').click()
    await expect(page.locator('#order')).toHaveAttribute('href', '/pesan?rasa=blackcurrant')
    await model.dispatchEvent('test-restore')
    await expect(model).toBeVisible({ timeout: 12_000 })
    await expect(page.locator('#art')).toHaveAttribute('data-transition', 'idle')
    await expect(page.locator('#art')).toHaveAttribute('data-flavor', 'blackcurrant')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(model).toBeHidden()
    await expect(tea).toBeVisible()
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect(model).toBeVisible({ timeout: 12_000 })
    await page.setViewportSize({ width: 320, height: 650 })
    await expect.poll(() => model.evaluate((canvas: HTMLCanvasElement) => canvas.width)).toBe(640)
    await expect(model).toBeVisible()
    expect(errors).toEqual([])
  })
})
