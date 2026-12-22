/*
 * Everything in the city that does not move: sky, wet roads, pavements,
 * buildings with lit rooms, shop signs, rooftops, trees and street furniture.
 * Repeated objects are instanced, so the whole city is a few dozen draws.
 */
import * as THREE from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { BLOCK, GRID, HALF, ROAD, SIZE, blockMin, rng, roadCenter, type City, type Vec2 } from './city'
import { canvasTexture, mergeColoured, tiled } from './geo'
import type { Mood } from './moods'

export const FOG = 0x1b2236

export interface Post extends Vec2 {
  r: number
  /** Below eye level: never in the camera's way. */
  low?: boolean
}

export interface Scenery {
  /** Street lamp heads, for the moving real lights. */
  lamps: Vec2[]
  /** Thin solid things: poles, trunks, benches. */
  posts: Post[]
  sky: THREE.Mesh
  /** Set per frame. */
  uniforms: Uniforms
  setMood: (m: Mood) => void
  /** Turns the lamps near these points off (radius in metres), and the rest back on. */
  setDark: (spots: (Vec2 & { r: number })[]) => void
  /** Junctions whose signals are held red, as "i-j". */
  setSignals: (red: Set<string>) => void
  /** Hanging lights of every signal, for aiming. */
  signals: (Vec2 & { id: string })[]
  setReflection: (on: boolean) => void
  /** Puts the nearest buildings first in the draw order, so hidden ones cost almost nothing. */
  sortFor: (x: number, z: number) => void
  dispose: () => void
}

interface Uniforms {
  time: { value: number }
  reflect: { value: number }
  eye: { value: THREE.Vector3 }
  rain: { value: number }
  flash: { value: number }
  walls: { value: THREE.Color }
  /** x, z, radius, strength of each blackout. */
  dark: { value: THREE.Vector4[] }
}

type M4 = THREE.Matrix4
const at = (x: number, y: number, z: number, ry = 0, sx = 1, sy = sx, sz = sx): M4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, sy, sz))

