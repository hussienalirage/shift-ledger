# Shift Ledger

A small web app for recording shifts and estimating gross pay. Add a date, minutes worked and hourly rate, then filter your history by date range.

## Run locally

Requires Node.js 24 or newer.

```sh
npm start
npm test
```

Open http://127.0.0.1:3000. Try a 90-minute shift at $17.95 per hour. The app shows 1.50 hours and $26.93 gross.

## How it works

The browser sends JSON to a Node server. The server validates the input and saves shifts in a SQLite database at `data/shifts.sqlite`. It stores minutes and cents as integers, rounds each shift's pay to the nearest cent, and sums the shifts in the selected date range. Gross pay excludes deductions, overtime and vacation pay.
