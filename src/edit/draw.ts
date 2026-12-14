import { annotLayout, annotMoves, annotSize, mainColor, type Card, type Region } from './logic'
import { adjustPixels, type Adjust } from './adjust'

async function decode(blob: Blob): Promise<HTMLImageElement> {
  const u = URL.createObjectURL(blob)
  try {
    const im = new Image()
    im.src = u
    await im.decode()
    return im
  } finally {
    setTimeout(() => URL.revokeObjectURL(u), 1000)
  }
}

export async function drawAnnotation(blob: Blob, regions: Region[], nums: Map<string, number>, cards: Card[] = []): Promise<Blob | null> {
  const im = await decode(blob)
  const { w, h } = annotSize(im.naturalWidth, im.naturalHeight)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  if (!g) return null
  g.fillStyle = '#fff'
  g.fillRect(0, 0, w, h)
  g.drawImage(im, 0, 0, w, h)
  for (const it of annotLayout(regions, nums, w, h)) {
    g.lineJoin = 'round'
    g.strokeStyle = 'rgba(255,255,255,0.95)'
    g.lineWidth = it.lw + 4
    g.strokeRect(it.x + it.lw / 2, it.y + it.lw / 2, it.w - it.lw, it.h - it.lw)
    g.strokeStyle = it.color
    g.lineWidth = it.lw
    g.strokeRect(it.x + it.lw / 2, it.y + it.lw / 2, it.w - it.lw, it.h - it.lw)
    g.beginPath()
    g.arc(it.cx, it.cy, it.r, 0, Math.PI * 2)
    g.fillStyle = it.color
    g.fill()
    g.lineWidth = Math.max(2, it.r * 0.16)
    g.strokeStyle = '#fff'
    g.stroke()
    g.fillStyle = '#fff'
    g.font = `bold ${Math.round(it.r * 1.25)}px sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(String(it.n), it.cx, it.cy + it.r * 0.05)
  }
  for (const mv of annotMoves(cards, regions, nums, w, h)) {
    g.setLineDash([mv.lw * 3, mv.lw * 2])
    g.strokeStyle = 'rgba(255,255,255,0.95)'
    g.lineWidth = mv.lw + 4
    g.strokeRect(mv.x, mv.y, mv.w, mv.h)
    g.strokeStyle = mv.color
    g.lineWidth = mv.lw
    g.strokeRect(mv.x, mv.y, mv.w, mv.h)
    g.setLineDash([])
    const tx = mv.x + mv.w / 2
    const ty = mv.y + mv.h / 2
    const ang = Math.atan2(ty - mv.fy, tx - mv.fx)
    const head = mv.lw * 5
    g.strokeStyle = mv.color
    g.lineWidth = mv.lw
    g.beginPath()
    g.moveTo(mv.fx, mv.fy)
    g.lineTo(tx - Math.cos(ang) * head * 0.6, ty - Math.sin(ang) * head * 0.6)
    g.stroke()
    g.beginPath()
    g.moveTo(tx, ty)
    g.lineTo(tx - Math.cos(ang - 0.45) * head, ty - Math.sin(ang - 0.45) * head)
    g.lineTo(tx - Math.cos(ang + 0.45) * head, ty - Math.sin(ang + 0.45) * head)
    g.closePath()
    g.fillStyle = mv.color
    g.fill()
  }
  return await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86))
}

export async function renderAdjusted(blob: Blob, a: Adjust): Promise<Blob | null> {
  const im = await decode(blob)
  const w = im.naturalWidth
  const h = im.naturalHeight
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })
  if (!g) return null
  g.drawImage(im, 0, 0)
  const data = g.getImageData(0, 0, w, h)
  adjustPixels(data.data, w, h, a)
  g.putImageData(data, 0, 0)
  const jpg = blob.type === 'image/jpeg'
  return await new Promise((r) => c.toBlob(r, jpg ? 'image/jpeg' : 'image/png', 0.93))
}

export async function sampleColor(src: string): Promise<[number, number, number] | null> {
  try {
    const im = new Image()
    im.src = src
    await im.decode()
    const c = document.createElement('canvas')
    c.width = 32
    c.height = 32
    const g = c.getContext('2d', { willReadFrequently: true })
    if (!g) return null
    g.drawImage(im, 0, 0, 32, 32)
    return mainColor(g.getImageData(0, 0, 32, 32).data)
  } catch {
    return null
  }
}

export async function sampleHalves(src: string): Promise<[[number, number, number], [number, number, number]] | null> {
  try {
    const im = new Image()
    im.src = src
    await im.decode()
    const c = document.createElement('canvas')
    c.width = 32
    c.height = 32
    const g = c.getContext('2d', { willReadFrequently: true })
    if (!g) return null
    g.drawImage(im, 0, 0, 32, 32)
    return [mainColor(g.getImageData(0, 0, 32, 16).data), mainColor(g.getImageData(0, 16, 32, 16).data)]
  } catch {
    return null
  }
}
