import { useRef, useState } from 'react'
import { AidFundPanel } from './components/AidFundPanel'
import { ContributionTable } from './components/ContributionTable'
import { IntegrityPanel } from './components/IntegrityPanel'
import { LoanPanel } from './components/LoanPanel'
import { MemberModal } from './components/MemberModal'
import { MemberProfileModal } from './components/MemberProfileModal'
import { MonthPicker } from './components/MonthPicker'
import { PotSchedulePanel } from './components/PotSchedulePanel'
import { PotSharePanel } from './components/PotSharePanel'
import { MemberSituationPanel } from './components/MemberSituationPanel'
import { PreviousMonthPanel } from './components/PreviousMonthPanel'
import { RetourEnCaissePanel } from './components/RetourEnCaissePanel'
import { SessionBureauPanel } from './components/SessionBureauPanel'
import { YearEndPanel } from './components/YearEndPanel'
import { useTontine } from './hooks/useTontine'
import { applyDeuil, applyNaissance } from './lib/aidFund'
import { computePotShareSummary } from './lib/beneficiaries'
import { formatMoney, outstandingLoans, sessionTotals } from './lib/finance'
import { displayName } from './lib/members'
import {
  computeRetourEnCaisseBalance,
  potTotalWithRetour,
} from './lib/retourEnCaisse'
import { downloadSessionReport } from './lib/sessionReport'
import {
  downloadStateBackup,
  importStateBackupFile,
  listServerBackups,
  restoreServerBackup,
  stateWeight,
} from './lib/storage'
import { emptySessionBureau, MONTHS_FR, type Member } from './types'

type ModalState =
  | { type: 'none' }
  | { type: 'add-member' }
  | { type: 'profile'; member: Member }

type AppTab = 'seance' | 'caisse' | 'suivi' | 'solidarite' | 'bilan'

const TABS: { id: AppTab; label: string; hint: string }[] = [
  { id: 'seance', label: 'Séance', hint: 'Réunion, pot, tableau' },
  { id: 'caisse', label: 'Caisse', hint: 'Emprunts & retour' },
  { id: 'suivi', label: 'Suivi', hint: 'Échéanciers & situation' },
  { id: 'solidarite', label: 'Solidarité', hint: 'Fond d’aide' },
  { id: 'bilan', label: 'Bilan', hint: 'Fin d’année & PDF' },
]

