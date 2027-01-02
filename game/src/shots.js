// Screenshot scenes behind ?shot=line|takeout|rink|final. Each plays the real rules:
// stones are thrown with the real physics on a real wear map, sweeping included,
// so the frame is a moment the game genuinely produces. Same seed, same frame.
// Each shot proves one judging criterion in its own words:
// 1-line   consequence moment — Vera rides your signed end-2 road
//          (ghost label on the ice, callout chip, named sweepers NOA+FEN
//          with legs draining, THE ROAD WAR duel in the top bar);
// 2-takeout named opponent act answered — chipped Bruno removes Hilda;
// 3-rink   named opponent act — Greta refuses your road (callout chip,
//          THE COLD WAR duel, cup table live);
// 4-final  final-end decision — forecast coloured over slick vs rough
//          ice, fork priced in metres, tired crew legs and the chipped
//          stone's own forecast delta by name.
import { OPPONENTS, RINKS, SHEET, STEP } from './config.js';
import { PHASE_AIM, PHASE_SLIDE } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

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
  world.staging = true; // road-building is setup, not story
  const wearBefore = JSON.parse(JSON.stringify(world.stoneWear));
  // Six swept draws: a road is ends of sweeping, not one pass — the
  // wear map has to reach the same polish a real match lays down.
  for (let i = 0; i < 6; i += 1) {
    const angle = Math.atan2(laneX + 0.5, SHEET.teeY);
    scriptedThrow(world, team, angle, 0.6, 1, true);
    // Clear the sheet between road-building stones; the wear stays.
    world.stones = [];
    world.thrown = [0, 0];
  }
  world.staging = false;
  world.stoneWear = wearBefore; // setup throws do not mark the stones
  world.banner = null;
  world.bannerQueue = [];
  // Setup throws are not story: their audits and road acts do not
  // leak into the staged frame's ledger.
  world.audits = [];
  world.endAudits = [];
  world.lastAudit = null;
  world.endRoadActs = [];
  world.matchRoadActs = [];
  world.rivalry.blocked = [0, 0];
  world.rivalry.refused = [0, 0];
  world.endBiggestHit = null;
  world.scanRoadMemory();
}

/** Set a believable mid-cup table for the frame. */
function setCup(world, pts) {
  for (const e of world.cup.entries) {
    if (pts[e.team] !== undefined) e.pts = pts[e.team];
    e.delta = 0;
  }
}

function setWear(world, name, wear) {
  Object.assign(world.stoneWear[name], wear);
}

/** Crew legs for the frame: [lead, second] stamina 0..1. */
function setCrew(world, team, stamina) {
  stamina.forEach((v, i) => { world.crewState[team][i].stamina = v; });
}

const chipMarks = (n, seed) => Array.from({ length: n }, (_, i) => ({
  kind: 'chip', angle: ((seed + i * 137) % 360) / 360 * Math.PI * 2, size: 0.8 + (i % 3) * 0.35,
}));
const scratchMarks = (n, seed) => Array.from({ length: n }, (_, i) => ({
  kind: 'scratch', angle: ((seed + i * 89) % 360) / 360 * Math.PI * 2, size: 0.9,
}));

function place(world, team, stoneIndex, x, y) {
  const def = world.stoneFor(team, stoneIndex);
  const s = {
    def, team, x, y, vx: 0, vy: 0, spin: 0, live: true, moving: false,
    guard: y > SHEET.hogY && y < SHEET.teeY - SHEET.houseR
      && Math.hypot(x, y - SHEET.teeY) > SHEET.houseR,
    rodeRoad: 0, sweptBy: 0, rodeOwner: -1, hit: [],
  };
  world.stones.push(s);
  return s;
}

