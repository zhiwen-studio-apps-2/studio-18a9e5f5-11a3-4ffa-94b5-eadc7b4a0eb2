/**
 * UI-layer formatters. All numeric formatting lives here.
 * Every formatter guards with typeof v === 'number' && isFinite(v).
 */

const DASH = '–';

/** @param {unknown} v @returns {boolean} */
export function isNum(v) {
    return typeof v === 'number' && isFinite(v);
}

/** @param {unknown} v @returns {string} */
export function fmtPrice(v) {
    if (!isNum(v)) return DASH;
    return v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** @param {unknown} v @returns {string} */
export function fmtSigned(v) {
    if (!isNum(v)) return DASH;
    const s = Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (v > 0 ? '+' : v < 0 ? '-' : '') + s;
}

/** @param {unknown} v percent value (e.g. 1.5 for 1.5%) @returns {string} */
export function fmtPct(v) {
    if (!isNum(v)) return DASH;
    return (v > 0 ? '+' : v < 0 ? '-' : '') + Math.abs(v).toFixed(2) + '%';
}

/** @param {unknown} v @returns {string} */
export function fmtVolume(v) {
    if (!isNum(v)) return DASH;
    return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 2 }).format(v);
}

/** @param {unknown} s YYYY-MM-DD @returns {string} */
export function fmtDate(s) {
    if (typeof s !== 'string') return DASH;
    const d = new Date(s + 'T00:00:00Z');
    if (isNaN(d.getTime())) return DASH;
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
