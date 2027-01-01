// Copyright (C) 2017-2026 Smart code 203358507
//
// Casa: nav col telecomando in una griglia di card (Discover, Continue
// Watching). Il prossimo si calcola dalla geometria, non dal numero di colonne
// (cambia con la larghezza). Chi chiama consuma l'evento: lo
// spatial-navigation-polyfill prima di spostare il focus SCROLLA di 40px per
// pressione finche' la fila sopra non e' in vista ("Su non risponde").

const DIRECTIONS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

const arrowDirection = (key) => DIRECTIONS[key] || null;

// La card adiacente ad `active` fra `cards`, o null se da quella parte non ce
// n'e' (bordo della griglia: decide la pagina).
const nextCardInGrid = (cards, active, dir) => {
    const horizontal = dir === 'left' || dir === 'right';
    const sign = dir === 'right' || dir === 'down' ? 1 : -1;
    const ar = active.getBoundingClientRect();
    const from = horizontal ? ar.left + ar.width / 2 : ar.top + ar.height / 2;
    let best = null;
    let bestDistance = Infinity;
    for (const card of cards) {
        if (card === active) continue;
        const r = card.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const aligned = horizontal ? cy >= ar.top && cy <= ar.bottom : cx >= ar.left && cx <= ar.right;
        const distance = sign * ((horizontal ? cx : cy) - from);
        if (aligned && distance > 0 && distance < bestDistance) {
            best = card;
            bestDistance = distance;
        }
    }
    return best;
};

// Giu' da una colonna vuota nell'ultima fila (incompleta): l'ultima card, se
// sta in una fila piu' sotto. ⚠️ Si confronta col CENTRO di `active`: la card a
// fuoco e' ingrandita (scale 1.16) e il suo bordo basso supera l'inizio della
// fila dopo.
const lastCardBelow = (cards, active) => {
    const last = cards[cards.length - 1];
    const ar = active.getBoundingClientRect();
    return last && last.getBoundingClientRect().top > ar.top + ar.height / 2 ? last : null;
};

const focusGridCard = (card, repeat) => {
    card.focus({ preventScroll: true });
    card.scrollIntoView({ behavior: repeat ? 'auto' : 'smooth', block: 'nearest', inline: 'nearest' });
};

module.exports = { arrowDirection, nextCardInGrid, lastCardBelow, focusGridCard };
