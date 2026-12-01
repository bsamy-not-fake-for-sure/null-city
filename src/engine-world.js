"use strict";
/* engine-world.js — District generator: map constants, makeWorld, collision (tileSolid, findOpen)
   and the walkability audit. Needs engine-sprites.js (TILE).
   Classic script: its top-level names are globals shared with the other
   engine-*.js files, so index.html must load them in dependency order. */

/* ==========================================================================
   DISTRICT GENERATOR
   A district is assembled from road rectangles, block rectangles and a
   building packer. Nothing decorative is ever allowed to become a collider,
   and the result is flood-filled at build time to prove every point of
   interest can still be reached on foot.
   ========================================================================== */

const MW = 120, MH = 84;                     // tiles
const PW = MW * TILE, PH = MH * TILE;        // 1920 x 1344 px

const G = {
  SIDEWALK: 0, ROAD: 1, ROADWET: 2, CROSS: 3, PLAZA: 4, ALLEY: 5,
  GRASS: 6, PATH: 7, QUAY: 8, WATER: 9, BUILDING: 10, TRACKS: 11, UNDER: 12, STAIRS: 13, RAMP: 14,
};
const WALKABLE = { 0: 1, 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1, 11: 1, 12: 1, 13: 1, 14: 1 };

const D_NONE = 0, D_MANHOLE = 1, D_DRAIN = 2, D_PUDDLE = 3, D_GRIME = 4, D_DASH_H = 5, D_DASH_V = 6, D_CRACK = 7;

/* Each district is the same city grammar read with a different accent and a
   different mix of tenants, so switching chapters actually changes the place
   instead of just recolouring a HUD. */
const DISTRICT_ART = {
  streets: {
    poi: [['tech', 'Tech row'], ['bar', 'Neon bar'], ['cafe', 'Café corner'], ['workshop', 'Workshop lane'], ['konbini', '24H konbini']],
    seed: 1207, accent: 'k', accent2: 's', lamp: 'y',
    mix: ['apartment', 'apartment', 'shop', 'konbini', 'cafe', 'tech', 'bar', 'workshop'],
    park: true, canal: true, industrial: true, rain: 1, litWindows: .28,
    signs: ['neon_kanji', 'neon_bar', 'neon_arrow', 'neon_stripe'],
  },
  corporation: {
    poi: [['office', 'Corporate tower'], ['tech', 'Research annex'], ['cafe', 'Atrium café']],
    seed: 3313, accent: 'q', accent2: 'o', lamp: 'o',
    mix: ['office', 'office', 'office', 'tech', 'cafe', 'apartment'],
    park: false, canal: true, industrial: false, rain: .6, litWindows: .52,
    signs: ['neon_stripe', 'neon_bars', 'neon_circle'],
  },
  soc: {
    poi: [['tech', 'Operations centre'], ['office', 'Analyst offices'], ['warehouse', 'Evidence depot']],
    seed: 5051, accent: 'o', accent2: 'k', lamp: 'o',
    mix: ['office', 'tech', 'tech', 'industrial', 'warehouse', 'workshop'],
    park: false, canal: false, industrial: true, rain: .8, litWindows: .4,
    signs: ['neon_stripe', 'neon_arrow', 'neon_diamond'],
  },
  mind: {
    poi: [['bar', 'Confessional bar'], ['cafe', 'Whisper café'], ['shop', 'Rumour market']],
    seed: 7717, accent: 'y', accent2: 't', lamp: 'y',
    mix: ['cafe', 'bar', 'apartment', 'shop', 'konbini', 'apartment'],
    park: true, canal: true, industrial: false, rain: .45, litWindows: .6,
    signs: ['neon_circle', 'neon_bar', 'neon_kanji'],
  },
  undercity: {
    poi: [['bar', 'Back-room bar'], ['workshop', 'Chop shop'], ['warehouse', 'Cold storage']],
    seed: 9109, accent: 's', accent2: 'v', lamp: 'x',
    mix: ['industrial', 'warehouse', 'workshop', 'bar', 'industrial', 'warehouse'],
    park: false, canal: true, industrial: true, rain: 1.3, litWindows: .14,
    signs: ['neon_bar', 'neon_diamond', 'neon_bars'],
  },
  void: {
    poi: [['office', 'Empty offices'], ['tech', 'Dead terminal']],
    seed: 11113, accent: 'e', accent2: 'q', lamp: 'd',
    mix: ['office', 'apartment', 'tech', 'office'],
    park: false, canal: false, industrial: false, rain: .25, litWindows: .06,
    signs: ['neon_stripe'],
  },
};

