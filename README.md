# Terra Incognita — Grand Cartographic Geography Expedition

An Age-of-Exploration geography game featuring an interactive 3D orthographic antique globe, 5,020+ verified geography questions across all 195 UN-recognized sovereign countries, a shared Daily Challenge with an animated ocean-crossing percentile tracker, Solo & Group Multiplayer modes, and optional Live Gemini AI question generation.

## Features

- **3D Antique Spinning Globe**: Built with bundled `d3-geo`, `topojson-client`, and Natural Earth 110m map data — spins, decelerates onto a randomly chosen country, zooms in with a brass reticle, and traces your 7-stop expedition route.
- **5,020+ Verified Questions**: Covers all 195 sovereign countries (22–30 questions each) plus Antarctic regions and territories across 4 topics (*Capitals*, *Water*, *Landforms*, *Borders*) and 4 difficulties (*Easy*, *Medium*, *Hard*, *Expert*).
- **Daily Challenge**: Shared date-seeded 7-stop global voyage (1 attempt/day) with a 30-second chronometer (100 pts/question, −3 pts/sec) and an animated sailboat ocean crossing showing your percentile against other players.
- **Unlimited Mode (Solo & Group)**:
  - **Solo**: Choose continent/global scope, question topics, and difficulty, with a 5-second reading countdown before the 30-second timer starts.
  - **Group Multiplayer**: Host or join via a 6-character room code, choose *Same for All* or *Different Each* questions, optionally host in Leaderboard-Only display mode, and advance in lockstep once all players answer.
- **Endless Question Bank & Live Gemini AI**: Tracks seen questions in `localStorage`, procedurally synthesizes fresh questions when needed, and optionally generates live unique questions via Gemini 2.5 Flash across Solo, Daily Challenge (cached once per day on the server), and Group Mode.
- **Explorer's Passport & Daily Streak**: Tracks consecutive Daily Challenge streaks, stamps all 195 sovereign countries as you answer them correctly (`✦ New Passport Stamp!`), and shows cross-mode accuracy by continent and question topic with a filterable 195-country atlas.

## Running Locally

Requires Ruby (included on macOS) — no `node` or `npm` installation needed.

```bash
./start.sh
# or specify a custom port:
ruby server.rb 8092
```

Then open [http://localhost:8092](http://localhost:8092) in your browser.

### Optional: Live Gemini AI Questions

- **In-browser**: Click **✨ Endless Bank** on the start screen and paste a Gemini API key (stored locally in `localStorage`).
- **Server-wide (for shared Daily Challenge & Group Mode)**:
  ```bash
  GEMINI_API_KEY="your-api-key" ruby server.rb 8092
  ```
