# Tesoro — personal finance, in six views

A local-first personal finance workspace for **Cashew** CSV exports. One static page. No server, no account, no tracking, no build step.

**This public copy ships with no data.** Drop a Cashew CSV and everything is parsed, stored and calculated in this browser (IndexedDB, falling back to localStorage). Nothing is uploaded.

## Use

1. In Cashew: export your transactions as CSV.
2. Drop the CSV on the opening screen.
3. Optional: open **Balances** and enter cash in bank, a cash buffer, investments (value and amount invested), receivables and card due. These manual marks power safe-to-spend, the projection and net worth. They stay in this browser.
4. Optional: drop a companion **bank reconciliation ledger CSV** in **Books** to verify every bank debit against Cashew, see partner credits and review what is left open.
5. Re-export each month → **DATA / IMPORT** → drop → review the preview → replace or merge. The last five datasets are kept as snapshots you can restore; **EXPORT BACKUP** saves one JSON file with transactions, manual balances, goals and settings.

## The six views

- **Now** — safe-to-spend from your bank balance after buffer, card due and recurring bills still to land; spending pace against your 3-month average; this month's statement; top categories; latest activity.
- **Horizon** — a 90-day projected daily balance built from cash, expected income, recurring obligations, baseline variable spend and goals; lowest point and first dip below buffer; goals with monthly set-asides and ETA.
- **Lab** — change one thing (a one-off purchase, monthly income or monthly spend) and compare the branch with the base case.
- **Books** — accounts, closing balances, the bank↔Cashew reconciliation identity, rows by outcome and a review queue. Works with Cashew alone; the companion ledger unlocks the full engine.
- **Wealth** — net worth, composition, an investments bridge (net contributions → manual mark), monthly net contribution flows, receivables from Cashew and source notes.
- **Review** — the month in full: flow, categories, treemap, decoded Bills & Fees, rhythm, trend, anomalies, recurring items and the searchable ledger.

## Bucket rules

| Bucket | Rule |
|---|---|
| Transfer | Category `Balance Correction` — excluded |
| Income | `income = true` and category `Income` |
| Spend | everything else — any category not listed below |
| Invested | Category `Investments` — moves to Wealth, not spending |
| Saved | Category `Savings` |
| Owed | Categories `Loan`, `Refundable` |
| Kept | Income − Spend |

Legacy rows before a date you set in Balances can be hidden from verified books.

## Keys

- `[` / `]` previous / next month (Review)
- `/` search the ledger (Review)
- `Esc` closes drawers, dialogs and edits

## Themes

**INK** (default) and **NOIR**. Remembered in this browser.

## Privacy

Everything is local. Clearing this browser's site data removes it; export a backup first. The companion bank ledger format is the CSV written by a reconciliation script with columns `bank_ref, bank, date, amount, balance, flag, outcome, cashew_refs, credit_refs, paired_ref, added_ref, review, narration`.

---

Built as plain HTML, CSS and JavaScript. Fonts: TeX Gyre Heros (GUST Font License) and Space Grotesk (SIL OFL).
