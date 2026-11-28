import { useState } from 'react'
import type { AssociationSettings, OccasionTypeConfig } from '../types'
import { interestLabel } from '../lib/settings'

type Props = {
  settings: AssociationSettings
  onChange: (patch: Partial<AssociationSettings>) => void
  readOnly?: boolean
  /** Appelé après un changement de code bureau réussi */
  onBureauCodeChanged?: () => void
}

function sanitizeCode(value: string): string {
  return value.replace(/[^A-Za-z0-9]/g, '').slice(0, 12)
}

function updateOccasion(
  list: OccasionTypeConfig[],
  id: string,
  patch: Partial<OccasionTypeConfig>,
): OccasionTypeConfig[] {
  return list.map((o) => (o.id === id ? { ...o, ...patch } : o))
}

export function SettingsPanel({
  settings,
  onChange,
  readOnly,
  onBureauCodeChanged,
}: Props) {
  const occasions = settings.occasionTypes
  const [newBureauCode, setNewBureauCode] = useState('')
  const [confirmBureauCode, setConfirmBureauCode] = useState('')
  const [bureauCodeError, setBureauCodeError] = useState<string | null>(null)
  const [bureauCodeOk, setBureauCodeOk] = useState<string | null>(null)

  function saveBureauCode() {
    const next = sanitizeCode(newBureauCode)
    const confirm = sanitizeCode(confirmBureauCode)
    setBureauCodeOk(null)
    if (next.length < 4) {
      setBureauCodeError('Le code doit faire au moins 4 caractères.')
      return
    }
    if (next !== confirm) {
      setBureauCodeError('Les deux saisies ne correspondent pas.')
      return
    }
    onChange({ bureauAccessCode: next })
    onBureauCodeChanged?.()
    setBureauCodeError(null)
    setBureauCodeOk('Code bureau enregistré.')
    setNewBureauCode('')
    setConfirmBureauCode('')
  }

  return (
    <section className="panel settings-panel">
      <h2>Paramètres de l&apos;association</h2>
      <p className="panel-lead">
        Tout est réglable ici : ce qui vaut pour une réunion n&apos;est pas
        figé pour une autre. Emprunts actuels :{' '}
        <strong>{interestLabel(settings)}</strong>
      </p>

      <h3 className="integrity-subtitle">Identité &amp; calendrier</h3>
      <div className="settings-grid">
        <label>
          Nom de l&apos;association
          <input
            disabled={readOnly}
            value={settings.associationName}
            onChange={(e) => onChange({ associationName: e.target.value })}
          />
        </label>
        <label>
          Devise (ISO)
          <input
            disabled={readOnly}
            value={settings.currency}
            onChange={(e) => onChange({ currency: e.target.value.toUpperCase() })}
          />
        </label>
        <label>
          Mois / année de tontine
          <input
            type="number"
            min={1}
            max={24}
            disabled={readOnly}
            value={settings.sessionsPerYear}
            onChange={(e) =>
              onChange({
                sessionsPerYear: Math.max(1, Math.round(Number(e.target.value) || 12)),
              })
            }
          />
        </label>
        <label>
          Jour de réunion par défaut
          <input
            type="number"
            min={1}
            max={28}
            disabled={readOnly}
            value={settings.defaultSessionDay}
            onChange={(e) =>
              onChange({
                defaultSessionDay: Math.max(1, Math.min(28, Math.round(Number(e.target.value) || 15))),
              })
            }
          />
        </label>
        <label>
          Repas suggéré (€)
          <input
            type="number"
            min={0}
            step="0.5"
            disabled={readOnly}
            value={settings.defaultRepas}
            onChange={(e) =>
              onChange({ defaultRepas: Math.max(0, Number(e.target.value) || 0) })
            }
          />
        </label>
      </div>

      <h3 className="integrity-subtitle">Code bureau</h3>
      <p className="panel-lead">
        Protège la vue « Bureau » et donne accès à <strong>tous</strong> les
        comptes membres. Chaque membre a aussi son propre code (fiche Membres).
        Code actuel :{' '}
        <strong>
          {'•'.repeat(Math.min(8, Math.max(4, settings.bureauAccessCode.length)))}
        </strong>{' '}
        ({settings.bureauAccessCode.length} caractères). Saisis le nouveau
        code deux fois puis clique sur <strong>Enregistrer</strong>.
      </p>
      <div className="settings-grid">
        <label>
          Nouveau code
          <input
            disabled={readOnly}
            type="password"
            autoComplete="new-password"
            maxLength={12}
            value={newBureauCode}
            onChange={(e) => {
              setNewBureauCode(sanitizeCode(e.target.value))
              setBureauCodeError(null)
              setBureauCodeOk(null)
            }}
            placeholder="4 à 12 caractères"
          />
        </label>
        <label>
          Confirmer le code
          <input
            disabled={readOnly}
            type="password"
            autoComplete="new-password"
            maxLength={12}
            value={confirmBureauCode}
            onChange={(e) => {
              setConfirmBureauCode(sanitizeCode(e.target.value))
              setBureauCodeError(null)
              setBureauCodeOk(null)
            }}
            placeholder="Retape le même code"
            onKeyDown={(e) => {
              if (e.key === 'Enter') saveBureauCode()
            }}
          />
        </label>
      </div>
      <div className="inline-actions" style={{ margin: '0.75rem 0 1.25rem' }}>
        <button
          type="button"
          className="btn btn-primary"
          disabled={
            readOnly ||
            newBureauCode.length < 4 ||
            confirmBureauCode.length < 4
          }
          onClick={saveBureauCode}
        >
          Enregistrer le code bureau
        </button>
      </div>
      {bureauCodeError && <p className="saas-error">{bureauCodeError}</p>}
      {bureauCodeOk && (
        <p className="previous-month-muted" style={{ color: '#0f5c54' }}>
          {bureauCodeOk}
        </p>
      )}

      <h3 className="integrity-subtitle">Emprunts &amp; intérêts</h3>
      <div className="settings-grid">
        <label className="settings-check">
          <input
            type="checkbox"
            disabled={readOnly}
            checked={settings.enableEmprunts}
            onChange={(e) => onChange({ enableEmprunts: e.target.checked })}
          />
          Activer les emprunts
        </label>
        <label>
          Taux d&apos;intérêt par période (%)
          <input
            type="number"
            step="0.1"
            min={0}
            max={100}
            disabled={readOnly || !settings.enableEmprunts}
            value={Number((settings.loanInterestRate * 100).toFixed(4))}
            onChange={(e) =>
              onChange({
                loanInterestRate: Math.max(0, Number(e.target.value) || 0) / 100,
              })
            }
          />
        </label>
        <label>
          Durée d&apos;une période (mois)
          <input
            type="number"
            min={1}
            max={24}
            disabled={readOnly || !settings.enableEmprunts}
            value={settings.loanPeriodMonths}
            onChange={(e) =>
              onChange({
                loanPeriodMonths: Math.max(1, Math.round(Number(e.target.value) || 1)),
              })
            }
          />
        </label>
        <label>
          Début des intérêts
          <select
            disabled={readOnly || !settings.enableEmprunts}
            value={settings.interestAccruesFrom}
            onChange={(e) =>
              onChange({
                interestAccruesFrom:
                  e.target.value as AssociationSettings['interestAccruesFrom'],
              })
            }
          >
            <option value="from_borrow">Dès le mois d&apos;emprunt</option>
            <option value="after_period">
              Après la 1ʳᵉ période (emprunt + N mois)
            </option>
          </select>
        </label>
        <label className="settings-check">
          <input
            type="checkbox"
            disabled={readOnly || !settings.enableEmprunts}
            checked={settings.allowInterestWithoutPrincipal}
            onChange={(e) =>
              onChange({ allowInterestWithoutPrincipal: e.target.checked })
            }
          />
          Autoriser le paiement des intérêts sans solder tout le capital
        </label>
        <label>
          Plafond emprunt (€, 0 = illimité)
          <input
            type="number"
            min={0}
            disabled={readOnly || !settings.enableEmprunts}
            value={settings.loanMaxAmount}
            onChange={(e) =>
              onChange({
                loanMaxAmount: Math.max(0, Number(e.target.value) || 0),
              })
            }
          />
        </label>
        <label>
          Emprunts ouverts max / membre (0 = illimité)
          <input
            type="number"
            min={0}
            disabled={readOnly || !settings.enableEmprunts}
            value={settings.loanMaxOpenPerMember}
            onChange={(e) =>
              onChange({
                loanMaxOpenPerMember: Math.max(
                  0,
                  Math.round(Number(e.target.value) || 0),
                ),
              })
            }
          />
        </label>
      </div>

      <h3 className="integrity-subtitle">Cotisation collective</h3>
      <div className="settings-grid">
        <label>
          Max. postulants par séance
          <input
            type="number"
            min={1}
            max={50}
            disabled={readOnly}
            value={settings.maxCotisationBeneficiaries}
            onChange={(e) =>
              onChange({
                maxCotisationBeneficiaries: Math.max(
                  1,
                  Math.min(50, Math.round(Number(e.target.value) || 6)),
                ),
              })
            }
          />
        </label>
        <label className="settings-check">
          <input
            type="checkbox"
            disabled={readOnly}
            checked={settings.enableEqualCotisationShare}
            onChange={(e) =>
              onChange({ enableEqualCotisationShare: e.target.checked })
            }
          />
          Bouton « partage égal » entre postulants
        </label>
        <label className="settings-check">
          <input
            type="checkbox"
            disabled={readOnly}
            checked={settings.enableMonthlyReminders}
            onChange={(e) =>
              onChange({ enableMonthlyReminders: e.target.checked })
            }
          />
          Rappels mensuels automatiques (messages internes)
        </label>
        <label>
          Jour d&apos;envoi (début de mois)
          <input
            type="number"
            min={1}
            max={28}
            disabled={readOnly || !settings.enableMonthlyReminders}
            value={settings.reminderRunOnDay}
            onChange={(e) =>
              onChange({
                reminderRunOnDay: Math.max(
                  1,
                  Math.min(28, Math.round(Number(e.target.value) || 1)),
                ),
              })
            }
          />
        </label>
      </div>

      <h3 className="integrity-subtitle">Colonnes du tableau</h3>
      <div className="settings-grid">
        <label className="settings-check">
          <input
            type="checkbox"
            disabled={readOnly}
            checked={settings.enableRepas}
            onChange={(e) => onChange({ enableRepas: e.target.checked })}
          />
          Colonne repas
        </label>
        <label className="settings-check">
          <input
            type="checkbox"
            disabled={readOnly}
            checked={settings.enableFondDeCaisse}
            onChange={(e) => onChange({ enableFondDeCaisse: e.target.checked })}
          />
          Colonne fond de caisse
        </label>
        <label>
          Fond de caisse suggéré (€)
          <input
            type="number"
            min={0}
            disabled={readOnly || !settings.enableFondDeCaisse}
            value={settings.defaultFondDeCaisse}
            onChange={(e) =>
              onChange({
                defaultFondDeCaisse: Math.max(0, Number(e.target.value) || 0),
              })
            }
          />
        </label>
        <label>
          Épargne suggérée (€)
          <input
            type="number"
            min={0}
            disabled={readOnly || !settings.enableEpargne}
            value={settings.defaultEpargne}
            onChange={(e) =>
              onChange({
                defaultEpargne: Math.max(0, Number(e.target.value) || 0),
              })
            }
          />
        </label>
      </div>

      <h3 className="integrity-subtitle">Postes des membres</h3>
      <p className="panel-lead">
        Liste proposée dans la fiche membre. Chaque association peut l&apos;adapter.
      </p>
      <div className="table-wrap cell-grid" style={{ marginBottom: '1rem' }}>
        <table className="grid-table" style={{ minWidth: 420 }}>
          <thead>
            <tr>
              <th>Poste</th>
              {!readOnly && <th />}
            </tr>
          </thead>
          <tbody>
            {settings.memberPostes.map((poste, idx) => (
              <tr key={`${poste}-${idx}`}>
                <td>
                  <input
                    disabled={readOnly}
                    value={poste}
                    onChange={(e) => {
                      const next = [...settings.memberPostes]
                      next[idx] = e.target.value
                      onChange({ memberPostes: next })
                    }}
                  />
                </td>
                {!readOnly && (
                  <td>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      disabled={settings.memberPostes.length <= 1}
                      onClick={() =>
                        onChange({
                          memberPostes: settings.memberPostes.filter(
                            (_, i) => i !== idx,
                          ),
                        })
                      }
                    >
                      Retirer
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!readOnly && (
        <button
          type="button"
          className="btn btn-primary"
          style={{ marginBottom: '1.2rem' }}
          onClick={() =>
            onChange({
              memberPostes: [...settings.memberPostes, 'Nouveau poste'],
            })
          }
        >
          + Ajouter un poste
        </button>
      )}

      <h3 className="integrity-subtitle">Épargne &amp; projet</h3>
      <div className="settings-grid">
        <label className="settings-check">
          <input
            type="checkbox"
            disabled={readOnly}
            checked={settings.enableEpargne}
            onChange={(e) => onChange({ enableEpargne: e.target.checked })}
          />
          Activer l&apos;épargne (intérêts aux épargnants)
        </label>
        <label className="settings-check">
          <input
            type="checkbox"
            disabled={readOnly}
            checked={settings.enableProjet}
            onChange={(e) => onChange({ enableProjet: e.target.checked })}
          />
          Activer le projet annuel
        </label>
        <label>
          Cible projet annuelle (€ / membre)
          <input
            type="number"
            min={0}
            disabled={readOnly || !settings.enableProjet}
            value={settings.projetAnnuel}
            onChange={(e) =>
              onChange({ projetAnnuel: Math.max(0, Number(e.target.value) || 0) })
            }
          />
        </label>
      </div>

      <h3 className="integrity-subtitle">Solidarité</h3>
      <div className="settings-grid">
        <label className="settings-check">
          <input
            type="checkbox"
            disabled={readOnly}
            checked={settings.enableFondAide}
            onChange={(e) => onChange({ enableFondAide: e.target.checked })}
          />
          Activer le fond d&apos;aide
        </label>
        <label>
          Cible fond d&apos;aide (€)
          <input
            type="number"
            min={0}
            disabled={readOnly || !settings.enableFondAide}
            value={settings.fondAideCible}
            onChange={(e) =>
              onChange({ fondAideCible: Math.max(0, Number(e.target.value) || 0) })
            }
          />
        </label>
        <label>
          Prélèvement deuil (€ / membre)
          <input
            type="number"
            min={0}
            disabled={readOnly || !settings.enableFondAide}
            value={settings.fondAideDeuil}
            onChange={(e) =>
              onChange({ fondAideDeuil: Math.max(0, Number(e.target.value) || 0) })
            }
          />
        </label>
        <label className="settings-check">
          <input
            type="checkbox"
            disabled={readOnly}
            checked={settings.enableNaissance}
            onChange={(e) => onChange({ enableNaissance: e.target.checked })}
          />
          Activer les naissances (saisie Solidarité)
        </label>
        <label>
          Don naissance (€ / membre)
          <input
            type="number"
            min={0}
            disabled={readOnly || !settings.enableNaissance}
            value={settings.naissanceDon}
            onChange={(e) => {
              const naissanceDon = Math.max(0, Number(e.target.value) || 0)
              onChange({
                naissanceDon,
                occasionTypes: updateOccasion(occasions, 'naissance', {
                  amountPerMember: naissanceDon,
                }),
              })
            }}
          />
        </label>
      </div>

      <h3 className="integrity-subtitle">Événements paramétrables</h3>
      <p className="panel-lead">
        Chaque association définit ses événements et montants (décès, mariage,
        voyage…). Activez, renommez ou ajustez librement.
      </p>
      <div className="table-wrap cell-grid" style={{ marginBottom: '1rem' }}>
        <table className="grid-table" style={{ minWidth: 560 }}>
          <thead>
            <tr>
              <th>Actif</th>
              <th>Événement</th>
              <th>€ / membre</th>
              {!readOnly && <th />}
            </tr>
          </thead>
          <tbody>
            {occasions.map((o) => (
              <tr key={o.id}>
                <td>
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    checked={o.enabled}
                    onChange={(e) =>
                      onChange({
                        occasionTypes: updateOccasion(occasions, o.id, {
                          enabled: e.target.checked,
                        }),
                      })
                    }
                  />
                </td>
                <td>
                  <input
                    disabled={readOnly}
                    value={o.label}
                    onChange={(e) =>
                      onChange({
                        occasionTypes: updateOccasion(occasions, o.id, {
                          label: e.target.value,
                        }),
                      })
                    }
                  />
                </td>
                <td>
                  <input
                    type="number"
                    min={0}
                    disabled={readOnly || !o.enabled}
                    value={o.amountPerMember}
                    onChange={(e) => {
                      const amountPerMember = Math.max(
                        0,
                        Number(e.target.value) || 0,
                      )
                      const patch: Partial<AssociationSettings> = {
                        occasionTypes: updateOccasion(occasions, o.id, {
                          amountPerMember,
                        }),
                      }
                      if (o.id === 'naissance') {
                        patch.naissanceDon = amountPerMember
                      }
                      onChange(patch)
                    }}
                  />
                </td>
                {!readOnly && (
                  <td>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() =>
                        onChange({
                          occasionTypes: occasions.filter((x) => x.id !== o.id),
                        })
                      }
                    >
                      Retirer
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!readOnly && (
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            const n = occasions.length + 1
            const id = `custom_${Date.now().toString(36)}`
            onChange({
              occasionTypes: [
                ...occasions,
                {
                  id,
                  label: `Nouvel événement ${n}`,
                  amountPerMember: 10,
                  enabled: true,
                },
              ],
            })
          }}
        >
          + Ajouter un événement
        </button>
      )}
    </section>
  )
}