export function buildScenery(scene: THREE.Scene, city: City): Scenery {
  const r = rng(5)
  for (let i = 0; i < 8; i++) r()
  const lamps: Vec2[] = []
  const posts: Post[] = []
  const uniforms: Uniforms = { time: { value: 0 }, reflect: { value: 1 }, eye: { value: new THREE.Vector3() }, rain: { value: 0 }, flash: { value: 0 }, walls: { value: new THREE.Color(0) }, dark: { value: [0, 1, 2].map(() => new THREE.Vector4()) } }
  const skyLook = { uFog: { value: new THREE.Color(FOG) }, uTop: { value: new THREE.Color(0x02030a) }, uGlow: { value: new THREE.Vector3() }, uGlowAt: { value: new THREE.Vector2(0, 1) }, uStars: { value: 0 }, uClouds: { value: 0.85 } }

  const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: M4[], shadow = false) => {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length))
    m.count = list.length
    list.forEach((x, i) => m.setMatrixAt(i, x))
    m.frustumCulled = false
    m.castShadow = shadow
    m.receiveShadow = true
    scene.add(m)
    return m
  }
  /** Layer 1 is drawn normally but left out of the road's mirror image. */
  const small = (m: THREE.Object3D) => m.layers.set(1)
  const std = (color: number, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
  const vcol = (roughness = 0.7, metalness = 0.1) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness })

  /* ───────── Sky ───────── */
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(400, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uTime: uniforms.time, uFlash: uniforms.flash, ...skyLook },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        varying vec3 vD; uniform float uTime; uniform float uFlash; uniform vec3 uFog; uniform vec3 uTop; uniform vec3 uGlow; uniform vec2 uGlowAt; uniform float uStars; uniform float uClouds;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.03+7.1; a*=0.5; } return s; }
        void main(){
          vec3 d = normalize(vD);
          float y = max(d.y, 0.0);
          vec3 col = mix(uFog, uTop, pow(y, 0.42));
          float side = 0.5 + 0.5 * dot(normalize(d.xz + 1e-5), uGlowAt);
          col += uGlow * exp(-y * 5.5) * (0.12 + 0.88 * side * side * side);
          // Stars: one bright point in some cells of a grid wrapped round the sky.
          vec2 sg = vec2(atan(d.x, d.z) * 60.0, d.y * 90.0);
          vec2 sc = fract(sg) - 0.5;
          float st = step(0.965, h(floor(sg))) * smoothstep(0.16, 0.0, length(sc)) * (0.6 + 0.4 * sin(uTime * 2.0 + h(floor(sg)) * 90.0));
          col += vec3(0.8, 0.85, 1.0) * st * uStars * smoothstep(0.12, 0.5, y);
          vec2 q = d.xz / (y + 0.16) * 1.3 + uTime * 0.006;
          float c = smoothstep(0.38, 0.8, fbm(q)) * smoothstep(0.02, 0.3, y);
          col = mix(col, uTop * 0.7 + uFog * 0.75 + uGlow * 0.3 * exp(-y * 2.5) * side, c * uClouds);
          col += vec3(0.55, 0.6, 0.9) * uFlash * (0.25 + c);
          vec3 md = normalize(vec3(0.42, 0.62, 0.3));
          float m = dot(d, md);
          col += vec3(0.75,0.8,0.95) * smoothstep(0.9993, 0.9996, m) * (1.0 - c * 0.7);
          col += vec3(0.10,0.12,0.18) * pow(max(m, 0.0), 260.0) + vec3(0.02,0.025,0.04) * pow(max(m,0.0), 18.0);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  )
  sky.renderOrder = 5 // last of the solid things, so only visible sky is shaded
  sky.frustumCulled = false
  scene.add(sky)

  /* ───────── Roads: worn asphalt with puddles that mirror the city ───────── */
  const TILE = 14
  const asphalt = canvasTexture(1024, 1024, (g) => {
    g.fillStyle = '#4b4d51'
    g.fillRect(0, 0, 1024, 1024)
    for (let i = 0; i < 60000; i++) {
      const v = Math.floor(40 + r() * 90)
      g.fillStyle = `rgba(${v},${v},${v + 3},0.5)`
      g.fillRect(r() * 1024, r() * 1024, 1 + r() * 2, 1 + r() * 2)
    }
    for (let i = 0; i < 12; i++) {
      g.fillStyle = `rgba(${r() < 0.5 ? '20,21,24' : '95,96,98'},0.14)`
      g.fillRect(r() * 1024, r() * 1024, 60 + r() * 260, 50 + r() * 200)
    }
    g.lineWidth = 1.6
    for (let i = 0; i < 22; i++) {
      g.strokeStyle = 'rgba(12,12,14,0.6)'
      g.beginPath()
      let x = r() * 1024
      let y = r() * 1024
      g.moveTo(x, y)
      for (let k = 0; k < 14; k++) g.lineTo((x += (r() - 0.5) * 60), (y += (r() - 0.35) * 44))
      g.stroke()
    }
  }, { repeat: true })
  asphalt.repeat.set((SIZE + 320) / TILE, (SIZE + 320) / TILE)
  const mirror = new Reflector(new THREE.PlaneGeometry(SIZE + 320, SIZE + 320), { textureWidth: 640, textureHeight: 480, clipBias: 0.01, multisample: 0 })
  const reflection = mirror.getRenderTarget()
  const textureMatrix = (mirror.material as THREE.ShaderMaterial).uniforms.textureMatrix
  ;(mirror.material as THREE.Material).dispose()
  const road = new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.72, metalness: 0, envMapIntensity: 0.4 })
  road.onBeforeCompile = (s) => {
    s.uniforms.tMirror = { value: reflection.texture }
    s.uniforms.uMirror = textureMatrix
    s.uniforms.uTime = uniforms.time
    s.uniforms.uReflect = uniforms.reflect
    s.uniforms.uRain = uniforms.rain
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uMirror; varying vec4 vM; varying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvM = uMirror * vec4(position, 1.0); vW = (modelMatrix * vec4(position, 1.0)).xyz;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tMirror; uniform float uTime; uniform float uReflect; uniform float uRain; varying vec4 vM; varying vec3 vW;
        float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float nn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x), mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x), f.y); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float wet = nn(vW.xz * 0.16) * 0.65 + nn(vW.xz * 0.47) * 0.35;
        float pool = smoothstep(0.56, 0.66, wet);
        diffuseColor.rgb *= mix(0.62, 0.3, pool);
        roughnessFactor = mix(0.62, 0.12, pool);`)
      .replace('#include <opaque_fragment>', `
        vec2 rip = vec2(0.0);
        for (int k = 0; k < 2; k++) {
          vec2 c = vW.xz * (1.5 + float(k) * 0.8) + float(k) * 3.7;
          vec2 id = floor(c); vec2 q = fract(c) - 0.5 - (vec2(hh(id), hh(id + 9.1)) - 0.5) * 0.5;
          float age = fract(uTime * 1.1 + hh(id + 4.0)); float l = length(q);
          rip += normalize(q + 0.0001) * sin((l - age * 0.45) * 60.0) * exp(-abs(l - age * 0.45) * 26.0) * (1.0 - age);
        }
        float away = length(cameraPosition - vW);
        vec2 grain = vec2(nn(vW.xz * 38.0), nn(vW.xz * 38.0 + 31.0)) - 0.5;
        grain *= vec2(1.0, 2.2) / (1.0 + away * 0.05);
        vec2 uvM = vM.xy / vM.w + grain * mix(0.03, 0.0015, pool) + rip * 0.007 * uRain * pool / (1.0 + away * 0.12);
        float sp = mix(0.035, 0.002, pool);
        vec3 mir = texture2D(tMirror, uvM).rgb * 0.34 + texture2D(tMirror, uvM + vec2(0.0, sp)).rgb * 0.24 + texture2D(tMirror, uvM - vec2(0.0, sp)).rgb * 0.24 + texture2D(tMirror, uvM + vec2(sp * 0.4, sp * 2.0)).rgb * 0.18;
        float fres = pow(1.0 - clamp(normalize(cameraPosition - vW).y, 0.0, 1.0), 3.0);
        outgoingLight += min(mir, vec3(3.0)) * uReflect * mix(0.07 + 0.3 * fres, 0.28 + 0.65 * fres, pool);
        #include <opaque_fragment>`)
  }
  mirror.material = road as unknown as THREE.ShaderMaterial
  mirror.rotation.x = -Math.PI / 2
  mirror.receiveShadow = true
  mirror.renderOrder = 4 // the dearest surface to shade, so drawn after whatever may cover it
  scene.add(mirror)
  const mirrorPass = mirror.onBeforeRender

  // Road paint.
  const junction = (a: number) => Array.from({ length: GRID + 1 }, (_, q) => roadCenter(q)).some((c) => Math.abs(a - c) < ROAD / 2 + 1)
  const dashes: M4[] = []
  const edges: M4[] = []
  for (let k = 0; k <= GRID; k++)
    for (let a = -HALF + 4; a < HALF; a += 9) {
      if (junction(a)) continue
      dashes.push(at(roadCenter(k), 0.012, a), at(a, 0.012, roadCenter(k), Math.PI / 2))
    }
  for (let k = 0; k <= GRID; k++)
    for (let i = 0; i < GRID; i++)
      for (const s of [-1, 1]) {
        const c = blockMin(i) + BLOCK / 2
        edges.push(at(roadCenter(k) + s * (ROAD / 2 - 0.45), 0.011, c), at(c, 0.011, roadCenter(k) + s * (ROAD / 2 - 0.45), Math.PI / 2))
      }
  const worn = canvasTexture(128, 128, (g) => {
    g.fillStyle = '#c9ccd0'
    g.fillRect(0, 0, 128, 128)
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(50,52,56,${r() * 0.5})`
      g.fillRect(r() * 128, r() * 128, 1 + r() * 5, 1 + r() * 4)
    }
  })
  const lineMat = new THREE.MeshStandardMaterial({ map: worn, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 })
  const flat = (w: number, d: number) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2)
  inst(flat(0.2, 3.4), lineMat, dashes)
  inst(flat(0.12, BLOCK - 7), lineMat, edges)
  const zebra: M4[] = []
  for (let i = 0; i <= GRID; i++)
    for (let j = 0; j <= GRID; j++)
      for (const s of [-1, 1])
        for (let q = -5; q <= 5; q++) {
          const o = s * (ROAD / 2 + 2)
          zebra.push(at(roadCenter(i) + q * 1.12, 0.012, roadCenter(j) + o), at(roadCenter(i) + o, 0.012, roadCenter(j) + q * 1.12, Math.PI / 2))
        }
  inst(flat(0.56, 2.6), lineMat, zebra)
  // Manhole covers.
  const covers: M4[] = []
  for (let i = 0; i < 46; i++) {
    const k = roadCenter(Math.floor(r() * (GRID + 1))) + (r() < 0.5 ? -1.7 : 1.7)
    const a = (r() - 0.5) * SIZE
    if (!junction(a)) covers.push(r() < 0.5 ? at(k, 0.012, a) : at(a, 0.012, k))
  }
  inst(new THREE.CircleGeometry(0.38, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({
    color: 0x6a6c70, metalness: 0.7, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -2,
    map: canvasTexture(128, 128, (g) => {
      g.fillStyle = '#777'
      g.fillRect(0, 0, 128, 128)
      g.fillStyle = '#333'
      for (let x = 0; x < 9; x++) for (let y = 0; y < 9; y++) if ((x + y) % 2) g.fillRect(x * 14 + 2, y * 14 + 2, 10, 10)
      g.strokeStyle = '#222'
      g.lineWidth = 8
      g.beginPath()
      g.arc(64, 64, 58, 0, 7)
      g.stroke()
    }),
  }), covers)

  /* ───────── Pavements and parks ───────── */
  const paving = canvasTexture(512, 512, (g) => {
    g.fillStyle = '#3c3d40'
    g.fillRect(0, 0, 512, 512)
    for (let x = 0; x < 4; x++)
      for (let y = 0; y < 8; y++) {
        const v = 104 + r() * 34
        g.fillStyle = `rgb(${v},${v - 2},${v - 5})`
        g.fillRect(x * 128 + (y % 2) * 64 + 2, y * 64 + 2, 124, 60)
        g.fillRect(x * 128 + (y % 2) * 64 - 510, y * 64 + 2, 124, 60)
      }
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = r() < 0.6 ? 'rgba(20,20,22,0.18)' : 'rgba(210,205,200,0.12)'
      g.fillRect(r() * 512, r() * 512, 1 + r() * 2, 1 + r() * 2)
    }
    for (let i = 0; i < 14; i++) {
      const q = g.createRadialGradient(0, 0, 0, 0, 0, 1)
      q.addColorStop(0, 'rgba(15,15,18,0.35)')
      q.addColorStop(1, 'rgba(15,15,18,0)')
      g.save()
      g.translate(r() * 512, r() * 512)
      g.scale(20 + r() * 60, 20 + r() * 40)
      g.fillStyle = q
      g.fillRect(-1, -1, 2, 2)
      g.restore()
    }
  }, { repeat: true })
  paving.repeat.set(BLOCK / 4, BLOCK / 4)
  const walkTop = new THREE.MeshStandardMaterial({ map: paving, roughness: 0.42, metalness: 0, envMapIntensity: 0.55 })
  const kerb = std(0x85868a, 0.7)
  const blocks: M4[] = []
  for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) blocks.push(at(blockMin(i) + BLOCK / 2, 0.06, blockMin(j) + BLOCK / 2))
  inst(new THREE.BoxGeometry(BLOCK, 0.12, BLOCK), [kerb, kerb, walkTop, kerb, kerb, kerb] as unknown as THREE.Material, blocks)
  const kerbTops: M4[] = []
  for (const b of blocks) {
    const p = new THREE.Vector3().setFromMatrixPosition(b)
    for (const s of [-1, 1]) kerbTops.push(at(p.x + s * (BLOCK / 2 - 0.11), 0.115, p.z), at(p.x, 0.115, p.z + s * (BLOCK / 2 - 0.11), Math.PI / 2))
  }
  inst(new THREE.BoxGeometry(0.24, 0.03, BLOCK), kerb, kerbTops)

  const grassTex = canvasTexture(512, 512, (g) => {
    g.fillStyle = '#2c4a26'
    g.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 26000; i++) {
      g.strokeStyle = `rgba(${40 + r() * 50},${80 + r() * 70},${30 + r() * 30},0.5)`
      const x = r() * 512
      const y = r() * 512
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + (r() - 0.5) * 4, y - 3 - r() * 6)
      g.stroke()
    }
  }, { repeat: true })
  grassTex.repeat.set(9, 9)
  const lawn = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.95 })
  const gravel = std(0x8a7a64, 0.95)
  const trunks: M4[] = []
  const crowns: M4[] = []
  const hedges: M4[] = []
  const benches: M4[] = []
  const bench = (x: number, z: number, ry: number) => {
    benches.push(at(x, 0.15, z, ry))
    posts.push({ x: x + Math.cos(ry) * 0.5, z: z - Math.sin(ry) * 0.5, r: 0.32, low: true }, { x: x - Math.cos(ry) * 0.5, z: z + Math.sin(ry) * 0.5, r: 0.32, low: true })
  }
  for (const p of city.parks) {
    const g = new THREE.Mesh(new THREE.BoxGeometry(BLOCK - 8, 0.06, BLOCK - 8), lawn)
    g.position.set(p.x, 0.15, p.z)
    g.receiveShadow = true
    scene.add(g)
    for (const q of [0, 1]) {
      const path = new THREE.Mesh(new THREE.BoxGeometry(q ? 3 : BLOCK - 8, 0.02, q ? BLOCK - 8 : 3), gravel)
      path.position.set(p.x, 0.183 + q * 0.002, p.z)
      path.receiveShadow = true
      scene.add(path)
    }
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 0.02, 40), gravel)
    plaza.position.set(p.x, 0.187, p.z)
    scene.add(plaza)
    // Fountain in the middle.
    const basin = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [2.1, 0], [2.2, 0.5], [2.0, 0.55], [1.9, 0.3], [0.3, 0.3], [0.22, 1.2], [0.8, 1.35], [0.75, 1.42], [0, 1.4]].map(([a, b]) => new THREE.Vector2(a, b)), 32), std(0x9a968e, 0.6))
    basin.position.set(p.x, 0.18, p.z)
    basin.castShadow = basin.receiveShadow = true
    scene.add(basin)
    posts.push({ x: p.x, z: p.z, r: 2.2 })
    for (let i = 0; i < 16; i++) {
      let x = p.x + (r() - 0.5) * (BLOCK - 12)
      let z = p.z + (r() - 0.5) * (BLOCK - 12)
      if (Math.abs(x - p.x) < 2.6) x = p.x + Math.sign(x - p.x || 1) * (3.4 + r() * 2)
      if (Math.abs(z - p.z) < 2.6) z = p.z + Math.sign(z - p.z || 1) * (3.4 + r() * 2)
      const s = 0.85 + r() * 0.6
      trunks.push(at(x, 0.15, z, r() * 6, s))
      crowns.push(at(x, 0.15, z, r() * 6, s, s * (0.9 + r() * 0.3), s))
      posts.push({ x, z, r: 0.28 * s })
    }
    for (const s of [-1, 1]) {
      bench(p.x + s * 3.9, p.z + 2.6 * s, (s * Math.PI) / 2)
      for (const t of [-1, 1]) {
        for (let k = 0; k < 7; k++) hedges.push(at(p.x + s * (2.4 + k * 2.2), 0.45, p.z + t * (BLOCK / 2 - 4.5), r(), 1.25, 0.62, 0.62), at(p.x + t * (BLOCK / 2 - 4.5), 0.45, p.z + s * (2.4 + k * 2.2), Math.PI / 2 + r() * 0.2, 1.25, 0.62, 0.62))
      }
    }
  }
  tiled(scene, treeTrunk(), std(0x4a382a, 0.95), trunks, { shadow: true })
  const leafMat = new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide, alphaTest: 0.45, roughness: 0.85,
    map: canvasTexture(256, 256, (g) => {
      for (let i = 0; i < 190; i++) {
        g.save()
        const a = r() * 6.28
        const d = Math.sqrt(r()) * 108
        g.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d)
        g.rotate(r() * 6.28)
        g.fillStyle = `rgb(${38 + r() * 50},${82 + r() * 66},${30 + r() * 30})`
        g.beginPath()
        g.ellipse(0, 0, 13 + r() * 8, 5 + r() * 3, 0, 0, 7)
        g.fill()
        g.restore()
      }
    }),
  })
  tiled(scene, treeCrown(r), leafMat, crowns, { shadow: true })
  tiled(scene, clumps(14, 0.9, r), leafMat, hedges, { shadow: true, small: true })
  tiled(scene, benchGeo(), vcol(0.7, 0.1), benches, { shadow: true, small: true })

  /* ───────── Buildings ───────── */
  const facade = facadeMaterial(uniforms)
  const bs = city.buildings
  const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), facade, bs.length)
  walls.frustumCulled = false
  const c = new THREE.Color()
  const parapets: M4[] = []
  const tanks: M4[] = []
  const units: M4[] = []
  const masts: M4[] = []
  const sheds: M4[] = []
  const awnings: M4[] = []
  const awningColors: number[] = []
  const signs: { x: number; y: number; z: number; ry: number; w: number; k: number }[] = []
  const walltones = [0x9d8b78, 0x86807a, 0xa3765c, 0x7e8a94, 0xb3a58c, 0x6d7480, 0x9a6f5f]
  bs.forEach((b, i) => {
    walls.setMatrixAt(i, at(b.x, b.h / 2, b.z, 0, b.w, b.h, b.d))
    walls.setColorAt(i, c.set(walltones[Math.floor(b.hue * walltones.length * 0.999)]))
    for (const s of [-1, 1]) {
      parapets.push(at(b.x + s * (b.w / 2 - 0.05), b.h + 0.45, b.z, 0, 0.3, 0.9, b.d + 0.4), at(b.x, b.h + 0.45, b.z + s * (b.d / 2 - 0.05), 0, b.w + 0.4, 0.9, 0.3))
    }
    if (b.neon !== null)
      for (const s of [-1, 1]) {
        neonStrips.push({ m: at(b.x + s * (b.w / 2 + 0.12), b.h - 0.6, b.z, 0, 0.1, 0.16, b.d + 0.3), c: b.neon }, { m: at(b.x, b.h - 0.6, b.z + s * (b.d / 2 + 0.12), 0, b.w + 0.3, 0.16, 0.1), c: b.neon })
      }
    const spot = () => [b.x + (r() - 0.5) * (b.w - 4), b.z + (r() - 0.5) * (b.d - 4)] as const
    const n = 1 + Math.floor(r() * 3)
    for (let k = 0; k < n; k++) {
      const [x, z] = spot()
      tanks.push(at(x, b.h, z, r() * 6, 0.8 + r() * 0.5))
    }
    const [sx, sz] = spot()
    sheds.push(at(sx, b.h + 1.3, sz, 0, 3, 2.6, 3))
    if (b.h > 26 || r() < 0.25) {
      const [x, z] = spot()
      masts.push(at(x, b.h, z, r(), 1, 0.7 + r() * 0.9, 1))
    }
    // The four faces: shop signs and awnings at street level, AC units higher up.
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const half = nx ? b.w / 2 : b.d / 2
      const len = nx ? b.d : b.w
      const ry = Math.atan2(nx, nz)
      const place = (u: number, out: number) => ({ x: b.x + nx * (half + out) + nz * u, z: b.z + nz * (half + out) - nx * u })
      const door = city.hideouts.find((h) => h.building === b.id)?.door
      const shops = Math.max(1, Math.round(len / 7))
      for (let k = 0; k < shops; k++) {
        const u = ((k + 0.5) / shops - 0.5) * len
        const p = place(u, 0.14)
        if (door && Math.hypot(door.x - p.x, door.z - p.z) < 3.2) continue
        if (r() < 0.72) signs.push({ ...p, y: 3.52, ry, w: Math.min(5.4, len / shops - 0.7), k: Math.floor(r() * SHOPS.length) })
        if (r() < 0.42) {
          const q = place(u, 0.62)
          awnings.push(at(q.x, 2.98, q.z, ry, Math.min(5.2, len / shops - 0.8), 1, 1))
          awningColors.push([0x7d2b2b, 0x23504a, 0x8a6a2a, 0x2c3f66, 0x5b5b60][Math.floor(r() * 5)])
        }
      }
      for (let f = 1; f < Math.floor((b.h - 5) / 3.2); f++) {
        const slots = Math.max(1, Math.floor(len / 2.6))
        for (let k = 0; k < slots; k++)
          if (r() < 0.1) {
            const p = place(((k + 1) / slots - 0.5) * len * 0.98, 0.22)
            units.push(at(p.x, 4.35 + f * 3.2, p.z, ry))
          }
      }
    }
  })
  scene.add(walls)
  inst(new THREE.BoxGeometry(1, 1, 1), std(0x77736d, 0.85), parapets)
  inst(new THREE.BoxGeometry(1, 1, 1), std(0x5f5d5b, 0.9), sheds)
  tiled(scene, tankGeo(), vcol(0.6, 0.05), tanks, { small: true, tile: 90 })
  inst(mastGeo(), vcol(0.5, 0.6), masts)
  tiled(scene, acGeo(), vcol(0.6, 0.2), units, { small: true })
  const aw = inst(awningGeo(), new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }), awnings, true)
  awningColors.forEach((k, i) => aw.setColorAt(i, c.set(k)))
  const strips = inst(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), neonStrips.map((q) => q.m))
  neonStrips.forEach((q, i) => strips.setColorAt(i, c.set([0x36e2ff, 0xff4fa3, 0xffb547][q.c]).multiplyScalar(2.2)))
  neonStrips.length = 0
  buildSigns(scene, signs)

  /* ───────── Skyline beyond the city ───────── */
  const far: M4[] = []
  const farTones: number[] = []
  for (let ring = 0; ring < 2; ring++)
    for (let a = -HALF - 60; a < HALF + 60; a += 26)
      for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (Array.from({ length: GRID + 1 }, (_, q) => roadCenter(q)).some((q) => Math.abs(q - a) < 19)) continue
        const off = HALF + 24 + ring * 34 + r() * 8
        const h = (14 + r() * 40) * (1 + ring * 0.5)
        far.push(at(nx * off + nz * a, h / 2, nz * off + nx * a, 0, 16 + r() * 8, h, 16 + r() * 8))
        farTones.push(walltones[Math.floor(r() * walltones.length)])
      }
  const skyline = inst(new THREE.BoxGeometry(1, 1, 1), facade, far)
  farTones.forEach((k, i) => skyline.setColorAt(i, c.set(k)))
  // Barriers that mark where the playable streets end.
  const barriers: M4[] = []
  for (let a = -HALF + 2; a < HALF; a += 4)
    for (const s of [-1, 1]) {
      if (!junction(a)) barriers.push(at(a, 0, s * (HALF + 0.4)), at(s * (HALF + 0.4), 0, a, Math.PI / 2))
    }
  small(inst(barrierGeo(), vcol(0.8, 0), barriers))

  /* ───────── Street lamps, cables, bins, signals ───────── */
  const poles: M4[] = []
  const pools: M4[] = []
  const glows: M4[] = []
  const wires: number[] = []
  const bins: M4[] = []
  for (let i = 0; i < GRID; i++)
    for (let j = 0; j < GRID; j++) {
      const x0 = blockMin(i)
      const z0 = blockMin(j)
      const spots: [number, number, number][] = [[x0 + 0.6, z0 + 14, -Math.PI / 2], [x0 + BLOCK - 0.6, z0 + 30, Math.PI / 2], [x0 + 30, z0 + 0.6, Math.PI], [x0 + 14, z0 + BLOCK - 0.6, 0]]
      for (const [x, z, ry] of spots) {
        const hx = x + Math.sin(ry) * 1.5
        const hz = z + Math.cos(ry) * 1.5
        poles.push(at(x, 0.1, z, ry))
        lamps.push({ x: hx, z: hz })
        posts.push({ x, z, r: 0.16 })
        glows.push(at(hx, 6.27, hz))
        pools.push(at(hx, 0.02, hz), at(x - Math.sin(ry) * 1.4, 0.135, z - Math.cos(ry) * 1.4, 0, 0.8))
      }
      if (j < GRID - 1) wire(wires, x0 + 0.6, z0 + 14, x0 + 0.6, z0 + 14 + BLOCK + ROAD, 7.0)
      if (i < GRID - 1) wire(wires, x0 + 30, z0 + 0.6, x0 + 30 + BLOCK + ROAD, z0 + 0.6, 7.0)
      for (const [x, z] of [[x0 + 1, z0 + 20], [x0 + 22, z0 + BLOCK - 1]]) {
        bins.push(at(x, 0.12, z, r()))
        posts.push({ x, z, r: 0.3, low: true })
      }
      if (!city.parks.some((p) => Math.abs(p.x - x0 - BLOCK / 2) < 1 && Math.abs(p.z - z0 - BLOCK / 2) < 1) && r() < 0.55) bench(x0 + BLOCK - 0.75, z0 + 19, -Math.PI / 2)
    }
  inst(lampGeo(), vcol(0.45, 0.5), poles, true)
  const lampHeads = inst(new THREE.BoxGeometry(0.3, 0.05, 0.62), new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 3.0, 1.7) }), glows)
  const pool = canvasTexture(128, 128, (g) => {
    const q = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    q.addColorStop(0, 'rgba(255,196,120,0.5)')
    q.addColorStop(0.35, 'rgba(255,186,110,0.24)')
    q.addColorStop(1, 'rgba(255,180,100,0)')
    g.fillStyle = q
    g.fillRect(0, 0, 128, 128)
  })
  const lampPools = inst(flat(15, 15), new THREE.MeshBasicMaterial({ map: pool, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55, polygonOffset: true, polygonOffsetFactor: -4 }), pools)
  const halo = canvasTexture(64, 64, (g) => {
    const q = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    q.addColorStop(0, 'rgba(255,214,150,0.6)')
    q.addColorStop(0.3, 'rgba(255,190,110,0.16)')
    q.addColorStop(1, 'rgba(255,180,100,0)')
    g.fillStyle = q
    g.fillRect(0, 0, 64, 64)
  })
  const hp = new THREE.BufferGeometry()
  hp.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap((l) => [l.x, 6.2, l.z]), 3))
  const halos = new THREE.Points(hp, new THREE.PointsMaterial({ map: halo, size: 3.4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
  halos.frustumCulled = false
  scene.add(halos)
  const wg = new THREE.BufferGeometry()
  wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3))
  scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x0a0c10 })))
  small(inst(binGeo(), vcol(0.6, 0.2), bins, true))

  // Amber signals on two corners of every inner junction.
  const signals: M4[] = []
  const blink: M4[] = []
  const hanging: (Vec2 & { id: string })[] = []
  for (let i = 1; i < GRID; i++)
    for (let j = 1; j < GRID; j++) {
      for (const s of [1, -1]) {
        const x = roadCenter(i) + s * (ROAD / 2 + 0.5)
        const z = roadCenter(j) - s * (ROAD / 2 + 0.5)
        const ry = s > 0 ? -Math.PI / 2 : Math.PI / 2
        signals.push(at(x, 0.1, z, ry))
        posts.push({ x, z, r: 0.16 })
        blink.push(at(x + Math.sin(ry) * 2.7, 5.05, z + Math.cos(ry) * 2.7, 0))
        hanging.push({ id: `${i}-${j}`, x: x + Math.sin(ry) * 2.7, z: z + Math.cos(ry) * 2.7 })
      }
    }
  tiled(scene, signalGeo(), vcol(0.5, 0.4), signals, { shadow: true })
  const bulbs = inst(new THREE.SphereGeometry(0.115, 10, 8), new THREE.MeshBasicMaterial(), blink)
  let red = new Set<string>()
  let shown = ''
  const showBulbs = () => {
    const on = uniforms.time.value % 1.2 < 0.6
    const key = `${on}${[...red].join()}`
    if (key === shown) return
    shown = key
    hanging.forEach((q, i) => {
      const held = red.has(q.id)
      bulbs.setMatrixAt(i, held ? at(q.x, 5.25, q.z, 0, 1.7) : blink[i])
      bulbs.setColorAt(i, held ? c.setRGB(6, 0.25, 0.3) : c.setRGB(4, 1.7, 0.2).multiplyScalar(on ? 1 : 0.06))
    })
    bulbs.instanceMatrix.needsUpdate = true
    bulbs.instanceColor!.needsUpdate = true
  }
  showBulbs()
  bulbs.onBeforeRender = showBulbs

  let out = ''
  const setDark = (spots: (Vec2 & { r: number })[]) => {
    const key = spots.map((q) => `${q.x},${q.z}`).join('|')
    uniforms.dark.value.forEach((v, i) => (spots[i] ? v.set(spots[i].x, spots[i].z, spots[i].r, 1) : v.set(0, 0, 1, 0)))
    if (key === out) return
    out = key
    const zero = new THREE.Matrix4().makeScale(0, 0, 0)
    const hpos = hp.getAttribute('position') as THREE.BufferAttribute
    lamps.forEach((l, i) => {
      const off = spots.some((q) => Math.hypot(q.x - l.x, q.z - l.z) < q.r)
      lampHeads.setMatrixAt(i, off ? zero : glows[i])
      for (const k of [i * 2, i * 2 + 1]) lampPools.setMatrixAt(k, off ? zero : pools[k])
      hpos.setY(i, off ? -50 : 6.2)
    })
    lampHeads.instanceMatrix.needsUpdate = lampPools.instanceMatrix.needsUpdate = hpos.needsUpdate = true
  }

  const setMood = (m: Mood) => {
    const fog = scene.fog as THREE.FogExp2
    fog.color.set(m.fog)
    fog.density = m.density
    ;(scene.background as THREE.Color).set(m.fog)
    skyLook.uFog.value.set(m.fog)
    skyLook.uTop.value.set(m.zenith)
    const g = c.set(m.glow)
    skyLook.uGlow.value.set(g.r, g.g, g.b).multiplyScalar(m.glowPower)
    skyLook.uGlowAt.value.set(Math.sin(m.glowAt), Math.cos(m.glowAt))
    skyLook.uStars.value = m.stars
    skyLook.uClouds.value = m.clouds
    uniforms.rain.value = m.rain
    uniforms.walls.value.set(m.sky).multiplyScalar(m.walls)
  }

  const sortable = [walls, skyline].map((mesh) => ({ mesh, m: (mesh.instanceMatrix.array as Float32Array).slice(), c: (mesh.instanceColor!.array as Float32Array).slice(), order: Array.from({ length: mesh.count }, (_, i) => i) }))
  const sortFor = (x: number, z: number) => {
    for (const { mesh, m, c, order } of sortable) {
      const d = (i: number) => Math.max(Math.abs(m[i * 16 + 12] - x) - m[i * 16] / 2, Math.abs(m[i * 16 + 14] - z) - m[i * 16 + 10] / 2)
      order.sort((a, b) => d(a) - d(b))
      order.forEach((from, to) => {
        mesh.instanceMatrix.array.set(m.subarray(from * 16, from * 16 + 16), to * 16)
        mesh.instanceColor!.array.set(c.subarray(from * 3, from * 3 + 3), to * 3)
      })
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.needsUpdate = true
    }
  }

  return {
    sortFor,
    setMood,
    setDark,
    setSignals: (next) => (red = next),
    signals: hanging,
    lamps,
    posts,
    sky,
    uniforms,
    setReflection(on) {
      mirror.onBeforeRender = on ? mirrorPass : () => {}
      uniforms.reflect.value = on ? 1 : 0
    },
    dispose: () => mirror.dispose(),
  }
}

const neonStrips: { m: M4; c: number }[] = []

/* ───────── Facades: windows with rooms behind them ───────── */

function facadeMaterial(u: Uniforms) {
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: u.time, uWalls: u.walls, uFlash: u.flash, uDark: u.dark },
    vertexShader: `
      #include <common>
      #include <fog_pars_vertex>
      varying vec3 vP; varying vec3 vL; varying vec3 vN; varying vec3 vTint; varying vec3 vSize; varying float vId;
      void main() {
        vSize = vec3(instanceMatrix[0][0], instanceMatrix[1][1], instanceMatrix[2][2]);
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vP = wp.xyz; vL = position; vN = normal; vTint = instanceColor;
        vId = fract(instanceMatrix[3][0] * 0.137 + instanceMatrix[3][2] * 0.731);
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <fog_pars_fragment>
      uniform float uTime; uniform vec3 uWalls; uniform float uFlash; uniform vec4 uDark[3];
      varying vec3 vP; varying vec3 vL; varying vec3 vN; varying vec3 vTint; varying vec3 vSize; varying float vId;
      float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h1(i), h1(i+vec2(1,0)), f.x), mix(h1(i+vec2(0,1)), h1(i+vec2(1,1)), f.x), f.y); }
      // 1 inside [a, b], softened by the pixel size so far walls do not shimmer.
      float band(float x, float a, float b, float w) { return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
      vec3 room(vec2 f, vec3 ray, vec2 size, float depth, vec2 id, float on) {
        // March into a box-shaped room behind the glass.
        vec3 p = vec3(f * size, 0.0);
        vec3 inv = 1.0 / (abs(ray) + 1e-4);
        float tx = (ray.x > 0.0 ? size.x - p.x : p.x) * inv.x;
        float ty = (ray.y > 0.0 ? size.y - p.y : p.y) * inv.y;
        float tz = depth * inv.z;
        float t = min(tx, min(ty, tz));
        vec3 q = p + ray * t;
        float s = h1(id + 3.3);
        vec3 paint = mix(vec3(0.62, 0.5, 0.36), mix(vec3(0.42, 0.52, 0.55), vec3(0.6, 0.42, 0.38), step(0.5, s)), step(0.35, s));
        vec3 col = paint;
        if (t == ty) col = ray.y > 0.0 ? vec3(0.85) : vec3(0.28, 0.2, 0.14);
        else if (t == tz) {
          col = paint * 0.85;
          col = mix(col, vec3(0.2, 0.13, 0.09), step(q.x, size.x * (0.25 + 0.3 * s)) * step(q.y, size.y * (0.3 + 0.25 * h1(id + 8.0))));
          col = mix(col, vec3(0.75, 0.6, 0.45) * h1(id + 5.0), band(q.x, size.x * 0.62, size.x * 0.85, 0.02) * band(q.y, size.y * 0.45, size.y * 0.7, 0.02));
        }
        float lamp = 1.0 / (0.55 + 0.5 * dot(q - vec3(size.x * 0.5, size.y * 0.92, depth * 0.5), q - vec3(size.x * 0.5, size.y * 0.92, depth * 0.5)));
        float r = h1(id);
        vec3 tone = r > 0.8 ? vec3(0.62, 0.85, 1.15) : r > 0.45 ? vec3(1.2, 0.86, 0.52) : vec3(1.15, 0.72, 0.36);
        if (h1(id + 12.0) > 0.93) tone = mix(vec3(0.3, 0.5, 1.2), vec3(0.8, 0.8, 1.1), ns(vec2(uTime * 5.0, s * 90.0)));
        return col * tone * (0.35 + 1.25 * lamp) * on;
      }
      void main() {
        vec3 col;
        vec3 moon = normalize(vec3(0.42, 0.62, 0.3));
        if (abs(vN.y) > 0.5) {
          col = vec3(0.10, 0.10, 0.11) * (0.6 + 0.4 * ns(vP.xz * 1.7)) * (0.5 + 0.5 * ns(vP.xz * 0.3));
        } else {
          bool sx = abs(vN.x) > 0.5;
          float len = sx ? vSize.z : vSize.x;
          float u = ((sx ? vL.z : vL.x) + 0.5) * len;
          vec3 V = vP - cameraPosition;
          // Ray in wall space: along the wall, up, into the building.
          vec3 ray = normalize(vec3(sx ? V.z : V.x, V.y, abs(sx ? V.x : V.z)));
          float px = max(fwidth(u), fwidth(vP.y));
          float style = fract(vId * 7.0);
          float grime = ns(vec2(u * 0.7, vP.y * 0.16)) * 0.6 + ns(vec2(u * 3.1, vP.y * 2.7)) * 0.4;
          vec3 wall = vTint * vTint * (0.72 + 0.42 * grime);
          wall *= 1.0 - 0.35 * smoothstep(0.55, 1.0, ns(vec2(u * 2.3, vP.y * 0.05))) * smoothstep(0.0, 6.0, vSize.y - vP.y + 3.0);
          if (style > 0.66) {
            // Brick courses.
            float row = floor(vP.y / 0.16);
            vec2 b = vec2(u / 0.42 + mod(row, 2.0) * 0.5, vP.y / 0.16);
            vec2 fb = fract(b);
            float mortar = 1.0 - band(fb.x, 0.05, 0.95, 0.03) * band(fb.y, 0.1, 0.9, 0.06);
            wall *= mix(1.0, (0.78 + 0.44 * h1(floor(b))) * (1.0 - 0.4 * mortar), 1.0 - smoothstep(0.03, 0.12, px));
          }
          float ground = 3.9;
          vec3 lit = vec3(0.0);
          float sheen = pow(1.0 - clamp(ray.z, 0.0, 1.0), 3.0);
          if (vP.y > ground) {
            float n = max(1.0, floor(len / (style < 0.3 ? 2.0 : 2.6)));
            float cw = len / n;
            float fl = 3.2;
            vec2 g = vec2(u / cw, (vP.y - ground) / fl);
            vec2 id = floor(g) + vec2(sx ? sign(vN.x) * 40.0 : sign(vN.z) * 80.0, vId * 500.0);
            vec2 f = fract(g);
            vec2 m = style < 0.3 ? vec2(0.03, 0.05) : vec2(0.17, 0.24);
            float top = style < 0.3 ? 0.95 : 0.84;
            vec2 w = vec2(px / cw, px / fl) * 0.75;
            float over = step(vP.y, vSize.y - 0.5);
            float win = band(f.x, m.x, 1.0 - m.x, w.x) * band(f.y, m.y, top, w.y) * over;
            float frame = band(f.x, m.x - 0.03, 1.03 - m.x, w.x) * band(f.y, m.y - 0.025, top + 0.02, w.y) * over;
            // Sill, floor band and pilaster shading.
            wall *= 1.0 - 0.35 * band(f.y, 0.0, 0.035, w.y) + 0.3 * band(f.y, 0.965, 1.0, w.y);
            wall *= 1.0 + 0.55 * band(f.y, m.y - 0.07, m.y - 0.03, w.y) * band(f.x, m.x - 0.06, 1.06 - m.x, w.x);
            wall *= 1.0 - 0.45 * band(f.y, m.y - 0.13, m.y - 0.07, w.y) * band(f.x, m.x - 0.06, 1.06 - m.x, w.x);
            float r = h1(id + 0.5);
            float on = step(style < 0.3 ? 0.58 : 0.5, r) * (0.55 + 0.75 * h1(id + 7.0));
            vec2 inner = vec2((f.x - m.x) / (1.0 - 2.0 * m.x), (f.y - m.y) / (top - m.y));
            vec3 glass = room(clamp(inner, 0.0, 1.0), ray, vec2(cw * (1.0 - 2.0 * m.x), fl * (top - m.y)), 3.4, id, on);
            // Curtains, drawn to different widths.
            float cur = h1(id + 21.0) * 0.55;
            float drape = max(1.0 - smoothstep(cur - 0.02, cur, inner.x), smoothstep(1.0 - cur, 1.02 - cur, inner.x)) * step(0.35, h1(id + 31.0));
            vec3 cloth = mix(vec3(0.75, 0.6, 0.42), mix(vec3(0.7, 0.35, 0.28), vec3(0.4, 0.5, 0.6), step(0.6, h1(id + 41.0))), step(0.4, h1(id + 41.0)));
            glass = mix(glass, cloth * (0.05 + 0.6 * on) * (0.72 + 0.28 * sin(inner.x * 70.0)), drape * 0.9);
            // Mullion and reflection of the night sky.
            float bar = band(inner.x, 0.485, 0.515, w.x) + band(inner.y, 0.66, 0.685, w.y) * step(0.3, style);
            glass *= 1.0 - 0.85 * clamp(bar, 0.0, 1.0);
            glass += vec3(0.05, 0.065, 0.11) * (0.35 + 1.6 * sheen) + vec3(0.02);
            vec3 edge = vTint * 0.3 + 0.03;
            col = mix(mix(wall * 0.0, edge * 0.18, 1.0), glass, win);
            float shade = 0.75 + 0.25 * smoothstep(0.0, 0.2, inner.y);
            lit = mix(vec3(0.0), col, frame) * shade;
            wall *= 1.0 - frame;
            // Light spilling from lit windows onto the wall around them.
            wall += vTint * vec3(0.10, 0.07, 0.04) * on * (1.0 - frame) * exp(-3.0 * length(max(abs(f - vec2(0.5, 0.55)) - vec2(0.33, 0.3), 0.0)) * 3.0);
          } else {
            // Shopfronts, some lit, some behind steel shutters.
            float n = max(1.0, floor(len / 7.0 + 0.5));
            float cw = len / n;
            float k = floor(u / cw);
            float fx = u - k * cw;
            vec2 id = vec2(k + (sx ? sign(vN.x) * 13.0 : sign(vN.z) * 29.0), vId * 300.0);
            float open = step(0.42, h1(id));
            float inside = band(fx, 0.45, cw - 0.45, px) * band(vP.y, 0.35, 2.9, px);
            vec3 shop = room(vec2(clamp((fx - 0.45) / (cw - 0.9), 0.0, 1.0), clamp((vP.y - 0.35) / 2.55, 0.0, 1.0)), ray, vec2(cw - 0.9, 2.55), 5.0, id + 90.0, 1.0) * 1.25;
            // Shelves of goods along the back.
            float shelf = band(fract(vP.y * 1.9), 0.1, 0.8, 0.05) * step(0.4, h1(floor(vec2(fx * 4.5 - ray.x * 6.0, vP.y * 1.9)) + id));
            shop += shelf * vec3(0.3, 0.2, 0.12) * h1(floor(vec2(fx * 4.5 - ray.x * 6.0, vP.y * 1.9)) + 2.0);
            shop *= 1.0 - 0.8 * (1.0 - band(abs(fract((fx - 0.45) / ((cw - 0.9) / 3.0)) - 0.5), -0.1, 0.485, px));
            shop += vec3(0.05, 0.065, 0.11) * sheen;
            float rib = 0.6 + 0.4 * sin(vP.y * 46.0) * (1.0 - smoothstep(0.02, 0.08, px));
            vec3 shutter = mix(vec3(0.10, 0.11, 0.12), vTint * 0.16, h1(id + 6.0)) * rib * (0.6 + 0.6 * grime);
            lit = mix(shutter, shop, open) * inside;
            wall *= (1.0 - inside) * mix(0.8, 1.15, band(vP.y, 0.0, 0.35, px));
          }
          // Moonlight, street glow from below, and contact shade at the pavement.
          float moonlit = max(dot(vN, moon), 0.0);
          vec3 light = vec3(0.12, 0.14, 0.21) + vec3(0.17, 0.2, 0.3) * moonlit;
          light += vec3(0.62, 0.42, 0.24) * exp(-vP.y * 0.16) * (0.55 + 0.45 * ns(vec2((vP.x + vP.z) * 0.09, 1.0)));
          light *= 0.45 + 0.55 * smoothstep(-0.2, 1.6, vP.y);
          light *= 1.0 - 0.45 * band(vP.y, vSize.y - 1.0, vSize.y, 0.4);
          light += uWalls * (0.6 + 0.4 * vN.y + 0.5 * smoothstep(0.0, 30.0, vP.y)) + vec3(0.5, 0.55, 0.8) * uFlash;
          float power = 1.0;
          for (int i = 0; i < 3; i++) power *= 1.0 - uDark[i].w * (1.0 - smoothstep(uDark[i].z - 1.0, uDark[i].z + 1.0, length(vP.xz - uDark[i].xy)));
          col = wall * light * 1.15 * (0.45 + 0.55 * power) + lit * mix(0.05, 1.0, power);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
}

/* ───────── Shop signs ───────── */

const SHOPS: [string, string, string, string][] = [
  ['Sri Ganesha Stores', 'PROVISIONS · DAILY NEEDS', '#7a1f1f', '#ffe6a8'],
  ['Nila Textiles', 'SAREES · SUITINGS', '#3b1d52', '#ffd9f2'],
  ['Raju Mobile Repair', 'SCREEN · BATTERY · RECHARGE', '#0f3d5c', '#e8fbff'],
  ['Amma Tiffin Room', 'IDLI · DOSA · FILTER COFFEE', '#1d5a3a', '#fff4c4'],
  ['City Pharmacy', 'OPEN 24 HOURS', '#e9f5ee', '#0a7a43'],
  ['Kaveri National Bank', 'ATM', '#12316b', '#ffffff'],
  ['BazaarHub Pickup', 'PARCELS HERE', '#c2571a', '#fff7ec'],
  ['Royal Tailors', 'STITCHING · ALTERATION', '#20262e', '#f1c96b'],
  ['Mysuru Sweets', 'FRESH EVERY MORNING', '#8c2d62', '#ffe9c9'],
  ['Hotel Annapoorna', 'PURE VEG', '#0f4a2a', '#ffffff'],
  ['Sagar Opticals', 'EYE TEST · FRAMES', '#e6e9ee', '#1b2f63'],
  ['Night Owl Cyber Cafe', 'PRINT · SCAN · BROWSE', '#101820', '#58e6ff'],
  ['Lakshmi Jewellers', 'SINCE 1978', '#4a0f16', '#ffd36b'],
  ['Modern Book House', 'SCHOOL · COLLEGE', '#f0e3c8', '#5b2410'],
  ['Airwave Store', 'SIM · FIBRE', '#a01631', '#ffffff'],
  ['Spice Garden', 'FAMILY RESTAURANT', '#5a2a0c', '#ffcf8a'],
]

function buildSigns(scene: THREE.Scene, signs: { x: number; y: number; z: number; ry: number; w: number; k: number }[]) {
  const W = 1024
  const H = 1024
  const rows = 8
  const map = canvasTexture(W, H, (g) => {
    SHOPS.forEach(([name, sub, bg, fg], i) => {
      const x = (i % 2) * 512
      const y = Math.floor(i / 2) * (H / rows)
      const q = g.createLinearGradient(0, y, 0, y + 128)
      q.addColorStop(0, bg)
      q.addColorStop(1, '#0a0a0c')
      g.fillStyle = bg
      g.fillRect(x, y, 512, 128)
      g.globalAlpha = 0.35
      g.fillStyle = q
      g.fillRect(x, y, 512, 128)
      g.globalAlpha = 1
      g.strokeStyle = fg
      g.lineWidth = 4
      g.strokeRect(x + 8, y + 8, 496, 112)
      g.fillStyle = fg
      g.textAlign = 'center'
      g.font = `700 ${name.length > 17 ? 44 : 52}px Georgia, serif`
      g.fillText(name, x + 256, y + 66, 470)
      g.font = '600 22px Arial, sans-serif'
      g.fillText(sub, x + 256, y + 102, 460)
    })
  })
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  const back: M4[] = []
  signs.forEach((s, n) => {
    const h = 0.86
    const cx = Math.cos(s.ry)
    const sz = -Math.sin(s.ry)
    const ox = Math.sin(s.ry) * 0.07
    const oz = Math.cos(s.ry) * 0.07
    const u0 = (s.k % 2) * 0.5 + 0.004
    const v1 = 1 - Math.floor(s.k / 2) / rows - 0.003
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(s.x + cx * a * s.w * 0.5 + ox, s.y + (b * h) / 2, s.z + sz * a * s.w * 0.5 + oz)
      uv.push(u0 + (a > 0 ? 0.492 : 0), v1 - (b > 0 ? 0 : 1 / rows - 0.006))
    }
    idx.push(n * 4, n * 4 + 1, n * 4 + 2, n * 4, n * 4 + 2, n * 4 + 3)
    back.push(at(s.x, s.y, s.z, s.ry, s.w + 0.1, h + 0.1, 0.12))
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.15, 1.1, 1.05) })))
  const box = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x2a2c31, roughness: 0.6 }), back.length)
  back.forEach((m, i) => box.setMatrixAt(i, m))
  box.frustumCulled = false
  scene.add(box)
}

