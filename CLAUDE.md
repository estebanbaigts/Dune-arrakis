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

## Reprise du code : commencer ici (24 décembre 2026)

Le compte Blender a codé le vol jusqu'ici, puis le propriétaire a demandé d'arrêter et de passer le code au compte code. Tout est sur `main`. Retirer chaque point de cette section une fois qu'il est fait et validé.

### Ce qui vient d'arriver sur `main`

L'ornithoptère a deux façons de voler (résumé dans `docs/ARCHITECTURE.md`, « The open desert ») :

- **Sur les ailes** : démarrage, décollage, vol, atterrissage. Réacteurs éteints et muets.
- **Plané** : Maj (ou le bouton à double flèche) bloque les ailes, ouvertes sur les côtés, réacteurs éteints : l'appareil plane et tombe. Espace (ou le bouton flamme) allume les réacteurs, un nouvel appui les éteint. Maj, plus assez de vitesse près du sable ou un atterrissage : retour aux ailes.
- **Piqué** : en plané, regarder vers le bas replie les ailes contre la coque et il plonge ; regarder vers le haut les rouvre et il plane (`dive()`). Près du sable, elles s'ouvrent seules.
- **Atterrissage** : un appui sur C (ou la flèche du bas) et il se pose seul là où il est, même sur une pente (`descend()`). Chaque pied trouve son sol.
- **Vue libre** : V ou clic droit maintenu (sur téléphone, glisser depuis l'œil) et on regarde autour ; le vaisseau garde sa route. Lâché, l'œil revient derrière. Un appui court garde la vue libre jusqu'au suivant.
- **Rappel** : à pied, R (sur téléphone, la phrase elle-même) et le vaisseau vient tout seul, se pose devant soi et attend un moment, ailes battantes.
- **À pied** : toutes les dunes se remontent, lentement dans les faces raides, à grandes enjambées en descente ; immobile, on ne glisse plus.
- **Bruit** : des pas réguliers, un vaisseau près du sol ou un atterrissage s'entendent sous le sable ; immobile, à pas irréguliers ou haut dans le ciel, on n'attire rien. Une ligne de sable en haut de l'image le montre : elle saute à chaque pas, et une butte ambre y avance vers le milieu (nous) quand il vient.
- **Ver** : il vient de 4,6 km, sous une vague de sable qu'on voit arriver ; à 1,5 km il plonge, plus un bruit pendant cinq secondes ; si on ne bouge pas il jaillit à 2,7 km devant nous, se dresse, crie, puis replonge ; si on fait encore du bruit il jaillit à 1,2 km, ouvre la gueule et fond sur nous : noir, réveil près du vaisseau (`docs/ARCHITECTURE.md`, « The sandworm »).
- **Chevauchée** : une fois qu'il s'est montré, il repasse au ras du sable à côté de qui est à pied. Ne pas bouger tant que sa gueule n'est pas passée ; courir à son flanc ; E (sur téléphone, le bouton au crochet) au moment où passe le bord d'un grand anneau ; avancer pour grimper, tenir E quand il se secoue ; là-haut il va où l'on regarde, V le montre de loin, tenir E quand il veut replonger, C pour descendre. Chaque étape peut se rater. Au doigt, ses propres réglages : le regard suit le ver tant qu'on ne touche pas la vue, le pouce gauche à fond court, un cercle se ferme sur le bouton au crochet, qui ne s'allume que tant que le crochet tiendrait, et le ver fait demi-tour, deux fois au plus, pour qui a couru jusqu'à lui et l'a raté (`docs/ARCHITECTURE.md`, « On its back »).
- **Vitesse** : `Flight.rush`, de 0 à 1, dit à quel point on doit la sentir (rien sur les ailes, tout en piqué). La caméra, les grains de sable qui filent, le flou, le sillage et le vent le suivent. Rien de tout cela, sauf le son, en mouvement réduit.

- **À plusieurs** : « Jouer à plusieurs » donne un lien ; qui l'ouvre arrive dans le même désert (huit au plus). On se voit marcher, voler, et chevaucher **le même ver** (`docs/ARCHITECTURE.md`, « The others »). Le bouton n'apparaît que si `ONLINE`, dans `src/content/rooms.ts`, contient l'adresse du serveur.

| Fichier | Rôle |
|---|---|
| `server/` (nouveau) | le petit serveur Cloudflare : qui est là, qui mène le ver ; il ne garde rien |
| `src/experience/company/`, `src/net/Room.ts` (nouveaux) | les autres : ce qu'ils disent, ce qu'on en montre ; le ver mené par quelqu'un d'autre (`Echo.ts`) |
| `src/interface/Together.tsx`, `Names.ts` (nouveaux) | le lien à envoyer, les noms au-dessus des autres |
| `src/experience/craft/Power.ts` (nouveau) | ailes bloquées ou non (`locked`), collées à la coque ou non (`swept`), réacteurs allumés ou non (`jets`), seconde par seconde ; flammes |
| `src/experience/play/Flight.ts` | `choose()` décide du mode, `flap()` vole sur les ailes, `glide()` plane, `dive()` plonge, `descend()` se pose, `fly()` applique ; la coque sur un ressort (`settleDown()`) |
| `src/experience/play/Pilot.ts` (nouveau) | vole à la place du visiteur : mêmes ordres (`Wish`), même regard ; choisit où se poser |
| `src/experience/play/Walker.ts` | la marche : allure selon la pente, effort, enjambées, pas |
| `src/experience/play/Tremor.ts` | le bruit qu'on fait, et à quel point il s'en est rendu compte (`heed`) |
| `src/experience/play/Hunt.ts` (nouveau) | toute la mise en scène du ver, un acte après l'autre (`Deed`) ; tous les réglages en haut du fichier |
| `src/experience/play/Ride.ts` (nouveau) | la chevauchée : le passage, le crochet, le flanc, le dos, la chute ; tous les réglages de difficulté en haut du fichier, `RULES` : une ligne pour le clavier, une pour les pouces |
| `src/experience/worm/Worm.ts`, `shaders/worm.glsl.ts` (nouveaux) | le ver : squelette, mouvements, peau, ombre |
| `src/experience/worm/Swim.ts` (nouveau) | son chemin sur les dunes, et comment son corps le suit |
| `src/experience/worm/Hide.ts` (nouveau) | où est sa peau, et le bord de chaque grand anneau, lus dans le modèle de Blender |
| `src/experience/worm/Hooks.ts`, `shaders/hook.glsl.ts` (nouveaux) | les crochets, les cordes, et la silhouette qu'on voit de loin |
| `src/experience/worm/Teeth.ts`, `throat.bin` (nouveaux) | toutes ses dents, retaillées une par une d'après celles de Blender ; sur téléphone, celles de la gorge viennent de la liste `throat.bin` |
| `src/experience/worm/Veil.ts`, `shaders/veil.glsl.ts` (nouveaux) | le sable qui coule entre ses anneaux, le fond de sa gorge |
| `src/experience/worm/Lunge.ts` (nouveau) | le chemin par lequel il s'abat sur quelqu'un |
| `src/experience/world/Heave.ts` (nouveau) | le sable qu'il soulève, sa trace, son trou |
| `src/experience/world/spline.ts` (nouveau) | la courbe du sable entre deux points, la même sous les pieds et à l'image |
| `src/experience/particles/Storm.ts`, `Volutes.ts`, `shaders/storm.glsl.ts`, `volute.glsl.ts` (nouveaux) | la poussière, les jets, les blocs |
| `src/audio/Deep.ts`, `src/audio/sand/` | ce qu'on en entend, et les pas dans le sable |
| `production/web/make_sand_sound.py` (nouveau) | fabrique ces sons à partir de vrais enregistrements libres |
| `src/interface/SandLine.ts` (nouveau) | la ligne de sable qui montre le bruit et son approche, puis les anneaux qui passent |
| `src/experience/particles/Shiver.ts`, `shaders/shiver.glsl.ts` | les grains qui sautent sous les pieds |
| `src/experience/play/Legs.ts`, `craft/Reach.ts` (nouveaux) | les six pattes : où chaque pied se plante, comment la patte se plie pour l'atteindre |
| `src/experience/play/Controls.ts`, `Journey.ts` | touches et boutons (`Wish`), caméra, `Report` lu par l'interface et le son |
| `src/experience/particles/Rush.ts`, `shaders/rush.glsl.ts` (nouveaux) | le sable de l'air qui file à côté de soi, et quelques voiles au loin |
| `src/audio/Voice.ts` | sons ; nouveaux : `lock`, `free`, `ignite`, `blow` (le vent qui hurle avec la vitesse) |
| `src/interface/Cockpit.tsx`, `src/content/words.ts` | phrases et boutons, français et anglais |
| `src/experience/shaders/craft.glsl.ts`, `core/Post.ts` | flammes plus longues, leur lumière sur la coque, air qui tremble derrière ; trace de ce qui défile (`streak`) |

Tests passés sur cette version : jeu (ordinateur, téléphone, mouvement réduit), arrivée, chargement, rythme. Images regardées aussi dans Firefox et dans WebKit pour Linux, le moteur de Safari, ver compris : justes, aucun programme graphique en erreur. Jamais vérifié : la vitesse sur une vraie carte graphique, le vrai Safari d'un Mac ou d'un iPhone, les touches et le son ailleurs que dans Chromium.

### À valider par le propriétaire

- **Vue libre**, **rappel du vaisseau**, **dunes à pied** : faits et testés.
- **Monter à bord, sortir** : la caméra tourne autour du vaisseau au lieu de le traverser, et l'image ne saute plus à la fin.
- **On chevauche le ver** (étape 2) : fait et testé, à essayer. Sur téléphone, « très très dur » au premier essai : rendu plus jouable au pouce, à réessayer ; sur ordinateur, pas encore essayé, réglages inchangés. Les mots du propriétaire : « il faut que ça soit un défi quand même », et le ver « plus à ras » du sable (son axe est à 112 m sous les dunes).

Le ver qui sort du sable (étape 1) est validé, à garder tel quel : c'est celui de Blender, avec toutes ses dents, et de vrais bruits de sable ; on le voit venir de loin, il plonge, plus un bruit, puis l'explosion ; il n'apparaît que si on fait du bruit ; une jauge dit qu'il approche ; trop près, on meurt.

- **Jouer à plusieurs** (étape 1 du jeu) : fait et testé avec des joueurs simulés, jamais entre deux vraies machines. Le serveur est en ligne sur son compte Cloudflare (`dune-arrakis-rooms`), à essayer avec un ami, chacun sur son appareil.

### Ensuite, une chose à la fois

Le reste du vol est validé (ailes, plané, réacteurs, atterrissage, piqué ailes collées, pattes, vitesse, Maj en pleine montée), le nouveau désert aussi. La collision du vaisseau est mise de côté par lui : « on verra plus tard ».

Le site devient un jeu en ligne léger, à sa demande. Après « Jouer à plusieurs » :

1. Se parler : un vocal de proximité (parler fait du bruit, donc attire le ver).
2. Tirer avec le vaisseau, sur ses ennemis ou sur ses alliés.
3. La moissonneuse : exportée par le compte Blender sur la branche `blender` (`production/blender/exports/harvester`), elle attend le code qui saura la lire.
4. L'épice : exportée aussi (`production/blender/exports/spice`).
5. Les factions et les personnages, une fois faits par le compte Blender. Pas de « Paul » jouable, et des noms à nous avant d'ouvrir à tout le monde.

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

`npm run build`, puis `npx vite preview --port 4173`, puis `npm run test:play`, `test:arrival`, `test:loading`, `test:pace`, `test:worm`, et avec le serveur en marche `test:rooms` et `test:together` (détails dans `docs/ARCHITECTURE.md`, « Tests »). Trois navigateurs au plus en même temps sans carte graphique. Si un fichier de `public/assets/` apparaît, disparaît ou change de nom : `npm run assets:packs`. Si un nouveau ver arrive de Blender : `npm run assets:teeth`.

## Pour comprendre le projet

- `docs/ETAT_3D.md` sur `main` : à lire en premier, où en est chaque modèle 3D.
- `README.md` et `docs/ARCHITECTURE.md` sur `main` : le site.
- `docs/BLENDER_PIPELINE.md` sur `blender` : la fabrication du désert.
