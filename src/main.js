import './styles.css';
import { connect } from '@here-io/studio';
import { fetchEodRows } from './data.js';
import { summarize, lagDays } from './analytics.js';
import { createPriceChart } from './chart.js';
import { initFdc3, broadcastInstrument, normalizeTicker } from './fdc3.js';
import { today, rangeStart, isIsoDate } from './dates.js';
import { fmtPrice, fmtSigned, fmtPct, fmtDate } from './format.js';

/**
 * @typedef {Object} WidgetState
 * @property {string} symbol
 * @property {string} name
 * @property {import('./dates.js').RangeKey} range
 * @property {string} from YYYY-MM-DD
 * @property {string} to   YYYY-MM-DD
 * @property {'area'|'candle'} type
 */

const $ = (id) => document.getElementById(id);

const widget = $('widget');
const panels = {
    loading: $('panel-loading'),
    empty: $('panel-empty'),
    error: $('panel-error'),
    connect: $('panel-connect'),
    data: $('panel-data'),
};
const els = {
    form: $('symbol-form'), input: $('symbol-input'), name: $('inst-name'),
    price: $('hero-price'), change: $('hero-change'),
    rangeGroup: $('range-group'), typeGroup: $('type-group'),
    from: $('date-from'), to: $('date-to'),
    chart: $('chart'), tip: $('tip'),
    asof: $('meta-asof'), hl: $('meta-hl'),
    emptyTitle: $('empty-title'), emptyBody: $('empty-body'), emptyAction: $('empty-action'),
    errTitle: $('error-title'), errBody: $('error-body'), errRetry: $('error-retry'),
    connBody: $('connect-body'), connRetry: $('connect-retry'),
};

/** @type {WidgetState} */
const state = {
    symbol: 'AAPL', name: '', range: '3M', from: '', to: today(), type: 'area',
};
state.from = rangeStart('3M', state.to);

let chartHandle = null;
let loadSeq = 0;
/** @type {{connectors: import('@here-io/studio').HereConnectors, id: string, name: string}|null} */
let session = null;

/* ---------- State panels ---------- */
function showState(name) {
    Object.entries(panels).forEach(([key, el]) => {
        el.classList.toggle('is-visible', key === name);
        el.setAttribute('aria-busy', key === 'loading' && name === 'loading' ? 'true' : 'false');
    });
}

function destroyChart() {
    if (chartHandle) {
        chartHandle.destroy();
        chartHandle = null;
    }
}

function showError(title, body) {
    destroyChart();
    els.errTitle.textContent = title;
    els.errBody.textContent = body;
    showState('error');
}

/* ---------- Controls sync ---------- */
function syncControls() {
    els.input.value = state.symbol;
    els.name.textContent = state.name;
    els.from.value = state.from;
    els.to.value = state.to;
    els.from.max = state.to;
    els.to.max = today();
    els.rangeGroup.querySelectorAll('button').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.range === state.range));
    });
    els.typeGroup.querySelectorAll('button').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.type === state.type));
    });
}

function renderHero(sum) {
    els.price.textContent = sum ? fmtPrice(sum.last) : '–';
    els.change.className = 'chip';
    if (!sum) {
        els.change.textContent = '';
        return;
    }
    const dir = sum.change > 0 ? 'up' : sum.change < 0 ? 'down' : 'flat';
    els.change.classList.add(dir);
    const arrow = dir === 'up' ? '▲ ' : dir === 'down' ? '▼ ' : '';
    els.change.textContent = arrow + fmtSigned(sum.change) + ' (' + fmtPct(sum.changePct) + ')';
}

function renderMeta(sum) {
    const lag = lagDays(sum.lastDate, today());
    els.asof.textContent = 'Close ' + fmtDate(sum.lastDate);
    els.asof.classList.toggle('is-stale', lag > 4);
    els.asof.title = lag > 4 ? 'Latest available close is ' + lag + ' days old' : '';
    els.hl.textContent = 'H ' + fmtPrice(sum.high) + '  ·  L ' + fmtPrice(sum.low);
}

/* ---------- Connector session ---------- */
function codedError(code, message) {
    const e = new Error(message);
    e.code = code;
    return e;
}

async function getSession() {
    if (session) return session;
    let connectors;
    try {
        connectors = await connect();
    } catch {
        throw codedError('ERROR_STUDIO_CONNECTORS_UNAVAILABLE', 'Open this app in HERE Enterprise Browser');
    }
    const list = await connectors.list();
    const rest = list.filter((c) => c && c.kind === 'rest');
    if (!rest.length) throw codedError('NO_CONNECTOR', 'No market data connector is available to you.');
    const pick = rest.find((c) => /eod|price|market|licen|data/i.test(String(c.name))) || rest[0];
    session = { connectors, id: pick.connectorId, name: String(pick.name || 'the data connector') };
    return session;
}

