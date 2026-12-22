// Copyright (C) 2017-2026 Smart code 203358507

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// @ts-expect-error — casaBackend e' un modulo JS (CommonJS) senza tipi
import { casaBeacon } from 'stremio/common/casaBackend';
import {
    casaIdForEmbedded,
    embeddedIdForCasa,
    pickEmbeddedTrack,
    displayedEmbeddedSelection,
    displayedExtraSelection,
    hideCasaTracks,
    resolveSavedExtraTrack,
// @ts-expect-error — casaEmbeddedSubs e' un modulo JS (CommonJS) senza tipi
} from 'stremio/common/casaEmbeddedSubs';
// @ts-expect-error — casaSubsStale e' un modulo JS (CommonJS) senza tipi
import { isStaleSubtitles } from './casaSubsStale';
import { CONSTANTS, languages, onFileDrop, onShortcut } from 'stremio/common';

const withFallbackLabels = (tracks?: SubtitleTrack[] | null): SubtitleTrack[] => {
    if (!Array.isArray(tracks)) {
        return [];
    }

    return tracks.map((track) => ({
        ...track,
        label: track.label || track.url || '',
    }));
};

const findTrackById = (tracks: SubtitleTrack[], id?: string | null) => {
    if (!id) {
        return undefined;
    }

    return tracks.find((track) => track.id === id);
};

const findTrackByLanguage = (tracks: SubtitleTrack[], language?: string | null) => {
    if (!language) {
        return undefined;
    }

    const languageCode = languages.toCode(language);

    return tracks.find((track) => {
        return track.lang === language || languages.toCode(track.lang) === languageCode;
    });
};

