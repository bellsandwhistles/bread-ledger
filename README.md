# The Bread Ledger

A private-by-default production journal for a home bakery. It scales recipes, records fermentation and batch notes, tracks customer pickups and payments, calculates starter feedings and ingredient margins, and exports complete backups.

## Features

- Six preloaded sourdough and enriched-dough recipes
- Recipe scaling by yield, available starter, or available flour
- 96 g default bun weight with even-yield rounding
- Batch journal with stage, dough temperature, growth, notes, and compressed photos
- Starter feeding calculator
- Multi-item customer orders with pickup or delivery details, fees, payment method, notes, and contact information
- Ingredient cost and per-piece margin calculator
- Recipe-specific active labor cost using a reusable hourly rate
- Separately scaled challah glaze included in recipe costs without changing dough weight
- Saved single-roll and bundle pricing with margin comparisons
- Order-level extras and tips, including amounts added after pickup
- Recipe-specific starting labor estimates (30–60 active minutes) that remain fully adjustable
- JSON backup and restore
- Installable progressive web app with offline support

All bakery records stay in the visitor's browser. The hosted site has no account, analytics, database, or customer-data upload.

## Run locally

```bash
python3 -m http.server 4173
```

Open <http://127.0.0.1:4173/>.

## Test

```bash
node --test
```

## Publish

This repository is designed to be served directly from the repository root with GitHub Pages.

## Original prototype

Version 2 was rebuilt from the original single-file `bread-ledger.html` prototype, preserving its recipes and core workflow while adding a responsive interface, safer rendering, structured source files, tests, migration support, installation, and offline use.
