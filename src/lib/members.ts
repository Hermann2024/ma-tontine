import { MEMBER_POSTES, type Member, type MemberPoste } from '../types'

/** Membres fixes de la tontine (noms en majuscules). On peut en ajouter ensuite. */
export const FIXED_MEMBER_NAMES = [
  'HERMANN',
  'THIERRY',
  'PYTHAGORE',
  'WILLIAM',
  'ELIE',
  'PHILOMÈNE',
  'VALÉRIE',
  'RAISSA',
  'ANNIE',
  'CATHÉRINE',
  'EMMA',
  'GÉRALDINE',
  'ANITA',
] as const

export function toMemberName(value: string): string {
  return value.trim().toLocaleUpperCase('fr-FR')
}

export function normalizePoste(value: unknown): MemberPoste {
  if (typeof value === 'string' && (MEMBER_POSTES as readonly string[]).includes(value)) {
    return value as MemberPoste
  }
  return 'Membre'
}

export function emptyProfileFields() {
  return {
    adresse: '',
    nomPere: '',
    nomMere: '',
    enfants: '',
    mari: '',
    telephone: '',
  }
}

export function normalizeMember(raw: Partial<Member> & { id: string; nom: string }): Member {
  return {
    id: raw.id,
    nom: raw.nom,
    prenom: raw.prenom ?? '',
    poste: normalizePoste(raw.poste),
    adresse: raw.adresse ?? '',
    nomPere: raw.nomPere ?? '',
    nomMere: raw.nomMere ?? '',
    enfants: raw.enfants ?? '',
    mari: raw.mari ?? '',
    telephone: raw.telephone ?? '',
    createdAt: raw.createdAt ?? new Date().toISOString(),
  }
}

export function createFixedMembers(createdAt = new Date().toISOString()): Member[] {
  return FIXED_MEMBER_NAMES.map((nom) =>
    normalizeMember({
      id: `membre-${nom.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()}`,
      nom,
      prenom: '',
      poste: 'Membre',
      createdAt,
      ...emptyProfileFields(),
    }),
  )
}

export function displayName(member: Member): string {
  return [member.prenom, member.nom].filter(Boolean).join(' ').trim() || member.nom
}
