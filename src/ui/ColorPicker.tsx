import { useEffect, useRef, useState } from 'react'
import { Pipette } from 'lucide-react'
import { hexToHsv, hsvToHex, normHex } from '../edit/logic'

type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> }
const eyeDropper = (): EyeDropperCtor | null => (typeof window !== 'undefined' && (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper) || null

export function ColorPicker({ init, onDone }: { init?: string; onDone: (hex: string) => void }) {
  const start = hexToHsv(normHex(init || '') || '#C9351D')
  const [h, setH] = useState(start.h)
  const [s, setS] = useState(start.s)
  const [v, setV] = useState(start.v)
  const hex = hsvToHex(h, s, v)
  const [txt, setTxt] = useState(hex)
  const typing = useRef(false)
  useEffect(() => {
    if (!typing.current) setTxt(hex)
  }, [hex])
  const sv = useRef<HTMLDivElement | null>(null)
  const hue = useRef<HTMLDivElement | null>(null)
  const dragSV = (e: React.PointerEvent) => {
    const el = sv.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setS(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)))
    setV(Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height)))
    typing.current = false
  }
  const dragHue = (e: React.PointerEvent) => {
    const el = hue.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setH(Math.max(0, Math.min(359.9, ((e.clientX - r.left) / r.width) * 360)))
    typing.current = false
  }
  const apply = (raw: string) => {
    const n = normHex(raw)
    if (!n) return
    const x = hexToHsv(n)
    setH(x.h)
    setS(x.s)
    setV(x.v)
  }
  const ED = eyeDropper()
  const pick = async () => {
    if (!ED) return
    try {
      const r = await new ED().open()
      typing.current = false
      apply(r.sRGBHex)
    } catch {
    }
  }
  const cap = (fn: (e: React.PointerEvent) => void) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.stopPropagation()
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      fn(e)
    },
    onPointerMove: (e: React.PointerEvent) => {
      if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) fn(e)
    },
  })
  return (
    <div className="es-color" onPointerDown={(e) => e.stopPropagation()}>
      <div ref={sv} className="es-sv" style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${hsvToHex(h, 1, 1)})` }} {...cap(dragSV)} aria-label="饱和度和明度">
        <i style={{ left: `${s * 100}%`, top: `${(1 - v) * 100}%`, background: hex }} />
      </div>
      <div ref={hue} className="es-hue" {...cap(dragHue)} aria-label="色相">
        <i style={{ left: `${(h / 360) * 100}%`, background: hsvToHex(h, 1, 1) }} />
      </div>
      <div className="es-crow">
        <label className="es-hex">
          <span style={{ background: normHex(txt) || hex }} />
          <input
            value={txt}
            maxLength={7}
            spellCheck={false}
            aria-label="颜色代码"
            onChange={(e) => {
              typing.current = true
              setTxt(e.target.value)
              apply(e.target.value)
            }}
            onBlur={() => {
              typing.current = false
              setTxt(hex)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onDone(normHex(txt) || hex)
            }}
          />
        </label>
        {ED && (
          <button className="es-eye" title="从屏幕上吸取颜色" aria-label="吸管" onClick={() => void pick()}>
            <Pipette size={17} />
          </button>
        )}
        <button className="es-done" onClick={() => onDone(normHex(txt) || hex)}>
          完成
        </button>
      </div>
    </div>
  )
}
