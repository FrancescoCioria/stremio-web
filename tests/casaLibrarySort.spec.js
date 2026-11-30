// Copyright (C) 2017-2026 Smart code 203358507

const { SORTS, resolveSort, applySort, applyType, sortLabelKey } = require('../src/common/casaLibrarySort');

const item = (id, extra) => Object.assign({ id, name: id, type: 'movie', lastWatched: 0, timesWatched: 0 }, extra);

describe('resolveSort', () => {
    it('scelta salvata valida = quella; vecchia o assente = visti di recente', () => {
        expect(resolveSort('name')).toBe('name');
        expect(resolveSort('added')).toBe('lastwatched');
        expect(resolveSort(null)).toBe('lastwatched');
    });
});

describe('applySort', () => {
    const list = [
        item('Heat', { lastWatched: 100, timesWatched: 1 }),
        item('akira', { lastWatched: 300, timesWatched: 1 }),
        item('Zelig', { lastWatched: 200, timesWatched: 5 }),
    ];

    it('visti di recente: ultima visione prima', () => {
        expect(applySort(list, 'lastwatched').map((i) => i.id)).toEqual(['akira', 'Zelig', 'Heat']);
    });

    it('titolo A-Z senza badare alle maiuscole, e Z-A', () => {
        expect(applySort(list, 'name').map((i) => i.id)).toEqual(['akira', 'Heat', 'Zelig']);
        expect(applySort(list, 'namereverse').map((i) => i.id)).toEqual(['Zelig', 'Heat', 'akira']);
    });

    it('piu visti; a parita la visione piu recente', () => {
        expect(applySort(list, 'timeswatched').map((i) => i.id)).toEqual(['Zelig', 'akira', 'Heat']);
    });

    it('non muta la lista ricevuta', () => {
        applySort(list, 'name');
        expect(list.map((i) => i.id)).toEqual(['Heat', 'akira', 'Zelig']);
    });

    it('lista assente: vuota', () => {
        expect(applySort(undefined, 'name')).toEqual([]);
    });
});

describe('applyType', () => {
    it('null = tutto, altrimenti solo quel tipo', () => {
        const l = [item('a'), item('b', { type: 'series' })];
        expect(applyType(l, null)).toHaveLength(2);
        expect(applyType(l, 'series').map((i) => i.id)).toEqual(['b']);
    });
});

describe('sortLabelKey', () => {
    it('chiave in casaStrings per ogni ordine', () => {
        const strings = require('../src/common/casaStrings');
        for (const s of SORTS) expect(typeof strings[sortLabelKey(s)]).toBe('string');
    });
});
