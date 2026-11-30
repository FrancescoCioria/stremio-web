// Copyright (C) 2017-2026 Smart code 203358507

const { mergeWatchlist, normalizeWatchlist, toRowItem, toAwaitingRowItem, CASA_WATCHLIST, CASA_AWAITING } = require('../src/common/casaWatchlist');

const cwItem = (id, extra) => Object.assign({ _id: id, name: id, progress: 0.4 }, extra);
const entry = (id, extra) => Object.assign({ id, type: 'movie', name: id, poster: null, addedAt: 0 }, extra);

describe('normalizeWatchlist', () => {
    it('una copia salvata da un bundle vecchio (senza awaiting) resta usabile', () => {
        const r = normalizeWatchlist({ items: [entry('tt1')], activity: { tt2: 5 } });
        expect(r.items).toHaveLength(1);
        expect(r.activity).toEqual({ tt2: 5 });
        expect(r.awaiting).toEqual([]);
    });

    it('forme rotte -> liste vuote, nessuna eccezione', () => {
        for (const bad of [null, undefined, 'x', 42, { items: 'no', activity: 'no', awaiting: {}, durations: 'no' }]) {
            expect(normalizeWatchlist(bad)).toEqual({ items: [], activity: {}, awaiting: [], durations: {}, added: {} });
        }
    });
});

describe('toRowItem', () => {
    it('non espone un deepLink player: un titolo mai iniziato non ha da dove riprendere', () => {
        const it = toRowItem(entry('tt1'));
        expect(it.deepLinks.player).toBeUndefined();
        expect(it.deepLinks.metaDetailsVideos).toBe('#/metadetails/movie/tt1');
    });

    it('progresso zero e non visto: la barra non deve mentire', () => {
        const it = toRowItem(entry('tt1'));
        expect(it.progress).toBe(0);
        expect(it.watched).toBe(false);
    });

    it('marca l item cosi che il Board non gli attacchi il dismiss del core', () => {
        // Il dismiss del core dispatcha RewindLibraryItem su un id che nella
        // library NON esiste: sui nostri item non va usato.
        expect(toRowItem(entry('tt1'))[CASA_WATCHLIST]).toBe(true);
    });

    it('posterShape ha un default: senza, la card si disegna storta', () => {
        expect(toRowItem(entry('tt1')).posterShape).toBe('poster');
        expect(toRowItem(entry('tt1', { posterShape: 'landscape' })).posterShape).toBe('landscape');
    });
});

const DAY = 24 * 60 * 60 * 1000;
const T = (d) => Date.parse(`2026-08-${String(d).padStart(2, '0')}T12:00:00Z`);

