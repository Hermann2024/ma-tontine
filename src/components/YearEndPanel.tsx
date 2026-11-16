import { useMemo, useState } from 'react'
import {
  computeYearEndSettlement,
  formatDateFr,
  formatMoney,
  round2,
} from '../lib/finance'
import { downloadGroupSituationPdf } from '../lib/groupSituationPdf'
import { downloadMemberBilanPdf } from '../lib/memberBilanPdf'
import { displayName } from '../lib/members'
import { downloadSavingsDistributionPdf } from '../lib/savingsDistributionPdf'
import {
  computeMemberYearReviews,
  latestSessionMonth,
} from '../lib/yearReview'
import type {
  AidEvent,
  Loan,
  Member,
  MonthSession,
  YearEndSettlement,
} from '../types'

interface Props {
  year: number
  members: Member[]
  sessions: MonthSession[]
  loans: Loan[]
  settlements: YearEndSettlement[]
  aidFundBalances: Record<string, number>
  aidEvents: AidEvent[]
  onMarkPaid: (year: number, paid: boolean, snapshot: YearEndSettlement) => void
}

export function YearEndPanel({
  year: initialYear,
  members,
  sessions,
  loans,
  settlements,
  aidFundBalances,
  aidEvents,
  onMarkPaid,
}: Props) {
  const yearsFromData = useMemo(() => {
    const set = new Set<number>()
    sessions.forEach((s) => set.add(s.year))
    loans.forEach((l) => {
      if (l.repaidAt) set.add(Number(l.repaidAt.slice(0, 4)))
      set.add(Number(l.borrowDate.slice(0, 4)))
    })
    aidEvents.forEach((e) => set.add(e.year))
    set.add(initialYear)
    return [...set].sort((a, b) => b - a)
  }, [sessions, loans, aidEvents, initialYear])

  const [year, setYear] = useState(initialYear)
  const existing = settlements.find((s) => s.year === year)
  const settlement = computeYearEndSettlement(
    year,
    members,
    sessions,
    loans,
    existing,
  )
  const reviews = computeMemberYearReviews(
    year,
    members,
    sessions,
    loans,
    aidFundBalances,
    aidEvents,
  )
  const savers = settlement.lines
    .filter((l) => l.epargneVersee > 0.009)
    .sort((a, b) => b.epargneVersee - a.epargneVersee)
  const totalEpargneForShare = settlement.totalEpargne || 1

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Bilan de fin d&apos;année</h2>
          <p>
            Les intérêts d&apos;emprunts sont partagés entre les épargnants au
            prorata de leur épargne : chacun récupère son capital + ses intérêts.
          </p>
        </div>
        <div className="panel-head-actions">
          <div className="field">
            <label htmlFor="bilan-annee">Année</label>
            <select
              id="bilan-annee"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
            >
              {yearsFromData.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="btn btn-gold"
            onClick={() =>
              downloadSavingsDistributionPdf({ year, members, settlement })
            }
          >
            PDF répartition épargne
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() =>
              downloadGroupSituationPdf({
                year,
                asOfMonth: latestSessionMonth(sessions, year),
                members,
                sessions,
                loans,
                aidFundBalances,
                aidEvents,
              })
            }
          >
            Situation complète (groupe)
          </button>
        </div>
      </div>

      <div className="stats" style={{ marginBottom: '1rem' }}>
        <div className="stat">
          <label>Épargne totale (capital)</label>
          <strong>{formatMoney(settlement.totalEpargne)}</strong>
        </div>
        <div className="stat">
          <label>Intérêts à partager</label>
          <strong>{formatMoney(settlement.totalInterets)}</strong>
        </div>
        <div className="stat">
          <label>Total à verser</label>
          <strong>{formatMoney(settlement.totalGeneral)}</strong>
        </div>
        <div className="stat">
          <label>Statut</label>
          <strong>
            {settlement.verse ? (
              <span className="badge badge-ok">Versé</span>
            ) : (
              <span className="badge badge-warn">En attente</span>
            )}
          </strong>
        </div>
      </div>

      <h3 className="integrity-subtitle">Répartition aux épargnants</h3>
      {savers.length === 0 ? (
        <p className="previous-month-muted" style={{ marginBottom: '1.2rem' }}>
          Aucune épargne saisie cette année — renseigne la colonne Épargne dans
          les séances.
        </p>
      ) : (
        <div className="table-wrap cell-grid" style={{ marginBottom: '1.4rem' }}>
          <table className="grid-table" style={{ minWidth: 720 }}>
            <thead>
              <tr>
                <th>Épargnant</th>
                <th>Capital épargne</th>
                <th>Part</th>
                <th>Intérêts gagnés</th>
                <th>Total à recevoir</th>
              </tr>
            </thead>
            <tbody>
              {savers.map((l) => {
                const member = members.find((m) => m.id === l.memberId)
                if (!member) return null
                const part = round2(
                  (l.epargneVersee / totalEpargneForShare) * 100,
                )
                return (
                  <tr key={l.memberId}>
                    <td className="name-cell">{displayName(member)}</td>
                    <td>{formatMoney(l.epargneVersee)}</td>
                    <td>{part} %</td>
                    <td>{formatMoney(l.interetEngendre)}</td>
                    <td>
                      <strong>{formatMoney(l.total)}</strong>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {members.length === 0 ? (
        <div className="empty">Aucun membre</div>
      ) : (
        <div className="table-wrap cell-grid">
          <table className="grid-table" style={{ minWidth: 1480 }}>
            <thead>
              <tr>
                <th>Membre</th>
                <th>Cotisations</th>
                <th>Emprunts</th>
                <th>Rembours.</th>
                <th>Remb. intérêt</th>
                <th>Pots reçus</th>
                <th>Cotis. restante</th>
                <th>Mois restants</th>
                <th>Capital dû</th>
                <th>Intérêts dus</th>
                <th>Total à ramener</th>
                <th>Épargne + int.</th>
                <th>PDF</th>
              </tr>
            </thead>
            <tbody>
              {reviews.map((r) => {
                const member = members.find((m) => m.id === r.memberId)
                if (!member) return null
                return (
                  <tr key={r.memberId}>
                    <td className="name-cell">{displayName(member)}</td>
                    <td>{formatMoney(r.cotisation)}</td>
                    <td>{formatMoney(r.emprunt)}</td>
                    <td>{formatMoney(r.remboursement)}</td>
                    <td>{formatMoney(r.remboursementInteret)}</td>
                    <td>
                      {formatMoney(r.potsRecus)}
                      {r.potsCount > 0 ? ` (${r.potsCount})` : ''}
                    </td>
                    <td>{formatMoney(r.aRamenerCotisation)}</td>
                    <td>{r.moisRestantsEcheancier}</td>
                    <td>{formatMoney(r.aRamenerCapitalEmprunt)}</td>
                    <td>{formatMoney(r.aRamenerInteretsEmprunt)}</td>
                    <td>
                      <strong>{formatMoney(r.aRamenerTotal)}</strong>
                    </td>
                    <td>{formatMoney(r.totalEpargnePlusInterets)}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() =>
                          downloadMemberBilanPdf({ year, member, review: r })
                        }
                      >
                        Télécharger
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="actions" style={{ marginTop: '1rem' }}>
        {!settlement.verse ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (
                confirm(
                  `Marquer l'épargne et les intérêts ${year} comme versés ?`,
                )
              ) {
                onMarkPaid(year, true, settlement)
              }
            }}
          >
            Marquer épargne + intérêts versés
          </button>
        ) : (
          <>
            <span style={{ color: 'var(--ink-soft)', fontSize: '0.92rem' }}>
              Versé le {settlement.verseAt ? formatDateFr(settlement.verseAt) : '—'}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onMarkPaid(year, false, settlement)}
            >
              Annuler le marquage
            </button>
          </>
        )}
      </div>
    </section>
  )
}