/* ───────── Small models ───────── */

const cyl = (r0: number, r1: number, h: number, x: number, y: number, z: number, seg = 10) => new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y, z)
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)

/** Lamp post with an arm reaching over +z. */
function lampGeo() {
  const arm = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 5.7, 0), new THREE.Vector3(0, 6.25, 0.25), new THREE.Vector3(0, 6.36, 0.9), new THREE.Vector3(0, 6.34, 1.5)]), 12, 0.045, 7)
  return mergeColoured([
    { geo: cyl(0.16, 0.2, 0.5, 0, 0.25, 0), color: 0x2f343d },
    { geo: cyl(0.06, 0.1, 5.4, 0, 3.1, 0), color: 0x3c424d },
    { geo: arm, color: 0x3c424d },
    { geo: box(0.36, 0.1, 0.72, 0, 6.34, 1.5), color: 0x2a2e36 },
    { geo: cyl(0.05, 0.05, 1.2, 0, 6.3, 0), color: 0x3c424d },
    { geo: box(0.9, 0.05, 0.05, 0, 6.85, 0), color: 0x4a4038 },
  ])
}

function signalGeo() {
  return mergeColoured([
    { geo: cyl(0.13, 0.17, 0.4, 0, 0.2, 0), color: 0x25282e },
    { geo: cyl(0.07, 0.09, 5.4, 0, 2.7, 0), color: 0xb8a13a },
    { geo: box(0.07, 0.07, 2.8, 0, 5.35, 1.4), color: 0x3a3f48 },
    { geo: box(0.32, 0.95, 0.24, 0, 4.95, 2.7), color: 0x14161a },
    { geo: cyl(0.12, 0.12, 0.27, 0, 0, 0, 12).rotateX(Math.PI / 2).translate(0, 5.25, 2.7), color: 0x3a0f0f },
    { geo: cyl(0.12, 0.12, 0.27, 0, 0, 0, 12).rotateX(Math.PI / 2).translate(0, 4.65, 2.7), color: 0x0d2a16 },
  ])
}

