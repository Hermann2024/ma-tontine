import {
  DEFAULT_ASSOCIATION_SETTINGS,
  DEFAULT_OCCASION_TYPES,
  MEMBER_POSTES,
  type AssociationSettings,
  type AppState,
  type OccasionTypeConfig,
} from '../types'

function clampNum(n: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, n))
}

function slugifyOccasionId(label: string, fallback: string): string {
  const base = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
  return base || fallback
}

/** Migre d'anciens champs plats (mariageDon…) vers le catalogue. */
function migrateLegacyOccasionAmounts(
  raw: Partial<AssociationSettings> | null | undefined,
  base: OccasionTypeConfig[],
): OccasionTypeConfig[] {
  const legacy: Record<string, number | undefined> = {
    mariage: Number((raw as { mariageDon?: number })?.mariageDon),
    anniversaire: Number((raw as { anniversaireDon?: number })?.anniversaireDon),
    voyage: Number((raw as { voyageDon?: number })?.voyageDon),
    evenement_special: Number(
      (raw as { evenementSpecialDon?: number })?.evenementSpecialDon,
    ),
    naissance: Number(raw?.naissanceDon),
    deces_parents: Number(raw?.fondAideDeuil),
    deces_conjoint: Number(raw?.fondAideDeuil),
    deces_grands_parents: Number(raw?.fondAideDeuil),
  }
  return base.map((item) => {
    const legacyAmt = legacy[item.id]
    if (Number.isFinite(legacyAmt) && (legacyAmt as number) >= 0) {
      return { ...item, amountPerMember: legacyAmt as number }
    }
    return item
  })
}

export function normalizeOccasionTypes(
  raw: unknown,
  legacySource?: Partial<AssociationSettings> | null,
): OccasionTypeConfig[] {
  const list = Array.isArray(raw) ? raw : null
  if (!list || list.length === 0) {
    return migrateLegacyOccasionAmounts(legacySource, DEFAULT_OCCASION_TYPES)
  }
  const seen = new Set<string>()
  const out: OccasionTypeConfig[] = []
  for (let i = 0; i < list.length; i++) {
    const row = list[i] as Partial<OccasionTypeConfig> | null
    if (!row || typeof row !== 'object') continue
    let id = String(row.id || '').trim()
    const label = String(row.label || '').trim() || `Événement ${i + 1}`
    if (!id) id = slugifyOccasionId(label, `event_${i + 1}`)
    if (seen.has(id)) id = `${id}_${i + 1}`
    seen.add(id)
    out.push({
      id,
      label,
      amountPerMember: Math.max(0, Number(row.amountPerMember) || 0),
      enabled: row.enabled !== false,
    })
  }
  return out.length > 0
    ? out
    : migrateLegacyOccasionAmounts(legacySource, DEFAULT_OCCASION_TYPES)
}

