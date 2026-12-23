# Où en sont les modèles 3D

Tenu par le compte Blender. Dernière mise à jour : 23 décembre 2026, nouveau désert compris (vraies dunes, arène du ver).

| Modèle | Fichier Blender (branche `blender`, `production/blender/scenes/`) | Sur le site (`public/assets/`) | État |
|---|---|---|---|
| Dunes | `arrakis_environment.blend` | `models/erg/erg_horizon.glb`, `light/ground*`, `textures/` | validé le 23 décembre : dunes refaites à partir de vrais déserts, arène et épice |
| Pierres du titre et blocs tombés | `arrakis_letters.blend` | `models/letters/` | en place ; avis du propriétaire attendu |
| Ornithoptère | `ornithopter.blend` | `models/ornithopter/` | en place : on peut y monter et voler ; la suite du vol est dans `CLAUDE.md`, « Reprise du code » |
| Épice | `spice.blend` | rien | validée dans Blender le 22 décembre ; ni exportée ni intégrée |
| Ver des sables, Fremen, atlas, scène finale | aucun | rien | scènes annoncées dans `src/content/scenes.ts`, en construction |

## Le nouveau désert, pour le code

Repère du site : x vers l'est, y vers le haut, z = −y de Blender.

- **Dunes** : ce sont de vraies dunes, mesurées sur place. Près du visiteur, les Great Sand Dunes (Colorado) ; jusqu'à l'horizon, le désert de Liwa (Rub al-Khali). Le relief autour des pierres du titre et de l'ornithoptère n'a pas bougé.
- **Crédits à afficher sur le site** (obligatoire pour Liwa) : le texte exact est dans `public/assets/light/ground.json`, champ `credits`. Un lien « Crédits » discret suffit.
- **Arène du ver** : plaine plate au centre (−1400, −2150), rayon 1080 m, sol vers 9 m, entourée de onze dunes. Deux passages bas pour y entrer à pied. C'est là que viendront la moissonneuse et le ver.
- **Épice au sol** : canal bleu de `textures/erg/erg_masks.webp`, déjà lu par le site. Sa couleur s'y voit à peine, noyée dans le reflet clair du sable. Réglage de Blender, essayé dans une copie du site :
  - `src/experience/world/sand.ts` : `uSpice: [0.30, 0.085, 0.02]`
  - `src/experience/shaders/sand.glsl.ts`, `sandColour` : `mix(sand, uSpice, 0.92 * spice)`
  - même fichier, `coat` : `0.21 * coatAlbedo(nv, 0.45) * (1.0 - 0.85 * masks.b)`

## Détails

La fiche complète de chaque modèle (tailles, triangles, matériaux, animations) :

```bash
git fetch origin blender
```

```bash
git show origin/blender:docs/ASSET_CATALOG.md
```
