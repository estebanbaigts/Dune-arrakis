# Compte Blender : reprendre ici (26 décembre 2026)

Cette page est pour le compte Claude qui reprend les modèles 3D, sur la branche `blender`. Les règles communes aux deux comptes (qui touche à quoi) sont dans le `CLAUDE.md` de `main`. L'état de chaque modèle est dans `docs/ETAT_3D.md` d'ici, le plus récent des deux. Les commandes sont dans `docs/BLENDER_PIPELINE.md`.

Le jeu s'appelle **Ocrane**. Rien ne doit être repris de Dune, ni d'un autre film ou d'un autre jeu. Noms à employer partout où un joueur lit : le Gouffre (la créature), la braise (l'épice), le martinet (le vaisseau), le Creux (le Sietch), un nomade, les Veilleurs et les Moissonneurs (les deux camps). Dans le code et les fichiers, les anciens noms restent.

## Reprise rapide (29 décembre 2026)

À lire en premier, à tenir à jour à chaque envoi. La suite de la page est plus ancienne : en cas de doute, c'est cette partie qui compte.

**Envoyé sur `blender`** : le Gouffre, les trois nomades, le Creux, la planète, la moissonneuse ; les formes et les vrais sons des trois armes, du martinet, de la raie et de l'Enclume ; la Lame et la Rafale, repeintes, avec leurs fichiers pour le jeu et leurs tirs (`production/blender/exports/rides/`, `guns.js`) ; **le martinet avec ses fichiers pour le jeu** (`production/blender/exports/martinet/`, page « Le martinet, pour le code » de `docs/ETAT_3D.md`) ; **la raie et l'Enclume avec leurs mouvements et leurs fichiers** (`production/blender/exports/ships/`, page « La raie et l'Enclume, pour le code ») ; **les trois armes à pied avec leurs fichiers** (`production/blender/exports/arms/`, page « Les armes à pied, pour le code »), à brancher par le compte code à la place de `Shapes.ts`.

**Le Rempart du nord** (29 décembre), première des trois régions de la planète où l'on ne pouvait pas descendre : forme validée (« C'est top »), matières, fichiers pour le jeu et page d'essai faits (`production/blender/exports/rampart/`, page « Le Rempart du nord, pour le code » de `docs/ETAT_3D.md`). Reste son avis après essai.

**Les Murs jumeaux** (30 décembre), deuxième des trois : forme validée (« Forme OK continue »), matières, coulées de sable, fichiers pour le jeu et page d'essai faits (`production/blender/exports/gorges/`, page « Les Murs jumeaux, pour le code » de `docs/ETAT_3D.md`). Reste son avis après essai, puis la Calotte blanche (`pole`), quand il le demande.

**Les trois tenues ont été refaites le 28 décembre**, par l'autre session de ce compte (« finit les tenus ») : corps et images bien plus nets, mêmes noms et même format. Les six fichiers de `production/blender/exports/nomads/` ont remplacé ceux du jeu le même jour, sans rien changer au code (`public/assets/models/fremen/` sur `main`). Pour les refaire : `docs/BLENDER_PIPELINE.md`, « The nomads, for the website » (`export_nomads.py`, `lib/nomad_light.py`, `lib/flat_charts.py`, `pack_nomads.mjs`), dix à quinze minutes par tenue. Reste l'avis du propriétaire dans le jeu.

**Ce que le propriétaire demande pour tous les modèles** : « faut que la matière du modèle Blender soit la même que sur le site ». Les réparations, dans `lib/game_ready.py`, sont à reprendre pour chaque machine :

- `outwards()` retourne les pièces dont les faces regardent vers l'intérieur (elles sortaient noires). Le miroir d'une pièce doit avoir sa propre copie des faces.
- `shaded()` rend à la forme allégée l'ombrage de la forme complète : sans lui, chaque plaque paraît capitonnée.
- Sauf pour les armes : leurs pièces sont déjà à l'endroit, et `outwards()` y retournerait des plaques posées presque l'une contre l'autre.
- `gleam()` cuit la lueur que la braise jette sur le métal voisin ; sans elle, les fenêtres paraissent collées dessus.
- `lighter(rim=…, glow=…)` garde le bord usé des lames et les anneaux de braise.

