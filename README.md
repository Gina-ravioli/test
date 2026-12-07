# Scripts Nainwak

## nainwak-detection-plus.user.js

Userscript (Violentmonkey / Tampermonkey) qui améliore la page de détection de [Nainwak](https://www.nainwak.com). Panneau au-dessus de la détection, sur des lignes séparées :

1. 🔭 **détecteurs** de la détection **meilleurs que le vôtre** (portées issues de la [Biblionainwak](https://www.biblionainwak.com/objets/detecteurs/portee/desc/), votre détecteur lu dans l'inventaire), avec portée et position — clignotent **en jaune** sur la map ;
2. 🖐 **main collantes** en vue (ex. [Main collante de gosse](https://www.biblionainwak.com/objets/176,main-collante-de-gosse/)), avec leurs positions — clignotent **en bleu** sur la map ;
3. 👋 **nains giflables** selon la règle du jeu (PR du nain ≥ vos PR + 5 **et** ≥ 2 × vos PR, d'après le [wiki Biblionainwak](https://www.biblionainwak.com/wiki/gifle/)), même s'ils ne sont pas sur votre case. Chaque nain détecté affiche aussi sa **PR** à côté de son nom.

Sources des données : classement [Ridicule](https://www.nainwak.com/scores/index.php?class=pr) (cache 30 min), votre fiche perso (cache 1 h), `tabavat`/`tabobjet` de la page de détection, inventaire pour votre détecteur, Biblionainwak pour les portées (cache 24 h). Un **compteur de gifles** ajuste localement les PR après chaque gifle donnée/reçue, sans recharger le classement.

### Installation

1. Installer une extension de gestion d'userscripts : Violentmonkey (recommandé) ou Tampermonkey.
2. Ouvrir l'[URL raw sur GitHub](https://raw.githubusercontent.com/Gina-ravioli/test/vibe/nainwak-detect-gifles-pr-87d0d1/nainwak-detection-plus.user.js) : le navigateur propose d'installer. Accepter la demande d'accès à `biblionainwak.com`. Les mises à jour sont détectées automatiquement (`@updateURL`).
3. Ouvrir la page de détection de Nainwak : le panneau apparaît automatiquement.

Le script s'active sur toutes les pages `nainwak.com` et ne fait quelque chose que si une frame contient une détection (`tabavat`) : il parcourt les frames du jeu pour trouver la détection, le menu (pseudo), la map (clignotants) et les événements (gifles).
