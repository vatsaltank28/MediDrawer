# MediDrawer

An offline inventory app for the browser that shows where each medicine bottle sits in four drawers. It has no backend: all data stays in this browser's IndexedDB.

## Run
    npm install          # once, needs internet
    npm run dev          # http://localhost:5173
    npm run build        # static site in dist/ (works from any static host or folder server)
    npm run preview      # serve dist/ locally

## First-time setup
1. Drawers → Layout: add sections (S1 = front), rows, and positions per row. Then Save.
2. Drawers → Photograph: take a photo of the drawer, pick a row, and tap the first and last bottle. Fix single positions if needed.
3. Add bottle: enter the name, potency and bottle size, then tap the empty position on the drawer map. The form stays on the same drawer for the next bottle.
4. Backup → Full backup (ZIP). Do this regularly.

Location code format: `D{drawer}-S{section}-R{row}-P{position}`, e.g. `D2-S1-R3-P7`.
CSV alternative names are separated by `|`.
Sections, rows and positions that a CSV import needs but the drawer lacks are added automatically (the preview lists them).
