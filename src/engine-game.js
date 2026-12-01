"use strict";
/* engine-game.js — Game loop: movement constants, traffic, canStand, Actor and Game.
   Needs every other engine-*.js file.
   Classic script: its top-level names are globals shared with the other
   engine-*.js files, so index.html must load them in dependency order. */

const SPEED_WALK = 62, SPEED_RUN = 104;
/* The carriageway of the long streets ends where the stairs to the canal
   begin. Traffic stops here and fades out instead of driving down them. */
const ROAD_END = 68 * TILE;
function carAlpha(c) {
  if (c.axis !== 'v') return 1;
  return Math.max(0, Math.min(1, (ROAD_END - c.y) / 30));
}

function canStand(W, x, y) {
  if(W.minipixel)return Minipixel.get().can({x,y});
  const hw = 5, top = y - 7, bot = y - 1;
  const pts = [[x - hw, top], [x + hw, top], [x - hw, bot], [x + hw, bot], [x, bot], [x, top]];
  for (const polygon of W.objectColliders||[]) {
    if(pts.some(([px,py])=>objectContains(polygon,px,py)))return false;
  }
  for (let i = 0; i < pts.length; i++) {
    if (tileSolid(W, (pts[i][0] / TILE) | 0, (pts[i][1] / TILE) | 0)) return false;
  }
  return true;
}

class Actor {
  constructor(cast, x, y, name, line) {
    this.cast = cast; this.x = x; this.y = y; this.name = name; this.line = line;
    this.dir = 'down'; this.flip = false; this.moving = false; this.run = false;
    this.anim = Math.random() * 1000; this.pause = Math.random() * 2000;
    this.tx = x; this.ty = y; this.speed = 26 + Math.random() * 14;
  }
  prefix() { return this.cast === 'player' ? 'player' : 'npc_' + this.cast; }
  sprite() {
    const p=this.prefix(),four=S(p+'_idle_down')?.directional;
    const dir=four&&this.dir==='side'?(this.flip?'left':'right'):this.dir;
    const action=this.hacking?'hack':this.interacting>0?'interact':!this.moving?'idle':this.run&&this.cast==='player'?'sprint':'walk';
    return p+'_'+action+'_'+dir;
  }
  frame() {
    const s = S(this.sprite());
    if (!s) return 0;
    const rate = this.hacking ? 160 : this.interacting>0 ? 100 : this.moving ? (this.run ? 90 : 135) : 620;
    return ((this.anim / rate) | 0) % s.frames;
  }
  face(dx, dy) {
    if (dx === 0 && dy === 0) return;
    if (Math.abs(dx) > Math.abs(dy)) { this.dir = 'side'; this.flip = dx < 0; }
    else this.dir = dy > 0 ? 'down' : 'up';
  }
  drawSelf(ctx, sx, sy) {
    blit(ctx, 'fx_shadow', sx, sy + 1);
    const name = this.sprite(), sprite = S(name);
    if (!sprite) return;
    if (sprite.tag === 'character') {
      // Detailed source art keeps the original in-world footprint (16 x 24).
      // Only the identity editor presents the source pixels at a larger scale.
      ctx.save();ctx.translate(Math.round(sx),Math.round(sy));
      if(this.flip && this.dir === 'side'&&!sprite.directional)ctx.scale(-1,1);
      const h=sprite.worldHeight||24,w=h*2/3;
      ctx.drawImage(sprite.canvas,this.frame()*sprite.fw,0,sprite.fw,sprite.fh,-w/2,1-h,w,h);
      ctx.restore();
    } else if (this.flip && this.dir === 'side') blitFlip(ctx, name, sx, sy, this.frame());
    else blit(ctx, name, sx, sy, this.frame());
  }
}

class Game {
  constructor(canvas, hooks) {
    this.canvas = canvas;
    this.hooks = hooks;
    this.renderer = new Renderer(canvas);
    this.keys = Object.create(null);
    this.time = 0;
    this.vision = false;
    this.paused = false;
    this.cam = { x: 0, y: 0 };
    this.energy = 100;
    this.prompt = null;
    this.toast = null;
    this.toastT = 0;
    this.world = null;
    this.zone = null;
    this.hatchLabel = 'Underground entrance';
  }

