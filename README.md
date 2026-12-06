# Scripts Nainwak

## nainwak-detection-gifles-pr.user.js

Userscript (Violentmonkey / Tampermonkey) qui améliore la page de détection de [Nainwak](https://www.nainwak.com) :

- affiche à côté de chaque nain détecté ses **points de ridicule (PR)**, récupérés sur le [classement Ridicule](https://www.nainwak.com/scores/index.php?class=pr) (mis en cache 30 min, rafraîchissable via le lien « mettre à jour les PR ») ;
- signale les nains que vous pouvez **gifler** selon la règle du jeu (PR du nain ≥ vos PR + 5 **et** ≥ 2 × vos PR, d'après le [wiki Biblionainwak](https://www.biblionainwak.com/wiki/gifle/)), même s'ils ne sont pas sur votre case : 👋 + ligne surlignée, et panneau récapitulatif en haut de la détection. Vos propres PR sont lus sur votre page perso (cache 1 h, elles ne changent que si l'on vous gifle) ;
- **compteur de gifles** : chaque gifle que vous donnez (détectée dans les événements de la page) décrémente localement de 1 la PR affichée du nain giflé, sans recharger le classement ; idem pour les gifles reçues (vos PR affichées diminuent).

### Installation

1. Installer une extension de gestion d'userscripts : Violentmonkey (recommandé) ou Tampermonkey.
2. Ouvrir le fichier `nainwak-detection-gifles-pr.user.js` : le navigateur propose alors de l'installer.
3. Ouvrir la page de détection de Nainwak : les informations apparaissent automatiquement.
