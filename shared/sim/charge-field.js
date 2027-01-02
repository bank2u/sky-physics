/* shared/sim/charge-field.js — ประจุเคลื่อนที่ตั้งฉากกับสนามแม่เหล็กสม่ำเสมอ (มองตรงจากด้านหน้า: × พุ่งเข้า, • พุ่งออก)
   ใช้ผ่าน window.SimPatterns.chargeField.create(container, options)
   ตำแหน่งคำนวณจากสูตรตรงๆ ตาม "มุมที่เลี้ยวไปแล้ว" (phase, rad) ไม่ได้ integrate → ทุกจอตรงกันและไม่มี error สะสม
   หน่วยเวลาของ getPlayState().t คือ phase; สีใช้ design token ผ่าน CSS var เท่านั้น */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg', DEG = Math.PI / 180;
  var STEP = Math.PI / 4;      // ปุ่ม "ทีละจังหวะ" = เลี้ยวทีละ 45°
  var VIEW_M = 10;             // ด้านสั้นของภาพเห็นกี่เมตร (ขยายเมื่อวงใหญ่กว่านี้เท่านั้น จึงเห็นวงโต/เล็กจริง)
  var uid = 0;

  function el(name, attrs, parent) {
    var n = document.createElementNS(NS, name);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  /* options: { q, m, v, B, angle, into, charges: ['+','-'], reveal, onPlayChange(), onAim(angleDeg) } */
  function create(container, options) {
    options = options || {};
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var P = { q: 1, m: 1, v: 2, B: 1, angle: 0, into: true, charges: ['+', '-'], reveal: true };
    var phase = 0, shown = 0, playing = false, last = 0, raf = null;
    var W = 0, H = 0, S = 1, id = 'cf' + (++uid);

    var svg = el('svg', { width: '100%', height: '100%', role: 'img', style: 'display:block;font-family:var(--font)' }, container);
    var defs = el('defs', {}, svg);
    var pattern = el('pattern', { id: id, patternUnits: 'userSpaceOnUse' }, defs);
    var bg = el('rect', { fill: 'url(#' + id + ')' }, svg);
    var layer = el('g', {}, svg);
    var handles = el('g', {}, svg);

    function radius() { return P.m * P.v / (P.q * P.B); }
    function omega() { return P.q * P.B / P.m; }
    // ทิศการเลี้ยว: +1 = ทวนเข็ม (แรงอยู่ทางซ้ายของ v), -1 = ตามเข็ม — มาจาก F = qv × B
    function sense(charge) { return (charge === '+' ? 1 : -1) * (P.into ? 1 : -1); }
    function size() { return Math.max(9, Math.min(20, Math.min(W, H) * 0.036)); } // รัศมีของตัวประจุ (px)

    /* ตำแหน่ง/ทิศของประจุเมื่อเลี้ยวไปแล้ว ph (หน่วย px แกน y ชี้ลง) */
    function at(charge, ph) {
      var s = sense(charge), a0 = P.angle * DEG, a = a0 + s * ph, r = radius() * S;
      var n0 = [-Math.sin(a0) * s, Math.cos(a0) * s];
      // สองประจุ: เริ่มเคียงกันแล้วเลี้ยวออกจากกัน; ประจุเดียว: ให้ทั้งวงอยู่กลางภาพ
      var off = P.charges.length > 1 ? size() * 1.3 + r : 0;
      var c = [W / 2 + n0[0] * off, H / 2 - n0[1] * off];
      var n = [-Math.sin(a) * s, Math.cos(a) * s];
      return { x: c[0] - n[0] * r, y: c[1] + n[1] * r, c: c, v: [Math.cos(a), -Math.sin(a)], f: [n[0], -n[1]], s: s, r: r };
    }

    function arrow(parent, x, y, d, len, token, label, ghost) {
      var w = ghost ? 2 : 4, h = ghost ? 8 : 13, g = el('g', { opacity: ghost ? 0.6 : 1 }, parent);
      var tx = x + d[0] * len, ty = y + d[1] * len, bx = tx - d[0] * h, by = ty - d[1] * h, px = -d[1] * h * 0.55, py = d[0] * h * 0.55;
      var head = 'M' + tx + ' ' + ty + 'L' + (bx + px) + ' ' + (by + py) + 'L' + (bx - px) + ' ' + (by - py) + 'Z';
      var shaft = 'M' + x + ' ' + y + 'L' + bx + ' ' + by;
      if (!ghost) {
        el('path', { d: shaft, style: 'stroke:var(--ink);stroke-width:' + (w + 3) + ';fill:none' }, g);
        el('path', { d: head, style: 'fill:var(--ink);stroke:var(--ink);stroke-width:3.5;stroke-linejoin:round' }, g);
      }
      el('path', { d: shaft, style: 'stroke:var(--accent-' + token + ');stroke-width:' + w + ';fill:none' }, g);
      el('path', { d: head, style: 'fill:var(--accent-' + token + ')' }, g);
      if (label) {
        var fs = labelSize(), lx = tx + d[0] * fs * 0.85, ly = ty + d[1] * fs * 0.95;
        lx = Math.max(fs, Math.min(W - fs, lx)); ly = Math.max(fs * 1.2, Math.min(H - fs * 0.6, ly));
        var halo = 'paint-order:stroke;stroke:var(--surface);stroke-width:5;stroke-linejoin:round;';
        var t = el('text', { x: lx, y: ly + fs * 0.35, 'text-anchor': 'middle', style: halo + 'fill:var(--accent-' + token + '-fg);font-weight:900;font-size:' + fs + 'px' }, g);
        t.textContent = label;
        var k = fs * 0.32, yy = ly - fs * (label === 'v' ? 0.36 : 0.56); // ลูกศรเวกเตอร์เหนือตัวอักษร
        el('path', { d: 'M' + (lx - k) + ' ' + yy + 'H' + (lx + k) + 'm' + (-k * 0.6) + ' ' + (-k * 0.5) + 'l' + (k * 0.6) + ' ' + (k * 0.5) + 'l' + (-k * 0.6) + ' ' + (k * 0.5),
          style: 'fill:none;stroke:var(--accent-' + token + '-fg);stroke-width:2' }, g);
      }
    }
    function vLen() { return size() + Math.min(W, H) * (0.04 + P.v * 0.027); }
    function fLen() {
      var full = size() + 18 + P.q * P.v * P.B * Math.min(W, H) * 0.012;
      return P.charges.length > 1 ? Math.min(full, Math.max(size() + 16, radius() * S)) : full; // สองวงเล็ก: ไม่ให้ F ข้ามไปชนกัน
    }
    function labelSize() { return Math.max(17, Math.min(26, Math.min(W, H) * 0.045)); }

    function draw() {
      if (W < 10 || H < 10) return;
      layer.textContent = '';
      var ph = shown, rc = size(), turned = ph > 0.01;
      var pts = P.charges.map(function (ch) { return { ch: ch, now: at(ch, ph), start: at(ch, 0) }; });

      if (P.reveal && turned) pts.forEach(function (p) {
        var a = p.now, b = p.start, dash = p.ch === '-' ? 'stroke-dasharray:10 7;' : '';
        var style = 'fill:none;stroke:var(--ink);stroke-width:3;' + dash;
        if (ph >= 2 * Math.PI) el('circle', { cx: a.c[0], cy: a.c[1], r: a.r, style: style }, layer);
        else el('path', { d: 'M' + b.x + ' ' + b.y + 'A' + a.r + ' ' + a.r + ' 0 ' + (ph > Math.PI ? 1 : 0) + ' ' + (a.s > 0 ? 0 : 1) + ' ' + a.x + ' ' + a.y, style: style }, layer);
        // เส้นรัศมี + จุดศูนย์กลาง: F ชี้มาที่จุดนี้เสมอ
        el('path', { d: 'M' + a.x + ' ' + a.y + 'L' + a.c[0] + ' ' + a.c[1], style: 'stroke:var(--text-muted);stroke-width:2;stroke-dasharray:3 5' }, layer);
        el('circle', { cx: a.c[0], cy: a.c[1], r: 5, style: 'fill:var(--ink)' }, layer);
        // หยุดอยู่/ทีละจังหวะ: ทิ้งรอย v กับ F ของจังหวะก่อนหน้าไว้เทียบ (ตอนเล่นไม่วาด ภาพจะได้ไม่รก)
        if (!playing) for (var i = 0; i < 8 && i * STEP < ph - 0.2; i++) {
          if (ph - i * STEP > 2 * Math.PI - 0.2) continue;
          var g = at(p.ch, i * STEP);
          arrow(layer, g.x, g.y, g.v, vLen() * 0.6, 'secondary', null, true);
          arrow(layer, g.x, g.y, g.f, Math.min(fLen() * 0.6, g.r * 0.7), 'tertiary', null, true);
        }
      });

      pts.forEach(function (p) {
        var a = p.now;
        if (P.reveal) arrow(layer, a.x, a.y, a.f, fLen(), 'tertiary', 'F');
        arrow(layer, a.x, a.y, a.v, vLen(), 'secondary', 'v');
        var plus = p.ch === '+';
        el('circle', { cx: a.x, cy: a.y, r: rc, style: 'fill:var(--' + (plus ? 'ink' : 'surface') + ');stroke:var(--ink);stroke-width:3' }, layer);
        var k = rc * 0.5;
        el('path', { d: 'M' + (a.x - k) + ' ' + a.y + 'h' + 2 * k + (plus ? 'M' + a.x + ' ' + (a.y - k) + 'v' + 2 * k : ''), style: 'stroke:var(--' + (plus ? 'surface' : 'ink') + ');stroke-width:3' }, layer);
      });

      // จุดจับหมุนทิศ v: มีเฉพาะตอนยังไม่ปล่อย
      var hs = handles.children;
      for (var i = 0; i < hs.length; i++) {
        var p = pts[i], on = p && !turned && !playing && options.onAim;
        hs[i].style.display = on ? '' : 'none';
        if (on) { hs[i].setAttribute('cx', p.now.x + p.now.v[0] * vLen()); hs[i].setAttribute('cy', p.now.y + p.now.v[1] * vLen()); }
      }
    }

    /* สเกลภาพ + ลายสนาม: ระยะ × (หรือ •) ที่ติดกัน = gap เมตร ใช้นับรัศมีได้ */
    function gap() { var g = 1; while (g * S < 14) g *= 2; return g; }
    function layout() {
      W = container.clientWidth; H = container.clientHeight;
      if (W < 10 || H < 10) return;
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      // วงใหญ่สุดที่ยังเห็นครบทั้งวงรวมลูกศร v และป้าย (จุดไกลสุดจากศูนย์กลางวง = √(R² + L²))
      var two = P.charges.length > 1, L = vLen() + labelSize() * 1.3, M = Math.min(W, H) / 2 - 4 - (two ? size() * 1.3 : 0);
      var fit = two ? (M * M - L * L) / (2 * M) : Math.sqrt(Math.max(0, M * M - L * L));
      S = Math.min(Math.min(W, H) / VIEW_M, Math.max(20, fit) / radius());
      var g = gap() * S, k = Math.max(2.5, Math.min(8, g * 0.13));
      pattern.textContent = '';
      // ให้กึ่งกลางภาพอยู่ระหว่างสัญลักษณ์ ประจุจะได้ไม่ทับพอดี
      [['x', W / 2], ['y', H / 2], ['width', g], ['height', g]].forEach(function (a) { pattern.setAttribute(a[0], a[1]); });
      if (P.into) el('path', { d: 'M' + (g / 2 - k) + ' ' + (g / 2 - k) + 'l' + 2 * k + ' ' + 2 * k + 'm0 ' + -2 * k + 'l' + -2 * k + ' ' + 2 * k, style: 'stroke:var(--accent-primary);stroke-width:2;opacity:.6' }, pattern);
      else el('circle', { cx: g / 2, cy: g / 2, r: k * 0.55, style: 'fill:var(--accent-primary);opacity:.75' }, pattern);
      bg.setAttribute('width', W); bg.setAttribute('height', H);
      draw();
    }

    function tick(now) {
      raf = null;
      var dt = Math.max(0, (now - last) / 1000);
      last = now;
      if (playing) { phase += omega() * dt; shown = phase; }
      else shown = reduced || Math.abs(phase - shown) < 0.004 ? phase : shown + (phase - shown) * (1 - Math.exp(-9 * Math.min(dt, 0.05)));
      draw();
      if (playing || shown !== phase) raf = requestAnimationFrame(tick);
    }
    function wake() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }
    function changed() { if (options.onPlayChange) options.onPlayChange(); }

    function set(o) {
      for (var k in o) if (k in P) P[k] = o[k];
      layout();
    }
    // นับ phase ให้ตรงกับเวลาปัจจุบันก่อนเปลี่ยนสถานะ
    function settle() { if (playing) { var n = performance.now(); phase += omega() * Math.max(0, n - last) / 1000; last = n; } }
    function play() { settle(); playing = !playing; shown = phase; last = performance.now(); wake(); draw(); changed(); }
    function step() {
      settle(); shown = phase; playing = false;
      phase = (Math.floor(phase / STEP + 0.02) + 1) * STEP;
      wake(); changed();
    }
    function restart(stop) { phase = shown = 0; last = performance.now(); if (stop) playing = false; draw(); changed(); }

    /* ---------- ลากหัวลูกศร v เพื่อหมุนทิศ (ล็อกทีละ 15°) ---------- */
    ['', ''].forEach(function (_, i) {
      var h = el('circle', { r: 26, fill: 'transparent', style: 'cursor:grab;touch-action:none' }, handles);
      h.addEventListener('pointerdown', function (e) { h.setPointerCapture(e.pointerId); e.preventDefault(); });
      h.addEventListener('pointermove', function (e) {
        if (!h.hasPointerCapture(e.pointerId)) return;
        var b = svg.getBoundingClientRect(), o = at(P.charges[i], 0);
        var deg = Math.round(Math.atan2(o.y - (e.clientY - b.top), e.clientX - b.left - o.x) / DEG / 15) * 15;
        deg = (deg + 360) % 360;
        if (deg !== P.angle) { set({ angle: deg }); options.onAim(deg); }
      });
    });

    var ro = new ResizeObserver(layout);
    ro.observe(container);
    set(options);

    return {
      set: set, play: play, step: step, restart: restart,
      radius: radius,
      period: function () { return 2 * Math.PI / omega(); },
      gap: gap,
      getPhase: function () { return phase; },
      getPlayState: function () { settle(); return { playing: playing, t: phase }; },
      applyPlayState: function (s) {
        playing = !!s.playing;
        phase = s.t + (playing ? omega() * (s.elapsedMs || 0) / 1000 : 0);
        if (playing || phase < shown) shown = phase;
        last = performance.now();
        wake(); changed();
      },
      setDescription: function (t) { svg.setAttribute('aria-label', t); },
      destroy: function () { if (raf) cancelAnimationFrame(raf); ro.disconnect(); svg.remove(); }
    };
  }

  window.SimPatterns = window.SimPatterns || {};
  window.SimPatterns.chargeField = { create: create };
})();
