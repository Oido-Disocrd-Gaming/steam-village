// @ts-check
// The townsfolk, SD proportions (head ~0.4 of the height), each on a loop of its own work:
//   baker     kneads dough at her counter (3 s), a lift-and-press with a hold
//   grandpa   hammers at the anvil in his workshop (1.5 s strike, anticipation and a hold)
//   soldier1  patrols the street before the gate, there and back (8 s), musket on the shoulder
//   soldier2  stands guard at the gate and salutes once every 4 s
// All are pure functions of the game clock t, so a replay of the same ticks gives the same frames.
import { createBiped, createKeyLoop, keyLoopAt, cycle, loopSway, loopBlink, rampFrom, Z } from './engine/pixelcore.js';

export const SKIN = rampFrom([0x3a2014, 0x7a4a34, 0xc08a68, 0xeec09c], 5);
const OLDSKIN = rampFrom([0x3a2418, 0x7c5442, 0xba9076, 0xe2c0a4], 5);
const APRON = rampFrom([0x3a4050, 0x6a7484, 0xa0aab8, 0xd0d8e4], 3);       // a cool flour-white, off the warm brick
const DRESS = rampFrom([0x141c50, 0x22327e, 0x3a54ac, 0x6a86d8], 4);       // the baker's indigo: a hue the brick does not hold
const LEATHER = rampFrom([0x4a3018, 0x946838, 0xcc9a5c, 0xf0c88c], 4);     // the smith's apron and boots: tan, off the dark mouth behind
const SHIRT = rampFrom([0x6a7a8a, 0x9aaaba, 0xc8d4e0, 0xf0f6fc], 4);   // a blue-grey work shirt: a hue the warm workshop does not hold
const GREY = rampFrom([0x4a4a4c, 0x8a8a8a, 0xc8c8c4, 0xf0f0ea], 4);        // white hair and beard
const COAT = rampFrom([0x1a2440, 0x2e4470, 0x4a6aa0, 0x7a9ccc], 4);
const RED = rampFrom([0x4a0e0e, 0x8a2218, 0xc84a2c], 3);   // the shako's plume and the coat's facings        // the guard's navy
const BRASS = rampFrom([0x3a2410, 0x7a5420, 0xc0902c, 0xf0d070], 3);
const HAIR = rampFrom([0x1e100a, 0x4a2a18, 0x7a4a28], 3);
const IRON = rampFrom([0x16181c, 0x34383e, 0x5c626a, 0x9aa2aa], 4);
export const RAMPS = [SKIN, OLDSKIN, APRON, DRESS, LEATHER, SHIRT, GREY, COAT, BRASS, HAIR, IRON, RED];
const OUT = 0x0c0a0a, SD = 0.4;   // SD: a head 0.4 of the height

/** box [x, y, w, h] in px → feet x, ground y */
const feet = (/** @type {number[]} */ b) => [Math.round(b[0] + b[2] / 2), Math.round(b[1] + b[3])];

// ---- baker ---------------------------------------------------------------------------------------------------
function baker(/** @type {number[]} */ box) {
  const H = Math.round(box[3]);
  const R = createBiped({ H, head: SD, build: 1.25, skin: SKIN, top: DRESS, legs: DRESS, over: APRON, overSpan: [0.62, 0.06],
    hem: 0.05, hair: HAIR, hairLen: 0.12, face: true, brow: HAIR[0], outline: OUT, z: Z.ACTOR, name: 'baker' });
  // c: cycle 0..1 · near hand u, v · far hand u, v · bow   (rest px at H; v up from the feet)
  const K = createKeyLoop([
    [0.00, 7, 0.64, 5, 0.64, 0.20],   // hands on the dough (the counter top is 0.62 H up)
    [0.20, 6, 0.76, 4, 0.76, 0.10],   // lift (anticipation)
    [0.35, 9, 0.62, 7, 0.62, 0.36],   // press down, fast
    [0.55, 9, 0.62, 7, 0.62, 0.36],   // hold
    [0.80, 7, 0.66, 5, 0.66, 0.22],   // roll back
  ]);
  const k = new Float64Array(5), lag = new Float64Array(5), [x, y] = feet(box);
  return (/** @type {any} */ r, /** @type {number} */ t) => {
    keyLoopAt(K, cycle(t, 3), k); keyLoopAt(K, cycle(t, 3) - 0.08, lag);   // follow-through: the head trails the press
    const p = R.pose;
    p.legs = 'stand'; p.turn = -1; p.bow = k[4]; p.nod = lag[4] * 0.8; p.blink = loopBlink(t, 6, 1, 2);
    p.hands[0] = k[0]; p.hands[1] = k[1] * H; p.hands[2] = k[2]; p.hands[3] = k[3] * H;
    R.build(); R.draw(r, x, y);
  };
}

