# webapp: Lyn Painter Book Hunt

## Project Overview
- **Name**: webapp (Lyn Painter Book Hunt)
- **Goal**: A 3D treasure hunt, viewed from an angled follow camera. Each book is one level. Walk around four zones and collect the four Lyn Painter books. Books hide in different spots each game.
- **Features**:
  - Main menu on load: pick which book to look for first. The other books follow in their default order. The menu reopens from the Menu button, the Esc key, or the win screen.
  - Four separate areas, each built as a 3D scene with Three.js: Campsite, Hockey Rink, Autumn Park, Restaurant
    - Hedge rows and a pine wall split the areas. Sand gates let you walk between them (campsite to rink, campsite to park, park to restaurant).
    - Scenery: distant mountains with snowy caps, drifting clouds, rocks, bushes, flower patches, lamp posts, a rink scoreboard, a diner sign and potted plants.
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

## Levels
The menu sets the first book. The other three follow in their default order. Only the current level's book can be found, shaken out, or picked up. Each level starts at its own area's spawn point.

| Level | Book | Zone | Hiding Spot (changes each game) |
|-------|------|------|--------------------------------|
| 1 | Better Than the Movies (yellow) | Campsite (top-left) | A random tent |
| 2 | Fake Skating | Hockey Rink (top-right) | A random goal's net |
| 3 | Trust Fall (orange) | Autumn Park (bottom-left) | A random tree (shake it to see if the book falls) |
| 4 | The Do-Over (pink) | Restaurant (bottom-right) | A random back-wall cabinet |

- Finishing a level shows a "Level N complete!" card. "Next level" moves you to the next zone's start point.
- Getting busted restarts only the current level. Books already found stay found.
- Finishing the last level shows the win screen. "Main menu" opens the menu so you can pick a book to start a new game with new hiding spots.

## URLs
- **Local dev**: http://localhost:3000/
- **Sandbox preview**: https://3000-sbx-dc691123ac3c9a93f12f29af260e77ae.sandbox.westus2-prod.sspark.ai/
- **GitHub**: https://github.com/lschneiderhehehehehe/Lyn-painter-book-hunt
- **Production**: not deployed

## Entry Points
- `GET /`: the game page (Hono JSX renderer)
- Three.js r158 is loaded from the jsDelivr CDN (`https://cdn.jsdelivr.net/npm/three@0.158.0/build/three.min.js`), not from `/static/`
- `GET /static/render3d.js?v=10`: Three.js scene, models, lights, camera, scenery
- `GET /static/game.js?v=10`: game rules, menu, movement, collision, pickups, AI (no drawing code)
- `GET /static/style.css?v=10`: HUD, menu, and layout styles

Bump the `?v=` numbers in `src/index.tsx` and `src/renderer.tsx` whenever the static files change, so browsers do not reuse old copies.

## Data Architecture
- **Data Models**: Zones, books, tents, trees, cabinets, tables, NPCs, and pucks are static or in-memory arrays in `public/static/game.js`. Per-game hiding is set by `placeHidden()`.
- **Rendering**: `public/static/render3d.js` reads the world through `window.HuntWorld` and maps world (x, y) to 3D (X = x, Z = y). It builds meshes once and updates them every frame.
- **Storage Services**: None. Progress resets on reload, so no server storage is needed.
- **Data Flow**: Keyboard or touch input moves the player. Each frame updates NPCs, pucks, and alert timers. Then it checks pickups, searches, catches, and the compass direction.

## User Guide
1. On load, the main menu asks which book to look for first. Click a book to start. Press Esc or the Menu button to come back here.
2. Move with the arrow keys or WASD (or the on-screen d-pad on touch devices). The camera follows you in 3D. Use the gates in the hedges to move between areas.
3. Follow the compass arrow to the nearest book.
4. Stand next to a tent, tree, or cabinet and press **E** or **Space** (or the on-screen action button) to search it. Press **Esc** to leave a tent.
5. Avoid rangers (campsite), goalies and skaters (rink), and waiters (restaurant). Touching them restarts the level. Campers only alert the rangers.
6. Find the book for the current level to finish it, then press "Next level". Find all four to win. "Main menu" starts a new hunt with new hiding spots.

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
- **Tech Stack**: Hono + JSX, Vite, Three.js (r158, CDN), vanilla JavaScript
- **Last Updated**: 2026-12-14 (main menu, area walls, more 3D scenery)

## Features Not Yet Implemented
- Sound effects and music
- Saving progress between sessions
- Pickup animations and particles
- Mobile layout polish and orientation handling
- Stuck-recovery for rangers that get caught on walls
- Self-hosted Three.js (currently loaded from the jsDelivr CDN)
- Real character models and animations (current characters are simple built shapes)
- Mountains and clouds are distant backdrops only. The camera does not show much of them, and they have not been checked in a full playthrough
- The restaurant and rink AI are simple. Waiters and fans do not react to the player beyond the touch or sight rules above.

## Recommended Next Steps
- Playtest the menu, the level flow, and the 3D view, then tune balance
- Add a progress save so a player can resume a hunt after reloading
- Play through levels 3 and 4 end to end in a headless test (only reachability and the level-1 flow are checked so far)
- Add a short intro card explaining the premise and controls
- Add sound effects for pickups, searches, and pucks
- Add a save to localStorage so a hunt can resume
- Deploy to Cloudflare Pages once the user approves
