# Ma Tontine — Documentation complète

Application de gestion de la tontine **Amis Solidaires**.  
Elle sert à tenir la réunion mensuelle : cotisations, pot, emprunts, fond d’aide, clôture de séance et bilan de fin d’année.

---

## 1. Vue d’ensemble

| Élément | Détail |
|--------|--------|
| Interface | React + TypeScript (Vite) |
| API / stockage | Express, fichier JSON persistant |
| Production | Docker Compose, port **3000** |
| Données | Volume Docker `tontine-data` → `/data/tontine.json` |

Tout l’état de l’association (membres, séances, emprunts, fond d’aide, bilans) est sauvegardé automatiquement côté serveur.

---

## 2. Concepts métier

### 2.1 Membres

Chaque membre a un profil (nom, coordonnées, famille, etc.) et un **poste statutaire** (Président, Trésorier, Membre…).  
Ce poste profil n’est pas forcément le même que le **bureau du jour** d’une séance.

### 2.2 Séance mensuelle

Une séance = une réunion (jour / mois / année) avec :

- le tableau des montants par membre ;
- les postulants au pot et leurs souhaits ;
- le bureau du jour ;
- le compte rendu ;
- l’état **ouverte** ou **clôturée**.

On change de réunion via le sélecteur de date. Si la date n’existe pas encore, une séance est créée.

### 2.3 Le pot (règle centrale)

> **Le pot = uniquement la somme de toutes les cotisations du mois.**

- La cotisation d’un membre **n’est pas** sa part du pot.
- On additionne d’abord toutes les cotisations → c’est le pot.
- Ensuite, les **postulants** indiquent un **souhait** (montant qu’ils veulent recevoir).
- Les souhaits sont des dons **prélevés sur le pot**, pas un montant en plus.
- Maximum **6 postulants** par séance.
- Si la somme des souhaits &lt; pot → le reste = **retour en caisse**.
- Si la somme des souhaits &gt; pot → erreur (trop attribué), bloquant pour la clôture.

### 2.4 Colonnes du tableau mensuel

| Colonne | Signification |
|---------|----------------|
| Postulant | Case à cocher pour être bénéficiaire du pot |
| Cotisation | Versement au pot collectif (forme le pot) |
| Repas | Participation repas |
| Projet | Cotisation projet |
| Souhait pot | Montant souhaité par le postulant (sur le pot) |
| Fond de caisse | Versement en caisse |
| Emprunt | Capital emprunté ce jour-là |
| Remboursement | Remboursement du **capital** |
| Remb. intérêt | Paiement des **intérêts** (séparé du capital) |

---

## 3. Parcours d’une réunion type

1. **Choisir la date** de la réunion.
2. **Désigner le bureau du jour** (président, trésorier, éventuellement censeur / commissaire).
3. **Saisir les cotisations** (et autres colonnes) dans le tableau.
4. **Cocher les postulants** et saisir chaque **souhait**.
5. Optionnel : parts égales via « Partager à parts égales » dans *Répartition du pot*.
6. Saisir les **emprunts** / **remboursements** dans le tableau (synchronisés avec le suivi des prêts).
7. Enregistrer deuil / naissance / recomplétion du fond d’aide si besoin.
8. Rédiger le **compte rendu**.
9. Vérifier le panneau **Contrôles & clôture**, puis **clôturer** la séance.

Une séance clôturée est en **lecture seule**. On peut la rouvrir depuis le même panneau.

---

## 4. Écrans et panneaux

### 4.1 En-tête

Affiche la date de séance, le nombre de membres, les emprunts actifs, l’état (ouverte / clôturée) et le statut de stockage.

### 4.2 Réunion du mois

Sélecteur de date + indicateurs : pot, dons postulants, fond de caisse, emprunts, remboursements, repas, projet, retour en caisse.

### 4.3 Contrôles & clôture (`IntegrityPanel`)

Contrôles automatiques avant clôture :

| Contrôle | Bloquant ? |
|----------|------------|
| Pot = somme des cotisations | Oui |
| Souhaits ≤ pot | Oui |
| Au moins une cotisation | Oui |
| Emprunts cohérents (capital) | Oui |
| Fond d’aide sans solde négatif | Oui |
| Président + trésorier désignés | Non (alerte) |
| Fond d’aide à recompléter | Non (alerte) |
| Postulants sans souhait | Non (alerte) |

Affiche aussi la **position de caisse** (fond de caisse, retour en caisse, capital dû, intérêts de période dus) et les **alertes métier** (retards d’emprunt, fonds à recompléter, etc.).

### 4.4 Infos mois dernier

Récap de la séance précédente : totaux, pot / dons / retour en caisse, bénéficiaires, bureau, emprunts créés, remboursements, événements d’aide, compte rendu.

### 4.5 Bureau du jour

Rôles pour **cette** réunion uniquement : président, trésorier, censeur, commissaire au compte.

### 4.6 Répartition du pot

Résumé pot / dons / retour en caisse (ou trop attribué), barre de jauge, ajout de postulants, saisie des souhaits, partage à parts égales, « Prendre le reste ».

### 4.7 Tableau des membres

Grille style tableur. Totaux en pied de tableau + ligne « Dons du pot » listant chaque postulant et son montant.

### 4.8 Emprunts

Liste des prêts (actifs / remboursés), échéances, capital restant, intérêts de période.  
Les montants du tableau (Emprunt / Remboursement / Remb. intérêt) mettent à jour automatiquement ces prêts.

### 4.9 Compte rendu

Texte libre de la séance (figé à la clôture).

### 4.10 Échéancier du pot

Après avoir reçu un pot, suit ce qu’il reste à cotiser jusqu’à la fin d’année (mensualités suggérées, écarts payé / prévu).

