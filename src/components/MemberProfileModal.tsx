import { useState } from 'react'
import { MEMBER_POSTES, type Member, type MemberPoste } from '../types'

export type MemberProfileInput = {
  nom: string
  prenom: string
  poste: MemberPoste
  adresse: string
  nomPere: string
  nomMere: string
  enfants: string
  mari: string
  telephone: string
  accessCode: string
}

interface Props {
  /** Absent = création d'un nouveau membre */
  member?: Member | null
  title?: string
  /** Catalogue de postes (Paramètres) */
  postes?: readonly string[]
  readOnly?: boolean
  onClose: () => void
  onSave: (data: MemberProfileInput) => void
  onDelete?: () => void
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

export function MemberProfileModal({
  member,
  title,
  postes = MEMBER_POSTES,
  readOnly = false,
  onClose,
  onSave,
  onDelete,
}: Props) {
  const isCreate = !member
  const [form, setForm] = useState<MemberProfileInput>(
    member
      ? {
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
      : EMPTY,
  )

  function set<K extends keyof MemberProfileInput>(
    key: K,
    value: MemberProfileInput[K],
  ) {
    if (readOnly) return
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="modal modal-wide"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <h3>{title || (isCreate ? 'Nouveau membre' : 'Fiche membre')}</h3>
        <p className="previous-month-muted" style={{ marginTop: 0 }}>
          Informations personnelles de l&apos;adhérent
          {isCreate ? ' — remplis la fiche pour l&apos;ajouter' : ''}.
        </p>
        <div className="profile-grid">
          <div className="field">
            <label htmlFor="p-nom">Nom</label>
            <input
              id="p-nom"
              value={form.nom}
              onChange={(e) => set('nom', e.target.value)}
              autoFocus={!readOnly}
              required
              disabled={readOnly}
            />
          </div>
          <div className="field">
            <label htmlFor="p-prenom">Prénom</label>
            <input
              id="p-prenom"
              value={form.prenom}
              onChange={(e) => set('prenom', e.target.value)}
              disabled={readOnly}
            />
          </div>
          <div className="field">
            <label htmlFor="p-poste">Poste</label>
            <select
              id="p-poste"
              value={form.poste}
              onChange={(e) => set('poste', e.target.value as MemberPoste)}
              disabled={readOnly}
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
              onChange={(e) => set('telephone', e.target.value)}
              disabled={readOnly}
            />
          </div>
          <div className="field field-full">
            <label htmlFor="p-adresse">Adresse</label>
            <input
              id="p-adresse"
              value={form.adresse}
              onChange={(e) => set('adresse', e.target.value)}
              disabled={readOnly}
            />
          </div>
          <div className="field">
            <label htmlFor="p-pere">Nom du père</label>
            <input
              id="p-pere"
              value={form.nomPere}
              onChange={(e) => set('nomPere', e.target.value)}
              disabled={readOnly}
            />
          </div>
          <div className="field">
            <label htmlFor="p-mere">Nom de la mère</label>
            <input
              id="p-mere"
              value={form.nomMere}
              onChange={(e) => set('nomMere', e.target.value)}
              disabled={readOnly}
            />
          </div>
          <div className="field">
            <label htmlFor="p-mari">Mari / conjoint</label>
            <input
              id="p-mari"
              value={form.mari}
              onChange={(e) => set('mari', e.target.value)}
              disabled={readOnly}
            />
          </div>
          <div className="field field-full">
            <label htmlFor="p-enfants">Enfants</label>
            <textarea
              id="p-enfants"
              value={form.enfants}
              onChange={(e) => set('enfants', e.target.value)}
              placeholder="Ex. : Awa, Moussa, Fatou"
              style={{ minHeight: 80 }}
              disabled={readOnly}
            />
          </div>
        </div>
        <div className="modal-actions">
          {!isCreate && onDelete && (
            <button
              type="button"
              className="btn btn-danger"
              onClick={onDelete}
              style={{ marginRight: 'auto' }}
            >
              Supprimer
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {readOnly ? 'Fermer' : 'Annuler'}
          </button>
          {!readOnly && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!form.nom.trim()}
              onClick={() => onSave(form)}
            >
              {isCreate ? 'Ajouter le membre' : 'Enregistrer'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