  loadDistrict(d, found) {
    this.district = d;
    this.zone = null;
    this.world = makeWorld(d.id);
    if(this.world.minipixel){
      const p=this.world.spawn;this.player=new Actor('player',p.x,p.y,'OPERATOR');
      this.mentor=new Actor(d.mentorCast,p.x+2,p.y+6,d.mentor);this.mentor.isMentor=true;
      this.npcs=[this.mentor,...NPC_ROSTER.map((r,i)=>{const at=Minipixel.get().point(i%2?18:-18,2470+i*120);const n=new Actor(r.cast,at.x,at.y,r.name,r.line);n.anchored=true;return n;})];this.nodes=[];this.questSites=[];this.cars=[];
      this.cam.x=p.x-this.renderer.vw/2;this.cam.y=p.y-this.renderer.vh*.6;
      return;
    }
    if(typeof attachObjectAssets==='function')attachObjectAssets(this.world);
    if(typeof assignBuildingSprites==='function')assignBuildingSprites(this.world);
    if(typeof assignParkScenes==='function')assignParkScenes(this.world);
    bakeStatic(this.world);
    const W = this.world;

    this.player = new Actor('player', W.spawn.x, W.spawn.y, 'OPERATOR');
    this.cam.x = this.player.x - this.renderer.vw / 2;
    this.cam.y = this.player.y - this.renderer.vh * .60;

    /* route nodes, snapped onto standable ground */
    this.nodes = NODE_DEFS.map(n => {
      const o = findOpen(W, n.tx, n.ty);
      return Object.assign({}, n, { x: o.x, y: o.y + 6, found: !!(found && found.has(d.id + ':' + n.id)) });
    });
    this.nodes.forEach(n => W.lights.push({ x: n.x, y: n.y - 14, r: 22, c: 'k', a: .8, kind: 'neon', phase: 0 }));

    this.questSites = [];
    const aq = activeQuest();
    if (aq && State.accepted.has(aq.id) && !State.done.has(aq.id)) {
      this.questSites = questSitesFor(aq);
      this.questSites.forEach(site => W.lights.push({ x:site.x, y:site.y-13, r:20, c:'k', a:.48, kind:'neon', phase:site.index }));
    }

    /* the mentor waits on the plaza, where you cannot miss them */
    const mo = findOpen(W, 62, 45);
    this.mentor = new Actor(d.mentorCast, mo.x, mo.y, d.mentor);
    this.mentor.speed = 0;
    this.mentor.isMentor = true;

    /* civilians spread across the district */
    this.npcs = [this.mentor];
    const spots = [[20, 30], [24, 50], [46, 26], [70, 24], [100, 30], [100, 50], [54, 47], [70, 46], [18, 66], [66, 68], [40, 12], [96, 12]];
    NPC_ROSTER.forEach((r, i) => {
      const s = spots[i % spots.length];
      const o = findOpen(W, s[0] + ((i * 3) % 5), s[1] + ((i * 2) % 4));
      this.npcs.push(new Actor(r.cast, o.x, o.y, r.name, r.line));
    });

    /* traffic */
    const kinds = ['compact_car', 'taxi', 'delivery_van', 'police', 'utility', 'motorcycle', 'car_b', 'bus_a', 'car_c', 'truck_a', 'car_d', 'van_b', 'taxi_b', 'bus_b', 'car_e', 'police_b', 'truck_b', 'moto_b', 'car_f', 'van_c', 'bus_c', 'truck_c', 'moto_c', 'moto_d'].filter(k => S('vehicle_' + k + '_right'));
    this.cars = [];
    W.traffic.forEach((lane, i) => {
      for (let k = 0; k < 2; k++) {
        const kind = kinds[(i * 2 + k) % kinds.length];
        this.cars.push({
          kind, axis: lane.axis, dir: lane.dir,
          x: lane.axis === 'h' ? Math.random() * PW : lane.x,
          y: lane.axis === 'h' ? lane.y : Math.random() * ROAD_END,
          v: 26 + Math.random() * 30,
        });
      }
    });

    this.hooks.onDistrict && this.hooks.onDistrict(d, W);
  }

