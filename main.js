// @ts-check
// A game: plan.json as a level that plays. `new-project --kind game` copies this file as main.js.
//
// ONE plan gives the picture and the collision. blockoutScene paints the plan's shapes, sky in bands, and returns the
// palette of the first frame (the lit ramps of every material: B.colors). planGrid turns the play plane's
// `cast: 'slab'` shapes (ground and ledges seen in section) into the 8 px collision grid, and the `ground` stage
// below paints exactly those tiles, so what looks solid is solid.
//   the level   a step one tile high becomes a slope (`slopes`): a walker holding one direction climbs it instead of
//               stopping dead. The world's two side walls stand INSIDE the grid (createTilemap `inset`): the grid's
//               own end stops the 8 px body, not the figure drawn round it, which the frame would cut. A taller step
//               is a wall the player jumps: make it one on purpose.
//   the ground  its cut face is painted as strata. Keep it to 12 % of the frame or less, or give it more than one
//               kind of layer: a tall face in one tone is the dead slab at the foot of the frame.
//   the hero    createPlatformer on that grid, drawn by createHero, starts at the plan's `start`; the camera
//               follows, so the FIRST VIEW is the frame round `start`: stage it like a still (the hero and the
//               subjects the brief names are in it).
//   the lamps   each lamp of the plan is a kit under ONE life manager (round.mjs reads __px.life). A lamp's body is
//               a plan shape with role 'light' at emissive 90–130; no bloom halo. A lamp set on a pane or an opening
//               that lies on a wall is SOFT at .3: its pool is the wall's glow, hard rings as a plain point light.
//   ?demo=1     an autopilot walks from start to the far end (every recorded game needs one). REPLACE its route.
//
//   node $S/scripts/node-run.mjs main.js --hold right --ticks 1800 --trace 60 --fields x,vx,state   # holding one way: account for every stop
//   node $S/scripts/shot.mjs index.html --out shots/first.png --view final,prelut,albedo,normal,light,occluder --step 60 --scale 2
//
// From here the plan stays the map and this file becomes the game: replace ART.stages entry by entry with bake
// stages of your own, and add every new ramp to the palette beside B.colors with its lit ramps (mixRamps).
import plan from './plan.json' with { type: 'json' };
import {
  createApp, STEP, setFrame, withUrlEnv, bakeScene, blockoutScene, planGrid, planShapeBox, Z, FACE_MIN_H,
  rampFrom, buildPalette, registerPalette, hexToLinear,
  shapeMask, shapeFn, formRelief, formPlane, patternOf, paintSurface,
  createTilemap, createMoverWorld, createPlatformer, createPilot, createVirtualInput, createCamera, createHero,
  createWind, createLife, createLamp, createCollider, createPuffs, createRotor, createRowDrift, createJet, createParticles, cycle, createHanger, createCritters, createDrifter, shapeOf, formOf, materialOf,
} from './engine/pixelcore.js';
import { createTown, RAMPS as TOWN } from './npcs.js';

const [W, H] = plan.size, S = setFrame(W, H), px = S.px;      // every default length follows the plan's frame

// ---- 1. The plan: its picture, its palette, its collision -----------------------------------------------------
const PLAY = (plan.planes.find((/** @type {any} */ p) => p.depth === 0 && p.name !== 'sky') ?? {}).name;
/** ground and ledges seen in section: the collision grid, painted by the `ground` stage @param {any} s */
const isSlab = (s) => s.plane === PLAY && s.material?.cast === 'slab' && s.figure !== true;
const B = blockoutScene(plan, { view: [W, H], figures: false });      // light, lamps, regions, start, the palette
const ART = blockoutScene({ ...plan, shapes: plan.shapes.filter((/** @type {any} */ s) => !isSlab(s)) }, { view: [W, H], figures: false,
  paint: { shapeOf, formOf, materialOf, paintSurface } });   // surfaces: forms and patterns, not flat fills
const GRID = planGrid(plan, [W, H], { slopes: true });
const slab = plan.shapes.filter(isSlab).sort((/** @type {any} */ a, /** @type {any} */ b) => b.shape.box?.[2] * b.shape.box?.[3] - a.shape.box?.[2] * a.shape.box?.[3])[0];
/** the ground's ramp and body step: those of the plan's largest slab */
const GROUND = (slab && plan.palette.ramps[slab.material.ramp]) || [0x2b313c, 0x454d5a, 0x5f6878, 0x848e9d, 0xa9b3c2];
const GBODY = Math.min(GROUND.length - 2, Math.max(1, slab?.material.body ?? GROUND.length >> 1));