// Assign 50 reference storefronts without nearby duplicates. Named venues keep
// a thematically appropriate exterior; the other IDs are each used once before
// another facade is reused, and reuse is placed as far away as possible.
const VENUE_FACADES={
  '52,40':38, // MARA / WORKSHOP
  '64,37':4,  // MIDNIGHT RAMEN / diner
  '73,37':41,// apartments
  '41,37':21,// data office / radio building
  '65,47':29,// NEON THREAD / clothing
  '53,34':14,'39,44':43,'53,48':23,'73,46':22,
};
function assignFacadeArt(W){
 const used=new Set(),prior=[];
 for(const b of W.buildings){
   const id=VENUE_FACADES[`${b.x},${b.y}`];
   if(W.id==='streets'&&id){b.facadeId=id;used.add(id);prior.push(b);}
 }
 const unused=Array.from({length:50},(_,i)=>i+1).filter(i=>!used.has(i));
 // An order based on geographic tiles distributes eye-catching storefronts.
 const remaining=W.buildings.filter(b=>!b.facadeId).sort((a,b)=>a.y-b.y||a.x-b.x);
 for(const b of remaining){
   if(unused.length){
     const n=(b.x*37+b.y*19+b.seed)>>>0;
     const i=n%unused.length;
     b.facadeId=unused.splice(i,1)[0];
   }else{
     // If the district contains more than 50 buildings, the repeated facade
     // must be far from its previous copy, not in the next shop window.
     let best=1,bestScore=-Infinity;
     for(let id=1;id<=50;id++){
       const copies=prior.filter(p=>p.facadeId===id);
       const score=copies.length?Math.min(...copies.map(p=>Math.hypot((b.x-p.x)*1.3,b.y-p.y))):1000;
       const jitter=hash2(b.x,b.y,id)*.1;
       if(score+jitter>bestScore){best=id;bestScore=score+jitter;}
     }
     b.facadeId=best;
   }
   prior.push(b);
 }
}

