// Copyright (C) 2017-2026 Smart code 203358507

const { withLocalPlays, readLocalPlays, recordLocalPlay } = require('../src/common/casaLocalPlays');
const { mergeWatchlist } = require('../src/common/casaWatchlist');

describe('withLocalPlays', () => {
    it('la visione locale piu recente vince sul backend vecchio', () => {
        expect(withLocalPlays({ a: 100, b: 50 }, { a: 300 })).toEqual({ a: 300, b: 50 });
    });

    it('il locale non fa MAI sembrare un titolo piu vecchio del backend (visione da altro device)', () => {
        expect(withLocalPlays({ a: 500 }, { a: 300 })).toEqual({ a: 500 });
    });

    it('titolo che il backend non conosce ancora -> entra col locale', () => {
        expect(withLocalPlays({}, { a: 300 })).toEqual({ a: 300 });
    });

    it('senza visioni locali -> il backend com\'e\'', () => {
        expect(withLocalPlays({ a: 500 }, null)).toEqual({ a: 500 });
    });

    it('valori rotti ignorati', () => {
        expect(withLocalPlays(null, { a: 'x', b: NaN, c: 7 })).toEqual({ c: 7 });
    });
});

describe('recordLocalPlay / readLocalPlays', () => {
    beforeEach(() => {
        const store = new Map();
        global.window = { localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => store.set(k, String(v)),
        } };
    });
    afterEach(() => { delete global.window; });

    it('scrive subito e si rilegge', () => {
        recordLocalPlay('tt1', 1000);
        expect(readLocalPlays()).toEqual({ tt1: 1000 });
    });

    it('tiene solo le 100 piu recenti', () => {
        for (let i = 0; i < 120; i++) recordLocalPlay('tt' + i, i);
        const p = readLocalPlays();
        expect(Object.keys(p)).toHaveLength(100);
        expect(p.tt119).toBe(119);
        expect(p.tt0).toBeUndefined();
    });

    it('id non valido -> niente', () => {
        recordLocalPlay(undefined, 1);
        recordLocalPlay('', 1);
        expect(readLocalPlays()).toEqual({});
    });

    it('storage rotto -> vuoto, nessuna eccezione', () => {
        window.localStorage.setItem('casa:cw-local-plays', '{rotto');
        expect(readLocalPlays()).toEqual({});
    });
});

// Il caso del 05/12/2026: serie appena guardata, backend con la visione vecchia.
describe('Continue Watching dopo una visione (05/12/2026)', () => {
    const DAY = 24 * 3600 * 1000;
    const nov30 = 100 * DAY;
    const core = [{ _id: 'serie' }, { _id: 'film' }, { _id: 'vecchio' }];
    const wl = ['Fjord', 'Fatherland', 'Hope'].map((id, i) => ({ id, type: 'movie', name: id, addedAt: nov30 + i }));
    const staleActivity = { serie: nov30 - 5 * DAY, film: nov30 + 4 * DAY, vecchio: nov30 - 20 * DAY };
    const ids = (row) => row.map((i) => i._id || i.id);

    it('PRIMA: col solo backend la serie appena vista finisce dietro le card', () => {
        expect(ids(mergeWatchlist(core, wl, staleActivity, []))).toEqual(['Hope', 'Fatherland', 'Fjord', 'serie', 'film', 'vecchio']);
    });

    it('DOPO: con la visione locale resta in cima, le card restano davanti ai piu vecchi', () => {
        expect(ids(mergeWatchlist(core, wl, staleActivity, [], { serie: nov30 + 5 * DAY }))).toEqual(['serie', 'film', 'Hope', 'Fatherland', 'Fjord', 'vecchio']);
    });

    it('backend senza date: card in cima anche con una visione locale (mai accodate fuori vista)', () => {
        expect(ids(mergeWatchlist(core, wl, {}, [], { serie: nov30 + 5 * DAY }))).toEqual(['Hope', 'Fatherland', 'Fjord', 'serie', 'film', 'vecchio']);
    });
});
