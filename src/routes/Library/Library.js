// Copyright (C) 2017-2023 Smart code 203358507

const React = require('react');
const { useTranslation } = require('react-i18next');
const { useLocation, useParams, useNavigate } = require('react-router');
const { useSearchParams } = require('react-router-dom');
const PropTypes = require('prop-types');
const classnames = require('classnames');
const NotFound = require('stremio/routes/NotFound');
const { useProfile, useNotifications, useOnScrollToBottom, withCoreSuspender } = require('stremio/common');
const { default: toPath } = require('stremio-router/toPath');
const { DelayedRenderer, Chips, Image, MainNavBars, LibItem, MultiselectMenu } = require('stremio/components');
const { default: Placeholder } = require('./Placeholder');
const useLibrary = require('./useLibrary');
const useSelectableInputs = require('./useSelectableInputs');
const CasaLibrary = require('./CasaLibrary');
const styles = require('./styles');

const SCROLL_TO_BOTTOM_TRESHOLD = 400;

function withModel(Library) {
    const withModel = () => {
        const location = useLocation();
        const model = React.useMemo(() => {
            return typeof location.pathname === 'string' ?
                location.pathname.match('/library') ?
                    'library'
                    :
                    location.pathname.match('/continuewatching') ?
                        'continue_watching'
                        :
                        null
                :
                null;
        }, [location?.pathname]);

        if (model === null) return <NotFound />;

        return <Library model={model} />;
    };
    withModel.displayName = 'withModel';
    return withModel;
}

