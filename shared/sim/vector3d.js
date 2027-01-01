/* shared/sim/vector3d.js — เวกเตอร์ 3 มิติ หมุนดูได้ ด้วยโมเดลมือขวา 3D (Three.js)
   ใช้ผ่าน window.SimPatterns.vector3d.create(container, options)
   container ต้องมี class "sim-zone" อยู่แล้ว (โครงหน้าเป็นคนใส่) — module นี้เติมแค่ <canvas>
   ปุ่มมุมมองเป็นของหน้าเรื่อง (เรียก setPreset / getPreset)
   generic: ไม่รู้เรื่องฟิสิกส์/สูตร — หน้าเรื่อง (topic page) เป็นคนคำนวณ cross product/สูตร แล้วสั่ง orient/label ผ่าน API นี้
   ใช้ design token เท่านั้น (สี resolve จาก CSS custom property ตอน runtime) ห้ามฝัง hex ตรงๆ
   ต้องโหลด shared/vendor/three.min.js และ shared/sim/hand3d.js ก่อนไฟล์นี้

   แกนของมือ: X = นิ้วหัวแม่มือ, Y = นิ้วทั้งสี่ (เหยียด), Z = ทิศที่ฝ่ามือหันไป → งอนิ้วจาก Y ไปหา Z ได้ X = Y × Z
   แกนของโลก: +x ขวา, +y บน, +z พุ่งออกจากจอ (เมื่อมองจากด้านหน้า) */
