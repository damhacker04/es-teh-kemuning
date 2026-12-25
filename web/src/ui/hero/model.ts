import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { gsap } from 'gsap'

// Render only when the cup, viewport or selected drink changes.
export async function model(canvas: HTMLCanvasElement, reduce: MediaQueryList) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  const camera = new THREE.OrthographicCamera(-3, 3, 2.5, -2.5, 0.1, 30)
  camera.position.set(0, 1.6, 8)
  camera.lookAt(0, 0, 0)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.35
  const scene = new THREE.Scene()
  const sun = new THREE.DirectionalLight(0xfff1d4, 4)
  sun.position.set(-4, 5, 4)
  const edge = new THREE.DirectionalLight(0xf0e6ff, 3)
  edge.position.set(4, 2, -2)
  scene.add(new THREE.HemisphereLight(0xfff8ed, 0x806272, 3), sun, edge)
  const cup = new THREE.Group()
  cup.rotation.z = -0.13
  scene.add(cup)
  const tea = new THREE.MeshPhysicalMaterial({
    color: 0xa9631f,
    roughness: 0.18,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
  })
  const glass = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.16,
    roughness: 0.12,
    depthWrite: false,
  })
  const liquid = new THREE.Mesh(new THREE.CylinderGeometry(1.196, 0.88, 3.42, 64), tea)
  liquid.position.y = -0.09
  cup.add(liquid, new THREE.Mesh(new THREE.CylinderGeometry(1.26, 0.89, 3.84, 64, 1, true), glass))
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(1.26, 0.03, 10, 80),
    new THREE.MeshStandardMaterial({
      color: 0xf8ead2,
      roughness: 0.15,
      transparent: true,
      opacity: 0.75,
    }),
  )
  rim.position.y = 1.92
  rim.rotation.x = Math.PI / 2
  cup.add(rim)
  const base = new THREE.Mesh(
    new THREE.TorusGeometry(0.89, 0.026, 8, 64),
    new THREE.MeshStandardMaterial({ color: 0xd8b68d, roughness: 0.2 }),
  )
  base.position.y = -1.92
  base.rotation.x = Math.PI / 2
  cup.add(base)
  const ice = new RoundedBoxGeometry(0.61, 0.56, 0.48, 2, 0.07)
  const frost = new THREE.MeshPhysicalMaterial({
    color: 0xfff2d7,
    transparent: true,
    opacity: 0.8,
    roughness: 0.12,
    clearcoat: 1,
  })
  const cubes = [
    [-0.56, 1.65, 0.19],
    [0.21, 1.7, 0.5],
    [0.57, 1.56, -0.27],
    [-0.14, 1.67, -0.48],
    [-0.54, 0.86, 0.88],
    [0.47, 0.6, 0.96],
  ] as const
  cubes.forEach(([x, y, z], i) => {
    const cube = new THREE.Mesh(ice, frost)
    cube.position.set(x, y, z)
    cube.rotation.set(i * 0.35, 0.3 + i * 0.65, i * 0.6)
    cup.add(cube)
  })
  const condensation = new THREE.MeshStandardMaterial({
    color: 0xfff9ed,
    transparent: true,
    opacity: 0.3,
    roughness: 0.05,
  })
  const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), condensation, 35)
  const point = new THREE.Object3D()
  for (let i = 0; i < drops.count; i++) {
    const y = -1.62 + (((i * 37) % 100) / 100) * 3.12
    const angle = -1.2 + (((i * 61) % 100) / 100) * 2.4
    const radius = 0.89 + ((y + 1.92) / 3.84) * 0.37
    const size = 0.02 + (i % 3) * 0.007
    point.position.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius)
    point.scale.set(size, 1.5 * size, size)
    point.updateMatrix()
    drops.setMatrixAt(i, point.matrix)
  }
  cup.add(drops)
  const label = document.createElement('canvas')
  label.width = 512
  label.height = 256
  const ctx = label.getContext('2d')!
  const map = new THREE.CanvasTexture(label)
  function print(name: string, shop: string) {
    ctx.clearRect(0, 0, label.width, label.height)
    ctx.fillStyle = '#fff8df'
    ctx.textAlign = 'center'
    ctx.font = '900 69px Fraunces,Georgia,serif'
    ctx.fillText('es teh', 256, 110)
    ctx.font = '600 19px Inter,Arial,sans-serif'
    ctx.fillText(shop.toLocaleUpperCase('id'), 256, 157, 400)
    ctx.font = '500 22px Inter,Arial,sans-serif'
    ctx.fillText(name.replace(/^Es Teh /i, ''), 256, 198, 410)
    map.needsUpdate = true
  }
  map.colorSpace = THREE.SRGBColorSpace
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(1.17, 1.012, 1.72, 64, 1, true, -0.86, 1.72),
    new THREE.MeshBasicMaterial({ map, transparent: true }),
  )
  band.position.y = -0.48
  cup.add(band)
  const colors: Record<string, number> = {
    original: 0xa9631f,
    'original-kampul': 0xbe792b,
    hijau: 0x6f853e,
    'hijau-kampul': 0x819438,
    leci: 0xc37551,
    apel: 0xb96838,
    jasmine: 0xd99732,
    blackcurrant: 0x783448,
  }
  // Biarkan ilustrasi SVG tetap terlihat selama GPU menyusun shader.
  await renderer.compileAsync(scene, camera)
  let visible = true
  const draw = () => {
    if (visible && !document.hidden) renderer.render(scene, camera)
  }
  const finish = () => {
    gsap.killTweensOf(cup.rotation)
    cup.rotation.y = 0
    draw()
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    camera.top = Math.max(2.82, (1.72 * h) / w)
    camera.bottom = -camera.top
    camera.right = (camera.top * w) / h
    camera.left = -camera.right
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
    draw()
  }
  new ResizeObserver(resize).observe(canvas)
  new IntersectionObserver(([entry]) => {
    visible = Boolean(entry?.isIntersecting)
    finish()
  }).observe(canvas)
  document.addEventListener('visibilitychange', finish)
  reduce.addEventListener('change', finish)
  canvas.addEventListener('webglcontextlost', () => {
    visible = false
    canvas.hidden = true
    finish()
  })
  return (slug: string, name: string, shop: string, direction: number) => {
    if (renderer.getContext().isContextLost()) return
    print(name, shop)
    tea.color.setHex(Object.hasOwn(colors, slug) ? colors[slug]! : 0xab5613)
    canvas.hidden = false
    resize()
    if (direction && visible && !document.hidden) {
      gsap.fromTo(
        cup.rotation,
        { y: 0 },
        {
          y: direction * Math.PI * 2,
          duration: 1.4,
          ease: 'power2.inOut',
          overwrite: true,
          onUpdate: draw,
        },
      )
    } else finish()
  }
}
