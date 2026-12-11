// Copyright (C) 2026 — Casa TV fork

// Misura dell'hero della home, card per card: quanto passa dal tasto al testo
// dipinto, allo sfondo e al logo caricati. Solo misura, nessun effetto.
//
// Perche': "l'hero si carica quando ci vado sopra" (11/12/2026) con i dati gia'
// portati in blocco all'apertura (`useCasaPrefetch`, backend `hero.ts`: 88
// titoli pronti in 587 ms). Sul Mac (Chrome, CPU rallentata 8x) testo a 34 ms e
// sfondo a 100 ms: il ritardo della TV (Firefox) non si riproduce, si misura li'.
//
// Campione: `where` (board/search: l'hero e' anche in Ricerca); `hit` = dati in
// memoria al focus; `commit` = ms dal tasto al commit React della card (tempo
// prima del render: navigazione, scroll, re-render del Board); `data`/`bg`/
// `poster`/`logo` = ms dal tasto al primo frame dipinto con quella cosa (null =
// mai arrivata; `poster` = ripiego sfocato senza sfondo); `dwell` = ms rimasti
// sulla card. ⚠️ Arrivo dopo `dwell` = censurato (l'utente era gia' passato
// oltre): conta come "non visto", non come lento.
// Beacon `ev:"casa-hero-timing"` quando la navigazione si ferma ->
// stremio-player-debug.log.

const React = require('react');
const { casaBackendUrl, casaBeacon } = require('stremio/common/casaBackend');

// Il focus arriva dal tasto; senza tasto recente (mouse, primo focus) si parte
// dal commit.
const KEY_WINDOW_MS = 1000;
// Si spedisce a navigazione ferma (freccia tenuta = 20-30 card/s: un beacon a
// gruppo fisso sarebbe 2-3 POST/s mentre l'utente scorre), con un tetto.
const IDLE_FLUSH_MS = 2000;
const MAX_BATCH = 50;

let lastKeyAt = -Infinity;
let batch = [];
let flushTimer = null;

const flush = () => {
    clearTimeout(flushTimer);
    flushTimer = null;
    if (batch.length === 0) return;
    casaBeacon('/debug/player-event', { ev: 'casa-hero-timing', samples: batch });
    batch = [];
};

// Mai dentro il commit di React: rallenterebbe il frame che si sta misurando.
const enqueue = (sample) => {
    batch.push(sample);
    clearTimeout(flushTimer);
    flushTimer = setTimeout(flush, batch.length >= MAX_BATCH ? 0 : IDLE_FLUSH_MS);
};

if (typeof document !== 'undefined' && casaBackendUrl('')) {
    document.addEventListener('keydown', () => {
        lastKeyAt = performance.now();
    }, true);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flush();
    });
    // Tile chiusa/uccisa: visibilitychange puo' non arrivare.
    window.addEventListener('pagehide', flush);
}

// Primo frame dipinto dopo l'evento (il render React non e' ancora lo schermo).
// Vince l'ultimo: l'<img> dello sfondo/logo puo' cambiare `src` restando lo
// stesso elemento (logo del catalogo -> logo dell'hero).
const markPainted = (s, field) => {
    if (!s) return;
    requestAnimationFrame(() => {
        if (s.dwell === null) s.out[field] = Math.round(performance.now() - s.t0);
    });
};

const useHeroTiming = (key, hasData) => {
    const current = React.useRef(null);
    // ⚠️ Layout effect, non effect: il focus arriva da un CustomEvent (non
    // "discreto" per React), gli effect girerebbero in un task dopo e il `load`
    // di un'immagine in cache finirebbe nel campione della card PRECEDENTE.
    React.useLayoutEffect(() => {
        if (!key) return undefined;
        const now = performance.now();
        const t0 = now - lastKeyAt < KEY_WINDOW_MS ? lastKeyAt : now;
        const s = {
            t0,
            dwell: null,
            out: {
                where: window.location.hash.startsWith('#/search') ? 'search' : 'board',
                hit: hasData,
                commit: Math.round(now - t0),
                data: null,
                bg: null,
                poster: null,
                logo: null,
            },
        };
        current.current = s;
        return () => {
            s.dwell = Math.round(performance.now() - t0);
            enqueue({ ...s.out, dwell: s.dwell });
        };
    }, [key]);
    React.useLayoutEffect(() => {
        if (hasData) markPainted(current.current, 'data');
    }, [key, hasData]);
    const onLoad = (field) => () => markPainted(current.current, field);
    return { onBgLoad: onLoad('bg'), onPosterLoad: onLoad('poster'), onLogoLoad: onLoad('logo') };
};

module.exports = useHeroTiming;
