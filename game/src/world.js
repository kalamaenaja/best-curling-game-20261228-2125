// The match: stones, ice wear, ends, hammer, scoring, and the opposing skip.
// The wear grid is the heart of the game — sweeping writes slickness into the ice,
// and every later stone, yours or theirs, reads what was written.

import { CONDITIONS, CREWS, MATCH, OPPONENTS, PHYSICS, RINKS, SHEET, STONES, WEAR } from './config.js';
import { makeRandom } from './random.js';

export const PHASE_AIM = 'aim'; // player choosing line/weight/curl
export const PHASE_SLIDE = 'slide'; // a stone is moving
export const PHASE_AI = 'ai'; // opponent is about to throw
export const PHASE_END = 'end'; // end scored, brief pause
export const PHASE_OVER = 'over';

// Short contextual skip lines, by road style. One queue, 8 s cooldown
// (see skipLine) — a thief gloats about your road, a keeper about the
// guard, a highway builder about the motorway. Kept under ~38 chars so
// the banner type stays giant.
const SKIP_LINES = {
  thief: {
    roadStolen: ['Your road. My stone. Thanks.', 'You polished that for me.', 'Nice highway. I live here now.'],
    guardHeld: ['Behind your guard? Cute.', 'That guard is a door, not a wall.'],
    chipped: ['That one will bend funny now.', 'Granite remembers. So do I.'],
    steal: ['No hammer? No problem.', 'Stolen ends taste better.'],
    stolenFrom: ['You stole that? Noted.', 'Enjoy it. I collect debts.'],
    hammer: ['Blank. Hammer stays mine.', 'One point was too cheap.'],
    refuses: ['Not your lane. Never was.'],
    blocks: ['Your road ends at my guard.'],
    adapt: ['You changed the ice. So do I.', 'New duel, new answer.'],
  },
  keeper: {
    roadStolen: ['Even I take a free road.', 'Once. Do not expect it again.'],
    guardHeld: ['The guard stands. As planned.', 'Rough ice, honest guard.', 'Nothing passes that stone.'],
    chipped: ['It will curl more. I read that too.', 'Marked granite, marked card.'],
    steal: ['Quietly taken. No hammer needed.', 'The rough lane pays out.'],
    stolenFrom: ['A steal. The guard held anyway.', 'Hm. The ice owes me one.'],
    hammer: ['Blank. The hammer stays home.', 'Patience keeps the last stone.'],
    refuses: ['Rough ice. Honest ice.', 'I do not ride other people\'s roads.'],
    blocks: ['The guard stands on your lane.'],
    adapt: ['The duel changed. The guard answers.', 'Read the ice, then answer it.'],
  },
  highway: {
    roadStolen: ['Roads are for riding!', 'Sweep it and I will drive it.'],
    guardHeld: ['My guard, my motorway.', 'Parked right on the fast lane.'],
    chipped: ['Hit hard, bend harder!', 'That chip is a steering wheel.'],
    steal: ['Stolen at full speed!', 'No hammer, all highway.'],
    stolenFrom: ['You stole my end?!', 'Fine. I build a bigger road.'],
    hammer: ['Blank keeps my hammer. Worth it.', 'One point? I keep the hammer.'],
    refuses: ['Too slow. I build my own.'],
    blocks: ['Parked. Right on your fast lane.'],
    adapt: ['New duel? New motorway!', 'You block, I peel. Simple.'],
  },
};

const COLS = Math.ceil((SHEET.halfWidth * 2) / WEAR.cell);
const ROWS = Math.ceil(SHEET.length / WEAR.cell);

// The Long House Cup: you and the six skips on one table, played across the
// eight rinks. Cup points are earned end by end (points scored = cup points),
// the other skips play parallel matches on other rinks each end, and winning
// a match unlocks the next rink and the next skip. The cup object is created
// once in main.js and handed from match to match, so the table persists.
export function defaultRecords() {
  return {
    bestTakeout: null, // {n, name, victims, end, opp}
    roadsStolen: 0, // roads YOU stole, all cup runs until reset
    guardsHeld: 0, // your guards still standing at a count
    biggestEnd: null, // {pts, end, opp}
    championCount: 0,
    headToHead: {}, // TEAM -> {w, l, t} from your side
  };
}

export function ensureRecords(cup) {
  if (!cup.records || typeof cup.records !== 'object') cup.records = defaultRecords();
  const d = defaultRecords();
  for (const k of Object.keys(d)) if (cup.records[k] === undefined) cup.records[k] = d[k];
  if (!cup.records.headToHead || typeof cup.records.headToHead !== 'object') cup.records.headToHead = {};
  return cup.records;
}

export function createCup() {
  return {
    name: 'LONG HOUSE CUP',
    round: 1, // rink number in the cup run
    champion: false,
    rematches: {}, // rinkIndex -> rematches played there (escalation)
    tutorialDone: false, // first-match onboarding, once per cup run
    tutorialStage: 0, // 0 aim, 1 weight, 2 sweep/save fork
    lastParallel: '',
    parallel: [], // [{a, b, aPts, bPts, rink}] other rinks, this end
    records: defaultRecords(), // cup records, persist with the table
    contrast: false, // high-contrast / colourblind-safe mode (C)
    ghostOn: true, // road ghost replay while aiming (G)
    entries: [
      { name: 'YOU', team: 'YOU', pts: 3, wins: 0, delta: 0 },
      ...OPPONENTS.map((o, i) => ({
        name: o.name, team: o.team, pts: 4 + i, wins: 0, delta: 0,
      })),
    ],
  };
}

function cellIndex(x, y) {
  const cx = Math.floor((x + SHEET.halfWidth) / WEAR.cell);
  const cy = Math.floor(y / WEAR.cell);
  if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return -1;
  return cy * COLS + cx;
}

export class World {
  constructor(seed = 1, rinkIndex = 0, opponentIndex = 0, cup = null, endsTotal = MATCH.ends) {
    this.seed = seed;
    this.rinkIndex = rinkIndex;
    this.opponentIndex = opponentIndex;
    this.endsTotal = endsTotal; // QUICK 4 or CUP 6, chosen on the title screen
    this.cup = cup || createCup();
    ensureRecords(this.cup);
    this.cup.round = rinkIndex + 1;
    this.reset();
  }

  reset() {
    this.rand = makeRandom(this.seed * 7919 + this.rinkIndex * 104729 + 13);
    this.rink = RINKS[this.rinkIndex % RINKS.length];
    this.opponent = OPPONENTS[this.opponentIndex % OPPONENTS.length];
    this.wear = new Float32Array(COLS * ROWS);
    this.touched = new Uint8Array(COLS * ROWS);
    this.stones = []; // every stone thrown this end
    this.end = 1;
    this.score = [0, 0]; // [you, opponent]
    this.endScores = [];
    this.hammer = 1; // team with last stone: 0 = you, 1 = opponent
    this.thrown = [0, 0];
    this.phase = PHASE_AIM;
    this.phaseTime = 0;
    this.banner = null; // { title, sub, team, until } — one at a time, queued
    this.bannerQueue = [];
    this.log = []; // named events, newest last
    this.ledger = []; // story ledger: steals, road thefts, guards held, chips
    this.sfx = []; // sound events for main.js to play {type, strength}
    this.staging = false; // screenshot staging: no banners/ledger/cup noise
    // Stone condition, per named stone, for the whole match: chips from
    // takeouts, scratches from rough ice, polish from roads and sweeping.
    // Condition changes how the stone runs (see stepStone), not just its look.
    this.stoneWear = {};
    for (const def of STONES) {
      // marks: the visible history on the granite — each chip/scratch
      // event leaves one drawn mark at its own angle, capped so a
      // battered stone reads battered, not noisy.
      this.stoneWear[def.name] = { chip: 0, scratch: 0, polish: 0, hits: 0, marks: [] };
    }
    // Sweep crew legs, per team slot: stamina drains while their brush
    // is down, recovers between stones and ends. Names/power/endurance
    // come from CREWS by team, so staged opponents bring their own pair.
    this.crewState = [0, 1].map(() => [{ stamina: 1, swept: 0 }, { stamina: 1, swept: 0 }]);
    this.adaptAnnounced = new Set(); // adaptation callouts, once per duel per end
    // Roads each team has built, remembered across ends: lane -> built end.
    this.roadMemory = []; // {team, lane, end, cells}
    this.rivalry = {
      roadsStolen: [0, 0], guardsHeld: [0, 0], steals: [0, 0],
      refused: [0, 0], blocked: [0, 0], biggestHit: null,
    };
    // Miss-audit: every settled stone is priced against the forecast that
    // was on the table at release (the player's SAVE line, the skip's
    // solved throw). Real sim numbers only — see makeAudit.
    this.audits = []; // every audit this match, oldest first
    this.endAudits = []; // this end only
    this.lastAudit = null;
    // Named road acts (stolen / refused / blocked) with who and where,
    // per end and per match, for the end/match ledger.
    this.endRoadActs = [];
    this.matchRoadActs = [];
    this.endLedger = []; // one named entry per scored end
    this.endStart = null; // counters snapshot at startEnd, for deltas
    this.endBiggestHit = null;
    // Cup table at match start, so the match ledger can show movement.
    this.cupStart = {};
    this.standings().forEach((e, i) => { this.cupStart[e.team] = { pts: e.pts, pos: i + 1 }; });
    this.lastEndSummary = null;
    this.endEvents = []; // named shots this end, for SHOT OF THE END
    this.unlockAnim = null; // {from, to, t0} champion-path animation
    // Skip dialogue: one queue (the banner queue), a cooldown so lines
    // never chatter, and per-style event counts the sim can measure.
    this.lastDialogueAt = -99;
    this.lastDuelKey = null; // named duel state, banner on change
    this.duelAnnounced = new Set(); // duel keys announced this end
    this.lastDuelBannerAt = -99;
    this.dialogueCount = 0;
    this.styleStats = {
      roadStolen: 0, guardHeld: 0, chipped: 0, steal: 0,
      takeout: 0, button: 0, blank: 0, hammerKept: 0,
    };
    // Crowd reaction: excite 0..1 decays; render bounces the stands and
    // flips the held signs to the named moment.
    this.crowd = { excite: 0, team: -1, kind: '', until: 0 };
    this.introPending = this.rinkIndex >= RINKS.length - 1; // THE FINAL intro
    // Throwing order per team (indices into that team's six stones). The
    // player may swap the next two stones before a throw; skips do it too.
    this.order = [[0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5]];
    this.stoneSwaps = [0, 0];
    this.fastForward = false; // ENTER during a slide/AI turn speeds it up
    this.ghosts = []; // settled throws this match, for road ghost replay
    this.ghostOn = this.cup.ghostOn !== false;
    this.contrast = !!this.cup.contrast;
    this.showRecords = false;
    this.cup.parallel = [];
    this.cup.lastParallel = '';
    for (const e of this.cup.entries) e.delta = 0;
    this.time = 0;
    this.moving = null;
    this.sweeping = false;
    this.brush = { x: 0, y: 0, active: false, team: 0, style: 'player', count: 2, power: 1, crew: [] };
    this.impact = null; // {x, y, at} last hard stone-on-stone hit, for rendering
    this.trail = []; // brush trail points for rendering {x, y, age, team}
    this.lastShot = null;
    this.roadsBuilt = [0, 0]; // metres of slick road each team has laid
    this.roadsRidden = [0, 0]; // times a stone rode the other team's road
    this.takeouts = [0, 0];
    this.aiPlan = null;
    this.aim = { angle: 0, power: 0.62, curl: 1 };
    this.startEnd();
  }

  // ---- banners, ledger, cup, stone condition ------------------------------

  /** One banner queue: consequences never stack on screen. */
  pushBanner(title, sub, team, dur = 3.2, extra = null) {
    if (this.staging) return;
    const b = { title, sub, team, dur, ...(extra || {}) };
    if (!this.banner) this.banner = { ...b, until: this.time + dur };
    else if (this.bannerQueue.length < 3) this.bannerQueue.push(b);
    else if (b.audit) {
      // The audit of the stone that just settled outranks older queued
      // chatter: drop the oldest non-audit banner to make room.
      const i = this.bannerQueue.findIndex((q) => !q.audit);
      this.bannerQueue.splice(i >= 0 ? i : 0, 1);
      this.bannerQueue.push(b);
    }
  }

  /** A named road act for the ledger: stolen, refused, or blocked. */
  recordRoadAct(act) {
    const entry = { end: this.end, ...act };
    this.endRoadActs.push(entry);
    this.matchRoadActs.push(entry);
    if (this.matchRoadActs.length > 48) this.matchRoadActs.shift();
  }

