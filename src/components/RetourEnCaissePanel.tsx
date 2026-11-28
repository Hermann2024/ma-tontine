import { formatMoney } from '../lib/finance'
import {
  availableRetourToUse,
  computeRetourEnCaisseBalance,
  retourEnCaisseHistory,
  sessionRetourLeftover,
} from '../lib/retourEnCaisse'
import type { MonthSession } from '../types'

interface Props {
  sessions: MonthSession[]
  session: MonthSession
  readOnly?: boolean
  onSetUsed: (amount: number) => void
}

export function RetourEnCaissePanel({
  sessions,
  session,
  readOnly = false,
  onSetUsed,
}: Props) {
  const balance = computeRetourEnCaisseBalance(sessions)
  const leftover = sessionRetourLeftover(session)
  const used = session.retourEnCaisseUsed || 0
  const maxUse = availableRetourToUse(sessions, session)
  const history = retourEnCaisseHistory(sessions)

  return (
    <section className="panel retour-caisse-panel">
      <div className="panel-head">
        <div>
          <h2>Retour en caisse</h2>
          <p>
            Reliquat de cotisation non pris par les postulants. Le solde reste disponible
            pour le mois suivant ou les mois d&apos;après.
          </p>
        </div>
      </div>

      <div className="stats" style={{ marginBottom: '1rem' }}>
        <div className="stat">
          <label>Solde disponible</label>
          <strong>{formatMoney(balance)}</strong>
        </div>
        <div className="stat">
          <label>
            {session.closed
              ? 'Crédité à la clôture'
              : 'Reliquat de ce mois (à la clôture)'}
          </label>
          <strong>
            {formatMoney(
              session.closed ? session.retourEnCaisseCredited || 0 : leftover,
            )}
          </strong>
        </div>
        <div className="stat">
          <label>Prélevé pour ce mois</label>
          <strong>{formatMoney(used)}</strong>
        </div>
      </div>

      {!readOnly && (
        <div className="toolbar" style={{ marginBottom: '1rem' }}>
          <div className="field">
            <label htmlFor="retour-prelever">
              Prélever sur le retour en caisse (ajoute à la cotisation)
            </label>
            <input
              id="retour-prelever"
              type="number"
              min={0}
              step={0.01}
              max={maxUse}
              value={used || ''}
              placeholder="0"
              title={`Maximum ${formatMoney(maxUse)}`}
              onChange={(e) => onSetUsed(Number(e.target.value) || 0)}
            />
          </div>
          {maxUse > 0.009 && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => onSetUsed(maxUse)}
            >
              Tout prélever ({formatMoney(maxUse)})
            </button>
          )}
        </div>
      )}

      {leftover > 0.009 && !session.closed && (
        <p className="pot-share-hint">
          À la clôture, <strong>{formatMoney(leftover)}</strong> seront ajoutés
          au solde pour les mois suivants.
        </p>
      )}

      <h3 className="integrity-subtitle">Historique</h3>
      {history.length === 0 ? (
        <div className="empty">Aucun mouvement pour le moment.</div>
      ) : (
        <div className="table-wrap cell-grid">
          <table className="grid-table" style={{ minWidth: 480 }}>
            <thead>
              <tr>
                <th>Séance</th>
                <th>Entrée / reliquat</th>
                <th>Prélèvement</th>
                <th>Statut</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.sessionId}>
                  <td>{h.label}</td>
                  <td>{formatMoney(h.credited)}</td>
                  <td>{formatMoney(h.used)}</td>
                  <td>
                    {h.closed ? (
                      <span className="badge badge-ok">Clôturée</span>
                    ) : (
                      <span className="badge badge-warn">En cours</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
