import {
    AreaSeries, CandlestickSeries, HistogramSeries, ColorType, CrosshairMode, createChart,
} from 'lightweight-charts';
import { fmtDate, fmtPrice, fmtVolume } from './format.js';

/**
 * @typedef {Object} ChartHandle
 * @property {() => void} destroy
 * @property {() => void} applyTheme  re-reads theme CSS variables and restyles the chart
 */

/** Read theme tokens from the document (lightweight-charts cannot resolve var()). */
function readTheme() {
    const cs = getComputedStyle(document.documentElement);
    const v = (name) => cs.getPropertyValue(name).trim();
    return {
        text: v('--color-text-muted'),
        grid: v('--chart-grid'),
        line: v('--chart-line'),
        up: v('--brand-green'),
        down: v('--brand-orange'),
        vol: v('--chart-line-secondary'),
        label: v('--deep-pink-red'),
        cross: v('--chart-inactive'),
    };
}

/** @param {string} color @param {number} a */
function withAlpha(color, a) {
    let m = /^#([0-9a-f]{6})$/i.exec(color);
    let hex = m ? m[1] : null;
    if (!hex) {
        m = /^#([0-9a-f]{3})$/i.exec(color);
        if (m) hex = m[1].split('').map((c) => c + c).join('');
    }
    if (!hex) return color;
    const n = parseInt(hex, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
}

function chartOptions(t) {
    return {
        layout: {
            background: { type: ColorType.Solid, color: 'transparent' },
            textColor: t.text,
            fontSize: 11,
        },
        grid: { vertLines: { color: t.grid }, horzLines: { color: t.grid } },
        rightPriceScale: { borderColor: t.grid },
        timeScale: { borderColor: t.grid },
        crosshair: {
            mode: CrosshairMode.Normal,
            vertLine: { color: t.cross, labelBackgroundColor: t.label },
            horzLine: { color: t.cross, labelBackgroundColor: t.label },
        },
    };
}

function seriesOptions(type, t) {
    if (type === 'candle') {
        return {
            upColor: t.up, downColor: t.down, borderVisible: false,
            wickUpColor: t.up, wickDownColor: t.down,
        };
    }
    return {
        lineColor: t.line, lineWidth: 2,
        topColor: withAlpha(t.line, 0.35), bottomColor: withAlpha(t.line, 0),
        crosshairMarkerBorderColor: t.line,
    };
}

/**
 * Creates a fresh chart (callers destroy + recreate on symbol/range/type change).
 * @param {HTMLElement} container
 * @param {HTMLElement} tip tooltip element (children rendered via DOM APIs)
 * @param {import('./data.js').OhlcvRow[]} rows sanitized ascending rows (non-empty)
 * @param {{type: 'area'|'candle', showVolume: boolean}} opts
 * @returns {ChartHandle}
 */
export function createPriceChart(container, tip, rows, opts) {
    let t = readTheme();
    const chart = createChart(container, { autoSize: true, ...chartOptions(t) });
    const isCandle = opts.type === 'candle';
    const main = chart.addSeries(isCandle ? CandlestickSeries : AreaSeries, seriesOptions(opts.type, t));
    main.setData(isCandle
        ? rows.map((r) => ({ time: r.date, open: r.open, high: r.high, low: r.low, close: r.close }))
        : rows.map((r) => ({ time: r.date, value: r.close })));

    let volume = null;
    const hasVolume = opts.showVolume && rows.some((r) => typeof r.volume === 'number' && r.volume > 0);
    const volData = () => rows
        .filter((r) => typeof r.volume === 'number')
        .map((r) => ({
            time: r.date, value: r.volume,
            color: withAlpha(r.close >= r.open ? t.up : t.down, 0.35),
        }));
    if (hasVolume) {
        volume = chart.addSeries(HistogramSeries, {
            priceScaleId: '', priceFormat: { type: 'volume' },
            lastValueVisible: false, priceLineVisible: false,
        });
        volume.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
        volume.setData(volData());
        main.priceScale().applyOptions({ scaleMargins: { top: 0.12, bottom: 0.2 } });
    }
    chart.timeScale().fitContent();

    const byDate = new Map(rows.map((r) => [r.date, r]));

    function addRow(label, value) {
        const row = document.createElement('div');
        row.className = 'tip-row';
        const k = document.createElement('span');
        k.className = 'k';
        k.textContent = label;
        const val = document.createElement('span');
        val.textContent = value;
        row.append(k, val);
        tip.append(row);
    }

    function hideTip() {
        tip.classList.remove('is-visible');
    }

    function onMove(param) {
        try {
            const pt = param.point;
            if (!pt || typeof param.time !== 'string' || pt.x < 0 || pt.y < 0) return hideTip();
            const row = byDate.get(param.time);
            if (!row) return hideTip();
            tip.replaceChildren();
            const head = document.createElement('div');
            head.className = 'tip-date';
            head.textContent = fmtDate(row.date);
            tip.append(head);
            if (isCandle) {
                addRow('O', fmtPrice(row.open));
                addRow('H', fmtPrice(row.high));
                addRow('L', fmtPrice(row.low));
            }
            addRow('Close', fmtPrice(row.close));
            if (row.volume != null) addRow('Vol', fmtVolume(row.volume));
            tip.classList.add('is-visible');
            const w = tip.offsetWidth;
            const maxW = container.clientWidth;
            let left = pt.x + 14;
            if (left + w > maxW) left = Math.max(4, pt.x - w - 14);
            tip.style.left = left + 'px';
        } catch {
            hideTip();
        }
    }
    chart.subscribeCrosshairMove(onMove);

    return {
        destroy() {
            try { chart.unsubscribeCrosshairMove(onMove); } catch { /* already gone */ }
            hideTip();
            chart.remove();
        },
        applyTheme() {
            t = readTheme();
            chart.applyOptions(chartOptions(t));
            main.applyOptions(seriesOptions(opts.type, t));
            if (volume) volume.setData(volData());
        },
    };
}
