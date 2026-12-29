# Arcanes mécaniques

Un jeu de combat magique en 3D dans le navigateur, seul ou jusqu'à quatre, sur ordinateur et téléphone.

**Jouer : https://picascience.github.io/Dydy/**

Choisis Dydy, MK, Lulu ou Vatsanohh, puis affronte quinze vagues de machines et trois gardiens géants.

- **Reprise** : ton aventure en solo est gardée au début de chaque vague. Le bouton « Reprendre » la relance.
- **Vagues spéciales** : dès la vague 3, une règle change parfois (nuée, garde d'élite, gravité légère, engrenages pressés, orage, aubaine). La réussir donne une relance d'arcane.
- **Trophées** : treize défis à réussir.

Aucun personnage ni aucune machine n'a de visage : c'est une règle du jeu.

## Jouer à plusieurs

1. Un joueur touche « Jouer en ligne », puis « Créer un salon ».
2. Il envoie le lien, le code de cinq lettres, ou fait scanner le code QR.
3. Il choisit le mode et lance la partie.

- **Aventure en équipe** : les quinze vagues ensemble. Reste près d'un ami à terre pour le relever.
- **Mêlée** : tous contre tous, dix éliminations pour gagner, une arcane à chaque retour en jeu.

Les joueurs se connectent directement entre eux (WebRTC). Le service public PeerJS sert seulement à les mettre en relation. La partie s'arrête si l'hôte s'en va.

## Commandes

| Ordinateur | Téléphone | Action |
|---|---|---|
| ZQSD | Pouce gauche | Bouger |
| Souris | Pouce droit | Viser |
| Clic gauche | Viseur, ou tir automatique | Attaquer |
| Clic droit | Bouclier | Seconde attaque |
| A, E, F | Boutons colorés | Pouvoirs |
| Maj | Chevrons | Dash |
| Espace | Flèche | Sauter |

## Rendu

- **Matières PBR** : reflets calculés depuis l'arène elle-même, grain fin de près, rugosité stabilisée.
- **Ombres** : deux cascades (fine près du joueur, large pour l'arène), pénombre variable en qualité haute.
- **Occlusion ambiante** : GTAO avec rebonds colorés (toutes les qualités sauf basse).
- **Brouillard** : exponentiel selon la hauteur, intégré le long du regard.
- **Tone mapping** : ACES avec exposition automatique.

Les réglages par qualité sont dans `PRE`, dans `src/80-jeu.js`.

## Fabriquer le jeu

Il faut Node.js et, pour les essais, Microsoft Edge sous Windows.

```
node outils/build.mjs                                               assemble le jeu et le site (docs/)
node outils/photo.mjs "Arcanes mecaniques.html" outils/sculptures.js   calcule les sculptures du site, puis relancer build.mjs
node outils/duo.mjs mon-essai.js 2                                  ouvre deux joueurs pour un essai en ligne
```

`Arcanes mecaniques.html` est le jeu complet en un seul fichier. Le site est sur la branche `gh-pages`.

Bibliothèques incluses dans `lib/` : Three.js et PeerJS, toutes deux sous licence MIT.
