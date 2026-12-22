// Folding animation for the JAS hoodies.
// Every frame bends the garment's vertices: lie face-down -> sleeves in -> bottom up -> flip logo-up.
// createFoldRig(model, fit).update(t) poses it at t = 0 (standing) .. 1 (folded).
import * as THREE from 'three';

// Metres, in viewer space (hem/cuffs at y = 0, centred on x and z, front = +z).
const SPEC = {
  female: { side: 0.148, hems: [0.262, 0.435], flat: 0.05, relief: 0.5, tessellate: 0 },
  male:   { side: 0.168, hems: [0.185, 0.375], flat: 0.035, relief: 0.18, tessellate: 2, prep: true },
};
const GAP = 0.0015; // air between stacked layers

// Timeline (fractions of the whole animation).
const T = {
  zip: [0, 0.12], arms: [0.03, 0.2], turn: [0, 0.2], lie: [0.05, 0.25], flatten: [0.07, 0.27],
  folds: [[0.28, 0.43], [0.36, 0.51], [0.51, 0.65], [0.64, 0.79]],
  flip: [0.8, 0.96],
};

const clamp01 = x => Math.min(1, Math.max(0, x));
const smooth = x => { x = clamp01(x); return x * x * x * (x * (x * 6 - 15) + 10); };
export const phase = (t, [a, b]) => smooth((t - a) / (b - a));
const step = (a, b, x) => { x = clamp01((x - a) / (b - a)); return x * x * (3 - 2 * x); };

