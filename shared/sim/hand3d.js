/* shared/sim/hand3d.js — สร้าง mesh มือขวา 3 มิติ (Three.js) ใช้โดย vector3d.js
   window.SimPatterns.hand3d.create(materials) → { group, setPose, MM, anchors }

   สัดส่วน: ความยาวกระดูกแต่ละท่อน (มม.) ใช้ค่าเฉลี่ยมือผู้ใหญ่จากงานวัดกายวิภาค (Buryanov & Kotiuk, 2010)
   ได้มือยาว ~189 มม. กว้าง ~84 มม. นิ้วกลางยาวสุด นิ้วก้อยสั้นสุด — อย่าปรับตัวเลขตามความรู้สึก

   วิธีสร้าง: นิยามผิวมือเป็น signed distance field (แคปซูลต่อกันแบบ smooth union) → แปลงเป็น mesh ผิวต่อเนื่อง
   ด้วย surface nets ครั้งเดียวตอนโหลด → งอนิ้วด้วย skinning (กระดูก 3 ท่อนต่อนิ้ว)

   แกนของมือ (ระบบมือขวา): +X = ทิศนิ้วหัวแม่มือ, +Y = ทิศปลายนิ้วทั้งสี่ (ตอนเหยียด), +Z = ทิศที่ฝ่ามือหันไป
   งอนิ้ว = นิ้วกวาดจาก +Y ไปหา +Z → หัวแม่มือชี้ Y × Z = +X */
