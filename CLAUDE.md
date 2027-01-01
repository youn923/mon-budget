# Mon budget

Application de budget mensuel d'un étudiant, utilisée surtout sur iPhone (icône sur l'écran d'accueil) et aussi sur PC. En ligne : https://youn923.github.io/mon-budget/. **Tout ce qui arrive sur `main` est publié tout seul** par GitHub Pages en une minute environ.

## Façon de travailler
- Réponds en français, simplement et brièvement.
- Concerte-toi avec l'utilisateur avant de modifier : propose, laisse-le réunir ses remarques, attends son accord.
- Seulement le strict nécessaire. Pas de fonction qui servirait rarement.
- Avant de publier : `npm install && npx playwright install chromium`, puis `npm test`. Tout doit passer. Ajoute un test pour chaque nouvelle règle.
- Regarde le rendu à 390 px et à 1366 px de large.

## Interdits
- **Ce dépôt est public.** Jamais de vrais montants, noms de proches, sauvegardes, codes d'accès ou mots de passe, ni dans le code, ni dans les tests, ni dans les messages de commit. Les tests utilisent `tests/faux-comptes.json`.
- Ne lis, ne modifie et ne supprime rien dans le dépôt privé des données.
- Ne change pas les clés `budget-donnees`, `budget-synchro`, `budget-copie`, `budget-file` du stockage local, ni le format des fiches, sans migration testée : les vrais comptes sont dans les appareils.
- Ne demande jamais à l'utilisateur son code GitHub ou son mot de passe.

## Fichiers
Pas de framework ni d'étape de construction : on modifie directement les fichiers.
- `index.html` : styles, écrans et règles de calcul.
- `stockage.js` : enregistrement dans l'appareil (localStorage), sauvegarde, fusion entre appareils. Chaque fiche a une heure de modification, la plus récente gagne.
- `synchro.js` : synchronisation facultative. Un fichier `comptes.json`, chiffré dans l'appareil (PBKDF2 + AES-GCM), envoyé dans un dépôt GitHub privé.
- `sw.js` : fonctionnement sans internet. **Augmente le numéro de `C` (`budget-v5`, `budget-v6`…) à chaque publication**, et ajoute tout nouveau fichier à la liste `F`.
- `jspdf.umd.min.js`, `inter.woff2` : bibliothèque PDF et police, en local. Rien ne se charge depuis un autre site (voir la règle CSP en haut de `index.html`).

## Données
Montants en centimes entiers. Fiches `tx/<id>` : `d` date, `a` montant, `l` libellé, `at` heure de saisie, `c` catégorie, `p` personne, `rec` et `for` pour ce qui revient chaque mois. Types `t` :

| `t` | Sens | Compte en |
|---|---|---|
| `out` | dépense | dépense |
| `in` | revenu | revenu |
| `lend` | je prête | dépense |
| `back` | on me rend | revenu |
| `borrow` | on me prête | revenu |
| `repay` | je rembourse | dépense |
| `ref` | remboursement d'un magasin, sans nom | revenu |
| `set` | fixe une dette (`side` : `me` on me doit, `moi` je dois) | rien |
| `skip` | « pas ce mois-ci » | rien |

`hist/AAAA-MM` : totaux seuls d'anciens mois. `settings/main` : objectif, catégories, plafonds, récurrents. `pdf/AAAA-MM` : PDF déjà enregistré.

## Règles décidées avec l'utilisateur
- Chaque mois est indépendant : tout repart à zéro le 1er, épargne comprise. Les dettes, elles, continuent.
- Tout argent qui sort est une dépense et tout argent qui rentre est un revenu, prêts compris. L'épargne sans prêts ni remboursements s'affiche en petit à côté.
- Un remboursement est sa propre catégorie, jamais rattaché à une catégorie de dépense.
- Plafonds par catégorie : vert, orange à partir de 80 %, rouge au-delà. Seulement visuel, rien n'est bloqué. Pas de plafond global ni de « reste par jour ».
- Le loyer est un montant fixe : « Payé le… » ou « Pas encore payé », sans couleur de plafond.
- Loyer, bourse, APL et abonnement ne sont comptés qu'après confirmation en deux touches, avec la vraie date. Jamais automatiquement.
- Aucune catégorie cochée d'avance dans « Ajouter ».
- La ligne du haut ne dit « enregistré » que lorsque c'est vrai. Sans synchronisation, elle dit « sur cet appareil seulement » avec la date de la dernière copie, en orange si elle a plus de 30 jours ou n'existe pas.
- Dans Comparer, le mois où il a mis le plus de côté compte aussi les prêts et les remboursements, magasin compris : prêter l'oblige à se restreindre, être remboursé lui redonne du pouvoir d'achat. Ne pas proposer de les retirer.

## Style
Sombre et sobre : fond `#111110`, blocs `#1c1c1a`, accent orange `#f0713a`, police Inter, un bloc bien séparé par sujet. Épargne en vert si positive, en rouge si négative. Cinq onglets : Tableau, Mouvements, Ajouter, Historique, Paramètres ; en bas sur téléphone, à gauche à partir de 1000 px. Boutons d'au moins 44 px, champs de saisie à 16 px minimum (sinon l'iPhone zoome).