// ---- grandpa ---------------------------------------------------------------------------------------------------
function grandpa(/** @type {number[]} */ box) {
  const H = Math.round(box[3]);
  let ang = 0;
  const R = createBiped({ H, head: SD, build: 1.15, skin: OLDSKIN, top: SHIRT, legs: IRON, shoes: IRON, over: LEATHER, overSpan: [0.6, 0.3],
    hem: 0.3, hair: GREY, face: true, brow: GREY[1], outline: OUT, z: Z.ACTOR, name: 'grandpa',
    parts: { hammer: { ramp: IRON, layer: 'front' }, haft: { ramp: LEATHER, layer: 'front' }, beard: { ramp: GREY, layer: 'front' } },
    add(fig, J, layer) {
      if (layer !== 'front') return;
      // the hammer: a haft along the forearm past the hand, the head across its end
      const ux = Math.cos(ang), vy = Math.sin(ang);   // the haft's angle from the key loop (rest space, + = up)
      const hu = J.handU[0] + ux * H * 0.27, hv = J.handV[0] + vy * H * 0.27;
      fig.capsule(J.handU[0], J.handV[0], hu, hv, 0.6, 0.6, fig.part.haft);
      fig.capsule(hu - vy * 3, hv + ux * 3, hu + vy * 3, hv - ux * 3, 1.8, 1.8, fig.part.hammer);
      // a white beard under the chin
      fig.capsule(J.headU + J.headR * 0.35, J.headV - J.headR * 0.6, J.headU + J.headR * 0.2, J.headV - J.headR * 1.05, 1.6, 1, fig.part.beard);
    } });
  const K = createKeyLoop([
    //  c    near u, v   far u, v   bow    haft angle
    [0.00, 6, 0.56, 3, 0.40, 0.15, -0.5],   // hammer resting on the work, pointing down at it
    [0.25, 2, 0.86, 3, 0.40, -0.05, 2.2],   // raise it up and back (anticipation)
    [0.40, 7, 0.60, 3, 0.40, 0.30, -0.9],   // strike, fast: the head lands on the anvil
    [0.55, 7, 0.60, 3, 0.40, 0.30, -0.9],   // hold on the anvil
    [0.80, 6, 0.58, 3, 0.40, 0.18, -0.6],   // ease back
  ]);
  const k = new Float64Array(6), [x, y] = feet(box);
  return (/** @type {any} */ r, /** @type {number} */ t) => {
    keyLoopAt(K, cycle(t, 1.5), k); ang = k[5];
    const p = R.pose, c = cycle(t, 1.5);
    p.legs = 'stand'; p.turn = -1; p.bow = k[4];
    p.crouch = c > 0.4 && c < 0.6 ? 1 : 0;   // the knees give on the hit and through the hold (a held whole px)
    p.blink = loopBlink(t, 6, 1, 2);
    p.hands[0] = k[0]; p.hands[1] = k[1] * H; p.hands[2] = k[2]; p.hands[3] = k[3] * H;
    R.build(); R.draw(r, x, y);
  };
}

// ---- soldiers ----------------------------------------------------------------------------------------------------
/** a guard in navy with brass, a tall shako and a musket @param {string} name */
function guard(name, /** @type {number} */ H) {
  return createBiped({ H, head: SD, build: 1.1, skin: SKIN, top: COAT, legs: COAT, hair: HAIR, belt: true, folds: 1, face: true,
    brow: HAIR[0], outline: OUT, z: Z.ACTOR, name,
    parts: { shako: { ramp: COAT, layer: 'front' }, plate: { ramp: BRASS, layer: 'front' }, plume: { ramp: RED, layer: 'front' }, musket: { ramp: LEATHER, layer: 'back' }, barrel: { ramp: IRON, layer: 'back' } },
    add(fig, J, layer) {
      if (layer === 'front') {   // the shako: a tall drum of a hat with a brass plate
        // sits ON the crown (its base at the hair line), so the face under it stays clear
        const u = J.headU - 0.5, v = J.headV + J.headR * 0.85, r = J.headR * 0.62;
        fig.capsule(u, v, u, v + r * 1.1, r, r * 0.85, fig.part.shako);
        fig.capsule(u + r * 0.55, v + r * 0.3, u + r * 0.55, v + r * 0.6, 0.8, 0.8, fig.part.plate);
        fig.capsule(u, v + r * 1.9, u, v + r * 2.3, 1, 0.6, fig.part.plume);
      } else if (layer === 'back') {   // the musket on the far shoulder
        const su = J.shU[1], sv = J.shV[1];
        fig.capsule(su - 2, sv - H * 0.3, su + 1, sv + H * 0.25, 0.8, 0.8, fig.part.musket);
        fig.capsule(su + 1, sv + H * 0.25, su + 2, sv + H * 0.42, 0.5, 0.5, fig.part.barrel);
      }
    } });
}

