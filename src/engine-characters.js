"use strict";
/* engine-characters.js — Characters (player_*, npc_*): POSE skeletons, CAST colour ramps, buildChars.
   Needs engine-sprites.js.
   Classic script: its top-level names are globals shared with the other
   engine-*.js files, so index.html must load them in dependency order. */

/* ==========================================================================
   CHARACTER SYSTEM  —  player_* / npc_*
   One set of authored 16x23 poses with symbolic colour slots. Every archetype
   is the same skeleton wearing a different ramp, which is how the cast stays
   visually coherent and cheap. Feet sit on row 22; pivot is (8,23).
   ========================================================================== */

/* slot legend:  o outline  s skin  S skin shade  h hair  H hair shade
                 j jacket  J jacket shade  k jacket light  p trousers
                 P trouser shade  b boots  a neon accent  e eye/visor
                 g gear  G gear shade  w bright detail                     */

const POSE = {
  head_down: [
    '................',
    '.....oooooo.....',
    '....ohhhhhho....',
    '....ohhhhhho....',
    '....osssssso....',
    '....osesseso....',
    '....ossssSso....',
    '.....oSSSSo.....'],
  head_up: [
    '................',
    '.....oooooo.....',
    '....ohhhhhho....',
    '....ohhhhhho....',
    '....ohhhhhho....',
    '....ohhhhhho....',
    '....ohHhhHho....',
    '.....oHHHHo.....'],
  head_side: [
    '................',
    '....oooooo......',
    '...ohhhhhho.....',
    '...ohhhhsso.....',
    '...ohssseso.....',
    '...ohssSSso.....',
    '....oSSSso......',
    '....oSSSo.......'],

  torso_down: [
    '...ojjjjjjjjo...',
    '...oJkjjjjkJo...',
    '...oJjaaaajJo...',
    '...oJjjjjjjJo...',
    '...oJjjjjjjJo...',
    '...oJjjjjjjJo...',
    '....ojjjjjjo....'],
  torso_up: [
    '...ojjjjjjjjo...',
    '...oJjjjjjjJo...',
    '...oJjgggjjJo...',
    '...oJjgggjjJo...',
    '...oJjGGGjjJo...',
    '...oJjjjjjjJo...',
    '....ojjjjjjo....'],
  torso_side: [
    '..ogjjjjjjo.....',
    '..ogjjkjjjo.....',
    '..ogjjaajjo.....',
    '..ogjjjjjjo.....',
    '..oGjjjjjjo.....',
    '...ojjjjjo......',
    '...ojjjjjo......'],
  /* reaching out — used for the interact beat */
  torso_reach_down: [
    '...ojjjjjjjjo...',
    '...oJkjjjjkJo...',
    '...oJjaaaajJo...',
    '...oJjjjjjjjos..',
    '...oJjjjjjjoS...',
    '...oJjjjjjjJo...',
    '....ojjjjjjo....'],
  torso_reach_side: [
    '..ogjjjjjjo.....',
    '..ogjjkjjjo.....',
    '..ogjjaajjossss.',
    '..ogjjjjjjoSSSS.',
    '..oGjjjjjjo.....',
    '...ojjjjjo......',
    '...ojjjjjo......'],

  legs_front_stand: [
    '....oppppppo....',
    '....oppppppo....',
    '....oppppppo....',
    '....opPooPpo....',
    '....opPooPpo....',
    '....opPooPpo....',
    '....obboobbo....',
    '...obbboobbbo...'],
  legs_front_stepA: [
    '....oppppppo....',
    '....oppppppo....',
    '....oppppppo....',
    '...opPooPpo.....',
    '...opPooPpo.....',
    '...opPooPpo.....',
    '...obboobbo.....',
    '..obbboobbbo....'],
  legs_front_stepB: [
    '....oppppppo....',
    '....oppppppo....',
    '....oppppppo....',
    '.....opPooPpo...',
    '.....opPooPpo...',
    '.....opPooPpo...',
    '.....obboobbo...',
    '....obbboobbbo..'],
  legs_side_stand: [
    '...opppppo......',
    '...opppppo......',
    '...opppppo......',
    '...opPPpo.......',
    '...opPPpo.......',
    '...opPPpo.......',
    '...obbbbo.......',
    '..obbbbbbo......'],
  legs_side_stepA: [
    '...opppppo......',
    '...opppppo......',
    '...opppppo......',
    '..opPPpPpo......',
    '..opPo.Ppo......',
    '..opPo.Ppo......',
    '..obbo.bbo......',
    '.obbbo.obbbo....'],
  legs_side_stepB: [
    '...opppppo......',
    '...opppppo......',
    '...opppppo......',
    '...opPpPPpo.....',
    '...opP.oPpo.....',
    '...opP.oPpo.....',
    '...obb.obbo.....',
    '..obbbo.obbbo...'],
};

