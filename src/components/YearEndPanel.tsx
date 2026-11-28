import { useMemo, useState } from 'react'
import {
  computeYearEndSettlement,
  formatDateFr,
  formatMoney,
  loanRulesFromSettings,
} from '../lib/finance'
import { downloadGroupSituationPdf } from '../lib/groupSituationPdf'
import { downloadMemberBilanPdf } from '../lib/memberBilanPdf'
import { displayName } from '../lib/members'
import { computeSaverInterestDetails } from '../lib/saverInterestDetail'
import {
  downloadMemberSaverInterestPdf,
  downloadSaverInterestDetailPdf,
} from '../lib/saverInterestPdf'
import { downloadSavingsDistributionPdf } from '../lib/savingsDistributionPdf'
import {
  computeMemberYearReviews,
  latestSessionMonth,
} from '../lib/yearReview'
import type {
  AidEvent,
  AssociationSettings,
  Loan,
  Member,
  MonthSession,
  YearEndSettlement,
} from '../types'
import { DEFAULT_ASSOCIATION_SETTINGS } from '../types'

interface Props {
  year: number
  members: Member[]
  sessions: MonthSession[]
  loans: Loan[]
  settlements: YearEndSettlement[]
  aidFundBalances: Record<string, number>
  aidEvents: AidEvent[]
  settings?: AssociationSettings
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
  settings = DEFAULT_ASSOCIATION_SETTINGS,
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
  const [openDetailId, setOpenDetailId] = useState<string | null>(null)
  const existing = settlements.find((s) => s.year === year)
  const loanRules = loanRulesFromSettings(settings)
  const settlement = computeYearEndSettlement(
    year,
    members,
    sessions,
    loans,
    existing,
    loanRules,
  )
  const interestReport = useMemo(
    () =>
      computeSaverInterestDetails(
        year,
        members,
        sessions,
        loans,
        settings,
      ),
    [year, members, sessions, loans, settings],
  )
  const reviews = computeMemberYearReviews(
    year,
    members,
    sessions,
    loans,
    aidFundBalances,
    aidEvents,
  )
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Bilan de fin d&apos;année</h2>
          <p>
            Détail des intérêts d&apos;épargne selon les règles de l&apos;asso
            ({settings.loanInterestRate}&nbsp;% /{' '}
            {settings.loanPeriodMonths}&nbsp;mois
            {settings.interestAccruesFrom === 'from_borrow'
              ? ' dès l’emprunt'
              : ''}
            ). Un dépôt ne génère des intérêts que s’il finance déjà un emprunt
            — uniquement sur la part réellement prêtée. PDF téléchargeable pour
            le groupe ou un membre.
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
              downloadSaverInterestDetailPdf({
                year,
                members,
                sessions,
                loans,
                settings,
              })
            }
          >
            PDF détail intérêts
          </button>
          <button
            type="button"
            className="btn btn-ghost"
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
      <p className="previous-month-muted" style={{ marginBottom: '0.8rem' }}>
        Intérêts redistribués :{' '}
        <strong>{formatMoney(interestReport.totalInterestToSavers)}</strong>
        {' · '}
        capital effectivement prêté :{' '}
        <strong>{formatMoney(interestReport.totalFundedBySavings)}</strong>
        . Clique sur un épargnant pour voir le détail dépôt → prêt.
      </p>
      {interestReport.details.length === 0 ? (
        <p className="previous-month-muted" style={{ marginBottom: '1.2rem' }}>
          Aucune épargne saisie cette année — renseigne la colonne Épargne dans
          les séances.
        </p>
      ) : (
        <div style={{ marginBottom: '1.4rem' }}>
          <div className="table-wrap cell-grid">
            <table className="grid-table" style={{ minWidth: 860 }}>
              <thead>
                <tr>
                  <th>Épargnant</th>
                  <th>Épargne versée</th>
                  <th>Réellement prêtée</th>
                  <th>Intérêts gagnés</th>
                  <th>Total à recevoir</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {interestReport.details.map((d) => {
                  const open = openDetailId === d.memberId
                  return (
                    <tr key={d.memberId}>
                      <td className="name-cell">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '0.15rem 0.4rem' }}
                          onClick={() =>
                            setOpenDetailId(open ? null : d.memberId)
                          }
                        >
                          {open ? '▾' : '▸'} {d.memberName}
                        </button>
                      </td>
                      <td>{formatMoney(d.epargneVersee)}</td>
                      <td>{formatMoney(d.fundedAmount)}</td>
                      <td>{formatMoney(d.interetEngendre)}</td>
                      <td>
                        <strong>{formatMoney(d.totalARecevoir)}</strong>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            const member = members.find(
                              (m) => m.id === d.memberId,
                            )
                            if (!member) return
                            downloadMemberSaverInterestPdf({
                              year,
                              member,
                              members,
                              sessions,
                              loans,
                              settings,
                            })
                          }}
                        >
                          PDF
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {interestReport.details
            .filter((d) => d.memberId === openDetailId)
            .map((d) => (
              <div
                key={`detail-${d.memberId}`}
                className="schedule-block"
                style={{ marginTop: '0.8rem' }}
              >
                <div className="schedule-block-head">
                  <span>Détail {d.memberName}</span>
                </div>
                <p className="previous-month-muted">
                  Dépôts :{' '}
                  {d.deposits.length === 0
                    ? '—'
                    : d.deposits
                        .map((x) => `${x.label} ${formatMoney(x.amount)}`)
                        .join(' · ')}
                </p>
                <div className="table-wrap cell-grid">
                  <table className="grid-table" style={{ minWidth: 720 }}>
                    <thead>
                      <tr>
                        <th>Date emprunt</th>
                        <th>Emprunteur</th>
                        <th>Prêt</th>
                        <th>Part prêtée</th>
                        <th>Intérêts prêt</th>
                        <th>Intérêts gagnés</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.fundings.length === 0 ? (
                        <tr>
                          <td colSpan={6}>Aucun prêt financé par ces dépôts</td>
                        </tr>
                      ) : (
                        d.fundings.map((f, idx) => (
                          <tr key={`${d.memberId}-${f.borrowDate}-${idx}`}>
                            <td>{f.borrowLabel}</td>
                            <td>{f.borrowerName}</td>
                            <td>{formatMoney(f.loanAmount)}</td>
                            <td>{formatMoney(f.fundedAmount)}</td>
                            <td>{formatMoney(f.loanInterest)}</td>
                            <td>
                              <strong>{formatMoney(f.shareInterest)}</strong>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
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
