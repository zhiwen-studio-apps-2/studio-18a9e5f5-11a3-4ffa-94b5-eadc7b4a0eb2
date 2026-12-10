# EOD Chart widget

End-of-day price chart (area or candlesticks with volume) with a time range selector
(1W, 1M, 3M, 6M, YTD, 1Y, 5Y plus custom From/To dates at wider sizes).

## Data
Prices come from a REST connector via `connect()` from `@here-io/studio` (first REST connector the viewer is
assigned, preferring names matching eod/price/market/data). The request is
`GET /eod?symbol=…&date_from=YYYY-MM-DD&date_to=YYYY-MM-DD` and should return an array (or `{ data: [] }`) of
`{ date, open, high, low, close, volume }` rows. The path/params live in one constant (`EOD_PATH`) and one call
in `src/data.js` — adjust them to match your connector's documented endpoint.

## FDC3
- Listens: `fdc3.instrument` context and the `ViewChart` intent (switches the charted ticker).
- Broadcasts: `fdc3.instrument` when the user submits a ticker. Never broadcasts in response to received context.