export default function App() {
  const { state, session, dispatch, loans, ready, saveError, saveStatus } =
    useTontine()
  const [modal, setModal] = useState<ModalState>({ type: 'none' })
  const [tab, setTab] = useState<AppTab>('seance')
  const importRef = useRef<HTMLInputElement>(null)

  if (!ready) {
    return (
      <div className="app-shell">
        <p className="boot-msg">Chargement des données…</p>
      </div>
    )
  }

  if (!session) {
    return (
      <div className="app-shell">
        <p className="boot-msg">Aucune session. Rechargez la page.</p>
      </div>
    )
  }

  const totals = sessionTotals(session)
  const potShare = computePotShareSummary(session, potTotalWithRetour(session))
  const retourSolde = computeRetourEnCaisseBalance(state.sessions)
  const activeLoans = outstandingLoans(loans)
  const readOnly = Boolean(session.closed)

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
          <span className={`pill ${session.closed ? 'pill-muted' : 'pill-accent'}`}>
            {session.closed ? 'Séance clôturée' : 'Séance ouverte'}
          </span>
          <span className="pill" title={saveError || undefined}>
            {saveError
              ? 'Sauvegarde protégée / erreur'
              : saveStatus === 'saving'
                ? 'Sauvegarde…'
                : saveStatus === 'saved'
                  ? 'Enregistré'
                  : 'Données Docker'}
          </span>
        </div>
        <div className="hero-backup-row">
          <button
            type="button"
            className="btn btn-gold btn-sm"
            onClick={() => downloadStateBackup(state)}
            title="Copie JSON complète à garder sur ton PC / OneDrive"
          >
            Exporter sauvegarde
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => importRef.current?.click()}
            title="Recharger un fichier JSON exporté précédemment"
          >
            Importer sauvegarde
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            title="Remettre la dernière bonne copie serveur (anti-perte)"
            onClick={async () => {
              try {
                const { lastGood, backups } = await listServerBackups()
                const target =
                  lastGood?.name ||
                  backups.find((b) => b.name.includes('daily'))?.name ||
                  backups[0]?.name
                if (!target) {
                  alert('Aucune sauvegarde serveur disponible.')
                  return
                }
                if (
                  !confirm(
                    `Restaurer « ${target} » ? Les données actuelles seront d’abord archivées.`,
                  )
                ) {
                  return
                }
                await restoreServerBackup(target)
                alert('Sauvegarde restaurée. Rechargement…')
                window.location.reload()
              } catch (err) {
                alert(
                  err instanceof Error
                    ? err.message
                    : 'Restauration impossible',
                )
              }
            }}
          >
            Restaurer dernière bonne
          </button>
          <input
            ref={importRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              if (
                !confirm(
                  `Importer « ${file.name} » et remplacer les données actuelles ?`,
                )
              ) {
                return
              }
              try {
                await importStateBackupFile(file)
                alert('Sauvegarde importée. Rechargement…')
                window.location.reload()
              } catch (err) {
                alert(
                  err instanceof Error
                    ? err.message
                    : 'Import impossible',
                )
              }
            }}
          />
          <span className="hero-backup-hint">
            Données : dossier data/ (OneDrive) · poids {stateWeight(state)}
          </span>
        </div>
        {saveError && (
          <p className="hero-save-error" title={saveError}>
            {saveError}
          </p>
        )}
      </header>

      <nav className="app-nav" aria-label="Sections métier">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`app-nav-item ${tab === t.id ? 'is-active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            <span className="app-nav-label">{t.label}</span>
            <span className="app-nav-hint">{t.hint}</span>
          </button>
        ))}
      </nav>

      <div className="layout">
        {readOnly && (
          <div className="session-closed-banner session-closed-banner-top">
            <div>
              <strong>Séance clôturée</strong>
              <span> — consultation seule (chiffres figés)</span>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                if (
                  confirm(
                    'Rouvrir la séance ? Les chiffres pourront à nouveau être modifiés.',
                  )
                ) {
                  dispatch({ type: 'REOPEN_SESSION' })
                }
              }}
            >
              Rouvrir la séance
            </button>
          </div>
        )}

        {tab === 'seance' && (
          <>
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Réunion du mois</h2>
                  <p>Date de séance et indicateurs du jour.</p>
                </div>
              </div>
              <MonthPicker
                day={session.day}
                month={session.month}
                year={session.year}
                closed={session.closed}
                onChange={(day, month, year) =>
                  dispatch({ type: 'ENSURE_SESSION', day, month, year })
                }
                onOpenOrCreate={(day, month, year) =>
                  dispatch({ type: 'ENSURE_SESSION', day, month, year })
                }
                onReopen={() => dispatch({ type: 'REOPEN_SESSION' })}
              />
              <div className="stats" style={{ marginTop: '1rem' }}>
                <div className="stat">
                  <label>Pot (Σ cotisations)</label>
                  <strong>{formatMoney(potShare.potTotal)}</strong>
                </div>
                <div className="stat">
                  <label>Dons postulants</label>
                  <strong>{formatMoney(potShare.allocated)}</strong>
                </div>
                <div className="stat">
                  <label>Fond de caisse</label>
                  <strong>{formatMoney(totals.fondDeCaisse)}</strong>
                </div>
                <div className="stat">
                  <label>Épargne</label>
                  <strong>{formatMoney(totals.epargne)}</strong>
                </div>
                <div className="stat">
                  <label>Emprunts du jour</label>
                  <strong>{formatMoney(totals.emprunt)}</strong>
                </div>
                <div className="stat">
                  <label>Remb. capital</label>
                  <strong>{formatMoney(totals.remboursement)}</strong>
                </div>
                <div className="stat">
                  <label>Remb. intérêts</label>
                  <strong>{formatMoney(totals.remboursementInteret)}</strong>
                </div>
                <div className="stat">
                  <label>Repas</label>
                  <strong>{formatMoney(totals.repas)}</strong>
                </div>
                <div className="stat">
                  <label>Projet</label>
                  <strong>{formatMoney(totals.projet)}</strong>
                </div>
                <div className="stat">
                  <label>Reliquat pot</label>
                  <strong>{formatMoney(potShare.retourEnCaisse)}</strong>
                </div>
                <div className="stat">
                  <label>Solde retour en caisse</label>
                  <strong>{formatMoney(retourSolde)}</strong>
                </div>
              </div>
            </section>

            <IntegrityPanel
              state={state}
              session={session}
              onClose={(closedByRole) =>
                dispatch({ type: 'CLOSE_SESSION', closedByRole })
              }
              onReopen={() => dispatch({ type: 'REOPEN_SESSION' })}
            />

            <SessionBureauPanel
              members={state.members}
              bureau={session.bureau ?? emptySessionBureau()}
              readOnly={readOnly}
              onChange={(field, memberId) =>
                dispatch({ type: 'SET_SESSION_BUREAU', field, memberId })
              }
            />

            <PotSharePanel
              members={state.members}
              session={session}
              sessions={state.sessions}
              readOnly={readOnly}
              onToggleBeneficiary={(memberId) =>
                dispatch({ type: 'TOGGLE_BENEFICIARY', memberId })
              }
              onSetBeneficiaryAmount={(memberId, amount) =>
                dispatch({ type: 'SET_BENEFICIARY_AMOUNT', memberId, amount })
              }
              onSetAllAmounts={(amounts) =>
                dispatch({ type: 'SET_ALL_BENEFICIARY_AMOUNTS', amounts })
              }
              onCoverWithRetour={(amount) =>
                dispatch({ type: 'SET_RETOUR_EN_CAISSE_USED', amount })
              }
            />

            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Tableau des membres</h2>
                  <p>Saisie des cotisations, emprunts et remboursements.</p>
                </div>
                {!readOnly && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setModal({ type: 'add-member' })}
                  >
                    + Ajouter un membre
                  </button>
                )}
              </div>
              <ContributionTable
                members={state.members}
                session={session}
                readOnly={readOnly}
                onUpdateEntry={(memberId, field, value) =>
                  dispatch({ type: 'UPDATE_ENTRY', memberId, field, value })
                }
                onToggleBeneficiary={(memberId) =>
                  dispatch({ type: 'TOGGLE_BENEFICIARY', memberId })
                }
                onSetBeneficiaryAmount={(memberId, amount) =>
                  dispatch({ type: 'SET_BENEFICIARY_AMOUNT', memberId, amount })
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

            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Compte rendu</h2>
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
              <div className="field">
                <label htmlFor="cr">Compte rendu de séance</label>
                <textarea
                  id="cr"
                  value={session.compteRendu}
                  disabled={readOnly}
                  onChange={(e) =>
                    dispatch({ type: 'SET_COMPTE_RENDU', text: e.target.value })
                  }
                />
              </div>
            </section>
          </>
        )}

        {tab === 'caisse' && (
          <>
            <PreviousMonthPanel
              current={session}
              sessions={state.sessions}
              members={state.members}
              loans={loans}
              aidEvents={state.aidEvents}
            />
            <RetourEnCaissePanel
              sessions={state.sessions}
              session={session}
              readOnly={readOnly}
              onSetUsed={(amount) =>
                dispatch({ type: 'SET_RETOUR_EN_CAISSE_USED', amount })
              }
            />
            <LoanPanel
              loans={loans}
              members={state.members}
              readOnly={readOnly}
              onDelete={(loanId) => {
                if (confirm('Annuler cet emprunt (sans remboursement) ?')) {
                  dispatch({ type: 'DELETE_LOAN', loanId })
                }
              }}
            />
          </>
        )}

        {tab === 'suivi' && (
          <>
            <PotSchedulePanel
              year={session.year}
              asOfMonth={session.month}
              members={state.members}
              sessions={state.sessions}
              loans={loans}
            />
            <MemberSituationPanel
              session={session}
              sessions={state.sessions}
              members={state.members}
              loans={loans}
              aidFundBalances={state.aidFundBalances}
              aidEvents={state.aidEvents}
            />
          </>
        )}

        {tab === 'solidarite' && (
          <AidFundPanel
            members={state.members}
            aidFundBalances={state.aidFundBalances}
            aidEvents={state.aidEvents}
            readOnly={readOnly}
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
        )}

        {tab === 'bilan' && (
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
        )}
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
