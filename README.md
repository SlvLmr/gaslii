# Gaslii Games

Tape le nom d'une musique (ou colle un lien Spotify / YouTube Music / Deezer / Apple Music) et obtiens
un niveau musical **Super Mario Maker 2** : positions exactes des blocs note et des entités, vitesse
de défilement recommandée, aperçu visuel et audio.

## Lancer

Site 100 % statique, sans build. Il faut juste un serveur local (les modules JS ne marchent pas en `file://`) :

```bash
python3 -m http.server 8000
```

Puis ouvrir http://localhost:8000. Hébergeable tel quel sur GitHub Pages, Netlify, Vercel…

## Sources

- **Partitions MIDI** : BitMidi (notes exactes, morceau complet, énormément de musiques de jeux vidéo).
- **Bibliothèque MIDI** : ~20 000 morceaux pop/rock (jeu de données public `foldl/midi` sur Hugging Face),
  index local dans `data/midi-library.json`, fichiers chargés à la demande. Quand tu choisis un titre audio et
  qu'une partition du même artiste + titre existe, elle est utilisée automatiquement (notes exactes).
  Bouton « Ne garder que le refrain » pour isoler la phrase de la mélodie qui revient le plus.
- **Titres** : Deezer + Apple Music (extraits de 30 s). Analyse intelligente dans le navigateur avec
  Essentia.js : tempo et temps forts, mélodie principale, basse, accords, puis calage sur une grille en
  double-croches. Mode « brut » (Basic Pitch, toutes les notes) disponible dans les réglages avancés.
  Le site propose aussi la partition MIDI correspondante si elle existe (plus fidèle).
- **Mode refrain (par défaut)** : cherche des reprises où la mélodie est jouée seule (sonnerie, boîte à musique,
  berceuse, 8-bit, kalimba, piano…), transcrit les plus propres, repère la phrase qui se répète à l'identique
  (le refrain) et ne garde qu'elle, nettoyée (ligne mélodique, gamme, rythme), répétée 2 fois. La version
  retenue est celle dont le refrain se répète le mieux ; une autre peut être choisie au-dessus du niveau.
- **Mode précis** : séparation des pistes voix / basse / batterie / autres avec Demucs (Meta, MIT)
  via ONNX Runtime Web (WebGPU ou WebAssembly). Mélodie tirée de la voix isolée, basse de la piste basse,
  batterie repérée sur la piste batterie. Modèle de 180 Mo téléchargé une fois puis mis en cache.
- **Liens** : Spotify (oEmbed), YouTube / YouTube Music (noembed), Deezer, Apple Music → titre → recherche.
- **Fichiers locaux** : glisser-déposer un `.mid` ou un fichier audio.

## Structure

```
index.html        interface
logo.svg          logo
css/style.css     styles
js/app.js         orchestration de l'interface
js/sources.js     recherche et résolution des liens
js/music.js       MIDI, transcription brute, démos (domaine public)
js/analyze.js     analyse intelligente (Essentia.js)
js/separate.js    séparation des pistes (Demucs)
js/hook.js        mode refrain (reprises propres, repérage du refrain)
js/arranger.js    notes -> blocs/entités, choix du défilement
js/renderer.js    rendu canvas du niveau
js/audio.js       synthé d'aperçu
js/smm.js         données de jeu (styles, décors, entités, vitesses)
js/sprites.js     dessins du joueur et des entités
assets/sprites/   images personnelles optionnelles
```

## Visuel, beat et nuages

- **Nuages anti-rebond** : un bloc nuage juste au-dessus de chaque entité. Elle rebondit une fois sur le bloc
  note (la note joue), traverse le nuage par en dessous et reste posée dessus. Positions données dans le guide.

- Le joueur (plombier à casquette rouge) et chaque entité sont dessinés en vectoriel : champignon, 1-Up,
  fleur de feu, étoile, Goomba, Koopa, Bob-omb, Boo, Thwomp, bloc POW, stalactite…
  Tu peux les remplacer par tes propres images : voir `assets/sprites/README.md`.
- **Beat auto** : grosse caisse en blocs POW, charleston en stalactites, caisse claire en Lance-Bill,
  calé sur le BPM du morceau (5 rythmes). Activé par défaut quand le morceau n'a pas de batterie.

Les vitesses, octaves d'entités et limites sont des valeurs approchées, modifiables dans **Calibration**.
Fan-outil non officiel, sans lien avec Nintendo.
