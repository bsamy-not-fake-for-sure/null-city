"use strict";
/* engine-render.js — Renderer: bakeStatic (district canvas baked once), lights, and the Renderer
   class that draws every frame. Needs engine-sprites.js and engine-world.js.
   Classic script: its top-level names are globals shared with the other
   engine-*.js files, so index.html must load them in dependency order. */

/* ==========================================================================
   RENDERER
   The ground and the architecture are baked once into a full-district canvas.
   Everything that moves, blinks or has to occlude the player is drawn live and
   sorted by its baseline. Light is a separate quantised pass, never a blur.
   ========================================================================== */

function hash2(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 1442695040) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

function bakeStatic(W) {
  if(W.minipixel)return;
  const c = document.createElement('canvas');
  c.width = PW*2; c.height = PH*2;
  const g = c.getContext('2d');g.scale(2,2);
  g.imageSmoothingEnabled = false;
  g.fillStyle = PAL['0']; g.fillRect(0, 0, PW, PH);

  const gr = (x, y) => (x < 0 || y < 0 || x >= MW || y >= MH) ? G.BUILDING : W.ground[y * MW + x];

  /* ---- ground ----------------------------------------------------------- */
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const i = y * MW + x, t = W.ground[i], v = W.vary[i];
    const px = x * TILE, py = y * TILE;
    let name = null;
    switch (t) {
      case G.SIDEWALK: {
        // a kerb wherever the pavement meets the carriageway; a pavement that
        // turns a corner meets it on two sides and gets the corner tile
        const isRd = (a, b) => { const t2 = gr(a, b); return t2 === G.ROAD || t2 === G.CROSS; };
        const cs = isRd(x, y + 1), cn = isRd(x, y - 1), ce = isRd(x + 1, y), cw = isRd(x - 1, y);
        if (cs && ce) name = 'tile_curb_se';
        else if (cs && cw) name = 'tile_curb_sw';
        else if (cn && ce) name = 'tile_curb_ne';
        else if (cn && cw) name = 'tile_curb_nw';
        else if (cs) name = 'tile_curb_s';
        else if (cn) name = 'tile_curb_n';
        else if (ce) name = 'tile_curb_e';
        else if (cw) name = 'tile_curb_w';
        else name = v === 2 ? 'tile_sidewalk_b' : 'tile_sidewalk';
        break;
      }
      case G.ROAD:
        // roughly a third of the carriageway carries a film of standing water
        name = hash2(x, y, 17) < .34 ? (v === 1 ? 'tile_road_wet_b' : 'tile_road_wet_a')
          : ['tile_road_asphalt_a', 'tile_road_asphalt_b', 'tile_road_asphalt_c'][v];
        break;
      case G.CROSS: name = v === 1 ? 'tile_crosswalk_v' : 'tile_crosswalk_h'; break;
      case G.PLAZA: name = v === 3 ? 'tile_plaza_inlay' : (v === 1 ? 'tile_plaza_b' : 'tile_plaza'); break;
      case G.ALLEY: name = v === 1 ? 'tile_alley_b' : 'tile_alley'; break;
      case G.GRASS: name = v === 1 ? 'tile_grass_b' : 'tile_grass'; break;
      case G.PATH: name = 'tile_park_path'; break;
      case G.QUAY: name = gr(x, y + 1) === G.WATER ? 'tile_quay_edge' : (v === 1 ? 'tile_quay_b' : 'tile_quay'); break;
      case G.TRACKS: name = 'tile_tracks'; break;
      case G.UNDER: name = 'tile_sidewalk'; break;   // the 32x32 module is stamped over these below
      case G.STAIRS: name = 'tile_stairs'; break;
      case G.RAMP: name = 'tile_ramp'; break;
      case G.WATER: name = null; break;   // drawn live, it moves
      case G.BUILDING: name = null; break;
      default: name = 'tile_sidewalk';
    }
    if (name) blit(g, name, px, py);

    const d = W.decal[i];
    if (d) {
      const map = {
        [D_MANHOLE]: 'tile_manhole', [D_DRAIN]: 'tile_drain', [D_GRIME]: 'tile_grime',
        [D_DASH_H]: 'tile_road_dash_h', [D_DASH_V]: 'tile_road_dash_v', [D_CRACK]: 'tile_sidewalk_crack',
      };
      if (d === D_PUDDLE) {
        // a puddle borrows its colour from the nearest sign, which is what
        // makes a wet street read as a wet street
        const near = nearestLight(W, px + 8, py + 8, 90);
        const key = !near ? 'tile_puddle_plain'
          : (near.c === 'k' || near.c === 'j' || near.c === 'l') ? 'tile_puddle_cyan'
            : (near.c === 's' || near.c === 't' || near.c === 'q' || near.c === 'p') ? 'tile_puddle_magenta'
              : 'tile_puddle_amber';
        blit(g, key, px, py);
      } else if (map[d]) blit(g, map[d], px, py);
    }
  }

  // the underground entrance is one 32x32 module, not four repeated tiles
  if (W.hatch) blit(g, 'tile_under_entry', ((W.hatch.x / TILE) | 0) * TILE - TILE, (((W.hatch.y + 2) / TILE) | 0) * TILE - TILE);

  /* ---- architecture ------------------------------------------------------ */
  W.buildings.forEach(b => {
    if(b.objectAsset){g.fillStyle='#222a42';g.fillRect(b.x*TILE,b.y*TILE,b.w*TILE,b.h*TILE);return;}
    const fam = b.roofFam, T = b.type;
    const litSet = new Set(b.lit.map(l => l.x + ':' + l.y));
    const litAlt = new Set(b.lit.filter(l => l.alt).map(l => l.x + ':' + l.y));
    const facadeRows = b.h >= 6 ? 2 : 1;

    for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) {
      const tx = b.x + i, ty = b.y + j, px = tx * TILE, py = ty * TILE;
      const fromBottom = b.h - 1 - j;
      if (fromBottom < facadeRows) {
        /* façade */
        let name;
        if (fromBottom === 0 && tx === b.door.x) name = 'facade_' + T + '_door';
        else {
          const r = hash2(tx, ty, b.seed);
          if (fromBottom === 0) {
            name = r < .16 ? 'facade_' + T + '_shutter'
              : r < .3 ? 'facade_' + T + '_sign'
                : r < .42 ? 'facade_' + T + '_awning'
                  : r < .5 ? 'facade_' + T + '_vent'
                    : r < .56 ? 'facade_' + T + '_pipe'
                      : litSet.has(tx + ':' + ty) ? 'facade_' + T + (litAlt.has(tx + ':' + ty) ? '_window_body' : '_window_lit')
                        : (r < .8 ? 'facade_' + T + '_window_dark' : 'facade_' + T + '_wall');
          } else {
            name = litSet.has(tx + ':' + ty) ? 'facade_' + T + (litAlt.has(tx + ':' + ty) ? '_window_body' : '_window_lit')
              : r < .12 ? 'facade_' + T + '_pipe'
                : r < .2 ? 'facade_' + T + '_wall'
                  : 'facade_' + T + '_window_dark';
          }
        }
        blit(g, name, px, py);
      } else {
        /* roof */
        const n = j === 0, w = i === 0, e = i === b.w - 1;
        let name;
        if (n && w) name = 'roof_edge_nw_' + fam;
        else if (n && e) name = 'roof_edge_ne_' + fam;
        else if (n) name = 'roof_edge_n_' + fam;
        else if (w) name = 'roof_edge_w_' + fam;
        else if (e) name = 'roof_edge_e_' + fam;
        else name = 'roof_' + fam + '_' + (1 + ((hash2(tx, ty, b.seed + 7) * 3) | 0));
        blit(g, name, px, py);
      }
    }
    // rooftop clutter
    b.gear.forEach(gitem => blit(g, gitem.k, gitem.x * TILE, gitem.y * TILE));
    // the wall throws a hard shadow onto the pavement it stands on
    g.fillStyle = 'rgba(2,4,9,0.55)';
    g.fillRect(b.x * TILE, (b.y + b.h) * TILE, b.w * TILE, 3);
    g.fillStyle = 'rgba(2,4,9,0.28)';
    g.fillRect(b.x * TILE, (b.y + b.h) * TILE + 3, b.w * TILE, 3);

    /* A sign over a wet street smears downward into it. Drawn as a handful of
       broken vertical dashes rather than a mirrored copy: at this resolution a
       real reflection turns to mush, and broken dashes read as moving water. */
    if (b.sign) {
      const col = PAL[b.sign.kind === 'neon_bar' ? W.cfg.accent2 : W.cfg.accent] || '#fff';
      const bx = b.sign.x, by = (b.y + b.h) * TILE + 4;
      for (let i = 0; i < 26; i++) {
        const r1 = hash2(bx + i, by, b.seed + 31), r2 = hash2(bx, by + i, b.seed + 57);
        const dy = (r1 * 34) | 0;
        if (r2 < .42) continue;
        const dx = ((r2 - .5) * 20) | 0;
        if (tileSolid(W, ((bx + dx) / TILE) | 0, ((by + dy) / TILE) | 0)) continue;
        g.globalAlpha = 0.20 * (1 - dy / 40);
        g.fillStyle = col;
        g.fillRect((bx + dx) | 0, (by + dy) | 0, 1, 1 + ((r1 * 3) | 0));
      }
      g.globalAlpha = 1;
    }
  });

  polishCity(g, W);
  W.staticCanvas = c;
  return c;
}

