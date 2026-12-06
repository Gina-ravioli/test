// ==UserScript==
// @name         Nainwak - Détection : nains giflables & PR
// @namespace    https://www.nainwak.com/
// @version      1.4.2
// @description  Sur la page de détection de Nainwak, affiche les points de ridicule (PR) de chaque nain détecté et signale ceux que vous pouvez gifler (PR cible >= vos PR + 5 et >= 2x vos PR). La PR d'un nain giflé est décrémentée localement (compteur), sans recharger le classement.
// @match        *://www.nainwak.com/*
// @match        *://nainwak.com/*
// @downloadURL  https://raw.githubusercontent.com/Gina-ravioli/test/vibe/nainwak-detect-gifles-pr-87d0d1/nainwak-detection-gifles-pr.user.js
// @updateURL    https://raw.githubusercontent.com/Gina-ravioli/test/vibe/nainwak-detect-gifles-pr-87d0d1/nainwak-detection-gifles-pr.user.js
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    var PR_CACHE_KEY = 'nainwak-pr-ridicule';
    var PR_CACHE_TTL = 30 * 60 * 1000;
    var MY_PR_CACHE_KEY = 'nainwak-my-pr';
    var MY_PR_CACHE_TTL = 60 * 60 * 1000;
    var SLAPS_CACHE_KEY = 'nainwak-slap-counter';
    var MAX_SCORE_PAGES = 10;
    var PANEL_ID = 'nainwak-gifles-panel';
    var INFO_CLASS = 'nainwak-detect-info';

    function decodeEntities(text) {
        var el = document.createElement('textarea');
        el.innerHTML = String(text);
        return el.value;
    }

    function normalizeName(name) {
        return decodeEntities(name)
            .replace(/\\(.)/g, '$1')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, ' ')
            .trim();
    }

    function unquote(s) {
        if (s.length >= 2 && (s[0] === '"' || s[0] === "'") && s[s.length - 1] === s[0]) {
            return s.slice(1, -1).replace(/\\(.)/g, '$1');
        }
        return s;
    }

    function splitJsArray(str) {
        var fields = [];
        var current = '';
        var quote = null;
        for (var i = 0; i < str.length; i++) {
            var c = str[i];
            if (quote) {
                if (c === '\\') {
                    current += c + (str[++i] || '');
                } else {
                    if (c === quote) quote = null;
                    current += c;
                }
            } else if (c === '"' || c === "'") {
                quote = c;
                current += c;
            } else if (c === ',') {
                fields.push(unquote(current.trim()));
                current = '';
            } else {
                current += c;
            }
        }
        if (current.trim() !== '') fields.push(unquote(current.trim()));
        return fields;
    }

    function parseTabavat(html) {
        var nains = [];
        var regex = /tabavat\[\d+\]\s*=\s*\[([\s\S]*?)\];/g;
        var match;
        while ((match = regex.exec(html)) !== null) {
            var fields = splitJsArray(match[1]);
            if (fields.length >= 13) {
                nains.push({
                    id: fields[0],
                    nom: fields[2],
                    attaquable: fields[11] === 'o',
                    actionPossible: fields[12] === 'o'
                });
            }
        }
        return nains;
    }

    function parseScorePage(html, map) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var lineRegex = /^\d+\.\s+.+\(\d+\s+points?\)$/;
        var all = doc.querySelectorAll('*');
        for (var i = 0; i < all.length; i++) {
            var el = all[i];
            var text = (el.textContent || '').replace(/ /g, ' ').trim();
            if (!lineRegex.test(text)) continue;
            var nested = false;
            for (var j = 0; j < el.children.length; j++) {
                var childText = (el.children[j].textContent || '').replace(/ /g, ' ').trim();
                if (lineRegex.test(childText)) { nested = true; break; }
            }
            if (nested) continue;
            var m = /^(\d+)\.\s+(.+?)\s+\((\d+)\s+points?\)$/.exec(text);
            if (m) {
                var key = normalizeName(m[2]);
                var pr = parseInt(m[3], 10);
                if (key && (!(key in map) || pr > map[key])) map[key] = pr;
            }
        }
    }

    function findNextPageUrl(html, currentUrl) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var links = doc.querySelectorAll('a[href]');
        for (var i = 0; i < links.length; i++) {
            var text = (links[i].textContent || '').replace(/ /g, ' ').trim().toLowerCase();
            if (text === 'suivante') {
                return new URL(links[i].getAttribute('href'), currentUrl).href;
            }
        }
        return null;
    }

    function fetchPrMap() {
        var map = {};
        var visited = {};
        var url = location.origin + '/scores/index.php?class=pr';
        var pages = 0;

        function next() {
            if (!url || visited[url] || pages >= MAX_SCORE_PAGES) {
                return Promise.resolve(map);
            }
            visited[url] = true;
            pages++;
            return fetch(url, { credentials: 'include' })
                .then(function (r) { return r.text(); })
                .then(function (html) {
                    parseScorePage(html, map);
                    url = findNextPageUrl(html, url);
                    return next();
                });
        }

        return next().catch(function () { return map; });
    }

    function loadPrMap(forceRefresh) {
        var cached = null;
        try { cached = JSON.parse(localStorage.getItem(PR_CACHE_KEY) || 'null'); } catch (e) { cached = null; }
        if (!forceRefresh && cached && cached.data && Date.now() - cached.ts < PR_CACHE_TTL) {
            return Promise.resolve(cached.data);
        }
        return fetchPrMap().then(function (data) {
            try {
                localStorage.setItem(PR_CACHE_KEY, JSON.stringify({ ts: Date.now(), data: data }));
            } catch (e) { /* stockage indisponible */ }
            return data;
        }).catch(function () {
            return cached && cached.data ? cached.data : {};
        });
    }

    function collectDocs() {
        var docs = [document];
        (function walk(w) {
            for (var i = 0; i < w.frames.length; i++) {
                try {
                    var f = w.frames[i];
                    if (f.document) {
                        docs.push(f.document);
                        walk(f);
                    }
                } catch (e) { /* frame cross-origin */ }
            }
        })(window);
        return docs;
    }

    function findDetectionDoc(docs) {
        for (var i = 0; i < docs.length; i++) {
            try {
                var nains = parseTabavat(docs[i].documentElement.innerHTML);
                if (nains.length) return { doc: docs[i], nains: nains };
            } catch (e) { /* ignore */ }
        }
        return null;
    }

    function findMyName(docs) {
        for (var i = 0; i < docs.length; i++) {
            try {
                var doc = docs[i];
                var input = doc.querySelector('input[name="nvNain"]');
                if (input && input.getAttribute('value')) return input.getAttribute('value');
                var href = doc.location ? doc.location.href : '';
                if (/menu/i.test(href) && doc.body) {
                    var m = /bonjour[,:]?\s*([^\n!<]+)/i.exec(doc.body.textContent || '');
                    if (m) return m[1].trim();
                }
            } catch (e) { /* ignore */ }
        }
        return null;
    }

    function parsePersoPage(html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var info = { pr: null, nom: null };
        var input = doc.querySelector('input[name="nvNain"]');
        if (input && input.getAttribute('value')) info.nom = input.getAttribute('value');
        var rows = doc.querySelectorAll('.bloc-perso tr');
        for (var i = 0; i < rows.length; i++) {
            var label = rows[i].querySelector('.bloc_droit');
            if (!label) continue;
            if (!/ridicule/i.test(label.textContent || '')) continue;
            var value = rows[i].querySelector('td b');
            if (!value) continue;
            var m = /(\d+)/.exec(value.textContent || '');
            if (m) info.pr = parseInt(m[1], 10);
        }
        return info;
    }

    function persoUrlCandidates() {
        var candidates = [];
        var links = document.querySelectorAll('a[href]');
        for (var i = 0; i < links.length; i++) {
            var href = links[i].getAttribute('href') || '';
            if (/perso/i.test(href)) {
                candidates.push(new URL(href, location.href).href);
            }
        }
        candidates.push(location.origin + '/jeu/perso.php');
        var dir = location.pathname.replace(/[^/]*$/, '');
        candidates.push(location.origin + dir + 'perso.php' + location.search);
        return candidates.filter(function (v, i, a) { return a.indexOf(v) === i; });
    }

    function fetchMyInfo() {
        var candidates = persoUrlCandidates();
        var chain = Promise.resolve(null);
        candidates.forEach(function (url) {
            chain = chain.then(function (info) {
                if (info && info.pr !== null) return info;
                return fetch(url, { credentials: 'include' })
                    .then(function (r) { return r.text(); })
                    .then(function (html) {
                        var parsed = parsePersoPage(html);
                        return (parsed.pr !== null || parsed.nom) ? parsed : info;
                    })
                    .catch(function () { return info; });
            });
        });
        return chain;
    }

    function loadMyInfo(forceRefresh) {
        var cached = null;
        try { cached = JSON.parse(localStorage.getItem(MY_PR_CACHE_KEY) || 'null'); } catch (e) { cached = null; }
        if (!forceRefresh && cached && typeof cached.pr === 'number' && Date.now() - cached.ts < MY_PR_CACHE_TTL) {
            return Promise.resolve(cached);
        }
        return fetchMyInfo().then(function (info) {
            if (info && info.pr !== null) {
                try {
                    localStorage.setItem(MY_PR_CACHE_KEY, JSON.stringify({ ts: Date.now(), pr: info.pr, nom: info.nom }));
                } catch (e) { /* stockage indisponible */ }
            }
            return info || (cached && typeof cached.pr === 'number' ? cached : { pr: null, nom: null });
        }).catch(function () {
            return cached && typeof cached.pr === 'number' ? cached : { pr: null, nom: null };
        });
    }

    function loadSlaps() {
        try {
            var s = JSON.parse(localStorage.getItem(SLAPS_CACHE_KEY) || 'null');
            if (s && typeof s === 'object') return s;
        } catch (e) { /* stockage indisponible */ }
        return { given: {}, givenTuSeen: 0, givenMoiSeen: 0, received: 0, receivedSeen: 0 };
    }

    function saveSlaps(slaps) {
        try {
            localStorage.setItem(SLAPS_CACHE_KEY, JSON.stringify(slaps));
        } catch (e) { /* stockage indisponible */ }
    }

    function countNewTargets(slaps, seenKey, matches, extractTarget) {
        var seen = slaps[seenKey] || 0;
        if (matches.length > seen) {
            matches.slice(seen).forEach(function (eventText) {
                var key = normalizeName(extractTarget(eventText));
                if (key) slaps.given[key] = (slaps.given[key] || 0) + 1;
            });
            slaps[seenKey] = matches.length;
        }
    }

    function registerGifleEvents(docs, myName) {
        var slaps = loadSlaps();
        var text = docs.map(function (d) {
            return d.body ? d.body.textContent : '';
        }).join(' ').replace(/ /g, ' ');
        var myKey = myName ? normalizeName(myName) : null;

        var tuMatches = text.match(/tu as gifl[ée] [^!]+!/gi) || [];
        countNewTargets(slaps, 'givenTuSeen', tuMatches, function (t) {
            return /tu as gifl[ée] (.+?) !/i.exec(t)[1];
        });

        if (myKey) {
            var re = /([^!]+?) a gifl[ée] ([^!]+?) !/gi;
            var moiMatches = [];
            var m;
            while ((m = re.exec(text)) !== null) {
                if (normalizeName(m[1]) === myKey && normalizeName(m[2])) moiMatches.push(m[2]);
            }
            countNewTargets(slaps, 'givenMoiSeen', moiMatches, function (t) { return t; });
        }

        var receivedMatches = text.match(/[^!]+ t'a gifl[ée] !/gi) || [];
        if (receivedMatches.length > (slaps.receivedSeen || 0)) {
            slaps.received += receivedMatches.length - (slaps.receivedSeen || 0);
            slaps.receivedSeen = receivedMatches.length;
        }

        saveSlaps(slaps);
        return slaps;
    }

    function effectivePr(prMap, slaps, name) {
        var key = normalizeName(name);
        var base = prMap[key];
        if (typeof base !== 'number') return undefined;
        return Math.max(0, base - (slaps.given[key] || 0));
    }

    function resolveMyPr(prMap, myName, persoInfo) {
        if (myName) {
            var key = normalizeName(myName);
            if (typeof prMap[key] === 'number') return prMap[key];
            return 0;
        }
        return (persoInfo && typeof persoInfo.pr === 'number') ? persoInfo.pr : null;
    }

    function isGiflable(myPr, targetPr) {
        if (typeof myPr !== 'number' || typeof targetPr !== 'number') return false;
        return targetPr >= myPr + 5 && targetPr >= 2 * myPr;
    }

    function injectStyle(doc) {
        if (doc.getElementById('nainwak-gifles-style')) return;
        var style = doc.createElement('style');
        style.id = 'nainwak-gifles-style';
        style.textContent =
            '#' + PANEL_ID + '{margin:8px 0;padding:6px 10px;border:2px solid #7a4a00;background:#fff3d6;border-radius:6px;font-weight:bold;}' +
            '#' + PANEL_ID + ' .pr-refresh{cursor:pointer;font-weight:normal;text-decoration:underline;margin-left:8px;}' +
            '.' + INFO_CLASS + '{color:#7a4a00;font-weight:bold;white-space:nowrap;}' +
            '.' + INFO_CLASS + '.pr-high{color:#c00;}' +
            '.giflable{background:#e6ffe6 !important;}';
        doc.head.appendChild(style);
    }

    function findNainBlocks(doc) {
        var pattern = /\(Niveau\s*:\s*\d+/;
        var all = doc.querySelectorAll('*');
        var blocks = [];
        for (var i = 0; i < all.length; i++) {
            var el = all[i];
            if (!pattern.test(el.textContent || '')) continue;
            var nested = false;
            for (var j = 0; j < el.children.length; j++) {
                if (pattern.test(el.children[j].textContent || '')) { nested = true; break; }
            }
            if (!nested) blocks.push(el);
        }
        return blocks;
    }

    function extractNainName(text) {
        var m = /(?:\[[^\]]*\]\s*)+([^\[\]\(]+)\(Niveau\s*:\s*\d+/.exec(text) ||
                /([^\[\]\(]+)\(Niveau\s*:\s*\d+/.exec(text);
        return m ? m[1].trim() : null;
    }

    function annotate(doc, nains, prMap, myPr, slaps) {
        doc.querySelectorAll('.' + INFO_CLASS).forEach(function (el) { el.remove(); });
        var oldPanel = doc.getElementById(PANEL_ID);
        if (oldPanel) oldPanel.remove();
        doc.querySelectorAll('.giflable').forEach(function (el) { el.classList.remove('giflable'); });

        var adjustedMyPr = (typeof myPr === 'number') ? Math.max(0, myPr - slaps.received) : myPr;

        var byName = {};
        nains.forEach(function (n) { byName[normalizeName(n.nom)] = n; });

        var blocks = findNainBlocks(doc);
        var giflables = [];

        blocks.forEach(function (block) {
            var text = (block.textContent || '').replace(/ /g, ' ');
            var nom = extractNainName(text);
            if (!nom) return;
            var nain = byName[normalizeName(nom)];
            if (!nain) return;
            var pr = effectivePr(prMap, slaps, nain.nom);
            var giflable = isGiflable(adjustedMyPr, pr);
            var span = doc.createElement('span');
            span.className = INFO_CLASS;
            var prText = (typeof pr === 'number') ? 'PR : ' + pr : 'PR : ?';
            if (typeof pr === 'number' && pr >= 50) span.classList.add('pr-high');
            span.textContent = (giflable ? ' 👋 giflable — ' : ' — ') + prText;
            block.appendChild(span);
            if (giflable) {
                block.classList.add('giflable');
                giflables.push({ nom: nain.nom, pr: pr });
            }
        });

        if (blocks.length) insertPanel(doc, giflables, blocks[0], adjustedMyPr);
    }

    function insertPanel(doc, giflables, beforeBlock, myPr) {
        giflables.sort(function (a, b) { return b.pr - a.pr; });
        var panel = doc.createElement('div');
        panel.id = PANEL_ID;

        var title = doc.createElement('span');
        title.textContent = '👋 Nains giflables pour toi' +
            (typeof myPr === 'number' ? ' (tes PR : ' + myPr + ', il faut PR cible ≥ ' + (myPr + 5) + ' et ≥ ' + (2 * myPr) + ')' : '') +
            ' — ' + giflables.length + ' dans cette détection : ';
        panel.appendChild(title);

        panel.appendChild(doc.createTextNode(giflables.length
            ? giflables.map(function (g) { return g.nom + ' (PR : ' + g.pr + ')'; }).join(', ')
            : 'aucun'));

        var refresh = doc.createElement('span');
        refresh.className = 'pr-refresh';
        refresh.textContent = '[mettre à jour les PR]';
        refresh.addEventListener('click', function () {
            var found = findDetectionDoc(collectDocs());
            if (!found) return;
            Promise.all([loadPrMap(true), loadMyInfo(true)]).then(function (results) {
                var prMap = results[0];
                var myName = findMyName(collectDocs());
                var myPr = resolveMyPr(prMap, myName, results[1]);
                annotate(found.doc, found.nains, prMap, myPr, registerGifleEvents(collectDocs(), myName));
            });
        });
        panel.appendChild(refresh);

        beforeBlock.parentNode.insertBefore(panel, beforeBlock);
    }

    function main() {
        var attempts = 0;
        function tryRun() {
            var docs = collectDocs();
            var found = findDetectionDoc(docs);
            if (!found) {
                if (++attempts < 20) setTimeout(tryRun, 500);
                return;
            }
            var doc = found.doc;
            var nains = found.nains;
            injectStyle(doc);
            var myName = findMyName(docs);
            Promise.all([loadPrMap(false), loadMyInfo(false)]).then(function (results) {
                var prMap = results[0];
                var myPr = resolveMyPr(prMap, myName, results[1]);
                var slaps = registerGifleEvents(docs, myName);
                annotate(doc, nains, prMap, myPr, slaps);
            });
        }
        tryRun();
    }

    main();
})();
