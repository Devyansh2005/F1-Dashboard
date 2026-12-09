# Devyansh's Pit Wall · Your Personal F1 Dashboard 🏎️🏁

🚀 **[View Live Demo](https://f1-dashboard-sepia.vercel.app/)**

Welcome to the **Pit Wall** — a fast, premium, and broadcaster-quality personal Formula 1 dashboard.

Everything on the site is built from live data, so it **updates itself**: no editing HTML after a race. It refreshes every 20 minutes normally, every 3 minutes during a race weekend, and whenever you come back to the tab.

## 🌟 Pages & Features

### Dashboard (`index.html`)
*   **Race hero that follows the weekend**: "Up Next" with a countdown to lights out, "This Weekend" counting down to the next session, "Race Live" during the Grand Prix, and the champion once the season is over (it switches to next year's opener as soon as that calendar is published).
*   **Weekend schedule in your time zone** with an **Add to calendar** (.ics) button.
*   **Season calendar strip** with every round, winners and sprint weekends; click a round for the 3D broadcast lap or satellite view of the circuit.
*   **Driver & Constructor standings**, **last race podium**, **live paddock news** (Motorsport.com), a **stats ribbon** and a **ticker**.
*   **★ Favourite driver** picker: highlighted everywhere and tracked in the stats and ticker (saved in your browser).

### Standings (`standings.html`)
Full driver and constructor tables plus a **points progression chart** (top 5 + your favourite, with hover details).

### Calendar (`calendar.html`)
Every round as a card: status, winner, full session schedule in your time zone, per-round and whole-season **.ics export**, filters (upcoming / completed / sprint) and any season back to 1950.

### Results (`results.html`)
Race, qualifying and sprint classifications for any round of any season, with key numbers (winner, pole, fastest lap, biggest gainer, retirements) and places gained or lost.

### Drivers (`drivers.html`)
Searchable, sortable driver grid from live data. Profiles show bio details, **live career wins and podiums**, and a **race-by-race strip** of this season's finishes.

## 🛠️ How it works

*   **No build step, no framework:** plain HTML, CSS and JavaScript, deployable as static files (Vercel).
*   **Data:** [Jolpica F1 API](https://github.com/jolpica/jolpica-f1) (Ergast-compatible) and the Motorsport.com RSS feed via rss2json.
*   `assets/js/f1-data.js`: the data layer. Requests are queued and spaced out to respect the API's rate limit, cached in `localStorage` (pages paint instantly from cache), and a failed request falls back to the last saved copy.
*   `assets/js/f1-ui.js`: shared helpers (team colours, flags, race-weekend logic, favourites, site nav, .ics export).
*   `assets/js/driver-bios.js`: bio details the API doesn't provide (birthplace, height, helmet…). Edit freely.
*   three.js is only downloaded when you open a circuit, and its animation stops when the modal closes.

## 🚀 Run it locally

Serve the folder with any static server, for example:

```bash
npx serve .
```

Then open the printed URL. (Opening `index.html` straight from disk mostly works too, but a local server matches the deployed site.)

### Legacy backend (optional)

`backend/` holds the old Express + SQLite driver API. The site no longer needs it, since the Drivers page now reads live data directly. It still runs if you want it:

```bash
npm install
npm run seed    # builds backend/f1_dashboard.db from the Jolpica F1 API
npm start       # serves the API at http://localhost:3000/api
```

With the server running, `python test_api.py` checks the API.

*Lights out and away we go!*