describe('mergeWatchlist', () => {
    it('appena aggiunto sta in cima', () => {
        const cw = [cwItem('tt_a'), cwItem('tt_b')];
        const activity = { tt_a: T(23), tt_b: T(21) };
        const out = mergeWatchlist(cw, [entry('tt_wl', { addedAt: T(24) })], activity);
        expect(out.map((i) => i._id)).toEqual(['tt_wl', 'tt_a', 'tt_b']);
    });

    it('se lo ignoro SCENDE da solo man mano che guardo altro', () => {
        // Stessa lista, stessa data di aggiunta: cambia solo che nel frattempo
        // sono state guardate altre cose. Nessuna posizione privilegiata a vita.
        const wl = [entry('tt_wl', { addedAt: T(20) })];
        const cw = [cwItem('tt_a'), cwItem('tt_b'), cwItem('tt_c')];
        expect(mergeWatchlist(cw, wl, { tt_a: T(19), tt_b: T(18), tt_c: T(17) })
            .map((i) => i._id)).toEqual(['tt_wl', 'tt_a', 'tt_b', 'tt_c']);
        expect(mergeWatchlist(cw, wl, { tt_a: T(22), tt_b: T(18), tt_c: T(17) })
            .map((i) => i._id)).toEqual(['tt_a', 'tt_wl', 'tt_b', 'tt_c']);
        expect(mergeWatchlist(cw, wl, { tt_a: T(23), tt_b: T(22), tt_c: T(21) })
            .map((i) => i._id)).toEqual(['tt_a', 'tt_b', 'tt_c', 'tt_wl']);
    });

    it('NON riordina la riga del core', () => {
        // Il core non la ordina per lastWatched: le serie con notifiche di nuovi
        // episodi le mette per data di uscita (es. Silo, 7 notifiche, 3o posto
        // con lastWatched di luglio). Noi inseriamo e basta.
        const cw = [cwItem('tt_a'), cwItem('tt_silo'), cwItem('tt_b')];
        const activity = { tt_a: T(23), tt_silo: T(4), tt_b: T(19) };
        const out = mergeWatchlist(cw, [entry('tt_wl', { addedAt: T(1) })], activity);
        expect(out.filter((i) => i._id !== 'tt_wl').map((i) => i._id))
            .toEqual(['tt_a', 'tt_silo', 'tt_b']);
    });

    it('piu\' item mantengono fra loro l ordine per data di aggiunta', () => {
        const cw = [cwItem('tt_a')];
        const out = mergeWatchlist(cw,
            [entry('tt_vecchio', { addedAt: T(10) }), entry('tt_nuovo', { addedAt: T(22) })],
            { tt_a: T(5) });
        expect(out.map((i) => i._id)).toEqual(['tt_nuovo', 'tt_vecchio', 'tt_a']);
    });

    it('senza timestamp usabili PREPENDE, mai accoda', () => {
        // In coda non si vedrebbero: la riga del core ha 25+ item e MetaRow
        // taglia a TV_PREVIEW_SIZE (25). Backend vecchio / fetch fallita / library
        // non pronta devono degradare in "visibile", non in "invisibile".
        const cw = Array.from({ length: 25 }, (_, i) => cwItem('tt_cw' + i));
        for (const act of [undefined, {}, { sconosciuto: 123 }]) {
            const out = mergeWatchlist(cw, [entry('tt_wl', { addedAt: T(24) })], act);
            expect(out.slice(0, 25).map((i) => i._id)).toContain('tt_wl');
        }
    });

    it('un item senza timestamp non si porta dietro tutta la watchlist', () => {
        const cw = [cwItem('tt_noto'), cwItem('tt_ignoto'), cwItem('tt_vecchio')];
        const out = mergeWatchlist(cw, [entry('tt_wl', { addedAt: T(20) })],
            { tt_noto: T(23), tt_vecchio: T(5) });
        expect(out.map((i) => i._id)).toEqual(['tt_noto', 'tt_ignoto', 'tt_wl', 'tt_vecchio']);
    });

    it('NON duplica un titolo presente in entrambe le liste', () => {
        // Caso reale: appena guardi un secondo il core lo mette in Continue
        // Watching, ma il backend se ne accorge solo alla riconciliazione
        // successiva (library in cache 1h). In quella finestra sta in tutte e due.
        const out = mergeWatchlist([cwItem('tt_x')], [entry('tt_x')], { tt_x: T(20) });
        expect(out).toHaveLength(1);
        expect(out[0].progress).toBe(0.4); // vince la copia del core, col progresso vero
    });

    it('de-duplica anche quando il core espone `id` invece di `_id`', () => {
        expect(mergeWatchlist([{ id: 'tt_x', name: 'x' }], [entry('tt_x')], {})).toHaveLength(1);
    });

    it('lista vuota -> ritorna ESATTAMENTE l array del core', () => {
        const cw = [cwItem('tt_cw')];
        expect(mergeWatchlist(cw, [], {})).toBe(cw);
    });

    it('continue watching vuoto -> restano solo i nostri', () => {
        expect(mergeWatchlist([], [entry('tt_wl')], {}).map((i) => i._id)).toEqual(['tt_wl']);
    });

    it('regge input non validi senza esplodere', () => {
        expect(mergeWatchlist(null, null, null)).toEqual([]);
        expect(mergeWatchlist([cwItem('a')], [null, { noId: true }], {})).toHaveLength(1);
    });
});

