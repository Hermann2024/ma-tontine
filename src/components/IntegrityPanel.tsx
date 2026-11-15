import { useMemo } from 'react'
import { buildMetierAlerts } from '../lib/alerts'
import { formatDateFr, formatMoney } from '../lib/finance'
import {
  canCloseSession,
  computeCashPosition,
  runIntegrityChecks,
  type IntegrityLevel,
} from '../lib/integrity'
import type { AppState, MonthSession } from '../types'

interface Props {
  state: AppState
  session: MonthSession
  onClose: (closedByRole?: string) => void
  onReopen: () => void
}

function levelClass(level: IntegrityLevel | 'info' | 'warn' | 'danger'): string {
  if (level === 'ok') return 'integrity-ok'
  if (level === 'warn' || level === 'info') return 'integrity-warn'
  return 'integrity-error'
}

function levelLabel(level: string): string {
  if (level === 'ok') return 'OK'
  if (level === 'warn') return 'Attention'
  if (level === 'info') return 'Info'
  return 'Bloquant'
}

export function IntegrityPanel({ state, session, onClose, onReopen }: Props) {
  const checks = useMemo(
    () => runIntegrityChecks(state, session),
    [state, session],
  )
  const alerts = useMemo(
    () => buildMetierAlerts(state, session),
    [state, session],
  )
  const cash = useMemo(
    () => computeCashPosition(state, session),
    [state, session],
  )
  const closable = canCloseSession(checks)
  const bureau = session.bureau

  return (
    <section className="panel integrity-panel">
      <div className="panel-head">
        <div>
          <h2>Contrôle &amp; sûreté</h2>
        </div>
        {session.closed ? (
          <span className="badge badge-ok">Séance clôturée</span>
        ) : (
          <span className="badge badge-warn">Séance ouverte</span>
        )}
      </div>

      {session.closed && (
        <div className="session-closed-banner">
          <div>
            <strong>Séance figée</strong>
            <span>
              {session.closedAt
                ? ` le ${formatDateFr(session.closedAt.slice(0, 10))}`
                : ''}
              {session.closedByRole ? ` · ${session.closedByRole}` : ''}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              if (
                confirm(
                  'Rouvrir la séance ? Les chiffres pourront à nouveau être modifiés.',
                )
              ) {
                onReopen()
              }
            }}
          >
            Rouvrir
          </button>
        </div>
      )}

      <div className="integrity-cash">
        <div className="pot-share-stat">
          <span>Fond de caisse</span>
          <strong>{formatMoney(cash.fondDeCaisse)}</strong>
        </div>
        <div className="pot-share-stat is-retour">
          <span>Retour en caisse</span>
          <strong>{formatMoney(cash.retourEnCaisse)}</strong>
        </div>
        <div className="pot-share-stat">
          <span>Capital dû (emprunts)</span>
          <strong>{formatMoney(cash.capitalDu)}</strong>
        </div>
        <div className="pot-share-stat">
          <span>Intérêts période dus</span>
          <strong>{formatMoney(cash.interetsPeriodeDus)}</strong>
        </div>
      </div>

      <h3 className="integrity-subtitle">Contrôles d&apos;intégrité</h3>
      <ul className="integrity-list">
        {checks.map((c) => (
          <li key={c.id} className={levelClass(c.level)}>
            <span className="integrity-pill">{levelLabel(c.level)}</span>
            <div>
              <strong>{c.label}</strong>
              <p>{c.detail}</p>
            </div>
          </li>
        ))}
      </ul>

      <h3 className="integrity-subtitle">Alertes métier</h3>
      {alerts.length === 0 ? (
        <p className="previous-month-muted">Aucune alerte pour le moment.</p>
      ) : (
        <ul className="integrity-list">
          {alerts.map((a) => (
            <li key={a.id} className={levelClass(a.level)}>
              <span className="integrity-pill">{levelLabel(a.level)}</span>
              <div>
                <strong>{a.title}</strong>
                <p>{a.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {!session.closed && (
        <div className="integrity-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!closable}
            title={
              closable
                ? 'Figer les chiffres de cette séance'
                : 'Corrigez les contrôles bloquants avant de clôturer'
            }
            onClick={() => {
              if (!closable) return
              const role = bureau?.presidentId
                ? 'Président du jour'
                : 'Bureau du jour'
              if (
                confirm(
                  'Clôturer la séance ? Les montants et le pot ne seront plus modifiables.',
                )
              ) {
                onClose(role)
              }
            }}
          >
            Clôturer la séance
          </button>
          {!closable && (
            <span className="integrity-blocked-hint">
              Des contrôles bloquants empêchent la clôture.
            </span>
          )}
        </div>
      )}
    </section>
  )
}
