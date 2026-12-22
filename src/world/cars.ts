/* Vehicles: curved bodies cut from a side outline, with glass, wheels and lights. */
import * as THREE from 'three'
import { canvasTexture } from './geo'

export type CarKind = 'sedan' | 'hatch' | 'auto'

const glass = new THREE.MeshStandardMaterial({ color: 0x0b1017, roughness: 0.06, metalness: 0.85, envMapIntensity: 1.6 })
const rubber = new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.9 })
const rim = new THREE.MeshStandardMaterial({ color: 0xaab0ba, roughness: 0.3, metalness: 0.85 })
const trim = new THREE.MeshStandardMaterial({ color: 0x121418, roughness: 0.55 })
const chrome = new THREE.MeshStandardMaterial({ color: 0xc9ced8, roughness: 0.2, metalness: 0.95 })
const head = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.4, 2.0) })
const amber = new THREE.MeshBasicMaterial({ color: 0xc86a18 })
const stop = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.1, 0.05, 0.08) })
const tail = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.04, 0.07) })

const paints = new Map<number, THREE.MeshStandardMaterial>()
function paint(c: number) {
  let m = paints.get(c)
  if (!m) paints.set(c, (m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.24, metalness: 0.45, envMapIntensity: 1.3 })))
  return m
}

/** Extrudes a side outline (z along the car, y up) and pulls it in towards the top and the ends. */
function shell(pts: [number, number][], width: number, arches: [number, number, number][], taper: (y: number, z: number) => number, bevel = 0.06) {
  const s = new THREE.Shape()
  s.moveTo(pts[0][0], pts[0][1])
  s.splineThru(pts.slice(1).map(([a, b]) => new THREE.Vector2(a, b)))
  for (const [z, y, r] of [...arches].sort((a, b) => a[0] - b[0])) {
    s.lineTo(z - r, y)
    s.absarc(z, y, r, Math.PI, 0, true)
  }
  s.closePath()
  const w = width - bevel * 2
  const g = new THREE.ExtrudeGeometry(s, { depth: w, steps: 4, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 10 })
  g.translate(0, 0, -w / 2)
  const p = g.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const z = p.getX(i)
    const y = p.getY(i)
    // Outline x becomes car z; extrusion depth becomes car x.
    p.setXYZ(i, -p.getZ(i) * taper(y, z), y, z)
  }
  g.computeVertexNormals()
  return g
}

const wheelGeo = (r: number, w: number) => {
  const tyre = new THREE.LatheGeometry([[r * 0.62, -w / 2], [r * 0.93, -w / 2], [r, -w * 0.32], [r, w * 0.32], [r * 0.93, w / 2], [r * 0.62, w / 2]].map(([a, b]) => new THREE.Vector2(a, b)), 22)
  return tyre.rotateZ(Math.PI / 2)
}
const spokes = (r: number, w: number) => {
  const s = new THREE.Shape()
  s.absarc(0, 0, r * 0.66, 0, Math.PI * 2)
  for (let i = 0; i < 5; i++) {
    const h = new THREE.Path()
    const a = (i / 5) * Math.PI * 2
    h.absarc(Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4, r * 0.145, 0, Math.PI * 2)
    s.holes.push(h)
  }
  return new THREE.ExtrudeGeometry(s, { depth: w * 0.3, bevelEnabled: false, curveSegments: 9 }).translate(0, 0, w * 0.18).rotateY(Math.PI / 2)
}

let plate: THREE.MeshStandardMaterial | null = null
function plateMat() {
  plate ??= new THREE.MeshStandardMaterial({
    map: canvasTexture(256, 64, (g) => {
      g.fillStyle = '#f2f2ea'
      g.fillRect(0, 0, 256, 64)
      g.strokeStyle = '#111'
      g.lineWidth = 5
      g.strokeRect(5, 5, 246, 54)
      g.fillStyle = '#111'
      g.font = 'bold 40px Arial'
      g.textAlign = 'center'
      g.fillText('ZZ 00 TRAP', 128, 46)
    }),
    roughness: 0.5,
  })
  return plate
}

const shared = new Map<string, THREE.BufferGeometry>()
const cached = (k: string, f: () => THREE.BufferGeometry) => {
  let g = shared.get(k)
  if (!g) shared.set(k, (g = f()))
  return g
}

export interface CarMesh {
  group: THREE.Group
  /** Wheels that spin; the first two also steer. */
  wheels: THREE.Group[]
  brake: THREE.Mesh
  radius: number
}

