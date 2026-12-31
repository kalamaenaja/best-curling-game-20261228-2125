// The match: stones, ice wear, ends, hammer, scoring, and the opposing skip.
// The wear grid is the heart of the game — sweeping writes slickness into the ice,
// and every later stone, yours or theirs, reads what was written.

import { MATCH, OPPONENTS, PHYSICS, RINKS, SHEET, STONES, WEAR } from './config.js';
import { makeRandom } from './random.js';

export const PHASE_AIM = 'aim'; // player choosing line/weight/curl
export const PHASE_SLIDE = 'slide'; // a stone is moving
export const PHASE_AI = 'ai'; // opponent is about to throw
export const PHASE_END = 'end'; // end scored, brief pause
export const PHASE_OVER = 'over';

const COLS = Math.ceil((SHEET.halfWidth * 2) / WEAR.cell);
const ROWS = Math.ceil(SHEET.length / WEAR.cell);

function cellIndex(x, y) {
  const cx = Math.floor((x + SHEET.halfWidth) / WEAR.cell);
  const cy = Math.floor(y / WEAR.cell);
  if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return -1;
  return cy * COLS + cx;
}

export class World {
  constructor(seed = 1, rinkIndex = 0, opponentIndex = 0) {
    this.seed = seed;
    this.rinkIndex = rinkIndex;
    this.opponentIndex = opponentIndex;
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
    this.banner = null; // { title, sub, team, until }
    this.log = []; // named events, newest last
    this.time = 0;
    this.moving = null;
    this.sweeping = false;
    this.brush = { x: 0, y: 0, active: false, team: 0, style: 'player', count: 2 };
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
        if (after > 0.25) this.touched[i] = team + 1;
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

  // ---- match flow --------------------------------------------------------

  startEnd() {
    this.stones = this.stones.filter((s) => s.keep);
    for (const s of this.stones) { s.live = false; }
    this.stones = [];
    this.thrown = [0, 0];
    this.moving = null;
    this.phaseTime = 0;
    // Team without hammer throws first.
    this.turn = this.hammer === 0 ? 1 : 0;
    this.phase = this.turn === 0 ? PHASE_AIM : PHASE_AI;
    if (this.phase === PHASE_AI) this.planAi();
  }

  stoneFor(team, index) {
    return STONES[team * 6 + (index % 6)];
  }

  currentStone() {
    const team = this.turn;
    return this.stoneFor(team, this.thrown[team]);
  }

  throwStone(team, angle, power, curlDir) {
    const def = this.stoneFor(team, this.thrown[team]);
    const speed = 2.9 + power * 4.05; // m/s at release
    const stone = {
      def, team, x: 0, y: 0.6,
      vx: Math.sin(angle) * speed,
      vy: Math.cos(angle) * speed,
      spin: curlDir * def.curl,
      live: true, moving: true, guard: false,
      thrownAt: this.time, rodeRoad: 0, sweptBy: 0,
      hit: [], // names this stone knocked
    };
    this.stones.push(stone);
    this.thrown[team] += 1;
    this.moving = stone;
    this.phase = PHASE_SLIDE;
    this.phaseTime = 0;
    this.lastShot = { team, angle, power, curlDir, name: def.name };
    return stone;
  }

  /** Player releases: aim angle (rad), power 0..1, curl -1/+1. */
  playerThrow() {
    if (this.phase !== PHASE_AIM) return;
    this.throwStone(0, this.aim.angle, this.aim.power, this.aim.curl);
  }

  // ---- physics -----------------------------------------------------------

  stepStone(s, dt) {
    const speed = Math.hypot(s.vx, s.vy);
    if (speed <= PHYSICS.stopSpeed) { s.vx = 0; s.vy = 0; s.moving = false; return; }
    const slick = this.slickAt(s.x, s.y);
    if (slick > 0.45) s.rodeRoad += speed * dt;
    let friction = PHYSICS.friction / this.rink.speed;
    friction *= 1 - WEAR.frictionCut * Math.max(0, slick);
    friction *= 1 + 0.55 * Math.max(0, -slick); // rough ice grabs
    friction *= 19.0 / s.def.kg;
    const swept = this.brush.active && this.brush.team === s.team
      && Math.abs(this.brush.x - s.x) < 0.55
      && this.brush.y > s.y - 0.2 && this.brush.y < s.y + 1.6;
    if (swept) {
      friction *= 1 - PHYSICS.sweepFrictionCut;
      s.sweptBy += dt;
      this.deposit(this.brush.x, this.brush.y, WEAR.sweepDeposit * dt, s.team);
    }
    // Curl: lateral acceleration grows as the stone slows, dies on slick ice.
    let curlAccel = PHYSICS.curlRate * s.spin * (0.35 + 0.65 * Math.min(1, 1.6 / (speed + 0.4)));
    curlAccel *= 1 - WEAR.curlCut * Math.max(0, slick);
    if (swept) curlAccel *= 1 - PHYSICS.sweepCurlCut;
    const ux = s.vx / speed; const uy = s.vy / speed;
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
        const impulse = (-(1 + PHYSICS.restitution) * along) / (1 / ma + 1 / mb);
        a.vx -= (impulse / ma) * nx; a.vy -= (impulse / ma) * ny;
        b.vx += (impulse / mb) * nx; b.vy += (impulse / mb) * ny;
        a.moving = true; b.moving = true;
        const hitter = Math.hypot(a.vx, a.vy) > Math.hypot(b.vx, b.vy) ? b : a;
        const victim = hitter === a ? b : a;
        if (Math.abs(along) > 0.35) {
          this.impact = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, at: this.time };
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
    const shot = this.moving;
    if (shot) this.reportShot(shot, thrownTotal);
    this.moving = null;
    this.brush.active = false;
    const done = this.thrown[0] >= MATCH.stonesPerEnd && this.thrown[1] >= MATCH.stonesPerEnd;
    if (done) { this.scoreEnd(); return; }
    this.turn = this.turn === 0 ? 1 : 0;
    this.phaseTime = 0;
    this.phase = this.turn === 0 ? PHASE_AIM : PHASE_AI;
    if (this.phase === PHASE_AI) this.planAi();
  }

  reportShot(s, thrownTotal) {
    const opp = this.opponent;
    const dist = Math.hypot(s.x, s.y - SHEET.teeY);
    const inHouse = s.live && dist <= SHEET.houseR + SHEET.stoneR;
    let title = null; let sub = '';
    if (s.hit.length > 0) {
      this.takeouts[s.team] += s.hit.length;
      title = s.team === 0
        ? `${s.def.name} REMOVES ${s.hit.join(' + ')}`
        : `${opp.name} REMOVES ${s.hit.join(' + ')}`;
      sub = inHouse ? 'and stays in the house' : 'the house is open now';
    } else if (s.rodeRoad > 6) {
      const owner = this.roadOwner(s);
      if (owner !== -1 && owner !== s.team) {
        this.roadsRidden[s.team] += 1;
        title = s.team === 0
          ? `${s.def.name} RODE ${opp.team}'S ROAD`
          : `${opp.name} RODE YOUR ROAD`;
        sub = `${Math.round(s.rodeRoad)} m on polished ice — it slid farther and barely bent`;
      } else {
        title = `${s.def.name} RODE THE HIGHWAY`;
        sub = `${Math.round(s.rodeRoad)} m of slick ice under the stone`;
      }
    } else if (inHouse && dist < 0.45) {
      title = `${s.def.name} ON THE BUTTON`;
      sub = s.team === 0 ? 'shot stone, buried in the middle' : `${opp.name} sits shot stone`;
    } else if (s.guard) {
      title = `${s.def.name} GUARDS THE HOUSE`;
      sub = thrownTotal <= MATCH.freeGuardStones
        ? 'free guard — it cannot be removed yet'
        : 'the draw lane is closed';
    } else if (!s.live) {
      title = `${s.def.name} IS GONE`;
      sub = s.y < SHEET.hogY ? 'short of the hog line' : 'through the house and out the back';
    }
    if (title) {
      this.banner = { title, sub, team: s.team, until: this.time + 3.2 };
      this.log.push({ t: this.time, title, sub, team: s.team });
      if (this.log.length > 40) this.log.shift();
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
    this.endScores.push(points);
    const opp = this.opponent;
    const title = points[0] > 0
      ? `END ${this.end}: YOU ${points[0]}`
      : points[1] > 0 ? `END ${this.end}: ${opp.team} ${points[1]}` : `END ${this.end}: BLANK`;
    const sub = inHouse.length > 0
      ? `${inHouse[0].s.def.name} was shot stone · score ${this.score[0]}–${this.score[1]}`
      : `nobody in the house · score ${this.score[0]}–${this.score[1]}`;
    this.banner = { title, sub, team: points[0] > 0 ? 0 : 1, until: this.time + 4 };
    this.log.push({ t: this.time, title, sub, team: points[0] > 0 ? 0 : 1 });
    this.phase = PHASE_END;
    this.phaseTime = 0;
  }

  nextEnd() {
    if (this.end >= MATCH.ends) {
      this.phase = PHASE_OVER;
      this.phaseTime = 0;
      return;
    }
    this.end += 1;
    this.roughenIce();
    this.startEnd();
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
    const wantTakeout = shotStone && shotStone.team === 0
      && this.rand() < opp.aggression + (this.thrown[1] >= MATCH.stonesPerEnd - 1 ? 0.3 : 0);
    if (wantTakeout) {
      kind = 'takeout';
      targetX = shotStone.x; targetY = shotStone.y;
    } else if (guards.length > 0 && thrownTotal > MATCH.freeGuardStones && this.rand() < 0.5) {
      kind = 'peel';
      targetX = guards[0].x; targetY = guards[0].y;
    } else if (shotStone && shotStone.team === 1 && this.rand() < 0.55) {
      kind = 'guard';
      targetX = shotStone.x * 0.7; targetY = SHEET.teeY - SHEET.houseR - 1.1;
    } else {
      // Draw: pick a lane by style.
      const lanes = [-1.4, -0.9, -0.45, 0, 0.45, 0.9, 1.4];
      let best = 0; let bestScore = -Infinity;
      for (const lane of lanes) {
        const slick = this.laneSlick(lane);
        let score = this.rand() * 0.15 - Math.abs(lane) * 0.08;
        if (opp.style === 'thief') score += slick * 1.6; // ride your road
        if (opp.style === 'highway') score += slick * 0.7 - Math.abs(lane) * 0.05;
        if (opp.style === 'keeper') score -= Math.max(0, slick) * 1.4; // refuse roads
        if (score > bestScore) { bestScore = score; best = lane; }
      }
      targetX = best;
      targetY = SHEET.teeY + (this.rand() - 0.5) * 0.8;
    }
    this.aiPlan = { kind, targetX, targetY, delay: 1.1 + this.rand() * 0.7 };
  }

  aiThrow() {
    const opp = this.opponent;
    const plan = this.aiPlan || { kind: 'draw', targetX: 0, targetY: SHEET.teeY };
    const def = this.currentStone();
    const err = (1 - opp.skill) * 0.16;
    const aimX = plan.targetX + (this.rand() - 0.5) * 2 * err * 3;
    const curlDir = aimX > 0.15 ? -1 : aimX < -0.15 ? 1 : (this.rand() < 0.5 ? 1 : -1);
    // Compensate for curl: aim off-line opposite the bend.
    const curlOffset = 0.55 * def.curl;
    const angle = Math.atan2(aimX + curlDir * curlOffset, plan.targetY);
    let power;
    if (plan.kind === 'takeout' || plan.kind === 'peel') power = 0.88 + this.rand() * 0.1;
    else if (plan.kind === 'guard') power = 0.52 + this.rand() * 0.05;
    else {
      // Draw weight, adjusted for the slickness of the chosen lane:
      // a polished lane needs less weight — the thief knows it, the keeper overthrows.
      const slick = this.laneSlick(plan.targetX);
      power = 0.63 - Math.max(0, slick) * 0.1 + (this.rand() - 0.5) * err;
      if (opp.style === 'keeper') power += Math.max(0, slick) * 0.05;
    }
    // Fast ice needs less weight, slow ice more — skips read their rink.
    power *= Math.pow(1 / this.rink.speed, plan.kind === 'draw' || plan.kind === 'guard' ? 0.7 : 0.35);
    power = Math.max(0.3, Math.min(1, power));
    const stone = this.throwStone(1, angle, power, curlDir);
    stone.aiKind = plan.kind;
    // The opponent sweeps by style, visibly: highway sends two sweepers the
    // whole way (builds the road), thief sweeps low only while riding polish,
    // keeper leaves the brush planted until the stone nears the house.
    stone.aiSweep = opp.style;
    this.aiPlan = null;
  }

  // ---- forecast (for the player's fork panel) ------------------------------

  /** Simulate a throw on a copy of the wear map; returns where it stops. */
  forecast(angle, power, curlDir) {
    const def = this.currentStone();
    const speed = 2.9 + power * 4.05;
    const s = {
      def, team: this.turn, x: 0, y: 0.6,
      vx: Math.sin(angle) * speed, vy: Math.cos(angle) * speed,
      spin: curlDir * def.curl, live: true, moving: true, rodeRoad: 0, sweptBy: 0, hit: [],
    };
    const path = [];
    const brushWas = this.brush.active;
    this.brush.active = false;
    this.forecasting = true;
    for (let i = 0; i < 60 * 30 && s.moving && s.live; i += 1) {
      this.stepStone(s, STEP_FORECAST);
      if (i % 6 === 0) path.push({ x: s.x, y: s.y });
      // crude collision stop: forecast ends at first contact
      for (const o of this.stones) {
        if (o.live && Math.hypot(o.x - s.x, o.y - s.y) < SHEET.stoneR * 2) {
          s.moving = false; s.hitName = o.def.name; s.hitTeam = o.team;
          break;
        }
      }
    }
    this.brush.active = brushWas;
    this.forecasting = false;
    path.push({ x: s.x, y: s.y });
    return { x: s.x, y: s.y, path, rodeRoad: s.rodeRoad, hitName: s.hitName, hitTeam: s.hitTeam };
  }

  // ---- main step -----------------------------------------------------------

  step(dt, input = {}) {
    dt *= 1.45; // match pace: a draw takes ~9 s of wall time
    this.time += dt;
    this.phaseTime += dt;
    if (this.banner && this.time > this.banner.until) this.banner = null;
    for (const p of this.trail) p.age += dt;
    this.trail = this.trail.filter((p) => p.age < 1.4);

    if (this.phase === PHASE_AI && this.phaseTime > (this.aiPlan ? this.aiPlan.delay : 1)) {
      this.aiThrow();
    }
    if (this.phase === PHASE_END && this.phaseTime > 3.4) this.nextEnd();

    // Brush: player sweeps with input.sweep while own stone slides;
    // the opponent sweeps its own stone by style.
    this.brush.active = false;
    if (this.phase === PHASE_SLIDE && this.moving) {
      const s = this.moving;
      if (s.team === 0 && input.sweep) {
        this.brush = {
          x: s.x + (input.sweepX || 0), y: s.y + 0.85, active: true, team: 0,
          style: 'player', count: 2,
        };
      } else if (s.team === 1 && s.aiSweep) {
        const style = s.aiSweep;
        const wants = style === 'highway'
          || (style === 'thief' && (this.slickAt(s.x, s.y) > 0.22 || s.y > 27))
          || (style === 'keeper' && s.y > 29.5);
        if (wants) {
          this.brush = {
            x: s.x, y: s.y + 0.85, active: true, team: 1, style,
            count: style === 'highway' ? 2 : 1,
          };
        }
      }
      if (this.brush.active) {
        this.trail.push({ x: this.brush.x, y: this.brush.y, age: 0, team: this.brush.team });
        if (this.trail.length > 240) this.trail.shift();
      }
    }

    let moving = false;
    for (const s of this.stones) {
      if (!s.live) continue;
      if (Math.hypot(s.vx, s.vy) > PHYSICS.stopSpeed) { this.stepStone(s, dt); moving = true; }
    }
    this.collide();
    if (this.phase === PHASE_SLIDE && !moving && !this.anyMoving()) this.settle();
  }
}

const STEP_FORECAST = 1 / 60;
