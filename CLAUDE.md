# Travail à deux comptes Claude

Deux comptes Claude travaillent sur ce projet en même temps : un « compte Blender » et un « compte code ». Si la personne ne t'a pas dit lequel tu es, demande-le avant de modifier quoi que ce soit. Un seul compte peut prendre les deux rôles si elle le demande : il suit alors les règles des deux colonnes, chacune sur sa branche.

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

## Passation : où en est tout (1er janvier 2027)

Écrite à la demande du propriétaire, pour qu'un autre compte Claude puisse continuer le code et Blender, même au milieu d'un travail. À lire en premier, à tenir à jour à chaque envoi.

### Le code (`main`)

En ligne et testé : tout ce que décrit « Reprise du code » plus bas. Les derniers arrivés, le 27 décembre : la boussole, les sons du martinet, la main qu'on voit prendre la braise, puis **la Lame et la Rafale** (la moto et la machine à quatre patins) ; le 28 : **la carte**, les armes sur 1, 2 et 3, la roue des phrases sur N, puis **le nouveau martinet** ; le 29 : **la Lame et la Rafale repeintes, et leurs canons**, puis **le jour et la nuit** ; le 30 : **la raie et l'Enclume**, **les quinze pilotes**, puis **la partie ouverte à dix contre dix** ; le 31 : **l'Enclume refaite et validée**, puis **le vent et le ciel couvert** ; le 1er janvier : **la tempête de sable**. À essayer par le propriétaire. Le 29 : à pied, une balle part même dans un navigateur qui ne joue aucun son.

Deux sessions de code travaillent en même temps, toutes les deux sur `main` : `git fetch` avant tout, et regarder `git log`.

**En cours** dans la session « Jeu à sortir sur Windows et Mac » :

- **Le nouvel affichage du jeu**, d'après une maquette validée par le propriétaire (« Yes »), morceau par morceau, il essaie chacun avant le suivant. La boussole est faite. Le score en haut à droite et la solidité en bas à gauche (14 crans pour le vaisseau, 3 pour soi, un par balle) aussi, le 28 décembre, ainsi qu'**une seule action au centre en bas et un seul message à la fois** (sur téléphone, la ligne du bruit ne passe plus sur les phrases), le tout sans avoir pu revoir la maquette, restée dans l'autre session. Tout est fait : il doit l'essayer.
- **La carte** (touche M) et **les touches plus simples** (les armes sur 1, 2 et 3, la roue sur N), demandées par lui : faites, testées, et réunies le 28 décembre avec la Lame et la Rafale, qui sont sur la carte et la boussole. Il doit les essayer (« À valider », plus bas).
- **Une version à installer sur Windows et Mac** : pas commencée. Il y manquera un écran titre, des réglages (souris, touches, qualité) et la manette.

**En cours** dans la session « Code Orcane, ajouts model blender » : les machines et les modèles de Blender, dans l'ordre plus bas.

La suite, dans l'ordre :

1. **Les machines de Blender dans le jeu**, demandées par le propriétaire (« rajouter le vaisseau, la moto et le quad dans le jeu, y aura deux autres vaisseaux à mettre dans le jeu quand Blender aura fait les animations », puis « ajoute le nouveau modèle du martinet stp »).
   - **La Lame et la Rafale : faites** (`src/experience/rides/`, `docs/ARCHITECTURE.md`, « The machines of the sand », `npm run test:rides`). Repeintes et armées le 29 : leurs `.glb` sont copiés tels quels de `production/blender/exports/rides/` dans `public/assets/models/rides/`, leurs tirs suivent `guns.js` du même dossier (`src/experience/rides/Cannon.ts`). Il en reste une question au propriétaire : aujourd'hui elles attendent près du martinet, faut-il les gagner, ou pouvoir les rappeler ?
   - **Le nouveau martinet : fait**, le 28 décembre (`src/experience/craft/`, `docs/ARCHITECTURE.md`, « The open desert ») : la forme, les matières et les mouvements de Blender, deux pattes, un battement lent qu'on entend coup par coup ; la façon de piloter n'a pas changé. Ses `.glb` sont copiés tels quels de `production/blender/exports/martinet/` dans `public/assets/models/martinet/` ; l'ancien ornithoptère est enlevé. Il doit l'essayer, et son coût est à mesurer avec `#stats`.
   - **La raie et l'Enclume : faites**, le 30 décembre (`src/experience/ships/`, `docs/ARCHITECTURE.md`, « The Ray and the Anvil », `npm run test:ships`), demandées avant la météo (« tu peux ajouter l'enclume et la raie avant stp »). Leurs `.glb` sont copiés tels quels de `production/blender/exports/ships/` dans `public/assets/models/ships/`. Il doit les essayer, seul puis à deux ; leur coût est à mesurer avec `#stats`. Choisi sans lui, à lui dire : une Enclume et deux raies pour tout le monde, une seule personne par barre, l'Enclume ne craint rien, le martinet ne se pose pas sur son pont. Essayée le 30 : « je peux ni conduire l'enclume ni aller sur le toit […] a l'interrieur ya enormeent de bug de texture ». Le monte-charge marchait mais rien ne le montrait, et la cale du fichier de Blender, faite pour être vue de dehors, est creuse de près : la cale est maintenant construite dans le code (`Hold.ts`), avec un monte-charge éclairé, une vraie barre et des phrases. Un essai fait tout le chemin à pied, avec les touches (`npm run test:ships`, partie `way`) : ne plus poser un joueur au bon endroit pour dire que ça marche.
