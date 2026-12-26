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
- **Empreintes** : chaque pas reste dans le sable, à sa place et tourné comme la botte : les siens, ceux des autres, ceux des pilotes. Plus profonds en courant, rien sur la pierre. Le vent les referme en huit minutes (`docs/ARCHITECTURE.md`, « Steps stay in the sand »).
- **Le pas du vent** : à pied, C (sur téléphone, le bouton aux traces de pas) et on marche sans que rien n'entende sous le sable, même quand on ramasse la braise, même quand il est là et qu'il écoute. En échange : deux fois moins vite, à pas inégaux, et la main prend un tiers de moins. C encore, ou courir, et on est entendu de nouveau. La voix, elle, s'entend toujours.
- **Ver** : il vient de 4,6 km, sous une vague de sable qu'on voit arriver ; à 1,5 km il plonge, plus un bruit pendant cinq secondes ; si on ne bouge pas il jaillit à 2,7 km devant nous, se dresse, crie, puis replonge ; si on fait encore du bruit il jaillit à 1,2 km, ouvre la gueule et fond sur nous : noir, réveil près du vaisseau (`docs/ARCHITECTURE.md`, « The sandworm »).
- **Chevauchée** : une fois qu'il s'est montré, il repasse au ras du sable à côté de qui est à pied. Ne pas bouger tant que sa gueule n'est pas passée ; courir à son flanc ; E (sur téléphone, le bouton au crochet) au moment où passe le bord d'un grand anneau ; avancer pour grimper, tenir E quand il se secoue ; là-haut il va où l'on regarde, V le montre de loin, tenir E quand il veut replonger, C pour descendre. Chaque étape peut se rater. Au doigt, ses propres réglages : le regard suit le ver tant qu'on ne touche pas la vue, le pouce gauche à fond court, un cercle se ferme sur le bouton au crochet, qui ne s'allume que tant que le crochet tiendrait, et le ver fait demi-tour, deux fois au plus, pour qui a couru jusqu'à lui et l'a raté (`docs/ARCHITECTURE.md`, « On its back »).
- **Vitesse** : `Flight.rush`, de 0 à 1, dit à quel point on doit la sentir (rien sur les ailes, tout en piqué). La caméra, les grains de sable qui filent, le flou, le sillage et le vent le suivent. Rien de tout cela, sauf le son, en mouvement réduit.

