// Copyright (C) 2017-2026 Smart code 203358507
//
// "Watchlist" — client della lista servita dal launcher-backend
// (`/stremio-addon/watchlist`, vedi launcher/backend/src/watchlist.ts).
//
// ⚠️ NON e' la library Stremio, ed e' deliberato. Misurato sull'account reale:
// la library ha 58 item vivi a progresso zero che sono la lista di ANNI fa
// (Akira, Heat, Jackie Brown...), indistinguibili dalle intenzioni di oggi
// perche' `ctime` e' undefined su tutti. Derivare la riga da li' avrebbe messo
// 58 film vecchi sopra i 3 veri di Continue Watching.
//
// ⚠️ NON si puo' fare col core: `is_in_continue_watching()` e'
//     type != "other" && (!removed || temp) && state.time_offset > 0
// e non esiste ActionCtx per scrivere il progresso da fuori. Per questo finora
// l'unico modo era far partire il video e fermarlo subito.

const { casaBackendUrl } = require('./casaBackend');
const { withLocalPlays } = require('./casaLocalPlays');

// Gli item di "Watchlist" vivono nella riga Continue Watching insieme a
// quelli del core: questo flag e' l'unico modo di distinguerli a valle (il
// dismiss del core dispatcha RewindLibraryItem su un id che nella library non
// esiste, quindi NON va usato sui nostri).
const CASA_WATCHLIST = 'casaWatchlist';
// "In attesa del prossimo episodio": serie di cui hai finito l'ultimo episodio
// uscito, con il prossimo datato a breve (backend `awaiting_episodes.ts`).
// Stessa riga, stesso trattamento della Watchlist (card MetaItem, niente
// dismiss del core); flag diverso perche' il menu contestuale non deve
// offrire "Togli da Watchlist" su una card che in watchlist non e'.
const CASA_AWAITING = 'casaAwaiting';

// Bus di aggiornamento: MetaItem aggiunge/toglie, il Board deve rinfrescare
// SUBITO. Senza, la card comparirebbe al prossimo giro di polling — cioe' un
// tempo indefinito dopo il gesto, che dal divano si legge come "non ha funzionato".
const EVENT = 'casa-watchlist-changed';

const notifyChanged = () => {
    try {
        window.dispatchEvent(new CustomEvent(EVENT));
    } catch (_e) { /* fuori dal browser (test node) */ }
};

// Forma da riga Continue Watching. `progress: 0` e nessun deepLink `player`:
// un titolo mai iniziato non ha un punto da cui riprendere, quindi il click
// deve portare al dettaglio (dove si sceglie lo stream), non al player.
const toRowItem = (entry) => ({
    _id: entry.id,
    id: entry.id,
    type: entry.type,
    name: entry.name,
    poster: entry.poster,
    posterShape: entry.posterShape || 'poster',
    progress: 0,
    watched: false,
    // `#/metadetails/<type>/<id>`: la stessa forma che MetaRow costruisce a
    // mano per gli item extra dei cataloghi.
    deepLinks: {
        metaDetailsVideos: '#/metadetails/' +
            encodeURIComponent(entry.type) + '/' + encodeURIComponent(entry.id),
    },
    [CASA_WATCHLIST]: true,
    // La data di aggiunta vale come "ultimo aggiornamento": e' con questa che
    // l'item si posiziona nella riga, e con cui poi scende.
    casaAddedAt: entry.addedAt || 0,
});

// Card "in attesa": poster con la pill "Prossimo: gio 17 set" (la disegna il
// backend), progresso zero, click -> pagina della serie. Si posiziona nella
// riga con l'ultima visione, cioe' dove la serie stava prima di sparire.
const toAwaitingRowItem = (entry) => ({
    _id: entry.id,
    id: entry.id,
    type: 'series',
    name: entry.name,
    poster: entry.poster,
    posterShape: entry.posterShape || 'poster',
    progress: 0,
    watched: false,
    deepLinks: {
        metaDetailsVideos: '#/metadetails/series/' + encodeURIComponent(entry.id),
    },
    [CASA_AWAITING]: true,
    casaNext: entry.next || null,
    casaAddedAt: entry.lastWatched || 0,
});