// PLACEHOLDER hero ramps, dark → light: REPLACE. A value plan even for a stand-in: dark legs, a light top, light skin,
// the darkest outline, one accent the scene behind does not hold, and hair darker than the skin in a hue of its own:
// a head in greys is lost against a grey sky, dark or light.
// the kid: a teal-green shirt the brass town does not hold, dark shorts, ginger hair, a red scarf that flies
const SKIN = TOWN[0];
const TOP = rampFrom([0x020a08, 0x061c16, 0x0c2c24, 0x163e34], 4);   // dark teal: a value step under the lit brick   // darker than the brick and the counter
const LEGS = rampFrom([0x0e1016, 0x232832, 0x3c4452], 3);
const ACCENT = rampFrom([0x4a0e0e, 0xa42a1c, 0xe8603a], 3);
const HAIR = rampFrom([0x140a08, 0x3a2014, 0x6a3c22], 3);   // dark: a ginger head was lost on the brick
registerPalette('plan', buildPalette({ colors: B.colors, ramps: [TOP, LEGS, ACCENT, HAIR, ...TOWN] }));

// The plan's key, fill and sky, one haze step per plane. areas: where life.areas writes the lamps' spill.
// cloud shadow: smog masses slide over the town and the planes behind (the key that is seen to move)
const ENV = withUrlEnv(B.stack.apply({ ...B.env, palette: 'plan', areas: [], bloom: { halo: 0 }, lights: { dither: 0.02 },
  sun: { ...(B.env.sun ?? {}), cookie: { kind: 'cloud', contrast: 0.3, scale: 220, speed: 10, far: 0.8, coverage: 0.5, softness: 0.2 } } }));

/** the plan's lamps as the checks read them (a light takes LINEAR rgb); soft at .3 on a pane or an opening on a wall */
const LIGHTS = B.lamps.map((l, i) => {
  const [w, h] = B.layerBox[l.layer], on = [0, 0];
  for (const s of /** @type {any[]} */ (plan.shapes)) {
    const b = B.layerOf[s.plane] === l.layer && !s.figure && planShapeBox(s.shape), u = b && l.x / w - b[0], v = b && l.y / h - b[1];
    if (b && u >= 0 && u <= b[2] && v >= 0 && v <= b[3]) on[/light|opening/.test(s.role) ? 0 : 1]++;
  }
  return { name: `lamp${i + 1}`, ...l, color: hexToLinear(l.color), kind: 'point', intensity: 1, ...(on[0] && on[1] ? { soft: true, intensity: 0.3 } : {}) };
});

/** The ground, from the grid's own tiles. @type {import('./engine/world/bake.js').StageDef} */
const ground = {
  name: 'ground', paint(ctx) {
    const P = ctx.layers.surface, s = /** @type {NonNullable<typeof ctx.surface>} */ (ctx.surface), seed = ctx.seed;
    const body = shapeMask(s.solid, s.w, s.h), crust = shapeFn(0, 0, s.w, s.h, (x, y) => (s.solid[y * s.w + x] && s.up[y * s.w + x] <= 2 ? 1 : 0));
    // STRATA: long courses laid along the ground on a relief body, so the cut face shows layers and takes the key on
    // its bumps. occ 255: the ground is what lamps must not shine through. Bumps under about 0.02 leave the form flat.
    paintSurface(P, body, formRelief({ surface: s, round: px(8), bumps: [[0.02 / S.k, S.len(9)], [0.06 / S.k, S.len(4)]], seed }),
      { ramp: GROUND, body: GBODY, pattern: patternOf('courses', { cell: [px(46), px(7)], seed: seed + 1 }), wear: 0.35, occ: 255, seed: seed + 1 }, { z: Z.SURFACE });
    // the top two px face UP: the lit edge the hero walks on
    paintSurface(P, crust, formPlane({ pitch: 60 }), { ramp: GROUND, body: GBODY + 1, occ: 255 }, { z: Z.SURFACE, ztest: false });
  },
};

