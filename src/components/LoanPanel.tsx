import {
  formatDateFr,
  formatMoney,
  interestCollected,
  interestRemainingOnPeriod,
  isOverdue,
  totalDue,
} from '../lib/finance'
import { displayName } from '../lib/members'
import type { Loan, Member } from '../types'

interface Props {
  loans: Loan[]
  members: Member[]
  onDelete: (loanId: string) => void
  readOnly?: boolean
}

export function LoanPanel({
  loans,
  members,
  onDelete,
  readOnly = false,
}: Props) {
  const nameOf = (id: string) => {
    const m = members.find((x) => x.id === id)
    return m ? displayName(m) : 'Membre inconnu'
  }

  const active = loans.filter((l) => l.status === 'actif')
  const repaid = loans.filter((l) => l.status === 'rembourse')

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Suivi des emprunts</h2>
        </div>
      </div>

      {loans.length === 0 ? (
        <div className="empty">Aucun emprunt</div>
      ) : (
        <div className="loan-list">
          {active.map((loan) => (
            <article key={loan.id} className="loan-card">
              <header>
                <strong>{nameOf(loan.memberId)}</strong>
                {isOverdue(loan) ? (
                  <span className="badge badge-danger">En retard</span>
                ) : (
                  <span className="badge badge-warn">Actif</span>
                )}
              </header>
              <div className="meta">
                <div>
                  Emprunt initial : <strong>{formatMoney(loan.originalAmount)}</strong>
                </div>
                <div>
                  Capital restant :{' '}
                  <strong>{formatMoney(loan.remainingPrincipal)}</strong>
                </div>
                <div>
                  Intérêt période (5 %) :{' '}
                  <strong>
                    {formatMoney(loan.currentPeriodInterest ?? 0)}
                  </strong>
                </div>
                <div>
                  Intérêt encore dû :{' '}
                  <strong>{formatMoney(interestRemainingOnPeriod(loan))}</strong>
                </div>
                <div>
                  Total encore dû : <strong>{formatMoney(totalDue(loan))}</strong>
                </div>
                <div>
                  Échéance : <strong>{formatDateFr(loan.dueDate)}</strong>
                </div>
                <div>
                  Capital remboursé :{' '}
                  <strong>
                    {formatMoney(
                      loan.payments.reduce((s, p) => s + p.principalPaid, 0),
                    )}
                  </strong>
                </div>
                <div>
                  Intérêts versés :{' '}
                  <strong>
                    {formatMoney(
                      loan.payments.reduce((s, p) => s + p.interestPaid, 0),
                    )}
                  </strong>
                </div>
              </div>
              {loan.payments.length === 0 && !readOnly && (
                <div className="actions">
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => onDelete(loan.id)}
                  >
                    Annuler l&apos;emprunt
                  </button>
                </div>
              )}
            </article>
          ))}

          {repaid.length > 0 && (
            <>
              <h3 style={{ marginTop: '0.5rem', fontSize: '1.05rem' }}>Remboursés</h3>
              {repaid.map((loan) => (
                <article key={loan.id} className="loan-card">
                  <header>
                    <strong>{nameOf(loan.memberId)}</strong>
                    <span className="badge badge-ok">Soldé</span>
                  </header>
                  <div className="meta">
                    <div>
                      Capital : <strong>{formatMoney(loan.originalAmount)}</strong>
                    </div>
                    <div>
                      Intérêts encaissés :{' '}
                      <strong>{formatMoney(interestCollected(loan))}</strong>
                    </div>
                    <div>
                      Soldé le :{' '}
                      <strong>
                        {loan.repaidAt ? formatDateFr(loan.repaidAt) : '—'}
                      </strong>
                    </div>
                  </div>
                </article>
              ))}
            </>
          )}
        </div>
      )}
    </section>
  )
}