(function () {
  'use strict';

  var MM = 1 / 75;              // 1 หน่วยในฉาก = 75 มม.
  var CENTER_Y = 66;            // จุดหมุนของมือ = กลางฝ่ามือ (มม. จากข้อมือ)
  var DEG = Math.PI / 180;

  /* ---------- กายวิภาค (มม.) : mcp = ข้อโคนนิ้ว, bones = ท่อนโคน/กลาง/ปลาย, r = รัศมีที่ข้อต่างๆ ---------- */
  var FINGERS = [
    { mcp: [27, 91, 0],   base: [12, 24, 1],  bones: [39.8, 22.4, 15.8], spread: -4, r: [10, 9, 8.3, 7.2] },   // ชี้
    { mcp: [6, 95, 0],    base: [4, 24, 1],   bones: [44.6, 26.3, 17.4], spread: 0,  r: [10.2, 9.2, 8.5, 7.4] }, // กลาง
    { mcp: [-14.5, 89, 0], base: [-5, 24, 1], bones: [41.4, 25.7, 17.3], spread: 4,  r: [9.8, 8.7, 8, 7] },     // นาง
    { mcp: [-33, 78, 0],  base: [-13, 24, 1], bones: [32.7, 18.1, 16.0], spread: 9,  r: [9, 7.7, 7, 6.2] }      // ก้อย
  ];
  /* หัวแม่มือกางตั้งฉากกับนิ้วทั้งสี่ (ท่า "กฎมือขวา") — metacarpal 46.2, ท่อนโคน 31.6, ท่อนปลาย 21.7 */
  var THUMB = (function () {
    var a = [15, 22, 5], d1 = 38 * DEG, d2 = 6 * DEG;
    var b = [a[0] + 46.2 * Math.cos(d1), a[1] + 46.2 * Math.sin(d1), 7];
    var c = [b[0] + 31.6 * Math.cos(d2), b[1] + 31.6 * Math.sin(d2), 7];
    var d = [c[0] + 21.7, c[1], 7];
    return { pts: [a, b, c, d], r: [13.5, 11.5, 10.5, 9] };
  })();

  FINGERS.forEach(function (f) {
    var s = f.spread * DEG;
    f.dir = [-Math.sin(s), Math.cos(s), 0];
    f.len = [0, f.bones[0], f.bones[0] + f.bones[1], f.bones[0] + f.bones[1] + f.bones[2]];
    f.pts = f.len.map(function (l) { return [f.mcp[0] + f.dir[0] * l, f.mcp[1] + f.dir[1] * l, 0]; });
  });

  /* ---------- SDF ---------- */
  // แคปซูลรัศมีไม่เท่ากันสองปลาย
  function capsule(x, y, z, a, b, ra, rb) {
    var bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
    var px = x - a[0], py = y - a[1], pz = z - a[2];
    var t = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    var dx = px - bx * t, dy = py - by * t, dz = pz - bz * t;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * t);
  }
  function smin(a, b, k) {
    var h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
  }

  function fingerSdf(f, x, y, z) {
    var d = capsule(x, y, z, f.pts[0], f.pts[1], f.r[0], f.r[1]);
    d = smin(d, capsule(x, y, z, f.pts[1], f.pts[2], f.r[1], f.r[2]), 3);
    return smin(d, capsule(x, y, z, f.pts[2], f.pts[3], f.r[2], f.r[3]), 3);
  }

  var WRIST_CUT = -24;
  function handSdf(x, y, z) {
    var i, f, palm = 1e9, fingers = 1e9;
    for (i = 0; i < 4; i++) {
      f = FINGERS[i];
      palm = smin(palm, capsule(x, y, z, f.base, f.mcp, 12, 10.5), 14);
      fingers = Math.min(fingers, fingerSdf(f, x, y, z));
    }
    // เนินฝ่ามือฝั่งนิ้วก้อย
    palm = smin(palm, capsule(x, y, z, [-17, 24, 6], [-29, 62, 4], 11, 10), 14);
    // ข้อมือ (หน้าตัดแบน: แคปซูลขนานสองเส้น)
    palm = smin(palm, capsule(x, y, z, [11, 16, 0], [12, -40, 0], 14, 15), 16);
    palm = smin(palm, capsule(x, y, z, [-11, 16, 0], [-12, -40, 0], 14, 15), 16);
    // หัวแม่มือ + เนินโคนหัวแม่มือ
    var t = THUMB, th = capsule(x, y, z, t.pts[0], t.pts[1], t.r[0], t.r[1]);
    th = smin(th, capsule(x, y, z, t.pts[1], t.pts[2], t.r[1], t.r[2]), 4);
    th = smin(th, capsule(x, y, z, t.pts[2], t.pts[3], t.r[2], t.r[3]), 4);
    var d = smin(palm, th, 20);
    d = smin(d, fingers, 7);
    return Math.max(d, WRIST_CUT - y);
  }

  /* ---------- surface nets: SDF → mesh ---------- */
  function surfaceNets(sdf, min, max, h) {
    var nx = Math.ceil((max[0] - min[0]) / h) + 1;
    var ny = Math.ceil((max[1] - min[1]) / h) + 1;
    var nz = Math.ceil((max[2] - min[2]) / h) + 1;
    var val = new Float32Array(nx * ny * nz);
    var i, j, k, n = 0;
    for (k = 0; k < nz; k++) for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
      val[n++] = sdf(min[0] + i * h, min[1] + j * h, min[2] + k * h);
    }
    var sx = 1, sy = nx, sz = nx * ny;
    var corner = [0, sx, sy, sx + sy, sz, sz + sx, sz + sy, sz + sx + sy];
    var cellVert = new Int32Array(nx * ny * nz).fill(-1);
    var pos = [], idx = [];
    for (k = 0; k < nz - 1; k++) for (j = 0; j < ny - 1; j++) for (i = 0; i < nx - 1; i++) {
      var o = i + j * sy + k * sz, mask = 0, c;
      for (c = 0; c < 8; c++) if (val[o + corner[c]] < 0) mask |= 1 << c;
      if (mask === 0 || mask === 255) continue;
      var ax = 0, ay = 0, az = 0, cnt = 0;
      for (c = 0; c < 8; c++) for (var b = 1; b < 8; b <<= 1) {
        var c2 = c | b;
        if (c2 === c || !(((mask >> c) ^ (mask >> c2)) & 1)) continue;
        var v1 = val[o + corner[c]], v2 = val[o + corner[c2]], t = v1 / (v1 - v2);
        ax += (c & 1) + (b === 1 ? t : 0);
        ay += ((c >> 1) & 1) + (b === 2 ? t : 0);
        az += ((c >> 2) & 1) + (b === 4 ? t : 0);
        cnt++;
      }
      cellVert[o] = pos.length / 3;
      pos.push(min[0] + (i + ax / cnt) * h, min[1] + (j + ay / cnt) * h, min[2] + (k + az / cnt) * h);
    }
    function quad(a, b, c, d, flip) {
      if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
    }
    for (k = 1; k < nz - 1; k++) for (j = 1; j < ny - 1; j++) for (i = 1; i < nx - 1; i++) {
      var p = i + j * sy + k * sz, inside = val[p] < 0;
      if (inside !== (val[p + sx] < 0)) quad(cellVert[p - sy - sz], cellVert[p - sz], cellVert[p], cellVert[p - sy], !inside);
      if (inside !== (val[p + sy] < 0)) quad(cellVert[p - sx - sz], cellVert[p - sx], cellVert[p], cellVert[p - sz], !inside);
      if (inside !== (val[p + sz] < 0)) quad(cellVert[p - sx - sy], cellVert[p - sy], cellVert[p], cellVert[p - sx], !inside);
    }
    return { pos: pos, idx: idx };
  }

  function smoothstep(a, b, x) {
    var t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }

  /* ---------- geometry (สร้างครั้งเดียว ใช้ร่วมทุก instance) ---------- */
  var cached = null;
  function buildGeometry() {
    if (cached) return cached;
    var net = surfaceNets(handSdf, [-64, -28, -24], [122, 196, 30], 2);
    var count = net.pos.length / 3;
    var outline = new Float32Array(count * 3), pos = new Float32Array(count * 3), nor = new Float32Array(count * 3);
    var sIdx = new Uint16Array(count * 4), sWgt = new Float32Array(count * 4);
    var e = 0.8, OUTLINE_MM = 1.7;
    for (var v = 0; v < count; v++) {
      var x = net.pos[v * 3], y = net.pos[v * 3 + 1], z = net.pos[v * 3 + 2];
      var gx = handSdf(x + e, y, z) - handSdf(x - e, y, z);
      var gy = handSdf(x, y + e, z) - handSdf(x, y - e, z);
      var gz = handSdf(x, y, z + e) - handSdf(x, y, z - e);
      var gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
      gx /= gl; gy /= gl; gz /= gl;
      nor[v * 3] = gx; nor[v * 3 + 1] = gy; nor[v * 3 + 2] = gz;
      pos[v * 3] = x * MM; pos[v * 3 + 1] = (y - CENTER_Y) * MM; pos[v * 3 + 2] = z * MM;
      outline[v * 3] = (x + gx * OUTLINE_MM) * MM;
      outline[v * 3 + 1] = (y + gy * OUTLINE_MM - CENTER_Y) * MM;
      outline[v * 3 + 2] = (z + gz * OUTLINE_MM) * MM;

      // น้ำหนัก skinning: หานิ้วที่ใกล้สุด แล้วไล่น้ำหนักตามระยะเลยข้อพับแต่ละข้อ
      var best = 0, bd = 1e9;
      for (var i = 0; i < 4; i++) {
        var fd = fingerSdf(FINGERS[i], x, y, z);
        if (fd < bd) { bd = fd; best = i; }
      }
      var f = FINGERS[best];
      var s = (x - f.mcp[0]) * f.dir[0] + (y - f.mcp[1]) * f.dir[1];
      var w1 = bd < 9 ? smoothstep(-7, 9, s) : 0;
      var w2 = smoothstep(f.len[1] - 6, f.len[1] + 6, s);
      var w3 = smoothstep(f.len[2] - 5, f.len[2] + 5, s);
      var b0 = 1 + best * 3;
      sIdx.set([0, b0, b0 + 1, b0 + 2], v * 4);
      sWgt.set([1 - w1, w1 * (1 - w2), w1 * w2 * (1 - w3), w1 * w2 * w3], v * 4);
    }
    function geo(p) {
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('skinIndex', new THREE.BufferAttribute(sIdx, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(sWgt, 4));
      g.setIndex(net.idx);
      return g;
    }
    cached = { skin: geo(pos), outline: geo(outline) };
    return cached;
  }

  // ยิงรังสีตามแกน z หาผิวมือที่ (x, y) — side +1 = ฝั่งฝ่ามือ, -1 = ฝั่งหลังมือ
  function surfaceZ(x, y, side) {
    var z = 40 * side;
    for (var i = 0; i < 60; i++) {
      var d = handSdf(x, y, z);
      if (d < 0.05) break;
      z -= d * side * 0.8;
    }
    return z;
  }

  /* materials: { skin, outline, line, nail } */
  function create(materials) {
    var geos = buildGeometry();
    var group = new THREE.Group();

    /* กระดูก: 0 = ฝ่ามือ (นิ่ง), จากนั้นนิ้วละ 3 ท่อน */
    var root = new THREE.Bone();
    var bones = [root];
    var chains = FINGERS.map(function (f) {
      var b1 = new THREE.Bone(), b2 = new THREE.Bone(), b3 = new THREE.Bone();
      b1.position.set(f.mcp[0] * MM, (f.mcp[1] - CENTER_Y) * MM, 0);
      b1.rotation.order = 'ZXY';
      b1.rotation.z = f.spread * DEG;
      b2.position.y = f.bones[0] * MM;
      b3.position.y = f.bones[1] * MM;
      root.add(b1); b1.add(b2); b2.add(b3);
      bones.push(b1, b2, b3);
      return { joints: [b1, b2, b3], spread: f.spread * DEG };
    });
    group.add(root);
    root.updateMatrixWorld(true);
    var skeleton = new THREE.Skeleton(bones);

    [[geos.outline, materials.outline], [geos.skin, materials.skin]].forEach(function (pair) {
      var mesh = new THREE.SkinnedMesh(pair[0], pair[1]);
      mesh.frustumCulled = false;
      mesh.bind(skeleton, new THREE.Matrix4());
      group.add(mesh);
    });

    /* เล็บ — บอกว่าด้านไหนคือหลังมือ (แผ่นขอบสีเข้มกว่าซ้อนอยู่ใต้เล็บ) */
    function nail(r, lenMm) {
      var g = new THREE.Group();
      [[1.18, 1.2, materials.line], [1, 1.5, materials.nail]].forEach(function (p) {
        var m = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), p[2]);
        m.scale.set(r * 0.62 * p[0] * MM, lenMm * 0.5 * p[0] * MM, p[1] * MM);
        g.add(m);
      });
      return g;
    }
    FINGERS.forEach(function (f, i) {
      var n = nail(f.r[3], 10);
      n.position.set(0, (f.bones[2] - 3) * MM, -(f.r[3] + 0.1) * MM);
      chains[i].joints[2].add(n);
    });
    var tip = THUMB.pts[3];
    var tn = nail(THUMB.r[3], 12);
    tn.position.set((tip[0] - 4) * MM, (tip[1] - CENTER_Y) * MM, (tip[2] - THUMB.r[3] - 0.3) * MM);
    tn.rotation.z = Math.PI / 2;
    group.add(tn);

    /* เส้นลายมือ 3 เส้น — บอกว่าด้านไหนคือฝ่ามือ */
    [
      [[34, 74], [24, 70], [10, 62], [-4, 50], [-14, 42]],      // เส้นสมอง
      [[-40, 66], [-28, 69], [-14, 73], [0, 78], [10, 84]],     // เส้นหัวใจ
      [[32, 70], [20, 62], [10, 48], [5, 34], [5, 22]]          // เส้นชีวิต (รอบเนินหัวแม่มือ)
    ].forEach(function (line) {
      var curve2 = new THREE.CatmullRomCurve3(line.map(function (p) { return new THREE.Vector3(p[0], p[1], 0); }));
      var pts = curve2.getPoints(24).map(function (p) {
        return new THREE.Vector3(p.x * MM, (p.y - CENTER_Y) * MM, (surfaceZ(p.x, p.y, 1) + 0.1) * MM);
      });
      group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.75 * MM, 6), materials.line));
    });

    /* deg = [โคน, กลาง, ปลาย] มุมงอของข้อนิ้ว (องศา) — นิ้วหุบเข้าหากันเองเมื่อกำ */
    function setPose(deg) {
      var close = 1 - Math.min(1, deg[0] / 70) * 0.9;
      chains.forEach(function (c) {
        c.joints[0].rotation.z = c.spread * close;
        for (var j = 0; j < 3; j++) c.joints[j].rotation.x = deg[j] * DEG;
      });
    }

    function at(x, y, z) { return new THREE.Vector3(x * MM, (y - CENTER_Y) * MM, z * MM); }
    return {
      group: group,
      setPose: setPose,
      MM: MM,
      anchors: {
        knuckle: at(FINGERS[1].mcp[0], FINGERS[1].mcp[1], 0),
        palm: at(0, CENTER_Y - 6, surfaceZ(0, CENTER_Y - 6, 1)),
        thumbTip: at(tip[0] + THUMB.r[3], tip[1], tip[2]),
        pinkySide: at(-45, tip[1], tip[2])
      },
      at: at
    };
  }

  window.SimPatterns = window.SimPatterns || {};
  window.SimPatterns.hand3d = { create: create };
})();
