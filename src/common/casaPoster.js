// Copyright (C) 2017-2026 Smart code 203358507
//
// Casa: poster di una card di libreria (Continua a guardare) che ne e' senza.
// La library salva il poster dalla scheda al momento dell'aggiunta: con una
// scheda Cinemeta GREZZA (883, tt42026819, 25/10/2026: niente poster) la card
// restava col televisore grigio per sempre. Ripiego = lo stesso indirizzo che
// Cinemeta usa per i poster dei suoi cataloghi (metahub, per id IMDb), che per
// quel titolo esiste. Puro.

const metahubPoster = (id) => {
    const m = typeof id === 'string' ? id.match(/^(tt\d+)/) : null;
    return m ? `https://images.metahub.space/poster/small/${m[1]}/img` : null;
};

const posterFallback = (poster, id) => {
    if (typeof poster === 'string' && poster.length > 0) return poster;
    return metahubPoster(id) ?? poster;
};

// Secondo tentativo quando il poster c'e' ma NON CARICA: la library tiene
// l'indirizzo salvato all'aggiunta, e quelli IMDb/Amazon del 2017
// (`images-na.ssl-images-amazon.com/images/M/...`) oggi in parte danno 404
// (Babel, A Man Called Ove: 33 titoli vivi su 82 con quell'host, 30/11/2026)
// => televisore grigio. Ripiego = metahub per id IMDb, come i cataloghi.
// null = niente da riprovare (id non IMDb, o era gia' metahub).
const posterRetry = (poster, id) => {
    const alt = metahubPoster(id);
    return alt && alt !== poster ? alt : null;
};

module.exports = { posterFallback, posterRetry };
