"use strict";
/* engine-sprites.js — Sprite foundations: the palette (PAL/RGB), deterministic noise, the Pix pixel
   buffer, the sprite bank (bake, bakeStrip, S, blit, blitFlip) and TILE.
   Loaded first: every other engine-*.js file draws through these.
   Classic script: its top-level names are globals shared with the other
   engine-*.js files, so index.html must load them in dependency order. */

const PAL = {
  '.': null,          // transparent
  '0': '#080d18',     // void
  '1': '#101722',     // night base
  '2': '#172633',     // asphalt dark
  '3': '#1b3042',     // asphalt
  '4': '#294152',     // asphalt wet
  '5': '#315878',     // navy
  '6': '#54758a',     // navy light
  '7': '#202830',     // charcoal
  '8': '#36434b',     // charcoal light
  '9': '#4c575a',     // concrete dark
  'a': '#66716e',     // concrete
  'b': '#88918a',     // concrete light
  'c': '#a6aaa0',     // stone highlight
  'd': '#cacbbb',     // pale grey
  'e': '#e5e4d8',     // near white
  'f': '#2a1238',     // purple deep
  'g': '#4a1e62',     // purple
  'h': '#7a3aa0',     // purple light
  'i': '#0c5c58',     // teal deep
  'j': '#14c4a8',     // teal
  'k': '#44d6d4',     // cyan
  'l': '#b0d9cf',     // cyan bright
  'm': '#1a146e',     // blue deep
  'n': '#3c48f0',     // electric blue
  'o': '#7aa8ff',     // blue light
  'p': '#5d6990',     // violet
  'q': '#697c9a',     // violet light
  'r': '#b0166a',     // magenta deep
  's': '#f15c92',     // magenta
  't': '#de93a4',     // magenta light
  'u': '#4d8a1f',     // green deep
  'v': '#acb383',     // lime
  'w': '#9a4a12',     // amber deep
  'x': '#ff7a28',     // orange
  'y': '#e6a965',     // amber
  'z': '#ffe8b0',     // warm white
  '!': '#58ffb4',     // alien lamp glow
  '@': '#d6fff0',     // alien lamp core
  'A': '#6b4630', 'B': '#8c5a3a', 'C': '#b9805a', 'D': '#e0a97e', 'E': '#f0cfae',
  'F': '#1a1512', 'G': '#40281a', 'H': '#8a2b2b', 'I': '#d6334a',
  'J': '#0f1b16', 'K': '#1d4030', 'L': '#2e6b46', 'M': '#46a05e',
  'N': '#06212c', 'O': '#0b3a49', 'P': '#145a66',
  'Q': '#3a1f10', 'R': '#5c3a1c', 'S': '#7d5a2e',
};

const RGB = {};
for (const k in PAL) {
  if (!PAL[k]) { RGB[k] = null; continue; }
  const h = PAL[k];
  RGB[k] = [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}

/* --- deterministic noise so ground tiles are stable between sessions ------ */
function mulberry(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* --- raw pixel buffer ---------------------------------------------------- */
class Pix {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.data = new Uint8ClampedArray(w * h * 4);
  }
  set(x, y, ch, alpha) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const c = RGB[ch];
    if (!c) return;
    const i = (y * this.w + x) * 4;
    const a = alpha === undefined ? 255 : (alpha * 255) | 0;
    if (a >= 255) {
      this.data[i] = c[0]; this.data[i + 1] = c[1]; this.data[i + 2] = c[2]; this.data[i + 3] = 255;
    } else {
      const sa = a / 255, da = this.data[i + 3] / 255;
      const oa = sa + da * (1 - sa);
      if (oa <= 0) return;
      this.data[i] = (c[0] * sa + this.data[i] * da * (1 - sa)) / oa;
      this.data[i + 1] = (c[1] * sa + this.data[i + 1] * da * (1 - sa)) / oa;
      this.data[i + 2] = (c[2] * sa + this.data[i + 2] * da * (1 - sa)) / oa;
      this.data[i + 3] = oa * 255;
    }
  }
  rect(x, y, w, h, ch, a) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, ch, a); }
  frame(x, y, w, h, ch, a) {
    for (let i = 0; i < w; i++) { this.set(x + i, y, ch, a); this.set(x + i, y + h - 1, ch, a); }
    for (let j = 0; j < h; j++) { this.set(x, y + j, ch, a); this.set(x + w - 1, y + j, ch, a); }
  }
  hline(x, y, w, ch, a) { for (let i = 0; i < w; i++) this.set(x + i, y, ch, a); }
  vline(x, y, h, ch, a) { for (let j = 0; j < h; j++) this.set(x, y + j, ch, a); }
  /* dithered fill — a 50% checker between two ramp steps, the classic way to
     extend a limited palette without inventing new colours */
  dither(x, y, w, h, ch, phase) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      if (((x + i + y + j + (phase || 0)) & 1) === 0) this.set(x + i, y + j, ch);
    }
  }
  toCanvas() {
    const c = document.createElement('canvas');
    c.width = this.w; c.height = this.h;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.putImageData(new ImageData(this.data, this.w, this.h), 0, 0);
    return c;
  }
}

