import * as THREE from 'three'

type Flavor = 'leci' | 'apel' | 'jasmine' | 'blackcurrant'
type XYZ = [number, number, number]
type Sample = (u: number, v: number) => [number, number, number, THREE.Color]
const { sin, cos, PI } = Math
const color = (hex: number) => new THREE.Color(hex)
const mix = (a: number, b: number, factor: number) => color(a).lerp(color(b), factor)

// Gabungkan potongan yang berbagi tingkat kilap menjadi satu geometri.
// Semua warna dan detail permukaan dihitung sekali, dalam ruang lokal buah.
class Surface {
  private points: number[] = []
  private colors: number[] = []
  private indices: number[] = []
  private seam: number[] = []

  patch(width: number, height: number, origin: XYZ, rotation: XYZ, sample: Sample) {
    const position = new THREE.Vector3()
    const start = new THREE.Vector3()
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation, 'ZXY'))
    const offset = new THREE.Vector3(...origin)
    for (let j = 0; j <= height; j++) {
      for (let i = 0; i <= width; i++) {
        const [x, y, z, rgb] = sample(i / width, j / height)
        position.set(x, y, z).applyQuaternion(turn).add(offset)
        const index = this.points.length / 3
        this.points.push(position.x, position.y, position.z)
        const shade = THREE.MathUtils.smoothstep(position.y, 0, 0.4)
        rgb.multiplyScalar(0.46 + 0.54 * shade)
        this.colors.push(rgb.r, rgb.g, rgb.b)
        if (i === 0) start.copy(position)
        if (i === width && position.distanceToSquared(start) < 0.00025) {
          this.seam.push(index, index - i)
        }
        if (i && j) {
          const above = index - width - 1
          this.indices.push(above - 1, above, index - 1, above, index, index - 1)
        }
      }
    }
  }

  oval(at: XYZ, radii: XYZ, hex: number, rotation: XYZ = [0, 0, 0]) {
    this.patch(10, 7, at, rotation, (u, v) => {
      const angle = u * 2 * PI
      const r = sin(v * PI)
      return [
        r * sin(angle) * radii[0],
        -cos(v * PI) * radii[1],
        r * cos(angle) * radii[2],
        color(hex),
      ]
    })
  }

  attach(group: THREE.Group, roughness: number) {
    if (!this.points.length) return
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.points, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    const normal = geometry.getAttribute('normal')
    const direction = new THREE.Vector3()
    for (let i = 0; i < this.seam.length; i += 2) {
      const first = this.seam[i]!,
        last = this.seam[i + 1]!
      direction
        .fromBufferAttribute(normal, first)
        .add(new THREE.Vector3().fromBufferAttribute(normal, last))
        .normalize()
      for (const n of [first, last]) normal.setXYZ(n, direction.x, direction.y, direction.z)
    }
    const surface = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness,
      side: THREE.DoubleSide,
    })
    group.add(new THREE.Mesh(geometry, surface))
  }
}

function leaf(mat: Surface, at: XYZ, length: number, angle: number, fold = -0.4) {
  mat.patch(10, 25, at, [fold, 0, angle], (u, v) => {
    const across = u * 2 - 1
    const lateral = Math.abs(across)
    const width = sin(PI * v) ** 0.95 * (1 + 0.036 * cos(v * PI * 24))
    const vein = ((v - lateral * 0.24 + 1) * 6.4) % 1
    const ridge = lateral === 0 ? 1 : vein < 0.14 ? 0.36 : 0
    const green = mix(0x143309, 0x95b334, 0.028 + 0.32 * v + 0.07 * across + 0.36 * ridge)
    return [
      length * width * ((at[1] < 0.2 ? 0.118 : 0.275) * across + 0.018 * v),
      length * v,
      length *
        (width * (0.145 - 0.11 * lateral + 0.018 * ridge + (at[1] < 0.2 ? 0.13 * across : 0)) -
          0.05 * sin(2 * PI * v)),
      green,
    ]
  })
}

