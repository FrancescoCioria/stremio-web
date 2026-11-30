// Copyright (C) 2017-2026 Smart code 203358507

const { ADDED, availableSorts, resolveSort, isCoreSort, applySort, sortLabelKey } = require('../src/common/casaLibrarySort');

describe('availableSorts', () => {
    it('aggiunti di recente sempre primo, poi quelli del core in ordine fisso', () => {
        expect(availableSorts(['name', 'lastwatched', 'timeswatched'])).toEqual([ADDED, 'lastwatched', 'name', 'timeswatched']);
    });

    it('un ordine nuovo del core va in coda invece di sparire', () => {
        expect(availableSorts(['lastwatched', 'rating'])).toEqual([ADDED, 'lastwatched', 'rating']);
    });

    it('core assente o rotto: resta il nostro', () => {
        expect(availableSorts(undefined)).toEqual([ADDED]);
        expect(availableSorts([null, 3])).toEqual([ADDED]);
    });
});

describe('resolveSort', () => {
    it('scelta salvata ancora valida = quella', () => {
        expect(resolveSort('name', ['lastwatched', 'name'])).toBe('name');
    });

    it('scelta salvata sparita dal core (o mai fatta) = aggiunti di recente', () => {
        expect(resolveSort('rating', ['lastwatched'])).toBe(ADDED);
        expect(resolveSort(null, ['lastwatched'])).toBe(ADDED);
    });
});

describe('isCoreSort', () => {
    it('solo il nostro non passa dal core', () => {
        expect(isCoreSort(ADDED)).toBe(false);
        expect(isCoreSort('name')).toBe(true);
    });
});

describe('applySort', () => {
    const item = (id) => ({ _id: id });
    const added = {
        akira: Date.parse('2017-09-16T17:51:25.620Z'),
        hope: Date.parse('2026-11-08T07:45:16.743Z'),
        rider: Date.parse('2026-11-05T11:31:16.550Z'),
    };

    it('aggiunti di recente: il piu nuovo prima', () => {
        const out = applySort([item('akira'), item('hope'), item('rider')], ADDED, added);
        expect(out.map((i) => i._id)).toEqual(['hope', 'rider', 'akira']);
    });

    it('senza data nella mappa = aggiunto dopo la cache del backend: in cima', () => {
        const out = applySort([item('akira'), item('nuovo'), item('hope')], ADDED, added);
        expect(out.map((i) => i._id)).toEqual(['nuovo', 'hope', 'akira']);
    });

    it('mappa vuota o assente: ordine del core, nessuna data inventata', () => {
        const list = [item('akira'), item('hope')];
        expect(applySort(list, ADDED, {})).toBe(list);
        expect(applySort(list, ADDED, undefined)).toBe(list);
    });

    it('ordine del core: lista intatta', () => {
        const list = [item('hope'), item('akira')];
        expect(applySort(list, 'name', added)).toBe(list);
    });

    it('non muta la lista del core', () => {
        const list = [item('akira'), item('hope')];
        applySort(list, ADDED, added);
        expect(list.map((i) => i._id)).toEqual(['akira', 'hope']);
    });
});

describe('sortLabelKey', () => {
    it('chiave in casaStrings per ogni ordine noto', () => {
        const strings = require('../src/common/casaStrings');
        for (const s of availableSorts(['lastwatched', 'name', 'namereverse', 'timeswatched', 'watched', 'notwatched'])) {
            expect(typeof strings[sortLabelKey(s)]).toBe('string');
        }
    });
});
