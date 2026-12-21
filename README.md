# Tesoro — personal ledger

A private, local-first personal finance dashboard for **Cashew** CSV exports. One page, no server, no accounts, no tracking.

**Your data never leaves your browser.** This site ships with no data; a CSV you drop in is parsed and stored in this browser's IndexedDB (falling back to localStorage). Nothing is uploaded.

## Use

1. In Cashew: export your transactions as CSV.
2. Drop the CSV onto the page (or **DATA / IMPORT** → drop / choose file).
3. Review the preview, then **REPLACE DATA** (full export) or **MERGE NEW ROWS** (partial export).
4. Each month: export again → drop → **REPLACE DATA**. Previous datasets are kept as up to five snapshots you can **RESTORE**.
5. **EXPORT BACKUP** saves a single JSON file (transactions + settings) you can re-import on another device.

Data is per browser and per device — it does not sync. Use the JSON backup to move between devices.

## Keys

`[` / `]` previous / next month · `/` search the ledger · `Esc` close / clear

## What it shows

- **00 Statement** — month spend, pace-adjusted deltas, savings rate, income → spent → kept → parked → owed, month strip
- **01 Flow** — Sankey of income → destinations; waterfall income → unspent
- **02 Where it went** — category ranking with month-over-month change, top line items, category → line-item treemap, a keyword overlay that decodes *Bills & Fees* into Housing, Health, Vehicle, Utilities, Fitness, Insurance, People (toggle DECODED / RAW)
- **03 Rhythm** — cumulative spend vs an editable pace line (defaults to your trailing 3-month average), calendar heatmap, weekday / day-of-month / hour profiles
- **04 Trend** — monthly stacked bars, savings rate with 3-month average, cumulative kept / parked / owed, category sparklines
- **05 Ledger** — owed to you, out-of-character spends, recurring items, full searchable ledger with notes

## Bucket rules

| Bucket | Rule |
|---|---|
| Transfers | Category `Balance Correction` — excluded |
| Income | `income = true` and category `Income` |
| Spend | everything else except parked / owed |
| Parked | Category `Savings` |
| Owed to you | Categories `Loan`, `Refundable` |
| Kept | Income − Spend |
| Unspent | Income − Spend − Parked − Owed |

## Themes

**INK** (default) and **NOIR**. Your choice is remembered in this browser.

---

Built as plain HTML, CSS and JavaScript. Fonts: TeX Gyre Heros (GUST Font License) and Space Grotesk (SIL OFL).