export function normalizeSettings(
  raw?: Partial<AssociationSettings> | null,
): AssociationSettings {
  const d = DEFAULT_ASSOCIATION_SETTINGS
  const rate = Number(raw?.loanInterestRate ?? d.loanInterestRate)
  const months = Math.round(Number(raw?.loanPeriodMonths ?? d.loanPeriodMonths))
  const sessions = Math.round(Number(raw?.sessionsPerYear ?? d.sessionsPerYear))
  const day = Math.round(Number(raw?.defaultSessionDay ?? d.defaultSessionDay))
  const occasionTypes = normalizeOccasionTypes(raw?.occasionTypes, raw)
  const naissanceFromCatalog = occasionTypes.find((o) => o.id === 'naissance')
  return {
    associationName:
      String(raw?.associationName || d.associationName).trim() || d.associationName,
    currency: String(raw?.currency || d.currency).trim() || d.currency,
    sessionsPerYear: clampNum(sessions, 1, 24, d.sessionsPerYear),
    defaultSessionDay: clampNum(day, 1, 28, d.defaultSessionDay),
    defaultRepas: Math.max(0, Number(raw?.defaultRepas ?? d.defaultRepas) || 0),
    loanInterestRate:
      Number.isFinite(rate) && rate >= 0 && rate <= 1 ? rate : d.loanInterestRate,
    loanPeriodMonths: clampNum(months, 1, 24, d.loanPeriodMonths),
    interestAccruesFrom:
      raw?.interestAccruesFrom === 'after_period' ? 'after_period' : 'from_borrow',
    allowInterestWithoutPrincipal: raw?.allowInterestWithoutPrincipal !== false,
    enableEmprunts: raw?.enableEmprunts !== false,
    enableEpargne: raw?.enableEpargne !== false,
    enableProjet: raw?.enableProjet !== false,
    projetAnnuel: Math.max(0, Number(raw?.projetAnnuel ?? d.projetAnnuel) || 0),
    enableFondAide: raw?.enableFondAide !== false,
    fondAideCible: Math.max(0, Number(raw?.fondAideCible ?? d.fondAideCible) || 0),
    fondAideDeuil: Math.max(0, Number(raw?.fondAideDeuil ?? d.fondAideDeuil) || 0),
    enableNaissance: raw?.enableNaissance !== false,
    naissanceDon: Math.max(
      0,
      Number(
        raw?.naissanceDon ??
          naissanceFromCatalog?.amountPerMember ??
          d.naissanceDon,
      ) || 0,
    ),
    occasionTypes,
    maxCotisationBeneficiaries: clampNum(
      Math.round(
        Number(
          raw?.maxCotisationBeneficiaries ??
            (raw as { maxPotBeneficiaries?: number })?.maxPotBeneficiaries ??
            d.maxCotisationBeneficiaries,
        ),
      ),
      1,
      50,
      d.maxCotisationBeneficiaries,
    ),
    enableEqualCotisationShare: raw?.enableEqualCotisationShare !== false,
    enableRepas: raw?.enableRepas !== false,
    enableFondDeCaisse: raw?.enableFondDeCaisse !== false,
    defaultFondDeCaisse: Math.max(
      0,
      Number(raw?.defaultFondDeCaisse ?? d.defaultFondDeCaisse) || 0,
    ),
    defaultEpargne: Math.max(
      0,
      Number(raw?.defaultEpargne ?? d.defaultEpargne) || 0,
    ),
    memberPostes: normalizeMemberPostes(raw?.memberPostes),
    loanMaxAmount: Math.max(0, Number(raw?.loanMaxAmount ?? d.loanMaxAmount) || 0),
    loanMaxOpenPerMember: Math.max(
      0,
      Math.round(
        Number(raw?.loanMaxOpenPerMember ?? d.loanMaxOpenPerMember) || 0,
      ),
    ),
    enableMonthlyReminders: raw?.enableMonthlyReminders !== false,
    reminderRunOnDay: clampNum(
      Math.round(Number(raw?.reminderRunOnDay ?? d.reminderRunOnDay) || 1),
      1,
      28,
      d.reminderRunOnDay,
    ),
    bureauAccessCode: normalizeBureauAccessCode(
      raw?.bureauAccessCode,
      d.bureauAccessCode,
    ),
  }
}

function normalizeBureauAccessCode(
  raw: unknown,
  fallback: string,
): string {
  const code = String(raw ?? '')
    .trim()
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 12)
  // Pendant la saisie on accepte 1–12 caractères ; vide → défaut
  if (!code) return fallback
  return code
}

export function normalizeMemberPostes(raw: unknown): string[] {
  const d = DEFAULT_ASSOCIATION_SETTINGS.memberPostes
  if (!Array.isArray(raw) || raw.length === 0) return [...d]
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of raw) {
    const label = String(item || '').trim()
    if (!label || seen.has(label)) continue
    seen.add(label)
    out.push(label)
  }
  return out.length > 0 ? out : [...MEMBER_POSTES]
}

export function settingsFromState(state: AppState | null | undefined): AssociationSettings {
  return normalizeSettings(state?.settings)
}

export function interestLabel(settings: AssociationSettings): string {
  const pct = (settings.loanInterestRate * 100).toLocaleString('fr-FR', {
    maximumFractionDigits: 2,
  })
  const n = settings.loanPeriodMonths
  return `${pct} % / ${n} mois`
}
