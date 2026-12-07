# Scripts Nainwak

## nainwak-detection-gifles-pr.user.js

Userscript (Violentmonkey / Tampermonkey) qui améliore la page de détection de [Nainwak](https://www.nainwak.com). En plus des PR et des nains giflables, il signale :

- les **détecteurs** de la détection **meilleurs que le vôtre** (portées issues de la [Biblionainwak](https://www.biblionainwak.com/objets/detecteurs/portee/desc/), votre détecteur lu dans l'inventaire), avec leur portée et position, **clignotant en jaune sur la map** ;
- les **main collantes** en vue, avec leurs positions, **clignotant en bleu sur la map**.

- affiche à côté de chaque nain détecté ses **points de ridicule (PR)**, récupérés sur le [classement Ridicule](https://www.nainwak.com/scores/index.php?class=pr) (mis en cache 30 min, rafraîchissable via le lien « mettre à jour les PR ») ;
- signale les nains que vous pouvez **gifler** selon la règle du jeu (PR du nain ≥ vos PR + 5 **et** ≥ 2 × vos PR, d'après le [wiki Biblionainwak](https://www.biblionainwak.com/wiki/gifle/)), même s'ils ne sont pas sur votre case : 👋 + ligne surlignée, et panneau récapitulatif en haut de la détection. Votre pseudo est lu dans le frame `menu.php` et vos propres PR sont retrouvées dans le classement (repli : page perso, cache 1 h) ;
- **compteur de gifles** : chaque gifle que vous donnez (détectée dans les événements de la page) décrémente localement de 1 la PR affichée du nain giflé, sans recharger le classement ; idem pour les gifles reçues (vos PR affichées diminuent).

### Installation

1. Installer une extension de gestion d'userscripts : Violentmonkey (recommandé) ou Tampermonkey.
2. Ouvrir le fichier `nainwak-detection-gifles-pr.user.js` (ou l'[URL raw sur GitHub](https://raw.githubusercontent.com/Gina-ravioli/test/vibe/nainwak-detect-gifles-pr-87d0d1/nainwak-detection-gifles-pr.user.js)) : le navigateur propose alors de l'installer. En cas de mise à jour, réinstaller depuis l'URL raw (le script porte maintenant `@updateURL`, les mises à jour sont aussi détectées automatiquement).
3. Ouvrir la page de détection de Nainwak : les informations apparaissent automatiquement.

Le script s'active sur toutes les pages `nainwak.com` (y compris les mondes comme `/jeu/nainwak-php`) et ne fait quelque chose que si une frame contient une détection (`tabavat`) : il parcourt les frames same-origin pour trouver la détection, le menu (pseudo) et les événements (gifles).