function handleError(err) {
    const code = err && err.code;
    switch (code) {
        case 'ERROR_STUDIO_CONNECTOR_USER_NOT_AUTHORIZED':
            destroyChart();
            els.connBody.textContent = 'Connect ' + (session ? session.name : 'your market data connector') +
                ' in Manage Connectors in HERE Enterprise Browser, then retry.';
            showState('connect');
            return;
        case 'ERROR_STUDIO_CONNECTORS_UNAVAILABLE':
            return showError('Open this app in HERE Enterprise Browser', 'Market data connectors are only available there.');
        case 'ERROR_STUDIO_CONNECTORS_NOT_ENABLED':
            return showError('Connectors are off', 'This app is not set up to use connectors.');
        case 'ERROR_STUDIO_CONNECTOR_NOT_ASSIGNED':
            return showError('No access', "You don't have access to " + (session ? session.name : 'this connector') + '.');
        case 'ERROR_STUDIO_CONNECTOR_RESPONSE_TOO_LARGE':
            return showError('Too much data', 'Please choose a narrower date range.');
        case 'NO_CONNECTOR':
            return showError('No data source', err.message);
        case 'HTTP_ERROR':
        case 'BAD_SHAPE':
            return showError('Couldn\u2019t load prices', err.message);
        default:
            return showError('Couldn\u2019t load prices', 'Something went wrong while fetching data. Please retry.');
    }
}

/* ---------- Load + render ---------- */
async function load() {
    const seq = ++loadSeq;
    destroyChart();
    showState('loading');
    syncControls();
    renderHero(null);
    try {
        const s = await getSession();
        const rows = await fetchEodRows(s.connectors, s.id, state.symbol, state.from, state.to);
        if (seq !== loadSeq) return;
        if (rows.length === 0) {
            const wide = state.range !== '1Y' && state.range !== '5Y';
            els.emptyTitle.textContent = 'No closing prices for ' + state.symbol;
            els.emptyBody.textContent = 'Nothing found between ' + fmtDate(state.from) + ' and ' + fmtDate(state.to) + '.';
            els.emptyAction.textContent = wide ? 'Widen to 1Y' : 'Try another ticker';
            els.emptyAction.dataset.mode = wide ? 'widen' : 'ticker';
            showState('empty');
            return;
        }
        const sum = summarize(rows);
        showState('data'); // create the chart only after the container is visible
        renderHero(sum);
        renderMeta(sum);
        els.chart.setAttribute('aria-label', state.symbol + ' end of day prices, ' + fmtDate(state.from) +
            ' to ' + fmtDate(state.to) + ', last close ' + fmtPrice(sum.last));
        chartHandle = createPriceChart(els.chart, els.tip, rows, {
            type: state.type,
            showVolume: widget.clientWidth >= 360,
        });
    } catch (err) {
        if (seq !== loadSeq) return;
        handleError(err);
    }
}

/* ---------- Actions ---------- */
function setSymbol(ticker, name) {
    state.symbol = ticker;
    state.name = name || '';
    load();
}

function setRange(key) {
    state.range = key;
    state.to = today();
    state.from = rangeStart(key, state.to);
    load();
}

els.form.addEventListener('submit', (e) => {
    e.preventDefault();
    const t = normalizeTicker(els.input.value);
    if (!t) {
        els.input.setAttribute('aria-invalid', 'true');
        return;
    }
    els.input.removeAttribute('aria-invalid');
    const changed = t !== state.symbol;
    state.symbol = t;
    state.name = '';
    broadcastInstrument({ ticker: t }); // user action only
    if (changed) load();
});

els.rangeGroup.addEventListener('click', (e) => {
    const btn = e.target instanceof Element ? e.target.closest('button[data-range]') : null;
    if (!btn || btn.dataset.range === state.range) return;
    setRange(btn.dataset.range);
});

els.typeGroup.addEventListener('click', (e) => {
    const btn = e.target instanceof Element ? e.target.closest('button[data-type]') : null;
    if (!btn || btn.dataset.type === state.type) return;
    state.type = btn.dataset.type === 'candle' ? 'candle' : 'area';
    load(); // chart type change: destroy + recreate
});

function onCustomDates() {
    const from = els.from.value, to = els.to.value;
    if (!isIsoDate(from) || !isIsoDate(to) || from > to || to > today()) {
        els.from.setAttribute('aria-invalid', 'true');
        return;
    }
    els.from.removeAttribute('aria-invalid');
    if (from === state.from && to === state.to) return;
    state.range = 'custom';
    state.from = from;
    state.to = to;
    load();
}
els.from.addEventListener('change', onCustomDates);
els.to.addEventListener('change', onCustomDates);

els.emptyAction.addEventListener('click', () => {
    if (els.emptyAction.dataset.mode === 'widen') setRange('1Y');
    else els.input.focus();
});
els.errRetry.addEventListener('click', load);
els.connRetry.addEventListener('click', load);

/* ---------- FDC3 (register before any async work) ---------- */
initFdc3((inst) => {
    if (inst.ticker === state.symbol) return; // duplicate-context guard; never rebroadcast
    setSymbol(inst.ticker, inst.name);
});

/* ---------- Theme switching ---------- */
function reapplyTheme() {
    if (chartHandle) chartHandle.applyTheme();
}
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', reapplyTheme);
new MutationObserver(reapplyTheme).observe(document.documentElement, {
    attributes: true, attributeFilter: ['data-theme'],
});

/* ---------- Ambient cursor glow ---------- */
widget.addEventListener('pointermove', (e) => {
    const r = widget.getBoundingClientRect();
    widget.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    widget.style.setProperty('--my', (e.clientY - r.top) + 'px');
});

/* ---------- Init ---------- */
showState('loading');
syncControls();
load();
