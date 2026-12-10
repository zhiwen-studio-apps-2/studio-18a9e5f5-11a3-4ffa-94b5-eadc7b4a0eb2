import { daysBetween } from './dates.js';

/**
 * @typedef {Object} Summary
 * @property {number} first      first close in range
 * @property {number} last       last close in range
 * @property {number} change     last - first (absolute)
 * @property {number} changePct  percent change (1.5 means 1.5%); 0 when first is 0
 * @property {number} high       highest high in range
 * @property {number} low        lowest low in range
 * @property {string} lastDate   date of last bar (YYYY-MM-DD)
 * @property {number} count      number of sessions
 */

/**
 * @param {import('./data.js').OhlcvRow[]} rows non-empty, sanitized, ascending
 * @returns {Summary}
 */
export function summarize(rows) {
    const first = rows[0].close;
    const last = rows[rows.length - 1].close;
    let high = -Infinity, low = Infinity;
    for (const r of rows) {
        if (r.high > high) high = r.high;
        if (r.low < low) low = r.low;
    }
    return {
        first, last,
        change: last - first,
        changePct: first !== 0 ? ((last - first) / first) * 100 : 0,
        high, low,
        lastDate: rows[rows.length - 1].date,
        count: rows.length,
    };
}

/**
 * @param {string} lastDate YYYY-MM-DD
 * @param {string} today YYYY-MM-DD
 * @returns {number} calendar days the latest bar lags today
 */
export function lagDays(lastDate, today) {
    return daysBetween(lastDate, today);
}
