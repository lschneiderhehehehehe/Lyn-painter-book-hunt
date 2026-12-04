(function () {
  'use strict';

  // ---------- Constants ----------
  var WORLD_W = 1600;
  var WORLD_H = 1200;
  var PLAYER_R = 13;
  var PLAYER_SPEED = 190;
  var PICKUP_R = 38;
  var TREE_REACH = 50;
  var PUCK_R = 7;
  var TENT_REACH = 60;
  var SPAWN = { x: 800, y: 600 };

  // ---------- DOM ----------
  var canvas = document.getElementById('game-canvas');
  var ctx = canvas.getContext('2d');
  var arrowEl = document.getElementById('compass-arrow');
  var distanceEl = document.getElementById('compass-distance');
  var bannerEl = document.getElementById('zone-banner');
  var toastEl = document.getElementById('toast');
  var promptEl = document.getElementById('prompt');
  var winEl = document.getElementById('win-screen');
  var chipsEl = document.getElementById('book-chips');
  var restartBtn = document.getElementById('restart-btn');
  var dpadEl = document.getElementById('dpad');
  var actionBtn = document.getElementById('action-btn');
  var tentEl = document.getElementById('tent-panel');
  var tentTitleEl = document.getElementById('tent-title');
  var tentTextEl = document.getElementById('tent-text');
  var tentExitBtn = document.getElementById('tent-exit-btn');
  var bustedEl = document.getElementById('busted-overlay');
  var bustedTextEl = document.getElementById('busted-text');

  var viewW = 0;
  var viewH = 0;
  var dpr = 1;
  var time = 0;
  var currentZoneId = null;
  var bannerTimer = null;
  var toastTimer = null;
  var winTimer = null;
  var bustTimer = null;
  var state = { busted: false, won: false, inTent: null };

  var player = { x: SPAWN.x, y: SPAWN.y, facing: 1, walk: 0, moving: false };
  var keys = {};
  var touchKeys = {};
  var leaves = [];
  var particles = [];

  // ---------- Helpers ----------
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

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

  var ZONE_CENTER = {
    camp: { x: 390, y: 290 },
    rink: { x: 1210, y: 307 },
    park: { x: 390, y: 910 },
    diner: { x: 1200, y: 900 }
  };

  // startOnGround: book is visible from the start. Otherwise it is hidden
  // until the player searches for it (tent or tree).
  var BOOKS = [
    { id: 'movies', title: 'Better Than the Movies', initial: 'B', zone: 'camp', color: '#ffd60a', ink: '#3b2a00',
      hint: 'Search the tents at the campsite', startOnGround: false, x: 0, y: 0 },
    { id: 'skating', title: 'Fake Skating', initial: 'F', zone: 'rink', color: '#2a9df4', ink: '#fff',
      hint: 'Check the goals at the hockey rink', startOnGround: true, x: 1546, y: 300 },
    { id: 'trust', title: 'Trust Fall', initial: 'T', zone: 'park', color: '#ff8c1a', ink: '#fff',
      hint: 'Shake the trees in the autumn park', startOnGround: false, x: 586, y: 1098 },
    { id: 'doover', title: 'The Do-Over', initial: 'D', zone: 'diner', color: '#ff69b4', ink: '#fff',
      hint: 'Search the cabinets along the back wall', startOnGround: false, x: 0, y: 0 }
  ];

  function bookById(id) {
    for (var i = 0; i < BOOKS.length; i++) if (BOOKS[i].id === id) return BOOKS[i];
    return null;
  }

  function resetBook(b) {
    b.found = false;
    b.onGround = b.startOnGround;
  }

  // ----- Campsite -----
  var CAMP = {
    pines: [
      [40, 40], [160, 30], [700, 40], [745, 200], [40, 500], [200, 540], [690, 500],
      [300, 110], [560, 40], [620, 130], [100, 380], [480, 540], [330, 520], [620, 440]
    ],
    tents: [
      { name: 'Red tent', x: 120, y: 120, w: 120, h: 92, color: '#e05d5d', hasBook: false },
      { name: 'Yellow tent', x: 430, y: 90, w: 110, h: 84, color: '#ffd21f', hasBook: false },
      { name: 'Blue tent', x: 560, y: 330, w: 120, h: 90, color: '#5aa9e6', hasBook: false }
    ],
    fire: { x: 340, y: 330 },
    benches: [
      { x: 250, y: 420, w: 110, h: 24 },
      { x: 400, y: 400, w: 110, h: 24 },
      { x: 150, y: 330, w: 24, h: 110 },
      { x: 410, y: 300, w: 110, h: 24 },
      { x: 270, y: 180, w: 110, h: 24 }
    ]
  };

  // Strings of fairy lights run between the border pines
  var LIGHT_STRINGS = [
    [[40, 40], [700, 40]],
    [[700, 40], [745, 200]],
    [[745, 200], [690, 500]],
    [[690, 500], [200, 540]],
    [[200, 540], [40, 500]],
    [[40, 500], [40, 40]]
  ];
  var BULB_COLS = ['#ffe066', '#ff8fab', '#8ee3ef', '#ffd6a5'];
  var lightBulbs = [];
  var fireflies = [];

  // ----- Rink -----
  var ICE = { x: 894, y: 114, w: 632, h: 386 };
  var RINK_WALLS = [
    { x: 880, y: 100, w: 660, h: 14 },   // top boards
    { x: 880, y: 100, w: 14, h: 170 },   // left upper
    { x: 880, y: 330, w: 14, h: 170 },   // left lower (left goal mouth is y 270-330)
    { x: 1526, y: 100, w: 14, h: 170 },  // right upper
    { x: 1526, y: 330, w: 14, h: 170 },  // right lower (right goal mouth is y 270-330)
    { x: 880, y: 500, w: 280, h: 14 },   // bottom left of gate
    { x: 1260, y: 500, w: 280, h: 14 }   // bottom right of gate
  ];
  var GOAL_Y = 270;
  var GOAL_H = 60;
  var GOAL_BACKS = [
    { x: 866, y: 270, w: 14, h: 60 },
    { x: 1540, y: 270, w: 12, h: 60 }
  ];
  var RINK_STANDS = [
    { x: 860, y: 20, w: 700, h: 60, rows: 3 },
    { x: 860, y: 530, w: 300, h: 45, rows: 2 },   // bottom left (gate gap 1160-1260)
    { x: 1260, y: 530, w: 300, h: 45, rows: 2 }   // bottom right
  ];
  var fans = [];

  // Goalies patrol up and down in front of each goal (right goal first)
  var GOALIE_XS = [1496, 924];
  var GOALIE_START_YS = [300, 340];
  var GOALIE_TOP = 236;
  var GOALIE_BOTTOM = 364;

  // Fake Skating hides in one of the two nets, chosen each game
  var SKATING_NET_X = { left: 873, right: 1546 };

  var PUCK_SPAWNS = [[1080, 230], [1300, 400], [1010, 420], [1420, 220]];

  // ----- Park -----
  var PARK = {
    lake: { cx: 390, cy: 830, s: 9 },
    bench: { x: 390, y: 1046 },
    // Trust Fall hides in one of these trees, chosen each game
    trees: [
      { x: 60, y: 680, c: 0, shake: 0, book: false },
      { x: 160, y: 660, c: 1, shake: 0, book: false },
      { x: 240, y: 640, c: 2, shake: 0, book: false },
      { x: 620, y: 650, c: 3, shake: 0, book: false },
      { x: 700, y: 670, c: 2, shake: 0, book: false },
      { x: 60, y: 880, c: 1, shake: 0, book: false },
      { x: 720, y: 840, c: 0, shake: 0, book: false },
      { x: 70, y: 1000, c: 3, shake: 0, book: false },
      { x: 190, y: 1000, c: 1, shake: 0, book: false },
      { x: 690, y: 960, c: 3, shake: 0, book: false },
      { x: 600, y: 1030, c: 2, shake: 0, book: false },
      { x: 520, y: 1030, c: 0, shake: 0, book: false },
      { x: 230, y: 1050, c: 1, shake: 0, book: false }
    ],
    palette: ['#e4572e', '#f29c38', '#c0392b', '#f7c948']
  };

  // ----- Restaurant -----
  // Tables are scattered rather than in a grid. Some have seated diners.
  var DINER = {
    tables: [
      [900, 800], [1070, 790], [1250, 800], [1430, 775],
      [880, 955], [1020, 1010], [1180, 945], [1340, 1030],
      [1490, 955], [1200, 1110]
    ],
    cakeIndex: 3,   // unicorn cake on a back table
    // a = chair index (0 bottom-right, 1 bottom-left, 2 top-left, 3 top-right)
    seats: [
      { t: 0, a: 1 }, { t: 2, a: 2 }, { t: 4, a: 3 },
      { t: 5, a: 0 }, { t: 7, a: 3 }, { t: 9, a: 2 }, { t: 8, a: 1 }
    ]
  };
  var SEAT_SHIRTS = ['#3a86ff', '#ff006e', '#8338ec', '#06d6a0', '#ffbe0b', '#fb5607', '#219ebc'];

  // Cabinets line the back wall; The Do-Over hides in one of them
  var CABINETS = [0, 1, 2, 3, 4, 5, 6].map(function (i) {
    return { x: 862 + i * 100, y: 636, w: 90, h: 36, hasBook: false };
  });

  // City skyline behind the bench, along the south edge of the park
  var CITY = [
    { x: 0, w: 95, top: 1120 }, { x: 95, w: 70, top: 1095 },
    { x: 165, w: 105, top: 1110 }, { x: 270, w: 55, top: 1088 },
    { x: 325, w: 140, top: 1100 }, { x: 465, w: 90, top: 1085 },
    { x: 555, w: 85, top: 1095 }, { x: 640, w: 140, top: 1070 }
  ];

  var LAKE_PTS = makeHeart(PARK.lake.cx, PARK.lake.cy, PARK.lake.s);
  // Walkable path that loops around the heart lake
  var PARK_PATH_PTS = makeHeart(PARK.lake.cx, PARK.lake.cy, PARK.lake.s * 1.32);
  var LEAF_COLORS = ['#e4572e', '#f29c38', '#c0392b', '#f7c948'];

  // ---------- Collision solids ----------
  var solids = [];

  function buildSolids() {
    solids.length = 0;
    function rect(x, y, w, h) { solids.push({ t: 'rect', x: x, y: y, w: w, h: h }); }
    function circ(x, y, r) { solids.push({ t: 'circle', x: x, y: y, r: r }); }

    // Campsite
    CAMP.pines.forEach(function (p) { circ(p[0], p[1], 12); });
    CAMP.tents.forEach(function (t) { rect(t.x, t.y + t.h * 0.35, t.w, t.h * 0.65); });
    circ(CAMP.fire.x, CAMP.fire.y, 24);
    CAMP.benches.forEach(function (b) { rect(b.x, b.y, b.w, b.h); });

    // Rink
    RINK_WALLS.forEach(function (w) { rect(w.x, w.y, w.w, w.h); });
    GOAL_BACKS.forEach(function (g) { rect(g.x, g.y, g.w, g.h); });
    RINK_STANDS.forEach(function (s) { rect(s.x, s.y, s.w, s.h); });

    // Park
    solids.push({ t: 'poly', pts: LAKE_PTS });
    rect(PARK.bench.x - 60, PARK.bench.y, 120, 36);
    PARK.trees.forEach(function (t) { circ(t.x, t.y, 13); });
    CITY.forEach(function (b) { rect(b.x, b.top, b.w, 1200 - b.top); });

    // Restaurant
    rect(820, 620, 780, 16);
    rect(820, 620, 16, 220);
    rect(820, 900, 16, 284);
    rect(1584, 620, 16, 580);
    rect(820, 1184, 780, 16);
    CABINETS.forEach(function (c) { rect(c.x, c.y, c.w, c.h); });
    DINER.tables.forEach(function (t) { circ(t[0], t[1], 34); });
  }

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
        if (pointInPoly(x, y, s.pts)) return true;
        if (distToPolyEdges(x, y, s.pts) < r) return true;
      }
    }
    return false;
  }

  // ---------- NPCs ----------
  var campers = [];
  var rangers = [];
  var waiters = [];
  var skaters = [];
  var pucks = [];
  var goalies = [];

  function makeWalker(kind, x, y, opts) {
    return {
      kind: kind,
      sx: x, sy: y,
      x: x, y: y, r: 12,
      speed: opts.speed,
      mode: opts.path ? 'patrol' : 'wander',
      path: opts.path || null,
      idx: 0,
      target: null,
      wait: 0,
      stuck: 0,
      hx: 1, hy: 0,
      moving: false,
      walk: 0,
      range: opts.range || 0,
      half: opts.half || 0,
      shirt: opts.shirt,
      hat: opts.hat || 'none',
      alertT: 0,
      spotT: 0
    };
  }

  function resetWalker(n) {
    n.x = n.sx;
    n.y = n.sy;
    n.idx = n.path ? (1 % n.path.length) : 0;
    n.target = null;
    n.wait = 0;
    n.stuck = 0;
    n.hx = 1;
    n.hy = 0;
    n.moving = false;
    n.alertT = 0;
    n.spotT = 0;
  }

  function makeSkater(name, x, y, num) {
    return {
      kind: 'skater', name: name, num: num,
      sx: x, sy: y, x: x, y: y, r: 14,
      vx: 0, vy: 0, speed: 90, target: null, ang: 0,
      chase: null, chaseT: 0, cooldown: 0, hit: 0
    };
  }

  function resetSkater(s) {
    s.x = s.sx;
    s.y = s.sy;
    s.vx = 0;
    s.vy = 0;
    s.target = null;
    s.ang = 0;
    s.chase = null;
    s.chaseT = 0;
    s.cooldown = 0;
    s.hit = 0;
  }

  // ----- Goalies -----
  function makeGoalies() {
    return GOALIE_XS.map(function (x, i) {
      return {
        x: x, y: GOALIE_START_YS[i], sx: x, sy: GOALIE_START_YS[i],
        r: 12, dir: i === 0 ? 1 : -1, speed: i === 0 ? 85 : 75
      };
    });
  }

  function resetGoalies() {
    goalies.forEach(function (g, i) {
      g.x = g.sx;
      g.y = g.sy;
      g.dir = i === 0 ? 1 : -1;
    });
  }

  function updateGoalie(g, dt) {
    g.y += g.dir * g.speed * dt;
    if (g.y <= GOALIE_TOP) { g.y = GOALIE_TOP; g.dir = 1; }
    else if (g.y >= GOALIE_BOTTOM) { g.y = GOALIE_BOTTOM; g.dir = -1; }
  }

  // ----- Pucks -----
  function resetPucks() {
    pucks = PUCK_SPAWNS.map(function (p) {
      return { x: p[0], y: p[1], vx: 0, vy: 0 };
    });
  }

  function bounceAlong(p, ox, oy, push) {
    p.x += ox * push;
    p.y += oy * push;
    var vn = p.vx * ox + p.vy * oy;
    if (vn < 0) {
      p.vx -= 1.8 * vn * ox;
      p.vy -= 1.8 * vn * oy;
    }
  }

  function bouncePuckRect(p, w) {
    var nx = clamp(p.x, w.x, w.x + w.w);
    var ny = clamp(p.y, w.y, w.y + w.h);
    var dx = p.x - nx, dy = p.y - ny;
    var d2 = dx * dx + dy * dy;
    if (d2 === 0 || d2 >= PUCK_R * PUCK_R) return;
    var d = Math.sqrt(d2);
    bounceAlong(p, dx / d, dy / d, PUCK_R - d);
  }

  function bounceCircle(p, cx, cy, cr) {
    var dx = p.x - cx, dy = p.y - cy;
    var d = Math.sqrt(dx * dx + dy * dy);
    var min = PUCK_R + cr;
    if (d === 0 || d >= min) return;
    bounceAlong(p, dx / d, dy / d, min - d);
  }

  function collidePuck(p) {
    if (p.x - PUCK_R < ICE.x) { p.x = ICE.x + PUCK_R; if (p.vx < 0) p.vx = -p.vx * 0.8; }
    if (p.x + PUCK_R > ICE.x + ICE.w) { p.x = ICE.x + ICE.w - PUCK_R; if (p.vx > 0) p.vx = -p.vx * 0.8; }
    if (p.y - PUCK_R < ICE.y) { p.y = ICE.y + PUCK_R; if (p.vy < 0) p.vy = -p.vy * 0.8; }
    if (p.y + PUCK_R > ICE.y + ICE.h) { p.y = ICE.y + ICE.h - PUCK_R; if (p.vy > 0) p.vy = -p.vy * 0.8; }
    RINK_WALLS.forEach(function (w) { bouncePuckRect(p, w); });
    GOAL_BACKS.forEach(function (w) { bouncePuckRect(p, w); });
    goalies.forEach(function (g) { bounceCircle(p, g.x, g.y, g.r); });
    skaters.forEach(function (s) { bounceCircle(p, s.x, s.y, s.r); });
  }

  function updatePucks(dt) {
    // Sub-steps keep fast pucks from tunnelling through thin boards
    var steps = 4;
    var h = dt / steps;
    var friction = Math.pow(0.6, dt);
    pucks.forEach(function (p) {
      for (var i = 0; i < steps; i++) {
        p.x += p.vx * h;
        p.y += p.vy * h;
        collidePuck(p);
      }
      p.vx *= friction;
      p.vy *= friction;
      if (Math.abs(p.vx) + Math.abs(p.vy) < 3) { p.vx = 0; p.vy = 0; }
    });
  }

  // Walking into a puck nudges it away (never hurts the player)
  function pushPucks() {
    var min = PLAYER_R + PUCK_R + 1;
    pucks.forEach(function (p) {
      var d = dist(player.x, player.y, p.x, p.y);
      if (d < min && d > 0) {
        var ox = (p.x - player.x) / d, oy = (p.y - player.y) / d;
        p.x = player.x + ox * min;
        p.y = player.y + oy * min;
        p.vx = ox * 160;
        p.vy = oy * 160;
      }
    });
  }

  function buildNPCs() {
    var patrolRanger = [{ x: 60, y: 250 }, { x: 740, y: 250 }, { x: 740, y: 470 }, { x: 60, y: 470 }];
    var patrolRanger2 = [{ x: 590, y: 190 }, { x: 660, y: 190 }, { x: 660, y: 300 }, { x: 590, y: 300 }];

    campers = [
      makeWalker('camper', 90, 260, { speed: 36, range: 110, half: 0.8, shirt: '#ff7aa2', hat: 'sun' }),
      makeWalker('camper', 560, 260, { speed: 34, range: 110, half: 0.8, shirt: '#4cc9f0', hat: 'cap' }),
      makeWalker('camper', 300, 460, { speed: 30, range: 110, half: 0.8, shirt: '#90be6d', hat: 'cap' }),
      makeWalker('camper', 640, 250, { speed: 38, range: 110, half: 0.8, shirt: '#f9c74f', hat: 'sun' })
    ];

    rangers = [
      makeWalker('ranger', 60, 250, { speed: 58, path: patrolRanger, range: 170, half: 0.6, shirt: '#2f6b3a', hat: 'ranger' }),
      makeWalker('ranger', 590, 190, { speed: 50, path: patrolRanger2, range: 170, half: 0.6, shirt: '#2f6b3a', hat: 'ranger' })
    ];

    // Servers walk clear aisles between the scattered tables
    waiters = [
      makeWalker('waiter', 860, 870, { speed: 66, path: [{ x: 860, y: 870 }, { x: 1520, y: 870 }], shirt: '#ffffff', hat: 'none' }),
      makeWalker('waiter', 1125, 745, { speed: 60, path: [{ x: 1125, y: 745 }, { x: 1125, y: 1170 }], shirt: '#ffffff', hat: 'none' }),
      makeWalker('waiter', 1260, 1085, { speed: 58, path: [{ x: 1260, y: 1085 }, { x: 1530, y: 1085 }], shirt: '#ffffff', hat: 'none' }),
      makeWalker('waiter', 860, 743, { speed: 56, path: [{ x: 860, y: 743 }, { x: 1380, y: 743 }], shirt: '#ffffff', hat: 'none' }),
      makeWalker('waiter', 1260, 1140, { speed: 62, path: [{ x: 1260, y: 1140 }, { x: 1530, y: 1140 }], shirt: '#ffffff', hat: 'none' })
    ];

    skaters = [
      makeSkater('Richie', 1000, 250, 9),
      makeSkater('Zeus', 1300, 380, 14),
      makeSkater('Kyle', 1420, 200, 27),
      makeSkater(null, 1120, 420, 4),
      makeSkater(null, 1380, 300, 88),
      makeSkater(null, 1250, 240, 61),
      makeSkater(null, 1460, 390, 33)
    ];

    goalies = makeGoalies();
    resetPucks();
  }

  function buildFans() {
    fans = [];
    var r = rng(42);
    var shirts = ['#f5f5f5', '#ffd166', '#06d6a0', '#ef476f', '#118ab2', '#8338ec', '#800020', '#ff9f1c'];
    var skins = ['#f1c27d', '#c68642', '#8d5524', '#e0ac69'];
    RINK_STANDS.forEach(function (s) {
      var rowH = s.h / s.rows;
      for (var row = 0; row < s.rows; row++) {
        for (var x = s.x + 10; x < s.x + s.w - 8; x += 22) {
          if (r() < 0.25) continue;
          fans.push({
            x: x + (r() * 6 - 3),
            y: s.y + row * rowH + rowH * 0.55,
            shirt: shirts[Math.floor(r() * shirts.length)],
            skin: skins[Math.floor(r() * skins.length)],
            ph: r() * 6
          });
        }
      }
    });
  }

  function stringPoint(a, b, t) {
    return {
      x: a[0] + (b[0] - a[0]) * t,
      y: a[1] + (b[1] - a[1]) * t - 46 + Math.sin(Math.PI * t) * 16
    };
  }

  function buildLights() {
    lightBulbs = [];
    LIGHT_STRINGS.forEach(function (s, si) {
      var len = dist(s[0][0], s[0][1], s[1][0], s[1][1]);
      var steps = Math.floor(len / 18);
      for (var i = 0; i <= steps; i++) {
        var p = stringPoint(s[0], s[1], i / steps);
        lightBulbs.push({ x: p.x, y: p.y, col: BULB_COLS[(i + si) % BULB_COLS.length], ph: Math.random() * 6 });
      }
    });
  }

  function buildFireflies() {
    fireflies = [];
    var r = rng(77);
    for (var i = 0; i < 16; i++) {
      fireflies.push({
        cx: 80 + r() * 640,
        cy: 80 + r() * 440,
        ph: r() * 6.28,
        sp: 0.4 + r() * 0.5,
        rad: 30 + r() * 60
      });
    }
  }

  function pickWander(n) {
    for (var i = 0; i < 30; i++) {
      var x = rand(60, 720), y = rand(60, 520);
      if (!collides(x, y, n.r + 6)) {
        n.target = { x: x, y: y };
        return;
      }
    }
    n.target = { x: n.sx, y: n.sy };
  }

  function arrive(n, skipped) {
    if (n.mode === 'patrol') {
      n.idx = (n.idx + 1) % n.path.length;
    } else {
      n.target = null;
      n.wait = skipped ? 0 : rand(1, 2.5);
    }
  }

  function stepWalker(n, dt) {
    if (n.wait > 0) { n.wait -= dt; n.moving = false; return; }
    if (n.mode === 'wander' && !n.target) { pickWander(n); return; }

    var target = n.mode === 'patrol' ? n.path[n.idx] : n.target;
    var dx = target.x - n.x, dy = target.y - n.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d < 6) { arrive(n, false); n.moving = false; return; }

    n.hx = dx / d;
    n.hy = dy / d;
    var step = n.speed * dt;
    var nx = n.x + n.hx * step, ny = n.y + n.hy * step;
    var moved = true;
    if (!collides(nx, ny, n.r)) { n.x = nx; n.y = ny; }
    else if (!collides(nx, n.y, n.r)) { n.x = nx; }
    else if (!collides(n.x, ny, n.r)) { n.y = ny; }
    else moved = false;

    n.moving = moved;
    if (moved) {
      n.walk += dt * 9;
      n.stuck = 0;
    } else {
      n.stuck += dt;
      if (n.stuck > 0.5) { n.stuck = 0; arrive(n, true); }
    }
  }

  function steerSkater(s, tx, ty, dt) {
    var dx = tx - s.x, dy = ty - s.y;
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    var k = Math.min(1, dt * 2.2);
    s.vx += ((dx / d) * s.speed - s.vx) * k;
    s.vy += ((dy / d) * s.speed - s.vy) * k;
    s.x = clamp(s.x + s.vx * dt, ICE.x + 16, ICE.x + ICE.w - 16);
    s.y = clamp(s.y + s.vy * dt, ICE.y + 16, ICE.y + ICE.h - 16);
    if (Math.sqrt(s.vx * s.vx + s.vy * s.vy) > 8) s.ang = Math.atan2(s.vy, s.vx);
  }

  function updateSkater(s, dt) {
    s.cooldown = Math.max(0, s.cooldown - dt);
    s.hit = Math.max(0, s.hit - dt);

    // Go after the nearest loose puck, then take a swing at it
    if (!s.chase && s.cooldown <= 0) {
      var best = null, bestD = 320;
      pucks.forEach(function (p) {
        var d = dist(s.x, s.y, p.x, p.y);
        if (d < bestD) { bestD = d; best = p; }
      });
      if (best) { s.chase = best; s.chaseT = 0; }
    }

    if (s.chase) {
      var p = s.chase;
      s.chaseT += dt;
      if (dist(s.x, s.y, p.x, p.y) < 22) {
        var a = rand(0, Math.PI * 2), power = rand(180, 280);
        p.vx = Math.cos(a) * power;
        p.vy = Math.sin(a) * power;
        s.chase = null;
        s.cooldown = rand(1.5, 3.5);
        s.hit = 0.3;
        s.target = null;
        s.speed = rand(70, 115);
      } else if (s.chaseT > 8) {
        s.chase = null;
        s.cooldown = 1;
        s.target = null;
      } else {
        s.speed = 150;
        steerSkater(s, p.x, p.y, dt);
        return;
      }
    }

    // Otherwise skate around the ice
    if (!s.target || dist(s.x, s.y, s.target.x, s.target.y) < 14) {
      s.target = { x: rand(920, 1500), y: rand(140, 460) };
      s.speed = rand(70, 115);
    }
    steerSkater(s, s.target.x, s.target.y, dt);
  }



  // Rangers chase toward the player after a camper has alerted them
  function chaseStep(n, dt) {
    var dx = player.x - n.x, dy = player.y - n.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d < 1) { n.moving = false; return; }
    n.hx = dx / d;
    n.hy = dy / d;
    var step = n.speed * 1.3 * dt;
    var nx = n.x + n.hx * step, ny = n.y + n.hy * step;
    var moved = true;
    if (!collides(nx, ny, n.r)) { n.x = nx; n.y = ny; }
    else if (!collides(nx, n.y, n.r)) { n.x = nx; }
    else if (!collides(n.x, ny, n.r)) { n.y = ny; }
    else moved = false;
    n.moving = moved;
    if (moved) n.walk += dt * 12;
  }

  function updateNPCs(dt) {
    campers.forEach(function (c) {
      c.spotT = Math.max(0, c.spotT - dt);
      stepWalker(c, dt);
    });
    rangers.forEach(function (r) {
      r.alertT = Math.max(0, r.alertT - dt);
      if (r.alertT > 0) chaseStep(r, dt);
      else stepWalker(r, dt);
    });
    waiters.forEach(function (w) { stepWalker(w, dt); });
    skaters.forEach(function (s) { updateSkater(s, dt); });
    goalies.forEach(function (g) { updateGoalie(g, dt); });
  }

  // ---------- Particles ----------
  function burst(x, y, n, colors) {
    for (var i = 0; i < n; i++) {
      particles.push({
        x: x, y: y,
        vx: rand(-60, 60), vy: rand(-90, -20),
        life: rand(0.8, 1.4), max: 1.4,
        col: pick(colors), rot: rand(0, 6)
      });
    }
  }

  function updateParticles(dt) {
    particles.forEach(function (p) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
      p.vx *= 0.98;
      p.life -= dt;
    });
    particles = particles.filter(function (p) { return p.life > 0; });
  }

  // ---------- Search actions ----------
  // Each new game hides the books in random spots (tent, tree, cabinet, net)
  function placeHidden() {
    var treeIdx = Math.floor(Math.random() * PARK.trees.length);
    PARK.trees.forEach(function (t, i) { t.book = i === treeIdx; t.shake = 0; });

    var tentIdx = Math.floor(Math.random() * CAMP.tents.length);
    CAMP.tents.forEach(function (t, i) { t.hasBook = i === tentIdx; });

    var cabIdx = Math.floor(Math.random() * CABINETS.length);
    CABINETS.forEach(function (c, i) { c.hasBook = i === cabIdx; });

    var netSide = Math.random() < 0.5 ? 'left' : 'right';
    bookById('skating').x = SKATING_NET_X[netSide];
  }

  function searchCabinet(c) {
    var doover = bookById('doover');
    if (c.hasBook && !doover.found) {
      collectBook(doover);
    } else {
      showToast('Just plates, napkins and a jar of cherries.');
    }
  }
  function nearestInteractable() {
    var best = null, bestD = Infinity;
    PARK.trees.forEach(function (t) {
      var d = dist(player.x, player.y, t.x, t.y);
      if (d < TREE_REACH && d < bestD) { bestD = d; best = { kind: 'tree', ref: t }; }
    });
    CAMP.tents.forEach(function (t) {
      var d = dist(player.x, player.y, t.x + t.w / 2, t.y + t.h + 6);
      if (d < TENT_REACH && d < bestD) { bestD = d; best = { kind: 'tent', ref: t }; }
    });
    CABINETS.forEach(function (c) {
      var d = dist(player.x, player.y, c.x + c.w / 2, c.y + c.h + 6);
      if (d < TENT_REACH && d < bestD) { bestD = d; best = { kind: 'cabinet', ref: c }; }
    });
    return best;
  }

  function shakeTree(t) {
    t.shake = 0.6;
    burst(t.x, t.y - 60, 10, PARK.palette);
    var trust = bookById('trust');
    if (t.book) {
      if (trust.found || trust.onGround) {
        showToast('Just leaves falling now.');
      } else {
        trust.onGround = true;
        trust.x = t.x + 26;
        trust.y = t.y + 18;
        showToast('A book fell out of the tree!');
      }
    } else {
      showToast('Just leaves. Nothing in this tree.');
    }
  }

  function collectBook(b) {
    b.found = true;
    b.onGround = false;
    renderChips();
    showToast('Found ' + b.title + '!');
    if (allFound()) {
      state.won = true;
      clearTimeout(winTimer);
      winTimer = setTimeout(showWin, 900);
    }
  }

  function enterTent(t) {
    state.inTent = t;
    rangers.forEach(function (r) { r.alertT = 0; });
    var movies = bookById('movies');
    var text;
    if (t.hasBook) {
      if (!movies.found) {
        text = 'You crawl inside and find Better Than the Movies tucked under a sleeping bag!';
        collectBook(movies);
      } else {
        text = 'Just a sleeping bag and a lantern now.';
      }
    } else {
      text = 'Sleeping bags, a lantern and a snack wrapper. No book in here.';
    }
    tentTitleEl.textContent = t.name;
    tentTextEl.textContent = text;
    tentEl.classList.add('show');
    tentExitBtn.focus();
  }

  function exitTent() {
    var t = state.inTent;
    if (!t) return;
    state.inTent = null;
    tentEl.classList.remove('show');
    var px = t.x + t.w / 2, py = t.y + t.h + 20;
    if (!collides(px, py, PLAYER_R)) { player.x = px; player.y = py; }
  }

  function doAction() {
    if (state.busted || state.won) return;
    if (state.inTent) { exitTent(); return; }
    var target = nearestInteractable();
    if (!target) return;
    if (target.kind === 'tree') shakeTree(target.ref);
    else if (target.kind === 'cabinet') searchCabinet(target.ref);
    else enterTent(target.ref);
  }

  // ---------- UI helpers ----------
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

  function showWin() { winEl.classList.add('show'); }
  function hideWin() { winEl.classList.remove('show'); }

  function caught(msg) {
    if (state.busted) return;
    state.busted = true;
    bustedTextEl.textContent = msg;
    bustedEl.classList.add('show');
    clearTimeout(bustTimer);
    bustTimer = setTimeout(function () {
      bustedEl.classList.remove('show');
      state.busted = false;
      resetAll('Back to the start. New hunt!');
    }, 2200);
  }

  function resetAll(msg) {
    BOOKS.forEach(resetBook);
    placeHidden();
    PARK.trees.forEach(function (t) { t.shake = 0; });
    player.x = SPAWN.x;
    player.y = SPAWN.y;
    player.moving = false;
    state.inTent = null;
    state.won = false;
    tentEl.classList.remove('show');
    clearTimeout(winTimer);
    hideWin();
    campers.concat(rangers, waiters).forEach(resetWalker);
    skaters.forEach(resetSkater);
    resetPucks();
    resetGoalies();
    particles = [];
    currentZoneId = null;
    renderChips();
    showToast(msg || 'New hunt! Find the four Lyn Painter books.');
  }

  // ---------- Detection ----------
  function inSight(n, px, py) {
    var d = dist(px, py, n.x, n.y);
    if (d >= n.range || d <= 0) return false;
    var cosA = ((px - n.x) * n.hx + (py - n.y) * n.hy) / d;
    return cosA > Math.cos(n.half);
  }

  // Campers don't bust you. If one sees you, every ranger is alerted to your spot.
  function campersSpot() {
    if (state.inTent || state.won || state.busted) return;
    var spotted = false;
    campers.forEach(function (c) {
      if (inSight(c, player.x, player.y)) {
        spotted = true;
        c.spotT = 1.2;
      }
    });
    if (!spotted) return;
    var alreadyAlerted = rangers.some(function (r) { return r.alertT > 0; });
    rangers.forEach(function (r) { r.alertT = 6; });
    if (!alreadyAlerted) showToast('A camper spotted you! The rangers are coming!');
  }
  function checkCaught() {
    if (state.inTent || state.won) return;
    var px = player.x, py = player.y;

    // Only rangers can bust you. Campers just alert them.
    for (var i = 0; i < rangers.length; i++) {
      var n = rangers[i];
      if (dist(px, py, n.x, n.y) < PLAYER_R + n.r + 4) { caught('You ran into a ranger!'); return; }
      if (inSight(n, px, py)) { caught('A ranger spotted you!'); return; }
    }

    for (var j = 0; j < waiters.length; j++) {
      if (dist(px, py, waiters[j].x, waiters[j].y) < PLAYER_R + waiters[j].r + 4) {
        caught('You ran into a waiter!');
        return;
      }
    }

    for (var g = 0; g < goalies.length; g++) {
      if (dist(px, py, goalies[g].x, goalies[g].y) < PLAYER_R + goalies[g].r + 4) {
        caught('The goalie stopped you!');
        return;
      }
    }

    for (var k = 0; k < skaters.length; k++) {
      var s = skaters[k];
      if (dist(px, py, s.x, s.y) < PLAYER_R + s.r) {
        caught((s.name || 'A hockey player') + ' crashed into you!');
        return;
      }
    }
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
    if (state.busted) return;

    updateNPCs(dt);
    updatePucks(dt);
    PARK.trees.forEach(function (t) { t.shake = Math.max(0, t.shake - dt); });
    updateParticles(dt);

    if (!state.inTent) {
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
      pushPucks();

      // Pick up visible books
      BOOKS.forEach(function (b) {
        if (b.onGround && !b.found && dist(player.x, player.y, b.x, b.y) < PICKUP_R) {
          collectBook(b);
        }
      });
    } else {
      player.moving = false;
    }

    campersSpot();
    checkCaught();

    var z = zoneAt(player.x, player.y);
    var zid = z ? z.id : null;
    if (zid !== currentZoneId) {
      currentZoneId = zid;
      if (z) showBanner(z.name);
    }

    updateCompass();
    updatePrompt();
    updateLeaves(dt);
  }

  function updateCompass() {
    var best = null, bestD = Infinity, bestX = 0, bestY = 0;
    BOOKS.forEach(function (b) {
      if (b.found) return;
      // Hidden books point to their zone, so the search still has to happen
      var tx = b.onGround ? b.x : ZONE_CENTER[b.zone].x;
      var ty = b.onGround ? b.y : ZONE_CENTER[b.zone].y;
      var d = dist(player.x, player.y, tx, ty);
      if (d < bestD) { bestD = d; best = b; bestX = tx; bestY = ty; }
    });
    if (!best) {
      arrowEl.style.display = 'none';
      distanceEl.textContent = 'All books found!';
      return;
    }
    arrowEl.style.display = 'block';
    var angle = Math.atan2(bestY - player.y, bestX - player.x) * 180 / Math.PI + 90;
    arrowEl.style.transform = 'rotate(' + angle.toFixed(1) + 'deg)';
    if (best.onGround) {
      var hint = bestD < 150 ? 'Very close' : (bestD < 400 ? 'Getting warmer' : 'Far away');
      distanceEl.textContent = hint + ': ' + best.title;
    } else {
      distanceEl.textContent = best.hint;
    }
  }

  function updatePrompt() {
    var text = '';
    if (state.inTent) {
      text = 'Press E or Esc to step out of the tent';
    } else if (!state.busted && !state.won) {
      var target = nearestInteractable();
      if (target && target.kind === 'tree') text = 'Press E or tap Search to shake the tree';
      else if (target && target.kind === 'cabinet') text = 'Press E or tap Search to open the cabinet';
      else if (target) text = 'Press E or tap Search to look in the ' + target.ref.name.toLowerCase();
    }
    if (text) {
      promptEl.textContent = text;
      promptEl.classList.add('show');
    } else {
      promptEl.classList.remove('show');
    }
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

  function resetLeaves() {
    leaves = [];
    var r = rng(99);
    for (var i = 0; i < 45; i++) {
      leaves.push({
        x: r() * 780,
        y: 620 + r() * 580,
        s: 0.6 + r() * 0.8,
        ph: r() * 6,
        sp: 20 + r() * 25,
        rot: r() * 6,
        col: LEAF_COLORS[i % LEAF_COLORS.length]
      });
    }
  }

  // ---------- Drawing: ground ----------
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

  function drawDusk() {
    ctx.fillStyle = 'rgba(20,30,80,0.16)';
    ctx.fillRect(0, 0, 780, 580);
  }

  function drawStands() {
    RINK_STANDS.forEach(function (s) {
      var rowH = s.h / s.rows;
      for (var r = 0; r < s.rows; r++) {
        ctx.fillStyle = r % 2 ? '#7f8c99' : '#97a3ae';
        ctx.fillRect(s.x, s.y + r * rowH, s.w, rowH);
      }
    });
    fans.forEach(drawFan);
  }

  function drawFan(f) {
    var bob = Math.sin(time * 3 + f.ph) * 0.6;
    fillRound(f.x - 6, f.y - 1 + bob, 12, 10, 4, f.shirt);
    circle(f.x, f.y - 5 + bob, 4.5, f.skin);
  }

  function drawGoals() {
    // Goal mouths
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(880, GOAL_Y, 14, GOAL_H);
    ctx.fillRect(1526, GOAL_Y, 14, GOAL_H);

    // Net backs
    GOAL_BACKS.forEach(function (g) {
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillRect(g.x, g.y, g.w, g.h);
      ctx.strokeStyle = 'rgba(211,47,47,0.9)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(g.x, g.y, g.w, g.h);
      ctx.beginPath();
      for (var y = g.y + 6; y < g.y + g.h; y += 8) {
        ctx.moveTo(g.x, y);
        ctx.lineTo(g.x + g.w, y);
      }
      ctx.stroke();
    });

    // Red posts
    ctx.fillStyle = '#d32f2f';
    ctx.fillRect(880, GOAL_Y - 3, 14, 3);
    ctx.fillRect(880, GOAL_Y + GOAL_H, 14, 3);
    ctx.fillRect(1526, GOAL_Y - 3, 14, 3);
    ctx.fillRect(1526, GOAL_Y + GOAL_H, 14, 3);
  }

  function drawRinkGround() {
    ctx.fillStyle = '#aab4bd';
    ctx.fillRect(820, 0, 780, 580);
    drawStands();

    ctx.fillStyle = '#2b3a46';
    RINK_WALLS.forEach(function (w) { ctx.fillRect(w.x, w.y, w.w, w.h); });

    // Entrance gate posts
    ctx.fillStyle = '#d32f2f';
    ctx.fillRect(1156, 494, 6, 26);
    ctx.fillRect(1258, 494, 6, 26);

    // Ice
    ctx.fillStyle = '#e6f5fb';
    ctx.fillRect(ICE.x, ICE.y, ICE.w, ICE.h);

    // Skate scratches
    ctx.strokeStyle = 'rgba(120,160,190,0.25)';
    ctx.lineWidth = 2;
    var r = rng(5);
    for (var i = 0; i < 14; i++) {
      var sx = ICE.x + r() * ICE.w, sy = ICE.y + r() * ICE.h;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(sx + r() * 120, sy - r() * 60, sx + r() * 160, sy + r() * 80, sx + r() * 200, sy + r() * 40 - 20);
      ctx.stroke();
    }

    // Center red line, blue lines
    ctx.fillStyle = 'rgba(211,47,47,0.85)';
    ctx.fillRect(1207, ICE.y, 6, ICE.h);
    ctx.fillStyle = 'rgba(30,136,229,0.75)';
    ctx.fillRect(1014, ICE.y, 12, ICE.h);
    ctx.fillRect(1394, ICE.y, 12, ICE.h);

    // Center face-off circle
    ctx.strokeStyle = 'rgba(30,136,229,0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(1210, 307, 60, 0, Math.PI * 2);
    ctx.stroke();
    circle(1210, 307, 6, 'rgba(211,47,47,0.85)');

    // Corner face-off circles
    [[960, 190], [1460, 190], [960, 424], [1460, 424]].forEach(function (p) {
      ctx.strokeStyle = 'rgba(211,47,47,0.8)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p[0], p[1], 30, 0, Math.PI * 2);
      ctx.stroke();
      circle(p[0], p[1], 4, 'rgba(211,47,47,0.85)');
    });

    // Goal creases
    ctx.fillStyle = 'rgba(30,136,229,0.25)';
    ctx.beginPath();
    ctx.arc(ICE.x, 307, 50, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ICE.x + ICE.w, 307, 50, Math.PI / 2, Math.PI * 1.5);
    ctx.fill();

    drawGoals();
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
    ctx.fillStyle = 'rgba(160,120,70,0.5)';
    ctx.beginPath();
    ctx.ellipse(PARK.bench.x, PARK.bench.y + 20, 60, 40, 0, 0, Math.PI * 2);
    ctx.fill();
    drawParkPath();
    drawCity();
  }

  function traceLoop(pts) {
    ctx.beginPath();
    pts.forEach(function (p, i) {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
  }

  function drawParkPath() {
    ctx.lineJoin = 'round';
    traceLoop(PARK_PATH_PTS);
    ctx.lineWidth = 22;
    ctx.strokeStyle = '#d8b983';
    ctx.stroke();
    traceLoop(PARK_PATH_PTS);
    ctx.lineWidth = 16;
    ctx.strokeStyle = '#e9d3a3';
    ctx.stroke();
  }

  function drawCity() {
    var palette = ['#56657a', '#67788e', '#4b5a72'];
    CITY.forEach(function (b, i) {
      ctx.fillStyle = palette[i % palette.length];
      ctx.fillRect(b.x, b.top, b.w, 1200 - b.top);
      ctx.fillStyle = '#3d4a5e';
      ctx.fillRect(b.x, b.top, b.w, 4);
      ctx.fillStyle = 'rgba(255,226,140,0.85)';
      for (var wy = b.top + 10; wy < 1188; wy += 14) {
        for (var wx = b.x + 8; wx < b.x + b.w - 8; wx += 12) {
          if ((wx * 7 + wy * 3) % 5 !== 0) ctx.fillRect(wx, wy, 5, 6);
        }
      }
    });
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
    ctx.fillStyle = '#5d4037';
    ctx.fillRect(820, 620, 780, 16);
    ctx.fillRect(820, 620, 16, 220);
    ctx.fillRect(820, 900, 16, 284);
    ctx.fillRect(1584, 620, 16, 580);
    ctx.fillRect(820, 1184, 780, 16);
    ctx.fillStyle = '#8d6e63';
    ctx.fillRect(836, 840, 10, 60);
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

  function drawVision(n) {
    var a = Math.atan2(n.hy, n.hx);
    ctx.beginPath();
    ctx.moveTo(n.x, n.y);
    ctx.arc(n.x, n.y, n.range, a - n.half, a + n.half);
    ctx.closePath();
    ctx.fillStyle = n.kind === 'ranger' ? 'rgba(255,70,70,0.14)' : 'rgba(255,200,70,0.12)';
    ctx.fill();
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

  function drawFallTree(t) {
    var pal = PARK.palette;
    var x = t.x, y = t.y;
    var sway = t.shake > 0 ? Math.sin(t.shake * 40) * 4 * (t.shake / 0.6) : 0;
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(x + 6, y + 6, 30, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5d4037';
    ctx.fillRect(x - 4, y - 14, 8, 22);
    var c = pal[t.c % pal.length];
    var c2 = pal[(t.c + 1) % pal.length];
    circle(x + sway, y - 42, 30, c);
    circle(x - 18 + sway * 0.7, y - 30, 20, c2);
    circle(x + 18 + sway * 0.7, y - 30, 20, c2);
    circle(x - 6 + sway * 1.2, y - 56, 16, pal[(t.c + 2) % pal.length]);
  }

  function drawTent(t) {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(t.x + t.w / 2, t.y + t.h + 4, t.w * 0.55, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    triangle(t.x, t.y + t.h, t.x + t.w / 2, t.y, t.x + t.w, t.y + t.h, t.color);
    triangle(t.x + t.w / 2, t.y, t.x + t.w, t.y + t.h, t.x + t.w / 2, t.y + t.h, 'rgba(0,0,0,0.12)');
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

  function drawLogBench(b) {
    var horiz = b.w >= b.h;
    fillRound(b.x, b.y, b.w, b.h, 10, '#7b4f2a');
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (var i = 0; i < 4; i++) {
      if (horiz) {
        ctx.fillRect(b.x + 12 + i * (b.w - 24) / 3, b.y + 4, 3, b.h - 8);
      } else {
        ctx.fillRect(b.x + 4, b.y + 12 + i * (b.h - 24) / 3, b.w - 8, 3);
      }
    }
    if (horiz) circle(b.x + b.w - 8, b.y + b.h / 2, 7, '#c69a6b');
    else circle(b.x + b.w / 2, b.y + b.h - 8, 7, '#c69a6b');
  }

  function drawBench() {
    var bx = PARK.bench.x - 60, by = PARK.bench.y;
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(bx + 4, by + 30, 120, 8);
    ctx.fillStyle = '#4e342e';
    ctx.fillRect(bx + 10, by + 10, 6, 26);
    ctx.fillRect(bx + 104, by + 10, 6, 26);
    fillRound(bx, by, 120, 14, 4, '#8d5524');
    fillRound(bx, by + 22, 120, 12, 4, '#8d5524');
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(bx + 4, by + 2, 112, 3);
    ctx.fillStyle = '#d7b35a';
    ctx.fillRect(bx + 52, by + 22, 16, 5);
  }

  function drawDinerTable(t, hasCake) {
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
    if (hasCake) {
      drawCake(x, y);
    } else {
      circle(x - 8, y - 4, 3, '#c0392b');
      circle(x + 9, y + 6, 3, '#2e7d4f');
    }
  }

  function drawCake(x, y) {
    // Base and top tiers
    fillRound(x - 16, y - 12, 32, 12, 4, '#b57edc');
    fillRound(x - 11, y - 22, 22, 10, 4, '#9b59d0');
    // Frosting drips
    ctx.fillStyle = '#e0b3ff';
    ctx.fillRect(x - 13, y - 13, 3, 5);
    ctx.fillRect(x - 3, y - 13, 3, 5);
    ctx.fillRect(x + 7, y - 13, 3, 5);
    // Sprinkles
    circle(x - 8, y - 6, 1.2, '#ffd166');
    circle(x + 4, y - 5, 1.2, '#06d6a0');
    circle(x + 10, y - 7, 1.2, '#ff5a5f');
    circle(x - 2, y - 18, 1.2, '#8ee3ef');
    // Mane
    circle(x - 9, y - 22, 3.5, '#ff7fd4');
    circle(x + 9, y - 22, 3.5, '#ff7fd4');
    circle(x, y - 26, 3, '#ff7fd4');
    // Horn
    triangle(x - 3, y - 24, x + 3, y - 24, x, y - 38, '#ffd700');
    // Eyes
    circle(x - 4, y - 18, 1.3, '#222');
    circle(x + 4, y - 18, 1.3, '#222');
    // Label when close
    if (dist(player.x, player.y, x, y) < 90) {
      ctx.font = 'bold 9px Arial, Helvetica, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.strokeText('Purple unicorn cake', x, y - 46);
      ctx.fillStyle = '#5b2a86';
      ctx.fillText('Purple unicorn cake', x, y - 46);
    }
  }

  function drawCabinet(c) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(c.x, c.y + c.h, c.w, 3);
    fillRound(c.x, c.y, c.w, c.h, 3, '#6d4c41');
    ctx.fillStyle = '#8d6e63';
    ctx.fillRect(c.x + 4, c.y + 4, c.w / 2 - 6, c.h - 8);
    ctx.fillRect(c.x + c.w / 2 + 2, c.y + 4, c.w / 2 - 6, c.h - 8);
    circle(c.x + c.w / 2 - 5, c.y + c.h / 2, 2, '#f0d890');
    circle(c.x + c.w / 2 + 5, c.y + c.h / 2, 2, '#f0d890');
  }

  function drawSeated(x, y, a, shirt) {
    var sx = x + Math.cos(a) * 46, sy = y + Math.sin(a) * 46;
    fillRound(sx - 6, sy - 4, 12, 10, 4, shirt);
    circle(sx, sy - 8, 5, '#f1c27d');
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
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(-10, -14, 20, 2);
    ctx.fillStyle = b.ink;
    ctx.font = 'bold 12px Arial, Helvetica, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.initial, 0, 1);
    ctx.restore();
  }

  function drawPerson(n) {
    var swing = n.moving ? Math.sin(n.walk) * 3.5 : 0;
    var x = n.x, y = n.y;
    var pants = n.kind === 'ranger' ? '#5a4632' : (n.kind === 'waiter' ? '#222' : '#3b4a6b');
    var skin = '#f1c27d';

    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(x + 2, y + 11, 10, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Legs
    ctx.fillStyle = pants;
    ctx.fillRect(x - 5 + swing * 0.5, y + 2, 4, 10);
    ctx.fillRect(x + 1 - swing * 0.5, y + 2, 4, 10);

    // Arms
    ctx.fillStyle = n.shirt;
    ctx.fillRect(x - 10, y - 5 - swing * 0.3, 3, 9);
    ctx.fillRect(x + 7, y - 5 + swing * 0.3, 3, 9);

    // Torso
    fillRound(x - 8, y - 7, 16, 14, 5, n.shirt);
    if (n.kind === 'waiter') {
      fillRound(x - 6, y - 3, 12, 10, 3, '#222');
    }
    if (n.kind === 'ranger') {
      circle(x + 4, y - 2, 2, '#f7c948');
    }

    // Head
    circle(x, y - 13, 6.5, skin);
    if (n.hat === 'ranger') {
      ctx.fillStyle = '#7a5a2e';
      ctx.beginPath();
      ctx.ellipse(x, y - 17, 11, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(x - 6, y - 23, 12, 7);
    } else if (n.hat === 'sun') {
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.ellipse(x, y - 17, 10, 3, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (n.hat === 'cap') {
      ctx.fillStyle = '#2d6cdf';
      ctx.fillRect(x - 6, y - 20, 12, 4);
    }

    // Eyes face the direction of travel
    var ex = n.hx * 1.5;
    circle(x - 2.5 + ex, y - 13.5, 1, '#222');
    circle(x + 2.5 + ex, y - 13.5, 1, '#222');

    // Waiter tray
    if (n.kind === 'waiter') {
      var tx = x + 12, ty = y - 6;
      ctx.fillStyle = '#c0c7cf';
      ctx.beginPath();
      ctx.ellipse(tx, ty, 7, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      circle(tx, ty - 2, 2, '#ffffff');
    }
    if (n.spotT > 0) {
      ctx.font = 'bold 13px Arial, Helvetica, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ff3b3b';
      ctx.fillText('!', x, y - 30);
    }
  }

  function drawSkater(s) {
    var name = s.name ? s.name.toUpperCase() : '#' + s.num;
    ctx.save();
    ctx.translate(s.x, s.y);

    // Shadow on the ice
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.beginPath();
    ctx.ellipse(2, 10, 12, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(s.ang);

    // Skates
    ctx.fillStyle = '#1b1b1b';
    ctx.fillRect(-7, -9, 14, 3);
    ctx.fillRect(-7, 6, 14, 3);

    // Jersey (burgundy) with white trim
    ctx.fillStyle = '#800020';
    ctx.beginPath();
    ctx.ellipse(0, 0, 10, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-9, -6, 18, 1.2);
    ctx.fillRect(-9, 5, 18, 1.2);

    // Name on the back of the jersey, reads along the skating direction
    ctx.font = 'bold 6px Arial, Helvetica, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var tw = ctx.measureText(name).width;
    var sc = Math.min(1, 16 / tw);
    ctx.save();
    ctx.scale(sc, 1);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(name, 0, 0.5);
    ctx.restore();

    // Helmet
    circle(4, 0, 5, '#ffffff');
    ctx.fillStyle = '#800020';
    ctx.fillRect(2.5, -4.5, 2.5, 9);

    // Stick
    ctx.strokeStyle = '#8b5a2b';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-4, 9);
    ctx.lineTo(-15, 13);
    ctx.stroke();

    ctx.restore();
  }

  function drawPuck(p) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(p.x + 2, p.y + 4, PUCK_R, PUCK_R * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#161616';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, PUCK_R, PUCK_R * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a3a3a';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - 1, PUCK_R * 0.6, PUCK_R * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawGoalie(g) {
    var x = g.x, y = g.y;
    var wiggle = Math.sin(time * 6) * 1.5;

    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(x + 2, y + 13, 14, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Leg pads
    fillRound(x - 9, y - 2, 8, 16, 3, '#f4f4f4');
    fillRound(x + 1, y - 2, 8, 16, 3, '#f4f4f4');
    ctx.fillStyle = '#d32f2f';
    ctx.fillRect(x - 9, y + 4, 8, 2);
    ctx.fillRect(x + 1, y + 4, 8, 2);

    // Red chest protector
    fillRound(x - 9, y - 12, 18, 14, 5, '#d32f2f');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x - 9, y - 4, 18, 2);

    // Glove and blocker
    circle(x - 11, y - 9 + wiggle, 4, '#f4f4f4');
    circle(x + 11, y - 9 - wiggle, 4, '#f4f4f4');

    // Helmet with cage
    circle(x, y - 17, 7, '#f4f4f4');
    ctx.strokeStyle = '#555555';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 5, y - 20, 10, 6);

    // Stick
    ctx.strokeStyle = '#8b5a2b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 11, y - 12);
    ctx.lineTo(x + 14, y + 10);
    ctx.stroke();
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

  // ---------- Drawing: lights, fireflies, particles ----------
  function drawFairyLights() {
    ctx.strokeStyle = 'rgba(40,40,40,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    LIGHT_STRINGS.forEach(function (s) {
      var p0 = stringPoint(s[0], s[1], 0);
      ctx.moveTo(p0.x, p0.y);
      for (var i = 1; i <= 20; i++) {
        var p = stringPoint(s[0], s[1], i / 20);
        ctx.lineTo(p.x, p.y);
      }
    });
    ctx.stroke();

    lightBulbs.forEach(function (b) {
      var twinkle = 0.55 + 0.45 * Math.sin(time * 2.2 + b.ph);
      ctx.globalAlpha = 0.15 * twinkle;
      circle(b.x, b.y, 6, b.col);
      ctx.globalAlpha = 0.6 + 0.4 * twinkle;
      circle(b.x, b.y, 2.2, b.col);
    });
    ctx.globalAlpha = 1;
  }

  function drawFireflies() {
    ctx.globalCompositeOperation = 'lighter';
    fireflies.forEach(function (f) {
      var x = f.cx + Math.cos(time * f.sp + f.ph) * f.rad + Math.sin(time * 0.3 + f.ph) * 20;
      var y = f.cy + Math.sin(time * f.sp * 1.3 + f.ph) * f.rad * 0.6;
      var glow = Math.max(0, Math.sin(time * 2.4 + f.ph * 2));
      var g = ctx.createRadialGradient(x, y, 0, x, y, 12);
      g.addColorStop(0, 'rgba(255,240,140,' + (0.85 * glow).toFixed(2) + ')');
      g.addColorStop(1, 'rgba(255,240,140,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,220,' + (0.4 + 0.6 * glow).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(x, y, 1.4, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawParticles() {
    particles.forEach(function (p) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.col;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 4, 2, p.rot, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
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

  function drawBookItems(items) {
    BOOKS.forEach(function (b) {
      if (b.onGround && !b.found) items.push({ y: b.y + 12, fn: function () { drawBook(b); } });
    });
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
    drawDusk();
    campers.concat(rangers).forEach(drawVision);

    var items = [];
    CAMP.pines.forEach(function (p) {
      items.push({ y: p[1], fn: function () { drawPine(p[0], p[1]); } });
    });
    CAMP.tents.forEach(function (t) {
      items.push({ y: t.y + t.h, fn: function () { drawTent(t); } });
    });
    items.push({ y: CAMP.fire.y + 10, fn: function () { drawCampfire(time); } });
    CAMP.benches.forEach(function (b) {
      items.push({ y: b.y + b.h, fn: function () { drawLogBench(b); } });
    });
    PARK.trees.forEach(function (t) {
      items.push({ y: t.y, fn: function () { drawFallTree(t); } });
    });
    items.push({ y: PARK.bench.y + 30, fn: drawBench });
    DINER.tables.forEach(function (t, i) {
      items.push({ y: t[1] + 34, fn: function () { drawDinerTable(t, i === DINER.cakeIndex); } });
    });
    DINER.seats.forEach(function (s, k) {
      var t = DINER.tables[s.t];
      items.push({
        y: t[1] + 50,
        fn: function () {
          drawSeated(t[0], t[1], Math.PI / 4 + s.a * Math.PI / 2, SEAT_SHIRTS[k % SEAT_SHIRTS.length]);
        }
      });
    });
    CABINETS.forEach(function (c) {
      items.push({ y: c.y + c.h, fn: function () { drawCabinet(c); } });
    });
    drawBookItems(items);
    campers.concat(rangers, waiters).forEach(function (n) {
      items.push({ y: n.y + 12, fn: function () { drawPerson(n); } });
    });
    skaters.forEach(function (sk) {
      items.push({ y: sk.y + 12, fn: function () { drawSkater(sk); } });
    });
    goalies.forEach(function (g) {
      items.push({ y: g.y + 12, fn: function () { drawGoalie(g); } });
    });
    pucks.forEach(function (p) {
      items.push({ y: p.y + 3, fn: function () { drawPuck(p); } });
    });
    items.push({ y: player.y + 12, fn: drawPlayer });

    items.sort(function (a, b) { return a.y - b.y; });
    items.forEach(function (it) { it.fn(); });

    drawFairyLights();
    drawFireflies();
    drawParticles();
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
      return;
    }
    if (e.key === 'Escape' && state.inTent) {
      exitTent();
      return;
    }
    if (!e.repeat && (e.key === 'e' || e.key === 'E' || e.key === ' ')) {
      e.preventDefault();
      doAction();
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

  if (actionBtn) {
    actionBtn.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      doAction();
    });
  }

  if (tentExitBtn) {
    tentExitBtn.addEventListener('click', exitTent);
  }

  restartBtn.addEventListener('click', function () {
    resetAll('New hunt! Find the four Lyn Painter books.');
  });

  // ---------- Boot ----------
  BOOKS.forEach(resetBook);
  placeHidden();
  buildSolids();
  buildNPCs();
  buildFans();
  buildLights();
  buildFireflies();
  resetLeaves();
  window.addEventListener('resize', resize);
  resize();
  renderChips();
  showToast('Find the four Lyn Painter books. Rangers, skaters, goalies and waiters are watching!');
  requestAnimationFrame(frame);
})();
