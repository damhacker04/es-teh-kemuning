import * as THREE from 'three'
import { createGarnishes } from './cup-garnish'
import { makeDrink, makeLabel } from './cup-glass'

export interface CupFrame {
  slug: string
  name: string
  shop: string
  fromColor: string
  toColor: string
  mix: number
  x: number
  y: number
  z: number
  lift: number
}

export interface CupRenderer {
  resize(width: number, height: number): void
  draw(frame: CupFrame): void
  dispose(): void
}

// Geometri es dan material buah dipakai bersama oleh beberapa mesh.
function release(scene: THREE.Scene) {
  const resources = new Set<{ dispose(): void }>()
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    if (object instanceof THREE.InstancedMesh) resources.add(object)
    resources.add(object.geometry)
    resources.add(object.material)
    if (object.material.map) resources.add(object.material.map)
  })
  for (const resource of resources) resource.dispose()
  scene.clear()
}

export async function model(canvas: HTMLCanvasElement): Promise<CupRenderer> {
  const context = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  })
  if (!context || context.isContextLost()) throw new Error('WebGL 2 tidak tersedia.')
  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true })
  const scene = new THREE.Scene()
  let disposed = false

  function dispose() {
    if (disposed) return
    disposed = true
    release(scene)
    renderer.dispose()
  }

  try {
    renderer.debug.onShaderError = () => {
      throw new Error('Perangkat tidak dapat menggambar gelas.')
    }
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.22
    const camera = new THREE.OrthographicCamera(-3, 3, 2.5, -2.5, 0.1, 30)
    camera.position.set(0, 1.6, 8)
    camera.lookAt(0, 0, 0)
    const sun = new THREE.DirectionalLight(0xfff1d4, 4)
    sun.position.set(-3, 5, 6)
    const edge = new THREE.DirectionalLight(0xf0e6ff, 3)
    edge.position.set(4, 2, -2)
    const cup = new THREE.Group()
    scene.add(new THREE.HemisphereLight(0xfff8ed, 0x806272, 3), sun, edge, cup)
    const tea = makeDrink(cup)
    const print = makeLabel(cup)
    const garnish = createGarnishes(cup)
    const from = new THREE.Color()
    const to = new THREE.Color()
    let startColor = ''
    let endColor = ''
    let sized = false
    // Biarkan gambar cadangan tetap terlihat selama GPU menyusun shader.
    const compiled = context.getExtension('KHR_parallel_shader_compile')
      ? renderer.compileAsync(scene, camera)
      : renderer.compile(scene, camera)
    await Promise.all([compiled, document.fonts.ready])
    if (context.isContextLost()) throw new Error('Pratinjau 3D terhenti.')

    function resize(width: number, height: number) {
      if (disposed || width <= 0 || height <= 0) return
      const w = Math.min(width, 860) // Lebar maksimum #model di hero.css
      const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(1_200_000 / (w * height)))
      camera.top = Math.max(2.82, (1.99 * height) / w)
      camera.bottom = -camera.top
      camera.right = (camera.top * w) / height
      camera.left = -camera.right
      camera.updateProjectionMatrix()
      if (
        !sized ||
        canvas.width !== Math.floor(w * ratio) ||
        canvas.height !== Math.floor(height * ratio)
      )
        renderer.setDrawingBufferSize(w, height, ratio)
      sized = true
    }

    function draw(frame: CupFrame) {
      if (disposed || !sized || context?.isContextLost()) return
      if (startColor !== frame.fromColor || endColor !== frame.toColor) {
        startColor = frame.fromColor
        endColor = frame.toColor
        from.set(startColor)
        to.set(endColor)
      }
      tea.lerpColors(from, to, frame.mix)
      print(frame.name, frame.shop)
      garnish(frame.slug)
      // Putar model pada sumbu lokal gelas, lalu beri kemiringan seluruh gelas.
      cup.rotation.set(frame.x, frame.y, frame.z, 'ZXY')
      cup.position.y = frame.lift
      renderer.render(scene, camera)
      if (canvas.hidden) canvas.hidden = false
    }
    return { resize, draw, dispose }
  } catch (error) {
    dispose()
    throw error
  }
}
