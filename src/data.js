import { isIsoDate } from './dates.js';

/**
 * @typedef {Object} OhlcvRow
 * @property {string} date   YYYY-MM-DD, strictly ascending across a result set
 * @property {number} open
 * @property {number} high
 * @property {number} low
 * @property {number} close
 * @property {number|null} volume
 */

/**
 * Connector endpoint used for end-of-day prices. Adjust here if the licensed
 * data connector documents a different path or parameter names.
 */
const EOD_PATH = '/eod';

function isFiniteNumber(v) {
    return typeof v === 'number' && Number.isFinite(v);
}

/** Coerce numeric strings from vendors; leave everything else untouched. */
function num(v) {
    if (typeof v === 'string' && v.trim() !== '') {
        const n = Number(v);
        return Number.isFinite(n) ? n : v;
    }
    return v;
}

/**
 * Row/shape filtering: drops invalid rows, sorts ascending, de-duplicates by date (keeps last).
 * @param {unknown[]} rows
 * @returns {OhlcvRow[]}
 */
export function sanitizeOhlcvRows(rows) {
    const byDate = new Map();
    for (const raw of rows) {
        if (!raw || typeof raw !== 'object') continue;
        const r = /** @type {Record<string, unknown>} */ (raw);
        const date = typeof r.date === 'string' ? r.date.slice(0, 10) : '';
        if (!isIsoDate(date)) continue;
        const open = num(r.open), high = num(r.high), low = num(r.low), close = num(r.close);
        if (![open, high, low, close].every(isFiniteNumber)) continue;
        let volume = null;
        if ('volume' in r && r.volume != null) {
            const v = num(r.volume);
            if (!isFiniteNumber(v)) continue;
            volume = v;
        }
        byDate.set(date, { date, open, high, low, close, volume });
    }
    return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * Fetch end-of-day bars through the connector.
 * @param {import('@here-io/studio').HereConnectors} connectors
 * @param {string} connectorId
 * @param {string} symbol
 * @param {string} from YYYY-MM-DD
 * @param {string} to YYYY-MM-DD
 * @returns {Promise<OhlcvRow[]>}
 */
export async function fetchEodRows(connectors, connectorId, symbol, from, to) {
    const res = await connectors.fetch(connectorId, EOD_PATH, {
        query: { symbol, date_from: from, date_to: to },
    });
    if (!res.ok) {
        let message = '';
        try {
            const body = await res.json();
            if (body && typeof body.message === 'string') message = body.message;
        } catch { /* ignore non-JSON body */ }
        const err = new Error(message || 'Request failed (HTTP ' + res.status + ')');
        err.code = 'HTTP_ERROR';
        throw err;
    }
    const body = await res.json();
    const list = Array.isArray(body) ? body
        : body && Array.isArray(body.data) ? body.data
        : body && Array.isArray(body.results) ? body.results
        : null;
    if (!list) {
        const err = new Error('Unexpected response format from the data connector.');
        err.code = 'BAD_SHAPE';
        throw err;
    }
    return sanitizeOhlcvRows(list);
}