function nearestLight(W, x, y, maxD) {
  let best = null, bd = maxD * maxD;
  for (let i = 0; i < W.lights.length; i++) {
    const l = W.lights[i];
    if (l.kind === 'window') continue;
    const dx = l.x - x, dy = l.y - y, d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = l; }
  }
  return best;
}

/* ==========================================================================
   FRAME
   ========================================================================== */

class Renderer {
  constructor(canvas) {
    this.output = canvas;
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.light = document.createElement('canvas');
    this.lctx = this.light.getContext('2d');
    this.drops = [];
    this.splashes = [];
    this.vw = 0; this.vh = 0;
    this.calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  resize(vw, vh) {
    if (this.vw === vw && this.vh === vh) return;
    this.vw = vw; this.vh = vh;
    this.canvas.width = vw*2; this.canvas.height = vh*2;
    this.light.width = vw*2; this.light.height = vh*2;
    this.ctx.scale(2,2);this.lctx.scale(2,2);
    this.ctx.imageSmoothingEnabled = false;
    this.lctx.imageSmoothingEnabled = false;
    this.drops = [];
    for (let i = 0; i < 260; i++) this.drops.push({ x: Math.random() * vw, y: Math.random() * vh, v: 2.6 + Math.random() * 2.4, l: 2 + ((Math.random() * 3) | 0) });
  }

  configureView(width,height,oblique=false){
    this.screenW=width;this.screenH=height;this.pitch=oblique?.82:1;this.skew=oblique?.08:0;
    const h=Math.ceil(height/this.pitch),w=Math.ceil(width+this.skew*h);
    this.resize(w,h);this.offsetX=(width-w-this.skew*h)/2;this.offsetY=(height-this.pitch*h)/2;
    this.output.width=width*2;this.output.height=height*2;
  }
  screenToWorld(x,y,cam){
    const wy=(y-(this.offsetY||0))/(this.pitch||1);
    return {x:x-(this.offsetX||0)-(this.skew||0)*wy+cam.x,y:wy+cam.y};
  }
  present(){
    if(!this.screenW)return;
    const c=this.output.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,this.output.width,this.output.height);c.imageSmoothingEnabled=false;
    c.setTransform(1,0,this.skew,this.pitch,this.offsetX*2,this.offsetY*2);c.drawImage(this.canvas,0,0);c.setTransform(1,0,0,1,0,0);
  }

