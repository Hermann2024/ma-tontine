import { useEffect, useRef, useState } from 'react'
import { AidFundPanel } from './components/AidFundPanel'
import { BureauCodeModal } from './components/BureauCodeModal'
import { ContributionTable } from './components/ContributionTable'
import { IntegrityPanel } from './components/IntegrityPanel'
import { LoanPanel } from './components/LoanPanel'
import { MembersPanel } from './components/MembersPanel'
import { MonthPicker } from './components/MonthPicker'
import { PotSchedulePanel } from './components/PotSchedulePanel'
import { PotSharePanel } from './components/PotSharePanel'
import { MemberSituationPanel } from './components/MemberSituationPanel'
import { PreviousMonthPanel } from './components/PreviousMonthPanel'
import { RetourEnCaissePanel } from './components/RetourEnCaissePanel'
import { SessionBureauPanel } from './components/SessionBureauPanel'
import { YearEndPanel } from './components/YearEndPanel'
import { MessagesPanel } from './components/MessagesPanel'
import { PwaInstallBanner } from './components/PwaInstallBanner'
import { SettingsPanel } from './components/SettingsPanel'
import { useTontine } from './hooks/useTontine'
import {
  isBureauMember,
  isMemberOnlyView,
  resolveViewerMember,
} from './lib/access'
import { getActiveTenantSlug } from './lib/auth'
import {
  canAccessMemberAccount,
  isBureauUnlocked,
  lockAllMembers,
  lockBureau,
  unlockBureau,
  unlockMember,
  verifyBureauAccessCode,
  verifyMemberAccessCode,
} from './lib/bureauAccess'
import { loadLinkedMemberId, saveLinkedMemberId } from './lib/memberLink'
import { settingsFromState } from './lib/settings'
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
  getCloudBackupStatus,
  importStateBackupFile,
  listServerBackups,
  restoreServerBackup,
  runCloudBackupNow,
  stateWeight,
} from './lib/storage'
import { latestSessionMonth } from './lib/yearReview'
import { emptySessionBureau, MONTHS_FR } from './types'

type AppTab =
  | 'membres'
  | 'seance'
  | 'caisse'
  | 'suivi'
  | 'messages'
  | 'solidarite'
  | 'bilan'
  | 'parametres'

const TABS: { id: AppTab; label: string; hint: string }[] = [
  { id: 'membres', label: 'Membres', hint: 'Fiches perso' },
  { id: 'seance', label: 'Séance', hint: 'Cotisations' },
  { id: 'caisse', label: 'Caisse', hint: 'Emprunts' },
  { id: 'suivi', label: 'Suivi', hint: 'Échéanciers' },
  { id: 'messages', label: 'Messages', hint: 'Rappels' },
  { id: 'solidarite', label: 'Solidarité', hint: 'Fond d’aide' },
  { id: 'bilan', label: 'Bilan', hint: 'Intérêts & PDF' },
  { id: 'parametres', label: 'Paramètres', hint: 'Règles' },
]

type AppProps = {
  /** Compte SaaS membre : identité figée, vue situation uniquement */
  forcedMemberId?: string | null
}

