// Renderer: a steep broadcast oblique — camera low behind the hack, telephoto,
// so the stone in hand is giant, the house is big and readable, and the wear map
// (glossy swept roads on matte rough ice) reads at judge size.

import { FONT, FONT_UI, MATCH, PLAYER, RINKS, SHEET, STONES, VIEW } from './config.js';
import { PHASE_AIM, PHASE_END, PHASE_OVER, PHASE_SLIDE } from './world.js';
import { hashString, makeRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';

// Pinhole camera: position, look-at, focal length in pixels.
const CAM = { x: 0, y: -8.5, z: 7.0, tx: 0, ty: 25, tz: 0, focal: 2850 };
const fwd = (() => {
  const dx = CAM.tx - CAM.x; const dy = CAM.ty - CAM.y; const dz = CAM.tz - CAM.z;
  const l = Math.hypot(dx, dy, dz);
  return { x: dx / l, y: dy / l, z: dz / l };
})();
const right = { x: fwd.y, y: -fwd.x, z: 0 }; // fwd is in the y/z plane, so right is +x
const up = {
  x: right.y * fwd.z - right.z * fwd.y,
  y: right.z * fwd.x - right.x * fwd.z,
  z: right.x * fwd.y - right.y * fwd.x,
};

export function project(x, y, z = 0) {
  const dx = x - CAM.x; const dy = y - CAM.y; const dz = z - CAM.z;
  const depth = dx * fwd.x + dy * fwd.y + dz * fwd.z;
  const cx = dx * right.x + dy * right.y + dz * right.z;
  const cy = dx * up.x + dy * up.y + dz * up.z;
  const scale = CAM.focal / Math.max(1, depth);
  return { x: VIEW.width / 2 + cx * scale, y: VIEW.height / 2 - cy * scale, scale, depth };
}

function poly(ctx, points, fill) {
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function ellipseAt(ctx, x, y, r, fill, squash = 0.42) {
  const p = project(x, y);
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, r * p.scale, r * p.scale * squash, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  return p;
}

function text(ctx, str, x, y, size, colour, align = 'center', font = FONT_UI, weight = 700) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}

function panel(ctx, x, y, w, h, fill = 'rgba(16,22,30,0.88)', stroke = 'rgba(255,255,255,0.16)') {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

// ---- environment -----------------------------------------------------------

function drawSurround(ctx, world) {
  const rink = world.rink;
  ctx.fillStyle = rink.surround;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const rand = makeRandom(hashString(rink.id));
  // Crowd banks left and right: rows of named-colour heads with banners.
  for (const side of [-1, 1]) {
    for (let row = 0; row < 7; row += 1) {
      const y = 6 + row * 5.6;
      for (let i = 0; i < 26; i += 1) {
        const x = side * (3.4 + rand() * 3.4);
        const p = project(x, y + rand() * 2, 0.4 + row * 0.22);
        if (p.x < -20 || p.x > VIEW.width + 20 || p.y < 40) continue;
        const r = Math.max(2.2, 0.11 * p.scale);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fillStyle = rink.crowd[Math.floor(rand() * rink.crowd.length)];
        ctx.fill();
        ctx.beginPath();
        ctx.arc(p.x, p.y - r * 0.9, r * 0.55, 0, Math.PI * 2);
        ctx.fillStyle = '#e8c39a';
        ctx.fill();
      }
    }
    // Banner along each side with the rink name.
    const a = project(side * 3.1, 30, 1.5);
    const b = project(side * 3.1, 12, 1.5);
    ctx.save();
    ctx.translate((a.x + b.x) / 2, (a.y + b.y) / 2);
    ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    ctx.fillStyle = rink.banner;
    ctx.fillRect(-len / 2, -17, len, 34);
    text(ctx, rink.name, 0, 1, 21, '#1c2733', 'center', FONT, 700);
    ctx.restore();
  }
}

function drawIce(ctx, world) {
  const rink = world.rink;
  const hw = SHEET.halfWidth;
  const corners = [
    project(-hw, -1.5), project(hw, -1.5), project(hw, SHEET.length), project(-hw, SHEET.length),
  ];
  const grad = ctx.createLinearGradient(0, corners[2].y, 0, corners[0].y);
  grad.addColorStop(0, rink.ice);
  grad.addColorStop(1, rink.iceDeep);
  poly(ctx, corners, grad);
  // Frost texture: seeded speckles, denser where the rink is frosty.
  const rand = makeRandom(hashString(rink.id) ^ 0x9e37);
  const speckles = Math.floor(900 * rink.frost);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (let i = 0; i < speckles; i += 1) {
    const x = (rand() * 2 - 1) * hw;
    const y = rand() * SHEET.length;
    const p = project(x, y);
    const r = Math.max(0.7, 0.02 * p.scale);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Boards.
  for (const side of [-1, 1]) {
    poly(ctx, [
      project(side * hw, -1.5), project(side * (hw + 0.35), -1.5),
      project(side * (hw + 0.35), SHEET.length), project(side * hw, SHEET.length),
    ], rink.boards);
  }
  // Lines: hog, tee, back, centre.
  const line = (y, colour, widthM = 0.05) => {
    poly(ctx, [
      project(-hw, y - widthM), project(hw, y - widthM),
      project(hw, y + widthM), project(-hw, y + widthM),
    ], colour);
  };
  line(SHEET.hogY, 'rgba(192,57,43,0.75)', 0.07);
  line(SHEET.backY, 'rgba(30,40,55,0.55)');
  line(SHEET.teeY, 'rgba(30,40,55,0.35)', 0.03);
  poly(ctx, [
    project(-0.03, -1), project(0.03, -1), project(0.03, SHEET.length), project(-0.03, SHEET.length),
  ], 'rgba(30,40,55,0.18)');
  // House rings.
  ellipseAt(ctx, 0, SHEET.teeY, SHEET.houseR, '#1f5fa8');
  ellipseAt(ctx, 0, SHEET.teeY, SHEET.houseR * 0.67, '#f4f7fa');
  ellipseAt(ctx, 0, SHEET.teeY, SHEET.houseR * 0.34, '#c0392b');
  ellipseAt(ctx, 0, SHEET.teeY, 0.16, '#f4f7fa');
  // Hack.
  poly(ctx, [project(-0.35, 0.35), project(0.35, 0.35), project(0.35, 0.75), project(-0.35, 0.75)], '#33404f');
}

function drawWear(ctx, world) {
  // Glossy streaks where the brush has been; matte grey where ice roughened.
  const cell = 0.25;
  const cols = Math.ceil((SHEET.halfWidth * 2) / cell);
  const rows = Math.ceil(SHEET.length / cell);
  for (let cy = 0; cy < rows; cy += 1) {
    for (let cx = 0; cx < cols; cx += 1) {
      const v = world.wear[cy * cols + cx];
      if (Math.abs(v) < 0.14) continue;
      const x = -SHEET.halfWidth + (cx + 0.5) * cell;
      const y = (cy + 0.5) * cell;
      const p = project(x, y);
      const w = cell * p.scale * 1.15;
      const h = Math.max(1.5, cell * p.scale * 0.42);
      if (v > 0) {
        ctx.fillStyle = `rgba(105,185,235,${Math.min(0.55, v * 0.55)})`;
      } else {
        ctx.fillStyle = `rgba(90,105,120,${Math.min(0.13, -v * 0.32)})`;
      }
      ctx.fillRect(p.x - w / 2, p.y - h / 2, w, h);
    }
  }
  // A bright centre shine down the most polished lane, so roads read as roads.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let y = 2; y < SHEET.teeY + 2; y += 0.5) {
    let bestX = 0; let best = 0;
    for (let x = -2; x <= 2; x += 0.25) {
      const v = world.slickAt(x, y);
      if (v > best) { best = v; bestX = x; }
    }
    if (best < 0.5) continue;
    const p = project(bestX, y);
    ctx.fillStyle = `rgba(160,220,255,${(best - 0.5) * 0.7})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 0.3 * p.scale, 0.13 * p.scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---- stones & brush ---------------------------------------------------------

function drawStone(ctx, s, opts = {}) {
  const p = project(s.x, s.y);
  const r = SHEET.stoneR * p.scale * 1.55;
  // Shadow.
  ctx.beginPath();
  ctx.ellipse(p.x + r * 0.18, p.y + r * 0.34, r * 1.02, r * 0.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20,35,50,0.35)';
  ctx.fill();
  // Granite body.
  const grad = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.55, r * 0.2, p.x, p.y, r * 1.25);
  grad.addColorStop(0, '#9aa5b1');
  grad.addColorStop(0.55, '#6b7684');
  grad.addColorStop(1, '#454e5a');
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, r, r * 0.78, 0, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,28,38,0.6)';
  ctx.lineWidth = Math.max(1, r * 0.05);
  ctx.stroke();
  // Coloured band + handle.
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - r * 0.12, r * 0.72, r * 0.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = s.def.band;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - r * 0.22, r * 0.34, r * 0.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#2c3542';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - r * 0.3, r * 0.2, r * 0.1, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#e8edf2';
  ctx.fill();
  if (opts.label !== false && r > 13) {
    const size = Math.max(13, Math.min(21, r * 0.62));
    const ly = p.y - r - size * 0.75;
    ctx.font = `800 ${size}px ${FONT_UI}`;
    const w = ctx.measureText(s.def.name).width + 14;
    panel(ctx, p.x - w / 2, ly - size * 0.72, w, size * 1.45,
      s.team === 0 ? 'rgba(140,35,25,0.92)' : 'rgba(22,62,110,0.92)', 'rgba(255,255,255,0.35)');
    text(ctx, s.def.name, p.x, ly + 1, size, '#ffffff');
  }
  return p;
}

function drawBrush(ctx, world) {
  for (const p of world.trail) {
    const q = project(p.x, p.y);
    const a = Math.max(0, 0.32 - p.age * 0.24);
    ctx.beginPath();
    ctx.ellipse(q.x, q.y, Math.min(46, 0.3 * q.scale), Math.min(18, 0.12 * q.scale), 0, 0, Math.PI * 2);
    ctx.fillStyle = p.team === 0 ? `rgba(255,210,160,${a})` : `rgba(170,210,255,${a})`;
    ctx.fill();
  }
  if (!world.brush.active) return;
  const b = world.brush;
  const p = project(b.x + 0.42, b.y);
  const s = p.scale;
  // Sweeper figure: legs, body, head, brush angled to the ice.
  const wob = Math.sin(world.time * 26) * 0.06 * s;
  ctx.strokeStyle = '#2c3542';
  ctx.lineWidth = Math.max(2, 0.05 * s);
  ctx.beginPath();
  ctx.moveTo(p.x - 0.14 * s, p.y);
  ctx.lineTo(p.x - 0.05 * s, p.y - 0.42 * s);
  ctx.moveTo(p.x + 0.16 * s, p.y);
  ctx.lineTo(p.x + 0.05 * s, p.y - 0.42 * s);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - 0.62 * s, 0.17 * s, 0.26 * s, 0.25, 0, Math.PI * 2);
  ctx.fillStyle = b.team === 0 ? '#c0392b' : '#1f5fa8';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(p.x + 0.1 * s, p.y - 0.95 * s, 0.11 * s, 0, Math.PI * 2);
  ctx.fillStyle = '#e8c39a';
  ctx.fill();
  ctx.strokeStyle = '#7a4a2b';
  ctx.lineWidth = Math.max(2, 0.035 * s);
  ctx.beginPath();
  ctx.moveTo(p.x + 0.08 * s, p.y - 0.7 * s);
  ctx.lineTo(p.x + wob, p.y - 0.04 * s);
  ctx.stroke();
  ctx.fillStyle = '#e8b04b';
  ctx.fillRect(p.x + wob - 0.26 * s, p.y - 0.07 * s, 0.52 * s, Math.max(3, 0.07 * s));
}

// ---- HUD --------------------------------------------------------------------

function drawTopBar(ctx, world) {
  const opp = world.opponent;
  panel(ctx, 24, 18, VIEW.width - 48, 74);
  text(ctx, 'YOU', 120, 44, 26, '#ff8a7a');
  text(ctx, String(world.score[0]), 120, 74, 30, '#ffffff');
  text(ctx, opp.team, VIEW.width - 120, 44, 26, '#8fc3f2');
  text(ctx, String(world.score[1]), VIEW.width - 120, 74, 30, '#ffffff');
  text(ctx, `END ${Math.min(world.end, MATCH.ends)} OF ${MATCH.ends}`, VIEW.width / 2, 42, 27, '#ffffff');
  const hammerTeam = world.hammer === 0 ? 'YOUR HAMMER' : `${opp.team} HAMMER`;
  text(ctx, hammerTeam, VIEW.width / 2, 72, 19, '#f2c94c');
  // Stones remaining as pips.
  for (let team = 0; team < 2; team += 1) {
    const left = MATCH.stonesPerEnd - world.thrown[team];
    const baseX = team === 0 ? 215 : VIEW.width - 215;
    for (let i = 0; i < MATCH.stonesPerEnd; i += 1) {
      ctx.beginPath();
      ctx.arc(baseX + (team === 0 ? i : -i) * 26, 56, 9, 0, Math.PI * 2);
      ctx.fillStyle = i < left ? (team === 0 ? '#c0392b' : '#1f5fa8') : 'rgba(255,255,255,0.18)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
}

function drawBanner(ctx, world) {
  if (!world.banner) return;
  const { title, sub, team } = world.banner;
  ctx.font = `800 34px ${FONT_UI}`;
  const titleW = ctx.measureText(title).width;
  ctx.font = `600 20px ${FONT_UI}`;
  const w = Math.max(titleW, ctx.measureText(sub).width, 420) + 56;
  const x = VIEW.width / 2 - w / 2;
  panel(ctx, x, 108, w, 86, team === 0 ? 'rgba(120,28,18,0.94)' : 'rgba(16,52,96,0.94)',
    'rgba(255,255,255,0.4)');
  text(ctx, title, VIEW.width / 2, 138, 34, '#ffffff');
  text(ctx, sub, VIEW.width / 2, 170, 20, '#ffe9c9', 'center', FONT_UI, 600);
}

function drawAim(ctx, world) {
  if (world.phase !== PHASE_AIM) return;
  const def = world.currentStone();
  const fc = world.forecast(world.aim.angle, world.aim.power, world.aim.curl);
  // Forecast path.
  ctx.save();
  ctx.setLineDash([10, 9]);
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  fc.path.forEach((pt, i) => {
    const p = project(pt.x, pt.y);
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();
  ctx.restore();
  const end = project(fc.x, fc.y);
  ctx.beginPath();
  ctx.arc(end.x, end.y, 15, 0, Math.PI * 2);
  ctx.strokeStyle = '#f2c94c';
  ctx.lineWidth = 4;
  ctx.stroke();
  // Stone in hand, giant at the hack.
  drawStone(ctx, { def, team: 0, x: 0.55, y: 3.4 });
  // Fork panel: the priced choice.
  const lane = world.laneSlick(fc.x);
  const dist = Math.hypot(fc.x, fc.y - SHEET.teeY);
  let verdict;
  if (fc.hitName) verdict = `hits ${fc.hitName} — takeout weight opens the house`;
  else if (dist <= SHEET.houseR) verdict = `stops ${dist.toFixed(1)} m from the button`;
  else if (fc.y < SHEET.hogY) verdict = 'short of the hog line — removed';
  else verdict = 'guards the house';
  const roadNote = lane > 0.45
    ? 'this lane is polished: it will run long and barely bend'
    : lane < -0.12 ? 'rough ice: it will grab and curl hard' : 'fresh ice on this lane';
  panel(ctx, 24, VIEW.height - 196, 600, 172);
  text(ctx, `${def.name} TO THROW`, 48, VIEW.height - 164, 27, '#ffffff', 'left');
  text(ctx, `${def.kg.toFixed(1)} kg · ${def.note}`, 48, VIEW.height - 134, 19, '#c8d4e2', 'left', FONT_UI, 600);
  text(ctx, `forecast: ${verdict}`, 48, VIEW.height - 102, 20, '#f2c94c', 'left', FONT_UI, 700);
  text(ctx, roadNote, 48, VIEW.height - 74, 19, '#c8d4e2', 'left', FONT_UI, 600);
  text(ctx, 'mouse aims · hold + release = weight · A/D curl · SPACE sweeps', 48, VIEW.height - 44, 17, '#8fa3ba', 'left', FONT_UI, 600);
  // Weight meter.
  const mx = VIEW.width - 84; const my = 150; const mh = 420;
  panel(ctx, mx - 30, my - 44, 92, mh + 92);
  text(ctx, 'WEIGHT', mx + 16, my - 22, 17, '#c8d4e2');
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(mx, my, 32, mh);
  const fillH = mh * world.aim.power;
  const grad = ctx.createLinearGradient(0, my + mh, 0, my);
  grad.addColorStop(0, '#57b26a');
  grad.addColorStop(0.65, '#f2c94c');
  grad.addColorStop(1, '#e5534b');
  ctx.fillStyle = grad;
  ctx.fillRect(mx, my + mh - fillH, 32, fillH);
  text(ctx, world.aim.curl > 0 ? 'CURL ⟲' : 'CURL ⟳', mx + 16, my + mh + 26, 18, '#ffffff');
}

function drawFooter(ctx, world) {
  const rink = world.rink;
  panel(ctx, 24, VIEW.height - 52, VIEW.width - 48, 38, 'rgba(16,22,30,0.82)');
  text(ctx,
    `${rink.name} · ${rink.place}   —   8 rinks · 12 named stones · 6 skips · the ice remembers every sweep`,
    VIEW.width / 2, VIEW.height - 32, 18, '#d7e2ee', 'center', FONT_UI, 600);
}

// ---- screens ------------------------------------------------------------------

function drawTitle(ctx, world) {
  drawScene(ctx, world);
  ctx.fillStyle = 'rgba(10,16,24,0.45)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  panel(ctx, VIEW.width / 2 - 430, 150, 860, 430, 'rgba(14,20,28,0.92)', 'rgba(242,201,76,0.55)');
  text(ctx, 'SWEEP THE', VIEW.width / 2, 228, 64, '#ffffff', 'center', FONT, 700);
  text(ctx, 'LONG HOUSE', VIEW.width / 2, 296, 84, '#f2c94c', 'center', FONT, 700);
  text(ctx, 'The ice remembers every sweep.', VIEW.width / 2, 356, 27, '#d7e2ee', 'center', FONT, 400);
  text(ctx, 'A path you polish stays polished — for your next stone,', VIEW.width / 2, 402, 22, '#aebfd2', 'center', FONT_UI, 600);
  text(ctx, 'and for every stone they throw after it.', VIEW.width / 2, 432, 22, '#aebfd2', 'center', FONT_UI, 600);
  text(ctx, `First match: ${world.opponent.name} at ${world.rink.name}`, VIEW.width / 2, 482, 22, '#ffffff', 'center', FONT_UI, 700);
  text(ctx, world.opponent.line, VIEW.width / 2, 514, 20, '#f2c94c', 'center', FONT, 400);
  text(ctx, 'CLICK OR PRESS ENTER TO PLAY', VIEW.width / 2, 560, 24, '#ffffff');
}

function drawOver(ctx, world) {
  drawScene(ctx, world);
  const opp = world.opponent;
  const won = world.score[0] > world.score[1];
  const tied = world.score[0] === world.score[1];
  ctx.fillStyle = 'rgba(10,16,24,0.5)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  panel(ctx, VIEW.width / 2 - 460, 120, 920, 540, 'rgba(14,20,28,0.94)', 'rgba(242,201,76,0.55)');
  text(ctx, tied ? 'HONOURS EVEN' : won ? 'THE HOUSE IS YOURS' : `${opp.team} TAKES THE HOUSE`,
    VIEW.width / 2, 182, 46, won ? '#f2c94c' : '#ffffff', 'center', FONT, 700);
  text(ctx, `${world.score[0]} — ${world.score[1]}`, VIEW.width / 2, 248, 76, '#ffffff', 'center', FONT, 700);
  text(ctx, `YOU vs ${opp.name} · ${world.rink.name}`, VIEW.width / 2, 298, 22, '#aebfd2', 'center', FONT_UI, 600);
  // End-by-end ledger.
  const lx = VIEW.width / 2 - 300;
  world.endScores.forEach((pts, i) => {
    const y = 344 + i * 34;
    text(ctx, `END ${i + 1}`, lx, y, 20, '#8fa3ba', 'left', FONT_UI, 700);
    text(ctx, pts[0] > 0 ? `YOU ${pts[0]}` : pts[1] > 0 ? `${opp.team} ${pts[1]}` : 'blank',
      lx + 240, y, 20, pts[0] > 0 ? '#ff8a7a' : pts[1] > 0 ? '#8fc3f2' : '#8fa3ba', 'left', FONT_UI, 700);
  });
  const rx = VIEW.width / 2 + 60;
  const rows = [
    ['roads you laid', `${Math.round(world.roadsBuilt[0])} m`],
    [`roads ${opp.team} laid`, `${Math.round(world.roadsBuilt[1])} m`],
    ['times they rode yours', String(world.roadsRidden[1])],
    ['times you rode theirs', String(world.roadsRidden[0])],
    ['takeouts', `${world.takeouts[0]} — ${world.takeouts[1]}`],
  ];
  rows.forEach((row, i) => {
    const y = 344 + i * 34;
    text(ctx, row[0], rx, y, 19, '#8fa3ba', 'left', FONT_UI, 600);
    text(ctx, row[1], rx + 300, y, 20, '#ffffff', 'right', FONT_UI, 800);
  });
  text(ctx, 'ENTER — next rink, next skip', VIEW.width / 2, 622, 22, '#f2c94c');
}

function drawScene(ctx, world) {
  drawSurround(ctx, world);
  drawIce(ctx, world);
  drawWear(ctx, world);
  const sorted = [...world.stones].filter((s) => s.live).sort((a, b) => b.y - a.y);
  for (const s of sorted) drawStone(ctx, s);
  drawBrush(ctx, world);
}

export function render(ctx, world, screen) {
  ctx.clearRect(0, 0, VIEW.width, VIEW.height);
  if (screen === SCREEN_TITLE) { drawTitle(ctx, world); return; }
  if (screen === SCREEN_OVER || world.phase === PHASE_OVER) { drawOver(ctx, world); return; }
  drawScene(ctx, world);
  drawAim(ctx, world);
  drawTopBar(ctx, world);
  drawBanner(ctx, world);
  if (world.phase !== PHASE_AIM) drawFooter(ctx, world);
  if (world.phase === PHASE_END) {
    text(ctx, 'the ice keeps what you swept', VIEW.width / 2, VIEW.height - 92, 22, '#ffffff', 'center', FONT, 400);
  }
  if (world.phase === PHASE_SLIDE && world.moving && world.moving.team === 0) {
    panel(ctx, VIEW.width / 2 - 250, VIEW.height - 118, 500, 52);
    text(ctx, 'HOLD SPACE TO SWEEP — IT STAYS SWEPT', VIEW.width / 2, VIEW.height - 91, 21, '#f2c94c');
  }
}

export { RINKS, STONES, PLAYER };
