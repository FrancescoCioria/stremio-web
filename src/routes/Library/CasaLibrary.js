// Copyright (C) 2017-2026 Smart code 203358507
//
// Casa: la pagina Library come la pagina Giochi del launcher (Francesco
// 30/11/2026): in cima la riga orizzontale "Watchlist", sotto TUTTA la
// library in griglia. Niente barra di filtri: ordine e tipo stanno nel menu
// della card (tasto Menu del telecomando / tasto destro), come "Ordina per"
// dei Giochi; la scelta attiva e' scritta nel titolo della griglia, cosi' un
// titolo che "manca" ha un perche' in vista.
//
// Nav da telecomando: un solo gestore per riga e griglia.
// - riga: ←/→ fra le card col MURO ai bordi (casaRailNav), ← dalla prima va
//   alla sidebar, ↓ entra nella griglia sulla colonna piu' vicina;
// - griglia: per geometria (CSS grid a colonne fisse, nessuna ipotesi sul
//   numero), ↑ dalla prima fila torna sulla riga (all'ultima card toccata).
// - frecce SEMPRE consumate, anche senza bersaglio: se no lo spatial
//   -navigation polyfill porta il focus fuori e la pagina scrolla da sola.

const React = require('react');
const PropTypes = require('prop-types');
const classnames = require('classnames');
const { useNavigate } = require('react-router');
const { default: toPath } = require('stremio-router/toPath');
const useTranslate = require('stremio/common/useTranslate');
const { revealCardInRail } = require('stremio/common/casaRailNav');
const { availableSorts, resolveSort, isCoreSort, applySort, sortLabelKey, SORT_PREF_KEY } = require('stremio/common/casaLibrarySort');
const useCasaWatchlistAll = require('./useCasaWatchlistAll');
const styles = require('./styles');

// ⚠️ `stremio/components` letto al RENDER, non destrutturato a load time:
// barile in ciclo con le rotte (vedi ContinueWatchingRowItem.js).
const components = require('stremio/components');

const CARD = '[class*="meta-item-container"]';
const RAIL_ROW = '[data-casa-wl-row]';
const RAIL = '[class*="meta-items-container"]';
const GRID = '[data-casa-lib-grid]';

const readPref = () => {
    try {
        return localStorage.getItem(SORT_PREF_KEY);
    } catch (_e) {
        return null;
    }
};
const writePref = (value) => {
    try {
        localStorage.setItem(SORT_PREF_KEY, value);
    } catch (_e) { /* storage bloccato: vale per questa sessione */ }
};

const centerX = (el) => {
    const r = el.getBoundingClientRect();
    return r.left + r.width / 2;
};
const centerY = (el) => {
    const r = el.getBoundingClientRect();
    return r.top + r.height / 2;
};
const nearestByX = (cards, x) => cards.reduce((best, c) => (
    !best || Math.abs(centerX(c) - x) < Math.abs(centerX(best) - x) ? c : best
), null);

// La sidebar della PAGINA in cui sta la card: `document.querySelector`
// prenderebbe quella della home, che resta montata sotto (display:none) e
// non accetta il focus.
const focusSidebar = (from) => {
    let el = from;
    while (el && !el.querySelector('[class*="vertical-nav-bar-container"]')) el = el.parentElement;
    const navBar = el && el.querySelector('[class*="vertical-nav-bar-container"]');
    const tab = navBar?.querySelector('[class*="nav-tab-button-container"].selected')
        || navBar?.querySelector('[class*="nav-tab-button-container"]');
    if (tab) tab.focus({ preventScroll: true });
};

