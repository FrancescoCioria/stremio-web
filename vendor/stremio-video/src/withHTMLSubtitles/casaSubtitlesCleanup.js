// Pulizia del testo delle cue (tracce extra: OpenSubtitles, copie Casa). Misure su 155 SRT
// OpenSubtitles visti dalla tile fra agosto e ottobre 2026 (29/10/2026).

// FLAG: corsivo/grassetto/sottolineato degli SRT (<i> in 97 file su 155, ~11k tag; <b> in
// pochi). Upstream li toglieva insieme a ogni altro tag HTML "for security reasons": voci fuori
// campo e canzoni finivano in tondo. vtt.js li rende con createElement (niente innerHTML).
// false = come prima, tutto in tondo.
var KEEP_STYLE_TAGS = true;

// Tag di override ASS dentro SRT/VTT ("{\an8}" = "mettilo in alto", 26 file su 155): ne'
// srt2webvtt ne' vtt.js li capiscono, finivano a schermo come testo. Si tolgono solo i
// blocchi che iniziano con "\": una "{" nel dialogo resta.
var ASS_OVERRIDE = /\{\\[^}]*\}/g;

function stripAssOverrides(text) {
    return text.replace(ASS_OVERRIDE, '');
}

// UTF-8 letto come Windows-1252 e salvato di nuovo ("justâ€¦" invece di "just…", 16 file su
// 155, ~490 cue; nei file colpiti il carattere giusto non compare mai). Ogni sequenza
// sospetta si riporta ai byte cp1252 e si ridecodifica come UTF-8: si sostituisce solo se
// esce UN carattere Latin-1, di punteggiatura o una nota musicale: "ADAPTAÇÃO", un CJK per caso o l'italiano
// "È…" (= U+0205, Latin Extended-B) restano com'erano.
var CP1252_SPECIALS = {
    '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86,
    '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8A, '‹': 0x8B, 'Œ': 0x8C,
    'Ž': 0x8E, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95,
    '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9A, '›': 0x9B,
    'œ': 0x9C, 'ž': 0x9E, 'Ÿ': 0x9F
};
var CONTINUATION = '[\\u0080-\\u00BF' + Object.keys(CP1252_SPECIALS).join('') + ']';
var MOJIBAKE = new RegExp('[\\u00C2-\\u00EF]' + CONTINUATION + '{1,2}', 'g');
var UTF8_DECODER = typeof TextDecoder === 'function' ? new TextDecoder('utf-8', { fatal: true }) : null;

function cp1252Byte(char) {
    var code = char.charCodeAt(0);
    return code <= 0xFF ? code : CP1252_SPECIALS[char];
}

function isLatinOrPunctuation(char) {
    var code = char.charCodeAt(0);
    // 0x2669-0x266F = note musicali ("â™ª" invece di "♪" sulle canzoni, 09/11/2026).
    return (code >= 0xA0 && code <= 0xFF) || (code >= 0x2010 && code <= 0x206F) || code === 0x20AC || code === 0x2122 ||
        (code >= 0x2669 && code <= 0x266F);
}

function fixMojibake(text) {
    if (UTF8_DECODER === null) {
        return text;
    }

    return text.replace(MOJIBAKE, function(match) {
        var length = match.charCodeAt(0) >= 0xE0 ? 3 : 2;
        if (match.length < length) {
            return match;
        }

        var bytes = new Uint8Array(length);
        for (var i = 0; i < length; i++) {
            bytes[i] = cp1252Byte(match[i]);
        }

        var decoded;
        try {
            decoded = UTF8_DECODER.decode(bytes);
        } catch (error) {
            return match;
        }

        return decoded.length === 1 && isLatinOrPunctuation(decoded) ? decoded + match.slice(length) : match;
    });
}

// FLAG: tag per sordi (SDH, 10/12/2026, richiesta di Francesco: "guardiamo tutto in OV, non
// siamo sordi"). Tre forme viste: "[gasps]" "[Prue]" (Wildwood, OpenSubtitles: 1.356 righe su
// ~2.700 battute), "(SIGHS)" "(speaking French)" e "JESSE: Oui." (copie Casa degli embedded).
// Si toglie il tag, non la battuta: "[gasps] No." -> "No.". Battuta di soli tag = scartata dal
// parser (testo vuoto). Le canzoni (fra le note) restano. false = come prima.
var STRIP_SDH = true;

