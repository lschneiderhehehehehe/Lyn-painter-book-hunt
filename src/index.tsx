import { Hono } from 'hono'
import { renderer } from './renderer'

const app = new Hono()

app.use(renderer)

app.get('/', (c) => {
  return c.render(
    <main id="game-root">
      <canvas id="game-canvas" aria-label="Treasure hunt game world"></canvas>

      <header id="hud-top">
        <h1 id="game-title">Lyn Painter Book Hunt</h1>
        <div id="compass" aria-live="polite">
          <div id="compass-dial">
            <div id="compass-arrow"></div>
          </div>
          <span id="compass-distance">Searching...</span>
        </div>
      </header>

      <aside id="hud-side">
        <h2>Find the books</h2>
        <ul id="book-chips"></ul>
      </aside>

      <div id="zone-banner" role="status"></div>
      <div id="toast" role="status"></div>
      <div id="prompt" role="status"></div>

      <button type="button" id="action-btn" aria-label="Search or interact (E)">Search (E)</button>
      <button type="button" id="menu-btn" aria-label="Open the main menu (Esc)">Menu</button>

      <section id="tent-panel" aria-live="polite">
        <div class="overlay-card">
          <h2 id="tent-title"></h2>
          <p id="tent-text"></p>
          <button type="button" id="tent-exit-btn">Step out</button>
        </div>
      </section>

      <section id="level-screen" aria-live="assertive">
        <div class="overlay-card level-card">
          <h2 id="level-title"></h2>
          <p id="level-text"></p>
          <button type="button" id="level-next-btn">Next level</button>
        </div>
      </section>

      <section id="busted-overlay" aria-live="assertive">
        <div class="overlay-card busted-card">
          <h2>Busted!</h2>
          <p id="busted-text"></p>
          <p class="busted-sub">Back to the start...</p>
        </div>
      </section>

      <div id="dpad" aria-label="Touch controls">
        <button type="button" class="dpad-btn dpad-up" data-dir="up" aria-label="Up">&#9650;</button>
        <button type="button" class="dpad-btn dpad-left" data-dir="left" aria-label="Left">&#9664;</button>
        <button type="button" class="dpad-btn dpad-right" data-dir="right" aria-label="Right">&#9654;</button>
        <button type="button" class="dpad-btn dpad-down" data-dir="down" aria-label="Down">&#9660;</button>
      </div>

      <section id="win-screen" aria-live="assertive">
        <div id="win-card">
          <h2>You found them all!</h2>
          <p>All four Lyn Painter books are in your hands. Happy reading.</p>
          <button type="button" id="restart-btn">Main menu</button>
        </div>
      </section>

      <section id="menu-screen" aria-labelledby="menu-title">
        <div class="menu-card">
          <h2 id="menu-title">Lyn Painter Book Hunt</h2>
          <p class="menu-intro">Four books are hidden in four areas: the campsite, the hockey rink, the autumn park and the restaurant. Choose the book you want to look for first. The others follow in order.</p>
          <div id="menu-books" class="menu-books"></div>
          <p class="menu-note">Picking a book starts a new hunt.</p>
          <div class="menu-actions">
            <button type="button" id="menu-resume-btn">Keep hunting</button>
          </div>
          <p class="menu-controls">Move: arrow keys or WASD. Search: E or Space. Menu: Esc.</p>
        </div>
      </section>

      <script src="https://cdn.jsdelivr.net/npm/three@0.158.0/build/three.min.js"></script>
      <script src="/static/render3d.js?v=10"></script>
      <script src="/static/game.js?v=10"></script>
    </main>,
    { title: 'Lyn Painter Book Hunt' }
  )
})

export default app
