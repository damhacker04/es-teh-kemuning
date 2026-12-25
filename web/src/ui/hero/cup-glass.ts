import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

const radiusAt = (y: number) => 0.89 + ((y + 1.92) / 3.84) * 0.37

function iceCubes(cup: THREE.Group) {
  const ice = new RoundedBoxGeometry(0.61, 0.56, 0.48, 2, 0.07)
  const frost = new THREE.MeshPhysicalMaterial({
    color: 0xe8e5db,
    transparent: true,
    opacity: 0.79,
    roughness: 0.21,
    clearcoat: 1,
  })
  const surface = new THREE.InstancedMesh(ice, frost, 4)
  const piece = new THREE.Object3D()
  const positions = [
    [-0.56, 1.65, 0.19],
    [0.21, 1.7, 0.5],
    [0.57, 1.56, -0.27],
    [-0.14, 1.67, -0.48],
  ] as const
  positions.forEach(([x, y, z], i) => {
    piece.position.set(x, y, z)
    piece.rotation.set(i * 0.35, 0.3 + i * 0.65, i * 0.6)
    piece.updateMatrix()
    surface.setMatrixAt(i, piece.matrix)
  })
  cup.add(surface)
  // Dua es tepat di balik dinding gelas. Batasi sudutnya ke profil tirus
  // agar tidak menonjol keluar saat dilihat dari samping.
  for (const direction of [-1, 1]) {
    const side = ice.clone()
    side.rotateZ(direction * 0.32)
    side.translate(0, direction === -1 ? 0.97 : 0.69, 0.95)
    const points = side.getAttribute('position')
    for (let i = 0; i < points.count; i++) {
      const r = radiusAt(points.getY(i)) - 0.012
      const limit = Math.sqrt(r * r - points.getX(i) ** 2)
      if (points.getZ(i) > limit) points.setZ(i, limit)
    }
    side.rotateY(direction * 0.48)
    cup.add(new THREE.Mesh(side, frost))
  }
}

function droplets() {
  const drops = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 8, 6),
    new THREE.MeshStandardMaterial({
      color: 0xfff9ed,
      transparent: true,
      opacity: 0.3,
      roughness: 0.05,
      depthWrite: false,
    }),
    44,
  )
  const point = new THREE.Object3D()
  for (let i = 0; i < drops.count; i++) {
    const y = -1.62 + (((i * 37) % 100) / 100) * 3.12
    const angle = i * 2.39996
    const size = 0.019 + (i % 3) * 0.007
    const radius = radiusAt(y)
    point.position.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius)
    point.scale.set(size, size * 1.45, size)
    point.updateMatrix()
    drops.setMatrixAt(i, point.matrix)
  }
  drops.renderOrder = 2
  return drops
}

export function makeDrink(cup: THREE.Group) {
  const tea = new THREE.MeshPhysicalMaterial({
    roughness: 0.18,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
  })
  const liquid = new THREE.Mesh(new THREE.CylinderGeometry(1.158, 0.876, 3.42, 64), tea)
  liquid.position.y = -0.09
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(1.26, 0.89, 3.84, 64, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0xfff7e5,
      transparent: true,
      opacity: 0.16,
      roughness: 0.09,
      metalness: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  )
  glass.renderOrder = 1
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
  const base = new THREE.Mesh(
    new THREE.TorusGeometry(0.89, 0.026, 8, 64),
    new THREE.MeshStandardMaterial({ color: 0xd8b68d, roughness: 0.2 }),
  )
  base.position.y = -1.92
  base.rotation.x = Math.PI / 2
  cup.add(liquid, glass, rim, base, droplets())
  iceCubes(cup)
  return tea.color
}

export function makeLabel(cup: THREE.Group) {
  const image = document.createElement('canvas')
  image.width = image.height = 512
  const context = image.getContext('2d')
  if (!context) throw new Error('Label gelas tidak tersedia.')
  const texture = new THREE.CanvasTexture(image)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(
      radiusAt(0.32) + 0.008,
      radiusAt(-1.4) + 0.008,
      1.72,
      64,
      1,
      true,
      -0.86,
      1.72,
    ),
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  )
  band.position.y = -0.54
  band.renderOrder = 3
  cup.add(band)
  // Satu tekstur digunakan kembali untuk seluruh katalog.
  let previousName = ''
  let previousShop = ''
  return (name: string, shop: string) => {
    if (name === previousName && shop === previousShop) return
    previousName = name
    previousShop = shop
    context.clearRect(0, 0, image.width, image.height)
    context.fillStyle = '#fff8ee'
    context.textAlign = 'center'
    context.shadowColor = 'rgba(81,33,19,0.72)'
    context.shadowBlur = 4
    context.shadowOffsetY = 2
    context.font = '900 105px Fraunces, Georgia, serif'
    context.fillText('es teh', 256, 202, 460)
    context.font = '700 32px Inter, Arial, sans-serif'
    context.fillText(shop.toLocaleUpperCase('id'), 256, 293, 452)
    context.font = '600 38px Inter, Arial, sans-serif'
    context.fillText(name.replace(/^Es Teh /i, ''), 256, 367, 460)
    texture.needsUpdate = true
  }
}