// ---- 2. The hero ------------------------------------------------------------------------------------------------
// A face is judged from FACE_MIN_H px up and needs 8 px of skin round its eye: this rig has them 2 px above that
// height. A hero that would come out just under it is drawn AT it.
const AH = px(26), HERO_H = AH >= 20 && AH < FACE_MIN_H + 2 ? FACE_MIN_H + 2 : AH;
/** the side walls stand half the hero's height inside the world: the figure (a stride wider than its body) stays whole in the frame */
const END = Math.ceil(HERO_H / 2);
const MAP = createTilemap(GRID, { inset: END });
const HERO = createHero({ H: HERO_H, skin: SKIN, top: TOP, legs: LEGS, hair: HAIR, brow: LEGS[0], outline: 0x0a0c11, head: 0.42, build: 0.9, z: Z.HERO,
  name: 'hero', face: true,
  // a newsboy cap in the scarf's red (the only red in town besides the awning): a light shape on top of the head, off the brick and the dark doorways
  parts: { cap: { ramp: ACCENT, layer: 'head' }, peak: { ramp: ACCENT, layer: 'head' } },
  add(/** @type {any} */ fig, /** @type {any} */ J, /** @type {string} */ layer) {
    if (layer !== 'head') return;
    fig.ellipse(J.headU - 0.5, J.headV + J.headR * 0.62, J.headR * 1.02, J.headR * 0.5, fig.part.cap);
    fig.capsule(J.headU + J.headR * 0.4, J.headV + J.headR * 0.42, J.headU + J.headR * 1.25, J.headV + J.headR * 0.36, 0.9, 0.7, fig.part.peak);
  }, cloth: { joint: 'neck', ramp: ACCENT, n: 6 },
  ground: (x, y) => MAP.groundBelow(x, y - 2, H) });
const [WW, WH] = [GRID.pxW, GRID.pxH];
const TOWNS = createTown(plan.shapes.filter((/** @type {any} */ s) => s.figure).map((/** @type {any} */ s) => {
  // feet on the ground's top (the plan's box rounds a px or two into the street)
  const b = planShapeBox(s.shape), h = Math.round(b[3] * WH), gy = streetAt(Math.round((b[0] + b[2] / 2) * WW));
  return { id: s.id, box: [b[0] * WW, gy - h, b[2] * WW, h] };
}));
/** where the hammer lands: the anvil's top, a little in from grandpa's side */
const ANVIL = (() => { const a = plan.shapes.find((/** @type {any} */ s) => s.id === 'anvil'), b = a ? planShapeBox(a.shape) : [0.405, 0.835, 0.022, 0.055];
  return [Math.round((b[0] + b[2] * 0.75) * WW), Math.round(b[1] * WH)]; })();
/** the controller's own run speed, read once: sprinting writes feel.RUN_MAX every tick */
let RUN0 = 0;
const IDLE = createVirtualInput(['left', 'right', 'up', 'down', 'jump']);   // what a replay with nobody at the keys reads

/** the street's top under column x: up from the grid's bottom through the solid ground (a ledge above is not the street) @param {number} x */
function streetAt(x) {
  const tx = Math.max(0, Math.min(GRID.w - 1, x >> 3));
  let ty = GRID.h - 1;
  while (ty > 0 && GRID.kinds[(ty - 1) * GRID.w + tx] === 1) ty--;
  return ty * 8;
}

/** the first standing place at or after column x: [x, y of the ground's top] @param {number} x */
function standAt(x) {
  for (let e = (END >> 3) + 1, tx = Math.max(e, Math.min(GRID.w - 1 - e, x >> 3)); tx < GRID.w - e; tx++)
    for (let ty = 1; ty < GRID.h; ty++) if (GRID.kinds[ty * GRID.w + tx] === 1 && GRID.kinds[(ty - 1) * GRID.w + tx] === 0) return [tx * 8 + 4, ty * 8];
  return [x, GRID.pxH - 8];
}