// "In attesa del prossimo episodio" (X Factor, 2026-09-13): finito l'ultimo
// episodio uscito, la serie sparisce da Continue Watching finche' Cinemeta non
// lista il successivo. La card del backend copre quella settimana.
describe('awaiting (in attesa del prossimo episodio)', () => {
    const awaiting = (id, lastWatched, extra) => Object.assign({
        id, type: 'series', name: id, poster: 'p.svg', posterShape: 'poster', lastWatched,
        next: { season: 20, episode: 2, airDate: '2026-09-17', name: null },
    }, extra);

    it('la card e\' una MetaItem nostra, non un item del core (niente dismiss)', () => {
        const it = toAwaitingRowItem(awaiting('tt1194223', 100));
        expect(it[CASA_AWAITING]).toBe(true);
        expect(it[CASA_WATCHLIST]).toBeUndefined();
        expect(it.deepLinks.player).toBeUndefined();
        expect(it.deepLinks.metaDetailsVideos).toBe('#/metadetails/series/tt1194223');
        expect(it.progress).toBe(0);
    });

    it('si posiziona nella riga con l\'ultima visione, dove la serie stava prima di sparire', () => {
        const cw = [cwItem('a'), cwItem('b'), cwItem('c')];
        const activity = { a: 300, b: 200, c: 100 };
        const out = mergeWatchlist(cw, [], activity, [awaiting('x', 250)]);
        expect(out.map((i) => i._id)).toEqual(['a', 'x', 'b', 'c']);
    });

    it('watchlist e in-attesa si ordinano insieme per data', () => {
        const cw = [cwItem('a')];
        const out = mergeWatchlist(cw, [entry('w', { addedAt: 500 })], { a: 300 }, [awaiting('x', 400)]);
        expect(out.map((i) => i._id)).toEqual(['w', 'x', 'a']);
    });

    it('appena il core la rimette in Continue Watching (episodio uscito) la nostra copia sparisce', () => {
        const cw = [cwItem('tt1194223', { progress: 0.01 })];
        const out = mergeWatchlist(cw, [], { tt1194223: 900 }, [awaiting('tt1194223', 100)]);
        expect(out).toHaveLength(1);
        expect(out[0][CASA_AWAITING]).toBeUndefined();
    });

    it('senza in-attesa e senza watchlist ritorna ESATTAMENTE l\'array del core', () => {
        const cw = [cwItem('a')];
        expect(mergeWatchlist(cw, [], {}, [])).toBe(cw);
        expect(mergeWatchlist(cw, [], {}, undefined)).toBe(cw);
    });
});

describe('addToLibraryAndWatchlist / removeFromLibraryAndWatchlist', () => {
    const { addToLibraryAndWatchlist, removeFromLibraryAndWatchlist } = require('../src/common/casaWatchlist');
    const flush = () => new Promise((r) => setTimeout(r, 0));
    let calls;
    let hadWindow;
    beforeEach(() => {
        calls = [];
        hadWindow = typeof global.window !== 'undefined';
        if (!hadWindow) global.window = { location: { hostname: 'tv' }, dispatchEvent: () => true };
        global.fetch = jest.fn((url, opts) => {
            calls.push({ url, method: opts && opts.method, body: opts && opts.body && JSON.parse(opts.body) });
            return Promise.resolve({ ok: true });
        });
    });
    afterEach(() => {
        delete global.fetch;
        if (!hadWindow) delete global.window;
    });
    const fakeCore = () => {
        const sent = [];
        return { sent, transport: { dispatch: (a) => sent.push(a) } };
    };

    it('Aggiungi: library del core E watchlist del backend', async () => {
        const core = fakeCore();
        addToLibraryAndWatchlist(core, { id: 'tt1', type: 'movie', name: 'Hope', poster: 'p', posterShape: 'poster', extra: 1 });
        await flush();
        expect(core.sent).toEqual([{ action: 'Ctx', args: { action: 'AddToLibrary', args: expect.objectContaining({ id: 'tt1' }) } }]);
        expect(calls).toHaveLength(1);
        expect(calls[0].method).toBe('POST');
        expect(calls[0].url).toMatch(/\/stremio-addon\/watchlist$/);
        expect(calls[0].body).toEqual({ id: 'tt1', type: 'movie', name: 'Hope', poster: 'p', posterShape: 'poster' });
    });

    it('Rimuovi: da tutte e due', async () => {
        const core = fakeCore();
        removeFromLibraryAndWatchlist(core, 'tt1');
        await flush();
        expect(core.sent).toEqual([{ action: 'Ctx', args: { action: 'RemoveFromLibrary', args: 'tt1' } }]);
        expect(calls).toEqual([expect.objectContaining({ method: 'DELETE', url: expect.stringMatching(/\/watchlist\/tt1$/) })]);
    });

    it('senza id non fa niente', async () => {
        const core = fakeCore();
        addToLibraryAndWatchlist(core, null);
        removeFromLibraryAndWatchlist(core, undefined);
        await flush();
        expect(core.sent).toEqual([]);
        expect(calls).toEqual([]);
    });
});
