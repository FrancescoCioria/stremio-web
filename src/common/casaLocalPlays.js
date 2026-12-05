// Copyright (C) 2017-2026 Smart code 203358507
//
// Ultima volta che QUESTA tile ha fatto partire un titolo (meta id -> ms).
//
// mergeWatchlist (casaWatchlist.js) posiziona le nostre card con l'`activity`
// del backend, che subito dopo una visione e' VECCHIA (library in cache fino a
// 1h; all'avvio, la copia salvata della volta prima): il titolo appena visto
// finiva dietro card aggiunte giorni prima, e saliva solo a risposta fresca
// (05/12/2026). Vince il piu' recente fra backend e locale: il locale non fa
// mai sembrare piu' vecchio un titolo visto da un altro device.
//
// ⚠️ Scrittura IMMEDIATA, non raggruppata come PersistentCache: la tile si
// chiude con un kill forzato pochi secondi dopo l'uscita.

const KEY = 'casa:cw-local-plays';
const MAX_ENTRIES = 100;

// Pure (testabile): unisce `plays` dentro `activity`, vince il piu' recente.
const withLocalPlays = (activity, plays) => {
    const out = { ...activity };
    for (const [id, t] of Object.entries(plays || {})) {
        if (Number.isFinite(t) && !(out[id] >= t)) out[id] = t;
    }
    return out;
};

const readLocalPlays = () => {
    try {
        const parsed = JSON.parse(window.localStorage.getItem(KEY) || '{}');
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_e) {
        return {};
    }
};

const recordLocalPlay = (metaId, at = Date.now()) => {
    if (typeof metaId !== 'string' || metaId.length === 0) return;
    try {
        const plays = readLocalPlays();
        plays[metaId] = at;
        const kept = Object.entries(plays)
            .filter(([, t]) => Number.isFinite(t))
            .sort((a, b) => b[1] - a[1])
            .slice(0, MAX_ENTRIES);
        window.localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(kept)));
    } catch (_e) {
        // Storage negato o pieno: si torna al solo timestamp del backend.
    }
};

module.exports = { withLocalPlays, readLocalPlays, recordLocalPlay };
