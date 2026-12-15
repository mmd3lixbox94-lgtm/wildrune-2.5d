// Furniture and room props for the 2.5D view: shelves, tables, beds, hearths, pools, rugs, lanterns, banners and torches. Each returns a mesh standing on the floor at the origin.
Object.assign(PROPS, {
  // Bookcase 1 wide, 0.42 deep with its back at z -0.5, 1.85 tall: side boards, a moulded top, four shelves and rows of books, some leaning, with gaps holding a pot, jar or scroll.
  shelf(seed, warm, goods) {
    const m = mesh(), rnd = seeded(seed), W = warm ? { color: '#b0764a', mat: MAT.WOOD } : { color: '#c9d3da', mat: MAT.PLASTER };
    const cols = ['#d86058', '#5888c8', '#e8c858', '#60a868', '#e8e4d8', '#9870b8'];
    const comps = [[0.06, 0.362], [0.392, 0.694], [0.724, 1.026], [1.056, 1.358], [1.388, 1.72]];
    for (const x of [-0.47, 0.47]) m.box(x, 0, -0.29, 0.06, 1.8, 0.42, W);
    m.box(0, 0.02, -0.29, 0.9, 0.04, 0.4, W);
    m.box(0, 1.72, -0.29, 0.9, 0.06, 0.4, W);
    m.box(0, 1.78, -0.29, 0.98, 0.07, 0.4, W);
    for (let k = 0; k < 4; k++) m.box(0, comps[k][1], -0.29, 0.9, 0.03, 0.4, W);
    m.box(0, 0.04, -0.485, 0.9, 1.7, 0.02, W);
    comps.forEach(([b, t], row) => {
      let x = -0.41;
      if (goods) { // a shop: potions, jars, boxes and round stones instead of books
        for (x = -0.35; x < 0.4; x += 0.135 + rnd() * 0.05) {
          const g = rnd(), c = cols[Math.floor(rnd() * cols.length)], s = 1.5 + rnd() * 0.5, z = -0.2 - rnd() * 0.06;
          if (g < 0.35) { m.lathe(x, b, z, [[0, 0], [0.035 * s, 0], [0.04 * s, 0.05 * s], [0.014 * s, 0.085 * s], [0.014 * s, 0.115 * s], [0, 0.115 * s]], { sides: 10, color: c, mat: MAT.PLAIN }); m.cyl(x, b + 0.112 * s, z, 0.015 * s, 0.015 * s, 0.02 * s, { sides: 6, color: '#8a5a38', mat: MAT.PLAIN }); }
          else if (g < 0.6) { m.cyl(x, b, z, 0.034 * s, 0.037 * s, 0.085 * s, { sides: 10, color: '#d9b98c', mat: MAT.PLAIN }); m.cyl(x, b + 0.08 * s, z, 0.043 * s, 0.034 * s, 0.022 * s, { sides: 10, color: c, mat: MAT.CLOTH }); }
          else if (g < 0.82) { m.box(x, b, z, 0.068 * s, 0.075 * s, 0.1 * s, { color: '#a9794c', mat: MAT.WOOD }); m.box(x, b, z, 0.018 * s, 0.077 * s, 0.103 * s, { color: c, mat: MAT.CLOTH }); }
          else m.blob(x, b + 0.036 * s, z, 0.036 * s, 0.036 * s, 0.036 * s, { color: c, mat: MAT.PLAIN, detail: 2 });
        }
        return;
      }
      while (x < 0.4) {
        if (rnd() < 0.1) { // a gap with a pot, jar or scroll
          const g = rnd(), gx = x + 0.04;
          if (g < 0.34) m.lathe(gx, b, -0.3, [[0, 0], [0.04, 0], [0.05, 0.06], [0.045, 0.09], [0, 0.09]], { sides: 8, color: '#b8643c', mat: MAT.PLAIN });
          else if (g < 0.67) m.lathe(gx, b, -0.3, [[0, 0], [0.04, 0], [0.045, 0.06], [0.03, 0.1], [0.035, 0.11], [0, 0.11]], { sides: 8, color: '#9cc0d0', mat: MAT.GLASS });
          else m.cyl(gx, b, -0.3, 0.02, 0.02, 0.1, { sides: 8, color: '#e8d8a8', mat: MAT.PAPER });
          x += 0.1;
          continue;
        }
        const w = 0.035 + rnd() * 0.035, h = (t - b) * (0.72 + rnd() * 0.2), d = 0.26 + rnd() * 0.03;
        const c = cols[Math.floor(rnd() * cols.length)], lean = row > 0 && rnd() < 0.06;
        m.box(x + w / 2, b, -0.3, w, h, d, { color: c, mat: MAT.CLOTH, rotZ: lean ? 0.2 : 0 });
        if (!lean) m.box(x + w / 2, b + h * 0.7, -0.3 + d / 2 + 0.0075, w * 0.7, 0.02, 0.012, { color: '#f0e8d0', mat: MAT.CLOTH });
        x += w + 0.006;
      }
    });
    return m;
  },

  // Table covering w x d tiles less a 0.04 margin, 0.72 tall: plank top with a slight overhang, apron, four turned legs. seed % 4 decides what sits on top: 1 papers, open book and ink pot; 2 potted plant; 3 bread and a mug (warm) or glass flasks (cool); 0 nothing.
  table(w, d, warm, seed) {
    const m = mesh(), rnd = seeded(seed), hx = w / 2 - 0.02, hz = d / 2 - 0.02, k = seed % 4, top = 0.72;
    const L = warm ? { color: '#7a5030', mat: MAT.WOOD } : { color: '#8f9aa6', mat: MAT.METAL };
    const shades = warm ? ['#9c6a40', '#a87548', '#b3804f'] : ['#e6edf2'], mat = warm ? MAT.WOOD : MAT.PLASTER;
    const n = Math.max(2, Math.round(2 * hz / 0.16)), pw = 2 * hz / n;
    for (let i = 0; i < n; i++) { // planks run along x, with a small seam between them
      const y = 0.65 + rnd() * 0.003;
      m.box(0, y, -hz + pw * (i + 0.5), 2 * hx, top - y, pw - 0.008, { color: shades[Math.floor(rnd() * shades.length)], mat });
    }
    for (const s of [-1, 1]) {
      m.box(0, 0.58, s * (hz - 0.07), 2 * (hx - 0.06), 0.07, 0.03, L);
      m.box(s * (hx - 0.07), 0.58, 0, 0.03, 0.07, 2 * (hz - 0.06), L);
    }
    const leg = [[0, 0], [0.04, 0], [0.04, 0.03], [0.025, 0.06], [0.02, 0.1], [0.035, 0.3], [0.02, 0.5], [0.03, 0.58], [0.03, 0.66], [0, 0.66]];
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.lathe(x * (hx - 0.1), 0, z * (hz - 0.1), leg, { sides: 8, ...L });
    if (k === 1) {
      for (let i = 0; i < 3; i++) m.box(-0.2 * hx + rnd() * 0.02, top + i * 0.006, 0.3 * hz, 0.3, 0.004, 0.4, { color: '#efe6d0', mat: MAT.PAPER, rotY: (rnd() - 0.5) * 0.5 });
      const bx = 0.4 * hx, bz = -0.25 * hz;
      m.box(bx, top, bz, 0.36, 0.02, 0.3, { color: '#6c3a2a', mat: MAT.CLOTH });
      m.box(bx - 0.09, top + 0.018, bz, 0.17, 0.008, 0.27, { color: '#f4eee0', mat: MAT.PAPER, rotZ: 0.06 });
      m.box(bx + 0.09, top + 0.018, bz, 0.17, 0.008, 0.27, { color: '#f4eee0', mat: MAT.PAPER, rotZ: -0.06 });
      m.lathe(-0.4 * hx, top, -0.35 * hz, [[0, 0], [0.05, 0], [0.055, 0.04], [0.05, 0.07], [0.03, 0.08], [0, 0.08]], { sides: 10, color: '#2a2e44', mat: MAT.PLAIN });
    } else if (k === 2) {
      const px = 0.3 * hx, pz = 0.2 * hz;
      m.add(PROPS.pot(), px, top, pz, 0.5);
      for (let i = 0; i < 4; i++) {
        const a = i * 1.6 + rnd(), r = 0.04 + rnd() * 0.03;
        m.blob(px + Math.cos(a) * r, top + 0.2 + rnd() * 0.08, pz + Math.sin(a) * r, 0.065, 0.05, 0.06, { color: '#4f9a4a', mat: MAT.LEAF, detail: 2, rough: 0.15, seed: i + 1 });
      }
    } else if (k === 3 && warm) {
      m.lathe(-0.3 * hx, top, 0.2 * hz, [[0, 0], [0.11, 0], [0.13, 0.015], [0.1, 0.025], [0, 0.025]], { sides: 12, color: '#f2eee6', mat: MAT.PLAIN });
      m.blob(-0.3 * hx, top + 0.045, 0.2 * hz, 0.075, 0.035, 0.05, { color: '#c98a4a', mat: MAT.PLAIN, detail: 2, seed: 2 });
      const mx = 0.3 * hx, mz = -0.1 * hz;
      m.cyl(mx, top, mz, 0.04, 0.04, 0.09, { sides: 10, color: '#d8c8a8', mat: MAT.PLAIN });
      m.cyl(mx, top + 0.08, mz, 0.035, 0.035, 0.012, { sides: 10, color: '#5a3a22', mat: MAT.PLAIN });
      m.rod([mx + 0.04, top + 0.075, mz], [mx + 0.08, top + 0.06, mz], 0.008, 0.008, { sides: 6, color: '#d8c8a8', mat: MAT.PLAIN });
      m.rod([mx + 0.08, top + 0.06, mz], [mx + 0.04, top + 0.02, mz], 0.008, 0.008, { sides: 6, color: '#d8c8a8', mat: MAT.PLAIN });
    } else if (k === 3) {
      for (const [x, z] of [[-0.3 * hx, 0.2 * hz], [0.05 * hx, 0.2 * hz], [0.35 * hx, -0.1 * hz]]) {
        m.lathe(x, top, z, [[0, 0], [0.05, 0], [0.055, 0.05], [0.04, 0.09], [0.02, 0.11], [0, 0.11]], { sides: 10, color: '#63c6e0', mat: MAT.GLOW });
        m.cyl(x, top + 0.11, z, 0.02, 0.02, 0.05, { sides: 8, color: '#dfeef5', mat: MAT.GLASS });
        m.cyl(x, top + 0.16, z, 0.024, 0.024, 0.02, { sides: 8, color: '#b08a5c', mat: MAT.WOOD });
      }
    }
    return m;
  },

  // Kitchen counter w tiles wide, 0.62 deep with its back at z -0.5, 0.85 tall: wooden doors with knobs, a light stone top, a cooking pot with lid on the left and a bowl of fruit on the right.
  counter(w) {
    const m = mesh(), W = w - 0.02, n = 2 * Math.round(w), dw = W / n, D = { color: '#b07848', mat: MAT.WOOD };
    m.box(0, 0, -0.21, W - 0.04, 0.08, 0.46, { color: '#5a4030', mat: MAT.WOOD }); // recessed toe kick
    m.box(0, 0.08, -0.2, W, 0.7, 0.6, { color: '#8a5a38', mat: MAT.WOOD });
    m.box(0, 0.78, -0.175, w, 0.07, 0.63, { color: '#e8e0d0', mat: MAT.PLASTER });
    for (let i = 0; i < n; i++) {
      const x = -W / 2 + dw * (i + 0.5), s = i % 2 ? -1 : 1;
      m.box(x, 0.1, 0.11, dw - 0.012, 0.66, 0.02, D);
      m.box(x, 0.2, 0.13, dw - 0.09, 0.46, 0.01, { color: '#a06c3e', mat: MAT.WOOD });
      m.blob(x + s * (dw / 2 - 0.045), 0.66, 0.13, 0.018, 0.018, 0.018, { color: '#c08a5c', mat: MAT.WOOD, detail: 1 });
    }
    const px = Math.min(-w / 2 + 0.5, -0.2), bx = Math.max(w / 2 - 0.5, 0.2);
    m.lathe(px, 0.85, -0.2, [[0, 0], [0.13, 0], [0.15, 0.08], [0.16, 0.16], [0.15, 0.18], [0, 0.18]], { sides: 12, color: '#6a6e78', mat: MAT.METAL });
    m.cyl(px, 1.03, -0.2, 0.165, 0.165, 0.03, { sides: 12, color: '#6a6e78', mat: MAT.METAL });
    m.blob(px, 1.09, -0.2, 0.03, 0.03, 0.03, { color: '#3a3f4c', mat: MAT.METAL, detail: 1 });
    m.rod([px - 0.15, 0.97, -0.2], [px - 0.22, 0.97, -0.2], 0.012, 0.012, { sides: 6, color: '#6a6e78', mat: MAT.METAL });
    m.rod([px + 0.15, 0.97, -0.2], [px + 0.22, 0.97, -0.2], 0.012, 0.012, { sides: 6, color: '#6a6e78', mat: MAT.METAL });
    m.lathe(bx, 0.85, -0.12, [[0, 0], [0.1, 0], [0.16, 0.05], [0.17, 0.1], [0.15, 0.11], [0, 0.11]], { sides: 12, color: '#9c6a40', mat: MAT.WOOD });
    ['#d85a3a', '#e0b040', '#7ab050'].forEach((c, i) => {
      const a = i * 2.1;
      m.blob(bx + Math.cos(a) * 0.06, 0.98, -0.12 + Math.sin(a) * 0.06, 0.05, 0.05, 0.05, { color: c, mat: MAT.PLAIN, detail: 1, seed: i + 1 });
    });
    return m;
  },

  // Bed 0.92 wide from z -0.5 (headboard 0.95 tall with capped posts) to z 0.72 (footboard 0.5 tall): wooden frame, mattress, a plump pillow and a blanket in `color` with a folded white edge and sagging sides.
  bed(color) {
    const m = mesh(), F = { color: '#8a5a38', mat: MAT.WOOD }, S = { color: '#f4f0e8', mat: MAT.CLOTH }, B = { color, mat: MAT.CLOTH };
    m.box(0, 0.2, -0.47, 0.86, 0.6, 0.06, F);
    m.box(0, 0.8, -0.465, 0.92, 0.1, 0.06, F);
    for (const x of [-0.41, 0.41]) {
      m.cyl(x, 0, -0.465, 0.035, 0.035, 0.92, { sides: 8, ...F });
      m.blob(x, 0.92, -0.465, 0.04, 0.03, 0.03, { ...F, detail: 1 });
    }
    m.box(0, 0.1, 0.115, 0.86, 0.04, 1.11, F);
    for (const x of [-0.44, 0.44]) m.box(x, 0.08, 0.115, 0.04, 0.22, 1.11, F);
    for (const x of [-0.4, 0.4]) for (const z of [-0.36, 0.6]) m.cyl(x, 0, z, 0.03, 0.03, 0.12, { sides: 6, ...F });
    m.box(0, 0.1, 0.69, 0.86, 0.32, 0.04, F);
    m.box(0, 0.42, 0.69, 0.92, 0.08, 0.06, F);
    for (const x of [-0.41, 0.41]) {
      m.cyl(x, 0, 0.685, 0.035, 0.035, 0.47, { sides: 8, ...F });
      m.blob(x, 0.47, 0.685, 0.04, 0.03, 0.03, { ...F, detail: 1 });
    }
    m.box(0, 0.14, 0.125, 0.82, 0.32, 1.07, S);
    m.blob(0, 0.5, -0.27, 0.2, 0.07, 0.14, { color: '#f7f3ea', mat: MAT.CLOTH, detail: 2, seed: 3 });
    m.box(0, 0.44, 0.305, 0.92, 0.07, 0.71, B);
    for (const s of [-1, 1]) m.box(s * 0.455, 0.2, 0.305, 0.02, 0.25, 0.71, B);
    m.box(0, 0.5, -0.01, 0.9, 0.02, 0.07, S);
    return m;
  },

  // Terracotta plant pot 0.36 high, radius about 0.2, with a rim and dark soil inside. No plant.
  pot() {
    const m = mesh();
    m.lathe(0, 0, 0, [[0, 0], [0.14, 0], [0.16, 0.08], [0.19, 0.26], [0.21, 0.33], [0.22, 0.34], [0.22, 0.36], [0.195, 0.36], [0.19, 0.32], [0, 0.32]], { sides: 12, color: '#b8643c', mat: MAT.PLAIN });
    m.cyl(0, 0.2, 0, 0.188, 0.188, 0.125, { sides: 12, color: '#3a2a1e', mat: MAT.PLAIN });
    return m;
  },

  // Fireplace 1 wide with its back at z -0.5, 0.5 deep, 1.5 tall mantel with a vase and a clock, brick breast up to y 2.6, a dark opening with crossed logs and six flames, and a stone hearth in front.
  fireplace() {
    const m = mesh(), BR = { color: '#94584a', mat: MAT.BRICK };
    m.box(0, 0, -0.25, 1, 1.42, 0.5, BR);
    m.box(0, 1.42, -0.25, 0.8, 1.18, 0.5, BR);
    m.box(0, 1.42, 0.045, 1, 0.08, 0.11, { color: '#8a5a38', mat: MAT.WOOD });
    m.lathe(-0.3, 1.5, 0.07, [[0, 0], [0.04, 0], [0.06, 0.08], [0.03, 0.16], [0.045, 0.2], [0.03, 0.22], [0, 0.22]], { sides: 10, color: '#b86a4a', mat: MAT.PLAIN });
    m.box(0.3, 1.5, 0.06, 0.14, 0.18, 0.06, { color: '#d8c8a0', mat: MAT.WOOD });
    m.card(0.3, 1.52, 0.095, 0.11, 0.12, { color: '#f8f4e8', mat: MAT.PLASTER });
    m.rod([0.3, 1.58, 0.1], [0.3, 1.62, 0.1], 0.004, 0.004, { sides: 4, color: '#2a2a2a', mat: MAT.PLAIN });
    m.box(0, 0.06, 0.011, 0.56, 0.62, 0.012, { color: '#1a1012', mat: MAT.PLAIN });
    m.box(0, 0, 0.1, 0.8, 0.05, 0.26, { color: '#b5adbb', mat: MAT.ROCK });
    m.rod([-0.2, 0.09, 0.1], [0.2, 0.09, 0.14], 0.03, 0.03, { sides: 6, color: '#5a3c28', mat: MAT.BARK });
    m.rod([0.2, 0.09, 0.1], [-0.2, 0.09, 0.14], 0.03, 0.03, { sides: 6, color: '#5a3c28', mat: MAT.BARK });
    m.card(0, 0.07, 0.15, 0.5, 0.5, { color: '#ff8a2a', mat: MAT.FIRE });
    return m;
  },

  // Round healing pool, radius about 0.47: a stone rim of 12 separate blocks 0.3 tall around a disc of water at y 0.22, with a glowing crystal in the middle reaching y 0.55.
  pool() {
    const m = mesh(), rnd = seeded(11), R = 0.39;
    m.cyl(0, 0.2, 0, 0.36, 0.36, 0.02, { sides: 12, color: '#3fa8c8', mat: MAT.WATER });
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6, h = 0.26 + rnd() * 0.04;
      m.box(R * Math.cos(a), 0, R * Math.sin(a), 0.15, h, 0.18, { color: '#b5adbb', mat: MAT.ROCK, rotY: -a, taper: 0.96 });
    }
    m.blob(0, 0.36, 0, 0.07, 0.19, 0.07, { color: '#6fe0f0', mat: MAT.GLOW, detail: 2, rough: 0.05, seed: 5 });
    return m;
  },

  // Flat rug w x d tiles less a 0.1 margin, 0.025 thick: main colour, a border band with a thin gold line inside it, a diamond in the middle and short fringe at both ends. Overlays stack 0.006 apart in y.
  rug(w, d) {
    const m = mesh(), hx = w / 2 - 0.05, hz = d / 2 - 0.05, ex = hx - 0.06, ez = hz - 0.06;
    const frame = (fx, fz, t, y, color) => { // four bars, outer half sizes fx and fz, width t
      m.box(0, y, fz - t / 2, 2 * fx, 0.004, t, { color, mat: MAT.CLOTH });
      m.box(0, y, -(fz - t / 2), 2 * fx, 0.004, t, { color, mat: MAT.CLOTH });
      m.box(fx - t / 2, y, 0, t, 0.004, 2 * (fz - t), { color, mat: MAT.CLOTH });
      m.box(-(fx - t / 2), y, 0, t, 0.004, 2 * (fz - t), { color, mat: MAT.CLOTH });
    };
    m.box(0, 0, 0, 2 * hx, 0.025, 2 * hz, { color: '#a83f50', mat: MAT.CLOTH });
    frame(ex, ez, 0.14, 0.031, '#6c2c3c');
    frame(ex - 0.0625, ez - 0.0625, 0.015, 0.037, '#e8c070');
    m.box(0, 0.043, 0, 0.7 * Math.min(ex, ez), 0.004, 0.7 * Math.min(ex, ez), { color: '#e8c070', mat: MAT.CLOTH, rotY: Math.PI / 4 });
    const n = Math.max(4, Math.round(2 * hz / 0.035)), pitch = 2 * hz / n;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      m.box(s * (hx + 0.02), 0, -hz + pitch * (i + 0.5), 0.05, 0.012, pitch * 0.6, { color: '#e8c070', mat: MAT.CLOTH });
    }
    return m;
  },

  // Door mat 0.9 x 0.62, 0.03 thick: a dark edge, a light inner border and a middle panel, with the overlays stacked 0.006 apart in y.
  mat() {
    const m = mesh(), ex = 0.4, ez = 0.26;
    const frame = (fx, fz, t, y, color) => { // four bars, outer half sizes fx and fz, width t
      m.box(0, y, fz - t / 2, 2 * fx, 0.004, t, { color, mat: MAT.CLOTH });
      m.box(0, y, -(fz - t / 2), 2 * fx, 0.004, t, { color, mat: MAT.CLOTH });
      m.box(fx - t / 2, y, 0, t, 0.004, 2 * (fz - t), { color, mat: MAT.CLOTH });
      m.box(-(fx - t / 2), y, 0, t, 0.004, 2 * (fz - t), { color, mat: MAT.CLOTH });
    };
    m.box(0, 0, 0, 0.9, 0.03, 0.62, { color: '#b84450', mat: MAT.CLOTH });
    m.box(0, 0.036, 0, 0.7, 0.004, 0.42, { color: '#d86868', mat: MAT.CLOTH });
    frame(ex, ez, 0.03, 0.042, '#f0b078');
    return m;
  },

  // Wall lantern on a wall plane at z 0, middle at y 0 (the caller raises it), reaching z 0.2: iron bracket and back plate, a small cage with a warm core.
  sconce() {
    const m = mesh(), M = { color: '#3a3430', mat: MAT.METAL };
    m.box(0, -0.1, 0, 0.06, 0.2, 0.01, M);
    m.rod([0, 0.1, 0.005], [0, 0.1, 0.14], 0.01, 0.01, { sides: 6, ...M });
    m.cyl(0, -0.12, 0.14, 0.05, 0.05, 0.02, { sides: 8, ...M });
    for (const [x, z] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) m.rod([x * 0.035, -0.1, 0.14 + z * 0.035], [x * 0.035, 0.1, 0.14 + z * 0.035], 0.006, 0.006, { sides: 4, ...M });
    m.cyl(0, 0.1, 0.14, 0.06, 0, 0.05, { sides: 8, ...M });
    m.blob(0, 0, 0.14, 0.03, 0.05, 0.03, { color: '#ffc878', mat: MAT.GLOW, detail: 1 });
    return m;
  },

  // Hanging banner: top at y 0, 0.9 wide and 2.4 long with a swallow-tail lower edge, at z 0.06, on a wooden rod with knobs, a gold border line and a gold diamond rune.
  banner(color) {
    const m = mesh(), W = { color: '#7a5030', mat: MAT.WOOD }, G = { color: '#e0b050', mat: MAT.CLOTH };
    m.rod([-0.55, -0.03, 0.07], [0.55, -0.03, 0.07], 0.03, 0.03, { sides: 8, ...W });
    for (const x of [-0.56, 0.56]) m.blob(x, -0.03, 0.07, 0.04, 0.04, 0.04, { color: '#5a3c24', mat: MAT.WOOD, detail: 1 });
    const cloth = { color, mat: MAT.CLOTH, n: [0, 0, 1] };
    m.tri([-0.45, 0, 0.06], [-0.45, -2.4, 0.06], [0, -2.1, 0.06], cloth);
    m.tri([-0.45, 0, 0.06], [0, -2.1, 0.06], [0.45, 0, 0.06], cloth);
    m.tri([0, -2.1, 0.06], [0.45, -2.4, 0.06], [0.45, 0, 0.06], cloth);
    m.box(0, -0.06, 0.068, 0.78, 0.025, 0.01, G);
    for (const s of [-1, 1]) m.box(s * 0.39, -2.2, 0.068, 0.025, 2.14, 0.01, G);
    m.quad([0, -0.84, 0.07], [-0.16, -1, 0.07], [0, -1.16, 0.07], [0.16, -1, 0.07], { color: '#e0b050', mat: MAT.CLOTH });
    return m;
  },

  // Floor-standing iron brazier 1.3 high: three tripod legs, a pole, a bowl, coals and five pointed flames.
  torch() {
    const m = mesh(), rnd = seeded(7), I = { color: '#3a3430', mat: MAT.METAL };
    for (let i = 0; i < 3; i++) {
      const a = i * 2.0944 + 0.5;
      m.rod([0.22 * Math.cos(a), 0.02, 0.22 * Math.sin(a)], [0.05 * Math.cos(a), 0.92, 0.05 * Math.sin(a)], 0.02, 0.014, { sides: 6, ...I });
    }
    m.cyl(0, 0, 0, 0.03, 0.025, 0.95, { sides: 8, ...I });
    m.lathe(0, 0.9, 0, [[0, 0], [0.1, 0], [0.16, 0.08], [0.2, 0.16], [0.18, 0.18], [0, 0.18]], { sides: 10, ...I });
    for (let i = 0; i < 5; i++) {
      const a = i * 1.2566 + rnd() * 0.4, r = rnd() * 0.08;
      m.blob(r * Math.cos(a), 1.08, r * Math.sin(a), 0.05, 0.025, 0.05, { color: '#2a1c14', mat: MAT.PLAIN, detail: 1, seed: i + 1 });
    }
    m.card(0, 1.02, 0.02, 0.44, 0.66, { color: '#ff8a2a', mat: MAT.FIRE });
    return m;
  },
});