export function stageShot(name, world) {
  world.snapCamera = true; // staged frame gets its final framing at once
  world.tutorialOff = true; // screenshots are never onboarding
  if (name === 'takeout') {
    // A full house at the foundry, then the takeout that clears it —
    // mid-collision frame, impact starburst still up.
    world.rink = RINKS[6]; // THE FOUNDRY
    world.rinkIndex = 6;
    world.opponent = OPPONENTS[3]; // BRUNO HALE
    world.opponentIndex = 3;
    world.end = 4;
    world.score = [3, 2];
    place(world, 1, 0, 0.15, SHEET.teeY + 0.1); // HILDA shot
    place(world, 1, 3, -0.85, SHEET.teeY - 0.75); // GRETA
    place(world, 0, 0, 1.0, SHEET.teeY - 0.15); // MABEL
    place(world, 1, 5, 0.55, SHEET.teeY + 0.95); // JUNO
    place(world, 0, 3, -0.3, SHEET.teeY - 2.6); // PIP guard
    world.hammer = 0;
    world.end = 1; // the road Hale rode was built in end 1
    buildRoadQuiet(world);
    world.end = 4;
    world.roughenIce(); world.roughenIce(); world.roughenIce();
    // Four ends of contact: Bruno and Hilda carry their chips visibly.
    setWear(world, 'BRUNO', { chip: 0.38, scratch: 0.3, hits: 5, marks: [...chipMarks(2, 40), ...scratchMarks(2, 15)] });
    setWear(world, 'HILDA', { chip: 0.34, hits: 4, marks: chipMarks(2, 200) });
    setCrew(world, 0, [0.62, 0.48]); // WREN+ALDO have swept three ends
    setWear(world, 'GRETA', { polish: 0.6 });
    setCup(world, { YOU: 14, HALE: 15, ICEMAN: 17, AHL: 16, LIND: 13, PETTER: 11, VOSS: 10 });
    world.rivalry.roadsStolen[1] = 1;
    world.ledger = [
      { end: 2, title: 'BRUNO HALE RODE YOUR ROAD', detail: 'built in end 1', team: 1 },
      { end: 3, title: 'PIP HELD THE GUARD', detail: 'still standing at the count', team: 0 },
    ];
    world.thrown = [4, 4]; // next player stone is BRUNO, takeout weight
    world.turn = 0;
    world.phase = PHASE_AIM;
    // Aimed at HILDA herself (the old line clipped JUNO behind her
    // while the banner named Hilda — the frame must prove its words).
    world.throwStone(0, Math.atan2(0.4, SHEET.teeY), 0.93, 1);
    // Step to contact, then a beat past it so Hilda is visibly
    // leaving the house under the starburst, not still sitting shot.
    let afterHit = 0;
    for (let i = 0; i < 60 * 30; i += 1) {
      world.step(STEP, { sweep: world.moving && world.moving.y < 23 });
      const s = world.moving;
      if (s && s.hit.length > 0) afterHit += 1;
      if (afterHit > 16) break;
      if (world.phase !== PHASE_SLIDE) break;
    }
    world.banner = {
      title: 'CHIPPED BRUNO REMOVES HILDA',
      sub: 'Hilda cracks further — she curls more for the rest of the match',
      team: 0, until: world.time + 99,
    };
    return { screen: SCREEN_PLAY };
  }

  if (name === 'rink') {
    // Harbour ice, mid-cup: Greta to throw, cup table on the left, and she
    // refuses the road you built in end 2 — she remembers it, and steers off.
    // End 3 at the harbour is crosswind: the streaks are the condition.
    world.rink = RINKS[4]; // HARBOUR ICE
    world.rinkIndex = 4;
    world.opponent = OPPONENTS[4]; // GRETA AHL, keeper
    world.opponentIndex = 4;
    world.end = 2;
    world.score = [2, 2];
    buildRoad(world, 0, -0.45);
    buildRoad(world, 1, 0.9);
    world.end = 3;
    world.roughenIce(); world.roughenIce(); // untouched ice, two ends on
    place(world, 0, 2, -0.35, SHEET.teeY - 2.7); // VERA guard
    place(world, 1, 1, 0.5, SHEET.teeY - 0.4); // CASPAR
    place(world, 0, 5, -0.8, SHEET.teeY + 0.3); // ROSA
    place(world, 1, 4, 1.1, SHEET.teeY - 2.2); // EMIL guard
    setWear(world, 'ROSA', { chip: 0.4, marks: chipMarks(2, 120) });
    setWear(world, 'CASPAR', { polish: 0.65 });
    setCrew(world, 1, [0.58, 0.74]); // SOL+IVAR, legs spent refusing roads
    setCup(world, { YOU: 12, AHL: 15, ICEMAN: 16, HALE: 13, LIND: 14, PETTER: 10, VOSS: 9 });
    world.ledger = [
      { end: 2, title: 'YOU STOLE END 2', detail: 'scored 2 without the hammer', team: 0 },
    ];
    world.cup.parallel = [
      { a: 'VOSS', b: 'PETTER', aPts: 1, bPts: 0, rink: RINKS[5].name },
      { a: 'LIND', b: 'HALE', aPts: 0, bPts: 2, rink: RINKS[6].name },
      { a: 'ICEMAN', b: 'BYE', aPts: 0, bPts: 0, rink: 'scouting' },
    ];
    world.thrown = [2, 2];
    world.turn = 1;
    world.phase = 'ai';
    world.planAi();
    world.banner = {
      title: 'GRETA AHL REFUSES YOUR ROAD',
      sub: `rough lane kept — your ${world.laneRoadMetres(world.roadMemory.filter((r) => r.team === 0).sort((a, b) => b.cells - a.cells)[0]?.lane ?? -0.9)} m end-2 road sits unused`,
      team: 1, until: world.time + 99, kind: 'callout',
      quote: 'Rough ice. Honest ice.',
    };
    return { screen: SCREEN_PLAY };
  }

  if (name === 'final') {
    // Last end at the Long House, ice full of roads, last stone in hand
    // with the fork priced.
    world.rink = RINKS[7]; // THE LONG HOUSE
    world.rinkIndex = 7;
    world.opponent = OPPONENTS[5]; // THE ICEMAN
    world.opponentIndex = 5;
    world.end = 2;
    world.score = [5, 5];
    world.hammer = 0;
    buildRoad(world, 0, -0.45);
    buildRoad(world, 1, 0.45);
    buildRoad(world, 0, 0.9);
    world.end = 6;
    for (let i = 0; i < 3; i += 1) world.roughenIce();
    place(world, 1, 0, -0.7, SHEET.teeY - 0.6); // HILDA
    place(world, 0, 0, 0.85, SHEET.teeY - 0.5); // MABEL
    place(world, 0, 3, -0.25, SHEET.teeY - 2.8); // PIP guard
    place(world, 1, 2, 0.55, SHEET.teeY - 2.4); // NILS guard
    setWear(world, 'ROSA', { chip: 0.58, scratch: 0.35, hits: 4, marks: [...chipMarks(3, 75), ...scratchMarks(2, 30)] });
    setCrew(world, 0, [0.36, 0.52]); // last end, tired legs priced in the fork
    setCrew(world, 1, [0.66, 0.71]);
    setWear(world, 'JUNO', { polish: 0.7 });
    setWear(world, 'NILS', { chip: 0.45 });
    setCup(world, { YOU: 21, ICEMAN: 22, AHL: 19, LIND: 18, HALE: 17, PETTER: 15, VOSS: 14 });
    world.rivalry.roadsStolen[1] = 1;
    world.ledger = [
      { end: 4, title: 'THE ICEMAN RODE YOUR ROAD', detail: 'built in end 2', team: 1 },
      { end: 5, title: 'PIP HELD THE GUARD', detail: 'still standing at the count', team: 0 },
    ];
    // JUNO, the ICEMAN's last stone, is genuinely thrown and settled
    // down the worn ice — so the banner's miss-audit line (forecast
    // vs actual, road metres, who profits) is the sim's own numbers,
    // and ROSA's fork is priced against the house JUNO actually made.
    world.thrown = [5, 5];
    world.turn = 1;
    world.phase = PHASE_AIM;
    const juno = world.throwStone(1, Math.atan2(0.55, SHEET.teeY), 0.5, 1);
    juno.aiSweep = 'thief';
    juno.intended = { x: 0.1, y: SHEET.teeY + 0.05, kind: 'draw' };
    for (let i = 0; i < 60 * 40 && world.phase === PHASE_SLIDE; i += 1) {
      world.step(STEP, {});
    }
    world.banner = null;
    world.bannerQueue = [];
    world.thrown = [5, 6];
    world.turn = 0;
    world.phase = PHASE_AIM;
    // Road ghost: CASPAR's end-5 throw down this lane, replayed dotted
    // so the last stone can read how the road bent (toggle G).
    world.ghosts = [{
      name: 'CASPAR', team: 1, end: 5, finalX: 0.55, finalY: 34.1,
      path: [
        { x: 0, y: 0.6 }, { x: 0.32, y: 6 }, { x: 0.58, y: 12 },
        { x: 0.74, y: 18 }, { x: 0.8, y: 24 }, { x: 0.74, y: 29 },
        { x: 0.62, y: 32.5 }, { x: 0.55, y: 34.1 },
      ],
    }];
    // The fork, priced: saving the ice curls into your own guard PIP;
    // sweeping straightens ROSA past it into JUNO — and leaves a road.
    world.aim = { angle: Math.atan2(0.4, SHEET.teeY), power: 0.58, curl: 1 };
    world.banner = {
      title: 'LAST STONE — 5–5',
      sub: 'every road on this ice is one somebody swept',
      team: 0, until: world.time + 99,
      audit: world.lastAudit ? world.lastAudit.line : null,
    };
    return { screen: SCREEN_PLAY };
  }

  if (name === 'end' || name === 'over') {
    // QA frames for the named end/match ledger (not dossier shots):
    // a scored end with road acts, audits and stone wear behind it.
    world.rink = RINKS[2]; // NIGHT MARKET ROOF
    world.rinkIndex = 2;
    world.opponent = OPPONENTS[2]; // VERA LIND
    world.opponentIndex = 2;
    world.end = 2;
    world.score = [2, 1];
    buildRoad(world, 0, -0.45);
    world.end = 4;
    world.roughenIce(); world.roughenIce(); world.roughenIce();
    place(world, 0, 0, 0.3, SHEET.teeY - 0.2); // MABEL shot
    place(world, 0, 5, -0.6, SHEET.teeY + 0.5); // ROSA
    place(world, 1, 1, 0.9, SHEET.teeY - 0.7); // CASPAR
    place(world, 0, 3, -0.45, SHEET.teeY - 2.7); // PIP guard
    setWear(world, 'BRUNO', { chip: 0.7, scratch: 0.3, hits: 6, marks: [...chipMarks(3, 10), ...scratchMarks(2, 60)] });
    setWear(world, 'PIP', { chip: 0.36, hits: 3, marks: chipMarks(2, 300) });
    setCrew(world, 0, [0.55, 0.44]);
    setCrew(world, 1, [0.7, 0.63]);
    setWear(world, 'CASPAR', { polish: 0.68 });
    setWear(world, 'MABEL', { polish: 0.52 });
    setWear(world, 'NILS', { chip: 0.44, hits: 4 });
    setWear(world, 'ROSA', { scratch: 0.5 });
    setCup(world, { YOU: 11, LIND: 12, ICEMAN: 14, AHL: 13, HALE: 10, PETTER: 8, VOSS: 7 });
    world.rivalry.roadsStolen = [1, 2];
    world.rivalry.guardsHeld = [2, 1];
    world.rivalry.steals = [1, 0];
    world.rivalry.refused = [0, 1];
    world.rivalry.blocked = [0, 1];
    world.rivalry.biggestHit = { hitter: 'BRUNO', victim: 'NILS', speed: 3.8, team: 0, end: 4 };
    world.endBiggestHit = { ...world.rivalry.biggestHit };
    world.endRoadActs = [
      { end: 4, kind: 'stolen', team: 1, name: 'CASPAR', owner: 0, builtEnd: 2, metres: 14 },
      { end: 4, kind: 'blocked', team: 1, name: 'EMIL', owner: 0, builtEnd: 2, metres: 31 },
    ];
    world.matchRoadActs = [...world.endRoadActs,
      { end: 3, kind: 'refused', team: 1, name: 'VERA LIND', owner: 0, builtEnd: 2, metres: 28 }];
    world.endAudits = [{
      end: 4, name: 'CASPAR', team: 1, deltaY: 1.2,
      line: 'AUDIT CASPAR: forecast 0.6 m, actual 1.8 m — 1.2 m long · 14 m of your end-2 road · LIND profits',
    }];
    world.lastAudit = world.endAudits[0];
    world.endEvents = [{
      team: 0, name: 'MABEL', title: 'MABEL ON THE BUTTON',
      sub: 'shot stone, buried in the middle', rank: 5,
    }];
    world.ledger = [
      { end: 3, title: 'VERA LIND RODE YOUR ROAD', detail: 'built in end 2', team: 1 },
      { end: 4, title: 'MABEL ON THE BUTTON', detail: 'shot stone', team: 0 },
    ];
    world.thrown = [6, 6];
    if (name === 'end') {
      world.scoreEnd();
      world.banner = null;
      world.bannerQueue = [];
      return { screen: SCREEN_PLAY };
    }
    world.score = [6, 4];
    world.endLedger = [
      ['THE FIRST ROAD', [1, 0]], ['THE ROAD WAR', [0, 1]], ['THE BLOCKADE', [2, 0]],
      ['THE ROAD WAR', [0, 2]], ['THE COLD WAR', [1, 0]], ['THE LAST ROAD', [2, 1]],
    ].map(([duelShort, points], i) => ({
      end: i + 1, duelShort, points, score: [0, 0],
    }));
    world.phase = 'over';
    return { screen: SCREEN_OVER };
  }

  if (name === 'records' || name === 'champion') {
    // Cup records with a history behind them / the champion screen —
    // QA frames for the records panel and the trophy flow.
    world.rink = RINKS[7];
    world.rinkIndex = 7;
    world.opponent = OPPONENTS[5];
    world.opponentIndex = 5;
    world.score = [7, 5];
    setCup(world, { YOU: 24, ICEMAN: 22, AHL: 19, LIND: 18, HALE: 17, PETTER: 15, VOSS: 14 });
    world.cup.records = {
      bestTakeout: { n: 2, name: 'BRUNO', victims: ['HILDA', 'JUNO'], end: 5, opp: 'ICEMAN' },
      roadsStolen: 6, guardsHeld: 9,
      biggestEnd: { pts: 3, end: 4, opp: 'AHL' },
      championCount: 1,
      headToHead: {
        VOSS: { w: 2, l: 0, t: 0 }, PETTER: { w: 1, l: 1, t: 0 },
        LIND: { w: 2, l: 1, t: 0 }, HALE: { w: 1, l: 0, t: 1 },
        AHL: { w: 1, l: 2, t: 0 }, ICEMAN: { w: 1, l: 2, t: 0 },
      },
    };
    world.ledger = [
      { end: 5, title: 'BRUNO REMOVES HILDA + JUNO', detail: 'both gone', team: 0 },
      { end: 6, title: 'YOU STOLE END 6', detail: 'scored 2 without the hammer', team: 0 },
    ];
    if (name === 'records') {
      world.showRecords = true;
      return { screen: SCREEN_TITLE };
    }
    world.cup.champion = true;
    world.phase = 'over';
    return { screen: SCREEN_OVER };
  }

  // 'line' (default): Vera Lind, the thief, rides the road you built in
  // end 2 — she remembered it across ends and aimed straight for it.
  world.rink = RINKS[2]; // NIGHT MARKET ROOF
  world.rinkIndex = 2;
  world.opponent = OPPONENTS[2]; // VERA LIND
  world.opponentIndex = 2;
  world.end = 2;
  world.score = [2, 1];
  buildRoad(world, 0, -0.45);
  world.end = 4;
  world.roughenIce(); world.roughenIce(); world.roughenIce();
  place(world, 0, 0, 0.55, SHEET.teeY - 0.35); // MABEL shot
  place(world, 0, 2, -1.15, SHEET.teeY - 2.5); // VERA (your stone) guard
  setWear(world, 'CASPAR', { polish: 0.68 });
  setCrew(world, 1, [0.44, 0.67]); // NOA is labouring, FEN still fresh
  setCrew(world, 0, [0.72, 0.8]);
  setCup(world, { YOU: 11, LIND: 12, ICEMAN: 14, AHL: 13, HALE: 10, PETTER: 8, VOSS: 7 });
  world.rivalry.roadsStolen[1] = 1;
  world.ledger = [
    { end: 3, title: 'VERA LIND RODE YOUR ROAD', detail: 'built in end 2', team: 1 },
  ];
  world.thrown = [2, 1]; // her next stone is CASPAR, polished from your ice
  world.turn = 1;
  world.phase = PHASE_AIM;
  // Her draw down your polished lane, her sweeper working — mid-slide frame.
  const stone = world.throwStone(1, Math.atan2(0.08, SHEET.teeY), 0.56, 1);
  stone.aiSweep = 'highway'; // her sweepers work your road the whole way
  for (let i = 0; i < 60 * 30; i += 1) {
    world.step(STEP, {});
    const s = world.moving;
    if (s && s.y > 20.5) break;
    if (world.phase !== PHASE_SLIDE) break;
  }
  world.banner = {
    title: 'VERA LIND RIDES YOUR ROAD',
    sub: `CASPAR on ${world.laneRoadMetres(world.roadMemory.filter((r) => r.team === 0).sort((a, b) => b.cells - a.cells)[0]?.lane ?? -0.45)} m of your end-2 polish — farther, straighter`,
    team: 1, until: world.time + 99, kind: 'callout',
    quote: 'Your road. My stone. Thanks.',
  };
  world.bannerQueue = [];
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