  /* ---- input ------------------------------------------------------------ */
  key(code, down) { this.keys[code] = down; }
  axis() {
    const k = this.keys;
    let dx = (k['KeyD'] || k['ArrowRight'] ? 1 : 0) - (k['KeyA'] || k['ArrowLeft'] ? 1 : 0);
    let dy = (k['KeyS'] || k['ArrowDown'] ? 1 : 0) - (k['KeyW'] || k['ArrowUp'] ? 1 : 0);
    if (dx && dy) { const m = Math.SQRT1_2; dx *= m; dy *= m; }
    return [dx, dy];
  }

  /* ---- simulation -------------------------------------------------------- */
  update(dt) {
    this.time += dt;
    if (this.paused || !this.world) return;
    const W = this.world, p = this.player;

    let [dx, dy] = this.axis();
    if (dx || dy) this.path = [];
    else if (this.path?.length) { const dest = this.path[0], ax = dest.x - p.x, ay = dest.y - p.y, dist = Math.hypot(ax, ay); if (dist < (W.minipixel?.08:3)) this.path.shift(); else { dx = ax / dist; dy = ay / dist; } }
    const wantRun = !!(this.keys['ShiftLeft'] || this.keys['ShiftRight']) && (dx || dy) && this.energy > 1;
    p.run = wantRun;
    p.moving = !!(dx || dy);
    let sp = (wantRun ? SPEED_RUN : SPEED_WALK) * dt / 1000 * (W.minipixel?.24:1);

    if(W.minipixel&&this.path?.length)sp=Math.min(sp,Math.hypot(this.path[0].x-p.x,this.path[0].y-p.y));
    if (wantRun) this.energy = Math.max(0, this.energy - dt * 0.022);
    else this.energy = Math.min(100, this.energy + dt * 0.012);

    if (p.moving) {
      p.anim += dt;
      p.face(dx, dy);
      const nx = p.x + dx * sp;
      if (canStand(W, nx, p.y)) p.x = nx;
      const ny = p.y + dy * sp;
      if (canStand(W, p.x, ny)) p.y = ny;
      p.x = Math.max(8, Math.min(PW - 8, p.x));
      p.y = Math.max(12, Math.min(PH - 4, p.y));
    } else {
      p.anim += dt;
    }
    if (p.interacting > 0) p.interacting -= dt;

    /* civilians wander between nearby standable tiles */
    this.npcs.forEach(n => {
      if (n.isMentor || n.anchored) { n.anim += dt; n.moving = false; return; }
      n.anim += dt;
      if (n.pause > 0) { n.pause -= dt; n.moving = false; return; }
      const ddx = n.tx - n.x, ddy = n.ty - n.y;
      const dist = Math.hypot(ddx, ddy);
      if (dist < 3) {
        const o = findOpen(W, ((n.x / TILE) | 0) + ((Math.random() * 13) | 0) - 6, ((n.y / TILE) | 0) + ((Math.random() * 11) | 0) - 5);
        n.tx = o.x; n.ty = o.y; n.pause = 500 + Math.random() * 2600;
        n.moving = false;
        return;
      }
      const step = n.speed * dt / 1000;
      const ux = ddx / dist, uy = ddy / dist;
      n.moving = true;
      n.face(ux, uy);
      if (canStand(W, n.x + ux * step, n.y)) n.x += ux * step; else n.tx = n.x;
      if (canStand(W, n.x, n.y + uy * step)) n.y += uy * step; else n.ty = n.y;
    });

    /* traffic loops the avenues */
    this.cars.forEach(c => {
      const step = c.v * c.dir * dt / 1000;
      if (c.axis === 'h') { c.x += step; if (c.x < -60) c.x = PW + 40; if (c.x > PW + 60) c.x = -40; }
      else { c.y += step; if (c.y < -60) c.y = ROAD_END; if (c.y > ROAD_END) c.y = -40; }
    });

    /* camera */
    const vw = this.renderer.vw, vh = this.renderer.vh;
    const room = this.world.room;
    const tx = room && vw >= room.w ? room.x + room.w / 2 - vw / 2 : Math.max(0, Math.min(PW - vw, p.x - vw / 2));
    const ty = room && vh >= room.h ? room.y + room.h / 2 - vh / 2 : Math.max(0, Math.min(PH - vh, p.y - vh * .60));
    const k = Math.min(1, dt / 90);
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * k;

    /* which landmark, if any, the player is standing in */
    let zone = null, zd = 1e9;
    const ptx = p.x / TILE, pty = p.y / TILE;
    W.pois.forEach(z => {
      const d = Math.hypot(z.x + .5 - ptx, z.y + .5 - pty);
      if (d < z.r && d < zd) { zd = d; zone = z; }
    });
    if (zone !== this.zone) {
      this.zone = zone;
      if (zone && this.hooks.onZone) this.hooks.onZone(zone);
    }

    this.prompt = this.findInteractable();
    if (this.toastT > 0) this.toastT -= dt;
  }

