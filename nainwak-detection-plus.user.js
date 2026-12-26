// ==UserScript==
// @name         Nainwak - Détection+ : PR, gifles, détecteurs & mainco
// @namespace    https://www.nainwak.com/
// @version      2.0.15
// @description  Sur la page de détection de Nainwak : PR de chaque nain, nains giflables (PR cible >= vos PR + 5 et >= 2x vos PR), détecteurs meilleurs que le vôtre (portées Biblionainwak) et main collantes, avec clignotants jaune/bleu sur la map.
// @match        *://www.nainwak.com/*
// @match        *://nainwak.com/*
// @downloadURL  https://raw.githubusercontent.com/Gina-ravioli/test/vibe/nainwak-detect-gifles-pr-87d0d1/nainwak-detection-plus.user.js
// @updateURL    https://raw.githubusercontent.com/Gina-ravioli/test/vibe/nainwak-detect-gifles-pr-87d0d1/nainwak-detection-plus.user.js
// @grant        GM.xmlHttpRequest
// @connect      www.biblionainwak.com
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    var PR_CACHE_KEY = 'nainwak-pr-ridicule-v2';
    var PR_CACHE_TTL = 30 * 60 * 1000;
    var MY_PR_CACHE_KEY = 'nainwak-my-pr';
    var MY_PR_CACHE_TTL = 60 * 60 * 1000;
    var MY_DET_CACHE_KEY = 'nainwak-my-detecteur';
    var MY_DET_CACHE_TTL = 30 * 60 * 1000;
    var BIBLIO_CACHE_KEY = 'nainwak-biblio-portees';
    var BIBLIO_CACHE_TTL = 24 * 60 * 60 * 1000;
    var SLAPS_CACHE_KEY = 'nainwak-slap-counter';
    var MAX_SCORE_PAGES = 20;
    var PANEL_ID = 'nainwak-gifles-panel';
    var INFO_CLASS = 'nainwak-detect-info';
    var BIBLIO_DETECTEURS_URL = 'https://www.biblionainwak.com/objets/detecteurs/portee/desc/';
    var FALLBACK_PORTEES = {
        'satellite d observation': 15, 'dragon radar': 11, 'jumelle': 11, 'serveur de dt': 10,
        'sonde spatial': 10, 'attrape reve divin': 9, 'pseudopode': 9, 'pigeon voyageur': 8,
        'webcam': 7, 'drone de reconnaissance': 6, 'ni tranches ni rondelles': 6,
        'ordinainteur portable': 6, 'grand livre de la gnf': 5, 'limier': 5, 'sextant': 5,
        'shauve couris': 5, 'telephone portable': 5, 'tour de garde': 5, 'avion en papier': 4,
        'bottin telephonique': 4, 'nainwak news': 4, 'neuille de la mort': 4, 'boule de cristal': 3,
        'l espion': 3, 'television': 3, 'detecteur de metaux': 2, 'tripes de poulet': 2,
        'pseudopode arrache': 1, 'bandeau noir': 0
    };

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
            if (fields.length >= 8) {
                nains.push({ id: fields[0], photo: fields[1], nom: decodeEntities(fields[2]).trim(), distance: parseInt(fields[7], 10) || 0 });
            }
        }
        return nains;
    }

    function parseTabobjet(html) {
        var objets = [];
        var regex = /tabobjet\[\d+\]\s*=\s*\[([\s\S]*?)\];/g;
        var match;
        while ((match = regex.exec(html)) !== null) {
            var fields = splitJsArray(match[1]);
            if (fields.length >= 7) {
                objets.push({
                    id: fields[0],
                    nom: fields[2],
                    distance: fields[3],
                    x: fields[4],
                    y: fields[5],
                    categorie: fields[6]
                });
            }
        }
        return objets;
    }

    function decodeResponse(r) {
        return r.arrayBuffer().then(function (buf) {
            var charset = null;
            var ct = r.headers.get('content-type') || '';
            var m = /charset=([\w-]+)/i.exec(ct);
            if (m) charset = m[1];
            if (!charset) {
                var sniff = new TextDecoder('iso-8859-1').decode(buf);
                var mm = /charset=["']?([\w-]+)/i.exec(sniff);
                charset = mm ? mm[1] : 'utf-8';
            }
            try {
                return new TextDecoder(charset).decode(buf);
            } catch (e) {
                return new TextDecoder('utf-8').decode(buf);
            }
        });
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
                .then(decodeResponse)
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

    function parseBiblioPortees(html) {
        var map = {};
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var rows = doc.querySelectorAll('tr');
        for (var i = 0; i < rows.length; i++) {
            var cells = rows[i].querySelectorAll('td, th');
            if (cells.length < 2) continue;
            var name = (cells[0].textContent || '').replace(/ /g, ' ').trim();
            var portee = parseInt((cells[1].textContent || '').replace(/ /g, ' ').trim(), 10);
            if (name && !isNaN(portee)) {
                var key = normalizeName(name);
                if (key) map[key] = portee;
            }
        }
        return map;
    }

    function fetchBiblioPortees() {
        return new Promise(function (resolve) {
            if (typeof GM !== 'undefined' && GM.xmlHttpRequest) {
                GM.xmlHttpRequest({
                    method: 'GET',
                    url: BIBLIO_DETECTEURS_URL,
                    onload: function (r) { resolve(parseBiblioPortees(r.responseText)); },
                    onerror: function () { resolve({}); },
                    ontimeout: function () { resolve({}); }
                });
            } else {
                resolve({});
            }
        });
    }

    function loadBiblioPortees(forceRefresh) {
        var cached = null;
        try { cached = JSON.parse(localStorage.getItem(BIBLIO_CACHE_KEY) || 'null'); } catch (e) { cached = null; }
        if (!forceRefresh && cached && cached.data && Date.now() - cached.ts < BIBLIO_CACHE_TTL) {
            return Promise.resolve(cached.data);
        }
        return fetchBiblioPortees().then(function (data) {
            var merged = {};
            Object.keys(FALLBACK_PORTEES).forEach(function (k) { merged[k] = FALLBACK_PORTEES[k]; });
            Object.keys(data || {}).forEach(function (k) { merged[k] = data[k]; });
            try {
                localStorage.setItem(BIBLIO_CACHE_KEY, JSON.stringify({ ts: Date.now(), data: merged }));
            } catch (e) { /* stockage indisponible */ }
            return merged;
        }).catch(function () {
            if (cached && cached.data) return cached.data;
            var fb = {};
            Object.keys(FALLBACK_PORTEES).forEach(function (k) { fb[k] = FALLBACK_PORTEES[k]; });
            return fb;
        });
    }

    function parseInventaire(html) {
        var det = null;
        var regex = /mip\(([\s\S]*?)\);/g;
        var match;
        while ((match = regex.exec(html)) !== null) {
            var f = splitJsArray(match[1]);
            if (f.length < 6) continue;
            if (!/d[ée]tecteur/i.test(f[5])) continue;
            var entry = { nom: f[1], model: f[4], portee: parseInt(f[7], 10) };
            if (!det || (entry.model === 'bonnet' && det.model !== 'bonnet')) det = entry;
        }
        return det;
    }

    function sessionId(docs) {
        var urls = [location.href];
        (docs || []).forEach(function (d) {
            try {
                var links = d.querySelectorAll('a[href]');
                for (var i = 0; i < links.length && i < 50; i++) urls.push(links[i].getAttribute('href') || '');
            } catch (e) { /* ignore */ }
        });
        for (var j = 0; j < urls.length; j++) {
            var m = /[?&]IDS=([a-f0-9]+)/i.exec(urls[j]);
            if (m) return m[1];
        }
        return null;
    }

    function inventUrlCandidates(docs) {
        var dir = location.pathname.replace(/[^/]*$/, '');
        var sid = sessionId(docs);
        var candidates = [];
        if (sid) {
            candidates.push(location.origin + '/jeu/invent.php?IDS=' + sid);
            candidates.push(location.origin + dir + 'invent.php?IDS=' + sid);
        }
        candidates.push(location.origin + '/jeu/invent.php' + location.search);
        candidates.push(location.origin + '/jeu/invent.php');
        return candidates.filter(function (v, i, a) { return a.indexOf(v) === i; });
    }

    function fetchMyDetecteur(docs) {
        var chain = Promise.resolve(null);
        inventUrlCandidates(docs).forEach(function (url) {
            chain = chain.then(function (det) {
                if (det) return det;
                return fetch(url, { credentials: 'include' })
                    .then(decodeResponse)
                    .then(function (html) { return parseInventaire(html); })
                    .catch(function () { return null; });
            });
        });
        return chain;
    }

    function loadMyDetecteur(forceRefresh, docs) {
        var cached = null;
        try { cached = JSON.parse(localStorage.getItem(MY_DET_CACHE_KEY) || 'null'); } catch (e) { cached = null; }
        if (!forceRefresh && cached && cached.nom && typeof cached.portee === 'number' && Date.now() - cached.ts < MY_DET_CACHE_TTL) {
            return Promise.resolve(cached);
        }
        return fetchMyDetecteur(docs).then(function (det) {
            var out = det ? { nom: det.nom, portee: isNaN(det.portee) ? null : det.portee } : { nom: null, portee: 1 };
            if (out.nom && typeof out.portee === 'number') {
                try {
                    localStorage.setItem(MY_DET_CACHE_KEY, JSON.stringify({ ts: Date.now(), nom: out.nom, portee: out.portee }));
                } catch (e) { /* stockage indisponible */ }
            }
            return out;
        }).catch(function () {
            return cached && cached.nom ? cached : { nom: null, portee: 1 };
        });
    }

    function collectDocs() {
        var docs = [document];
        var roots = [window];
        try { if (window.top && window.top !== window) roots.push(window.top); } catch (e) { /* ignore */ }
        roots.forEach(function (root) {
            (function walk(w) {
                for (var i = 0; i < w.frames.length; i++) {
                    try {
                        var f = w.frames[i];
                        if (f.document && docs.indexOf(f.document) === -1) {
                            docs.push(f.document);
                            walk(f);
                        }
                    } catch (e) { /* frame cross-origin */ }
                }
            })(root);
        });
        return docs;
    }

    function findDetectionDoc(docs) {
        for (var i = 0; i < docs.length; i++) {
            try {
                var html = docs[i].documentElement.innerHTML;
                var nains = parseTabavat(html);
                if (nains.length) return { doc: docs[i], nains: nains, objets: parseTabobjet(html) };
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
                if (/menu/i.test(href)) {
                    var nameEl = doc.querySelector('.news-titre td:last-of-type') || doc.querySelector('.news-titre table td:last-child');
                    if (nameEl && normalizeName(nameEl.textContent)) return nameEl.textContent.trim();
                    var links = doc.querySelectorAll('a[href]');
                    for (var j = 0; j < links.length; j++) {
                        if (/perso/i.test(links[j].getAttribute('href') || '') && links[j].textContent.trim()) {
                            return links[j].textContent.trim();
                        }
                    }
                }
                if (doc.body) {
                    var m = /pseudo\s*:\s*([^\n|<]{1,50})/i.exec(doc.body.textContent || '');
                    if (m && normalizeName(m[1])) return m[1].trim();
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
        var candidates = [];
        try { candidates = persoUrlCandidates(); } catch (e) { /* ignore */ }
        var chain = Promise.resolve(null);
        candidates.forEach(function (url) {
            chain = chain.then(function (info) {
                if (info && info.pr !== null) return info;
                return fetch(url, { credentials: 'include' })
                    .then(decodeResponse)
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

    function resolveMyPr(prMap, myName, persoInfo) {
        if (myName) {
            var key = normalizeName(myName);
            if (typeof prMap[key] === 'number') return prMap[key];
            return 0;
        }
        return (persoInfo && typeof persoInfo.pr === 'number') ? persoInfo.pr : null;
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

    function lookupPr(prMap, name) {
        var key = normalizeName(name);
        if (typeof prMap[key] === 'number') return { pr: prMap[key], key: key };
        var keys = Object.keys(prMap);
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            if (k.length >= 4 && (key.slice(-k.length - 1) === ' ' + k || k.slice(-key.length - 1) === ' ' + key)) {
                return { pr: prMap[k], key: k };
            }
        }
        return null;
    }

    function effectivePr(prMap, slaps, name) {
        var found = lookupPr(prMap, name);
        if (!found) return undefined;
        return Math.max(0, found.pr - (slaps.given[found.key] || 0));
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
            '#' + PANEL_ID + '{display:block;margin:0 0 6px 0;padding:0;border:none;background:transparent;font-weight:bold;}' +
            '#' + PANEL_ID + ' .pr-inner{display:inline-block;max-width:100%;background:#fff3d6;padding:4px 8px;}' +
            '#' + PANEL_ID + ' .pr-line{display:block;}' +
            '#' + PANEL_ID + ' .pr-refresh{cursor:pointer;font-weight:normal;text-decoration:underline;margin-left:8px;}' +
            '.' + INFO_CLASS + '{color:#7a4a00;font-weight:bold;white-space:nowrap;}' +
            '.' + INFO_CLASS + '.pr-high{color:#c00;}' +
            '.giflable{background:#e6ffe6 !important;}';
        doc.head.appendChild(style);
    }

    function injectMapStyle(doc) {
        if (doc.getElementById('nainwak-gifles-mapstyle')) return;
        var style = doc.createElement('style');
        style.id = 'nainwak-gifles-mapstyle';
        style.textContent =
            '@keyframes nwgblinkY{0%,100%{box-shadow:inset 0 0 0 3px rgba(255,238,0,.95);}50%{box-shadow:inset 0 0 0 3px rgba(255,238,0,0);}}' +
            '@keyframes nwgblinkB{0%,100%{box-shadow:inset 0 0 0 3px rgba(3,169,244,.95);}50%{box-shadow:inset 0 0 0 3px rgba(3,169,244,0);}}' +
            '.nwg-blink-yellow{animation:nwgblinkY 1s infinite;}' +
            '.nwg-blink-blue{animation:nwgblinkB 1s infinite;}';
        doc.head.appendChild(style);
    }

    function findNainElement(doc, nom) {
        var scope = doc.getElementById('pagedetect') || doc;
        var all = scope.querySelectorAll('*');
        var norm = normalizeName(nom);
        var nomLow = nom.trim().toLowerCase();
        var fallback = null;
        for (var i = 0; i < all.length; i++) {
            var el = all[i];
            var t = (el.textContent || '').replace(/ /g, ' ').trim();
            if (!t || t.length > 400) continue;
            var tLow = t.toLowerCase();
            if (tLow.indexOf(nomLow) === -1) continue;
            var nested = false;
            for (var j = 0; j < el.children.length; j++) {
                if ((el.children[j].textContent || '').toLowerCase().indexOf(nomLow) !== -1) { nested = true; break; }
            }
            if (nested) continue;
            var stripped = t.replace(/^(\[[^\]]*\]\s*)+/, '');
            var head = stripped.split(/\s+-\s+|\s*\(/)[0];
            if (normalizeName(head) === norm) return el;
            if (!fallback) fallback = el;
        }
        return fallback;
    }

    function nainLineContainer(el) {
        var cur = el;
        var line = el;
        while (cur && cur.parentNode && cur.parentNode.id !== 'pagedetect' && cur.parentNode !== cur.ownerDocument.body) {
            cur = cur.parentNode;
            if (/(distance|Longueur|Attaquer|Écrire|Gifler)/i.test(cur.textContent || '')) line = cur;
        }
        return line;
    }

    function markMap(docs, yellowPositions, bluePositions) {
        var mapDoc = null;
        for (var i = 0; i < docs.length; i++) {
            try {
                if (docs[i].location && /map\.php/i.test(docs[i].location.href)) { mapDoc = docs[i]; break; }
            } catch (e) { /* ignore */ }
        }
        if (!mapDoc) return;
        injectMapStyle(mapDoc);
        var yellow = {};
        yellowPositions.forEach(function (p) { yellow[p.x + ',' + p.y] = true; });
        var blue = {};
        bluePositions.forEach(function (p) { blue[p.x + ',' + p.y] = true; });

        var els = mapDoc.querySelectorAll('[onclick],[onmouseover],[onmouseout]');
        for (var k = 0; k < els.length; k++) {
            var el = els[k];
            var attrs = [el.getAttribute('onclick'), el.getAttribute('onmouseover'), el.getAttribute('onmouseout')];
            for (var a = 0; a < attrs.length; a++) {
                var attr = attrs[a] || '';
                var m = /destx=(\d+)&desty=(\d+)/.exec(attr) || /gtc\((\d+),\s*(\d+)\)/.exec(attr);
                if (!m) continue;
                var key = m[1] + ',' + m[2];
                if (yellow[key]) el.classList.add('nwg-blink-yellow');
                if (blue[key]) el.classList.add('nwg-blink-blue');
            }
        }
    }

    var lastCtx = null;

    function observeMutations(doc) {
        if (doc.__nwgObserver) return;
        if (!doc.body) return;
        var timer = null;
        var obs = new MutationObserver(function () {
            if (!lastCtx || lastCtx.doc !== doc) return;
            clearTimeout(timer);
            timer = setTimeout(function () {
                var c = lastCtx;
                if (c.doc.__nwgObserver) { c.doc.__nwgObserver.disconnect(); c.doc.__nwgObserver = null; }
                annotate(c.doc, c.nains, c.objets, c.prMap, c.myPr, c.slaps, c.myName, c.myDet, c.biblioPortees, c.docs);
            }, 300);
        });
        obs.observe(doc.body, { childList: true, subtree: true });
        doc.__nwgObserver = obs;
    }

    function annotate(doc, nains, objets, prMap, myPr, slaps, myName, myDet, biblioPortees, docs) {
        if (doc.__nwgObserver) { doc.__nwgObserver.disconnect(); doc.__nwgObserver = null; }
        doc.querySelectorAll('.' + INFO_CLASS).forEach(function (el) { el.remove(); });
        var oldPanel = doc.getElementById(PANEL_ID);
        if (oldPanel) oldPanel.remove();
        doc.querySelectorAll('.giflable').forEach(function (el) { el.classList.remove('giflable'); });

        var adjustedMyPr = (typeof myPr === 'number') ? Math.max(0, myPr - slaps.received) : myPr;

        var giflables = [];
        var firstLine = null;

        nains.forEach(function (nain) {
            var el = findNainElement(doc, nain.nom);
            if (!el) return;
            var line = nainLineContainer(el);
            if (!firstLine) firstLine = line;
            var pr = effectivePr(prMap, slaps, nain.nom);
            var giflable = isGiflable(adjustedMyPr, pr);
            var span = doc.createElement('span');
            span.className = INFO_CLASS;
            var prText = (typeof pr === 'number') ? 'PR : ' + pr : 'PR : ?';
            if (typeof pr === 'number' && pr >= 50) span.classList.add('pr-high');
            span.textContent = (giflable ? ' 👋 giflable — ' : ' — ') + prText;
            el.appendChild(span);
            if (giflable) {
                line.classList.add('giflable');
                giflables.push({ nom: nain.nom, pr: pr });
            }
        });

        var myPortee = (myDet && typeof myDet.portee === 'number') ? myDet.portee : 1;
        if (!Object.keys(biblioPortees).length) console.warn('[nainwak-gifles] table des portées biblio vide');
        var meilleurs = [];
        var yellowPos = [];
        objets.forEach(function (o) {
            if (!/d[ée]tecteur/i.test(o.categorie)) return;
            var p = biblioPortees[normalizeName(o.nom)];
            if (typeof p === 'number' && p > myPortee) {
                meilleurs.push({ nom: o.nom, portee: p, x: o.x, y: o.y });
                yellowPos.push({ x: o.x, y: o.y });
            }
        });
        var maincos = [];
        var bluePos = [];
        objets.forEach(function (o) {
            if (/main\s*collante|mainco/i.test(o.nom)) {
                maincos.push({ nom: o.nom, x: o.x, y: o.y });
                bluePos.push({ x: o.x, y: o.y });
            }
        });

        markMap(docs, yellowPos, bluePos);

        insertPanel(doc, giflables, adjustedMyPr, myDet, meilleurs, maincos);
        observeMutations(doc);
        return giflables.length;
    }

    function insertPanel(doc, giflables, myPr, myDet, meilleurs, maincos) {
        giflables.sort(function (a, b) { return b.pr - a.pr; });
        var panel = doc.createElement('div');
        panel.id = PANEL_ID;
        var inner = doc.createElement('span');
        inner.className = 'pr-inner';
        panel.appendChild(inner);

        function addLine(text) {
            var line = doc.createElement('span');
            line.className = 'pr-line';
            line.textContent = text;
            inner.appendChild(line);
        }

        if (meilleurs.length) {
            var myPortee = (myDet && typeof myDet.portee === 'number') ? myDet.portee : 1;
            addLine('🔭 Détecteurs meilleurs que le tien (portée ' + myPortee + ') : ' +
                meilleurs.map(function (d) { return d.nom + ' (portée ' + d.portee + ', pos ' + d.x + ',' + d.y + ')'; }).join(' ; ') +
                ' — clignotent en jaune sur la map');
        }

        if (maincos.length) {
            addLine('🖐 Main collantes en vue : ' +
                maincos.map(function (m) { return 'pos ' + m.x + ',' + m.y; }).join(' ; ') +
                ' — clignotent en bleu sur la map');
        }

        addLine('👋 Nains giflables pour toi' +
            (typeof myPr === 'number' ? ' (tes PR : ' + myPr + ', il faut PR cible ≥ ' + (myPr + 5) + ' et ≥ ' + (2 * myPr) + ')' : ' (tes PR : inconnues)') +
            ' — ' + giflables.length + ' dans cette détection : ' +
            (giflables.length ? giflables.map(function (g) { return g.nom + ' (PR : ' + g.pr + ')'; }).join(', ') : 'aucun'));

        var refresh = doc.createElement('span');
        refresh.className = 'pr-refresh';
        refresh.textContent = '[mettre à jour les PR]';
        refresh.addEventListener('click', function () { runOnce(true); });
        inner.appendChild(refresh);

        var pd = doc.getElementById('pagedetect');
        if (pd) pd.insertBefore(panel, pd.firstChild);
        else doc.body.insertBefore(panel, doc.body.firstChild);
    }

    function runOnce(forceRefresh) {
        var docs = collectDocs();
        var found = findDetectionDoc(docs);
        if (!found) return false;
        var doc = found.doc;
        if (doc.__nainwakGiflesRunning && !forceRefresh) return true;
        doc.__nainwakGiflesRunning = true;
        var nains = found.nains;
        var objets = found.objets;
        injectStyle(doc);
        var myName = findMyName(docs);
        Promise.all([loadPrMap(forceRefresh), loadMyInfo(forceRefresh), loadMyDetecteur(forceRefresh, docs), loadBiblioPortees(forceRefresh)]).then(function (results) {
            var prMap = results[0];
            var myPr = resolveMyPr(prMap, myName, results[1]);
            var myDet = results[2] || { nom: null, portee: null };
            var biblioPortees = results[3] || {};
            if (myDet && myDet.nom && (myDet.portee === null || myDet.portee === 0)) {
                var bp = biblioPortees[normalizeName(myDet.nom)];
                if (typeof bp === 'number') myDet.portee = bp;
            }
            if (myDet && myDet.portee === null) {
                var maxDist = 1;
                nains.forEach(function (n) { if (n.distance > maxDist) maxDist = n.distance; });
                objets.forEach(function (o) { var d = parseInt(o.distance, 10) || 0; if (d > maxDist) maxDist = d; });
                myDet.portee = maxDist;
            }
            var slaps = registerGifleEvents(docs, myName);
            annotate(doc, nains, objets, prMap, myPr, slaps, myName, myDet, biblioPortees, docs);
            lastCtx = { doc: doc, nains: nains, objets: objets, prMap: prMap, myPr: myPr, slaps: slaps, myName: myName, myDet: myDet, biblioPortees: biblioPortees, docs: docs };
        }).catch(function (e) {
            console.error('[nainwak-gifles] erreur chargement, annotation sans PR:', e);
            annotate(doc, nains, objets, {}, null, loadSlaps(), myName, { nom: null, portee: 1 }, {}, docs);
        });
        return true;
    }

    function main() {
        var attempts = 0;
        (function poll() {
            if (!runOnce(false)) {
                if (++attempts < 20) setTimeout(poll, 500);
            }
        })();
    }

    try {
        main();
    } catch (e) {
        console.error('[nainwak-gifles] erreur fatale:', e);
    }
})();
