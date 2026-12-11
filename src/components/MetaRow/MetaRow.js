// Copyright (C) 2017-2023 Smart code 203358507

const React = require('react');
const ReactIs = require('react-is');
const PropTypes = require('prop-types');
const classnames = require('classnames');
const useTranslate = require('stremio/common/useTranslate');
const MetaRowPlaceholder = require('./MetaRowPlaceholder');
const { casaBackendUrl, casaBeacon } = require('stremio/common/casaBackend');
const { freshnessOrder, posterlessCandidates, dropNoise } = require('stremio/common/casaSearchOrder');
const styles = require('./styles');

// TV: mostriamo molte piu' card upfront rispetto al web classico
// (CATALOG_PREVIEW_SIZE = 10). Scrolliamo orizzontalmente.
// Fino a 100 dal 2026-09-27 (era 25): "Ultime uscite - Film" ha ~100 titoli e
// la home e' l'unico posto dove li si vede (niente "See all" su TV).
// ⚠️ Tutte montate subito, SCELTA dell'utente: la v4.138 le montava a blocchi
// di 25 (IntersectionObserver) — la lista arriva comunque intera in una
// risposta, il blocco risparmiava solo poster e richieste delle card mai
// raggiunte. Scartato per semplicita'; costo misurato nel commit v4.139.
const TV_PREVIEW_SIZE = 100;