2. **Les armes à pied de Blender à la place des actuelles**, demandé par lui (« faudra remplacer les modèles d'armes actuels par ceux de Blender »). Leurs `.glb` sont envoyés depuis le 29 décembre (`d296ac7`, `production/blender/exports/arms/`), mode d'emploi dans `docs/ETAT_3D.md` de la branche `blender`, « Les armes à pied, pour le code » ; pas encore dans le jeu. Leurs sons sont déjà dans le jeu. Mains, viseur, bouche, chargeur et levier sont aux mêmes places : la forme change (`src/experience/arms/Forge.ts`, `Shapes.ts`), pas les gestes.
3. **Météo dynamique et temps accéléré** : demandé par le propriétaire au compte Blender (« serait bien »), puis au compte code le 29 décembre, **en premier** (« il faudrait absolument rajouter la météo dynamique et le temps en x2 dans le jeu pour avoir la nuit et le jour »). Dans cet ordre, il essaie chacun avant le suivant :
   - **Le jour et la nuit : faits** (`src/experience/lighting/`, `docs/ARCHITECTURE.md`, « A day of forty minutes », `npm run test:sky`). « Jour en 40 minutes » : c'est lui qui a choisi.
   - **Le vent et le ciel couvert : faits**, le 31 décembre (`src/experience/weather/`, `docs/ARCHITECTURE.md`, « The weather », `npm run test:weather`), avec les nuages qui passent. À essayer par lui avant la suite.
   - **La tempête de sable : faite**, le 1er janvier (`Tempest.ts`, `Front.ts`, `shaders/tempest.glsl.ts`, même page, « The sandstorm »). À essayer par lui avant la suite.
   - **La pluie et l'orage**, puis **ce qui tue** : la tempête « avec du feu », et la chaleur « ultra élevée qui peut nous tuer si exposé trop longtemps » ; prévenir d'abord, et qu'on puisse s'abriter au Creux ou dans son vaisseau. Le même temps pour tous : se servir de l'heure du jeu (`hour` de `Experience`), comme le soleil.
4. **La fluidité** : mesures à refaire sur son Mac avec `#stats` (chiffres plus bas).
5. **La planète** : du sol pour les trois régions qui n'en ont pas.

**La branche `multijoueur`** (rouverte le 30 décembre à sa demande) est réunie avec `main` depuis le même jour, à sa demande (« Mettre bots en ligne ») : les quinze pilotes et la voix qui protège l'adresse IP sont en ligne. Puis, demandé par lui le même jour : **rejoindre une partie ouverte sans lien, jusqu'à vingt joueurs, dix contre dix** (`npm run test:open`, `docs/ARCHITECTURE.md`, « An open game »), en ligne à sa demande (« Mettre 10v10 en ligne ») : le serveur d'abord (30 décembre, version `08e61ced`), puis le site. L'offre gratuite de Cloudflare tient environ 2 h 45 par jour d'une partie pleine, toutes parties réunies.

### Blender (branche `blender`)

Sa page de reprise est le `CLAUDE.md` de la branche `blender` (`git show origin/blender:CLAUDE.md`), et l'état de chaque modèle est dans `docs/ETAT_3D.md` de cette branche. Vu d'ici, le 29 décembre :

1. **Le nouveau martinet** : envoyé, et mis dans le jeu le 28 décembre.
2. **La raie et l'Enclume** : refaites et envoyées le 28 décembre (`361a9bd`), et mises dans le jeu le 30.
3. **La Lame et la Rafale** : repeintes (`84903cf`) et leurs tirs (`270c283`), envoyés et mis dans le jeu le 29 décembre.
4. **Les trois armes à pied** : envoyées (`d296ac7`). **Le Rempart du nord** (`29a2248`) et **les Murs jumeaux** (`67b9ba5`), deux régions de la planète, aussi : pas encore dans le jeu.
5. Ce dont le code a besoin dans chaque `.glb` : pièces qui bougent séparées et nommées, mètres, y vers le haut, l'avant vers +z, une version pour téléphone, et leur page « pour le code » dans `docs/ETAT_3D.md`.
6. Le ménage de `public/assets/` sur `main` : `models/sandworm/` (15 Mo) et `sound/` sauf `air.mp3` ne sont plus lus par rien.

### Comment travailler ici sans se tromper

- Rester sur `main` : le propriétaire ne veut pas d'autre branche sans qu'on lui demande. Redit le 28 décembre (« tu commit que sur main pas ailleurs avec mon github à chaque fois ») : même quand les réglages d'une session nomment une branche `claude/…`, le code se commite et s'envoie sur `main`. Il ne veut voir que son nom sur GitHub, ni co-auteur, ni lien de session.
- Une machine neuve n'a ni carte graphique ni écran. Pour une image en pleine finesse depuis `window.__ARRAKIS__` (`X`) : `X.pace.share = X.pace.scale = 1; X.frame = ''; X.renderer.setPixelRatio(1); X.renderer.setSize(L, H, false); X.camera.aspect = L / H; X.sizeTargets(); X.temporal.reset()`, puis quelques `X.run`. Un son ne s'écoute pas ici, il se mesure : c'est le propriétaire qui écoute.
- Les essais longs (`loading`, `arrival`, `pace`) se lancent seuls, `chart` partie par partie, les autres à trois au plus. `together` aussi se lance seul, partie par partie, et les deux parties d'`open` l'une après l'autre : elles se prennent des places dans la même partie ouverte. Le serveur des salles : `npm --prefix server run dev`. Remettre en ligne le vrai serveur touche les joueurs : demander avant. Il se fait depuis son Mac, connecté au compte Cloudflare dont les adresses finissent par `desert-partage.workers.dev` (le vérifier avec `npx wrangler deployments list`, il en a un autre), avec Node 22 ou plus. Attendre une minute avant d'essayer une partie ouverte : une salle créée pendant l'envoi garde l'ancien code et répond « 1101 » jusqu'à l'envoi suivant.
- **La limite de la semaine** : le propriétaire veut que tout soit sauvé avant l'arrêt (« quand tu vois que t'as 98 % … mets à jour les repos et fais des claude.md pour main et blender »). Claude ne voit pas ce chiffre : c'est lui qui le dit. Donc tenir cette page et celle de `blender` à jour à chaque envoi, et envoyer souvent : une machine de cloud s'efface, ce qui n'est pas poussé est perdu.
- Après un envoi : attendre la fin de « site.yml », puis regarder le vrai site, https://ocrane.fr/ (le domaine du propriétaire, donné le 29 décembre ; le dépôt, renommé, est sur https://github.com/estebanbaigts/Ocrane). Le serveur des salles n'accepte que les adresses de `DOORS`, dans `server/src/index.js`.

## Reprise du code : le détail

Le compte Blender a codé le vol jusqu'ici, puis le propriétaire a demandé d'arrêter et de passer le code au compte code. Retirer chaque point de cette section une fois qu'il est fait et validé.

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
- **Le Gouffre** : la coquille de Blender, haute de 1 600 m, et ses neuf bras, à la place du ver. Il vient de 4,6 km, sous une vague de sable d'où dépasse sa pointe qui tourne ; à 1,5 km il plonge, plus un bruit pendant six secondes et demie, et le sable se met à tourner ; si on ne bouge pas il se visse hors d'un entonnoir à 2,1 km devant nous, s'ouvre, crie, regarde, puis rentre et le sable se referme ; qui fait du bruit pendant ce temps voit un bras s'abattre devant lui ; qui en fait dans le silence est pris : il sort tout près, un bras l'attrape et le porte à sa gueule, noir, réveil au Creux (`docs/ARCHITECTURE.md`, « The Gouffre »).
- **On ne grimpe pas sur le Gouffre** : décidé par le propriétaire (« pour grimper le gouffre on peut pas impossible, donc fais rien sur ca »). L'ancien ver et sa chevauchée sont enlevés du code. Qui se tient là où le Gouffre sort descend avec le sable.
- **Vitesse** : `Flight.rush`, de 0 à 1, dit à quel point on doit la sentir (rien sur les ailes, tout en piqué). La caméra, les grains de sable qui filent, le flou, le sillage et le vent le suivent. Rien de tout cela, sauf le son, en mouvement réduit.