/* colour ramps. The rule across the cast: one neon accent each, never two,
   so nobody out-shouts the signage. */
/* Values matter more than hues here. Trousers sit two ramp steps above the
   outline and boots sit one below them, otherwise the whole lower half turns
   into a single dark blob at this size. */
const CAST = {
  player: { name: 'OPERATOR', o: '0', s: 'C', S: 'B', h: '6', H: '4', j: '5', J: '3', k: '6', p: '9', P: '7', b: '1', a: 'k', e: 'l', g: '4', G: '2', w: 'e' },
  worker: { name: 'STREET WORKER', o: '0', s: 'B', S: 'A', h: 'F', H: '0', j: 'x', J: 'w', k: 'y', p: '8', P: '7', b: '1', a: 'z', e: '1', g: '9', G: '8' },
  hacker: { name: 'HACKER', o: '0', s: 'D', S: 'C', h: 'g', H: 'f', j: 'h', J: 'f', k: 'q', p: '7', P: '1', b: '0', a: 'v', e: 'v', g: 'g', G: 'f' },
  technician: { name: 'TECHNICIAN', o: '0', s: 'C', S: 'A', h: 'G', H: 'F', j: 'j', J: 'i', k: 'k', p: 'i', P: '1', b: '7', a: 'k', e: 'l', g: '9', G: '8' },
  shopkeeper: { name: 'SHOPKEEPER', o: '0', s: 'D', S: 'C', h: 'd', H: 'a', j: 'a', J: '8', k: 'b', p: '8', P: '7', b: '1', a: 'y', e: '1', g: '9', G: '8' },
  corporate: { name: 'CORPORATE', o: '0', s: 'E', S: 'D', h: 'F', H: '0', j: '6', J: '4', k: 'o', p: '5', P: '3', b: '0', a: 'n', e: 'o', g: '5', G: '3' },
  punk: { name: 'STREET PUNK', o: '0', s: 'C', S: 'B', h: 's', H: 'r', j: '8', J: '7', k: '9', p: '7', P: '1', b: '0', a: 's', e: 't', g: '8', G: '7' },
  courier: { name: 'COURIER', o: '0', s: 'B', S: 'A', h: 'F', H: '0', j: '8', J: '7', k: '9', p: '7', P: '2', b: '1', a: 'y', e: 'y', g: 'x', G: 'w' },
  bartender: { name: 'BARTENDER', o: '0', s: 'C', S: 'A', h: 'F', H: '0', j: 'H', J: '7', k: 'I', p: '7', P: '1', b: '0', a: 'y', e: '1', g: '7', G: '1' },
  mechanic: { name: 'MECHANIC', o: '0', s: 'B', S: 'A', h: 'G', H: 'F', j: 'S', J: 'R', k: 'S', p: 'R', P: 'Q', b: '1', a: 'x', e: '1', g: '9', G: '8' },
  security: { name: 'SECURITY', o: '0', s: 'A', S: '7', h: 'F', H: '0', j: '8', J: '7', k: '9', p: '8', P: '7', b: '0', a: 'I', e: 'I', g: '8', G: '7' },
  locksmith: { name: 'THE LOCKSMITH', o: '0', s: 'C', S: 'A', h: 'c', H: '9', j: 'h', J: 'g', k: 'q', p: '7', P: '1', b: '1', a: 'k', e: 'l', g: 'g', G: 'f' },
};

/* Rim light. In a city lit only by signage every figure catches a cold edge
   on one side. One pixel of it is the difference between a readable
   silhouette and a smudge, and it costs nothing at runtime. */
function rimLight(p, ch, alpha) {
  const orig = new Uint8ClampedArray(p.data);
  const solid = (x, y) => (x >= 0 && y >= 0 && x < p.w && y < p.h && orig[(y * p.w + x) * 4 + 3] > 0);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    if (!solid(x, y)) continue;
    if (!solid(x - 1, y) || !solid(x, y - 1)) p.set(x, y, ch, alpha);
  }
  return p;
}

