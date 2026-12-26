# Dune: Arrakis

Un voyage interactif sur Arrakis : un désert fabriqué dans Blender, dessiné en direct dans le navigateur. Hommage non officiel, avec des créations originales.

**Où on en est :** la visite va de l'arrivée jusqu'à l'ornithoptère. Du haut des dunes, ou au pied de l'appareil, on peut entrer dans le désert : marcher, monter à bord, décoller, voler, se poser, puis revenir à la visite. Qui y fait trop de bruit voit venir le ver des sables ; les plus adroits le chevauchent. On y va seul ou à plusieurs, jusqu'à huit dans le même désert, avec un lien à envoyer, des appels, un petit chat et la voix quand on est proche ; chacun y choisit son Fremen et la couleur de sa cape, qui dit aussi son camp : les vaisseaux ont des canons. Au nord, une moissonneuse creuse l'épice : on s'y agenouille, on en prend à la main et on la voit au grain près ; ailleurs, des poches jaillissent du sable et on se les dispute. Deux camps la veulent : les Veilleurs la portent au bassin du Sietch, un rocher creux où l'on entre à pied, les Moissonneurs à la machine. Les scènes suivantes sont en construction.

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

Puis ouvrir http://localhost:5173/?rooms dans deux fenêtres, avec le lien que donne « Jouer à plusieurs ».

## Les branches

- `main` : le site.
- `blender` : les scènes, matériaux et scripts Blender qui fabriquent le désert.

Le fonctionnement est décrit dans [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

Polices : Ibarra Real Nova et B612, sous licence SIL Open Font License.

Sons du sable, du ver, des canons, de la moissonneuse, de l'épice et de la porte du Sietch : faits à partir de vrais enregistrements, ralentis et mélangés (`production/web/make_sand_sound.py`). Pas dans le sable de Peludo ([OpenGameArt](https://opengameart.org/content/water-splash-and-sand-footsteps), CC0) ; avalanche, tonnerre, canon, bison, alligator et baleine de la [Sound Gallery](https://www.nps.gov/subjects/sound/gallery.htm) du National Park Service (domaine public). Le crochet et la tôle : métal de [BMacZero](https://opengameart.org/content/metal-impact-sounds), frottements d'[AntumDeluge](https://opengameart.org/content/scrapes) (OpenGameArt, CC0).
