import { useMemo, useState } from 'react'
import { aidToReplenish, ensureAidBalances } from '../lib/aidFund'
import { formatMoney } from '../lib/finance'
import { displayName } from '../lib/members'
import {
  DEUIL_REASONS,
  FOND_AIDE_CIBLE,
  FOND_AIDE_DEUIL,
  NAISSANCE_DON,
  type AidEvent,
  type DeuilReason,
  type Member,
} from '../types'

interface Props {
  members: Member[]
  aidFundBalances: Record<string, number>
  aidEvents: AidEvent[]
  onRecordDeuil: (
    beneficiaryId: string,
    reason: DeuilReason,
    date: string,
  ) => string | null
  onRecordNaissance: (
    beneficiaryId: string,
    date: string,
    note: string,
  ) => string | null
  onReplenish: (memberId: string, amount: number) => void
  readOnly?: boolean
}

export function AidFundPanel({
  members,
  aidFundBalances,
  aidEvents,
  onRecordDeuil,
  onRecordNaissance,
  onReplenish,
  readOnly = false,
}: Props) {
  const balances = useMemo(
    () => ensureAidBalances(aidFundBalances, members),
    [aidFundBalances, members],
  )
  const [beneficiaryId, setBeneficiaryId] = useState(members[0]?.id ?? '')
  const [reason, setReason] = useState<DeuilReason>('Père')
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [error, setError] = useState<string | null>(null)

  const [naissanceParentId, setNaissanceParentId] = useState(
    members[0]?.id ?? '',
  )
  const [naissanceDate, setNaissanceDate] = useState(
    new Date().toISOString().slice(0, 10),
  )
  const [naissanceNote, setNaissanceNote] = useState('')
  const [naissanceError, setNaissanceError] = useState<string | null>(null)

  const totalDeuil =
    members.length > 1 ? (members.length - 1) * FOND_AIDE_DEUIL : 0
  const totalNaissance =
    members.length > 1 ? (members.length - 1) * NAISSANCE_DON : 0

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Fond d&apos;aide &amp; occasions</h2>
        </div>
      </div>

      <div className="stats" style={{ marginBottom: '1rem' }}>
        <div className="stat">
          <label>Cible fond d&apos;aide</label>
          <strong>{formatMoney(FOND_AIDE_CIBLE)}</strong>
        </div>
        <div className="stat">
          <label>Deuil / membre</label>
          <strong>{formatMoney(FOND_AIDE_DEUIL)}</strong>
        </div>
        <div className="stat">
          <label>Versé au endeuillé</label>
          <strong>{formatMoney(totalDeuil)}</strong>
        </div>
        <div className="stat">
          <label>Naissance / membre</label>
          <strong>{formatMoney(NAISSANCE_DON)}</strong>
        </div>
        <div className="stat">
          <label>Versé au parent</label>
          <strong>{formatMoney(totalNaissance)}</strong>
        </div>
      </div>

      <div className="table-wrap cell-grid" style={{ marginBottom: '1rem' }}>
        <table className="grid-table" style={{ minWidth: 520 }}>
          <thead>
            <tr>
              <th>Membre</th>
              <th>Fond d&apos;aide</th>
              <th>À recompléter</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => {
              const solde = balances[m.id] ?? FOND_AIDE_CIBLE
              const need = aidToReplenish(solde)
              return (
                <tr key={m.id}>
                  <td className="name-cell">{displayName(m)}</td>
                  <td>{formatMoney(solde)}</td>
                  <td>{formatMoney(need)}</td>
                  <td>
                    {need > 0 && !readOnly && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => onReplenish(m.id, need)}
                      >
                        Recompléter {formatMoney(need)}
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {!readOnly && (
      <>
      <h3 style={{ margin: '0 0 0.75rem', fontSize: '1rem' }}>Deuil</h3>
      <div className="toolbar" style={{ alignItems: 'end' }}>
        <div className="field">
          <label htmlFor="deuil-membre">Membre en deuil</label>
          <select
            id="deuil-membre"
            value={beneficiaryId}
            onChange={(e) => setBeneficiaryId(e.target.value)}
          >
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {displayName(m)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="deuil-motif">Motif</label>
          <select
            id="deuil-motif"
            value={reason}
            onChange={(e) => setReason(e.target.value as DeuilReason)}
          >
            {DEUIL_REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="deuil-date">Date</label>
          <input
            id="deuil-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="btn btn-gold"
          onClick={() => {
            const err = onRecordDeuil(beneficiaryId, reason, date)
            setError(err)
          }}
        >
          Enregistrer le deuil
        </button>
      </div>
      {error && (
        <p style={{ color: 'var(--coral)', marginTop: '0.75rem' }}>{error}</p>
      )}

      <h3 style={{ margin: '1.25rem 0 0.75rem', fontSize: '1rem' }}>
        Naissance
      </h3>
      <div className="toolbar" style={{ alignItems: 'end' }}>
        <div className="field">
          <label htmlFor="naissance-parent">Parent bénéficiaire</label>
          <select
            id="naissance-parent"
            value={naissanceParentId}
            onChange={(e) => setNaissanceParentId(e.target.value)}
          >
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {displayName(m)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="naissance-note">Note (optionnel)</label>
          <input
            id="naissance-note"
            type="text"
            placeholder="Prénom du bébé…"
            value={naissanceNote}
            onChange={(e) => setNaissanceNote(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="naissance-date">Date</label>
          <input
            id="naissance-date"
            type="date"
            value={naissanceDate}
            onChange={(e) => setNaissanceDate(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="btn btn-gold"
          onClick={() => {
            const err = onRecordNaissance(
              naissanceParentId,
              naissanceDate,
              naissanceNote,
            )
            setNaissanceError(err)
            if (!err) setNaissanceNote('')
          }}
        >
          Enregistrer la naissance
        </button>
      </div>
      {naissanceError && (
        <p style={{ color: 'var(--coral)', marginTop: '0.75rem' }}>
          {naissanceError}
        </p>
      )}
      </>
      )}

      {aidEvents.length > 0 && (
        <div className="table-wrap cell-grid" style={{ marginTop: '1rem' }}>
          <table className="grid-table" style={{ minWidth: 620 }}>
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Bénéficiaire</th>
                <th>Détail</th>
                <th>Reçu</th>
              </tr>
            </thead>
            <tbody>
              {[...aidEvents].reverse().map((e) => {
                const m = members.find((x) => x.id === e.beneficiaryId)
                return (
                  <tr key={e.id}>
                    <td>{e.date}</td>
                    <td>{e.kind === 'naissance' ? 'Naissance' : 'Deuil'}</td>
                    <td className="name-cell">{m ? displayName(m) : '—'}</td>
                    <td>{e.reason}</td>
                    <td>{formatMoney(e.totalReceived)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
