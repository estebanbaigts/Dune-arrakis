# Où en sont les modèles 3D

Tenu par le compte Blender. Dernière mise à jour : 25 décembre 2026, épice, Fremen et Sietch compris.

| Modèle | Fichier Blender (branche `blender`, `production/blender/scenes/`) | Sur le site (`public/assets/`) | État |
|---|---|---|---|
| Dunes | `arrakis_environment.blend` | `models/erg/erg_horizon.glb`, `light/ground*`, `textures/` | validé le 23 décembre : dunes refaites à partir de vrais déserts, arène et épice |
| Pierres du titre et blocs tombés | `arrakis_letters.blend` | `models/letters/` | en place ; avis du propriétaire attendu |
| Ornithoptère | `ornithopter.blend` | `models/ornithopter/` | en place : on peut y monter et voler ; la suite du vol est dans `CLAUDE.md`, « Reprise du code » |
| Épice | `spice.blend` | rien pour l'instant ; ses fichiers légers attendent sur la branche `blender`, dans `production/blender/exports/spice/` | validée dans Blender le 22 décembre, version légère faite le 24 ; à poser dans le site (voir plus bas) |
| Ver des sables | `sandworm.blend` | `models/sandworm/` | en place : il sort du sable et on le chevauche |
| Moissonneuse d'épice | `harvester.blend` | rien pour l'instant ; ses fichiers légers attendent sur la branche `blender`, dans `production/blender/exports/harvester/` | modèle, mouvements, panache et film finis le 24 décembre ; à poser dans le site (voir plus bas) |
| Fremen | faits par `build_fremen.py` | `models/fremen/` | en place dans le jeu à plusieurs |
| Sietch | fait par `build_sietch.py` | rien pour l'instant ; ses fichiers légers attendent sur la branche `blender`, dans `production/blender/exports/sietch/` | forme et images validées le 25 décembre, version légère faite le même jour ; à poser dans le site (voir plus bas) |
| Atlas, scène finale | aucun | rien | scènes annoncées dans `src/content/scenes.ts`, en construction |

## Le nouveau désert, pour le code

Repère du site : x vers l'est, y vers le haut, z = −y de Blender.

- **Dunes** : ce sont de vraies dunes, mesurées sur place. Près du visiteur, les Great Sand Dunes (Colorado) ; jusqu'à l'horizon, le désert de Liwa (Rub al-Khali). Le relief autour des pierres du titre et de l'ornithoptère n'a pas bougé.
- **Crédits à afficher sur le site** (obligatoire pour Liwa) : le texte exact est dans `public/assets/light/ground.json`, champ `credits`. Un lien « Crédits » discret suffit.
- **Arène du ver** : plaine plate au centre (−1400, −2150), rayon 1080 m, sol vers 9 m, entourée de onze dunes. Deux passages bas pour y entrer à pied. C'est là que viendront la moissonneuse et le ver.
- **Épice au sol** : canal bleu de `textures/erg/erg_masks.webp`, déjà lu par le site. Sa couleur s'y voit à peine, noyée dans le reflet clair du sable. Réglage de Blender, essayé dans une copie du site :
  - `src/experience/world/sand.ts` : `uSpice: [0.30, 0.085, 0.02]`
  - `src/experience/shaders/sand.glsl.ts`, `sandColour` : `mix(sand, uSpice, 0.92 * spice)`
  - même fichier, `coat` : `0.21 * coatAlbedo(nv, 0.45) * (1.0 - 0.85 * masks.b)`

## Le ver, pour le code

Déjà fait : ce qui suit reste comme référence.

- **Fichiers** (branche `blender`, `production/blender/exports/sandworm/`) : `sandworm.glb` pour ordinateur (11,8 Mo, 232 116 triangles), `sandworm_light.glb` pour téléphone ou de loin (3,6 Mo, 68 580). GLB ordinaires, compressés avec meshopt.
- **Exemple prêt à lire** : `sandworm.js`, à côté d'eux. Il charge le ver, l'habille, le place et le fait bouger ; essayé avec three 0.188.
- **Place** : racine à (−1400, 8,29, −2150), tournée de −56° autour de y. C'est le milieu de l'arène.
- **Taille** : 4,4 km de long, 420 m de large. Il en sort 2,1 km ; courbé, son point le plus haut est vers 1,4 km.
- **Mouvements** : `Breach` (19 s, il sort), `Sway` (11,4 s, en boucle, reprend où `Breach` finit), `Withdraw` (14 s, il replonge).
- **Gueule** : deux formes, `half_open` et `shut`, jouées par les mouvements ; l'exemple montre comment l'ouvrir à la main.
- **À éviter** : le retirer de l'image quand sa boîte au repos n'y est plus (`frustumCulled = false`). `Worm_Tail` reste sous le sable : la cacher.
- **Lumière** : deux morceaux de shader dans `docs/MATERIALS.md`, « Sandworm ». Sa partie à l'ombre a besoin du rouge de l'arène (0,44, 0,24, 0,115).
- **Le sable qui explose** n'existe que dans le film : il a été calculé image par image. En temps réel, il reste à faire avec l'étape 6.