  addLedger(title, detail, team) {
    if (this.staging) return;
    this.ledger.push({ end: this.end, title, detail, team });
    if (this.ledger.length > 24) this.ledger.shift();
    this.log.push({ t: this.time, title, sub: detail, team });
  }

  /** The crowd reacts to a named moment: takeout, button, end steal. */
  crowdReact(kind, team, strength = 1) {
    if (this.staging) return;
    this.crowd = { excite: Math.min(1, strength), team, kind, until: this.time + 3.2 };
    this.sfx.push({ type: 'crowd', strength });
  }

  /**
   * A short contextual line from the opposing skip, through the one
   * banner queue, at most one per 18 s of match time. Lines are per
   * style, so a thief, a keeper and a highway builder sound different
   * about the same event. Returns true when the line was queued.
   */
  skipLine(event, detail = '') {
    if (this.staging) return false;
    // Consequence banners outrank chatter: a line only speaks into a
    // clear queue, and at most once per 18 s of match time.
    if (this.banner || this.bannerQueue.length) return false;
    if (this.time - this.lastDialogueAt < 18) return false;
    const opp = this.opponent;
    const lines = SKIP_LINES[opp.style] || SKIP_LINES.highway;
    const pool = lines[event];
    if (!pool || !pool.length) return false;
    const line = pool[Math.floor(this.rand() * pool.length) % pool.length];
    this.lastDialogueAt = this.time;
    this.dialogueCount += 1;
    this.pushBanner(`\u201c${line}\u201d`,
      detail || `${opp.name} \u00b7 ${event.replace(/([A-Z])/g, ' $1').toLowerCase()}`,
      1, 2.9, { kind: 'callout' });
    return true;
  }

  wearOf(name) {
    return this.stoneWear[name] || { chip: 0, scratch: 0, polish: 0, hits: 0 };
  }

  /** The one word that describes a stone's condition right now. */
  wearLabel(name) {
    const w = this.wearOf(name);
    if (w.chip >= 0.65) return 'BATTERED';
    if (w.chip >= 0.32) return 'CHIPPED';
    if (w.scratch >= 0.45) return 'SCRATCHED';
    if (w.polish >= 0.45) return 'POLISHED';
    if (w.chip > 0.12 || w.scratch > 0.18) return 'MARKED';
    return 'FRESH';
  }

  wearNote(name) {
    const label = this.wearLabel(name);
    if (label === 'BATTERED') return 'battered — curls hard, runs short';
    if (label === 'CHIPPED') return 'chipped — extra curl, a touch short';
    if (label === 'SCRATCHED') return 'scratched — rough ice has grabbed it';
    if (label === 'POLISHED') return 'polished — runs long, barely bends';
    if (label === 'MARKED') return 'marked — starting to show the match';
    return 'fresh granite';
  }

  /** Leave one visible mark on the granite (chip bite / scratch line). */
  addMark(name, kind, angle, size = 1) {
    const w = this.wearOf(name);
    if (!w.marks) w.marks = [];
    w.marks.push({ kind, angle, size });
    if (w.marks.length > 7) w.marks.shift();
  }

  /** The two named sweepers of a team, with live legs. */
  crewFor(team) {
    const defs = CREWS[team === 0 ? 'YOU' : this.opponent.team] || CREWS.YOU;
    return defs.map((d, i) => ({
      ...d, slot: i,
      stamina: this.crewState[team][i].stamina,
      swept: this.crewState[team][i].swept,
      // A tired sweeper sweeps weaker: at empty legs the brush bites
      // at barely half strength, whatever their fresh power is.
      eff: d.power * (0.52 + 0.48 * this.crewState[team][i].stamina),
    }));
  }

  /** Brush strength of the crew that would sweep: both, or the fresher
   *  one alone (thief/keeper send one brush until late). ~1 = fresh. */
  crewPower(team, count = 2) {
    const crew = this.crewFor(team);
    if (count >= 2) return (crew[0].eff + crew[1].eff) / 2;
    return Math.max(crew[0].eff, crew[1].eff);
  }

  crewLabel(team, count = 2) {
    const crew = this.crewFor(team);
    const pct = Math.round(this.crewPower(team, count) * 100);
    const names = count >= 2 ? `${crew[0].name}+${crew[1].name}`
      : crew[crew[0].eff >= crew[1].eff ? 0 : 1].name;
    const legs = Math.min(...crew.map((c) => c.stamina));
    return { names, pct, tired: legs < 0.45 };
  }

  /**
   * The named ice report for this end: how much of the sheet is rough,
   * how much is slick road, and this rink's own rates — untouched ice
   * roughens at rink.roughen per end, swept paths take polish at
   * rink.polish. Read off the wear grid, never invented.
   */
  iceReport() {
    let rough = 0; let slick = 0; let total = 0;
    for (let i = 0; i < this.wear.length; i += 1) {
      total += 1;
      if (this.wear[i] < -0.12) rough += 1;
      else if (this.wear[i] > 0.3) slick += 1;
    }
    const roughPct = Math.round((rough / total) * 100);
    const slickPct = Math.round((slick / total) * 100);
    // Rates are named in words, never printed as a multiplier: the
    // lake roughens fastest, the chapel barely roughens at all.
    const roughenWord = this.rink.roughen <= 0.65 ? 'barely roughens'
      : this.rink.roughen <= 0.95 ? 'roughens slowly'
        : this.rink.roughen <= 1.15 ? 'roughens steady'
          : this.rink.roughen <= 1.35 ? 'roughens fast' : 'roughens fastest';
    const polishWord = this.rink.polish <= 0.9 ? 'takes polish slowly'
      : this.rink.polish <= 1.05 ? 'takes polish steady'
        : this.rink.polish <= 1.2 ? 'takes polish eagerly' : 'takes polish fast';
    return {
      roughPct, slickPct, roughenWord, polishWord,
      roughenRate: this.rink.roughen, polishRate: this.rink.polish,
      line: `rough ${roughPct}% · slick roads ${slickPct}% · ${roughenWord} · ${polishWord}`,
    };
  }

  /**
   * What this stone's condition does to THIS throw, by name: the same
   * aim forecast again with fresh granite, priced in metres long/short
   * and sideways bend. Cached per aim+wear so the panel can ask every
   * frame without re-simulating.
   */
  stoneForecastNote(def, fc) {
    const w = this.wearOf(def.name);
    if (w.chip < 0.05 && w.scratch < 0.05 && w.polish < 0.05) {
      return `${def.name} fresh — forecast is the granite's own`;
    }
    const key = [def.name, this.aim.angle.toFixed(4), this.aim.power.toFixed(3),
      this.aim.curl, w.chip.toFixed(2), w.scratch.toFixed(2), w.polish.toFixed(2),
      this.end, this.stones.filter((st) => st.live).length].join('|');
    if (this._stoneNoteCache && this._stoneNoteCache.key === key) return this._stoneNoteCache.note;
    const saved = this.stoneWear[def.name];
    this.stoneWear[def.name] = { chip: 0, scratch: 0, polish: 0, hits: 0, marks: [] };
    const fresh = this.forecast(this.aim.angle, this.aim.power, this.aim.curl, { def, team: 0 });
    this.stoneWear[def.name] = saved;
    const dy = fc.y - fresh.y;
    const dx = fc.x - fresh.x;
    const label = this.wearLabel(def.name).toLowerCase();
    const run = Math.abs(dy) < 0.08 ? 'runs true'
      : `${Math.abs(dy).toFixed(1)} m ${dy > 0 ? 'longer' : 'shorter'} than fresh`;
    const bend = Math.abs(dx) < 0.06 ? 'bends true'
      : `${Math.abs(dx).toFixed(1)} m ${dx * this.aim.curl > 0 ? 'more bend' : 'straighter'}`;
    const note = `${def.name} ${label}: ${run}, ${bend}`;
    this._stoneNoteCache = { key, note };
    return note;
  }

  standings() {
    return [...this.cup.entries].sort((a, b) => b.pts - a.pts || b.wins - a.wins
      || a.name.localeCompare(b.name));
  }

  cupPosition(teamName = 'YOU') {
    return this.standings().findIndex((e) => e.team === teamName) + 1;
  }

  cupEntry(teamName) {
    return this.cup.entries.find((e) => e.team === teamName);
  }

  nextRink() {
    return RINKS[(this.rinkIndex + 1) % RINKS.length];
  }

  nextOpponent() {
    // Rinks 6-8 are all THE ICEMAN: the champion path ends with him.
    return OPPONENTS[Math.min(this.rinkIndex + 1, OPPONENTS.length - 1)];
  }

  /** Remember which lanes each team has polished, and in which end. */
  scanRoadMemory() {
    const buckets = new Map();
    for (let cy = 0; cy < ROWS; cy += 1) {
      for (let cx = 0; cx < COLS; cx += 1) {
        const i = cy * COLS + cx;
        if (this.wear[i] <= 0.32 || this.touched[i] === 0) continue;
        const x = -SHEET.halfWidth + (cx + 0.5) * WEAR.cell;
        const lane = Math.round(x / 0.45) * 0.45;
        const key = `${this.touched[i] - 1}:${lane.toFixed(2)}`;
        buckets.set(key, (buckets.get(key) || 0) + 1);
      }
    }
    for (const [key, cells] of buckets) {
      if (cells < 10) continue;
      const [team, lane] = key.split(':');
      const found = this.roadMemory.find((r) => r.team === Number(team)
        && Math.abs(r.lane - Number(lane)) < 0.01);
      if (found) found.cells = Math.max(found.cells, cells);
      else this.roadMemory.push({ team: Number(team), lane: Number(lane), end: this.end, cells });
    }
  }

  rememberedRoad(team, nearX) {
    return this.roadMemory
      .filter((r) => r.team === team && Math.abs(r.lane - nearX) <= 0.55)
      .sort((a, b) => b.cells - a.cells)[0] || null;
  }

  /** Metres of polished lane (slick > 0.22) down a lane — the road's size. */
  laneRoadMetres(lane) {
    // Roads bend with the stone that laid them, so measure the polished
    // band around the lane, not the straight centre line.
    let metres = 0;
    for (let y = 2; y <= SHEET.teeY; y += 0.5) {
      let best = -1;
      for (let dx = -0.45; dx <= 0.451; dx += 0.15) {
        best = Math.max(best, this.slickAt(lane + dx, y));
      }
      if (best > 0.22) metres += 0.5;
    }
    return Math.round(metres);
  }

  /** A short in-character quote for a callout chip, by skip style. */
  skipQuote(event) {
    const lines = SKIP_LINES[this.opponent.style] || SKIP_LINES.highway;
    const pool = lines[event] || lines.roadStolen;
    return pool[Math.floor(this.rand() * pool.length) % pool.length];
  }

  /**
   * The named duel of this end, derived live from road ownership, guards
   * planted on lanes, thefts and the score state — never scripted. The
   * top bar carries the title every frame; a change of duel is announced
   * through the one banner queue (see step()).
   */
  duelState() {
    // Cached on a cheap state signature: render, aim panel and step all
    // ask every frame, and laneRoadMetres samples the wear grid.
    const sig = [this.end, this.score.join('-'), this.hammer,
      this.roadMemory.map((r) => `${r.team}:${r.lane}:${r.cells}`).join(','),
      this.rivalry.roadsStolen.join('-'),
      Math.round(this.roadsBuilt[0]), Math.round(this.roadsBuilt[1]),
      this.stones.filter((st) => st.live && st.guard)
        .map((st) => `${st.team}:${st.x.toFixed(2)}`).join(',')].join('|');
    if (this._duelCache && this._duelCache.sig === sig) return this._duelCache.duel;
    const duel = this.computeDuel();
    this._duelCache = { sig, duel };
    return duel;
  }

