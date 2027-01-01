const { arrowDirection, nextCardInGrid, lastCardBelow } = require('../src/common/casaGridNav');

// Griglia 3 colonne, 7 card: l'ultima fila ha una card sola.
const card = (i) => {
    const left = (i % 3) * 110;
    const top = Math.floor(i / 3) * 210;
    return { i, getBoundingClientRect: () => ({ left, top, width: 100, height: 200, right: left + 100, bottom: top + 200 }) };
};
const cards = Array.from({ length: 7 }, (_, i) => card(i));
const go = (from, dir) => nextCardInGrid(cards, cards[from], dir)?.i ?? null;

describe('casaGridNav', () => {
    it('va alla card adiacente, mai a quella dopo', () => {
        expect(go(4, 'up')).toBe(1);
        expect(go(6, 'up')).toBe(3);
        expect(go(0, 'down')).toBe(3);
        expect(go(3, 'right')).toBe(4);
        expect(go(5, 'left')).toBe(4);
    });
    it('ai bordi non cambia fila', () => {
        expect(go(1, 'up')).toBe(null);
        expect(go(3, 'left')).toBe(null);
        expect(go(2, 'right')).toBe(null);
        expect(go(4, 'down')).toBe(null);
    });
    it('ultima fila incompleta: si raggiunge anche con la card a fuoco ingrandita', () => {
        const scaled = { getBoundingClientRect: () => ({ left: 102, top: 194, width: 116, height: 232, right: 218, bottom: 426 }) };
        const grid = cards.map((c) => c.i === 4 ? scaled : c);
        expect(nextCardInGrid(grid, scaled, 'down')).toBe(null);
        expect(lastCardBelow(grid, scaled).i).toBe(6);
        expect(lastCardBelow(cards, cards[6])).toBe(null);
        expect(lastCardBelow(cards.slice(0, 6), cards[4])).toBe(null);
    });
    it('ignora i tasti che non sono frecce', () => {
        expect(arrowDirection('Enter')).toBe(null);
    });
});
