# Devyansh's Pit Wall · Your Personal F1 2026 Dashboard 🏎️🏁

🚀 **[View Live Demo](https://f1-dashboard-sepia.vercel.app/)**

Welcome to the **Pit Wall** — a fast, premium, and broadcaster-quality personal Formula 1 dashboard.

This project distills the most critical information of a bustling race weekend into a single, beautifully designed dashboard. The main dashboard needs no backend or database, so it is light enough to open anywhere and instantly gives you an overview of the 2026 season.

## 🌟 Key Features

*   **Live Race Countdown**: A precision countdown tracking the exact days, hours, minutes, and seconds until the lights go out for the next Grand Prix.
*   **Driver & Constructor Standings**: The current driver and constructor championship battle visualized in real-time-ish fashion.
*   **The 22-Round Calendar**: A horizontal progress strip tracking past, current, and upcoming races alongside race winners and flag emojis.
*   **Paddock Intel**: Handpicked dynamic news and paddock information presented in an editorial magazine design format.
*   **Personalization Highlights**: Quickly see stats like the fastest laps, fastest pit stops, and personal favorites right at the top.
*   **Driver Profiles** (`drivers.html`): A searchable grid of driver bio cards, served by the optional backend below.

## 🛠️ Technology Stack

*   **HTML5** for raw accessible structure
*   **Vanilla CSS3** for modern, dynamic aesthetics and layout styling
*   **Vanilla JavaScript** for handling the live countdown timers, visual micro-animations, and routing logic
*   **Node.js + Express + SQLite** (optional) for the driver profiles API in `backend/`

## 🚀 How to Use

Because it doesn't run on any framework, launching your Pit Wall is simple!

1. Clone or download this repository.
2. Open `index.html` in any modern web browser (Edge, Chrome, Firefox, etc.).
3. Enjoy the aesthetic race data.

### Driver profiles backend (optional)

> **Note:** the backend is not deployed with the live demo, so the Drivers page only works when you run it locally.

```bash
npm install
npm run seed    # builds backend/f1_dashboard.db from the Jolpica F1 API
npm start       # serves the API at http://localhost:3000/api
```

Then open `drivers.html`. With the server running, `python test_api.py` checks the API.

*Lights out and away we go!*
