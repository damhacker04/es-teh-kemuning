import type { CupFrame, CupRenderer } from './model'

// Seluruh sumber daya GPU tinggal di sini. Foto, pemilih rasa dan tautan
// pesanan tetap tersedia jika modul, shader atau konteks WebGL gagal.
export function cupSurface(
  canvas: HTMLCanvasElement,
  art: HTMLElement,
  ready: () => void,
  unavailable: () => void,
) {
  let renderer: CupRenderer | undefined
  let pending = false
  let supported = !!window.WebGL2RenderingContext
  let revision = 0

  function release() {
    revision++
    canvas.hidden = true
    pending = false
    renderer?.dispose()
    renderer = undefined
  }
  function fallback() {
    supported = false
    release()
    unavailable()
  }
  function resize() {
    try {
      renderer?.resize(art.clientWidth, art.clientHeight)
    } catch {
      fallback()
    }
  }
  async function prepare() {
    pending = true
    const generation = revision
    try {
      const { model } = await import('./model')
      if (generation !== revision) return
      const scene = await model(canvas)
      if (generation !== revision) {
        scene.dispose()
        return
      }
      renderer = scene
      pending = false
      resize()
      ready()
    } catch {
      if (generation === revision) fallback()
    }
  }
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    fallback()
  })
  canvas.addEventListener('webglcontextrestored', () => {
    supported = true
    ready()
  })
  return {
    prepare() {
      if (supported && !pending && !renderer) void prepare()
    },
    resize,
    release,
    hide: () => {
      canvas.hidden = true
    },
    draw(frame: CupFrame) {
      if (!renderer) return false
      try {
        renderer.draw(frame)
        return true
      } catch {
        fallback()
        return false
      }
    },
  }
}
