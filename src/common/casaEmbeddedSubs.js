// Casa: logica pura del rimpiazzo "sottotitolo EMBEDDED rotto -> esterno Casa".
//
// CONTESTO. stremio-server non estrae i sub embedded in continuo: li tira fuori
// in un chunk one-shot alla selezione/seek e poi smette -> il fronte cue si
// congela e lo schermo resta muto a meta' episodio. Il fix (v4.30) estrae
// l'INTERA traccia in un VTT completo lato backend e la aggiunge come
// sottotitolo ESTERNO `CASA_EMB_<n>`, dove <n> e' lo STESSO indice della
// `EMBEDDED_<n>` che rimpiazza (stesso subtitle stream del file).
//
// ⚠️ PERCHE' QUESTO MODULO ESISTE (incidente 2026-07-18, "due spicci" E02/E03).
// La v4.31 aggiungeva le tracce Casa e faceva UNO switch programmatico dall'hook.
// Non bastava, e il log lo prova: il fix agganciava e veniva sganciato 4 secondi
// dopo, col playhead ancora a 1.8s:
//
//     19:01:35  sel={embedded:null, extra:"CASA_EMB_0"}   <- switch Casa
//     19:01:39  sel={embedded:"EMBEDDED_0", extra:null}   <- auto-select riprende
//
// Causa: la preferenza SALVATA dello stream e' un id `EMBEDDED_<n>`, e
// l'auto-select di `useSubtitles` risolve gli id salvati per MATCH ESATTO —
// cerca `EMBEDDED_0` fra gli esterni, non lo trova mai (i nostri si chiamano
// `CASA_EMB_0`), quindi ricade sul ramo embedded, riapplica la traccia rotta e
// per giunta CHIUDE il latch (`savedTrack.embedded === true`) -> definitivo.
// Qualunque switch fatto da un altro hook e' destinato a perdere: gira prima, e
// l'auto-select ha l'ultima parola. Per questo il fix vive QUI, nella stessa
// risoluzione che prima ci scavalcava: cosi' non resta nessuno con cui litigare.

const CASA_PREFIX = 'CASA_EMB_';
const EMBEDDED_RE = /^EMBEDDED_(\d+)$/;
const CASA_RE = /^CASA_EMB_(\d+)$/;

// 'EMBEDDED_2' -> 'CASA_EMB_2'. null se non e' un id embedded.
const casaIdForEmbedded = (embeddedId) => {
    const m = EMBEDDED_RE.exec(String(embeddedId ?? ''));
    return m ? CASA_PREFIX + m[1] : null;
};

const isCasaEmbeddedId = (id) => CASA_RE.test(String(id ?? ''));

// ─────────────────────────────────────────────────────────────────────────────
// PER L'UTENTE ESISTE UN SOLO SOTTOTITOLO PER LINGUA. "Italiano". Punto.
//
// `EMBEDDED_<n>` e `CASA_EMB_<n>` NON sono due scelte: sono due modi di
// consegnare LO STESSO sottotitolo (la stessa traccia dello stesso file). Che
// dietro si passi dall'una all'altra e' un dettaglio di implementazione e non
// deve MAI raggiungere lo schermo: niente doppioni nel menu, niente etichette
// "Casa"/"Embedded", nessuna riga che compare o sparisce sotto il cursore,
// nessun pallino che salta da una voce all'altra a meta' episodio.
//
// Percio':
//   - dal menu le `CASA_EMB_*` si nascondono SEMPRE (`hideCasaTracks`);
//   - la voce mostrata e' quella embedded, che porta label e lingua del file;
//   - quando dentro siamo sulla `CASA_EMB_<n>`, il menu deve evidenziare la
//     riga `EMBEDDED_<n>` (`displayedEmbeddedSelection`) — altrimenti l'utente
//     vedrebbe la selezione sparire.
//
// ⚠️ Il precedente disegno ("mostra entrambe, nascondi l'embedded quando la
// Casa e' pronta") era sbagliato per lo stesso motivo: era ancora una riga che
// sparisce, cioe' uno switch visibile. Ragionare dall'ontologia del codice (due
// oggetti-traccia) invece che da quella dell'utente (un sottotitolo).

const CASA_ID_RE = /^CASA_EMB_(\d+)$/;

