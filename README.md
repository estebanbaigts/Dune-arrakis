# Dune: Arrakis

Un voyage interactif sur Arrakis : un désert fabriqué dans Blender, dessiné en direct dans le navigateur. Hommage non officiel, avec des créations originales.

**Où on en est :** la visite va de l'arrivée jusqu'à l'ornithoptère. Du haut des dunes, ou au pied de l'appareil, on peut entrer dans le désert : marcher, monter à bord, décoller, voler, se poser, puis revenir à la visite. Les scènes suivantes sont en construction.

## Lancer le site

```bash
npm install
```

```bash
npm run dev
```

Puis ouvrir http://localhost:5173. Pour voir ce que la machine fait vraiment (images par seconde, définition, carte graphique) : http://localhost:5173/#stats

## Les branches

- `main` : le site.
- `blender` : les scènes, matériaux et scripts Blender qui fabriquent le désert.

Le fonctionnement est décrit dans [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

Polices : Ibarra Real Nova et B612, sous licence SIL Open Font License.
