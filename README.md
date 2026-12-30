# Ocrane

*Le sable écoute.* Un jeu dans un désert fabriqué dans Blender, dessiné en direct dans le navigateur.

**Les noms :** la planète s'appelle Ocrane, ce qui vit sous son sable le Gouffre, ce qu'on y ramasse la braise, le vaisseau à ailes le martinet, le rocher habité le Creux. Le projet a commencé comme un hommage à *Dune* : ces noms remplacent les siens partout où un joueur les lit, et le reste (pierres du titre, formes, couleurs) suivra. Dans le code et les fichiers, les anciens noms sont restés (`docs/ARCHITECTURE.md`, « Names »).

**Où on en est :** la visite va de l'arrivée jusqu'au martinet. Du haut des dunes, ou au pied de l'appareil, on peut entrer dans le désert : marcher, monter à bord, décoller, voler, se poser, monter sur la Lame (une moto) ou la Rafale (quatre patins et une turbine), puis revenir à la visite. Qui y fait trop de bruit voit venir le Gouffre ; il reste à se taire, ou à partir plus vite que lui. On y va seul ou à plusieurs, jusqu'à huit dans le même désert, avec un lien à envoyer, des appels, un petit chat et la voix quand on est proche ; chacun y choisit son camp, son nomade et la couleur de sa cape : les vaisseaux ont des canons. Au nord, une moissonneuse creuse la braise : on s'y agenouille, on en prend à la main et on la voit au grain près ; ailleurs, des poches jaillissent du sable et on se les dispute. Deux camps la veulent : les Veilleurs la portent au bassin du Creux, un rocher creux où l'on entre à pied, les Moissonneurs à la machine. Depuis la visite, on peut aussi voir la planète de l'espace, la faire tourner, survoler ses sept régions, et descendre jouer dans quatre d'entre elles. Les scènes suivantes sont en construction.

## Lancer le site

```bash
npm install
```

```bash
npm run dev
```

Puis ouvrir http://localhost:5173. Pour voir ce que la machine fait vraiment (images par seconde, définition, carte graphique) : http://localhost:5173/#stats

## Jouer à plusieurs sur sa machine

Le petit serveur (dossier `server/`), dans une deuxième fenêtre :

```bash
npm --prefix server install
```

```bash
npm --prefix server run dev
```

Puis ouvrir http://localhost:5173/?rooms dans deux fenêtres, avec le lien que donne « Jouer entre amis » (ou « Rejoindre une partie » dans les deux).

## Les branches

- `main` : le site.
- `blender` : les scènes, matériaux et scripts Blender qui fabriquent le désert.

Le fonctionnement est décrit dans [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Licence

Le code est open source, sous [licence MIT](LICENSE). Les modèles, les images, les sons et le nom Ocrane ne le sont pas : voir [LICENSE-ASSETS.md](LICENSE-ASSETS.md).

## Crédits

Polices : Ibarra Real Nova et B612, sous licence SIL Open Font License.

Sons du sable, du Gouffre, de la moissonneuse, de la braise et de la porte du Creux : faits à partir de vrais enregistrements, ralentis et mélangés (`production/web/make_sand_sound.py`). Pas dans le sable de Peludo ([OpenGameArt](https://opengameart.org/content/water-splash-and-sand-footsteps), CC0) ; avalanche, tonnerre, canon, bison, alligator et baleine de la [Sound Gallery](https://www.nps.gov/subjects/sound/gallery.htm) du National Park Service (domaine public). Le crochet et la tôle : métal de [BMacZero](https://opengameart.org/content/metal-impact-sounds), frottements d'[AntumDeluge](https://opengameart.org/content/scrapes) (OpenGameArt, CC0).

Sons du martinet (moteurs, ailes, pattes, canons, passages) : vrais enregistrements assemblés dans Blender, Freesound (CC0) et National Park Service (domaine public), tous nommés dans [src/audio/martinet/SOURCES.md](src/audio/martinet/SOURCES.md).

Sons de la Lame et de la Rafale : vrais enregistrements choisis dans Blender, Freesound (CC0), tous nommés dans [src/audio/lame/SOURCES.md](src/audio/lame/SOURCES.md) et [src/audio/rafale/SOURCES.md](src/audio/rafale/SOURCES.md).

Sons de la Raie et de l'Enclume : vrais enregistrements choisis dans Blender, Freesound (CC0), tous nommés dans [src/audio/ray/SOURCES.md](src/audio/ray/SOURCES.md) et [src/audio/anvil/SOURCES.md](src/audio/anvil/SOURCES.md).

Sons des armes à pied : vrais tirs et vraies culasses assemblés dans Blender à partir d'enregistrements de Freesound (CC0), tous nommés dans [src/audio/arms/SOURCES.md](src/audio/arms/SOURCES.md).