function benchGeo() {
  const parts: { geo: THREE.BufferGeometry; color: number }[] = []
  for (let i = 0; i < 4; i++) parts.push({ geo: box(1.7, 0.035, 0.1, 0, 0.46, -0.18 + i * 0.125), color: 0x7a5230 })
  for (let i = 0; i < 3; i++) parts.push({ geo: box(1.7, 0.1, 0.03, 0, 0.6 + i * 0.13, -0.27 - i * 0.03), color: 0x7a5230 })
  for (const x of [-0.7, 0.7]) {
    parts.push({ geo: box(0.05, 0.46, 0.44, x, 0.23, 0), color: 0x23262c }, { geo: box(0.05, 0.5, 0.05, x, 0.68, -0.31), color: 0x23262c })
  }
  return mergeColoured(parts)
}

function binGeo() {
  return mergeColoured([
    { geo: cyl(0.25, 0.21, 0.78, 0, 0.42, 0, 16), color: 0x2c5a43 },
    { geo: cyl(0.27, 0.27, 0.06, 0, 0.82, 0, 16), color: 0x1c3a2c },
    { geo: new THREE.SphereGeometry(0.26, 16, 6, 0, 6.3, 0, 1.5).scale(1, 0.55, 1).translate(0, 0.85, 0), color: 0x2c5a43 },
    { geo: box(0.3, 0.1, 0.02, 0, 0.7, 0.245), color: 0x101312 },
  ])
}