export default function App({ forcedMemberId = null }: AppProps) {
  const { state, session, dispatch, loans, ready, saveError, saveStatus } =
    useTontine()
  const [tab, setTab] = useState<AppTab>(forcedMemberId ? 'suivi' : 'seance')
  const importRef = useRef<HTMLInputElement>(null)
  const tenantSlug = getActiveTenantSlug() || 'default'
  const [linkedMemberId, setLinkedMemberId] = useState<string | null>(() =>
    forcedMemberId || loadLinkedMemberId(tenantSlug),
  )

  useEffect(() => {
    if (!forcedMemberId) return
    setLinkedMemberId(forcedMemberId)
    saveLinkedMemberId(tenantSlug, forcedMemberId)
    setTab('suivi')
  }, [forcedMemberId, tenantSlug])
  const [bureauUnlocked, setBureauUnlocked] = useState(() =>
    isBureauUnlocked(tenantSlug),
  )
  const [accessGate, setAccessGate] = useState<
    | { kind: 'bureau'; pendingId: string | null }
    | { kind: 'member'; memberId: string; purpose: 'identity' | 'fiche' }
    | null
  >(null)
  const [accessCodeError, setAccessCodeError] = useState<string | null>(null)
  const [unlockFicheMemberId, setUnlockFicheMemberId] = useState<string | null>(
    null,
  )
  const settings = settingsFromState(state)

  useEffect(() => {
    if (!ready || !session || forcedMemberId) return
    const only = isMemberOnlyView(
      linkedMemberId,
      state.members,
      session,
    )
    if (!only && !isBureauUnlocked(tenantSlug)) {
      setAccessGate({ kind: 'bureau', pendingId: linkedMemberId })
      setAccessCodeError(null)
    }
    // Une fois au chargement / changement de tenant
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, session?.id, tenantSlug, forcedMemberId])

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

  const viewer = resolveViewerMember(linkedMemberId, state.members)
  const memberOnly = Boolean(
    forcedMemberId ||
      isMemberOnlyView(linkedMemberId, state.members, session),
  )
  const isBureau =
    !forcedMemberId &&
    (!linkedMemberId || isBureauMember(viewer, session))

  function applyIdentity(id: string | null) {
    if (forcedMemberId) return
    setLinkedMemberId(id)
    saveLinkedMemberId(tenantSlug, id)
    if (isMemberOnlyView(id, state.members, session)) setTab('suivi')
  }

  function changeIdentity(nextId: string | null) {
    if (forcedMemberId) return
    // Vue Bureau (tous les comptes) → code bureau uniquement
    if (!nextId || !isMemberOnlyView(nextId, state.members, session)) {
      if (bureauUnlocked || (!nextId && isBureauUnlocked(tenantSlug))) {
        applyIdentity(nextId)
        return
      }
      setAccessGate({ kind: 'bureau', pendingId: nextId })
      setAccessCodeError(null)
      return
    }

    // Compte membre → code membre, ou code bureau (maître)
    if (canAccessMemberAccount(tenantSlug, nextId)) {
      if (!isBureauUnlocked(tenantSlug)) {
        lockBureau(tenantSlug)
        setBureauUnlocked(false)
      }
      applyIdentity(nextId)
      return
    }
    setAccessGate({ kind: 'member', memberId: nextId, purpose: 'identity' })
    setAccessCodeError(null)
  }

  function submitAccessCode(code: string) {
    if (!accessGate) return

    if (accessGate.kind === 'bureau') {
      if (!verifyBureauAccessCode(code, settings.bureauAccessCode)) {
        setAccessCodeError('Code incorrect')
        return
      }
      unlockBureau(tenantSlug)
      setBureauUnlocked(true)
      const pending = accessGate.pendingId
      setAccessGate(null)
      setAccessCodeError(null)
      applyIdentity(pending)
      return
    }

    const member = state.members.find((m) => m.id === accessGate.memberId)
    if (!member) {
      setAccessCodeError('Membre introuvable')
      return
    }
    const result = verifyMemberAccessCode(
      code,
      member.accessCode,
      settings.bureauAccessCode,
    )
    if (!result) {
      setAccessCodeError(
        member.accessCode
          ? 'Code incorrect'
          : 'Aucun code membre — utilise le code bureau',
      )
      return
    }

    if (result === 'bureau') {
      unlockBureau(tenantSlug)
      setBureauUnlocked(true)
    } else {
      unlockMember(tenantSlug, member.id)
      lockBureau(tenantSlug)
      setBureauUnlocked(false)
    }

    const purpose = accessGate.purpose
    const memberId = accessGate.memberId
    setAccessGate(null)
    setAccessCodeError(null)

    if (purpose === 'fiche') {
      setUnlockFicheMemberId(memberId)
      return
    }
    applyIdentity(memberId)
  }

  function cancelAccessGate() {
    const gate = accessGate
    setAccessGate(null)
    setAccessCodeError(null)
    if (gate?.kind === 'member' && gate.purpose === 'fiche') return
    if (!memberOnly && !bureauUnlocked) {
      const fallback =
        state.members.find((m) => !isBureauMember(m, session)) ||
        state.members[0] ||
        null
      if (fallback) {
        lockBureau(tenantSlug)
        setBureauUnlocked(false)
        applyIdentity(fallback.id)
      }
    }
  }
  const unreadCount = (state.messages ?? []).filter((m) => {
    if (m.readAt) return false
    if (memberOnly && linkedMemberId) return m.memberId === linkedMemberId
    if (linkedMemberId && isBureau) return m.memberId === linkedMemberId
    return !memberOnly
  }).length
  const visibleTabs = TABS.filter((t) => {
    if (memberOnly) {
      return t.id === 'suivi' || t.id === 'messages'
    }
    if (t.id === 'solidarite') {
      return settings.enableFondAide || settings.enableNaissance
    }
    if (t.id === 'caisse') return settings.enableEmprunts
    return true
  })

  const totals = sessionTotals(session)
  const potShare = computePotShareSummary(session, potTotalWithRetour(session))
  const retourSolde = computeRetourEnCaisseBalance(state.sessions)
  const activeLoans = outstandingLoans(loans)
  const readOnly = Boolean(session.closed) || memberOnly

  return (
    <div className="app-shell">
      <header className="hero">
        <div className="hero-brand-row">
          <div
            className="brand-mark"
            aria-hidden="true"
            title="Ma Tontine"
          >
            MT
          </div>
          <div className="hero-inner">
            <div className="brand">
              Ma <span>Tontine</span>
            </div>
            <p className="brand-sub">
              {settings.associationName || 'Association'}
            </p>
          </div>
        </div>
        <div className="hero-meta">
          <span className="pill">
            {session.day} {MONTHS_FR[session.month - 1]} {session.year}
          </span>
          {!memberOnly && (
            <span className="pill">{state.members.length} membres</span>
          )}
          {!memberOnly && (
            <span className="pill">{activeLoans.length} emprunt(s) actif(s)</span>
          )}
          <span className={`pill ${session.closed ? 'pill-muted' : 'pill-accent'}`}>
            {session.closed ? 'Séance clôturée' : 'Séance ouverte'}
          </span>
          {forcedMemberId ? (
            <span className="pill pill-accent">
              {viewer ? displayName(viewer) : 'Mon compte'}
            </span>
          ) : (
            <label
              className="pill identity-pill"
              title="Identité : code membre pour un compte, code bureau pour tous"
            >
              Je suis
              <select
                value={linkedMemberId || ''}
                onChange={(e) => {
                  changeIdentity(e.target.value || null)
                }}
              >
                <option value="">Bureau (vue d’ensemble)</option>
                {state.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {displayName(m)}
                    {isBureauMember(m, session) ? ' · bureau' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!forcedMemberId && (
            <span className="pill" title={saveError || undefined}>
              {saveError
                ? 'Sauvegarde protégée / erreur'
                : saveStatus === 'saving'
                  ? 'Sauvegarde…'
                  : saveStatus === 'saved'
                    ? 'Enregistré'
                    : 'Données Docker'}
            </span>
          )}
        </div>
        {!forcedMemberId && (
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
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            title="Envoie le JSON vers Drive (dossier sync) et/ou par e-mail"
            onClick={async () => {
              try {
                const status = await getCloudBackupStatus()
                if (!status.enabled) {
                  alert(
                    'Sauvegarde cloud désactivée.\n\nConfigure CLOUD_BACKUP_ENABLED=true dans .env (voir .env.example), puis redémarre Docker.',
                  )
                  return
                }
                if (!status.syncDirConfigured && !status.mailConfigured) {
                  alert(
                    'Aucun canal configuré.\n\nRenseigne CLOUD_BACKUP_DIR (dossier Google Drive / OneDrive) et/ou SMTP + CLOUD_BACKUP_MAIL_TO.',
                  )
                  return
                }
                const result = await runCloudBackupNow(true)
                if (result.ok) {
                  alert(
                    `Sauvegarde cloud envoyée${result.filename ? ` : ${result.filename}` : ''}.`,
                  )
                } else if (result.skipped) {
                  alert(result.reason || 'Sauvegarde non due pour le moment.')
                } else {
                  alert(result.error || 'Échec de la sauvegarde cloud.')
                }
              } catch (err) {
                alert(
                  err instanceof Error
                    ? err.message
                    : 'Sauvegarde cloud impossible',
                )
              }
            }}
          >
            Sauvegarde cloud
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
        )}
        {saveError && !forcedMemberId && (
          <p className="hero-save-error" title={saveError}>
            {saveError}
          </p>
        )}
      </header>

      {!forcedMemberId && <PwaInstallBanner />}

      <nav className="app-nav" aria-label="Sections métier">
        {visibleTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`app-nav-item ${tab === t.id ? 'is-active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            <span className="app-nav-label">
              {t.label}
              {t.id === 'messages' && unreadCount > 0 && (
                <span className="nav-badge">{unreadCount}</span>
              )}
            </span>
            <span className="app-nav-hint">{t.hint}</span>
          </button>
        ))}
      </nav>

      <div className="layout">
        {memberOnly && (
          <div className="session-closed-banner session-closed-banner-top">
            <div>
              <strong>Espace adhérent</strong>
              <span>
                {' '}
                — tu ne vois que ta situation
                {viewer ? ` (${displayName(viewer)})` : ''}.
                {forcedMemberId
                  ? ' Installe l’appli sur ton téléphone pour y accéder facilement.'
                  : ' La vue d’ensemble est réservée au bureau.'}
              </span>
            </div>
          </div>
        )}
        {session.closed && !memberOnly && (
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

        {tab === 'seance' && !memberOnly && (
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
                  <label>Cotisation collective</label>
                  <strong>{formatMoney(potShare.potTotal)}</strong>
                </div>
                <div className="stat">
                  <label>Parts postulants</label>
                  <strong>{formatMoney(potShare.allocated)}</strong>
                </div>
                {settings.enableFondDeCaisse && (
                  <div className="stat">
                    <label>Fond de caisse</label>
                    <strong>{formatMoney(totals.fondDeCaisse)}</strong>
                  </div>
                )}
                {settings.enableEpargne && (
                  <div className="stat">
                    <label>Épargne</label>
                    <strong>{formatMoney(totals.epargne)}</strong>
                  </div>
                )}
                {settings.enableEmprunts && (
                  <>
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
                  </>
                )}
                {settings.enableRepas && (
                  <div className="stat">
                    <label>Repas</label>
                    <strong>{formatMoney(totals.repas)}</strong>
                  </div>
                )}
                {settings.enableProjet && (
                  <div className="stat">
                    <label>Projet</label>
                    <strong>{formatMoney(totals.projet)}</strong>
                  </div>
                )}
                <div className="stat">
                  <label>Reliquat cotisation</label>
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
              settings={settings}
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
                  <h2>Tableau de séance</h2>
                  <p>
                    Saisie des cotisations, emprunts et remboursements. Les
                    fiches perso sont dans l&apos;onglet Membres.
                  </p>
                </div>
              </div>
              <ContributionTable
                members={state.members}
                session={session}
                settings={settingsFromState(state)}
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

        {tab === 'caisse' && !memberOnly && (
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
              asOfMonth={latestSessionMonth(state.sessions, session.year)}
              members={state.members}
              sessions={state.sessions}
              loans={loans}
              settings={settingsFromState(state)}
              filterMemberId={memberOnly ? linkedMemberId : null}
            />
            <MemberSituationPanel
              session={session}
              sessions={state.sessions}
              members={state.members}
              loans={loans}
              aidFundBalances={state.aidFundBalances}
              aidEvents={state.aidEvents}
              filterMemberId={memberOnly ? linkedMemberId : null}
            />
          </>
        )}

        {tab === 'messages' && (
          <MessagesPanel
            messages={state.messages ?? []}
            members={state.members}
            settings={settings}
            engine={state.reminderEngine}
            linkedMemberId={
              memberOnly ? linkedMemberId : linkedMemberId
            }
            isBureau={isBureau && !memberOnly}
            readOnly={readOnly}
            onLinkMember={(id) => {
              changeIdentity(id)
            }}
            onGenerate={() => dispatch({ type: 'GENERATE_MONTHLY_REMINDERS' })}
            onRunEngine={(force) =>
              dispatch({ type: 'RUN_REMINDER_ENGINE', force: Boolean(force) })
            }
            onMarkRead={(id) => dispatch({ type: 'MARK_MESSAGE_READ', id })}
            onMarkAllRead={(memberId) =>
              dispatch({ type: 'MARK_ALL_MESSAGES_READ', memberId })
            }
            onDeleteMessage={(id) => dispatch({ type: 'DELETE_MESSAGE', id })}
            onDeleteMessages={(memberId) =>
              dispatch({ type: 'DELETE_MESSAGES', memberId })
            }
          />
        )}

        {tab === 'solidarite' && !memberOnly && (
          <AidFundPanel
            members={state.members}
            aidFundBalances={state.aidFundBalances}
            aidEvents={state.aidEvents}
            settings={settingsFromState(state)}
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

        {tab === 'membres' && !memberOnly && (
          <MembersPanel
            members={state.members}
            postes={settings.memberPostes}
            readOnly={memberOnly}
            bureauUnlocked={bureauUnlocked}
            canAccessMember={(memberId) =>
              canAccessMemberAccount(tenantSlug, memberId)
            }
            onRequestMemberAccess={(memberId) => {
              setAccessGate({
                kind: 'member',
                memberId,
                purpose: 'fiche',
              })
              setAccessCodeError(null)
            }}
            unlockFicheMemberId={unlockFicheMemberId}
            onUnlockFicheConsumed={() => setUnlockFicheMemberId(null)}
            onAdd={(data) =>
              dispatch({
                type: 'ADD_MEMBER',
                nom: data.nom,
                prenom: data.prenom,
                poste: data.poste,
                adresse: data.adresse,
                nomPere: data.nomPere,
                nomMere: data.nomMere,
                enfants: data.enfants,
                mari: data.mari,
                telephone: data.telephone,
                accessCode: data.accessCode,
              })
            }
            onUpdate={(id, data) =>
              dispatch({ type: 'UPDATE_MEMBER_PROFILE', id, data })
            }
            onDelete={(member) =>
              dispatch({ type: 'DELETE_MEMBER', id: member.id })
            }
          />
        )}

        {tab === 'bilan' && !memberOnly && (
          <YearEndPanel
            year={session.year}
            members={state.members}
            sessions={state.sessions}
            loans={loans}
            settlements={state.yearSettlements}
            aidFundBalances={state.aidFundBalances}
            aidEvents={state.aidEvents}
            settings={settings}
            onMarkPaid={(year, paid, snapshot) =>
              dispatch({ type: 'MARK_YEAR_PAID', year, paid, snapshot })
            }
          />
        )}

        {tab === 'parametres' && !memberOnly && (
          <SettingsPanel
            settings={settingsFromState(state)}
            readOnly={memberOnly}
            onChange={(patch) =>
              dispatch({ type: 'UPDATE_SETTINGS', settings: patch })
            }
            onBureauCodeChanged={() => {
              lockBureau(tenantSlug)
              lockAllMembers(tenantSlug)
              setBureauUnlocked(false)
            }}
          />
        )}
      </div>

      {accessGate?.kind === 'bureau' && (
        <BureauCodeModal
          title="Code bureau"
          description="La vue Bureau donne accès à tous les comptes. Saisis le code bureau pour continuer."
          label="Code bureau"
          error={accessCodeError}
          onCancel={cancelAccessGate}
          onSubmit={submitAccessCode}
        />
      )}

      {accessGate?.kind === 'member' && (
        <BureauCodeModal
          title={`Accès — ${
            (() => {
              const m = state.members.find((x) => x.id === accessGate.memberId)
              return m ? displayName(m) : 'membre'
            })()
          }`}
          description="Saisis le code de ce membre. Le code bureau ouvre aussi ce compte (et tous les autres)."
          label="Code membre ou code bureau"
          error={accessCodeError}
          onCancel={cancelAccessGate}
          onSubmit={submitAccessCode}
        />
      )}
    </div>
  )
}
