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

## Pour comprendre le projet

- `docs/ETAT_3D.md` sur `main` : à lire en premier, où en est chaque modèle 3D.
- `README.md` et `docs/ARCHITECTURE.md` sur `main` : le site.
- `docs/BLENDER_PIPELINE.md` sur `blender` : la fabrication du désert.