  findInteractable() {
    const p = this.player;
    let best = null, bd = this.world.minipixel ? 6*6 : 30*30;
    const test = (o, kind, label) => {
      const d = (o.x - p.x) ** 2 + (o.y - p.y) ** 2;
      if (d < bd) { bd = d; best = { kind, obj: o, label }; }
    };
    if (this.questSites) this.questSites.forEach((s, i) => {
      if (State.done.has(s.id)) return;
      test(s, 'questSite', s.action + ' · ' + s.label);
    });
    this.nodes.forEach(n => test(n, 'node', n.found ? n.label + ' · recorded' : 'Inspect ' + n.label));
    if (this.world.hatch) test(this.world.hatch, 'hatch', this.hatchLabel);
    (this.world.interactables || []).forEach(o => test(o,o.kind,o.label));
    this.npcs.forEach(n => test(n, n.isMentor ? 'mentor' : 'npc', 'Говорить: ' + n.name));
    return best;
  }

  interact() {
    const t = this.prompt;
    if (!t) return null;
    this.player.interacting = 420;
    this.player.face(t.obj.x - this.player.x, t.obj.y - this.player.y);
    return t;
  }

  say(text) { this.toast = text; this.toastT = 3400; }

  /* ---- what the renderer needs ------------------------------------------ */
  drawList(vx, vy, vw, vh) {
    const out = typeof objectDrawables==='function'&&!this.world.interior?objectDrawables(this.world):[];
    const W = this.world, t = this.renderer.calm ? 0 : this.time;
    const inView = (x, y) => x > vx && x < vx + vw && y > vy && y < vy + vh;

    for (let i = 0; i < W.props.length; i++) {
      const pr = W.props[i];
      if (!inView(pr.x, pr.y)) continue;
      out.push({
        x: pr.x, y: pr.y, sy: pr.over ? 1e7 : pr.y,
        draw: (ctx, sx, sy) => {
          if (pr.parked) {
            // parked: lights off, frame 0, facing whichever way its lane runs
            if (pr.flip) blitFlip(ctx, pr.kind, sx, sy, 0); else blit(ctx, pr.kind, sx, sy, 0);
            return;
          }
          let f = 0;
          switch (pr.kind) {
            case 'prop_lamp': f = (hash2(pr.x, pr.y, 5) < .14 && (((t / 110 + pr.phase * 9) | 0) % 23) < 2) ? 1 : 0; break;
            case 'prop_vending_machine': case 'prop_vending_machine_food': f = ((t / 900 + pr.phase) | 0) % 2; break;
            case 'prop_ad_screen': f = ((t / 700 + pr.phase) | 0) % 3; break;
            case 'prop_tree': case 'prop_tree_slim': f = ((t / 1150 + pr.phase) | 0) % 2; break;
            case 'fx_steam': f = ((t / 190 + pr.phase) | 0) % 4; break;
            case 'prop_hologram': f = ((t / 220 + pr.phase) | 0) % 3; break;
          }
          if(pr.kind==='prop_tree'||pr.kind==='prop_tree_slim'){if(typeof drawParkTree==='function'&&drawParkTree(ctx,sx,sy,Math.floor(pr.x+pr.y)))return;drawGardenTree(ctx,sx,sy,Math.floor(pr.x+pr.y));return;}
          if (pr.kind === 'prop_hologram') { blit(ctx, pr.kind, sx, sy, f, 0.62 + 0.38 * Math.sin(t / 520 + pr.phase)); return; }
          blit(ctx, pr.kind, sx, sy, f);
        },
      });
    }

    for (let i = 0; i < W.signs.length; i++) {
      const s = W.signs[i];
      if (!inView(s.x, s.y)) continue;
      out.push({
        x: s.x, y: s.y, sy: s.y - 1,
        draw: (ctx, sx, sy) => {
          const sp = S(s.kind);
          if (!sp) return;
          const off = s.blink && (((t / 340 + s.phase) | 0) % 5 === 0);
          ctx.drawImage(sp.canvas, (off ? 1 : 0) * sp.fw, 0, sp.fw, sp.fh,
            (sx - (sp.fw >> 1)) | 0, (sy - sp.fh) | 0, sp.fw, sp.fh);
        },
      });
    }

    (this.questSites || []).forEach((qs, i) => {
      if (!inView(qs.x, qs.y)) return;
      out.push({x:qs.x,y:qs.y,sy:qs.y,draw:(ctx,sx,sy)=>drawStation(ctx,sx,sy,qs,game)});
    });

    this.nodes.forEach(n => {
      if (!inView(n.x, n.y)) return;
      out.push({
        x: n.x, y: n.y, sy: n.y,
        draw: (ctx, sx, sy) => {
          blit(ctx, n.found ? 'prop_node_on' : 'prop_node_off', sx, sy, ((t / 220) | 0) % 4);
          if (!n.found) blit(ctx, 'fx_marker', sx, sy - 24, ((t / 260) | 0) % 4);
        },
      });
    });

    this.cars.forEach(c => {
      if (!inView(c.x, c.y)) return;
      out.push({
        x: c.x, y: c.y, sy: c.y + 6,
        draw: (ctx, sx, sy) => {
          const name = 'vehicle_' + c.kind + '_' + (c.axis === 'h' ? 'right' : 'down');
          // frame 1 is the moving version: headlights and rear lights lit
          const al = carAlpha(c);
          if (al <= 0) return;
          if (c.dir < 0) blitFlip(ctx, name, sx, sy, 1, al, c.axis === 'v');
          else blit(ctx, name, sx, sy, 1, al);
        },
      });
    });

    this.npcs.forEach(n => {
      if (!inView(n.x, n.y)) return;
      out.push({
        x: n.x, y: n.y, sy: n.y,
        draw: (ctx, sx, sy) => {
          n.drawSelf(ctx, sx, sy);
          if (n.isMentor || n.anchored) blit(ctx, 'fx_marker', sx, sy - 22, ((t / 260) | 0) % 4);
        },
      });
    });

    const p = this.player;
    out.push({ x: p.x, y: p.y, sy: p.y + 0.5, draw: (ctx, sx, sy) => p.drawSelf(ctx, sx, sy) });
    return out;
  }

