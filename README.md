# Budget Pocket

Offline-first monthly budget tracker built with plain HTML, CSS, and JavaScript.
Data is stored locally with IndexedDB and can be backed up/restored with JSON files.

## Features

- Offline support with service worker caching
- Local storage using IndexedDB (no backend required)
- Monthly budget calculations:
  - Income
  - Fixed costs
  - Savings target
  - Remaining budget
  - Daily safe spend
- Income/expense transaction tracking
- Transaction filtering (all, expenses, income)
- JSON export/import backup
- PWA manifest for installable app behavior

## Project Structure

- `index.html` UI markup
- `styles.css` app styling
- `app.js` budget logic + IndexedDB interactions
- `service-worker.js` cache strategy for offline use
- `manifest.json` PWA metadata
- `icons/icon.svg` app icon

## Run Locally

Because service workers require a secure context, run this project through a local server (not `file://`).

Example with Python:

```bash
cd /Users/shabilk/Desktop/budget-tracker
python3 -m http.server 8080
```

Then open:

- `http://localhost:8080`

## Usage

1. Set your monthly income, fixed costs, savings target, and month days.
2. Add income/expense transactions.
3. Use filters to view all, expense-only, or income-only entries.
4. Export JSON backup regularly.
5. Import backup when needed to restore data.

## Data & Backup Notes

- Data is stored in browser IndexedDB (`budget-pocket-db`).
- Export includes all transactions from all months.
- Import validates incoming settings/transactions and skips duplicate transaction IDs.

## PWA Notes

- The service worker caches app shell assets for offline usage.
- After updates, refresh once to activate the latest service worker cache version.

## License

MIT. See `LICENSE`.
