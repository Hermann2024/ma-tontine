import { useState } from 'react'
import { MEMBER_POSTES, type Member, type MemberPoste } from '../types'

interface Props {
  member?: Member | null
  title: string
  onClose: () => void
  onSave: (nom: string, prenom: string, poste: MemberPoste) => void
}

export function MemberModal({ member, title, onClose, onSave }: Props) {
  const [nom, setNom] = useState(member?.nom ?? '')
  const [prenom, setPrenom] = useState(member?.prenom ?? '')
  const [poste, setPoste] = useState<MemberPoste>(member?.poste ?? 'Membre')

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <h3>{title}</h3>
        <div className="toolbar" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
          <div className="field">
            <label htmlFor="nom">Nom</label>
            <input
              id="nom"
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              autoFocus
            />
          </div>
          <div className="field">
            <label htmlFor="prenom">Prénom</label>
            <input
              id="prenom"
              value={prenom}
              onChange={(e) => setPrenom(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="poste">Poste</label>
            <select
              id="poste"
              value={poste}
              onChange={(e) => setPoste(e.target.value as MemberPoste)}
            >
              {MEMBER_POSTES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Annuler
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!nom.trim()}
            onClick={() => onSave(nom, prenom, poste)}
          >
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  )
}
