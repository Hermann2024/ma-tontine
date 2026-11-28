import { useMemo, useState } from 'react'
import { aidEventKindLabel, aidToReplenish, ensureAidBalances } from '../lib/aidFund'
import { formatMoney } from '../lib/finance'
import { displayName } from '../lib/members'
import {
  DEUIL_REASONS,
  type AidEvent,
  type AssociationSettings,
  type DeuilReason,
  type Member,
} from '../types'

interface Props {
  members: Member[]
  aidFundBalances: Record<string, number>
  aidEvents: AidEvent[]
  settings: AssociationSettings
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
  settings,
  onRecordDeuil,
  onRecordNaissance,
  onReplenish,
  readOnly = false,
}: Props) {
  const cible = settings.fondAideCible
  const deuil = settings.fondAideDeuil
  const naissanceFromCatalog = settings.occasionTypes.find(
    (o) => o.id === 'naissance' && o.enabled,
  )
  const naissance =
    naissanceFromCatalog?.amountPerMember ?? settings.naissanceDon
  const money = (n: number) => formatMoney(n, settings.currency)

  const balances = useMemo(
    () => ensureAidBalances(aidFundBalances, members, cible),
    [aidFundBalances, members, cible],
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

  const totalDeuil = members.length > 1 ? (members.length - 1) * deuil : 0
  const totalNaissance =
    members.length > 1 ? (members.length - 1) * naissance : 0

  if (!settings.enableFondAide && !settings.enableNaissance) {
    return (
      <section className="panel">
        <h2>Solidarité</h2>
        <p>
          Fond d&apos;aide et naissances sont désactivés dans les paramètres de
          l&apos;association.
        </p>
      </section>
    )
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Fond d&apos;aide &amp; naissances</h2>
        </div>
      </div>

      {settings.enableFondAide && (
        <div className="stats" style={{ marginBottom: '1rem' }}>
          <div className="stat">
            <label>Cible fond d&apos;aide</label>
            <strong>{money(cible)}</strong>
          </div>
          <div className="stat">
            <label>Deuil / membre</label>
            <strong>{money(deuil)}</strong>
          </div>
          <div className="stat">
            <label>Versé au endeuillé</label>
            <strong>{money(totalDeuil)}</strong>
          </div>
          {settings.enableNaissance && (
            <>
              <div className="stat">
                <label>Naissance / membre</label>
                <strong>{money(naissance)}</strong>
              </div>
              <div className="stat">
                <label>Versé au parent</label>
                <strong>{money(totalNaissance)}</strong>
              </div>
            </>
          )}
        </div>
      )}

      {settings.enableFondAide && (
        <div className="table-wrap cell-grid" style={{ marginBottom: '1rem' }}>
          <table className="grid-table" style={{ minWidth: 520 }}>
            <thead>
              <tr>
                <th>Membre</th>
                <th>Solde</th>
                <th>À recompléter</th>
                {!readOnly && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {members.map((m) => {
                const bal = balances[m.id] ?? cible
                const need = aidToReplenish(bal, cible)
                return (
                  <tr key={m.id}>
                    <td>{displayName(m)}</td>
                    <td>{money(bal)}</td>
                    <td>{need > 0 ? money(need) : '—'}</td>
                    {!readOnly && (
                      <td>
                        {need > 0 ? (
                          <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() => onReplenish(m.id, need)}
                          >
                            Recompléter {money(need)}
                          </button>
                        ) : null}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {settings.enableFondAide && !readOnly && (
        <form
          className="inline-form"
          style={{ marginBottom: '1.2rem' }}
          onSubmit={(e) => {
            e.preventDefault()
            const err = onRecordDeuil(beneficiaryId, reason, date)
            setError(err)
          }}
        >
          <h3 className="integrity-subtitle">Enregistrer un deuil</h3>
          <label>
            Bénéficiaire
            <select
              value={beneficiaryId}
              onChange={(e) => setBeneficiaryId(e.target.value)}
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {displayName(m)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Motif
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value as DeuilReason)}
            >
              {DEUIL_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <label>
            Date
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          {error && <p className="saas-error">{error}</p>}
          <button type="submit" className="btn btn-primary">
            Prélever {money(deuil)} / membre
          </button>
        </form>
      )}

      {settings.enableNaissance && !readOnly && (
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault()
            const err = onRecordNaissance(
              naissanceParentId,
              naissanceDate,
              naissanceNote,
            )
            setNaissanceError(err)
          }}
        >
          <h3 className="integrity-subtitle">Enregistrer une naissance</h3>
          <label>
            Parent
            <select
              value={naissanceParentId}
              onChange={(e) => setNaissanceParentId(e.target.value)}
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {displayName(m)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Date
            <input
              type="date"
              value={naissanceDate}
              onChange={(e) => setNaissanceDate(e.target.value)}
            />
          </label>
          <label>
            Note
            <input
              value={naissanceNote}
              onChange={(e) => setNaissanceNote(e.target.value)}
              placeholder="Prénom…"
            />
          </label>
          {naissanceError && <p className="saas-error">{naissanceError}</p>}
          <button type="submit" className="btn btn-primary">
            Don {money(naissance)} / membre
          </button>
        </form>
      )}

      {aidEvents.length > 0 && (
        <div className="table-wrap cell-grid" style={{ marginTop: '1rem' }}>
          <h3 className="integrity-subtitle">Historique</h3>
          <table className="grid-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Bénéficiaire</th>
                <th>Détail</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {aidEvents.map((ev) => {
                const m = members.find((x) => x.id === ev.beneficiaryId)
                return (
                  <tr key={ev.id}>
                    <td>{ev.date}</td>
                    <td>{aidEventKindLabel(ev.kind)}</td>
                    <td>{m ? displayName(m) : ev.beneficiaryId}</td>
                    <td>{ev.reason}</td>
                    <td>{money(ev.totalReceived)}</td>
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