function makeWorld(districtId) {
  if(typeof Minipixel!=="undefined")return Minipixel.get().world(districtId);
  const cfg = DISTRICT_ART[districtId] || DISTRICT_ART.streets;
  const rnd = mulberry(cfg.seed);
  const W = {
    cfg, id: districtId, w: MW, h: MH,
    ground: new Uint8Array(MW * MH),
    solid: new Uint8Array(MW * MH),
    vary: new Uint8Array(MW * MH),
    decal: new Uint8Array(MW * MH),
    buildings: [], props: [], lights: [], pois: [], signs: [],
    lanes: [], spawn: { x: 58 * TILE, y: 40 * TILE },
  };
  const idx = (x, y) => y * MW + x;
  const set = (x, y, g) => { if (x >= 0 && y >= 0 && x < MW && y < MH) W.ground[idx(x, y)] = g; };
  const fill = (x, y, w, h, g) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, g); };
  const get = (x, y) => (x < 0 || y < 0 || x >= MW || y >= MH) ? G.BUILDING : W.ground[idx(x, y)];

  /* ---- 1. pavement everywhere, then cut the streets into it -------------- */
  fill(0, 0, MW, MH, G.SIDEWALK);
  for (let i = 0; i < MW * MH; i++) W.vary[i] = (rnd() * 3) | 0;

  const roads = [
    { x: 0, y: 16, w: MW, h: 5, dir: 'h' },     // north avenue
    { x: 0, y: 58, w: MW, h: 5, dir: 'h' },     // south avenue
    { x: 7, y: 0, w: 5, h: 76, dir: 'v' },
    { x: 30, y: 0, w: 5, h: 76, dir: 'v' },
    { x: 88, y: 0, w: 5, h: 76, dir: 'v' },
    { x: 110, y: 0, w: 5, h: 76, dir: 'v' },
    { x: 56, y: 0, w: 6, h: 35, dir: 'v' },     // central axis into the plaza
    { x: 56, y: 51, w: 6, h: 8, dir: 'v' },     // plaza south exit
    { x: 33, y: 41, w: 6, h: 6, dir: 'h' },     // plaza west exit
    { x: 81, y: 41, w: 8, h: 6, dir: 'h' },     // plaza east exit
  ];
  roads.forEach(r => { fill(r.x, r.y, r.w, r.h, G.ROAD); W.lanes.push(r); });

  /* lane markings down the middle of the two avenues and the long streets */
  const mark = (r) => {
    if (r.dir === 'h' && r.h >= 5) {
      const my = r.y + ((r.h / 2) | 0);
      for (let x = r.x; x < r.x + r.w; x += 2) if (get(x, my) === G.ROAD) W.decal[idx(x, my)] = D_DASH_H;
    } else if (r.dir === 'v' && r.w >= 5 && r.h > 20) {
      const mx = r.x + ((r.w / 2) | 0);
      for (let y = r.y; y < r.y + r.h; y += 2) if (get(mx, y) === G.ROAD) W.decal[idx(mx, y)] = D_DASH_V;
    }
  };
  roads.forEach(mark);

  /* ---- 2. landmarks ------------------------------------------------------ */
  fill(38, 34, 44, 18, G.PLAZA);                       // central plaza
  for (let y = 37; y < 50; y += 4) for (let x = 42; x < 78; x += 6) W.vary[idx(x, y)] = 3;

  if (cfg.park) { fill(14, 0, 15, 15, G.GRASS); fill(20, 0, 3, 15, G.PATH); fill(14, 7, 15, 3, G.PATH); }
  if (cfg.canal) {
    fill(0, 70, MW, 6, G.QUAY);
    fill(0, 76, MW, 8, G.WATER);
    for (let x = 0; x < MW; x++) for (let y = 76; y < MH; y++) W.solid[idx(x, y)] = 1;
  } else {
    fill(0, 70, MW, 14, G.SIDEWALK);
  }
  if (cfg.industrial) { fill(36, 66, 44, 2, G.TRACKS); }

  /* ---- 3. crossings wherever a street meets an avenue -------------------- */
  const crossAt = (x, y, w, h, vert) => {
    // Derive the crossing span from the actual carriageway, including six-tile roads.
    const isRoad=(xx,yy)=>[G.ROAD,G.ROADWET,G.CROSS].includes(get(xx,yy));
    const paint=(xx,yy)=>{if(isRoad(xx,yy)){set(xx,yy,G.CROSS);W.decal[idx(xx,yy)]=D_NONE;W.vary[idx(xx,yy)]=vert?1:0;}};
    for(let line=0;line<(vert?h:w);line++){
      const fixed=(vert?y:x)+line,initial=vert?x:y,length=vert?w:h;
      let lo=initial,hi=initial+length-1;
      const roadAt=n=>vert?isRoad(n,fixed):isRoad(fixed,n);
      while(lo>0&&roadAt(lo-1))lo--;
      while(hi<(vert?MW:MH)-1&&roadAt(hi+1))hi++;
      // Do not turn the entire length of an intersecting avenue into a crossing.
      if(hi-lo>14){lo=initial;hi=initial+length-1;}
      for(let n=lo;n<=hi;n++)vert?paint(n,fixed):paint(fixed,n);
    }
  };
  [7, 30, 56, 88, 110].forEach(vx => { crossAt(vx, 14, 5, 2, true); crossAt(vx, 21, 5, 2, true); crossAt(vx, 56, 5, 2, true); crossAt(vx, 63, 5, 2, true); });
  [16, 58].forEach(hy => { crossAt(5, hy, 2, 5, false); crossAt(35, hy, 2, 5, false); crossAt(93, hy, 2, 5, false); });

  /* ---- 4. blocks -> buildings ------------------------------------------- */
  /* A block is packed with modular footprints that always leave a two-tile
     pavement collar plus alleys, so the street network can never be sealed. */
  function packBlock(bx, by, bw, bh, opts) {
    opts = opts || {};
    let inX = bx + 1, inY = by + 1, inW = bw - 2, inH = bh - 2;
    if (inW < 4 || inH < 4) return;
    // Split long strips into compact aligned shop rows. The previous random
    // branch produced 35-tile-high, 5-tile-wide stretched facades and empty lots.
    // A one-tile lane stays walkable all the way across the block.
    if(inH>12){
      const cut=by+1+Math.min(10,Math.max(7,Math.floor(inH/2)));
      fill(bx,cut,bw,1,G.ALLEY);
      packBlock(bx,by,bw,cut-by+1,opts);
      packBlock(bx,cut,bw,by+bh-cut,opts);
      return;
    }
    const cols = [];
    let x = inX;
    while (x < inX + inW) {
      const remain = inX + inW - x;
      if (remain < 4) break;
      let cw = 5 + ((rnd() * 5) | 0);
      if (remain - cw < 5) cw = remain;
      cols.push({ x, w: cw });
      x += cw;
      if (x < inX + inW - 6 && rnd() < .13) { fill(x, by, 1, bh, G.ALLEY); x += 1; }  // narrower service path
    }
    cols.forEach(c => addBuilding(c.x, inY, c.w, inH, opts));
  }

  function addBuilding(x, y, w, h, opts) {
    if (w < 4 || h < 4) return;
    const type = opts.types[(rnd() * opts.types.length) | 0];
    const b = {
      x, y, w, h, type, seed: (rnd() * 1e6) | 0,
      roofFam: BUILD_TYPES[type].roof,
      lit: [], gear: [], sign: null, door: null,
    };
    const r = mulberry(b.seed);
    // ground floor layout: one door, the rest shutters / sign bands / windows
    r(); // retain deterministic random stream for existing city layouts
    const doorAt = Math.floor(w/2);
    b.door = { x: x + doorAt, y: y + h - 1 };
    for (let i = 0; i < w; i++) {
      for (let j = 0; j < 2; j++) {
        const fy = y + h - 1 - j;
        if (j === 0 && i === doorAt) continue;
        if (r() < cfg.litWindows) b.lit.push({ x: x + i, y: fy, alt: r() < .3 });
      }
    }
    // upper floors
    for (let j = 2; j < h - 1; j++) for (let i = 0; i < w; i++) {
      if (r() < cfg.litWindows * .8) b.lit.push({ x: x + i, y: y + h - 1 - j, alt: r() < .3, roof: true });
    }
    // Rooftop kit. Each piece takes its own tile so units never stack on top of
    // one another, and only interior tiles are used so nothing sits on the
    // parapet. The count scales with roof area: a big flat roof with one vent
    // on it reads as an empty rectangle, not a building.
    const gearPool = ['roof_ac', 'roof_tank', 'roof_vent', 'roof_skylight', 'roof_pipes', 'roof_antenna', 'roof_ac', 'roof_vent'];
    const count = Math.max(1, Math.min(9, Math.round((w * h) / 14)));
    const taken = new Set();
    for (let i = 0; i < count; i++) {
      const gx = x + 1 + ((r() * Math.max(1, w - 2)) | 0);
      const gy = y + 1 + ((r() * Math.max(1, h - 3)) | 0);
      const key = gx + ':' + gy;
      if (taken.has(key)) continue;
      taken.add(key);
      b.gear.push({ k: gearPool[(r() * gearPool.length) | 0], x: gx, y: gy });
    }
    // signage: only some buildings get one, and only on a street-facing wall
    if (type !== 'apartment' && r() < .34 && h >= 6) {
      const kind = cfg.signs[(r() * cfg.signs.length) | 0];
      const sx = x * TILE + ((w * TILE) >> 1);
      const sy = (y + h - 2) * TILE - 4;
      b.sign = { kind, x: sx, y: sy, phase: r() * 10, blink: r() < .35 };
      W.signs.push(b.sign);
      W.lights.push({ x: sx, y: sy + 6, r: 26, c: kind === 'neon_bar' ? cfg.accent2 : cfg.accent, a: .85, kind: 'neon', phase: b.sign.phase, blink: b.sign.blink });
    }
    fill(x, y, w, h, G.BUILDING);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) W.solid[idx(x + i, y + j)] = 1;
    // lit windows on the ground floor spill onto the pavement
    b.lit.forEach(l => { if (!l.roof && rnd() < .5) W.lights.push({ x: l.x * TILE + 8, y: l.y * TILE + 18, r: 17, c: cfg.lamp, a: .5, kind: 'window' }); });
    W.buildings.push(b);
    return b;
  }

  const mix = cfg.mix;
  const blocks = [
    [0, 0, 7, 16], [12, 0, 18, 16], [35, 0, 21, 16], [62, 0, 26, 16], [93, 0, 17, 16], [115, 0, 5, 16],
    [0, 21, 7, 37], [12, 21, 18, 37], [35, 21, 21, 13], [62, 21, 26, 13], [93, 21, 17, 37], [115, 21, 5, 37],
    [35, 52, 21, 6], [62, 52, 26, 6],
    [0, 63, 7, 7], [12, 63, 18, 7], [35, 63, 21, 7], [62, 63, 26, 7], [93, 63, 17, 7], [115, 63, 5, 7],
  ];
  blocks.forEach(([bx, by, bw, bh]) => {
    if (cfg.park && bx === 12 && by === 0) return;               // the park owns this block
    const industrialBand = by >= 63;
    const types = industrialBand && cfg.industrial ? ['warehouse', 'industrial', 'workshop'] : mix;
    packBlock(bx, by, bw, bh, { types });
  });

  // Authored market square: small businesses make the first chapter a place.
  if (districtId === 'streets') {
    addBuilding(52, 40, 6, 6, {types:['workshop']});
    addBuilding(64, 37, 7, 6, {types:['cafe']});
    addBuilding(73, 37, 6, 5, {types:['apartment']});
    addBuilding(41, 37, 6, 5, {types:['tech']});
    addBuilding(65, 47, 6, 4, {types:['konbini']});
    // SIGNAL LOST: split the empty plaza into walkable market lanes.
    addBuilding(53, 34, 5, 4, {types:['apartment']});
    addBuilding(39, 44, 4, 6, {types:['warehouse']});
    addBuilding(53, 48, 4, 4, {types:['shop']});
    addBuilding(73, 46, 4, 4, {types:['office']});
    // Fill two formerly oversized tree clearings with small attached storefronts.
    // Do not move or obstruct the fixed mission tiles (48,44) and (46,49).
    addBuilding(47, 34, 5, 6, {types:['cafe']});
    addBuilding(48, 47, 4, 4, {types:['apartment']});
    // Connected market crossroads; retain all collision footprints and quest coordinates.
    for(let y=34;y<52;y++)for(let x=38;x<82;x++)if(get(x,y)!==G.BUILDING&&((x>=59&&x<=62)||(y>=43&&y<=45))){set(x,y,G.ROAD);W.decal[idx(x,y)]=(x===60&&y%3===0)?D_DASH_V:(y===44&&x%3===0)?D_DASH_H:D_NONE;}
    crossAt(59,46,4,2,true);crossAt(59,39,4,2,true);crossAt(57,43,2,3,false);crossAt(63,43,2,3,false);
    W.parks=[{x:47,y:34,w:5,h:7},{x:44,y:46,w:8,h:6},{x:78,y:46,w:4,h:6}];
    for(const park of W.parks)for(let y=park.y;y<park.y+park.h;y++)for(let x=park.x;x<park.x+park.w;x++)if(get(x,y)!==G.BUILDING){const path=x===park.x+Math.floor(park.w/2)||y===park.y+Math.floor(park.h/2);set(x,y,path?G.PATH:G.GRASS);W.decal[idx(x,y)]=D_NONE;}

  }

  if(districtId!=='streets'){
    // A central civic axis joins two perimeter streets; side blocks retain alleys.
    addBuilding(53,34,14,10,{types:[districtId==='mind'?'cafe':districtId==='soc'?'tech':'office']});
    addBuilding(40,37,8,7,{types:['apartment']});addBuilding(73,37,8,7,{types:['office']});
    addBuilding(41,48,9,4,{types:['shop']});addBuilding(71,48,9,4,{types:['workshop']});
    fill(58,44,6,8,G.ROAD);fill(38,45,44,3,G.ROAD);crossAt(58,48,6,2,true);
    W.spawn={x:60*TILE+8,y:50*TILE+13};
    W.parks=districtId==='mind'?[{x:48,y:35,w:5,h:9},{x:67,y:35,w:6,h:9}]:[{x:48,y:39,w:5,h:5}];
    for(const p of W.parks)for(let y=p.y;y<p.y+p.h;y++)for(let x=p.x;x<p.x+p.w;x++)if(get(x,y)!==G.BUILDING)set(x,y,x===p.x+2?G.PATH:G.GRASS);
  }
  /* ---- 4b. features the block packer must never be allowed to bury -------- */
  /* Streets step down to the canal quay: stairs in the middle, ramps at the
     edges so the level change is walkable however you approach it. */
  if (cfg.canal) {
    roads.filter(r => r.dir === 'v' && r.y + r.h >= 70).forEach(r => {
      for (let i = 0; i < r.w; i++) set(r.x + i, 70, (i === 0 || i === r.w - 1) ? G.RAMP : G.STAIRS);
    });
  }

  /* The underground entrance is set into the promenade as one 2x2 module. It
     used to be laid down before the packer ran, and the first building to
     land on it deleted it. */
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) set(25 + i, 71 + j, G.UNDER);
  W.hatch = { x: 26 * TILE, y: 72 * TILE - 2 };
  W.lights.push({ x: 26 * TILE, y: 71 * TILE + 10, r: 30, c: 'k', a: .9, kind: 'neon', phase: 0 });

  /* Parked vehicles are the "large object" obstacles the brief calls for.
     They take the kerb lane of the two avenues only, never a junction or a
     crossing, and each blocks nothing but the tiles it actually sits on. */
  const PARKABLE = ['compact_car', 'taxi', 'delivery_van', 'police', 'utility', 'motorcycle', 'car_b', 'car_c', 'car_d', 'car_e', 'car_f', 'taxi_b', 'van_b', 'van_c', 'moto_b', 'moto_c'].filter(k => S('vehicle_' + k + '_right'));
  const vRoads = roads.filter(r => r.dir === 'v').concat([{ x: 56, y: 58, w: 6, h: 12 }]);
  const inJunction = (x, y) => vRoads.some(r => y >= r.y - 1 && y < r.y + r.h + 1 && x >= r.x - 2 && x < r.x + r.w + 2);
  [[16, 1], [20, -1], [58, 1], [62, -1]].forEach(([ry, face]) => {
    for (let x = 3; x < MW - 6; x++) {
      if (rnd() > .085) continue;
      const kind = PARKABLE[(rnd() * PARKABLE.length) | 0];
      const spr = S('vehicle_' + kind + '_right');
      if (!spr) continue;
      const span = Math.ceil(spr.fw / TILE);
      let ok = true;
      for (let i = -1; i <= span && ok; i++) {
        if (get(x + i, ry) !== G.ROAD || W.solid[idx(x + i, ry)] || inJunction(x + i, ry)) ok = false;
      }
      if (!ok) continue;
      for (let i = 0; i < span; i++) W.solid[idx(x + i, ry)] = 1;
      const left = x * TILE + ((span * TILE - spr.fw) >> 1);
      W.props.push({
        kind: 'vehicle_' + kind + '_right', parked: true, flip: face < 0, phase: 0, anim: 0, ty: ry,
        x: face < 0 ? left + spr.fw - spr.ox - 1 : left + spr.ox, y: ry * TILE + 8,
      });
      x += span + 2;
    }
  });

  /* Cables sag across the narrow service alleys. They are overhead, so the
     renderer draws them above the player. */
  for (let y = 2; y < MH - 2; y++) for (let x = 2; x < MW - 4; x++) {
    if (get(x, y) === G.ALLEY && get(x + 1, y) === G.ALLEY && get(x - 1, y) === G.BUILDING && get(x + 2, y) === G.BUILDING && rnd() < .16) {
      W.props.push({ kind: 'prop_cable_span', x: (x + 1) * TILE, y: y * TILE + 10, phase: 0, anim: 0, ty: y, over: true });
    }
  }

  /* ---- 5. surface detail ------------------------------------------------- */
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const g = W.ground[idx(x, y)];
    if (W.decal[idx(x, y)]) continue;
    const r = rnd();
    if (g === G.ROAD || g === G.CROSS) {
      if (r < .012) W.decal[idx(x, y)] = D_MANHOLE;
      else if (r < .05) W.decal[idx(x, y)] = D_PUDDLE;
    } else if (g === G.SIDEWALK) {
      if (r < .02) W.decal[idx(x, y)] = D_DRAIN;
      else if (r < .05) W.decal[idx(x, y)] = D_CRACK;
      else if (r < .07) W.decal[idx(x, y)] = D_PUDDLE;
    } else if (g === G.ALLEY) {
      if (r < .18) W.decal[idx(x, y)] = D_GRIME;
      else if (r < .28) W.decal[idx(x, y)] = D_PUDDLE;
    } else if (g === G.PLAZA) {
      // the biggest open space in the district should also be the wettest
      if (r < .04) W.decal[idx(x, y)] = D_PUDDLE;
      else if (r < .055) W.decal[idx(x, y)] = D_DRAIN;
      else if (r < .09) W.decal[idx(x, y)] = D_CRACK;
    }
  }

  /* ---- 6. props, placed against kerbs and walls only -------------------- */
  const freeForProp = (x, y) => {
    const g = get(x, y);
    if (g !== G.SIDEWALK && g !== G.PLAZA && g !== G.GRASS && g !== G.QUAY && g !== G.ALLEY) return false;
    if (W.solid[idx(x, y)]) return false;
    return true;
  };
  /* A prop is allowed to become a collider only where there is room to walk
     around it. Counting free neighbours is a cheap way to keep street
     furniture from quietly bricking up an alley. */
  const roomAround = (x, y) => {
    let free = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= MW || ny >= MH) continue;
      if (!W.solid[idx(nx, ny)] && WALKABLE[W.ground[idx(nx, ny)]]) free++;
    }
    return free;
  };
  const addProp = (kind, x, y, opt) => {
    // Freestanding signal-like poles are removed from the city entirely.
    // Reject before creating either their sprite, collision or attached light.
    if(['prop_lamp','prop_pole','prop_sign_post'].includes(kind))return;
    opt = opt || {};
    if (!freeForProp(x, y)) return;
    if(['prop_lamp','prop_pole','prop_sign_post','prop_bollard','prop_barrier','prop_cone'].includes(kind)){
      // A tall sprite extends north of its feet. Keep its visible head off the road too.
      for(let yy=y-1;yy<=y;yy++)for(let xx=x-1;xx<=x+1;xx++)if([G.ROAD,G.ROADWET,G.CROSS].includes(get(xx,yy)))return;
      // Leave the sidewalk approaches to each zebra completely clear.
      for(let yy=y-2;yy<=y+2;yy++)for(let xx=x-2;xx<=x+2;xx++)if(get(xx,yy)===G.CROSS)return;
      if(kind==='prop_lamp'&&W.props.some(p=>p.kind==='prop_lamp'&&Math.hypot(p.x-(x*16+8),p.y-(y*16+15))<96))return;
    }
    if (opt.solid && roomAround(x, y) < 5) opt = Object.assign({}, opt, { solid: false });
    W.props.push({ kind, x: x * TILE + 8, y: y * TILE + 15, phase: rnd() * 10, anim: opt.anim || 0, ty: y });
    if (opt.solid) W.solid[idx(x, y)] = 1;
    if (opt.light) W.lights.push({ x: x * TILE + 8, y: y * TILE + 2, r: opt.light.r, c: opt.light.c, a: opt.light.a, kind: opt.light.kind || 'lamp', phase: rnd() * 10 });
  };

  /* Street lighting is derived from the map rather than hand-listed, so any
     street the generator invents gets lit automatically and no corner of the
     district can end up an unreadable black hole. */
  for (let y = 1; y < MH - 1; y++) for (let x = 1; x < MW - 1; x++) {
    const g = get(x, y);
    if (g !== G.SIDEWALK && g !== G.QUAY) continue;
    if (W.solid[idx(x, y)]) continue;
    const touchesRoad = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const n = get(x + dx, y + dy);
      return n === G.ROAD || n === G.CROSS;
    });
    if (!touchesRoad) continue;
    if ((x * 2 + y * 3) % 13 !== 0) continue;
    addProp('prop_lamp', x, y, { anim: 1, light: { r: 30, c: cfg.lamp, a: .95, kind: 'lamp' } });
  }
  // open ground away from the kerb still needs lighting: promenade, park paths
  // and the square are places people walk, not places people drive.
  for (let y = 1; y < MH - 1; y++) for (let x = 1; x < MW - 1; x++) {
    const g = get(x, y);
    if (g !== G.QUAY && g !== G.PATH && g !== G.GRASS) continue;
    if (W.solid[idx(x, y)]) continue;
    if ((x * 3 + y * 5) % 23 !== 0) continue;
    addProp('prop_lamp', x, y, { anim: 1, light: { r: 30, c: cfg.lamp, a: .9, kind: 'lamp' } });
  }
  // The plaza stays open; lighting belongs to its perimeter, not a grid of poles.

  // plaza furniture
  for (let i = 0; i < 6; i++) { addProp('prop_bench', 42 + i * 6, 36, {}); addProp('prop_bench', 42 + i * 6, 49, {}); }
  for (let i = 0; i < 5; i++) addProp('prop_planter', 44 + i * 8, 44, { solid: true });
  addProp('prop_hologram', 59, 43, { anim: 1, light: { r: 24, c: cfg.accent, a: .7, kind: 'neon' } });
  addProp('prop_ad_screen', 45, 36, { anim: 1, light: { r: 20, c: cfg.accent2, a: .7, kind: 'neon' } });
  addProp('prop_ad_screen', 74, 49, { anim: 1, light: { r: 20, c: cfg.accent, a: .7, kind: 'neon' } });

  for(const p of W.parks||[]){
    for(const [dx,dy]of [[1,1],[p.w-2,1],[1,p.h-2],[p.w-2,p.h-2]])if(get(p.x+dx,p.y+dy)===G.GRASS)addProp('prop_tree',p.x+dx,p.y+dy,{solid:true,anim:1});
    addProp('prop_bench',p.x,p.y+Math.floor(p.h/2)-1,{});
  }
  // park planting
  if (cfg.park) {
    for (let y = 1; y < 14; y += 3) for (let x = 15; x < 29; x += 3) {
      if (get(x, y) !== G.GRASS) continue;
      const r = rnd();
      if (r < .34) addProp('prop_tree', x, y, { anim: 1, solid: true });
      else if (r < .5) addProp('prop_tree_slim', x, y, { anim: 1, solid: true });
      else if (r < .68) addProp('prop_bush', x, y, {});
    }
    addProp('prop_bench', 18, 11, {}); addProp('prop_bench', 24, 11, {});

    // Boundary fence. It is solid, but it is only ever built with gaps: three
    // tiles wide where the east-west path leaves the park, and a one-tile
    // gateway between two gate posts on the south side.
    const fence = (x, y, kind) => {
      W.props.push({ kind: kind || 'prop_fence', x: x * TILE + 8, y: y * TILE + 15, phase: 0, anim: 0, ty: y });
      W.solid[idx(x, y)] = 1;
    };
    for (let y = 0; y < 15; y++) { if (y >= 7 && y <= 9) continue; fence(14, y); fence(28, y); }
    for (let x = 15; x <= 27; x++) { if (x >= 20 && x <= 22) continue; fence(x, 14); }
    fence(20, 14, 'prop_gate'); fence(22, 14, 'prop_gate');
    [[19, 15], [23, 15]].forEach(([x, y]) => addProp('prop_bollard', x, y, { light: { r: 14, c: 'k', a: .5, kind: 'neon' } }));
  }

  // marker posts around the underground entrance
  [[24, 71], [27, 71], [24, 72], [27, 72]].forEach(([x, y]) => addProp('prop_bollard', x, y, {}));

  // waterfront railing so nobody strolls into the canal by accident
  if (cfg.canal) {
    for (let x = 0; x < MW; x += 1) { W.props.push({ kind: 'prop_rail', x: x * TILE + 8, y: 75 * TILE + 15, phase: 0, anim: 0, ty: 75 }); W.solid[idx(x, 75)] = 1; }
    for (let x = 3; x < MW; x += 11) addProp('prop_lamp', x, 71, { anim: 1, light: { r: 28, c: cfg.lamp, a: .9, kind: 'lamp' } });
    for (let x = 8; x < MW; x += 17) addProp('prop_crate', x, 73, { solid: true });
  }

  // grubby street layer: one pass over every pavement tile that touches a wall
  for (let y = 1; y < MH - 1; y++) for (let x = 1; x < MW - 1; x++) {
    if (!freeForProp(x, y)) continue;
    const wall = W.solid[idx(x, y - 1)] && get(x, y - 1) === G.BUILDING;
    const g = get(x, y);
    const r = rnd();
    if (wall) {
      if (r < .05) addProp('prop_dumpster', x, y, { solid: true });
      else if (r < .09) addProp('prop_vending_machine', x, y, { anim: 1, solid: true, light: { r: 18, c: cfg.accent2, a: .7, kind: 'neon' } });
      else if (r < .12) addProp('prop_vending_machine_food', x, y, { anim: 1, solid: true, light: { r: 18, c: 'v', a: .65, kind: 'neon' } });
      else if (r < .15) addProp('prop_trash', x, y, {});
      else if (r < .175) addProp('prop_elecbox', x, y, { solid: true });
      else if (r < .19) addProp('prop_camera', x, y, {});
      else if (r < .205) addProp('prop_poster', x, y, {});
      else if (r < .225) addProp('fx_steam', x, y, { anim: 1 });
      else if (r < .24) addProp('prop_payphone', x, y, {});
      else if (r < .25) addProp('prop_newsbox', x, y, {});
    } else if (g === G.ALLEY) {
      if (r < .12) addProp('prop_crate', x, y, {});
      else if (r < .2) addProp('prop_box', x, y, {});
      else if (r < .25) addProp('prop_pallet', x, y, {});
    } else if (g === G.SIDEWALK) {
      if (r < .012) addProp('prop_hydrant', x, y, {});
      // No randomly scattered posts, barriers or cones on pedestrian routes.
    }
  }

  /* ---- 7. points of interest -------------------------------------------- */
  W.pois = [
    { id: 'plaza', name: 'Central plaza', x: 59, y: 43, r: 11 },
    { id: 'hatch', name: 'Underground entrance', x: 26, y: 70, r: 6 },
  ];
  if (cfg.park) W.pois.push({ id: 'park', name: 'Riverside park', x: 21, y: 7, r: 9 });
  if (cfg.canal) W.pois.push({ id: 'canal', name: 'Canal promenade', x: 60, y: 73, r: 8 });
  if (cfg.industrial) W.pois.push({ id: 'yard', name: 'Industrial yard', x: 58, y: 66, r: 6 });

  /* The rest take their name from the building that is actually there. A
     "tech row" that contains no tech shop would be a lie the player can see,
     so each label picks the matching building furthest from every landmark
     chosen so far, which also spreads them across the district. */
  const spread = (type) => {
    let best = null, bs = -1;
    W.buildings.forEach(b => {
      if (b.type !== type) return;
      const bx = b.door.x, by = b.door.y + 1;
      let m = 1e9;
      W.pois.forEach(p => { m = Math.min(m, Math.hypot(p.x - bx, p.y - by)); });
      if (m > bs) { bs = m; best = b; }
    });
    return best;
  };
  (cfg.poi || []).forEach(([type, label]) => {
    const b = spread(type);
    if (b) W.pois.push({ id: 'poi_' + type, name: label, x: b.door.x, y: b.door.y + 1, r: 6 });
  });
  // A landmark the packer happened to build over is no landmark, so every one
  // of them is pulled back out onto the nearest tile you can actually stand on.
  W.pois.forEach(p => { const o = findOpen(W, p.x, p.y); p.x = (o.x / TILE) | 0; p.y = (o.y / TILE) | 0; });

  /* ---- 8. traffic lanes -------------------------------------------------- */
  W.traffic = [
    { y: 17.5 * TILE, dir: 1, axis: 'h' }, { y: 19.5 * TILE, dir: -1, axis: 'h' },
    { y: 59.5 * TILE, dir: 1, axis: 'h' }, { y: 61.5 * TILE, dir: -1, axis: 'h' },
    { x: 8.5 * TILE, dir: 1, axis: 'v' }, { x: 10.5 * TILE, dir: -1, axis: 'v' },
    { x: 89.5 * TILE, dir: 1, axis: 'v' }, { x: 91.5 * TILE, dir: -1, axis: 'v' },
  ];

  // The capital is a walkable radial city, not a decorative menu diagram.
  if(districtId==='capital'){
    W.buildings=[];W.props=[];W.lights=[];W.signs=[];W.pois=[];W.parks=[];W.traffic=[];W.lanes=[];W.hatch=null;
    W.solid.fill(0);W.decal.fill(D_NONE);W.ground.fill(G.GRASS);
    W.capitalRings=[16,27,38];
    const radius=(x,y)=>Math.hypot((x-60)/1.35,y-42);
    for(let y=0;y<MH;y++)for(let x=0;x<MW;x++){
      const r=radius(x,y),ring=W.capitalRings.some(v=>Math.abs(r-v)<1.7);
      const spoke=r<40&&(Math.abs(x-60)<2||Math.abs(y-42)<2||Math.abs((x-60)/1.35-(y-42))<1.4||Math.abs((x-60)/1.35+(y-42))<1.4);
      set(x,y,ring||spoke?G.ROAD:W.capitalRings.some(v=>Math.abs(r-v)<3)?G.SIDEWALK:r<12?G.PLAZA:G.GRASS);
      if((ring||spoke)&&(x+y)%4===0)W.decal[idx(x,y)]=Math.abs(x-60)<2?D_DASH_V:D_DASH_H;
    }
    // Place small blocks only in the wedges between roads; never cut a ring.
    for(let y=5;y<76;y+=5)for(let x=8;x<109;x+=6){
      const r=radius(x+2,y+2);if(r<13||r>35||(x<53&&y>42))continue;
      let clear=true;for(let yy=y;yy<y+4;yy++)for(let xx=x;xx<x+4;xx++)if(![G.GRASS,G.SIDEWALK].includes(get(xx,yy)))clear=false;
      if(clear)addBuilding(x,y,4,4,{types:[r<22?'office':r<31?'tech':'shop']});
    }
    addBuilding(53,34,14,10,{types:['office']});
    fill(58,44,5,39,G.ROAD);
    W.capitalGates=[{id:'streets',x:60,y:79},{id:'mind',x:60,y:69},{id:'soc',x:60,y:58},{id:'corporation',x:60,y:46}];
    for(const gate of W.capitalGates){crossAt(58,gate.y,5,2,true);W.lights.push({x:60*TILE,y:gate.y*TILE,r:45,c:'k',a:.7,kind:'neon',phase:0});}
    for(let y=6;y<78;y+=3)for(let x=9;x<112;x+=4)if(get(x,y)===G.GRASS&&get(x+1,y)===G.GRASS&&radius(x,y)<40){addProp('prop_tree',x,y,{solid:true,anim:1});}
  }

  /* ---- 9. spawn on open ground ------------------------------------------ */
  W.spawn = findOpen(W, districtId==='capital'?60:58, districtId==='capital'?80:50);
  assignFacadeArt(W);
  return W;
}

