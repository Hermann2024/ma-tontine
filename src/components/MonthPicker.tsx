import { MONTHS_FR } from '../types'

interface Props {
  day: number
  month: number
  year: number
  onChange: (day: number, month: number, year: number) => void
  onOpenOrCreate: (day: number, month: number, year: number) => void
}

function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate()
}

export function MonthPicker({ day, month, year, onChange, onOpenOrCreate }: Props) {
  const maxDay = daysInMonth(year, month)
  const safeDay = Math.min(day, maxDay)
  const years = Array.from({ length: 7 }, (_, i) => year - 2 + i)

  return (
    <div className="toolbar">
      <div className="field">
        <label htmlFor="jour">Jour</label>
        <select
          id="jour"
          value={safeDay}
          onChange={(e) => onChange(Number(e.target.value), month, year)}
        >
          {Array.from({ length: maxDay }, (_, i) => i + 1).map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="mois">Mois</label>
        <select
          id="mois"
          value={month}
          onChange={(e) => {
            const m = Number(e.target.value)
            const max = daysInMonth(year, m)
            onChange(Math.min(safeDay, max), m, year)
          }}
        >
          {MONTHS_FR.map((label, i) => (
            <option key={label} value={i + 1}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="annee">Année</label>
        <select
          id="annee"
          value={year}
          onChange={(e) => {
            const y = Number(e.target.value)
            const max = daysInMonth(y, month)
            onChange(Math.min(safeDay, max), month, y)
          }}
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => onOpenOrCreate(safeDay, month, year)}
      >
        Nouvelle réunion
      </button>
    </div>
  )
}