// Le tracce Casa non si mostrano mai: sono il backing di una voce embedded.
const hideCasaTracks = (extraTracks) =>
    (Array.isArray(extraTracks) ? extraTracks : []).filter(
        (t) => !(t && typeof t.id === 'string' && CASA_ID_RE.test(t.id))
    );

// Quale riga EMBEDDED il menu deve dare per selezionata. Se dentro siamo su una
// Casa, e' la sua gemella; altrimenti la selezione embedded reale.
const displayedEmbeddedSelection = (selectedEmbeddedId, selectedExtraId) => {
    const m = CASA_ID_RE.exec(String(selectedExtraId ?? ''));
    return m ? 'EMBEDDED_' + m[1] : (selectedEmbeddedId ?? null);
};

// La selezione EXTRA da mostrare: se siamo su una Casa (nascosta) il menu non
// deve evidenziare nulla fra gli esterni — ci pensa la riga embedded sopra.
const displayedExtraSelection = (selectedExtraId) =>
    CASA_ID_RE.test(String(selectedExtraId ?? '')) ? null : (selectedExtraId ?? null);

// Risolve la preferenza SALVATA verso gli esterni. Oltre al match esatto
// (comportamento upstream), un id embedded salvato risolve alla sua controparte
// Casa quando c'e': e' lo STESSO sottotitolo, stessa lingua, solo consegnato in
// un file completo invece che a chunk in-band -> upgrade trasparente, non un
// cambio di scelta dell'utente.
//
// ⚠️ L'INDICE <n> ARRIVA DA DUE NAMESPACE DIVERSI — per questo si verifica anche
// la lingua. `CASA_EMB_<n>`: n = indice fra gli stream SOTTOTITOLO del container
// (`0:s:<n>` per ffmpeg, dal probe). `EMBEDDED_<n>`: n = indice dentro
// `videoElement.textTracks`, cioe' fra le rendition che hls.js ha agganciato dal
// manifest. Coincidono solo se server.js emette una rendition per ogni stream sub
// nello stesso ordine. Un sottotitolo BITMAP (PGS/DVB) e' un caso reale di
// divergenza: entra nell'enumerazione del probe (non filtriamo per codec) ma non
// puo' diventare WebVTT e server.js puo' ometterlo dal manifest -> gli indici
// slittano di uno e senza controllo consegneremmo la LINGUA SBAGLIATA, in
// silenzio. `expectedLang` (la lingua salvata insieme all'id) fa da sanity check:
// se le due lingue sono note e discordano, l'alias si rifiuta e si ricade
// sull'embedded, che e' degradato ma corretto.
const resolveSavedExtraTrack = (savedTrackId, extraTracks, expectedLang, toCode) => {
    const tracks = Array.isArray(extraTracks) ? extraTracks : [];
    if (!savedTrackId) {
        return undefined;
    }

    const exact = tracks.find((t) => t && t.id === savedTrackId);
    if (exact) {
        return exact;
    }

    const casaId = casaIdForEmbedded(savedTrackId);
    if (!casaId) {
        return undefined;
    }

    const candidate = tracks.find((t) => t && t.id === casaId);
    if (!candidate || !expectedLang || !candidate.lang) {
        return candidate; // niente con cui confrontare -> si fida dell'indice
    }

    const norm = typeof toCode === 'function' ? toCode : (x) => x;
    return norm(candidate.lang) === norm(expectedLang) ? candidate : undefined;
};

// ─────────────────────────────────────────────────────────────────────────────
// Guardia anti-stale sul cambio episodio.
//
// Al binge N->N+1 il core espone per ~1s uno stato incoerente: `selected` e' gia'
// l'episodio nuovo mentre `stream.url` e' ancora quello VECCHIO. Misurato il
// 2026-07-18 alle 21:24:45, allo stesso secondo:
//
//     ts           ... se=S1E3   <- il video: episodio giusto
//     embedded-subs ... -1x2-    <- i sottotitoli: episodio PRECEDENTE
//
// Estrarre su quell'url significa produrre (e mettere in cache) i sub
// dell'episodio sbagliato, e armare i ref dell'hook su una url che non verra'
// mai riprodotta -> il lavoro giusto non parte piu'. Qui confrontiamo
// l'episodio codificato nell'url (`?se=<stagione>.<episodio>`) con quello
// selezionato (`tt<id>:<stagione>:<episodio>`) e aspettiamo che concordino.
const episodeFromStreamUrl = (streamUrl) => {
    const m = /[?&]se=(\d+)\.(\d+)/.exec(String(streamUrl ?? ''));
    return m ? { season: Number(m[1]), episode: Number(m[2]) } : null;
};