// `freshnessQuery` (solo la Ricerca): riordino "piu' recente fra titoli con
// voti IMDb simili" sopra l'ordine di Cinemeta, vedi casaSearchOrder.js.
const MetaRow = ({ className, title, catalog, message, itemComponent, notifications, freshnessQuery, rowId, onExtraItems }) => {
    const t = useTranslate();
    // Ref: chi ascolta non deve far ripartire la fetch degli extra.
    const onExtraItemsRef = React.useRef(onExtraItems);
    onExtraItemsRef.current = onExtraItems;

    const catalogTitle = React.useMemo(() => {
        return title ?? t.catalogTitle(catalog);
    }, [title, catalog, t.catalogTitle]);

    // stremio-core tronca i catalog Board a ~10 items per riga. Per il
    // nostro uso TV fetchamo extra direttamente dall'endpoint dell'addon
    // (es. cinemeta) e li aggiungiamo in coda. Costruiamo deepLinks a
    // mano perche' i raw meta non ce li hanno.
    const [extraItems, setExtraItems] = React.useState([]);
    React.useEffect(() => {
        setExtraItems([]);
        const base = catalog?.content?.content;
        if (!Array.isArray(base) || base.length === 0 || base.length >= TV_PREVIEW_SIZE) return;
        // transportUrl non e' esposto sul catalog direttamente; lo estraiamo
        // dal deepLinks.discover che ha il formato:
        //   #/discover/<url-encoded-manifest-url>/<type>/<catalogId>?...
        const discoverLink = catalog?.deepLinks?.discover;
        if (typeof discoverLink !== 'string') return;
        const match = discoverLink.match(/^#\/discover\/([^/]+)\/([^/]+)\/([^?]+)/);
        if (!match) return;
        const manifestUrl = decodeURIComponent(match[1]);
        const type = decodeURIComponent(match[2]);
        const id = decodeURIComponent(match[3]);
        // Extra del catalogo (es. `search=Spider-Man` nella ricerca) nel path,
        // formato addon `/<id>/<k>=<v>&....json`. Senza, la riga di ricerca si
        // allungava col catalogo Popular intero (titoli a caso dopo i veri).
        const extraArgs = [...new URLSearchParams(discoverLink.split('?')[1] || '')]
            .filter(([name]) => name !== 'skip')
            .map(([name, value]) => encodeURIComponent(name) + '=' + encodeURIComponent(value))
            .join('&');
        const url = manifestUrl.replace(/manifest\.json$/, '') +
            'catalog/' + encodeURIComponent(type) + '/' + encodeURIComponent(id) +
            (extraArgs ? '/' + extraArgs : '') + '.json';
        let cancelled = false;
        fetch(url)
            .then((r) => r.ok ? r.json() : null)
            .then((data) => {
                if (cancelled || !data || !Array.isArray(data.metas)) return;
                const seen = new Set(base.map((i) => i.id));
                const extra = data.metas
                    .filter((m) => m && m.id && !seen.has(m.id))
                    .slice(0, TV_PREVIEW_SIZE - base.length)
                    .map((m) => ({
                        ...m,
                        posterShape: m.posterShape || 'poster',
                        deepLinks: {
                            metaDetailsVideos: '#/metadetails/' +
                                encodeURIComponent(m.type || type) + '/' +
                                encodeURIComponent(m.id),
                        },
                    }));
                setExtraItems(extra);
                // Home: le card oltre le ~10 del core le conosce solo questa
                // riga; il Board le manda al prefetch dell'hero.
                if (typeof onExtraItemsRef.current === 'function') onExtraItemsRef.current(extra);
            })
            .catch(() => {});
        return () => { cancelled = true; };
    }, [catalog]);

    const listItems = React.useMemo(() => {
        const base = catalog?.items ?? catalog?.content?.content ?? [];
        return extraItems.length > 0 ? [...base, ...extraItems] : base;
    }, [catalog, extraItems]);

    // Voti dal backend (dataset IMDb locale, una POST per lista). Fallita o
    // non ancora arrivata -> ordine di Cinemeta.
    const voteIds = React.useMemo(() => {
        return typeof freshnessQuery === 'string' ? listItems.map((item) => item.id).filter(Boolean).join(',') : '';
    }, [listItems, freshnessQuery]);
    const [votes, setVotes] = React.useState(null);
    React.useEffect(() => {
        if (voteIds.length === 0) return undefined;
        let cancelled = false;
        fetch(casaBackendUrl('/stremio-addon/imdb-votes'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ids: voteIds.split(',') }),
        })
            .then((r) => r.ok ? r.json() : null)
            .then((data) => {
                if (!cancelled && data && data.votes) setVotes(data.votes);
            })
            .catch(() => {});
        return () => { cancelled = true; };
    }, [voteIds]);
    // Solo ricerca: i titoli a zero voti si mostrano se il poster ESISTE
    // (casaSearchOrder.dropNoise). Si prova a caricarlo (la card lo
    // caricherebbe comunque, resta in cache); timeout = lo si tiene: senza
    // risposta non si nasconde niente.
    const [missingPosters, setMissingPosters] = React.useState(null);
    React.useEffect(() => {
        setMissingPosters(null);
        if (votes === null || typeof freshnessQuery !== 'string') return undefined;
        const candidates = posterlessCandidates(listItems, votes);
        if (candidates.length === 0) return undefined;
        let cancelled = false;
        const missing = new Set();
        const probe = (item) => new Promise((resolve) => {
            const img = new window.Image();
            const timer = setTimeout(() => resolve(), 2500);
            img.onload = () => { clearTimeout(timer); resolve(); };
            img.onerror = () => { clearTimeout(timer); missing.add(item.id); resolve(); };
            img.src = item.poster;
        });
        Promise.all(candidates.map(probe)).then(() => {
            if (!cancelled && missing.size > 0) setMissingPosters(missing);
        });
        return () => { cancelled = true; };
    }, [listItems, votes, freshnessQuery]);
    const items = React.useMemo(() => {
        return votes !== null && typeof freshnessQuery === 'string' ?
            dropNoise(freshnessOrder(listItems, freshnessQuery, votes), votes, missingPosters)
            :
            listItems;
    }, [listItems, votes, freshnessQuery, missingPosters]);

    // Event bus: quando una card della rail prende focus, emettiamo un
    // CustomEvent 'casa-meta-focus' con l'item completo. Board ascolta a
    // livello container per aggiornare l'hero MetaPreview sopra.
    const rowRef = React.useRef(null);
    const itemsRef = React.useRef(items);
    itemsRef.current = items;
    // Card (item + posizione nella riga) da un evento su un suo discendente.
    const itemFromTarget = (target) => {
        const btn = target.closest('a[href]');
        if (!btn || !rowRef.current) return null;
        const href = btn.getAttribute('href') || '';
        // href pattern puo' essere:
        //   #/metadetails/{type}/{id}
        //   #/detail/{type}/{metaId}            (metaDetailsVideos)
        //   #/detail/{type}/{metaId}/{videoId}  (metaDetailsStreams)
        //   #/player/...                         (continue watching)
        const idx = [...rowRef.current.querySelectorAll('a[href]')].indexOf(btn);
        let it = null;
        const m = href.match(/#\/(?:metadetails|detail)\/[^/]+\/([^/?]+)/);
        if (m) {
            const id = decodeURIComponent(m[1]);
            it = itemsRef.current.find((x) => x && (x.id === id || x._id === id));
        }
        // Fallback per CW e altri formati: l'item alla posizione DOM della card.
        if (!it && idx >= 0) it = itemsRef.current[idx];
        return it ? { it, idx } : null;
    };
    const onRowFocus = React.useCallback((e) => {
        const found = itemFromTarget(e.target);
        if (!found) return;
        const it = found.it;
        rowRef.current.dispatchEvent(new CustomEvent('casa-meta-focus', {
            bubbles: true,
            detail: { item: it },
        }));
    }, []);
    // Casa: QUALE riga della home ha fatto aprire un titolo (2026-11-02).
    // Senza, non si sa se una riga serve: le visioni dicono cosa si e'
    // guardato, mai da dove si e' partiti. Si incrocia con `player-state`
    // (stesso log, `videoId`). Click = mouse E Invio del telecomando (un <a>
    // a fuoco riceve click): una strada sola. Non sono aperture: il menu della
    // card (`selectPrevented`, lo mette MetaItem) e la X "Azzera" di Continua a
    // guardare. ⚠️ NON `defaultPrevented`: MetaItem lo mette su OGNI click
    // (naviga lui con navigateWithOrigin), non si loggherebbe niente.
    const onRowClick = React.useCallback((e) => {
        if (!rowId || e.nativeEvent.selectPrevented) return;
        if (e.target.closest('[class*="dismiss-icon-layer"]')) return;
        const found = itemFromTarget(e.target);
        if (!found) return;
        casaBeacon('/debug/player-event', {
            ev: 'casa-board-open',
            row: rowId,
            id: found.it.id ?? found.it._id ?? null,
            type: found.it.type ?? null,
            pos: found.idx,
        });
    }, [rowId]);
    // Riordino (freshness) arrivato col focus gia' sulla riga: la card a fuoco
    // (key = indice) ora mostra un altro titolo -> riallinea l'hero.
    React.useEffect(() => {
        const active = document.activeElement;
        if (rowRef.current && active && rowRef.current.contains(active)) onRowFocus({ target: active });
    }, [items]);

    const href = React.useMemo(() => {
        return catalog?.deepLinks?.discover ?? catalog?.deepLinks?.library;
    }, [catalog]);

    return (
        <div ref={rowRef} onFocusCapture={onRowFocus} onClick={onRowClick} className={classnames(className, styles['meta-row-container'])}>
            <div className={styles['header-container']}>
                {
                    typeof catalogTitle === 'string' && catalogTitle.length > 0 ?
                        <div className={styles['title-container']} title={catalogTitle}>{catalogTitle}</div>
                        :
                        null
                }
                {/* TV: rimosso "See all" — apre una vista Discover che non
                    vogliamo esporre su TV (nav secondaria, troppi click). La
                    rail stessa gia' scrolla orizzontalmente, fino a 100 card. */}
            </div>
            {
                typeof message === 'string' && message.length > 0 ?
                    <div className={styles['message-container']} title={message}>{message}</div>
                    :
                    <div className={styles['meta-items-container']}>
                        {
                            ReactIs.isValidElementType(itemComponent) ?
                                items.slice(0, TV_PREVIEW_SIZE).map((item, index) => {
                                    return React.createElement(itemComponent, {
                                        ...item,
                                        key: index,
                                        className: classnames(styles['meta-item'], styles['poster-shape-poster'], styles[`poster-shape-${item.posterShape}`]),
                                        notifications,
                                    });
                                })
                                :
                                null
                        }
                    </div>
            }
        </div>
    );
};

MetaRow.Placeholder = MetaRowPlaceholder;

MetaRow.propTypes = {
    className: PropTypes.string,
    title: PropTypes.string,
    message: PropTypes.string,
    catalog: PropTypes.shape({
        id: PropTypes.string,
        name: PropTypes.string,
        type: PropTypes.string,
        addon: PropTypes.shape({
            manifest: PropTypes.shape({
                id: PropTypes.string,
                name: PropTypes.string,
            }),
        }),
        content: PropTypes.shape({
            content: PropTypes.oneOfType([
                PropTypes.string,
                PropTypes.arrayOf(PropTypes.shape({
                    posterShape: PropTypes.string,
                })),
            ]),
        }),
        items: PropTypes.arrayOf(PropTypes.shape({
            posterShape: PropTypes.string,
        })),
        deepLinks: PropTypes.shape({
            discover: PropTypes.string,
            library: PropTypes.string,
        }),
    }),
    itemComponent: PropTypes.elementType,
    notifications: PropTypes.object,
    freshnessQuery: PropTypes.string,
    // Casa: id della riga per il log delle aperture (solo la home).
    rowId: PropTypes.string,
    onExtraItems: PropTypes.func,
};

module.exports = MetaRow;
