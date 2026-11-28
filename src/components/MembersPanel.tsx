import { useEffect, useMemo, useState } from 'react'
import { sanitizeAccessCode } from '../lib/bureauAccess'
import { displayName } from '../lib/members'
import { MEMBER_POSTES, type Member, type MemberPoste } from '../types'
import type { MemberProfileInput } from './MemberProfileModal'

interface Props {
  members: Member[]
  postes: readonly string[]
  readOnly?: boolean
  /** true si le code bureau a déverrouillé la session */
  bureauUnlocked?: boolean
  canAccessMember?: (memberId: string) => boolean
  /** Demande le code membre (ou bureau) avant d'ouvrir la fiche */
  onRequestMemberAccess?: (memberId: string) => void
  /** Après déverrouillage réussi côté App, ouvrir cette fiche */
  unlockFicheMemberId?: string | null
  onUnlockFicheConsumed?: () => void
  onAdd: (data: MemberProfileInput) => void
  onUpdate: (id: string, data: MemberProfileInput) => void
  onDelete: (member: Member) => void
}

const EMPTY: MemberProfileInput = {
  nom: '',
  prenom: '',
  poste: 'Membre',
  adresse: '',
  nomPere: '',
  nomMere: '',
  enfants: '',
  mari: '',
  telephone: '',
  accessCode: '',
}

function formFromMember(member: Member): MemberProfileInput {
  return {
    nom: member.nom,
    prenom: member.prenom,
    poste: member.poste || 'Membre',
    adresse: member.adresse || '',
    nomPere: member.nomPere || '',
    nomMere: member.nomMere || '',
    enfants: member.enfants || '',
    mari: member.mari || '',
    telephone: member.telephone || '',
    accessCode: member.accessCode || '',
  }
}

type Mode =
  | { kind: 'list' }
  | { kind: 'create' }
  | { kind: 'edit'; member: Member }

