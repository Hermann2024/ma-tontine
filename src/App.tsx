import { useState } from 'react'
import { AidFundPanel } from './components/AidFundPanel'
import { ContributionTable } from './components/ContributionTable'
import { LoanPanel } from './components/LoanPanel'
import { MemberModal } from './components/MemberModal'
import { MemberProfileModal } from './components/MemberProfileModal'
import { MonthPicker } from './components/MonthPicker'
import { PotSchedulePanel } from './components/PotSchedulePanel'
import { YearEndPanel } from './components/YearEndPanel'
import { useTontine } from './hooks/useTontine'
import { applyDeuil, applyNaissance } from './lib/aidFund'
import { displayName } from './lib/members'
import { formatMoney, sessionTotals } from './lib/finance'
import { downloadSessionReport } from './lib/sessionReport'
import { MONTHS_FR, type Member } from './types'

type ModalState =
  | { type: 'none' }
  | { type: 'add-member' }
  | { type: 'profile'; member: Member }

export default function App() {
  const { state, session, dispatch, loans, ready, saveError } = useTontine()
  const [modal, setModal] = useState<ModalState>({ type: 'none' })

  if (!ready) {
    return (
      <div className="app-shell">
        <p>Chargement des données…</p>
      </div>
    )
  }

  if (!session) {
    return (
      <div className="app-shell">
        <p>Aucune session. Rechargez la page.</p>
      </div>
    )
  }

  const totals = sessionTotals(session)
  const activeLoans = loans.filter((l) => l.status === 'actif')

  return (
    <div className="app-shell">
      <header className="hero">
        <div className="hero-brand-row">
          <img
            className="brand-logo"
            src="/logo-amis-solidaires.jpg"
            alt="Logo Amis Solidaires"
            width={88}
            height={88}
          />
          <div className="hero-inner">
            <div className="brand">
              Ma <span>Tontine</span>
            </div>
            <p className="brand-sub">Amis Solidaires</p>
          </div>
        </div>
        <div className="hero-meta">
          <span className="pill">
            {session.day} {MONTHS_FR[session.month - 1]} {session.year}
          </span>
          <span className="pill">{state.members.length} membres</span>
          <span className="pill">{activeLoans.length} emprunt(s) actif(s)</span>
          <span className="pill">{saveError ? 'Stockage hors ligne' : 'Données Docker'}</span>
        </div>
      </header>

      <div className="layout">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Réunion du mois</h2>
            </div>
          </div>
          <MonthPicker
            day={session.day}
            month={session.month}
            year={session.year}
            onChange={(day, month, year) =>
              dispatch({ type: 'ENSURE_SESSION', day, month, year })
            }
            onOpenOrCreate={(day, month, year) =>
              dispatch({ type: 'ENSURE_SESSION', day, month, year })
            }
          />
          <div className="stats" style={{ marginTop: '1rem' }}>
            <div className="stat">
              <label>Pot (cotisations)</label>
              <strong>{formatMoney(totals.cotisation)}</strong>
            </div>
            <div className="stat">
              <label>Fond de caisse</label>
              <strong>{formatMoney(totals.fondDeCaisse)}</strong>
            </div>
            <div className="stat">
              <label>Emprunts du jour</label>
              <strong>{formatMoney(totals.emprunt)}</strong>
            </div>
            <div className="stat">
              <label>Remboursements</label>
              <strong>{formatMoney(totals.remboursement)}</strong>
            </div>
            <div className="stat">
              <label>Repas</label>
              <strong>{formatMoney(totals.repas)}</strong>
            </div>
            <div className="stat">
              <label>Projet</label>
              <strong>{formatMoney(totals.projet)}</strong>
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Tableau des membres</h2>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setModal({ type: 'add-member' })}
            >
              + Ajouter un membre
            </button>
          </div>
          <ContributionTable
            members={state.members}
            session={session}
            onUpdateEntry={(memberId, field, value) =>
              dispatch({ type: 'UPDATE_ENTRY', memberId, field, value })
            }
            onSetBeneficiary={(memberId) =>
              dispatch({ type: 'SET_BENEFICIARY', memberId })
            }
            onEditMember={(member) => setModal({ type: 'profile', member })}
            onOpenProfile={(member) => setModal({ type: 'profile', member })}
            onDeleteMember={(member) => {
              if (
                confirm(
                  `Supprimer ${displayName(member)} ? Ses lignes et emprunts seront retirés.`,
                )
              ) {
                dispatch({ type: 'DELETE_MEMBER', id: member.id })
              }
            }}
          />
        </section>

        <div className="grid-2">
          <LoanPanel
            loans={loans}
            members={state.members}
            onDelete={(loanId) => {
              if (confirm('Annuler cet emprunt (sans remboursement) ?')) {
                dispatch({ type: 'DELETE_LOAN', loanId })
              }
            }}
          />

          <section className="panel">
            <div className="panel-head">
              <div>
                <h2>Compte rendu</h2>
              </div>
            </div>
            <div className="field">
              <label htmlFor="cr">Compte rendu</label>
              <textarea
                id="cr"
                value={session.compteRendu}
                onChange={(e) =>
                  dispatch({ type: 'SET_COMPTE_RENDU', text: e.target.value })
                }
              />
            </div>
          </section>
        </div>

        <PotSchedulePanel
          year={session.year}
          asOfMonth={session.month}
          members={state.members}
          sessions={state.sessions}
        />

        <AidFundPanel
          members={state.members}
          aidFundBalances={state.aidFundBalances}
          aidEvents={state.aidEvents}
          onRecordDeuil={(beneficiaryId, reason, date) => {
            const check = applyDeuil(state, beneficiaryId, reason, date)
            if ('error' in check) return check.error
            if (
              !confirm(
                `Prélever ${check.event.amountPerMember} € sur chaque autre membre et verser ${check.event.totalReceived} € ?`,
              )
            ) {
              return null
            }
            dispatch({ type: 'RECORD_DEUIL', beneficiaryId, reason, date })
            return null
          }}
          onRecordNaissance={(beneficiaryId, date, note) => {
            const check = applyNaissance(state, beneficiaryId, date, note)
            if ('error' in check) return check.error
            if (
              !confirm(
                `Chaque autre membre verse ${check.event.amountPerMember} € — total ${check.event.totalReceived} € au parent ?`,
              )
            ) {
              return null
            }
            dispatch({
              type: 'RECORD_NAISSANCE',
              beneficiaryId,
              date,
              note,
            })
            return null
          }}
          onReplenish={(memberId, amount) =>
            dispatch({ type: 'REPLENISH_AID', memberId, amount })
          }
        />

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Rapport PDF</h2>
            </div>
            <button
              type="button"
              className="btn btn-gold"
              onClick={() =>
                downloadSessionReport({
                  session,
                  members: state.members,
                  loans,
                  sessions: state.sessions,
                })
              }
            >
              Télécharger le PDF
            </button>
          </div>
        </section>

        <YearEndPanel
          year={session.year}
          members={state.members}
          sessions={state.sessions}
          loans={loans}
          settlements={state.yearSettlements}
          aidFundBalances={state.aidFundBalances}
          aidEvents={state.aidEvents}
          onMarkPaid={(year, paid, snapshot) =>
            dispatch({ type: 'MARK_YEAR_PAID', year, paid, snapshot })
          }
        />
      </div>

      {modal.type === 'add-member' && (
        <MemberModal
          title="Nouveau membre"
          onClose={() => setModal({ type: 'none' })}
          onSave={(nom, prenom, poste) => {
            dispatch({ type: 'ADD_MEMBER', nom, prenom, poste })
            setModal({ type: 'none' })
          }}
        />
      )}

      {modal.type === 'profile' && (
        <MemberProfileModal
          member={modal.member}
          onClose={() => setModal({ type: 'none' })}
          onSave={(data) => {
            dispatch({
              type: 'UPDATE_MEMBER_PROFILE',
              id: modal.member.id,
              data,
            })
            setModal({ type: 'none' })
          }}
        />
      )}
    </div>
  )
}