const episodeFromVideoId = (videoId) => {
    const parts = String(videoId ?? '').split(':');
    if (parts.length < 3) {
        return null;
    }

    const season = Number(parts[parts.length - 2]);
    const episode = Number(parts[parts.length - 1]);
    return Number.isFinite(season) && Number.isFinite(episode) ? { season, episode } : null;
};

// true = l'url e' coerente col video selezionato (o non c'e' nulla da
// confrontare: film, o id non ancora noto -> non blocchiamo).
const streamUrlMatchesVideo = (streamUrl, videoId) => {
    const fromUrl = episodeFromStreamUrl(streamUrl);
    const fromId = episodeFromVideoId(videoId);
    if (fromUrl === null || fromId === null) {
        return true;
    }

    return fromUrl.season === fromId.season && fromUrl.episode === fromId.episode;
};

// ─────────────────────────────────────────────────────────────────────────────
// Riconciliazione della traccia Casa: "e' DAVVERO registrata?".
//
// ⚠️ Regressione v4.40, provata sul campo il 2026-07-19: il fetch del VTT
// riusciva (il backend logga di averlo servito) ma la traccia non entrava mai in
// `extraSubtitlesTracks` — rimasto a 16 elementi per 30 minuti, `sel.extra` null,
// sottotitoli morti a 22:23 di film. `addExtraSubtitlesTracks` puo' essere
// scartato in SILENZIO (player non ancora caricato -> `loadArgs` null in
// withStreamingServer) e un `unload`/reload azzera la lista gia' popolata.
// Quindi il successo NON e' "la chiamata non ha lanciato" ma "la traccia si vede
// nello stato", e finche' non si vede si riprova.
//
// Decisione pura, cosi' e' testabile senza player:
//   'wait'       il VTT non e' pronto: non c'e' niente da registrare
//   'registered' la traccia c'e' -> azzera i tentativi (un reload la puo'
//                portare via: il budget deve ripartire pieno)
//   'add'        manca e ci sono ancora tentativi -> (ri)dispatch
//   'give-up'    manca ma il budget e' finito -> logga una volta e smetti
//                (l'in-band resta a coprire: degradato, non nero)
const nextRegistrationAction = ({ vttReady, present, attempts, maxAttempts }) => {
    if (!vttReady) {
        return 'wait';
    }

    if (present) {
        return 'registered';
    }

    return (attempts || 0) < maxAttempts ? 'add' : 'give-up';
};

// La traccia Casa attesa e' presente fra gli esterni?
const isCasaTrackPresent = (extraTracks, idx) => {
    const id = CASA_PREFIX + idx;
    return (Array.isArray(extraTracks) ? extraTracks : []).some(
        (t) => t && t.id === id
    );
};

// ⚠️ Sottotitoli che NON sappiamo mostrare (2026-10-10, richiesta utente: "fanno
// solo danni"). Il browser disegna solo TESTO; PGS (Blu-ray), VobSub (DVD), DVB
// e XSUB sono IMMAGINI: la traccia in-band non da' niente, e l'estrazione (prima
// del fix di mkvsub) consegnava i byte delle immagini come testo = quadratini.
// Elenco VIETATO = lo stesso `IGNORED_STREAM_CODECS` di server.js: i formati di
// testo rari (ttml, eia_608...) ffmpeg li converte e restano.
const BITMAP_SUB_CODECS = new Set(['hdmv_pgs_subtitle', 'dvd_subtitle', 'dvb_subtitle', 'xsub']);

const isPlayableSubCodec = (codec) =>
    !(typeof codec === 'string' && BITMAP_SUB_CODECS.has(codec.toLowerCase()));