### 4.11 Fond d’aide

Soldes par membre, deuil, naissance, recomplétion, historique des événements.

### 4.12 Fin d’année

Bilan annuel : épargne versée, répartition des intérêts d’emprunts, totaux, marquage « versé », revue par membre.

### 4.13 Rapport PDF

Export d’un compte rendu de séance (totaux, pot, bureau, etc.).

---

## 5. Emprunts (détail)

| Paramètre | Valeur |
|-----------|--------|
| Taux | **5 %** du capital restant |
| Période | **2 mois** |
| Capital et intérêts | **Séparés** (deux colonnes / deux types de paiement) |

**Fonctionnement :**

1. Saisie d’un montant en **Emprunt** → création (ou mise à jour) d’un prêt actif.
2. **Remboursement** → réduit uniquement le capital.
3. **Remb. intérêt** → paie les intérêts de la période en cours.
4. Quand les intérêts de la période sont **soldés** et qu’il reste du capital → le prêt est **prolongé de 2 mois** et une nouvelle période d’intérêts (5 % du capital restant) s’ouvre.
5. Le prêt passe à **remboursé** quand capital et intérêts dus sont à zéro.

---

## 6. Fond d’aide, deuil, naissance

| Notion | Montant / règle |
|--------|------------------|
| Cible par membre | **200 €** |
| Deuil | **70 €** prélevés sur le fond d’aide de **chaque autre** membre → versés au bénéficiaire |
| Naissance | **10 €** versés **en cash** par chaque autre membre (hors fond d’aide) |
| Recomplétion | Versement pour remonter le solde jusqu’à 200 € |

Un deuil est refusé si un contributeur n’a pas assez sur son fond d’aide.

---

## 7. Retour en caisse

```
retour en caisse = pot − somme des souhaits
```

(uniquement si souhaits ≤ pot)

Ce montant apparaît :

- dans les stats de la séance ;
- dans *Répartition du pot* ;
- dans *Infos mois dernier* ;
- dans les alertes métier de la séance suivante.

---

## 8. Fin d’année

Pour une année donnée :

1. **Épargne versée** = somme des cotisations de chaque membre sur l’année.
2. **Pool d’intérêts** = intérêts d’emprunts collectés sur l’année.
3. Les intérêts sont répartis **au prorata** de l’épargne de chacun.
4. On peut marquer le bilan comme **versé**.
5. La revue annuelle agrège aussi pots reçus, fond d’aide, deuils, naissances, échéanciers, etc.

---

## 9. Clôture et réouverture

- **Clôturer** : possible seulement si aucun contrôle **bloquant** en erreur. La séance devient lecture seule (`closed`, `closedAt`, `closedByRole`).
- **Rouvrir** : remet la séance en édition.

---

## 10. Architecture technique

```
ma-tontine/
├── src/
│   ├── App.tsx                 # Composition des panneaux
│   ├── components/             # UI (tableaux, panels, modales)
│   ├── hooks/useTontine.ts     # État global + actions + sync API
│   ├── lib/
│   │   ├── beneficiaries.ts    # Pot, souhaits, retour en caisse
│   │   ├── finance.ts          # Emprunts, totaux, fin d’année
│   │   ├── aidFund.ts          # Fond d’aide, deuil, naissance
│   │   ├── integrity.ts        # Contrôles de clôture
│   │   ├── alerts.ts           # Alertes métier
│   │   ├── previousMonth.ts    # Récap mois précédent
│   │   ├── potSchedule.ts      # Échéancier après pot
│   │   ├── yearReview.ts       # Revue annuelle par membre
│   │   ├── sessionReport.ts    # Export PDF
│   │   ├── members.ts          # Noms, postes, membres fixes
│   │   └── storage.ts          # Chargement / sauvegarde
│   └── types.ts                # Modèle de données
├── server/                     # API Express + fichier JSON
├── docker-compose.yml
└── DOCUMENTATION.md            # Ce fichier
```

### Modèle de données principal (`AppState`)

- `members` — liste des membres  
- `sessions` — séances mensuelles  
- `loans` — emprunts  
- `yearSettlements` — bilans de fin d’année  
- `aidFundBalances` — soldes fond d’aide  
- `aidEvents` — deuils / naissances  
- `currentSessionId` — séance affichée  

---

## 11. Lancement

### Docker (recommandé)

```bash
docker compose up --build -d
```

Ouvrir [http://localhost:3000](http://localhost:3000).  
Arrêt : `docker compose down` (le volume de données est conservé).

### Développement local

```bash
npm install
npm run dev:server   # API + ./data/tontine.json (port 3000)
npm run dev          # Vite (port 5173, proxy /api → 3000)
```

---

## 12. Bonnes pratiques d’usage

1. Saisir **toutes les cotisations** avant de finaliser les souhaits.
2. Ne jamais confondre **cotisation** et **souhait pot**.
3. Séparer clairement **remboursement capital** et **remboursement intérêt**.
4. Vérifier le panneau de contrôles **avant** de clôturer.
5. Consulter *Infos mois dernier* pour le retour en caisse à rappeler.
6. Recompléter le fond d’aide après un deuil.
7. Ne pas supprimer un membre sans confirmer (lignes et emprunts associés sont retirés).

---

## 13. Constantes métier (référence)

| Constante | Valeur |
|-----------|--------|
| `MAX_POT_BENEFICIARIES` | 6 |
| `INTEREST_RATE` | 5 % |
| `LOAN_DURATION_MONTHS` | 2 |
| `FOND_AIDE_CIBLE` | 200 € |
| `FOND_AIDE_DEUIL` | 70 € |
| `NAISSANCE_DON` | 10 € |

Définies dans `src/types.ts`.
