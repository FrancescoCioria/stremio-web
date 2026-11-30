// Copyright (C) 2017-2026 Smart code 203358507
//
// Watchlist INTERA per la riga in cima alla pagina Library (film solo al
// cinema compresi: li' un titolo appena aggiunto deve vedersi, in Continue
// Watching invece aspetta l'uscita digitale). Sorgente: launcher-backend,
// come la riga della home (useCasaWatchlist, il perche' in casaWatchlist.js).
//
// Ritorna `{ items, added }`: `items` = card della riga, `null` finche' non
// arriva (la pagina non decide il focus d'ingresso su una lista che non
// conosce); `added` = data di aggiunta per titolo della library (ordine
// "aggiunti di recente"). Errore di rete = si tiene cio' che si mostra.

const React = require('react');
const { EVENT, fetchWatchlist, toRowItem } = require('stremio/common/casaWatchlist');

const useCasaWatchlistAll = () => {
    const [state, setState] = React.useState({ items: null, added: {} });

    const reload = React.useCallback(async () => {
        try {
            const list = await fetchWatchlist({ all: true });
            const rows = list.items
                .filter((e) => e && typeof e.id === 'string')
                .map(toRowItem)
                .sort((a, b) => b.casaAddedAt - a.casaAddedAt);
            setState({ items: rows, added: list.added });
        } catch (_e) {
            setState((prev) => (prev.items === null ? { items: [], added: prev.added } : prev));
        }
    }, []);

    React.useEffect(() => {
        let alive = true;
        const run = () => { if (alive) void reload(); };
        run();
        // Aggiunta/rimozione dal menu di una card: la riga cambia SUBITO.
        window.addEventListener(EVENT, run);
        // La Library resta montata cambiando rotta (display:none): al ritorno
        // in primo piano si rilegge, come la home.
        document.addEventListener('visibilitychange', run);
        return () => {
            alive = false;
            window.removeEventListener(EVENT, run);
            document.removeEventListener('visibilitychange', run);
        };
    }, [reload]);

    return state;
};

module.exports = useCasaWatchlistAll;
