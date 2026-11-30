const { posterFallback, posterRetry } = require('../src/common/casaPoster');

describe('posterFallback', () => {
    test('poster presente: resta quello', () => {
        expect(posterFallback('https://x/p.jpg', 'tt1')).toBe('https://x/p.jpg');
    });
    test('senza poster, id IMDb (anche di episodio): metahub', () => {
        expect(posterFallback(null, 'tt42026819')).toBe('https://images.metahub.space/poster/small/tt42026819/img');
        expect(posterFallback('', 'tt42026819:1:4')).toBe('https://images.metahub.space/poster/small/tt42026819/img');
    });
    test('id non IMDb: niente da inventare', () => {
        expect(posterFallback(null, 'kitsu:1')).toBe(null);
    });
});

describe('posterRetry', () => {
    test('poster salvato rotto, id IMDb: metahub', () => {
        expect(posterRetry('https://images-na.ssl-images-amazon.com/images/M/x.jpg', 'tt0449467')).toBe('https://images.metahub.space/poster/small/tt0449467/img');
    });
    test('era gia metahub: niente secondo giro (niente loop)', () => {
        expect(posterRetry('https://images.metahub.space/poster/small/tt0449467/img', 'tt0449467')).toBe(null);
    });
    test('id non IMDb: niente', () => {
        expect(posterRetry('https://x/p.jpg', 'yt_id:UC1')).toBe(null);
    });
});