// Id `EMBEDDED_<n>` da togliere dal menu e dalla scelta automatica.
// ⚠️ SOLO se il player ha TUTTE le tracce del probe (`embeddedCount` =
// `video.state.subtitlesTracks.length`): e' il master NOSTRO (hls_playlist.ts),
// che le elenca tutte, e li' `EMBEDDED_<n>` = `id` del probe. Il master di
// server.js (ripiego: file senza indice, mp4, `casa.hlsVideo=off`) le bitmap le
// toglie GIA' e gli indici scalano: nascondere per `id` toglierebbe la traccia di
// testo accanto (PGS eng + SRT ita -> sparirebbe l'italiano). Meno tracce del
// probe = gia' filtrate (o non ancora tutte arrivate): niente da nascondere.
// Le tracce restano nel player: rinumerarle romperebbe `CASA_EMB_<n>`.
const unplayableEmbeddedIds = (probeSubs, embeddedCount) => {
    const subs = Array.isArray(probeSubs) ? probeSubs : [];
    if (subs.length === 0 || embeddedCount !== subs.length) return new Set();
    return new Set(
        subs.filter((s) => s && !isPlayableSubCodec(s.codec)).map((s) => 'EMBEDDED_' + String(s.id))
    );
};

// Quale traccia del FILE parte da sola (v4.211). In casa quelle del file sono quasi
// sempre migliori di OpenSubtitles (stesso montaggio = a tempo): prima si partiva
// sempre da OpenSubtitles e chi guardava cambiava a mano.
//
// ⚠️ MAI una "Forced" (solo cartelli e lingue straniere: a schermo sembra senza
// sottotitoli), ed e' spesso la PRIMA della lingua. Tre segnali: il flag del file, il
// nome, e il numero di battute (< 30% della piu' ricca della stessa lingua) per quelle
// senza nome. Poi: normale, SDH, dubtitle/commento. `undefined` = si resta su
// OpenSubtitles.
// `probeSubs` vale solo se il player ha tutte le sue tracce (stesso motivo di
// `unplayableEmbeddedIds`); altrimenti si decide dai soli nomi.
const FORCED_RE = /\bforced\b|\bforzati\b|signs|songs|cartelli/i;
const SDH_RE = /\bsdh\b|\bcc\b|hearing|non udenti/i;
const LAST_RE = /dubtitle|comment/i;

const pickEmbeddedTrack = (tracks, language, toCode, probeSubs, totalTracks) => {
    if (!language) return undefined;
    const norm = typeof toCode === 'function' ? toCode : (x) => x;
    const subs = Array.isArray(probeSubs) && probeSubs.length === totalTracks ? probeSubs : [];
    const candidates = (Array.isArray(tracks) ? tracks : [])
        .filter((t) => t && EMBEDDED_RE.test(String(t.id)) && t.lang &&
            (t.lang === language || norm(t.lang) === norm(language)))
        .map((track) => {
            const id = EMBEDDED_RE.exec(track.id)[1];
            const probe = subs.find((s) => s && String(s.id) === id) || {};
            const label = String(track.label || '');
            return {
                track,
                forced: probe.forced === true || FORCED_RE.test(label),
                cues: typeof probe.cues === 'number' && probe.cues > 0 ? probe.cues : null,
                rank: LAST_RE.test(label) ? 2 : SDH_RE.test(label) ? 1 : 0,
            };
        });
    const richest = Math.max(0, ...candidates.map((c) => c.cues || 0));
    const full = candidates.filter((c) => !c.forced && !(c.cues !== null && c.cues < richest * 0.3));
    // sort stabile: a parita' vince l'ordine del file.
    return full.sort((a, b) => a.rank - b.rank)[0]?.track;
};

// Il contrario di `casaIdForEmbedded`. Serve riaprendo un titolo: la scelta salvata e'
// `CASA_EMB_<n>`, che pero' si crea solo DOPO aver selezionato `EMBEDDED_<n>` ->
// cercandola per id non si trovava nessuna delle due e si ripartiva SENZA sottotitoli
// (4 riaperture su 4 a dicembre 2026, fino a 5 minuti).
const embeddedIdForCasa = (casaId) => {
    const m = CASA_RE.exec(String(casaId ?? ''));
    return m ? 'EMBEDDED_' + m[1] : null;
};

module.exports = {
    pickEmbeddedTrack,
    embeddedIdForCasa,
    isPlayableSubCodec,
    unplayableEmbeddedIds,
    casaIdForEmbedded,
    isCasaEmbeddedId,
    nextRegistrationAction,
    isCasaTrackPresent,
    hideCasaTracks,
    displayedEmbeddedSelection,
    displayedExtraSelection,
    resolveSavedExtraTrack,
    episodeFromStreamUrl,
    episodeFromVideoId,
    streamUrlMatchesVideo,
};
