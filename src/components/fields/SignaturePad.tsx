import { useRef, type PointerEvent } from 'react'
import { Button, Space } from 'antd'
import type { SignaturePoint, SignatureStrokes } from '../../api/signature'

export function hasSignature(strokes: SignatureStrokes) {
  return strokes.some(stroke => stroke.some(point => point.x !== stroke[0].x || point.y !== stroke[0].y))
}

// Normalized coordinates make signatures independent of screen size.
export default function SignaturePad({ strokes, onChange }: { strokes: SignatureStrokes; onChange: (value: SignatureStrokes) => void }) {
  const pointer = useRef<number>()
  const active = useRef(strokes)
  active.current = strokes
  function point(event: PointerEvent<SVGSVGElement>): SignaturePoint {
    const rect = event.currentTarget.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
    }
  }
  function update(next: SignatureStrokes) {
    active.current = next
    onChange(next)
  }
  return <Space direction="vertical" style={{ width: '100%' }}>
    <svg role="img" aria-label="手写签名区域" viewBox="0 0 600 240" preserveAspectRatio="none"
      style={{ display: 'block', width: '100%', aspectRatio: '5 / 2', border: '1px solid #cbd5e1', borderRadius: 6, background: '#fff', touchAction: 'none', userSelect: 'none' }}
      onPointerDown={event => {
        if (pointer.current !== undefined || event.button !== 0 || strokes.length >= 128) return
        event.currentTarget.setPointerCapture(event.pointerId)
        pointer.current = event.pointerId
        update([...active.current, [point(event)]])
      }}
      onPointerMove={event => {
        if (pointer.current !== event.pointerId || active.current.reduce((count, stroke) => count + stroke.length, 0) >= 8192) return
        const next = active.current.slice()
        next[next.length - 1] = [...next[next.length - 1], point(event)]
        update(next)
      }}
      onPointerUp={() => { pointer.current = undefined }}
      onPointerCancel={() => { pointer.current = undefined }}
      onLostPointerCapture={() => { pointer.current = undefined }}>
      {strokes.map((stroke, index) => <polyline key={index} points={stroke.map(p => p.x * 600 + ',' + p.y * 240).join(' ')}
        fill="none" stroke="#18202c" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />)}
    </svg>
    <Space>
      <Button disabled={!strokes.length} onClick={() => update(strokes.slice(0, -1))}>撤销一笔</Button>
      <Button disabled={!strokes.length} onClick={() => update([])}>清空</Button>
    </Space>
  </Space>
}
