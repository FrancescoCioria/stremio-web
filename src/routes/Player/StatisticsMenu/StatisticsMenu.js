// Copyright (C) 2017-2023 Smart code 203358507

const React = require('react');
const { useTranslation } = require('react-i18next');
const classNames = require('classnames');
const PropTypes = require('prop-types');
const styles = require('./styles.less');

// Buffer (ms) = secondi di video gia' nel browser davanti alla testina.
const formatBuffer = (ms) => {
    if (ms === null || isNaN(ms)) return '--';
    const s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    return `${m}m ${('0' + (s % 60)).slice(-2)}s`;
};

// Byte scaricati dallo swarm. Totale: mai NaN sullo schermo, e 0 si vede
// (e' informazione: TorrServer sta servendo dalla cache su disco).
const formatBytes = (bytes) => {
    if (typeof bytes !== 'number' || !isFinite(bytes) || bytes < 0) return '--';
    if (bytes >= 1000 * 1000 * 1000) return `${(bytes / 1000 / 1000 / 1000).toFixed(2)} GB`;
    return `${Math.round(bytes / 1000 / 1000)} MB`;
};

// Sempre un decimale: "9.8" e "12.3" al posto di "9.84"/"12.3"/"0" a turno.
const formatSpeed = (speed) => (typeof speed === 'number' && isFinite(speed) ? speed : 0).toFixed(1);

// Casa: i valori cambiano ogni 3 s, quindi NIENTE larghezze che dipendono dal
// contenuto: colonne fisse e una riga per voce, se no una cifra in piu' della
// velocita' manda a capo il resto. Info hash e titolo tolti: 40 caratteri
// illeggibili dal divano (l'hash e' nei log del player).
const StatisticsMenu = React.memo(React.forwardRef(({ className, peers, speed, downloaded, downloadedPct, buffer }, ref) => {
    const { t } = useTranslation();
    const onMouseDown = React.useCallback((event) => {
        event.nativeEvent.statisticsMenuClosePrevented = true;
    }, []);
    const hasPct = typeof downloadedPct === 'number' && isFinite(downloadedPct);
    return (
        <div ref={ref} className={classNames(className, styles['statistics-menu-container'])} onMouseDown={onMouseDown}>
            <div className={styles['download']}>
                <div className={styles['download-row']}>
                    <div className={styles['label']}>{t('CASA_DOWNLOADED')}</div>
                    <div className={styles['value']}>
                        {formatBytes(downloaded)}
                        {/* Senza percentuale calcolabile: solo il dato certo. */}
                        {hasPct ? <span className={classNames(styles['unit'], styles['pct'])}>{`${downloadedPct.toFixed(1)}%`}</span> : null}
                    </div>
                </div>
                <div className={styles['track']}>
                    <div className={styles['fill']} style={{ width: `${hasPct ? downloadedPct : 0}%` }} />
                </div>
            </div>
            {/* Buffer = quello vero del browser (casaClientBuffer.js), non la
                cache di TorrServer: quella diceva "67m 54s" con 18 s reali. */}
            <div className={styles['stats']}>
                <div className={styles['stat']}>
                    <div className={styles['label']}>{t('PLAYER_SPEED')}</div>
                    <div className={styles['value']}>
                        {formatSpeed(speed)}
                        <span className={styles['unit']}>{t('MB_S')}</span>
                    </div>
                </div>
                <div className={styles['stat']}>
                    <div className={styles['label']}>{t('CASA_BUFFER')}</div>
                    <div className={styles['value']}>{formatBuffer(buffer)}</div>
                </div>
                <div className={styles['stat']}>
                    <div className={styles['label']}>{t('PLAYER_PEERS')}</div>
                    <div className={styles['value']}>{peers}</div>
                </div>
            </div>
        </div>
    );
}));

StatisticsMenu.propTypes = {
    className: PropTypes.string,
    peers: PropTypes.number,
    speed: PropTypes.number,
    downloaded: PropTypes.number,
    downloadedPct: PropTypes.number,
    buffer: PropTypes.number,
};

module.exports = StatisticsMenu;
