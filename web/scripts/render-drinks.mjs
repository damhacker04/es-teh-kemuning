import { readFile, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { build } from 'vite'

// Hanya dijalankan ketika model berubah. Build aplikasi tidak memerlukan GPU.
const menu = {
  original: 'Original',
  hijau: 'Hijau',
  'original-kampul': 'Original Kampul',
  'hijau-kampul': 'Hijau Kampul',
  leci: 'Leci',
  apel: 'Apel',
  jasmine: 'Jasmine',
  blackcurrant: 'Blackcurrant',
}
const [bundle] = await build({
  configFile: false,
  logLevel: 'error',
  build: {
    lib: { entry: 'scripts/drink-renderer.ts', name: 'teaPreview', formats: ['iife'] },
    write: false,
  },
})
const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL || 'chrome',
  args: ['--use-gl=angle', '--use-angle=swiftshader'],
})
try {
  const page = await browser.newPage()
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text())
  })
  const font = await readFile('public/fonts/inter.woff2', 'base64')
  await page.setContent(
    '<style>@font-face{font-family:Inter;src:url(data:font/woff2;base64,' +
      font +
      ') format("woff2")}</style><canvas></canvas>',
  )
  await page.addScriptTag({ content: bundle.output[0].code })
  const results = await page.evaluate(async (menu) => {
    await document.fonts.load('600 23px Inter')
    const { model, colors, pose } = window.teaPreview
    const canvas = document.querySelector('canvas')
    const preview = await model(canvas)
    preview.resize(640, 800)
    const images = []
    for (const [slug, label] of Object.entries(menu)) {
      const tint = colors(slug).tea
      preview.draw({
        slug,
        name: 'Es Teh ' + label,
        shop: 'Dapoer Ibu17',
        fromColor: tint,
        toColor: tint,
        mix: 1,
        ...pose(0, 0, false),
      })
      const url = canvas.toDataURL('image/webp', 0.88)
      if (!url.startsWith('data:image/webp;base64,')) throw new Error('WebP tidak tersedia')
      images.push([slug, url.split(',')[1]])
    }
    preview.dispose()
    return images
  }, menu)
  for (const [slug, data] of results) {
    const file = Buffer.from(data, 'base64')
    await writeFile('public/brand/tea-' + slug + '.webp', file)
    console.log(slug, file.length)
  }
} finally {
  await browser.close()
}