// Quadre: sempre SDH nel campione (78 file, anche "[ Panting ]", "[man 2]", "[Dr. James]",
// "[PSYCHIC WOUND</i>\nBY KING WOMAN PLAYING]" su due righe), tetto 160 caratteri.
// Tonde: usate anche per il dialogo. Si tolgono su UNA riga, con iniziale MINUSCOLA, senza
// cifre ne' . ? ! ("(a bassa voce)", "(speaking French)"), o se tutte MAIUSCOLE anche su due
// righe ("(MALE VOICE SPEAKING\nIN AKKADIAN)"). Restano (A/B sulla cache del server,
// 10/12/2026): battute intere fra parentesi = pensieri/voce interiore nei sottotitoli italiani,
// con la maiuscola ("(Ce la farai.)", "(Andiamo, presto)", "(So che e' difficile,\nma...)"),
// didascalie dei cartelli ("(NEL 2029)"), "(2)", "file(s)".
// Con gli spazi dopo il tag: "-[chuckles] Yeah" -> "-Yeah", non "- Yeah".
var SDH_BRACKETS = /\[\s*[A-Za-z\u00C0-\u024F\u266A\u266B"<][^[\]]{0,160}\][ \t]*/g;
var SDH_PARENS = /\(\s*(?:[a-z\u00DF-\u00FF\u266A\u266B][^()\n0-9.?!\u2026]{1,80}|[A-Z\u00C0-\u00DE][^()a-z\u00DF-\u00FF0-9.?!\u2026]{0,160})\)[ \t]*/g;
// "JESSE: ", "- DRIVER: ", "<i>MAN: ": nome in MAIUSCOLO (almeno 2 caratteri) a inizio riga,
// solo se dopo c'e' una parola in minuscolo ("Oui", "hello"; "ii" dei numeri romani no), sulla
// riga o nel resto della battuta se il nome e' da solo: i cartelli sono tutti maiuscoli ("EPISODIO 04: ROBOT RONDO", "AREA: 377 KM2").
// Le etichette in minuscolo ("Jesse: ") restano: troppo simili a una battuta vera.
// Limite noto: cartello maiuscolo con titolo in minuscolo ("CAPITOLO 3: La fuga") perde il prefisso.
var SPEAKER_LABEL = /^(\s*(?:<[ibu]>)*\s*)([-\u2013\u2014]\s*)?((?:<[ibu]>)*)[A-Z\u00C0-\u00DE][A-Z\u00C0-\u00DE0-9 .'\u2019&-]{0,24}[A-Z\u00C0-\u00DE0-9]:(?=\s|<|$)\s*/;
var LOWERCASE_WORD = /[A-Z\u00C0-\u00DE][a-z\u00DF-\u00FF]|[a-z\u00DF-\u00FF]{3,}/;
var STYLE_TAG = /<\/?[ibu]>/g;
var EMPTY_STYLE_PAIR = /<([ibu])>\s*<\/\1>/g;
var DASH = /^[-\u2013\u2014]$/;
var LEADING_DASH = /^((?:<[ibu]>)*)[-\u2013\u2014]\s*/;

function visibleText(text) {
    return text.replace(STYLE_TAG, '').trim();
}

function stripSdh(text) {
    if (!STRIP_SDH) {
        return text;
    }

    var lines = text.replace(SDH_BRACKETS, '').replace(SDH_PARENS, '').split('\n');
    lines = lines.map(function(line, index) {
        var label = SPEAKER_LABEL.exec(line);
        if (label === null) {
            return line;
        }

        var rest = line.slice(label[0].length);
        if (visibleText(rest).length === 0) {
            rest = lines.slice(index + 1).join('\n');
        }

        return LOWERCASE_WORD.test(rest) ? line.replace(SPEAKER_LABEL, '$1$2$3') : line;
    });
    if (lines.join('\n') === text) {
        return text;
    }

    var kept = [];
    var pendingTags = '';
    lines.forEach(function(line) {
        line = (pendingTags + line).replace(EMPTY_STYLE_PAIR, '').replace(/[ \t]{2,}/g, ' ').trim();
        pendingTags = '';
        var visible = visibleText(line);
        if (visible.length === 0 || DASH.test(visible)) {
            // Riga rimasta senza testo: i suoi tag di stile (es. un "<i>" aperto) passano alla
            // riga dopo, altrimenti la battuta perde il corsivo.
            pendingTags = (line.match(STYLE_TAG) || []).join('');
            return;
        }

        // "Hey [laughs], you" -> "Hey, you". Solo la virgola: "nice... [coughs] ...dogs" resta
        // staccato e lo spazio del francese prima di "? ! :" pure.
        kept.push(line.replace(/\s+,/g, ','));
    });
    if (pendingTags.length > 0 && kept.length > 0) {
        kept[kept.length - 1] += pendingTags;
    }

    // Dialogo "-[gasps]\n-What?": tolta una voce, il trattino dell'altra non serve piu'.
    if (kept.length === 1 && text.indexOf('\n') !== -1) {
        kept[0] = kept[0].replace(LEADING_DASH, '$1');
    }

    return kept.join('\n');
}

function cleanCueText(text) {
    return typeof text === 'string' ? stripSdh(fixMojibake(stripAssOverrides(text))) : text;
}

module.exports = {
    KEEP_STYLE_TAGS: KEEP_STYLE_TAGS,
    cleanCueText: cleanCueText,
    stripAssOverrides: stripAssOverrides,
    fixMojibake: fixMojibake,
    stripSdh: stripSdh
};
