import {
  MONTHS_FR,
  type AssociationSettings,
  type Loan,
  type Member,
  type MonthSession,
} from '../types'
import { formatMoney, round2 } from '../lib/finance'
import { downloadMemberSchedulePdf } from '../lib/memberSchedulePdf'
import { downloadProjetRecapPdf } from '../lib/projetRecapPdf'
import {
  computeMemberPotRecaps,
  type MemberLoanEvent,
  type MemberPotRecap,
  type PotSchedule,
} from '../lib/potSchedule'
import { interestLabel } from '../lib/settings'

interface Props {
  year: number
  asOfMonth: number
  members: Member[]
  sessions: MonthSession[]
  loans: Loan[]
  settings: AssociationSettings
  /** Vue adhérent : un seul membre */
  filterMemberId?: string | null
}

function StatusBadge({ status }: { status: MemberPotRecap['status'] }) {
  if (status === 'solde') return <span className="badge badge-ok">Soldé</span>
  if (status === 'en_attente')
    return <span className="badge badge-warn">Cotisation à saisir</span>
  if (status === 'sans_pot')
    return <span className="badge badge-muted">Sans cotisation</span>
  return <span className="badge badge-teal">En cours</span>
}

function ScheduleTable({ schedule }: { schedule: PotSchedule }) {
  if (schedule.months.length === 0) return null
  return (
    <div className="schedule-block schedule-block--pot-detail">
      <div className="schedule-block-head">
        <span>Détail cotisation</span>
        <small>
          {schedule.potLabel} — {formatMoney(schedule.potAmount)}
        </small>
      </div>
      <p className="schedule-pot-hint">
        Prévu = reste ÷ mois restants. Si on verse moins que prévu, le reste
        baisse trop peu → la mensualité du mois suivant <strong>augmente</strong>.
      </p>
      <div className="excel-sheet schedule-pot-sheet">
        <table className="excel-grid schedule-pot-grid">
          <thead>
            <tr>
              <th>Mois</th>
              <th title="Reste en début de mois ÷ mois restants jusqu'à décembre">
                Prévu
              </th>
              <th>Versé</th>
              <th>Écart</th>
              <th title="Dette encore due après ce versement">Reste après</th>
            </tr>
          </thead>
          <tbody>
            {schedule.months.map((m) => (
              <tr key={m.month}>
                <td className="name-cell">{m.label}</td>
                <td className="name-cell">{formatMoney(m.expected)}</td>
                <td className="name-cell">{formatMoney(m.paid)}</td>
                <td
                  className="name-cell"
                  style={{
                    color:
                      m.variance < 0
                        ? 'var(--coral)'
                        : m.variance > 0
                          ? 'var(--ok)'
                          : undefined,
                  }}
                >
                  {formatMoney(m.variance)}
                </td>
                <td className="name-cell">
                  <strong>{formatMoney(m.remainingAfter)}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function LoanKindBadge({ kind }: { kind: MemberLoanEvent['kind'] }) {
  if (kind === 'emprunt')
    return <span className="badge badge-warn">Emprunt</span>
  if (kind === 'remboursement')
    return <span className="badge badge-ok">Remb. capital</span>
  return <span className="badge badge-teal">Intérêts payés</span>
}

function LoanEventsTable({ events }: { events: MemberLoanEvent[] }) {
  if (events.length === 0) {
    return (
      <div className="schedule-block schedule-block--loan schedule-block--empty">
        <div className="schedule-block-head">
          <span>Emprunts &amp; remboursements</span>
        </div>
        <p className="schedule-loan-empty">
          Aucun emprunt, remboursement ou paiement d&apos;intérêts cette année.
        </p>
      </div>
    )
  }

  const totalEmprunt = events
    .filter((e) => e.kind === 'emprunt')
    .reduce((s, e) => s + e.amount, 0)
  const totalRemb = events
    .filter((e) => e.kind === 'remboursement')
    .reduce((s, e) => s + e.amount, 0)
  const totalInterets = events
    .filter((e) => e.kind === 'interets')
    .reduce((s, e) => s + e.amount, 0)

  return (
    <div className="schedule-block schedule-block--loan">
      <div className="schedule-block-head">
        <span>Emprunts &amp; remboursements</span>
        <small>Détail par mois</small>
      </div>
      <div className="excel-sheet schedule-loan-events">
        <table className="excel-grid">
          <thead>
            <tr>
              <th>Mois</th>
              <th>Type</th>
              <th>Montant</th>
            </tr>
          </thead>
          <tbody>
            {events.map((e, idx) => (
              <tr key={`${e.kind}-${e.month}-${e.day}-${idx}`}>
                <td className="name-cell">
                  <strong>{e.label}</strong>
                </td>
                <td className="name-cell">
                  <div className="schedule-loan-type">
                    <LoanKindBadge kind={e.kind} />
                    <span className="schedule-loan-kind-text">{e.kindLabel}</span>
                  </div>
                </td>
                <td className="schedule-loan-amount">
                  <strong>{formatMoney(e.amount)}</strong>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="name-cell" colSpan={2}>
                <strong>Total emprunté</strong>
              </td>
              <td className="schedule-loan-amount">
                <strong>{formatMoney(totalEmprunt)}</strong>
              </td>
            </tr>
            <tr>
              <td className="name-cell" colSpan={2}>
                <strong>Total remboursé (capital)</strong>
              </td>
              <td className="schedule-loan-amount">
                <strong>{formatMoney(totalRemb)}</strong>
              </td>
            </tr>
            <tr>
              <td className="name-cell" colSpan={2}>
                <strong>Total intérêts payés</strong>
              </td>
              <td className="schedule-loan-amount">
                <strong>{formatMoney(totalInterets)}</strong>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}

export function PotSchedulePanel({
  year,
  asOfMonth,
  members,
  sessions,
  loans,
  settings,
  filterMemberId = null,
}: Props) {
  const projetAnnuel = settings.enableProjet ? settings.projetAnnuel : 0
  const yearMonths = Math.max(1, settings.sessionsPerYear || 12)
  const money = (n: number) => formatMoney(n, settings.currency)
  const visibleMembers = filterMemberId
    ? members.filter((m) => m.id === filterMemberId)
    : members
  const recaps = computeMemberPotRecaps(
    sessions,
    visibleMembers,
    year,
    asOfMonth,
    loans,
    settings,
  ).filter((r) => !filterMemberId || r.memberId === filterMemberId)
  const asOfLabel = MONTHS_FR[asOfMonth - 1] ?? String(asOfMonth)
  const monthsLeft = Math.max(0, yearMonths - asOfMonth)
  const epargnants = recaps
    .filter((r) => r.epargneCapital > 0.009)
    .sort((a, b) => b.epargneCapital - a.epargneCapital)
  const poolInterets = epargnants.reduce((s, r) => s + r.epargneInterets, 0)
  const totalEpargne = epargnants.reduce((s, r) => s + r.epargneCapital, 0)
  const projetRecaps = [...recaps].sort(
    (a, b) => b.projetReste - a.projetReste || a.memberName.localeCompare(b.memberName),
  )
  const totalProjetVerse = round2(
    projetRecaps.reduce((s, r) => s + r.projetVerse, 0),
  )
  const totalProjetReste = round2(
    projetRecaps.reduce((s, r) => s + r.projetReste, 0),
  )
  const totalProjetCible = round2(projetRecaps.length * projetAnnuel)

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Échéanciers des cotisations</h2>
          <p>
            Un récapitulatif par membre : cotisations collectives cumulées (ex. août + septembre),
            cotisations de janvier à {asOfLabel}
            {settings.enableProjet
              ? `, projet (${projetAnnuel}\u00a0€ / an)`
              : ''}
            , emprunts et cotisation à ramener
            {monthsLeft > 0
              ? ` — ${monthsLeft} mois restant${monthsLeft > 1 ? 's' : ''}`
              : ''}
            .
          </p>
        </div>
      </div>

      {settings.enableProjet && projetRecaps.length > 0 && (
        <>
          <div className="panel-head" style={{ marginBottom: '0.4rem' }}>
            <div>
              <h3 className="integrity-subtitle" style={{ margin: 0 }}>
                Projet — {projetAnnuel}&nbsp;€ / an par membre
              </h3>
              <p
                className="previous-month-muted"
                style={{ marginBottom: '0.8rem' }}
              >
                Chaque membre doit verser {projetAnnuel}&nbsp;€ sur
                l&apos;année. Récap jan.&nbsp;–&nbsp;
                {asOfLabel} : versé / reste à donner.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              title="Télécharger la fiche récap projet (PDF)"
              onClick={() =>
                downloadProjetRecapPdf({
                  year,
                  asOfMonth,
                  recaps: projetRecaps,
                  projetAnnuel,
                  currency: settings.currency,
                  associationName: settings.associationName,
                })
              }
            >
              Télécharger récap projet
            </button>
          </div>
          <div className="table-wrap cell-grid" style={{ marginBottom: '1.4rem' }}>
            <table className="grid-table schedule-projet-table">
              <thead>
                <tr>
                  <th>Membre</th>
                  <th>Cible annuelle</th>
                  <th>Déjà versé</th>
                  <th>Reste à donner</th>
                </tr>
              </thead>
              <tbody>
                {projetRecaps.map((r) => (
                  <tr key={`projet-${r.memberId}`}>
                    <td className="name-cell">{r.memberName}</td>
                    <td>{formatMoney(r.projetCible)}</td>
                    <td>{formatMoney(r.projetVerse)}</td>
                    <td>
                      <strong
                        style={{
                          color:
                            r.projetReste > 0.009
                              ? 'var(--coral)'
                              : 'var(--ok)',
                        }}
                      >
                        {formatMoney(r.projetReste)}
                      </strong>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="name-cell">
                    <strong>Total</strong>
                  </td>
                  <td>
                    <strong>{formatMoney(totalProjetCible)}</strong>
                  </td>
                  <td>
                    <strong>{formatMoney(totalProjetVerse)}</strong>
                  </td>
                  <td>
                    <strong>{formatMoney(totalProjetReste)}</strong>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}

      {settings.enableEpargne && epargnants.length > 0 && (
        <>
          <h3 className="integrity-subtitle">Épargnants — intérêts à encaisser</h3>
          <p className="previous-month-muted" style={{ marginBottom: '0.8rem' }}>
            Dépôts affectés mois par mois. Les intérêts (
            {interestLabel(settings)}) ne courent que sur l&apos;épargne
            réellement prêtée à partir du mois du dépôt. Pool alloué :{' '}
            {money(poolInterets)} (épargne totale {money(totalEpargne)}).
          </p>
          <div className="table-wrap cell-grid" style={{ marginBottom: '1.4rem' }}>
            <table className="grid-table schedule-epargne-table">
              <thead>
                <tr>
                  <th>Épargnant</th>
                  <th>Dépôts (mois exacts)</th>
                  <th>Capital</th>
                  <th>Part</th>
                  <th>Intérêts</th>
                  <th>Total à recevoir</th>
                </tr>
              </thead>
              <tbody>
                {epargnants.map((r) => (
                  <tr key={`epargne-${r.memberId}`}>
                    <td className="name-cell">{r.memberName}</td>
                    <td className="schedule-epargne-depots">
                      {r.epargneDepots.length === 0
                        ? '—'
                        : r.epargneDepots.map((d) => (
                            <span key={`${r.memberId}-${d.month}`}>
                              {d.label}&nbsp;{formatMoney(d.amount)}
                            </span>
                          ))}
                    </td>
                    <td>{formatMoney(r.epargneCapital)}</td>
                    <td>{r.epargnePartPct} %</td>
                    <td>{formatMoney(r.epargneInterets)}</td>
                    <td>
                      <strong>{formatMoney(r.epargneTotalARecevoir)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="name-cell">
                    <strong>Total</strong>
                  </td>
                  <td />
                  <td>
                    <strong>{formatMoney(totalEpargne)}</strong>
                  </td>
                  <td>
                    <strong>100 %</strong>
                  </td>
                  <td>
                    <strong>{formatMoney(poolInterets)}</strong>
                  </td>
                  <td>
                    <strong>
                      {formatMoney(totalEpargne + poolInterets)}
                    </strong>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}

      {recaps.length === 0 ? (
        <div className="empty">Aucun membre</div>
      ) : (
        <div className="loan-list">
          {recaps.map((r) => (
            <article
              key={r.memberId}
              className={
                r.epargneCapital > 0.009
                  ? 'loan-card loan-card--epargnant'
                  : 'loan-card'
              }
            >
              <header>
                <strong>{r.memberName}</strong>
                <div className="loan-card-actions">
                  <StatusBadge status={r.status} />
                  {r.epargneCapital > 0.009 && (
                    <span className="badge badge-ok">Épargnant</span>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    title="Télécharger le détail de ce membre"
                    onClick={() => downloadMemberSchedulePdf(r)}
                  >
                    Télécharger
                  </button>
                </div>
              </header>

              <div className="schedule-block schedule-block--pot">
                <div className="schedule-block-head">
                  <span>Cotisation &amp; versements</span>
                  <small>jan. – {asOfLabel}</small>
                </div>
                <div className="schedule-metric-grid schedule-metric-grid--4">
                  <div>
                    <span className="excel-meta-label">
                      {r.potsCount > 1 ? 'Cotisations cumulées' : 'Cotisation reçue'}
                    </span>
                    <strong className="excel-meta-value">
                      {r.potsCount > 0
                        ? `${r.potMonthsLabel} · ${formatMoney(r.potAmountTotal)}`
                        : '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="excel-meta-label">
                      Cotisations jan.&nbsp;–&nbsp;{asOfLabel}
                    </span>
                    <strong className="excel-meta-value">
                      {formatMoney(r.cotisationsJanToAsOf)}
                    </strong>
                  </div>
                  <div>
                    <span className="excel-meta-label">Reste à cotiser</span>
                    <strong
                      className={`excel-meta-value${r.remainingToPay > 0.009 ? ' schedule-metric-warn' : ' schedule-metric-ok'}`}
                    >
                      {formatMoney(r.remainingToPay)}
                    </strong>
                  </div>
                  <div>
                    <span className="excel-meta-label">
                      Mensualité / mois restants
                    </span>
                    <strong className="excel-meta-value">
                      {formatMoney(r.nextInstallment)}
                      {r.remainingMonths > 0
                        ? ` · ${r.remainingMonths} mois`
                        : ''}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="schedule-block schedule-block--emprunt-summary">
                <div className="schedule-block-head">
                  <span>Emprunts — synthèse</span>
                </div>
                <div className="schedule-metric-grid schedule-metric-grid--3">
                  <div>
                    <span className="excel-meta-label">Capital encore dû</span>
                    <strong className="excel-meta-value">
                      {formatMoney(r.empruntTotal)}
                    </strong>
                  </div>
                  <div>
                    <span className="excel-meta-label">
                      Intérêts emprunt générés
                    </span>
                    <strong className="excel-meta-value">
                      {formatMoney(r.interetsGeneres)}
                    </strong>
                  </div>
                  <div>
                    <span className="excel-meta-label">Intérêts encore dus</span>
                    <strong
                      className={`excel-meta-value${r.interetsDus > 0.009 ? ' schedule-metric-warn' : ''}`}
                    >
                      {formatMoney(r.interetsDus)}
                    </strong>
                  </div>
                </div>
              </div>

              <LoanEventsTable events={r.loanEvents} />

              <div className="schedule-block schedule-block--projet">
                <div className="schedule-block-head">
                  <span>Projet</span>
                  <small>{r.projetCible}&nbsp;€ / an</small>
                </div>
                <div className="schedule-metric-grid schedule-metric-grid--3">
                  <div>
                    <span className="excel-meta-label">Cible annuelle</span>
                    <strong className="excel-meta-value">
                      {formatMoney(r.projetCible)}
                    </strong>
                  </div>
                  <div>
                    <span className="excel-meta-label">Déjà versé</span>
                    <strong className="excel-meta-value">
                      {formatMoney(r.projetVerse)}
                    </strong>
                  </div>
                  <div className="schedule-metric-accent">
                    <span className="excel-meta-label">Reste à donner</span>
                    <strong
                      className={`excel-meta-value${r.projetReste > 0.009 ? ' schedule-metric-warn' : ' schedule-metric-ok'}`}
                    >
                      {formatMoney(r.projetReste)}
                    </strong>
                  </div>
                </div>
              </div>

              {r.epargneCapital > 0.009 && (
                <div className="schedule-block schedule-block--epargne">
                  <div className="schedule-block-head">
                    <span>Épargne</span>
                    <small>Part du pool : {r.epargnePartPct}&nbsp;%</small>
                  </div>
                  {r.epargneDepots.length > 0 && (
                    <div className="schedule-epargne-depots schedule-epargne-depots--card">
                      {r.epargneDepots.map((d) => (
                        <span key={`${r.memberId}-card-${d.month}`}>
                          {d.label}&nbsp;{formatMoney(d.amount)}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="schedule-metric-grid schedule-metric-grid--3">
                    <div>
                      <span className="excel-meta-label">Somme épargnée</span>
                      <strong className="excel-meta-value">
                        {formatMoney(r.epargneCapital)}
                      </strong>
                    </div>
                    <div>
                      <span className="excel-meta-label">Intérêt généré</span>
                      <strong className="excel-meta-value schedule-metric-ok">
                        {formatMoney(r.epargneInterets)}
                      </strong>
                    </div>
                    <div className="schedule-metric-accent">
                      <span className="excel-meta-label">Total à recevoir</span>
                      <strong className="excel-meta-value schedule-metric-ok">
                        {formatMoney(r.epargneTotalARecevoir)}
                      </strong>
                    </div>
                  </div>
                </div>
              )}

              <div className="schedule-block schedule-block--aramener">
                <div className="schedule-block-head">
                  <span>Cotisation à ramener</span>
                  <small>hors projet</small>
                </div>
                <div className="schedule-metric-grid schedule-metric-grid--4">
                  <div>
                    <span className="excel-meta-label">Reste échéancier</span>
                    <strong className="excel-meta-value">
                      {formatMoney(r.aRamenerCotisation)}
                    </strong>
                  </div>
                  <div>
                    <span className="excel-meta-label">Emprunt (capital)</span>
                    <strong className="excel-meta-value">
                      {formatMoney(r.aRamenerEmprunt)}
                    </strong>
                  </div>
                  <div>
                    <span className="excel-meta-label">Intérêts dus</span>
                    <strong className="excel-meta-value">
                      {formatMoney(r.aRamenerInterets)}
                    </strong>
                  </div>
                  <div className="schedule-metric-accent">
                    <span className="excel-meta-label">Total à ramener</span>
                    <strong className="excel-meta-value">
                      {formatMoney(r.aRamenerTotal)}
                    </strong>
                  </div>
                </div>
              </div>

              {r.schedules.map((s) => (
                <ScheduleTable
                  key={`${s.potSessionId}-${s.memberId}`}
                  schedule={s}
                />
              ))}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
