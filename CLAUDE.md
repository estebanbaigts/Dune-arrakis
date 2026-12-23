# Travail à deux comptes Claude

Deux comptes Claude travaillent sur ce projet en même temps : un « compte Blender » et un « compte code ». Si la personne ne t'a pas dit lequel tu es, demande-le avant de modifier quoi que ce soit.

## Qui touche à quoi

| | Compte Blender | Compte code |
|---|---|---|
| Branche `blender` | tout : scènes, scripts, textures, sa documentation | lecture seule |
| `main`, `public/assets/` | les exports de Blender | lecture seule |
| `main`, tout le reste | lecture seule | `src/`, `tests/`, `production/web/`, `docs/`, réglages |

- Après un export, le compte Blender met à jour `docs/ETAT_3D.md` (ce fichier est à lui).
- Après un export, le compte Blender peut lancer les scripts de `production/web/` et envoyer ce qu'ils produisent (dont `packs.json`). Il ne modifie pas ces scripts.
- Les fichiers `.blend`, `.glb` et les textures ne se fusionnent pas : seul le compte Blender les modifie.
- Si un export change de format (noms, structure, unités), le compte Blender le décrit dans le message de commit. Les nouveaux fichiers n'arrivent sur `main` qu'avec le code qui sait les lire, sinon le site casse.
- Besoin d'un changement dans le domaine de l'autre : le dire à la personne, qui transmet.

## Avant d'envoyer

- Récupérer le travail de l'autre (`git fetch`), au début d'une tâche et avant de pousser. Ne jamais forcer un envoi.
- `main` est mis en ligne automatiquement (GitHub Pages) : n'y envoyer que du travail vérifié, au minimum `npm run build`.

## Reprise du code : commencer ici (23 décembre 2026)

Le compte Blender a codé le vol jusqu'ici, puis le propriétaire a demandé d'arrêter et de passer le code au compte code. Tout est sur `main`. Retirer chaque point de cette section une fois qu'il est fait et validé.

### Ce qui vient d'arriver sur `main`

L'ornithoptère a deux façons de voler (résumé dans `docs/ARCHITECTURE.md`, « The open desert ») :

- **Sur les ailes** : démarrage, décollage, vol, atterrissage. Réacteurs éteints et muets.
- **Plané** : Maj (ou le bouton à double flèche, ou un plongeon) bloque les ailes, ouvertes sur les côtés ; les réacteurs s'allument alors **tout seuls**. Maj, trop peu de vitesse ou une descente près du sable : retour aux ailes.

| Fichier | Rôle |
|---|---|
| `src/experience/craft/Power.ts` (nouveau) | passage ailes / réacteurs, seconde par seconde ; flammes |
| `src/experience/play/Flight.ts` | `choose()` décide du mode, `flap()` vole sur les ailes, `glide()` plane, `fly()` applique et pose |
| `src/experience/play/Controls.ts`, `Journey.ts` | touches et boutons (`Wish`), caméra, `Report` lu par l'interface et le son |
| `src/audio/Voice.ts` | sons ; nouveaux : `lock`, `free`, `ignite` |
| `src/interface/Cockpit.tsx`, `src/content/words.ts` | phrases et boutons, français et anglais |
| `src/experience/shaders/craft.glsl.ts`, `core/Post.ts` | flammes plus longues, leur lumière sur la coque, air qui tremble derrière |

Tests passés sur cette version : jeu (ordinateur, téléphone, mouvement réduit), arrivée, chargement, rythme. Jamais mesuré : la vitesse sur une vraie carte graphique, Safari, Firefox.

### À corriger d'abord : les retours du propriétaire sur ce vol

Le vol n'est **pas validé**. Dans cet ordre :

