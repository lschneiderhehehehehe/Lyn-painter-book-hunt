/* Lyn Painter Book Hunt - 3D renderer (Three.js).
 * game.js owns the rules, collisions and AI. This file only draws the world it
 * exposes on window.HuntWorld. World (x, y) maps to 3D (X = x, Z = y); heights
 * are in the same units (about 1 unit = 1 px of the old 2D map).
 */
(function () {
  'use strict';

  var T = window.THREE;
  var PI = Math.PI;
  var FOV = 42;
  var PITCH = 55 * PI / 180;

  var W = null;
  var renderer = null;
  var scene = null;
  var camera = null;
  var sun = null;
  var fireLight = null;
  var glowTex = null;
  var camPos = null;
  var clock = 0;
  var actors = [];
  var matCache = {};
  var geoCache = {};

  // ---------- Helpers ----------
  function mat(color, opts) {
    var key = color + '|' + (opts ? JSON.stringify(opts) : '');
    if (!matCache[key]) {
      var o = { color: color, roughness: 0.85, metalness: 0 };
      if (opts) for (var k in opts) o[k] = opts[k];
      matCache[key] = new T.MeshStandardMaterial(o);
    }
    return matCache[key];
  }

  function geo(key, make) {
    if (!geoCache[key]) geoCache[key] = make();
    return geoCache[key];
  }
  function boxG(w, h, d) {
    return geo('b' + w + '_' + h + '_' + d, function () { return new T.BoxGeometry(w, h, d); });
  }
  function cylG(rt, rb, h, seg) {
    return geo('c' + rt + '_' + rb + '_' + h + '_' + seg, function () {
      return new T.CylinderGeometry(rt, rb, h, seg);
    });
  }
  function sphG(r) {
    return geo('s' + r, function () { return new T.SphereGeometry(r, 12, 10); });
  }

  function add(parent, mesh, x, y, z) {
    mesh.position.set(x || 0, y || 0, z || 0);
    parent.add(mesh);
    return mesh;
  }
  function box(parent, w, h, d, color, x, y, z, opts) {
    var m = new T.Mesh(boxG(w, h, d), mat(color, opts));
    m.castShadow = true;
    m.receiveShadow = true;
    return add(parent, m, x, y, z);
  }
  function cyl(parent, rt, rb, h, seg, color, x, y, z, opts) {
    var m = new T.Mesh(cylG(rt, rb, h, seg), mat(color, opts));
    m.castShadow = true;
    m.receiveShadow = true;
    return add(parent, m, x, y, z);
  }
  function sph(parent, r, color, x, y, z, opts) {
    var m = new T.Mesh(sphG(r), mat(color, opts));
    m.castShadow = true;
    return add(parent, m, x, y, z);
  }
  function grp(parent, x, y, z) {
    var g = new T.Group();
    g.position.set(x || 0, y || 0, z || 0);
    parent.add(g);
    return g;
  }

  // Flat ground piece centred on (x + w/2, z + d/2)
  function ground(x, z, w, d, color, y) {
    var g = new T.PlaneGeometry(w, d);
    g.rotateX(-PI / 2);
    var m = new T.Mesh(g, mat(color));
    m.receiveShadow = true;
    return add(scene, m, x + w / 2, y || 0, z + d / 2);
  }

  // Ground texture with random speckles (grass, leaves)
  function speckleTex(base, specks, seed) {
    var r = rng(seed);
    return canvasTex(128, 128, function (g) {
      g.fillStyle = base;
      g.fillRect(0, 0, 128, 128);
      for (var i = 0; i < 260; i++) {
        g.fillStyle = specks[i % specks.length];
        g.fillRect(r() * 124, r() * 124, 2 + r() * 2, 2 + r() * 2);
      }
    });
  }

  // Textured flat ground piece, tiled every `tile` world units
  function texGround(x, z, w, d, tex, tile, y) {
    var t = tex.clone();
    t.wrapS = T.RepeatWrapping;
    t.wrapT = T.RepeatWrapping;
    t.repeat.set(w / tile, d / tile);
    t.needsUpdate = true;
    var g = new T.PlaneGeometry(w, d);
    g.rotateX(-PI / 2);
    var m = new T.Mesh(g, new T.MeshStandardMaterial({ map: t, roughness: 0.95 }));
    m.receiveShadow = true;
    return add(scene, m, x + w / 2, y || 0, z + d / 2);
  }

  // Flat polygon from {x, y} points (y becomes Z)
  function polyGeo(pts) {
    var s = new T.Shape();
    pts.forEach(function (p, i) {
      if (i === 0) s.moveTo(p.x, -p.y);
      else s.lineTo(p.x, -p.y);
    });
    var g = new T.ShapeGeometry(s);
    g.rotateX(-PI / 2);
    return g;
  }

  // Flat ribbon along a path of {x, y} points, centred on the path
  function ribbon(pts, width, color, y, closed) {
    var n = pts.length, pos = [], idx = [], i;
    for (i = 0; i < n; i++) {
      var a = closed ? pts[(i - 1 + n) % n] : pts[Math.max(0, i - 1)];
      var b = closed ? pts[(i + 1) % n] : pts[Math.min(n - 1, i + 1)];
      var tx = b.x - a.x, tz = b.y - a.y;
      var l = Math.sqrt(tx * tx + tz * tz) || 1;
      var nx = -tz / l, nz = tx / l;
      var p = pts[i];
      pos.push(p.x + nx * width / 2, y, p.y + nz * width / 2, p.x - nx * width / 2, y, p.y - nz * width / 2);
    }
    var segs = closed ? n : n - 1;
    for (i = 0; i < segs; i++) {
      var j = (i + 1) % n;
      var a0 = i * 2, a1 = i * 2 + 1, b0 = j * 2, b1 = j * 2 + 1;
      idx.push(a0, b0, a1, a1, b0, b1);
    }
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    var m = new T.Mesh(g, mat(color, { side: T.DoubleSide }));
    m.receiveShadow = true;
    scene.add(m);
    return m;
  }

  function canvasTex(w, h, draw) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    return t;
  }

  function textTex(text, bg, fg, w, h, font) {
    return canvasTex(w, h, function (g, cw, ch) {
      g.fillStyle = bg;
      g.fillRect(0, 0, cw, ch);
      g.fillStyle = fg;
      g.font = font;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, cw / 2, ch / 2 + 2);
    });
  }

  function glowTexture() {
    return canvasTex(64, 64, function (g) {
      var gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.3, 'rgba(255,255,255,0.5)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
    });
  }

  function glowSprite(color, size, opacity) {
    var m = new T.SpriteMaterial({
      map: glowTex, color: color, transparent: true, opacity: opacity,
      blending: T.AdditiveBlending, depthWrite: false
    });
    var s = new T.Sprite(m);
    s.scale.set(size, size, 1);
    return s;
  }

  function labelSprite(tex, w, h, y) {
    var s = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    s.scale.set(w, h, 1);
    s.position.y = y;
    return s;
  }

  function rng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // Turn an object's yaw toward a target yaw, the short way round
  function turnTo(obj, target, dt) {
    var cur = obj.rotation.y;
    var d = ((target - cur) % (2 * PI) + 3 * PI) % (2 * PI) - PI;
    obj.rotation.y = cur + d * Math.min(1, dt * 12);
  }

  // Yaw for a heading (hx, hz). Local +X is forward.
  function yawFor(hx, hz) {
    return -Math.atan2(hz, hx);
  }

  // ---------- Characters ----------
  // Local +X is forward. Legs and arms pivot at hip and shoulder.
  function person(opts) {
    var root = new T.Group();
    var skin = opts.skin || '#f1c27d';
    var pants = opts.pants || '#3b4a6b';
    var shirt = opts.shirt;
    var rig = { root: root };

    rig.legL = grp(root, 0, 12, -3.4);
    rig.legR = grp(root, 0, 12, 3.4);
    box(rig.legL, 4, 12, 4, pants, 0, -6, 0);
    box(rig.legR, 4, 12, 4, pants, 0, -6, 0);

    box(root, 8, 13, 14, shirt, 0, 18.5, 0);
    if (opts.apron) box(root, 1.4, 9, 11, opts.apron, 4.4, 17, 0);

    rig.armL = grp(root, 0, 23, -9);
    rig.armR = grp(root, 0, 23, 9);
    box(rig.armL, 3.5, 11, 3.5, shirt, 0, -5, 0);
    box(rig.armR, 3.5, 11, 3.5, shirt, 0, -5, 0);
    sph(rig.armL, 2, skin, 0, -11, 0);
    sph(rig.armR, 2, skin, 0, -11, 0);

    rig.head = grp(root, 0, 31, 0);
    sph(rig.head, 5.5, skin, 0, 0, 0);
    sph(rig.head, 0.9, '#222222', 4.7, 1, -2.2);
    sph(rig.head, 0.9, '#222222', 4.7, 1, 2.2);
    if (opts.hair) sph(rig.head, 5.9, opts.hair, -1.1, 1.3, 0);

    if (opts.hat === 'ranger') {
      cyl(rig.head, 8, 8, 0.8, 14, '#7a5a2e', 0, 5.5, 0);
      cyl(rig.head, 5, 5.5, 4.5, 12, '#7a5a2e', 0, 8, 0);
    } else if (opts.hat === 'sun') {
      cyl(rig.head, 8, 8, 0.8, 14, '#ffd166', 0, 5.6, 0);
    } else if (opts.hat === 'cap') {
      box(rig.head, 8, 3, 8, opts.hatColor || '#2d6cdf', 0, 4.5, 0);
      box(rig.head, 4.5, 0.8, 7.5, opts.hatColor || '#2d6cdf', 5, 3.2, 0);
    } else if (opts.hat === 'helmet') {
      sph(rig.head, 6, '#ffffff', -0.5, 1.2, 0);
      box(rig.head, 1.2, 3.5, 9, '#222222', 5.2, 0.8, 0);
    }

    if (opts.badge) sph(root, 1.2, opts.badge, 4.5, 19, 4);

    if (opts.alert) {
      rig.alert = labelSprite(textTex('!', 'rgba(0,0,0,0)', '#ff3b3b', 32, 32, 'bold 28px Arial'), 9, 9, 42);
      rig.alert.visible = false;
      root.add(rig.alert);
    }
    return rig;
  }

  function stride(rig, moving, walk) {
    var s = moving ? Math.sin(walk) * 0.7 : 0;
    rig.legL.rotation.z = s;
    rig.legR.rotation.z = -s;
    rig.armL.rotation.z = -s * 0.8;
    rig.armR.rotation.z = s * 0.8;
  }

  function goalieRig() {
    var root = new T.Group();
    box(root, 7, 16, 8, '#f4f4f4', 0, 8, -4.5);
    box(root, 7, 16, 8, '#f4f4f4', 0, 8, 4.5);
    box(root, 11, 17, 22, '#d32f2f', 0, 24.5, 0);
    sph(root, 3.8, '#f4f4f4', 4, 27, -12);
    sph(root, 3.8, '#f4f4f4', 4, 27, 12);
    sph(root, 6.5, '#f4f4f4', 1, 38, 0);
    box(root, 1.2, 6, 9, '#555555', 6.8, 38, 0);
    box(root, 1.5, 1.5, 24, '#8b5a2b', 10, 3, 12);
    return root;
  }

  // Vision cone on the ground (flat fan, local +X is the heading)
  function visionCone(range, half, color) {
    var seg = 24, pos = [0, 0, 0], idx = [], i;
    for (i = 0; i <= seg; i++) {
      var a = -half + (2 * half * i) / seg;
      pos.push(Math.cos(a) * range, 0, Math.sin(a) * range);
    }
    for (i = 1; i <= seg; i++) idx.push(0, i, i + 1);
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    return new T.Mesh(g, new T.MeshBasicMaterial({
      color: color, transparent: true, opacity: 0.16, depthWrite: false, side: T.DoubleSide
    }));
  }

  // ---------- Lights ----------
  function buildLights() {
    scene.add(new T.HemisphereLight(0xeaf6ff, 0x7a6a4a, 1.3));

    sun = new T.DirectionalLight(0xfff4e0, 1.6);
    sun.position.set(900, 1000, 450);
    sun.target.position.set(800, 0, 600);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    var sc = sun.shadow.camera;
    sc.left = -1100; sc.right = 1100; sc.top = 1100; sc.bottom = -1100;
    sc.near = 100; sc.far = 3000;
    sun.shadow.bias = -0.0008;
    scene.add(sun);
    scene.add(sun.target);

    fireLight = new T.PointLight(0xff9a3c, 25, 260, 1);
    fireLight.position.set(W.CAMP.fire.x, 26, W.CAMP.fire.y);
    scene.add(fireLight);
  }

  // ---------- Ground ----------
  function buildGround() {
    ground(-1200, -1200, 4000, 4000, '#c9a677', -0.3);
    var grass = speckleTex('#8fcf7a', ['#7dbf69', '#a6dd8c', '#6fb35c'], 3);
    var leafy = speckleTex('#c9a13f', ['#b8912f', '#dbb653', '#a8792a'], 9);
    texGround(0, 0, 780, 580, grass, 60, 0);   // campsite
    ground(820, 0, 780, 580, '#aab4bd', 0);    // rink floor and stands
    texGround(0, 620, 780, 580, leafy, 60, 0); // autumn park

    // restaurant checkered floor
    var tex = canvasTex(128, 128, function (g) {
      for (var i = 0; i < 2; i++) {
        for (var j = 0; j < 2; j++) {
          g.fillStyle = (i + j) % 2 === 0 ? '#f4efe3' : '#e2d3b5';
          g.fillRect(i * 64, j * 64, 64, 64);
        }
      }
    });
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(780 / 80, 580 / 80);
    var fg = new T.PlaneGeometry(780, 580);
    fg.rotateX(-PI / 2);
    var fm = new T.Mesh(fg, new T.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
    fm.receiveShadow = true;
    add(scene, fm, 1210, 0, 910);
  }

  // ---------- Campsite ----------
  function pine(x, y) {
    var g = grp(scene, x, 0, y);
    cyl(g, 4, 4, 20, 8, '#6d4321', 0, 10, 0);
    cyl(g, 0, 26, 52, 12, '#2e7d4f', 0, 34, 0);
    cyl(g, 0, 21, 44, 12, '#37935c', 0, 54, 0);
  }

  function tent(t) {
    var hw = t.w / 2, depth = t.h * 0.9, H = 52;
    var s = new T.Shape();
    s.moveTo(-hw, 0);
    s.lineTo(hw, 0);
    s.lineTo(0, H);
    s.lineTo(-hw, 0);
    var g = new T.ExtrudeGeometry(s, { depth: depth, bevelEnabled: false });
    g.translate(0, 0, -depth / 2);
    var m = new T.Mesh(g, mat(t.color, { side: T.DoubleSide }));
    m.castShadow = true;
    m.receiveShadow = true;
    add(scene, m, t.x + hw, 0, t.y + t.h / 2);

    var ds = new T.Shape();
    ds.moveTo(-hw * 0.28, 0);
    ds.lineTo(hw * 0.28, 0);
    ds.lineTo(0, H * 0.6);
    ds.lineTo(-hw * 0.28, 0);
    var dm = new T.Mesh(new T.ShapeGeometry(ds), mat('#2a2018', { side: T.DoubleSide }));
    add(scene, dm, t.x + hw, 0.2, t.y + t.h / 2 + depth / 2 + 0.3);
  }

  function campfire() {
    var f = W.CAMP.fire;
    var root = grp(scene, f.x, 0, f.y);
    var i, k;
    for (i = 0; i < 9; i++) {
      var a = i / 9 * 2 * PI;
      cyl(root, 5, 5, 4, 8, '#7d7d7d', Math.cos(a) * 22, 2, Math.sin(a) * 22);
    }
    [0.5, -0.5].forEach(function (yaw) {
      var lg = grp(root, 0, 4, 0);
      lg.rotation.y = yaw;
      var log = cyl(lg, 4, 4, 36, 6, '#6d4321', 0, 0, 0);
      log.rotation.z = PI / 2;
    });

    var cols = ['#ff7a18', '#ffb830', '#fff176'];
    var flames = [];
    for (k = 0; k < 3; k++) {
      var w = 18 - k * 5, h = 30 - k * 7;
      flames.push(cyl(root, 0, w, h, 10, cols[k], 0, 4 + h / 2, 0, { emissive: cols[k], emissiveIntensity: 0.6 }));
    }
    var disc = new T.Mesh(new T.CircleGeometry(70, 24), new T.MeshBasicMaterial({
      color: '#ffb070', transparent: true, opacity: 0.18, depthWrite: false
    }));
    disc.rotation.x = -PI / 2;
    add(scene, disc, f.x, 0.6, f.y);

    actors.push(function (dt, t) {
      flames.forEach(function (fl, n) { fl.scale.y = 0.85 + 0.25 * Math.sin(t * 10 + n * 1.7); });
      fireLight.intensity = 25 + 5 * Math.sin(t * 9) + 2 * Math.sin(t * 23);
    });
  }

  function logBench(b) {
    var horiz = b.w >= b.h;
    var r = Math.min(b.w, b.h) / 2;
    var len = Math.max(b.w, b.h);
    var m = cyl(scene, r, r, len, 10, '#7b4f2a', b.x + b.w / 2, r, b.y + b.h / 2);
    if (horiz) m.rotation.z = PI / 2;
    else m.rotation.x = PI / 2;
  }

  function stringPt(a, b, t) {
    return { x: a[0] + (b[0] - a[0]) * t, y: 66 - Math.sin(PI * t) * 14, z: a[1] + (b[1] - a[1]) * t };
  }

  function buildFairyLights() {
    var pts = [];
    W.LIGHT_STRINGS.forEach(function (s) {
      var prev = null;
      for (var i = 0; i <= 20; i++) {
        var p = stringPt(s[0], s[1], i / 20);
        if (prev) pts.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
        prev = p;
      }
    });
    var wire = new T.BufferGeometry();
    wire.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
    scene.add(new T.LineSegments(wire, new T.LineBasicMaterial({ color: '#333333', transparent: true, opacity: 0.5 })));

    var bulbs = [];
    W.LIGHT_STRINGS.forEach(function (s, si) {
      var len = Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]);
      var steps = Math.max(1, Math.floor(len / 18));
      for (var i = 0; i <= steps; i++) {
        var p = stringPt(s[0], s[1], i / steps);
        var col = W.BULB_COLS[(i + si) % W.BULB_COLS.length];
        var sp = glowSprite(col, 12, 0.7);
        sp.position.set(p.x, p.y, p.z);
        scene.add(sp);
        bulbs.push({ s: sp, ph: Math.random() * 6 });
      }
    });
    actors.push(function (dt, t) {
      bulbs.forEach(function (b) {
        b.s.material.opacity = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.2 + b.ph));
      });
    });
  }

  function buildFireflies() {
    var r = rng(77);
    var flies = [];
    for (var i = 0; i < 16; i++) {
      var f = {
        cx: 80 + r() * 640, cy: 80 + r() * 440, ph: r() * 6.28,
        sp: 0.4 + r() * 0.5, rad: 30 + r() * 60, s: glowSprite('#fff3a0', 10, 0.9)
      };
      scene.add(f.s);
      flies.push(f);
    }
    actors.push(function (dt, t) {
      flies.forEach(function (f) {
        var x = f.cx + Math.cos(t * f.sp + f.ph) * f.rad + Math.sin(t * 0.3 + f.ph) * 20;
        var z = f.cy + Math.sin(t * f.sp * 1.3 + f.ph) * f.rad * 0.6;
        f.s.position.set(x, 14 + Math.sin(t * 1.7 + f.ph) * 4, z);
        f.s.material.opacity = 0.25 + 0.75 * Math.max(0, Math.sin(t * 2.4 + f.ph * 2));
      });
    });
  }

  function buildCamp() {
    W.CAMP.pines.forEach(function (p) { pine(p[0], p[1]); });
    W.CAMP.tents.forEach(tent);
    campfire();
    W.CAMP.benches.forEach(logBench);
    buildFairyLights();
    buildFireflies();
  }

  // ---------- Hockey rink ----------
  function buildRink() {
    var ICE = W.ICE;
    ground(ICE.x, ICE.y, ICE.w, ICE.h, '#e6f5fb', 0.15);

    // Stands: stepped rows, back rows highest
    W.RINK_STANDS.forEach(function (s) {
      var rowH = s.h / s.rows;
      for (var row = 0; row < s.rows; row++) {
        var hgt = s.y < 300 ? 6 + (s.rows - row) * 7 : 6 + (row + 1) * 7;
        box(scene, s.w, hgt, rowH, row % 2 ? '#7f8c99' : '#97a3ae',
          s.x + s.w / 2, hgt / 2, s.y + row * rowH + rowH / 2);
      }
    });

    // Boards
    W.RINK_WALLS.forEach(function (w) {
      box(scene, w.w, 12, w.h, '#2b3a46', w.x + w.w / 2, 6, w.y + w.h / 2);
    });

    // Lines and circles
    var lineY = 0.3;
    ground(1207, ICE.y, 6, ICE.h, '#d32f2f', lineY);
    ground(1014, ICE.y, 12, ICE.h, '#1e88e5', lineY);
    ground(1394, ICE.y, 12, ICE.h, '#1e88e5', lineY);
    var ring = function (x, z, r0, r1, color) {
      var g = new T.RingGeometry(r0, r1, 32);
      g.rotateX(-PI / 2);
      add(scene, new T.Mesh(g, new T.MeshBasicMaterial({ color: color })), x, 0.32, z);
    };
    ring(1210, 307, 58, 61, '#1e88e5');
    [[960, 190], [1460, 190], [960, 424], [1460, 424]].forEach(function (p) {
      ring(p[0], p[1], 28, 31, '#d32f2f');
    });

    // Goals: net, red posts and crossbar at each mouth
    W.GOAL_BACKS.forEach(function (g) {
      var net = box(scene, g.w, 22, g.h, '#ffffff', g.x + g.w / 2, 11, g.y + g.h / 2,
        { transparent: true, opacity: 0.35, depthWrite: false });
      net.castShadow = false;
    });
    [[880, 887], [1526, 1533]].forEach(function (p) {
      box(scene, 14, 12, 3, '#d32f2f', p[1], 6, W.GOAL_Y - 1.5);
      box(scene, 14, 12, 3, '#d32f2f', p[1], 6, W.GOAL_Y + W.GOAL_H + 1.5);
      var bar = cyl(scene, 1.5, 1.5, W.GOAL_H, 6, '#d32f2f', p[1], 12, W.GOAL_Y + W.GOAL_H / 2);
      bar.rotation.x = PI / 2;
    });

    buildFans();
  }

  function buildFans() {
    var r = rng(42);
    var shirts = ['#f5f5f5', '#ffd166', '#06d6a0', '#ef476f', '#118ab2', '#8338ec', '#800020', '#ff9f1c'];
    var skins = ['#f1c27d', '#c68642', '#8d5524', '#e0ac69'];
    var fans = [];
    W.RINK_STANDS.forEach(function (s) {
      var rowH = s.h / s.rows;
      for (var row = 0; row < s.rows; row++) {
        var base = s.y < 300 ? 6 + (s.rows - row) * 7 : 6 + (row + 1) * 7;
        var zc = s.y + row * rowH + rowH * 0.55;
        for (var x = s.x + 10; x < s.x + s.w - 8; x += 22) {
          if (r() < 0.25) continue;
          var g = grp(scene, x + (r() * 6 - 3), base, zc);
          cyl(g, 3.5, 3.5, 8, 6, shirts[Math.floor(r() * shirts.length)], 0, 4, 0);
          sph(g, 3, skins[Math.floor(r() * skins.length)], 0, 10, 0);
          fans.push({ g: g, base: base, ph: r() * 6 });
        }
      }
    });
    actors.push(function (dt, t) {
      fans.forEach(function (f) { f.g.position.y = f.base + Math.sin(t * 3 + f.ph) * 0.6; });
    });
  }

  function buildSkaters() {
    W.skaters.forEach(function (s) {
      var rig = person({ shirt: '#800020', pants: '#800020', hat: 'helmet' });
      var label = labelSprite(
        textTex(s.name ? s.name.toUpperCase() : '#' + s.num, 'rgba(128,0,32,0.9)', '#ffffff', 256, 96, 'bold 58px Arial'),
        26, 10, 44
      );
      rig.root.add(label);
      scene.add(rig.root);
      actors.push(function (dt, t) {
        rig.root.position.set(s.x, 0, s.y);
        turnTo(rig.root, yawFor(Math.cos(s.ang), Math.sin(s.ang)), dt);
        var moving = Math.hypot(s.vx, s.vy) > 8;
        stride(rig, moving, t * 8);
      });
    });
  }

  function buildGoalies() {
    W.goalies.forEach(function (g) {
      var root = goalieRig();
      scene.add(root);
      actors.push(function (dt) {
        root.position.set(g.x, 0, g.y);
        turnTo(root, g.x > 1200 ? PI : 0, dt);
      });
    });
  }

  function buildPucks() {
    var meshes = [];
    for (var i = 0; i < 4; i++) {
      var m = new T.Mesh(cylG(7, 7, 4, 16), mat('#161616'));
      m.castShadow = true;
      scene.add(m);
      meshes.push(m);
    }
    actors.push(function () {
      var ps = W.pucks;
      meshes.forEach(function (m, i) {
        var p = ps[i];
        m.visible = !!p;
        if (p) m.position.set(p.x, 2, p.y);
      });
    });
  }

  // ---------- Autumn park ----------
  function buildPark() {
    ribbon(W.PARK_PATH_PTS, 22, '#d8b983', 0.25, true);
    ribbon(W.PARK_PATH_PTS, 16, '#e9d3a3', 0.3, true);

    // Heart lake
    var water = new T.Mesh(polyGeo(W.LAKE_PTS), mat('#2d8fd6', { roughness: 0.2, metalness: 0.1, side: T.DoubleSide }));
    water.position.y = 0.5;
    water.receiveShadow = true;
    scene.add(water);
    ribbon(W.LAKE_PTS, 10, '#efe2b5', 0.45, true);

    // Bench
    var bx = W.PARK.bench.x, bz = W.PARK.bench.y + 14;
    box(scene, 120, 4, 14, '#8d5524', bx, 14, bz);
    box(scene, 120, 14, 3, '#8d5524', bx, 22, bz - 6);
    box(scene, 4, 14, 14, '#4e342e', bx - 50, 7, bz);
    box(scene, 4, 14, 14, '#4e342e', bx + 50, 7, bz);

    buildCity();
    buildTrees();
    buildLeaves();
  }

  function buildCity() {
    var win = canvasTex(64, 64, function (g) {
      g.fillStyle = '#4b5a72';
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = '#ffe28c';
      for (var yy = 8; yy < 56; yy += 16) {
        for (var xx = 8; xx < 56; xx += 16) {
          if ((xx * 7 + yy * 3) % 5 !== 0) g.fillRect(xx, yy, 8, 9);
        }
      }
    });
    win.wrapS = T.RepeatWrapping;
    win.wrapT = T.RepeatWrapping;
    W.CITY.forEach(function (b, i) {
      var depth = 1200 - b.top;
      var H = 110 + ((i * 37) % 60);
      var tex = win.clone();
      tex.repeat.set(b.w / 24, H / 24);
      tex.needsUpdate = true;
      var m = new T.Mesh(boxG(b.w, H, depth), new T.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
      m.castShadow = true;
      m.receiveShadow = true;
      add(scene, m, b.x + b.w / 2, H / 2, b.top + depth / 2);
      box(scene, b.w + 2, 4, depth + 2, '#3d4a5e', b.x + b.w / 2, H + 2, b.top + depth / 2);
    });
  }

  function buildTrees() {
    var pal = W.PARK.palette;
    W.PARK.trees.forEach(function (t) {
      var g = grp(scene, t.x, 0, t.y);
      cyl(g, 3, 4, 22, 8, '#5d4037', 0, 11, 0);
      var c = pal[t.c % pal.length];
      var c2 = pal[(t.c + 1) % pal.length];
      var c3 = pal[(t.c + 2) % pal.length];
      sph(g, 24, c, 0, 44, 0);
      sph(g, 19, c2, -16, 33, 6);
      sph(g, 19, c2, 16, 33, -4);
      sph(g, 15, c3, -4, 56, -2);
      actors.push(function () {
        // Shake sway from game.js (t.shake counts down from 0.6 s)
        var s = t.shake > 0 ? Math.sin(t.shake * 40) * 4 * (t.shake / 0.6) : 0;
        g.rotation.z = s * 0.02;
        g.rotation.x = s * 0.012;
      });
    });
  }

  function buildLeaves() {
    var pal = W.PARK.palette;
    var r = rng(99);
    var leafGeo = boxG(5, 0.6, 3);
    var leaves = [];
    for (var i = 0; i < 45; i++) {
      var m = new T.Mesh(leafGeo, mat(pal[i % pal.length]));
      scene.add(m);
      leaves.push({ m: m, x: r() * 780, z: 620 + r() * 580, h: r() * 60, sp: 14 + r() * 18, ph: r() * 6, rot: r() * 6 });
    }
    actors.push(function (dt, t) {
      leaves.forEach(function (l) {
        l.h -= l.sp * dt * 0.6;
        if (l.h < 0) {
          l.h = 55 + Math.random() * 20;
          l.x = 10 + Math.random() * 760;
          l.z = 630 + Math.random() * 560;
        }
        l.x += Math.sin(t * 1.3 + l.ph) * 12 * dt;
        l.rot += dt;
        l.m.position.set(l.x, l.h + 0.5, l.z);
        l.m.rotation.set(l.rot, l.rot * 0.7, l.rot * 0.5);
      });
    });
  }

  // ---------- Restaurant ----------
  function buildDiner() {
    var wallMat = '#5d4037';
    box(scene, 780, 16, 16, wallMat, 1210, 8, 628);     // north wall
    box(scene, 16, 16, 220, wallMat, 828, 8, 730);      // west wall, upper
    box(scene, 16, 16, 284, wallMat, 828, 8, 1042);     // west wall, lower
    box(scene, 16, 16, 580, wallMat, 1592, 8, 910);     // east wall
    box(scene, 780, 16, 16, wallMat, 1210, 8, 1192);    // south wall

    W.DINER.tables.forEach(function (t, i) {
      dinerTable(t, i === W.DINER.cakeIndex);
    });

    W.DINER.seats.forEach(function (s, k) {
      var t = W.DINER.tables[s.t];
      var a = PI / 4 + s.a * PI / 2;
      var rig = person({ shirt: W.SEAT_SHIRTS[k % W.SEAT_SHIRTS.length], pants: '#3b4a6b' });
      rig.root.position.set(t[0] + Math.cos(a) * 46, -5, t[1] + Math.sin(a) * 46);
      rig.root.rotation.y = PI - a;
      rig.legL.rotation.z = PI / 2;
      rig.legR.rotation.z = PI / 2;
      scene.add(rig.root);
    });

    W.CABINETS.forEach(cabinet);

    // Pendant lamps over each table
    var lampMat = new T.MeshBasicMaterial({ color: '#fff1c4' });
    W.DINER.tables.forEach(function (t) {
      cyl(scene, 0.5, 0.5, 30, 4, '#333333', t[0], 62, t[1]);
      var lamp = new T.Mesh(sphG(6), lampMat);
      add(scene, lamp, t[0], 46, t[1]);
    });

    buildWaiters();
  }

  function dinerTable(t, cake) {
    var g = grp(scene, t[0], 0, t[1]);
    cyl(g, 3, 3, 14, 8, '#6d4c41', 0, 7, 0);
    cyl(g, 14, 14, 2, 16, '#5d4037', 0, 1, 0);
    cyl(g, 34, 34, 1.5, 28, '#fff6e6', 0, 15.75, 0);
    if (cake) {
      cakeOn(g, 16);
    } else {
      sph(g, 1.6, '#c0392b', -4, 17.5, -2);
      sph(g, 1.6, '#2e7d4f', 9, 17.5, 6);
    }
    for (var i = 0; i < 4; i++) {
      var a = PI / 4 + i * PI / 2;
      var cg = grp(g, Math.cos(a) * 52, 0, Math.sin(a) * 52);
      cg.rotation.y = -a;
      box(cg, 14, 2, 14, '#6d4c41', 0, 9, 0);
      box(cg, 2.5, 14, 14, '#6d4c41', 7, 16, 0);
    }
  }

  function cakeOn(g, y) {
    cyl(g, 11, 11, 8, 16, '#b57edc', 0, y + 4, 0);
    cyl(g, 7.5, 7.5, 7, 16, '#9b59d0', 0, y + 11.5, 0);
    for (var i = 0; i < 4; i++) {
      var a = i / 4 * 2 * PI;
      cyl(g, 1.5, 1.5, 3, 6, '#e0b3ff', Math.cos(a) * 10, y + 7, Math.sin(a) * 10);
    }
    sph(g, 5, '#ffe3f6', 0, y + 20, 0);
    cyl(g, 0, 2, 9, 8, '#ffd700', 0, y + 28.5, 0);
    sph(g, 3, '#ff7fd4', -3, y + 20, 4);
    sph(g, 3, '#ff7fd4', -3, y + 20, -4);
    sph(g, 3, '#ff7fd4', -5.5, y + 17, 0);
    sph(g, 0.8, '#222222', 4.4, y + 21, -1.8);
    sph(g, 0.8, '#222222', 4.4, y + 21, 1.8);
    var label = labelSprite(
      textTex('Purple unicorn cake', 'rgba(255,255,255,0.92)', '#5b2a86', 320, 56, 'bold 34px Arial'),
      110, 19, 58
    );
    label.visible = false;
    g.add(label);
    actors.push(function () {
      var wp = new T.Vector3();
      g.getWorldPosition(wp);
      var d = Math.hypot(W.player.x - wp.x, W.player.y - wp.z);
      label.visible = d < 90;
    });
  }

  function cabinet(c) {
    var g = grp(scene, c.x, 0, c.y);
    box(g, c.w, 42, c.h, '#6d4c41', c.w / 2, 21, c.h / 2);
    box(g, c.w / 2 - 6, 30, 1.6, '#8d6e63', c.w / 4, 22, c.h + 0.5);
    box(g, c.w / 2 - 6, 30, 1.6, '#8d6e63', c.w * 3 / 4, 22, c.h + 0.5);
    sph(g, 1.6, '#f0d890', c.w / 2 - 5, 22, c.h + 1.5);
    sph(g, 1.6, '#f0d890', c.w / 2 + 5, 22, c.h + 1.5);
  }

  function buildWaiters() {
    W.waiters.forEach(function (n) {
      var rig = person({ shirt: '#ffffff', pants: '#222222', apron: '#222222' });
      cyl(rig.root, 6, 6, 0.8, 14, '#c0c7cf', 9, 25, 0);
      scene.add(rig.root);
      actors.push(function (dt) {
        rig.root.position.set(n.x, 0, n.y);
        turnTo(rig.root, yawFor(n.hx, n.hy), dt);
        stride(rig, n.moving, n.walk);
      });
    });
  }

  // ---------- Campers, rangers, player, books ----------
  function buildCampersAndRangers() {
    W.campers.forEach(function (n) {
      var rig = person({ shirt: n.shirt, pants: '#3b4a6b', hat: n.hat, hatColor: '#2d6cdf', alert: true });
      scene.add(rig.root);
      var cone = visionCone(n.range, n.half, '#ffc846');
      scene.add(cone);
      actors.push(function (dt) {
        rig.root.position.set(n.x, 0, n.y);
        turnTo(rig.root, yawFor(n.hx, n.hy), dt);
        stride(rig, n.moving, n.walk);
        rig.alert.visible = n.spotT > 0;
        cone.position.set(n.x, 0.5, n.y);
        cone.rotation.y = yawFor(n.hx, n.hy);
      });
    });

    W.rangers.forEach(function (n) {
      var rig = person({ shirt: '#2f6b3a', pants: '#5a4632', hat: 'ranger', badge: '#f7c948' });
      scene.add(rig.root);
      var cone = visionCone(n.range, n.half, '#ff4646');
      scene.add(cone);
      actors.push(function (dt) {
        rig.root.position.set(n.x, 0, n.y);
        turnTo(rig.root, yawFor(n.hx, n.hy), dt);
        stride(rig, n.moving, n.walk);
        cone.position.set(n.x, 0.5, n.y);
        cone.rotation.y = yawFor(n.hx, n.hy);
      });
    });
  }

  function buildPlayer() {
    var rig = person({ shirt: '#2d6cdf', pants: '#3b3b58', hair: '#5b3a1e' });
    scene.add(rig.root);
    var last = { x: W.player.x, y: W.player.y };
    actors.push(function (dt) {
      var p = W.player;
      rig.root.visible = !W.state.inTent;
      rig.root.position.set(p.x, 0, p.y);
      var dx = p.x - last.x, dz = p.y - last.y;
      if (dx * dx + dz * dz > 0.0004) turnTo(rig.root, yawFor(dx, dz), dt);
      last.x = p.x;
      last.y = p.y;
      stride(rig, p.moving, p.walk);
    });
  }

  function buildBooks() {
    W.BOOKS.forEach(function (b) {
      var g = new T.Group();
      scene.add(g);
      box(g, 15, 4, 11, b.color, 0, 2, 0);
      var coverTex = textTex(b.initial, b.color, b.ink, 128, 96, 'bold 64px Arial');
      var cover = new T.Mesh(new T.PlaneGeometry(15, 11), new T.MeshStandardMaterial({ map: coverTex, roughness: 0.6 }));
      cover.rotation.x = -PI / 2;
      cover.position.y = 4.1;
      g.add(cover);

      var rg = new T.RingGeometry(18, 21, 32);
      rg.rotateX(-PI / 2);
      var halo = new T.Mesh(rg, new T.MeshBasicMaterial({
        color: '#fffac8', transparent: true, opacity: 0.6, depthWrite: false
      }));
      scene.add(halo);

      actors.push(function (dt, t) {
        var on = b.onGround && !b.found && W.activeBook() === b;
        g.visible = on;
        halo.visible = on;
        if (!on) return;
        var bob = 2 + Math.sin(t * 3 + b.x) * 1.5;
        g.position.set(b.x, bob, b.y);
        halo.position.set(b.x, 0.5, b.y);
        halo.material.opacity = 0.35 + 0.35 * (0.5 + 0.5 * Math.sin(t * 4));
      });
    });
  }

  function buildParticles() {
    var pool = [];
    for (var i = 0; i < 80; i++) {
      var m = new T.Mesh(boxG(3, 2, 2), mat('#ffffff'));
      m.visible = false;
      scene.add(m);
      pool.push(m);
    }
    actors.push(function () {
      var ps = W.particles;
      pool.forEach(function (m, i) {
        if (i < ps.length) {
          var p = ps[i];
          m.visible = true;
          m.position.set(p.x, 14 + (1 - p.life / p.max) * 20, p.y);
          m.scale.setScalar(Math.max(0.2, p.life / p.max));
          m.material = mat(p.col);
        } else {
          m.visible = false;
        }
      });
    });
  }

  // ---------- Area walls, gates and scenery ----------
  // Hedge rows separate the four areas. The bumps on top read as bushes.
  function buildHedges() {
    var greens = ['#3f8f45', '#4aa04f', '#2f7a3a', '#5aae5e'];
    W.HEDGES.forEach(function (h) {
      box(scene, h.w, 20, h.h, '#2c5e30', h.x + h.w / 2, 10, h.y + h.h / 2);
      var alongX = h.w >= h.h;
      var len = alongX ? h.w : h.h;
      var n = Math.max(1, Math.floor(len / 20));
      for (var i = 0; i <= n; i++) {
        var t = i / n;
        var x = alongX ? h.x + t * len : h.x + h.w / 2;
        var z = alongX ? h.y + h.h / 2 : h.y + t * len;
        sph(scene, i % 2 ? 11 : 13, greens[i % greens.length], x, 20, z);
      }
    });
  }

  // Sand path through each gap, with wooden posts at both ends
  function buildGates() {
    W.GATES.forEach(function (g) {
      ground(g.x, g.y, g.w, g.h, '#e8d3a0', 0.25);
      var vertical = g.h >= g.w;
      var ends = vertical
        ? [[g.x + g.w / 2, g.y], [g.x + g.w / 2, g.y + g.h]]
        : [[g.x, g.y + g.h / 2], [g.x + g.w, g.y + g.h / 2]];
      ends.forEach(function (p) {
        box(scene, 10, 34, 10, '#6d4321', p[0], 17, p[1]);
        box(scene, 12, 4, 12, '#8d5524', p[0], 35, p[1]);
      });
    });
  }

  // Pine wall outside the world edges, so the boundary looks like woodland
  function buildBorderForest() {
    var spots = [];
    for (var x = -150; x <= 1750; x += 90) { spots.push([x, -120], [x + 45, 1330]); }
    for (var z = -30; z <= 1280; z += 90) { spots.push([-130, z], [1730, z]); }
    spots.forEach(function (p) { pine(p[0], p[1]); });
  }

  // Random spot in the camp or park that is clear of solids (tents, trees, benches, lake)
  function scatterSpot(r, rad) {
    for (var k = 0; k < 40; k++) {
      var x = 20 + r() * 740;
      var z = r() < 0.5 ? 20 + r() * 540 : 640 + r() * 520;
      if (!W.collides(x, z, rad)) return { x: x, z: z };
    }
    return null;
  }

  // Rocks, bushes and flower patches in the camp and the park
  function buildFlora() {
    var r = rng(606);
    var rockCols = ['#8a8f96', '#9aa0a6', '#7a7f86'];
    var bushCols = ['#3c7f3c', '#4f9a4a', '#2f6b35'];
    var petals = ['#ff6fa5', '#fff176', '#ffffff', '#c58af9', '#ff8a65'];
    var i, p;
    for (i = 0; i < 22; i++) {
      p = scatterSpot(r, 12);
      if (!p) continue;
      var s = 6 + r() * 7;
      var rock = new T.Mesh(new T.DodecahedronGeometry(s, 0), mat(rockCols[Math.floor(r() * rockCols.length)]));
      rock.scale.set(1, 0.6, 1);
      rock.rotation.set(r() * 3, r() * 3, 0);
      rock.position.set(p.x, s * 0.3, p.z);
      rock.castShadow = true;
      rock.receiveShadow = true;
      scene.add(rock);
    }
    for (i = 0; i < 14; i++) {
      p = scatterSpot(r, 16);
      if (!p) continue;
      var bc = bushCols[Math.floor(r() * bushCols.length)];
      sph(scene, 10, bc, p.x, 9, p.z);
      sph(scene, 8, bc, p.x + 8, 7, p.z + 3);
      sph(scene, 8, bc, p.x - 7, 7, p.z - 4);
    }
    for (i = 0; i < 18; i++) {
      p = scatterSpot(r, 6);
      if (!p) continue;
      for (var k = 0; k < 5; k++) {
        var fx = p.x + (r() * 16 - 8), fz = p.z + (r() * 16 - 8);
        cyl(scene, 0.4, 0.4, 6, 4, '#2e7d32', fx, 3, fz);
        sph(scene, 2.6, petals[Math.floor(r() * petals.length)], fx, 7, fz);
      }
    }
  }

  // Lamp posts with warm glows along the camp and park paths
  function buildLampPosts() {
    [[600, 200], [200, 200], [120, 860], [660, 860]].forEach(function (p) {
      cyl(scene, 1, 1.4, 62, 8, '#2b2b2b', p[0], 31, p[1]);
      box(scene, 8, 6, 8, '#2b2b2b', p[0], 65, p[1]);
      var s = glowSprite('#ffd27a', 30, 0.85);
      s.position.set(p[0], 65, p[1]);
      scene.add(s);
    });
  }

  // Scoreboard hung behind the north stands
  function buildScoreboard() {
    var face = textTex('LYN PAINTER ARENA', '#101820', '#ffd60a', 512, 128, 'bold 56px Arial');
    var board = new T.Mesh(new T.PlaneGeometry(150, 38), new T.MeshBasicMaterial({ map: face }));
    board.position.set(1210, 62, 26);
    scene.add(board);
    box(scene, 156, 44, 4, '#2b3a46', 1210, 62, 24);
    [1140, 1280].forEach(function (x) { box(scene, 5, 42, 5, '#2b3a46', x, 21, 24); });
  }

  // Diner sign above the cabinets and potted plants in the corners
  function buildDinerDecor() {
    var sign = textTex('THE DO-OVER DINER', '#fff1d6', '#5d4037', 512, 96, 'bold 58px Arial');
    var face = new T.Mesh(new T.PlaneGeometry(230, 42), new T.MeshBasicMaterial({ map: sign }));
    face.position.set(1210, 60, 631.5);
    scene.add(face);
    box(scene, 234, 46, 3, '#5d4037', 1210, 60, 629);
    box(scene, 4, 22, 4, '#5d4037', 1100, 26, 630);
    box(scene, 4, 22, 4, '#5d4037', 1320, 26, 630);

    [[1570, 650], [1572, 1168], [848, 1168]].forEach(function (p) {
      cyl(scene, 9, 7, 14, 10, '#b5651d', p[0], 7, p[1]);
      sph(scene, 11, '#2e7d4f', p[0], 20, p[1]);
      sph(scene, 8, '#3c9d5e', p[0] + 6, 17, p[1] + 3);
    });
  }

  // Distant mountains around the woodland, and clouds drifting overhead
  function buildSkyline() {
    var r = rng(313);
    var peaks = [[-420, -520], [260, -640], [900, -600], [1500, -560], [1900, -120],
      [1960, 500], [1820, 1200], [1100, 1620], [400, 1640], [-300, 1500], [-520, 700], [-560, 120]];
    peaks.forEach(function (p, i) {
      var h = 260 + r() * 200;
      var rad = 230 + r() * 120;
      var cone = new T.Mesh(new T.ConeGeometry(rad, h, 7), mat(i % 2 ? '#5f7d8c' : '#4e6b7a', { flatShading: true }));
      cone.position.set(p[0], h / 2 - 20, p[1]);
      cone.castShadow = false;
      scene.add(cone);
      // snowy cap
      var capH = h * 0.22;
      var cap = new T.Mesh(new T.ConeGeometry(rad * 0.3, capH, 7), mat('#f2f7fa', { flatShading: true }));
      cap.position.set(p[0], h - 20 - capH / 2 + h * 0.02, p[1]);
      scene.add(cap);
    });

    var clouds = [];
    for (var i = 0; i < 9; i++) {
      // Far above the camera's sightline, so they drift without blocking the play areas
      var g = grp(scene, rand01(r) * 2400 - 400, 1150 + r() * 150, rand01(r) * 2400 - 600);
      var n = 3 + Math.floor(r() * 3);
      for (var k = 0; k < n; k++) {
        var s = sph(g, 60 + r() * 40, '#ffffff', k * 56 - 60 + r() * 30, r() * 20, r() * 36 - 18);
        s.castShadow = false;
      }
      clouds.push({ g: g, sp: 6 + r() * 6 });
    }
    actors.push(function (dt) {
      clouds.forEach(function (c) {
        c.g.position.x += c.sp * dt;
        if (c.g.position.x > 2300) c.g.position.x = -500;
      });
    });
  }

  function rand01(r) { return r(); }

  // ---------- Build & loop ----------
  function buildWorld() {
    buildGround();
    buildCamp();
    buildRink();
    buildSkaters();
    buildGoalies();
    buildPucks();
    buildPark();
    buildDiner();
    buildCampersAndRangers();
    buildPlayer();
    buildBooks();
    buildParticles();
    buildHedges();
    buildGates();
    buildBorderForest();
    buildFlora();
    buildLampPosts();
    buildScoreboard();
    buildDinerDecor();
    buildSkyline();
  }

  function updateCamera(dt) {
    var p = W.player;
    if (!camPos) camPos = { x: p.x, z: p.y };
    var k = 1 - Math.exp(-dt * 6);
    camPos.x += (p.x - camPos.x) * k;
    camPos.z += (p.y - camPos.z) * k;
    // Keep about 760 x 560 world units in view, like the old 2D camera
    var fovR = FOV * PI / 180;
    var d = Math.max(850, 1250 / (2 * Math.tan(fovR / 2) * camera.aspect));
    // Camera sits south of the player (larger y) and looks north,
    // so north stays at the top of the screen and east at the right.
    camera.position.set(camPos.x, d * Math.sin(PITCH), camPos.z + d * Math.cos(PITCH));
    camera.lookAt(camPos.x, 0, camPos.z);
  }

  function resize() {
    if (!renderer) return;
    var w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function frame(dt) {
    if (!renderer) return;
    clock += dt;
    for (var i = 0; i < actors.length; i++) actors[i](dt, clock);
    updateCamera(dt);
    renderer.render(scene, camera);
  }

  function init(world) {
    if (!T) throw new Error('Three.js failed to load');
    W = world;
    var canvas = document.getElementById('game-canvas');
    renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;

    scene = new T.Scene();
    scene.background = new T.Color('#b9e2f2');
    scene.fog = new T.Fog('#b9e2f2', 1500, 3400);
    camera = new T.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 5, 4000);

    glowTex = glowTexture();
    buildLights();
    buildWorld();
  }

  window.HuntRender3D = { init: init, frame: frame, resize: resize };
})();