## La moissonneuse, pour le code

Les fichiers entrent dans `public/assets/models/harvester/` en même temps que le code qui les lit.

- **Fichiers** (branche `blender`, `production/blender/exports/harvester/`) : `harvester.glb` pour ordinateur (11,1 Mo, 748 000 triangles), `harvester_light.glb` pour téléphone ou de loin (3,3 Mo, 193 000), `plume.bin` (6,7 Mo : six secondes de sa poussière, en boucle).
- **Exemples prêts à lire**, à côté d'eux : `harvester.js` la charge, l'habille, la place et la fait travailler ; `plume.js` dessine son panache. Essayés avec three 0.188.
- **Place** : elle part de (−1400, 8,68, −1890), sur l'épice de l'arène, et avance à 1,6 m/s, cap 232° dans Blender. Sur le site : tournée de (cap + 90)° autour de y.
- **Taille** : 137 m de long, 57 m de large, 45 m de haut.
- **Ce qu'on commande** : `harvester.works` (en marche ou arrêtée ; le panache s'éteint et repart avec elle), `harvester.alarm` (gyrophares rouges), `harvester.update(dt)` à chaque image, puis `plume.update(dt, harvester)`.
- **Lumière** : `harvester.light({ sun, sunE, sky })` et `plume.light({ sun, sunE, haze, vis })` à chaque changement de lumière. Sans cela, elle garde celle de l'arène dans le film.
- **Ses chenilles suivent le sol** : l'exemple reçoit une fonction qui donne la hauteur du sable.
- **Le sable de l'arène** : dans Blender, les longues rides du vent sont un vrai relief, 10 cm plus haut en moyenne que la plaine lisse. Sans elles, les chenilles s'enfoncent moins qu'ici.
- **Grains pâles** : sur l'épice, le sable du site oublie le reflet des grains de quartz (9 % du vert, 31 % du bleu). C'est pour cela que le rouge y paraît plus sombre que dans Blender.
- **Vitesse** : 15 à 30 images par seconde de près sur le Mac du propriétaire ; elle va être allégée avant d'entrer dans le site. Si le panache coûte trop, baisser `plume.most` : il devient plus doux, pas troué.

## L'épice, pour le code

Les fichiers entrent dans `public/assets/models/spice/` en même temps que le code qui les lit.

- **Fichiers** (branche `blender`, `production/blender/exports/spice/`) : `spice.glb` (47 ko, la forme des grains), `grains.bin` (449 ko, leur place), et l'image des rides déjà utilisée par le sable.
- **Exemples prêts à lire** : `spice.js` pose les grains, les éclaire et les fait voler ; `lens.js` fait la photo de près (flou devant et derrière). Essayés avec three 0.188.
- **Pour la scène 03** : la caméra descend à quelques centimètres du sol. Un grain mesure moins d'un demi-millimètre : c'est une scène à part, on y passe par un fondu depuis le désert.
- **Ce qu'on commande** : `spice.update(dt, camera, hauteur)` à chaque image, `spice.touch(x, z, dx, dz)` quand la souris ou le doigt passe (les grains et la poudre se soulèvent), `spice.wind`, `spice.optics` (ouverture et distance de netteté).
- **Lumière** : `spice.light({ sun, sunE, sky, haze, vis })` à chaque changement de lumière.
- **Image** : `lens.draw(scene, camera, spice.air, spice.veil)` à la place de `renderer.render`.
- **Vitesse** : 4 à 5 ms par image sur le téléphone du propriétaire ; pas encore mesurée sur son Mac. Si c'est trop lourd, baisser `spice.share` (part des grains dessinés), puis `spice.reach`.

## Les Fremen, pour le code

Les fichiers entrent dans `public/assets/models/fremen/` en même temps que le code qui les lit. Ils remplacent la silhouette provisoire de `Figure.ts`.

