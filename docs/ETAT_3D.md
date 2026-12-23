# Où en sont les modèles 3D

Tenu par le compte Blender. Dernière mise à jour : 23 décembre 2026, sons du vol compris (`public/assets/sound/`, faits par `make_flight_sound.py` sur `blender`).

| Modèle | Fichier Blender (branche `blender`, `production/blender/scenes/`) | Sur le site (`public/assets/`) | État |
|---|---|---|---|
| Dunes | `arrakis_environment.blend` | `models/erg/erg_horizon.glb`, `light/ground*`, `textures/` | en place ; rendus vus par le propriétaire |
| Pierres du titre et blocs tombés | `arrakis_letters.blend` | `models/letters/` | en place ; avis du propriétaire attendu |
| Ornithoptère | `ornithopter.blend` | `models/ornithopter/` | en place : on peut y monter et voler ; la suite du vol est dans `CLAUDE.md`, « Reprise du code » |
| Épice | `spice.blend` | rien | validée dans Blender le 22 décembre ; ni exportée ni intégrée |
| Ver des sables, Fremen, atlas, scène finale | aucun | rien | scènes annoncées dans `src/content/scenes.ts`, en construction |

## Détails

La fiche complète de chaque modèle (tailles, triangles, matériaux, animations) :

```bash
git fetch origin blender
```

```bash
git show origin/blender:docs/ASSET_CATALOG.md
```
