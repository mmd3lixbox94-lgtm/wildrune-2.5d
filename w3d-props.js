// Small village props for the 2.5D view. Each returns a mesh standing on the ground at the origin.
const PROPS = {
  // One tile of wooden fence along x from x = -0.5 to 0.5, so neighbours join: two capped posts and two plank rails.
  fence() {
    const m = mesh(), rnd = seeded(3);
    for (const x of [-0.42, 0.42]) {
      m.box(x, 0, 0, 0.1, 0.8, 0.1, { color: '#7a5636', mat: MAT.WOOD });
      m.lathe(x, 0.795, 0, [[0, 0], [0.075, 0], [0.06, 0.03], [0, 0.1]], { sides: 8, color: '#6e4a2c', mat: MAT.WOOD });
    }
    for (const y of [0.2, 0.5]) m.box(0, y + rnd() * 0.01, 0, 1, 0.09 + rnd() * 0.01, 0.04 + rnd() * 0.012, { color: '#8a6440', mat: MAT.WOOD });
    return m;
  },

  // Wooden sign about 1.05 high: a post, a board of three planks in a frame, and three dark writing strips facing +z.
  sign() {
    const m = mesh(), rnd = seeded(5), F = { color: '#5a3c24', mat: MAT.WOOD };
    m.box(0, 0, 0, 0.09, 1.02, 0.09, { color: '#6e4a2c', mat: MAT.WOOD });
    m.box(0, 1.01, 0, 0.12, 0.04, 0.12, { ...F, taper: 0.8 });
    for (const x of [-0.3, 0, 0.3]) {
      const d = 0.045 + rnd() * 0.01, c = ['#a9825a', '#9c7550', '#b08a60'][Math.floor(rnd() * 3)];
      m.box(x, 0.6, 0.08 - d / 2, 0.29, 0.4, d, { color: c, mat: MAT.WOOD });
    }
    m.box(0, 0.965, 0.08, 0.87, 0.03, 0.02, F);
    m.box(0, 0.605, 0.08, 0.87, 0.03, 0.02, F);
    for (const x of [-0.435, 0.435]) m.box(x, 0.605, 0.08, 0.03, 0.39, 0.02, F);
    for (const y of [0.66, 0.76, 0.86]) m.box(0, y, 0.085, 0.5, 0.03, 0.03, { color: '#3b2a1e', mat: MAT.WOOD });
    return m;
  },

  // Iron lamp post about 2.1 high: stepped base, slim post, lantern cage with four corner bars, pointed cap, glowing core at y 1.75.
  lamp() {
    const m = mesh(), M = { color: '#3a3f4c', mat: MAT.METAL };
    m.lathe(0, 0, 0, [[0, 0], [0.2, 0], [0.2, 0.05], [0.15, 0.07], [0.15, 0.12], [0.09, 0.14], [0.09, 0.16], [0, 0.16]], { sides: 10, ...M });
    m.cyl(0, 0.14, 0, 0.045, 0.04, 1.52, { sides: 8, ...M });
    m.cyl(0, 1.65, 0, 0.1, 0.1, 0.03, { sides: 8, ...M });
    for (const [x, z] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) m.rod([x * 0.085, 1.675, z * 0.085], [x * 0.075, 1.86, z * 0.075], 0.012, 0.012, { sides: 6, ...M });
    m.cyl(0, 1.855, 0, 0.1, 0.1, 0.035, { sides: 8, ...M });
    m.cyl(0, 1.885, 0, 0.11, 0, 0.215, { sides: 8, ...M });
    m.box(0, 1.7, 0, 0.1, 0.1, 0.1, { color: '#ffd890', mat: MAT.GLOW });
    return m;
  },

  // Park bench about 1.1 wide: two iron leg frames, three seat planks and two back planks at the rear (negative z).
  bench() {
    const m = mesh(), F = { color: '#3a3f4c', mat: MAT.METAL }, W = { color: '#8a6440', mat: MAT.WOOD };
    for (const x of [-0.48, 0.48]) {
      m.rod([x, 0, 0.2], [x, 0.44, 0.2], 0.025, 0.025, { sides: 6, ...F });
      m.rod([x, 0, -0.2], [x, 0.44, -0.2], 0.025, 0.025, { sides: 6, ...F });
      m.rod([x, 0.42, -0.2], [x, 0.8, -0.3], 0.022, 0.022, { sides: 6, ...F });
      m.rod([x, 0.025, -0.2], [x, 0.025, 0.2], 0.02, 0.02, { sides: 6, ...F });
      m.rod([x, 0.405, -0.2], [x, 0.405, 0.2], 0.02, 0.02, { sides: 6, ...F });
    }
    for (const z of [-0.13, 0, 0.13]) m.box(0, 0.42, z, 1.1, 0.04, 0.12, W);
    m.box(0, 0.5, -0.24, 1.1, 0.1, 0.04, W);
    m.box(0, 0.64, -0.28, 1.1, 0.1, 0.04, W);
    return m;
  },

  // Wooden barrel 0.7 high: bulging staves, two iron hoops slightly wider than the body, and a lid.
  barrel() {
    const m = mesh(), W = { color: '#8a5a34', mat: MAT.WOOD }, H = { color: '#4a4f5a', mat: MAT.METAL };
    m.lathe(0, 0, 0, [[0, 0], [0.2, 0], [0.235, 0.04], [0.265, 0.2], [0.28, 0.35], [0.265, 0.5], [0.235, 0.62], [0.2, 0.66], [0, 0.66]], { sides: 10, ...W });
    for (const [y, r] of [[0.1, 0.246], [0.56, 0.25]]) m.lathe(0, y - 0.015, 0, [[r - 0.02, 0], [r + 0.015, 0], [r + 0.015, 0.03], [r - 0.02, 0.03], [r - 0.02, 0]], { sides: 10, ...H });
    m.cyl(0, 0.655, 0, 0.22, 0.22, 0.045, { sides: 10, ...W });
    return m;
  },

  // Wooden crate 0.62 on a side: corner posts, frame boards on every face and a diagonal brace on the front and back.
  crate() {
    const m = mesh(), W = { color: '#8a6440', mat: MAT.WOOD }, E = { color: '#6e4e2e', mat: MAT.WOOD };
    m.box(0, 0, 0, 0.62, 0.62, 0.62, W);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(sx * 0.275, 0.01, sz * 0.275, 0.09, 0.6, 0.09, E);
    for (const z of [0.315, -0.315]) for (const y of [0.02, 0.56]) m.box(0, y, z, 0.6, 0.04, 0.03, E);
    for (const sx of [-1, 1]) for (const y of [0.02, 0.56]) m.box(sx * 0.315, y, 0, 0.6, 0.04, 0.03, { ...E, rotY: Math.PI / 2 });
    const L = Math.hypot(0.44, 0.42), a = Math.atan2(0.42, 0.44), h = 0.035;
    for (const z of [0.315, -0.315]) m.box(0.0175 * Math.sin(a), 0.31 - 0.0175 * Math.cos(a), z, L, h, 0.03, { ...E, rotZ: a });
    return m;
  },

  // A barrel, a crate and a small barrel on one tile, at slightly different angles and scales.
  barrels() {
    const m = mesh();
    m.add(PROPS.barrel(), -0.2, 0, -0.2, 0.9, 0);
    m.add(PROPS.barrel(), 0.25, 0, -0.25, 0.6, 0.5);
    m.add(PROPS.crate(), 0.18, 0, 0.2, 0.7, 0.3);
    return m;
  },

  // Fallen trunk along x, 1.1 long and 0.2 across, with lighter cut ends, one broken stub and a few moss clumps on top.
  log() {
    const m = mesh(), B = { color: '#5a4632', mat: MAT.BARK }, C = { color: '#c9a06c', mat: MAT.WOOD };
    m.rod([-0.545, 0.2, 0], [0.545, 0.2, 0], 0.2, 0.2, { sides: 12, ...B });
    m.rod([-0.55, 0.2, 0], [-0.54, 0.2, 0], 0.205, 0.205, { sides: 12, ...C });
    m.rod([0.54, 0.2, 0], [0.55, 0.2, 0], 0.205, 0.205, { sides: 12, ...C });
    m.rod([0.15, 0.3, 0.1], [0.22, 0.44, 0.22], 0.045, 0.032, { sides: 6, ...B });
    for (const [x, r] of [[-0.32, 0.07], [-0.05, 0.06], [0.3, 0.07]]) m.blob(x, 0.385, 0, r, 0.035, r, { detail: 1, color: '#5f7d34', mat: MAT.PLAIN, seed: 2 });
    return m;
  },

  // Tree stump about 0.45 high: flared base, three root bumps and a light cut top.
  stump() {
    const m = mesh(), B = { color: '#5a4632', mat: MAT.BARK };
    m.lathe(0, 0, 0, [[0, 0], [0.38, 0], [0.3, 0.06], [0.25, 0.14], [0.23, 0.3], [0.245, 0.42], [0, 0.42]], { sides: 10, ...B });
    m.cyl(0, 0.415, 0, 0.25, 0.25, 0.035, { sides: 10, color: '#c9a06c', mat: MAT.WOOD });
    for (const a of [0.3, 2.4, 4.3]) m.blob(0.3 * Math.cos(a), 0.07, 0.3 * Math.sin(a), 0.11, 0.07, 0.09, { detail: 1, ...B });
    return m;
  },

  // Four mushrooms of different sizes (largest 0.4 high) with red domed caps, pale stems and pale dots.
  mushrooms() {
    const m = mesh();
    for (const [x, z, h, r] of [[-0.18, -0.08, 0.4, 0.15], [0.14, -0.16, 0.26, 0.1], [0.16, 0.16, 0.2, 0.08], [-0.1, 0.2, 0.14, 0.06]]) {
      m.lathe(x, 0, z, [[0, 0], [r * 0.4, 0], [r * 0.32, h * 0.3], [r * 0.28, h * 0.55], [0, h * 0.55]], { sides: 8, color: '#e9dcc0', mat: MAT.PLAIN });
      m.lathe(x, h * 0.5, z, [[0, 0], [r * 0.55, 0], [r, h * 0.12], [r * 0.45, h * 0.4], [0, h * 0.5]], { sides: 8, color: '#b5482f', mat: MAT.PLAIN });
      for (const [dx, dz] of [[0.3, 0], [-0.15, 0.26]]) m.blob(x + dx * r, h * 0.92, z + dz * r, r * 0.2, r * 0.2, r * 0.2, { detail: 0, color: '#f3ecd9', mat: MAT.PLAIN });
    }
    return m;
  },

  // Stone well 2 by 2 tiles: brick wall with dark water, two posts, a gabled roof, a crossbar and a bucket on a rope.
  well() {
    const m = mesh(), W = { color: '#8f8a80', mat: MAT.BRICK }, T = { color: '#6e4a2c', mat: MAT.WOOD }, R = { color: '#8a4a35', mat: MAT.ROOF };
    m.lathe(0, 0, 0, [[0, 0], [0.8, 0], [0.8, 0.7], [0.65, 0.7], [0.65, 0.05], [0, 0.05]], { sides: 12, ...W });
    m.lathe(0, 0.35, 0, [[0.64, 0], [0, 0]], { sides: 12, color: '#2a4a52', mat: MAT.WATER });
    for (const x of [-0.72, 0.72]) m.box(x, 0.68, 0, 0.08, 1.24, 0.08, T);
    m.box(0, 1.8, 0, 1.6, 0.07, 0.07, T);
    // gabled roof: a closed triangular prism along x, ridge at y 2.2
    m.quad([-0.95, 1.9, 0.95], [0.95, 1.9, 0.95], [0.95, 2.2, 0], [-0.95, 2.2, 0], R);
    m.quad([-0.95, 2.2, 0], [0.95, 2.2, 0], [0.95, 1.9, -0.95], [-0.95, 1.9, -0.95], R);
    m.quad([-0.95, 1.9, -0.95], [0.95, 1.9, -0.95], [0.95, 1.9, 0.95], [-0.95, 1.9, 0.95], R);
    m.tri([0.95, 1.9, -0.95], [0.95, 2.2, 0], [0.95, 1.9, 0.95], R);
    m.tri([-0.95, 1.9, 0.95], [-0.95, 2.2, 0], [-0.95, 1.9, -0.95], R);
    m.rod([0, 1.83, 0], [0, 0.6, 0], 0.008, 0.008, { sides: 4, color: '#5a4632', mat: MAT.BARK });
    m.lathe(0, 0.5, 0, [[0, 0], [0.1, 0], [0.12, 0.12], [0, 0.12]], { sides: 10, ...T });
    return m;
  },

  // Fountain 3 by 3 tiles: round stone basin with water, a turned pillar, a small upper bowl with water and a finial to about 1.7.
  fountain() {
    const m = mesh(), S = { color: '#a39d90', mat: MAT.BRICK }, Wt = { color: '#2a4a52', mat: MAT.WATER };
    m.lathe(0, 0, 0, [[0, 0], [1.28, 0], [1.35, 0.06], [1.35, 0.4], [1.3, 0.45], [1.2, 0.45], [1.2, 0.1], [0, 0.1]], { sides: 12, ...S });
    m.lathe(0, 0.34, 0, [[1.18, 0], [0, 0]], { sides: 12, ...Wt });
    m.lathe(0, 0, 0, [[0, 0.09], [0.2, 0.09], [0.17, 0.2], [0.1, 0.4], [0.1, 0.85], [0.14, 0.92], [0.09, 0.99], [0.09, 1.2], [0.06, 1.25], [0.1, 1.3], [0.04, 1.42], [0.025, 1.6], [0, 1.7]], { sides: 10, ...S });
    m.lathe(0, 0, 0, [[0, 1.0], [0.3, 1.0], [0.5, 1.04], [0.55, 1.1], [0.55, 1.14], [0.49, 1.14], [0.49, 1.08], [0.25, 1.06], [0, 1.06]], { sides: 10, ...S });
    m.lathe(0, 1.1, 0, [[0.48, 0], [0, 0]], { sides: 10, ...Wt });
    return m;
  },

  // Cluster of five hexagonal pointed crystals leaning outwards, tallest 1.1, on a small rock base.
  crystal() {
    const m = mesh(), G = { color: '#4fb4d8', mat: MAT.GLOW };
    m.blob(0, 0.09, 0, 0.3, 0.08, 0.25, { color: '#6b6570', mat: MAT.ROCK, detail: 2, rough: 0.1, seed: 4 });
    for (const [x, z, h, r, lean] of [[0, 0, 1, 0.09, 0.05], [0.16, 0.02, 0.77, 0.08, 0.25], [-0.08, 0.14, 0.68, 0.08, 0.25], [-0.1, -0.12, 0.64, 0.075, 0.25], [0.12, -0.1, 0.55, 0.07, 0.25]]) {
      const phi = Math.atan2(z, x);
      m.lathe(x, 0.1, z, [[0, 0], [r, 0], [r, h * 0.75], [0, h]], { sides: 6, ...G, rotX: lean * Math.sin(phi), rotZ: -lean * Math.cos(phi) });
    }
    return m;
  },

  // Ancient mossy standing stone 1.35 high, leaning slightly, with three glowing strokes on its front and two moss clumps.
  rune() {
    const m = mesh(), st = mesh(), S = { color: '#8d8a82', mat: MAT.ROCK };
    st.blob(0, 0.675, 0, 0.22, 0.68, 0.2, { ...S, cuts: 7, rough: 0.12, detail: 3, seed: 3, rotZ: 0.06 });
    m.add(st);
    // z of the stone's front surface at (x, y), read from its own vertices
    const front = (x, y) => { let z = -1; for (let i = 0; i < st.data.length; i += 13) if (Math.abs(st.data[i] - x) < 0.04 && Math.abs(st.data[i + 1] - y) < 0.06) z = Math.max(z, st.data[i + 2]); return z; };
    for (const [[x0, y0], [x1, y1]] of [[[-0.05, 0.35], [-0.05, 0.95]], [[0, 0.55], [0.07, 0.7]], [[0, 0.82], [0.07, 0.98]]])
      m.rod([x0, y0, front(x0, y0)], [x1, y1, front(x1, y1)], 0.012, 0.012, { sides: 4, color: '#5fc6c0', mat: MAT.GLOW });
    for (const [x, y] of [[-0.12, 1.2], [0.1, 0.25]]) m.blob(x, y, front(x, y) - 0.01, 0.07, 0.035, 0.05, { detail: 1, color: '#5f7d34', mat: MAT.PLAIN });
    return m;
  },
};