  visibleLights(ox, oy, vw, vh) {
    const L = this.world.lights, out = [];
    for (let i = 0; i < L.length; i++) {
      const l = L[i];
      if (l.x < ox - l.r || l.x > ox + vw + l.r || l.y < oy - l.r || l.y > oy + vh + l.r) continue;
      out.push(l);
    }
    // the operator's own glow: small, cold, and the only thing that keeps the
    // protagonist legible on a dark stretch of street
    const pl = this.player;
    const pulse = this.renderer.calm ? 1 : (0.82 + 0.18 * Math.sin(this.time / 380));
    out.push({ x: pl.x, y: pl.y - 10, r: 23, c: 'k', a: .66 * pulse, kind: 'neon', phase: 0 });
    // headlights travel with the traffic
    this.cars.forEach(c => {
      if (c.x < ox - 60 || c.x > ox + vw + 60 || c.y < oy - 60 || c.y > oy + vh + 60) return;
      const fx = c.axis === 'h' ? c.x + c.dir * 22 : c.x;
      const fy = c.axis === 'h' ? c.y : c.y + c.dir * 22;
      const al = carAlpha(c);
      if (al > 0) out.push({ x: fx, y: fy, r: 24, c: 'y', a: .9 * al, kind: 'lamp', phase: 0 });
    });
    return out;
  }

  draw() { this.renderer.draw(this); if(!this.world.minipixel)this.renderer.present(); }
}