- **Tirer** : en vol, clic gauche tenu ou F (sur téléphone, le bouton au viseur : le même pouce tire et vise). Deux canons sous le nez, huit coups par seconde ; trop chauds au bout de quatre secondes. Quatorze balles et un vaisseau fume, tourne et se pose tout seul ; il se répare en 15 secondes sur le sable. À pied, trois balles : noir, réveil près du vaisseau. **Chacun choisit son camp**, la couleur de la cape n'y est pour rien : quatre touches sur un allié bloquent les canons 20 secondes et tout le monde le voit. Les tirs s'entendent sous le sable, là où ils tombent (`docs/ARCHITECTURE.md`, « The guns » et « They shoot at one another »).
- **Les armes à pied** : le Ressac (rafales de trois), l'Aiguille (une balle à la fois, lunette, très loin), la Crécelle (très rapide, courte portée). X la prend ou la remet dans le dos, G ou la molette en change, A (Q sur un clavier anglais) recharge, clic ou F tire, clic droit ou V vise, Maj retient le souffle dans la lunette ; sur téléphone, des boutons. Les deux vraies mains la tiennent et la rechargent (tambour, boîte ou roue, levier, couvercle), chez soi comme chez les autres ; la braise se voit par les fentes et baisse avec les balles ; douilles et chargeurs vides tombent dans le sable. Quatre balles de Ressac, deux d'Aiguille (ou une dans la tête), six de Crécelle : noir. Un vaisseau les sent à peine. Dans le Sietch, elle reste dans le dos (`docs/ARCHITECTURE.md`, « The arms one carries »).
- **La moissonneuse** : à trois kilomètres au nord de l’ornithoptère, elle creuse l'épice et lève un grand panache qu'on voit de loin ; une phrase dit où elle est au premier vol. Seule l'heure dit où elle se trouve : la même pour tous, sans rien demander au serveur. On s'y cogne, elle pousse qui se tient devant, un vaisseau posé sur sa route s'écarte tout seul, les balles y font des étincelles sans l'abîmer. Quand le ver approche, ses gyrophares tournent et sa corne sonne ; il la laisse tranquille (`docs/ARCHITECTURE.md`, « The harvester »).
- **L'épice** : sur la plaine de la moissonneuse, et dans des **poches** qui jaillissent ailleurs. À pied dessus, E (sur téléphone, la phrase elle-même) : on s'accroupit et on voit sa propre main au-dessus du sable ; clic tenu (ou le doigt sur l'image) et elle prend une poignée, lâché, elle la range. Le sable pris manque pour de bon : un trou, un bourrelet, les bords qui coulent. V rapproche, et on la voit grain par grain. Le ver l'entend. Toutes les huit minutes, une poche de 600 g jaillit au même endroit pour tout le monde : gerbe, nuage, bruit, tache dans le sable, puis un filet de poussière qu'on voit de loin ; chacun y puise jusqu'à la dernière poignée. Ce qu'on porte est à l'abri des autres une fois à bord ; touché à pied, il passe à qui a tiré (sauf même camp) ; pris par le ver, il est perdu, et ce qui est à bord aussi si le vaisseau est avalé, en vol ou posé à moins de 110 m. La liste sur Tab dit qui a combien (`docs/ARCHITECTURE.md`, « The spice »).
- **Les deux camps** : les **Veilleurs** et les **Moissonneurs**. On choisit le sien avant d'entrer à plusieurs, et on en change en pause, seul ou à plusieurs ; la couleur de la cape ne dit rien. Le nom au-dessus de chacun dit « même camp » (vert) ou « autre camp » (ambre), et on est prévenu quand quelqu'un arrive ou change. Les premiers portent l'épice au bassin du Sietch, les seconds à la moissonneuse ; 2000 g et la manche est gagnée, puis une autre commence. On sort de son vaisseau près de là avec tout sur le dos, E pour donner. Les scores sont sur Tab. Le serveur n'a pas changé (`docs/ARCHITECTURE.md`, « Two sides »).
- **Le Sietch** : le rocher de Blender, à 1,8 km au nord du milieu du désert. On entre à pied par la faille, la cour, la grande porte (E, la même pour tous), la salle et son bassin. On s'y cogne, on y est éclairé par les lampes, les pas sonnent sur la pierre, le ver n'y entend rien. Un vaisseau ne traverse pas la roche et sait se poser dans la cour. Il se pose aussi sur la plateforme, à 45 m de haut dans la roche : au fond de sa grotte, une porte (E), un noir bref, et le monte-charge descend dans la cour ; E au pied pour remonter, ou pour l'appeler s'il est en haut. Les autres nous voient dedans. Seulement pour qui joue : la visite ne l'a pas (`docs/ARCHITECTURE.md`, « The sietch »).
- **La planète** : un bouton de la visite, « La planète ». On la voit de l'espace, on la fait tourner, on vise ou on touche une région, on la survole ; dans quatre d'entre elles (la Longue Houle, la Plaine du Gouffre, les Champs de braise, les Falaises du Creux) on descend jouer, le vaisseau posé là et ce que la région a de connu juste derrière lui. Les trois autres (le Rempart du nord, les Murs jumeaux, la Calotte blanche) ne se voient que d'en haut. Rien n'en est téléchargé avant qu'on la demande (`docs/ARCHITECTURE.md`, « The planet »).
- **Les habitants** : quinze nomades vivent dans le Creux (six sur téléphone) : des gardes à la grande porte et dans la faille, des porteuses d'eau, un ancien au bassin, quelqu'un qui prie, deux groupes qui parlent, des passants. Seule l'heure dit où ils sont : les mêmes pour tous. Ils s'écartent, tournent la tête, saluent, ouvrent la grande porte et la referment. On ne les télécharge qu'en approchant (`docs/ARCHITECTURE.md`, « Those who live in it »).
- **Les pilotes du jeu** : deux par camp, Sohane et Ildric chez les Veilleurs, Korvane et Maugre chez les Moissonneurs, chacun sa façon de voler. Seul ou à plusieurs, ils volent, se posent, ramassent la braise, la rapportent à leur camp (ça compte), fuient le ver, se battent entre eux. Ils laissent deux minutes et demie de calme à qui décolle, puis attaquent un seul à la fois, avec de longues pauses ; on peut les abattre. Tab dit « joué par le jeu ». À plusieurs, tout le monde voit les mêmes ; ils laissent la place quand des joueurs arrivent. Le serveur n'a pas changé (`docs/ARCHITECTURE.md`, « Those the game plays »).
- **Son corps** : à pied, on voit ses jambes, ses bras, sa cape et son ombre en regardant vers le bas. Les corps sont pleins : personne ne passe à travers quelqu'un d'autre ni à travers une coque.
- **À plusieurs** : « Jouer à plusieurs » donne un lien ; qui l'ouvre arrive dans le même désert (huit au plus). On se voit marcher, voler, et chevaucher **le même ver** (`docs/ARCHITECTURE.md`, « The others »). Le bouton n'apparaît que si `ONLINE`, dans `src/content/rooms.ts`, contient l'adresse du serveur.
- **Les Fremen** : chacun choisit le sien derrière « Jouer à plusieurs », avant d'entrer : la sentinelle, la porteuse d'eau ou l'ancien, et une couleur de cape parmi dix. On se voit debout dans le vrai désert devant son vaisseau, et on se fait tourner du doigt ou à la souris ; le choix est gardé pour la fois suivante. Les autres joueurs ont le corps des trois Fremen de Blender. Ils attendent, marchent, courent, tombent, s'accrochent au ver et s'y tiennent debout ; la tête suit le regard, les pieds se posent sur la pente, l'ombre est la vraie. Seul, on ne les télécharge que près d'un habitant du Creux ou d'un pilote du jeu à pied. Dans un vaisseau, on ne voit pas qui pilote : le verre ambré cache tout. Soi-même, vu de loin sur le ver, on reste la petite silhouette de `Hooks.ts`.
- **Qui est là** : Tab tenu (sur téléphone, un bouton) montre la liste : nom, personnage, couleur de cape, ce que chacun fait, à quelle distance et de quel côté.
- **Se parler** : huit appels (touches 1 à 8 ; sur téléphone, la bulle), chacun avec son sifflement, et un petit chat écrit (T). « Va là-bas » montre l'endroit qu'on regarde ; « Viens », « Suis-moi » et « Attends-moi » montrent où est celui qui appelle. Le serveur n'a pas changé : il fait passer sans savoir.
- **La voix** : B tenu pour parler, un appui pour laisser le micro ouvert ; sur téléphone, un bouton micro. On s'entend de près (tout jusqu'à 12 m, plus rien à 260 m), du côté où est l'autre. Le ver entend aussi : parler sans arrêt le réveille en 25 secondes environ. Micro fermé au départ, et refermé dès qu'on met en pause ou qu'on s'en va. La voix va directement d'un navigateur à l'autre, sans passer par le serveur ; quelques réseaux ne le permettent pas (`docs/ARCHITECTURE.md`, « They speak »).
- **Intro** : plus de choix de langue (celle du navigateur, l'autre reste en haut de la page). Un film part tout seul pendant le chargement, tourné dans le moteur du site avec le ver et la sentinelle du jeu : il arrive derrière elle, le sable saute sur ses bottes, silence, elle lève les yeux, il explose, il nous avale, noir complet ; puis d'un coup sa gueule se rouvre et nous projette dehors, et ce qu'on voit entre ses dents est le vrai site en direct (`docs/ARCHITECTURE.md`, « The opening »). Le son suit l'image dès le premier geste, aucun navigateur ne le permet avant. La ligne de progression en bas à droite n'existe plus. Le site a son icône : un soleil dont le cœur est une gueule.
- **Ver et piège** : il ne tourne plus en rond autour de quelqu'un que sa gueule ne peut plus atteindre, et on peut rappeler le vaisseau dès qu'elle est passée.

| Fichier | Rôle |
|---|---|
| `src/experience/play/Guns.ts`, `Harm.ts` (nouveaux) | les canons : viser, tirer, chauffer, ce que chaque balle rencontre ; ce que les tirs des autres nous font, et ce que coûte un tir sur son camp. Tous les réglages en haut des fichiers |
| `src/experience/particles/Bolts.ts`, `shaders/bolt.glsl.ts` (nouveaux) | les traînées, les étincelles, les éclairs |
| `src/audio/Shots.ts`, `src/interface/Sight.ts` (nouveaux) | leurs sons ; le viseur |
| `src/experience/arms/`, `shaders/arms.glsl.ts` (nouveaux) | les armes à pied : tous les réglages dans `kinds.ts` ; ce qu'on en fait (`Arms.ts`), leur forme (`Forge.ts`, `Shapes.ts`), comment on les tient (`Bearing.ts`), comment on les recharge, geste par geste (`Loading.ts`), ce qui tombe dans le sable (`Litter.ts`) |
| `src/experience/particles/Blaze.ts`, `shaders/blaze.glsl.ts` (nouveaux) | la flamme au bout du canon, dessinée à la finesse de l'écran |
| `src/audio/Arms.ts`, `src/interface/Reticle.tsx` (nouveaux) | leurs sons ; le viseur, la lunette, les balles qui restent |
| `src/experience/harvester/`, `shaders/harvester.glsl.ts`, `plume.glsl.ts`, `dug.glsl.ts` (nouveaux) | la moissonneuse : son chemin (`Rows.ts`), ses pièces, sa lumière, sa poussière, ses traces dans le sable |
| `src/audio/Works.ts` (nouveau) | ses moteurs, sa ferraille, sa corne |
| `src/experience/spice/`, `shaders/spice.glsl.ts`, `lens.glsl.ts` (nouveaux) | l'épice : les grains et leur lumière, le flou de photo, ce qu'il en reste sous la main ; les poches (`Pocket.ts` : où, quand, combien) et leur nuage (`Geyser.ts`) |
| `src/experience/play/Gather.ts`, `Scoop.ts`, `spice/Pit.ts`, `company/Handful.ts` (nouveaux) | s'accroupir, prendre, ratisser, porter, mettre à bord, livrer ; la main ; le sable qu'elle creuse ; ce qu'elle tient. Tous les réglages en haut des fichiers |
| `src/experience/company/Own.ts`, `Limbs.ts` (nouveaux) | son propre corps vu par ses yeux ; les corps pleins |
| `src/experience/sietch/`, `shaders/sietch.glsl.ts`, `src/audio/Rock.ts` (nouveaux) | le Sietch : sa pierre et sa lumière, où l'on marche, le sable autour, sa porte, la plateforme (`Deck.ts`) et le monte-charge (`Hoist.ts`) ; ce qu'on y entend |
| `src/experience/planet/`, `shaders/planet.glsl.ts`, `src/interface/Chart.tsx`, `src/content/regions.ts` (nouveaux) | la planète de l'espace : sa boule et ses régions, sa caméra, son image ; les noms et les doigts ; ce qu'on dit de chaque région et où l'on s'y pose |
| `src/content/folk.ts`, `src/experience/folk/`, `src/audio/Folk.ts` (nouveaux) | les habitants : qui, leur ronde, ce que chaque écran y ajoute, ce qu'ils coûtent au plus (`COSTS`) ; leur murmure |
| `src/content/pilots.ts`, `src/experience/folk/Crew.ts`, `Flyer.ts` (nouveaux) | les pilotes du jeu : noms et styles ; combien ils sont, qui les mène, le calme qu'ils laissent (`MANY`, `CALM`) ; ce que chacun cherche et comment il tire (`SHOOTS`, `FIGHTS`) |
| `src/content/camps.ts`, `src/experience/play/Tally.ts` (nouveaux) | les deux camps, combien pour gagner ; les comptes sans serveur |
| `src/audio/Hand.ts`, `Spout.ts` (nouveaux) | la main dans le sable ; le jaillissement |
| `server/` (nouveau) | le petit serveur Cloudflare : qui est là, qui mène le ver ; il ne garde rien |
| `src/experience/company/`, `src/net/Room.ts` (nouveaux) | les autres : ce qu'ils disent, ce qu'on en montre ; le ver mené par quelqu'un d'autre (`Echo.ts`) |
| `src/experience/company/Fremen.ts`, `Cast.ts` (nouveaux), `Figure.ts` | leur corps : gestes, pieds, regard, matière ; lequel des trois, chargé à la demande ; où il est, et son ombre |
| `src/experience/company/Hands.ts` (nouveau) | leurs mains : les quinze os de chacune, rendus au chargement ; comment elle se tient (`HOLDS`), l'avant-bras qui tourne avec elle |
| `src/interface/Together.tsx`, `Names.ts` (nouveaux) | le lien à envoyer, les noms au-dessus des autres |
| `src/content/looks.ts`, `src/interface/Wardrobe.tsx`, `src/experience/company/Mirror.ts` (nouveaux) | les trois Fremen et les dix couleurs de cape ; les boutons pour choisir ; soi-même debout devant son vaisseau |
| `src/interface/Roll.tsx` (nouveau) | la liste de qui est là |
| `src/interface/Talk.tsx`, `src/content/calls.ts`, `src/audio/Calls.ts` (nouveaux) | les appels, le chat, les sifflements |
| `src/audio/Speech.ts`, `src/net/Lines.ts`, `src/interface/Mouth.tsx` (nouveaux) | la voix : le micro, ce qu'on entend des autres et d'où ; la liaison directe entre deux joueurs ; les petits dessins |
| `src/interface/Film.tsx`, `teeth.ts`, `src/styles/film.css`, `src/audio/Reel.ts`, `src/assets/film/` (nouveaux) | l'intro : le film, les dents posées par-dessus le site quand la gueule se rouvre, leur son |
| `production/web/make_film.mjs`, `film/`, `make_film_sound.py` (nouveaux) | tournent le film dans le site construit, plan par plan (`film/shots.js`), le montent, et font son son |
| `production/web/make_icon.mjs` (nouveau) | dessine l'icône |
| `src/experience/craft/Power.ts` (nouveau) | ailes bloquées ou non (`locked`), collées à la coque ou non (`swept`), réacteurs allumés ou non (`jets`), seconde par seconde ; flammes |
| `src/experience/play/Flight.ts` | `choose()` décide du mode, `flap()` vole sur les ailes, `glide()` plane, `dive()` plonge, `descend()` se pose, `fly()` applique ; la coque sur un ressort (`settleDown()`) |
| `src/experience/play/Pilot.ts` (nouveau) | vole à la place du visiteur : mêmes ordres (`Wish`), même regard ; choisit où se poser |
| `src/experience/play/Walker.ts` | la marche : allure selon la pente, effort, enjambées, pas |
| `src/experience/world/Prints.ts`, `shaders/print.glsl.ts` (nouveaux) | les empreintes : lesquelles on garde, combien de temps ; la forme d'une botte dans le sable et sa lumière |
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

Le choix du Fremen, la couleur de la cape, la liste sur Tab et la voix sont validés à deux (« Tout marche »).

Tests passés sur cette version : jeu (ordinateur, téléphone, mouvement réduit), arrivée, chargement, rythme. Images regardées aussi dans Firefox et dans WebKit pour Linux, le moteur de Safari, ver et Fremen compris : justes, aucun programme graphique en erreur. Jamais vérifié : la vitesse sur une vraie carte graphique, le vrai Safari d'un Mac ou d'un iPhone, les touches et le son ailleurs que dans Chromium.

### Les noms

Le propriétaire a demandé des noms à nous. Partout où un joueur lit : la planète et le jeu s'appellent **Ocrane** (« Le sable écoute »), le ver **le Gouffre**, l'épice **la braise**, l'ornithoptère **le martinet**, le Sietch **le Creux**, un Fremen **un nomade**. Dans le code, les fichiers et cette page, les anciens noms restent (`docs/ARCHITECTURE.md`, « Names »). Ne plus écrire les anciens dans `src/content/words.ts`.

Les pierres du titre écrivent OCRANE : celles de la branche `blender` (`production/blender/exports/letters`), posées avec leur code. À faire ensuite par le compte Blender : des formes et des couleurs à nous pour le ver, les tenues, le vaisseau.

### À valider par le propriétaire

- **Vue libre**, **rappel du vaisseau**, **dunes à pied** : faits et testés.
- **Monter à bord, sortir** : la caméra tourne autour du vaisseau au lieu de le traverser, et l'image ne saute plus à la fin.
- **On chevauche le ver** (étape 2) : fait et testé, à essayer. Sur téléphone, « très très dur » au premier essai : rendu plus jouable au pouce, à réessayer ; sur ordinateur, pas encore essayé, réglages inchangés. Les mots du propriétaire : « il faut que ça soit un défi quand même », et le ver « plus à ras » du sable (son axe est à 112 m sous les dunes).

Le ver qui sort du sable (étape 1) est validé, à garder tel quel : c'est celui de Blender, avec toutes ses dents, et de vrais bruits de sable ; on le voit venir de loin, il plonge, plus un bruit, puis l'explosion ; il n'apparaît que si on fait du bruit ; une jauge dit qu'il approche ; trop près, on meurt.

- **Les mains** : chaque doigt plie pour lui-même, le pouce se referme, le poignet ne s'étrangle plus, le bâton et la jarre restent dans la main : à regarder.
- **Les trois armes à pied** : faites et testées avec des joueurs simulés, à essayer, seul puis à deux. Leurs noms sont proposés, pas décidés.
- **Icône, ligne de progression enlevée** : à regarder.
- **Se parler à plusieurs** (appels et chat écrit) : fait et testé avec des joueurs simulés, à essayer à deux.
- **Le ver ne prend plus personne au piège** : fait et testé, à essayer.
- **Le camp séparé de la couleur** : en jouant à deux, il a tiré sur une amie en rouge, lui en blanc, et ils étaient du même camp ; on choisit maintenant son camp en clair. Fait et testé, à essayer à deux.
- **Son corps, la main sans zoom, les corps pleins, le Sietch, les deux camps** : faits et testés avec des joueurs simulés, à essayer, seul puis à deux.
- **Les empreintes et le pas du vent** : demandés par lui (« j'aimerais bien que quand on marche dans le sable on ait les empreintes de nos pas », « qu'on puisse faire la marche des sables au choix ») ; le nom « pas du vent » est une proposition.
- **Les noms à nous et la planète** : demandés par lui (« pour la planete occupe en toi pour les noms etc ») ; faits et testés, à regarder ; les pierres OCRANE aussi.
- **Le Sietch réparé** (sol noir derrière la grande porte, roche dans le ciel, tissus en gros carrés) et **sa plateforme** (« on aurait pu se poser sur la plateforme et pouvoir rentrer dans sietch par la plateforme ») : faits et testés, à essayer.
- **Les habitants du Creux** : faits et testés, à regarder et à écouter ; leur coût reste à mesurer sur son Mac avec `#stats`.
- **Les pilotes du jeu** : faits et testés avec des joueurs simulés, à essayer, seul puis à deux : la difficulté des attaques est à juger en jouant ; leur coût reste à mesurer sur son Mac avec `#stats`.
- **Le rectangle autour de la moissonneuse** (vu sur son Mac) : corrigé, à regarder sur ce Mac.
- **L'épice à bord d'un vaisseau avalé** : perdue maintenant, comme demandé.

Le tir et la moissonneuse sont validés (« Tir et moissonneuse validés »), l'épice aussi (« L'épice c'est validé »).

L'intro est validée (« Intro validée ») : la sentinelle devant le ver, avalé une seule fois, noir, la gueule se rouvre sur le site. À garder telle quelle.

Le jeu à plusieurs (étape 1) est essayé entre deux vraies machines : « le mode multijoueur, il marche bien ». Le serveur est en ligne sur son compte Cloudflare (`dune-arrakis-rooms`).

De vraies mesures, sur son Mac (M3), en 1696 × 943 à 42 % : 37 images par seconde en vol au milieu des anneaux du ver, 36 à 40 à pied devant la moissonneuse, 22 en vol au-dessus d'elle. C'est sous les 40 à 60 demandées. Le nuage de la moissonneuse a été allégé depuis (4,6 fois moins de travail en rendu logiciel, `RAYS` dans `Plume.ts`) : à mesurer de nouveau chez lui avec `#stats`.

### Ensuite, une chose à la fois

Le reste du vol est validé (ailes, plané, réacteurs, atterrissage, piqué ailes collées, pattes, vitesse, Maj en pleine montée), le nouveau désert aussi. La collision du vaisseau est mise de côté par lui : « on verra plus tard ».

Le site devient un jeu en ligne léger, à sa demande. Après « Jouer à plusieurs », le chat écrit et la voix :

1. Ses retours sur le Sietch et les deux camps. Pas de « Paul » jouable, et des formes à nous avant d'ouvrir à tout le monde.
2. Le nouveau Gouffre de Blender (branche `blender`, `production/blender/exports/gouffre` ; `docs/ETAT_3D.md`, « Le Gouffre, pour le code ») : une coquille en spirale et neuf bras, à la place du ver. Ses mots : « Gouffre après les armes ». La chasse, la chevauchée, le jeu à plusieurs, le film de l'intro et l'icône en dépendent : lui demander ce qu'il garde avant de commencer.
3. La planète : du sol pour les trois régions qui n'en ont pas encore.

### Ce que le propriétaire a demandé, toujours valable

- Une tâche à la fois, terminée et testée. Puis lui dire « teste » et attendre son OK avant la suivante.
- Lui dire ce qui est fait et attendre sa validation avant chaque commit et chaque push. Un accord ne vaut que pour le travail décrit juste avant.
- Commits à son nom (`estebanbaigts`, même adresse noreply que ses commits dans `git log`), sans mention de Claude. Pas de réécriture d'historique, pas de force push.
- Lui parler en français, simplement, avec des images ou des films dès que possible.
- La qualité de Blender dans le site, et 40 à 60 images par seconde.
- Son toujours actif, sans bouton pour le couper ; il démarre dès que le navigateur l'autorise, au premier geste (il n'y a plus de choix de la langue). Pas de barre de progression sous les km/h.
- Rien de copié des films : ni musique, ni logos, ni plans, ni assets.
- Ne jamais présenter un rendu logiciel comme une mesure sur une vraie carte graphique.

### Vérifier

`npm run build`, puis `npx vite preview --port 4173`, puis `npm run test:play`, `test:arrival`, `test:loading`, `test:pace`, `test:worm`, `test:harvester`, `test:spice`, `test:steps`, `test:sietch`, `test:folk`, `test:pilots`, `test:chart`, `test:film`, et avec le serveur en marche `test:rooms`, `test:together`, `test:voice`, `test:guns`, `test:arms` et la fin de `test:spice` (détails dans `docs/ARCHITECTURE.md`, « Tests »). Trois navigateurs au plus en même temps sans carte graphique. Un essai qui appuie sur des touches passe par `tests/still.mjs` : sans écran, une souris vraiment capturée fait attendre chaque touche plusieurs secondes. Si un fichier de `public/assets/` apparaît, disparaît ou change de nom : `npm run assets:packs`. Si un nouveau ver arrive de Blender : `npm run assets:teeth`.

## Pour comprendre le projet

- `docs/ETAT_3D.md` sur `main` : à lire en premier, où en est chaque modèle 3D.
- `README.md` et `docs/ARCHITECTURE.md` sur `main` : le site.
- `docs/BLENDER_PIPELINE.md` sur `blender` : la fabrication du désert.
