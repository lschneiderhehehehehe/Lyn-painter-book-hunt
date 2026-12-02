# webapp: Lyn Painter Book Hunt

## Project Overview
- **Name**: webapp (Lyn Painter Book Hunt)
- **Goal**: A 2D top-down treasure hunt. Walk around four areas and collect the four Lyn Painter books.
- **Features**:
  - Four zones, each with a themed scene drawn on canvas
  - Compass that points to the nearest uncollected book, with a distance hint
  - Book checklist HUD, zone name banners, and pickup toasts
  - Collision with trees, tents, tables, walls, and the heart-shaped lake
  - Win screen with a "Hunt again" button
  - Keyboard (arrows or WASD) and on-screen d-pad for touch devices

## Books and Zones
| Book | Zone | Scene |
|------|------|-------|
| Better Than the Movies | Campsite (top-left) | Tents, campfire, logs, pines |
| Fake Skating | Hockey Rink (top-right) | Ice rink with boards, face-off circles, nets |
| Trust Fall | Autumn Park (bottom-left) | Fall trees, a heart-shaped lake, a park bench |
| The Do-Over | Restaurant (bottom-right) | Checkered floor, counter, tables, side door |

## URLs
- **Local dev**: http://localhost:3000/
- **Production**: not deployed yet

## Entry Points
- `GET /`: the game page (Hono JSX renderer)
- `GET /static/game.js`: game logic (canvas rendering, movement, collision, pickups)
- `GET /static/style.css`: HUD and layout styles

## Data Architecture
- **Data Models**: Books and zones are static arrays in `public/static/game.js`. Progress lives in memory on the client.
- **Storage Services**: None. Progress resets on reload, so no server storage is needed.
- **Data Flow**: Keyboard or touch input moves the player. Each frame checks for book pickups, zone changes, and the compass direction.

## User Guide
1. Move with the arrow keys or WASD (or the on-screen d-pad on touch devices).
2. Follow the compass arrow in the top-right corner to the nearest book.
3. Walk onto a book to collect it. Its entry in the checklist gets crossed off.
4. Collect all four to win. Use "Hunt again" to play again.

## Development
```txt
npm install
npm run build
pm2 start ecosystem.config.cjs   # or: npx wrangler pages dev dist --ip 0.0.0.0 --port 3000
```

## Deployment
- **Platform**: Cloudflare Pages
- **Status**: Built and running locally. Not yet deployed.
- **Tech Stack**: Hono + JSX, Vite, Canvas 2D, vanilla JavaScript
- **Last Updated**: 2026-12-02

## Features Not Yet Implemented
- Sound effects and music
- Saving progress between sessions
- Pickup animations and particles
- Mobile layout polish and orientation handling

## Recommended Next Steps
- Add a short intro card explaining the premise
- Add sound effects for pickups and footsteps
- Add a save to localStorage so a hunt can resume
- Deploy to Cloudflare Pages once the user approves
