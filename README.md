# webapp: Lyn Painter Book Hunt

## Project Overview
- **Name**: webapp (Lyn Painter Book Hunt)
- **Goal**: A 2D top-down treasure hunt. Walk around four zones and collect the four Lyn Painter books. Books hide in different spots each game.
- **Features**:
  - Four zones, each drawn on canvas: Campsite, Hockey Rink, Autumn Park, Restaurant
  - Compass that points to the nearest uncollected book, with a distance hint
  - Book checklist HUD, zone banners, and pickup toasts
  - Hidden books that are found by searching (E or Space). Tents, tree shakes, and cabinets are searched this way
  - Randomized hiding each game:
    - Better Than the Movies is in a random tent
    - Fake Skating is in a random goal (left or right)
    - Trust Fall is in a random tree
    - The Do-Over is in a random back-wall cabinet
  - Campsite: fairy lights, fireflies, campers, rangers, log benches, and extra pines
    - Campers do not restart the game. A camper who spots you alerts the rangers, who chase you for a while.
    - Rangers restart the game if they touch you or see you in their vision cone.
  - Hockey Rink: two goalies (one per goal), skaters in burgundy jerseys (Richie, Zeus, Kyle), pucks you can hit, and fans in the stands
    - Skaters and goalies restart the game if they touch you
  - Autumn Park: a city skyline behind the park, a path around the heart-shaped lake, and 13 trees
  - Restaurant: 10 scattered tables with some seated diners, 5 waiters, a purple unicorn cake on the back table, and back-wall cabinets
    - Waiters restart the game if they touch you
  - Collision with trees, tents, tables, walls, the city, and the heart-shaped lake
  - Win screen with a "Hunt again" button
  - Keyboard (arrows or WASD) and on-screen d-pad for touch devices

## Books and Zones
| Book | Zone | Hiding Spot (changes each game) |
|------|------|--------------------------------|
| Better Than the Movies (yellow) | Campsite (top-left) | A random tent |
| Fake Skating | Hockey Rink (top-right) | A random goal's net |
| Trust Fall (orange) | Autumn Park (bottom-left) | A random tree (shake it to see if the book falls) |
| The Do-Over (pink) | Restaurant (bottom-right) | A random back-wall cabinet |

## URLs
- **Local dev**: http://localhost:3000/
- **Sandbox preview**: https://3000-sbx-dc691123ac3c9a93f12f29af260e77ae.sandbox.westus2-prod.sspark.ai/
- **GitHub**: https://github.com/lschneiderhehehehehe/Lyn-painter-book-hunt
- **Production**: not deployed

## Entry Points
- `GET /`: the game page (Hono JSX renderer)
- `GET /static/game.js?v=6`: game logic (canvas rendering, movement, collision, pickups, AI)
- `GET /static/style.css?v=6`: HUD and layout styles

Bump the `?v=` numbers in `src/index.tsx` and `src/renderer.tsx` whenever the static files change, so browsers do not reuse old copies.

## Data Architecture
- **Data Models**: Zones, books, tents, trees, cabinets, tables, NPCs, and pucks are static or in-memory arrays in `public/static/game.js`. Per-game hiding is set by `placeHidden()`.
- **Storage Services**: None. Progress resets on reload, so no server storage is needed.
- **Data Flow**: Keyboard or touch input moves the player. Each frame updates NPCs, pucks, and alert timers. Then it checks pickups, searches, catches, and the compass direction.

## User Guide
1. Move with the arrow keys or WASD (or the on-screen d-pad on touch devices).
2. Follow the compass arrow to the nearest book.
3. Stand next to a tent, tree, or cabinet and press **E** or **Space** (or the on-screen action button) to search it. Press **Esc** to leave a tent.
4. Avoid rangers (campsite), goalies and skaters (rink), and waiters (restaurant). Touching them restarts the game. Campers only alert the rangers.
5. Collect all four books to win. Use "Hunt again" to play again. The books will be in different spots.

## Development
```txt
npm install
npm run build
pm2 start ecosystem.config.cjs   # or: npx wrangler pages dev dist --ip 0.0.0.0 --port 3000
```
Note: this project does not yet have `ecosystem.config.cjs`. Use `pm2 start "npx wrangler pages dev dist --ip 0.0.0.0 --port 3000" --name webapp` for now. The sandbox PM2 process is named `webapp`.

## Deployment
- **Platform**: Cloudflare Pages (planned)
- **Status**: Built and running locally on PM2. Pushed to GitHub `main`. Not deployed to Cloudflare. A deploy needs the user's approval.
- **Tech Stack**: Hono + JSX, Vite, Canvas 2D, vanilla JavaScript
- **Last Updated**: 2026-12-04

## Features Not Yet Implemented
- Sound effects and music
- Saving progress between sessions
- Pickup animations and particles
- Mobile layout polish and orientation handling
- Stuck-recovery for rangers that get caught on walls
- The restaurant and rink AI are simple. Waiters and fans do not react to the player beyond the touch or sight rules above.

## Recommended Next Steps
- Playtest the round 4 changes (second goalie, random net, city and lake path, cabinets, camper alerts) and fix any balance or visual issues
- Add a short intro card explaining the premise and controls
- Add sound effects for pickups, searches, and pucks
- Add a save to localStorage so a hunt can resume
- Deploy to Cloudflare Pages once the user approves
