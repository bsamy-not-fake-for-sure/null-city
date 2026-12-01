"use strict";
/* engine-tiles.js — Ground tiles (tile_*). Needs engine-sprites.js.
   Classic script: its top-level names are globals shared with the other
   engine-*.js files, so index.html must load them in dependency order. */

/* ==========================================================================
   GROUND / TILE SHEET  —  tile_*
   16x16 logical pixels. Everything the player walks on. The rule for this
   layer: dark, low contrast, and quiet. It must never compete with neon.
   ========================================================================== */

function buildTiles() {

  /* ---- asphalt ---------------------------------------------------------- */
  const asphalt = (seed, wet) => {
    const p = new Pix(16, 16), r = mulberry(seed);
    p.rect(0, 0, 16, 16, wet ? '3' : '3');
    for (let i = 0; i < 54; i++) {
      const x = (r() * 16) | 0, y = (r() * 16) | 0, v = r();
      p.set(x, y, v < .4 ? '2' : (v < .74 ? '7' : (v < .93 ? '8' : '9')));
    }
    // a thin film of water lying on the camber, which is what stops night
    // asphalt from reading as a hole in the screen
    for (let i = 0; i < 5; i++) {
      const x = (r() * 15) | 0, y = (r() * 15) | 0;
      p.rect(x, y, 2 + ((r() * 4) | 0), 1, '5', .32);
    }
    if (wet) {
      // recently-rained sheen: flat cold patches, hard edged, no gradient
      for (let i = 0; i < 3; i++) {
        const x = (r() * 12) | 0, y = (r() * 12) | 0, w = 3 + ((r() * 5) | 0), h = 2 + ((r() * 3) | 0);
        p.rect(x, y, w, h, '4');
        p.hline(x, y, w, '5', .5);
      }
    }
    return p;
  };
  bake('tile_road_asphalt_a', asphalt(11, false), { tag: 'ground' });
  bake('tile_road_asphalt_b', asphalt(29, false), { tag: 'ground' });
  bake('tile_road_asphalt_c', asphalt(77, false), { tag: 'ground' });
  bake('tile_road_wet_a', asphalt(5, true), { tag: 'ground' });
  bake('tile_road_wet_b', asphalt(91, true), { tag: 'ground' });

  /* lane markings — worn, never pure white */
  const dashH = asphalt(13, false); dashH.rect(2, 7, 8, 2, 'a'); dashH.rect(2, 7, 8, 1, 'b', .5);
  bake('tile_road_dash_h', dashH, { tag: 'ground' });
  const dashV = asphalt(14, false); dashV.rect(7, 2, 2, 8, 'a'); dashV.vline(7, 2, 8, 'b', .5);
  bake('tile_road_dash_v', dashV, { tag: 'ground' });
  const edgeH = asphalt(15, false); edgeH.rect(0, 1, 16, 1, 'a', .75);
  bake('tile_road_edge_h', edgeH, { tag: 'ground' });

  /* crosswalk */
  const cw = (vert) => {
    const p = asphalt(21, true);
    for (let i = 1; i < 16; i += 5) {
      if (vert) { p.rect(i, 0, 3, 16, 'b', .82); p.rect(i, 0, 1, 16, 'c', .5); }
      else { p.rect(0, i, 16, 3, 'b', .82); p.rect(0, i, 16, 1, 'c', .5); }
    }
    return p;
  };
  bake('tile_crosswalk_h', cw(false), { tag: 'ground' });
  bake('tile_crosswalk_v', cw(true), { tag: 'ground' });

  /* ---- sidewalk --------------------------------------------------------- */
  const sidewalk = (seed) => {
    const p = new Pix(16, 16), r = mulberry(seed);
    p.rect(0, 0, 16, 16, '9');
    for (let i = 0; i < 26; i++) p.set((r() * 16) | 0, (r() * 16) | 0, r() < .6 ? '8' : 'a');
    // paving seams
    p.hline(0, 0, 16, '7', .8); p.vline(0, 0, 16, '7', .8);
    p.hline(0, 8, 16, '7', .55); p.vline(8, 0, 16, '7', .55);
    p.hline(0, 1, 16, 'a', .25); p.hline(0, 9, 16, 'a', .25);
    return p;
  };
  bake('tile_sidewalk', sidewalk(3), { tag: 'ground' });
  bake('tile_sidewalk_b', sidewalk(43), { tag: 'ground' });
  const swCrack = sidewalk(61);
  swCrack.set(4, 3, '7'); swCrack.set(5, 4, '7'); swCrack.set(5, 5, '7'); swCrack.set(6, 6, '7');
  swCrack.set(6, 7, '7'); swCrack.set(7, 8, '7'); swCrack.set(8, 9, '7');
  bake('tile_sidewalk_crack', swCrack, { tag: 'ground' });

  /* curbs — the visual promise that the pavement is a step above the road */
  /* A kerb is a raised lip on whichever sides meet the road. A pavement that
     turns a corner meets it on two, so those get their own tile: two straight
     kerbs butted together leave a notch that reads as a bitten-off corner. */
  const curb = (dirs) => {
    const p = sidewalk(7);
    if (dirs.includes('s')) { p.rect(0, 13, 16, 2, '7'); p.hline(0, 12, 16, 'b', .7); p.hline(0, 15, 16, '2'); }
    if (dirs.includes('n')) { p.rect(0, 1, 16, 2, '7'); p.hline(0, 3, 16, 'b', .7); p.hline(0, 0, 16, '2'); }
    if (dirs.includes('e')) { p.rect(13, 0, 2, 16, '7'); p.vline(12, 0, 16, 'b', .7); p.vline(15, 0, 16, '2'); }
    if (dirs.includes('w')) { p.rect(1, 0, 2, 16, '7'); p.vline(3, 0, 16, 'b', .7); p.vline(0, 0, 16, '2'); }
    return p;
  };
  ['n', 's', 'e', 'w', 'se', 'sw', 'ne', 'nw'].forEach(d => bake('tile_curb_' + d, curb(d), { tag: 'ground' }));

  /* ---- plaza ------------------------------------------------------------ */
  const plaza = (seed, inlay) => {
    const p = new Pix(16, 16), r = mulberry(seed);
    p.rect(0, 0, 16, 16, '8');
    for (let i = 0; i < 20; i++) p.set((r() * 16) | 0, (r() * 16) | 0, r() < .5 ? '7' : '9');
    // Only the slab joint repeats. An inner frame on every single tile turns a
    // civic square into graph paper, so the second detail is broken up instead.
    p.hline(0, 0, 16, '7', .55); p.vline(0, 0, 16, '7', .55);
    p.hline(0, 15, 16, 'a', .16); p.vline(15, 0, 16, 'a', .16);
    if (seed % 3 === 0) { p.hline(3, 12, 10, '7', .3); p.vline(12, 3, 10, '7', .3); }
    if (inlay) { p.frame(5, 5, 6, 6, 'i', .7); p.set(7, 7, 'j'); p.set(8, 8, 'j'); }
    return p;
  };
  bake('tile_plaza', plaza(9, false), { tag: 'ground' });
  bake('tile_plaza_b', plaza(33, false), { tag: 'ground' });
  bake('tile_plaza_inlay', plaza(9, true), { tag: 'ground' });

  /* ---- alley ------------------------------------------------------------ */
  const alley = (seed) => {
    const p = new Pix(16, 16), r = mulberry(seed);
    p.rect(0, 0, 16, 16, '2');
    for (let i = 0; i < 40; i++) { const v = r(); p.set((r() * 16) | 0, (r() * 16) | 0, v < .5 ? '1' : (v < .85 ? '7' : '3')); }
    for (let i = 0; i < 2; i++) { const x = (r() * 12) | 0, y = (r() * 12) | 0; p.rect(x, y, 3 + ((r() * 3) | 0), 2, '1'); }
    return p;
  };
  bake('tile_alley', alley(17), { tag: 'ground' });
  bake('tile_alley_b', alley(53), { tag: 'ground' });
  const grime = alley(71);
  grime.rect(4, 6, 7, 4, 'f', .5); grime.rect(5, 7, 4, 2, 'g', .4);
  bake('tile_grime', grime, { tag: 'ground' });

  /* ---- water & drainage furniture --------------------------------------- */
  bake('tile_manhole', art([
    '3333333333333333',
    '3333777777773333',
    '3337988889997333',
    '3379888888899733',
    '3798887788889973',
    '3988877777888893',
    '3988777777788893',
    '3987777777778893',
    '3987777777778893',
    '3988777777788893',
    '3988877777888893',
    '3798887788889973',
    '3379888888899733',
    '3337988889997333',
    '3333777777773333',
    '3333333333333333']), { tag: 'ground' });

  bake('tile_drain', art([
    '9999999999999999',
    '9999999999999999',
    '9777777777777779',
    '9722222222222279',
    '9711111111111179',
    '9722222222222279',
    '9711111111111179',
    '9722222222222279',
    '9711111111111179',
    '9777777777777779',
    '9999999999999999',
    '99999a9999a99999',
    '9999999999999999',
    '9999999999999999',
    '9999999999999999',
    '9999999999999999']), { tag: 'ground' });

  /* puddles: pixel reflections, never smooth mirrors */
  const puddle = (seed, tint) => {
    const p = asphalt(seed, true), r = mulberry(seed + 5);
    const cx = 8, cy = 8;
    for (let y = 2; y < 14; y++) for (let x = 1; x < 15; x++) {
      const d = Math.abs(x - cx) * .8 + Math.abs(y - cy) * 1.15 + r() * 1.4;
      if (d < 6.2) p.set(x, y, '4');
      if (d < 4.4) p.set(x, y, '5');
    }
    // banded reflection of whatever neon is overhead
    p.rect(5, 6, 5, 1, tint, .55);
    p.rect(6, 8, 3, 1, tint, .35);
    p.rect(5, 10, 4, 1, tint, .22);
    p.hline(3, 4, 9, '6', .4);
    return p;
  };
  bake('tile_puddle_cyan', puddle(23, 'k'), { tag: 'ground' });
  bake('tile_puddle_magenta', puddle(41, 's'), { tag: 'ground' });
  bake('tile_puddle_amber', puddle(59, 'y'), { tag: 'ground' });
  bake('tile_puddle_plain', puddle(67, '6'), { tag: 'ground' });

  /* ---- park ------------------------------------------------------------- */
  const grass = (seed) => {
    const p = new Pix(16, 16), r = mulberry(seed);
    p.rect(0, 0, 16, 16, 'J');
    for (let i = 0; i < 70; i++) { const v = r(); p.set((r() * 16) | 0, (r() * 16) | 0, v < .55 ? 'K' : (v < .9 ? 'J' : 'L')); }
    for (let i = 0; i < 5; i++) { const x = (r() * 15) | 0, y = (r() * 14) | 0; p.set(x, y, 'L'); p.set(x, y + 1, 'K'); }
    return p;
  };
  bake('tile_grass', grass(2), { tag: 'ground' });
  bake('tile_grass_b', grass(88), { tag: 'ground' });
  const path = (seed) => {
    const p = new Pix(16, 16), r = mulberry(seed);
    p.rect(0, 0, 16, 16, 'Q');
    for (let i = 0; i < 40; i++) { const v = r(); p.set((r() * 16) | 0, (r() * 16) | 0, v < .5 ? '7' : (v < .85 ? 'R' : 'Q')); }
    return p;
  };
  bake('tile_park_path', path(6), { tag: 'ground' });

  /* ---- canal ------------------------------------------------------------ */
  /* Frequencies are integer multiples of 2*PI/16 so the swell wraps exactly
     at the tile edge and the canal never shows a seam. */
  const K = Math.PI * 2 / 16;
  const water = (phase) => {
    const p = new Pix(16, 16);
    const ph = phase * Math.PI / 2;
    p.rect(0, 0, 16, 16, 'N');
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const w = Math.sin(K * x + K * 2 * y + ph) + .7 * Math.sin(K * 2 * x - K * y - ph * .6);
      if (w > .45) p.set(x, y, 'O');
      if (w > 1.15) p.set(x, y, 'P');
      // one crest gets a cold specular dash, the only bright pixel in the canal
      if (w > 1.62) p.set(x, y, 'i', .8);
    }
    return p;
  };
  bakeStrip('tile_water', [water(0), water(1), water(2), water(3)], { tag: 'ground' });

  const quay = (seed) => {
    const p = new Pix(16, 16), r = mulberry(seed);
    p.rect(0, 0, 16, 16, 'Q');
    for (let i = 0; i < 30; i++) p.set((r() * 16) | 0, (r() * 16) | 0, r() < .5 ? '7' : 'R');
    p.hline(0, 0, 16, '1', .8); p.hline(0, 5, 16, '1', .7); p.hline(0, 10, 16, '1', .7); p.hline(0, 15, 16, '1', .5);
    p.hline(0, 1, 16, 'R', .3); p.hline(0, 6, 16, 'R', .3); p.hline(0, 11, 16, 'R', .3);
    return p;
  };
  bake('tile_quay', quay(12), { tag: 'ground' });
  bake('tile_quay_b', quay(64), { tag: 'ground' });

  const quayEdge = quay(12);
  quayEdge.rect(0, 13, 16, 3, '7'); quayEdge.hline(0, 13, 16, '9'); quayEdge.hline(0, 15, 16, '0');
  bake('tile_quay_edge', quayEdge, { tag: 'ground' });

  /* ---- level changes ---------------------------------------------------- */
  const stairs = new Pix(16, 16);
  stairs.rect(0, 0, 16, 16, '8');
  for (let i = 0; i < 4; i++) { stairs.rect(0, i * 4, 16, 3, '9'); stairs.hline(0, i * 4, 16, 'b', .6); stairs.hline(0, i * 4 + 3, 16, '7'); }
  bake('tile_stairs', stairs, { tag: 'ground' });

  const ramp = new Pix(16, 16);
  ramp.rect(0, 0, 16, 16, '9');
  for (let y = 0; y < 16; y++) ramp.hline(0, y, 16, y < 8 ? 'a' : '8', .25);
  ramp.hline(0, 0, 16, '7', .8); ramp.hline(0, 15, 16, '7', .8);
  for (let x = 2; x < 16; x += 4) ramp.vline(x, 2, 12, 'b', .35);
  bake('tile_ramp', ramp, { tag: 'ground' });

  /* Underground entrance. A single 32x32 module: a stair-well cut into the
     pavement, hazard kerbs on both flanks, and a cyan lintel strip as the only
     bright thing on it. Each tread is darker than the one above, so the eye
     reads depth without any gradient. */
  const hatch = new Pix(32, 32), hr = mulberry(808);
  hatch.rect(0, 0, 32, 32, '9');
  for (let i = 0; i < 36; i++) hatch.set((hr() * 32) | 0, (hr() * 32) | 0, hr() < .5 ? '8' : 'a');
  hatch.rect(1, 1, 30, 30, '7'); hatch.frame(1, 1, 30, 30, 'a', .55);
  for (let y = 3; y < 29; y += 4) { hatch.rect(2, y, 2, 2, 'y', .8); hatch.rect(28, y, 2, 2, 'y', .8); }
  hatch.rect(6, 5, 20, 23, '0');
  for (let i = 0; i < 6; i++) {
    const y = 7 + i * 3.5 | 0, inset = i;
    hatch.rect(7 + inset, y, 18 - inset * 2, 3, i < 2 ? '4' : (i < 4 ? '3' : '2'));
    hatch.hline(7 + inset, y, 18 - inset * 2, '6', .5);
  }
  hatch.rect(5, 3, 22, 2, 'k'); hatch.hline(5, 5, 22, 'i');
  hatch.vline(5, 5, 23, 'i'); hatch.vline(26, 5, 23, 'i');
  hatch.rect(14, 8, 4, 1, 'l'); hatch.rect(15, 9, 2, 1, 'l');   // chevron: down
  hatch.hline(4, 29, 24, '1', .8);
  bake('tile_under_entry', hatch, { tag: 'ground' });

  /* industrial rail tracks */
  const tracks = asphalt(35, false);
  tracks.rect(0, 3, 16, 2, '8'); tracks.rect(0, 11, 16, 2, '8');
  tracks.hline(0, 3, 16, 'a', .6); tracks.hline(0, 11, 16, 'a', .6);
  for (let x = 1; x < 16; x += 5) tracks.rect(x, 2, 3, 12, '7', .5);
  bake('tile_tracks', tracks, { tag: 'ground' });
}
