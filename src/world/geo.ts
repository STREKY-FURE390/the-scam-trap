/* Small helpers for building models and textures in code. */
import * as THREE from 'three'

/** Smoothstep that also works with a > b. */
export function smooth(a: number, b: number, v: number) {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Which of a person's colours a vertex uses. */
export const SLOT = { skin: 0, hair: 1, top: 2, trousers: 3, shoe: 4, white: 5, dark: 6, accent: 7, sole: 8 } as const

export interface Vert {
  x: number
  y: number
  z: number
  u: number
  v: number
  slot: number
  shade: number
  /** Up to two bones: [bone, weight, bone, weight]. */
  w?: [number, number, number, number]
}

/** Collects grids of points into one mesh. */
export class GeoBuilder {
  pos: number[] = []
  uv: number[] = []
  slot: number[] = []
  shade: number[] = []
  skinI: number[] = []
  skinW: number[] = []
  index: number[] = []
  private seams: [number, number][] = []

  /** rows x cols quads. A closed grid wraps around, with a doubled seam for the texture. */
  grid(rows: number, cols: number, closed: boolean, f: (i: number, j: number) => Vert, flip = false) {
    const n = closed ? cols + 1 : cols
    const base = this.pos.length / 3
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < n; j++) {
        const v = f(i, j)
        this.pos.push(v.x, v.y, v.z)
        this.uv.push(v.u, v.v)
        this.slot.push(v.slot)
        this.shade.push(v.shade)
        const w = v.w ?? [0, 1, 0, 0]
        this.skinI.push(w[0], w[2], 0, 0)
        this.skinW.push(w[1], w[3], 0, 0)
      }
    for (let i = 0; i < rows - 1; i++)
      for (let j = 0; j < n - 1; j++) {
        const a = base + i * n + j
        const b = a + n
        if (flip) this.index.push(a, a + 1, b, a + 1, b + 1, b)
        else this.index.push(a, b, a + 1, a + 1, b, b + 1)
      }
    if (closed) for (let i = 0; i < rows; i++) this.seams.push([base + i * n, base + i * n + n - 1])
  }

  build() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.skinI, 4))
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.skinW, 4))
    // Bare skin goes last, as its own group, so it can use a plain material.
    const cloth: number[] = []
    const skin: number[] = []
    for (let i = 0; i < this.index.length; i += 3) {
      const t = this.index.slice(i, i + 3)
      ;(t.every((k) => this.slot[k] === SLOT.skin) ? skin : cloth).push(...t)
    }
    g.setIndex([...cloth, ...skin])
    g.addGroup(0, cloth.length, 0)
    g.addGroup(cloth.length, skin.length, 1)
    g.computeVertexNormals()
    const n = g.getAttribute('normal') as THREE.BufferAttribute
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    for (const [i, j] of this.seams) {
      a.fromBufferAttribute(n, i).add(b.fromBufferAttribute(n, j)).normalize()
      n.setXYZ(i, a.x, a.y, a.z)
      n.setXYZ(j, a.x, a.y, a.z)
    }
    return { geo: g, slot: this.slot, shade: this.shade }
  }
}

export type Built = ReturnType<GeoBuilder['build']>

/** The same shape in someone else's colours. Everything but colour is shared on the GPU. */
export function recolour(b: Built, palette: THREE.Color[], split = false) {
  const g = new THREE.BufferGeometry()
  for (const k of Object.keys(b.geo.attributes)) g.setAttribute(k, b.geo.attributes[k])
  g.setIndex(b.geo.index)
  if (split) for (const q of b.geo.groups) g.addGroup(q.start, q.count, q.materialIndex)
  const c = new Uint8Array(b.slot.length * 3)
  for (let i = 0; i < b.slot.length; i++) {
    const p = palette[b.slot[i]]
    c[i * 3] = Math.min(255, p.r * b.shade[i] * 255)
    c[i * 3 + 1] = Math.min(255, p.g * b.shade[i] * 255)
    c[i * 3 + 2] = Math.min(255, p.b * b.shade[i] * 255)
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3, true))
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.3)
  return g
}

export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, opts: { data?: boolean; repeat?: boolean } = {}) {
  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  draw(cv.getContext('2d')!)
  const t = new THREE.CanvasTexture(cv)
  if (!opts.data) t.colorSpace = THREE.SRGBColorSpace
  if (opts.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  return t
}

/** Joins plain geometries into one, baking a colour into each. */
export function mergeColoured(parts: { geo: THREE.BufferGeometry; color: number; shade?: number }[]) {
  const pos: number[] = []
  const nor: number[] = []
  const col: number[] = []
  const c = new THREE.Color()
  for (const { geo, color, shade = 1 } of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo
    const p = g.getAttribute('position')
    const n = g.getAttribute('normal')
    c.set(color).multiplyScalar(shade)
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i))
      nor.push(n.getX(i), n.getY(i), n.getZ(i))
      col.push(c.r, c.g, c.b)
    }
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  return out
}

/** Gives a surface a little light of its own, in its own colour, so people stay readable in dark streets. */
/**
 * Many copies of one thing, split into squares of the city, so that the copies
 * behind you (or outside the shadow map) are never sent to the graphics chip.
 */
export function tiled(scene: THREE.Scene, geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], o: { shadow?: boolean; small?: boolean; colors?: number[]; tile?: number } = {}) {
  const size = o.tile ?? 62
  const groups = new Map<string, number[]>()
  list.forEach((m, i) => {
    const key = `${Math.floor(m.elements[12] / size)},${Math.floor(m.elements[14] / size)}`
    groups.set(key, [...(groups.get(key) ?? []), i])
  })
  const c = new THREE.Color()
  for (const ids of groups.values()) {
    const m = new THREE.InstancedMesh(geo, mat, ids.length)
    ids.forEach((id, i) => {
      m.setMatrixAt(i, list[id])
      if (o.colors) m.setColorAt(i, c.set(o.colors[id % o.colors.length]))
    })
    m.computeBoundingSphere()
    m.castShadow = !!o.shadow
    m.receiveShadow = true
    if (o.small) m.layers.set(1)
    scene.add(m)
  }
}

export function selfLit(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.085;')
  }
  return m
}
