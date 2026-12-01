// Copyright (C) 2017-2026 Smart code 203358507

const React = require('react');
const { casaBackendUrl } = require('./casaBackend');
const { PersistentCache } = require('./casaPersistentCache');

// Hook: il titolo ha il bollino "TOP" (consigliato)? La decisione e' del
// backend (`curated.ts`: voto alto da un pubblico vero), che ne espone l'elenco
// in `/stremio-addon/picks`; qui si legge e basta.
//
// ⚠️ Fino al 2026-12-01 il bollino era disegnato DENTRO il poster (SVG del
// backend): finiva nella libreria di Stremio col link del poster (Continue
// watching), restava in cache 12h a ogni cambio di stile e non spariva piu' da
// un titolo che smetteva di essere consigliato. Ora il poster e' pulito.
//
// Un solo elenco per tutta la pagina, non una richiesta per card: le card sono
// centinaia, gli id "TOP" qualche decina.
// ⚠️ Persistente: alla riapertura della tile i bollini ci sono subito, senza
// aspettare la risposta (che ricalcola, e aggiorna se e' cambiato qualcosa).

const REFRESH_MS = 30 * 60 * 1000;
const RETRY_MS = 60 * 1000;
const cache = new PersistentCache('picks-v1', { ttlMs: 24 * 60 * 60 * 1000, maxEntries: 1 });

let ids = new Set(cache.get('ids') || []);
let nextFetchAt = 0;
let inflight = null;
const listeners = new Set();

const refresh = () => {
    if (inflight || Date.now() < nextFetchAt) return;
    const url = casaBackendUrl('/stremio-addon/picks');
    if (!url) return;
    // Backend muto: si riprova fra un minuto, non a ogni card che si monta.
    nextFetchAt = Date.now() + RETRY_MS;
    inflight = fetch(url)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
            if (!j || !Array.isArray(j.ids)) return;
            ids = new Set(j.ids);
            cache.set('ids', j.ids);
            nextFetchAt = Date.now() + REFRESH_MS;
            listeners.forEach((l) => l());
        })
        .catch(() => { /* resta l'elenco che c'era */ })
        .finally(() => { inflight = null; });
};

const isPick = (id) => typeof id === 'string' && ids.has(id);

const useCasaPick = (id) => {
    const [pick, setPick] = React.useState(() => isPick(id));
    React.useEffect(() => {
        const update = () => setPick(isPick(id));
        update();
        listeners.add(update);
        refresh();
        return () => { listeners.delete(update); };
    }, [id]);
    return pick;
};

module.exports = useCasaPick;
