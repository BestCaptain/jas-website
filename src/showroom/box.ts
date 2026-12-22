// The shipping box for the finale. Built from simple shapes with canvas textures,
// so it adds no download. `pose(p)` places every part for pack progress 0 to 1.
import {
  BoxGeometry,
  CanvasTexture,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type Material,
  type Texture,
} from 'three'
import { t as copy } from '../../shared/copy'
import { bars, isWide, PAPER, SIDE } from './label'

// Sized for the folded hoodie: about 0.49 wide, 0.55 deep and 0.13 high.
export const BOX = { w: 0.76, h: 0.38, d: 0.62, t: 0.012 }
/** The whole finale, as fractions of pack progress. */
export const TIME = {
  fold: [0, 0.46],
  rise: [0.45, 0.53],
  slide: [0.46, 0.57],
  drop: [0.56, 0.65],
  short: [0.65, 0.71],
  long: [0.69, 0.77],
  tape: [0.77, 0.85],
  zoom: [0.86, 0.97],
} as const
const REST = -24
const TAPE = { w: 0.085, drop: 0.045 }
const LABEL_Y = 0.185
const clamp = (x: number) => Math.max(0, Math.min(1, x))
/** Eased progress of a phase that runs over `range`. */
export function phase(p: number, range: readonly [number, number]) {
  const c = clamp((p - range[0]) / (range[1] - range[0]))
  return c * c * (3 - 2 * c)
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!] as const
}
function texture(c: HTMLCanvasElement) {
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}
// Fine enough to stay crisp when the camera is right in front of the label.
function kraft() {
  const size = 1024
  const [c, g] = canvas(size, size)
  g.fillStyle = 'rgb(150,108,69)'
  g.fillRect(0, 0, size, size)
  for (let x = 0; x < size; x += 16) {
    g.fillStyle = 'rgba(90,60,30,0.05)'
    g.fillRect(x, 0, 6, size)
  }
  for (let i = 0; i < 26000; i++) {
    const v = Math.random() * 60 - 30
    g.fillStyle = `rgba(${108 + v},${76 + v},${46 + v},${Math.random() * 0.2})`
    g.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 9, 1)
  }
  const t = texture(c)
  t.wrapS = t.wrapT = RepeatWrapping
  return t
}
function drawTape(g: CanvasRenderingContext2D, logo?: HTMLImageElement) {
  g.fillStyle = '#121214'
  g.fillRect(0, 0, 768, 192)
  g.fillStyle = 'rgba(255,255,255,0.07)'
  g.fillRect(0, 14, 768, 8)
  if (logo) for (let x = 0; x < 768; x += 384) g.drawImage(logo, x + 72, 50, 240, 94)
}
/** Paint the label at the size of the HTML form, in CSS pixels. */
function drawLabel(g: CanvasRenderingContext2D, w: number, h: number, logo?: HTMLImageElement) {
  const wide = isWide()
  const font = (weight: number, size: number) => `${weight} ${size}px Inter, Arial, sans-serif`
  g.fillStyle = PAPER
  g.fillRect(0, 0, w, h)
  g.strokeStyle = g.fillStyle = '#111'
  g.lineWidth = 4
  g.strokeRect(2, 2, w - 4, h - 4)
  const pad = wide ? 28 : 18
  const code = (x: number, y: number, width: number, height: number) => {
    for (const [at, bar] of bars(width)) g.fillRect(x + at, y, bar, height)
  }
  const lines = (x: number, y: number, right: number, bottom: number) => {
    g.fillStyle = '#c9c9c2'
    for (; y < bottom; y += 58) g.fillRect(x, y, right - x, 2)
  }
  g.textBaseline = 'alphabetic'
  if (wide) {
    g.fillRect(SIDE - 3, 0, 3, h)
    if (logo) g.drawImage(logo, pad, pad, 150, 58.5)
    g.font = font(700, 16)
    g.fillText(copy.priority.toUpperCase(), pad, pad + 98)
    code(pad, h - pad - 72, SIDE - pad * 2, 72)
    g.font = font(800, 16)
    // The form beside the barcode reads from the right in Arabic.
    const right = document.documentElement.dir === 'rtl'
    g.textAlign = right ? 'right' : 'left'
    g.fillText(copy.shipTo.toUpperCase(), right ? w - pad : SIDE + pad, pad + 14)
    g.textAlign = 'left'
    lines(SIDE + pad, pad + 74, w - pad, h - pad)
  } else {
    if (logo) g.drawImage(logo, pad, 16, 92, 36)
    g.font = font(700, 14)
    g.textAlign = 'right'
    g.fillText(copy.priority.toUpperCase(), w - pad, 40)
    g.textAlign = 'left'
    g.fillRect(0, 66, w, 3)
    lines(pad, 126, w - pad, h - 60)
  }
}
function image(src: string) {
  const img = new Image()
  img.src = src
  return img.decode().then(() => img)
}