  computeDuel() {
    const opp = this.opponent;
    const strongest = (team) => this.roadMemory.filter((r) => r.team === team)
      .sort((a, b) => b.cells - a.cells)[0] || null;
    const yourRoad = strongest(0);
    const theirRoad = strongest(1);
    const guardOn = (team, road) => road && this.stones.some((st) => st.live
      && st.guard && st.team === team && Math.abs(st.x - road.lane) < 0.55);
    const finalEnd = this.end >= this.endsTotal;
    if (finalEnd && (yourRoad || theirRoad)) {
      const road = yourRoad || theirRoad;
      return {
        key: 'last-road', team: yourRoad ? 0 : 1,
        title: 'THE LAST ROAD — LAST STONES DECIDE',
        detail: `${this.laneRoadMetres(road.lane)} m of polish from end ${road.end} · score ${this.score[0]}–${this.score[1]} · sweep it or save it`,
      };
    }
    if (guardOn(1, yourRoad)) {
      return {
        key: `blockade:${yourRoad.lane}`, team: 1,
        title: `THE BLOCKADE — ${opp.team} GUARDS YOUR LANE`,
        detail: `lane closed · guard planted on your end-${yourRoad.end} road · curl around it or peel it`,
      };
    }
    if (guardOn(0, theirRoad)) {
      return {
        key: `blockade-you:${theirRoad.lane}`, team: 0,
        title: `THE BLOCKADE — YOU GUARD ${opp.team}'S LANE`,
        detail: `lane closed · your guard sits on their end-${theirRoad.end} road`,
      };
    }
    if (yourRoad && this.rivalry.roadsStolen[1] > 0) {
      return {
        key: `road-war:${yourRoad.lane}`, team: 1,
        title: `THE ROAD WAR — ${opp.team} OWNS YOUR LANE`,
        detail: `your end-${yourRoad.end} road · ${this.laneRoadMetres(yourRoad.lane)} m of polish · ridden ${this.rivalry.roadsStolen[1] === 1 ? 'once' : `${this.rivalry.roadsStolen[1]} times`} by ${opp.team}`,
      };
    }
    if (theirRoad && this.rivalry.roadsStolen[0] > 0) {
      return {
        key: `road-war-you:${theirRoad.lane}`, team: 0,
        title: `THE ROAD WAR — YOU OWN ${opp.team}'S LANE`,
        detail: `their end-${theirRoad.end} road · ${this.laneRoadMetres(theirRoad.lane)} m of polish · ridden ${this.rivalry.roadsStolen[0] === 1 ? 'once' : `${this.rivalry.roadsStolen[0]} times`} by you`,
      };
    }
    if (yourRoad && opp.style === 'keeper') {
      return {
        key: `cold-war:${yourRoad.lane}`, team: 1,
        title: `THE COLD WAR — ${opp.team} REFUSES YOUR ROAD`,
        detail: `your end-${yourRoad.end} road sits unused · ${opp.name} takes the rough lane instead`,
      };
    }
    if (yourRoad) {
      return {
        key: `bait:${yourRoad.lane}`, team: 0,
        title: `THE ROAD WAR — ${opp.team} CIRCLES YOUR LANE`,
        detail: `you built ${this.laneRoadMetres(yourRoad.lane)} m of polish in end ${yourRoad.end} · ${opp.name} will ride it`,
      };
    }
    if (theirRoad) {
      return {
        key: `highway:${theirRoad.lane}`, team: 1,
        title: `THE HIGHWAY — ${opp.team} BUILT A ROAD`,
        detail: `${this.laneRoadMetres(theirRoad.lane)} m of polish from end ${theirRoad.end} · ride it or guard it`,
      };
    }
    if (this.end >= 3) {
      return {
        key: 'rough', team: 2,
        title: 'THE ROUGH — UNTOUCHED ICE GRABS',
        detail: `end ${this.end} and no road built · rough lanes run short and bend hard`,
      };
    }
    return {
      key: 'first-road', team: 2,
      title: 'THE FIRST ROAD — NOBODY OWNS THE ICE',
      detail: 'the first sweep writes the lane everyone rides after',
    };
  }

  // ---- wear -------------------------------------------------------------

