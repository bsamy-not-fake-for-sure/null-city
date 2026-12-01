"use strict";
/* engine-buildings.js — Modular building pieces (roof_*, facade_*, neon_*). Needs engine-sprites.js.
   Classic script: its top-level names are globals shared with the other
   engine-*.js files, so index.html must load them in dependency order. */

/* ==========================================================================
   MODULAR BUILDINGS  —  roof_* / facade_* / neon_*
   No building is a unique illustration. Every block in the city is assembled
   from these 16x16 pieces, so a street can be rebuilt anywhere for free.
   ========================================================================== */

const BUILD_TYPES = {
  apartment:  { wall: '5', dark: '4', trim: '6', accent: 'o', lit: 'y', sign: 'HAB-BLOCK', roof: 'a' },
  shop:       { wall: '7', dark: '2', trim: '9', accent: 's', lit: 'z', sign: 'OPEN', roof: 'a' },
  tech:       { wall: '4', dark: '2', trim: '6', accent: 'k', lit: 'l', sign: 'NEURO-LAB', roof: 'b' },
  konbini:    { wall: '8', dark: '7', trim: 'a', accent: 'v', lit: 'z', sign: '24H', roof: 'a' },
  bar:        { wall: 'f', dark: '1', trim: 'g', accent: 's', lit: 'y', sign: 'BAR', roof: 'a' },
  cafe:       { wall: '7', dark: '2', trim: '9', accent: 'x', lit: 'z', sign: 'CAFE', roof: 'a' },
  workshop:   { wall: '8', dark: '7', trim: '9', accent: 'y', lit: 'y', sign: 'REPAIR', roof: 'b' },
  office:     { wall: '5', dark: '3', trim: '6', accent: 'n', lit: 'o', sign: 'CORP', roof: 'b' },
  industrial: { wall: '7', dark: '1', trim: '8', accent: 'x', lit: 'x', sign: 'PLANT', roof: 'c' },
  warehouse:  { wall: '8', dark: '2', trim: '9', accent: 'j', lit: 'j', sign: 'DEPOT', roof: 'c' },
};