/** the town's moving things, in world px (a far-plane kit in that layer's px) @param {any} life */
function addTownLife(life) {   // returns the steam vent (the step lifts a body in it)
  const [, , , , LEATHER, , GREY, COAT, BRASS, , IRON, RED] = TOWN;
  const at = (/** @type {number} */ fx, /** @type {number} */ fy) => [Math.round(fx * WW), Math.round(fy * WH)];
  const [cx, cy] = at(0.3725, 0.18), [bx, by] = at(0.625, 0.42), [gx, gy] = at(0.5075, 0.4325);
  life.add(createPuffs({ x: cx, y: cy, preset: 'smoke', colors: [IRON[3], IRON[2], IRON[1]], light: 1 }));          // coal smoke from the workshop chimney: darker than the smog sky
  life.add(createPuffs({ x: bx, y: by, preset: 'steam', colors: [GREY[3], GREY[1], IRON[2]], light: 1, apart: true, rate: 1.5 }));   // the boiler chuffs
  life.add(createRotor({ x: gx, y: gy, r: px(8), preset: 'wheel', width: 0.35, speed: 1.2, colors: [IRON[1], BRASS[1], BRASS[2]], z: Z.ACTOR + 0.03 }));   // the gear turns
  const [sx2, sy2] = at(0.214, 0.535);
  life.add(createHanger({ x: sx2, y: sy2, len: px(6), preset: 'sign', bob: { w: 22, h: 12 }, colors: TOWN[9], z: Z.ACTOR + 0.02 }));   // dark walnut on the lit brick; just behind the figures, in front of the wall   // the bakery's sign, in the wind
  for (const fx of [0.805, 0.955]) { const [hx, hy] = at(fx, 0.42); life.add(createHanger({ x: hx, y: hy, len: px(3), preset: 'sign', bob: { w: 6, h: 14 }, colors: TOWN[11], z: Z.ACTOR + 0.02 })); }   // red pennants on the gate posts, in the same wind
  life.add(createCritters({ spots: [[244, 240], [256, 232], [271, 232], [286, 232]], preset: 'birds', colors: [IRON[1], IRON[0], GREY[2]] }));   // pigeons: the kid scatters them
  const far = B.stack.planes.find((p) => p.name === 'far'), [fw, fh] = B.layerBox[far ? 'far' : 'play'] ?? [WW, WH];
  // smog clouds on the sky: long low bands, a step darker than the sky, drifting with the wind's direction
  const sky = B.stack.planes.find((p) => p.name === 'sky'), [kw, kh] = B.layerBox[sky ? 'sky' : 'play'] ?? [WW, WH];
  const SMOG = [0xb08460, 0xc89a70];
  for (const [i, [cy0, cw, ph]] of [[0.06, 90, 0], [0.14, 64, 0.2], [0.22, 110, 0.45], [0.1, 76, 0.62], [0.3, 96, 0.83]].entries())
    life.add(createDrifter({ plane: sky, path: [[-cw, kh * cy0], [kw + cw, kh * cy0]], mode: 'wrap', speed: 3 + i, phase: ph, w: cw, h: 10, pad: 4,
      draw(/** @type {any} */ b, /** @type {number} */ x, /** @type {number} */ y) {
        const h = cw >> 1;
        b.rect(x - h, y, cw, 3, SMOG[0]); b.rect(x - h + 8, y - 3, cw - 20, 3, SMOG[0]); b.rect(x - h + 14, y - 5, cw >> 2, 2, SMOG[1]); b.rect(x - h + 10, y - 3, cw >> 3, 1, SMOG[1]);
      } }));
  // the far chimneys smoke too, in the far layer's px (hazed with it)
  for (const [fx, fy] of [[0.155, 0.06], [0.4475, 0.1], [0.7075, 0.08], [0.8675, 0.04]])
    life.add(createPuffs({ plane: far, x: Math.round(fx * fw), y: Math.round(fy * fh), preset: 'smoke', colors: [IRON[3], IRON[2], IRON[1]], light: 1, len: 40, sizes: [2, 4, 5, 3] }));
  // an elevated steam train crossing the far town on its viaduct, smoke trailing from the engine
  const train = life.add(createDrifter({ plane: far, path: [[-90, Math.round(fh * 0.29)], [fw + 90, Math.round(fh * 0.29)]], mode: 'wrap', speed: 14, phase: 0.3, w: 76, h: 12, pad: 30,
    draw(/** @type {any} */ b, /** @type {number} */ x, /** @type {number} */ y) {
      b.rect(x - 40, y + 4, 80, 1, IRON[0]);                                   // the viaduct's rail under it
      for (let c = 0; c < 3; c++) { const cx = x - 38 + c * 19; b.rect(cx, y - 3, 17, 6, COAT[1]); b.rect(cx, y - 4, 17, 1, COAT[2]); b.rect(cx + 2, y - 2, 13, 2, BRASS[2]); }
      b.rect(x + 20, y - 2, 16, 5, IRON[1]); b.rect(x + 22, y - 6, 6, 4, IRON[0]); b.rect(x + 31, y - 7, 2, 5, IRON[0]); b.rect(x + 35, y, 2, 3, RED[1]);
    } }));
  train.carry(createPuffs({ x: 32, y: -8, preset: 'smoke', colors: [IRON[3], IRON[2], IRON[1]], light: 1, len: 26, sizes: [2, 3, 4, 2], wind: -0.8 }));
  life.add(createDrifter({ plane: far, path: [[-40, fh * 0.13], [fw + 40, fh * 0.11]], mode: 'wrap', speed: 6, w: 46, h: 20, bob: { amp: 1, period: 6 },
    draw(/** @type {any} */ b, /** @type {number} */ x, /** @type {number} */ y) {   // an airship: envelope, ribs, gondola, a red fin
      b.rect(x - 18, y - 7, 36, 10, BRASS[1]); b.rect(x - 21, y - 5, 42, 6, BRASS[1]); b.rect(x - 16, y - 7, 32, 3, BRASS[2]);   // the envelope, lit along its top
      for (const rx of [-11, -3, 5, 13]) b.rect(x + rx, y - 7, 1, 10, BRASS[0]);                                             // its ribs
      b.rect(x + 19, y - 9, 4, 6, RED[1]); b.rect(x + 19, y + 1, 4, 3, RED[1]);                                               // the tail fins
      b.rect(x - 6, y + 4, 1, 2, IRON[0]); b.rect(x + 5, y + 4, 1, 2, IRON[0]); b.rect(x - 7, y + 6, 14, 4, COAT[0]);          // rigging, the gondola
      b.rect(x - 5, y + 7, 2, 1, BRASS[2]); b.rect(x - 1, y + 7, 2, 1, BRASS[2]); b.rect(x + 3, y + 7, 2, 1, BRASS[2]);        // its lit windows
      const blade = (x >> 1) & 1;   // the propeller turns as the ship moves: two held frames
      b.rect(x + 8, y + 5 + blade * 2, 1, 4 - blade * 2, IRON[1]); b.rect(x + 7 - blade, y + 7, 3 + blade * 2, 1, IRON[1]);
    } }));
  // a street steam vent by the ledge: a hiss (the tell), then a jet that lifts whoever stands on it
  return life.add(createJet({ x: Math.round(0.688 * WW), y: 240, dir: -90, len: 70, idle: 2.2, tell: 0.5, active: 1.1, push: 260, preset: 'steam',
    colors: [GREY[3], GREY[2], GREY[1]] }));
}