const Library = ({ model }) => {
    const { type } = useParams();
    const urlParams = React.useMemo(() => ({
        type
    }), [type]);
    const [queryParams] = useSearchParams();
    const navigate = useNavigate();
    const { t } = useTranslation();
    const profile = useProfile();
    const notifications = useNotifications();
    const [library, loadNextPage] = useLibrary(model, urlParams, queryParams);
    const [typeSelect, sortChips, hasNextPage] = useSelectableInputs(library);
    const scrollContainerRef = React.useRef(null);
    const onScrollToBottom = React.useCallback(() => {
        if (hasNextPage) {
            loadNextPage();
        }
    }, [hasNextPage, loadNextPage]);
    const onScroll = useOnScrollToBottom(onScrollToBottom, SCROLL_TO_BOTTOM_TRESHOLD);
    React.useLayoutEffect(() => {
        if (scrollContainerRef.current !== null && library.selected && library.selected.request.page === 1 && library.catalog.length !== 0) {
            scrollContainerRef.current.scrollTop = 0;
        }
    }, [profile.auth, library.selected]);
    React.useEffect(() => {
        // Casa: la Library nostra tiene l'URL allineato da se' (ordine
        // ricordato, CasaLibrary.js). Questo riportava l'URL all'ordine di
        // PRIMA subito dopo il cambio: lista non riordinata, titolo che mente.
        if (model === 'library') return;
        if (!library.selected?.type && typeSelect.value) {
            navigate(toPath(typeSelect.value));
        }
    }, [typeSelect.value, library.selected]);

    // TV: nav 2D sulla griglia delle card. Senza handler custom governa
    // solo lo spatial-navigation-polyfill (App.js:3) che sposta focus +
    // fa scroll automatico nel mezzo dell'event: al keydown successivo
    // riparte da posizione "scrollata" → salta una card → "due in due".
    // Soluzione: prendiamo il controllo, calcoliamo il next via geometria
    // boundingClientRect (robusto a CSS grid auto-fit, niente assunzioni
    // sul numero di colonne) e preventDefault+stopPropagation per zittire
    // il polyfill. Boundary jumps:
    //  - ← dalla prima card di una riga → sidebar (tab selezionata)
    //  - ↑ dalla prima riga di card → input bar (Type select / Sort chips)
    const onGridKeyDown = React.useCallback((e) => {
        const dir = e.key === 'ArrowUp' ? 'up' : e.key === 'ArrowDown' ? 'down' : e.key === 'ArrowLeft' ? 'left' : e.key === 'ArrowRight' ? 'right' : null;
        if (!dir) return;
        const container = scrollContainerRef.current;
        if (!container) return;
        const active = e.target.closest('[class*="meta-item-container"]');
        if (!active) return;
        const cards = [...container.querySelectorAll('[class*="meta-item-container"]')];
        if (cards.length === 0) return;
        const ar = active.getBoundingClientRect();
        const acx = ar.left + ar.width / 2;
        const acy = ar.top + ar.height / 2;

        let next = null;
        if (dir === 'left' || dir === 'right') {
            const sign = dir === 'right' ? 1 : -1;
            const rowCands = cards.filter((c) => {
                if (c === active) return false;
                const r = c.getBoundingClientRect();
                const cy = r.top + r.height / 2;
                if (cy < ar.top || cy > ar.bottom) return false;
                const cx = r.left + r.width / 2;
                return sign > 0 ? cx > acx : cx < acx;
            });
            next = rowCands.sort((a, b) => {
                const ax = a.getBoundingClientRect().left + a.getBoundingClientRect().width / 2;
                const bx = b.getBoundingClientRect().left + b.getBoundingClientRect().width / 2;
                return sign * (ax - bx);
            })[0];
        } else {
            const sign = dir === 'down' ? 1 : -1;
            const colCands = cards.filter((c) => {
                if (c === active) return false;
                const r = c.getBoundingClientRect();
                const cx = r.left + r.width / 2;
                if (cx < ar.left || cx > ar.right) return false;
                const cy = r.top + r.height / 2;
                return sign > 0 ? cy > acy : cy < acy;
            });
            next = colCands.sort((a, b) => {
                const ay = a.getBoundingClientRect().top + a.getBoundingClientRect().height / 2;
                const by = b.getBoundingClientRect().top + b.getBoundingClientRect().height / 2;
                return sign * (ay - by);
            })[0];
        }

        if (next) {
            e.preventDefault();
            e.stopPropagation();
            next.focus({ preventScroll: true });
            next.scrollIntoView({ behavior: e.repeat ? 'auto' : 'smooth', block: 'nearest', inline: 'nearest' });
            return;
        }

        // Boundary: nessun next nella griglia → escape verso sidebar / input bar.
        if (dir === 'left') {
            const navBar = document.querySelector('[class*="vertical-nav-bar-container"]');
            const tab = navBar?.querySelector('[class*="nav-tab-button-container"].selected')
                || navBar?.querySelector('[class*="nav-tab-button-container"]');
            if (tab) {
                e.preventDefault();
                e.stopPropagation();
                tab.focus({ preventScroll: true });
            }
            return;
        }
        if (dir === 'up') {
            const inputs = document.querySelector('[class*="selectable-inputs-container"]');
            const firstInput = inputs?.querySelector('[class*="multiselect-button"]')
                || inputs?.querySelector('[class*="chip"]')
                || inputs?.querySelector('a,button,[tabindex]:not([tabindex="-1"])');
            if (firstInput) {
                e.preventDefault();
                e.stopPropagation();
                firstInput.focus({ preventScroll: true });
            }
            return;
        }
    }, []);

    // ↓ dall'input bar (type select / sort chips) → prima card della griglia.
    const onInputsKeyDown = React.useCallback((e) => {
        if (e.key !== 'ArrowDown') return;
        const container = scrollContainerRef.current;
        const first = container?.querySelector('[class*="meta-item-container"]');
        if (!first) return;
        e.preventDefault();
        e.stopPropagation();
        first.focus({ preventScroll: true });
        first.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, []);

    // Il tasto Menu del telecomando NON e' piu' gestito qui. Apriva il menu
    // 3-pallini (Multiselect), mentre il tasto destro sulla stessa card apriva
    // quello della card (CasaContextMenu): stesso gesto, due menu diversi a
    // seconda del dispositivo. Ora il chord diventa un `contextmenu` standard
    // (casaRemoteInput.js) e le due strade coincidono, qui come altrove.

    // TV: default focus sulla prima card all'apertura, dopo che il
    // catalog ha avuto modo di stabilizzarsi. Stesso pattern Board.
    const initialFocusDoneRef = React.useRef(false);
    React.useEffect(() => {
        if (initialFocusDoneRef.current) return;
        if (!library.catalog || library.catalog.length === 0) return;
        const tid = setTimeout(() => {
            if (initialFocusDoneRef.current) return;
            const container = scrollContainerRef.current;
            if (!container) return;
            const ae = document.activeElement;
            if (ae && ae !== document.body && container.contains(ae) && ae.closest('[class*="meta-item-container"]')) {
                initialFocusDoneRef.current = true;
                return;
            }
            const first = container.querySelector('[class*="meta-item-container"]');
            if (!first) return;
            initialFocusDoneRef.current = true;
            first.focus({ preventScroll: true });
        }, 500);
        return () => clearTimeout(tid);
    }, [library.catalog?.length]);
    // Casa: la Library e' una pagina nostra (riga Watchlist + griglia, ordine
    // dal menu della card). Continue Watching resta la pagina di prima.
    if (model === 'library' && profile.auth !== null) {
        return (
            <MainNavBars className={styles['library-container']} route={model}>
                <div className={styles['library-content']}>
                    <CasaLibrary library={library} loadNextPage={loadNextPage} notifications={notifications} />
                </div>
            </MainNavBars>
        );
    }
    return (
        <MainNavBars className={styles['library-container']} route={model}>
            {
                profile.auth !== null ?
                    <div className={styles['library-content']}>
                        <div className={styles['selectable-inputs-container']} onKeyDown={onInputsKeyDown}>
                            <MultiselectMenu {...typeSelect} className={styles['select-input-container']} />
                            <Chips {...sortChips} className={styles['select-input-container']} />
                        </div>
                        {
                            library.selected === null ?
                                <DelayedRenderer delay={500}>
                                    <div className={styles['message-container']}>
                                        <Image
                                            className={styles['image']}
                                            src={require('/assets/images/empty.png')}
                                            alt={' '}
                                        />
                                        <div className={styles['message-label']}>{model === 'library' ? t('LIBRARY_NOT_LOADED') : t('BOARD_CONTINUE_WATCHING_NOT_LOADED')}</div>
                                    </div>
                                </DelayedRenderer>
                                :
                                library.catalog.length === 0 ?
                                    <div className={styles['message-container']}>
                                        <Image
                                            className={styles['image']}
                                            src={require('/assets/images/empty.png')}
                                            alt={' '}
                                        />
                                        <div className={styles['message-label']}>{model === 'library' ? t('LIBRARY_EMPTY') : t('BOARD_CONTINUE_WATCHING_EMPTY')}</div>
                                    </div>
                                    :
                                    <div ref={scrollContainerRef} className={classnames(styles['meta-items-container'], 'animation-fade-in')} onScroll={onScroll} onKeyDown={onGridKeyDown}>
                                        {
                                            library.catalog.map((libItem, index) => (
                                                <LibItem {...libItem} notifications={notifications} removable={model === 'library'} key={index} />
                                            ))
                                        }
                                    </div>
                        }
                    </div>
                    :
                    <Placeholder />
            }
        </MainNavBars>
    );
};

Library.propTypes = {
    model: PropTypes.oneOf(['library', 'continue_watching']),
};

const LibraryFallback = ({ model }) => (
    <MainNavBars className={styles['library-container']} route={model} />
);

LibraryFallback.propTypes = Library.propTypes;

module.exports = withModel(withCoreSuspender(Library, LibraryFallback));