function tileSolid(W, tx, ty) {
  if (tx < 0 || ty < 0 || tx >= MW || ty >= MH) return true;
  const i = ty * MW + tx;
  return W.solid[i] === 1 || !WALKABLE[W.ground[i]];
}

function findOpen(W, tx, ty) {
  if(W.minipixel)return {...W.spawn};
  for (let r = 0; r < 30; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = tx + dx, y = ty + dy;
      if (!tileSolid(W, x, y)) return { x: x * TILE + 8, y: y * TILE + 8 };
    }
  }
  return { x: tx * TILE, y: ty * TILE };
}

/* ---- walkability proof ---------------------------------------------------
   Run at build time. If a point of interest ends up walled in by a prop or a
   badly packed block, this is what catches it rather than the player. */
function auditWorld(W) {
  const seen = new Uint8Array(MW * MH);
  const sx = (W.spawn.x / TILE) | 0, sy = (W.spawn.y / TILE) | 0;
  const stack = [sy * MW + sx];
  seen[sy * MW + sx] = 1;
  let reached = 0;
  while (stack.length) {
    const i = stack.pop(); reached++;
    const x = i % MW, y = (i / MW) | 0;
    const push = (nx, ny) => {
      if (nx < 0 || ny < 0 || nx >= MW || ny >= MH) return;
      const j = ny * MW + nx;
      if (seen[j] || tileSolid(W, nx, ny)) return;
      seen[j] = 1; stack.push(j);
    };
    push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
  }
  let open = 0;
  for (let i = 0; i < MW * MH; i++) if (!tileSolid(W, i % MW, (i / MW) | 0)) open++;
  const unreachablePois = W.pois.filter(p => !seen[p.y * MW + p.x]).map(p => p.id);
  return { reached, open, orphaned: open - reached, unreachablePois, seen };
}