function buildBuildings() {

  /* ---- roofs ------------------------------------------------------------ */
  const roofBase = (seed, family) => {
    const p = new Pix(16, 16), r = mulberry(seed);
    const base = family === 'c' ? '7' : (family === 'b' ? '8' : '7');
    p.rect(0, 0, 16, 16, base);
    for (let i = 0; i < 44; i++) { const v = r(); p.set((r() * 16) | 0, (r() * 16) | 0, v < .45 ? '2' : (v < .82 ? '8' : '9')); }
    if (family === 'b') { // tarred panels
      p.hline(0, 5, 16, '2', .5); p.hline(0, 11, 16, '2', .5); p.vline(7, 0, 16, '2', .35);
    }
    if (family === 'c') { // corrugated industrial
      for (let x = 0; x < 16; x += 3) { p.vline(x, 0, 16, '2', .55); p.vline(x + 1, 0, 16, '9', .25); }
    }
    return p;
  };
  ['a', 'b', 'c'].forEach(f => {
    bake('roof_' + f + '_1', roofBase(101, f), { tag: 'building' });
    bake('roof_' + f + '_2', roofBase(131, f), { tag: 'building' });
    bake('roof_' + f + '_3', roofBase(167, f), { tag: 'building' });
  });

  /* parapet edges — the lip that tells you where the roof stops */
  const parapet = (dir, family) => {
    const p = roofBase(113, family);
    const put = (x, y, w, h) => { p.rect(x, y, w, h, '9'); };
    if (dir === 'n') { put(0, 0, 16, 3); p.hline(0, 0, 16, 'b', .7); p.hline(0, 3, 16, '1', .7); }
    if (dir === 'w') { put(0, 0, 3, 16); p.vline(0, 0, 16, 'b', .7); p.vline(3, 0, 16, '1', .7); }
    if (dir === 'e') { put(13, 0, 3, 16); p.vline(15, 0, 16, 'b', .7); p.vline(12, 0, 16, '1', .7); }
    return p;
  };
  ['a', 'b', 'c'].forEach(f => ['n', 'w', 'e'].forEach(d => bake('roof_edge_' + d + '_' + f, parapet(d, f), { tag: 'building' })));

  /* corners */
  ['a', 'b', 'c'].forEach(f => {
    const nw = parapet('n', f); nw.rect(0, 0, 3, 16, '9'); nw.vline(0, 0, 16, 'b', .7); nw.vline(3, 3, 13, '1', .7);
    bake('roof_edge_nw_' + f, nw, { tag: 'building' });
    const ne = parapet('n', f); ne.rect(13, 0, 3, 16, '9'); ne.vline(15, 0, 16, 'b', .7); ne.vline(12, 3, 13, '1', .7);
    bake('roof_edge_ne_' + f, ne, { tag: 'building' });
  });

  /* ---- rooftop equipment (drawn over roof tiles) ------------------------ */
  bake('roof_ac', art([
    '................',
    '................',
    '..99999999999...',
    '..9bbbbbbbbb9...',
    '..9b8a8a8a8b9...',
    '..9ba8a8a8ab9...',
    '..9b8a8a8a8b9...',
    '..9bbbbbbbbb9...',
    '..999999999a9...',
    '..1111111111....',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................']), { tag: 'building' });

  bake('roof_tank', art([
    '................',
    '....99999999....',
    '...9aaaaaaaa9...',
    '...9a8888888a...',
    '...9a8777778a...',
    '...9a8777778a...',
    '...9a8777778a...',
    '...9a8888888a...',
    '...9aaaaaaaa9...',
    '....99999999....',
    '....9......9....',
    '....9......9....',
    '....111..111....',
    '................',
    '................',
    '................']), { tag: 'building' });

  bake('roof_vent', art([
    '................',
    '................',
    '................',
    '.....99999......',
    '....9aaaaa9.....',
    '....9a777a9.....',
    '....9a777a9.....',
    '....9aaaaa9.....',
    '.....99999......',
    '......111.......',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................']), { tag: 'building' });

  bake('roof_antenna', art([
    '.......a........',
    '.......a........',
    '......kak.......',
    '.......a........',
    '.....k.a.k......',
    '.......a........',
    '.......a........',
    '.......a........',
    '......9a9.......',
    '.....9.a.9......',
    '....9..a..9.....',
    '...99999999.....',
    '....1111111.....',
    '................',
    '................',
    '................']), { tag: 'building' });

  bake('roof_skylight', art([
    '................',
    '................',
    '..9999999999....',
    '..9oooo9oooo9...',
    '..9oyyo9oooo9...',
    '..9oooo9ooyo9...',
    '..9999999999a...',
    '...11111111.....',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................']), { tag: 'building' });

  bake('roof_pipes', art([
    '................',
    '..9999999999999.',
    '..a88888888888a.',
    '..9999999999999.',
    '................',
    '.....9......9...',
    '.99999999999999.',
    '.a8888888888888.',
    '.99999999999999.',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................',
    '................']), { tag: 'building' });

  /* ---- façades ---------------------------------------------------------- */
  /* Each type gets the same five modules so streets can be recombined. */
  for (const key in BUILD_TYPES) {
    const T = BUILD_TYPES[key];

    const shell = () => {
      const p = new Pix(16, 16), r = mulberry(key.charCodeAt(0) * 7 + 3);
      p.rect(0, 0, 16, 16, T.wall);
      for (let i = 0; i < 22; i++) p.set((r() * 16) | 0, (r() * 16) | 0, r() < .6 ? T.dark : T.trim);
      return p;
    };

    // plain wall
    const wall = shell();
    wall.vline(0, 0, 16, T.dark, .6);
    bake('facade_' + key + '_wall', wall, { tag: 'building' });

    // dark window
    const wd = shell();
    wd.rect(3, 3, 10, 9, '1'); wd.frame(3, 3, 10, 9, T.trim, .9);
    wd.vline(8, 4, 7, T.dark, .5); wd.hline(4, 7, 8, T.dark, .35);
    bake('facade_' + key + '_window_dark', wd, { tag: 'building' });

    // lit window — someone is home
    const wl = shell();
    wl.rect(3, 3, 10, 9, T.lit, .9); wl.rect(4, 4, 8, 7, T.lit);
    wl.frame(3, 3, 10, 9, T.trim, .95);
    wl.rect(5, 5, 3, 2, '1', .45); wl.rect(9, 8, 2, 3, '1', .3);
    wl.vline(8, 4, 7, T.trim, .5);
    bake('facade_' + key + '_window_lit', wl, { tag: 'building' });

    // lit window, alternate silhouette (a body in the frame)
    const wl2 = shell();
    wl2.rect(3, 3, 10, 9, T.lit, .75); wl2.frame(3, 3, 10, 9, T.trim, .95);
    wl2.rect(6, 5, 4, 7, '1', .7); wl2.rect(6, 4, 4, 2, '1', .7);
    bake('facade_' + key + '_window_body', wl2, { tag: 'building' });

    // door
    const dr = shell();
    dr.rect(3, 2, 10, 14, '1');
    dr.frame(3, 2, 10, 14, T.trim);
    dr.rect(4, 3, 8, 5, T.accent, .32);
    dr.rect(5, 4, 6, 3, T.accent, .55);
    dr.set(11, 10, T.accent); dr.set(11, 11, T.accent);
    dr.hline(2, 15, 12, T.accent, .3);
    bake('facade_' + key + '_door', dr, { tag: 'building' });

    // rolled shutter (closed shop)
    const sh = shell();
    sh.rect(2, 2, 12, 14, T.dark);
    for (let y = 3; y < 16; y += 2) sh.hline(2, y, 12, '7', .8);
    for (let y = 4; y < 16; y += 2) sh.hline(2, y, 12, '9', .35);
    sh.frame(2, 2, 12, 14, T.trim, .8);
    // graffiti tag, because nobody repaints anything down here
    sh.rect(4, 7, 2, 4, T.accent, .5); sh.rect(6, 9, 4, 1, T.accent, .5); sh.rect(9, 6, 2, 5, T.accent, .5);
    bake('facade_' + key + '_shutter', sh, { tag: 'building' });

    // ground-floor sign band
    const sg = shell();
    sg.rect(0, 4, 16, 8, '1');
    sg.hline(0, 4, 16, T.trim, .8); sg.hline(0, 11, 16, T.trim, .8);
    sg.rect(2, 6, 12, 1, T.accent, .85);
    sg.rect(3, 8, 4, 1, T.accent, .55); sg.rect(8, 8, 6, 1, T.accent, .55);
    bake('facade_' + key + '_sign', sg, { tag: 'building' });

    // awning over the pavement
    const aw = shell();
    aw.rect(0, 9, 16, 5, '1');
    for (let x = 0; x < 16; x += 4) { aw.rect(x, 9, 2, 5, T.accent, .55); aw.rect(x + 2, 9, 2, 5, T.dark); }
    aw.hline(0, 9, 16, T.trim); aw.hline(0, 13, 16, '0', .7);
    bake('facade_' + key + '_awning', aw, { tag: 'building' });

    // wall vent + pipe + cable, the grubby detail layer
    const vt = shell();
    vt.rect(4, 4, 8, 6, '1'); vt.frame(4, 4, 8, 6, T.trim, .8);
    for (let y = 5; y < 10; y += 2) vt.hline(5, y, 6, '9', .7);
    vt.rect(2, 11, 2, 5, '8'); vt.vline(2, 11, 5, 'a', .5);
    bake('facade_' + key + '_vent', vt, { tag: 'building' });

    const pp = shell();
    pp.rect(3, 0, 2, 16, '8'); pp.vline(3, 0, 16, 'a', .45);
    pp.rect(2, 5, 4, 2, '9'); pp.rect(2, 12, 4, 2, '9');
    pp.rect(11, 0, 2, 16, '8'); pp.vline(11, 0, 16, 'a', .35);
    bake('facade_' + key + '_pipe', pp, { tag: 'building' });
  }

  /* ---- hanging cables (drawn across alleys and between blocks) ---------- */
  const cable = (sag) => {
    const p = new Pix(16, 8);
    for (let x = 0; x < 16; x++) {
      const y = 1 + Math.round(Math.sin((x / 15) * Math.PI) * sag);
      p.set(x, y, '1'); p.set(x, y + 1, '7', .7);
    }
    return p;
  };
  bake('prop_cable_1', cable(2), { tag: 'building' });
  bake('prop_cable_2', cable(4), { tag: 'building' });
  // spans a two-tile alley in one clean sag; drawn overhead, above the player
  const span = new Pix(32, 8);
  for (let x = 0; x < 32; x++) {
    const y = 1 + Math.round(Math.sin((x / 31) * Math.PI) * 4);
    span.set(x, y, '9'); span.set(x, y + 1, '1', .8);
  }
  span.rect(0, 0, 2, 2, 'b'); span.rect(30, 0, 2, 2, 'b');
  bake('prop_cable_span', span, { ox: 16, oy: 8, tag: 'prop' });

  /* ---- neon signage ----------------------------------------------------- */
  /* Signs are the loudest thing in the game, so there are only a handful of
     shapes and they are placed sparingly. Two frames: on and dimmed. */
  function neon(name, rows, colOn, colDim) {
    const on = art(rows, { '*': colOn, '+': colOn, '-': colDim });
    // bloom is faked with one hard halo ring — no gaussian anywhere
    const halo = new Pix(on.w, on.h);
    for (let y = 0; y < on.h; y++) for (let x = 0; x < on.w; x++) {
      const i = (y * on.w + x) * 4;
      if (on.data[i + 3] === 0) continue;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => halo.set(x + dx, y + dy, colDim, .34));
    }
    for (let y = 0; y < on.h; y++) for (let x = 0; x < on.w; x++) {
      const i = (y * on.w + x) * 4;
      if (on.data[i + 3] > 0) { const j = i; halo.data[j] = on.data[i]; halo.data[j + 1] = on.data[i + 1]; halo.data[j + 2] = on.data[i + 2]; halo.data[j + 3] = 255; }
    }
    const off = art(rows, { '*': colDim, '+': '1', '-': '1' });
    bakeStrip(name, [halo, off], { tag: 'neon' });
  }

  neon('neon_bar', [
    '..************..',
    '.*............*.',
    '*..**..**..**..*',
    '*..*....*..*...*',
    '*..**...*..**..*',
    '*..*....*..*...*',
    '*..**..**..**..*',
    '.*............*.',
    '..************..',
    '.......--.......',
    '.......--.......'], 's', 'r');

  neon('neon_arrow', [
    '.......**.......',
    '......****......',
    '.....******.....',
    '....********....',
    '.......**.......',
    '.......**.......',
    '.......**.......',
    '.......--.......'], 'k', 'i');

  neon('neon_bars', [
    '**..**..**..**..',
    '**..**..**..**..',
    '**..**..**..**..',
    '**..**..**..**..',
    '................',
    '**..**..**..**..',
    '**..**..**..**..',
    '................',
    '.......--.......'], 'q', 'h');

  neon('neon_kanji', [
    '..************..',
    '..*..........*..',
    '..*..******..*..',
    '..*..*....*..*..',
    '..*..*.**.*..*..',
    '..*..*....*..*..',
    '..*..******..*..',
    '..*..........*..',
    '..************..',
    '......-..-......'], 'k', 'j');

  neon('neon_circle', [
    '.....****.....',
    '...**....**...',
    '..*........*..',
    '.*...****...*.',
    '*...**..**...*',
    '*...*....*...*',
    '*...**..**...*',
    '.*...****...*.',
    '..*........*..',
    '...**....**...',
    '.....****.....',
    '......--......'], 'x', 'w');

  neon('neon_stripe', [
    '****************',
    '................',
    '****************',
    '................',
    '..**..**..**..**',
    '.......--.......'], 'n', 'm');

  neon('neon_diamond', [
    '.......**.......',
    '.....******.....',
    '...**********...',
    '.****......****.',
    '**..**....**..**',
    '.****......****.',
    '...**********...',
    '.....******.....',
    '.......**.......',
    '.......--.......'], 'v', 'u');

  /* holographic street advert — three frames, subtle scanline drift */
  /* A hologram is a suggestion, not a light source. Only the projector base
     and a few scanlines are solid; the body of it barely registers, which is
     what stops it from flattening the street behind it. */
  const holo = (off) => {
    const p = new Pix(16, 28);
    for (let y = 4; y < 24; y++) {
      if ((y + off) % 2 === 0) continue;
      const wdt = 3 + Math.round(Math.sin((y - 4) / 5) * 3);
      for (let x = 8 - wdt; x <= 7 + wdt; x++) p.set(x, y, off % 2 ? 's' : 'i', .2);
    }
    p.rect(6, 7, 4, 1, 'k', .6);
    p.rect(5, 12, 6, 1, off % 2 ? 't' : 'k', .45);
    p.rect(6, 17, 4, 1, 'q', .35);
    p.set(8, 9 + (off % 3), 'l', .8);
    p.rect(5, 25, 6, 2, '8');
    p.rect(6, 25, 4, 1, 'i', .7);
    p.hline(4, 27, 8, '1');
    return p;
  };
  bakeStrip('prop_hologram', [holo(0), holo(1), holo(2)], { ox: 8, oy: 28, tag: 'neon' });
}