// Fonde "Watchlist" in coda a Continue Watching, senza duplicati.
//
// ⚠️ La de-duplica non e' teorica: appena si guarda un secondo di un titolo il
// core lo mette in Continue Watching da solo, mentre il backend se ne accorge
// solo alla prossima riconciliazione (la library e' in cache 1h). In quella
// finestra lo stesso titolo sta in ENTRAMBE le liste, e senza questo filtro
// comparirebbe due volte nella stessa riga. Vince sempre la copia del core:
// e' quella con il progresso vero.
//
// Fonde la watchlist dentro Continue Watching.
//
// La data in cui un titolo entra in lista vale come **ultimo aggiornamento**:
// appena aggiunto sta in cima, e se lo si ignora scende da solo man mano che si
// guardano altre cose. Nessuna posizione privilegiata a vita.
//
// ⚠️ L'ordine del core NON viene toccato: si INSERISCE soltanto. Riordinare la
// riga per `lastWatched` la cambierebbe sotto gli occhi, e comunque il core non
// la ordina cosi' (le serie con notifiche di nuovi episodi le mette per data di
// uscita, non per ultima visione — es. Silo, 7 notifiche, sta al 3o posto con
// lastWatched di luglio).
//
// ⚠️ I timestamp del core arrivano dal BACKEND (`activity`), non dagli item:
// quelli serializzati per la UI espongono solo `{videoId}`, nessuna data
// (verificato a runtime sul Board vero). Senza `activity` utilizzabile si
// PREPENDE — mai accodare: la riga del core ha 25+ item e `MetaRow` taglia a
// `TV_PREVIEW_SIZE` (25 allora, 100 dal 2026-09-27), quindi un item in coda non verrebbe MAI disegnato
// (e' esattamente il bug del 2026-08-24: fetch ok, merge ok, DOM vuoto).
//
// ⚠️ La de-duplica non e' teorica: appena si guarda un secondo di un titolo il
// core lo mette in Continue Watching da solo, mentre il backend se ne accorge
// solo alla riconciliazione successiva (library in cache 1h). In quella
// finestra sta in ENTRAMBE le liste. Vince la copia del core: ha il progresso vero.
//
// `localPlays` = ultime visioni registrate dal player di questa tile
// (casaLocalPlays.js): correggono l'`activity` vecchia del backend, ma NON
// decidono il ripiego "in cima": quello guarda solo il backend (library non
// letta), se no un solo timestamp locale accoderebbe le card dietro tutti gli
// item senza data, fuori dalla vista.
const mergeWatchlist = (continueWatchingItems, watchlistEntries, backendActivity, awaitingEntries, localPlays) => {
    const cw = Array.isArray(continueWatchingItems) ? continueWatchingItems : [];
    const wl = Array.isArray(watchlistEntries) ? watchlistEntries : [];
    const aw = Array.isArray(awaitingEntries) ? awaitingEntries : [];
    if (wl.length === 0 && aw.length === 0) return cw;
    const seen = new Set(cw.map((i) => i && (i._id || i.id)).filter(Boolean));
    const valid = (e) => e && typeof e.id === 'string' && !seen.has(e.id);
    // Le due popolazioni nostre si ordinano insieme: la data di aggiunta
    // (watchlist) e l'ultima visione (in attesa) sono entrambe "ultimo
    // aggiornamento" e si confrontano con la stessa `activity` del core.
    const ours = wl.filter(valid).map(toRowItem)
        .concat(aw.filter(valid).map(toAwaitingRowItem))
        .sort((a, b) => b.casaAddedAt - a.casaAddedAt);
    if (ours.length === 0) return cw;

    const tsIn = (activity) => (item) => {
        const v = activity && activity[item && (item._id || item.id)];
        return Number.isFinite(v) ? v : null;
    };
    // Nessun timestamp usabile (backend vecchio, fetch fallita, library non
    // pronta) -> in cima, che e' l'unica posizione sicuramente visibile.
    if (!cw.some((i) => tsIn(backendActivity)(i) !== null)) return [...ours, ...cw];
    const ts = tsIn(withLocalPlays(backendActivity, localPlays));

    const merged = [];
    let next = 0;
    for (const item of cw) {
        const t = ts(item);
        // Timestamp sconosciuto = non confrontabile: si tira dritto invece di
        // scaricargli davanti tutta la watchlist.
        if (t !== null) {
            while (next < ours.length && ours[next].casaAddedAt > t) merged.push(ours[next++]);
        }
        merged.push(item);
    }
    while (next < ours.length) merged.push(ours[next++]);
    return merged;
};

