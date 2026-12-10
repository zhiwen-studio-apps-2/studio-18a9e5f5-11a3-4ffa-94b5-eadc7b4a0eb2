/**
 * FDC3 wiring via window.fdc3 only. Everything is guarded; the widget works without interop.
 */

/**
 * @typedef {Object} InstrumentRef
 * @property {string} ticker
 * @property {string} [name]
 */

const TICKER_RE = /^[A-Za-z0-9.\-^=]{1,12}$/;

/** @param {unknown} v @returns {string|null} normalised ticker or null */
export function normalizeTicker(v) {
    if (typeof v !== 'string') return null;
    const t = v.trim().toUpperCase();
    return TICKER_RE.test(t) ? t : null;
}

/** @param {any} ctx @returns {InstrumentRef|null} */
function parseInstrument(ctx) {
    if (!ctx || ctx.type !== 'fdc3.instrument') return null;
    const ticker = normalizeTicker(ctx.id && ctx.id.ticker);
    if (!ticker) return null;
    const name = typeof ctx.name === 'string' ? ctx.name.slice(0, 80) : undefined;
    return { ticker, name };
}

/**
 * Register listeners at init time (before any async work).
 * Listeners never broadcast (avoids loops between widgets).
 * @param {(inst: InstrumentRef) => void} onInstrument
 */
export function initFdc3(onInstrument) {
    if (typeof window.fdc3 === 'undefined') return;

    try {
        window.fdc3.addContextListener('fdc3.instrument', (context) => {
            try {
                const inst = parseInstrument(context);
                if (inst) onInstrument(inst);
            } catch {
                // inner catch: callback errors must not escape
            }
        });
    } catch {
        // registration failed — widget stays usable
    }

    try {
        window.fdc3.addIntentListener('ViewChart', (context) => {
            try {
                const inst = parseInstrument(context);
                if (inst) onInstrument(inst);
            } catch {
                // inner catch
            }
        });
    } catch {
        // registration failed
    }
}

/**
 * Broadcast the selected instrument. Call only from direct user actions.
 * @param {InstrumentRef} inst
 */
export function broadcastInstrument(inst) {
    if (typeof window.fdc3 === 'undefined' || !window.fdc3) return;
    try {
        const ctx = { type: 'fdc3.instrument', id: { ticker: inst.ticker } };
        if (inst.name) ctx.name = inst.name;
        const p = window.fdc3.broadcast(ctx);
        if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
        // no-op
    }
}