/**
 * The running game, built fresh on every reset (same seed = the same run again).
 * @param {any} app
 */
function createSim(app, /** @type {any} */ baked) {
  const seed = app.seed, demo = !!app.param('demo', false), [sx, sy] = standAt(B.start[0]), goal = GRID.pxW - px(40);
  const cam = createCamera({ viewW: W, viewH: H, seed });
  const sim = {
    cam, goal, done: false, stuck: 0, t: 0,
    world: /** @type {any} */ (null), ctl: /** @type {any} */ (null), pilot: /** @type {any} */ (null),
    life: /** @type {any} */ (null), wind: /** @type {any} */ (null), vent: /** @type {any} */ (null), flash: /** @type {any} */ (null),
    ps: /** @type {any} */ (null), spark: 0, sprint: false, RUN: 0,
    reset() {
      sim.world = createMoverWorld(MAP);
      sim.ctl = createPlatformer(sim.world, sx - 4, sy - 16, { onEvent: (/** @type {string} */ type, /** @type {any} */ e) => app.events.emit(type, e) });
      // the route: walk to the far end (gaps and low walls are jumped). REPLACE with the level's own steps
      // beats: back to watch the baker, over the crates, a look into the workshop, a running jump onto the ledge, past the guards
      sim.pilot = createPilot(sim.ctl, [{ to: 174 }, { wait: 1.2 }, { to: 372 }, { wait: 1.5 }, { to: 620 }, { wait: 0.6 }, { to: 640 }, { jump: true, to: 700 }, { wait: 0.5 }, { to: 752 }, { wait: 1.4 }, { to: goal }], { onEvent: (/** @type {string} */ type) => { if (type === 'stuck') sim.stuck++; } });
      sim.done = false; sim.stuck = 0; sim.t = 0; RUN0 = RUN0 || sim.ctl.feel.RUN_MAX; sim.RUN = RUN0;   // the run speed from the first build ever (feel may be shared)
      HERO.reset(sim.ctl.anim.x, sim.ctl.anim.y, 1);
      // ONE wind and ONE manager for everything alive: add blades, hangers, critters, weather here (life.add)
      sim.wind = createWind({ x: S.len(10), gust: S.len(16), seed });
      ENV.areas.length = 0;
      sim.life = createLife({ wind: sim.wind, events: app.events, collider: createCollider({ tilemap: MAP }), view: [W, H], seed, layers: B.stack });
      for (const [i, l] of B.lamps.entries()) {
        const plane = B.stack.planes.find((p) => p.name === l.layer);   // a lamp behind the play plane lives in that layer's px
        const { name, color, intensity, soft } = LIGHTS[i];
        // lamps 3-5 are the street's gas lamps: they catch when the kid comes near and hold 4 s after; the forge flickers
        const gas = i >= 2, forge = i === 1;
        sim.life.add(createLamp({ x: l.x, y: l.y, color, intensity, soft, radius: l.radius, model: forge ? 'flame' : 'steady', important: i === 0, name,
          ...(gas ? { lit: false, proximity: { radius: 56, hold: 4 } } : {}), ...(plane ? { plane } : {}) }));
      }
      sim.vent = addTownLife(sim.life);
      // the strike flash: a small warm light at the anvil, lit on each hit and out a beat later (an event's light, not a loop)
      sim.flash = sim.life.add(createLamp({ x: ANVIL[0], y: ANVIL[1] + 3, color: 0xffa040, intensity: 0.45, radius: 20, model: 'steady', lit: false, name: 'strike' }));
      // sparks off the anvil on each of grandpa's strikes (his loop: 1.5 s, the hit at 0.40 of it)
      sim.ps = createParticles({ capacity: 128, seed });
      sim.spark = sim.ps.define({ burst: 7, angle: -90, spread: 150, speed: [50, 120], life: [0.15, 0.4], gravity: 320, drag: 2, size: [1, 1],
        colors: [0xfff0b0, 0xf0d070, 0xc0902c], alpha: [1, 0.6], emissive: [1, 0.5], blend: 'add', collide: 'bounce', bounce: 0.4 });
      // the smog sky's bands creep past each other (the sky layer's own px)
      const skyBuf = baked.buffers.sky, sp = B.stack.planes.find((p) => p.name === 'sky');
      if (skyBuf) sim.life.add(createRowDrift({ layer: skyBuf, name: 'sky', plane: sp, rows: [0.0, 0.1, 0.2, 0.3, 0.42].map((f, i) => ({ y: Math.round(f * skyBuf.h), h: Math.round(0.1 * skyBuf.h) + (i === 4 ? Math.round(0.2 * skyBuf.h) : 0), speed: [-2, -3, -4, -5, -6][i] })) }));
      cam.setScene({ pxW: GRID.pxW, pxH: GRID.pxH });
      cam.snap(sim.ctl.body);                                  // the first view: the frame round the start
    },
    /** One fixed tick. @param {number} dt @param {any} input the keys, or the autopilot's */
    step(dt, input) {
      const { world, ctl, pilot, life, wind } = sim;
      const c0 = cycle(sim.t, 1.5);
      sim.t += dt;
      if (c0 < 0.4 && cycle(sim.t, 1.5) >= 0.4) { sim.ps.burst(sim.spark, ANVIL[0], ANVIL[1]); sim.flash.ignite(); }
      if (c0 < 0.62 && cycle(sim.t, 1.5) >= 0.62) sim.flash.douse();
      sim.ps.update(dt, MAP, sim.wind.sample);
      world.update(dt);
      if (demo) pilot.update(dt);
      ctl.feel.RUN_MAX = sim.sprint && !demo ? sim.RUN * 1.6 : sim.RUN;   // Shift / C held: the kid sprints
      ctl.update(dt, demo ? pilot.input : input);
      if (sim.vent.pushAt(ctl.body)) ctl.vy = Math.min(ctl.vy, -sim.vent.force[1] * -1);   // the jet lifts the kid (force is px/s along its dir, up)
      if (ctl.body.y > GRID.pxH + px(40)) { ctl.body.x = sx - 4; ctl.body.y = sy - 16; }   // fell out of the world: back to the start
      if (ctl.anim.x >= goal) sim.done = true;
      HERO.update(dt, ctl.anim, wind.sample);                  // the figure reads the controller; it never moves it
      life.actor(ctl.body, ctl.anim.vx, ctl.anim.vy);          // the hero parts and bumps things this tick
      life.update(dt, cam);
      cam.update(dt, ctl.body);
    },
  };
  sim.reset();
  return sim;
}

