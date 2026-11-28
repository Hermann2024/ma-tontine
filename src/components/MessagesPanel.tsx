import { useMemo, useState } from 'react'
import { formatMoney } from '../lib/finance'
import { displayName } from '../lib/members'
import { shouldRunReminderEngine } from '../lib/reminderEngine'
import {
  MONTHS_FR,
  type AssociationSettings,
  type InternalMessage,
  type Member,
  type ReminderEngineState,
} from '../types'

type Props = {
  messages: InternalMessage[]
  members: Member[]
  settings: AssociationSettings
  engine?: ReminderEngineState
  /** Filtre « je suis ce membre » (PWA / téléphone) */
  linkedMemberId: string | null
  onLinkMember: (memberId: string | null) => void
  onGenerate: () => void
  onRunEngine: (force?: boolean) => void
  onMarkRead: (id: string) => void
  onMarkAllRead: (memberId?: string) => void
  onDeleteMessage: (id: string) => void
  onDeleteMessages: (memberId?: string) => void
  readOnly?: boolean
  /** false = adhérent : pas de vue tous / pas de moteur */
  isBureau?: boolean
}

export function MessagesPanel({
  messages,
  members,
  settings,
  engine,
  linkedMemberId,
  onLinkMember,
  onGenerate,
  onRunEngine,
  onMarkRead,
  onMarkAllRead,
  onDeleteMessage,
  onDeleteMessages,
  readOnly = false,
  isBureau = true,
}: Props) {
  const money = (n: number) => formatMoney(n, settings.currency)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const schedule = shouldRunReminderEngine(settings, engine)

  const filtered = useMemo(() => {
    const list = linkedMemberId
      ? messages.filter((m) => m.memberId === linkedMemberId)
      : messages
    return [...list].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )
  }, [messages, linkedMemberId])

  const selected = filtered.find((m) => m.id === selectedId) || filtered[0] || null
  const unread = filtered.filter((m) => !m.readAt).length

  const deleteSelected = () => {
    if (!selected || readOnly) return
    const member = members.find((x) => x.id === selected.memberId)
    const who = member ? displayName(member) : 'ce membre'
    if (
      !window.confirm(
        `Supprimer le message « ${selected.title} » pour ${who} ?`,
      )
    ) {
      return
    }
    const next = filtered.find((m) => m.id !== selected.id)
    setSelectedId(next?.id ?? null)
    onDeleteMessage(selected.id)
  }

  const deleteAllVisible = () => {
    if (readOnly || filtered.length === 0) return
    const scope = linkedMemberId
      ? (() => {
          const m = members.find((x) => x.id === linkedMemberId)
          return m ? `pour ${displayName(m)}` : 'pour ce membre'
        })()
      : 'de tous les membres'
    if (
      !window.confirm(
        `Supprimer ${filtered.length} message(s) ${scope} ? Cette action est définitive.`,
      )
    ) {
      return
    }
    setSelectedId(null)
    onDeleteMessages(linkedMemberId || undefined)
  }

  return (
    <section className="panel messages-panel">
      <div className="panel-head messages-head">
        <div>
          <h2>Messages internes</h2>
          <p>
            Rappels de début de mois et rapports détaillés envoyés à chaque
            membre à la clôture de séance. Installable sur Android et iPhone
            (PWA).
          </p>
        </div>
        {isBureau && !readOnly && (
          <div className="messages-head-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onRunEngine(true)}
            >
              Lancer le moteur
            </button>
            <button type="button" className="btn btn-ghost" onClick={onGenerate}>
              Régénérer séance courante
            </button>
          </div>
        )}
      </div>

      {isBureau && (
      <div className="reminder-engine-card">
        <div className="reminder-engine-title">
          Moteur batch — début de mois
          <span
            className={`reminder-engine-pill ${
              settings.enableMonthlyReminders ? 'is-on' : 'is-off'
            }`}
          >
            {settings.enableMonthlyReminders ? 'Actif' : 'Off'}
          </span>
        </div>
        <p className="reminder-engine-log">
          {engine?.lastLog || schedule.reason}
        </p>
        <div className="reminder-engine-meta">
          <span>
            Envoi le jour {settings.reminderRunOnDay} de chaque mois
          </span>
          <span>
            Dernier run :{' '}
            {engine?.lastRunAt
              ? new Date(engine.lastRunAt).toLocaleString('fr-FR')
              : 'jamais'}
          </span>
          <span>
            {engine?.lastMemberCount
              ? `${engine.lastMemberCount} membre(s) notifié(s)`
              : '—'}
          </span>
        </div>
      </div>
      )}

      <div className="messages-toolbar">
        <label className="messages-link-me">
          Je suis
          <select
            value={linkedMemberId || ''}
            onChange={(e) => onLinkMember(e.target.value || null)}
          >
            {isBureau && (
              <option value="">Tous les membres (bureau)</option>
            )}
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {displayName(m)}
              </option>
            ))}
          </select>
        </label>
        <div className="messages-toolbar-actions">
          {unread > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onMarkAllRead(linkedMemberId || undefined)}
            >
              Tout marquer lu ({unread})
            </button>
          )}
          {!readOnly && filtered.length > 0 && (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={deleteAllVisible}
            >
              Tout supprimer ({filtered.length})
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty">
          Aucun message. Génère les rappels du mois pour notifier les membres.
        </div>
      ) : (
        <div className="messages-layout">
          <ul className="messages-list">
            {filtered.map((m) => {
              const member = members.find((x) => x.id === m.memberId)
              const active = selected?.id === m.id
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    className={`messages-list-item ${active ? 'is-active' : ''} ${
                      m.readAt ? '' : 'is-unread'
                    }`}
                    onClick={() => {
                      setSelectedId(m.id)
                      if (!m.readAt) onMarkRead(m.id)
                    }}
                  >
                    <span className="messages-list-title">{m.title}</span>
                    <span className="messages-list-meta">
                      {member ? displayName(member) : '—'} ·{' '}
                      {MONTHS_FR[m.month - 1]} {m.year}
                      {!m.readAt && <span className="messages-dot" />}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>

          {selected && (
            <article className="messages-detail">
              <header className="messages-detail-head">
                <div>
                  <h3>{selected.title}</h3>
                  <p className="messages-detail-meta">
                    {(() => {
                      const m = members.find((x) => x.id === selected.memberId)
                      return m ? displayName(m) : selected.memberId
                    })()}{' '}
                    · {new Date(selected.createdAt).toLocaleString('fr-FR')}
                  </p>
                </div>
                {!readOnly && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={deleteSelected}
                  >
                    Supprimer
                  </button>
                )}
              </header>

              {selected.lines.length > 0 && (
                <div className="messages-bring">
                  <h4>
                    {selected.kind === 'session_report'
                      ? 'Tes opérations'
                      : 'À apporter'}
                  </h4>
                  <ul>
                    {selected.lines.map((line) => (
                      <li key={`${line.label}-${line.amount}`}>
                        <span>{line.label}</span>
                        <strong>{money(line.amount)}</strong>
                      </li>
                    ))}
                  </ul>
                  <div className="messages-bring-total">
                    <span>
                      {selected.kind === 'session_report'
                        ? 'Total séance'
                        : 'Total estimé'}
                    </span>
                    <strong>{money(selected.totalToBring)}</strong>
                  </div>
                </div>
              )}

              <pre className="messages-body">{selected.body}</pre>
            </article>
          )}
        </div>
      )}
    </section>
  )
}
