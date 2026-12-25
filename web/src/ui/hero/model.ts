import * as THREE from 'three'
import { createGarnishes } from './cup-garnish'
import { makeGlass, makeLabel } from './cup-glass'
import { drinkUniforms, teaLayers } from './cup-material'
import { makeIce } from './cup-ice'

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
  wave: number
  drift: number
  orbit: number
  reveal: number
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
    for (const prop of Object.values(object.material))
      if (prop instanceof THREE.Texture) resources.add(prop)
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
  const uniforms = drinkUniforms()
  let disposed = false

  function dispose() {
    if (disposed) return
    disposed = true
    release(scene)
    uniforms.grain.value.dispose()
    renderer.dispose()
  }

  try {
    renderer.debug.onShaderError = () => {
      throw new Error('Perangkat tidak dapat menggambar gelas.')
    }
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1
    const camera = new THREE.OrthographicCamera(-3, 3, 2.5, -2.5, 0.1, 30)
    camera.position.set(0, 1.29, 8)
    camera.lookAt(0, 0.17, 0)
    const sun = new THREE.DirectionalLight(0xfff1d4, 2.4)
    sun.position.set(-3, 5, 6)
    const edge = new THREE.DirectionalLight(0xf0e6ff, 2.3)
    edge.position.set(4, 2, -2)
    const cup = new THREE.Group()
    scene.add(new THREE.HemisphereLight(0xfff8ed, 0x806272, 1.55), sun, edge, cup)
    const liquid = new THREE.Group()
    cup.add(liquid)
    teaLayers(liquid, uniforms)
    makeIce(liquid, uniforms)
    makeGlass(cup, uniforms)
    const print = makeLabel(cup)
    const garnish = createGarnishes(scene, cup)
    const vertical = new THREE.Vector3()
    const inverse = new THREE.Quaternion()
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
      camera.top = Math.max(2.63, (2.08 * height) / w)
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
      uniforms.brew.value.lerpColors(from, to, frame.mix).convertLinearToSRGB()
      print(frame.name, frame.shop)
      garnish(frame.slug, frame.reveal, frame.lift, frame.orbit)
      // Putar model pada sumbu lokal gelas, lalu beri kemiringan seluruh gelas.
      cup.rotation.set(frame.x, frame.y, frame.z, 'ZXY')
      cup.position.y = frame.lift
      // Konversi arah gravitasi dunia ke koordinat cairan agar permukaan
      // tetap mendatar ketika gelas miring. Tambahkan gelombang inersia.
      liquid.rotation.y = frame.drift
      inverse.copy(cup.quaternion).multiply(liquid.quaternion).invert()
      vertical.set(-frame.wave, 1, 0).applyQuaternion(inverse)
      uniforms.slope.value.set(-vertical.x / vertical.y, -vertical.z / vertical.y)
      uniforms.ripple.value = frame.wave * 0.4
      renderer.render(scene, camera)
      if (canvas.hidden) canvas.hidden = false
    }
    return { resize, draw, dispose }
  } catch (error) {
    dispose()
    throw error
  }
}