const EMPTY_LIST = { items: [], activity: {}, awaiting: [], durations: {} };

// Forma sicura di una risposta (dal backend o dalla copia salvata in
// localStorage, che puo' venire da un bundle vecchio).
const normalizeWatchlist = (j) => ({
    items: Array.isArray(j && j.items) ? j.items : [],
    activity: j && j.activity && typeof j.activity === 'object' ? j.activity : {},
    awaiting: Array.isArray(j && j.awaiting) ? j.awaiting : [],
    // Durata del video corrente per titolo: titoli di coda in minuti
    // (casaCreditsSkip.js). Assente con un backend vecchio -> {}.
    durations: j && j.durations && typeof j.durations === 'object' ? j.durations : {},
});

// ⚠️ Un errore HTTP LANCIA, non torna vuoto: il chiamante tiene cio' che sta
// mostrando. Una lista vuota qui farebbe sparire le card (e cancellerebbe la
// copia salvata con cui la riga si disegna all'avvio).
// `all`: la lista INTERA, film solo al cinema compresi (pagina Library). Senza,
// quella per Continue Watching, che li nasconde fino all'uscita digitale.
const fetchWatchlist = async ({ all = false } = {}) => {
    const url = casaBackendUrl('/stremio-addon/watchlist' + (all ? '?all=1' : ''));
    if (!url) return EMPTY_LIST;
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) throw new Error('watchlist HTTP ' + r.status);
    return normalizeWatchlist(await r.json());
};

// `item` = una card qualunque (catalogo, ricerca, library): servono id e type,
// il resto e' cosmetico e serve solo a disegnare la card prima che Cinemeta
// risponda.
const addToWatchlist = async (item) => {
    const url = casaBackendUrl('/stremio-addon/watchlist');
    if (!url || !item || typeof item.id !== 'string' || typeof item.type !== 'string') return false;
    try {
        const r = await fetch(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                id: item.id,
                type: item.type,
                name: item.name || null,
                poster: item.poster || null,
                posterShape: item.posterShape || null,
            }),
        });
        if (r.ok) notifyChanged();
        return r.ok;
    } catch (_e) {
        return false;
    }
};

const removeFromWatchlist = async (id) => {
    const url = casaBackendUrl('/stremio-addon/watchlist/' + encodeURIComponent(id));
    if (!url || typeof id !== 'string') return false;
    try {
        const r = await fetch(url, { method: 'DELETE' });
        if (r.ok) notifyChanged();
        return r.ok;
    } catch (_e) {
        return false;
    }
};

// "Aggiungi" alla library = anche in Watchlist; "Rimuovi" = da tutte e due.
// UN posto per la decisione, usato dal pulsante della pagina titolo, da
// Discover e dal menu delle card della Library.
//
// Perche' (Francesco 30/11/2026): Carolina segnava i titoli col pulsante
// grosso "Aggiungi" della pagina torrent pensando che fosse la watchlist,
// ed e' giusto pensarlo; quel pulsante scriveva solo la library Stremio,
// che sulla home non si vede (5 titoli persi cosi' fra il 5 e l'8/11).
// La library resta scritta: alle serie serve per le notifiche dei nuovi
// episodi. Un titolo gia' iniziato esce dalla Watchlist alla prima
// riconciliazione del backend (watchlist.ts::hasLeftWatchlist), quindi
// aggiungere una serie in corso non sporca la riga.
const addToLibraryAndWatchlist = (core, metaItem) => {
    if (!metaItem || typeof metaItem.id !== 'string') return;
    core.transport.dispatch({
        action: 'Ctx',
        args: { action: 'AddToLibrary', args: metaItem }
    });
    void addToWatchlist(metaItem);
};

const removeFromLibraryAndWatchlist = (core, id) => {
    if (typeof id !== 'string') return;
    core.transport.dispatch({
        action: 'Ctx',
        args: { action: 'RemoveFromLibrary', args: id }
    });
    void removeFromWatchlist(id);
};

module.exports = {
    CASA_WATCHLIST,
    CASA_AWAITING,
    EVENT,
    toRowItem,
    toAwaitingRowItem,
    mergeWatchlist,
    normalizeWatchlist,
    fetchWatchlist,
    addToWatchlist,
    removeFromWatchlist,
    addToLibraryAndWatchlist,
    removeFromLibraryAndWatchlist,
};