Dans une version légère, ce qui est posé à quelques millimètres d'une autre pièce passe au travers : la peinture garde toutes ses faces (`lighter(whole=…)`) et se soulève un peu, le dessous s'enfonce (`sink()` dans `lib/rafale_shape.py`).

Après un `mesh`, toujours refaire `paint` **et** `pack`. Comparer avec un rendu de Blender sous la lumière de la page d'essai. Dans la page, `lit=1` allume les feux (`lit` seul les éteint).

**La suite, dans l'ordre**, en montrant et en attendant son accord avant chaque envoi :

1. Ses retours après essai dans le jeu. Il ne veut plus de films : « je veux juste les mouvements, je testerai en jeu et te ferai des retours ».

**Ce qu'il aime, ce qu'il refuse** : agressif, discret, beau, méchant, bien plus complexe et cinématographique ; rien qui ressemble à un jouet. De vrais enregistrements, une seule prise par moment, à sa vitesse, aucun cri de bête sur une machine. Tout ce qui touche le sable y laisse sa trace, chaque patin la sienne.

**Avant l'arrêt de la semaine** : il demande que les deux branches et les deux `CLAUDE.md` soient à jour quand la limite approche (98 %). Claude ne voit pas ce chiffre, c'est lui qui le dit. Donc demander l'accord et envoyer souvent, morceau par morceau : une machine de cloud s'efface, ce qui n'est pas poussé est perdu.

## Où je me suis arrêté

**Les tenues des nomades, pour le jeu.** Les trois dessins sont finis et montrés. Le propriétaire veut **les trois**, au choix de chaque joueur. Rien n'est encore monté sur un squelette ni exporté : j'avais lu le code du jeu, fait le plan plus bas, et j'allais écrire le squelette complet (`lib/nomad_rig.py`, pas commencé).

| Tenue | En deux mots | Images, dans `production/blender/renders/reviews/` |
|---|---|---|
| les Voiles | éventail de toile sur sept baleines dans le dos, chapeau en coque de bateau retournée, rideau de cordons, semelles palmées | `nomads_voiles_bust.jpg`, `nomads_voiles_desert.jpg` |
| les Spires | armure de lames de coquille et de nacre, casque d'une seule lame enroulée autour d'un œil d'ambre, bâton qui écoute le sol | `nomads_spires_bust.jpg`, `nomads_spires_desert.jpg` |
| les Muets | manteau de longues franges de feutre, miroir ovale à la place du visage | `nomads_muets_bust.jpg`, `nomads_muets_desert.jpg` |

Ce que le propriétaire a demandé en dernier (ses mots, orthographe corrigée) :

1. « les trois » : les trois tenues dans le jeu.
2. « un squelette complet réel, ça aiderait aux animations ».
3. « surtout pour les mains quand on ramasse de l'épice » ; sur `main` le geste existe « mais pas fou fou » : il est calculé par le code et les doigts se ferment d'un bloc.
4. « pour les skins je veux que ça rende extrêmement bien, vraiment ça doit être impeccable ».
5. « pour les armes il nous faut des vrais modèles », avec des mains qui les tiennent bien. Le 26 décembre, GitHub ne contient que les deux canons du vaisseau (`src/experience/play/Guns.ts`), aucune arme tenue en main.

Ce que je lui ai promis :

- un squelette humain complet, le même pour les trois : colonne, épaules, chaque doigt séparé, pieds, orteils, plus des os pour la voile, les franges et les plaques, avec les mêmes gestes qu'aujourd'hui pour que le jeu continue de marcher ;
- un vrai geste de ramassage de la braise : on s'accroupit, la main ouverte plonge dans le sable, les doigts se referment un par un pendant que les grains coulent, puis la poignée est rangée à la ceinture ;
- des tenues fines de près, allégées seulement de loin, contrôlées sous tous les angles et dans chaque geste, avec les images du navigateur à côté de celles de Blender ;
- pour chaque arme, un vrai modèle à nous et ses gestes : dégainer, viser, tirer, recharger, ranger, l'index séparé sur la détente.

