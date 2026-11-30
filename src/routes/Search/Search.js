// Copyright (C) 2017-2023 Smart code 203358507

const React = require('react');
const { sidebarTab } = require('stremio/common/casaSidebar');
const classnames = require('classnames');
const debounce = require('lodash.debounce');
const useTranslate = require('stremio/common/useTranslate');
const { default: Icon } = require('@stremio/stremio-icons/react');
const { withCoreSuspender, getVisibleChildrenRange } = require('stremio/common');
const { Image, MainNavBars, MetaItem, MetaRow } = require('stremio/components');
const useSearch = require('./useSearch');
const BoardHero = require('../Board/BoardHero');
// TV: riusiamo la SearchBar della vecchia HorizontalNavBar (con history +
// local-search). Ora vive inline in cima a Search (la HBar e' stata rimossa).
const SearchBar = require('stremio/components/NavBar/HorizontalNavBar/SearchBar');
const styles = require('./styles');
const { useSearchParams } = require('react-router-dom');

const THRESHOLD = 100;

const Search = () => {
    const [queryParams] = useSearchParams();
    const t = useTranslate();
    const [search, loadSearchRows] = useSearch(queryParams);
    const query = React.useMemo(() => {
        return search.selected !== null ?
            search.selected.extra.reduceRight((query, [name, value]) => {
                if (name === 'search') {
                    return value;
                }

                return query;
            }, null)
            :
            null;
    }, [search.selected]);
    const scrollContainerRef = React.useRef();
    const searchBarWrapperRef = React.useRef();
    const onVisibleRangeChange = React.useCallback(() => {
        if (search.catalogs.length === 0) {
            return;
        }

        const range = getVisibleChildrenRange(scrollContainerRef.current, THRESHOLD);
        if (range === null) {
            return;
        }

        loadSearchRows(range);
    }, [search.catalogs]);
    const onScroll = React.useCallback(debounce(onVisibleRangeChange, 250), [onVisibleRangeChange]);
    React.useLayoutEffect(() => {
        onVisibleRangeChange();
    }, [search.catalogs, onVisibleRangeChange]);

    // TV: hero con meta-info del focus corrente (stesso pattern Board).
    const [focusedMeta, setFocusedMeta] = React.useState(null);
    React.useEffect(() => {
        const root = scrollContainerRef.current;
        if (!root) return undefined;
        const handler = (e) => { if (e?.detail?.item) setFocusedMeta(e.detail.item); };
        root.addEventListener('casa-meta-focus', handler);
        return () => root.removeEventListener('casa-meta-focus', handler);
    }, [query]);

    // Arrow key nav: row-a-row / tile-a-tile (stesso pattern Board).
    const onSearchKeyDown = React.useCallback((e) => {
        const isVertical = e.key === 'ArrowUp' || e.key === 'ArrowDown';
        const isHorizontal = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
        if (!isVertical && !isHorizontal) return;
        const root = scrollContainerRef.current;
        if (!root) return;
        const currentRow = e.target.closest('[class*="meta-row-container"]');
        if (!currentRow) return;
        if (isVertical) {
            const allRows = [...root.querySelectorAll('[class*="meta-row-container"]')];
            const idx = allRows.indexOf(currentRow);
            const target = e.key === 'ArrowDown' ? allRows[idx + 1] : allRows[idx - 1];
            // ArrowUp dalla PRIMA riga -> input della search bar. Senza, il
            // polyfill sceglieva il focusable piu' vicino = bottone X.
            if (!target && e.key === 'ArrowUp') {
                const input = searchBarWrapperRef.current?.querySelector('input, textarea');
                if (input) {
                    e.preventDefault();
                    e.stopPropagation();
                    input.focus({ preventScroll: true });
                    root.scrollTo({ top: 0 });
                }
                return;
            }
            if (!target) return;
            e.preventDefault();
            e.stopPropagation();
            const firstCard = target.querySelector('[class*="meta-item-container"]') ||
                target.querySelector('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])');
            if (firstCard) firstCard.focus({ preventScroll: true });
            // block:'start' mantiene il titolo della riga visibile in cima.
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            return;
        }
        const currentCard = e.target.closest('[class*="meta-item-container"]');
        if (!currentCard) return;
        const rowItems = [...currentRow.querySelectorAll('[class*="meta-item-container"]')];
        const cardIdx = rowItems.indexOf(currentCard);
        // ArrowLeft sulla PRIMA card → esci alla sidebar (tab selezionata).
        if (e.key === 'ArrowLeft' && cardIdx === 0) {
            const selectedTab = sidebarTab(currentCard);
            if (selectedTab) {
                e.preventDefault();
                e.stopPropagation();
                selectedTab.focus({ preventScroll: true });
                return;
            }
        }
        const targetCard = e.key === 'ArrowRight' ? rowItems[cardIdx + 1] : rowItems[cardIdx - 1];
        if (!targetCard) return;
        e.preventDefault();
        e.stopPropagation();
        targetCard.focus({ preventScroll: true });
        const rowScroll = currentRow.querySelector('[class*="meta-items-container"]');
        if (rowScroll) {
            const cardRect = targetCard.getBoundingClientRect();
            const rowRect = rowScroll.getBoundingClientRect();
            const delta = cardRect.left + cardRect.width / 2 - (rowRect.left + rowRect.width / 2);
            rowScroll.scrollTo({ left: rowScroll.scrollLeft + delta, behavior: 'smooth' });
        }
    }, []);

    // Arrow nav DALLA search bar (input + bottone X/cerca). La SearchBar non
    // partecipa alla nav manuale dei risultati (e' fuori da .search-content):
    // senza questo handler, se il focus finisce sul bottone X resta intrappolato
    // (nessuno sposta il focus -> "game over" col telecomando). Garantiamo
    // sempre un'uscita: ↓ -> primi risultati, ← -> sidebar.
    const onSearchBarKeyDown = React.useCallback((e) => {
        const wrapper = e.currentTarget;
        const input = wrapper.querySelector('input, textarea');
        const menuItems = [...wrapper.querySelectorAll('[class*="menu-container"] [class*="item"]:is(a, [tabindex])')];
        // Dentro il menu storia/suggerimenti: ↑/↓ fra le voci, ↑ dalla prima
        // -> input, muro in fondo e ai lati. Col polyfill ↓ dall'ultima voce
        // finiva sulle card col menu ancora aperto sopra.
        if (e.target.closest('[class*="menu-container"]')) {
            if (!e.key.startsWith('Arrow')) return;
            e.preventDefault();
            e.stopPropagation();
            const idx = menuItems.indexOf(e.target.closest('a, [tabindex]'));
            if (e.key === 'ArrowDown' && menuItems[idx + 1]) menuItems[idx + 1].focus();
            if (e.key === 'ArrowUp') (menuItems[idx - 1] || input)?.focus();
            return;
        }
        const clearBtn = wrapper.querySelector('[class*="submit-button-container"]');
        const onClearBtn = clearBtn && clearBtn.contains(e.target);
        const onInput = input && e.target === input;
        // ArrowRight dall'input (cursore a fine testo) -> bottone X/cerca.
        // Senza, il bottone X non era raggiungibile col telecomando.
        if (e.key === 'ArrowRight') {
            if (onInput && clearBtn) {
                const atEnd = input.selectionStart === null || input.selectionStart >= input.value.length;
                if (atEnd) {
                    e.preventDefault();
                    e.stopPropagation();
                    clearBtn.focus();
                }
            }
            return;
        }
        if (e.key === 'ArrowDown') {
            // Menu storia/suggerimenti aperto -> prima voce del menu, non le
            // card sotto (il menu restava aperto sopra i risultati).
            if (onInput && menuItems.length > 0) {
                e.preventDefault();
                e.stopPropagation();
                menuItems[0].focus();
                return;
            }
            const root = scrollContainerRef.current;
            const firstCard = root && root.querySelector('[class*="meta-item-container"]');
            if (firstCard) {
                e.preventDefault();
                e.stopPropagation();
                firstCard.focus({ preventScroll: true });
                const firstRow = firstCard.closest('[class*="meta-row-container"]');
                if (firstRow) firstRow.scrollIntoView({ block: 'start' });
            }
            return;
        }
        if (e.key === 'ArrowLeft') {
            // Dal bottone X torna PRIMA all'input (altrimenti il focus saltava
            // direttamente alla sidebar scavalcando l'input = non si poteva piu'
            // rientrare a scrivere).
            if (onClearBtn && input) {
                e.preventDefault();
                e.stopPropagation();
                input.focus();
                return;
            }
            // Nell'input ← muove il cursore fra le lettere (Francesco
            // 30/11/2026). Si esce alla sidebar solo col cursore GIA' in testa
            // (niente selezione) e con una pressione nuova: tenendo premuto per
            // tornare all'inizio della parola non si scivola fuori.
            if (onInput && (input.selectionStart !== 0 || input.selectionEnd !== 0)) {
                return;
            }
            // In testa col tasto TENUTO: muro. Senza preventDefault lo
            // spatial-navigation polyfill porta il focus fuori lo stesso.
            if (onInput && e.repeat) {
                e.preventDefault();
                e.stopPropagation();
                return;
            }
            const selectedTab = sidebarTab(e.target);
            if (selectedTab) {
                e.preventDefault();
                e.stopPropagation();
                selectedTab.focus({ preventScroll: true });
            }
        }
    }, []);

    // Default focus sulla prima card risultato dopo 500ms di stabilita'.
    // ⚠️ Le righe arrivano in ordine SPARSO: Cinemeta a volte impiega secondi su
    // una sola delle due ("office": film 3,1 s, serie 0,16 s, misurato 10/10).
    // Serie prima -> la prima card del DOM e' una serie, focus li', riga Serie
    // portata in cima e Film fuori vista; quando i film arrivavano il focus,
    // ormai su una card, non si muoveva piu'. Ora il focus messo DA NOI
    // (`autoFocusedRef`) si riposiziona sulla prima card finche' l'utente non si
    // e' mosso; uno spostato dall'utente resta dov'e'.
    const catalogsStateKey = React.useMemo(() => {
        return (query || '') + ':' + search.catalogs.map((c) => c.content?.type || 'pending').join(',');
    }, [search.catalogs, query]);
    const initialFocusDoneRef = React.useRef(null);
    const autoFocusedRef = React.useRef(null);
    React.useEffect(() => {
        if (initialFocusDoneRef.current === catalogsStateKey) return;
        const tid = setTimeout(() => {
            initialFocusDoneRef.current = catalogsStateKey;
            const root = scrollContainerRef.current;
            if (!root) return;
            const ae = document.activeElement;
            const onCard = ae && ae !== document.body && root.contains(ae) && ae.closest('[class*="meta-item-container"]');
            if (onCard && ae !== autoFocusedRef.current) return;
            const firstCard = root.querySelector('[class*="meta-item-container"]');
            if (firstCard && firstCard !== ae) {
                autoFocusedRef.current = firstCard;
                firstCard.focus({ preventScroll: true });
                // Scrolla la ROW intera (titolo + cards) al top, non la card
                // isolata. Stessa logica di Board.js.
                const firstRow = firstCard.closest('[class*="meta-row-container"]');
                if (firstRow) firstRow.scrollIntoView({ block: 'start' });
            }
        }, 500);
        return () => clearTimeout(tid);
    }, [catalogsStateKey]);

    return (
        <MainNavBars className={styles['search-container']} route={'search'} query={query}>
            <div className={styles['search-vstack']}>
                <div ref={searchBarWrapperRef} className={styles['search-bar-wrapper']} onKeyDown={onSearchBarKeyDown}>
                    <SearchBar className={styles['search-bar']} query={query} active={true} />
                </div>
                {query !== null ? <BoardHero meta={focusedMeta} /> : null}
                <div ref={scrollContainerRef} className={styles['search-content']} onScroll={onScroll} onKeyDown={onSearchKeyDown}>
                    {
                        query === null ?
                            <div className={classnames(styles['search-hints-wrapper'])}>
                                <div className={classnames(styles['search-hints-title-container'], 'animation-fade-in')}>
                                    <div className={styles['search-hints-title']}>{t.string('SEARCH_ANYTHING')}</div>
                                </div>
                                <div className={classnames(styles['search-hints-container'], 'animation-fade-in')}>
                                    <div className={styles['search-hint-container']}>
                                        <Icon className={styles['icon']} name={'trailer'} />
                                        <div className={styles['label']}>{t.string('SEARCH_CATEGORIES')}</div>
                                    </div>
                                    <div className={styles['search-hint-container']}>
                                        <Icon className={styles['icon']} name={'actors'} />
                                        <div className={styles['label']}>{t.string('SEARCH_PERSONS')}</div>
                                    </div>
                                    <div className={styles['search-hint-container']}>
                                        <Icon className={styles['icon']} name={'link'} />
                                        <div className={styles['label']}>{t.string('SEARCH_PROTOCOLS')}</div>
                                    </div>
                                    <div className={styles['search-hint-container']}>
                                        <Icon className={styles['icon']} name={'imdb-outline'} />
                                        <div className={styles['label']}>{t.string('SEARCH_TYPES')}</div>
                                    </div>
                                </div>
                            </div>
                            :
                            search.catalogs.length === 0 ?
                                <div className={styles['message-container']}>
                                    <Image
                                        className={styles['image']}
                                        src={require('/assets/images/empty.png')}
                                        alt={' '}
                                    />
                                    <div className={styles['message-label']}>{ t.string('STREMIO_TV_SEARCH_NO_ADDONS') }</div>
                                </div>
                                :
                                search.catalogs.map((catalog, index) => {
                                    switch (catalog.content?.type) {
                                        case 'Ready': {
                                            return (
                                                <MetaRow
                                                    key={index}
                                                    className={classnames(styles['search-row'], styles[`search-row-${catalog.content.content[0].posterShape}`], 'animation-fade-in')}
                                                    catalog={catalog}
                                                    itemComponent={MetaItem}
                                                    freshnessQuery={query}
                                                />
                                            );
                                        }
                                        case 'Err': {
                                            if (catalog.content.content !== 'EmptyContent') {
                                                return (
                                                    <MetaRow
                                                        key={index}
                                                        className={classnames(styles['search-row'], 'animation-fade-in')}
                                                        catalog={catalog}
                                                        message={catalog.content.content}
                                                    />
                                                );
                                            }
                                            return null;
                                        }
                                        default: {
                                            return (
                                                <MetaRow.Placeholder
                                                    key={index}
                                                    className={classnames(styles['search-row'], styles['search-row-poster'], 'animation-fade-in')}
                                                    catalog={catalog}
                                                    title={t.catalogTitle(catalog)}
                                                />
                                            );
                                        }
                                    }
                                })
                    }
                </div>
            </div>
        </MainNavBars>
    );
};

const SearchFallback = () => {
    const [queryParams] = useSearchParams();
    return <MainNavBars className={styles['search-container']} route={'search'} query={queryParams.get('search') ?? queryParams.get('query')} />;
};

module.exports = withCoreSuspender(Search, SearchFallback);
