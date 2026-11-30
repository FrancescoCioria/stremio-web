// Copyright (C) 2017-2026 Smart code 203358507
//
// Casa: ordine della griglia "Libreria" (pagina Library). Puro + test.
//
// Due famiglie di ordini, una sola lista per chi la usa:
// - quelli del CORE (`library.selectable.sorts`: ultimo visto, nome, ...),
//   che si scelgono cambiando l'URL (`?sort=`) e li calcola il core;
// - `added` (aggiunti di recente), NOSTRO: il core non ordina per data di
//   aggiunta e NON la passa alla UI (`_ctime` manca negli item serializzati,
//   verificato a runtime il 30/11/2026, nonostante il `.d.ts`). La data arriva
//   dal backend (`added` di `/stremio-addon/watchlist?all=1`, dai record
//   dell'API: c'e' su tutti i 62 titoli vivi dell'account). E' l'ordine che
//   risponde a "cosa abbiamo messo in lista?", quindi e' il default.
//
// La scelta si ricorda (localStorage, `SORT_PREF_KEY`) come nella pagina
// Giochi del launcher: chi riordina la libreria la vuole ritrovare cosi'.

const ADDED = 'added';
const DEFAULT_SORT = ADDED;
const SORT_PREF_KEY = 'casa:library-sort';

// Ordine in cui le voci compaiono nel menu. Un ordine del core che non e' in
// questa lista (versione nuova del core) va in coda, con l'etichetta del core.
const KNOWN_SORTS = [ADDED, 'lastwatched', 'name', 'namereverse', 'timeswatched', 'notwatched', 'watched'];

const sortLabelKey = (sort) => 'CASA_LIB_SORT_' + String(sort).toUpperCase();

// Gli ordini disponibili: `added` sempre, poi quelli che il core offre.
const availableSorts = (coreSorts) => {
    const core = Array.isArray(coreSorts) ? coreSorts.filter((s) => typeof s === 'string' && s !== ADDED) : [];
    const all = [ADDED, ...core];
    const rank = (s) => {
        const i = KNOWN_SORTS.indexOf(s);
        return i === -1 ? KNOWN_SORTS.length : i;
    };
    return [...new Set(all)].sort((a, b) => rank(a) - rank(b));
};

// L'ordine da usare: quello salvato se esiste ancora, se no il default.
const resolveSort = (saved, coreSorts) => (
    availableSorts(coreSorts).includes(saved) ? saved : DEFAULT_SORT
);

const isCoreSort = (sort) => sort !== ADDED;

// Applica l'ordine nostro; quelli del core arrivano gia' ordinati dal core.
// `added` = { id: ms } dal backend, che legge la library con una cache di
// un'ora: un titolo che li' non c'e' e' stato aggiunto DOPO, quindi va in
// cima (nell'ordine del core). Mappa vuota (backend giu', vecchio, ospite) =
// nessuna data per nessuno: si tiene l'ordine del core invece di inventarne uno.
const applySort = (items, sort, added) => {
    const list = Array.isArray(items) ? items : [];
    const dates = added && typeof added === 'object' ? added : {};
    if (sort !== ADDED || Object.keys(dates).length === 0) return list;
    const dateOf = (item) => {
        const t = item && dates[item._id || item.id];
        return typeof t === 'number' && Number.isFinite(t) ? t : null;
    };
    return list
        .map((item, i) => ({ item, i, t: dateOf(item) }))
        .sort((a, b) => {
            if (a.t === null && b.t === null) return a.i - b.i;
            if (a.t === null) return -1;
            if (b.t === null) return 1;
            return b.t - a.t || a.i - b.i;
        })
        .map(({ item }) => item);
};

module.exports = {
    ADDED,
    DEFAULT_SORT,
    SORT_PREF_KEY,
    sortLabelKey,
    availableSorts,
    resolveSort,
    isCoreSort,
    applySort,
};