function patrol(/** @type {number[]} */ box) {
  const H = Math.round(box[3]), R = guard('soldier1', H), [x0, y] = feet(box), span = Math.round(box[3] * 2.2);
  const T = 8;   // there and back: 3.2 s walking each way, 0.8 s standing at each end
  return (/** @type {any} */ r, /** @type {number} */ t) => {
    const c = cycle(t, T), p = R.pose;
    let s, turn, walking;
    if (c < 0.4) { s = c / 0.4; turn = 1; walking = true; }
    else if (c < 0.5) { s = 1; turn = -1; walking = false; }
    else if (c < 0.9) { s = 1 - (c - 0.5) / 0.4; turn = -1; walking = true; }
    else { s = 0; turn = 1; walking = false; }
    const x = x0 + Math.round(s * span);   // whole px
    p.legs = walking ? 'walk' : 'stand'; p.turn = turn; p.stride = walking ? cycle(t, T, 8) : 0;   // 8 strides a loop: 2 per leg
    p.breath = walking ? 0 : loopSway(t, T, 4); p.blink = loopBlink(t, T, 2, 2);
    R.build(); R.draw(r, x, y);
  };
}

function sentry(/** @type {number[]} */ box) {
  const H = Math.round(box[3]), R = guard('soldier2', H), [x, y] = feet(box);
  const K = createKeyLoop([
    [0.00, 2, 0.32, NaN, NaN, 0],      // at attention: the near hand at the side
    [0.62, 2, 0.32, NaN, NaN, 0],
    [0.70, 5, 0.86, NaN, NaN, -0.04],  // salute: the hand snaps to the brow
    [0.88, 5, 0.86, NaN, NaN, -0.04],  // hold
    [0.96, 2, 0.32, NaN, NaN, 0],      // down
  ]);
  const k = new Float64Array(5);
  let greet = -9, near = false;   // the time the kid last came within reach, and whether the kid is there now
  return (/** @type {any} */ r, /** @type {number} */ t, /** @type {number} */ hx) => {
    // the kid walking up gets a salute of its own (1.2 s), the sentry turned to face the kid; else the 4 s drill
    const close = Math.abs(hx - x) < 40;
    if (close && !near && t - greet > 3) greet = t;
    near = close;
    const greeting = t - greet < 1.2;
    keyLoopAt(K, greeting ? 0.79 : cycle(t, 4), k);
    const p = R.pose;
    p.legs = 'stand'; p.turn = greeting && hx > x ? 1 : -1; p.bow = k[4]; p.breath = loopSway(t, 4, 1); p.blink = loopBlink(t, 8, 1, 2);
    p.hands[0] = k[0]; p.hands[1] = k[1] * H; p.hands[2] = NaN; p.hands[3] = NaN;
    R.build(); R.draw(r, x, y);
  };
}

/** @param {Array<{ id: string, box: number[] }>} figs the plan's figure boxes (px) */
export function createTown(figs) {
  const by = (/** @type {string} */ id) => /** @type {{ box: number[] }} */ (figs.find((f) => f.id === id)).box;
  const draws = [baker(by('baker')), grandpa(by('grandpa')), patrol(by('soldier1')), sentry(by('soldier2'))];
  const B1 = by('soldier1'), span = Math.round(B1[3] * 2.2);
  return {
    /** @param {any} r @param {number} t the game clock, s @param {number} hx the kid's x (px): the sentry salutes it */
    draw(r, t, hx = -1e9) { for (const d of draws) d(r, t, hx); },
    /** the actor boxes for the checks; the patrol's box covers its beat; the workers' boxes take in the arm and the
     * tool they reach out with (facing left), or the check reads their own sleeve as the background */
    boxes() {
      const REACH = 10;
      return figs.map((f) => f.id === 'soldier1' ? { name: f.id, x: f.box[0], y: f.box[1], w: f.box[2] + span, h: f.box[3] }
        : f.id === 'baker' || f.id === 'grandpa' ? { name: f.id, x: f.box[0] - REACH, y: f.box[1], w: f.box[2] + REACH, h: f.box[3] }
        : { name: f.id, x: f.box[0], y: f.box[1], w: f.box[2], h: f.box[3] });
    },
  };
}
