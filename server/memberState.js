/**
 * Vue serveur pour un adhérent connecté : sa situation seulement.
 * Les montants de séance sont conservés (calcul des pots / échéanciers),
 * mais les fiches des autres membres sont anonymisées.
 */

function emptyProfile() {
  return {
    adresse: '',
    nomPere: '',
    nomMere: '',
    enfants: '',
    mari: '',
    telephone: '',
    accessCode: '',
  }
}

export function filterStateForMember(state, memberRecordId) {
  if (!state || typeof state !== 'object') return state
  const mid = String(memberRecordId || '')
  if (!mid) return state

  const members = Array.isArray(state.members)
    ? state.members.map((m) => {
        if (m.id === mid) {
          return {
            ...m,
            accessCode: '',
          }
        }
        return {
          id: m.id,
          nom: 'Adhérent',
          prenom: '',
          poste: 'Membre',
          createdAt: m.createdAt || new Date().toISOString(),
          ...emptyProfile(),
        }
      })
    : []

  const messages = Array.isArray(state.messages)
    ? state.messages.filter((m) => m.memberId === mid)
    : []

  const loans = Array.isArray(state.loans)
    ? state.loans.filter((l) => l.memberId === mid)
    : []

  const aidFundBalances = {
    [mid]: Number(state.aidFundBalances?.[mid] ?? 0),
  }

  const aidEvents = Array.isArray(state.aidEvents)
    ? state.aidEvents.filter(
        (e) => e.beneficiaryId === mid || e.memberId === mid,
      )
    : []

  const settings = state.settings
    ? {
        ...state.settings,
        bureauAccessCode: '',
      }
    : state.settings

  return {
    ...state,
    members,
    messages,
    loans,
    aidFundBalances,
    aidEvents,
    settings,
  }
}
