import { RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Button } from '../ui/Button'
import { Field, inputClass } from '../ui/Field'

const POINTS = Array.from({ length: 9 }, (_, index) => ({
  number: index + 1,
  x: 42 + (index % 3) * 78,
  y: 42 + Math.floor(index / 3) * 78
}))

function parsePattern(value: string): number[] | null {
  if (!value.trim() || value.trim() === 'Sin patrón') return []
  if (!/^[1-9](\s*->\s*[1-9])*$/.test(value.trim())) return null
  const values = value.split('->').map((part) => Number(part.trim()))
  return new Set(values).size === values.length ? values : null
}

export function serializePattern(sequence: number[]): string {
  return sequence.length ? sequence.join(' -> ') : 'Sin patrón'
}

interface PatternInputProps {
  id: string
  value: string
  onChange: (value: string) => void
  disabled: boolean
}

export function PatternInput({ id, value, onChange, disabled = false }: PatternInputProps) {
  const parsed = useMemo(() => parsePattern(value), [value])
  const [legacy, setLegacy] = useState(parsed === null)
  const [drawing, setDrawing] = useState(false)
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const sequence = parsed ?? []

  useEffect(() => {
    if (parsed === null) setLegacy(true)
  }, [parsed])

  const pointAt = (event: ReactPointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return null
    const x = ((event.clientX - rect.left) / rect.width) * 240
    const y = ((event.clientY - rect.top) / rect.height) * 240
    let nearest: { number: number; distance: number } | null = null
    for (const candidate of POINTS) {
      const distance = Math.hypot(candidate.x - x, candidate.y - y)
      if (distance <= 16 && (!nearest || distance < nearest.distance)) nearest = { number: candidate.number, distance }
    }
    return { x, y, number: nearest?.number ?? null }
  }

  const begin = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (disabled || event.button !== 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const position = pointAt(event)
    setDrawing(true)
    setCursor(position ? { x: position.x, y: position.y } : null)
    onChange(serializePattern(position?.number ? [position?.number] : []))
  }

  const move = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (!drawing || disabled) return
    event.preventDefault()
    const position = pointAt(event)
    if (!position) return
    setCursor({ x: position.x, y: position.y })
    if (position.number && !sequence.includes(position.number)) {
      onChange(serializePattern([...sequence, position.number]))
    }
  }

  const end = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    setDrawing(false)
    setCursor(null)
  }

  if (legacy) {
    return (
      <div className="pattern-legacy">
        <Field id={id} label="Valor de patrón heredado" hint="Este texto no tiene el formato 1 -> 2 -> 5; se conservará literalmente hasta que decidas sustituirlo.">
          <input id={id} className={inputClass} value={value} onChange={(event) => onChange(event.target.value || 'Sin patrón')} disabled={disabled} />
        </Field>
        <Button icon={RotateCcw} onClick={() => { setLegacy(false); onChange('Sin patrón') }} disabled={disabled}>Dibujar un patrón nuevo</Button>
      </div>
    )
  }

  const polyline = sequence.map((number) => {
    const point = POINTS[number - 1]
    return point ? `${point.x},${point.y}` : ''
  }).filter(Boolean).join(' ')
  const lastPoint = sequence.length ? POINTS[(sequence.at(-1) ?? 1) - 1] : undefined

  return (
    <div className="pattern-editor">
      <svg
        ref={svgRef}
        id={id}
        className="pattern-svg"
        viewBox="0 0 240 240"
        role="img"
        aria-label={`Patrón de desbloqueo: ${value || 'Sin patrón'}`}
        onPointerDown={begin}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={() => { setDrawing(false); setCursor(null) }}
      >
        <rect x="1" y="1" width="238" height="238" rx="18" className="pattern-background" />
        {sequence.length > 1 ? <polyline points={polyline} className="pattern-line" /> : null}
        {drawing && cursor && lastPoint ? <line x1={lastPoint.x} y1={lastPoint.y} x2={cursor.x} y2={cursor.y} className="pattern-line-live" /> : null}
        {POINTS.map((point) => {
          const selected = sequence.includes(point.number)
          return <g key={point.number} className={selected ? 'pattern-point selected' : 'pattern-point'}>
            <circle cx={point.x} cy={point.y} r={selected ? 17 : 13} />
            <circle cx={point.x} cy={point.y} r={selected ? 10 : 4} className="pattern-point-core" />
            {selected ? <text x={point.x} y={point.y - 23} textAnchor="middle">{point.number}</text> : null}
          </g>
        })}
      </svg>
      <div className="pattern-details">
        <p>Desliza sobre los puntos con el ratón o el dedo. Cada punto se usa una sola vez.</p>
        <output htmlFor={id} className="pattern-value">{value || 'Sin patrón'}</output>
        <div className="pattern-keyboard" aria-label="Seleccionar puntos con teclado">
          {POINTS.map((point) => <button key={point.number} type="button" className={sequence.includes(point.number) ? 'selected' : ''} aria-pressed={sequence.includes(point.number)} disabled={disabled || sequence.includes(point.number)} onClick={() => onChange(serializePattern([...sequence, point.number]))}>{point.number}</button>)}
        </div>
        <Button icon={RotateCcw} onClick={() => onChange('Sin patrón')} disabled={disabled || sequence.length === 0}>Limpiar patrón</Button>
      </div>
    </div>
  )
}