function tankGeo() {
  return mergeColoured([
    { geo: cyl(0.75, 0.75, 1.4, 0, 1.5, 0, 18), color: 0x17191c },
    { geo: cyl(0.78, 0.78, 0.06, 0, 1.2, 0, 18), color: 0x25282c },
    { geo: cyl(0.78, 0.78, 0.06, 0, 1.8, 0, 18), color: 0x25282c },
    { geo: cyl(0.25, 0.75, 0.3, 0, 2.35, 0, 18), color: 0x1d2023 },
    { geo: box(1.5, 0.12, 1.5, 0, 0.74, 0), color: 0x6f6a62 },
    ...[[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]].map(([x, z]) => ({ geo: box(0.14, 0.7, 0.14, x, 0.35, z), color: 0x6f6a62 })),
  ])
}

function mastGeo() {
  const parts: { geo: THREE.BufferGeometry; color: number }[] = [{ geo: cyl(0.05, 0.12, 9, 0, 4.5, 0, 6), color: 0x8a8f98 }]
  for (const [y, w] of [[8, 1.2], [6.6, 1.7], [5.2, 2.1]]) parts.push({ geo: box(w, 0.05, 0.05, 0, y, 0), color: 0x8a8f98 }, { geo: box(0.05, 0.05, w, 0, y, 0), color: 0x8a8f98 })
  parts.push({ geo: new THREE.SphereGeometry(0.6, 12, 6, 0, 6.3, 0, 1.2).rotateX(1.2).translate(0, 3.4, 0.3), color: 0xc9ccd2 })
  return mergeColoured(parts)
}

