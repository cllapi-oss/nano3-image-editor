import { useRef } from 'react'
import type { CSSProperties, ReactNode } from 'react'

export interface Pose {
  spacing: number
  flat: boolean
  rx: number
  ry: number
}
export const POSE0: Pose = { spacing: 60, flat: false, rx: 10, ry: -32 }
export function stackTransform(p: Pose): string {
  return p.flat ? 'rotateX(0deg) rotateY(0deg)' : `rotateX(${p.rx}deg) rotateY(${p.ry}deg)`
}
export function layerTransform(i: number, count: number, p: Pose): string {
  if (p.flat) return 'translateZ(0px)'
  return `translateZ(${Math.round((i - (count - 1) / 2) * p.spacing)}px)`
}

export function PoseControls({ pose, setPose, words = { spacing: '层间距', d3: '立体', flat: '平面' } }: { pose: Pose; setPose: (p: Partial<Pose>) => void; words?: { spacing: string; d3: string; flat: string } }) {
  return (
    <div className="lv-ctl">
      <label className="lv-sp">
        <span>{words.spacing}</span>
        <input type="range" min={0} max={200} step={5} value={pose.spacing} disabled={pose.flat} aria-label={words.spacing} onChange={(e) => setPose({ spacing: Number(e.target.value) })} />
        <b>{pose.spacing}</b>
      </label>
      <div className="lv-seg" role="group" aria-label={`${words.d3} / ${words.flat}`}>
        <button className={pose.flat ? '' : 'on'} onClick={() => setPose({ flat: false })}>
          {words.d3}
        </button>
        <button className={pose.flat ? 'on' : ''} onClick={() => setPose({ flat: true })}>
          {words.flat}
        </button>
      </div>
    </div>
  )
}

export function LayerStage({ pose, setPose, aspect, children }: { pose: Pose; setPose: (p: Partial<Pose>) => void; aspect: number; children: ReactNode }) {
  const drag = useRef<{ x: number; y: number; rx: number; ry: number } | null>(null)
  const a = Math.max(0.2, Math.min(5, aspect || 1))
  return (
    <div
      className={'lv-scene' + (pose.flat ? ' flat' : '')}
      onPointerDown={(e) => {
        if (pose.flat || e.button !== 0) return
        drag.current = { x: e.clientX, y: e.clientY, rx: pose.rx, ry: pose.ry }
        ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        setPose({ ry: Math.max(-60, Math.min(60, d.ry + (e.clientX - d.x) * 0.25)), rx: Math.max(-35, Math.min(35, d.rx - (e.clientY - d.y) * 0.2)) })
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      <div className="lv-stack" style={{ transform: stackTransform(pose), width: `min(52vw, calc(60vh * ${a}))`, aspectRatio: String(a) }}>
        {children}
      </div>
    </div>
  )
}

export function LayerPlane({ id, i, count, pose, src, alt, hi, dim, busy }: { id: string; i: number; count: number; pose: Pose; src: string; alt: string; hi?: boolean; dim?: boolean; busy?: boolean }) {
  const style: CSSProperties = { transform: layerTransform(i, count, pose) }
  return (
    <div className={'lv-plane' + (hi ? ' hi' : '') + (dim ? ' dim' : '') + (busy ? ' busy' : '')} style={style} data-layer={id}>
      {src && <img src={src} alt={alt} draggable={false} />}
    </div>
  )
}
