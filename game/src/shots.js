// Screenshot scenes behind ?shot=line|takeout|rink|final. Each plays the real rules:
// stones are thrown with the real physics on a real wear map, sweeping included,
// so the frame is a moment the game genuinely produces. Same seed, same frame.
import { OPPONENTS, RINKS, SHEET, STEP } from './config.js';
import { PHASE_AIM, PHASE_SLIDE } from './world.js';
import { SCREEN_PLAY } from './render.js';

function run(world, seconds, sweepTeam = -1) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const input = {};
    if (sweepTeam === 0 && world.phase === PHASE_SLIDE && world.moving && world.moving.team === 0) {
      input.sweep = true;
    }
    world.step(STEP, input);
    if (world.phase !== PHASE_SLIDE && i > 30) break;
  }
}

/** Throw for `team` with a scripted line; sweep the whole way if asked. */
function scriptedThrow(world, team, angle, power, curl, sweep = false) {
  world.turn = team;
  world.phase = PHASE_AIM;
  world.throwStone(team, angle, power, curl);
  run(world, 40, sweep ? team : -1);
}

/** Lay a polished highway down a lane by sweeping scripted draws along it. */
function buildRoad(world, team, laneX) {
  for (let i = 0; i < 3; i += 1) {
    const angle = Math.atan2(laneX + 0.5, SHEET.teeY);
    scriptedThrow(world, team, angle, 0.6, 1, true);
    // Clear the sheet between road-building stones; the wear stays.
    world.stones = [];
    world.thrown = [0, 0];
  }
}

function place(world, team, stoneIndex, x, y) {
  const def = world.stoneFor(team, stoneIndex);
  const s = {
    def, team, x, y, vx: 0, vy: 0, spin: 0, live: true, moving: false,
    guard: y > SHEET.hogY && y < SHEET.teeY - SHEET.houseR
      && Math.hypot(x, y - SHEET.teeY) > SHEET.houseR,
    rodeRoad: 0, sweptBy: 0, hit: [],
  };
  world.stones.push(s);
  return s;
}

export function stageShot(name, world) {
  if (name === 'takeout') {
    // A full house at the foundry, then the takeout that clears it —
    // mid-collision frame, impact starburst still up.
    world.rink = RINKS[6]; // THE FOUNDRY
    world.opponent = OPPONENTS[3]; // BRUNO HALE
    world.end = 4;
    world.score = [3, 2];
    place(world, 1, 0, 0.15, SHEET.teeY + 0.1); // HILDA shot
    place(world, 1, 3, -0.55, SHEET.teeY - 0.5); // GRETA
    place(world, 0, 0, 0.75, SHEET.teeY - 0.35); // MABEL
    place(world, 1, 5, 0.45, SHEET.teeY + 0.75); // JUNO
    place(world, 0, 3, -0.3, SHEET.teeY - 2.6); // PIP guard
    world.hammer = 0;
    buildRoadQuiet(world);
    world.thrown = [4, 4]; // next player stone is BRUNO, takeout weight
    world.turn = 0;
    world.phase = PHASE_AIM;
    world.throwStone(0, Math.atan2(0.72, SHEET.teeY), 0.93, 1);
    // Step until just after first contact.
    for (let i = 0; i < 60 * 30; i += 1) {
      world.step(STEP, { sweep: world.moving && world.moving.y < 23 });
      const s = world.moving;
      if (s && s.hit.length > 0 && s.y > SHEET.teeY - 0.35) break;
      if (world.phase !== PHASE_SLIDE) break;
    }
    world.banner = {
      title: 'BRUNO REMOVES HILDA', sub: 'takeout weight — the house is open now',
      team: 0, until: world.time + 99,
    };
    return { screen: SCREEN_PLAY };
  }

  if (name === 'rink') {
    // A different rink, mid-end: guards up, roads forming, opponent to throw.
    world.end = 3;
    world.score = [2, 2];
    buildRoad(world, 0, -0.9);
    buildRoad(world, 1, 0.9);
    place(world, 0, 2, -0.35, SHEET.teeY - 2.7); // VERA guard
    place(world, 1, 1, 0.5, SHEET.teeY - 0.4); // CASPAR
    place(world, 0, 5, -0.8, SHEET.teeY + 0.3); // ROSA
    place(world, 1, 4, 1.1, SHEET.teeY - 2.2); // EMIL guard
    world.thrown = [2, 2];
    world.turn = 1;
    world.phase = 'ai';
    world.planAi();
    world.banner = {
      title: `${world.opponent.name} TO THROW`,
      sub: world.opponent.line, team: 1, until: world.time + 99,
    };
    return { screen: SCREEN_PLAY };
  }

  if (name === 'final') {
    // Last end at the Long House, ice full of roads, last stone in hand
    // with the fork priced.
    world.rink = RINKS[7]; // THE LONG HOUSE
    world.opponent = OPPONENTS[5]; // THE ICEMAN
    world.end = 6;
    world.score = [5, 5];
    world.hammer = 0;
    buildRoad(world, 0, -0.45);
    buildRoad(world, 1, 0.45);
    buildRoad(world, 0, 0.9);
    for (let i = 0; i < 3; i += 1) world.roughenIce();
    place(world, 1, 5, 0.1, SHEET.teeY + 0.05); // JUNO shot
    place(world, 1, 0, -0.7, SHEET.teeY - 0.6); // HILDA
    place(world, 0, 0, 0.85, SHEET.teeY - 0.5); // MABEL
    place(world, 0, 3, -0.25, SHEET.teeY - 2.8); // PIP guard
    place(world, 1, 2, 0.55, SHEET.teeY - 2.4); // NILS guard
    world.thrown = [5, 6];
    world.turn = 0;
    world.phase = PHASE_AIM;
    world.aim = { angle: Math.atan2(0.68, SHEET.teeY), power: 0.94, curl: 1 };
    world.banner = {
      title: 'LAST STONE — 5–5',
      sub: 'every road on this ice is one somebody swept',
      team: 0, until: world.time + 99,
    };
    return { screen: SCREEN_PLAY };
  }

  // 'line' (default): the road you built, ridden by the next stone.
  world.end = 2;
  world.score = [1, 1];
  buildRoad(world, 0, -0.45);
  place(world, 1, 3, 0.6, SHEET.teeY - 0.3); // GRETA
  place(world, 0, 2, -1.15, SHEET.teeY - 2.5); // VERA guard
  world.thrown = [1, 1];
  world.turn = 0;
  world.phase = PHASE_AIM;
  // Draw down your own polished lane, sweeping — frame it mid-slide.
  world.throwStone(0, Math.atan2(0.08, SHEET.teeY), 0.58, 1);
  for (let i = 0; i < 60 * 30; i += 1) {
    world.step(STEP, { sweep: true });
    const s = world.moving;
    if (s && s.y > 17.2) break;
    if (world.phase !== PHASE_SLIDE) break;
  }
  world.banner = {
    title: 'OTTO RIDES YOUR ROAD',
    sub: 'polished ice: farther, straighter — and it stays for their stones too',
    team: 0, until: world.time + 99,
  };
  return { screen: SCREEN_PLAY };
}

function buildRoadQuiet(world) {
  // A couple of swept lanes so the wear map is alive in the takeout frame,
  // without disturbing the placed house.
  const keep = world.stones;
  world.stones = [];
  buildRoad(world, 0, -0.45);
  buildRoad(world, 1, 0.9);
  world.stones = keep;
}