function acGeo() {
  return mergeColoured([
    { geo: box(0.86, 0.6, 0.36, 0, 0, 0), color: 0xb9b8b2, shade: 0.7 },
    { geo: new THREE.RingGeometry(0.19, 0.23, 10, 1).translate(-0.12, 0, 0.19), color: 0x3a3c40 },
    { geo: new THREE.CircleGeometry(0.2, 10).translate(-0.12, 0, 0.184), color: 0x1c1e22 },
    { geo: box(0.9, 0.04, 0.4, 0, -0.33, 0), color: 0x4a4c50 },
  ])
}

function awningGeo() {
  // A sloped canopy, 1 m wide before scaling, with a scalloped front edge.
  const n = 16
  const pos: number[] = []
  for (let i = 0; i < n; i++) {
    const x0 = i / n - 0.5
    const x1 = (i + 1) / n - 0.5
    const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d)
    quad([x0, -0.25, 0.55], [x1, -0.25, 0.55], [x1, 0.14, -0.5], [x0, 0.14, -0.5])
    const dip = i % 2 ? -0.43 : -0.47
    quad([x0, dip, 0.56], [x1, dip, 0.56], [x1, -0.25, 0.55], [x0, -0.25, 0.55])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

function barrierGeo() {
  const s = new THREE.Shape([[-0.3, 0], [0.3, 0], [0.22, 0.25], [0.1, 0.4], [0.08, 0.85], [-0.08, 0.85], [-0.1, 0.4], [-0.22, 0.25]].map(([a, b]) => new THREE.Vector2(a, b)))
  const g = new THREE.ExtrudeGeometry(s, { depth: 3.9, bevelEnabled: false }).translate(0, 0, -1.95).rotateY(Math.PI / 2)
  return mergeColoured([{ geo: g, color: 0x8f8e8a }, { geo: box(3.7, 0.12, 0.2, 0, 0.7, 0), color: 0xb5822a }])
}

function treeTrunk() {
  const g = new THREE.CylinderGeometry(0.13, 0.27, 3.2, 10, 8).translate(0, 1.6, 0)
  const p = g.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i)
    const a = Math.atan2(p.getZ(i), p.getX(i))
    const k = 1 + Math.sin(a * 5 + y * 2) * 0.09 + (y < 0.4 ? (0.4 - y) * 1.1 * (0.6 + 0.4 * Math.sin(a * 4)) : 0)
    p.setXYZ(i, p.getX(i) * k + Math.sin(y * 1.1) * 0.08, y, p.getZ(i) * k)
  }
  g.computeVertexNormals()
  const parts = [{ geo: g as THREE.BufferGeometry, color: 0xffffff }]
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.28
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0.05, 2.5, 0), new THREE.Vector3(Math.cos(a) * 0.5, 3.3, Math.sin(a) * 0.5), new THREE.Vector3(Math.cos(a) * 1.2, 4.3, Math.sin(a) * 1.2)])
    parts.push({ geo: new THREE.TubeGeometry(c, 6, 0.055, 5), color: 0xffffff })
  }
  return mergeColoured(parts)
}

