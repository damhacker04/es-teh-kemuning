import * as THREE from 'three'

function lemon() {
  const group = new THREE.Group()
  const rind = new THREE.Mesh(
    new THREE.CylinderGeometry(0.49, 0.49, 0.1, 48),
    new THREE.MeshStandardMaterial({ color: 0xda8014, roughness: 0.65 }),
  )
  rind.rotation.x = Math.PI / 2
  const pith = new THREE.Mesh(
    new THREE.CylinderGeometry(0.448, 0.448, 0.104, 48),
    new THREE.MeshStandardMaterial({ color: 0xffefd0 }),
  )
  pith.rotation.x = Math.PI / 2
  const wedge = new THREE.Shape()
  wedge.absarc(0, 0, 0.42, 0.028, Math.PI / 4 - 0.028, false)
  wedge.lineTo(0.046, 0.02)
  wedge.closePath()
  const pulp = new THREE.InstancedMesh(
    new THREE.ExtrudeGeometry(wedge, {
      depth: 0.11,
      bevelEnabled: false,
      curveSegments: 5,
    }).translate(0, 0, -0.055),
    new THREE.MeshStandardMaterial({ roughness: 0.64 }),
    8,
  )
  for (let i = 0; i < pulp.count; i++) {
    pulp.setMatrixAt(i, new THREE.Matrix4().makeRotationZ((i * Math.PI) / 4))
    pulp.setColorAt(i, new THREE.Color(i % 2 ? 0xe5a025 : 0xf3b52c))
  }
  group.add(rind, pith, pulp)
  return group
}

// Satu geometri, satu material dan satu draw call untuk tiap hiasan buah atau bunga.
function fruit(
  slug: 'apel' | 'leci' | 'blackcurrant' | 'jasmine',
  sphere: THREE.SphereGeometry,
  surface: THREE.Material,
) {
  const pieces = new THREE.InstancedMesh(
    sphere,
    surface,
    slug === 'jasmine' ? 6 : slug === 'blackcurrant' ? 5 : 3,
  )
  const part = new THREE.Object3D()
  let i = 0
  function add(
    color: number,
    x: number,
    y: number,
    z: number,
    width: number,
    height = width,
    depth = width,
    rotation = 0,
  ) {
    part.position.set(x, y, z)
    part.scale.set(width, height, depth)
    part.rotation.z = rotation
    part.updateMatrix()
    pieces.setMatrixAt(i, part.matrix)
    pieces.setColorAt(i++, new THREE.Color(color))
  }
  if (slug === 'jasmine') {
    for (let petal = 0; petal < 5; petal++) {
      const angle = (petal * 2 * Math.PI) / 5
      add(0xfff8f4, Math.sin(angle) * 0.21, Math.cos(angle) * 0.21, 0, 0.13, 0.25, 0.065, -angle)
    }
    add(0xdb912a, 0, 0, 0.06, 0.105)
  } else if (slug === 'blackcurrant') {
    add(0x452552, -0.16, 0.17, -0.04, 0.18)
    add(0x5e366b, 0.17, 0.19, 0, 0.18)
    add(0x653465, -0.18, -0.08, 0.14, 0.19)
    add(0x462554, 0.14, -0.06, 0.19, 0.19)
    add(0x512856, 0, -0.28, 0, 0.17)
  } else {
    if (slug === 'apel') {
      add(0xb13342, -0.093, 0, 0, 0.23, 0.29, 0.27, 0.25)
      add(0xa52b3b, 0.093, 0, 0, 0.23, 0.29, 0.27, -0.25)
    } else {
      add(0xbc455b, 0, 0, 0, 0.31, 0.295, 0.31)
      add(0xffefdb, -0.045, 0.07, 0.093, 0.25)
    }
    add(0x65833d, 0.14, 0.34, 0.03, 0.19, 0.067, 0.048, 0.4)
  }
  return pieces
}

export function createGarnishes(cup: THREE.Group) {
  const sphere = new THREE.SphereGeometry(1, 22, 16)
  const surface = new THREE.MeshStandardMaterial({ roughness: 0.35 })
  const slice = lemon()
  const bySlug = new Map<string, THREE.Object3D>([
    ['original-kampul', slice],
    ['hijau-kampul', slice],
  ])
  for (const flavor of ['apel', 'leci', 'jasmine', 'blackcurrant'] as const)
    bySlug.set(flavor, fruit(flavor, sphere, surface))

  for (const decoration of new Set(bySlug.values())) {
    decoration.position.set(0.86, 1.72, 0.985)
    decoration.rotation.set(-0.22, 0.54, -0.14)
    decoration.visible = false
    cup.add(decoration)
  }
  let current: THREE.Object3D | undefined
  return (slug: string) => {
    const next = bySlug.get(slug)
    if (current === next) return
    if (current) current.visible = false
    current = next
    if (current) current.visible = true
  }
}
