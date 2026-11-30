// Copyright (C) 2017-2026 Smart code 203358507
//
// Casa: la tab della sidebar su cui portare il focus con ← dal bordo sinistro
// di una pagina. UN posto (erano sei copie identiche).
//
// ⚠️ MAI `document.querySelector('[class*="vertical-nav-bar-container"]')`:
// la home resta montata sotto le altre pagine (display:none) e la sua sidebar
// viene PRIMA nel DOM => si prendeva quella, il focus non ci va (nascosta) e
// la freccia non faceva niente. Visto in Library, Ricerca e Calendario
// (30/11/2026); in Home "funzionava" solo perche' li' la prima e' la sua.
// Si cerca la sidebar della pagina in cui sta `from` (risalendo gli
// antenati); senza `from`, la prima VISIBILE.

const NAV_BAR = '[class*="vertical-nav-bar-container"]';
const TAB = '[class*="nav-tab-button-container"]';

const sidebarTab = (from) => {
    let el = from && from.parentElement;
    while (el && !el.querySelector(NAV_BAR)) el = el.parentElement;
    const navBar = (el && el.querySelector(NAV_BAR)) ||
        [...document.querySelectorAll(NAV_BAR)].find((n) => n.offsetParent !== null) ||
        null;
    if (!navBar) return null;
    return navBar.querySelector(TAB + '.selected') || navBar.querySelector(TAB);
};

// true se il focus e' andato sulla sidebar.
const focusSidebar = (from) => {
    const tab = sidebarTab(from);
    if (!tab) return false;
    tab.focus({ preventScroll: true });
    return document.activeElement === tab;
};

module.exports = { sidebarTab, focusSidebar };