const CasaLibrary = ({ library, loadNextPage, notifications }) => {
    const t = useTranslate();
    const navigate = useNavigate();
    const { items: watchlist, added } = useCasaWatchlistAll();
    const scrollRef = React.useRef(null);
    const lastRailCard = React.useRef(null);
    const focusGridStart = React.useRef(false);

    // --- ordine ---------------------------------------------------------
    const coreSorts = React.useMemo(() => library.selectable.sorts.map((s) => s.sort), [library.selectable.sorts]);
    const [pref, setPref] = React.useState(readPref);
    const sort = resolveSort(pref, coreSorts);
    // Ordine del core scelto => l'URL deve dirlo (e' il core a ordinare).
    React.useEffect(() => {
        if (library.selected === null || !isCoreSort(sort)) return;
        const sel = library.selectable.sorts.find((s) => s.sort === sort);
        if (sel && !sel.selected) navigate(toPath(sel.deepLinks.library), { replace: true });
    }, [sort, library.selected, library.selectable.sorts]);
    // Tutte le pagine: l'ordine "aggiunti di recente" lo fa la tile e su una
    // lista a meta' sarebbe sbagliato; e la griglia non ha "carica altri".
    React.useEffect(() => {
        if (library.selectable.nextPage) loadNextPage();
    }, [library.selectable.nextPage]);
    const items = React.useMemo(() => applySort(library.catalog, sort, added), [library.catalog, sort, added]);

    const sortLabel = React.useCallback((s) => {
        const key = sortLabelKey(s);
        const v = t.string(key);
        return v !== key ? v : t.stringWithPrefix(s.toUpperCase(), 'SORT_');
    }, [t.string, t.stringWithPrefix]);
    const typeLabel = React.useCallback((type) => t.stringWithPrefix(type, 'TYPE_').toLowerCase(), [t.stringWithPrefix]);
    const selectedType = library.selectable.types.find((x) => x.selected && x.type !== null) || null;

    // Due voci nel menu della card, ognuna apre la sua lista (sottomenu di
    // MetaItem): tutte in fila erano 12 voci, troppe per la scatola della card.
    const menuOptions = React.useMemo(() => {
        const sorts = availableSorts(coreSorts)
            .filter((s) => s !== sort)
            .map((s) => ({
                value: 'casa-sort-' + s,
                label: sortLabel(s),
                onSelect: () => {
                    focusGridStart.current = true;
                    writePref(s);
                    setPref(s);
                },
            }));
        const types = library.selectable.types
            .filter((x) => !x.selected && !(x.type === null && selectedType === null))
            .map((x) => ({
                value: 'casa-type-' + (x.type === null ? 'all' : x.type),
                label: x.type === null ? t.string('CASA_ALL_TYPES') : t.string('CASA_ONLY') + ' ' + typeLabel(x.type),
                onSelect: () => {
                    focusGridStart.current = true;
                    navigate(toPath(x.deepLinks.library), { replace: true });
                },
            }));
        return [
            sorts.length > 0 ? { value: 'casa-sort', label: t.string('CASA_SORT_BY') + '…', children: sorts } : null,
            types.length > 0 ? { value: 'casa-type', label: t.string('CASA_SHOW') + '…', children: types } : null,
        ].filter(Boolean);
    }, [coreSorts, sort, library.selectable.types, selectedType, sortLabel, typeLabel, t.string]);

    const wlTitle = t.string('CASA_WATCHLIST') + ' · ' + (watchlist ? watchlist.length : 0);
    const libTitle = [
        t.string('CASA_LIBRARY'),
        String(items.length),
        sortLabel(sort),
        selectedType ? t.string('CASA_ONLY') + ' ' + typeLabel(selectedType.type) : null,
    ].filter(Boolean).join(' · ');
    const wlCatalog = React.useMemo(() => ({
        id: 'casa-watchlist',
        content: { type: 'Ready', content: watchlist || [] },
    }), [watchlist]);

    // --- focus ----------------------------------------------------------
    const gridCards = () => [...(scrollRef.current?.querySelectorAll(`${GRID} ${CARD}`) || [])];
    const railCards = () => [...(scrollRef.current?.querySelectorAll(`${RAIL_ROW} ${CARD}`) || [])];
    const landOnGrid = (card) => {
        card.focus({ preventScroll: true });
        card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };
    const landOnRail = (card) => {
        lastRailCard.current = card;
        card.focus({ preventScroll: true });
        scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        revealCardInRail(card.parentElement, card, 0);
    };

    // Dopo un riordino (o un cambio di tipo) si riparte dalla prima card della
    // griglia: con `key=index` la card a fuoco mostrerebbe un altro titolo.
    React.useEffect(() => {
        if (!focusGridStart.current) return;
        const first = gridCards()[0];
        if (!first) return;
        focusGridStart.current = false;
        first.focus({ preventScroll: true });
        scrollRef.current?.querySelector('[data-casa-lib-header]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, [items]);

    // Focus d'ingresso: prima card della Watchlist, se no della griglia. Si
    // aspetta la Watchlist fino a 500 ms (arriva dal backend, la library dal
    // core); dopo si entra dove c'e' qualcosa.
    const initialDone = React.useRef(false);
    React.useEffect(() => {
        if (initialDone.current) return undefined;
        if (watchlist === null && items.length === 0) return undefined;
        const tid = setTimeout(() => {
            if (initialDone.current) return;
            const root = scrollRef.current;
            if (!root) return;
            const ae = document.activeElement;
            if (ae && ae !== document.body && root.contains(ae) && ae.closest(CARD)) {
                initialDone.current = true;
                return;
            }
            const first = railCards()[0] || gridCards()[0];
            if (!first) return;
            initialDone.current = true;
            first.focus({ preventScroll: true });
        }, watchlist === null ? 500 : 0);
        return () => clearTimeout(tid);
    }, [watchlist, items.length]);

    // Focus che cade sul <body> (card tolta: "Rimuovi", "Togli da Watchlist",
    // "Segna come visto" sull'ultima della riga; il menu smonta col focus
    // dentro) = telecomando morto: nessun gestore riceve piu' le frecce. Si
    // ricorda l'ultima card a fuoco (zona + posizione) e si riatterra li'
    // vicino; zona vuota => l'altra. MetaItem cerca la vicina solo dentro le
    // righe della home, qui non la trova.
    const lastFocus = React.useRef(null);
    React.useEffect(() => {
        const root = scrollRef.current;
        if (!root) return undefined;
        let tid = null;
        const onFocusIn = (e) => {
            const card = e.target.closest && e.target.closest(CARD);
            if (!card) return;
            const rail = !!card.closest(RAIL_ROW);
            const list = rail ? railCards() : gridCards();
            lastFocus.current = { rail, index: list.indexOf(card) };
        };
        // ⚠️ Un elemento a fuoco RIMOSSO dal DOM non da' `focusout` (Chrome e
        // Firefox): il caso vero (card o voce di menu smontate) lo vede solo
        // il MutationObserver. `focusout` copre il resto.
        const check = () => {
            clearTimeout(tid);
            tid = setTimeout(() => {
                const ae = document.activeElement;
                if (ae && ae !== document.body && document.contains(ae)) return;
                if (document.visibilityState === 'hidden' || !root.isConnected || root.offsetParent === null) return;
                // Mai prima che una card abbia avuto il focus: l'ingresso lo
                // decide l'effetto qui sopra (Watchlist prima della griglia).
                const last = lastFocus.current;
                if (!last) return;
                const same = last.rail ? railCards() : gridCards();
                const other = last.rail ? gridCards() : railCards();
                const target = same[Math.min(Math.max(last.index, 0), same.length - 1)] || other[0];
                if (!target) return;
                target.focus({ preventScroll: true });
                target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }, 50);
        };
        const observer = new MutationObserver(check);
        observer.observe(root, { childList: true, subtree: true });
        root.addEventListener('focusin', onFocusIn);
        root.addEventListener('focusout', check);
        return () => {
            clearTimeout(tid);
            observer.disconnect();
            root.removeEventListener('focusin', onFocusIn);
            root.removeEventListener('focusout', check);
        };
    }, []);

    const onKeyDown = React.useCallback((e) => {
        const key = e.key;
        if (key !== 'ArrowUp' && key !== 'ArrowDown' && key !== 'ArrowLeft' && key !== 'ArrowRight') return;
        const card = e.target.closest(CARD);
        if (!card || !scrollRef.current?.contains(card)) return;
        e.preventDefault();
        e.stopPropagation();

        if (card.closest(RAIL_ROW)) {
            if (key === 'ArrowLeft' || key === 'ArrowRight') {
                const cards = railCards();
                const next = cards[cards.indexOf(card) + (key === 'ArrowRight' ? 1 : -1)];
                if (next) {
                    lastRailCard.current = next;
                    next.focus({ preventScroll: true });
                    revealCardInRail(next.closest(RAIL), next, key === 'ArrowRight' ? 1 : -1);
                } else if (key === 'ArrowLeft') {
                    focusSidebar(card);
                }
                return;
            }
            if (key === 'ArrowDown') {
                const grid = gridCards();
                if (grid.length === 0) return;
                const firstRowY = centerY(grid[0]);
                const firstRow = grid.filter((c) => Math.abs(centerY(c) - firstRowY) < 2);
                lastRailCard.current = card;
                landOnGrid(nearestByX(firstRow, centerX(card)));
            }
            return;
        }

        // Griglia.
        const cards = gridCards();
        const ar = card.getBoundingClientRect();
        const acx = ar.left + ar.width / 2;
        const acy = ar.top + ar.height / 2;
        let next = null;
        if (key === 'ArrowLeft' || key === 'ArrowRight') {
            const sign = key === 'ArrowRight' ? 1 : -1;
            next = cards
                .filter((c) => c !== card && Math.abs(centerY(c) - acy) < ar.height / 2 && sign * (centerX(c) - acx) > 0)
                .sort((a, b) => sign * (centerX(a) - centerX(b)))[0];
            if (!next && key === 'ArrowLeft') focusSidebar(card);
        } else {
            const sign = key === 'ArrowDown' ? 1 : -1;
            const below = cards.filter((c) => c !== card && sign * (centerY(c) - acy) > ar.height / 2);
            if (below.length > 0) {
                const rowY = below.reduce((y, c) => (sign * (centerY(c) - y) < 0 ? centerY(c) : y), centerY(below[0]));
                next = nearestByX(below.filter((c) => Math.abs(centerY(c) - rowY) < 2), acx);
            } else if (key === 'ArrowUp') {
                const rail = railCards();
                if (rail.length > 0) {
                    const remembered = lastRailCard.current && rail.includes(lastRailCard.current) ? lastRailCard.current : null;
                    landOnRail(remembered || nearestByX(rail, acx));
                }
                return;
            }
        }
        if (next) {
            next.focus({ preventScroll: true });
            next.scrollIntoView({ behavior: e.repeat ? 'auto' : 'smooth', block: 'nearest', inline: 'nearest' });
        }
    }, []);

    const { MetaRow, LibItem, Image } = components;
    return (
        <div ref={scrollRef} className={classnames(styles['casa-library-scroll'], 'animation-fade-in')} onKeyDown={onKeyDown}>
            {
                watchlist && watchlist.length > 0 ?
                    <div data-casa-wl-row={''} className={styles['casa-wl-row']}>
                        <MetaRow
                            title={wlTitle}
                            catalog={wlCatalog}
                            itemComponent={components.MetaItem}
                            notifications={notifications}
                        />
                    </div>
                    :
                    null
            }
            <div data-casa-lib-header={''} className={styles['casa-lib-header']}>{libTitle}</div>
            {
                library.selected !== null && items.length === 0 ?
                    <div className={styles['message-container']}>
                        <Image className={styles['image']} src={require('/assets/images/empty.png')} alt={' '} />
                        <div className={styles['message-label']}>{t.string('LIBRARY_EMPTY')}</div>
                    </div>
                    :
                    <div data-casa-lib-grid={''} className={styles['casa-lib-grid']}>
                        {items.map((libItem, index) => (
                            // key = id, non indice: col menu aperto un riordino
                            // (core, data di aggiunta) non deve spostare "Rimuovi"
                            // su un altro titolo.
                            <LibItem {...libItem} notifications={notifications} removable={true} casaExtraOptions={menuOptions} key={libItem._id || index} />
                        ))}
                    </div>
            }
        </div>
    );
};

CasaLibrary.propTypes = {
    library: PropTypes.object.isRequired,
    loadNextPage: PropTypes.func.isRequired,
    notifications: PropTypes.object,
};

module.exports = CasaLibrary;
