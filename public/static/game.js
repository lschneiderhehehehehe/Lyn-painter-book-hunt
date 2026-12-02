(function () {
  'use strict';

  // ---------- Constants ----------
  var WORLD_W = 1600;
  var WORLD_H = 1200;
  var PLAYER_R = 13;
  var PLAYER_SPEED = 190;
  var PICKUP_R = 38;

  // ---------- DOM ----------
  var canvas = document.getElementById('game-canvas');
  var ctx = canvas.getContext('2d');
  var arrowEl = document.getElementById('compass-arrow');
  var distanceEl = document.getElementById('compass-distance');
  var bannerEl = document.getElementById('zone-banner');
  var toastEl = document.getElementById('toast');
  var winEl = document.getElementById('win-screen');
  var chipsEl = document.getElementById('book-chips');
  var restartBtn = document.getElementById('restart-btn');
  var dpadEl = document.getElementById('dpad');

  var viewW = 0;
  var viewH = 0;
  var dpr = 1;
  var time = 0;
  var currentZoneId = null;
  var bannerTimer = null;
  var toastTimer = null;
  var winTimer = null;

  // ---------- Helpers ----------
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function roundRectPath(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function fillRound(x, y, w, h, r, color) {
    roundRectPath(x, y, w, h, r);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function circle(x, y, r, color) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  function triangle(x1, y1, x2, y2, x3, y3, color) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  // Heart-shaped lake polygon (parametric heart, y flipped for canvas)
  function makeHeart(cx, cy, s) {
    var pts = [];
    var N = 120;
    for (var i = 0; i < N; i++) {
      var t = (i / N) * Math.PI * 2;
      var x = 16 * Math.pow(Math.sin(t), 3);
      var y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      pts.push({ x: cx + x * s, y: cy - y * s });
    }
    return pts;
  }

  function pointInPoly(x, y, pts) {
    var inside = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) {
        inside = !inside;
      }
    }
    return inside;
  }

  function distSeg(px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay;
    var l2 = dx * dx + dy * dy;
    var t = l2 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
    var cx = ax + t * dx - px, cy = ay + t * dy - py;
    return Math.sqrt(cx * cx + cy * cy);
  }

  function distToPolyEdges(x, y, pts) {
    var m = Infinity;
    for (var i = 0; i < pts.length; i++) {
      var j = (i + 1) % pts.length;
      var d = distSeg(x, y, pts[i].x, pts[i].y, pts[j].x, pts[j].y);
      if (d < m) m = d;
    }
    return m;
  }

  // ---------- World data ----------
  var ZONES = [
    { id: 'camp', name: 'Campsite', x: 0, y: 0, w: 780, h: 580 },
    { id: 'rink', name: 'Hockey Rink', x: 820, y: 0, w: 780, h: 580 },
    { id: 'park', name: 'Autumn Park', x: 0, y: 620, w: 780, h: 580 },
    { id: 'diner', name: 'Restaurant', x: 820, y: 620, w: 780, h: 580 }
  ];

  var BOOKS = [
    { id: 'movies', title: 'Better Than the Movies', initial: 'B', zone: 'camp', x: 560, y: 478, color: '#e4572e', found: false },
    { id: 'skating', title: 'Fake Skating', initial: 'F', zone: 'rink', x: 1340, y: 170, color: '#2a9df4', found: false },
    { id: 'trust', title: 'Trust Fall', initial: 'T', zone: 'park', x: 390, y: 1008, color: '#7e57c2', found: false },
    { id: 'doover', title: 'The Do-Over', initial: 'D', zone: 'diner', x: 1230, y: 910, color: '#f0b429', found: false }
  ];

  var CAMP = {
    pines: [[40, 40], [160, 30], [700, 40], [745, 200], [40, 500], [200, 540], [690, 500]],
    tents: [
      { x: 120, y: 120, w: 120, h: 92, color: '#e05d5d' },
      { x: 430, y: 90, w: 110, h: 84, color: '#f2c14e' },
      { x: 560, y: 330, w: 120, h: 90, color: '#5aa9e6' }
    ],
    fire: { x: 340, y: 330 },
    log: { x: 250, y: 420, w: 110, h: 24 }
  };

  var RINK = {
    boards: { x: 850, y: 30, w: 720, h: 540 },
    ice: { x: 864, y: 44, w: 692, h: 512 }
  };

  var PARK = {
    lake: { cx: 390, cy: 830, s: 9 },
    bench: { x: 390, y: 1046 },
    trees: [
      [60, 680, 0], [190, 1000, 1], [700, 670, 2], [690, 960, 3],
      [70, 1110, 0], [720, 1140, 1], [560, 1080, 2]
    ],
    palette: ['#e4572e', '#f29c38', '#c0392b', '#f7c948']
  };

  var DINER = {
    tables: [
      [930, 820], [1080, 820], [1230, 820], [1380, 820],
      [930, 1000], [1080, 1000], [1230, 1000], [1380, 1000]
    ],
    counter: { x: 860, y: 660, w: 700, h: 48 }
  };

  var LAKE_PTS = makeHeart(PARK.lake.cx, PARK.lake.cy, PARK.lake.s);
  var LEAF_COLORS = ['#e4572e', '#f29c38', '#c0392b', '#f7c948'];

  // Collision solids: {t:'rect'|'circle'|'poly', ...}
  var solids = [];

  function buildSolids() {
    solids.length = 0;
    function rect(x, y, w, h) { solids.push({ t: 'rect', x: x, y: y, w: w, h: h }); }
    function circ(x, y, r) { solids.push({ t: 'circle', x: x, y: y, r: r }); }

    // Campsite
    CAMP.pines.forEach(function (p) { circ(p[0], p[1], 12); });
    CAMP.tents.forEach(function (t) { rect(t.x, t.y + t.h * 0.35, t.w, t.h * 0.65); });
    circ(CAMP.fire.x, CAMP.fire.y, 24);
    rect(CAMP.log.x, CAMP.log.y, CAMP.log.w, CAMP.log.h);

    // Rink: boards with a gate on the left side, goal nets
    rect(850, 30, 720, 14);
    rect(850, 556, 720, 14);
    rect(850, 30, 14, 270);
    rect(850, 340, 14, 216);
    rect(1556, 30, 14, 540);
    rect(864, 280, 12, 40);
    rect(1544, 280, 12, 40);

    // Park: lake, bench and fall trees
    solids.push({ t: 'poly', pts: LAKE_PTS });
    rect(PARK.bench.x - 60, PARK.bench.y, 120, 36);
    PARK.trees.forEach(function (t) { circ(t[0], t[1], 13); });

    // Restaurant: walls with a side door, counter, tables
    rect(820, 620, 780, 16);
    rect(820, 620, 16, 220);
    rect(820, 900, 16, 284);
    rect(1584, 620, 16, 580);
    rect(820, 1184, 780, 16);
    rect(DINER.counter.x, DINER.counter.y, DINER.counter.w, DINER.counter.h);
    DINER.tables.forEach(function (t) { circ(t[0], t[1], 34); });
  }
  buildSolids();

  // ---------- Collision ----------
  function collides(x, y, r) {
    if (x - r < 0 || y - r < 0 || x + r > WORLD_W || y + r > WORLD_H) return true;
    for (var i = 0; i < solids.length; i++) {
      var s = solids[i];
      if (s.t === 'rect') {
        var nx = clamp(x, s.x, s.x + s.w);
        var ny = clamp(y, s.y, s.y + s.h);
        var dx = x - nx, dy = y - ny;
        if (dx * dx + dy * dy < r * r) return true;
      } else if (s.t === 'circle') {
        var cdx = x - s.x, cdy = y - s.y, rr = r + s.r;
        if (cdx * cdx + cdy * cdy < rr * rr) return true;
      } else if (s.t === 'poly') {
        if (pointInPoly(x, y, s.pts || LAKE_PTS)) return true;
        if (distToPolyEdges(x, y, LAKE_PTS) < r) return true;
      }
    }
    return false;
  }

  // ---------- State ----------
  var player = { x: 800, y: 600, facing: 1, walk: 0, moving: false };
  var keys = {};
  var touchKeys = {};
  var leaves = [];

  function resetLeaves() {
    leaves = [];
    var r = rng(99);
    for (var i = 0; i < 45; i++) {
      leaves.push({
        x: 0 + r() * 780,
        y: 620 + r() * 580,
        s: 0.6 + r() * 0.8,
        ph: r() * 6,
        sp: 20 + r() * 25,
        rot: r() * 6,
        col: LEAF_COLORS[i % LEAF_COLORS.length]
      });
    }
  }
  resetLeaves();

  // ---------- Zone & UI helpers ----------
  function zoneAt(x, y) {
    for (var i = 0; i < ZONES.length; i++) {
      var z = ZONES[i];
      if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) return z;
    }
    return null;
  }

  function showBanner(text) {
    bannerEl.textContent = text;
    bannerEl.classList.add('show');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { bannerEl.classList.remove('show'); }, 2000);
  }

  function showToast(text) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
  }

  function renderChips() {
    chipsEl.innerHTML = '';
    BOOKS.forEach(function (b) {
      var li = document.createElement('li');
      li.className = 'book-chip' + (b.found ? ' found' : '');
      var sw = document.createElement('span');
      sw.className = 'book-swatch';
      sw.style.background = b.color;
      var label = document.createElement('span');
      label.textContent = b.found ? b.title + ' \u2713' : b.title;
      li.appendChild(sw);
      li.appendChild(label);
      chipsEl.appendChild(li);
    });
  }

  function allFound() {
    return BOOKS.every(function (b) { return b.found; });
  }

  function showWin() {
    winEl.classList.add('show');
  }

  function hideWin() {
    winEl.classList.remove('show');
  }

  // ---------- Movement ----------
  function moveWithCollision(dx, dy) {
    if (dx) {
      var nx = player.x + dx;
      if (!collides(nx, player.y, PLAYER_R)) player.x = nx;
    }
    if (dy) {
      var ny = player.y + dy;
      if (!collides(player.x, ny, PLAYER_R)) player.y = ny;
    }
  }

  function isDown(dir) {
    return !!(keys[dir] || touchKeys[dir]);
  }

  // ---------- Update ----------
  function update(dt) {
    time += dt;

    var dx = 0, dy = 0;
    if (isDown('left')) dx -= 1;
    if (isDown('right')) dx += 1;
    if (isDown('up')) dy -= 1;
    if (isDown('down')) dy += 1;

    var moving = dx !== 0 || dy !== 0;
    if (dx !== 0 && dy !== 0) {
      dx *= 0.7071;
      dy *= 0.7071;
    }
    player.moving = moving;
    if (moving) {
      player.walk += dt * 12;
      if (dx !== 0) player.facing = dx < 0 ? -1 : 1;
      moveWithCollision(dx * PLAYER_SPEED * dt, dy * PLAYER_SPEED * dt);
    }

    // Book pickups
    BOOKS.forEach(function (b) {
      if (b.found) return;
      var ddx = player.x - b.x, ddy = player.y - b.y;
      if (ddx * ddx + ddy * ddy < PICKUP_R * PICKUP_R) {
        b.found = true;
        renderChips();
        showToast('Found ' + b.title + '!');
        if (allFound()) {
          clearTimeout(winTimer);
          winTimer = setTimeout(showWin, 900);
        }
      }
    });

    // Zone banner
    var z = zoneAt(player.x, player.y);
    var zid = z ? z.id : null;
    if (zid !== currentZoneId) {
      currentZoneId = zid;
      if (z) showBanner(z.name);
    }

    // Compass to nearest unfound book
    updateCompass();

    updateLeaves(dt);
  }

  function updateCompass() {
    var best = null, bestD = Infinity;
    BOOKS.forEach(function (b) {
      if (b.found) return;
      var ddx = b.x - player.x, ddy = b.y - player.y;
      var d = Math.sqrt(ddx * ddx + ddy * ddy);
      if (d < bestD) { bestD = d; best = b; }
    });
    if (!best) {
      arrowEl.style.display = 'none';
      distanceEl.textContent = 'All books found!';
      return;
    }
    arrowEl.style.display = 'block';
    var angle = Math.atan2(best.y - player.y, best.x - player.x) * 180 / Math.PI + 90;
    arrowEl.style.transform = 'rotate(' + angle.toFixed(1) + 'deg)';
    var hint = bestD < 150 ? 'Very close' : (bestD < 400 ? 'Getting warmer' : 'Far away');
    distanceEl.textContent = hint + ': ' + best.title;
  }

  function updateLeaves(dt) {
    for (var i = 0; i < leaves.length; i++) {
      var l = leaves[i];
      l.y += l.sp * dt;
      l.x += Math.sin(time * 1.3 + l.ph) * 12 * dt;
      l.rot += dt;
      if (l.y > 1200) {
        l.y = 620;
        l.x = Math.random() * 780;
      }
    }
  }

  // ---------- Drawing: world ground ----------
  function drawRoad() {
    ctx.fillStyle = '#c9a677';
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    var r = rng(7);
    ctx.fillStyle = 'rgba(120,85,50,0.22)';
    for (var i = 0; i < 300; i++) {
      ctx.fillRect(r() * WORLD_W, r() * WORLD_H, 3, 2);
    }
  }

  function drawCampGround() {
    ctx.fillStyle = '#8fcf7a';
    ctx.fillRect(0, 0, 780, 580);
    var r = rng(11);
    for (var i = 0; i < 140; i++) {
      ctx.fillStyle = r() < 0.5 ? 'rgba(60,120,60,0.25)' : 'rgba(210,255,170,0.25)';
      ctx.fillRect(r() * 780, r() * 580, 4 + r() * 6, 2 + r() * 3);
    }
    ctx.fillStyle = 'rgba(150,110,70,0.35)';
    ctx.beginPath();
    ctx.ellipse(CAMP.fire.x, CAMP.fire.y + 4, 70, 46, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawRinkGround() {
    ctx.fillStyle = '#b9c2ca';
    ctx.fillRect(820, 0, 780, 580);
    fillRound(RINK.boards.x, RINK.boards.y, RINK.boards.w, RINK.boards.h, 40, '#2b3a46');
    // Gate opening on the left boards
    ctx.fillStyle = '#cfd6dc';
    ctx.fillRect(850, 300, 14, 40);
    fillRound(RINK.ice.x, RINK.ice.y, RINK.ice.w, RINK.ice.h, 36, '#e6f5fb');

    // Skate scratches
    ctx.strokeStyle = 'rgba(120,160,190,0.25)';
    ctx.lineWidth = 2;
    var r = rng(5);
    for (var i = 0; i < 14; i++) {
      var sx = 864 + r() * 692, sy = 44 + r() * 512;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(sx + r() * 120, sy - r() * 60, sx + r() * 160, sy + r() * 80, sx + r() * 200, sy + r() * 40 - 20);
      ctx.stroke();
    }

    // Red center line and blue lines
    ctx.fillStyle = 'rgba(211,47,47,0.85)';
    ctx.fillRect(1207, 44, 6, 512);
    ctx.fillStyle = 'rgba(30,136,229,0.75)';
    ctx.fillRect(1004, 44, 12, 512);
    ctx.fillRect(1404, 44, 12, 512);

    // Center face-off circle
    ctx.strokeStyle = 'rgba(30,136,229,0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(1210, 300, 70, 0, Math.PI * 2);
    ctx.stroke();
    circle(1210, 300, 6, 'rgba(211,47,47,0.85)');

    // Corner face-off circles
    [[950, 160], [1470, 160], [950, 440], [1470, 440]].forEach(function (p) {
      ctx.strokeStyle = 'rgba(211,47,47,0.8)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p[0], p[1], 36, 0, Math.PI * 2);
      ctx.stroke();
      circle(p[0], p[1], 4, 'rgba(211,47,47,0.85)');
    });

    // Goal creases
    ctx.fillStyle = 'rgba(30,136,229,0.25)';
    ctx.beginPath();
    ctx.arc(864, 300, 50, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(1556, 300, 50, Math.PI / 2, Math.PI * 1.5);
    ctx.fill();

    // Nets
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(864, 280, 12, 40);
    ctx.fillRect(1544, 280, 12, 40);
    ctx.strokeStyle = '#d32f2f';
    ctx.lineWidth = 3;
    ctx.strokeRect(864, 280, 12, 40);
    ctx.strokeRect(1544, 280, 12, 40);
  }

  function drawParkGround() {
    ctx.fillStyle = '#c9a13f';
    ctx.fillRect(0, 620, 780, 580);
    var r = rng(21);
    for (var i = 0; i < 160; i++) {
      ctx.fillStyle = r() < 0.5 ? 'rgba(150,100,30,0.25)' : 'rgba(255,230,140,0.2)';
      ctx.beginPath();
      ctx.ellipse(r() * 780, 620 + r() * 580, 6 + r() * 10, 3 + r() * 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Dirt path leading to the bench
    ctx.fillStyle = 'rgba(160,120,70,0.5)';
    ctx.beginPath();
    ctx.ellipse(PARK.bench.x, PARK.bench.y + 20, 60, 40, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function lakePath() {
    ctx.beginPath();
    LAKE_PTS.forEach(function (p, i) {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
  }

  function drawLake() {
    lakePath();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#efe2b5';
    ctx.stroke();

    var top = PARK.lake.cy - 110, bottom = PARK.lake.cy + 160;
    var g = ctx.createLinearGradient(0, top, 0, bottom);
    g.addColorStop(0, '#7fdcff');
    g.addColorStop(1, '#1a6fb8');
    lakePath();
    ctx.fillStyle = g;
    ctx.fill();

    // Ripples (clipped to lake)
    ctx.save();
    lakePath();
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 2;
    for (var i = 0; i < 6; i++) {
      var cx = PARK.lake.cx + Math.sin(i * 2.1) * 90;
      var cy = PARK.lake.cy - 60 + i * 35;
      var rad = 10 + ((time * 14 + i * 17) % 40);
      ctx.globalAlpha = Math.max(0, 1 - rad / 50);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rad, rad * 0.4, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawDinerGround() {
    var size = 40;
    for (var x = 820; x < 1600; x += size) {
      for (var y = 620; y < 1200; y += size) {
        var alt = ((x - 820) / size + (y - 620) / size) % 2 === 0;
        ctx.fillStyle = alt ? '#f4efe3' : '#e2d3b5';
        ctx.fillRect(x, y, size, size);
      }
    }
    // Walls
    var wall = '#5d4037';
    ctx.fillStyle = wall;
    ctx.fillRect(820, 620, 780, 16);
    ctx.fillRect(820, 620, 16, 220);
    ctx.fillRect(820, 900, 16, 284);
    ctx.fillRect(1584, 620, 16, 580);
    ctx.fillRect(820, 1184, 780, 16);
    // Door mat at side entrance
    ctx.fillStyle = '#8d6e63';
    ctx.fillRect(836, 840, 10, 60);
    // Warm lamp pools above each table
    DINER.tables.forEach(function (t) {
      var g = ctx.createRadialGradient(t[0], t[1], 10, t[0], t[1], 110);
      g.addColorStop(0, 'rgba(255,220,130,0.22)');
      g.addColorStop(1, 'rgba(255,220,130,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(t[0], t[1], 110, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // ---------- Drawing: objects ----------
  function drawPine(x, y) {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(x + 4, y + 4, 24, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6d4321';
    ctx.fillRect(x - 4, y - 10, 8, 18);
    triangle(x - 26, y - 8, x + 26, y - 8, x, y - 60, '#2e7d4f');
    triangle(x - 21, y - 32, x + 21, y - 32, x, y - 76, '#37935c');
  }

  function drawFallTree(x, y, colorIdx) {
    var pal = PARK.palette;
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(x + 6, y + 6, 30, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5d4037';
    ctx.fillRect(x - 4, y - 14, 8, 22);
    var c = pal[colorIdx % pal.length];
    var c2 = pal[(colorIdx + 1) % pal.length];
    circle(x, y - 42, 30, c);
    circle(x - 18, y - 30, 20, c2);
    circle(x + 18, y - 30, 20, c2);
    circle(x - 6, y - 56, 16, pal[(colorIdx + 2) % pal.length]);
  }

  function drawTent(t) {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(t.x + t.w / 2, t.y + t.h + 4, t.w * 0.55, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    triangle(t.x, t.y + t.h, t.x + t.w / 2, t.y, t.x + t.w, t.y + t.h, t.color);
    // Shade side
    triangle(t.x + t.w / 2, t.y, t.x + t.w, t.y + t.h, t.x + t.w / 2, t.y + t.h, 'rgba(0,0,0,0.12)');
    // Door
    var dw = t.w * 0.22;
    triangle(t.x + t.w / 2 - dw, t.y + t.h, t.x + t.w / 2, t.y + t.h * 0.45, t.x + t.w / 2 + dw, t.y + t.h, 'rgba(40,30,20,0.55)');
  }

  function drawCampfire(t) {
    var x = CAMP.fire.x, y = CAMP.fire.y;
    var g = ctx.createRadialGradient(x, y, 4, x, y, 120);
    g.addColorStop(0, 'rgba(255,170,60,0.35)');
    g.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 120, 0, Math.PI * 2);
    ctx.fill();

    for (var i = 0; i < 9; i++) {
      var a = (i / 9) * Math.PI * 2;
      circle(x + Math.cos(a) * 22, y + Math.sin(a) * 22, 6, '#7d7d7d');
    }

    ctx.fillStyle = '#6d4321';
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(0.5);
    ctx.fillRect(-18, -4, 36, 8);
    ctx.rotate(-1.0);
    ctx.fillRect(-18, -4, 36, 8);
    ctx.restore();

    var cols = ['#ff7a18', '#ffb830', '#fff176'];
    for (var k = 0; k < 3; k++) {
      var w = 18 - k * 5;
      var h = 30 - k * 7 + Math.sin(t * 10 + k) * 4;
      ctx.fillStyle = cols[k];
      ctx.beginPath();
      ctx.moveTo(x - w, y + 4);
      ctx.quadraticCurveTo(x - w * 0.3, y - h * 0.6, x, y - h);
      ctx.quadraticCurveTo(x + w * 0.3, y - h * 0.6, x + w, y + 4);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawLog() {
    var L = CAMP.log;
    fillRound(L.x, L.y, L.w, L.h, 10, '#7b4f2a');
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (var i = 0; i < 4; i++) {
      ctx.fillRect(L.x + 12 + i * 24, L.y + 4, 3, L.h - 8);
    }
    circle(L.x + L.w - 8, L.y + L.h / 2, 7, '#c69a6b');
  }

  function drawBench() {
    var bx = PARK.bench.x - 60, by = PARK.bench.y;
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(bx + 4, by + 30, 120, 8);
    // legs
    ctx.fillStyle = '#4e342e';
    ctx.fillRect(bx + 10, by + 10, 6, 26);
    ctx.fillRect(bx + 104, by + 10, 6, 26);
    // seat
    fillRound(bx, by, 120, 14, 4, '#8d5524');
    // backrest (on the side facing away from the lake)
    fillRound(bx, by + 22, 120, 12, 4, '#8d5524');
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(bx + 4, by + 2, 112, 3);
    // plaque
    ctx.fillStyle = '#d7b35a';
    ctx.fillRect(bx + 52, by + 22, 16, 5);
  }

  function drawDinerTable(t) {
    var x = t[0], y = t[1];
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(x + 3, y + 5, 36, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    for (var i = 0; i < 4; i++) {
      var a = Math.PI / 4 + (i / 4) * Math.PI * 2;
      circle(x + Math.cos(a) * 52, y + Math.sin(a) * 52, 9, '#6d4c41');
    }
    circle(x, y, 34, '#a1887f');
    circle(x, y, 26, '#fff6e6');
    circle(x - 8, y - 4, 3, '#c0392b');
    circle(x + 9, y + 6, 3, '#2e7d4f');
  }

  function drawCounter() {
    var c = DINER.counter;
    fillRound(c.x, c.y, c.w, c.h, 6, '#8d6e63');
    fillRound(c.x, c.y, c.w, 10, 4, '#a1887f');
    // bottles and a bell on the counter top
    var r = rng(3);
    for (var i = 0; i < 9; i++) {
      var bx = c.x + 40 + i * 70;
      var col = ['#2e7d4f', '#c0392b', '#f0b429', '#5aa9e6'][Math.floor(r() * 4)];
      fillRound(bx, c.y - 16, 10, 16, 3, col);
    }
    circle(c.x + c.w - 40, c.y - 6, 6, '#e0c060');
  }

  function drawBook(b) {
    var pulse = Math.sin(time * 4 + b.x) * 0.5 + 0.5;
    ctx.strokeStyle = 'rgba(255,250,200,' + (0.35 + 0.35 * pulse).toFixed(2) + ')';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 22 + pulse * 3, 0, Math.PI * 2);
    ctx.stroke();

    var bob = Math.sin(time * 3 + b.x) * 1.5;
    ctx.save();
    ctx.translate(b.x, b.y + bob);
    ctx.rotate(-0.15);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(-10, -14, 24, 32);
    ctx.fillStyle = b.color;
    ctx.fillRect(-12, -16, 24, 32);
    ctx.fillStyle = '#fff8e1';
    ctx.fillRect(-10, -14, 20, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = 'bold 12px Arial, Helvetica, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.initial, 0, 1);
    ctx.restore();
  }

  function drawPlayer() {
    var p = player;
    var swing = p.moving ? Math.sin(p.walk) * 4 : 0;
    var bob = p.moving ? Math.abs(Math.sin(p.walk)) * -1.5 : 0;

    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 12, 13, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#3b3b58';
    ctx.fillRect(p.x - 6 + swing * 0.5, p.y + 2, 5, 10);
    ctx.fillRect(p.x + 1 - swing * 0.5, p.y + 2, 5, 10);

    fillRound(p.x - 10, p.y - 8 + bob, 20, 16, 6, '#2d6cdf');

    circle(p.x, p.y - 14 + bob, 9, '#f1c27d');
    ctx.fillStyle = '#5b3a1e';
    ctx.beginPath();
    ctx.arc(p.x, p.y - 14 + bob, 9.5, Math.PI, Math.PI * 2);
    ctx.fill();

    var ex = p.facing * 2;
    circle(p.x - 3 + ex, p.y - 13 + bob, 1.6, '#222');
    circle(p.x + 3 + ex, p.y - 13 + bob, 1.6, '#222');
  }

  function drawLeaves() {
    for (var i = 0; i < leaves.length; i++) {
      var l = leaves[i];
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(l.rot);
      ctx.fillStyle = l.col;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.ellipse(0, 0, 5 * l.s, 2.5 * l.s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // ---------- Camera & render ----------
  function computeCamera() {
    var zoom = clamp(Math.min(viewW / 760, viewH / 560), 0.45, 1.3);
    var vw = viewW / zoom;
    var vh = viewH / zoom;
    var cx = vw >= WORLD_W ? (WORLD_W - vw) / 2 : clamp(player.x - vw / 2, 0, WORLD_W - vw);
    var cy = vh >= WORLD_H ? (WORLD_H - vh) / 2 : clamp(player.y - vh / 2, 0, WORLD_H - vh);
    return { zoom: zoom, cx: cx, cy: cy };
  }

  function render() {
    var cam = computeCamera();
    var s = dpr * cam.zoom;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#1d2a33';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(s, 0, 0, s, -cam.cx * s, -cam.cy * s);

    drawRoad();
    drawCampGround();
    drawRinkGround();
    drawParkGround();
    drawDinerGround();
    drawLake();

    var items = [];
    CAMP.pines.forEach(function (p) {
      items.push({ y: p[1], fn: function () { drawPine(p[0], p[1]); } });
    });
    CAMP.tents.forEach(function (t) {
      items.push({ y: t.y + t.h, fn: function () { drawTent(t); } });
    });
    items.push({ y: CAMP.fire.y + 10, fn: function () { drawCampfire(time); } });
    items.push({ y: CAMP.log.y + CAMP.log.h, fn: drawLog });
    PARK.trees.forEach(function (t) {
      items.push({ y: t[1], fn: function () { drawFallTree(t[0], t[1], t[2]); } });
    });
    items.push({ y: PARK.bench.y + 30, fn: drawBench });
    DINER.tables.forEach(function (t) {
      items.push({ y: t[1] + 34, fn: function () { drawDinerTable(t); } });
    });
    items.push({ y: DINER.counter.y + DINER.counter.h, fn: drawCounter });
    BOOKS.forEach(function (b) {
      if (!b.found) items.push({ y: b.y + 12, fn: function () { drawBook(b); } });
    });
    items.push({ y: player.y + 12, fn: drawPlayer });

    items.sort(function (a, b) { return a.y - b.y; });
    items.forEach(function (it) { it.fn(); });

    drawLeaves();
  }

  // ---------- Loop ----------
  var lastTs = 0;
  function frame(ts) {
    var dt = lastTs ? Math.min((ts - lastTs) / 1000, 0.05) : 0;
    lastTs = ts;
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  function resize() {
    dpr = window.devicePixelRatio || 1;
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);
    canvas.style.width = viewW + 'px';
    canvas.style.height = viewH + 'px';
  }

  // ---------- Input ----------
  var KEYMAP = {
    ArrowUp: 'up', w: 'up', W: 'up',
    ArrowDown: 'down', s: 'down', S: 'down',
    ArrowLeft: 'left', a: 'left', A: 'left',
    ArrowRight: 'right', d: 'right', D: 'right'
  };

  window.addEventListener('keydown', function (e) {
    var dir = KEYMAP[e.key];
    if (dir) {
      keys[dir] = true;
      e.preventDefault();
    }
  });

  window.addEventListener('keyup', function (e) {
    var dir = KEYMAP[e.key];
    if (dir) keys[dir] = false;
  });

  window.addEventListener('blur', function () {
    keys = {};
    touchKeys = {};
  });

  if (dpadEl) {
    dpadEl.querySelectorAll('[data-dir]').forEach(function (btn) {
      var dir = btn.getAttribute('data-dir');
      var press = function (e) { e.preventDefault(); touchKeys[dir] = true; };
      var release = function (e) { e.preventDefault(); touchKeys[dir] = false; };
      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointerleave', release);
      btn.addEventListener('pointercancel', release);
    });
  }

  restartBtn.addEventListener('click', function () {
    BOOKS.forEach(function (b) { b.found = false; });
    player.x = 800;
    player.y = 600;
    player.moving = false;
    currentZoneId = null;
    clearTimeout(winTimer);
    hideWin();
    renderChips();
    showToast('New hunt! Find the four Lyn Painter books.');
  });

  // ---------- Boot ----------
  window.addEventListener('resize', resize);
  resize();
  renderChips();
  showToast('Find the four Lyn Painter books!');
  requestAnimationFrame(frame);
})();