**Depuis** : le squelette complet, les trois tenues montées, le ramassage de la braise et les fichiers pour le jeu sont faits le 26 décembre au soir, puis les corps et les images refaits le 28 (`production/blender/exports/nomads/`, mode d'emploi dans `docs/ETAT_3D.md`, « Les nomades, pour le code »). Le reste de cette page sur les nomades est l'histoire du plan.

## La suite, dans l'ordre

1. Le squelette complet et les mains, puis les tenues **une par une** : les Spires d'abord, puis les Voiles, puis les Muets. Images et courts films à chaque fois.
2. Version légère, exemple Three.js, page d'essai, scène Blender avec l'armature pour son Mac, documentation. Le montrer, attendre son accord, envoyer.
3. Les armes : demander d'abord lesquelles le compte code a prévues, dessiner des formes, les montrer, puis construire.
4. Le martinet : forme et sons validés le 27 décembre (`docs/ETAT_3D.md`, « Le martinet, pour le code »). Ses fichiers pour le jeu et sa page d'essai sont faits le 28 décembre. Pas de film.
   La raie (l'éclaireur) et l'Enclume (le gros porteur) : formes et sons validés le 27 décembre (`docs/ETAT_3D.md`, « La raie et l'Enclume, pour le code »). Leurs mouvements, leurs fichiers pour le jeu et leur page d'essai sont faits le 28 décembre (`production/blender/exports/ships/`). Reste son avis après essai.
   La Lame (la moto) et la Rafale (le quad, sur quatre patins, poussé par une turbine) : formes et sons validés le 27 décembre (`docs/ETAT_3D.md`, « La Lame et la Rafale, pour le code »). Leurs mouvements sont écrits (`lib/sand_ride.py`, `lib/sand_play.py`) et leurs fichiers pour le jeu sont faits (`production/blender/exports/rides/`, page d'essai dans `essai/`). Leur film est abandonné : le propriétaire veut les mouvements dans le jeu, pas de film. Reste son avis après essai. Chaque patin doit laisser sa trace dans le sable, le propriétaire l'a demandé.
5. La scène finale (désert calme, soleil qui descend, tempête), puis les finitions (vitesse, téléphone, sons).

En attente, à côté :

- **Le film du Gouffre** (33 s, avec son) est fini, envoyé au propriétaire le 26 décembre. Pour le refaire : `production/blender/scripts/film_maw.sh`, `frames` et `sand` en même temps, puis `film` ; environ dix heures de calcul sur quatre cœurs. L'éclosion (`brink`) et la fin de l'avalée ont besoin de toutes leurs images de Blender : ce qui y bouge va trop vite pour être deviné entre deux images.
- **La scène du Gouffre pour le Mac** : pas faite.
- **Images par seconde du Gouffre** sur son Mac (M3) et son téléphone : à lui demander. Sous 40, alléger d'abord la poussière (`much`), puis l'ombre.

## Le plan pour les tenues

**Déjà écrit**, dans `production/blender/scripts/` :

- `lib/nomad_body.py` : `Body(who, aims, twists, fists)`, quelqu'un debout, et de quoi l'habiller (`sheet`, `put`, `part`, `hang` puis `settle` pour le tissu, `plate`, `strips`, `sown`). `Body("sentinel", {}, {}, {})` donne le corps au repos, bras un peu écartés.
- `lib/nomad_shapes.py` : `voiles()`, `spires()`, `muets()` ; `dressed(who)` les garde en cache. `lib/nomad_shader.py` : leurs matières.
- `design_nomads.py` : `look` (studio) et `desert` (grande image).

```
python production/blender/scripts/design_nomads.py look --who spires --view bust,front,back --res 800x1000 --samples 48 --out spires_%.png
python production/blender/scripts/design_nomads.py desert --who spires --res 1600x1000 --samples 28 --out spires_desert.png
```

**À réutiliser** : `export_fremen.py` (repos, peau légère, cuisson, tissu simulé puis ramené sur des os, paquet), `lib/fremen_moves.py` (les huit mouvements), `lib/human.py` (52 os, doigts séparés), `pack_fremen.mjs`, `exports/fremen/fremen.js`. Aujourd'hui `fewer()` y regroupe les doigts : c'est cela qu'il faut abandonner.

**Ce que le code du jeu exige** (`src/experience/company/Fremen.ts` et `src/content/looks.ts` sur `main`) pour qu'on n'ait que les fichiers à changer :

- `fremen_{sentinel,bearer,elder}.glb`, avec `_light` pour les téléphones ; racine nommée `Fremen`, `extras.clips` (secondes, mètres). Correspondance prévue : sentinelle = Spires (bâton à droite), porteuse = Voiles, ancien = Muets.
- Cinq maillages, tous présents à chaque taille (`near`, `mid`, `far`) : `Body_`, `Gear_`, `Cloak_`, `Front_`, `Back_`, avec couleur, relief et brillance (R ombre, G rugosité, B métal). `Cloak_`, `Front_` et `Back_` prennent la couleur du joueur ; `Cloak_` disparaît quand on voit par ses propres yeux.
- Os cherchés par leur nom : `hips spine1 chest neck head`, `upperarm forearm hand thigh shin foot toe` en `.L` et `.R`, `held`, `fingers1.L`, `fingers1.R`, `fingers2.L`, `thumb1.L`, et `cape0…` (couchés sur le dos quand on s'accroupit).
- Mouvements : `idle walk run hang ride fall`, plus `sandwalk` et `pilot`.

**Le squelette** : les 52 os de `lib/human.py`, plus

- `fingers1`, `fingers2`, `thumb1` de chaque côté, vides, parents des doigts séparés, pour que le code actuel ne casse pas ;
- des os d'aide qui font la moitié du chemin (`pauldron` à l'épaule, `elbow`, `knee`) et `wristtwist` au milieu de l'avant-bras, sinon le poignet s'étrangle quand la paume se retourne ; les décrire dans `extras`, pour les recalculer après la cinématique inverse du code ;
- une prise dans chaque paume (`socket.L`, `socket.R`), où accrocher un bâton ou une arme ;
- une table de noms standard (VRM) dans `extras`, pour poser des animations toutes faites.

**Les mains** : écrire chaque pose en angles de vraies articulations (trois flexions et l'écart de chaque doigt, le pouce en opposition), pas en fermeture globale : repos, ouverte, râteau, creux, poignée pleine, bâton, corde, poing, index pointé, détente. Les contrôler sur une planche d'images avant d'habiller qui que ce soit. Dans une fermeture, les doigts partent l'un après l'autre, l'auriculaire en premier.

**Le geste de la braise**, en morceaux que le code enchaîne : descendre, prendre, regarder (boucle), ranger, se relever. Le code garde la hauteur du sable sous la main ; le reste vient de Blender.

**Les habits** : refaire chaque tenue sur le corps au repos, sans vent. Ce qui est dur suit un seul os (casque, chapeau, miroir : `head` ; voile : `chest` et un os par baleine ; épaulières : `pauldron` ; lames : leur membre), ce qui est souple suit le corps, les pans suivent des os calés sur la simulation. Les franges des bras des Muets : la racine suit le bras, le bout suit un os qui reste vertical.

**De près** : garder les vraies pièces, simplifiées une par une (erreur sous le millimètre, `meshoptimizer`), en enlevant ce qu'on ne voit jamais ; 40 000 à 60 000 triangles, trois images de 2048 (corps, mains et objets, partie colorée). Pour la cuisson, écarter les pièces les unes des autres, sinon les lames voisines se mélangent. **À mi-distance et de loin** : une seule peau, comme pour les Fremen.

**À corriger dans les dessins** : Spires, éclats clairs là où les lames des hanches traversent la robe, haut de la robe trop carré, épaulière droite trop sombre, mains et pieds trop simples (ajouter des lames sur les doigts et sur les bras) ; Voiles, marques sombres au bas du dos, semelles cachées par le sable, couture de la manche ; Muets, une marche dans les franges à mi-hauteur.

**Idées d'armes, pas encore montrées au propriétaire** : un souffleur, qui fond le sable en aiguilles de verre et se recharge en plongeant son réservoir dans le sable ; une lame de fulgurite, le verre que la foudre laisse dans le sable. Pas de couteau fait dans une dent de la créature : c'est du Dune.

## Les armes (26 décembre 2026)

Demandé par le propriétaire : « bosse sur les armes en premier, c'est le plus rapide, avec les animations et les bruitages, puis après le martinet, il faudrait faire plusieurs types de véhicules, aérien genre 2-3, deux véhicules terrestres type moto ou quad des dunes ». Et : « avoir une météo dynamique et un temps dynamique accéléré serait bien ».

Le propriétaire a refusé les formes du code (« des armes roblox », il les veut agressives, discrètes, belles et méchantes), a choisi des modèles de référence sur Sketchfab (rails ouverts, réservoirs et tuyaux, plaques), puis demandé les nôtres inspirées d'eux : niveau validé (« ok cool »). Fait : les trois armes dans Blender (`build_arms.py`), les gestes avec les mains (`lib/arms_play.py`, `lib/arms_hands.py`), les bruitages (`lib/arms_sound.py`). Ensuite, après son OK : `.glb` légers pour le site (matières cuites), puis **le martinet**, puis **2 ou 3 véhicules volants et 2 au sol** (moto ou quad des dunes), formes en images d'abord.

**Les sons (27 décembre).** Les bruits calculés sont refusés (« c'est horrible, trouve d'autres sons réels ») : pour les armes comme pour le martinet, tout part de vrais enregistrements libres de droits, CC0 ou domaine public, rangés dans `lib/recordings.py` avec leur source. Le martinet est une machine : ni cri ni grondement de bête. Ne pas prendre Freesound ni OpenGameArt directement, ils refusent les robots ; la collection FSD50K contient les mêmes clips, et `benjamin-paine/freesound-laion-640k` (Hugging Face) en a bien plus, avec la licence de chacun. Pour la raie et l'Enclume, le propriétaire a voulu de « vrais sons » : une seule prise reconnaissable par moment, à sa vitesse d'origine. Les mélanges de sons ralentis ou accélérés ne lui plaisent pas.

## Pour le compte code

- **Météo dynamique et temps accéléré** : demandé par le propriétaire, c'est dans `src/` : à faire côté code (soleil et ciel qui tournent, vent, tempête de sable). Le compte Blender peut fournir des textures ou des sons si besoin.
- **Armes** : sons (et plus tard les `.glb`), voir `docs/ETAT_3D.md`, « Les armes à pied, pour le code ».

À transmettre par le propriétaire : cette page n'est que sur la branche `blender`.

- **Le Gouffre est prêt à remplacer le ver** : fichiers légers et exemple dans `production/blender/exports/gouffre/`, mode d'emploi dans `docs/ETAT_3D.md`, « Le Gouffre, pour le code ».
- **Le geste de ramassage de la braise** sera une vraie animation de Blender, doigt par doigt, à brancher à la place de celui de `src/experience/company/Fremen.ts` (`rake`, `scoop`).

## Travailler avec le propriétaire

- Lui répondre en français, simplement et chaleureusement, avec **des images ou un film** dès qu'il y a quelque chose à voir. Montrer tôt, puis affiner ; pas dix retouches de suite.
- **Une tâche à la fois**, terminée avant la suivante. Sa méthode : formes, premières images, « Forme OK », détail, matières, film avec son, version légère, page d'essai, documentation.
- Avant tout envoi sur GitHub : dire ce qui est fait, le montrer, attendre son accord. Un accord ne vaut que pour ce qui vient d'être décrit. Jamais d'envoi forcé ni d'historique réécrit.
- Les commits portent son identité, celle qu'on voit dans `git log`, et rien d'autre. Vérifier l'auteur avant de pousser.
- `main` met le site en ligne à chaque envoi. Un nouveau modèle n'y va qu'avec le code qui sait le lire.
- Qualité de studio de cinéma, métal sombre et brossé, mécanismes complexes, vrai sable, 40 à 60 images par seconde. Le dire quand une image vient d'un calcul logiciel et non d'une carte graphique.
- Il a un Mac M3, Blender 5.3 en anglais, et un téléphone.

## La machine

- Python 3.13 et `production/blender/requirements.txt` : Blender y est un module, `bpy`. Les caches ne sont pas sur GitHub ; `docs/BLENDER_PIPELINE.md` dit comment les refaire. Pour le désert il faut au moins `cache/erg_hero_height.npy` (`generate_dunes.py`).
- Avec 16 Go de mémoire, une grande image du désert en prend 11, le film du Gouffre 6,6 : jamais deux à la fois.
- Axes : Blender a z vers le haut, la figure regarde vers −y, sa gauche est +x. Sur le site : y vers le haut, elle regarde vers +z, sa gauche est +x.