const useSubtitles = ({
    player,
    video,
    settings,
    streamStateChanged,
    menusOpen,
    closeMenus,
    closeSubtitlesMenu,
    toggleSubtitlesMenu,
    onUserSubtitlesLanguage,
    unplayableEmbeddedIds,
    probeSubs,
}: UseSubtitlesArgs): UseSubtitlesResult => {
    const videoRef = useRef(video);
    const settingsRef = useRef(settings);
    const defaultTrackSelected = useRef(false);
    const lastSelectedTrack = useRef<SelectedSubtitleTrack | null>(null);
    // Casa: la traccia messa da NOI (nessuna scelta salvata). `null` appena l'utente
    // tocca qualcosa: da li' in poi non si cambia piu' niente da soli.
    const autoTrackId = useRef<string | null>(null);
    // Casa: video di cui l'utente ha SPENTO i sottotitoli. Per video e non per stream:
    // il watchdog ricarica lo stesso film e senza questo la scelta automatica li
    // riaccendeva.
    const offForVideo = useRef<string | null>(null);
    const currentVideoId = player.selected?.streamRequest?.path?.id ?? null;

    videoRef.current = video;
    settingsRef.current = settings;

    const streamSubtitles = useMemo(() => {
        return withFallbackLabels(player.selected?.stream.subtitles);
    }, [player.selected]);

    const externalSubtitles = useMemo(() => {
        return withFallbackLabels(player.subtitles);
    }, [player.subtitles]);

    // Casa: le embedded che non sappiamo mostrare (PGS/VobSub/DVB = immagini)
    // NON esistono per menu e scelta automatica. Restano nel player: gli indici
    // `EMBEDDED_<n>` devono restare quelli del file (vedi casaEmbeddedSubs.js).
    const subtitlesTracks = useMemo(() => {
        return unplayableEmbeddedIds && unplayableEmbeddedIds.size > 0 ?
            video.state.subtitlesTracks.filter((t: SubtitleTrack) => !unplayableEmbeddedIds.has(t.id))
            :
            video.state.subtitlesTracks;
    }, [video.state.subtitlesTracks, unplayableEmbeddedIds]);

    const allTracks = useMemo(() => {
        return subtitlesTracks.concat(video.state.extraSubtitlesTracks);
    }, [subtitlesTracks, video.state.extraSubtitlesTracks]);

    const hasTracks = allTracks.length > 0;

    const applySubtitleStyle = useCallback(() => {
        const currentSettings = settingsRef.current;
        const currentVideo = videoRef.current;

        currentVideo.setSubtitlesSize(currentSettings.subtitlesSize);
        currentVideo.setSubtitlesOffset(currentSettings.subtitlesOffset);
        currentVideo.setSubtitlesTextColor(currentSettings.subtitlesTextColor);
        currentVideo.setSubtitlesBackgroundColor(currentSettings.subtitlesBackgroundColor);
        currentVideo.setSubtitlesOutlineColor(currentSettings.subtitlesOutlineColor);
    }, []);

    // Casa: `byUser` distingue una scelta dell'utente dall'auto-select. Solo la
    // prima diventa la preferenza del TITOLO (vale anche per le stagioni
    // future); l'auto-select non deve scriverla, o il default si auto-
    // promuoverebbe a scelta e non si tornerebbe piu' indietro.
    const rememberTrack = useCallback((track: SubtitleTrack, embedded: boolean, byUser = false) => {
        lastSelectedTrack.current = { id: track.id, embedded };
        if (byUser && track.lang) {
            onUserSubtitlesLanguage?.(track.lang);
        }
        streamStateChanged({
            subtitleTrack: {
                id: track.id,
                embedded,
                lang: track.lang,
            },
        });
    }, [onUserSubtitlesLanguage, streamStateChanged]);

    const disableSubtitles = useCallback(() => {
        defaultTrackSelected.current = true;
        autoTrackId.current = null;
        offForVideo.current = currentVideoId;
        video.setSubtitlesTrack(null);
        video.setExtraSubtitlesTrack(null);
        streamStateChanged({ subtitleTrack: null });
    }, [currentVideoId, streamStateChanged, video]);

    // Casa: la voce "Italiano" del menu e' UNA. Se il suo backing robusto
    // (`CASA_EMB_<n>`, il VTT completo) e' gia' pronto, si va li' invece che
    // sulla traccia in-band che si spegne a meta' episodio — l'utente ha
    // scelto un SOTTOTITOLO, non un meccanismo di consegna. Se non e' ancora
    // pronto si usa l'in-band e ci pensa l'upgrade qui sotto, in silenzio.
    const selectEmbeddedTrack = useCallback((track: SubtitleTrack | null) => {
        if (!track) {
            disableSubtitles();
            return;
        }

        defaultTrackSelected.current = true;
        autoTrackId.current = null;
        offForVideo.current = null;

        const casaId = casaIdForEmbedded(track.id);
        const casaTrack = casaId
            ? video.state.extraSubtitlesTracks.find((t: { id: string }) => t.id === casaId)
            : undefined;
        if (casaTrack) {
            video.setExtraSubtitlesTrack(casaTrack.id);
            rememberTrack(casaTrack, false, true);
            return;
        }

        video.setSubtitlesTrack(track.id);
        rememberTrack(track, true, true);
    }, [disableSubtitles, rememberTrack, video]);

    const selectExtraTrack = useCallback((track: SubtitleTrack | null) => {
        if (!track) {
            disableSubtitles();
            return;
        }

        defaultTrackSelected.current = true;
        autoTrackId.current = null;
        offForVideo.current = null;
        video.setExtraSubtitlesTrack(track.id);
        rememberTrack(track, false, true);
    }, [disableSubtitles, rememberTrack, video]);

    // Il delay della traccia che si VEDE: extra (overlay) o nativa (EMBEDDED_<n>,
    // che prima non ne aveva: Stepper spento finche' non arrivava CASA_EMB, minuti
    // su torrent freddo). null = nessun sottotitolo, Stepper spento.
    const activeDelay = video.state.selectedExtraSubtitlesTrackId !== null ? video.state.extraSubtitlesDelay :
        video.state.selectedSubtitlesTrackId !== null ? video.state.subtitlesDelay : null;

    const changeDelay = useCallback((delay: number) => {
        video.setSubtitlesDelay(delay);
        streamStateChanged({ subtitleDelay: delay });
        casaBeacon('/debug/player-event', {
            ev: 'subtitle-delay',
            delay,
            sel: { embedded: video.state.selectedSubtitlesTrackId, extra: video.state.selectedExtraSubtitlesTrackId },
        });
    }, [streamStateChanged, video]);

    const increaseDelay = useCallback(() => {
        changeDelay((activeDelay ?? 0) + 250);
    }, [changeDelay, activeDelay]);

    const decreaseDelay = useCallback(() => {
        changeDelay((activeDelay ?? 0) - 250);
    }, [changeDelay, activeDelay]);

    const changeSize = useCallback((size: number) => {
        video.setSubtitlesSize(size);
        streamStateChanged({ subtitleSize: size });
    }, [streamStateChanged, video]);

    const updateSize = useCallback((delta: number) => {
        const sizes = CONSTANTS.SUBTITLES_SIZES as number[];
        const sizeIndex = sizes.indexOf(video.state.subtitlesSize ?? -1);
        const nextIndex = Math.max(0, Math.min(sizes.length - 1, sizeIndex + delta));

        changeSize(sizes[nextIndex]);
    }, [changeSize, video.state.subtitlesSize]);

    const changeOffset = useCallback((offset: number) => {
        video.setSubtitlesOffset(offset);
        streamStateChanged({ subtitleOffset: offset });
    }, [streamStateChanged, video]);

    onFileDrop(CONSTANTS.SUPPORTED_LOCAL_SUBTITLES, (file: File, buffer: ArrayBuffer) => {
        videoRef.current.addLocalSubtitles(file.name, buffer);
    });

    // Casa (2026-07-13): al cambio episodio il core espone per ~1s uno stato
    // INCOERENTE — `player.selected` e' gia' il video nuovo, ma `player.subtitles`
    // sono ancora quelle del PRECEDENTE. Questo effetto rifiora sul cambio di
    // `video.state.stream` e, senza guardia, infila nel player nuovo le tracce
    // vecchie; la selezione qui sotto ne sceglie una per lingua e richiude il latch
    // `defaultTrackSelected` -> quando 1s dopo arrivano le tracce GIUSTE vengono
    // accodate ma non le seleziona piu' nessuno. Risultato: l'episodio nuovo si
    // guarda coi sottotitoli del vecchio (bug riportato dall'utente: E08 -> E09).
    //
    // Provato con le URL di OpenSubtitles, che contengono l'id del file: al load di
    // E03 aggiungevamo gli STESSI 24 file appena aggiunti per E02, e un secondo dopo
    // arrivavano i 23 veri.
    //
    // Guardia: se e' cambiato il VIDEO (episodio) ma le tracce sono IDENTICHE a
    // quelle dell'ultima aggiunta, sono stantie per costruzione -> si aspetta
    // (arrivano subito dopo e questo effetto rifiora, perche' `externalSubtitles`
    // e' fra le dipendenze). NB: il latch resta false, quindi la selezione avviene
    // sulle tracce giuste; nel frattempo l'embedded fa da fallback non bloccante,
    // come gia' previsto dalla logica qui sotto.
    // ⚠️ Il VIDEO, non lo STREAM (fino alla v4.162): lo stream cambia anche quando
    // lo STESSO film si ricarica (watchdog di buffering, errore di decodifica,
    // restart del backend) e li' le tracce identiche sono quelle giuste. Scartarle
    // lasciava nel menu solo gli embedded: 48 scarti su 83 dal 20/06 erano
    // ricariche (Minority Report 10/10: solo un PGS, a schermo spazzatura).
    // Nei 35 cambi episodio il log dice gia' l'id NUOVO: la guardia li tiene.
    const lastAddedRef = useRef<{ videoId: string | null; sig: string } | null>(null);

    useEffect(() => {
        if (video.state.stream === null) {
            return;
        }

        const sig = externalSubtitles
            .map((s: { url?: string; id?: string }) => String(s.url ?? s.id ?? ''))
            .join('|');
        const videoId = player.selected?.streamRequest?.path?.id ?? null;
        const last = lastAddedRef.current;
        const stale = isStaleSubtitles(last, videoId, sig);

        casaBeacon('/debug/player-event', {
            ev: 'subs-add',
            selectedVideoId: videoId,
            count: externalSubtitles.length,
            stale, // true = scartate perche' del video precedente (il bug, ora tappato)
            subUrls: externalSubtitles.slice(0, 3).map((s: { url?: string; id?: string }) =>
                String(s.url ?? s.id ?? '').slice(0, 140)),
        });

        if (stale) {
            return;
        }

        lastAddedRef.current = { videoId, sig };
        video.addExtraSubtitlesTracks(externalSubtitles);
    }, [externalSubtitles, video.state.stream]);

    useEffect(() => {
        if (defaultTrackSelected.current) {
            return;
        }

        if (offForVideo.current !== null && offForVideo.current === currentVideoId) {
            defaultTrackSelected.current = true;
            return;
        }

        if (settings.subtitlesLanguage === null) {
            video.setSubtitlesTrack(null);
            video.setExtraSubtitlesTrack(null);
            defaultTrackSelected.current = true;
            return;
        }

        const savedTrack = player.streamState?.subtitleTrack;
        // Casa: una preferenza salvata su una traccia a immagini vale solo per
        // la LINGUA: cercata per id troverebbe solo lei (o la sua copia Casa,
        // che non esiste) e OpenSubtitles nella stessa lingua non vincerebbe mai.
        const savedTrackId = savedTrack?.id && !unplayableEmbeddedIds?.has(savedTrack.id) ?
            savedTrack.id
            :
            undefined;
        const savedLanguage = savedTrack?.lang;
        // Casa: scelta salvata su CASA_EMB_<n> -> si riparte da EMBEDDED_<n>, che la fa
        // ricreare (vedi embeddedIdForCasa). Stessa lingua, o e' un altro file.
        const savedCasaTwin = findTrackById(subtitlesTracks, embeddedIdForCasa(savedTrackId));
        const savedTwinOk = !!savedCasaTwin &&
            (!savedLanguage || languages.toCode(savedCasaTwin.lang) === languages.toCode(savedLanguage));
        const embeddedTrack = savedTrackId ?
            findTrackById(subtitlesTracks, savedTrackId) ?? (savedTwinOk ? savedCasaTwin : undefined)
            :
            // Sui nostri stream decide `preferred` qui sotto: per lingua e basta
            // prenderebbe anche una Forced.
            (probeSubs ? undefined : findTrackByLanguage(subtitlesTracks, savedLanguage ?? settings.subtitlesLanguage));
        // Casa: un id EMBEDDED_<n> salvato risolve anche alla controparte
        // CASA_EMB_<n> (stesso sub del file, estratto intero). Senza questo
        // alias il match-per-id-esatto non trova mai le nostre tracce, ricade
        // sul ramo embedded qui sotto e CHIUDE il latch -> la traccia in-band
        // rotta torna e non se ne esce piu'. Vedi casaEmbeddedSubs.js.
        const extraTrack = savedTrackId ?
            resolveSavedExtraTrack(savedTrackId, video.state.extraSubtitlesTracks, savedLanguage, languages.toCode)
            :
            findTrackByLanguage(video.state.extraSubtitlesTracks, savedLanguage ?? settings.subtitlesLanguage);

        // Casa (v4.211): senza una scelta dell'utente parte la traccia del FILE. Solo
        // sui nostri stream (`probeSubs`): li' la copia completa subentra da sola e i
        // sottotitoli non si fermano a meta' film.
        const preferred = !savedTrackId && probeSubs ?
            pickEmbeddedTrack(subtitlesTracks, savedLanguage ?? settings.subtitlesLanguage,
                languages.toCode, probeSubs, video.state.subtitlesTracks.length)
            :
            undefined;
        if (preferred) {
            autoTrackId.current = preferred.id;
            defaultTrackSelected.current = true;
            video.setSubtitlesTrack(preferred.id);
            casaBeacon('/debug/player-event', {
                ev: 'casa-subs', reason: 'auto-embedded', id: preferred.id, label: preferred.label, late: false,
            });
            return;
        }

        // Casa: preferiamo gli EXTRA (OpenSubtitles = file SRT separato) agli
        // EMBEDDED (cue in-band muxate nel transcode HLS). Motivo: gli embedded
        // "si bloccano" durante il film — le cue in-band si esauriscono
        // (CUE_SUPPLY_LOW nel log di debug), mentre gli extra no. Upstream
        // preferiva gli embedded: qui l'ordine e' INVERTITO.
        // Gli extra caricano async dall'addon OpenSubtitles: finche' non
        // arrivano usiamo l'embedded come fallback SENZA bloccare, cosi' quando
        // l'extra per la lingua compare ci switchiamo sopra. Una scelta embedded
        // SALVATA esplicitamente dall'utente (savedTrack.embedded===true) va
        // invece rispettata e blocca.
        if (extraTrack?.id) {
            if (video.state.selectedExtraSubtitlesTrackId !== extraTrack.id ||
                video.state.selectedSubtitlesTrackId !== null) {
                video.setExtraSubtitlesTrack(extraTrack.id);
            }

            autoTrackId.current = savedTrackId ? null : extraTrack.id;
            defaultTrackSelected.current = true;
            return;
        }

        if (embeddedTrack?.id) {
            if (video.state.selectedSubtitlesTrackId !== embeddedTrack.id ||
                video.state.selectedExtraSubtitlesTrackId !== null) {
                video.setSubtitlesTrack(embeddedTrack.id);
            }

            if (savedTrack?.embedded === true || embeddedTrack === savedCasaTwin) {
                defaultTrackSelected.current = true;
            }
            return;
        }
    }, [
        player.streamState,
        settings.subtitlesLanguage,
        video.state.extraSubtitlesTracks,
        video.state.selectedExtraSubtitlesTrackId,
        video.state.selectedSubtitlesTrackId,
        subtitlesTracks,
        unplayableEmbeddedIds,
        probeSubs,
    ]);

    // Casa: OpenSubtitles a volte arriva PRIMA delle tracce del file (riaperture: elenco
    // gia' in memoria) e chiude la scelta. Quando le tracce compaiono si passa a quella
    // del file, SOLO se a schermo c'e' ancora la traccia messa da noi: spenti o scelti a
    // mano non si toccano.
    useEffect(() => {
        const current = video.state.selectedExtraSubtitlesTrackId;
        if (!probeSubs || current === null || current !== autoTrackId.current) {
            return;
        }
        const track = pickEmbeddedTrack(subtitlesTracks, player.streamState?.subtitleTrack?.lang ?? settings.subtitlesLanguage,
            languages.toCode, probeSubs, video.state.subtitlesTracks.length);
        if (!track) {
            return;
        }
        autoTrackId.current = track.id;
        video.setSubtitlesTrack(track.id);
        casaBeacon('/debug/player-event', {
            ev: 'casa-subs', reason: 'auto-embedded', id: track.id, label: track.label, late: true,
        });
    }, [
        player.streamState,
        probeSubs,
        settings.subtitlesLanguage,
        subtitlesTracks,
        video,
        video.state.selectedExtraSubtitlesTrackId,
        video.state.subtitlesTracks,
    ]);

    // Casa: una embedded che non sappiamo mostrare GIA' selezionata (preferenza
    // salvata, o scelta prima che arrivasse il probe con i codec) si sgancia e si
    // riapre la scelta automatica, che ora la ignora: OpenSubtitles nella stessa
    // lingua se c'e', altrimenti niente. Meglio niente dei quadratini.
    useEffect(() => {
        const selected = video.state.selectedSubtitlesTrackId;
        if (!selected || !unplayableEmbeddedIds || !unplayableEmbeddedIds.has(selected)) {
            return;
        }
        casaBeacon('/debug/player-event', { ev: 'casa-subs', reason: 'unplayable-deselected', id: selected });
        video.setSubtitlesTrack(null);
        defaultTrackSelected.current = false;
    }, [video, video.state.selectedSubtitlesTrackId, unplayableEmbeddedIds]);

    // Casa: UPGRADE embedded -> Casa, indipendente dal latch.
    //
    // ⚠️ SERVE ANCHE CON L'ALIAS SOPRA, per una CORSA. L'alias risolve solo se le
    // tracce Casa esistono NEL MOMENTO in cui l'auto-select gira. Ma le nostre
    // arrivano async (probe /hlsv2 -> add), mentre le EMBEDDED_<n> compaiono man
    // mano che hls.js aggancia le text track. Se le embedded vincono la corsa:
    // l'auto-select prende il ramo embedded, e con una preferenza salvata
    // `embedded:true` CHIUDE il latch -> quando 1s dopo arrivano le tracce Casa
    // l'effetto esce subito e non le seleziona piu' NESSUNO. Stesso identico
    // sintomo del bug che stiamo chiudendo, ma silenzioso e intermittente
    // (dipende da chi arriva prima: su E02 il 2026-07-18 avevamo vinto noi).
    //
    // Non alziamo il latch nel ramo embedded per non riaccendere i sottotitoli
    // che l'utente ha SPENTO col tasto (`toggleSubtitles` non tocca il latch:
    // con l'auto-select ancora armato glieli rimetteremmo addosso). Qui invece
    // agiamo solo se una traccia embedded e' DAVVERO selezionata.
    //
    // Una volta per stream: dopo l'upgrade il ref e' speso, quindi una scelta
    // manuale successiva dell'utente non viene piu' scavalcata.
    // Per stream E traccia: l'upgrade della traccia partita da sola non deve consumare
    // quello di un'altra scelta dopo a mano.
    const upgradedForRef = useRef<{ stream: unknown, id: string } | null>(null);

    useEffect(() => {
        if (video.state.stream === null) {
            return;
        }

        const selectedEmbeddedId = video.state.selectedSubtitlesTrackId;
        if (upgradedForRef.current?.stream === video.state.stream && upgradedForRef.current?.id === selectedEmbeddedId) {
            return;
        }

        if (!selectedEmbeddedId || video.state.selectedExtraSubtitlesTrackId !== null) {
            return;
        }

        const embeddedTrack = findTrackById(video.state.subtitlesTracks, selectedEmbeddedId);
        const casaTrack = resolveSavedExtraTrack(
            selectedEmbeddedId,
            video.state.extraSubtitlesTracks,
            embeddedTrack?.lang,
            languages.toCode,
        );
        if (!casaTrack?.id) {
            return;
        }

        upgradedForRef.current = { stream: video.state.stream, id: selectedEmbeddedId };
        // ⚠️ NON `selectExtraTrack`: quello e' il path delle scelte UTENTE e
        // scriverebbe la preferenza di lingua del titolo (valida anche per le
        // stagioni future). Questo e' un upgrade INTERNO — stesso identico
        // sottotitolo, solo consegnato meglio — e deve restare invisibile: allo
        // schermo, al menu e alla memoria delle preferenze. Da qui si chiude il
        // latch e si registra la traccia per la sessione, niente di piu'.
        //
        // NB: non sopravvive all'episodio successivo, per design del core:
        // `adjusted_state` fa `subtitle_track.filter(|t| t.embedded)`, quindi
        // una traccia esterna viene scartata insieme alla sua lingua. L'episodio
        // N+1 riparte da una preferenza embedded ereditata (e questo effetto
        // rifa' l'upgrade) o da nessuna (e l'auto-select sceglie per lingua fra
        // gli esterni). E' anche il motivo per cui si finiva sempre sull'in-band:
        // l'embedded si tramanda, la nostra no.
        defaultTrackSelected.current = true;
        video.setExtraSubtitlesTrack(casaTrack.id);
        // Il delay messo sul nativo segue: selezionare un extra lo azzera
        // (withHTMLSubtitles), e l'upgrade deve restare invisibile.
        if (video.state.subtitlesDelay) {
            video.setSubtitlesDelay(video.state.subtitlesDelay);
        }
        // Messa da noi e mai toccata: non si salva come scelta, alla riapertura si
        // risceglie (il file puo' essere un altro, con le tracce in altro ordine).
        if (autoTrackId.current !== selectedEmbeddedId) {
            rememberTrack(casaTrack, false);
        }
    }, [
        rememberTrack,
        video,
        video.state.subtitlesDelay,
        video.state.extraSubtitlesTracks,
        video.state.selectedExtraSubtitlesTrackId,
        video.state.selectedSubtitlesTrackId,
        video.state.stream,
        video.state.subtitlesTracks,
    ]);

    useEffect(() => {
        if (video.state.stream === null) {
            return;
        }

        const delay = player.streamState?.subtitleDelay;
        if (typeof delay === 'number') {
            video.setSubtitlesDelay(delay);
        }

        const size = player.streamState?.subtitleSize;
        if (typeof size === 'number') {
            video.setSubtitlesSize(size);
        }

        const offset = player.streamState?.subtitleOffset;
        if (typeof offset === 'number') {
            video.setSubtitlesOffset(offset);
        }
    }, [player.streamState, video.state.stream]);

    useEffect(() => {
        defaultTrackSelected.current = false;
        if (offForVideo.current === null || offForVideo.current !== currentVideoId) {
            lastSelectedTrack.current = null; // spenti e ricaricati: il tasto deve ancora sapere cosa riaccendere
        }
        autoTrackId.current = null;
    }, [video.state.stream]);

    useEffect(() => {
        if (!hasTracks) {
            closeSubtitlesMenu();
        }
    }, [closeSubtitlesMenu, hasTracks]);

    useEffect(() => {
        // Casa: i toast "Sottotitoli caricati" (embedded + esterni) sono RIMOSSI.
        //
        // Erano rumore, non informazione: comparivano quando i sottotitoli non
        // c'erano e restavano zitti quando c'erano, quindi in casa venivano
        // ignorati a prescindere. Un avviso di cui non ti puoi fidare in nessuna
        // delle due direzioni non vale l'interruzione sullo schermo.
        //
        // ⚠️ Ci sono anche due motivi NOSTRI, oltre al rumore. Un sottotitolo
        // arriva in due consegne (in-band `EMBEDDED_<n>` e la `CASA_EMB_<n>`
        // estratta in VTT completo): il toast annunciava la seconda a meta'
        // episodio, cioe' esattamente lo switch che il design vuole invisibile
        // (vedi `casaEmbeddedSubs.js`). E con l'estrazione a finestra il
        // completamento subentra una seconda volta: senza toast non si vede.
        //
        // L'handler `extraSubtitlesTrackAdded` RESTA: non mostrava niente, ma
        // auto-seleziona i sottotitoli aperti da file locale.
        const onExtraSubtitlesTrackAdded = (track: SubtitleTrack) => {
            if (track.local) {
                videoRef.current.setExtraSubtitlesTrack(track.id);
            }
        };

        video.events.on('extraSubtitlesTrackAdded', onExtraSubtitlesTrackAdded);
        video.events.on('implementationChanged', applySubtitleStyle);

        return () => {
            video.events.off('extraSubtitlesTrackAdded', onExtraSubtitlesTrackAdded);
            video.events.off('implementationChanged', applySubtitleStyle);
        };
    }, [applySubtitleStyle, video.events]);

    onShortcut('subtitlesDelay', (combo) => {
        combo === 1 ? increaseDelay() : decreaseDelay();
    }, [increaseDelay, decreaseDelay], !menusOpen);

    onShortcut('subtitlesSize', (combo) => {
        combo === 1 ? updateSize(1) : updateSize(-1);
    }, [updateSize], !menusOpen);

    onShortcut('toggleSubtitles', () => {
        const subtitlesEnabled = video.state.selectedSubtitlesTrackId !== null ||
            video.state.selectedExtraSubtitlesTrackId !== null;

        if (subtitlesEnabled) {
            if (video.state.selectedSubtitlesTrackId) {
                lastSelectedTrack.current = {
                    id: video.state.selectedSubtitlesTrackId,
                    embedded: true,
                };
            } else if (video.state.selectedExtraSubtitlesTrackId) {
                lastSelectedTrack.current = {
                    id: video.state.selectedExtraSubtitlesTrackId,
                    embedded: false,
                };
            }

            offForVideo.current = currentVideoId;
            video.setSubtitlesTrack(null);
            video.setExtraSubtitlesTrack(null);
            return;
        }

        offForVideo.current = null;
        const savedTrack = player.streamState?.subtitleTrack ?? lastSelectedTrack.current;
        if (savedTrack?.id) {
            // CASA_EMB_<n> non ancora ricreata: la sua EMBEDDED_<n>, che la fa ricreare.
            const twin = findTrackById(video.state.extraSubtitlesTracks, savedTrack.id) ? null : embeddedIdForCasa(savedTrack.id);
            const embeddedId = savedTrack.embedded ? savedTrack.id : twin;
            embeddedId ?
                video.setSubtitlesTrack(embeddedId)
                :
                video.setExtraSubtitlesTrack(savedTrack.id);
        }
    }, [
        currentVideoId,
        player.streamState,
        video.state.extraSubtitlesTracks,
        video.state.selectedExtraSubtitlesTrackId,
        video.state.selectedSubtitlesTrackId,
    ], !menusOpen);

    onShortcut('subtitlesMenu', () => {
        closeMenus();
        // TV fork: apri SEMPRE il menu, anche senza tracks (il SubtitlesMenu
        // mostra "PLAYER_SUBTITLES_DISABLED"). Aprire condizionalmente
        // lasciava l'utente senza feedback: su TV premere il tasto e non
        // vedere nulla dava l'impressione che fosse rotto.
        toggleSubtitlesMenu();
    }, [closeMenus, toggleSubtitlesMenu]);

    // Varianti gia' provate in QUESTA riproduzione (13/10/2026: 97 OpenSubtitles
    // inglesi tutte uguali nel menu, non si capiva quali fossero gia' state
    // guardate). Si registra cio' che il menu MOSTRA come scelto (CASA_EMB =
    // la riga embedded), per stream: cambio episodio/torrent = lista nuova.
    const shownEmbeddedId = displayedEmbeddedSelection(
        video.state.selectedSubtitlesTrackId,
        video.state.selectedExtraSubtitlesTrackId,
    );
    const shownExtraId = displayedExtraSelection(video.state.selectedExtraSubtitlesTrackId);
    // Chiave della riproduzione: url, o infoHash+fileIdx per i torrent senza url
    // (gli id EMBEDDED_<n> si ripetono fra episodi: senza, spunte false).
    const stream = video.state.stream as { url?: string, infoHash?: string, fileIdx?: number } | null;
    const streamKey = stream ? stream.url ?? `${stream.infoHash}/${stream.fileIdx}` : null;
    const [tried, setTried] = useState<{ key: string | null, ids: string[] }>({ key: null, ids: [] });
    useEffect(() => {
        if (streamKey === null) return; // unload transitorio (ricarica): la lista resta
        setTried((prev) => {
            const base = prev.key === streamKey ? prev.ids : [];
            const add = [shownEmbeddedId, shownExtraId].filter((id): id is string => typeof id === 'string' && !base.includes(id));
            return prev.key === streamKey && add.length === 0 ? prev : { key: streamKey, ids: base.concat(add) };
        });
    }, [streamKey, shownEmbeddedId, shownExtraId]);
    const triedSubtitlesTrackIds = tried.key === streamKey || streamKey === null ? tried.ids : [];

    const menuProps = useMemo(() => ({
        subtitlesLanguage: settings.subtitlesLanguage,
        interfaceLanguage: settings.interfaceLanguage,
        subtitlesTracks,
        // Casa: per l'utente esiste UN sottotitolo per lingua. Le `CASA_EMB_*`
        // sono il backing della voce embedded omonima, non una scelta a se':
        // fuori dal menu (niente "Italiano" x2), e quando siamo su una di esse
        // il pallino resta sulla riga embedded — altrimenti a meta' episodio la
        // selezione salterebbe da sola a un'altra voce, sotto gli occhi.
        selectedSubtitlesTrackId: displayedEmbeddedSelection(
            video.state.selectedSubtitlesTrackId,
            video.state.selectedExtraSubtitlesTrackId,
        ),
        subtitlesOffset: video.state.subtitlesOffset,
        subtitlesSize: video.state.subtitlesSize,
        extraSubtitlesTracks: hideCasaTracks(video.state.extraSubtitlesTracks),
        selectedExtraSubtitlesTrackId: displayedExtraSelection(
            video.state.selectedExtraSubtitlesTrackId,
        ),
        extraSubtitlesOffset: video.state.extraSubtitlesOffset,
        extraSubtitlesDelay: activeDelay, // nome storico: e' il delay della traccia visibile
        triedSubtitlesTrackIds,
        extraSubtitlesSize: video.state.extraSubtitlesSize,
        onSubtitlesTrackSelected: selectEmbeddedTrack,
        onExtraSubtitlesTrackSelected: selectExtraTrack,
        onSubtitlesOffsetChanged: changeOffset,
        onSubtitlesSizeChanged: changeSize,
        onExtraSubtitlesOffsetChanged: changeOffset,
        onExtraSubtitlesDelayChanged: changeDelay,
        onExtraSubtitlesSizeChanged: changeSize,
    }), [
        changeDelay,
        changeOffset,
        changeSize,
        selectEmbeddedTrack,
        selectExtraTrack,
        settings.interfaceLanguage,
        settings.subtitlesLanguage,
        activeDelay,
        triedSubtitlesTrackIds,
        video.state.extraSubtitlesOffset,
        video.state.extraSubtitlesSize,
        video.state.extraSubtitlesTracks,
        video.state.selectedExtraSubtitlesTrackId,
        video.state.selectedSubtitlesTrackId,
        video.state.subtitlesOffset,
        video.state.subtitlesSize,
        subtitlesTracks,
    ]);

    return {
        streamSubtitles,
        allSubtitleTracks: allTracks,
        extraSubtitleTracks: video.state.extraSubtitlesTracks,
        selectedExtraSubtitleTrackId: video.state.selectedExtraSubtitlesTrackId,
        subtitlesMenuProps: menuProps,
    };
};

export default useSubtitles;