- **Le jour et la nuit** : dans le jeu, une journée dure 40 minutes, 25 de jour et 15 de nuit, la même pour tous, sans le serveur. Aube, plein midi, crépuscule, puis une nuit bleue avec les étoiles et une pleine lune à nous, qui fait les ombres à la place du soleil. La nuit, le phare de la Lame et de la Rafale, celui du martinet réveillé, les projecteurs de la moissonneuse et chaque tir éclairent vraiment le sable, la roche et la poussière ; le jour, rien n'est allumé et ça ne coûte rien. La visite garde son matin ; quand on entre, les heures défilent en six secondes jusqu'à la vraie. La salle du Creux garde sa lumière. Pour essayer une heure : `?hour=22.5` dans l'adresse (le soleil sort à 5 h et s'en va à 20 h), avec `&clock=0` pour l'arrêter ; tous les essais l'arrêtent.
- **Le temps qu'il fait** : ciel clair, nuages qui passent, vent fort, ciel couvert ou tempête de sable, huit minutes chacun, dans un ordre différent chaque jour ; seule l'heure le dit, donc le même pour tous, sans le serveur. Les nuages sont en volume, leur ombre glisse sur les dunes et sur nous. Ciel couvert : plus d'ombres, la nuit plus de lune. Vent fort : la poussière cache le loin (on voit à 3,4 km), le sable court au sol, les crêtes fument, il hurle ; à pied on avance un cinquième moins vite contre lui, un peu plus vite avec lui, il couvre la moitié du bruit des pas et de la main sous le sable, et les empreintes s'effacent quatre fois plus vite. Le vol ne change pas. Une phrase le dit quand il change. Rien de tout cela dans la visite, ni dans la salle du Creux. Pour essayer : `?weather=wind`, `overcast`, `clouds`, `storm` ou `clear` dans l'adresse (`docs/ARCHITECTURE.md`, « The weather »).
- **La tempête de sable** : un mur d'un kilomètre de haut se lève à l'ouest, traverse tout le désert à 100 km/h et s'en va à l'est ; une fois par jour du jeu, la même pour tous. On la voit de partout, elle gronde de loin, le vent tombe juste avant, puis trois minutes dedans : plus de soleil, on voit à 70 mètres, le sable claque, l'image tremble un peu. Elle ne tue pas, elle cache : les pilotes du jeu ne voient ni ne tirent au travers, les noms disparaissent, et le Gouffre n'entend presque plus nos pas. Rien n'en entre dans la salle du Creux ni dans la cale de l'Enclume. La carte montre où elle est. Une phrase à son lever, une quand elle frappe, une quand elle s'éloigne.
- **La Lame et la Rafale** : la moto et la machine à quatre patins de Blender attendent à côté du martinet au départ, et devant la faille quand on se réveille au Creux. À pied, E à côté (sur téléphone, la phrase) et on monte ; Z avance, S freine puis recule, elle va où l'on regarde ou se tourne avec Q et D ; E et elle freine, puis on descend. 115 et 100 km/h, des sauts sur les grandes dunes, un sillon par patin, du sable projeté, leurs vrais sons. On s'y cogne, on n'entre pas dans la roche, trois balles nous en arrachent. Clic gauche tenu ou F (sur téléphone, le bouton au viseur) et leurs deux canons tirent, droit devant ou presque : une rafale de vingt balles pour la Lame, de treize pour la Rafale, puis ils rougissent et refroidissent une seconde. Trois balles couchent quelqu'un, dix-neuf (Lame) ou douze (Rafale) abattent un vaisseau. Le Gouffre entend le moteur, pas une machine arrêtée : à fond, il sort trop tard et nous rate ; si on traîne, il nous prend. **C'est voulu** par le propriétaire (« tant mieux s'il le rate ») : ne pas le rendre plus rapide. La boussole montre la plus proche. Les autres nous voient rouler et entendent passer (`docs/ARCHITECTURE.md`, « The machines of the sand »).
- **La raie et l'Enclume** : l'Enclume, un porteur de soixante mètres, se tient dans le désert à 360 m du départ, la porte ouverte, deux raies sur son pont. À pied par la rampe ; dans la cale, entre les caisses, E et le monte-charge éclairé du fond mène au pont, juste devant la barre ; E derrière la roue, sous la lampe ambre, et on tient l'Enclume ; E à côté d'une raie et on est dedans. À chaque endroit une phrase dit où aller. E encore et on lâche la barre, même en vol : elle attend sur place. **La raie** va où l'on regarde, 250 km/h, rase les dunes toute seule ; Espace monte, C pose (sur le pont si on en est près, même en vol), clic ou F tire, Maj pique avec sa queue ; quatorze balles et elle tombe, réveil au Creux. **L'Enclume** ferme ses portes, monte sur ses réacteurs, 95 km/h, clic tire ses six tourelles l'une après l'autre, C et elle se cherche du sable plat ; rien ne l'abîme. Qui est dessus voyage avec elle, et rien ne l'entend sous le sable. Les mêmes pour tous ; une seule personne à chaque barre (`docs/ARCHITECTURE.md`, « The Ray and the Anvil »).
- **Tirer** : en vol, clic gauche tenu ou F (sur téléphone, le bouton au viseur : le même pouce tire et vise). Deux canons sous le nez, huit coups par seconde ; trop chauds au bout de quatre secondes. Quatorze balles et un vaisseau tombe en flammes et s'écrase, la braise à bord brûle ; vide et posé, il se répare en 15 secondes. À pied, trois balles : on tombe, et on se voit tomber. Réveil au Creux, sur la plateforme, un martinet devant soi (ou au point de départ si le Creux n'est pas encore là) ; pareil après le Gouffre (`docs/ARCHITECTURE.md`, « They die »). **Chacun choisit son camp**, la couleur de la cape n'y est pour rien : quatre touches sur un allié bloquent les canons 20 secondes et tout le monde le voit. Les tirs s'entendent sous le sable, là où ils tombent (`docs/ARCHITECTURE.md`, « The guns » et « They shoot at one another »).
- **Les armes à pied** : le Ressac (rafales de trois), l'Aiguille (une balle à la fois, lunette, très loin), la Crécelle (très rapide, courte portée). 1, 2 et 3 les prennent, la même touche encore la remet dans le dos, la molette en change, A (Q sur un clavier anglais) recharge, clic ou F tire, clic droit ou V vise, Maj retient le souffle dans la lunette ; sur téléphone, des boutons. Les deux vraies mains la tiennent et la rechargent (tambour, boîte ou roue, levier, couvercle), chez soi comme chez les autres ; la braise se voit par les fentes et baisse avec les balles ; douilles et chargeurs vides tombent dans le sable. Quatre balles de Ressac, deux d'Aiguille (ou une dans la tête), six de Crécelle : noir. Un vaisseau les sent à peine. Dans le Sietch, elle reste dans le dos (`docs/ARCHITECTURE.md`, « The arms one carries »).
- **La moissonneuse** : à trois kilomètres au nord de l’ornithoptère, elle creuse l'épice et lève un grand panache qu'on voit de loin ; une phrase dit où elle est au premier vol. Seule l'heure dit où elle se trouve : la même pour tous, sans rien demander au serveur. On s'y cogne, elle pousse qui se tient devant, un vaisseau posé sur sa route s'écarte tout seul, les balles y font des étincelles sans l'abîmer. Quand le ver approche, ses gyrophares tournent et sa corne sonne ; il la laisse tranquille (`docs/ARCHITECTURE.md`, « The harvester »).
- **L'épice** : sur la plaine de la moissonneuse, et dans des **poches** qui jaillissent ailleurs. À pied dessus, E (sur téléphone, la phrase elle-même) : on s'accroupit et on voit sa propre main au-dessus du sable ; clic tenu (ou le doigt sur l'image) et elle prend une poignée, lâché, elle la range. Le sable pris manque pour de bon : un trou, un bourrelet, les bords qui coulent. V rapproche, et on la voit grain par grain. Le ver l'entend. Toutes les huit minutes, une poche de 600 g jaillit au même endroit pour tout le monde : gerbe, nuage, bruit, tache dans le sable, puis un filet de poussière qu'on voit de loin ; chacun y puise jusqu'à la dernière poignée. Ce qu'on porte est à l'abri des autres une fois à bord ; touché à pied, il passe à qui a tiré (sauf même camp) ; pris par le ver, il est perdu, et ce qui est à bord aussi si le vaisseau est avalé, en vol ou posé à moins de 110 m. La liste sur Tab dit qui a combien (`docs/ARCHITECTURE.md`, « The spice »).
- **Les deux camps** : les **Veilleurs** et les **Moissonneurs**. On choisit le sien avant d'entrer à plusieurs, et on en change en pause, seul ou à plusieurs ; la couleur de la cape ne dit rien. Le nom au-dessus de chacun dit « même camp » (vert) ou « autre camp » (ambre), et on est prévenu quand quelqu'un arrive ou change. Les premiers portent l'épice au bassin du Sietch, les seconds à la moissonneuse ; 2000 g et la manche est gagnée, puis une autre commence. On sort de son vaisseau près de là avec tout sur le dos, E pour donner. Les scores sont sur Tab. Le serveur n'a pas changé (`docs/ARCHITECTURE.md`, « Two sides »).
- **Le Sietch** : le rocher de Blender, à 1,8 km au nord du milieu du désert. On entre à pied par la faille, la cour, la grande porte (E, la même pour tous), la salle et son bassin. On s'y cogne, on y est éclairé par les lampes, les pas sonnent sur la pierre, le ver n'y entend rien. Un vaisseau ne traverse pas la roche et sait se poser dans la cour. Il se pose aussi sur la plateforme, à 45 m de haut dans la roche : au fond de sa grotte, une porte (E), un noir bref, et le monte-charge descend dans la cour ; E au pied pour remonter, ou pour l'appeler s'il est en haut. Les autres nous voient dedans. Seulement pour qui joue : la visite ne l'a pas (`docs/ARCHITECTURE.md`, « The sietch »).
- **La planète** : un bouton de la visite, « La planète ». On la voit de l'espace, on la fait tourner, on vise ou on touche une région, on la survole ; dans quatre d'entre elles (la Longue Houle, la Plaine du Gouffre, les Champs de braise, les Falaises du Creux) on descend jouer, le vaisseau posé là et ce que la région a de connu juste derrière lui. Les trois autres (le Rempart du nord, les Murs jumeaux, la Calotte blanche) ne se voient que d'en haut. Rien n'en est téléchargé avant qu'on la demande (`docs/ARCHITECTURE.md`, « The planet »).
- **Les habitants** : quinze nomades vivent dans le Creux (six sur téléphone) : des gardes à la grande porte et dans la faille, des porteuses d'eau, un ancien au bassin, quelqu'un qui prie, deux groupes qui parlent, des passants. Seule l'heure dit où ils sont : les mêmes pour tous. Ils s'écartent, tournent la tête, saluent, ouvrent la grande porte et la referment. On ne les télécharge qu'en approchant (`docs/ARCHITECTURE.md`, « Those who live in it »).
- **Les pilotes du jeu** : quinze sur ordinateur (quatre si c'est un téléphone qui les mène), huit **agressifs** et sept **passifs**, dans les deux camps. Les passifs ramassent la braise, la rapportent, et ne ripostent que si un joueur leur tire dessus. Les agressifs cherchent l'autre camp, se battent entre eux et s'abattent pour de bon, viennent aider un joueur de leur camp ; ils attaquent en vol, mitraillent qui est à pied ou sur une machine, ou se posent et viennent à pied avec une vraie arme. Deux à la fois au plus, les premières balles ratent toujours, 45 secondes de calme au départ puis 35 à 80 entre deux attaques, jamais dans le Creux ni devant sa porte, ni à pied sur l'Enclume ou à ses pieds ; dans une raie, on est une cible comme en martinet. Tab dit « joué par le jeu ». À plusieurs, tout le monde voit les mêmes ; ils laissent la place quand des joueurs arrivent (dix par camp au plus, joueurs compris). Le serveur n'a pas changé (`docs/ARCHITECTURE.md`, « Those the game plays »).
- **Son corps** : à pied, on voit ses jambes, ses bras, ses tissus et son ombre en regardant vers le bas. Les corps sont pleins : personne ne passe à travers quelqu'un d'autre ni à travers une coque.
- **Une partie ouverte** : « Rejoindre une partie », sans lien, et on est avec ceux qui jouent, dix contre dix au plus ; les pilotes du jeu prennent les places libres et les rendent. Les camps restent égaux : on peut être placé dans l'autre, et on nous le dit. Chaque camp part de son côté, l'Enclume au milieu. Pas de voix entre inconnus (elle montrerait l'adresse IP), mais les phrases et le chat (`docs/ARCHITECTURE.md`, « An open game »).
- **À plusieurs** : « Jouer entre amis » donne un lien ; qui l'ouvre arrive dans le même désert (vingt au plus). On se voit marcher et voler, et **le même Gouffre** vient pour tous (`docs/ARCHITECTURE.md`, « The others »). Le bouton n'apparaît que si `ONLINE`, dans `src/content/rooms.ts`, contient l'adresse du serveur.
- **Les nomades** : chacun choisit le sien derrière « Rejoindre une partie » ou « Jouer entre amis », avant d'entrer : **les Spires** (la coquille de ce qui vit dans le sable, un bâton), **les Voiles** (un grand chapeau, un éventail de toiles dans le dos) ou **les Muets** (un manteau de franges, un miroir à la place du visage), et une couleur de tissus parmi dix. On se voit debout dans le vrai désert devant son vaisseau, et on se fait tourner du doigt ou à la souris ; le choix est gardé pour la fois suivante. Les autres joueurs ont le corps des trois nomades de Blender, tout à nous. Ils attendent, marchent, courent ; la tête suit le regard, les pieds se posent sur la pente, l'ombre est la vraie. Seul, on ne les télécharge que près d'un habitant du Creux ou d'un pilote du jeu à pied. Dans un vaisseau, on ne voit pas qui pilote : le verre ambré cache tout.
- **Qui est là** : Tab tenu (sur téléphone, un bouton) montre la liste : nom, personnage, couleur des tissus, ce que chacun fait, à quelle distance et de quel côté.
- **Se parler** : N maintenu ouvre une roue de dix phrases, la souris vise, N relâché la dit ; un appui bref la laisse ouverte, un clic choisit. Sur téléphone, la bulle. Chacune a son sifflement. « Va là-bas », « Braise ici » et « Ennemi là-bas » montrent l'endroit qu'on regarde ; « Viens », « Suis-moi » et « Attends-moi » montrent où est celui qui appelle. T pour écrire. Le serveur n'a pas changé : il fait passer sans savoir.
- **La carte** : M (sur téléphone, le bouton à la carte pliée). Le vrai relief, soi, la braise, la moissonneuse, le Creux, son vaisseau, les autres, le score. Un clic choisit où aller, et la boussole le garde entouré. Seul, le jeu attend pendant qu'on la regarde ; à plusieurs, non (`docs/ARCHITECTURE.md`, « The map »).
- **La voix** : B tenu pour parler, un appui pour laisser le micro ouvert ; sur téléphone, un bouton micro. On s'entend de près (tout jusqu'à 12 m, plus rien à 260 m), du côté où est l'autre. Le Gouffre entend aussi : parler sans arrêt le réveille en 25 secondes environ. Micro fermé au départ, et refermé dès qu'on met en pause ou qu'on s'en va. La voix va directement d'un navigateur à l'autre, sans passer par le serveur ; quelques réseaux ne le permettent pas. Comme chacun voit alors l'adresse IP de l'autre, on n'entend personne tant qu'on n'a pas ouvert son propre micro au moins une fois (`docs/ARCHITECTURE.md`, « They speak »).
- **Intro** : plus de choix de langue (celle du navigateur, l'autre reste en haut de la page). Un film part tout seul pendant le chargement, tourné dans le moteur du site avec le Gouffre et la sentinelle du jeu : il arrive derrière elle, sa pointe hors du sable, le sable saute sur ses bottes, silence, elle lève les yeux, il se visse hors du désert, plus haut que tout, il se penche, son bec s'ouvre et nous avale, noir complet ; puis d'un coup sa gueule se rouvre et nous projette dehors, et ce qu'on voit entre ses dents est le vrai site en direct (`docs/ARCHITECTURE.md`, « The opening »). Le son suit l'image dès le premier geste, aucun navigateur ne le permet avant. La ligne de progression en bas à droite n'existe plus. Le site a son icône : un soleil à neuf rayons, ses neuf bras, dont le cœur est sa gueule avec la braise au fond.

| Fichier | Rôle |
|---|---|
| `src/experience/lighting/Heavens.ts`, `Air.ts`, `Stars.ts`, `Daylight.ts` | où sont le soleil et la lune, combien dure le jour (`DAY`) ; la lumière de chaque heure, ligne par ligne (`REST`) ; les étoiles |
| `src/content/weather.ts`, `src/experience/weather/`, `shaders/cloud.glsl.ts` (nouveaux) | le temps qu'il fait : quand, combien de nuages et de vent (`MADE`, `HAND`, en haut de `Weather.ts`) ; où sont les nuages, leur forme et leur ombre (`Clouds.ts`) |
| `src/experience/weather/Tempest.ts`, `Front.ts`, `shaders/tempest.glsl.ts` (nouveaux) | la tempête de sable : où elle est, quand, à quelle vitesse, ce qu'on y voit (`WALL`, `LIFE`, `BLOWS`, en haut de `Tempest.ts`) ; son image, sa couleur (`RHO`) |
| `src/experience/particles/Spume.ts`, `shaders/spume.glsl.ts` (nouveaux) | les crêtes qui fument dans le vent |
| `src/experience/lighting/Lamps.ts`, `shaders/lamp.glsl.ts`, `beam.glsl.ts` (nouveaux) | ce qui éclaire la nuit : la force et la portée de chaque lampe (`LIGHTS`) et des tirs (`FLASH`), huit au plus, quatre sur téléphone |
| `src/experience/play/Guns.ts`, `Harm.ts` (nouveaux) | les canons : viser, tirer, chauffer, ce que chaque balle rencontre ; ce que les tirs des autres nous font, et ce que coûte un tir sur son camp. Tous les réglages en haut des fichiers |
| `src/experience/particles/Bolts.ts`, `shaders/bolt.glsl.ts` (nouveaux) | les traînées, les étincelles, les éclairs |
| `src/audio/Shots.ts`, `src/interface/Sight.ts` (nouveaux) | leurs sons ; le viseur |
| `src/experience/arms/`, `shaders/arms.glsl.ts` (nouveaux) | les armes à pied : tous les réglages dans `kinds.ts` ; ce qu'on en fait (`Arms.ts`), leur forme (`Forge.ts`, `Shapes.ts`), comment on les tient (`Bearing.ts`), comment on les recharge, geste par geste (`Loading.ts`), ce qui tombe dans le sable (`Litter.ts`) |
| `src/experience/particles/Blaze.ts`, `shaders/blaze.glsl.ts` (nouveaux) | la flamme au bout du canon, dessinée à la finesse de l'écran |
| `src/audio/Arms.ts`, `src/audio/arms/`, `src/interface/Reticle.tsx` (nouveaux) | leurs sons, ceux de Blender ; le viseur, la lunette, les balles qui restent |
| `production/web/take_sounds.mjs` (nouveau) | reprend ces sons (`arms`), ceux du martinet, de la Lame et de la Rafale, de la raie et de l'Enclume (`martinet`, `lame`, `rafale`, `ray`, `anvil`) sur la branche `blender` quand elle en a de nouveaux |
| `src/experience/harvester/`, `shaders/harvester.glsl.ts`, `plume.glsl.ts`, `dug.glsl.ts` (nouveaux) | la moissonneuse : son chemin (`Rows.ts`), ses pièces, sa lumière, sa poussière, ses traces dans le sable |
| `src/experience/rides/`, `shaders/ride.glsl.ts` (nouveaux) | la Lame et la Rafale : la conduite et tous ses réglages (`Drive.ts`), leurs canons et tous leurs réglages (`Cannon.ts`), ce qu'on en voit (`Ride.ts`), où elles attendent et ce qu'elles heurtent (`Garage.ts`) |
| `src/experience/ships/`, `shaders/ship.glsl.ts`, `src/audio/Ships.ts` (nouveaux) | la raie et l'Enclume : comment elles volent et tous leurs réglages (`Skimmer.ts`, `Haul.ts`), ce qui bouge sur elles (`Ray.ts`, `Anvil.ts`), qui est dessus et où elles attendent (`Fleet.ts`), la cale, le monte-charge et la barre, construits ici plaque par plaque (`Hold.ts`, `shaders/hold.glsl.ts`), leurs tirs (`guns.ts`), qui mène laquelle à plusieurs (`Convoy.ts`), le sable qu'elles soulèvent (`Gust.ts`) ; leurs sons |
| `src/experience/world/Furrows.ts`, `particles/Spray.ts`, `src/audio/Rides.ts` (nouveaux) | leurs sillons ; le sable qu'elles projettent ; leurs sons |
| `src/audio/Works.ts` (nouveau) | ses moteurs, sa ferraille, sa corne |
| `src/experience/spice/`, `shaders/spice.glsl.ts`, `lens.glsl.ts` (nouveaux) | l'épice : les grains et leur lumière, le flou de photo, ce qu'il en reste sous la main ; les poches (`Pocket.ts` : où, quand, combien) et leur nuage (`Geyser.ts`) |
| `src/experience/play/Gather.ts`, `Scoop.ts`, `spice/Pit.ts`, `company/Handful.ts` (nouveaux) | s'accroupir, prendre, ratisser, porter, mettre à bord, livrer ; la main ; le sable qu'elle creuse ; ce qu'elle tient. Tous les réglages en haut des fichiers |
| `src/experience/company/Own.ts`, `Limbs.ts` (nouveaux) | son propre corps vu par ses yeux ; les corps pleins |
| `src/experience/sietch/`, `shaders/sietch.glsl.ts`, `src/audio/Rock.ts` (nouveaux) | le Sietch : sa pierre et sa lumière, où l'on marche, le sable autour, sa porte, la plateforme (`Deck.ts`) et le monte-charge (`Hoist.ts`) ; ce qu'on y entend |
| `src/experience/planet/`, `shaders/planet.glsl.ts`, `src/interface/Chart.tsx`, `src/content/regions.ts` (nouveaux) | la planète de l'espace : sa boule et ses régions, sa caméra, son image ; les noms et les doigts ; ce qu'on dit de chaque région et où l'on s'y pose |
| `src/content/folk.ts`, `src/experience/folk/`, `src/audio/Folk.ts` (nouveaux) | les habitants : qui, leur ronde, ce que chaque écran y ajoute, ce qu'ils coûtent au plus (`COSTS`) ; leur murmure |
| `src/content/pilots.ts`, `src/experience/folk/Crew.ts`, `Flyer.ts` (nouveaux) | les pilotes du jeu : noms, styles, caractère et arme ; combien ils sont, qui les mène, le calme qu'ils laissent (`MANY`, `CALM`) ; ce que chacun cherche et comment il tire (`SHOOTS`, `FIGHTS`, en l'air ; `STRAFES`, `DUELS`, `HANDS`, au sol) |
| `src/content/camps.ts`, `src/experience/play/Tally.ts` (nouveaux) | les deux camps, combien pour gagner ; les comptes sans serveur |
| `src/audio/Hand.ts`, `Spout.ts` (nouveaux) | la main dans le sable ; le jaillissement |
| `server/` (nouveau) | le petit serveur Cloudflare : qui est là, qui mène le Gouffre ; il ne garde rien |
| `src/experience/company/`, `src/net/Room.ts` (nouveaux) | les autres : ce qu'ils disent, ce qu'on en montre ; le Gouffre mené par quelqu'un d'autre (`Echo.ts`) |
| `src/experience/company/Fremen.ts`, `Cast.ts` (nouveaux), `Figure.ts` | leur corps : gestes, pieds, regard, matière ; lequel des trois, chargé à la demande ; où il est, et son ombre |
| `src/experience/company/Hands.ts` (nouveau) | leurs mains : comment chacune se tient quand le jeu la mène (`HOLDS`) |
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
| `src/experience/play/Hunt.ts` (nouveau) | toute la mise en scène du Gouffre, un acte après l'autre (`Deed`) ; tous les réglages en haut du fichier |
| `src/experience/gouffre/Gouffre.ts`, `shaders/gouffre.glsl.ts` (nouveaux) | le Gouffre : ses mouvements, sa matière, son ombre, à quelle distance est sa peau |
| `src/experience/gouffre/Dust.ts` (nouveau) | le sable qu'il lève et qui coule de lui |
| `src/experience/world/Whirl.ts` (nouveau) | le sable qui tourne et son entonnoir, les mêmes nombres à l'image et sous les pieds |
| `src/experience/world/Heave.ts` (nouveau) | le sable qu'il soulève, sa trace, son trou |
| `src/experience/world/spline.ts` (nouveau) | la courbe du sable entre deux points, la même sous les pieds et à l'image |
| `src/experience/particles/Storm.ts`, `Volutes.ts`, `shaders/storm.glsl.ts`, `volute.glsl.ts` (nouveaux) | la poussière, les jets, les blocs |
| `src/audio/Deep.ts`, `src/audio/sand/` | ce qu'on en entend, et les pas dans le sable |
| `production/web/make_sand_sound.py` (nouveau) | fabrique ces sons à partir de vrais enregistrements libres |
| `src/interface/Compass.ts`, `src/experience/play/Bearings.ts` (nouveaux) | la boussole en haut de l'écran ; où est chaque chose, et à quelle distance |
| `src/interface/Gauges.tsx` (nouveau) | les crans de solidité et le score de la manche |
| `src/interface/Plan.tsx`, `src/experience/world/Plan.ts` (nouveaux) | la carte : ce qu'on y lit et comment on la touche ; son relief |
| `src/interface/Wheel.tsx` (nouveau) | la roue : l'ordre des phrases (`ROUND`), comment on vise |
| `src/interface/SandLine.ts` (nouveau) | la ligne de sable qui montre le bruit et son approche, puis les anneaux qui passent |
| `src/experience/particles/Shiver.ts`, `shaders/shiver.glsl.ts` | les grains qui sautent sous les pieds |
| `src/experience/play/Legs.ts` | les deux pattes : où chaque pied se plante |
| `src/experience/craft/Make.ts`, `Joints.ts`, `Moves.ts`, `Gait.ts` | le martinet de Blender : sa lecture, ses os et le mélange de ses mouvements, ce qu'il fait à chaque moment ; vitesse du battement (`GAITS`), son ampleur au sol (`STIRS`) |
| `src/experience/play/Controls.ts`, `Journey.ts` | touches et boutons (`Wish`), caméra, `Report` lu par l'interface et le son |
| `src/experience/particles/Rush.ts`, `shaders/rush.glsl.ts` (nouveaux) | le sable de l'air qui file à côté de soi, et quelques voiles au loin |
| `src/audio/Voice.ts`, `src/audio/martinet/` | les sons du vaisseau, ceux de Blender : quel morceau, à quel moment, à quelle force (en haut du fichier) ; le vent qui hurle avec la vitesse (`blow`) |
| `src/audio/Flyby.ts` (nouveau) | un vaisseau des autres qui passe près de soi |
| `src/interface/Cockpit.tsx`, `src/content/words.ts` | phrases et boutons, français et anglais |
| `src/experience/shaders/craft.glsl.ts`, `core/Post.ts` | flammes plus longues, leur lumière sur la coque, air qui tremble derrière ; trace de ce qui défile (`streak`) |

Le choix du Fremen, la couleur de la cape, la liste sur Tab et la voix sont validés à deux (« Tout marche »).

Tests passés sur cette version : jeu (ordinateur, téléphone, mouvement réduit), arrivée, chargement, rythme. Images de l'ancien ver et des Fremen regardées aussi dans Firefox et dans WebKit pour Linux, le moteur de Safari : justes ; celles du Gouffre, seulement dans Chromium. Jamais vérifié : la vitesse sur une vraie carte graphique, le vrai Safari d'un Mac ou d'un iPhone, les touches et le son ailleurs que dans Chromium.

### Les noms

Le propriétaire a demandé des noms à nous. Partout où un joueur lit : la planète et le jeu s'appellent **Ocrane** (« Le sable écoute »), le ver **le Gouffre**, l'épice **la braise**, l'ornithoptère **le martinet**, le Sietch **le Creux**, un Fremen **un nomade**. Dans le code, les fichiers et cette page, les anciens noms restent (`docs/ARCHITECTURE.md`, « Names »). Ne plus écrire les anciens dans `src/content/words.ts`.

Les pierres du titre écrivent OCRANE : celles de la branche `blender` (`production/blender/exports/letters`), posées avec leur code. Le vaisseau a sa forme à nous depuis le 28 décembre.

### À valider par le propriétaire

- **Le nouveau martinet** : demandé par lui (« ajoute le nouveau modèle du martinet stp », « Commencer le martinet »), fait et testé, à essayer et à écouter : l'allumage, le battement lent, les deux pattes, le piqué, l'atterrissage, la plateforme du Creux.
- **La tempête de sable** : demandée par lui, faite et testée, à regarder et à écouter (`?weather=storm`, avec `&hour=…` pour l'heure) : sa couleur, sa force, ce qu'on y voit, la nuit surtout. Choisi sans lui, à lui dire : une par jour du jeu, elle ne blesse pas, elle cache à tous. Son coût reste à mesurer sur son Mac avec `#stats`, de loin et dedans.
- **Le vent et le ciel couvert** : demandés par lui, faits et testés, à regarder et à écouter (`?weather=wind`, `?weather=overcast`, `?weather=clouds`, avec `&hour=…` pour l'heure) : la force du vent, la clarté sous les nuages, surtout la nuit. Choisi sans lui, à lui dire : le vent couvre la moitié du bruit des pas et ralentit à pied. Leur coût reste à mesurer sur son Mac avec `#stats`.
- **La raie** : l'Enclume est validée (« Enclume validée ») ; reste à dire si la raie est agréable à piloter, à écouter leurs sons, à essayer à deux, et leur coût à mesurer avec `#stats`.
- **Le jour et la nuit** : demandés par lui, faits et testés, à regarder à toutes les heures (`?hour=5`, `12`, `20`, `23` pour y aller tout de suite) : la durée, la clarté de la nuit, la force des phares ; leur coût reste à mesurer sur son Mac avec `#stats`, surtout la nuit près de la moissonneuse.
- **Vue libre**, **rappel du vaisseau**, **dunes à pied** : faits et testés.
- **Monter à bord, sortir** : la caméra tourne autour du vaisseau au lieu de le traverser, et l'image ne saute plus à la fin.
- **Le Gouffre** (la chasse) : mis en ligne à sa demande (« passe a la mise en ligne du gouffre »), à regarder, à écouter et à essayer sur son Mac et son téléphone, seul puis à deux ; son coût reste à mesurer avec `#stats`.

Ce qu'il a validé avec l'ancien ver vaut pour le Gouffre : on le voit venir de loin, il plonge, plus un bruit, puis l'explosion ; de vrais bruits de sable ; il n'apparaît que si on fait du bruit ; une jauge dit qu'il approche ; trop près, on meurt.

- **La Lame et la Rafale**, repeintes et armées : demandées par lui, faites et testées, à essayer. Flammes, son et traînées des tirs validés sur film (« C'est bien ») ; restent à juger en jouant la force des tirs et la visée, seul puis à deux ; leur coût reste à mesurer avec `#stats`.
- **La carte** (touche M, ou son bouton) : faite d'après la maquette, à essayer. Ensuite, pour le nouveau HUD, morceau par morceau : **les jauges et le score** (`npm run test:gauges`), faits, et **les messages un par un** (`choose` dans `Cockpit.tsx`), à essayer. La **boussole** est validée (« boussole valide »).
- **Les touches plus simples**, demandées par lui : les armes sur 1, 2 et 3 (X et G ne servent plus), et une **roue** sur N pour tout ce qu'on dit sans parler, dont trois repères à montrer. À essayer, seul puis à deux.
- **Les trois tenues** (les Spires, les Voiles, les Muets ; en anglais « the Spires », « the Sails », « the Silent ») : posées dans le jeu, avec leurs mains à quinze os et la récolte à genoux de Blender : à regarder. Dans les fichiers et le code, elles s'appellent encore `sentinel`, `bearer`, `elder`.
- **Les trois armes à pied** : faites et testées avec des joueurs simulés, à essayer, seul puis à deux. Leurs noms sont proposés, pas décidés. Leurs sons sont ceux de Blender (vrais tirs, vraies culasses, la douille et le chargeur qui tombent dans le sable) : à écouter.
- **La main qui prend la braise** : son corps passait devant et la cachait (« le corps cache le bras et la main ») ; maintenant rien ne passe devant, dans les trois tenues. À essayer.
- **L'intro et l'icône avec le Gouffre** : la même histoire que celle qu'il avait validée avec le ver, retournée avec le Gouffre et la nouvelle tenue des Spires ; son refait. À regarder et à écouter.
- **Ligne de progression enlevée** : à regarder.
- **Se parler à plusieurs** (appels et chat écrit) : fait et testé avec des joueurs simulés, à essayer à deux.
- **Le camp séparé de la couleur** : en jouant à deux, il a tiré sur une amie en rouge, lui en blanc, et ils étaient du même camp ; on choisit maintenant son camp en clair. Fait et testé, à essayer à deux.
- **Son corps, la main sans zoom, les corps pleins, le Sietch, les deux camps** : faits et testés avec des joueurs simulés, à essayer, seul puis à deux.
- **Les empreintes et le pas du vent** : demandés par lui (« j'aimerais bien que quand on marche dans le sable on ait les empreintes de nos pas », « qu'on puisse faire la marche des sables au choix ») ; le nom « pas du vent » est une proposition.
- **Les noms à nous et la planète** : demandés par lui (« pour la planete occupe en toi pour les noms etc ») ; faits et testés, à regarder ; les pierres OCRANE aussi.
- **Le Sietch réparé** (sol noir derrière la grande porte, roche dans le ciel, tissus en gros carrés) et **sa plateforme** (« on aurait pu se poser sur la plateforme et pouvoir rentrer dans sietch par la plateforme ») : faits et testés, à essayer.
- **Les habitants du Creux** : faits et testés, à regarder et à écouter ; leur coût reste à mesurer sur son Mac avec `#stats`.
- **La mort, le réveil au Creux, les noms des pilotes du jeu** : demandés par lui (« aucune animation de mort », « on devrait réapparaître soit dans le sietch soit au début », « on voit les noms des bots très loin »). Un pilote du jeu n'est nommé que de près : 40 m à pied, 220 m en vol, 600 m s'il nous tire dessus. À essayer, seul puis à deux.
- **Les quinze pilotes du jeu** : demandés par lui (« ça manque de vie », « des bots agressifs et des bots passifs », « part sur genre 15 bots »), faits et testés avec des joueurs simulés, en ligne depuis le 30 décembre : à essayer, seul puis à deux ; la difficulté est à juger en jouant, et leur coût à mesurer sur son Mac avec `#stats`.
- **La partie ouverte, dix contre dix** : demandée par lui (« qu'on puisse juste rejoindre un serveur et pas devoir inviter »), faite, testée avec des joueurs simulés et en ligne depuis le 30 décembre ; à essayer à deux ou plus. Choisi sans lui, et dit : pas de voix entre inconnus, les camps gardés égaux par le serveur, le bouton « Jouer à plusieurs » renommé « Jouer entre amis ».
- **Le rectangle autour de la moissonneuse** (vu sur son Mac) : corrigé, à regarder sur ce Mac.
- **L'épice à bord d'un vaisseau avalé** : perdue maintenant, comme demandé.

Le tir et la moissonneuse sont validés (« Tir et moissonneuse validés »), l'épice aussi (« L'épice c'est validé »), et les sons du martinet (« jsuis ok pour les sons ») : ceux de Blender.

L'intro a été validée avec l'ancien ver (« Intro validée ») : la sentinelle devant lui, avalé une seule fois, noir, la gueule se rouvre sur le site. Ce déroulé est à garder tel quel.

Le jeu à plusieurs (étape 1) est essayé entre deux vraies machines : « le mode multijoueur, il marche bien ». Le serveur est en ligne sur son compte Cloudflare (`dune-arrakis-rooms`).

De vraies mesures, sur son Mac (M3), en 1696 × 943 à 42 % : 37 images par seconde en vol au milieu des anneaux du ver, 36 à 40 à pied devant la moissonneuse, 22 en vol au-dessus d'elle. C'est sous les 40 à 60 demandées. Le nuage de la moissonneuse a été allégé depuis (4,6 fois moins de travail en rendu logiciel, `RAYS` dans `Plume.ts`) : à mesurer de nouveau chez lui avec `#stats`.

### Ensuite, une chose à la fois

Le reste du vol est validé (ailes, plané, réacteurs, atterrissage, piqué ailes collées, pattes, vitesse, Maj en pleine montée), le nouveau désert aussi. La collision du vaisseau est mise de côté par lui : « on verra plus tard ».

Le site devient un jeu en ligne léger, à sa demande. Après « Jouer à plusieurs », le chat écrit et la voix :

1. Ses retours sur le Sietch et les deux camps. Pas de « Paul » jouable, et des formes à nous avant d'ouvrir à tout le monde.
2. La liste de la passation, tout en haut.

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

`npm run build`, puis `npx vite preview --port 4173`, puis `npm run test:play`, `test:arrival`, `test:loading`, `test:pace`, `test:map`, `test:gauges`, `test:hunt`, `test:harvester`, `test:spice`, `test:steps`, `test:rides`, `test:ships`, `test:sietch`, `test:folk`, `test:pilots`, `test:chart`, `test:film`, `test:craft`, `test:sky`, `test:weather`, et avec le serveur en marche `test:rooms`, `test:open`, `test:together`, `test:voice`, `test:guns`, `test:arms`, la fin de `test:rides`, de `test:ships` et de `test:spice` (détails dans `docs/ARCHITECTURE.md`, « Tests »). Trois navigateurs au plus en même temps sans carte graphique. Un essai qui appuie sur des touches passe par `tests/still.mjs` : sans écran, une souris vraiment capturée fait attendre chaque touche plusieurs secondes. Si un fichier de `public/assets/` apparaît, disparaît ou change de nom : `npm run assets:packs`.

## Pour comprendre le projet

- `docs/ETAT_3D.md` : où en est chaque modèle 3D ; celui de la branche `blender` est le plus récent.
- `README.md` et `docs/ARCHITECTURE.md` sur `main` : le site.
- `docs/BLENDER_PIPELINE.md` sur `blender` : la fabrication du désert, et toutes les commandes.
