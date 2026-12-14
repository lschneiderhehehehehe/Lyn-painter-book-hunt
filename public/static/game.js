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
  var levelEl = document.getElementById('level-screen');
  var levelTitleEl = document.getElementById('level-title');
  var levelTextEl = document.getElementById('level-text');
  var levelNextBtn = document.getElementById('level-next-btn');
  var menuEl = document.getElementById('menu-screen');
  var menuBooksEl = document.getElementById('menu-books');
  var menuResumeBtn = document.getElementById('menu-resume-btn');
  var menuBtn = document.getElementById('menu-btn');

  var time = 0;
  var currentZoneId = null;
  var bannerTimer = null;
  var toastTimer = null;
  var winTimer = null;
  var bustTimer = null;
  var state = { busted: false, won: false, paused: false, inTent: null, inMenu: true };
  // Each book is one level. level indexes ORDER (the play order chosen in the menu)
  var level = 0;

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
  // spawn: where the player starts when this book's level begins
  var BOOKS = [
    { id: 'movies', title: 'Better Than the Movies', initial: 'B', zone: 'camp', color: '#ffd60a', ink: '#3b2a00',
      hint: 'Search the tents at the campsite', startOnGround: false, x: 0, y: 0, spawn: { x: 390, y: 470 } },
    { id: 'skating', title: 'Fake Skating', initial: 'F', zone: 'rink', color: '#2a9df4', ink: '#fff',
      hint: 'Check the goals at the hockey rink', startOnGround: true, x: 1546, y: 300, spawn: { x: 1210, y: 440 } },
    { id: 'trust', title: 'Trust Fall', initial: 'T', zone: 'park', color: '#ff8c1a', ink: '#fff',
      hint: 'Shake the trees in the autumn park', startOnGround: false, x: 586, y: 1098, spawn: { x: 200, y: 760 } },
    { id: 'doover', title: 'The Do-Over', initial: 'D', zone: 'diner', color: '#ff69b4', ink: '#fff',
      hint: 'Search the cabinets along the back wall', startOnGround: false, x: 0, y: 0, spawn: { x: 1000, y: 870 } }
  ];
  // Play order. The main menu puts the chosen book first; the rest keep this order.
  var ORDER = BOOKS.slice();
  var huntStarted = false;

  function activeBook() { return ORDER[level]; }
  function isActive(b) { return b === activeBook(); }
  function zoneName(id) {
    for (var i = 0; i < ZONES.length; i++) if (ZONES[i].id === id) return ZONES[i].name;
    return '';
  }

  // Nearest spot to (x, y) where the player fits without hitting a solid
  function findFree(x, y) {
    if (!collides(x, y, PLAYER_R)) return { x: x, y: y };
    for (var r = 10; r < 400; r += 10) {
      for (var a = 0; a < 12; a++) {
        var nx = x + Math.cos(a * Math.PI / 6) * r;
        var ny = y + Math.sin(a * Math.PI / 6) * r;
        if (!collides(nx, ny, PLAYER_R)) return { x: nx, y: ny };
      }
    }
    return { x: SPAWN.x, y: SPAWN.y };
  }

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
  var fireflies = [];

  // ----- Rink -----
  var ICE = { x: 894, y: 114, w: 632, h: 386 };
  var RINK_WALLS = [
    { x: 880, y: 100, w: 660, h: 14 },   // top boards
    { x: 880, y: 100, w: 14, h: 130 },   // left upper (gap y 230-270 is the rink's west door from the campsite gate)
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

  // ---------- Area walls ----------
  // Hedges fill the sand gaps between the four areas. The gaps in them are gates.
  var HEDGES = [
    { x: 780, y: 0, w: 40, h: 230 },     // camp | rink (north)
    { x: 780, y: 310, w: 40, h: 520 },   // camp and park | rink and restaurant
    { x: 780, y: 910, w: 40, h: 290 },   // park | restaurant (south)
    { x: 0, y: 580, w: 340, h: 40 },     // camp | park (west)
    { x: 430, y: 580, w: 1170, h: 40 }   // camp and park | rink and restaurant (east)
  ];
  // Walkable openings in the walls (drawn as sand paths)
  var GATES = [
    { x: 780, y: 230, w: 40, h: 80 },    // campsite to rink
    { x: 340, y: 580, w: 90, h: 40 },    // campsite to park
    { x: 780, y: 830, w: 56, h: 80 }     // park to the restaurant door
  ];

  // ---------- Collision solids ----------
  var solids = [];

  function buildSolids() {
    solids.length = 0;
    function rect(x, y, w, h) { solids.push({ t: 'rect', x: x, y: y, w: w, h: h }); }
    function circ(x, y, r) { solids.push({ t: 'circle', x: x, y: y, r: r }); }

    // Area walls
    HEDGES.forEach(function (h) { rect(h.x, h.y, h.w, h.h); });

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
    if (c.hasBook && isActive(doover) && !doover.found) {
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
    if (t.book && isActive(trust) && !trust.found) {
      if (trust.onGround) {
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
    clearTimeout(winTimer);
    if (allFound()) {
      state.won = true;
      winTimer = setTimeout(showWin, 900);
    } else {
      state.paused = true;
      winTimer = setTimeout(showLevelDone, 900);
    }
  }

  function showLevelDone() {
    state.inTent = null;
    tentEl.classList.remove('show');
    var next = ORDER[level + 1];
    levelTitleEl.textContent = 'Level ' + (level + 1) + ' complete!';
    levelTextEl.textContent = 'You found ' + activeBook().title + '. Next up: ' +
      next.title + ' in the ' + zoneName(next.zone) + '.';
    levelNextBtn.textContent = 'Start level ' + (level + 2);
    levelEl.classList.add('show');
  }

  function nextLevel() {
    if (!state.paused || level + 1 >= ORDER.length) return;
    level++;
    state.paused = false;
    levelEl.classList.remove('show');
    var b = activeBook();
    resetLevel('Level ' + (level + 1) + ': find ' + b.title + '. ' + b.hint + '.');
  }

  function enterTent(t) {
    state.inTent = t;
    rangers.forEach(function (r) { r.alertT = 0; });
    var movies = bookById('movies');
    var text;
    if (t.hasBook && isActive(movies) && !movies.found) {
      text = 'You crawl inside and find Better Than the Movies tucked under a sleeping bag!';
      collectBook(movies);
    } else if (t.hasBook && movies.found) {
      text = 'Just a sleeping bag and a lantern now.';
    } else if (t.hasBook) {
      text = 'Sleeping bags, a lantern and a snack wrapper. Nothing for this level in here.';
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
    if (state.busted || state.won || state.paused || state.inMenu) return;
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
    ORDER.forEach(function (b) {
      var li = document.createElement('li');
      li.className = 'book-chip' + (b.found ? ' found' : '') + (isActive(b) && !b.found ? ' current' : '');
      var sw = document.createElement('span');
      sw.className = 'book-swatch';
      sw.style.background = b.color;
      var label = document.createElement('span');
      label.textContent = (ORDER.indexOf(b) + 1) + '. ' + b.title + (b.found ? ' \u2713' : '');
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
      resetLevel('Back to the start of this level. Try again!');
    }, 2200);
  }

  // Put the player and NPCs back at the start of the current level.
  // Books already found stay found.
  function resetLevel(msg) {
    var sp = activeBook().spawn;
    var f = findFree(sp.x, sp.y);
    player.x = f.x;
    player.y = f.y;
    player.moving = false;
    state.inTent = null;
    tentEl.classList.remove('show');
    campers.concat(rangers, waiters).forEach(resetWalker);
    skaters.forEach(resetSkater);
    resetPucks();
    resetGoalies();
    particles = [];
    currentZoneId = null;
    renderChips();
    showToast(msg);
  }

  // Start a new hunt: every book is hidden again and the first level begins
  function resetAll(msg) {
    BOOKS.forEach(resetBook);
    placeHidden();
    PARK.trees.forEach(function (t) { t.shake = 0; });
    clearTimeout(bustTimer);
    bustedEl.classList.remove('show');
    state.busted = false;
    state.won = false;
    state.paused = false;
    state.inMenu = false;
    level = 0;
    menuEl.classList.remove('show');
    levelEl.classList.remove('show');
    hideWin();
    clearTimeout(winTimer);
    resetLevel(msg || 'New hunt! Level 1: find ' + activeBook().title + '.');
  }

  // ---------- Main menu ----------
  function buildMenu() {
    menuBooksEl.innerHTML = '';
    BOOKS.forEach(function (b) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-book';
      btn.style.setProperty('--book-color', b.color);
      var sw = document.createElement('span');
      sw.className = 'menu-swatch';
      var txt = document.createElement('span');
      txt.className = 'menu-book-text';
      var title = document.createElement('strong');
      title.textContent = b.title;
      var zone = document.createElement('span');
      zone.className = 'menu-zone';
      zone.textContent = zoneName(b.zone);
      var hint = document.createElement('span');
      hint.className = 'menu-hint';
      hint.textContent = b.hint + '.';
      txt.appendChild(title);
      txt.appendChild(zone);
      txt.appendChild(hint);
      btn.appendChild(sw);
      btn.appendChild(txt);
      btn.addEventListener('click', function () { startHunt(b.id); });
      menuBooksEl.appendChild(btn);
    });
  }

  function showMenu() {
    state.inMenu = true;
    state.inTent = null;
    tentEl.classList.remove('show');
    promptEl.classList.remove('show');
    hideWin();
    menuResumeBtn.hidden = !(huntStarted && !allFound());
    menuEl.classList.add('show');
    var focusEl = menuResumeBtn.hidden ? menuBooksEl.querySelector('button') : menuResumeBtn;
    if (focusEl) focusEl.focus();
  }

  function resumeHunt() {
    if (!huntStarted || allFound()) return;
    state.inMenu = false;
    menuEl.classList.remove('show');
    showToast('Back to the hunt. Find ' + activeBook().title + '.');
  }

  function startHunt(firstId) {
    var first = bookById(firstId) || BOOKS[0];
    ORDER = [first].concat(BOOKS.filter(function (b) { return b !== first; }));
    huntStarted = true;
    resetAll('Level 1: find ' + first.title + '. ' + first.hint + '.');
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
    if (state.busted || state.paused || state.inMenu) return;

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
      var ab = activeBook();
      if (ab.onGround && !ab.found && dist(player.x, player.y, ab.x, ab.y) < PICKUP_R) {
        collectBook(ab);
      }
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
    var b = activeBook();
    if (b.found) {
      arrowEl.style.display = 'none';
      distanceEl.textContent = 'Level complete!';
      return;
    }
    // Hidden books point to their zone, so the search still has to happen
    var tx = b.onGround ? b.x : ZONE_CENTER[b.zone].x;
    var ty = b.onGround ? b.y : ZONE_CENTER[b.zone].y;
    var d = dist(player.x, player.y, tx, ty);
    arrowEl.style.display = 'block';
    var angle = Math.atan2(ty - player.y, tx - player.x) * 180 / Math.PI + 90;
    arrowEl.style.transform = 'rotate(' + angle.toFixed(1) + 'deg)';
    if (b.onGround) {
      var hint = d < 150 ? 'Very close' : (d < 400 ? 'Getting warmer' : 'Far away');
      distanceEl.textContent = hint + ': ' + b.title;
    } else {
      distanceEl.textContent = b.hint;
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

  // ---------- Loop ----------
  var lastTs = 0;
  function frame(ts) {
    var dt = lastTs ? Math.min((ts - lastTs) / 1000, 0.05) : 0;
    lastTs = ts;
    update(dt);
    if (window.HuntRender3D) window.HuntRender3D.frame(dt);
    requestAnimationFrame(frame);
  }

  function resize() {
    if (window.HuntRender3D) window.HuntRender3D.resize();
  }

  // ---------- Input ----------
  var KEYMAP = {
    ArrowUp: 'up', w: 'up', W: 'up',
    ArrowDown: 'down', s: 'down', S: 'down',
    ArrowLeft: 'left', a: 'left', A: 'left',
    ArrowRight: 'right', d: 'right', D: 'right'
  };

  window.addEventListener('keydown', function (e) {
    if (state.inMenu) {
      if (e.key === 'Escape') resumeHunt();
      return;
    }
    var dir = KEYMAP[e.key];
    if (dir) {
      keys[dir] = true;
      e.preventDefault();
      return;
    }
    if (e.key === 'Escape') {
      if (state.inTent) exitTent();
      else showMenu();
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

  levelNextBtn.addEventListener('click', nextLevel);

  restartBtn.addEventListener('click', function () { showMenu(); });
  menuBtn.addEventListener('click', function () { showMenu(); });
  menuResumeBtn.addEventListener('click', resumeHunt);

  // ---------- Bridge for the 3D renderer (render3d.js) ----------
  window.HuntWorld = {
    WORLD_W: WORLD_W, WORLD_H: WORLD_H, PUCK_R: PUCK_R,
    ZONES: ZONES, CAMP: CAMP, PARK: PARK, DINER: DINER, CABINETS: CABINETS, CITY: CITY,
    ICE: ICE, RINK_WALLS: RINK_WALLS, GOAL_BACKS: GOAL_BACKS, GOAL_Y: GOAL_Y, GOAL_H: GOAL_H,
    RINK_STANDS: RINK_STANDS, LIGHT_STRINGS: LIGHT_STRINGS, BULB_COLS: BULB_COLS,
    SEAT_SHIRTS: SEAT_SHIRTS, LAKE_PTS: LAKE_PTS, PARK_PATH_PTS: PARK_PATH_PTS,
    BOOKS: BOOKS, player: player, state: state,
    getTime: function () { return time; },
    activeBook: activeBook,
    collides: collides,
    HEDGES: HEDGES,
    GATES: GATES,
    get order() { return ORDER; },
    toast: showToast,
    get campers() { return campers; },
    get rangers() { return rangers; },
    get waiters() { return waiters; },
    get skaters() { return skaters; },
    get goalies() { return goalies; },
    get pucks() { return pucks; },
    get fans() { return fans; },
    get fireflies() { return fireflies; },
    get leaves() { return leaves; },
    get particles() { return particles; }
  };

  // ---------- Boot ----------
  BOOKS.forEach(resetBook);
  placeHidden();
  buildSolids();
  var sp0 = findFree(ORDER[0].spawn.x, ORDER[0].spawn.y);
  player.x = sp0.x;
  player.y = sp0.y;
  buildNPCs();
  buildFans();
  buildFireflies();
  resetLeaves();
  window.addEventListener('resize', resize);
  resize();
  buildMenu();
  renderChips();
  showMenu();
    try {
    if (window.HuntRender3D) window.HuntRender3D.init(window.HuntWorld);
  } catch (err) {
    showToast('The 3D view could not start: ' + err.message);
    console.error(err);
  }
  requestAnimationFrame(frame);
})();