// The GLBs store their attributes interleaved; copy one out into a tight array.
function plain(attr) {
  const n = attr.itemSize, out = new Float32Array(attr.count * n);
  for (let i = 0; i < attr.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = attr.getComponent(i, k);
  return out;
}

// Split every triangle into four; shared edges get identical midpoints, so no cracks.
function tessellate(d) {
  const p = [...d.pos], n = [...d.nor], u = [...d.uv], idx = [], mids = new Map();
  const mid = (a, b) => {
    const key = a < b ? a * 1e7 + b : b * 1e7 + a;
    let m = mids.get(key);
    if (m === undefined) {
      m = p.length / 3; mids.set(key, m);
      for (let k = 0; k < 3; k++) { p.push((p[a * 3 + k] + p[b * 3 + k]) / 2); n.push((n[a * 3 + k] + n[b * 3 + k]) / 2); }
      for (let k = 0; k < 2; k++) u.push((u[a * 2 + k] + u[b * 2 + k]) / 2);
    }
    return m;
  };
  for (let i = 0; i < d.idx.length; i += 3) {
    const a = d.idx[i], b = d.idx[i + 1], c = d.idx[i + 2], ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
    idx.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  return { pos: p, nor: n, uv: u, idx };
}

// Bend everything past `line` along direction dir*axis, backwards (towards -z), by p * 180 degrees.
function bend(P, N, count, fold, p) {
  if (p < 1e-4) return;
  const { axis, dir, line, c, z0 } = fold;
  const theta = p * Math.PI;
  const band = Math.PI * (z0 - c) + 0.13 * Math.sin(theta); // loose curl mid-fold, tight crease at the end
  const R = band / theta, cz = z0 - R, sT = Math.sin(theta), cT = Math.cos(theta);
  for (let i = 0; i < count; i++) {
    const a = i * 3 + axis, z = i * 3 + 2;
    const d = P[a] * dir - line;
    if (d <= 0) continue;
    const r = P[z] - cz;
    let s, co, along = 0;
    if (d < band) { s = Math.sin(d / R); co = Math.cos(d / R); } else { s = sT; co = cT; along = d - band; }
    P[a] = dir * (line + r * s + along * co);
    P[z] = cz + r * co - along * s;
    const na = N[a] * dir, nz = N[z];
    N[a] = dir * (na * co + nz * s);
    N[z] = -na * s + nz * co;
  }
}

export function createFoldRig(model, fit) {
  const spec = SPEC[fit];
  model.updateWorldMatrix(true, true);
  const inv = model.matrixWorld.clone().invert();
  const group = new THREE.Group(), parts = [];
  let total = 0;

  model.traverse(o => {
    if (!o.isMesh) return;
    const g = o.geometry.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld));
    let d = { pos: plain(g.attributes.position), nor: plain(g.attributes.normal), uv: plain(g.attributes.uv), idx: g.index.array };
    for (let k = 0; k < spec.tessellate; k++) d = tessellate(d);
    parts.push({ ...d, start: total, count: d.pos.length / 3, logo: o.material.name === 'JAS_Logo' });
    total += d.pos.length / 3;
  });

  const P0 = new Float32Array(total * 3), N0 = new Float32Array(total * 3), UV = new Float32Array(total * 2);
  const P = new Float32Array(total * 3), N = new Float32Array(total * 3);
  for (const part of parts) {
    P0.set(part.pos, part.start * 3); N0.set(part.nor, part.start * 3); UV.set(part.uv, part.start * 2);
    const g = new THREE.BufferGeometry();
    const slice = (arr, n) => arr.subarray(part.start * n, (part.start + part.count) * n);
    g.setAttribute('position', new THREE.BufferAttribute(slice(P, 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(slice(N, 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(slice(UV, 2), 2));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(part.idx), 1));
    part.mesh = new THREE.Mesh(g);
    part.mesh.castShadow = !part.logo; part.mesh.receiveShadow = true;
    part.mesh.frustumCulled = false;
    group.add(part.mesh);
  }

  // Men's model only: how far each vertex moves to close the zip, and how much it follows the arm.
  // Also how much its narrow waist widens when the tube of fabric is pressed flat.
  let zipShift = null, armW = null, widen = null, facing = null; // facing: side fabric below the armholes turns to front/back when pressed
  const HALF_WIDTH = [[0, 0.19], [0.1, 0.19], [0.18, 0.179], [0.23, 0.166], [0.28, 0.155], [0.34, 0.156], [0.41, 0.177], [0.46, 0.186], [0.52, 0.195]];
  const halfWidth = y => {
    for (let k = 1; k < HALF_WIDTH.length; k++) if (y < HALF_WIDTH[k][0]) {
      const [y0, w0] = HALF_WIDTH[k - 1], [y1, w1] = HALF_WIDTH[k];
      return w0 + (w1 - w0) * clamp01((y - y0) / (y1 - y0));
    }
    return 0.195;
  };
  const SHOULDER = [0.19, 0.56], ARM_ANGLE = 0.68;
  if (spec.prep) {
    zipShift = new Float32Array(total); armW = new Float32Array(total); widen = new Float32Array(total); facing = new Float32Array(total);
    const logo = parts.find(p => p.logo), isLogo = i => logo && i >= logo.start && i < logo.start + logo.count;
    const sleeve = i => !isLogo(i) && (Math.abs(P0[i * 3]) > 0.3 // past the torso: includes the inner cuff faces
      || (UV[i * 2 + 1] > 0.56 && (UV[i * 2] < 0.303 || UV[i * 2] > 0.697) && Math.abs(P0[i * 3]) > 0.12));
    const key = i => `${Math.round(P0[i * 3] * 2e4)},${Math.round(P0[i * 3 + 1] * 2e4)},${Math.round(P0[i * 3 + 2] * 2e4)}`;
    const bodyKeys = new Set(), seam = [];
    for (let i = 0; i < total; i++) if (!sleeve(i)) bodyKeys.add(key(i));
    for (let i = 0; i < total; i++) if (sleeve(i) && bodyKeys.has(key(i))) seam.push(i);
    for (let i = 0; i < total; i++) {
      const x = P0[i * 3], y = P0[i * 3 + 1], z = P0[i * 3 + 2];
      if (sleeve(i)) {
        let best = Infinity;
        for (const s of seam) best = Math.min(best, (x - P0[s * 3]) ** 2 + (y - P0[s * 3 + 1]) ** 2 + (z - P0[s * 3 + 2]) ** 2);
        armW[i] = step(0, 0.11, Math.sqrt(best));
      }
      // Sleeves share this near the armhole so the seam stays closed.
      const halfGap = 0.0385 + 0.0165 * clamp01((0.64 - y) / 0.62);
      zipShift[i] = -Math.sign(x) * halfGap * (1 - step(0.183, 0.22, Math.abs(x))) * step(0, 0.085, z) * (1 - armW[i]);
      if (!sleeve(i)) facing[i] = (1 - step(0.34, 0.42, y)) * z / (Math.abs(z) + 0.012);
      const hw = halfWidth(y);
      widen[i] = Math.sign(x) * Math.min(Math.abs(x), hw) * Math.max(0, 0.19 / hw - 1) * (1 - armW[i]);
    }
  }

  const zc = 0;
  const folds = [
    { axis: 0, dir: 1, line: spec.side }, { axis: 0, dir: -1, line: spec.side },
    ...spec.hems.map(y => ({ axis: 1, dir: -1, line: -y })),
  ];

  // Write the pose into P/N: prep, flatten, then the first `n` folds.
  function pose(zip, arms, flatten, amounts) {
    P.set(P0); N.set(N0);
    if (spec.prep) for (let i = 0; i < total; i++) {
      const k = i * 3;
      P[k] += zipShift[i] * zip + widen[i] * flatten;
      if (armW[i] > 0 && arms > 0) {
        const sgn = Math.sign(P0[k]), a = -ARM_ANGLE * armW[i] * arms, c = Math.cos(a), s = Math.sin(a);
        const x = P[k] * sgn - SHOULDER[0], y = P[k + 1] - SHOULDER[1], nx = N[k] * sgn, ny = N[k + 1];
        P[k] = sgn * (SHOULDER[0] + x * c - y * s); P[k + 1] = SHOULDER[1] + x * s + y * c;
        N[k] = sgn * (nx * c - ny * s); N[k + 1] = nx * s + ny * c;
      }
    }
    if (flatten > 0) {
      const sz = 1 + (spec.flat - 1) * flatten, sn = 1 + (spec.relief - 1) * flatten; // keep some relief in the shading
      for (let i = 0; i < total * 3; i += 3) { P[i + 2] = zc + (P[i + 2] - zc) * sz; N[i] *= sn; N[i + 1] *= sn; }
      if (facing) for (let i = 0; i < total; i++) N[i * 3 + 2] += facing[i] * flatten;
    }
    amounts.forEach((p, k) => bend(P, N, total, folds[k], p));
  }

  // Work out each crease's depth from the layers that are already there, so nothing passes through.
  const done = [];
  for (const f of folds) {
    pose(1, 1, 1, done);
    const other = 1 - f.axis, CELL = 0.012, grid = new Map();
    const cell = (a, b) => Math.round(a / CELL) * 4096 + Math.round(b / CELL);
    let hMin = Infinity, hMax = -Infinity;
    for (let i = 0; i < total; i++) {
      const d = P[i * 3 + f.axis] * f.dir - f.line, z = P[i * 3 + 2];
      if (d > -0.01 && d < 0.05) { hMin = Math.min(hMin, z); hMax = Math.max(hMax, z); }
      if (d > 0) continue;
      const a = d, b = P[i * 3 + other];
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
        const c = cell(a + u * CELL, b + v * CELL), g = grid.get(c);
        if (g === undefined || z < g) grid.set(c, z);
      }
    }
    let c = hMin;
    for (let i = 0; i < total; i++) {
      const d = P[i * 3 + f.axis] * f.dir - f.line; if (d <= 0) continue;
      const g = grid.get(cell(-d, P[i * 3 + other]));
      if (g !== undefined) c = Math.min(c, (g + P[i * 3 + 2]) / 2);
    }
    f.c = c - GAP; f.z0 = (hMin + hMax) / 2;
    done.push(1);
  }
  pose(1, 1, 1, done);
  const end = new THREE.Box3().setFromArray(P), startY = new THREE.Box3().setFromArray(P0).getCenter(new THREE.Vector3()).y;
  const endC = end.getCenter(new THREE.Vector3());

  const rot = new THREE.Matrix4(), rx = new THREE.Matrix4(), pivot = new THREE.Vector3();
  function update(t) {
    pose(phase(t, T.zip), phase(t, T.arms), phase(t, T.flatten), T.folds.map(r => phase(t, r)));
    for (const { mesh } of parts) { mesh.geometry.attributes.position.needsUpdate = true; mesh.geometry.attributes.normal.needsUpdate = true; }

    // Turn away, lie down head-first away from the camera, and at the end roll over so the logo faces up.
    const flip = phase(t, T.flip), turn = phase(t, T.turn) + flip, lie = phase(t, T.lie);
    rot.makeRotationY(Math.PI * turn).premultiply(rx.makeRotationX(-Math.PI / 2 * lie));
    group.quaternion.setFromRotationMatrix(rot);
    const k = phase(t, [T.folds[2][0], T.folds[3][1]]);
    pivot.set(0, startY + (endC.y - startY) * k, endC.z * k).applyQuaternion(group.quaternion);
    const e = rot.elements; let low = Infinity;
    for (let i = 0; i < total * 3; i += 3) { const y = e[1] * P[i] + e[5] * P[i + 1] + e[9] * P[i + 2]; if (y < low) low = y; }
    group.position.set(-pivot.x, -low + 0.002 * lie + 0.07 * Math.sin(Math.PI * flip), -pivot.z);
  }

  function setMaterials(m) {
    const mats = []; m.traverse(o => { if (o.isMesh) mats.push(o.material); });
    parts.forEach((p, i) => { p.mesh.material = mats[i]; });
  }
  setMaterials(model);
  update(0);
  return { group, update, setMaterials, foldedSize: end.getSize(new THREE.Vector3()) };
}
