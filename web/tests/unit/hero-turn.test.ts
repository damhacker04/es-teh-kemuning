import { describe, expect, it } from 'vitest'
import { directionTo, fruitPose, orbitY, pose, turnAt, turnMs } from '../../src/ui/hero/turn'

describe('Koreografi pemilih rasa', () => {
  it('membatasi waktu dan menukar label saat gelas membelakangi pengunjung', () => {
    expect(turnMs).toBe(1400)
    expect(turnAt(-1, 1)).toMatchObject({
      done: false,
      swapped: false,
      opacity: 1,
      mix: 0,
      spin: 0,
    })
    expect(turnAt(699, 1)).toMatchObject({ swapped: false, opacity: 0 })
    expect(turnAt(700, 1)).toMatchObject({
      swapped: true,
      opacity: 0,
      spin: Math.PI,
      lift: 0.1,
      mix: 0.5,
    })
    expect(turnAt(3000, 1)).toMatchObject({
      done: true,
      swapped: true,
      opacity: 1,
      mix: 1,
      spin: 2 * Math.PI,
      incoming: 0,
    })
  })
  it.each([-1, 1])(
    'menjaga jarak 45 derajat dan mencampur warna searah saat arah %i',
    (direction) => {
      let prior = turnAt(0, direction)
      for (let elapsed = 17; elapsed <= turnMs; elapsed += 17) {
        const current = turnAt(elapsed, direction)
        expect(current.incoming - current.outgoing).toBeCloseTo(45 * direction)
        expect(direction * current.spin).toBeGreaterThanOrEqual(direction * prior.spin)
        expect(current.background).toBeGreaterThanOrEqual(prior.background)
        expect(current.mix).toBeGreaterThanOrEqual(prior.mix)
        expect(current.mix).toBeLessThanOrEqual(1)
        prior = current
      }
    },
  )
  it('memilih arah terdekat saat melintasi batas katalog genap atau ganjil', () => {
    expect(directionTo(0, 7, 8)).toBe(-1)
    expect(directionTo(7, 0, 8)).toBe(1)
    expect(directionTo(3, 0, 5)).toBe(1)
    expect(directionTo(0, 3, 5)).toBe(-1)
    expect(directionTo(0, 4, 8)).toBe(1)
  })
  it('mengonversi sumbu orbit dari piksel ke viewBox di desktop dan HP', () => {
    expect(orbitY(1200, 660, 1200)).toBeCloseTo(2700)
    const pivot = orbitY(390, 600, 660)
    expect((pivot - 330) * 0.55 + 300).toBeCloseTo(1620)
    expect(orbitY(0, 0, 0)).toBe(330)
  })
  it('mengembalikan gelas ke meja saat animasi dijeda', () => {
    expect(pose(10, 0.15, false)).toEqual({
      x: 0,
      y: 0,
      z: 0,
      lift: 0,
      drift: 0,
      orbit: 0,
      wave: 0,
      reveal: 1,
    })
    expect(pose(0, 0.15, true, turnAt(700, -1))).toMatchObject({ y: 0.15 - Math.PI, lift: 0.1 })
  })
  it.each([-1, 1])('buah mengitari gelas dan tersembunyi saat pergantian arah %i', (direction) => {
    const back = fruitPose(turnAt(700, direction).spin)
    expect(back.x).toBeCloseTo(0)
    expect(back.z).toBeLessThan(-1.4)
    const start = fruitPose(0)
    const end = fruitPose(turnAt(1400, direction).spin)
    expect(end.x).toBeCloseTo(start.x)
    expect(end.z).toBeCloseTo(start.z)
    for (let ms = 0; ms < turnMs; ms += 10) {
      const frame = turnAt(ms, direction)
      const { x, z } = fruitPose(frame.spin)
      expect(Math.hypot(x, z)).toBeCloseTo(1.47)
      expect(Math.abs(frame.wave)).toBeLessThanOrEqual(0.043)
      expect(Math.abs(frame.drift)).toBeLessThanOrEqual(0.32)
      expect(frame.reveal).toBeGreaterThanOrEqual(0)
      expect(frame.reveal).toBeLessThanOrEqual(1)
    }
  })
})
