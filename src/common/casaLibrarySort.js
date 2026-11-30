// Copyright (C) 2017-2026 Smart code 203358507
//
// Casa: ordine e filtro della griglia "Visti" (pagina Library). Puro + test.
//
// I dati arrivano tutti dal backend (`/stremio-addon/history`: ultima visione,
// volte guardato, tipo), quindi ordine e filtro si fanno qui, senza il core.
// L'ordine si ricorda (localStorage, `SORT_PREF_KEY`) come nella pagina
// Giochi del launcher; il filtro per tipo no (un filtro dimenticato
// nasconderebbe titoli per sempre).

const LASTWATCHED = 'lastwatched';
const DEFAULT_SORT = LASTWATCHED;
// Chiave nuova rispetto alla v4.198 (ordini della library del core, con
// "aggiunti di recente" di default): una scelta vecchia non vale qui.
const SORT_PREF_KEY = 'casa:seen-sort';
const SORTS = [LASTWATCHED, 'name', 'namereverse', 'timeswatched'];
const TYPES = ['movie', 'series'];

const sortLabelKey = (sort) => 'CASA_LIB_SORT_' + String(sort).toUpperCase();

const resolveSort = (saved) => (SORTS.includes(saved) ? saved : DEFAULT_SORT);

const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'it', { sensitivity: 'base' });
const byLastWatched = (a, b) => (b.lastWatched || 0) - (a.lastWatched || 0);

// Copia ordinata; a parita' decide l'ultima visione (poi il nome), cosi'
// l'ordine non dipende da come arriva la lista.
const applySort = (items, sort) => {
    const list = Array.isArray(items) ? [...items] : [];
    switch (sort) {
        case 'name':
            return list.sort((a, b) => byName(a, b) || byLastWatched(a, b));
        case 'namereverse':
            return list.sort((a, b) => byName(b, a) || byLastWatched(a, b));
        case 'timeswatched':
            return list.sort((a, b) => (b.timesWatched || 0) - (a.timesWatched || 0) || byLastWatched(a, b) || byName(a, b));
        default:
            return list.sort((a, b) => byLastWatched(a, b) || byName(a, b));
    }
};

// `type` null = tutto.
const applyType = (items, type) => (
    type ? (Array.isArray(items) ? items : []).filter((i) => i.type === type) : (Array.isArray(items) ? items : [])
);

module.exports = {
    DEFAULT_SORT,
    SORT_PREF_KEY,
    SORTS,
    TYPES,
    sortLabelKey,
    resolveSort,
    applySort,
    applyType,
};
