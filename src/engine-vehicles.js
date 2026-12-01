"use strict";
/* engine-vehicles.js — Vehicles (vehicle_*). Needs engine-sprites.js.
   Classic script: its top-level names are globals shared with the other
   engine-*.js files, so index.html must load them in dependency order. */

/* ==========================================================================
   VEHICLES  —  vehicle_*
   Boxy top-down silhouettes. Built from rectangles on purpose: a car read
   from above is a box with a darker box on it, and pretending otherwise at
   this resolution just makes mud. Horizontal sheets face right, vertical
   sheets face down; the renderer flips for the other two headings.
   ========================================================================== */

function buildVehicles() {

  /* ---- horizontal (facing right) ---------------------------------------- */
  function carH(spec) {
    const L = spec.len, W = spec.wid || 13;
    const p = new Pix(L + 4, W + 3);
    const x0 = 2, y0 = 1;
    const { body, dark, light, accent } = spec;

    // ground shadow
    p.rect(x0, y0 + W - 1, L, 3, '0', .35);
    // chassis
    p.rect(x0, y0 + 1, L, W - 2, dark);
    p.rect(x0 + 1, y0, L - 2, W, body);
    p.rect(x0 + 1, y0 + 1, L - 2, 2, light, .6);
    p.rect(x0 + 1, y0 + W - 3, L - 2, 2, dark, .55);
    // nose taper
    p.set(x0 + 1, y0, dark); p.set(x0 + L - 2, y0, dark);
    p.set(x0 + 1, y0 + W - 1, dark); p.set(x0 + L - 2, y0 + W - 1, dark);

    // cabin
    const cx = x0 + ((spec.cabin === undefined ? 5 : spec.cabin));
    const cw = spec.cabinW || (L - 12);
    p.rect(cx, y0 + 2, cw, W - 4, '1');
    p.rect(cx + 1, y0 + 3, cw - 2, W - 6, spec.glass || '5');
    p.rect(cx + 1, y0 + 3, cw - 2, 1, spec.glass2 || '6', .8);
    // windscreen post
    p.vline(cx + cw - 3, y0 + 2, W - 4, '1', .8);

    // wheels
    if (!spec.noWheels) {
      p.rect(x0 + 2, y0, 4, 1, '0'); p.rect(x0 + L - 7, y0, 4, 1, '0');
      p.rect(x0 + 2, y0 + W - 1, 4, 1, '0'); p.rect(x0 + L - 7, y0 + W - 1, 4, 1, '0');
    }
    // roof detail
    if (spec.roofBar) { p.rect(cx + 1, y0 + 5, cw - 2, 3, spec.roofBar); p.rect(cx + 2, y0 + 6, 2, 1, 'e', .6); }
    if (spec.checker) for (let i = 0; i < L - 4; i += 4) { p.rect(x0 + 2 + i, y0 + W - 4, 2, 2, '1'); }
    if (spec.stripe) p.rect(x0 + 1, y0 + W - 5, L - 2, 1, accent, .85);
    return { p, x0, y0, L, W };
  }

  function lightsH(base, spec, on) {
    const { p, x0, y0, L, W } = base;
    if (!on) return p;
    const c = p;
    // headlights sweep forward
    c.rect(x0 + L - 2, y0 + 2, 2, 2, 'z');
    c.rect(x0 + L - 2, y0 + W - 4, 2, 2, 'z');
    for (let i = 1; i <= 5; i++) {
      c.rect(x0 + L + i, y0 + 2 - (i > 2 ? 1 : 0), 1, 2 + (i > 2 ? 2 : 0), 'y', .3 - i * .04);
      c.rect(x0 + L + i, y0 + W - 4 - (i > 2 ? 1 : 0), 1, 2 + (i > 2 ? 2 : 0), 'y', .3 - i * .04);
    }
    // tail lights
    c.rect(x0, y0 + 2, 1, 2, 'I'); c.rect(x0, y0 + W - 4, 1, 2, 'I');
    c.rect(x0 - 1, y0 + 2, 1, 2, 'H', .5); c.rect(x0 - 1, y0 + W - 4, 1, 2, 'H', .5);
    // underglow, the one cyberpunk indulgence allowed per vehicle
    if (spec.glow) c.rect(x0 + 2, y0 + W, L - 4, 1, spec.accent, .4);
    return c;
  }

  /* ---- vertical (facing down) ------------------------------------------- */
  function carV(spec) {
    const L = spec.len, W = spec.wid || 13;
    const p = new Pix(W + 3, L + 4);
    const x0 = 1, y0 = 2;
    const { body, dark, light, accent } = spec;
    p.rect(x0 + W - 1, y0, 3, L, '0', .3);
    p.rect(x0 + 1, y0, W - 2, L, dark);
    p.rect(x0, y0 + 1, W, L - 2, body);
    p.rect(x0 + 1, y0 + 1, 2, L - 2, light, .55);
    p.rect(x0 + W - 3, y0 + 1, 2, L - 2, dark, .55);
    const cy = y0 + (spec.cabin === undefined ? 5 : spec.cabin);
    const ch = spec.cabinW || (L - 12);
    p.rect(x0 + 2, cy, W - 4, ch, '1');
    p.rect(x0 + 3, cy + 1, W - 6, ch - 2, spec.glass || '5');
    p.hline(x0 + 3, cy + 1, W - 6, spec.glass2 || '6', .8);
    p.hline(x0 + 3, cy + ch - 3, W - 6, '1', .8);
    if (!spec.noWheels) {
      p.rect(x0, y0 + 2, 1, 4, '0'); p.rect(x0, y0 + L - 7, 1, 4, '0');
      p.rect(x0 + W - 1, y0 + 2, 1, 4, '0'); p.rect(x0 + W - 1, y0 + L - 7, 1, 4, '0');
    }
    if (spec.roofBar) { p.rect(x0 + 5, cy + 1, 3, ch - 2, spec.roofBar); }
    if (spec.stripe) p.vline(x0 + W - 5, y0 + 1, L - 2, accent, .85);
    return { p, x0, y0, L, W };
  }

  function lightsV(base, spec, on) {
    const { p, x0, y0, L, W } = base;
    if (!on) return p;
    p.rect(x0 + 2, y0 + L - 2, 2, 2, 'z');
    p.rect(x0 + W - 4, y0 + L - 2, 2, 2, 'z');
    for (let i = 1; i <= 5; i++) {
      p.rect(x0 + 2 - (i > 2 ? 1 : 0), y0 + L + i, 2 + (i > 2 ? 2 : 0), 1, 'y', .3 - i * .04);
      p.rect(x0 + W - 4 - (i > 2 ? 1 : 0), y0 + L + i, 2 + (i > 2 ? 2 : 0), 1, 'y', .3 - i * .04);
    }
    p.rect(x0 + 2, y0, 2, 1, 'I'); p.rect(x0 + W - 4, y0, 2, 1, 'I');
    if (spec.glow) p.vline(x0 + W, y0 + 2, L - 4, spec.accent, .4);
    return p;
  }

  const FLEET = {
    compact_car: { len: 26, wid: 13, body: '5', dark: '3', light: '6', accent: 'o', glass: '4', glow: true },
    taxi: { len: 28, wid: 13, body: 'w', dark: 'Q', light: 'x', accent: 'y', glass: '4', checker: true, roofBar: 'y', glow: true },
    delivery_van: { len: 34, wid: 14, body: '8', dark: '7', light: '9', accent: 'j', glass: '4', cabin: 4, cabinW: 8, glow: false },
    police: { len: 29, wid: 13, body: '2', dark: '1', light: '7', accent: 'n', glass: '4', stripe: true, roofBar: 'n', glow: true },
    utility: { len: 30, wid: 14, body: 'i', dark: '1', light: 'i', accent: 'k', glass: '4', stripe: true, glow: true },
  };

  for (const key in FLEET) {
    const spec = FLEET[key];
    bakeStrip('vehicle_' + key + '_right', [
      lightsH(carH(spec), spec, false),
      lightsH(carH(spec), spec, true),
    ], { ox: 2, oy: ((spec.wid || 13) + 3) >> 1, tag: 'vehicle' });
    bakeStrip('vehicle_' + key + '_down', [
      lightsV(carV(spec), spec, false),
      lightsV(carV(spec), spec, true),
    ], { ox: ((spec.wid || 13) + 3) >> 1, oy: 2, tag: 'vehicle' });
  }

  /* ---- motorcycle ------------------------------------------------------- */
  const motoH = (on) => {
    const p = new Pix(20, 11);
    p.rect(2, 8, 14, 2, '0', .35);
    p.rect(2, 3, 3, 4, '1'); p.rect(14, 3, 3, 4, '1');       // wheels
    p.rect(5, 4, 10, 3, '7');
    p.rect(6, 3, 7, 4, 'r');
    p.rect(6, 3, 7, 1, 's', .7);
    p.rect(11, 2, 3, 6, '1');                                  // rider seat block
    p.rect(9, 1, 3, 8, '4');                                   // rider
    p.rect(9, 3, 3, 3, 'f');
    p.set(10, 2, 'C');
    if (on) { p.rect(17, 4, 2, 2, 'z'); p.rect(19, 4, 1, 2, 'y', .4); p.rect(1, 4, 1, 2, 'I'); p.rect(4, 8, 11, 1, 's', .45); }
    return p;
  };
  bakeStrip('vehicle_motorcycle_right', [motoH(false), motoH(true)], { ox: 2, oy: 5, tag: 'vehicle' });

  const motoV = (on) => {
    const p = new Pix(11, 20);
    p.rect(8, 2, 2, 14, '0', .3);
    p.rect(3, 2, 4, 3, '1'); p.rect(3, 14, 4, 3, '1');
    p.rect(4, 5, 3, 10, '7');
    p.rect(3, 6, 4, 7, 'r');
    p.vline(3, 6, 7, 's', .7);
    p.rect(2, 9, 6, 3, '4');
    p.rect(3, 10, 4, 3, 'f');
    p.set(4, 9, 'C');
    if (on) { p.rect(4, 17, 2, 2, 'z'); p.rect(4, 19, 2, 1, 'y', .4); p.rect(4, 1, 2, 1, 'I'); }
    return p;
  };
  bakeStrip('vehicle_motorcycle_down', [motoV(false), motoV(true)], { ox: 5, oy: 2, tag: 'vehicle' });
}