export function MembersPanel({
  members,
  postes = MEMBER_POSTES,
  readOnly = false,
  bureauUnlocked = false,
  canAccessMember,
  onRequestMemberAccess,
  unlockFicheMemberId = null,
  onUnlockFicheConsumed,
  onAdd,
  onUpdate,
  onDelete,
}: Props) {
  const [mode, setMode] = useState<Mode>({ kind: 'list' })
  const [query, setQuery] = useState('')
  const [form, setForm] = useState<MemberProfileInput>(EMPTY)
  const [codeDraft, setCodeDraft] = useState('')
  const [codeConfirm, setCodeConfirm] = useState('')
  const [codeError, setCodeError] = useState<string | null>(null)

  const sorted = useMemo(() => {
    const q = query.trim().toLowerCase()
    return [...members]
      .filter((m) => {
        if (!q) return true
        return displayName(m).toLowerCase().includes(q)
      })
      .sort((a, b) =>
        displayName(a).localeCompare(displayName(b), 'fr', {
          sensitivity: 'base',
        }),
      )
  }, [members, query])

  function openCreate() {
    setForm(EMPTY)
    setCodeDraft('')
    setCodeConfirm('')
    setCodeError(null)
    setMode({ kind: 'create' })
  }

  function openMember(member: Member) {
    setForm(formFromMember(member))
    setCodeDraft('')
    setCodeConfirm('')
    setCodeError(null)
    setMode({ kind: 'edit', member })
    // remonte en haut de la fiche
    requestAnimationFrame(() => {
      document
        .getElementById('membre-fiche')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  function requestOpenMember(member: Member) {
    const allowed =
      bureauUnlocked ||
      (canAccessMember ? canAccessMember(member.id) : false)
    if (allowed) {
      openMember(member)
      return
    }
    onRequestMemberAccess?.(member.id)
  }

  useEffect(() => {
    if (!unlockFicheMemberId) return
    const member = members.find((m) => m.id === unlockFicheMemberId)
    if (member) openMember(member)
    onUnlockFicheConsumed?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlockFicheMemberId])

  function backToList() {
    setMode({ kind: 'list' })
    setForm(EMPTY)
    setCodeDraft('')
    setCodeConfirm('')
    setCodeError(null)
  }

  function setField<K extends keyof MemberProfileInput>(
    key: K,
    value: MemberProfileInput[K],
  ) {
    if (readOnly) return
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  function buildPayload(): MemberProfileInput | null {
    setCodeError(null)
    const nextCode = sanitizeAccessCode(codeDraft)
    const confirm = sanitizeAccessCode(codeConfirm)
    // Pas de saisie → on garde le code existant (édition) ou vide (création)
    if (!nextCode && !confirm) {
      return {
        ...form,
        accessCode:
          mode.kind === 'edit' ? mode.member.accessCode || '' : form.accessCode,
      }
    }
    if (nextCode.length < 4) {
      setCodeError('Le code membre doit faire au moins 4 caractères.')
      return null
    }
    if (nextCode !== confirm) {
      setCodeError('Les deux saisies du code ne correspondent pas.')
      return null
    }
    return { ...form, accessCode: nextCode }
  }

  const editing = mode.kind === 'edit' || mode.kind === 'create'
  const canEdit = !readOnly
  const currentCodeLen =
    mode.kind === 'edit'
      ? (mode.member.accessCode || '').length
      : (form.accessCode || '').length

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Membres</h2>
          <p>
            {editing
              ? 'Fiche complète du membre — fais défiler pour tout voir.'
              : 'Clique sur un nom pour ouvrir sa fiche. Cotisations dans Séance.'}
          </p>
        </div>
        <div className="panel-head-actions">
          {editing ? (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={backToList}
            >
              ← Liste des membres
            </button>
          ) : (
            <>
              <div className="field" style={{ margin: 0, minWidth: 180 }}>
                <label htmlFor="membres-recherche" className="sr-only">
                  Rechercher
                </label>
                <input
                  id="membres-recherche"
                  type="search"
                  placeholder="Rechercher…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              {!readOnly && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={openCreate}
                >
                  + Ajouter un membre
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {!editing && (
        <>
          {sorted.length === 0 ? (
            <div className="empty">
              {members.length === 0
                ? 'Aucun membre — ajoute la première fiche.'
                : 'Aucun résultat pour cette recherche.'}
            </div>
          ) : (
            <ul className="members-name-list">
              {sorted.map((member) => (
                <li key={member.id}>
                  <button
                    type="button"
                    className="members-name-btn"
                    onClick={() => requestOpenMember(member)}
                  >
                    {displayName(member)}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="previous-month-muted" style={{ marginTop: '0.9rem' }}>
            {members.length} membre{members.length > 1 ? 's' : ''}
            {query.trim() ? ` · ${sorted.length} affiché(s)` : ''}
          </p>
        </>
      )}

      {editing && (
        <div id="membre-fiche" className="member-fiche">
          <h3 className="integrity-subtitle" style={{ marginTop: 0 }}>
            {mode.kind === 'create'
              ? 'Nouveau membre'
              : displayName(mode.member)}
          </h3>

          <div className="profile-grid">
            <div className="field">
              <label htmlFor="p-nom">Nom</label>
              <input
                id="p-nom"
                value={form.nom}
                onChange={(e) => setField('nom', e.target.value)}
                autoFocus={canEdit}
                required
                disabled={!canEdit}
              />
            </div>
            <div className="field">
              <label htmlFor="p-prenom">Prénom</label>
              <input
                id="p-prenom"
                value={form.prenom}
                onChange={(e) => setField('prenom', e.target.value)}
                disabled={!canEdit}
              />
            </div>
            <div className="field">
              <label htmlFor="p-poste">Poste</label>
              <select
                id="p-poste"
                value={form.poste}
                onChange={(e) =>
                  setField('poste', e.target.value as MemberPoste)
                }
                disabled={!canEdit}
              >
                {[
                  ...postes,
                  ...(form.poste && !postes.includes(form.poste)
                    ? [form.poste]
                    : []),
                ].map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="p-tel">Téléphone</label>
              <input
                id="p-tel"
                type="tel"
                value={form.telephone}
                onChange={(e) => setField('telephone', e.target.value)}
                disabled={!canEdit}
              />
            </div>
            <div className="field field-full">
              <label htmlFor="p-adresse">Adresse</label>
              <input
                id="p-adresse"
                value={form.adresse}
                onChange={(e) => setField('adresse', e.target.value)}
                disabled={!canEdit}
              />
            </div>
            <div className="field">
              <label htmlFor="p-pere">Nom du père</label>
              <input
                id="p-pere"
                value={form.nomPere}
                onChange={(e) => setField('nomPere', e.target.value)}
                disabled={!canEdit}
              />
            </div>
            <div className="field">
              <label htmlFor="p-mere">Nom de la mère</label>
              <input
                id="p-mere"
                value={form.nomMere}
                onChange={(e) => setField('nomMere', e.target.value)}
                disabled={!canEdit}
              />
            </div>
            <div className="field">
              <label htmlFor="p-mari">Mari / conjoint</label>
              <input
                id="p-mari"
                value={form.mari}
                onChange={(e) => setField('mari', e.target.value)}
                disabled={!canEdit}
              />
            </div>
            <div className="field field-full">
              <label htmlFor="p-enfants">Enfants</label>
              <textarea
                id="p-enfants"
                value={form.enfants}
                onChange={(e) => setField('enfants', e.target.value)}
                placeholder="Ex. : Awa, Moussa, Fatou"
                style={{ minHeight: 100 }}
                disabled={!canEdit}
              />
            </div>
          </div>

          <h4 className="integrity-subtitle">Code d&apos;accès du membre</h4>
          <p className="previous-month-muted" style={{ marginTop: 0 }}>
            Ce code sert aussi à créer le compte téléphone du membre
            (« Je suis membre » sur l&apos;accueil). Le code bureau ouvre tous
            les comptes ; le code membre n&apos;ouvre que celui-ci.
            {currentCodeLen > 0 ? (
              <>
                {' '}
                Code actuel :{' '}
                <strong>
                  {'•'.repeat(Math.min(8, Math.max(4, currentCodeLen)))}
                </strong>{' '}
                ({currentCodeLen} car.).
              </>
            ) : (
              <> Aucun code membre — seul le code bureau ouvre ce compte.</>
            )}
          </p>
          {canEdit && (
            <div className="profile-grid">
              <div className="field">
                <label htmlFor="p-code">Nouveau code</label>
                <input
                  id="p-code"
                  type="password"
                  autoComplete="new-password"
                  maxLength={12}
                  value={codeDraft}
                  onChange={(e) => {
                    setCodeDraft(sanitizeAccessCode(e.target.value))
                    setCodeError(null)
                  }}
                  placeholder="4 à 12 caractères"
                />
              </div>
              <div className="field">
                <label htmlFor="p-code-confirm">Confirmer le code</label>
                <input
                  id="p-code-confirm"
                  type="password"
                  autoComplete="new-password"
                  maxLength={12}
                  value={codeConfirm}
                  onChange={(e) => {
                    setCodeConfirm(sanitizeAccessCode(e.target.value))
                    setCodeError(null)
                  }}
                  placeholder="Retaper le code"
                />
              </div>
            </div>
          )}
          {codeError && <p className="saas-error">{codeError}</p>}

          <div className="member-fiche-actions">
            {mode.kind === 'edit' && !readOnly && (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  if (
                    confirm(
                      `Supprimer ${displayName(mode.member)} ? Ses lignes et emprunts seront retirés.`,
                    )
                  ) {
                    onDelete(mode.member)
                    backToList()
                  }
                }}
              >
                Supprimer
              </button>
            )}
            <div className="member-fiche-actions-right">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={backToList}
              >
                Retour
              </button>
              {canEdit && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!form.nom.trim()}
                  onClick={() => {
                    const payload = buildPayload()
                    if (!payload) return
                    if (mode.kind === 'create') {
                      onAdd(payload)
                    } else {
                      onUpdate(mode.member.id, payload)
                    }
                    backToList()
                  }}
                >
                  {mode.kind === 'create' ? 'Ajouter le membre' : 'Enregistrer'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