- **Fichiers** (branche `blender`, `production/blender/exports/fremen/`) : `fremen_sentinel.glb`, `fremen_bearer.glb`, `fremen_elder.glb` pour ordinateur ; les mêmes en `_light.glb` pour téléphone. GLB ordinaires, compressés avec meshopt.
- **Exemple prêt à lire** : `fremen.js`, à côté d'eux. `loadFremen(url, loader)` charge un personnage, `spawn({ dye })` en fait autant qu'on veut. Essayé avec three 0.188.
- **Repère** : comme `Figure.ts`, pieds à l'origine, regard vers +z, main gauche côté +x. Les huit teintes de `DYES` vont telles quelles dans `spawn`.
- **Mouvements** : `someone.update(dt, { pace })` pour attendre, marcher (2,6 m/s), courir (6,4 m/s) ou reculer (vitesse négative). `does` pour le reste : `hang` (accroché au ver), `ride` (debout dessus), `fall`, `pilot` (assis dans le vaisseau), `sandwalk` (marche sans rythme, 0,41 m/s).
- **Les pieds ne glissent pas** : c'est la distance parcourue qui fait avancer le pas. Donner la vraie vitesse.
- **Cordes des crochets** : `someone.hand(0 ou 1, cible)` donne la position de la main.
- **De loin** : `someone.see(distance, hauteurImage)` à chaque image ; trois tailles, qui changent à 9 m puis 32 m.
- **Noms** : « sentinel », « bearer », « elder » sont des rôles, pas des noms de personnages.
- **Crédit** : le corps de base vient de MakeHuman, sous licence CC0 ; rien d'obligatoire à afficher.

## Le Sietch, pour le code

Les fichiers entrent dans `public/assets/models/sietch/` en même temps que le code qui les lit.

- **Fichiers** (branche `blender`, `production/blender/exports/sietch/`) : `sietch.glb` pour ordinateur (12 Mo), `sietch_light.glb` pour téléphone (8,4 Mo), `sietch_walk.bin` et `sietch_walk.json` pour y marcher (2,6 Mo). Il lit aussi trois images de `production/blender/textures/rock/` : `sandstone.webp`, `sietch_strata.png`, `sietch_beds.png`.
- **Exemple prêt à lire** : `sietch.js`, à côté d'eux ; son en-tête dit comment s'en servir. Essayé avec three 0.188.
- **Place** : (720, 96,62, −1620) dans le monde du site. Le modèle s'y pose tout seul, déjà tourné pour que le soleil du jeu éclaire sa falaise. On y entre à pied par la faille, au nord-ouest, puis la cour, la grande porte, la salle du bassin.
- **Le sable autour change** : `walk.sand(x, z)` donne, en mètres, ce qu'il faut ajouter aux hauteurs du sol, à l'écran comme sous les pieds et sous le vaisseau. Sans cela, une dune remplit la cour. Zéro au-delà d'environ 850 m.
- **Marcher** : `walk.floor(x, z)` donne le sol (ou `null` hors du Sietch : reprendre celui du désert), `walk.wall(x, z)` la distance au mur le plus proche. Arrêter le visiteur à 0,5 m. Le bassin et la porte fermée comptent comme des murs.
- **Porte** : `sietch.open`, de 0 à 1. À plusieurs, il suffit d'envoyer ce nombre.
- **Lumière** : `sietch.light({ sun, sunE, sky })` à chaque changement. La cour et la salle gardent leur propre soleil, comme sur les images de Blender : celui du jeu est trop bas pour y descendre. `sietch.iris(position)` dit de combien l'œil s'ouvre, en diaphragmes : à ajouter à l'exposition.
- **Sable de la cour** : il faut `sietch.sunMap` (ombres) et `walk.glsl` (lumière des murs) dans le shader du sable.
- **Personnages** : `walk.lit(position, hemisphere, directional)` règle deux lumières sur celle qui règne à cet endroit. Sans elles, les Fremen sont noirs dans la salle.
- **Poussière et brume** : pas de vent de sable dans le passage ni dans la salle.
- **Pas encore fait** : un volume simple pour que le vaisseau et le ver ne traversent pas le rocher. En attendant, les tenir à plus de 350 m de sa place.

## Détails

La fiche complète de chaque modèle (tailles, triangles, matériaux, animations) :

```bash
git fetch origin blender
```

```bash
git show origin/blender:docs/ASSET_CATALOG.md
```