function compose(head, torso, legs, bob) {
  const rows = [];
  for (let i = 0; i < bob; i++) rows.push('................');
  head.forEach(r => rows.push(r));
  torso.forEach(r => rows.push(r));
  legs.forEach(r => rows.push(r));
  while (rows.length < 23) rows.push('................');
  return rows.slice(0, 23);
}

function buildChars() {
  for (const key in CAST) {
    const ramp = CAST[key];
    const make = (rows) => rimLight(art(rows, ramp), key === 'player' ? 'l' : 'o', key === 'player' ? .26 : .18);
    const prefix = key === 'player' ? 'player' : 'npc_' + key;

    /* idle: two frames, a single pixel of breathing */
    ['down', 'up', 'side'].forEach(dir => {
      const head = POSE['head_' + dir], torso = POSE['torso_' + dir];
      const legs = POSE[dir === 'side' ? 'legs_side_stand' : 'legs_front_stand'];
      bakeStrip(prefix + '_idle_' + dir, [
        make(compose(head, torso, legs, 0)),
        make(compose(head, torso, legs, 1)),
      ], { ox: 8, oy: 23, tag: 'character' });
    });

    /* walk: contact, pass, contact, pass */
    ['down', 'up'].forEach(dir => {
      const head = POSE['head_' + dir], torso = POSE['torso_' + dir];
      bakeStrip(prefix + '_walk_' + dir, [
        make(compose(head, torso, POSE.legs_front_stand, 0)),
        make(compose(head, torso, POSE.legs_front_stepA, 1)),
        make(compose(head, torso, POSE.legs_front_stand, 0)),
        make(compose(head, torso, POSE.legs_front_stepB, 1)),
      ], { ox: 8, oy: 23, tag: 'character' });
    });
    bakeStrip(prefix + '_walk_side', [
      make(compose(POSE.head_side, POSE.torso_side, POSE.legs_side_stand, 0)),
      make(compose(POSE.head_side, POSE.torso_side, POSE.legs_side_stepA, 1)),
      make(compose(POSE.head_side, POSE.torso_side, POSE.legs_side_stand, 0)),
      make(compose(POSE.head_side, POSE.torso_side, POSE.legs_side_stepB, 1)),
    ], { ox: 8, oy: 23, tag: 'character' });

    /* interact */
    bakeStrip(prefix + '_interact_down', [
      make(compose(POSE.head_down, POSE.torso_reach_down, POSE.legs_front_stand, 0)),
    ], { ox: 8, oy: 23, tag: 'character' });
    bakeStrip(prefix + '_interact_side', [
      make(compose(POSE.head_side, POSE.torso_reach_side, POSE.legs_side_stand, 0)),
    ], { ox: 8, oy: 23, tag: 'character' });
  }

  /* the player also sprints: same cycle, leaning one pixel into the run */
  const lean = (rows) => {
    const out = rows.slice();
    for (let i = 0; i < 15; i++) out[i] = out[i].slice(1) + '.';
    return out;
  };
  const ramp = CAST.player;
  const run = (rows) => rimLight(art(lean(rows), ramp), 'l', .3);
  ['down', 'up'].forEach(dir => {
    const head = POSE['head_' + dir], torso = POSE['torso_' + dir];
    bakeStrip('player_sprint_' + dir, [
      run(compose(head, torso, POSE.legs_front_stepA, 1)),
      run(compose(head, torso, POSE.legs_front_stepB, 0)),
    ], { ox: 8, oy: 23, tag: 'character' });
  });
  bakeStrip('player_sprint_side', [
    run(compose(POSE.head_side, POSE.torso_side, POSE.legs_side_stepA, 1)),
    run(compose(POSE.head_side, POSE.torso_side, POSE.legs_side_stepB, 0)),
  ], { ox: 8, oy: 23, tag: 'character' });

  /* soft contact shadow, shared by everything that stands up */
  const sh = new Pix(14, 6);
  for (let y = 0; y < 6; y++) for (let x = 0; x < 14; x++) {
    const d = Math.abs(x - 6.5) / 7 + Math.abs(y - 2.5) / 3;
    if (d < 1) sh.set(x, y, '0', d < .6 ? .45 : .22);
  }
  bake('fx_shadow', sh, { ox: 7, oy: 5, tag: 'fx' });
}