// Bentuk apel sedikit berlobus, dengan lekukan tangkai dan guratan kulit memanjang.
function apples(gloss: Surface, mat: Surface) {
  function apple(at: XYZ, size: number, rotation: XYZ, cut = false) {
    gloss.patch(68, cut ? 13 : 25, at, rotation, (u, v) => {
      const a = u * 2 * PI
      const latitude = v * PI * (cut ? 0.5 : 1)
      const y = -cos(latitude)
      const r = sin(latitude)
      const lobe = cos(a * 5 + 0.08)
      const radius = size * r * (1 + 0.105 * y + 0.017 * lobe)
      const stripe = Math.max(0, cos(34 * a + 0.8 * sin(6 * y))) * 0.08
      const tint = 0.29 + 0.23 * y + 0.165 * cos(3 * a) + stripe + 0.053 * lobe + 0.19 * r
      const peel = mix(0x51091b, 0xb92921, THREE.MathUtils.clamp(tint, 0, 1))
      const freckles =
        Math.sin(157.46 * a + latitude * 44.16) * Math.cos(a * 77.3 - latitude * 9.63)
      if (freckles > 0.95) peel.lerp(color(0xe9974a), 0.042)
      if (y > 0.43)
        peel.lerp(color(0xefe78d), 0.095 * (y - 0.43) * Math.sin(a * 14 + 2 * sin(2 * a)) ** 6)
      return [
        radius * sin(a),
        size * y * (0.97 - 0.27 * Math.exp(-10 * r * r) + lobe * 0.026),
        radius * 0.91 * cos(a),
        peel,
      ]
    })
  }
  apple([0.015, 0.51, -0.178], 0.297, [0, 0, -0.17])
  apple([-0.365, 0.364, 0.064], 0.405, [0.12, 0, 0.085])
  mat.oval([-0.374, 0.705, 0.1], [0.018, 0.105, 0.022], 0x592e14, [0.28, 0, -0.18])
  mat.oval([0.068, 0.782, -0.172], [0.016, 0.105, 0.022], 0x5d321b, [0.1, 0, -0.31])
  leaf(mat, [0.106, 0.814, -0.095], 0.46, 1.84, 0.3)

  const center: XYZ = [0.449, 0.34, 0.214]
  const cut: XYZ = [0.707, 0, -0.275]
  apple(center, 0.365, cut, true)
  mat.patch(54, 13, center, cut, (u, v) => {
    const a = u * 2 * PI
    const radius = 0.351 * v * (1 + 0.017 * cos(a * 5 + 0.08))
    const core = THREE.MathUtils.smoothstep(v, 0.14, 0.43 + 0.15 * cos(5 * a))
    const flesh = mix(0xc29652, 0xffebb3, core)
    return [
      radius * sin(a),
      0.005 - 0.027 * (1 - core) + 0.0013 * sin(15 * a) * sin(v * 15),
      radius * 0.91 * cos(a),
      flesh,
    ]
  })
  const turn = new THREE.Euler(...cut, 'ZXY')
  for (let i = 0; i < 4; i++) {
    const a = i * 1.55
    const p = new THREE.Vector3(0.065 * sin(a), -0.004, 0.056 * cos(a))
      .applyEuler(turn)
      .add(new THREE.Vector3(...center))
    mat.oval([p.x, p.y, p.z], [0.015, 0.012, 0.032], 0x6f3e19, [cut[0], a, cut[2]])
  }
}

function lychees(gloss: Surface, mat: Surface) {
  leaf(mat, [-0.14, 0.123, 0.158], 0.66, 1.68, 0.15)
  leaf(mat, [0.28, 0.093, -0.12], 0.55, -1.52, -0.32)
  leaf(mat, [0.13, 0.148, 0.17], 0.54, -1.71, 0.13)
  function peel(at: XYZ, radius: number, open = false) {
    // Relief kulit berselang-seling, tepi kupasan tidak beraturan.
    mat.patch(84, open ? 27 : 48, at, open ? [0.11, 0, 1.14] : [0.24, 0.4, 0.1], (u, v) => {
      const a = u * 2 * PI
      const theta = PI * v * (open ? 0.521 + 0.024 * cos(a * 13) + 0.014 * sin(23 * a) : 1)
      const row = v * (open ? 9 : 16)
      const ripple =
        cos(2 * PI * row + a + sin(a * 7 + row)) +
        sin(a * 21 + PI * row + sin(row * 4)) +
        sin(a * 20 - PI * row + sin(10 * a + row))
      const rough = sin(a * 157 + row * 17.3) * cos(a * 270 - row * 34)
      const bump = (0.013 * ripple + 0.03 * rough) * sin(theta)
      const r = radius * (0.99 + bump)
      const pink = THREE.MathUtils.clamp(
        0.35 + 0.132 * ripple + 0.26 * rough - 0.15 * cos(theta),
        0,
        1,
      )
      const peel = mix(0x720e1e, 0xff856b, pink * pink)
      if (pink > 0.83) peel.lerp(color(0xffcb87), (pink - 0.83) * 2.1)
      return [r * sin(theta) * sin(a), -r * cos(theta), 0.93 * r * sin(theta) * cos(a), peel]
    })
  }
  peel([-0.398, 0.354, -0.08], 0.344)
  peel([0.082, 0.58, -0.157], 0.296)
  peel([0.455, 0.306, -0.04], 0.293)
  peel([0.071, 0.308, 0.191], 0.288, true)
  gloss.patch(36, 20, [0.014, 0.32, 0.191], [0.12, 0, 1.13], (u, v) => {
    const a = u * 2 * PI
    const r = 0.24 * sin(v * PI) * (1 + 0.023 * cos(a * 8) + 0.014 * sin(a * 13 + v * 7))
    const flesh = mix(0xc9a383, 0xfff8e7, THREE.MathUtils.smoothstep(v, 0.4, 0.74))
    return [r * sin(a), -0.224 * cos(v * PI), r * 0.96 * cos(a), flesh]
  })
}

