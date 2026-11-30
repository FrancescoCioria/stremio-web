// Copyright (C) 2017-2026 Smart code 203358507
//
// "Visti" per la pagina Library: tutto cio' che si e' guardato, anche senza
// "Aggiungi" (la library del core mostra solo gli aggiunti: 62 su 82 mai
// visti, e 170 titoli guardati fuori). Sorgente: launcher-backend
// (`/stremio-addon/history`, library_history.ts), copia della library di al
// massimo un minuto.
//
// `null` finche' non arriva; errore = si tiene cio' che si mostra.

const React = require('react');
const { casaBackendUrl } = require('stremio/common/casaBackend');
const { EVENT } = require('stremio/common/casaWatchlist');
const { posterFallback } = require('stremio/common/casaPoster');

// Forma da card (MetaItem): click = pagina del titolo, dove c'e' Riprendi.
const toCard = (e) => ({
    id: e.id,
    type: e.type,
    name: e.name || '',
    poster: posterFallback(e.poster, e.id),
    posterShape: e.posterShape || 'poster',
    watched: e.watched === true,
    deepLinks: {
        metaDetailsVideos: '#/metadetails/' + encodeURIComponent(e.type) + '/' + encodeURIComponent(e.id),
    },
    lastWatched: typeof e.lastWatched === 'number' ? e.lastWatched : 0,
    timesWatched: typeof e.timesWatched === 'number' ? e.timesWatched : 0,
});

const useCasaHistory = () => {
    const [items, setItems] = React.useState(null);

    const reload = React.useCallback(async () => {
        const url = casaBackendUrl('/stremio-addon/history');
        if (!url) return;
        try {
            const r = await fetch(url, { cache: 'no-store' });
            if (!r.ok) throw new Error('history HTTP ' + r.status);
            const j = await r.json();
            const list = Array.isArray(j && j.items) ? j.items : [];
            setItems(list.filter((e) => e && typeof e.id === 'string' && typeof e.type === 'string').map(toCard));
        } catch (_e) {
            setItems((prev) => prev ?? []);
        }
    }, []);

    React.useEffect(() => {
        let alive = true;
        const run = () => { if (alive) void reload(); };
        run();
        // Aggiunte/rimozioni dalla Watchlist (stesso bus della riga in cima).
        window.addEventListener(EVENT, run);
        document.addEventListener('visibilitychange', run);
        return () => {
            alive = false;
            window.removeEventListener(EVENT, run);
            document.removeEventListener('visibilitychange', run);
        };
    }, [reload]);

    return items;
};

module.exports = useCasaHistory;
module.exports.toCard = toCard;
