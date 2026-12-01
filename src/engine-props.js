"use strict";
/* engine-props.js — City props and effects (prop_*, fx_*). Needs engine-sprites.js.
   Classic script: its top-level names are globals shared with the other
   engine-*.js files, so index.html must load them in dependency order. */

/* ==========================================================================
   CITY PROPS  —  prop_*
   Pivot is bottom-centre on everything so a prop can be dropped on any tile
   and still sit on the ground correctly. Props are the texture of the city;
   they are deliberately not placed on every free tile.
   ========================================================================== */

function buildProps() {
  const P = (name, rows, tag) => {
    const p = art(rows);
    bake(name, p, { ox: (p.w / 2) | 0, oy: p.h, tag: tag || 'prop' });
    return p;
  };

  /* ---- lighting --------------------------------------------------------- */
  // street lamp: two frames so it can flicker
  const lampRows = (lit) => ([
    '....zzzzzz....'.replace(/z/g, lit ? '@' : '9'),
    '...z......z...'.replace(/z/g, lit ? '!' : '8'),
    '...z.yyyy.z...'.replace(/y/g, lit ? '!' : '8').replace(/z/g, lit ? '!' : '8'),
    '....yyyyyy....'.replace(/y/g, lit ? '!' : '8'),
    '.....9aa9.....',
    '......99......',
    '......9a......',
    '......9a......',
    '......9a......',
    '......9a......',
    '......9a......',
    '......9a......',
    '......9a......',
    '......9a......',
    '.....9aa9.....',
    '....99aa99....',
    '....11111.....']);
  bakeStrip('prop_lamp', [art(lampRows(true)), art(lampRows(false))], { ox: 7, oy: 17, tag: 'prop' });

  P('prop_lamp_wall', [
    '9999..........',
    '9aa9..........',
    '99a9..........',
    '..a999........',
    '..a9zz9.......',
    '..99yy99......',
    '...9yy9.......',
    '....11........']);

  /* ---- seating & waste -------------------------------------------------- */
  P('prop_bench', [
    '..............',
    '..9aaaaaaaa9..',
    '.9a99999999a9.',
    '.9aaaaaaaaaa9.',
    '.99999999999..',
    '.9a99999999a..',
    '..9..99..99...',
    '..9..99..99...',
    '..1..11..11...']);

  P('prop_trash', [
    '..............',
    '...99999999...',
    '..9a888888a9..',
    '..97777777a9..',
    '..9a888888a9..',
    '..97777777a9..',
    '..9a888888a9..',
    '..99999999a9..',
    '...11111111...']);

  P('prop_dumpster', [
    '................',
    '..999999999999..',
    '.9iiiiiiiiiiii9.',
    '.9i7777777777i9.',
    '.9iiiiiiiiiiii9.',
    '.9i7777777777i9.',
    '.9iiiiiiiiiiii9.',
    '.9i7777777777i9.',
    '.99999999999999.',
    '..9..........9..',
    '..1111111111 1..']);

  P('prop_newsbox', [
    '..............',
    '...99999999...',
    '..9s111111s9..',
    '..9s1dddd1s9..',
    '..9s1dddd1s9..',
    '..9s111111s9..',
    '..9ssssssss9..',
    '..99999999 9..',
    '...9......9...',
    '...11....11...']);

  /* ---- machines --------------------------------------------------------- */
  // vending machine, two frames (its display cycles)
  const vend = (alt) => art([
    '................',
    '..9999999999999.',
    '.9aaaaaaaaaaaa9.',
    '.9a1111111111a9.',
    ('.9a1' + (alt ? 'kkkk' : 'ssss') + '1111a9.'),
    ('.9a1' + (alt ? 'kkkk' : 'ssss') + '1111a9.'),
    '.9a1111111111a9.',
    ('.9a1' + (alt ? 'ssss' : 'kkkk') + '1111a9.'),
    ('.9a1' + (alt ? 'ssss' : 'kkkk') + '1111a9.'),
    '.9a1111111111a9.',
    '.9aaaaaaaaaaaa9.',
    '.9a9999999999a9.',
    '.9aaaaaaaaaaaa9.',
    '.99999999999999.',
    '..111111111111..']);
  bakeStrip('prop_vending_machine', [vend(false), vend(true)], { ox: 8, oy: 15, tag: 'prop' });

  const vend2 = (alt) => art([
    '................',
    '..9999999999999.',
    '.9888888888888a.',
    '.987777777777a9.',
    ('.987' + (alt ? 'vvvvvv' : '111111') + '77a9.'),
    '.9871111111177a9'.slice(0, 16),
    ('.987' + (alt ? '111111' : 'vvvvvv') + '77a9.'),
    '.987777777777a9.',
    '.9877777777 7a9.',
    '.9888888888888a.',
    '.98zz77777777a9.',
    '.98zz77777777a9.',
    '.9888888888888a.',
    '.99999999999999.',
    '..111111111111..']);
  bakeStrip('prop_vending_machine_food', [vend2(false), vend2(true)], { ox: 8, oy: 15, tag: 'prop' });

  P('prop_payphone', [
    '..............',
    '...9999999....',
    '..9a11111a9...',
    '..9a1kkk1a9...',
    '..9a11111a9...',
    '..9aa777aa9...',
    '..9a77777a9...',
    '...9aaaaa9....',
    '.....9a9......',
    '.....9a9......',
    '....99a99.....',
    '....11111.....']);

  // animated street advert screen
  const screen = (f) => {
    const p = new Pix(16, 22);
    p.rect(1, 0, 14, 16, '9');
    p.rect(2, 1, 12, 14, '1');
    const cols = ['n', 's', 'k'];
    const c = cols[f % 3];
    p.rect(3, 2, 10, 5, c, .75);
    p.rect(3, 8, 10, 1, c, .5);
    p.rect(3, 10, 6, 1, c, .4);
    p.rect(3, 12, 8, 1, c, .3);
    for (let y = 1 + (f % 2); y < 15; y += 3) p.hline(2, y, 12, '0', .28);
    p.rect(7, 16, 2, 5, '8');
    p.rect(5, 21, 6, 1, '1');
    return p;
  };
  bakeStrip('prop_ad_screen', [screen(0), screen(1), screen(2)], { ox: 8, oy: 22, tag: 'prop' });

  P('prop_camera', [
    '..............',
    '..999.........',
    '..9a9.........',
    '..9a99999.....',
    '..9aaaaa79....',
    '..99999s99....',
    '....9.........',
    '....9.........',
    '....9.........',
    '....9.........',
    '....9.........',
    '...191........']);

  P('prop_elecbox', [
    '..............',
    '..9999999999..',
    '.9a88888888a9.',
    '.9a87777778a9.',
    '.9a87vv77v78a9'.slice(0, 14),
    '.9a87777778a9.',
    '.9a88888888a9.',
    '.9aaaaaaaaa9..',
    '.99999999999..',
    '..111111111...']);

  /* ---- street infrastructure -------------------------------------------- */
  P('prop_pole', [
    '.....9a9......',
    '..99999a99999.',
    '.....9a9......',
    '.....9a9......',
    '..9999a9999...',
    '.....9a9......',
    '.....9a9......',
    '.....9a9......',
    '.....9a9......',
    '.....9a9......',
    '.....9a9......',
    '.....9a9......',
    '....99a99.....',
    '....11111.....']);

  P('prop_bollard', [
    '......kk......',
    '.....9aa9.....',
    '.....9779.....',
    '.....9aa9.....',
    '.....9779.....',
    '.....9aa9.....',
    '....999999....',
    '....111111....']);

  P('prop_hydrant', [
    '.....999......',
    '....9III9.....',
    '...9IIIII9....',
    '..99IIIII99...',
    '..9aIIIIIa9...',
    '...9IIIII9....',
    '...9IIIII9....',
    '..999999999...',
    '..111111111...']);

  P('prop_barrier', [
    '................',
    '.99999999999999.',
    '.9xx11xx11xx119.',
    '.9xx11xx11xx119.',
    '.99999999999999.',
    '.9x11xx11xx11x9.',
    '.9x11xx11xx11x9.',
    '.99999999999999.',
    '..9..........9..',
    '.999........999.',
    '.111........111.']);

  P('prop_cone', [
    '......xx......',
    '......xx......',
    '.....xxxx.....',
    '.....eeee.....',
    '....xxxxxx....',
    '....xxxxxx....',
    '...xxxxxxxx...',
    '..7xxxxxxxx7..',
    '..77777777 7..',
    '..1111111111..']);

  P('prop_sign_post', [
    '..............',
    '..9999999999..',
    '..9k111111k9..',
    '..9k1kkkk1k9..',
    '..9k111111k9..',
    '..9999999999..',
    '.....9a9......',
    '.....9a9......',
    '.....9a9......',
    '.....9a9......',
    '....99a99.....',
    '....11111.....']);

  P('prop_poster', [
    '..99999999....',
    '..9s111111....',
    '..9s1eee11....',
    '..9s111111....',
    '..9s11ee11....',
    '..9s111111....',
    '..99999999....',
    '..............']);

  /* ---- containers ------------------------------------------------------- */
  P('prop_crate', [
    '..............',
    '..R9999999R...',
    '..9QRRRRRQ9...',
    '..9RQ7777QR...',
    '..9R7RRRR7R...',
    '..9R7RRRR7R...',
    '..9RQ7777QR...',
    '..9QRRRRRQ9...',
    '..R9999999R...',
    '..11111111....']);

  P('prop_box', [
    '..............',
    '....999999....',
    '...9877778a...',
    '...9777777a...',
    '...98jjjj7a...',
    '...9777777a...',
    '...9aaaaaa9...',
    '....111111....']);

  P('prop_pallet', [
    '..............',
    '..............',
    '..............',
    '..RRRRRRRRRR..',
    '..Q7QQ7QQ7QQ..',
    '..RRRRRRRRRR..',
    '..Q7QQ7QQ7QQ..',
    '..RRRRRRRRRR..',
    '..1111111111..']);

  /* ---- greenery --------------------------------------------------------- */
  // a small tree, two frames for a slow breeze
  const tree = (sway) => art([
    ('.....' + (sway ? 'KLLK.' : '.KLLK') + '....'),
    (sway ? '...KLMMLLK....' : '....KLMMLLK...'),
    (sway ? '..KLMMMMMLK...' : '...KLMMMMMLK..'),
    (sway ? '..LMMLMMMML9..' : '...LMMLMMMML9.'),
    (sway ? '..KLMMMMMMLK..' : '...KLMMMMMMLK.'),
    (sway ? '...KLMMMMLK...' : '....KLMMMMLK..'),
    '....KLLLLK....',
    '......GG......',
    '......GG......',
    '.....GQG......',
    '.....GGQ......',
    '....JJJJJ.....',
    '....11111.....']);
  bakeStrip('prop_tree', [tree(false), tree(true)], { ox: 7, oy: 13, tag: 'prop' });

  const tree2 = (sway) => art([
    (sway ? '....KLLK......' : '.....KLLK.....'),
    (sway ? '...KLMMLK.....' : '....KLMMLK....'),
    (sway ? '..KLMMMMLK....' : '...KLMMMMLK...'),
    (sway ? '..KLMMMMMLK...' : '...KLMMMMMLK..'),
    (sway ? '...KLMMMMLK...' : '....KLMMMMLK..'),
    (sway ? '....KLMMLK....' : '.....KLMMLK...'),
    '.....KLLK.....',
    '......GG......',
    '......GG......',
    '.....JJJJ.....',
    '.....1111.....']);
  bakeStrip('prop_tree_slim', [tree2(false), tree2(true)], { ox: 7, oy: 11, tag: 'prop' });

  P('prop_bush', [
    '..............',
    '...KLLKKLK....',
    '..KLMMLMMLK...',
    '..KLMMMMMLK...',
    '...KLMMMLK....',
    '....KLLLK.....',
    '....JJJJ......',
    '....1111......']);

  P('prop_planter', [
    '..............',
    '...KLLKKLLK...',
    '..KLMMLMMMLK..',
    '..9KLLKKLLK9..',
    '.9aaaaaaaaaa9.',
    '.9a99999999a9.',
    '.9aaaaaaaaaa9.',
    '.99999999999..',
    '..1111111111..']);

  /* ---- boundaries ------------------------------------------------------- */
  P('prop_fence', [
    '..............',
    '.9a9a9a9a9a9a.',
    '.9a9a9a9a9a9a.',
    '.999999999999.',
    '.9a9a9a9a9a9a.',
    '.9a9a9a9a9a9a.',
    '.999999999999.',
    '.9a9a9a9a9a9a.',
    '.111111111111.']);

  P('prop_rail', [
    '..............',
    '..............',
    '..............',
    '.999999999999.',
    '.9..........9.',
    '.999999999999.',
    '.9..9....9..9.',
    '.9..9....9..9.',
    '.1..1....1..1.']);

  P('prop_gate', [
    '.9..........9.',
    '.9kkkkkkkkkk9.',
    '.9..........9.',
    '.9a9a9a9a9a9a.',
    '.9a9a9a9a9a9a.',
    '.999999999999.',
    '.9a9a9a9a9a9a.',
    '.9a9a9a9a9a9a.',
    '.111111111111.']);

  /* ---- atmosphere ------------------------------------------------------- */
  // steam from a vent: four frames, rising and thinning
  const steam = (f) => {
    const p = new Pix(16, 20), r = mulberry(200 + f);
    for (let i = 0; i < 26; i++) {
      const t = r();
      const y = 19 - ((t * 17 + f * 3) % 18);
      const spread = (19 - y) * .35;
      const x = 8 + ((r() - .5) * (2 + spread * 2)) | 0;
      const a = .26 * (1 - (19 - y) / 22);
      p.set(x, y, '6', a); p.set(x + 1, y, '5', a * .7);
    }
    return p;
  };
  bakeStrip('fx_steam', [steam(0), steam(1), steam(2), steam(3)], { ox: 8, oy: 20, tag: 'fx' });

  // rain splash on the ground
  const splash = (f) => {
    const p = new Pix(8, 5);
    if (f === 0) { p.set(4, 3, 'b', .55); }
    if (f === 1) { p.set(3, 3, 'b', .45); p.set(5, 3, 'b', .45); p.set(4, 2, 'c', .3); }
    if (f === 2) { p.set(2, 3, 'b', .28); p.set(6, 3, 'b', .28); p.set(4, 3, '6', .3); }
    return p;
  };
  bakeStrip('fx_splash', [splash(0), splash(1), splash(2)], { ox: 4, oy: 4, tag: 'fx' });

  /* ---- interactive fixtures (game systems, not decoration) -------------- */
  // network node: the thing Mission 01 is actually about
  const node = (state, f) => {
    const p = new Pix(16, 22);
    p.rect(3, 20, 10, 2, '0', .5);
    p.rect(4, 12, 8, 8, '8'); p.frame(4, 12, 8, 8, '9');
    p.rect(6, 6, 4, 7, '9'); p.vline(7, 6, 7, 'a', .5);
    p.rect(2, 2, 12, 6, '7'); p.frame(2, 2, 12, 6, state === 'on' ? 'k' : '9');
    const c = state === 'on' ? 'k' : (state === 'off' ? 'i' : 'a');
    p.rect(4, 4, 8, 2, c, state === 'on' ? .95 : .55);
    if (f % 2 === 0) p.set(4 + (f % 8), 4, 'l');
    p.set(12, 5, state === 'on' ? 'l' : 'i');
    if (state === 'on') { p.rect(2, 1, 12, 1, 'k', .45); p.rect(1, 3, 1, 4, 'k', .3); p.rect(14, 3, 1, 4, 'k', .3); }
    return p;
  };
  bakeStrip('prop_node_off', [node('off', 0), node('off', 1), node('off', 2), node('off', 3)], { ox: 8, oy: 22, tag: 'game' });
  bakeStrip('prop_node_on', [node('on', 0), node('on', 1), node('on', 2), node('on', 3)], { ox: 8, oy: 22, tag: 'game' });

  // interaction marker floating above interactables
  const mark = (f) => {
    const p = new Pix(10, 10);
    const y = f === 0 ? 0 : (f === 1 ? 1 : 2);
    p.rect(3, y + 1, 4, 4, 'k'); p.rect(4, y, 2, 6, 'k');
    p.set(4, y + 1, 'l'); p.set(5, y + 1, 'l');
    p.rect(3, y + 6, 4, 1, 'i', .5);
    return p;
  };
  bakeStrip('fx_marker', [mark(0), mark(1), mark(2), mark(1)], { ox: 5, oy: 14, tag: 'fx' });
}