function jasmine(mat: Surface) {
  leaf(mat, [-0.02, 0.134, -0.01], 0.74, 1.68, 0.06)
  leaf(mat, [0.12, 0.13, 0.1], 0.68, -1.51, -0.26)
  leaf(mat, [-0.22, 0.21, -0.135], 0.58, 0.89, 0.08)
  leaf(mat, [0.18, 0.22, -0.28], 0.65, -0.58, 0.08)
  function flower(origin: XYZ, size: number, tilt: number) {
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4 + 0.74 * origin[0]
      const length = size * (i < 8 ? 0.94 + 0.06 * sin(7 * a) : 0.62)
      mat.patch(6, 8, origin, [tilt, 0, 0], (u, v) => {
        const side = 2 * u - 1
        const width = sin(PI * v) ** 0.56
        const radial = v * length
        const height =
          length *
          (0.53 * v -
            (i < 8 ? 0.62 : 0.23) * v * v +
            0.18 * side * side * width +
            0.085 * sin(v * 5 + a))
        const x = length * width * (0.36 * side + 0.054 * sin(a))
        const y = radial * cos(a) - x * sin(a)
        const z = radial * sin(a) + x * cos(a)
        const petal = mix(0xbaa164, 0xfffef6, THREE.MathUtils.smoothstep(v, 0.04, 0.62))
        return [z, y, height, petal]
      })
    }
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4
      mat.oval(
        [origin[0] + 0.029 * cos(a), origin[1] + 0.029 * sin(a), origin[2] + 0.05],
        [0.012, 0.013, 0.043],
        0xefbd51,
      )
    }
  }
  flower([-0.41, 0.367, 0.107], 0.379, -0.36)
  flower([0.088, 0.593, -0.034], 0.37, -0.56)
  flower([0.498, 0.35, 0.111], 0.332, -0.11)
  flower([0.01, 0.237, 0.266], 0.248, -0.09)
}

function currants(gloss: Surface, mat: Surface) {
  leaf(mat, [-0.18, 0.125, 0.08], 0.67, 1.38, -0.18)
  leaf(mat, [0.14, 0.27, -0.06], 0.72, -0.77, -0.21)
  leaf(mat, [-0.06, 0.288, -0.12], 0.57, 0.29, -0.27)
  leaf(mat, [0.18, 0.105, 0.16], 0.63, -1.59, 0.1)
  function berry(at: XYZ, radius: number, angle: number) {
    const spin: XYZ = [angle, -angle * 0.55, 0]
    gloss.patch(24, 16, at, spin, (u, v) => {
      const a = 2 * PI * u
      const h = -cos(v * PI)
      const r = radius * sin(v * PI)
      const skin = mix(
        0x140c1b,
        0x514864,
        0.16 + 0.48 * Math.max(h, 0) + 0.057 * sin(4 * a + v * 8) + 0.07 * sin(a * 21 + v * 93),
      )
      return [r * sin(a), radius * h * (1 - 0.073 * Math.exp(-r * r * 425)), r * cos(a), skin]
    })
    mat.patch(20, 4, at, spin, (u, v) => {
      const a = 2 * PI * u
      const r = radius * (0.05 + v * 0.16)
      const peak = 0.98 + v * v * (0.04 + 0.14 * cos(5 * a))
      return [r * sin(a), radius * peak, r * cos(a), mix(0x28190d, 0x764730, v)]
    })
  }
  berry([-0.443, 0.453, -0.045], 0.233, 0.83)
  berry([-0.174, 0.64, -0.031], 0.215, 0.48)
  berry([0.171, 0.576, -0.105], 0.211, 1.94)
  berry([0.467, 0.384, 0.013], 0.222, 0.2)
  berry([-0.48, 0.2, 0.169], 0.193, 2.02)
  berry([-0.108, 0.236, 0.197], 0.232, 1.22)
  berry([0.31, 0.21, 0.197], 0.205, 2.12)
  berry([0.071, 0.463, 0.178], 0.194, 0.93)
}

export function createFruit(slug: Flavor): THREE.Group {
  const group = new THREE.Group()
  const gloss = new Surface()
  const mat = new Surface()
  if (slug === 'apel') apples(gloss, mat)
  else if (slug === 'leci') lychees(gloss, mat)
  else if (slug === 'blackcurrant') currants(gloss, mat)
  else jasmine(mat)
  gloss.attach(group, slug === 'blackcurrant' ? 0.245 : 0.315)
  mat.attach(group, 0.66)
  return group
}
