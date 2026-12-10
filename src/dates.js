/**
 * Date helpers. All dates are plain 'YYYY-MM-DD' strings (API format).
 */

export const TIMEZONE = 'Europe/London';

/** @typedef {'1W'|'1M'|'3M'|'6M'|'YTD'|'1Y'|'5Y'|'custom'} RangeKey */

/** @returns {string} today's date (YYYY-MM-DD) in the platform timezone */
export function today() {
    try {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
        }).format(new Date());
    } catch {
        return new Date().toISOString().slice(0, 10);
    }
}

/** @param {unknown} s @returns {boolean} */
export function isIsoDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(s + 'T00:00:00Z');
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/**
 * @param {Exclude<RangeKey,'custom'>} key
 * @param {string} end YYYY-MM-DD
 * @returns {string} start date YYYY-MM-DD
 */
export function rangeStart(key, end) {
    const d = new Date(end + 'T00:00:00Z');
    switch (key) {
        case '1W': d.setUTCDate(d.getUTCDate() - 7); break;
        case '1M': d.setUTCMonth(d.getUTCMonth() - 1); break;
        case '3M': d.setUTCMonth(d.getUTCMonth() - 3); break;
        case '6M': d.setUTCMonth(d.getUTCMonth() - 6); break;
        case 'YTD': d.setUTCMonth(0, 1); break;
        case '1Y': d.setUTCFullYear(d.getUTCFullYear() - 1); break;
        case '5Y': d.setUTCFullYear(d.getUTCFullYear() - 5); break;
        default: break;
    }
    return d.toISOString().slice(0, 10);
}

/** @param {string} a @param {string} b @returns {number} whole days from a to b */
export function daysBetween(a, b) {
    const ms = new Date(b + 'T00:00:00Z').getTime() - new Date(a + 'T00:00:00Z').getTime();
    return Math.round(ms / 86400000);
}