/** Leaf cards facing every way, shaded as if they were one round clump. */
function leafCards(spots: { x: number; y: number; z: number; s: number }[], centre: THREE.Vector3, r: () => number) {
  const pos: number[] = []
  const nor: number[] = []
  const uv: number[] = []
  const e = new THREE.Euler()
  for (const s of spots) {
    e.set(r() * 6.3, r() * 6.3, r() * 6.3)
    const q = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].map(([a, b]) => ({ v: new THREE.Vector3(a * s.s, b * s.s, 0).applyEuler(e).add(new THREE.Vector3(s.x, s.y, s.z)), a, b }))
    for (const { v, a, b } of q) {
      pos.push(v.x, v.y, v.z)
      const n = v.clone().sub(centre).normalize()
      nor.push(n.x, n.y * 0.7 + 0.3, n.z)
      uv.push((a + 1) / 2, (b + 1) / 2)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  return g
}

function treeCrown(r: () => number) {
  const spots = Array.from({ length: 62 }, () => {
    const a = r() * 6.283
    const b = Math.acos(2 * r() - 1)
    const d = 1.75 * (0.55 + 0.45 * Math.sqrt(r()))
    return { x: Math.sin(b) * Math.cos(a) * d, y: 4.7 + Math.cos(b) * d * 0.82, z: Math.sin(b) * Math.sin(a) * d, s: 0.5 + r() * 0.35 }
  })
  return leafCards(spots, new THREE.Vector3(0, 4.3, 0), r)
}

function clumps(n: number, size: number, r: () => number) {
  return leafCards(Array.from({ length: n }, () => ({ x: (r() - 0.5) * 1.5, y: (r() - 0.5) * 0.7, z: (r() - 0.5) * 0.7, s: size * (0.4 + r() * 0.25) })), new THREE.Vector3(0, -0.4, 0), r)
}

function wire(out: number[], x0: number, z0: number, x1: number, z1: number, y: number) {
  for (const o of [-0.4, 0, 0.4]) {
    const n = 14
    const p = (i: number) => {
      const t = i / n
      return [x0 + (x1 - x0) * t + (z1 !== z0 ? o : 0), y - 4 * t * (1 - t) * 1.1, z0 + (z1 - z0) * t + (x1 !== x0 ? o : 0)]
    }
    for (let i = 0; i < n; i++) out.push(...p(i), ...p(i + 1))
  }
}
