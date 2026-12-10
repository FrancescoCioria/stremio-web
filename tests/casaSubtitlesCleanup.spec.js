const { stripAssOverrides, fixMojibake, cleanCueText, stripSdh } = require('../vendor/stremio-video/src/withHTMLSubtitles/casaSubtitlesCleanup');

describe('stripAssOverrides', () => {
    test('OpenSubtitles 29/10: "{\\an8}" in testa alla cue sparisce', () => {
        expect(stripAssOverrides('{\\an8}-Yeah, I know! Skip the lecture.\n-[Emily sighs]'))
            .toBe('-Yeah, I know! Skip the lecture.\n-[Emily sighs]');
    });

    test('piu\' tag e tag in mezzo alla riga', () => {
        expect(stripAssOverrides('{\\an8}{\\i1}Ciao{\\i0} a tutti{\\pos(10,20)}')).toBe('Ciao a tutti');
    });

    test('graffe senza "\\" nel dialogo restano', () => {
        expect(stripAssOverrides('il set {a, b}')).toBe('il set {a, b}');
    });

    test('testo senza tag invariato', () => {
        expect(stripAssOverrides('<i>Ciao</i>')).toBe('<i>Ciao</i>');
    });
});

describe('fixMojibake', () => {
    test('29/10: "justâ€¦" (UTF-8 letto come cp1252) torna "just…"', () => {
        expect(fixMojibake('but it justâ€¦ He just stinks now.')).toBe('but it just… He just stinks now.');
    });

    test('accentate e simboli dal campione', () => {
        expect(fixMojibake('cafÃ©, Ã\u00a0la, Ã¡, Â£5')).toBe('café, àla, á, £5');
        expect(fixMojibake('Ãˆ vero, perchÃ¨')).toBe('È vero, perchè');
        expect(fixMojibake('â€œciaoâ€\u009d, Iâ€™m')).toBe('“ciao”, I’m');
    });

    test('testo giusto invariato', () => {
        for (const s of ['ADAPTAÇÃO | REVISÃO', 'È… è difficile', 'perché… no', 'Ã', '© «sì»', 'NÃO…']) {
            expect(fixMojibake(s)).toBe(s);
        }
    });
});

describe('cleanCueText', () => {
    test('tag ASS e mojibake insieme', () => {
        expect(cleanCueText('{\\an8}Umâ€¦')).toBe('Um…');
    });
});

describe('stripSdh', () => {
    test('10/12: tag per sordi di Wildwood (OpenSubtitles)', () => {
        expect(stripSdh('[gasps] No.')).toBe('No.');
        expect(stripSdh('Like, a little weird. [slurps]')).toBe('Like, a little weird.');
        expect(stripSdh('[Prue] My dad used to tell me\nstories about this place.')).toBe('My dad used to tell me\nstories about this place.');
        expect(stripSdh('-I guess.\n-[chuckles] Yeah, me too.')).toBe('-I guess.\n-Yeah, me too.');
        expect(stripSdh('[voice over PA]\nThe Registrar\'s office hours')).toBe('The Registrar\'s office hours');
    });

    test('battuta di soli tag = vuota (il parser la scarta)', () => {
        expect(stripSdh('[panting]')).toBe('');
        expect(stripSdh('-[cawing]\n-[panting]')).toBe('');
        expect(stripSdh('[ Panting ]')).toBe('');
        expect(stripSdh('<i>[tense music plays]</i>')).toBe('');
    });

    test('tolta una voce del dialogo, il trattino dell\'altra sparisce', () => {
        expect(stripSdh('-[murmurs]\n-You hear me?')).toBe('You hear me?');
        expect(stripSdh('-[General] Keep your head down!\n-[Prue gasps]')).toBe('Keep your head down!');
        expect(stripSdh('– [gasps]\n– What?')).toBe('What?');
    });

    test('quadre su due righe e con il corsivo dentro', () => {
        expect(stripSdh('[PSYCHIC WOUND\nBY KING WOMAN PLAYING]')).toBe('');
        expect(stripSdh('[ON TV] <i>I know!</i>')).toBe('<i>I know!</i>');
        expect(stripSdh('<i>[man] Dark forests where</i>')).toBe('<i>Dark forests where</i>');
    });

    test('tonde: descrizioni e MAIUSCOLE su due righe', () => {
        expect(stripSdh('(a bassa voce) Zitto.')).toBe('Zitto.');
        expect(stripSdh('- (GASPS)\n- What?')).toBe('What?');
        expect(stripSdh('(MALE VOICE SPEAKING\nIN AKKADIAN)')).toBe('');
        expect(stripSdh('- DRIVER: <i>Oui.</i> (speaks French)')).toBe('- <i>Oui.</i>');
    });

    test('nomi in MAIUSCOLO prima della battuta', () => {
        expect(stripSdh('JESSE: Yeah. Is this Philippe?')).toBe('Yeah. Is this Philippe?');
        expect(stripSdh('- (telefono) MAURO: Oh, Max, ciao.')).toBe('- Oh, Max, ciao.');
        expect(stripSdh('<i>NARRATOR:</i>\n<i>Hear now the song of Troy,</i>')).toBe('<i>Hear now the song of Troy,</i>');
    });

    test('virgola e puntini dopo il tag', () => {
        expect(stripSdh('Hey [laughs], you')).toBe('Hey, you');
        expect(stripSdh('So many nice... [clears throat] ...dogs.')).toBe('So many nice... ...dogs.');
    });

    test('restano: dialogo fra parentesi, cartelli, canzoni (A/B 10/12 sulla cache del server)', () => {
        for (const s of [
            '(Ce la farai.)',
            '(So che è difficile,\nma ti devi concentrare.)',
            '(Non già il segno\ndi un vano fallimento,)',
            '(Non già il segno di un vano fallimento,)',
            '(Andiamo, presto)',
            '- Quoi ?\n- Oui !',
            'file(s) now',
            'AREA: 377.815 KM2\nPOP.: 76 MIL (NEL 2029)',
            'EPISODIO 04: ROBOT RONDO',
            'EPISODIO 02:\nSUPER SPARTAN ii + JUNK JUNGLE i',
            'ITORUBETSU, ALT. 4.500 M\nESTENSIONE: 12 KM',
            '♪ Is in the letting go ♪',
            'Jesse: hello there',
            'Capitolo (2)',
            'Ciao :) [',
            '<i>Ciao</i>'
        ]) {
            expect(stripSdh(s)).toBe(s);
        }
    });

    test('cleanCueText la applica', () => {
        expect(cleanCueText('{\\an8}[sighs] Umâ€¦')).toBe('Um…');
    });
});