export function makeCar(color: number, kind: CarKind = 'sedan'): CarMesh {
  const group = new THREE.Group()
  const wheels: THREE.Group[] = []
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, shadow = false) => {
    const o = new THREE.Mesh(g, m)
    o.position.set(x, y, z)
    o.castShadow = shadow
    o.receiveShadow = shadow
    group.add(o)
    return o
  }
  const box = (w: number, h: number, d: number) => cached(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d))
  const wheel = (x: number, z: number, r: number, w: number) => {
    const g = new THREE.Group()
    const spin = new THREE.Group()
    spin.add(new THREE.Mesh(cached(`t${r}`, () => wheelGeo(r, w)), rubber))
    const face = new THREE.Mesh(cached(`s${r}`, () => spokes(r, w)), rim)
    if (x < 0) face.rotation.y = Math.PI
    const back = new THREE.Mesh(cached(`d${r}`, () => new THREE.CylinderGeometry(r * 0.62, r * 0.62, w * 0.3, 14).rotateZ(Math.PI / 2)), trim)
    spin.add(face, back)
    g.add(spin)
    g.position.set(x, r, z)
    group.add(g)
    wheels.push(g)
  }

  if (kind === 'auto') {
    // Three-wheeler: rounded nose, open sides, canvas roof.
    const yellow = paint(0xf2b01e)
    const green = paint(color)
    add(cached('autoBody', () => shell([[-1.25, 0.3], [-1.32, 0.6], [-1.26, 0.98], [-0.6, 1.02], [-0.3, 0.55], [0.35, 0.5], [0.72, 0.86], [1.02, 0.96], [1.26, 0.66], [1.3, 0.34]], 1.32, [[-0.82, 0.3, 0.3]], (_, z) => 1 - Math.max(0, z - 0.1) ** 2 * 0.36)), green, 0, 0, 0, true)
    add(cached('autoRoof', () => shell([[-1.3, 1.02], [-1.32, 1.5], [-1.16, 1.74], [-0.2, 1.82], [0.6, 1.74], [0.78, 1.62], [0.6, 1.6], [-0.2, 1.68], [-0.95, 1.6], [-1.12, 1.4], [-1.14, 1.02]], 1.3, [], () => 0.98, 0.04)), yellow, 0, 0, 0, true)
    const wind = add(cached('autoGlass', () => new THREE.PlaneGeometry(0.98, 0.72)), glass, 0, 1.28, 0.82)
    wind.rotation.x = -0.28
    for (const x of [-0.52, 0.52]) {
      const post = add(box(0.035, 0.84, 0.035), trim, x, 1.27, 0.82)
      post.rotation.x = -0.28
      add(box(0.03, 0.66, 0.03), trim, x * 1.16, 1.3, -0.4)
    }
    add(box(1.1, 0.16, 0.42), trim, 0, 0.72, -0.62)
    add(box(1.1, 0.5, 0.1), trim, 0, 1.0, -0.9)
    add(cached('autoLamp', () => new THREE.SphereGeometry(0.085, 14, 10)), head, 0, 0.72, 1.24)
    for (const x of [-0.5, 0.5]) add(box(0.12, 0.14, 0.05), tail, x, 0.72, -1.33)
    add(cached('plate', () => new THREE.PlaneGeometry(0.46, 0.115)), plateMat(), 0, 0.46, -1.36).rotation.y = Math.PI
    wheel(0, 0.98, 0.24, 0.12)
    wheel(-0.56, -0.82, 0.24, 0.14)
    wheel(0.56, -0.82, 0.24, 0.14)
    const brake = add(box(0.7, 0.05, 0.03), tail, 0, 0.92, -1.32)
    return { group, wheels, brake, radius: 0.24 }
  }

  const hatch = kind === 'hatch'
  const L = hatch ? 1.86 : 2.12
  const R = 0.33
  const zf = L - 0.76
  const zr = -L + 0.8
  const pinch = (_: number, z: number) => 1 - Math.max(0, Math.abs(z) - 1.1) ** 2 * 0.13
  add(cached(`body${kind}`, () =>
    shell(
      hatch
        ? [[-L, 0.32], [-L - 0.05, 0.6], [-L + 0.02, 0.98], [-1.2, 1.0], [0.72, 0.99], [1.35, 0.9], [L - 0.06, 0.74], [L + 0.05, 0.52], [L, 0.32]]
        : [[-L, 0.32], [-L - 0.05, 0.6], [-L + 0.02, 0.93], [-1.5, 0.96], [-0.6, 0.94], [0.8, 0.93], [1.5, 0.85], [L - 0.06, 0.7], [L + 0.05, 0.5], [L, 0.32]],
      1.8,
      [[zf, 0.32, 0.4], [zr, 0.32, 0.4]],
      (y, z) => pinch(y, z) * (1 - Math.max(0, y - 0.62) * 0.14),
      0.07,
    )), paint(color), 0, 0, 0, true)
  const cabin: [number, number][] = hatch
    ? [[-1.74, 0.95], [-1.62, 1.25], [-1.36, 1.5], [-0.5, 1.55], [0.18, 1.48], [0.72, 1.16], [0.96, 0.95]]
    : [[-1.62, 0.92], [-1.2, 1.2], [-0.78, 1.4], [-0.2, 1.44], [0.3, 1.36], [0.76, 1.1], [1.02, 0.9]]
  const lean = (y: number) => 1 - Math.max(0, y - 0.9) * 0.36
  add(cached(`cabin${kind}`, () => shell(cabin, 1.6, [], lean, 0.05)), glass, 0, 0, 0, true)
  // Roof skin and pillars over the glass.
  add(cached(`roof${kind}`, () => {
    const top = Math.max(...cabin.map((c) => c[1]))
    const s: [number, number][] = [...cabin.filter((c) => c[1] > top - 0.2).map(([z, y]) => [z, y + 0.018] as [number, number])]
    return shell([...s, ...s.slice().reverse().map(([z, y]) => [z * 0.985, y - 0.035] as [number, number])], 1.56, [], lean, 0.035)
  }), paint(color), 0, 0, 0, true)
  const pillar = (z0: number, y0: number, z1: number, y1: number, m: THREE.Material, t = 0.05) => {
    for (const x of [-1, 1]) {
      const a = new THREE.Vector3(x * 0.815 * lean(y0), y0, z0)
      const b = new THREE.Vector3(x * 0.815 * lean(y1), y1, z1)
      const o = add(box(t, 1, t), m)
      o.position.copy(a).lerp(b, 0.5)
      o.scale.y = a.distanceTo(b)
      o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize())
    }
  }
  const top = hatch ? 1.5 : 1.38
  pillar(hatch ? 0.9 : 0.96, 0.94, 0.26, top, paint(color))
  pillar(-0.32, 0.94, -0.3, top + 0.03, trim, 0.07)
  pillar(hatch ? -1.66 : -1.5, 0.96, hatch ? -1.34 : -0.8, top, paint(color), 0.08)
  // Door lines, handles, mirrors, bumpers.
  for (const x of [-1, 1]) {
    for (const z of [0.62, -0.32, -1.12]) add(box(0.01, 0.5, 0.012), trim, x * 0.893, 0.66, z)
    for (const z of [0.0, -0.86]) add(box(0.03, 0.03, 0.16), chrome, x * 0.885, 0.84, z)
    add(box(0.17, 0.12, 0.1), paint(color), x * 0.96, 1.02, 0.72)
    add(box(0.04, 0.09, 2.2), trim, x * 0.9, 0.32, -0.05)
  }
  // Everything on the ends sits on the bevelled skin, 7 cm outside the outline.
  const E = L + 0.1
  add(box(1.42, 0.15, 0.08), trim, 0, 0.42, E)
  add(box(0.8, 0.11, 0.05), trim, 0, 0.6, E)
  add(box(0.76, 0.014, 0.06), chrome, 0, 0.62, E + 0.005)
  add(box(0.76, 0.014, 0.06), chrome, 0, 0.58, E + 0.005)
  add(box(1.42, 0.15, 0.08), trim, 0, 0.42, -E)
  add(box(1.1, 0.02, 0.05), chrome, 0, 0.7, -E - 0.02)
  for (const x of [-0.64, 0.64]) {
    const h = add(cached('lampF', () => new THREE.SphereGeometry(0.5, 14, 10)), head, x * 0.92, 0.64, L + 0.03)
    h.scale.set(0.34, 0.13, 0.16)
    h.rotation.y = x * 0.35
    add(box(0.32, 0.17, 0.05), trim, x * 0.9, 0.79, -E - 0.018)
    add(box(0.28, 0.055, 0.05), tail, x * 0.9, 0.825, -E - 0.03)
    add(box(0.28, 0.035, 0.05), tail, x * 0.9, 0.755, -E - 0.03)
    add(box(0.12, 0.045, 0.03), amber, x * 0.96, 0.5, E + 0.005)
  }
  add(cached('plate', () => new THREE.PlaneGeometry(0.46, 0.115)), plateMat(), 0, 0.44, E + 0.045)
  add(cached('plate', () => new THREE.PlaneGeometry(0.46, 0.115)), plateMat(), 0, 0.6, -E - 0.012).rotation.y = Math.PI
  wheel(-0.8, zf, R, 0.21)
  wheel(0.8, zf, R, 0.21)
  wheel(-0.8, zr, R, 0.21)
  wheel(0.8, zr, R, 0.21)
  const brake = add(box(1.36, 0.1, 0.05), stop, 0, 0.79, -E - 0.04)
  return { group, wheels, brake, radius: R }
}

/** Spins and steers the wheels, and lights the brake bar. */
export function driveWheels(c: CarMesh, dist: number, steer: number, braking: boolean) {
  c.wheels.forEach((w, i) => {
    w.children[0].rotation.x += dist / c.radius
    if (i < (c.wheels.length === 3 ? 1 : 2)) w.rotation.y += (steer - w.rotation.y) * 0.2
  })
  c.brake.visible = braking
}
