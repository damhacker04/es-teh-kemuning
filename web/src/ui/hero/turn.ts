// Satu waktu untuk latar, gelas, isi, dan nama rasa. Tidak bergantung pada
// frekuensi layar atau waktu yang dibutuhkan GPU untuk menyiapkan gambar.
export const turnMs = 1400
const clamp = (n: number) => Math.max(0, Math.min(n, 1))
function smooth(t: number) {
  const x = clamp(t)
  return x * x * (3 - 2 * x)
}
function smoother(t: number) {
  const x = clamp(t)
  return x * x * x * (x * (x * 6 - 15) + 10)
}

export function turnAt(elapsed: number, direction: number) {
  const phase = clamp(elapsed / turnMs)
  const turn = smoother(phase)
  const arc = Math.sin(phase * Math.PI)
  const swapped = phase >= 0.5
  const fade = swapped ? smooth((phase - 0.5) / 0.3) : smooth(phase / 0.3)
  return {
    done: phase === 1,
    swapped,
    outgoing: -direction * 45 * turn,
    incoming: direction * 45 * (1 - turn),
    background: turn,
    mix: smoother((phase - 0.08) / 0.84),
    spin: direction * 2 * Math.PI * turn,
    lean: direction * 0.065 * arc,
    lift: 0.1 * arc,
    // Es mengikuti percepatan putaran dengan sedikit jeda. Gelombang
    // mereda sebelum gelas mendarat dan komposisi baru tampil utuh.
    drift: -direction * 0.32 * Math.sin(phase * 2 * Math.PI) * arc,
    wave: direction * 0.043 * Math.sin(phase * 4 * Math.PI) * arc,
    reveal: swapped ? smooth((phase - 0.5) / 0.4) : 1 - smooth((phase - 0.12) / 0.36),
    opacity: swapped ? fade : 1 - fade,
    offset: swapped ? 12 * (1 - fade) : -12 * fade,
  }
}

export function directionTo(from: number, to: number, count: number) {
  return (to - from + count) % count <= count / 2 ? 1 : -1
}

// Bahan pendamping mengikuti meja putar, tetap tegak dan berganti ketika
// tersembunyi di belakang gelas. Sudut depan menghadap ke kamera.
export function fruitPose(orbit: number) {
  const front = Math.atan2(0.94, 1.13)
  const angle = orbit + front * (0.5 + 0.5 * Math.cos(orbit))
  return {
    x: 1.47 * Math.sin(angle),
    z: 1.47 * Math.cos(angle),
    yaw: angle - front * Math.max(0, Math.cos(angle - front)) ** 6,
  }
}

// Titik putar berada di bawah layar. Ubah koordinat piksel ke viewBox SVG
// karena lebar taman di HP melebihi lebar area geser.
export function orbitY(width: number, height: number, gardenWidth: number) {
  const scale = Math.min(gardenWidth / 1200, height / 660)
  if (!scale) return 330
  return 330 + (Math.max(width * 2.25, height * 2.7) - height / 2) / scale
}

export function pose(
  seconds: number,
  pointer: number,
  moving: boolean,
  turn?: ReturnType<typeof turnAt>,
) {
  const t = moving ? seconds : 0
  return {
    x: Math.sin(t * 0.48) * 0.012,
    y: Math.sin(t * 0.5) * 0.12 + (moving ? pointer : 0) + (turn?.spin ?? 0),
    z: Math.sin(t * 0.7) * 0.009 + (turn?.lean ?? 0),
    lift: (1 - Math.cos(t * 1.1)) * 0.008 + (turn?.lift ?? 0),
    drift: turn?.drift ?? 0,
    orbit: turn?.spin ?? 0,
    wave: Math.sin(t * 1.65) * 0.006 + (turn?.wave ?? 0),
    reveal: turn?.reveal ?? 1,
  }
}
