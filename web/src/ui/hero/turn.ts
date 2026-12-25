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
    lean: direction * 0.1 * arc,
    lift: 0.1 * arc,
    opacity: swapped ? fade : 1 - fade,
    offset: swapped ? 12 * (1 - fade) : -12 * fade,
  }
}

export function directionTo(from: number, to: number, count: number) {
  return (to - from + count) % count <= count / 2 ? 1 : -1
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
    x: Math.sin(t * 0.48) * 0.025,
    y: Math.sin(t * 0.5) * 0.12 + (moving ? pointer : 0) + (turn?.spin ?? 0),
    z: -0.13 + Math.sin(t * 0.7) * 0.035 + (turn?.lean ?? 0),
    lift: Math.sin(t * 1.1) * 0.055 + (turn?.lift ?? 0),
  }
}