1. **La qualité de l'image a nettement baissé** selon lui (« médiocre »), alors qu'elle était très bien avant. **Cause pas trouvée.**
   - Référence qu'il aimait : le commit `dcbe5c2`.
   - Mesuré sans carte graphique, 640 × 360, définition fixe : images presque identiques avant et après (netteté 1 à 2 % plus basse), même nombre de triangles à pied. Le dessin coûte 3 à 6 % de plus, mais l'ancienne version passait toujours en premier : écart à confirmer.
   - Piste, pas prouvée : `core/Pace.ts` baisse la définition quand la machine ne suit pas ; un petit surcoût pourrait suffire. Lire l'échelle et les images par seconde sur sa machine avec `?stats`, avant et après, et lui demander sur quel appareil et à quel moment il le voit.
   - Suspects : `firelight()` dans `hullFragment` et `exhaust()` dans `Post.ts` ; dans `Temporal.ts`, `uStirs` suit maintenant `craft.moved` et non plus `craft.stirred`.
2. **Plané sans moteur, réacteurs à la demande.** Maj bloque les ailes, réacteurs éteints : le vaisseau plane et tombe. Espace allume les réacteurs, un nouvel appui les éteint. Maj change de mode. Aujourd'hui `Power.jets` veut dire à la fois « ailes bloquées » et « réacteurs allumés » : il faut séparer les deux, dans `Flight`, `Journey.report`, `Voice`, `Cockpit` et le test. En plané, Espace sert déjà à monter (`PATH.keys`) : ce rôle doit disparaître. Prévoir le bouton du téléphone.
3. **Atterrir vite, n'importe où.** Il appuie sur C et se pose là où il est, sans message ni recherche d'un endroit plat. Ce qui freine aujourd'hui, dans `Flight.ts` : `SPEED.down` (11 m/s), la descente ralentie près du sol dans `flap()`, `seek()` qui l'emmène vers du plat, l'attente à 7 m tant qu'il n'y est pas (`aside`), et le refus au-delà de 19° (`FLAT`, message `steep`). `stance.ts` sait déjà coucher l'appareil sur une pente. Garder un contact doux (0,9 m/s aujourd'hui) : la coque ne doit jamais trembler.

### Ensuite, une chose à la fois

1. Pattes avec une physique : chaque pied trouve son sol, la coque suit la pente. Le côté droit a déjà sa propre ligne d'os (`RIGHT` dans `Craft.ts`).
2. Vue libre (regarder autour sans tourner le vaisseau), vaisseau qu'on peut rappeler, dunes qu'on remonte à pied.
3. Dunes moins régulières, grandes et petites (compte Blender, puis intégration).
4. Immense rond de dunes avec une plaine plate pleine d'épice au milieu, pour le ver et la moissonneuse (compte Blender, puis intégration).
5. Système de bruit (pas, vaisseau) qui attire le ver, puis le ver lui-même, qu'on pourra chevaucher. « Le percé » : sans doute sa percée hors du sable, à confirmer avec lui.

### Ce que le propriétaire a demandé, toujours valable

- Une tâche à la fois, terminée et testée. Puis lui dire « teste » et attendre son OK avant la suivante.
- Lui dire ce qui est fait et attendre sa validation avant chaque commit et chaque push. Un accord ne vaut que pour le travail décrit juste avant.
- Commits à son nom (`estebanbaigts`, même adresse noreply que ses commits dans `git log`), sans mention de Claude. Pas de réécriture d'historique, pas de force push.
- Lui parler en français, simplement, avec des images ou des films dès que possible.
- La qualité de Blender dans le site, et 40 à 60 images par seconde.
- Son toujours actif, sans bouton pour le couper ; il démarre au choix de la langue, jamais avant. Pas de barre de progression sous les km/h.
- Rien de copié des films : ni musique, ni logos, ni plans, ni assets.
- Ne jamais présenter un rendu logiciel comme une mesure sur une vraie carte graphique.

### Vérifier

`npm run build`, puis `npx vite preview --port 4173`, puis `npm run test:play`, `test:arrival`, `test:loading`, `test:pace` (détails dans `docs/ARCHITECTURE.md`, « Tests »). Trois navigateurs au plus en même temps sans carte graphique. Si un fichier de `public/assets/` apparaît, disparaît ou change de nom : `npm run assets:packs`.

## Pour comprendre le projet

- `docs/ETAT_3D.md` sur `main` : à lire en premier, où en est chaque modèle 3D.
- `README.md` et `docs/ARCHITECTURE.md` sur `main` : le site.
- `docs/BLENDER_PIPELINE.md` sur `blender` : la fabrication du désert.
