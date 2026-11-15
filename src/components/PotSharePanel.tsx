import { useEffect, useState } from 'react'
import {
  computePotShareSummary,
  normalizeSessionBeneficiaries,
  potTotalFromCotisations,
} from '../lib/beneficiaries'
import { formatMoney, round2 } from '../lib/finance'
import { displayName } from '../lib/members'
import { MAX_POT_BENEFICIARIES, type Member, type MonthSession } from '../types'

interface Props {
  members: Member[]
  session: MonthSession
  onToggleBeneficiary: (memberId: string) => void
  onSetBeneficiaryAmount: (memberId: string, amount: number) => void
  onSetAllAmounts: (amounts: Record<string, number>) => void
  readOnly?: boolean
}

export function PotSharePanel({
  members,
  session,
  onToggleBeneficiary,
  onSetBeneficiaryAmount,
  onSetAllAmounts,
  readOnly = false,
}: Props) {
  const potTotal = potTotalFromCotisations(session)
  const shares = normalizeSessionBeneficiaries(session)
  const summary = computePotShareSummary(session, potTotal)
  const memberMap = new Map(members.map((m) => [m.id, m]))
  const selected = new Set(shares.map((s) => s.memberId))
  const canAdd = shares.length < MAX_POT_BENEFICIARIES

  /** Texte local pour saisir confortablement (ex. 7000) sans perdre le focus */
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const shareKey = shares.map((s) => `${s.memberId}:${s.amount}`).join('|')

  useEffect(() => {
    setDrafts((prev) => {
      const next: Record<string, string> = {}
      for (const s of shares) {
        const focused =
          typeof document !== 'undefined' &&
          document.activeElement?.id === `wish-${s.memberId}`
        if (focused && prev[s.memberId] != null) {
          next[s.memberId] = prev[s.memberId]
        } else {
          next[s.memberId] = s.amount > 0 ? String(s.amount) : ''
        }
      }
      return next
    })
    // shareKey capture les montants / liste des postulants
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shareKey])

  const meterPct =
    summary.potTotal > 0
      ? Math.min(100, Math.max(0, (summary.allocated / summary.potTotal) * 100))
      : 0

  const splitEqual = () => {
    if (shares.length === 0 || summary.potTotal <= 0) return
    const n = shares.length
    const base = round2(Math.floor((summary.potTotal / n) * 100) / 100)
    const amounts: Record<string, number> = {}
    let used = 0
    shares.forEach((s, i) => {
      if (i === n - 1) {
        amounts[s.memberId] = round2(summary.potTotal - used)
      } else {
        amounts[s.memberId] = base
        used = round2(used + base)
      }
    })
    onSetAllAmounts(amounts)
  }

  const giveRestTo = (memberId: string) => {
    const others = shares
      .filter((s) => s.memberId !== memberId)
      .reduce((sum, s) => sum + (s.amount || 0), 0)
    const rest = round2(Math.max(0, summary.potTotal - others))
    onSetBeneficiaryAmount(memberId, rest)
  }

  const commitDraft = (memberId: string, raw: string) => {
    const cleaned = raw.replace(',', '.').trim()
    const value = cleaned === '' ? 0 : Number(cleaned)
    onSetBeneficiaryAmount(memberId, Number.isFinite(value) ? value : 0)
  }

  return (
    <section className="panel pot-share">
      <div className="panel-head">
        <div>
          <h2>Répartition du pot</h2>
        </div>
      </div>

      <div className="pot-share-summary">
        <div className="pot-share-stat">
          <span>Pot = Σ cotisations</span>
          <strong>{formatMoney(summary.potTotal)}</strong>
        </div>
        <div className="pot-share-stat">
          <span>Dons (souhaits)</span>
          <strong>{formatMoney(summary.allocated)}</strong>
        </div>
        <div
          className={`pot-share-stat ${
            summary.overAllocated
              ? 'is-bad'
              : summary.retourEnCaisse > 0
                ? 'is-retour'
                : 'is-ok'
          }`}
        >
          <span>
            {summary.overAllocated ? 'Trop attribué' : 'Retour en caisse'}
          </span>
          <strong>
            {formatMoney(
              summary.overAllocated
                ? Math.abs(summary.remaining)
                : summary.retourEnCaisse,
            )}
          </strong>
        </div>
      </div>

      <div
        className={`pot-share-meter ${
          summary.overAllocated
            ? 'is-bad'
            : summary.retourEnCaisse > 0
              ? 'is-retour'
              : 'is-ok'
        }`}
        role="progressbar"
        aria-valuenow={meterPct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="pot-share-meter-fill" style={{ width: `${meterPct}%` }} />
      </div>

      {summary.retourEnCaisse > 0 && !summary.overAllocated && (
        <p className="pot-share-hint">
          Les postulants n&apos;ont pas pris tout le pot :{' '}
          <strong>{formatMoney(summary.retourEnCaisse)}</strong> iront en retour
          en caisse et seront rappelés dans « Infos mois dernier ».
        </p>
      )}

      <div className="pot-share-actions">
        <div className="field">
          <label htmlFor="add-postulant">Ajouter un postulant</label>
          <select
            id="add-postulant"
            defaultValue=""
            disabled={readOnly || !canAdd}
            onChange={(e) => {
              const id = e.target.value
              if (id) onToggleBeneficiary(id)
              e.target.value = ''
            }}
          >
            <option value="">
              {canAdd
                ? 'Choisir un membre…'
                : `Maximum ${MAX_POT_BENEFICIARIES} atteints`}
            </option>
            {members
              .filter((m) => !selected.has(m.id))
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {displayName(m)}
                </option>
              ))}
          </select>
        </div>
        {shares.length > 0 && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={splitEqual}
            disabled={readOnly || summary.potTotal <= 0}
            title={
              summary.potTotal <= 0
                ? 'Saisis d’abord les cotisations du mois'
                : 'Répartir le pot également'
            }
          >
            Partager à parts égales
          </button>
        )}
      </div>

      {shares.length === 0 ? (
        <div className="empty pot-share-empty">Aucun postulant pour ce mois.</div>
      ) : (
        <div className="pot-share-grid">
          {shares.map((share) => {
            const member = memberMap.get(share.memberId)
            const pct =
              summary.potTotal > 0
                ? round2((share.amount / summary.potTotal) * 100)
                : 0
            return (
              <article key={share.memberId} className="pot-share-card">
                <header>
                  <strong>{member ? displayName(member) : '—'}</strong>
                  {!readOnly && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => onToggleBeneficiary(share.memberId)}
                    >
                      Retirer
                    </button>
                  )}
                </header>
                <div className="field">
                  <label htmlFor={`wish-${share.memberId}`}>
                    Souhait (pris sur le pot)
                  </label>
                  <input
                    id={`wish-${share.memberId}`}
                    type="text"
                    inputMode="decimal"
                    className="pot-amount-input"
                    value={drafts[share.memberId] ?? ''}
                    placeholder="ex. 7000 (pas la cotisation)"
                    disabled={readOnly}
                    onChange={(e) => {
                      const raw = e.target.value
                      setDrafts((d) => ({ ...d, [share.memberId]: raw }))
                      if (raw === '' || /^-?\d*[.,]?\d*$/.test(raw)) {
                        commitDraft(share.memberId, raw)
                      }
                    }}
                    onBlur={(e) => commitDraft(share.memberId, e.target.value)}
                  />
                </div>
                <div className="pot-share-card-meta">
                  <span>{pct} % du pot</span>
                  {!readOnly && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => giveRestTo(share.memberId)}
                      disabled={summary.potTotal <= 0}
                    >
                      Prendre le reste
                    </button>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
