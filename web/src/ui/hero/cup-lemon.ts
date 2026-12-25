import * as THREE from 'three'

// Kedua sisi irisan memakai penampang yang sama. Pita di bawahnya membungkus kulit.
const diameter = 384
const height = diameter + 64
const tau = Math.PI * 2

function citrusMap() {
  const canvas = document.createElement('canvas')
  canvas.width = diameter
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Tekstur lemon tidak tersedia.')
  let seed = 241
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  ctx.fillStyle = '#e99512'
  ctx.fillRect(0, 0, diameter, height)
  ctx.translate(diameter / 2, diameter / 2)
  const pith = ctx.createRadialGradient(0, 0, 143, 0, 0, 185)
  pith.addColorStop(0, '#fff1b6')
  pith.addColorStop(0.66, '#fff8cd')
  pith.addColorStop(1, '#f5c65b')
  ctx.fillStyle = pith
  ctx.beginPath()
  ctx.arc(0, 0, 186, 0, tau)
  ctx.fill()

  // Setiap ruas berbeda lebar, dengan bulir sari memanjang searah serat.
  ctx.translate(-3, 2)
  const angles = [0, 0.68, 1.34, 1.78, 2.49, 3.21, 3.84, 4.36, 4.92, 5.62, tau]
  for (let i = 1; i < angles.length; i++) {
    ctx.save()
    const gap = angles[i]! - angles[i - 1]!
    ctx.rotate(angles[i - 1]!)
    const r = 167 + random() * 8
    const end = 12 + random() * 9
    const flesh = new Path2D()
    flesh.moveTo(end, 1.4)
    flesh.quadraticCurveTo(87, 1 + random() * 4, r - 13, 1.6)
    flesh.quadraticCurveTo(r - 1, 2, r, 17)
    flesh.arc(0, 0, r, 0.1, gap - 0.11)
    const tipX = Math.cos(gap),
      tipY = Math.sin(gap)
    flesh.quadraticCurveTo(r * tipX, r * tipY, (r - 13) * tipX + 2, (r - 13) * tipY - 2)
    flesh.lineTo(end * tipX + 1, end * tipY - 1)
    flesh.quadraticCurveTo(9, 3, end, 1.4)
    ctx.clip(flesh)
    const juice = ctx.createRadialGradient(0, 0, end, 0, 0, r)
    juice.addColorStop(0, '#ffd670')
    juice.addColorStop(0.39, i % 3 ? '#e57d05' : '#d87405')
    juice.addColorStop(0.84, '#f5930b')
    juice.addColorStop(1, '#ffd584')
    ctx.fillStyle = juice
    ctx.fillRect(0, 0, r + 1, r)
    for (let j = 0; j < 90; j++) {
      const radius = Math.sqrt(random()) * r
      const angle = random() * gap
      ctx.beginPath()
      ctx.ellipse(
        radius * Math.cos(angle),
        radius * Math.sin(angle),
        4 + random() * 11,
        1.5 + random() * 3,
        angle + random() * 0.65 - 0.325,
        0,
        tau,
      )
      ctx.fillStyle = random() < 0.46 ? '#ffef976c' : '#be58015a'
      ctx.fill()
      ctx.lineWidth = 0.5 + random() * 1.4
      ctx.strokeStyle = random() < 0.1 ? '#fffbd0ce' : '#fff9b633'
      ctx.stroke()
    }
    if (i === 3 || i === 8) {
      ctx.rotate(gap * 0.44)
      ctx.beginPath()
      ctx.ellipse(43, 0, 11, 5, 0, 0, tau)
      ctx.fillStyle = '#fff1bc'
      ctx.fill()
      ctx.lineWidth = 1
      ctx.strokeStyle = '#bc7419'
      ctx.stroke()
    }
    ctx.restore()
  }
  const data = ctx.getImageData(0, 0, diameter, height)
  for (let i = 0; i < data.data.length; i += 4) {
    const grain = (random() - 0.5) * (i < diameter * diameter * 4 ? 41 : 75)
    for (let n = 0; n < 3; n++) data.data[i + n] = data.data[i + n]! + grain
  }
  ctx.putImageData(data, 0, 0)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

export function createLemon(): THREE.Group {
  const group = new THREE.Group()
  const geometry = new THREE.CylinderGeometry(0.525, 0.525, 0.105, 80, 6)
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    const a = Math.atan2(x, z)
    const scale =
      1 -
      0.014 * (y / 0.0525) ** 6 +
      0.012 * Math.sin(3 * a) +
      0.008 * Math.sin(7 * a) +
      0.003 * Math.cos(17 * a)
    position.setXYZ(i, x * scale, y, z * scale)
    if (normal.getY(i)) {
      uv.setXY(i, 0.5 + x / 1.05, 1 - ((0.5 - z / 1.05) * diameter) / height)
    } else {
      uv.setXY(i, uv.getX(i), 0.02 + 0.1 * uv.getY(i))
    }
  }
  geometry.computeVertexNormals()
  geometry.rotateX(Math.PI / 2)
  const map = citrusMap()
  const material = new THREE.MeshStandardMaterial({
    map,
    bumpMap: map,
    bumpScale: 1.5,
    roughness: 0.32,
  })
  group.add(new THREE.Mesh(geometry, material))
  return group
}