  slickAt(x, y) {
    // Bilinear sample so friction changes smoothly across cell borders.
    const fx = (x + SHEET.halfWidth) / WEAR.cell - 0.5;
    const fy = y / WEAR.cell - 0.5;
    const x0 = Math.floor(fx); const y0 = Math.floor(fy);
    const tx = fx - x0; const ty = fy - y0;
    let sum = 0; let weight = 0;
    for (let dy = 0; dy <= 1; dy += 1) {
      for (let dx = 0; dx <= 1; dx += 1) {
        const cx = x0 + dx; const cy = y0 + dy;
        if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) continue;
        const w = (dx ? tx : 1 - tx) * (dy ? ty : 1 - ty);
        sum += this.wear[cy * COLS + cx] * w;
        weight += w;
      }
    }
    return weight > 0 ? sum / weight : 0;
  }

  deposit(x, y, amount, team) {
    if (this.forecasting) return; // a forecast must never write into the ice
    const r = 0.32;
    const x0 = Math.floor((x - r + SHEET.halfWidth) / WEAR.cell);
    const x1 = Math.floor((x + r + SHEET.halfWidth) / WEAR.cell);
    const y0 = Math.floor((y - r) / WEAR.cell);
    const y1 = Math.floor((y + r) / WEAR.cell);
    for (let cy = y0; cy <= y1; cy += 1) {
      for (let cx = x0; cx <= x1; cx += 1) {
        if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) continue;
        const px = -SHEET.halfWidth + (cx + 0.5) * WEAR.cell;
        const py = (cy + 0.5) * WEAR.cell;
        const d = Math.hypot(px - x, py - y);
        if (d > r) continue;
        const i = cy * COLS + cx;
        const before = this.wear[i];
        const after = Math.min(WEAR.slickCap, before + amount * (1 - d / r) * this.rink.polish);
        this.wear[i] = after;
        // First builder owns the road: sweeping over someone else's polish
        // does not make it yours, which is what makes riding it a theft.
        if (after > 0.25 && this.touched[i] === 0) this.touched[i] = team + 1;
        if (before <= 0.45 && after > 0.45) this.roadsBuilt[team] += WEAR.cell;
      }
    }
  }

  roughenIce() {
    const amount = WEAR.roughenPerEnd * this.rink.roughen;
    for (let i = 0; i < this.wear.length; i += 1) {
      if (this.wear[i] > 0.05) continue; // swept roads stay roads
      this.wear[i] = Math.max(WEAR.roughCap, this.wear[i] - amount);
    }
  }

  /** Mean slickness along a straight lane — used by the AI and the forecast. */
  laneSlick(x, y0 = 4, y1 = SHEET.teeY) {
    let sum = 0; let n = 0;
    for (let y = y0; y <= y1; y += 1.5) { sum += this.slickAt(x, y); n += 1; }
    return n ? sum / n : 0;
  }

  /**
   * The named ice condition for this end. Rotates predictably through the
   * rink's list; crosswind flips direction each time it returns, so the
   * forecast (which runs the same physics) is the way to read it.
   */
  iceCondition(end = this.end) {
    const list = this.rink.conditions || ['still'];
    const base = CONDITIONS[list[(end - 1) % list.length]] || CONDITIONS.still;
    if (base.id !== 'crosswind') return base;
    const visits = Math.floor((end - 1) / list.length);
    const dir = visits % 2 === 0 ? 1 : -1;
    return { ...base, wind: base.wind * dir, windDir: dir };
  }

  conditionLabel(end = this.end) {
    const c = this.iceCondition(end);
    return c.id === 'crosswind' ? `${c.name} ${c.windDir > 0 ? '→' : '←'}` : c.name;
  }

  /**
   * The hammer, priced for whoever is about to throw: what scoring one
   * costs (the hammer changes hands), what a blank keeps, and what the
   * score/end state demands. Shown on the aim panel; the AI plans by
   * the same arithmetic (see planAi strategy).
   */
  hammerContext(team = 0) {
    const endsLeft = this.endsTotal - this.end + 1;
    const diff = this.score[team] - this.score[1 - team];
    const mine = this.hammer === team;
    const lastStone = this.thrown[team] >= MATCH.stonesPerEnd - 1;
    const who = mine ? (team === 0 ? 'YOUR HAMMER' : `${this.opponent.team} HAMMER`)
      : (team === 0 ? `${this.opponent.team} HAMMER` : 'YOUR HAMMER');
    let price;
    if (endsLeft === 1 && diff < 0) price = `last end, down ${-diff} — points or bust`;
    else if (endsLeft === 1 && diff > 0) price = `last end, up ${diff} — clear the house`;
    else if (mine && lastStone && endsLeft > 1 && diff >= 0) price = 'BLANK KEEPS HAMMER — 1 pt hands it over';
    else if (mine && lastStone && diff < 0) price = 'hammer stone — 2+ or wasted';
    else if (!mine && lastStone) price = 'steal or blank — never feed 2';
    else if (mine) price = 'build for 2 — blank beats 1';
    else price = 'guards + a steal is the price';
    return { who, price, endsLeft, diff, mine, lastStone };
  }

  // ---- match flow --------------------------------------------------------

  startEnd() {
    this.stones = this.stones.filter((s) => s.keep);
    for (const s of this.stones) { s.live = false; }
    this.stones = [];
    this.thrown = [0, 0];
    this.endEvents = [];
    this.endAudits = [];
    this.endRoadActs = [];
    this.endBiggestHit = null;
    this.endStart = {
      roadsBuilt: [...this.roadsBuilt],
      roadsStolen: [...this.rivalry.roadsStolen],
      refused: [...this.rivalry.refused],
      blocked: [...this.rivalry.blocked],
    };
    if (this.duelAnnounced) this.duelAnnounced.clear();
    if (this.adaptAnnounced) this.adaptAnnounced.clear();
    // Legs come back between ends — never all the way by the last end.
    if (this.crewState) {
      for (const team of this.crewState) {
        for (const c of team) c.stamina = Math.min(1, c.stamina + 0.2);
      }
    }
    this.moving = null;
    this.phaseTime = 0;
    // Team without hammer throws first.
    this.turn = this.hammer === 0 ? 1 : 0;
    this.phase = this.turn === 0 ? PHASE_AIM : PHASE_AI;
    this.fastForward = false;
    if (this.phase === PHASE_AI) this.planAi();
  }

  stoneFor(team, index) {
    return STONES[team * 6 + this.order[team][index % 6]];
  }

  /** The stone after the current one, or null on the last throw of an end. */
  nextStone(team = this.turn) {
    const i = this.thrown[team] + 1;
    return i < MATCH.stonesPerEnd ? this.stoneFor(team, i) : null;
  }

  /**
   * Swap the next two stones in a team's order. The price is wear: throw
   * the battered one now and save the polished one for the hammer, or the
   * other way round. Returns {now, saved} or null when no swap is left.
   */
  swapNextStone(team) {
    const i = this.thrown[team];
    if (i + 1 >= MATCH.stonesPerEnd) return null;
    const o = this.order[team];
    [o[i], o[i + 1]] = [o[i + 1], o[i]];
    this.stoneSwaps[team] += 1;
    if (!this.staging) this.sfx.push({ type: 'swap', strength: 0.5 });
    return { now: this.stoneFor(team, i), saved: this.stoneFor(team, i + 1) };
  }

  currentStone() {
    const team = this.turn;
    return this.stoneFor(team, this.thrown[team]);
  }

  throwStone(team, angle, power, curlDir) {
    const def = this.stoneFor(team, this.thrown[team]);
    const speed = 2.9 + power * 4.05; // m/s at release
    // The forecast on the table at release — the player's SAVE line, or
    // (overwritten in aiThrow) the skip's solved throw before execution
    // error. The miss-audit prices the settled stone against this.
    const fc = this.forecast(angle, power, curlDir, { def, team });
    const stone = {
      def, team, x: 0, y: 0.6,
      vx: Math.sin(angle) * speed,
      vy: Math.cos(angle) * speed,
      spin: curlDir * def.curl,
      live: true, moving: true, guard: false,
      thrownAt: this.time, rodeRoad: 0, rodeOther: 0, rodeRough: 0,
      sweptBy: 0, rodeOwner: -1,
      forecast: { x: fc.x, y: fc.y, hitName: fc.hitName, hitTeam: fc.hitTeam },
      intended: null, // {x, y, kind} — what the thrower was aiming at
      hit: [], // names this stone knocked
      path: [{ x: 0, y: 0.6 }], end: this.end, // for the road ghost
    };
    this.stones.push(stone);
    this.thrown[team] += 1;
    this.moving = stone;
    this.phase = PHASE_SLIDE;
    this.phaseTime = 0;
    if (!this.staging) this.sfx.push({ type: 'throw', strength: power });
    this.lastShot = { team, angle, power, curlDir, name: def.name };
    return stone;
  }

  /** Player releases: aim angle (rad), power 0..1, curl -1/+1. */
  playerThrow() {
    if (this.phase !== PHASE_AIM) return;
    const stone = this.throwStone(0, this.aim.angle, this.aim.power, this.aim.curl);
    stone.intended = { x: stone.forecast.x, y: stone.forecast.y, kind: 'aim' };
    return stone;
  }

  // ---- physics -----------------------------------------------------------

  stepStone(s, dt) {
    const speed = Math.hypot(s.vx, s.vy);
    if (speed <= PHYSICS.stopSpeed) { s.vx = 0; s.vy = 0; s.moving = false; return; }
    const slick = this.slickAt(s.x, s.y);
    if (slick < -0.08) s.rodeRough = (s.rodeRough || 0) + speed * dt;
    if (slick > 0.45) {
      s.rodeRoad += speed * dt;
      const ci = cellIndex(s.x, s.y);
      if (ci >= 0 && this.touched[ci] > 0) {
        s.rodeOwner = this.touched[ci] - 1;
        if (s.rodeOwner !== s.team) s.rodeOther = (s.rodeOther || 0) + speed * dt;
      }
    }
    // Stone condition is physics, not paint: a chipped stone curls harder and
    // runs short, a scratched one gets grabbed, a polished one runs long.
    const wear = this.wearOf(s.def.name);
    let friction = PHYSICS.friction / this.rink.speed;
    friction *= 1 - WEAR.frictionCut * Math.max(0, slick);
    friction *= 1 + 0.55 * Math.max(0, -slick); // rough ice grabs
    friction *= 19.0 / s.def.kg;
    friction *= 1 + 0.07 * wear.chip + 0.13 * wear.scratch - 0.08 * wear.polish;
    if (!this.forecasting) {
      if (slick > 0.45) wear.polish = Math.min(1, wear.polish + dt * 0.008);
      if (slick < -0.15) {
        const before = Math.floor(wear.scratch * 6);
        wear.scratch = Math.min(1, wear.scratch + dt * 0.016);
        // Rough ice writes on the granite a line at a time.
        if (Math.floor(wear.scratch * 6) > before) {
          this.addMark(s.def.name, 'scratch', (wear.scratch * 9.7 + s.x) % (Math.PI * 2), 0.8);
        }
      }
    }
    // Named ice condition: frost/heavy change friction and curl everywhere,
    // the wet patch only inside its glossy ellipse, crosswind pushes
    // sideways for the whole slide. Forecast runs this same code, so the
    // priced fork already includes the condition.
    const cond = this.iceCondition();
    friction *= cond.friction;
    let condCurl = cond.curl;
    if (cond.patch) {
      const p = cond.patch;
      const nd = ((s.x - p.x) / p.rx) ** 2 + ((s.y - p.y) / p.ry) ** 2;
      if (nd < 1) { friction *= p.friction; condCurl *= p.curl; }
    }
    const swept = this.brush.active && this.brush.team === s.team
      && Math.abs(this.brush.x - s.x) < 0.55
      && this.brush.y > s.y - 0.2 && this.brush.y < s.y + 1.6;
    if (swept) {
      // The crew's legs are in the physics: a tired pair buys less
      // distance and deposits less polish than a fresh pair.
      const brushPower = this.brush.power || 1;
      friction *= 1 - PHYSICS.sweepFrictionCut * brushPower;
      s.sweptBy += dt;
      if (!this.forecasting) wear.polish = Math.min(1, wear.polish + dt * 0.012);
      this.deposit(this.brush.x, this.brush.y, WEAR.sweepDeposit * dt * brushPower, s.team);
    }
    // Curl: lateral acceleration grows as the stone slows, dies on slick ice.
    let curlAccel = PHYSICS.curlRate * s.spin * (0.35 + 0.65 * Math.min(1, 1.6 / (speed + 0.4)));
    curlAccel *= 1 - WEAR.curlCut * Math.max(0, slick);
    curlAccel *= 1 + 0.38 * wear.chip + 0.12 * wear.scratch - 0.16 * wear.polish;
    curlAccel *= condCurl;
    if (swept) curlAccel *= 1 - PHYSICS.sweepCurlCut * Math.min(1.15, this.brush.power || 1);
    const ux = s.vx / speed; const uy = s.vy / speed;
    if (cond.wind) s.vx += cond.wind * dt;
    s.vx += (-uy * curlAccel) * dt;
    s.vy += (ux * curlAccel) * dt;
    const decel = Math.min(speed, friction * dt);
    s.vx -= ux * decel;
    s.vy -= uy * decel;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    if (!this.forecasting) this.deposit(s.x, s.y, WEAR.slidePolish * dt * speed, s.team);
    if (Math.abs(s.x) > SHEET.halfWidth + 0.1 || s.y > SHEET.length - 0.4) {
      s.live = false; s.moving = false; s.vx = 0; s.vy = 0;
    }
  }

  collide() {
    const live = this.stones.filter((s) => s.live);
    for (let i = 0; i < live.length; i += 1) {
      for (let j = i + 1; j < live.length; j += 1) {
        const a = live[i]; const b = live[j];
        const dx = b.x - a.x; const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const min = SHEET.stoneR * 2;
        if (dist === 0 || dist >= min) continue;
        const nx = dx / dist; const ny = dy / dist;
        const overlap = (min - dist) / 2;
        a.x -= nx * overlap; a.y -= ny * overlap;
        b.x += nx * overlap; b.y += ny * overlap;
        const rvx = b.vx - a.vx; const rvy = b.vy - a.vy;
        const along = rvx * nx + rvy * ny;
        if (along >= 0) continue;
        const ma = a.def.kg; const mb = b.def.kg;
        // Who hit whom is decided BEFORE the impulse: after a glancing hit
        // the shooter keeps its speed and the victim crawls, so post-hit
        // speeds label the victim as the hitter (wrong banner, wrong chip).
        const speedBeforeA = Math.hypot(a.vx, a.vy);
        const speedBeforeB = Math.hypot(b.vx, b.vy);
        const impulse = (-(1 + PHYSICS.restitution) * along) / (1 / ma + 1 / mb);
        a.vx -= (impulse / ma) * nx; a.vy -= (impulse / ma) * ny;
        b.vx += (impulse / mb) * nx; b.vy += (impulse / mb) * ny;
        a.moving = true; b.moving = true;
        const hitter = speedBeforeA > speedBeforeB ? a : b;
        const victim = hitter === a ? b : a;
        // One contact, one chip: pairs stay overlapped for several steps,
        // so damage/sound are rate-limited per stone.
        if (Math.abs(along) > 0.35 && this.time - (victim.lastChippedAt ?? -9) > 0.45) {
          victim.lastChippedAt = this.time;
          hitter.lastChippedAt = this.time;
          this.impact = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, at: this.time };
          if (!this.staging) this.sfx.push({ type: 'clack', strength: Math.min(1, Math.abs(along) / 2.2) });
          // Granite remembers too: hard contact chips both stones, the
          // victim worse. Chips stay for the rest of the match.
          const chipAmt = Math.min(0.28, (Math.abs(along) - 0.3) * 0.115);
          const hw = this.wearOf(hitter.def.name);
          const vw = this.wearOf(victim.def.name);
          const beforeLabel = this.wearLabel(victim.def.name);
          hw.chip = Math.min(1, hw.chip + chipAmt * 0.55);
          vw.chip = Math.min(1, vw.chip + chipAmt);
          // The bite lands where the hit landed, and stays drawn there.
          if (chipAmt > 0.05) {
            this.addMark(victim.def.name, 'chip',
              Math.atan2(hitter.y - victim.y, hitter.x - victim.x), 0.6 + chipAmt * 2.2);
            this.addMark(hitter.def.name, 'chip',
              Math.atan2(victim.y - hitter.y, victim.x - hitter.x), 0.45 + chipAmt * 1.4);
          }
          hw.hits += 1; vw.hits += 1;
          if (beforeLabel !== this.wearLabel(victim.def.name)
            && (this.wearLabel(victim.def.name) === 'CHIPPED'
              || this.wearLabel(victim.def.name) === 'BATTERED')) {
            this.addLedger(`${victim.def.name} IS ${this.wearLabel(victim.def.name)}`,
              `${hitter.def.name} hit it hard — it will curl more and run short now`, hitter.team);
            if (victim.team === 1) { this.styleStats.chipped += 1; this.skipLine('chipped'); }
          }
          if (!this.rivalry.biggestHit || Math.abs(along) > this.rivalry.biggestHit.speed) {
            this.rivalry.biggestHit = {
              hitter: hitter.def.name, victim: victim.def.name,
              speed: Math.abs(along), team: hitter.team, end: this.end,
            };
          }
          if (!this.endBiggestHit || Math.abs(along) > this.endBiggestHit.speed) {
            this.endBiggestHit = {
              hitter: hitter.def.name, victim: victim.def.name,
              speed: Math.abs(along), team: hitter.team, end: this.end,
            };
          }
        }
        if (Math.abs(along) > 0.35 && hitter.team !== victim.team) {
          if (!hitter.hit.includes(victim.def.name)) hitter.hit.push(victim.def.name);
        }
      }
    }
  }

  anyMoving() {
    return this.stones.some((s) => s.live && Math.hypot(s.vx, s.vy) > PHYSICS.stopSpeed);
  }

  settle() {
    // Remove stones short of the hog line or through the back, mark guards.
    const thrownTotal = this.thrown[0] + this.thrown[1];
    for (const s of this.stones) {
      if (!s.live) continue;
      const inHouse = Math.hypot(s.x, s.y - SHEET.teeY) <= SHEET.houseR + SHEET.stoneR;
      if (!inHouse && s.y < SHEET.hogY) s.live = false;
      if (s.y - SHEET.stoneR > SHEET.backY) s.live = false;
      s.guard = s.live && !inHouse && s.y > SHEET.hogY && s.y < SHEET.teeY - SHEET.houseR;
    }
    this.scanRoadMemory();
    const shot = this.moving;
    if (shot && !this.staging && shot.path && shot.path.length > 6) {
      this.ghosts.push({
        name: shot.def.name, team: shot.team, end: shot.end,
        path: shot.path, finalX: shot.x, finalY: shot.y,
      });
      if (this.ghosts.length > 14) this.ghosts.shift();
    }
    if (shot) this.reportShot(shot, thrownTotal);
    if (shot && shot.team === 0 && this.cup.tutorialStage >= 2) this.cup.tutorialDone = true;
    this.moving = null;
    this.brush.active = false;
    this.fastForward = false;
    const done = this.thrown[0] >= MATCH.stonesPerEnd && this.thrown[1] >= MATCH.stonesPerEnd;
    if (done) { this.scoreEnd(); return; }
    this.turn = this.turn === 0 ? 1 : 0;
    this.phaseTime = 0;
    this.phase = this.turn === 0 ? PHASE_AIM : PHASE_AI;
    if (this.phase === PHASE_AI) this.planAi();
  }

  /**
   * Miss-audit for a settled stone: the forecast priced at release
   * against where the granite actually stopped, how much road (or
   * rough ice, or brush) explains the difference, and who profited.
   * Every number is read off the sim — nothing is invented for copy.
   */
  makeAudit(s) {
    const opp = this.opponent;
    const fc = s.forecast || { x: s.x, y: s.y };
    const forecastDist = Math.hypot(fc.x, fc.y - SHEET.teeY);
    const actualDist = Math.hypot(s.x, s.y - SHEET.teeY);
    const deltaY = s.y - fc.y; // + long, − short, against the forecast
    const owner = s.rodeOwner;
    const built = owner >= 0 ? this.rememberedRoad(owner, s.x) : null;
    // Who profited, from the house as it stands after the settle.
    const inHouse = this.stones
      .filter((st) => st.live && Math.hypot(st.x, st.y - SHEET.teeY) <= SHEET.houseR + SHEET.stoneR)
      .sort((a, b) => Math.hypot(a.x, a.y - SHEET.teeY) - Math.hypot(b.x, b.y - SHEET.teeY));
    const shot = inHouse[0] || null;
    let profitTeam; let profitWhy;
    if (shot && shot === s) { profitTeam = s.team; profitWhy = 'shot stone'; }
    else if (s.hit.length > 0) { profitTeam = s.team; profitWhy = `removed ${s.hit.join(' + ')}`; }
    else if (s.guard) { profitTeam = s.team; profitWhy = 'guard up, lane closed'; }
    else if (s.aiKind === 'blank') { profitTeam = 1; profitWhy = 'hammer kept'; }
    else if (shot) { profitTeam = shot.team; profitWhy = `${shot.def.name} still shot`; }
    else if (!s.live) { profitTeam = 1 - s.team; profitWhy = 'stone gone, house open'; }
    else { profitTeam = s.team; profitWhy = 'in the house'; }
    const profitLabel = profitTeam === 0 ? 'YOU' : opp.team;
    // What explains forecast → actual, in the ice's own terms.
    let cause;
    if ((s.rodeOther || 0) >= 3 && owner >= 0 && owner !== s.team) {
      const whose = owner === 0 ? 'your' : `${opp.team}'s`;
      cause = built
        ? `${Math.round(s.rodeOther)} m of ${whose} end-${built.end} road`
        : `${Math.round(s.rodeOther)} m of ${whose} road`;
    } else if (s.rodeRoad >= 6) {
      cause = `${Math.round(s.rodeRoad)} m on the polished lane`;
    } else if (s.sweptBy >= 0.8) {
      cause = `swept ${s.sweptBy.toFixed(1)} s, road left behind`;
    } else if ((s.rodeRough || 0) >= 4) {
      cause = `rough ice grabbed ${Math.round(s.rodeRough)} m`;
    } else if (fc.hitName && !s.hit.length) {
      cause = `forecast hit ${fc.hitName}, slid past`;
    } else {
      cause = 'clean ice, honest weight';
    }
    const line = `AUDIT ${s.def.name}: forecast ${forecastDist.toFixed(1)} m, actual ${actualDist.toFixed(1)} m`
      + ` — ${Math.abs(deltaY).toFixed(1)} m ${deltaY >= 0 ? 'long' : 'short'} · ${cause} · ${profitLabel} profits`;
    const audit = {
      end: this.end, name: s.def.name, team: s.team,
      forecastDist, actualDist, deltaY,
      forecast: { x: fc.x, y: fc.y }, actual: { x: s.x, y: s.y },
      rodeRoad: s.rodeRoad, rodeOther: s.rodeOther || 0,
      rodeRough: s.rodeRough || 0, sweptBy: s.sweptBy,
      owner, builtEnd: built ? built.end : null,
      profitTeam, profitLabel, profitWhy, cause, line,
    };
    if (!this.staging) {
      this.sfx.push({ type: 'audit', strength: Math.min(1, Math.abs(deltaY) / 2), long: deltaY >= 0 });
    }
    this.audits.push(audit);
    this.endAudits.push(audit);
    this.lastAudit = audit;
    return audit;
  }

  reportShot(s, thrownTotal) {
    const opp = this.opponent;
    const dist = Math.hypot(s.x, s.y - SHEET.teeY);
    const inHouse = s.live && dist <= SHEET.houseR + SHEET.stoneR;
    let title = null; let sub = ''; let quote = null;
    if (s.hit.length > 0) {
      this.takeouts[s.team] += s.hit.length;
      if (s.team === 0 && !this.staging) {
        const rec = ensureRecords(this.cup);
        if (!rec.bestTakeout || s.hit.length > rec.bestTakeout.n) {
          rec.bestTakeout = {
            n: s.hit.length, name: s.def.name, victims: [...s.hit],
            end: this.end, opp: opp.team,
          };
        }
      }
      if (s.team === 1) this.styleStats.takeout += 1;
      this.crowdReact('takeout', s.team, 0.9);
      title = s.team === 0
        ? `${s.def.name} REMOVES ${s.hit.join(' + ')}`
        : `${opp.name} REMOVES ${s.hit.join(' + ')}`;
      const victimWear = this.wearLabel(s.hit[0]);
      sub = victimWear === 'CHIPPED' || victimWear === 'BATTERED'
        ? `${s.hit[0]} is ${victimWear.toLowerCase()} now — it will curl more all match`
        : inHouse ? 'and stays in the house' : 'the house is open now';
      this.addLedger(title, sub, s.team);
    } else if (s.rodeRoad > 6) {
      const owner = s.rodeOwner !== -1 ? s.rodeOwner : this.roadOwner(s);
      if ((s.rodeOther || 0) > 4 && owner !== -1 && owner !== s.team) {
        this.roadsRidden[s.team] += 1;
        this.rivalry.roadsStolen[s.team] += 1;
        if (!this.staging) this.sfx.push({ type: 'theft', strength: s.team === 1 ? 0.9 : 0.6 });
        if (s.team === 0 && !this.staging) ensureRecords(this.cup).roadsStolen += 1;
        if (s.team === 1) {
          this.styleStats.roadStolen += 1;
          quote = this.skipQuote('roadStolen');
          this.lastDialogueAt = this.time;
        }
        const built = this.rememberedRoad(owner, s.x);
        this.recordRoadAct({
          kind: 'stolen', team: s.team, name: s.def.name, owner,
          builtEnd: built ? built.end : null, metres: Math.round(s.rodeOther || s.rodeRoad),
        });
        title = s.team === 0
          ? `${s.def.name} RODE ${opp.team}'S ROAD`
          : `${opp.name} RODE YOUR ROAD`;
        sub = built
          ? `${Math.round(s.rodeRoad)} m on the road built in end ${built.end} — farther, straighter`
          : `${Math.round(s.rodeRoad)} m on polished ice — it slid farther and barely bent`;
        // One road-theft ledger entry per team per end; the banner can repeat.
        this.lastRoadLedger = this.lastRoadLedger || [-1, -1];
        if (this.lastRoadLedger[s.team] !== this.end) {
          this.lastRoadLedger[s.team] = this.end;
          this.addLedger(title, sub, s.team);
        }
      } else {
        title = `${s.def.name} RODE THE HIGHWAY`;
        sub = `${Math.round(s.rodeRoad)} m of slick ice under the stone`;
      }
    } else if (inHouse && dist < 0.45) {
      if (s.team === 1) this.styleStats.button += 1;
      this.crowdReact('button', s.team, 0.8);
      title = `${s.def.name} ON THE BUTTON`;
      sub = s.team === 0 ? 'shot stone, buried in the middle' : `${opp.name} sits shot stone`;
      this.addLedger(title, sub, s.team);
    } else if (s.guard) {
      const road = s.team === 1 ? this.rememberedRoad(0, s.x) : this.rememberedRoad(1, s.x);
      if (road && Math.abs(road.lane - s.x) < 0.55 && this.laneSlick(road.lane) > 0.3) {
        this.rivalry.blocked[s.team] += 1;
        this.recordRoadAct({
          kind: 'blocked', team: s.team, name: s.def.name,
          owner: 1 - s.team, builtEnd: road.end, metres: this.laneRoadMetres(road.lane),
        });
        title = s.team === 1 ? `${opp.name} GUARDS YOUR ROAD` : `YOU GUARD ${opp.team}'S ROAD`;
        sub = `lane closed — ${s.def.name} planted on the end-${road.end} road · curl around or peel`;
        if (s.team === 1) { quote = this.skipQuote('blocks'); this.lastDialogueAt = this.time; }
        this.addLedger(title, sub, s.team);
      } else {
        title = `${s.def.name} GUARDS THE HOUSE`;
        sub = thrownTotal <= MATCH.freeGuardStones
          ? 'free guard — it cannot be removed yet'
          : 'the draw lane is closed';
      }
    } else if (!s.live && s.aiKind !== 'blank') {
      title = `${s.def.name} IS GONE`;
      sub = s.y < SHEET.hogY ? 'short of the hog line' : 'through the house and out the back';
    }
    // Every settled stone gets its audit line, merged into the shot
    // banner when there is one, standing alone when there is not —
    // always through the one banner queue.
    const audit = this.makeAudit(s);
    if (!title) {
      title = s.guard
        ? `${s.def.name} SETTLES AS GUARD`
        : `${s.def.name} SETTLES ${audit.actualDist.toFixed(1)} M FROM BUTTON`;
      sub = `${audit.profitLabel} profits — ${audit.profitWhy}`;
    }
    if (title) {
      this.pushBanner(title, sub, s.team, 3.6,
        { ...(quote ? { kind: 'callout', quote } : {}), audit: audit.line });
      // Rank the shot for SHOT OF THE END: removals and buttons beat
      // guards, road thefts beat plain draws, wear context breaks ties.
      const rank = s.hit.length * 3 + (inHouse && dist < 0.45 ? 4 : 0)
        + ((s.rodeOther || 0) > 4 ? 2.5 : 0) + (s.guard ? 1.2 : 0)
        + (inHouse ? 1 : 0) + (this.wearLabel(s.def.name) === 'CHIPPED' ? 0.6 : 0);
      this.endEvents.push({ team: s.team, name: s.def.name, title, sub, rank });
    }
  }

  roadOwner(s) {
    const i = cellIndex(s.x, Math.min(s.y, SHEET.teeY));
    if (i < 0) return -1;
    // Walk back down the lane looking for whose brush laid the polish.
    for (let y = Math.min(s.y, SHEET.teeY); y > 4; y -= 1) {
      const idx = cellIndex(s.x, y);
      if (idx >= 0 && this.touched[idx] > 0) return this.touched[idx] - 1;
    }
    return -1;
  }

  scoreEnd() {
    const hammerBefore = this.hammer;
    // The duel this end was actually fought under, and the cup table
    // before this end moves it — both for the named end ledger.
    const duel = this.duelState();
    const cupPosBefore = {};
    this.standings().forEach((e, i) => { cupPosBefore[e.team] = i + 1; });
    const inHouse = this.stones
      .filter((s) => s.live && Math.hypot(s.x, s.y - SHEET.teeY) <= SHEET.houseR + SHEET.stoneR)
      .map((s) => ({ s, d: Math.hypot(s.x, s.y - SHEET.teeY) }))
      .sort((a, b) => a.d - b.d);
    let points = [0, 0];
    if (inHouse.length > 0) {
      const winner = inHouse[0].s.team;
      const bestOther = inHouse.find((e) => e.s.team !== winner);
      const limit = bestOther ? bestOther.d : Infinity;
      points[winner] = inHouse.filter((e) => e.s.team === winner && e.d < limit).length;
      this.hammer = winner === 0 ? 1 : 0;
    }
    this.score[0] += points[0];
    this.score[1] += points[1];
    if (points[0] > 0 && !this.staging) {
      const rec = ensureRecords(this.cup);
      if (!rec.biggestEnd || points[0] > rec.biggestEnd.pts) {
        rec.biggestEnd = { pts: points[0], end: this.end, opp: this.opponent.team };
      }
    }
    this.endScores.push(points);
    const opp = this.opponent;
    // Guards still standing at the count held the house all end.
    const guardCounted = [false, false];
    for (const s of this.stones) {
      if (s.live && s.guard && !guardCounted[s.team]) {
        guardCounted[s.team] = true;
        this.rivalry.guardsHeld[s.team] += 1;
        if (s.team === 0 && !this.staging) ensureRecords(this.cup).guardsHeld += 1;
        if (s.team === 1) { this.styleStats.guardHeld += 1; this.skipLine('guardHeld'); }
        this.addLedger(`${s.def.name} HELD THE GUARD`,
          `still standing at the count in end ${this.end}`, s.team);
      }
    }
    // A steal: scoring without the hammer.
    const scorer = points[0] > 0 ? 0 : points[1] > 0 ? 1 : -1;
    if (scorer !== -1 && scorer !== hammerBefore) {
      this.rivalry.steals[scorer] += 1;
      this.crowdReact('steal', scorer, 1);
      if (scorer === 1) { this.styleStats.steal += 1; this.skipLine('steal'); }
      else this.skipLine('stolenFrom');
      this.addLedger(scorer === 0 ? `YOU STOLE END ${this.end}` : `${opp.name} STOLE END ${this.end}`,
        `scored ${points[scorer]} without the hammer`, scorer);
    }
    // Cup table moves now, not at the end of the match: points scored here
    // are cup points, and the other skips score on the other rinks.
    for (const e of this.cup.entries) e.delta = 0;
    if (!this.staging) {
      const you = this.cupEntry('YOU');
      const them = this.cupEntry(opp.team);
      you.pts += points[0]; you.delta = points[0];
      them.pts += points[1]; them.delta = points[1];
      const others = this.cup.entries.filter((e) => e !== you && e !== them);
      const parallel = [];
      this.cup.parallel = [];
      for (let i = 0; i + 1 < others.length; i += 2) {
        const a = others[i]; const b = others[i + 1];
        // Like a real end: one side scores, or it blanks.
        let aPts = 0; let bPts = 0;
        if (this.rand() > 0.25) {
          const pts = this.rand() < 0.25 ? 2 : 1;
          if (this.rand() < 0.5) aPts = pts; else bPts = pts;
        }
        a.pts += aPts; a.delta = aPts;
        b.pts += bPts; b.delta = bPts;
        const rink = RINKS[(this.rinkIndex + 1 + i / 2) % RINKS.length];
        parallel.push(`${a.team} ${aPts}–${bPts} ${b.team} at ${rink.name}`);
        this.cup.parallel.push({ a: a.team, b: b.team, aPts, bPts, rink: rink.name });
      }
      if (others.length % 2 === 1) {
        const bye = others[others.length - 1];
        this.cup.parallel.push({ a: bye.team, b: 'BYE', aPts: 0, bPts: 0, rink: 'scouting your sheet' });
      }
      this.cup.lastParallel = parallel.join(' · ');
    }
    if (scorer === -1 && this.end < this.endsTotal) {
      // A blank end: the hammer stays where it was. That was the price
      // on the aim panel, and now it is paid out.
      if (hammerBefore === 1) { this.styleStats.blank += 1; this.styleStats.hammerKept += 1; }
      this.addLedger(`BLANK — ${hammerBefore === 0 ? 'YOU KEEP' : `${opp.team} KEEPS`} THE HAMMER`,
        'nobody scored, so the last stone stays put', hammerBefore);
      if (hammerBefore === 1) this.skipLine('hammer');
    }
    const title = points[0] > 0
      ? `END ${this.end}: YOU ${points[0]}`
      : points[1] > 0 ? `END ${this.end}: ${opp.team} ${points[1]}` : `END ${this.end}: BLANK`;
    const sub = inHouse.length > 0
      ? `${inHouse[0].s.def.name} was shot stone · score ${this.score[0]}–${this.score[1]}`
      : `nobody in the house · score ${this.score[0]}–${this.score[1]}`;
    const highlight = [...this.endEvents].sort((a, b) => b.rank - a.rank)[0] || null;
    // Cup movement this end, for every entry on the table.
    const cupMove = {};
    this.standings().forEach((e, i) => {
      cupMove[e.team] = {
        from: cupPosBefore[e.team] || i + 1, to: i + 1,
        move: (cupPosBefore[e.team] || i + 1) - (i + 1), delta: e.delta,
      };
    });
    // Roads this end: metres built, thefts, refusals and blockades by
    // name — the genre currency of the end, not a generic grade.
    const start = this.endStart || {
      roadsBuilt: [0, 0], roadsStolen: [0, 0], refused: [0, 0], blocked: [0, 0],
    };
    const roads = {
      built: [0, 1].map((t) => Math.max(0, Math.round(this.roadsBuilt[t] - start.roadsBuilt[t]))),
      stolen: [0, 1].map((t) => this.rivalry.roadsStolen[t] - start.roadsStolen[t]),
      refused: [0, 1].map((t) => this.rivalry.refused[t] - start.refused[t]),
      blocked: [0, 1].map((t) => this.rivalry.blocked[t] - start.blocked[t]),
      acts: [...this.endRoadActs],
    };
    const biggestMiss = [...this.endAudits]
      .sort((a, b) => Math.abs(b.deltaY) - Math.abs(a.deltaY))[0] || null;
    this.lastEndSummary = {
      title, sub, points, team: scorer === 0 ? 0 : 1, highlight,
      duel, roads, cupMove, biggestHit: this.endBiggestHit, biggestMiss,
      house: this.stones.filter((s) => s.live
        && Math.hypot(s.x, s.y - SHEET.teeY) <= SHEET.houseR + 0.6)
        .map((s) => ({ team: s.team, name: s.def.name, x: s.x, y: s.y })),
      shotName: inHouse.length ? inHouse[0].s.def.name : null,
    };
    this.endLedger.push({
      end: this.end, duelTitle: duel.title,
      duelShort: duel.title.split(' — ')[0],
      points: [...points], score: [...this.score],
      shotName: this.lastEndSummary.shotName,
      highlight: highlight ? highlight.title : null,
      roads, biggestHit: this.endBiggestHit, biggestMiss,
      cupMoveYou: cupMove.YOU, cupMoveOpp: cupMove[opp.team],
    });
    this.addLedger(title, sub, scorer === 0 ? 0 : 1);
    if (!this.staging) this.sfx.push({ type: 'end', strength: scorer === 0 ? 1 : 0.4 });
    this.phase = PHASE_END;
    this.phaseTime = 0;
  }

  nextEnd() {
    if (this.end >= this.endsTotal) {
      this.phase = PHASE_OVER;
      this.phaseTime = 0;
      // Match result on the cup table: win bonus, and the final rink
      // crowns the champion. Losing means a rematch on the same rink.
      if (!this.cupAwarded) {
        this.cupAwarded = true;
        if (!this.staging) {
          const rec = ensureRecords(this.cup);
          const h = rec.headToHead[this.opponent.team] || { w: 0, l: 0, t: 0 };
          if (this.score[0] > this.score[1]) h.w += 1;
          else if (this.score[1] > this.score[0]) h.l += 1;
          else h.t += 1;
          rec.headToHead[this.opponent.team] = h;
        }
        const you = this.cupEntry('YOU');
        const them = this.cupEntry(this.opponent.team);
        if (this.score[0] > this.score[1]) {
          you.pts += 3; you.wins += 1;
          if (this.rinkIndex >= RINKS.length - 1) {
            this.cup.champion = true;
            if (!this.staging) ensureRecords(this.cup).championCount += 1;
          }
          else this.unlockAnim = { from: this.rinkIndex, to: this.rinkIndex + 1, t0: this.time };
          if (!this.staging) this.sfx.push({ type: 'unlock', strength: 1 });
        } else if (this.score[1] > this.score[0]) {
          them.pts += 3; them.wins += 1;
        } else { you.pts += 1; them.pts += 1; }
      }
      return;
    }
    const prevCondition = this.iceCondition().id;
    this.end += 1;
    this.roughenIce();
    this.startEnd();
    const cond = this.iceCondition();
    if (cond.id !== prevCondition || cond.id === 'crosswind') {
      this.pushBanner(`ICE: ${this.conditionLabel()}`, cond.effect, 2, 3.4);
    }
  }

  // ---- opponent AI ---------------------------------------------------------

  planAi() {
    const opp = this.opponent;
    const mine = this.stones.filter((s) => s.live && s.team === 1);
    const theirs = this.stones.filter((s) => s.live && s.team === 0);
    const inHouse = (s) => Math.hypot(s.x, s.y - SHEET.teeY) <= SHEET.houseR + SHEET.stoneR;
    const shotStone = [...mine, ...theirs].filter(inHouse)
      .sort((a, b) => Math.hypot(a.x, a.y - SHEET.teeY) - Math.hypot(b.x, b.y - SHEET.teeY))[0];
    const guards = theirs.filter((s) => s.guard);
    const thrownTotal = this.thrown[0] + this.thrown[1];
    let kind = 'draw';
    let targetX = 0; let targetY = SHEET.teeY;
    // Hammer strategy, priced by score/end/hammer (same arithmetic the
    // aim panel shows the player). Deterministic when the price is
    // clear, so the choice visibly changes with the state:
    //  - hammer + last stone + tied/ahead + only 1 on offer + ends left
    //    -> BLANK: throw through, keep the hammer for a 2 next end.
    //  - no hammer + last stone + trailing late -> takeout/draw to steal.
    //  - leading late -> peel/takeout, keep the house clean.
    //  - trailing late with hammer -> build (guard/draw), never blank.
    const ctx = this.hammerContext(1);
    const myInHouse = mine.filter(inHouse);
    const counting = shotStone && shotStone.team === 1
      ? myInHouse.filter((s) => Math.hypot(s.x, s.y - SHEET.teeY)
        < Math.min(...theirs.filter(inHouse).map((t) => Math.hypot(t.x, t.y - SHEET.teeY)), Infinity)).length
      : 0;
    let strategy = null;
    if (ctx.mine && ctx.lastStone && ctx.endsLeft > 1 && ctx.diff >= 0
      && counting <= 1 && !(shotStone && shotStone.team === 0)) {
      strategy = 'blank-keeps-hammer';
    } else if (!ctx.mine && ctx.lastStone && ctx.diff < 0 && ctx.endsLeft <= 2
      && shotStone && shotStone.team === 0) {
      strategy = 'steal-or-die';
    } else if (ctx.diff >= 2 && ctx.endsLeft <= 2 && guards.length > 0
      && thrownTotal > MATCH.freeGuardStones) {
      strategy = 'protect-lead';
    } else if (ctx.mine && ctx.diff < 0 && ctx.endsLeft <= 2) {
      strategy = 'build-for-two';
    }
    if (strategy === 'blank-keeps-hammer') {
      // Blank down a wide empty lane, never through the counting
      // stones: a hit turns the priced blank into a cheap 1.
      const lanes = [-1.75, -1.25, 1.25, 1.75];
      const lane = lanes.sort((a, b) => {
        const clearance = (x) => Math.min(...this.stones.filter((st) => st.live)
          .map((st) => Math.abs(st.x - x)), 9);
        return clearance(b) - clearance(a);
      })[0];
      this.aiPlan = {
        kind: 'blank', targetX: lane, targetY: SHEET.backY + 1.2, targetName: null,
        memory: null, stoneSwap: null, strategy, delay: 0.8 + this.rand() * 0.55,
      };
      return;
    }
    // Opponent adaptation: the skip answers the named duel, not just
    // the house. A blockade on their road gets peeled, a road war gets
    // the stolen lane guarded, your theft gets their lane blocked, a
    // cold war gets the rough lane guarded. Hammer arithmetic above
    // still outranks it — adaptation never spends a priced blank.
    let adapt = null;
    if (!strategy) {
      const duel = this.duelState();
      const strongest = (team) => this.roadMemory.filter((r) => r.team === team)
        .sort((a, b) => b.cells - a.cells)[0] || null;
      const yourRoad = strongest(0);
      const theirRoad = strongest(1);
      const guardAt = (team, road) => (road ? this.stones.find((st) => st.live
        && st.guard && st.team === team && Math.abs(st.x - road.lane) < 0.55) : null);
      const ownGuardNear = (x) => this.stones.some((st) => st.live
        && st.guard && st.team === 1 && Math.abs(st.x - x) < 0.7);
      if (duel.key.startsWith('blockade-you') && theirRoad) {
        const guard = guardAt(0, theirRoad);
        if (guard && thrownTotal > MATCH.freeGuardStones) {
          adapt = {
            kind: 'peel', targetX: guard.x, targetY: guard.y, targetName: guard.def.name,
            key: duel.key, title: `${opp.name} PEELS YOUR BLOCKADE`,
            sub: `${guard.def.name} sits on their end-${theirRoad.end} road — it comes off now`,
          };
        } else if (guard) {
          // Free guard: the peel is illegal yet, so curl around it.
          adapt = {
            kind: 'draw', targetX: theirRoad.lane + (theirRoad.lane > 0 ? -0.95 : 0.95),
            targetY: SHEET.teeY - 0.2, targetName: null, key: duel.key,
            title: `${opp.name} CURLS AROUND YOUR BLOCKADE`,
            sub: `${guard.def.name} is a free guard — the peel waits, the draw does not`,
          };
        }
      } else if (duel.key.startsWith('blockade:') && yourRoad) {
        adapt = {
          kind: 'draw', targetX: yourRoad.lane, targetY: SHEET.teeY - 0.2, targetName: null,
          key: duel.key, title: `${opp.name} HOLDS THE BLOCKADE`,
          sub: `draws in behind the guard on your end-${yourRoad.end} road`,
        };
      } else if (duel.key.startsWith('road-war:') && yourRoad
        && !ownGuardNear(yourRoad.lane)
        && this.thrown[1] < MATCH.stonesPerEnd - 1) {
        adapt = {
          kind: 'guard', targetX: yourRoad.lane, targetY: SHEET.teeY - SHEET.houseR - 1.1,
          targetName: null, key: duel.key,
          title: `${opp.name} GUARDS THE LANE THEY STOLE`,
          sub: `a guard on your end-${yourRoad.end} road — the lane is theirs to close now`,
        };
      } else if (duel.key.startsWith('road-war-you') && theirRoad
        && !ownGuardNear(theirRoad.lane)
        && this.thrown[1] < MATCH.stonesPerEnd - 1) {
        adapt = {
          kind: 'guard', targetX: theirRoad.lane, targetY: SHEET.teeY - SHEET.houseR - 1.1,
          targetName: null, key: duel.key,
          title: `${opp.name} BLOCKS YOUR THEFT`,
          sub: `guard planted on their end-${theirRoad.end} road — ride it no more`,
        };
      } else if (duel.key.startsWith('cold-war') && yourRoad
        && !ownGuardNear(yourRoad.lane > 0 ? -0.9 : 0.9)
        && this.thrown[1] < MATCH.stonesPerEnd - 1) {
        adapt = {
          kind: 'guard', targetX: yourRoad.lane > 0 ? -0.9 : 0.9,
          targetY: SHEET.teeY - SHEET.houseR - 1.1, targetName: null, key: duel.key,
          title: `${opp.name} GUARDS THE ROUGH LANE`,
          sub: 'your road refused again — the rough lane gets the guard',
        };
      } else if (duel.key.startsWith('highway') && theirRoad
        && !ownGuardNear(theirRoad.lane)
        && this.thrown[1] < MATCH.stonesPerEnd - 1) {
        adapt = {
          kind: 'guard', targetX: theirRoad.lane, targetY: SHEET.teeY - SHEET.houseR - 1.1,
          targetName: null, key: duel.key,
          title: `${opp.name} GUARDS THEIR HIGHWAY`,
          sub: `the end-${theirRoad.end} road gets a guard before you can ride it`,
        };
      }
    }
    const wantTakeout = shotStone && shotStone.team === 0
      && (strategy === 'steal-or-die' || strategy === 'protect-lead'
        || this.rand() < opp.aggression + (this.thrown[1] >= MATCH.stonesPerEnd - 1 ? 0.3 : 0));
    let targetName = null;
    if (adapt) {
      kind = adapt.kind;
      targetX = adapt.targetX; targetY = adapt.targetY; targetName = adapt.targetName;
    } else if (wantTakeout) {
      kind = 'takeout';
      targetX = shotStone.x; targetY = shotStone.y; targetName = shotStone.def.name;
    } else if (guards.length > 0 && thrownTotal > MATCH.freeGuardStones
      && (strategy === 'protect-lead' || this.rand() < 0.5)) {
      kind = 'peel';
      targetX = guards[0].x; targetY = guards[0].y; targetName = guards[0].def.name;
    } else if (shotStone && shotStone.team === 1 && this.thrown[1] < MATCH.stonesPerEnd - 1
      && (strategy === 'build-for-two' || this.rand() < 0.55)) {
      kind = 'guard';
      targetX = shotStone.x * 0.7; targetY = SHEET.teeY - SHEET.houseR - 1.1;
    } else {
      // Draw: pick a lane by style.
      const lanes = [-1.4, -0.9, -0.45, 0, 0.45, 0.9, 1.4];
      let best = 0; let bestScore = -Infinity;
      for (const lane of lanes) {
        const slick = this.laneSlick(lane);
        let score = this.rand() * 0.15 - Math.abs(lane) * (0.08 + this.aiSkill() * 0.3);
        if (opp.style === 'thief') score += slick * 1.6; // ride your road
        if (opp.style === 'highway') score += slick * 0.7 - Math.abs(lane) * 0.05;
        if (opp.style === 'keeper') score -= Math.max(0, slick) * 1.4; // refuse roads
        // Memory across ends: a road you built ends ago is still on the map
        // in this skip's head — thieves aim for it, keepers steer off it.
        const remembered = this.rememberedRoad(0, lane);
        if (remembered && remembered.end < this.end) {
          if (opp.style === 'thief') score += 0.85;
          if (opp.style === 'highway') score += 0.3;
          if (opp.style === 'keeper') score -= 0.85;
        }
        if (score > bestScore) { bestScore = score; best = lane; }
      }
      targetX = best;
      targetY = SHEET.teeY + (this.rand() - 0.5) * 0.8;
    }
    // Name what the skip is doing with your road, so the banner can say it.
    // This is not draw-only any more: takeouts come down your road for
    // revenge, guards get planted ON your road to close it, and keepers
    // refuse the road whatever the shot.
    let memory = null;
    const nearRoad = this.rememberedRoad(0, targetX);
    const yourBestRoad = this.roadMemory.filter((r) => r.team === 0)
      .sort((a, b) => b.cells - a.cells)[0] || null;
    if (kind === 'guard' && yourBestRoad && opp.style !== 'keeper'
      && this.laneSlick(yourBestRoad.lane) > 0.3 && this.rand() < 0.75) {
      // Plant the guard right on the lane you polished: your draw road
      // becomes the thing you have to curl around.
      targetX = yourBestRoad.lane;
      memory = { action: 'blocks', builtEnd: yourBestRoad.end, lane: yourBestRoad.lane };
    } else if ((kind === 'takeout' || kind === 'peel') && nearRoad
      && this.laneSlick(targetX) > 0.26 && opp.style !== 'keeper') {
      memory = {
        action: this.rivalry.roadsStolen[1] > 0 ? 'owes' : 'revenge',
        builtEnd: nearRoad.end, lane: nearRoad.lane,
      };
    } else if (nearRoad && this.laneSlick(targetX) > 0.28 && opp.style !== 'keeper') {
      memory = { action: 'rides', builtEnd: nearRoad.end, lane: nearRoad.lane };
    } else if (opp.style === 'keeper') {
      const refused = yourBestRoad;
      if (refused && Math.abs(refused.lane - targetX) > 0.7 && this.laneSlick(refused.lane) > 0.3) {
        memory = { action: 'refuses', builtEnd: refused.end, lane: refused.lane };
      } else if (refused && (kind === 'takeout' || kind === 'peel')
        && Math.abs(refused.lane - targetX) <= 0.7) {
        // Even the takeout comes in off the rough side, never down your road.
        memory = { action: 'refuses', builtEnd: refused.end, lane: refused.lane };
      }
    }
    if (adapt) memory = null; // the adaptation callout carries this throw
    // Stone order by wear: the skip reads the granite before throwing.
    // Takeouts want heavy and unchipped; draws want polished and true;
    // guards are where a battered stone gets spent to save a good one.
    let stoneSwap = null;
    const next = this.nextStone(1);
    if (next) {
      const scoreFor = (def) => {
        const w = this.wearOf(def.name);
        if (kind === 'takeout' || kind === 'peel') {
          return (def.kg - 19) * 1.6 - w.chip * 1.5 - w.scratch * 0.5 + w.polish * 0.2;
        }
        if (kind === 'guard') return w.chip * 1.2 + w.scratch * 0.6 - w.polish * 0.9;
        return w.polish * 1.3 - w.chip * 1.8 - w.scratch * 0.8 + (19 - def.kg) * 0.3;
      };
      const cur = this.currentStone();
      if (scoreFor(next) > scoreFor(cur) + 0.55) {
        const swapped = this.swapNextStone(1);
        if (swapped) {
          stoneSwap = {
            now: swapped.now.name, saved: swapped.saved.name,
            nowLabel: this.wearLabel(swapped.now.name),
            savedLabel: this.wearLabel(swapped.saved.name),
          };
        }
      }
    }
    this.aiPlan = {
      kind, targetX, targetY, targetName, memory, stoneSwap, strategy, adapt,
      delay: 0.8 + this.rand() * 0.55,
    };
  }

  /**
   * Effective skill: the ICEMAN you meet on rinks 6-8 is not the same man
   * three times — each rematch he has read more of your ice.
   */
  /** Rematches played on this rink (cup persistence carries the count). */
  rematchCount() {
    return (this.cup.rematches && this.cup.rematches[this.rinkIndex]) || 0;
  }

  aiSkill() {
    const base = this.opponent.skill;
    const escalation = this.opponent.team === 'ICEMAN'
      ? Math.max(0, this.rinkIndex - 5) * 0.035 : 0;
    // Every rematch, the skip has read more of your ice: +0.02 skill,
    // capped, and shown on the HUD so the price is visible.
    const rematch = Math.min(0.06, this.rematchCount() * 0.02);
    return Math.min(0.93, base + escalation + rematch);
  }

  /**
   * Solve angle/power for the planned target with the same forecast the
   * player gets, so the skip reads rink speed, slick lanes, stone wear and
   * the ice condition instead of throwing a memorised weight. Skill then
   * shows up as execution error around the solved throw, not as a
   * systematic bias (the old fixed-weight AI drew long on every rink).
   */
  solveAiThrow(plan, curlDir) {
    const def = this.currentStone();
    // Model the sweeping this style will actually do (see step()): highway
    // the whole way, thief/keeper only late — solving for the wrong brush
    // is how the old AI drew long.
    const sweepFromY = this.opponent.style === 'highway' ? 0
      : this.opponent.style === 'thief' ? 27 : 29.5;
    const baseAngle = Math.atan2(plan.targetX + curlDir * 0.55 * def.curl, plan.targetY);
    const score = (fc, power) => {
      const d = Math.hypot(fc.x - plan.targetX, fc.y - plan.targetY);
      if (plan.kind === 'blank') {
        // Through the house and out the back, touching nothing: the
        // end blanks and the hammer stays. A hit ruins the price.
        if (fc.hitName) return 5 + d;
        return fc.y > SHEET.backY ? Math.abs(fc.x) : 3 - fc.y / SHEET.teeY;
      }
      if (plan.kind === 'takeout' || plan.kind === 'peel') {
        if (fc.hitName && fc.hitName === plan.targetName) {
          // A centred hit at firm weight removes and stays; maximum power
          // grazes and blasts through. Lateral offset at contact is the tell.
          return -2 + Math.abs(fc.x - plan.targetX) * 4 - Math.min(power, 0.9) * 0.5;
        }
        if (fc.hitName && fc.hitTeam === 1) return d + 2; // hits own stone: bad
        return d;
      }
      if (fc.hitName && fc.hitTeam === 1) return d + 1.5;
      if (fc.hitName && fc.hitTeam === 0) return d - 0.35; // incidental removal is fine
      return d;
    };
    let best = null;
    const scan = (angles, powers) => {
      for (const angle of angles) for (const power of powers) {
        const fc = this.forecast(angle, power, curlDir, {
          sweep: true, sweepFromY,
          sweepCount: this.opponent.style === 'highway' ? 2 : 1,
        });
        const v = score(fc, power);
        if (!best || v < best.v) best = { v, angle, power };
      }
    };
    const pLo = plan.kind === 'blank' ? 0.8
      : plan.kind === 'takeout' || plan.kind === 'peel' ? 0.68 : 0.4;
    const pHi = plan.kind === 'takeout' || plan.kind === 'peel' || plan.kind === 'blank' ? 1.0 : 0.8;
    const angles = []; const powers = [];
    for (let a = -0.018; a <= 0.0181; a += 0.006) angles.push(baseAngle + a);
    for (let p = pLo; p <= pHi + 1e-9; p += 0.03) powers.push(p);
    scan(angles, powers);
    const a2 = []; const p2 = [];
    for (let a = -0.004; a <= 0.0041; a += 0.002) a2.push(best.angle + a);
    for (let p = -0.02; p <= 0.0201; p += 0.01) p2.push(Math.max(0.3, Math.min(1, best.power + p)));
    scan(a2, p2);
    return best;
  }

  aiThrow() {
    const opp = this.opponent;
    const plan = this.aiPlan || { kind: 'draw', targetX: 0, targetY: SHEET.teeY };
    const def = this.currentStone();
    const aimX = plan.targetX;
    const curlDir = aimX > 0.15 ? -1 : aimX < -0.15 ? 1 : (this.rand() < 0.5 ? 1 : -1);
    const solved = this.solveAiThrow(plan, curlDir);
    // Execution error, scaled by skill (and a little by shot difficulty):
    // a rink-1 skip sprays draws around the house, the ICEMAN on rink 8
    // puts them on the button — but neither throws a memorised wrong weight.
    // Nonlinear in miss: the early skips spray, the late ones are surgical.
    const miss = Math.pow(1 - this.aiSkill(), 1.35);
    const tri = () => this.rand() + this.rand() - 1; // triangular, -1..1
    const angleErr = miss * 0.026 * (plan.kind === 'takeout' ? 1.45 : 1);
    const powerErr = miss * 0.18;
    const angle = solved.angle + tri() * angleErr;
    const power = Math.max(0.3, Math.min(1, solved.power + tri() * powerErr));
    const stone = this.throwStone(1, angle, power, curlDir);
    stone.aiKind = plan.kind;
    stone.intended = { x: plan.targetX, y: plan.targetY, kind: plan.kind };
    // Audit baseline for a skip is the solved throw — what the forecast
    // promised before execution error, brush and roads had their say.
    const solvedFc = this.forecast(solved.angle, solved.power, curlDir, { def, team: 1 });
    stone.forecast = {
      x: solvedFc.x, y: solvedFc.y, hitName: solvedFc.hitName, hitTeam: solvedFc.hitTeam,
    };
    if (plan.kind === 'blank') {
      this.pushBanner(`${opp.name} BLANKS — KEEPS HAMMER`,
        'one point was too cheap: the last stone stays theirs next end', 1, 3.2);
      this.addLedger(`${opp.name} BLANKED FOR THE HAMMER`,
        'threw through the house rather than take 1 and hand it over', 1);
    }
    if (plan.stoneSwap) {
      const sw = plan.stoneSwap;
      this.pushBanner(`${opp.name} SWAPS TO ${sw.now}`,
        `${sw.nowLabel.toLowerCase()} now — saves ${sw.saved} (${sw.savedLabel.toLowerCase()}) for later`, 1, 2.8);
      this.addLedger(`${opp.name} SWAPPED STONES`,
        `${sw.now} thrown, ${sw.saved} saved — wear decides the order`, 1);
    }
    if (plan.adapt && !this.adaptAnnounced.has(plan.adapt.key)) {
      // Announced through the one banner queue, once per duel per end:
      // the plan adapts every throw, the callout names the change once.
      this.adaptAnnounced.add(plan.adapt.key);
      this.pushBanner(plan.adapt.title, plan.adapt.sub, 1, 3.2,
        { kind: 'callout', quote: this.skipQuote('adapt') });
      this.lastDialogueAt = this.time;
      this.addLedger(plan.adapt.title, plan.adapt.sub, 1);
      if (!this.staging) this.sfx.push({ type: 'adapt', strength: 0.7 });
    }
    if (plan.memory) {
      // Rival callout chip: named act + quote + priced consequence,
      // through the one banner queue.
      const m = plan.memory;
      const roadM = this.laneRoadMetres(m.lane);
      const acts = {
        rides: [`${opp.name} RIDES YOUR ROAD`,
          `${def.name} on ${roadM} m of your end-${m.builtEnd} polish — farther, straighter, lane stays open`,
          'roadStolen'],
        refuses: [`${opp.name} REFUSES YOUR ROAD`,
          `rough lane kept — your ${roadM} m end-${m.builtEnd} road sits unused`,
          'refuses'],
        revenge: ['REVENGE DOWN YOUR ROAD',
          `${def.name} comes down your ${roadM} m end-${m.builtEnd} lane at ${plan.targetName || 'your stone'}`,
          'roadStolen'],
        owes: [`${opp.team} OWES YOU A ROAD`,
          `${opp.name} collects — ${def.name} down your ${roadM} m end-${m.builtEnd} lane`,
          'roadStolen'],
        blocks: [`${opp.name} GUARDS YOUR ROAD`,
          `lane closed — ${def.name} planted on your end-${m.builtEnd} road · curl around or peel`,
          'blocks'],
      };
      if (m.action === 'refuses') {
        this.rivalry.refused[1] += 1;
        this.recordRoadAct({
          kind: 'refused', team: 1, name: opp.name, owner: 0,
          builtEnd: m.builtEnd, metres: roadM,
        });
      }
      const act = acts[m.action];
      if (act) {
        this.pushBanner(act[0], act[1], 1, 3.2,
          { kind: 'callout', quote: this.skipQuote(act[2]) });
        this.lastDialogueAt = this.time;
        if (m.action === 'revenge') {
          this.addLedger(`${opp.name} TOOK REVENGE`,
            `takeout down your end-${m.builtEnd} road`, 1);
        } else if (m.action === 'owes') {
          this.addLedger(`${opp.team} OWED YOU A ROAD`,
            `collected with ${def.name} in end ${this.end}`, 1);
        } else if (m.action === 'blocks') {
          this.addLedger(`${opp.name} BLOCKED YOUR ROAD`,
            `guard planted on your end-${m.builtEnd} lane`, 1);
        }
      }
    }
    // The opponent sweeps by style, visibly: highway sends two sweepers the
    // whole way (builds the road), thief sweeps low only while riding polish,
    // keeper leaves the brush planted until the stone nears the house.
    stone.aiSweep = opp.style;
    this.aiPlan = null;
  }

  /**
   * Road ghost: the most recent settled throw that used the lane you are
   * aiming at, so you can read how that road bent before you commit.
   * Purely informational — physics never reads it.
   */
  ghostForAim() {
    if (!this.ghostOn || this.phase !== PHASE_AIM || !this.ghosts.length) return null;
    const lane = Math.tan(this.aim.angle) * SHEET.teeY - this.aim.curl * 0.5;
    for (let i = this.ghosts.length - 1; i >= 0; i -= 1) {
      const g = this.ghosts[i];
      const near30 = g.path.reduce((best, pt) => (
        Math.abs(pt.y - 30) < Math.abs(best.y - 30) ? pt : best), g.path[0]);
      if (Math.abs(g.finalX - lane) <= 1.05 || Math.abs(near30.x - lane) <= 0.85) return g;
    }
    return null;
  }

  // ---- forecast (for the player's fork panel) ------------------------------

  /**
   * Simulate a throw on the wear map; returns where it stops. With
   * {sweep:true} the brush follows the stone the whole way — that is the
   * priced fork: sweeping buys distance now and lays a road for later.
   * A forecast never mutates the ice or the stone's condition.
   */
  forecast(angle, power, curlDir, opts = {}) {
    const def = opts.def || this.currentStone();
    const speed = 2.9 + power * 4.05;
    const s = {
      def, team: opts.team !== undefined ? opts.team : this.turn, x: 0, y: 0.6,
      vx: Math.sin(angle) * speed, vy: Math.cos(angle) * speed,
      spin: curlDir * def.curl, live: true, moving: true, rodeRoad: 0, sweptBy: 0, rodeOwner: -1, hit: [],
    };
    const path = [];
    const brushWas = { ...this.brush };
    this.brush.active = false;
    this.forecasting = true;
    for (let i = 0; i < 60 * 30 && s.moving && s.live; i += 1) {
      if (opts.sweep && s.y >= (opts.sweepFromY || 0)) {
        this.brush = {
          x: s.x, y: s.y + 0.85, active: true, team: s.team, style: 'player', count: 2,
          // The priced fork uses the crew's real legs, not fresh ones.
          power: opts.sweepPower !== undefined ? opts.sweepPower
            : this.crewPower(s.team, opts.sweepCount || 2),
          crew: [],
        };
      } else if (opts.sweep) this.brush.active = false;
      this.stepStone(s, STEP_FORECAST);
      if (i % 6 === 0) path.push({ x: s.x, y: s.y, slick: this.slickAt(s.x, s.y) });
      // crude collision stop: forecast ends at first contact (never at
      // the hack — the just-released stone sits on the forecast's start)
      for (const o of this.stones) {
        if (s.y > 2.5 && o.live && Math.hypot(o.x - s.x, o.y - s.y) < SHEET.stoneR * 2) {
          s.moving = false; s.hitName = o.def.name; s.hitTeam = o.team;
          break;
        }
      }
    }
    this.brush = brushWas;
    this.forecasting = false;
    path.push({ x: s.x, y: s.y, slick: this.slickAt(s.x, s.y) });
    return {
      x: s.x, y: s.y, path, rodeRoad: s.rodeRoad,
      hitName: s.hitName, hitTeam: s.hitTeam,
      wear: this.wearLabel(def.name),
    };
  }

  // ---- main step -----------------------------------------------------------

  step(dt, input = {}) {
    dt *= 1.45; // match pace: a draw takes ~9 s of wall time
    if (this.fastForward) dt *= 2.3; // ENTER: hurry this stone along
    this.time += dt;
    this.phaseTime += dt;
    if (this.banner && this.time > this.banner.until) {
      const next = this.bannerQueue.shift();
      this.banner = next ? { ...next, until: this.time + next.dur } : null;
    }
    // Named duel per end: when road ownership changes hands (a road is
    // built, stolen, guarded or refused), the new duel is announced
    // through the same banner queue — consequences never stack.
    if (this.phase !== PHASE_OVER) {
      const duel = this.duelState();
      if (duel.key !== this.lastDuelKey) {
        this.lastDuelKey = duel.key;
        // Announce each duel once per end, never in a flicker: guards
        // come and go mid-end, the top bar already tracks it live.
        if (!this.duelAnnounced.has(duel.key)
          && this.time - this.lastDuelBannerAt > 25) {
          this.duelAnnounced.add(duel.key);
          this.lastDuelBannerAt = this.time;
          this.pushBanner(duel.title, duel.detail, duel.team, 3.4);
          if (!this.staging) this.sfx.push({ type: 'duel', strength: 0.6 });
        }
      }
    }
    if (this.crowd.excite > 0 && this.time > this.crowd.until) {
      this.crowd.excite = Math.max(0, this.crowd.excite - dt * 0.8);
    }
    for (const p of this.trail) p.age += dt;
    this.trail = this.trail.filter((p) => p.age < 1.4);

    if (this.phase === PHASE_AI && this.phaseTime > (this.aiPlan ? this.aiPlan.delay : 1)) {
      this.aiThrow();
    }
    // The end panel carries the cup table and the ledger — give it time
    // to be read (click / enter skips it, see main.js).
    if (this.phase === PHASE_END && this.phaseTime > 6.5) this.nextEnd();

    // Brush: player sweeps with input.sweep while own stone slides;
    // the opponent sweeps its own stone by style.
    this.brush.active = false;
    if (this.phase === PHASE_SLIDE && this.moving) {
      const s = this.moving;
      // Who is actually on the brush: both sweepers, or the fresher
      // one alone. Their legs set brush.power, which the physics and
      // the polish deposit both read.
      const crewOnBrush = (team, count) => {
        const crew = this.crewFor(team);
        const picked = count >= 2 ? crew
          : [crew[crew[0].eff >= crew[1].eff ? 0 : 1]];
        return picked.map((c) => ({
          ...c, side: c.slot === 0 ? -1 : 1,
          dx: (c.slot === 0 ? -0.88 : 0.88), dy: 0.25 - c.slot * 0.55,
        }));
      };
      if (s.team === 0 && input.sweep) {
        this.brush = {
          x: s.x + (input.sweepX || 0), y: s.y + 0.85, active: true, team: 0,
          style: 'player', count: 2, power: this.crewPower(0, 2),
          crew: crewOnBrush(0, 2),
        };
      } else if (s.team === 1 && s.aiSweep) {
        const style = s.aiSweep;
        const wants = style === 'highway'
          || (style === 'thief' && (this.slickAt(s.x, s.y) > 0.22 || s.y > 27))
          || (style === 'keeper' && s.y > 29.5);
        if (wants) {
          const count = style === 'highway' ? 2 : 1;
          this.brush = {
            x: s.x, y: s.y + 0.85, active: true, team: 1, style, count,
            power: this.crewPower(1, count), crew: crewOnBrush(1, count),
          };
        }
      }
      if (this.brush.active && this.brush.crew) {
        // Legs drain while the brush is down; swept metres are kept
        // by name for the ledger the crew earns.
        const speed = Math.hypot(s.vx || 0, s.vy || 0);
        for (const c of this.brush.crew) {
          const state = this.crewState[this.brush.team][c.slot];
          state.stamina = Math.max(0, state.stamina - (dt * 0.006) / c.endurance);
          state.swept += speed * dt;
        }
      }
      if (this.brush.active) {
        this.trail.push({ x: this.brush.x, y: this.brush.y, age: 0, team: this.brush.team });
        if (this.trail.length > 240) this.trail.shift();
      }
    }

    if (this.phase !== PHASE_SLIDE) {
      for (const team of this.crewState) {
        for (const c of team) c.stamina = Math.min(1, c.stamina + dt * 0.0035);
      }
    }
    let moving = false;
    for (const s of this.stones) {
      if (!s.live) continue;
      if (Math.hypot(s.vx, s.vy) > PHYSICS.stopSpeed) { this.stepStone(s, dt); moving = true; }
    }
    // Road ghost trail: sample the thrown stone's real path (cheap,
    // bounded — one point per ~0.7 m, only the moving stone).
    if (this.phase === PHASE_SLIDE && this.moving && this.moving.path) {
      const s = this.moving;
      const last = s.path[s.path.length - 1];
      if (Math.hypot(s.x - last.x, s.y - last.y) > 0.7) s.path.push({ x: s.x, y: s.y });
    }
    this.collide();
    if (this.phase === PHASE_SLIDE && !moving && !this.anyMoving()) this.settle();
  }
}

const STEP_FORECAST = 1 / 60;