  /* A light pool is four hard concentric steps. Because each step is punched
     out of the darkness separately, the alphas compound toward the middle and
     the edge of each band stays visible — a lit patch of street, not a blur. */
  pool(ctx, x, y, r, strength) {
    const steps = this.quality==='cinematic'?12:6;
    const base = Math.min(.72, .62 * strength);
    for (let i = steps; i >= 1; i--) {
      ctx.globalAlpha = base * (1 - (i - 1) / steps);
      ctx.beginPath();
      ctx.arc(x | 0, y | 0, (r * i / steps) | 0, 0, 6.2832);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  draw(game) {
    if(game.world.minipixel){Minipixel.get().render(game);return;}
    const { ctx, vw, vh } = this;
    const W = game.world, cam = game.cam, t = this.calm ? 0 : game.time;
    const ox = cam.x | 0, oy = cam.y | 0;
    // Overcast cities are never black: the cloud base bounces light back down.
    // The floor here is deliberately generous so an unlit pavement still reads
    // as pavement, which is what keeps the routes legible.
    const weather=updateCityWeather(this,game);
    const night = game.world.interior?'rgba(8,18,30,0.16)':`rgba(10,4,26,${weather.dark})`;

    ctx.clearRect(0, 0, vw, vh);

    /* --- static ground + architecture ------------------------------------ */
    ctx.drawImage(W.staticCanvas, ox*2, oy*2, vw*2, vh*2, 0, 0, vw, vh);

    /* --- reflection shimmer ------------------------------------------------
       Most of the time a puddle is still. Now and then a single highlight
       crosses it, which is all a wet street needs to read as wet. */
    {
      const sx0 = Math.max(0, (ox / TILE) | 0), sx1 = Math.min(MW, ((ox + vw) / TILE | 0) + 1);
      const sy0 = Math.max(0, (oy / TILE) | 0), sy1 = Math.min(MH, ((oy + vh) / TILE | 0) + 1);
      for (let y = sy0; y < sy1; y++) for (let x = sx0; x < sx1; x++) {
        if (W.decal[y * MW + x] !== D_PUDDLE) continue;
        const ph = ((t / 560 + hash2(x, y, 9) * 9) | 0) % 7;
        if (ph > 1) continue;
        const px = x * TILE - ox + 3 + ((hash2(x, y, 4) * 8) | 0);
        const py = y * TILE - oy + 4 + ((hash2(x, y, 6) * 7) | 0);
        ctx.fillStyle = 'rgba(196,220,244,0.34)';
        ctx.fillRect(px, py, ph === 0 ? 3 : 2, 1);
      }
    }

    /* --- canal ------------------------------------------------------------ */
    if (W.cfg.canal) {
      const wf = ((t / 260) | 0) % 4;
      const y0 = Math.max(0, ((oy / TILE) | 0)), y1 = Math.min(MH, ((oy + vh) / TILE | 0) + 1);
      const x0 = Math.max(0, ((ox / TILE) | 0)), x1 = Math.min(MW, ((ox + vw) / TILE | 0) + 1);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        if (W.ground[y * MW + x] !== G.WATER) continue;
        blit(ctx, 'tile_water', x * TILE - ox, y * TILE - oy, wf + ((x + y) & 1));
      }
    }

    drawStreetWater(ctx,game,ox,oy);

    /* --- depth-sorted layer ---------------------------------------------- */
    const list = game.drawList(ox - 48, oy - 64, vw + 96, vh + 128);
    list.sort((a, b) => a.sy - b.sy);
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      o.draw(ctx, o.x - ox, o.y - oy, t);
    }

    if (!game.world.interior && typeof alienGrade === 'function') alienGrade(ctx, this, game);

    /* --- light ------------------------------------------------------------ */
    const L = this.lctx;
    L.globalCompositeOperation = 'source-over';
    // Clear first. Without this the night layer composites onto the previous
    // frame's residue and saturates to opaque black within a second.
    L.clearRect(0, 0, vw, vh);
    L.fillStyle = night;
    L.fillRect(0, 0, vw, vh);
    L.globalCompositeOperation = 'destination-out';
    L.fillStyle = '#000';
    const lights = game.visibleLights(ox, oy, vw, vh);
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i];
      let a = l.a;
      if (l.kind === 'lamp') a *= 0.86 + 0.14 * Math.sin(t / 220 + l.phase * 3) + (!this.calm && hash2(l.x, l.y, 3) < .12 && ((t / 90 + l.phase * 10) | 0) % 17 === 0 ? -0.5 : 0);
      if (l.kind === 'neon' && l.blink) a *= (((t / 340 + l.phase) | 0) % 5 === 0) ? 0.25 : 1;
      this.pool(L, l.x - ox, l.y - oy, l.r, a);
    }
    L.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.light, 0, 0,vw,vh);

    /* --- coloured spill ---------------------------------------------------
       Cutting darkness away only ever reveals grey concrete. The tint is what
       makes a pool read as a sodium lamp or a magenta sign, so it is a second,
       tighter pass with its own ramp rather than a scaled copy of the first. */
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i];
      ctx.fillStyle = (game.world.interior || typeof alienLight !== 'function' ? PAL[l.c] : alienLight(l.c)) || '#fff';
      let a = l.kind === 'neon' ? .07 : (l.kind === 'window' ? .09 : .08);
      if (l.kind === 'neon' && l.blink && (((t / 340 + l.phase) | 0) % 5 === 0)) a *= .22;
      const rr = l.r * .62;
      for (let k = 3; k >= 1; k--) {
        ctx.globalAlpha = a * (1 - (k - 1) / 3) * 0.5;
        ctx.beginPath();
        ctx.arc((l.x - ox) | 0, (l.y - oy) | 0, (rr * k / 3) | 0, 0, 6.2832);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    /* --- weather ---------------------------------------------------------- */
    drawAtmosphere(ctx, game, ox, oy);
    this.rain(ctx, game);
    drawWeatherLight(ctx,game,ox,oy);

    /* --- network vision --------------------------------------------------- */
    drawDoorMarkers(ctx, game, ox, oy);
    if (game.vision) this.visionOverlay(ctx, game, ox, oy);
  }

  rain(ctx, game) {
    if (this.calm || this.rainEnabled===false || this.quality==='low') return;
    const amount = game.world.interior?0:(this.weatherFrame?.rain??game.world.cfg.rain);
    if (amount <= 0) return;
    const { vw, vh } = this;
    const n = (this.drops.length * Math.min(1, amount) * (this.quality==='cinematic'?.65:.35)) | 0;
    for (let i = 0; i < n; i++) {
      const d = this.drops[i];
      d.y += d.v * 1.7; d.x += d.v * 0.36;
      if (d.y > vh) {
        if (this.splashes.length < 40) this.splashes.push({ x: d.x, y: vh * Math.random(), t: 0 });
        d.y = -4; d.x = Math.random() * vw;
      }
      if (d.x > vw) d.x = 0;
      ctx.fillStyle = i % 5 === 0 ? 'rgba(170,255,225,0.30)' : i % 3 === 0 ? 'rgba(110,150,255,0.24)' : 'rgba(90,200,170,0.18)';
      ctx.fillRect(d.x | 0, d.y | 0, 1, d.l);
    }
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const s = this.splashes[i];
      s.t += 1;
      if (s.t > 9) { this.splashes.splice(i, 1); continue; }
      blit(ctx, 'fx_splash', s.x | 0, s.y | 0, (s.t / 3) | 0);
    }
  }

  visionOverlay(ctx, game, ox, oy) {
    const { vw, vh } = this;
    ctx.fillStyle = 'rgba(3,12,18,0.58)';
    ctx.fillRect(0, 0, vw, vh);
    const nodes = game.questSites;
    ctx.strokeStyle = PAL['k'];
    ctx.lineWidth = 1;
    ctx.globalAlpha = .75;
    ctx.beginPath();
    for (let i = 0; i < nodes.length - 1; i++) {
      ctx.moveTo((nodes[i].x - ox) | 0, (nodes[i].y - oy - 8) | 0);
      ctx.lineTo((nodes[i + 1].x - ox) | 0, (nodes[i + 1].y - oy - 8) | 0);
    }
    ctx.stroke();
    // a packet crawling the route, so the graph reads as traffic not decoration
    const total = nodes.length - 1;
    if (total > 0) {
      const p = ((game.time / 2600) % 1) * total;
      const seg = Math.min(total - 1, p | 0), f = p - seg;
      const px = nodes[seg].x + (nodes[seg + 1].x - nodes[seg].x) * f;
      const py = nodes[seg].y + (nodes[seg + 1].y - nodes[seg].y) * f - 8;
      ctx.globalAlpha = 1;
      ctx.fillStyle = PAL['l'];
      ctx.fillRect((px - ox - 2) | 0, (py - oy - 2) | 0, 4, 4);
    }
    ctx.globalAlpha = 1;
    nodes.forEach(n => {
      ctx.strokeStyle = n.found ? PAL['l'] : PAL['i'];
      ctx.strokeRect((n.x - ox - 9) | 0, (n.y - oy - 26) | 0, 18, 26);
    });
    game.npcs.forEach(n => {
      ctx.strokeStyle = PAL['h'];
      ctx.globalAlpha = .5;
      ctx.strokeRect((n.x - ox - 7) | 0, (n.y - oy - 22) | 0, 14, 22);
      ctx.globalAlpha = 1;
    });
  }
}
