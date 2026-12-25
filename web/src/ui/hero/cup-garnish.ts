import * as THREE from 'three'
import { createFruit } from './cup-fruit'
import { createLemon } from './cup-lemon'
import { fruitPose } from './turn'

function shadow(parent: THREE.Object3D, x: number, z: number, rx: number, rz: number) {
  const material = new THREE.ShaderMaterial({
    uniforms: { intensity: { value: 1 } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 surface;
      void main(){
        surface=position.xy*2.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec2 surface;
      uniform float intensity;
      void main(){
        float d=dot(surface,surface);
        float opacity=.23*exp(-d*3.8)+.28*(1.-smoothstep(.05,.24,d));
        gl_FragColor=vec4(.19,.078,.054,opacity*intensity);
      }
    `,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material)
  mesh.rotation.x = -Math.PI / 2
  mesh.scale.set(2 * rx, 2 * rz, 1)
  mesh.position.set(x, -1.93, z)
  parent.add(mesh)
  return material.uniforms.intensity!
}

// Lemon terselip di bibir gelas. Buah dan melati bergerak di atas meja
// dengan bayangan kontak sendiri, terpisah dari kemiringan gelas.
export function createGarnishes(scene: THREE.Scene, cup: THREE.Group) {
  const cupShadow = shadow(scene, 0.05, 0, 2.05, 2.15)
  const plate = new THREE.Group()
  scene.add(plate)
  const fruitShadow = shadow(plate, 0, 0, 1.31, 0.92)
  const cache = new Map<string, THREE.Group>()
  let active: THREE.Group | undefined
  let citrus = false
  let last = ''
  return (slug: string, reveal: number, lift: number, orbit: number) => {
    if (last !== slug) {
      if (active) active.visible = false
      last = slug
      citrus = slug === 'original-kampul' || slug === 'hijau-kampul'
      const key = citrus ? 'lemon' : slug
      active = cache.get(key)
      if (!active && citrus) {
        active = createLemon()
        active.rotation.set(-0.21, -0.19, 0.15)
        cup.add(active)
      } else if (
        !active &&
        (slug === 'apel' || slug === 'leci' || slug === 'jasmine' || slug === 'blackcurrant')
      ) {
        active = createFruit(slug)
        plate.add(active)
      }
      if (active) cache.set(key, active)
    }
    cupShadow.value = 0.94 - Math.min(0.65, lift * 4)
    plate.visible = !!active && !citrus
    if (!active) return
    active.visible = !citrus || reveal > 0.002
    if (citrus) {
      active.position.set(-0.39, 1.92 - (1 - reveal) * 0.84, 0.81)
      active.scale.setScalar(0.84 + 0.16 * reveal)
    } else {
      const { x, z, yaw } = fruitPose(orbit)
      plate.position.set(x, 0, z)
      plate.rotation.y = yaw
      fruitShadow.value = THREE.MathUtils.smoothstep(z, -1.45, -0.55)
      active.position.y = -1.924
    }
  }
}