/** `changed` runs when a late image alters the box, so the stage draws again. */
export function createParcel(changed: () => void) {
  const { w, h, d, t } = BOX
  const root = new Group()
  const card = kraft()
  const outside = new MeshStandardMaterial({ map: card, roughness: 0.86, metalness: 0 })
  // The same card in shade.
  const inside = new MeshStandardMaterial({ map: card, color: 0xc7c7c7, roughness: 0.92, metalness: 0 })
  const mats: Material[] = [outside, inside]
  const textures: Texture[] = [card]
  const part = (
    sx: number,
    sy: number,
    sz: number,
    x: number,
    y: number,
    z: number,
    m: Material = outside,
  ) => {
    const mesh = new Mesh(new BoxGeometry(sx, sy, sz), m)
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
  // The long walls reach the long flaps, so no slot shows above the short ones.
  root.add(
    part(w, t, d, 0, t / 2, 0, inside),
    part(w, h + t, t, 0, (h + t) / 2, d / 2 - t / 2),
    part(w, h + t, t, 0, (h + t) / 2, -d / 2 + t / 2),
    part(t, h, d - 2 * t, w / 2 - t / 2, h / 2, 0),
    part(t, h, d - 2 * t, -w / 2 + t / 2, h / 2, 0),
  )
  // Flaps hinge on the top edges. Short flaps close first, long flaps on top.
  const hinge = (x: number, y: number, z: number, mesh: Mesh) => {
    const g = new Group()
    g.position.set(x, y, z)
    g.add(mesh)
    root.add(g)
    return g
  }
  const flap = d / 2 - t / 4
  const front = hinge(0, h + t, d / 2, part(w, t, flap, 0, t / 2, -flap / 2))
  const back = hinge(0, h + t, -d / 2, part(w, t, flap, 0, t / 2, flap / 2))
  const right = hinge(w / 2, h, 0, part(flap, t, d - 2 * t, -flap / 2, t / 2, 0))
  const left = hinge(-w / 2, h, 0, part(flap, t, d - 2 * t, flap / 2, t / 2, 0))

  // Tape runs up the front, over the seam and down the back.
  const [tapeCanvas, tapeContext] = canvas(768, 192)
  drawTape(tapeContext)
  const tapeMap = texture(tapeCanvas)
  tapeMap.wrapS = tapeMap.wrapT = RepeatWrapping
  textures.push(tapeMap)
  const tapeMaterial = new MeshStandardMaterial({ map: tapeMap, roughness: 0.62 })
  mats.push(tapeMaterial)
  const strip = (length: number, offset: number) => {
    const geometry = new PlaneGeometry(TAPE.w, length)
    geometry.translate(0, length / 2, 0)
    const uv = geometry.attributes.uv
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, (offset + uv.getY(i) * length) / (TAPE.w * 4), 1 - uv.getX(i))
    const mesh = new Mesh(geometry, tapeMaterial)
    mesh.receiveShadow = true
    root.add(mesh)
    return mesh
  }
  const top = h + 2 * t + 0.0015,
    rise = TAPE.drop + 2 * t
  const tapeFront = strip(rise, 0)
  tapeFront.position.set(0, h - TAPE.drop, d / 2 + 0.0015)
  const tapeTop = strip(d, rise)
  tapeTop.rotation.x = -Math.PI / 2
  tapeTop.position.set(0, top, d / 2)
  const tapeBack = strip(rise, rise + d)
  tapeBack.rotation.set(Math.PI, 0, 0)
  tapeBack.position.set(0, top - 0.0015, -d / 2 - 0.0015)

  // Shipping label on the front face. Its shape follows the HTML form.
  const labelMaterial = new MeshStandardMaterial({ roughness: 0.75, color: 0xffffff })
  mats.push(labelMaterial)
  const label = new Mesh(new PlaneGeometry(1, 1), labelMaterial)
  label.position.set(0, LABEL_Y, d / 2 + 0.001)
  label.receiveShadow = true
  root.add(label)
  let labelMap: CanvasTexture | null = null,
    size = [0, 0],
    logo: HTMLImageElement | undefined,
    alive = true
  function print() {
    const [cw, ch] = size
    if (!cw || !ch) return
    const [c, g] = canvas(Math.round(cw * 1.5), Math.round(ch * 1.5))
    g.scale(1.5, 1.5)
    drawLabel(g, cw, ch, logo)
    labelMap?.dispose()
    labelMaterial.map = labelMap = texture(c)
    labelMaterial.needsUpdate = true
    changed()
  }
  // The label's letters may need another part of the font.
  const letters = () => document.fonts?.load('700 16px Inter', copy.priority + copy.shipTo)
  const translate = () => {
    const again = () => alive && print()
    letters()?.then(again, again)
  }
  window.addEventListener('language', translate)
  Promise.all([image('/assets/brand/JAS_black.svg'), image('/assets/brand/JAS_white.svg'), letters()])
    .then(([black, white]) => {
      if (!alive) return
      logo = black
      print()
      drawTape(tapeContext, white)
      tapeMap.needsUpdate = true
      changed()
    })
    .catch(() => {})

  const open = MathUtils.degToRad(124)
  // The front flap hangs down so the hoodie is seen going in.
  const hang = MathUtils.degToRad(203)
  const corners = [
    [-0.5, 0.5],
    [0.5, 0.5],
    [0.5, -0.5],
    [-0.5, -0.5],
  ].map(([x, y]) => new Vector3(x, y, 0))
  return {
    root,
    label,
    corners,
    /** Fit the label to a form of w × h pixels in a viewport of the given height. */
    fit(cw: number, ch: number, viewport: number) {
      if (!cw || !ch) return
      let lh = (0.34 * ch) / viewport,
        lw = (lh * cw) / ch
      const over = Math.max(1, lw / (w * 0.9))
      lh /= over
      lw /= over
      label.scale.set(lw, lh, 1)
      if (size[0] !== cw || size[1] !== ch) {
        size = [cw, ch]
        print()
      }
    },
    pose(p: number) {
      root.visible = p > TIME.slide[0]
      const enter = phase(p, TIME.slide)
      root.position.x = (1 - enter) * 2.6
      root.rotation.y = MathUtils.degToRad(REST * (1 - phase(p, TIME.zoom)) - 40 * (1 - enter))
      const short = phase(p, TIME.short),
        long = phase(p, TIME.long)
      right.rotation.z = -open * (1 - short)
      left.rotation.z = open * (1 - short)
      front.rotation.x = hang * (1 - long)
      back.rotation.x = -open * (1 - long)
      const run = clamp((p - TIME.tape[0]) / (TIME.tape[1] - TIME.tape[0])) * (rise * 2 + d)
      const seg = (from: number, length: number) => clamp((run - from) / length)
      for (const [mesh, k] of [
        [tapeFront, seg(0, rise)],
        [tapeTop, seg(rise, d)],
        [tapeBack, seg(rise + d, rise)],
      ] as const) {
        mesh.visible = k > 0.001
        mesh.scale.y = Math.max(0.001, k)
      }
    },
    dispose() {
      alive = false
      window.removeEventListener('language', translate)
      labelMap?.dispose()
      textures.forEach((x) => x.dispose())
      mats.forEach((x) => x.dispose())
      root.traverse((o) => o instanceof Mesh && o.geometry.dispose())
    },
  }
}