/* --- authored character art --> Pix --------------------------------------- */
function art(rows, remap) {
  const h = rows.length, w = rows[0].length;
  const p = new Pix(w, h);
  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < w; x++) {
      let ch = row[x];
      if (ch === '.' || ch === ' ' || ch === undefined) continue;
      if (remap && remap[ch]) ch = remap[ch];
      p.set(x, y, ch);
    }
  }
  return p;
}

/* --- the sprite bank ------------------------------------------------------ */
const BANK = Object.create(null);   // name -> {canvas,w,h,ox,oy,frames}

function bake(name, pix, opt) {
  opt = opt || {};
  const entry = {
    canvas: pix.toCanvas(), w: pix.w, h: pix.h,
    ox: opt.ox === undefined ? 0 : opt.ox,
    oy: opt.oy === undefined ? 0 : opt.oy,
    fw: opt.fw || pix.w, fh: opt.fh || pix.h,
    frames: opt.frames || 1,
    tag: opt.tag || 'misc',
  };
  BANK[name] = entry;
  return entry;
}

/* horizontal strip of frames baked from an array of Pix of equal size */
function bakeStrip(name, list, opt) {
  const fw = list[0].w, fh = list[0].h;
  const strip = new Pix(fw * list.length, fh);
  list.forEach((p, i) => {
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
      const si = (y * p.w + x) * 4;
      if (p.data[si + 3] === 0) continue;
      const di = (y * strip.w + (i * fw + x)) * 4;
      strip.data[di] = p.data[si]; strip.data[di + 1] = p.data[si + 1];
      strip.data[di + 2] = p.data[si + 2]; strip.data[di + 3] = p.data[si + 3];
    }
  });
  return bake(name, strip, Object.assign({}, opt, { fw, fh, frames: list.length }));
}

function S(name) { return BANK[name]; }

/* draw a sprite (optionally a frame of a strip) at integer coordinates */
function blit(ctx, name, x, y, frame, alpha) {
  const s = BANK[name];
  if (!s) return;
  const f = frame ? (frame % s.frames) : 0;
  if (alpha !== undefined && alpha !== 1) { ctx.globalAlpha = alpha; }
  ctx.drawImage(s.canvas, f * (s.sw || s.fw), 0, s.sw || s.fw, s.sh || s.fh, (x - s.ox) | 0, (y - s.oy) | 0, s.fw, s.fh);
  if (alpha !== undefined && alpha !== 1) { ctx.globalAlpha = 1; }
}

/* Mirrored draw. Flipping around the pivot column (not the sprite's edge) is
   what keeps a turning character from jumping one pixel sideways. */
function blitFlip(ctx, name, x, y, frame, alpha, vertical) {
  const s = BANK[name];
  if (!s) return;
  const f = frame ? (frame % s.frames) : 0;
  ctx.save();
  if (alpha !== undefined && alpha !== 1) ctx.globalAlpha = alpha;
  if (vertical) {
    ctx.translate(0, y | 0); ctx.scale(1, -1);
    ctx.drawImage(s.canvas, f * (s.sw || s.fw), 0, s.sw || s.fw, s.sh || s.fh, (x - s.ox) | 0, -(s.oy + 1), s.fw, s.fh);
  } else {
    ctx.translate(x | 0, 0); ctx.scale(-1, 1);
    ctx.drawImage(s.canvas, f * (s.sw || s.fw), 0, s.sw || s.fw, s.sh || s.fh, -(s.ox + 1), (y - s.oy) | 0, s.fw, s.fh);
  }
  ctx.restore();
}

const TILE = 16;
