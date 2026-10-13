# Token Dashboard

A zero-dependency dashboard for tracking monthly token usage across GPT Business and Codex.

## Run

Open `index.html` in a browser. No build step is required.

## Features

- Monthly usage totals for GPT Business and Codex.
- Daily trend chart and product share chart.
- Monthly quota inputs with forecast risk.
- Manual usage entry with input tokens, output tokens, date, product, and note.
- Product and month filters.
- Local browser storage.
- CSV export for the active filter.

## Files

- `index.html` - Dashboard layout and controls.
- `styles.css` - Responsive dashboard styling.
- `src/dashboard.js` - Local storage, filters, charts, quota forecast, table rendering, and CSV export.

## Data

The dashboard starts with demo data for the current month. Use `Reset Demo` to restore it. New records are stored only in the browser on the same device.
