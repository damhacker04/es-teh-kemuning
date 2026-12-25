import * as THREE from 'three'
import { gsap } from 'gsap'

// Render only when the cup, viewport or selected drink changes.
export function model(canvas: HTMLCanvasElement, reduce: MediaQueryList) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  const camera = new THREE.OrthographicCamera(-3, 3, 2.5, -2.5, 0.1, 30)
  camera.position.set(0, 2.3, 9)
  camera.lookAt(0, 0, 0)
  const scene = new THREE.Scene()
  const sun = new THREE.DirectionalLight(0xfff6dd, 2.1)
  sun.position.set(-4, 5, 4)
  scene.add(new THREE.HemisphereLight(0xfff9ec, 0xf1ad97, 1.9), sun)
  const cup = new THREE.Group()
  cup.rotation.z = -0.13
  scene.add(cup)
  const tea = new THREE.MeshStandardMaterial({ color: 0xa65817, roughness: 0.3 })
  const glass = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.22,
    roughness: 0.12,
    depthWrite: false,
  })
  const liquid = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 0.86, 3.5, 64), tea)
  liquid.position.y = -0.09
  cup.add(liquid, new THREE.Mesh(new THREE.CylinderGeometry(1.26, 0.89, 3.84, 64, 1, true), glass))
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.26, 0.037, 8, 64), glass)
  rim.position.y = 1.92
  rim.rotation.x = Math.PI / 2
  cup.add(rim)
  const ice = new THREE.BoxGeometry(0.55, 0.4, 0.55)
  const frost = new THREE.MeshStandardMaterial({
    color: 0xfffcdf,
    transparent: true,
    opacity: 0.78,
  })
  for (let i = 0; i < 5; i++) {
    const cube = new THREE.Mesh(ice, frost)
    cube.position.set(Math.sin(i * 1.26) * 0.67, 1.7, Math.cos(i * 1.26) * 0.67)
    cube.rotation.set(0.12 * i, i * 0.81, 0.08 * i)
    cup.add(cube)
  }
  const label = document.createElement('canvas')
  label.width = 512
  label.height = 256
  const ctx = label.getContext('2d')!
  ctx.fillStyle = '#fff8df'
  ctx.textAlign = 'center'
  ctx.font = '900 119px Fraunces,Georgia,serif'
  ctx.fillText('es teh', 256, 136)
  ctx.font = '600 32px Inter,Arial,sans-serif'
  ctx.fillText('Dapoer Ibu17', 256, 196)
  const map = new THREE.CanvasTexture(label)
  map.colorSpace = THREE.SRGBColorSpace
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(1.17, 1.035, 1.43, 48, 1, true, -1.22, 2.44),
    new THREE.MeshBasicMaterial({ map, transparent: true }),
  )
  band.position.y = -0.3
  cup.add(band)
  const colors: Record<string, number> = {
    hijau: 0x788833,
    'hijau-kampul': 0x819438,
    leci: 0xc37551,
    apel: 0xb96838,
    jasmine: 0xd99732,
    blackcurrant: 0x783448,
  }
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
    camera.right = (2.5 * w) / h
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
  return (slug: string, animate: boolean) => {
    tea.color.setHex(colors[slug] ?? 0xab5613)
    canvas.hidden = false
    resize()
    if (animate && visible && !document.hidden) {
      gsap.fromTo(
        cup.rotation,
        { y: 0 },
        { y: Math.PI * 2, duration: 1.4, ease: 'power2.inOut', overwrite: true, onUpdate: draw },
      )
    } else finish()
  }
}