(function () {
  'use strict';

  if (typeof THREE === 'undefined') {
    throw new Error('vector3d.js ต้องโหลด shared/vendor/three.min.js ก่อน');
  }

  var UP = new THREE.Vector3(0, 1, 0);
  var DEG = Math.PI / 180;

  /* ---------- resolve CSS custom property (รองรับ oklch/color-mix ผ่าน canvas 2D) ---------- */
  var resolveCanvas = document.createElement('canvas');
  resolveCanvas.width = 1;
  resolveCanvas.height = 1;
  var resolveCtx = resolveCanvas.getContext('2d');

  function tokenColor(varName) {
    var raw = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
    resolveCtx.fillStyle = 'black';
    resolveCtx.fillStyle = raw;
    resolveCtx.fillRect(0, 0, 1, 1);
    var d = resolveCtx.getImageData(0, 0, 1, 1).data;
    return new THREE.Color(d[0] / 255, d[1] / 255, d[2] / 255);
  }

  function luminance(c) { return 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; }

  function resolveColors() {
    var ink = tokenColor('--ink'), surface = tokenColor('--surface');
    var light = luminance(ink) > luminance(surface) ? ink : surface;
    var dark = light === ink ? surface : ink;
    var first = tokenColor('--accent-secondary'), second = tokenColor('--accent-primary'), result = tokenColor('--accent-tertiary');
    // สีผิว = สีสว่างสุดของธีม ผสมสีเน้นของธีมเอง (ไม่มี token สีผิว และห้ามเพิ่ม)
    var skin = light.clone().lerp(result, 0.24).lerp(first, 0.13);
    return {
      first: first, second: second, result: result,
      firstText: tokenColor('--accent-secondary-fg'),
      secondText: tokenColor('--accent-primary-fg'),
      resultText: tokenColor('--accent-tertiary-fg'),
      ink: ink, surface: surface,
      skin: skin,
      skinLine: skin.clone().lerp(dark, 0.5),
      nail: light.clone().lerp(first, 0.06)
    };
  }

  /* ---------- geometry helpers ---------- */
  var gradientMap = new THREE.DataTexture(new Uint8Array([196, 232, 255]), 3, 1, THREE.LuminanceFormat);
  gradientMap.minFilter = gradientMap.magFilter = THREE.NearestFilter;
  gradientMap.needsUpdate = true;

  // ลูกศรชิ้นเดียว (ก้าน + หัว) ตามแกน +Y; grow > 0 = ผิวนอกที่ขยายออก ใช้เป็นเส้นขอบ
  function arrowGeometry(len, grow) {
    var r = 0.05 + grow, hr = 0.135 + grow * 1.6, hl = 0.34;
    return new THREE.LatheGeometry([
      new THREE.Vector2(0, -grow), new THREE.Vector2(r, -grow),
      new THREE.Vector2(r, len - hl - grow), new THREE.Vector2(hr, len - hl - grow),
      new THREE.Vector2(0, len + grow * 2.2)
    ], 24);
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ป้ายข้อความหันหาผู้ดูเสมอ; opts.vector = วาดลูกศรเวกเตอร์เหนือสัญลักษณ์, opts.plain = ไม่มีกล่อง,
     opts.symbol = 'out' (⊙) | 'in' (⊗) ต่อท้าย เมื่อเวกเตอร์พุ่งเข้าหา/ออกจากผู้ดู */
  function makeLabel(height) {
    var labelScale = 1;
    var canvasEl = document.createElement('canvas');
    var sprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false }));
    sprite.renderOrder = 10;
    sprite.userData.draw = function (text, color, colors, opts) {
      var H = 128, ctx = canvasEl.getContext('2d');
      var font = '900 ' + (opts.plain ? 62 : 70) + 'px ' + getComputedStyle(document.body).fontFamily;
      ctx.font = font;
      var tw = ctx.measureText(text).width;
      var symW = opts.symbol ? 72 : 0;
      canvasEl.width = Math.ceil(Math.max(tw + symW + 56, H));
      canvasEl.height = H;
      var W = canvasEl.width, cx = (W - symW) / 2;
      ctx.font = font;
      if (!opts.plain) {
        roundRect(ctx, 5, 5, W - 10, H - 10, 26);
        ctx.fillStyle = '#' + colors.surface.getHexString();
        ctx.fill();
        ctx.lineWidth = 8;
        ctx.strokeStyle = '#' + colors.ink.getHexString();
        ctx.stroke();
      }
      if (opts.plain) { // ขอบสีพื้นรอบตัวอักษร กันเส้นกริดตัดผ่านตัวหนังสือ
        ctx.lineWidth = 22;
        ctx.lineJoin = 'round';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#' + colors.surface.getHexString();
        ctx.strokeText(text, cx, 88);
      }
      ctx.fillStyle = ctx.strokeStyle = '#' + color.getHexString();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(text, cx, opts.vector ? 105 : 88);
      if (opts.vector) {
        var aw = Math.max(44, Math.min(tw, 70)), ax = cx - aw / 2, ay = 32;
        ctx.lineWidth = 7;
        ctx.lineCap = ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(ax, ay); ctx.lineTo(ax + aw, ay);
        ctx.moveTo(ax + aw - 13, ay - 11); ctx.lineTo(ax + aw, ay); ctx.lineTo(ax + aw - 13, ay + 11);
        ctx.stroke();
      }
      if (opts.symbol) {
        var sx = cx + tw / 2 + 42, sy = 74, sr = 23, q = sr * 0.7;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        if (opts.symbol === 'in') {
          ctx.moveTo(sx - q, sy - q); ctx.lineTo(sx + q, sy + q);
          ctx.moveTo(sx + q, sy - q); ctx.lineTo(sx - q, sy + q);
        }
        ctx.stroke();
        if (opts.symbol === 'out') { ctx.beginPath(); ctx.arc(sx, sy, 8, 0, Math.PI * 2); ctx.fill(); }
      }
      if (sprite.material.map) sprite.material.map.dispose();
      var tex = new THREE.CanvasTexture(canvasEl);
      tex.minFilter = THREE.LinearFilter;
      sprite.material.map = tex;
      sprite.material.needsUpdate = true;
      var k = height * labelScale;
      sprite.userData.aspect = W / H;
      sprite.scale.set(k * W / H, k, 1);
    };
    sprite.userData.setScale = function (s) {
      labelScale = s;
      sprite.scale.set(height * s * (sprite.userData.aspect || 1), height * s, 1);
    };
    sprite.userData.setHeight = function (h) { sprite.scale.set(h * (sprite.userData.aspect || 1), h, 1); };
    return sprite;
  }

  /* ท่ามือ: มุมงอข้อนิ้ว [โคน, กลาง, ปลาย] (องศา) */
  var POSES = {
    point: [0, 2, 2],     // เหยียด ชี้เวกเตอร์ตัวแรก
    sweep: [30, 38, 22],  // ปลายนิ้ววนไปหาเวกเตอร์ตัวที่สอง
    grip: [50, 80, 45]    // กำรอบเส้นลวด/แกนหมุน
  };

  /* มุมกล้องสำเร็จรูป (องศา): theta = หันรอบแกนตั้ง, phi = มุมก้มจากแกนตั้ง */
  var PRESETS = {
    '3d': { theta: 30, phi: 66 },
    front: { theta: 0, phi: 90 }
  };
  var PHI_MIN = 1.5 * DEG, PHI_MAX = 150 * DEG;
  var PALM_TILT = [40, 62, 118, 140]; // มุมก้มที่ใช้หามุม "เห็นฝ่ามือ" (ไม่ซ้ำกับ PRESETS เพื่อให้แยกปุ่มที่ active ได้)
  var FIT_RADIUS = 2.7, FLOOR_Y = -1.95;

  /* ===================== FACTORY ===================== */
  function create(container, options) {
    options = options || {};
    var reducedMotion = options.reducedMotion || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    var COLORS = resolveColors();
    /* registry สี: ทุก material ที่ผูกกับ token ลงทะเบียนที่นี่ เพื่อ re-color ตอน theme เปลี่ยน */
    var themedMats = []; // { mat: THREE.Material, role: key ใน COLORS }
    function reg(mat, role) {
      mat.color.copy(COLORS[role]);
      themedMats.push({ mat: mat, role: role });
      return mat;
    }

    container.innerHTML = '';
    var canvas = document.createElement('canvas');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.cursor = 'grab';
    canvas.style.touchAction = 'none';
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    container.appendChild(canvas);

    var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    var scene = new THREE.Scene();
    var dirty = true;

    /* ---------- กล้อง: cur ไล่ตาม goal แบบนุ่ม — ลากเปลี่ยนทั้งคู่ทันที, preset/setView เปลี่ยนเฉพาะ goal ---------- */
    var camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    scene.add(camera);
    var start = PRESETS['3d'];
    var goal = { theta: start.theta * DEG, phi: start.phi * DEG, zoom: 1 };
    var cur = { theta: goal.theta, phi: goal.phi, zoom: 1 };

    function clampPhi(p) { return Math.max(PHI_MIN, Math.min(PHI_MAX, p)); }
    var labelScale = 1; // จอเตี้ย (มือถือ): ขยายป้ายให้ตัวอักษรยังอ่านออก
    function updateCamera() {
      var fit = (canvas.clientHeight < 320 ? FIT_RADIUS * 0.92 : FIT_RADIUS) / Math.tan(camera.fov * DEG / 2) / Math.min(1, camera.aspect);
      camera.position.setFromSphericalCoords(fit / cur.zoom, cur.phi, cur.theta);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld(); // อัปเดต matrixWorldInverse ด้วย
      dirty = true;
    }
    function viewChanged() { if (options.onViewChange) options.onViewChange(); }

    function goTo(theta, phi) {
      // หมุนทางที่สั้นกว่าเสมอ
      var full = Math.PI * 2, d = (theta - cur.theta) % full;
      if (d > Math.PI) d -= full; else if (d < -Math.PI) d += full;
      goal.theta = cur.theta + d;
      goal.phi = clampPhi(phi);
      dirty = true;
    }
    function orbitBy(dTheta, dPhi) {
      goal.theta = cur.theta = cur.theta + dTheta;
      goal.phi = cur.phi = clampPhi(cur.phi + dPhi);
      updateCamera();
      viewChanged();
    }
    function zoomBy(factor) {
      goal.zoom = Math.max(0.7, Math.min(1.8, goal.zoom * factor));
      dirty = true;
    }

    function resize() {
      var w = canvas.clientWidth, h = canvas.clientHeight;
      if (w < 10 || h < 10) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      var ls = labelScale = Math.max(1, Math.min(1.9, 360 / h));
      Object.keys(vectors).forEach(function (k) { vectors[k].label.userData.setScale(ls); });
      loopLabel.userData.setScale(ls);
      updateCamera();
    }

    /* ---------- ลากหมุน (1 นิ้ว/เมาส์) · บีบซูม (2 นิ้ว) · Ctrl+ล้อ ซูม · ดับเบิลคลิก/แตะสองครั้ง สลับ 1×/1.5× · ลูกศรคีย์บอร์ดหมุน ---------- */
    var pointers = {}, pinchDist = 0;
    function pinch() {
      var k = Object.keys(pointers);
      return k.length < 2 ? 0 : Math.hypot(pointers[k[0]].x - pointers[k[1]].x, pointers[k[0]].y - pointers[k[1]].y);
    }
    canvas.addEventListener('pointerdown', function (e) {
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
      pinchDist = pinch();
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
    });
    canvas.addEventListener('pointermove', function (e) {
      var p = pointers[e.pointerId];
      if (!p) return;
      var dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      var d = pinch();
      if (d) {
        if (pinchDist) { zoomBy(d / pinchDist); cur.zoom = goal.zoom; updateCamera(); }
        pinchDist = d;
        return;
      }
      // ลากครึ่งความกว้างของจอ sim = หมุน 90° (ระยะลากเท่าเดิมไม่ว่าจอเล็กหรือสมาร์ตบอร์ด)
      var k = Math.PI / Math.max(280, canvas.clientWidth);
      orbitBy(-dx * k, -dy * k);
    });
    function endPointer(e) {
      delete pointers[e.pointerId];
      pinchDist = 0;
      if (!Object.keys(pointers).length) canvas.style.cursor = 'grab';
    }
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    // ล้อเมาส์เฉยๆ = เลื่อนหน้าเว็บตามปกติ (ไม่แย่ง scroll); บีบ trackpad ส่ง ctrlKey มาให้เอง
    canvas.addEventListener('wheel', function (e) {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomBy(Math.exp(-e.deltaY * 0.004));
    }, { passive: false });
    canvas.addEventListener('dblclick', function () { zoomBy(goal.zoom > 1.2 ? 1 / goal.zoom : 1.5 / goal.zoom); });
    canvas.addEventListener('keydown', function (e) {
      var step = 10 * DEG;
      if (e.key === 'ArrowLeft') orbitBy(-step, 0);
      else if (e.key === 'ArrowRight') orbitBy(step, 0);
      else if (e.key === 'ArrowUp') orbitBy(0, -step);
      else if (e.key === 'ArrowDown') orbitBy(0, step);
      else if (e.key === '+' || e.key === '=') zoomBy(1.2);
      else if (e.key === '-') zoomBy(1 / 1.2);
      else if (e.key === '0' || e.key === 'Home') setPreset('3d');
      else return;
      e.preventDefault();
    });

    /* ---------- แสง (ติดกับกล้อง: มองจากมุมไหนมือก็สว่างเท่ากัน) ---------- */
    scene.add(new THREE.AmbientLight(new THREE.Color(1, 1, 1), 0.5));
    var keyLight = new THREE.DirectionalLight(new THREE.Color(1, 1, 1), 0.5);
    keyLight.position.set(-2, 3, 2);
    camera.add(keyLight, keyLight.target);
    keyLight.target.position.set(0, 0, -8);

    /* ---------- พื้น + ป้ายทิศของโลก ---------- */
    var grid = new THREE.GridHelper(5, 10);
    grid.material.vertexColors = false;
    grid.position.y = FLOOR_Y;
    grid.material.transparent = true;
    grid.material.depthWrite = false;
    grid.material.opacity = 0.22;
    reg(grid.material, 'ink');
    scene.add(grid);

    var worldLabels = [
      ['ขวา', 1, 0], ['ซ้าย', -1, 0], ['พุ่งออก', 0, 1], ['พุ่งเข้า', 0, -1]
    ].map(function (d) {
      var s = makeLabel(0.36);
      s.material.depthTest = true; // มืออยู่หน้าป้าย = บังป้ายตามจริง
      s.renderOrder = 5;
      s.position.set(d[1] * 2.1, FLOOR_Y, d[2] * 2.1);
      scene.add(s);
      return { sprite: s, text: d[0], major: d[1] + d[2] > 0, dir: new THREE.Vector3(d[1], 0, d[2]), home: s.position.clone() };
    });

    /* ---------- มือ ---------- */
    function toon(role, extra) {
      return reg(new THREE.MeshToonMaterial(Object.assign({ gradientMap: gradientMap }, extra)), role);
    }
    var outlineMat = reg(new THREE.MeshBasicMaterial({ side: THREE.BackSide }), 'ink');
    var hand = window.SimPatterns.hand3d.create({
      skin: toon('skin', { skinning: true }),
      outline: reg(new THREE.MeshBasicMaterial({ side: THREE.BackSide, skinning: true }), 'ink'),
      line: reg(new THREE.MeshBasicMaterial(), 'skinLine'),
      nail: toon('nail')
    });
    var handRoot = new THREE.Group();
    handRoot.add(hand.group);
    scene.add(handRoot);

    /* ---------- เวกเตอร์ 3 ตัวบนมือ + ป้ายชื่อ ---------- */
    var WIRE_Y = 76, WIRE_Z = 24; // แกนกลางช่องกำมือ (มม.)
    function makeVector(len) {
      var g = new THREE.Group(), mat = toon('first');
      g.add(new THREE.Mesh(arrowGeometry(len, 0.024), outlineMat), new THREE.Mesh(arrowGeometry(len, 0), mat));
      handRoot.add(g);
      var label = makeLabel(0.56);
      scene.add(label);
      return { group: g, mat: mat, label: label, len: len, dir: new THREE.Vector3(), text: '', role: 'first', labelOpts: {} };
    }
    var vectors = { fingers: makeVector(2.3), palm: makeVector(1.75), thumb: makeVector(1.15) };

    function setRole(mat, role) {
      themedMats.forEach(function (t) { if (t.mat === mat) t.role = role; });
      mat.color.copy(COLORS[role]);
    }

    /* เลื่อนมือให้ "มือ + เวกเตอร์ทั้งชุด" อยู่กลางฉากเสมอ — กล้องจึงไม่ต้องขยับตอนเปลี่ยนทิศ และไม่มีอะไรหลุดขอบ */
    var center = new THREE.Vector3(), curCenter = new THREE.Vector3();
    function recenter() {
      var box = new THREE.Box3().setFromPoints([hand.at(-44, -24, -14), hand.at(40, 150, 50)]);
      Object.keys(vectors).forEach(function (k) {
        var v = vectors[k];
        if (v.group.visible) box.expandByPoint(v.group.position.clone().addScaledVector(v.dir, v.len + 0.7)); // + ที่ว่างของป้ายชื่อ
      });
      if (gripGroup.visible) box.expandByPoint(hand.at(-120, WIRE_Y, WIRE_Z));
      box.getCenter(center);
      settled = false;
    }

    /* setVector(part, null) = ซ่อน | { text, role: 'first'|'second'|'result', place, vector }
       part: 'fingers' | 'palm' | 'thumb'
       place (ไม่บังคับ): thumb → 'tip' (ปลายหัวแม่มือ), 'opposite' (ตรงข้ามหัวแม่มือ), 'wire' (บนแกนที่กำ)
                          palm  → 'normal' (ตั้งฉากฝ่ามือ), 'along' / 'against' (ขนาน/สวนทางนิ้วทั้งสี่) */
    function setVector(part, o) {
      var v = vectors[part];
      v.group.visible = v.label.visible = !!o;
      if (!o) { recenter(); return; }
      var a = hand.anchors, pos, dir;
      if (part === 'fingers') { pos = hand.at(6, 62, -15); dir = [0, 1, 0]; }
      else if (part === 'palm') {
        if (o.place === 'along') { pos = hand.at(0, 40, 62); dir = [0, 1, 0]; }
        else if (o.place === 'against') { pos = hand.at(0, 100, 62); dir = [0, -1, 0]; }
        else { pos = a.palm; dir = [0, 0, 1]; }
      } else {
        if (o.place === 'opposite') { pos = a.pinkySide; dir = [-1, 0, 0]; }
        else if (o.place === 'wire') { pos = hand.at(90, WIRE_Y, WIRE_Z); dir = [1, 0, 0]; }
        else { pos = a.thumbTip; dir = [1, 0, 0]; }
      }
      v.dir.fromArray(dir);
      v.group.position.copy(pos);
      v.group.quaternion.setFromUnitVectors(UP, v.dir);
      recenter();
      v.text = o.text;
      v.role = o.role;
      v.labelOpts = { vector: o.vector !== false, symbol: v.labelOpts.symbol };
      setRole(v.mat, o.role);
      v.label.userData.draw(v.text, COLORS[v.role + 'Text'], COLORS, v.labelOpts);
    }

    /* ---------- ลูกศรโค้งบอกทิศวนนิ้ว (จากเวกเตอร์ตัวแรกไปตัวที่สอง) ---------- */
    function ring(radius, from, to, cones, mat) {
      var g = new THREE.Group();
      [[0.042, 0.13, outlineMat], [0.02, 0.095, mat]].forEach(function (p, outer) {
        var torus = new THREE.Mesh(new THREE.TorusGeometry(radius, p[0], 10, 72, to - from), p[2]);
        torus.rotation.z = from;
        g.add(torus);
        cones.forEach(function (c) {
          var cone = new THREE.Mesh(new THREE.ConeGeometry(p[1], outer ? 0.24 : 0.33, 16), p[2]);
          cone.position.set(radius * Math.cos(c), radius * Math.sin(c), 0);
          cone.rotation.z = c; // หัวกรวย (+Y) → แนวสัมผัสทวนเข็ม
          g.add(cone);
        });
      });
      // ระนาบ xy ของ torus → ระนาบ YZ ของมือ (Y → Z เป็นทิศบวก)
      var holder = new THREE.Group();
      g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
        new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)));
      holder.add(g);
      handRoot.add(holder);
      return holder;
    }
    var arc = ring(1.72, 12 * DEG, 66 * DEG, [66 * DEG], reg(new THREE.MeshBasicMaterial(), 'surface'));
    arc.position.copy(hand.anchors.knuckle);

    /* ---------- แกนที่กำ (เส้นลวด/แกนหมุน) + วงรอบแกน ---------- */
    var gripGroup = new THREE.Group();
    handRoot.add(gripGroup);
    var gripCenter = hand.at(0, WIRE_Y, WIRE_Z);
    var wireLen = 212 * hand.MM;
    [[0.105, outlineMat], [0.08, toon('surface')]].forEach(function (p, i) {
      var wire = new THREE.Mesh(new THREE.CylinderGeometry(p[0], p[0], wireLen + (i ? 0 : 0.05), 20), p[1]);
      wire.rotation.z = Math.PI / 2;
      wire.position.copy(hand.at(-14, WIRE_Y, WIRE_Z));
      gripGroup.add(wire);
    });
    var loopMat = reg(new THREE.MeshBasicMaterial(), 'second');
    var loops = [-84, 134].map(function (x) {
      var l = ring(0.78, 0, Math.PI * 2, [45 * DEG, 165 * DEG, 285 * DEG], loopMat);
      l.position.copy(gripCenter).setX(x * hand.MM);
      gripGroup.add(l);
      return l;
    });
    var loopLabel = makeLabel(0.56);
    scene.add(loopLabel);
    var loopState = null;

    /* setGrip(null) = ไม่กำ | { text, role, vector } = กำรอบแกน พร้อมวงรอบแกนสี role */
    function setGrip(o) {
      loopState = o;
      gripGroup.visible = loopLabel.visible = !!o;
      recenter();
      if (!o) return;
      setRole(loopMat, o.role);
      loopLabel.userData.draw(o.text, COLORS[o.role + 'Text'], COLORS, { vector: o.vector !== false });
    }

    /* ---------- ท่ามือ ---------- */
    var targetQuaternion = new THREE.Quaternion();
    var pose = POSES.point.slice(), targetPose = POSES.point, settled = true;
    hand.setPose(pose);

    function setBasis(X, Y, Z) {
      var q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
      if (Math.abs(q.dot(targetQuaternion)) < 0.9999) settled = false;
      targetQuaternion.copy(q);
      dirty = true;
    }
    function setPose(name) {
      if (targetPose !== POSES[name]) settled = false;
      targetPose = POSES[name];
      dirty = true;
    }

    /* ---------- มุมมอง ---------- */
    /* มุมเฉียงทั้งหมดที่ฝ่ามือหันหาผู้ดู ~40° (เห็นฝ่ามือชัด และเวกเตอร์จากฝ่ามือไม่พุ่งใส่จอตรงๆ)
       thumb = หัวแม่มือเอียงมาทางผู้ดูแค่ไหน (ใช้เลือกมุมที่เวกเตอร์หัวแม่มือไม่ถูกบัง) */
    function palmViews() {
      var n = new THREE.Vector3(0, 0, 1).applyQuaternion(targetQuaternion);
      var x = new THREE.Vector3(1, 0, 0).applyQuaternion(targetQuaternion);
      var d = new THREE.Vector3(), out = [];
      for (var t = 0; t < 360; t += 30) {
        if (t % 90 === 0) continue;
        PALM_TILT.forEach(function (phi) {
          d.setFromSphericalCoords(1, phi * DEG, t * DEG);
          if (Math.abs(d.dot(n) - 0.766) < 0.01) out.push({ theta: t * DEG, phi: phi * DEG, thumb: d.dot(x) });
        });
      }
      return out;
    }
    function setPreset(name) {
      if (name === 'palm') {
        var best = null, bestScore = -1e9, p3 = PRESETS['3d'];
        var home = new THREE.Vector3().setFromSphericalCoords(1, p3.phi * DEG, p3.theta * DEG), d = new THREE.Vector3();
        palmViews().filter(function (v) {
          // ใกล้มุม "3 มิติ" เกินไป = กดแล้วเหมือนไม่เกิดอะไรขึ้น
          return d.setFromSphericalCoords(1, v.phi, v.theta).dot(home) < Math.cos(20 * DEG);
        }).forEach(function (v) {
          var turn = Math.acos(Math.cos(v.theta - cur.theta)) + Math.abs(v.phi - cur.phi);
          if (v.thumb * 2 - turn > bestScore) { bestScore = v.thumb * 2 - turn; best = v; }
        });
        goTo(best.theta, best.phi);
      } else {
        goTo(PRESETS[name].theta * DEG, PRESETS[name].phi * DEG);
      }
      goal.zoom = 1;
      viewChanged();
    }

    /* มุมกล้อง (ไม่รวมซูม — ซูมเป็นของแต่ละเครื่อง) ใช้ซิงก์ห้องเรียน; setView ไม่เรียก onViewChange */
    function getView() {
      return { theta: goal.theta, phi: goal.phi };
    }
    function setView(v) {
      if (!v) return;
      goTo(isFinite(v.theta) ? +v.theta : goal.theta, isFinite(v.phi) ? +v.phi : goal.phi);
    }
    // ชื่อ preset ที่ตรงกับมุมปัจจุบัน (null = มุมที่ผู้ใช้หมุนเอง)
    function getPreset() {
      function at(v) { return Math.cos(goal.theta - v.theta) > 0.9998 && Math.abs(goal.phi - v.phi) < 0.02; }
      var named = Object.keys(PRESETS).filter(function (k) {
        return at({ theta: PRESETS[k].theta * DEG, phi: PRESETS[k].phi * DEG });
      })[0];
      return named || (palmViews().some(at) ? 'palm' : null);
    }

    /* ---------- theme ---------- */
    function drawLabels() {
      Object.keys(vectors).forEach(function (k) {
        var v = vectors[k];
        if (v.text) v.label.userData.draw(v.text, COLORS[v.role + 'Text'], COLORS, v.labelOpts);
      });
      worldLabels.forEach(function (w) { w.sprite.userData.draw(w.text, COLORS.ink, COLORS, { plain: true }); });
      if (loopState) setGrip(loopState);
      dirty = true;
    }
    function refreshTheme() {
      COLORS = resolveColors();
      themedMats.forEach(function (t) { t.mat.color.copy(COLORS[t.role]); });
      drawLabels();
    }
    document.addEventListener('sky-physic:themechange', refreshTheme);
    drawLabels();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawLabels);

    /* วางป้ายต่อจากปลายลูกศร โดยเลื่อนตามทิศที่ลูกศรชี้ "บนจอ" — ถ้าลูกศรพุ่งเข้าหา/ออกจากผู้ดู ให้ลอยเหนือหัวลูกศร */
    var tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3(), viewQ = new THREE.Quaternion(), handInv = new THREE.Quaternion();
    // ป้ายต้องอยู่ในจอเต็มใบเสมอ ไม่ว่าจะหมุน/ซูมแค่ไหน
    function keepInFrame(sprite) {
      var p = sprite.position, e = camera.projectionMatrix.elements;
      tmpC.copy(p).applyMatrix4(camera.matrixWorldInverse);
      var depth = -tmpC.z;
      if (depth < 0.1) return;
      var mx = depth / e[0] - sprite.scale.x * 0.53, my = depth / e[5] - sprite.scale.y * 0.53;
      tmpC.x = Math.max(-mx, Math.min(mx, tmpC.x));
      tmpC.y = Math.max(-my, Math.min(my, tmpC.y));
      p.copy(tmpC.applyMatrix4(camera.matrixWorld));
    }
    function placeLabels() {
      handRoot.updateMatrix();
      viewQ.copy(camera.quaternion).invert();
      handInv.copy(handRoot.quaternion).invert();
      Object.keys(vectors).forEach(function (k) {
        var v = vectors[k];
        if (!v.group.visible) return;
        tmpB.copy(v.dir).applyQuaternion(handRoot.quaternion).applyQuaternion(viewQ).setZ(0);
        // เกือบขนานแนวสายตา (≤15°) → เติมสัญลักษณ์ ⊙/⊗ แบบในหนังสือเรียน
        var depth = v.dir.dot(tmpC.set(0, 0, 1).applyQuaternion(camera.quaternion).applyQuaternion(handInv));
        var symbol = Math.abs(depth) < 0.966 ? null : depth > 0 ? 'out' : 'in';
        if (symbol !== v.labelOpts.symbol) {
          v.labelOpts.symbol = symbol;
          v.label.userData.draw(v.text, COLORS[v.role + 'Text'], COLORS, v.labelOpts);
        }
        tmpA.copy(v.dir).multiplyScalar(v.len).add(v.group.position).applyMatrix4(handRoot.matrix);
        var l = tmpB.length();
        if (l < 0.25) {
          // ลูกศรชี้ใส่/ออกจากผู้ดู: เลื่อนป้ายหนีจากฝ่ามือและเวกเตอร์ตัวอื่น ไม่ให้บังมือ
          tmpB.set(0, 0, 0);
          Object.keys(vectors).forEach(function (o) {
            if (o === k || !vectors[o].group.visible) return;
            tmpC.copy(vectors[o].dir).applyQuaternion(handRoot.quaternion).applyQuaternion(viewQ);
            tmpB.x -= tmpC.x; tmpB.y -= tmpC.y;
          });
          if (tmpB.length() < 0.25) tmpB.set(-1, 1, 0);
          tmpB.normalize().multiplyScalar(1.35);
        } else tmpB.divideScalar(l);
        tmpB.set(tmpB.x * 0.72 * v.label.scale.x, tmpB.y * 0.8 * v.label.scale.y, 0).applyQuaternion(camera.quaternion);
        v.label.position.copy(tmpA).add(tmpB);
        keepInFrame(v.label);
      });
      if (loopState) {
        // ป้ายอยู่ข้างวง ในแนวตั้งฉากกับแกนที่เห็นบนจอ (ไม่ทับแกนและไม่ทับมือ)
        tmpB.set(1, 0, 0).applyQuaternion(handRoot.quaternion).applyQuaternion(viewQ).setZ(0);
        if (tmpB.length() < 0.25) tmpB.set(0, 1, 0);
        tmpB.normalize().set(tmpB.y, -tmpB.x, 0);
        if (tmpB.x < -0.01) tmpB.negate();
        loopLabel.position.copy(gripCenter).setX(-84 * hand.MM).applyMatrix4(handRoot.matrix);
        loopLabel.position.addScaledVector(tmpB.applyQuaternion(camera.quaternion), 1.25);
        keepInFrame(loopLabel);
      }
      // มองจากสันมือ ลูกศรโค้งจะซ้อนเป็นเส้นตรงทับเวกเตอร์ — ซ่อนไว้
      tmpA.set(1, 0, 0).applyQuaternion(handRoot.quaternion).applyQuaternion(viewQ);
      arc.visible = targetPose === POSES.sweep && Math.abs(tmpA.z) > 0.2;
      // ซ่อนป้ายทิศที่อยู่ในแนวสายตา (ซ้อนกันกลางจอ อ่านไม่ได้)
      tmpA.copy(camera.position).normalize();
      var compact = canvas.clientHeight < 320; // จอเล็ก: เหลือ 2 ป้ายพอให้รู้ทิศ
// ขนาดตัวอักษรคงที่บนจอ (~14px) ไม่ว่าจะอยู่ใกล้หรือไกลกล้อง
      var unitsPerPx = 2 * Math.tan(camera.fov * DEG / 2) / Math.max(1, canvas.clientHeight), aspect = camera.aspect;
      worldLabels.forEach(function (w) {
        w.sprite.visible = Math.abs(w.dir.dot(tmpA)) < 0.94 && (!compact || w.major);
        if (!w.sprite.visible) return;
        w.sprite.position.copy(w.home);
        tmpC.copy(w.home).applyMatrix4(camera.matrixWorldInverse);
        var depth = -tmpC.z;
        // มองจากใต้พื้น: ป้ายอยู่หน้ามือ — ซ่อนตัวที่ทับมือ
        if (tmpA.y < 0 && Math.hypot(tmpC.x, tmpC.y) / depth < 0.5 * Math.tan(camera.fov * DEG / 2) * Math.min(1, aspect) * 1.5) w.sprite.visible = false;
        w.sprite.userData.setHeight(depth * unitsPerPx * 29);
        keepInFrame(w.sprite);
      });
    }

    /* ---------- loop: คำนวณตามเวลาจริง, วาดเฉพาะตอนมีอะไรเปลี่ยน ---------- */
    var rafId = null, lastT = 0;
    function ease(rate, dt) { return reducedMotion ? 1 : 1 - Math.exp(-rate * dt); }
    function animate(now) {
      rafId = requestAnimationFrame(animate);
      var dt = Math.min(0.05, (now - lastT) / 1000 || 0.016);
      lastT = now;

      var dTheta = goal.theta - cur.theta, dPhi = goal.phi - cur.phi, dZoom = goal.zoom - cur.zoom;
      if (Math.abs(dTheta) + Math.abs(dPhi) + Math.abs(dZoom) > 0.0005) {
        var k = ease(9, dt);
        cur.theta += dTheta * k; cur.phi += dPhi * k; cur.zoom += dZoom * k;
        updateCamera();
      }

      if (!settled) {
        // ลำดับการสอน: หันมือให้นิ้วเหยียดชี้เวกเตอร์ตัวแรกก่อน แล้วค่อยงอนิ้ววนไปหาตัวที่สอง
        handRoot.quaternion.slerp(targetQuaternion, ease(7, dt));
        var aligned = handRoot.quaternion.angleTo(targetQuaternion) < 0.06;
        var to = aligned || targetPose === POSES.grip ? targetPose : POSES.point, left = 0;
        for (var i = 0; i < 3; i++) {
          pose[i] += (to[i] - pose[i]) * ease(aligned ? 4.5 : 12, dt);
          left += Math.abs(targetPose[i] - pose[i]);
        }
        curCenter.lerp(center, ease(7, dt));
        left += curCenter.distanceTo(center) * 30;
        if (aligned && left < 0.3) {
          handRoot.quaternion.copy(targetQuaternion);
          curCenter.copy(center);
          pose = targetPose.slice();
          settled = true;
        }
        hand.setPose(pose);
        handRoot.position.copy(curCenter).applyQuaternion(handRoot.quaternion).negate();
        dirty = true;
      }

      if (!dirty) return;
      dirty = false;
      placeLabels();
      renderer.render(scene, camera);
    }

    var ro = window.ResizeObserver ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(canvas);
    window.addEventListener('resize', resize);
    resize();
    setPose('point');
    setGrip(null);
    animate(0);

    return {
      setBasis: setBasis,
      setPose: setPose,
      setVector: setVector,
      setGrip: setGrip,
      setPreset: setPreset,
      getPreset: getPreset,
      zoomBy: zoomBy,
      getView: getView,
      setView: setView,
      setDescription: function (text) { canvas.setAttribute('aria-label', text); },
      resize: resize,
      destroy: function () {
        if (rafId) cancelAnimationFrame(rafId);
        if (ro) ro.disconnect();
        window.removeEventListener('resize', resize);
        document.removeEventListener('sky-physic:themechange', refreshTheme);
        renderer.dispose();
      }
    };
  }

  window.SimPatterns = window.SimPatterns || {};
  window.SimPatterns.vector3d = { create: create };
})();
