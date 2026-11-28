import fs from 'node:fs'
import path from 'node:path'

const DEFAULT_SETTINGS = {
  associationName: 'Amis Solidaires',
  currency: 'EUR',
  sessionsPerYear: 12,
  defaultSessionDay: 15,
  defaultRepas: 10,
  loanInterestRate: 0.05,
  loanPeriodMonths: 2,
  interestAccruesFrom: 'after_period',
  allowInterestWithoutPrincipal: true,
  enableEmprunts: true,
  enableEpargne: true,
  enableProjet: true,
  projetAnnuel: 60,
  enableFondAide: true,
  fondAideCible: 200,
  fondAideDeuil: 70,
  enableNaissance: true,
  naissanceDon: 10,
  occasionTypes: [
    { id: 'deces_parents', label: 'Décès parents', amountPerMember: 70, enabled: true },
    { id: 'deces_conjoint', label: 'Décès conjoint', amountPerMember: 70, enabled: true },
    {
      id: 'deces_grands_parents',
      label: 'Décès grands-parents',
      amountPerMember: 70,
      enabled: true,
    },
    { id: 'naissance', label: 'Naissance', amountPerMember: 10, enabled: true },
    { id: 'mariage', label: 'Mariage', amountPerMember: 10, enabled: true },
    { id: 'anniversaire', label: 'Anniversaire', amountPerMember: 10, enabled: true },
    { id: 'voyage', label: 'Voyage', amountPerMember: 10, enabled: true },
    {
      id: 'evenement_special',
      label: 'Événement spécial',
      amountPerMember: 10,
      enabled: true,
    },
  ],
  maxCotisationBeneficiaries: 6,
  enableEqualCotisationShare: true,
  enableRepas: true,
  enableFondDeCaisse: true,
  defaultFondDeCaisse: 0,
  defaultEpargne: 0,
  memberPostes: [
    'Président',
    'Vice-président',
    'Trésorier',
    'Commissaire au compte',
    'Censeur',
    'Membre',
  ],
  loanMaxAmount: 0,
  loanMaxOpenPerMember: 0,
  enableMonthlyReminders: true,
  reminderRunOnDay: 1,
  bureauAccessCode: '1234',
}

export function createTenancy(dataDir) {
  const tenantsRoot = path.join(dataDir, 'tenants')
  fs.mkdirSync(tenantsRoot, { recursive: true })

  function tenantDir(slug) {
    return path.join(tenantsRoot, slug)
  }

  function stateFile(slug) {
    return path.join(tenantDir(slug), 'tontine.json')
  }

  function lastGoodFile(slug) {
    return path.join(tenantDir(slug), 'tontine-last-good.json')
  }

  function backupDir(slug) {
    return path.join(tenantDir(slug), 'backups')
  }

  function ensureTenantDirs(slug) {
    fs.mkdirSync(tenantDir(slug), { recursive: true })
    fs.mkdirSync(backupDir(slug), { recursive: true })
  }

  function readJson(file) {
    try {
      if (!fs.existsSync(file)) return null
      return JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch (err) {
      console.error('Lecture impossible:', file, err)
      return null
    }
  }

  function writeJson(file, data) {
    const tmp = `${file}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
    fs.renameSync(tmp, file)
  }

  function withSettings(state, associationName) {
    if (!state || typeof state !== 'object') return state
    const settings = {
      ...DEFAULT_SETTINGS,
      ...(state.settings || {}),
      associationName:
        state.settings?.associationName ||
        associationName ||
        DEFAULT_SETTINGS.associationName,
    }
    return { ...state, settings }
  }

  function readState(slug) {
    ensureTenantDirs(slug)
    return readJson(stateFile(slug))
  }

  function writeState(slug, state) {
    ensureTenantDirs(slug)
    writeJson(stateFile(slug), state)
  }

  function updateLastGood(slug, state, stateWeight) {
    const nextW = stateWeight(state)
    if (nextW.weight < 100) return
    const prev = readJson(lastGoodFile(slug))
    const prevW = stateWeight(prev)
    if (prev && prevW.weight > 0 && nextW.weight < prevW.weight * 0.9) {
      console.warn('last-good conservé (état plus léger)', { slug, prevW, nextW })
      return
    }
    writeJson(lastGoodFile(slug), state)
  }

  function migrateLegacyIfNeeded(registry) {
    const legacy = path.join(dataDir, 'tontine.json')
    const slug = 'amis-solidaires'
    const dest = stateFile(slug)
    if (fs.existsSync(dest)) return { migrated: false, slug }

    if (!fs.existsSync(legacy)) {
      ensureTenantDirs(slug)
      return { migrated: false, slug, empty: true }
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const migDir = path.join(dataDir, 'migrations', `pre-saas-${stamp}`)
    fs.mkdirSync(migDir, { recursive: true })
    for (const name of [
      'tontine.json',
      'tontine-last-good.json',
      'cloud-backup-status.json',
    ]) {
      const src = path.join(dataDir, name)
      if (fs.existsSync(src)) fs.copyFileSync(src, path.join(migDir, name))
    }

    ensureTenantDirs(slug)
    const raw = readJson(legacy)
    const state = withSettings(raw, 'Amis Solidaires')
    writeState(slug, state)
    writeJson(lastGoodFile(slug), state)

    // legacy backups → tenant backups (copy, keep originals)
    const legacyBackups = path.join(dataDir, 'backups')
    if (fs.existsSync(legacyBackups)) {
      for (const name of fs.readdirSync(legacyBackups)) {
        if (!name.endsWith('.json')) continue
        fs.copyFileSync(
          path.join(legacyBackups, name),
          path.join(backupDir(slug), name),
        )
      }
    }

    return { migrated: true, slug, migrationDir: migDir }
  }

  return {
    DEFAULT_SETTINGS,
    tenantsRoot,
    tenantDir,
    stateFile,
    lastGoodFile,
    backupDir,
    ensureTenantDirs,
    readState,
    writeState,
    updateLastGood,
    withSettings,
    migrateLegacyIfNeeded,
    readJson,
  }
}
