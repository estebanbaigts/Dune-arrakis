# Où en sont les modèles 3D

Tenu par le compte Blender. Dernière mise à jour : 29 décembre 2026, le Rempart du nord compris. **Pour reprendre le travail : `CLAUDE.md`, à la racine de cette branche.**

Cette copie, sur la branche `blender`, est la plus récente. Celle de `main` est en retard.

| Modèle | Fichier Blender (branche `blender`, `production/blender/scenes/`) | Sur le site (`public/assets/`) | État |
|---|---|---|---|
| Dunes | `arrakis_environment.blend` | `models/erg/erg_horizon.glb`, `light/ground*`, `textures/` | validé le 23 décembre : dunes refaites à partir de vrais déserts, arène et épice |
| Pierres du titre (OCRANE) et blocs tombés | `ocrane_letters.blend` | `models/letters/` | en place : posées par le compte code le 26 décembre |
| **Le nouveau martinet** (remplace l'ornithoptère) | fait par `export_martinet.py` (pas de `.blend`) | rien pour l'instant ; ses fichiers attendent dans `production/blender/exports/martinet/` | prêt pour le jeu depuis le 28 décembre (voir plus bas) |
| Ornithoptère | `ornithopter.blend` | `models/ornithopter/` | en place : on peut y monter et voler ; la suite du vol est dans le `CLAUDE.md` de `main`, « Reprise du code » |
| Épice | `spice.blend` | `models/spice/` | en place : on la voit grain par grain et on la ramasse |
| Ver des sables | `sandworm.blend` | `models/sandworm/` | en place : il sort du sable et on le chevauche |
| **Le Gouffre** (remplace le ver) | fait par `build_maw.py` (pas de `.blend` pour l'instant) | rien pour l'instant ; ses fichiers légers attendent sur la branche `blender`, dans `production/blender/exports/gouffre/` | forme choisie par le propriétaire et version légère faite le 26 décembre ; à poser dans le jeu à la place du ver (voir plus bas) |
| Moissonneuse d'épice | `harvester.blend` | `models/harvester/` | en place, validée dans le jeu ; ses exemples allégés le 26 décembre, à reprendre dans le site (voir plus bas) |
| Fremen | faits par `build_fremen.py` | `models/fremen/` | en place dans le jeu à plusieurs |
| **Tenues des nomades** (ont remplacé les Fremen) : les Spires, les Voiles, les Muets | dessinées par `design_nomads.py`, montées et peintes par `export_nomads.py` ; `scene_nomads.py` les met dans une scène Blender | `models/fremen/` | en place dans le jeu depuis le 27 décembre ; **corps et images refaits le 28 décembre**, bien plus nets, mêmes noms et même format, en place sur le site depuis ce jour-là (voir « Les nomades, pour le code ») |
| Armes tenues en main | aucun | rien | demandées le 26 décembre, pas commencées |
| Sietch (le Creux) | fait par `build_sietch.py` | `models/sietch/` | en place : on y entre à pied, on se pose sur sa plateforme |
| **Le Rempart du nord** (région de la planète) | fait par `build_rampart.py` (pas de `.blend`) | rien pour l'instant ; ses fichiers attendent dans `production/blender/exports/rampart/` | forme validée le 29 décembre, fichiers et page d'essai faits le même jour (voir plus bas) |
| **Les Murs jumeaux** (région de la planète) | faits par `build_gorges.py` (pas de `.blend`) | rien pour l'instant ; leurs fichiers attendent dans `production/blender/exports/gorges/` | forme validée le 30 décembre, fichiers et page d'essai faits le même jour (voir plus bas) |
| Planète (Ocrane) et ses sept biomes | faits par `build_planet.py` (pas de `.blend`) | `models/planet/` | en place : on la voit de l'espace, on descend dans quatre de ses régions |
| Scène finale | aucun | rien | scène annoncée dans `src/content/scenes.ts`, pas commencée |

## Le nouveau désert, pour le code

Repère du site : x vers l'est, y vers le haut, z = −y de Blender.

- **Dunes** : ce sont de vraies dunes, mesurées sur place. Près du visiteur, les Great Sand Dunes (Colorado) ; jusqu'à l'horizon, le désert de Liwa (Rub al-Khali). Le relief autour des pierres du titre et de l'ornithoptère n'a pas bougé.
- **Crédits à afficher sur le site** (obligatoire pour Liwa) : le texte exact est dans `public/assets/light/ground.json`, champ `credits`. Un lien « Crédits » discret suffit.
- **Arène du ver** : plaine plate au centre (−1400, −2150), rayon 1080 m, sol vers 9 m, entourée de onze dunes. Deux passages bas pour y entrer à pied. C'est là que viendront la moissonneuse et le ver.
- **Épice au sol** : canal bleu de `textures/erg/erg_masks.webp`, déjà lu par le site. Sa couleur s'y voit à peine, noyée dans le reflet clair du sable. Réglage de Blender, essayé dans une copie du site :
  - `src/experience/world/sand.ts` : `uSpice: [0.30, 0.085, 0.02]`
  - `src/experience/shaders/sand.glsl.ts`, `sandColour` : `mix(sand, uSpice, 0.92 * spice)`
  - même fichier, `coat` : `0.21 * coatAlbedo(nv, 0.45) * (1.0 - 0.85 * masks.b)`

## Les pierres du titre OCRANE, pour le code

Le jeu s'appelle maintenant **Ocrane**. Six pierres au lieu de sept ; le A reste la quatrième lettre, celle qu'on traverse. Le R et le A n'ont pas changé.

- **Fichiers** (branche `blender`, `production/blender/exports/letters/`) : les six fichiers de `public/assets/models/letters/`, mêmes noms, mêmes formats. Les remplacer tous ensemble, **dans le même envoi que le code** : avec l'ancien code, les lettres se placent mal.
- **Code** : `code.patch`, à côté d'eux, change deux fichiers (`patch -p1 < code.patch` sur `main`) :
  - `src/experience/objects/Stones.ts` : place de chaque lettre (`ADVANCE`), et hauteur où chaque pierre se pose sur la pente (`LIFT`, à la place de `CURVED`) ;
  - `production/web/optimize_letters.mjs` : les listes à six nombres.
- **Essayé** dans une copie du site, ordinateur et téléphone, avec `npm run test:arrival` : tout passe sauf un contrôle, sur téléphone, « no trail behind what moves » (6,5 pour une limite de 4 ; 3,1 avec les anciennes pierres). Les pierres ne laissent pas plus de traînée qu'avant : l'ombre du I cachait le sable aux pieds du visiteur, maintenant il est au soleil et ses rides se voient bouger. À régler dans le lissage du sable de près, ou à mesurer sans les pieds.
- **Textes à changer aussi** : « Dune » en haut à gauche, le titre de l'onglet et la description (`index.html`), les titres lus à voix haute (`src/app/App.tsx`), le nom dans `package.json` si on veut.

## Le Gouffre, pour le code

Il prend la place du ver. Les fichiers entrent dans `public/assets/models/gouffre/` en même temps que le code qui les lit.

- **Fichiers** (branche `blender`, `production/blender/exports/gouffre/`) : `gouffre.glb` pour ordinateur (14,7 Mo, 148 668 triangles), `gouffre_light.glb` pour téléphone ou de loin (5,8 Mo, 41 054), `grain.webp`, `whirl.webp` et `banks.webp` (0,5 Mo en tout). GLB ordinaires, compressés avec meshopt.
- **Exemples prêts à lire**, à côté d'eux : `gouffre.js` le charge, l'habille, le place et le fait bouger ; `sand.js` fait tourner la plaine et l'ouvre en entonnoir ; `dust.js` lève la poussière et fait couler le sable de sa coquille. L'en-tête de chacun dit comment s'en servir. Essayés avec three 0.188.
- **Place** : racine à (−1400, 8,29, −2150), le milieu de l'arène, tournée de −116° autour de y. Il regarde vers son +z, sa gauche est +x. Tournée de −71°, le soleil du jeu éclaire sa gueule.
- **Taille** : 1 660 m de haut ; le bras qui frappe mesure 1 780 m ; l'entonnoir, 1 400 m de large et 250 m de profond.
- **Mouvements**, à la place de ceux du ver : `Rise` (26 s) pour `Breach`, `Watch` (12 s, en boucle) pour `Sway`, `Sink` (15 s) pour `Withdraw`. En plus : `Roar` (8 s), `Strike` (9 s, son bras touche le sable à 4,4 s, sur la ligne `userData.strikes`), `Swallow` (11 s, ce qu'il avale s'accroche à `gouffre.held`), `Swim` (9 s, en boucle : il avance sous le sable, seule sa pointe dépasse et tourne).
- **Avant et après** : le sable commence à tourner 6,5 s avant `Rise` (`plain.at('Rise', -6.5)`, le Gouffre encore caché) et se referme jusqu'à 22 s après le début de `Sink`.
- **Le sol du joueur** : ajouter `plain.height(x, z)` à la hauteur du sable, dans le repère de sa racine.
- **Monter dessus** : `onShell(f, q)` donne un point de sa coquille ; on grimpe en suivant la spirale. Passer ce point par `gouffre.meshes.Gouffre_Shell.parent` pour qu'il suive ses mouvements.
- **Tourner la racine** vers le joueur avant `Rise` ou `Strike` : la plaine et la poussière tournent avec elle si on leur donne les positions dans son repère.
- **Téléphone** : `makeDust(…, { much: 0.5 })`.
- **Vitesse** : pas encore mesurée sur une vraie carte graphique. S'il faut alléger : `much` d'abord, puis la taille de l'ombre.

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
- **Vitesse** : 15 à 30 images par seconde de près sur le Mac du propriétaire avant l'allègement du 26 décembre ; pas encore mesurée depuis. Trois fois moins de temps par image sur un dessin par processeur, ce qui ne dit rien d'exact d'une carte graphique.
- **Ce qui a changé**, utile aussi dans le site :
  - `plume.js` : un rayon pour quatre points à chaque image, les trois autres repris des images d'avant (`STEADY`) ; la lumière du nuage refaite par sixièmes. Le site reprend déjà ses images d'avant : il peut gagner autant en ne tirant qu'un rayon sur quatre.
  - `harvester.js` : 16 lectures de bruit par point au lieu de 43 (`stainVolume` : les deux plus grandes octaves des taches, calculées une fois) ; `exact: true` remet l'ancien calcul pour comparer.
  - `shadowCarrier` : l'ombre est redessinée une image sur trois et suit la machine entre-temps.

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

## Les nomades, pour le code

Les trois tenues (les Spires, les Voiles, les Muets), dans `production/blender/exports/nomads/`. Elles portent les noms que le jeu connaît : `fremen_sentinel` = les Spires, `fremen_bearer` = les Voiles, `fremen_elder` = les Muets, avec `_light` pour téléphone. Elles sont dans le jeu depuis le 27 décembre.

**Refaites le 28 décembre.** Avant, chaque tenue était une seule peau qui fondait les détails : œil cassé, plastron ouvert au ventre, franges en bandes de papier. Maintenant chaque lame, sangle, corde et doigt garde sa vraie forme, et ses images sont tirées du modèle complet de Blender. **Rien à changer dans le code** : mêmes noms, mêmes cinq maillages (`Body_`, `Gear_`, `Cloak_`, `Front_`, `Back_`) en `near`, `mid`, `far`, mêmes os, mêmes neuf mouvements, mêmes `extras`. Les six fichiers sont dans `public/assets/models/fremen/`, sur `main`, depuis le 28 décembre.

| Fichier | Taille | De près | À mi-distance | De loin | Os |
|---|---|---|---|---|---|
| `fremen_sentinel.glb` (les Spires) | 4,4 Mo | 60 580 | 13 398 | 2 158 | 69 |
| `fremen_sentinel_light.glb` (les Spires, téléphone) | 2,1 Mo | 31 860 | 13 398 | 2 158 | 69 |
| `fremen_bearer.glb` (les Voiles) | 4,9 Mo | 49 571 | 13 000 | 2 346 | 69 |
| `fremen_bearer_light.glb` (les Voiles, téléphone) | 1,9 Mo | 31 823 | 13 000 | 2 346 | 69 |
| `fremen_elder.glb` (les Muets) | 3,7 Mo | 48 455 | 14 698 | 2 846 | 75 |
| `fremen_elder_light.glb` (les Muets, téléphone) | 1,8 Mo | 31 693 | 14 698 | 2 846 | 75 |

Les triangles sont ceux d'un nomade seul, sans son ombre. De près, c'est 11 à 40 % de moins qu'avant. Les fichiers pour téléphone ont maintenant une vraie version de près (avant, ils n'en avaient pas), d'où leur poids.

**Ce que le code doit savoir** (déjà fait dans le jeu) :

- **Les doigts** : chaque doigt a ses trois os. Rien ne doit ajouter d'autres os `finger…` ni repeindre la peau.
- **La teinte** : les tissus colorés renvoient, en moyenne, exactement ce que `WOVEN` de `looks.ts` attend (0,108 pour les Spires, 0,227 pour les Voiles, 0,048 pour les Muets) : la couleur choisie par le joueur sort telle quelle. Si ces nombres changent un jour dans `looks.ts`, les changer aussi dans `GIVES` de `export_nomads.py`.
- **Le ramassage** : `gather` (7 s, genou gauche à terre, commence et finit debout, à jouer une fois). La braise se prend à 0,20 m vers sa gauche et 0,48 m devant (repère du site : x = 0,20, z = 0,48). Les grains qui coulent de la main sont à dessiner par le code.
- **Aides du squelette** : épaules, coudes, genoux et poignets ont des os d'aide (`extras.follow`), déjà animés dans les mouvements. Si le code bouge un membre lui-même, les recalculer.
- **Prises** : `socket.L` et `socket.R` au creux des paumes, pour un bâton ou une arme.
- **La même matière que dans Blender** : comparées sous la même caméra et la même lumière dans `renders/reviews/nomads_blender_navigateur.jpg` ; dans le jeu, avant et après : `nomads_jeu.jpg`.

**Exemple** : `nomads.js`, à côté des fichiers (`loadNomad`). Essayé avec three 0.188 dans Chromium sans carte graphique, avec les six fichiers. Les six ont aussi été posés dans une copie du jeu, même navigateur : de face, de dos, avec une couleur de joueur, sur un écran de téléphone, et par ses propres yeux pendant le ramassage. Les versions à mi-distance et de loin, et les neuf mouvements, ont été regardés dans une page d'essai. Les essais du jeu (`tests/` sur `main`) passent avec ces fichiers : armes, ramassage, à plusieurs. Restent à faire : un vrai téléphone, et la mesure des images par seconde.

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

## Le Rempart du nord, pour le code

Une barrière de roche de 700 m de haut et de 18 km de long, percée d'un canyon : son entrée, un pont naturel, un cirque, une faille d'une quinzaine de mètres, puis la sortie. C'est la région `wall` de la planète. Les fichiers entrent dans `public/assets/` en même temps que le code qui les lit.

- **Un lieu à lui**, avec son propre désert, comme les régions où l'on descend déjà : on n'y est pas dans le monde du Creux. Son sol est dans le format exact du sol du jeu.
- **Fichiers** (`production/blender/exports/rampart/`) :
  - `rampart.glb` pour ordinateur (12,7 Mo), `rampart_light.glb` pour téléphone (8,3 Mo) ;
  - `cliff.webp`, `rampart_strata.png`, `rampart_beds.png` : sa pierre ; il lui faut aussi `sandstone.webp`, déjà sur le site (`textures/rock/`) ;
  - `ground/` : `ground.json` et ses quatre feuilles (`fine`, `light`, `far`, `far_light`), à lire par `Land.ts` telles quelles ; `sky_view.png`, la part du ciel que voit le sable, comme `light/sky_view.png`. Les images `erg_masks` et `erg_relief` décrivent l'autre désert : ne pas les poser ici ;
  - `rampart_walk.bin` et `.json` (3 Mo) : où est la roche, à pied, en vol et vue d'en haut.
- **Exemple prêt à lire** : `rampart.js` ; son en-tête dit comment s'en servir (`loadRampart`, `loadWalk`).
- **Place** : le modèle se pose tout seul. Il a été tourné d'un demi-tour pour que le soleil du jeu éclaire la face d'où l'on arrive. Le lieu est centré sur (0, 0) ; la barrière va de z = 0 à z = 3 100, l'entrée du canyon est vers (0, 0), la sortie vers le sud.
- **Se poser** : devant l'entrée, en (−330, −930), le regard vers (−20, 200). Pour la grande vue : (863, −1814). Les repères de la page d'essai (`places`, dans `essai/index.html`) donnent le pont, le cirque et la faille.
- **Marcher et rouler** : `walk.wall(x, z)` donne la distance à la roche la plus proche, blocs tombés compris ; négative, on est dedans. Arrêter un visiteur à 0,5 m, la Lame à 1,6 m, et la laisser glisser le long du mur (`stopped()` dans `essai/essai.js`).
- **Voler** : `walk.solid(x, y, z)` donne la distance à la roche en volume : on passe sous le pont et dans la faille. Le vaisseau s'arrête quand elle est plus petite que lui.
- **Se poser sur les hauteurs** : `walk.top(x, z)` donne le point le plus haut de la roche (le sable là où il n'y en a pas).
- **Lumière** : `rampart.light({ sun, sunE, sky })` avant la première image et quand le soleil a bougé : les ombres du rocher sont redessinées. Pas à chaque image : une fois par seconde suffit si le temps est accéléré.
- **La roche a deux côtés** (`DoubleSide`) et ses ombres sont dessinées avec sa version la plus fine : ne pas changer l'un ni l'autre, sinon des trous et des taches noires reviennent sur les parois.
- **Ombre du rocher sur le sable** : `rampart.sunMap` (`glsl` et `uniforms`) donne `rampartSun(position, normale)`, à multiplier dans le shader du sable. Pour un personnage ou une machine, `sunny()` dans `essai/essai.js` cherche si le soleil l'atteint.
- **L'œil s'ouvre** dans la faille et sous le pont : `opened()` dans `essai/essai.js` règle l'exposition sur la part de ciel, jusqu'à deux diaphragmes environ dans la faille.
- **Air** : la brume, le ciel et l'ombre des dunes se branchent par `air`, comme pour le Sietch.
- **Poids à l'écran** : selon l'endroit, 460 000 à 780 000 triangles sur ordinateur, 400 000 à 450 000 sur téléphone ; un seul morceau de 60 000 au-delà de 4,6 km. Les distances sont dans `REACH`, en haut de `rampart.js`.
- **Page d'essai** : `essai/`, la Lame dans le canyon, ou un vol libre (F). Three.js se met dans `exports/rides/essai/lib/`, comme pour les autres pages.
- **Essayé** avec three 0.188 dans Chromium sans carte graphique, en version ordinateur et téléphone : trajets de 6 à 14 secondes à l'entrée, sous le pont, dans le cirque, dans la faille et contre un bloc, sans jamais entrer dans la roche. Les images par seconde sur une vraie carte graphique restent à mesurer.
- **Images** : `production/blender/renders/reviews/rempart_*.jpg` (Blender) ; `rempart_matiere.jpg` (le navigateur à gauche, Blender à droite, même lumière) ; `rempart_essai.jpg` (la page d'essai).
- **Crédits** : ceux du sol sont dans `ground.json` (U.S. Geological Survey, Copernicus) ; à garder dans la page des crédits. La roche est entièrement calculée.

## Les Murs jumeaux, pour le code

Une montagne fendue en deux par une faille de 5 km : deux parois face à face, hautes de 500 à 900 m, dont les formes se répondent, et du sable entre elles. On y passe sous des pierres coincées, derrière une dalle penchée, devant une lame de roche ; du sable coule sans arrêt du haut du mur de droite. C'est la région `gorges` de la planète. Les fichiers entrent dans `public/assets/` en même temps que le code qui les lit.

- **La même façon de faire que le Rempart du nord** : lire d'abord sa page, juste au-dessus. Un lieu à lui, le sol au format du jeu, `walk.wall`, `walk.solid` et `walk.top` pour marcher, voler et se poser, `light()` quand le soleil bouge. Ce qui suit est ce qui change.
- **Il lui faut `rampart.js`** : `gorges.js` s'en sert pour la roche. Il a été élargi pour servir aux deux lieux, le Rempart garde le même usage et la même image. Prendre la version la plus récente des deux fichiers.
- **Fichiers** (`production/blender/exports/gorges/`) :
  - `gorges.glb` pour ordinateur (11 Mo), `gorges_light.glb` pour téléphone (8,2 Mo) ;
  - `gorges_strata.png`, `gorges_beds.png` : sa pierre ; il lui faut aussi `cliff.webp`, dans `exports/rampart/`, et `sandstone.webp`, déjà sur le site ;
  - `gorges_falls.json` (0,3 Mo) : les huit coulées de sable ;
  - `ground/` : le sol, comme pour le Rempart ;
  - `gorges_walk.bin` et `.json` (2 Mo) : où est la roche.
- **Exemple prêt à lire** : `gorges.js` ; son en-tête dit comment s'en servir (`loadGorges`, `loadWalk`).
- **À chaque image** : `gorges.update(camera, dt)`, avec `dt` en secondes : c'est ce qui fait couler le sable et voler la poussière au pied des coulées.
- **Repères** : `placed(u, v, h)` donne la place dans le jeu à partir des mètres en travers de la faille (`u`, vers la droite), le long d'elle (`v`, de −2 500 à 2 500) et au-dessus du sable (`h`). Les endroits à voir sont dans `essai/index.html` (`places`).
- **Se poser** : devant l'entrée, en `placed(-70, -2900)`, le regard vers `placed(20, -1500)`. Pour la grande vue : `placed(-760, -4400)`.
- **Entre les murs, l'air est plus clair** : le soleil n'éclaire pas la poussière, on voit donc bien plus loin. Sans cela, l'ombre devient un voile gris. `ground.clears()` dans `rampart/essai/ground.js` montre le réglage.
- **Le sable à l'ombre est roux** : la lumière qu'il reçoit a déjà touché la roche rouge. C'est `uBounce` dans `rampart/essai/ground.js`, et `deep` dans la page d'essai.
- **Poids à l'écran** : selon l'endroit, 500 000 à 670 000 triangles sur ordinateur, 440 000 environ sur téléphone. Les distances sont dans `PLACE`, en haut de `gorges.js`.
- **Page d'essai** : `essai/`, la Lame dans la faille, ou un vol libre (F).
- **Essayé** avec three 0.188 dans Chromium sans carte graphique, en version ordinateur et téléphone : huit trajets de 9 à 14 secondes (entrée, pierres coincées, chute de sable, dalle, lame, et droit dans les murs), sans jamais entrer dans la roche. Les images par seconde sur une vraie carte graphique restent à mesurer.
- **Images** : `production/blender/renders/reviews/murs_*.jpg` (Blender) ; `murs_essai.jpg` (la page d'essai).
- **Crédits** : ceux du sol sont dans `ground.json`, comme pour le Rempart. La roche et les coulées sont entièrement calculées.

## La planète et ses biomes, pour le code

C'est la scène 07, « The Planet Atlas » : on tourne Arrakis, on s'approche, on choisit une région et on y descend.

### Les sept biomes

| Biome | Nom dans les fichiers | Où (latitude, longitude) | Largeur | Ce qu'on y voit | Ce qui s'y passe dans le jeu |
|---|---|---|---|---|---|
| Le grand erg | `erg` | 5° N, 12° E | 420 km | dunes géantes en croissants, sol sombre entre elles | l'arrivée, l'ornithoptère |
| L'arène du ver | `arena` | 2,5° S, 6° E | 340 km | plaine d'épice de forme irrégulière, bordée de dunes | le ver des sables |
| Les champs d'épice | `spice` | 12,5° N, 3° O | 400 km | longs cordons de sable, épice retenue dans les couloirs | la moissonneuse, l'épice |
| La falaise du Sietch | `mesa` | 6,2° N, 1,6° E | 400 km | plateaux de roche, vallées remplies de sable | le Sietch, les Fremen |
| Le rempart du nord | `wall` | 59° N, 9° O | 560 km | barrière de roche creusée de canyons | rien encore |
| Les gorges | `gorges` | 8° S, 71° E | 560 km | deux parois face à face, le fond rempli de sable | rien encore |
| Le pôle | `pole` | 82° N, 24° E | 620 km | la glace, avec des dunes posées dessus | rien encore |

La dernière colonne est une proposition : rien ne relie encore ces régions au jeu. Une région fait des centaines de kilomètres, le désert du jeu une trentaine : passer de l'une à l'autre demande un fondu.

Images : `production/blender/renders/reviews/planet_*.png`.

### Les fichiers

Ils entrent dans `public/assets/models/planet/` en même temps que le code qui les lit.

- **Toute la planète** : `relief.bin`, `colour_0.webp` à `colour_5.webp`, `dust.webp`, `planet.json` ; 7,7 Mo pour ordinateur, 2,2 Mo pour téléphone (les mêmes en `_light`).
- **Une région** : `<nom>.webp` (ou `<nom>_light.webp`) et `<nom>.bin`, 1 à 2 Mo environ, à charger seulement quand on la choisit.
- **Exemple prêt à lire** : `planet.js`, à côté d'eux ; son en-tête dit comment s'en servir. `loadPlanet` dessine la planète, `Voyage` mène la caméra (tourner, s'approcher, descendre, remonter). Essayé avec three 0.188.
- **Repère** : boule de rayon 1 (6 000 km), nord vers +y. C'est une scène à part, pas un objet du désert.
- **Ce qu'on commande** : `trip.visit('erg')`, `trip.leave()`, `planet.map` de 0 à 1 (courbes de niveau, tous les 500 m), `planet.where(nom, caméra)` pour poser un nom à l'écran, `planet.at(souris, caméra)` pour savoir ce qu'on touche.
- **Textes** : noms français et anglais, description et place de chaque région dans `planet.json`. Les descriptions n'existent qu'en français.
- **Couleurs** : l'exemple sort directement les couleurs de l'écran, comme Blender. Si le site applique sa propre courbe, mettre `planet.linear = true`.
- **Lumière des régions** : le soleil et les ombres sont déjà dans l'image, d'où leur légèreté. Il ne peut donc pas y bouger.
- **Relief exagéré** : 8 fois depuis l'espace, 1,9 fois dans les régions. Sans cela, on ne verrait rien.
- **Vitesse** : pas encore mesurée sur une vraie carte graphique.
- **Crédit à afficher sur le site** (obligatoire) : les dunes et les canyons viennent de relevés européens par satellite. Le texte exact est dans `planet.json`, champ `credits`.

## Le martinet, pour le code

Le nouveau vaisseau, à la place de l'ornithoptère : un oiseau de proie mécanique, vingt-six lames par aile, deux réacteurs, deux pattes à serres, une braise dans l'œil (`lib/swift_shape.py`, `swift_matter.py`, `swift_motion.py`, `swift_rig.py`). Forme et sons validés par le propriétaire.

- **Fichiers** : `production/blender/exports/martinet/`. `martinet.glb` pour ordinateur (9,8 Mo, 237 000 triangles de près, 92 000 de loin), `martinet_light.glb` pour téléphone (3,7 Mo, 90 000). GLB ordinaires, compressés avec meshopt. Il entre dans `public/assets/models/` en même temps que le code qui le lit.
- **Exemple prêt à lire** : `martinet.js`, à côté d'eux ; son en-tête dit comment s'en servir. `essai/` : une page pour le réveiller, voler, planer, piquer et se poser sur les dunes du jeu (elle attend three et ses `addons` dans `rides/essai/lib/`, pas envoyés). Essayé avec three 0.188 dans Chromium sans carte graphique ; images par seconde sur une vraie machine : pas encore mesurées.
- **Repère** : mètres, x vers sa gauche, y vers le haut, z devant. L'origine est son cœur, comme pour l'ancien. Au repos du fichier (ailes ouvertes, pattes rentrées), aucun os n'est tourné : chacun est posé là où il pivote.
- **Un squelette, trois maillages** : `hull`, `wing_L`, `wing_R`, chacun en `_near` et `_far` (`_light` pour téléphone). Changer de taille vers 45 m. 341 os :
  - aile : `arm` > `fore` > `hand`, avec `elbow` et `wrist` ; `blade_…`, un par lame ; `cover_…`, les écailles qui les couvrent ; `ram_…`, les vérins de l'épaule ;
  - patte : `thigh` (hanche) > `shin` (genou) > `foot` (cheville) > `toe0_0` … `toe0_5` > `claw0` : 0 devant, 1 dehors, 2 dedans, 3 derrière ; `knee` et `ankle` sont leurs axes ;
  - queue : `blade_tail_…` et `cover_tail_…` ; turbines : `fan`, qui tourne autour de z ;
  - tous finissent par `_L` ou `_R`. `load`, la seule forme des ailes, plie les lames vers le haut quand elles portent ; les poses la règlent déjà.
- **Poses**, dans les animations. Les ailes (avec la queue) et les pattes sont séparées : une d'ailes va avec n'importe laquelle de pattes, et on passe de l'une à l'autre par un fondu.
  - Ailes : `perched` (posé, repliées), `wake` (3,4 s : un frisson, puis elles se déverrouillent ; il finit debout, ailes à demi ouvertes), `beat` (un battement, en boucle), `glide` (bloquées, plané), `dive` (collées à la coque, piqué), `brake` (dressées pour se poser).
  - Pattes : `legs_tucked` (rentrées), `legs_reach` (tendues, serres ouvertes), `legs_stand` (posées).
- **Battement** : 0,8 par seconde (un battement en 1,25 s), bien plus lent que l'ancien. Un peu plus vite au décollage et en montée.
- **Taille** : 22,15 m ailes ouvertes, 8,63 m ailes repliées, 6,62 m en piqué, 14,91 m de long. Posé, son cœur est à 3,47 m du sol, le ventre à 2,40 m, le haut du dos à 4,52 m. Tout est dans les `extras` de la racine (`size`).
- **Chaque pied sur sa pente** : `plant(sol, k)` plie la hanche et le genou pour que chaque serre trouve son sable et se couche dessus. Mesures dans `extras.leg` : place de la hanche, longueur des deux os, cheville, épaisseur du pied.
- **Repères**, des nœuds vides : `muzzle_L/R` (bouche des canons), `jet_L/R` (sortie des réacteurs ; direction et rayon dans `extras.jet`), `sole_L/R` (dessous des pieds, posé), `seat` (le siège), `eye` (l'œil du pilote), `centre`.
- **Ce qui s'allume**, une matière chacun, à régler par `emissiveIntensity` : `martinet_eye` (l'œil), `martinet_jets` (réacteurs et turbines), `martinet_embers` (braise des articulations, lampes de la cabine). La verrière est à part : `martinet_glass`. La flamme derrière les réacteurs est à dessiner par le code.
- **La même matière que dans Blender** : comparée sous le même angle et la même lumière (`renders/reviews/martinet_blender_navigateur.jpg`). `martinet_throat` (gorge des réacteurs) et `martinet_inside` (cabine) sont volontairement sombres et rougies : `martinet.js` les allume avec `jets` et `embers`. Écart qui reste, visible à moins de 5 m : la braise n'éclaire pas vraiment ce qui l'entoure.
- **Pas fait** : aucun volume simple pour les chocs ; le recul des canons.
- **Sons** : `production/blender/exports/martinet/sounds/`, WAV mono 48 kHz, faits de vrais enregistrements libres de droits (sources dans `SOURCES.md`, à côté). À jouer en boucle : `turbine_idle`, `turbine_flight`. Les autres une fois : `turbine_start wing_open wing_beat takeoff legs sand_drag dive talons gun guns blow flyby flyby_far`. Pas de cri ni de grondement : c'est une machine, le propriétaire y tient.
- **Images** : `production/blender/renders/reviews/martinet_*.jpg` ; dans le navigateur : `martinet_jeu.jpg`.
- **Refaire** : `export_martinet.py mesh`, `paint`, `paint --which light --size 2048`, puis `pack` (`--out dossier`), puis `node pack_martinet.mjs dossier ../exports/martinet`. Environ une demi-heure sur quatre cœurs. Images de Blender : `python design_martinet.py look|moves|desert --help` ; sons : `python film_martinet.py sound`. Jamais deux images du désert à la fois (7 Go de mémoire chacune).

## La raie et l'Enclume, pour le code

Deux autres vaisseaux dessinés dans Blender. Formes et sons validés par le propriétaire le 27 décembre.

- **La raie**, l'éclaireur : petite, plate, rapide, elle rase le sable. Deux hélices dans des anneaux, des ailes en plaques qui ondulent, deux canons sous les cornes, un dard électrique au bout de la queue (`lib/ray_shape.py`, `ray_sound.py`).
- **L'Enclume**, le gros porteur : une machine, pas un animal, le propriétaire y tient. 66 m de long, 30 m de large. Elle se pose sur quatre pieds, ouvre une porte et une rampe sur sa soute, et la raie se pose sur son pont. Grue, tour, deux tourelles sur le pont, quatre au pied (`lib/anvil_shape.py`, `anvil_sound.py`).

**Leurs fichiers pour le jeu** sont dans `production/blender/exports/ships/` :

| Fichier | Pour qui | Triangles | Images |
|---|---|---|---|
| `ray.glb` | ordinateur | 133 980 de près, 36 501 de loin | 4096 |
| `ray_light.glb` | téléphone | 38 198 | 2048 |
| `anvil.glb` | ordinateur | 339 221 de près, 108 889 de loin | 4096 |
| `anvil_light.glb` | téléphone | 78 458 | 2048 |

- **`ships.js`** les conduit, son mode d'emploi est en tête du fichier. Un squelette chacun, aucune animation enregistrée : tout est calculé, donc tout se règle et s'enchaîne.
  - La raie : `wings('rest' | 'hover' | 'flight' | 'skim')`, `lean` et `climb`, l'onde qui court le long des ailes et finit dans la queue, `strike()` (la queue passe par-dessus le dos, `now.spark` vaut 1 quand le dard se décharge), `lie()` (posée sur le ventre, dans la pente), `clear()` (l'air sous son ventre), `skim()` (le bout d'aile qui touche le sable, avec de quoi creuser son sillon).
  - L'Enclume : `legs`, `gate`, `ramp` entre 0 et 1, elle y va à son rythme ; `stand()` règle chaque pied et la rampe sur le sable ; `height()` donne sa hauteur quand elle est posée ; `press()` laisse la marque de ses pieds ; `crane` ; `aim()` et `fire()` pour ses six tourelles, avec le recul. La raie se pose en `info.deck.spots`, son origine à `-info.size.belly` au-dessus.
  - `power` règle chaque lumière à part : yeux, réacteurs, sustentation, braise, dard, lampes, soute.
- **`fire.js`** : les flammes, les tirs, l'éclair du dard, le sable soufflé sous les réacteurs. Le reste (grains, sillons) vient de `exports/rides/`.
- **Essai** : `production/blender/exports/ships/essai/`, avec les sons. La raie est posée sur le pont de l'Enclume, on change de vaisseau avec Tab. Three.js se met dans `exports/rides/essai/lib/`, comme pour les autres pages.
- **Refaire** : `python export_ships.py mesh|paint|pack --ship ray|anvil --out DIR`, `paint` deux fois (la seconde avec `--which light --size 2048`), `relight` pour refaire seulement ce qui brille, puis `node pack_ships.mjs DIR ../exports/ships`. Les os et ce qu'ils portent sont dans `lib/ship_rigs.py`.
- **Dans le jeu** : la soute est éclairée par ses propres lampes, déjà peintes dans l'image des lumières. Il n'y a pas de sol pour marcher : le pont est à `info.deck.high`, le plancher de la soute à `info.gate.floor`, la rampe va de `info.ramp.top` à `info.ramp.sill`.
- **Pas mesuré** : les images par seconde sur une vraie carte graphique.

- **Sons** : `production/blender/exports/ray/sounds/` et `production/blender/exports/anvil/sounds/`, WAV mono 48 kHz, une seule vraie prise par moment, à sa vitesse d'origine (sources dans `SOURCES.md`, à côté).
  - La raie, en boucle : `idle`, `flight`. Une fois : `start rise skim turn pass guns sting leave stop`.
  - L'Enclume, en boucle : `idle`, `power`, `hold` (dans la soute), `alarm`. Une fois : `start horn leave pass land legs touch ramp door lock crane turrets cannon`.
- **Images** : `production/blender/renders/reviews/raie_*.jpg` et `enclume_*.jpg`.
- **Refaire** : `python design_ships.py look|desert|sound --help`. Pour les nomades au pied de l'Enclume, lancer d'abord `node production/blender/scripts/unpack_nomads.mjs` (mêmes paquets que `pack_nomads.mjs`). Jamais deux images du désert à la fois.

## La Lame et la Rafale, pour le code

Les deux machines qui roulent et glissent sur le sable. Formes et sons validés par le propriétaire le 27 décembre.

- **La Lame**, la moto : 3,9 m de long. Un patin d'acier devant, une grande roue à lames derrière, un moteur en V à nu avec son turbo, deux canons, deux flasques de braise (`lib/lame_shape.py`, `lame_sound.py`). Pièces séparées, prêtes à bouger : `body`, `bars` (le guidon et la fourche), `skate`, `wheel`, `swing` (le bras de la roue et sa chaîne), `stay` (les tiges qui tiennent la griffe).
- **La Rafale**, le « quad » : 5,1 m de long, 2,5 m de large. Quatre patins sur leurs ressorts, poussée par une grande turbine en cage, trois gouvernails derrière, trois sabres de chaque côté, des crochets qui freinent dans le sable, deux canons (`lib/rafale_shape.py`, `rafale_sound.py`). Pièces séparées : `body`, `bars`, `skate_FL`, `skate_FR`, `skate_BL`, `skate_BR`, `leg_FL` à `leg_BR` (la suspension de chaque patin), `fans` (l'hélice), `vane_L`, `vane_M`, `vane_R` (les gouvernails) et `vanes` (leurs tiges).
- **Chaque patin laisse sa propre trace dans le sable**, le propriétaire y tient : quatre sillons pour la Rafale ; pour la Lame, le sillon du patin, où la roue repasse et marque ses lames. Leur place, leur largeur et leur profondeur sont dans `TRAIL`, en haut de chaque fichier de forme.
- **Qui les monte** : un nomade assis, mains sur le guidon et pieds sur les cale-pieds (`lib/riding.py`, réglages dans `RIDER`).

- **Leurs mouvements** : `lib/sand_ride.py` calcule la conduite sur les vraies dunes du jeu (un ressort par patin et par roue, la Lame penche dans les virages, elle décolle quand la dune tombe plus vite qu'elle). `Ride(...).at(t)` donne tout ce qu'il faut pour les animer :
  - `x y z turn pitch roll` : la machine. `bars` : le guidon et les patins avant ; les gouvernails de la Rafale tournent de −1,4 fois cet angle.
  - `give` : de combien chaque patin ou roue monte sur son ressort (mètres), `tilt` : sa pente, `over` : sa hauteur au-dessus du sable, `press` : son appui (1 à l'arrêt), pour doser la trace et le sable projeté.
  - `wheel` : l'angle de la roue de la Lame, `fan` : celui de la turbine. `hips` : de combien le pilote se lève.
  - Quelle pièce suit quel ressort, et de combien : `GIVE`, dans `lib/lame_shape.py` et `lib/rafale_shape.py`.
- **Leur film** : sept plans, 30 secondes, dans les vraies dunes du jeu, avec leurs vrais sons (planche : `production/blender/renders/reviews/lame_rafale_film.jpg`). Les plans sont dans `lib/sand_film.py`, les traces et le sable projeté dans `lib/sand_play.py`, le son dans `lib/sand_mix.py`. Pour le refaire : `python film_sand.py frames --shot wake --res 1280x720 --samples 7 --out dossier` pour chaque plan (`wake carve leap spin four cross both`), puis `python film_sand.py film --out dossier`. Un plan interrompu reprend où il en était.

  Le propriétaire a abandonné ce film le 27 décembre : il veut les mouvements dans le jeu. Le code reste, les images n'ont pas été calculées en entier.
- **Fichiers pour le jeu** : `production/blender/exports/rides/`.
  - `lame.glb` (3,8 Mo, 93 314 triangles de près, 33 114 de loin), `rafale.glb` (5,6 Mo, 131 034 et 56 785) ; `_light` pour téléphone (1,2 et 1,9 Mo). Repeintes le 28 décembre : plus de pièces rondes noires, numéros entiers ; reprendre aussi `rides.js`, qui tient les numéros au-dessus de la tôle. Une pièce mobile = un nœud posé là où il tourne ; ce qui plie sur une bosse a une forme `give` (1 = 10 cm). Tout le reste est dans les `extras` de la racine.
  - `rides.js` : les charge et les conduit. `update(dt, { gas, steer, brake })` et une fonction qui donne la hauteur du sable suffisent ; ressorts, virages, sauts, dérapages en sortent. `seat(someone)` assied un nomade de `exports/nomads`, mains sur le guidon. Vitesse, adhérence et poids en l'air se règlent en haut du fichier (`DRIVE`, `FALL`, `PRESS`).
  - `furrows.js` : la trace de chaque patin et de la roue, dans une image de même format que `uTracks` (`world/Heave.ts`) : hauteur, pente est et nord, part remuée. `spray.js` : grains et poussière.
  - `essai/` : une page pour conduire les deux, sur 1 km² des dunes du jeu. Son désert (`desert.js`) n'est que pour l'essai.
  - Essayé avec three 0.188 dans Chromium sans carte graphique : 48 trajets de 20 s, aucun passage sous le sable. Images par seconde sur une vraie machine : pas encore mesurées.
- **Refaire** : `export_rides.py mesh`, `paint`, puis `pack` (`--ship lame|rafale --out dossier`), puis `node pack_rides.mjs dossier ../exports/rides`.

- **Leurs tirs** (`guns.js`, à côté de `rides.js`) : `new Guns(machine, { spray, furrows })`, puis `update(dt, camera, { fire, aim })` à chaque image.
  - Chaque coup part à l'instant où on l'entend dans le vrai enregistrement (`sounds/guns.wav`) : une rafale, c'est la prise entière, 20 coups pour la Lame, 13 pour la Rafale, un canon après l'autre. Si on lâche avant la fin, `onEnd` donne l'instant où il ne reste que l'écho (`essai/voice.js` montre le passage). À la fin, les canons sont rouges et refusent de tirer une bonne seconde (`heat`, `hot`).
  - Les canons reculent dans leur manchon et rougissent, sans changer les fichiers `.glb` ; la machine encaisse chaque coup ; douilles éjectées qui tombent et restent 30 s sur le sable ; éclair, souffle sous la bouche, balles traçantes.
  - Chaque impact lève le sable et laisse un petit cratère (`furrows.pit`), gardé et redessiné quand on s'en approche ; les 160 derniers.
  - `meets(de, vers)` : à remplir par le jeu pour ce qu'une balle peut toucher d'autre que le sable ; `onHit`, `onRound` pour les dégâts et le réseau ; `sight()` donne le point visé ; `aim` fait tourner les balles de 9 degrés au plus.
  - Dans la page d'essai : clic ou F, bouton « Tir » au téléphone. Planche : `production/blender/renders/reviews/lame_rafale_tirs.jpg`.

- **Sons** : `production/blender/exports/lame/sounds/` et `production/blender/exports/rafale/sounds/`, WAV mono 48 kHz, une seule vraie prise par moment, à sa vitesse d'origine (sources dans `SOURCES.md`, à côté).
  - La Lame, en boucle : `idle`, `engine`. Une fois : `start threat leave dig ride jump pass guns stop`.
  - La Rafale, en boucle : `idle`, `wind` (lancée), `glide` (les patins). Une fois : `start leave skates flight carve pass guns brake stop`.
- **Images** : `production/blender/renders/reviews/lame*.jpg` et `rafale*.jpg`.
- **Refaire** : `python design_ships.py sand --ship lame --view hero,trail --out image_%.png` (ou `rafale` ; `--pose turn` en virage, `--alone` sans personne), `python design_ships.py sound --ship lame --out dossier`. Pour les nomades, lancer d'abord `node production/blender/scripts/unpack_nomads.mjs`.

## Les armes à pied, pour le code

Le Ressac, l'Aiguille et la Crécelle ont de nouvelles formes, dessinées dans Blender : métal sombre, plaques vissées, braise à nu, bandes rouges (`lib/arms_breaker.py`, `arms_needle.py`, `arms_rattle.py`). Les mains, le viseur, la bouche, le chargeur, le levier et le couvercle restent aux places du jeu ; les gestes viennent de `Loading.ts` et `kinds.ts` (`pull_arms.mjs` les lit sur `main`).

- **Fichiers pour le jeu** (29 décembre) : `production/blender/exports/arms/` : `breaker.glb` (le Ressac, 2,8 Mo, 44 058 triangles de près, 12 974 de loin), `needle.glb` (l'Aiguille, 2,9 Mo, 46 498 et 14 842), `rattle.glb` (la Crécelle, 2,4 Mo, 31 907 et 9 800) ; `_light` pour téléphone (0,9, 1,0 et 0,8 Mo).
  - Une pièce mobile = un nœud au nom de `PARTS` (`body store bolt trigger spin lid`), gardé dans les axes de l'arme : les matrices de `Arm.ts` s'y appliquent telles quelles, `Bearing.ts` et `Loading.ts` aussi. Chaque nœud contient `<pièce>_near` et `<pièce>_far` (dès 9 m), le téléphone n'a que `_far`.
  - Matières cuites depuis Blender (couleur, ombre et rugosité et métal, relief, braise) : `breaker`, `breaker_ember` (le feu), `breaker_cell` (les fenêtres des coups restants), `breaker_glass` (le viseur du Ressac, transparent). L'image d'émission de la première est la lueur que la braise jette sur le métal voisin.
  - `_share`, sur les fenêtres : elles s'éteignent quand il reste moins de coups que cette part ; au-delà de 1, c'est une place le long de l'arme, en millimètres, pour la lumière qui court sur l'Aiguille. `_hot`, sur le métal : ce qui rougit au bout quand l'arme a trop tiré.
  - `extras` de la racine : bouche, éjection, places des mains, roue, charnière.
- **Exemple** : `arms.js`, à côté d'eux : `loadArm`, `put(matrice)`, `see(distance)`, `move(dt, …)`, `muzzle()`. Les quelques lignes de shader qui font vivre la braise y sont.
- **Essai** : `essai/`, les trois armes dans les mains d'un nomade, sur les dunes : tirer, viser, recharger, tourner autour, avec les sons. `essai/jeu/` est la copie sans types de quatre fichiers de `main`, refaite par `pull_arms.mjs`. Three.js au même endroit que pour les vaisseaux. Essayé dans Chromium sans carte graphique : les mains tombent à leur place à chaque moment, les trois armes tirent, se vident et se rechargent. Images par seconde sur une vraie machine : pas encore mesurées.
- **À faire côté code** : charger ces `.glb` à la place de `Shapes.ts` et `Forge.ts`, et leur donner la lumière du jeu.
- **Refaire** : `python export_arms.py mesh|paint|gleam|pack --kind breaker|needle|rattle --out dossier`, dans cet ordre, puis `node pack_arms.mjs dossier ../exports/arms`. Cinq minutes par arme.

- **Sons** : `production/blender/exports/arms/sounds/`, WAV mono 48 kHz, refaits le 27 décembre avec de vrais enregistrements libres de droits (sources dans `SOURCES.md`, à côté). Mêmes noms et mêmes gestes qu'avant, il suffit de remplacer les fichiers : `shot_breaker`, `shot_needle`, `shot_rattle`, les gestes aux noms de `Handled` (`draw away cloth free slide home back snap wakes whirl empty`), plus `latch rack shell thud`.
- **Images** : `production/blender/renders/reviews/arme_*.jpg` (Blender) ; `armes_matiere.jpg` (Blender à gauche, le navigateur à droite, même lumière) ; `armes_en_main.jpg` (la page d'essai).
- Refaire : `node production/blender/scripts/pull_arms.mjs <copie de main après npm ci>`, puis `python build_arms.py look|studio|board|film|sound --help`.

## Détails

La fiche complète de chaque modèle (tailles, triangles, matériaux, animations) :

```bash
git fetch origin blender
```

```bash
git show origin/blender:docs/ASSET_CATALOG.md
```
