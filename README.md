# Watched — A Decade of Netflix

A CRM-style dashboard of 6,968 Netflix plays (Aug 2016 → Jul 2026), built as a zero-dependency static site with an Apple-style aesthetic: floating glass cards, dynamic charts, poster artwork, dark mode, and full mobile optimization.

## What's inside

| File | Purpose |
|---|---|
| `index.html` | App shell — Overview, Library, and History views |
| `styles.css` | Apple-aesthetic design system (glassmorphism, dark mode, responsive) |
| `app.js` | Data engine, charts, search/filter/sort, poster loader, detail modal |
| `data.json` | All 6,968 plays (date, title, season, episode, type) |
| `netflix_history.csv` | Same data as a clean CSV for reference |

## Features

- **Overview** — stat cards (total plays, streaks, biggest binge day) plus five charts: monthly activity, shows vs. movies, plays by year, top shows, day-of-week.
- **Library** — every show and movie as a poster card with search, All/Shows/Movies filter, and sorting. Artwork lazy-loads from the iTunes Search API (no key needed) and caches in the browser.
- **History** — the full searchable, paginated log of all 6,968 plays.
- **Detail modal** — tap any title for its complete watch log.
- **Mobile-first** — responsive grid, bottom-sheet modals, safe-area insets, touch-friendly controls.
- **Dark mode** — follows system preference, manual toggle included.

## Deploy to Cloudflare Pages

1. Push this folder to GitHub:
   ```bash
   git init
   git add .
   git commit -m "Netflix history dashboard"
   git branch -M main
   git remote add origin https://github.com/AaronPilk/Netflix-history.git
   git push -u origin main
   ```
2. In the Cloudflare dashboard: **Workers & Pages → Create → Pages → Connect to Git** → select `AaronPilk/Netflix-history`.
3. Build settings: **Framework preset: None**, build command **(leave empty)**, output directory **`/`**.
4. Deploy. Add a custom `.dev` domain under **Custom domains** if desired.

No build step, no environment variables, no server.

## Updating the data

Replace `data.json` (and optionally `netflix_history.csv`) with fresh exports and push — Cloudflare redeploys automatically.

`data.json` format:

```json
{ "records": [["2026-07-19", "Suits", "Season 7", "Mudmare", 0], ...] }
```

`records`: `[dateISO, title, season, episode, isMovie(0|1)]`, newest first.