// ---- 3. The scene and the app -----------------------------------------------------------------------------------
/** the life counts of the running scene (round.mjs reads __px.life) */
let lifeStats = () => /** @type {any} */ (null);

/** @param {any} app */
function level(app) {
  const baked = bakeScene({ grid: GRID, layers: B.stack.layers, stages: [ground, ...ART.stages], view: [W, H], size: B.size, seed: B.seed });
  const sim = createSim(app, baked);
  lifeStats = () => sim.life.stats;
  return {
    camera: sim.cam,
    enter() {
      app.renderer.setEnvironment(ENV);
      app.renderer.preloadPalette('plan');
      app.setLayers(baked);                                    // the whole result: per-stage bake times in node-run.mjs
    },
    update(/** @type {number} */ dt) { sim.sprint = app.input.down('dash'); sim.step(dt, app.input); },
    time(/** @type {number} */ t) {                             // a still or a clip: the state at scene time t, replayed
      sim.reset();
      for (let i = 0, n = Math.round(t / STEP); i < n; i++) sim.step(STEP, IDLE);
    },
    render(/** @type {any} */ r) {
      sim.life.draw(r.batch, 0, r.camera);                     // kits behind the hero
      TOWNS.draw(r, sim.t, sim.ctl.anim.x);
      HERO.draw(r);
      sim.ps.drawInto(r.batch, r.fx);                          // the anvil's sparks
      sim.life.draw(r.batch, 1);                               // kits in front
      sim.life.drawFx(r.fx);
      sim.life.lights(r);                                      // the lamps (the nearest ten lit a frame)
      sim.life.areas(ENV);                                     // their spill on the planes behind
    },
    // __px.state() merges inspect(): what node-run.mjs --trace prints and what a test asserts
    inspect() {
      const A = sim.ctl.anim;
      return { x: Math.round(A.x), y: Math.round(A.y), vx: Math.round(A.vx), vy: Math.round(A.vy), grounded: !!A.grounded, state: A.state, pose: HERO.states.state,
        camX: Math.round(sim.cam.x), goal: sim.goal, inset: END, done: sim.done, stuck: sim.stuck, warnings: [...B.warnings, ...sim.life.warnings], lamps: B.lamps.length, regions: B.regions.length, life: { ...sim.life.stats }, pilot: sim.pilot.report() };
    },
    // role 'hero' turns the face test of the lit-frame check on; state: the checks over a clip are per state
    boxes() { const A = sim.ctl.anim; return [{ name: 'hero', role: 'hero', state: HERO.states.state, x: A.x - px(8), y: A.y - HERO_H - 2, w: px(16), h: HERO_H + 2 }, ...TOWNS.boxes()]; },
  };
}

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('view'));
const app = await createApp({ canvas, width: W, height: H, seed: B.seed, scenes: { level }, initial: 'level',
  input: { preset: 'platformer' }, rendererOptions: { depth: B.stack.depth }, audio: { manifest: {}, storageKey: 'game.audio' } });
const page = /** @type {any} */ (globalThis).__px;
if (page) { page.life = () => lifeStats(); page.lights = () => LIGHTS; }   // the kits and the lights, for the checks
app.start();
canvas.focus();
