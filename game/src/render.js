// Renderer: a steep broadcast oblique — camera low behind the hack, telephoto,
// so the stone in hand is giant, the house is big and readable, and the wear map
// (glossy swept roads on matte rough ice) reads at judge size. Every rink is a
// drawn place: backdrop, side props, terraced crowd, boards with its name.

import { FONT, FONT_UI, MATCH, OPPONENTS, PACES, PLAYER, RINKS, SHEET, STONES, VIEW } from './config.js';
import { PHASE_AI, PHASE_AIM, PHASE_END, PHASE_OVER, PHASE_SLIDE } from './world.js';
import { CURL_BUTTONS, SWEEP_BUTTON } from './input.js';
import { hashString, makeRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';

// Pinhole camera: position, look-at, focal length in pixels. zoom/ox/oy are
// the push-in: aim and the late slide zoom onto the house so the stone and
// the rings fill the frame; the early slide stays wide enough to read the
// road and the forecast. The camera eases between framings, never cuts.
const CAM = { x: 0, y: -6.5, z: 6.0, tx: 0, ty: 25, tz: 0, focal: 3350, zoom: 1, ox: 0, oy: 0 };
const camCur = { zoom: 1, ox: 0, oy: 0 };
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
  const scale = (CAM.focal / Math.max(1, depth)) * CAM.zoom;
  return {
    x: VIEW.width / 2 + CAM.ox + cx * scale,
    y: VIEW.height / 2 + CAM.oy - cy * scale,
    scale, depth,
  };
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// High-contrast / colourblind-safe mode (C, or the title button): set once
// per frame from world.contrast. Text gains a dark outline, panels go
// near-black with a white edge, stones are told apart by pattern + shape,
// and the two forecast lines use different dash rhythms and end shapes.
let HC = false;

/** Ease the camera toward the framing this phase wants. */
function updateCamera(world, screen) {
  let zoom = 1; let fx = 0; let fy = SHEET.teeY; let tx = VIEW.width / 2; let ty = 330;
  if (screen === SCREEN_PLAY && world.phase === PHASE_AIM) {
    zoom = 1.42; tx = 600; ty = 322; // house big, fork panel owns the bottom
  } else if (screen === SCREEN_PLAY && world.phase === PHASE_AI) {
    zoom = 1.52; tx = 800; ty = 348; // cup panel owns the left, house giant
  } else if (screen === SCREEN_PLAY && world.phase === PHASE_SLIDE && world.moving) {
    const st = world.moving;
    zoom = 1.18 + 0.84 * clamp01((st.y - 16) / 17); // 1.18 wide -> 2.02 on the house
    fx = st.x * 0.6;
    fy = Math.max(26, Math.min(SHEET.teeY, st.y + 9));
    ty = 372;
  } else if (screen === SCREEN_PLAY && world.phase === PHASE_END) {
    zoom = 1.2; ty = 330;
  }
  CAM.zoom = zoom; CAM.ox = 0; CAM.oy = 0;
  const focus = project(fx, fy);
  const want = { zoom, ox: tx - focus.x, oy: ty - focus.y };
  if (world.snapCamera) {
    Object.assign(camCur, want);
    world.snapCamera = false;
  } else {
    camCur.zoom += (want.zoom - camCur.zoom) * 0.07;
    camCur.ox += (want.ox - camCur.ox) * 0.09;
    camCur.oy += (want.oy - camCur.oy) * 0.09;
  }
  CAM.zoom = camCur.zoom; CAM.ox = camCur.ox; CAM.oy = camCur.oy;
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
  if (HC) {
    ctx.strokeStyle = 'rgba(0,0,0,0.92)';
    ctx.lineWidth = Math.max(3, size * 0.18);
    ctx.lineJoin = 'round';
    ctx.strokeText(str, x, y);
  }
  ctx.fillStyle = colour;
  ctx.fillText(str, x, y);
}

function panel(ctx, x, y, w, h, fill = 'rgba(16,22,30,0.88)', stroke = 'rgba(255,255,255,0.16)') {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  // HC: dark panels go near-black; the one light panel (crowd sign)
  // keeps its paper but gains a black edge.
  ctx.fillStyle = HC && !fill.startsWith('#f') ? 'rgba(0,0,0,0.94)' : fill;
  ctx.fill();
  ctx.strokeStyle = HC ? (fill.startsWith('#f') ? '#000000' : 'rgba(255,255,255,0.85)') : stroke;
  ctx.lineWidth = HC ? 3 : 1.5;
  ctx.stroke();
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * f)));
  return `rgb(${r},${g},${b})`;
}

// ---- people -----------------------------------------------------------------

const PLAYER_OUTFIT = { coat: '#c0392b', hat: 'cap', scarf: '#f2c94c', skin: '#e8b48c', hair: '#3a2a1c' };
const SKINS = ['#e8b48c', '#d99e73', '#f0c8a8', '#c98a5e', '#a96f47'];

/** Standing figure, feet at (x, y), height h px. flip = facing direction. */
function drawPerson(ctx, x, y, h, outfit, pose = 'watch', flip = 1, time = 0) {
  const lean = pose === 'sweep' ? flip * h * 0.16 : pose === 'crouch' ? flip * h * 0.1 : 0;
  const hipY = y - h * (pose === 'crouch' ? 0.34 : 0.48);
  const hipX = x + lean * 0.4;
  const shY = y - h * (pose === 'crouch' ? 0.62 : 0.78);
  const shX = x + lean;
  // Legs.
  ctx.strokeStyle = '#232a33';
  ctx.lineWidth = Math.max(3, h * 0.068);
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (pose === 'crouch') {
    ctx.moveTo(hipX, hipY); ctx.lineTo(x - flip * h * 0.2, y - h * 0.16); ctx.lineTo(x - flip * h * 0.24, y);
    ctx.moveTo(hipX, hipY); ctx.lineTo(x + flip * h * 0.16, y - h * 0.2); ctx.lineTo(x + flip * h * 0.1, y);
  } else if (pose === 'sweep') {
    ctx.moveTo(hipX, hipY); ctx.lineTo(x - flip * h * 0.17, y);
    ctx.moveTo(hipX, hipY); ctx.lineTo(x + flip * h * 0.13, y - h * 0.01);
  } else {
    ctx.moveTo(hipX, hipY); ctx.lineTo(x - h * 0.09, y);
    ctx.moveTo(hipX, hipY); ctx.lineTo(x + h * 0.1, y);
  }
  ctx.stroke();
  // Torso (coat), slightly tapered.
  ctx.beginPath();
  ctx.moveTo(hipX - h * 0.115, hipY + h * 0.04);
  ctx.lineTo(shX - h * 0.125, shY);
  ctx.lineTo(shX + h * 0.125, shY);
  ctx.lineTo(hipX + h * 0.115, hipY + h * 0.04);
  ctx.closePath();
  ctx.fillStyle = outfit.coat;
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(Math.min(hipX, shX) - h * 0.02, shY, h * 0.035, hipY - shY);
  // Scarf.
  ctx.fillStyle = outfit.scarf;
  ctx.fillRect(shX - h * 0.11, shY - h * 0.015, h * 0.22, h * 0.055);
  ctx.fillRect(shX + flip * h * 0.05, shY + h * 0.03, h * 0.06, h * 0.17);
  // Head + hat.
  const headR = h * 0.082;
  const headX = shX + lean * 0.25;
  const headY = shY - h * 0.115;
  ctx.beginPath();
  ctx.arc(headX, headY, headR, 0, Math.PI * 2);
  ctx.fillStyle = outfit.skin;
  ctx.fill();
  ctx.fillStyle = outfit.hair;
  if (outfit.hat === 'hood') {
    ctx.beginPath();
    ctx.arc(headX, headY - headR * 0.15, headR * 1.22, Math.PI * 0.95, Math.PI * 2.05);
    ctx.lineTo(headX + headR * 1.1, headY + headR * 0.7);
    ctx.lineTo(headX - headR * 1.1, headY + headR * 0.7);
    ctx.closePath();
    ctx.fillStyle = shade(outfit.coat.startsWith('#') ? outfit.coat : '#333333', 0.75);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(headX, headY, headR * 0.82, 0, Math.PI * 2);
    ctx.fillStyle = outfit.skin;
    ctx.fill();
  } else if (outfit.hat === 'flat') {
    ctx.beginPath();
    ctx.ellipse(headX, headY - headR * 0.72, headR * 1.05, headR * 0.42, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(headX + (flip > 0 ? 0 : -headR * 1.5), headY - headR * 0.78, headR * 1.5, headR * 0.22);
  } else if (outfit.hat === 'beanie') {
    ctx.beginPath();
    ctx.arc(headX, headY - headR * 0.25, headR * 1.02, Math.PI, Math.PI * 2);
    ctx.fillStyle = outfit.scarf;
    ctx.fill();
    ctx.fillRect(headX - headR * 1.02, headY - headR * 0.42, headR * 2.04, headR * 0.34);
  } else { // cap
    ctx.beginPath();
    ctx.arc(headX, headY - headR * 0.3, headR * 1.0, Math.PI, Math.PI * 2);
    ctx.fillStyle = outfit.coat;
    ctx.fill();
    ctx.fillRect(headX + (flip > 0 ? headR * 0.35 : -headR * 1.45), headY - headR * 0.48, headR * 1.1, headR * 0.24);
  }
  // Arms + brush by pose.
  ctx.strokeStyle = outfit.coat;
  ctx.lineWidth = Math.max(2.5, h * 0.05);
  const wob = pose === 'sweep' ? Math.sin(time * 24) * h * 0.035 : 0;
  ctx.beginPath();
  if (pose === 'sweep') {
    const handX = x + flip * (h * 0.3 + wob);
    const handY = y - h * 0.42;
    ctx.moveTo(shX, shY + h * 0.05); ctx.lineTo(handX, handY);
    ctx.moveTo(shX, shY + h * 0.09); ctx.lineTo(handX - flip * h * 0.07, handY + h * 0.13);
    ctx.stroke();
    // Brush shaft to the ice, head across the sweep direction.
    ctx.strokeStyle = '#7a4a2b';
    ctx.lineWidth = Math.max(2, h * 0.028);
    ctx.beginPath();
    ctx.moveTo(handX, handY);
    ctx.lineTo(x + flip * (h * 0.46 + wob), y - h * 0.015);
    ctx.stroke();
    ctx.fillStyle = '#e8b04b';
    const bx = x + flip * (h * 0.46 + wob);
    ctx.fillRect(bx - h * 0.16, y - h * 0.045, h * 0.32, Math.max(3, h * 0.04));
  } else if (pose === 'call') {
    ctx.moveTo(shX, shY + h * 0.05); ctx.lineTo(shX + flip * h * 0.34, shY - h * 0.16);
    ctx.moveTo(shX, shY + h * 0.09); ctx.lineTo(shX - flip * h * 0.16, hipY + h * 0.02);
    ctx.stroke();
    // Broom planted beside them.
    ctx.strokeStyle = '#7a4a2b';
    ctx.lineWidth = Math.max(2, h * 0.026);
    ctx.beginPath();
    ctx.moveTo(x - flip * h * 0.2, y - h * 0.72);
    ctx.lineTo(x - flip * h * 0.2, y - h * 0.02);
    ctx.stroke();
    ctx.fillStyle = '#e8b04b';
    ctx.fillRect(x - flip * h * 0.2 - h * 0.13, y - h * 0.045, h * 0.26, Math.max(3, h * 0.04));
  } else if (pose === 'crouch') {
    ctx.moveTo(shX, shY + h * 0.05); ctx.lineTo(x + flip * h * 0.36, y - h * 0.3);
    ctx.moveTo(shX, shY + h * 0.09); ctx.lineTo(x - flip * h * 0.2, y - h * 0.18);
    ctx.stroke();
  } else { // watch
    ctx.moveTo(shX, shY + h * 0.05); ctx.lineTo(shX + flip * h * 0.17, hipY);
    ctx.moveTo(shX, shY + h * 0.09); ctx.lineTo(shX - flip * h * 0.15, hipY + h * 0.03);
    ctx.stroke();
    ctx.strokeStyle = '#7a4a2b';
    ctx.lineWidth = Math.max(2, h * 0.026);
    ctx.beginPath();
    ctx.moveTo(x + flip * h * 0.2, y - h * 0.7);
    ctx.lineTo(x + flip * h * 0.2, y - h * 0.02);
    ctx.stroke();
    ctx.fillStyle = '#e8b04b';
    ctx.fillRect(x + flip * h * 0.2 - h * 0.13, y - h * 0.045, h * 0.26, Math.max(3, h * 0.04));
  }
  ctx.lineCap = 'butt';
}

// ---- environment primitives ---------------------------------------------------

function box3(ctx, x, y, w, d, h, colours) {
  // Axis-aligned box centred at (x, y) on the ground, height h metres.
  const x0 = x - w / 2; const x1 = x + w / 2;
  const y0 = y - d / 2; const y1 = y + d / 2;
  poly(ctx, [project(x0, y0, h), project(x1, y0, h), project(x1, y0), project(x0, y0)], colours[0]); // front
  const side = x >= 0 ? x0 : x1;
  poly(ctx, [project(side, y0, h), project(side, y1, h), project(side, y1), project(side, y0)], colours[1] || shade(colours[0], 0.8));
  poly(ctx, [project(x0, y0, h), project(x0, y1, h), project(x1, y1, h), project(x1, y0, h)], colours[2] || shade(colours[0], 1.15));
}

function cyl3(ctx, x, y, r, h, colour, capColour) {
  const p = project(x, y);
  const top = project(x, y, h);
  const w = r * p.scale;
  ctx.fillStyle = colour;
  ctx.fillRect(p.x - w, top.y, w * 2, p.y - top.y);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(p.x + w * 0.35, top.y, w * 0.65, p.y - top.y);
  ctx.beginPath();
  ctx.ellipse(top.x, top.y, w, w * 0.34, 0, 0, Math.PI * 2);
  ctx.fillStyle = capColour || shade(colour, 1.2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, w, w * 0.34, 0, 0, Math.PI);
  ctx.fillStyle = shade(colour, 0.85);
  ctx.fill();
}

function tree(ctx, x, y, h, colour) {
  const p = project(x, y);
  const s = p.scale;
  ctx.fillStyle = '#4a3524';
  ctx.fillRect(p.x - 0.06 * s, p.y - h * 0.22 * s, 0.12 * s, h * 0.22 * s);
  for (let i = 0; i < 3; i += 1) {
    const w = (1 - i * 0.26) * h * 0.34 * s;
    const baseY = p.y - h * (0.18 + i * 0.26) * s;
    ctx.beginPath();
    ctx.moveTo(p.x - w, baseY);
    ctx.lineTo(p.x + w, baseY);
    ctx.lineTo(p.x, baseY - h * 0.42 * s);
    ctx.closePath();
    ctx.fillStyle = i === 2 ? shade(colour, 1.25) : colour;
    ctx.fill();
    ctx.beginPath(); // snow cap
    ctx.moveTo(p.x - w * 0.4, baseY - h * 0.26 * s);
    ctx.lineTo(p.x + w * 0.4, baseY - h * 0.26 * s);
    ctx.lineTo(p.x, baseY - h * 0.42 * s);
    ctx.closePath();
    ctx.fillStyle = 'rgba(240,247,252,0.9)';
    ctx.fill();
  }
}

function lampPost(ctx, x, y, h, glow) {
  const p = project(x, y);
  const top = project(x, y, h);
  ctx.strokeStyle = '#20262f';
  ctx.lineWidth = Math.max(2, 0.045 * p.scale);
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(top.x, top.y);
  ctx.stroke();
  const r = 0.16 * p.scale;
  const grad = ctx.createRadialGradient(top.x, top.y, 1, top.x, top.y, r * 3.2);
  grad.addColorStop(0, glow);
  grad.addColorStop(1, 'rgba(255,210,130,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(top.x, top.y, r * 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(top.x, top.y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#ffe6b0';
  ctx.fill();
}

function crateStack(ctx, x, y, rand, tones, maxN = 4) {
  const n = Math.min(maxN, 2 + Math.floor(rand() * 3));
  for (let i = 0; i < n; i += 1) {
    const w = 1.15 - i * 0.14;
    const c = tones[Math.floor(rand() * tones.length)];
    // Draw as stacked boxes by lifting the ground point.
    const lift = i * 0.78;
    const x0 = x - w / 2; const x1 = x + w / 2;
    poly(ctx, [project(x0, y, lift + 0.78), project(x1, y, lift + 0.78), project(x1, y, lift), project(x0, y, lift)], c);
    poly(ctx, [project(x0, y, lift + 0.78), project(x0, y + 0.9, lift + 0.78), project(x1, y + 0.9, lift + 0.78), project(x1, y, lift + 0.78)], shade(c, 1.18));
    const a = project(x0, y, lift); const b = project(x1, y, lift + 0.78);
    ctx.strokeStyle = 'rgba(40,26,14,0.45)';
    ctx.lineWidth = Math.max(1, 0.03 * a.scale);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    ctx.moveTo(b.x, a.y); ctx.lineTo(a.x, b.y);
    ctx.stroke();
  }
}

function stall(ctx, x, y, rand, awningA, awningB, word, k = 1) {
  box3(ctx, x, y, 2.6 * k, 1.6 * k, 1.25 * k, ['#6e4a30', '#593b26', '#7d5738']);
  const p = project(x, y);
  const s = p.scale;
  // Goods on the counter.
  for (let i = 0; i < 7; i += 1) {
    ctx.beginPath();
    ctx.arc(p.x + (rand() - 0.5) * 2.1 * k * s, p.y - 1.32 * k * s, 0.13 * k * s, 0, Math.PI * 2);
    ctx.fillStyle = ['#e5638c', '#f2c94c', '#6fc3df', '#e07a5f'][Math.floor(rand() * 4)];
    ctx.fill();
  }
  // Striped awning on poles.
  const topY = p.y - 2.75 * k * s;
  ctx.strokeStyle = '#3a2c20';
  ctx.lineWidth = Math.max(2, 0.04 * s);
  ctx.beginPath();
  ctx.moveTo(p.x - 1.35 * k * s, p.y); ctx.lineTo(p.x - 1.35 * k * s, topY);
  ctx.moveTo(p.x + 1.35 * k * s, p.y); ctx.lineTo(p.x + 1.35 * k * s, topY);
  ctx.stroke();
  for (let i = 0; i < 6; i += 1) {
    ctx.fillStyle = i % 2 ? awningA : awningB;
    const ax = p.x - 1.55 * k * s + i * 0.52 * k * s;
    ctx.beginPath();
    ctx.moveTo(ax, topY + 0.34 * k * s);
    ctx.lineTo(ax + 0.52 * k * s, topY + 0.34 * k * s);
    ctx.lineTo(ax + 0.38 * k * s, topY - 0.3 * k * s);
    ctx.lineTo(ax + 0.14 * k * s, topY - 0.3 * k * s);
    ctx.closePath();
    ctx.fill();
  }
  if (word) {
    panel(ctx, p.x - 0.95 * k * s, topY + 0.42 * k * s, 1.9 * k * s, 0.52 * k * s, 'rgba(24,18,30,0.92)', 'rgba(255,255,255,0.3)');
    text(ctx, word, p.x, topY + 0.69 * k * s, Math.max(13, 0.34 * k * s), '#ffe6b0');
  }
}

function boat(ctx, x, y, flip, hull, sail, k = 1) {
  const p = project(x, y);
  const s = p.scale * k;
  ctx.beginPath(); // hull
  ctx.moveTo(p.x - 1.7 * s, p.y - 0.75 * s);
  ctx.lineTo(p.x + 1.7 * s, p.y - 0.75 * s);
  ctx.lineTo(p.x + 1.15 * s, p.y - 0.05 * s);
  ctx.lineTo(p.x - 1.15 * s, p.y - 0.05 * s);
  ctx.closePath();
  ctx.fillStyle = hull;
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(p.x - 1.7 * s, p.y - 0.88 * s, 3.4 * s, 0.14 * s);
  ctx.strokeStyle = '#3a2c20';
  ctx.lineWidth = Math.max(2, 0.05 * s);
  ctx.beginPath();
  ctx.moveTo(p.x, p.y - 0.8 * s);
  ctx.lineTo(p.x, p.y - 4.4 * s);
  ctx.stroke();
  ctx.beginPath(); // sail
  ctx.moveTo(p.x + flip * 0.12 * s, p.y - 4.3 * s);
  ctx.lineTo(p.x + flip * 1.45 * s, p.y - 1.0 * s);
  ctx.lineTo(p.x + flip * 0.12 * s, p.y - 1.0 * s);
  ctx.closePath();
  ctx.fillStyle = sail;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(p.x - flip * 0.12 * s, p.y - 3.9 * s);
  ctx.lineTo(p.x - flip * 1.05 * s, p.y - 1.0 * s);
  ctx.lineTo(p.x - flip * 0.12 * s, p.y - 1.0 * s);
  ctx.closePath();
  ctx.fillStyle = shade(sail, 0.88);
  ctx.fill();
}

function shield(ctx, x, y, r, colour, z = 2.6) {
  const p = project(x, y, z);
  const rr = r * p.scale;
  ctx.beginPath();
  ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(p.x, p.y, rr * 0.68, 0, Math.PI * 2);
  ctx.fillStyle = '#e8e0cc';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(p.x, p.y, rr * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.strokeStyle = '#2c2118';
  ctx.lineWidth = Math.max(1.5, rr * 0.08);
  ctx.beginPath();
  ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
  ctx.stroke();
}

// ---- backdrop & rink environments ----------------------------------------------

function drawBackdrop(ctx, world) {
  const rink = world.rink;
  const rand = makeRandom(hashString(rink.id) ^ 0x51ab);
  // Sky/surround gradient.
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  grad.addColorStop(0, shade(rink.surround, 0.72));
  grad.addColorStop(0.45, rink.surround);
  grad.addColorStop(1, shade(rink.surround, 0.6));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Stars / dust motes in the dark above the far end.
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 70; i += 1) {
    ctx.fillRect(rand() * VIEW.width, 96 + rand() * 90, 2, 2);
  }
  const base = 212; // horizon behind the house
  const sil = shade(rink.surround, 1.45);
  const sil2 = shade(rink.surround, 1.9);
  ctx.fillStyle = sil;
  if (rink.id === 'frozen-lake' || rink.id === 'granary') {
    // Hills / treeline.
    ctx.beginPath();
    ctx.moveTo(0, base);
    for (let x = 0; x <= VIEW.width; x += 80) ctx.lineTo(x, base - 34 - rand() * 46);
    ctx.lineTo(VIEW.width, base);
    ctx.closePath();
    ctx.fill();
    for (let x = 24; x < VIEW.width; x += 46 + rand() * 40) {
      const h = 44 + rand() * 42;
      ctx.beginPath();
      ctx.moveTo(x - 17, base); ctx.lineTo(x + 17, base); ctx.lineTo(x, base - h);
      ctx.closePath();
      ctx.fillStyle = sil2;
      ctx.fill();
    }
  } else {
    // Built skyline: blocks with roofs and lit windows.
    let x = -10;
    while (x < VIEW.width) {
      const w = 74 + rand() * 110;
      const h = 52 + rand() * 74;
      ctx.fillStyle = rand() < 0.5 ? sil : sil2;
      ctx.fillRect(x, base - h, w, h);
      ctx.beginPath(); // roof
      if (rink.id === 'chapel' || rink.id === 'long-house') {
        ctx.moveTo(x - 6, base - h); ctx.lineTo(x + w / 2, base - h - 38 - rand() * 22); ctx.lineTo(x + w + 6, base - h);
      } else if (rink.id === 'foundry' && rand() < 0.6) {
        ctx.rect(x + w * 0.3, base - h - 52, 15, 52); // chimney
        ctx.moveTo(x, base - h); ctx.lineTo(x + w, base - h); ctx.lineTo(x + w, base - h + 4); ctx.lineTo(x, base - h + 4);
      } else {
        ctx.moveTo(x - 4, base - h); ctx.lineTo(x + w + 4, base - h); ctx.lineTo(x + w - 8, base - h - 14); ctx.lineTo(x + 8, base - h - 14);
      }
      ctx.closePath();
      ctx.fill();
      // Clubhouse windows: framed, mullioned, some curtained, some
      // dark — a building people are inside, not a pattern. Chapel
      // gets tall arched stained glass instead.
      for (let wy = base - h + 12; wy < base - 18; wy += 27) {
        for (let wx = x + 11; wx < x + w - 16; wx += 29) {
          const roll = rand();
          if (roll < 0.3) continue;
          if (rink.id === 'chapel') {
            ctx.fillStyle = ['#e5638c', '#6fc3df', '#f2c94c', '#9a8c98'][Math.floor(rand() * 4)];
            ctx.beginPath();
            ctx.moveTo(wx, wy + 20); ctx.lineTo(wx, wy + 6);
            ctx.quadraticCurveTo(wx + 7, wy - 5, wx + 14, wy + 6);
            ctx.lineTo(wx + 14, wy + 20);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = 'rgba(30,24,20,0.8)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(wx + 7, wy - 2); ctx.lineTo(wx + 7, wy + 20);
            ctx.moveTo(wx, wy + 11); ctx.lineTo(wx + 14, wy + 11);
            ctx.stroke();
          } else {
            ctx.fillStyle = roll < 0.42 ? 'rgba(24,34,46,0.95)' : 'rgba(255,214,140,0.95)';
            ctx.fillRect(wx, wy, 15, 19);
            ctx.strokeStyle = 'rgba(18,24,32,0.9)';
            ctx.lineWidth = 2;
            ctx.strokeRect(wx, wy, 15, 19);
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(wx + 7.5, wy); ctx.lineTo(wx + 7.5, wy + 19);
            ctx.moveTo(wx, wy + 9.5); ctx.lineTo(wx + 15, wy + 9.5);
            ctx.stroke();
            if (roll >= 0.42 && rand() < 0.4) { // curtain, half drawn
              ctx.fillStyle = 'rgba(140,60,50,0.85)';
              ctx.fillRect(wx + 1, wy + 1, 6, 17);
            }
          }
        }
      }
      x += w + 6 + rand() * 26;
    }
  }
  if (rink.id === 'harbour') {
    // Lighthouse, far right, with a beam.
    ctx.fillStyle = '#e8e3d3';
    ctx.beginPath();
    ctx.moveTo(1132, base); ctx.lineTo(1144, base - 128); ctx.lineTo(1164, base - 128); ctx.lineTo(1176, base);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#c0392b';
    ctx.fillRect(1139, base - 96, 30, 20);
    ctx.fillRect(1145, base - 52, 19, 18);
    ctx.fillStyle = '#2c3542';
    ctx.fillRect(1140, base - 146, 28, 20);
    ctx.beginPath();
    ctx.arc(1154, base - 136, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe6b0';
    ctx.fill();
    const beam = ctx.createLinearGradient(1154, base - 136, 760, base - 60);
    beam.addColorStop(0, 'rgba(255,230,176,0.4)');
    beam.addColorStop(1, 'rgba(255,230,176,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(1154, base - 142); ctx.lineTo(740, base - 96); ctx.lineTo(740, base - 18); ctx.lineTo(1154, base - 130);
    ctx.closePath();
    ctx.fill();
    // Gulls.
    ctx.strokeStyle = 'rgba(240,247,252,0.85)';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 7; i += 1) {
      const gx = 120 + rand() * 900; const gy = 112 + rand() * 52; const gw = 9 + rand() * 8;
      ctx.beginPath();
      ctx.moveTo(gx - gw, gy);
      ctx.quadraticCurveTo(gx - gw / 2, gy - gw * 0.55, gx, gy);
      ctx.quadraticCurveTo(gx + gw / 2, gy - gw * 0.55, gx + gw, gy);
      ctx.stroke();
    }
  }
  if (rink.id === 'foundry') {
    // Chimney smoke.
    ctx.fillStyle = 'rgba(200,205,215,0.28)';
    for (let i = 0; i < 16; i += 1) {
      ctx.beginPath();
      ctx.arc(180 + rand() * 920, 104 + rand() * 44, 12 + rand() * 22, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const isFinal = world.rinkIndex >= RINKS.length - 1;
  if (isFinal) {
    // Final lighting: two spotlights rake the house, gold wash above.
    for (const sx of [120, VIEW.width - 120]) {
      const beam = ctx.createLinearGradient(sx, 96, VIEW.width / 2, 330);
      beam.addColorStop(0, 'rgba(255,230,160,0.34)');
      beam.addColorStop(1, 'rgba(255,230,160,0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(sx - 16, 96); ctx.lineTo(sx + 16, 96);
      ctx.lineTo(VIEW.width / 2 + 190, 340); ctx.lineTo(VIEW.width / 2 - 190, 340);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath(); ctx.arc(sx, 96, 10, 0, Math.PI * 2);
      ctx.fillStyle = '#ffe6b0'; ctx.fill();
    }
  }
  // Clubhouse sign over the far end — the place, named big. It yields
  // to a top banner (aim/AI): half a sign peeking out from behind a
  // banner reads as a rendering bug, not as a place.
  const topBanner = world._screen === SCREEN_TITLE || world._screen === SCREEN_OVER
    || (world.banner && (world.phase === PHASE_AIM || world.phase === PHASE_AI));
  if (topBanner) return;
  const signName = isFinal ? 'THE LONG HOUSE · THE FINAL' : rink.name;
  ctx.font = `700 30px ${FONT}`;
  const signW = ctx.measureText(signName).width + 64;
  panel(ctx, VIEW.width / 2 - signW / 2, 98, signW, 46,
    isFinal ? '#4a3410' : shade(rink.boards, 0.9), isFinal ? '#f2c94c' : rink.banner);
  text(ctx, signName, VIEW.width / 2, 122, 30, '#fff7e6', 'center', FONT, 700);
  // Bunting / string lights under the sign, out to both sides.
  const bulbColours = rink.id === 'night-market' || rink.id === 'long-house'
    ? ['#f2c94c', '#e5638c', '#6fc3df', '#f4ead5'] : [rink.banner, '#f4ead5', rink.banner, '#d9d3c3'];
  for (const side of [-1, 1]) {
    const x0 = VIEW.width / 2 + side * signW / 2;
    const x1 = VIEW.width / 2 + side * 620;
    ctx.strokeStyle = 'rgba(240,240,240,0.4)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x0, 106);
    ctx.quadraticCurveTo((x0 + x1) / 2, 152, x1, 112);
    ctx.stroke();
    for (let i = 1; i < 12; i += 1) {
      const t = i / 12;
      const bx = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * ((x0 + x1) / 2) + t * t * x1;
      const by = (1 - t) * (1 - t) * 106 + 2 * (1 - t) * t * 152 + t * t * 112;
      ctx.beginPath();
      ctx.arc(bx, by + 6, 4.6, 0, Math.PI * 2);
      ctx.fillStyle = bulbColours[i % bulbColours.length];
      ctx.fill();
    }
  }
}

/** Individually placed props per rink, behind the terraces. */
function drawProps(ctx, world) {
  const rink = world.rink;
  const rand = makeRandom(hashString(rink.id) ^ 0x77c3);
  const both = (fn) => { fn(-1); fn(1); };
  // Pennant poles over both terraces, home colours left, the skip's
  // right — every rink flies its own.
  both((side) => {
    for (const y of [29.5, 37]) {
      const base = project(side * 6.35, y);
      const top = project(side * 6.35, y, 5.2);
      ctx.strokeStyle = '#2c2118';
      ctx.lineWidth = Math.max(2, 0.045 * base.scale);
      ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
      const wave = Math.sin(world.time * 2.4 + y + side) * 0.08 * base.scale;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(top.x - side * 1.15 * base.scale, top.y + 0.22 * base.scale + wave);
      ctx.lineTo(top.x, top.y + 0.48 * base.scale);
      ctx.closePath();
      ctx.fillStyle = side < 0 ? '#c0392b' : '#1f5fa8';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(top.x, top.y + 0.16 * base.scale);
      ctx.lineTo(top.x - side * 0.72 * base.scale, top.y + 0.27 * base.scale + wave * 0.7);
      ctx.lineTo(top.x, top.y + 0.38 * base.scale);
      ctx.closePath();
      ctx.fillStyle = rink.banner;
      ctx.fill();
    }
  });
  switch (rink.id) {
    case 'warehouse':
      both((side) => {
        crateStack(ctx, side * 6.5, 32, rand, ['#8a5a33', '#75502e', '#9a6a3d'], 3);
        crateStack(ctx, side * 7.3, 36.5, rand, ['#75502e', '#8a5a33']);
        cyl3(ctx, side * 6.7, 34, 0.42, 1.15, '#4f6d8a');
        cyl3(ctx, side * 7.4, 34.8, 0.42, 1.15, '#a3543a');
        lampPost(ctx, side * 6.5, 27, 4.6, 'rgba(255,210,130,0.55)');
        lampPost(ctx, side * 6.4, 36, 4.6, 'rgba(255,210,130,0.55)');
      });
      // Forklift silhouette, left.
      {
        const p = project(-6.8, 33); const s = p.scale;
        ctx.fillStyle = '#d9a441';
        ctx.fillRect(p.x - 1.15 * s, p.y - 1.15 * s, 2.0 * s, 0.95 * s);
        ctx.fillRect(p.x + 0.95 * s, p.y - 2.7 * s, 0.16 * s, 2.7 * s);
        ctx.fillRect(p.x + 0.95 * s, p.y - 0.14 * s, 1.25 * s, 0.12 * s);
        ctx.strokeStyle = '#2c3542'; ctx.lineWidth = Math.max(2, 0.07 * s);
        ctx.strokeRect(p.x - 0.85 * s, p.y - 2.15 * s, 1.15 * s, 1.05 * s);
        for (const wx of [-0.8, 0.55]) {
          ctx.beginPath(); ctx.arc(p.x + wx * s, p.y - 0.3 * s, 0.32 * s, 0, Math.PI * 2);
          ctx.fillStyle = '#20262f'; ctx.fill();
        }
      }
      both((side) => {
        for (let i = 0; i < 3; i += 1) {
          cyl3(ctx, side * (6.55 + i * 0.55), 30.5 - i * 0.4, 0.34, 0.95,
            ['#4f6d8a', '#a3543a', '#5d7a52'][i]);
        }
        // Crane hook on a chain over the dock end.
        const top = project(side * 6.6, 35, 6.4);
        const hook = project(side * 6.6, 35, 4.1);
        ctx.strokeStyle = '#20262f';
        ctx.lineWidth = Math.max(2, 0.035 * top.scale);
        ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(hook.x, hook.y); ctx.stroke();
        ctx.beginPath();
        ctx.arc(hook.x, hook.y + 0.22 * hook.scale, 0.2 * hook.scale, Math.PI * 0.1, Math.PI * 1.35);
        ctx.stroke();
      });
      break;
    case 'frozen-lake':
      both((side) => {
        tree(ctx, side * 6.9, 32, 4.4, '#2e4a3e');
        tree(ctx, side * 7.4, 36, 5.2, '#274237');
        tree(ctx, side * 6.8, 38.5, 4.2, '#33523f');
        tree(ctx, side * 7.7, 40, 4.8, '#2e4a3e');
        // Snowbanks.
        for (const y of [25, 31, 37]) {
          const p = project(side * 6.7, y);
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, 1.25 * p.scale, 0.34 * p.scale, 0, Math.PI, Math.PI * 2);
          ctx.fillStyle = '#eef5fa';
          ctx.fill();
        }
        lampPost(ctx, side * 6.4, 33, 3.8, 'rgba(255,220,160,0.5)');
        // Reeds at the rope line.
        ctx.strokeStyle = '#8a7a4e';
        ctx.lineWidth = 2;
        for (let i = 0; i < 14; i += 1) {
          const p = project(side * (5.9 + rand() * 0.5), 18 + rand() * 19);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + (rand() - 0.5) * 10, p.y - (0.7 + rand() * 0.5) * p.scale);
          ctx.stroke();
        }
      });
      both((side) => {
        // Ice-fishing hole, bucket and a spare brush by the rope line.
        const p = project(side * 6.55, 29);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, 0.5 * p.scale, 0.2 * p.scale, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#274b63'; ctx.fill();
        ctx.strokeStyle = '#eef5fa'; ctx.lineWidth = Math.max(1.6, 0.03 * p.scale); ctx.stroke();
        cyl3(ctx, side * 6.15, 30.2, 0.3, 0.55, '#c0392b', '#8c2b1f');
      });
      break;
    case 'night-market':
      both((side) => {
        stall(ctx, side * 6.35, 33.5, rand, '#e5638c', '#f4ead5', side < 0 ? 'NOODLES' : 'TEA', 0.78);
        stall(ctx, side * 6.9, 38.5, rand, '#6fc3df', '#f4ead5', side < 0 ? 'TOYS' : 'CAKES', 0.78);
        stall(ctx, side * 6.7, 40, rand, '#f2c94c', '#e5638c', null, 0.72);
        crateStack(ctx, side * 6.7, 35.5, rand, ['#8a5a33', '#6e4a30']);
        lampPost(ctx, side * 6.4, 28, 4.4, 'rgba(255,190,150,0.6)');
      });
      both((side) => {
        // Lantern string sagging between the stalls.
        const a = project(side * 6.35, 33.5, 3.4);
        const b = project(side * 6.9, 38.5, 3.4);
        ctx.strokeStyle = 'rgba(240,230,210,0.55)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo((a.x + b.x) / 2, Math.max(a.y, b.y) + 26, b.x, b.y);
        ctx.stroke();
        for (let i = 1; i < 7; i += 1) {
          const t = i / 7;
          const lx = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * ((a.x + b.x) / 2) + t * t * b.x;
          const ly = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * (Math.max(a.y, b.y) + 26) + t * t * b.y;
          ctx.beginPath();
          ctx.ellipse(lx, ly + 9, 7, 10, 0, 0, Math.PI * 2);
          ctx.fillStyle = ['#e5638c', '#f2c94c', '#6fc3df'][i % 3];
          ctx.fill();
        }
      });
      break;
    case 'granary':
      both((side) => {
        cyl3(ctx, side * 7.2, 36, 1.15, 6.4, '#b9b3a4', '#8f897a');
        cyl3(ctx, side * 6.9, 39, 0.9, 5.4, '#a8a291', '#7d7768');
        // Hay bales.
        for (const [bx, by] of [[6.8, 29], [7.4, 32.5], [6.7, 35]]) {
          const p = project(side * bx, by);
          ctx.beginPath();
          ctx.arc(p.x, p.y - 0.55 * p.scale, 0.58 * p.scale, 0, Math.PI * 2);
          ctx.fillStyle = '#d9a441';
          ctx.fill();
          ctx.strokeStyle = '#a87c2c';
          ctx.lineWidth = Math.max(1.5, 0.035 * p.scale);
          ctx.beginPath();
          ctx.arc(p.x, p.y - 0.55 * p.scale, 0.38 * p.scale, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(p.x, p.y - 0.55 * p.scale, 0.18 * p.scale, 0, Math.PI * 2);
          ctx.stroke();
        }
        crateStack(ctx, side * 6.8, 27.5, rand, ['#c9b896', '#b3a17e']);
      });
      both((side) => {
        // Grain sacks slumped by the silo, one split and spilling.
        for (const [sx, sy] of [[6.45, 33.5], [7.05, 34.3], [6.7, 31.8]]) {
          const p = project(side * sx, sy);
          ctx.beginPath();
          ctx.ellipse(p.x, p.y - 0.34 * p.scale, 0.44 * p.scale, 0.36 * p.scale, side * 0.18, 0, Math.PI * 2);
          ctx.fillStyle = '#c9b896'; ctx.fill();
          ctx.strokeStyle = '#9a8560'; ctx.lineWidth = Math.max(1.4, 0.025 * p.scale); ctx.stroke();
        }
        const spill = project(side * 6.7, 31.2);
        ctx.beginPath();
        ctx.ellipse(spill.x, spill.y, 0.55 * spill.scale, 0.16 * spill.scale, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#d9a441'; ctx.fill();
      });
      break;
    case 'harbour':
      both((side) => {
        boat(ctx, side * 6.9, 34, -side, side < 0 ? '#33566b' : '#7a3b2e', '#f2e9d8', 0.85);
        boat(ctx, side * 7.5, 39.5, -side, '#4a5d6b', '#e8dcc2', 0.85);
        crateStack(ctx, side * 6.8, 28.5, rand, ['#8a5a33', '#75502e']);
        // Buoys.
        for (const y of [30, 35.5]) {
          const p = project(side * 6.6, y);
          ctx.beginPath();
          ctx.arc(p.x, p.y - 0.4 * p.scale, 0.4 * p.scale, 0, Math.PI * 2);
          ctx.fillStyle = '#e07a5f';
          ctx.fill();
          ctx.fillStyle = '#f4f7fa';
          ctx.fillRect(p.x - 0.4 * p.scale, p.y - 0.52 * p.scale, 0.8 * p.scale, 0.24 * p.scale);
        }
        lampPost(ctx, side * 6.4, 36, 4.4, 'rgba(255,220,160,0.5)');
      });
      both((side) => {
        // Lobster pots stacked on the quay, rope coiled beside them.
        for (let i = 0; i < 3; i += 1) {
          box3(ctx, side * 6.8, 32 + i * 0.03, 1.35 - i * 0.22, 0.95, 0.55 + i * 0.55,
            ['#7a5c38', '#63492c', '#8a6a42']);
        }
        const p = project(side * 6.35, 36.5);
        for (let i = 0; i < 3; i += 1) {
          ctx.beginPath();
          ctx.ellipse(p.x, p.y - i * 0.09 * p.scale, (0.42 - i * 0.07) * p.scale,
            (0.16 - i * 0.02) * p.scale, 0, 0, Math.PI * 2);
          ctx.strokeStyle = '#b39b6d';
          ctx.lineWidth = Math.max(2, 0.045 * p.scale);
          ctx.stroke();
        }
      });
      break;
    case 'chapel':
      both((side) => {
        // Tall candle stands with flames.
        for (const y of [27, 32.5, 37.5]) {
          const p = project(side * 6.6, y);
          ctx.strokeStyle = '#3a2f26';
          ctx.lineWidth = Math.max(2, 0.05 * p.scale);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x, p.y - 2.5 * p.scale);
          ctx.stroke();
          for (const dx of [-0.35, 0, 0.35]) {
            const fx = p.x + dx * p.scale;
            const fy = p.y - (2.62 + (dx === 0 ? 0.22 : 0)) * p.scale;
            const grad = ctx.createRadialGradient(fx, fy, 1, fx, fy, 0.5 * p.scale);
            grad.addColorStop(0, 'rgba(255,214,140,0.85)');
            grad.addColorStop(1, 'rgba(255,214,140,0)');
            ctx.fillStyle = grad;
            ctx.beginPath(); ctx.arc(fx, fy, 0.5 * p.scale, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath();
            ctx.ellipse(fx, fy, 0.07 * p.scale, 0.16 * p.scale, 0, 0, Math.PI * 2);
            ctx.fillStyle = '#ffd98a';
            ctx.fill();
          }
        }
        box3(ctx, side * 7.2, 36, 2.2, 1.4, 2.8, ['#5b4a3a', '#4a3c2f', '#6b5844']); // organ / vestry block
      });
      both((side) => {
        // Hymn board on the vestry wall, numbers up for the end.
        const p = project(side * 7.2, 36, 3.1);
        const bw = 0.68 * p.scale; const bh = 0.9 * p.scale;
        panel(ctx, p.x - bw / 2, p.y - bh / 2, bw, bh, '#2b2620', '#c9ada7');
        text(ctx, 'END', p.x, p.y - bh * 0.3, Math.max(13, 0.3 * p.scale), '#f2e9e4');
        text(ctx, String(Math.min(world.end, world.endsTotal)), p.x, p.y + bh * 0.16,
          Math.max(18, 0.55 * p.scale), '#f2c94c', 'center', FONT, 700);
      });
      break;
    case 'foundry':
      both((side) => {
        cyl3(ctx, side * 7.3, 38, 0.75, 6.8, '#5a4a44', '#3e332f');
        // Glowing cooling pit.
        const p = project(side * 6.9, 30.5);
        const grad = ctx.createRadialGradient(p.x, p.y - 0.2 * p.scale, 2, p.x, p.y - 0.2 * p.scale, 1.5 * p.scale);
        grad.addColorStop(0, 'rgba(255,170,70,0.95)');
        grad.addColorStop(0.55, 'rgba(224,110,50,0.75)');
        grad.addColorStop(1, 'rgba(224,110,50,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y - 0.2 * p.scale, 1.5 * p.scale, 0.62 * p.scale, 0, 0, Math.PI * 2);
        ctx.fill();
        // Ingot stacks.
        for (let i = 0; i < 3; i += 1) {
          box3(ctx, side * 6.9, 34.5 + i * 0.02, 1.7 - i * 0.3, 0.9, 0.42 + i * 0.42, ['#8d939e', '#6e757f', '#a8aeb8']);
        }
        // Pipe run.
        const a = project(side * 6.5, 19, 3.1);
        const b = project(side * 6.5, 38, 3.1);
        ctx.strokeStyle = '#4a4a52';
        ctx.lineWidth = Math.max(4, 0.16 * a.scale);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,180,90,0.5)';
        ctx.lineWidth = Math.max(1.5, 0.05 * a.scale);
        ctx.beginPath(); ctx.moveTo(a.x, a.y - 3); ctx.lineTo(b.x, b.y - 3); ctx.stroke();
      });
      both((side) => {
        // Quench barrel steaming beside the cooling pit.
        cyl3(ctx, side * 6.45, 34.2, 0.46, 1.05, '#4a4a52', '#2e2e36');
        const p = project(side * 6.45, 34.2, 1.05);
        ctx.fillStyle = 'rgba(225,232,240,0.4)';
        for (let i = 0; i < 5; i += 1) {
          ctx.beginPath();
          ctx.arc(p.x + (rand() - 0.5) * 0.5 * p.scale,
            p.y - (0.3 + i * 0.34) * p.scale, (0.2 + i * 0.07) * p.scale, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      break;
    case 'long-house':
      both((side) => {
        shield(ctx, side * 6.7, 32.5, 0.46, side < 0 ? '#a33b2e' : '#33566b', 2.0);
        shield(ctx, side * 7.1, 36, 0.52, '#c9922e', 2.1);
        shield(ctx, side * 6.7, 39.5, 0.46, side < 0 ? '#33566b' : '#a33b2e', 2.0);
        // Long tables with benches and mugs.
        for (const y of [32, 37.5]) {
          box3(ctx, side * 7.0, y, 1.5, 4.6, 0.82, ['#6e4a30', '#593b26', '#7d5738']);
          const p = project(side * 7.0, y, 0.82);
          for (let i = 0; i < 5; i += 1) {
            ctx.beginPath();
            ctx.arc(p.x + (rand() - 0.5) * 0.9 * p.scale, p.y + (rand() - 0.5) * 0.5 * p.scale, 0.09 * p.scale, 0, Math.PI * 2);
            ctx.fillStyle = '#e8e0cc';
            ctx.fill();
          }
        }
        lampPost(ctx, side * 6.4, 35, 4.0, 'rgba(255,190,110,0.65)'); // torch
      });
      // The cup itself, on a pedestal left of the house: what rink 8 is for.
      {
        const p = project(-6.6, 38.6);
        const sc = p.scale;
        box3(ctx, -6.6, 38.6, 1.1, 1.1, 1.15, ['#4a3410', '#3a2a0c', '#5c4214']);
        const cx = p.x; const topY = p.y - 1.15 * sc;
        // Cup bowl, stem, handles, in gold.
        ctx.fillStyle = '#f2c94c';
        ctx.beginPath();
        ctx.moveTo(cx - 0.42 * sc, topY - 1.05 * sc);
        ctx.lineTo(cx + 0.42 * sc, topY - 1.05 * sc);
        ctx.quadraticCurveTo(cx + 0.38 * sc, topY - 0.42 * sc, cx, topY - 0.38 * sc);
        ctx.quadraticCurveTo(cx - 0.38 * sc, topY - 0.42 * sc, cx - 0.42 * sc, topY - 1.05 * sc);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#f2c94c'; ctx.lineWidth = Math.max(2.5, 0.07 * sc);
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.arc(cx + side * 0.48 * sc, topY - 0.82 * sc, 0.17 * sc, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillRect(cx - 0.07 * sc, topY - 0.4 * sc, 0.14 * sc, 0.3 * sc);
        ctx.fillRect(cx - 0.3 * sc, topY - 0.12 * sc, 0.6 * sc, 0.12 * sc);
        const glow = ctx.createRadialGradient(cx, topY - 0.75 * sc, 2, cx, topY - 0.75 * sc, 1.1 * sc);
        glow.addColorStop(0, 'rgba(255,220,120,0.5)');
        glow.addColorStop(1, 'rgba(255,220,120,0)');
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(cx, topY - 0.75 * sc, 1.1 * sc, 0, Math.PI * 2); ctx.fill();
      }
      // Hearth fire, right side.
      {
        const p = project(6.7, 39.5);
        const grad = ctx.createRadialGradient(p.x, p.y - 0.5 * p.scale, 2, p.x, p.y - 0.5 * p.scale, 1.7 * p.scale);
        grad.addColorStop(0, 'rgba(255,190,90,0.95)');
        grad.addColorStop(1, 'rgba(255,120,40,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y - 0.5 * p.scale, 1.7 * p.scale, 0.9 * p.scale, 0, 0, Math.PI * 2);
        ctx.fill();
        for (let i = 0; i < 5; i += 1) {
          ctx.beginPath();
          const fx = p.x + (rand() - 0.5) * 1.1 * p.scale;
          ctx.moveTo(fx - 0.16 * p.scale, p.y);
          ctx.quadraticCurveTo(fx, p.y - (1.1 + rand() * 0.6) * p.scale, fx + 0.16 * p.scale, p.y);
          ctx.closePath();
          ctx.fillStyle = i % 2 ? '#f2a03c' : '#e5632e';
          ctx.fill();
        }
      }
      break;
    default:
      break;
  }
}


/** Terraced stands with a seated crowd, plus named boards along the sheet. */
function drawStands(ctx, world) {
  const rink = world.rink;
  const rand = makeRandom(hashString(rink.id) ^ 0x2f9d);
  for (const side of [-1, 1]) {
    // Terrace steps.
    for (let row = 3; row >= 0; row -= 1) {
      const x0 = side * (3.05 + row * 0.74);
      const x1 = side * (3.05 + (row + 1) * 0.74);
      const z = row * 0.36;
      poly(ctx, [
        project(x0, 12.5, z), project(x1, 12.5, z + 0.36),
        project(x1, 41, z + 0.36), project(x0, 41, z),
      ], shade(rink.surround, 1.12 + row * 0.14));
      poly(ctx, [
        project(x0, 12.5, z), project(x0, 41, z),
        project(x0, 41, z + 0.36), project(x0, 12.5, z + 0.36),
      ], shade(rink.surround, 0.92 + row * 0.1));
    }
    // Crowd: seated figures in tight rows, hats, scarves, flags.
    for (let row = 0; row < 4; row += 1) {
      const x = side * (3.45 + row * 0.74);
      const z = 0.36 + row * 0.36;
      for (let y = 17 + (row % 2) * 0.55; y < 40.5; y += 1.1) {
        if (rand() < 0.1) continue;
        const p = project(x + (rand() - 0.5) * 0.3, y + (rand() - 0.5) * 0.5, z);
        if (p.x < -30 || p.x > VIEW.width + 30) continue;
        const s = p.scale;
        const coat = rink.crowd[Math.floor(rand() * rink.crowd.length)];
        // Crowd reaction: on a takeout/button/steal the stands bounce
        // and throw arms up, harder on the scoring team's side.
        const excite = world.crowd ? world.crowd.excite : 0;
        if (excite > 0.05) {
          const sideBoost = world.crowd.team === 0 ? (side < 0 ? 1 : 0.45) : (side > 0 ? 1 : 0.45);
          p.y -= Math.abs(Math.sin(world.time * 9 + y * 1.7 + row)) * 0.16 * s * excite * sideBoost;
          if (rand() < 0.65 * excite) {
            ctx.strokeStyle = coat;
            ctx.lineWidth = Math.max(2, 0.05 * s);
            ctx.beginPath();
            ctx.moveTo(p.x - 0.14 * s, p.y - 0.34 * s);
            ctx.lineTo(p.x - 0.3 * s, p.y - 0.78 * s);
            ctx.moveTo(p.x + 0.14 * s, p.y - 0.34 * s);
            ctx.lineTo(p.x + 0.3 * s, p.y - 0.78 * s);
            ctx.stroke();
          }
        }
        // Body: shoulders, not a balloon — narrower, with a seat shadow.
        ctx.beginPath();
        ctx.ellipse(p.x, p.y - 0.02 * s, 0.17 * s, 0.055 * s, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(p.x, p.y - 0.23 * s, 0.145 * s, 0.23 * s, 0, 0, Math.PI * 2);
        ctx.fillStyle = coat;
        ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.16)';
        ctx.fillRect(p.x - 0.145 * s, p.y - 0.14 * s, 0.29 * s, 0.05 * s);
        // Head.
        ctx.beginPath();
        ctx.arc(p.x, p.y - 0.55 * s, 0.1 * s, 0, Math.PI * 2);
        ctx.fillStyle = SKINS[Math.floor(rand() * SKINS.length)];
        ctx.fill();
        if (rand() < 0.55) { // hat / hood
          ctx.beginPath();
          ctx.arc(p.x, p.y - 0.6 * s, 0.105 * s, Math.PI, Math.PI * 2);
          ctx.fillStyle = shade(coat, 0.72);
          ctx.fill();
          ctx.fillRect(p.x - 0.13 * s, p.y - 0.62 * s, 0.26 * s, 0.035 * s);
        }
        if (rand() < 0.34) { // scarf stripe
          ctx.fillStyle = rink.banner;
          ctx.fillRect(p.x - 0.105 * s, p.y - 0.46 * s, 0.21 * s, 0.06 * s);
        }
        if (rand() < 0.14) { // a held flag in the side's colour
          const fx = p.x + side * 0.16 * s;
          ctx.strokeStyle = '#e8e0cc';
          ctx.lineWidth = Math.max(1.6, 0.022 * s);
          ctx.beginPath();
          ctx.moveTo(fx, p.y - 0.3 * s);
          ctx.lineTo(fx, p.y - 0.92 * s);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(fx, p.y - 0.92 * s);
          ctx.lineTo(fx + side * 0.34 * s, p.y - 0.82 * s);
          ctx.lineTo(fx, p.y - 0.7 * s);
          ctx.closePath();
          ctx.fillStyle = side < 0 ? '#c0392b' : '#1f5fa8';
          ctx.fill();
        }
      }
    }
    // A named cloth banner hung across the terrace: the home end on
    // the left, the visiting skip's end on the right. Big type, hung
    // where the crowd rows are, not another HUD box.
    {
      const FAN_END = {
        warehouse: 'DOCK END', 'frozen-lake': 'REED BANK END',
        'night-market': 'NOODLE STAND END', granary: 'SILO END',
        harbour: 'LIGHTHOUSE END', chapel: 'PEW END',
        foundry: 'COOLING PIT END', 'long-house': 'HEARTH END',
      };
      const word = side < 0 ? (FAN_END[rink.id] || 'HOME END') : `${world.opponent.team} END`;
      // Hung on the near terrace, clear of the held signs and skips
      // at the far end, tall enough for its own lettering.
      const t0 = project(side * 3.28, 19.5, 1.5);
      const t1 = project(side * 3.28, 27.5, 1.5);
      const b1 = project(side * 3.28, 27.5, 0.6);
      const b0 = project(side * 3.28, 19.5, 0.6);
      poly(ctx, [t0, t1, b1, b0], side < 0 ? '#8c2b1f' : '#173f68');
      ctx.strokeStyle = '#f2c94c';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(t0.x, t0.y); ctx.lineTo(t1.x, t1.y);
      ctx.lineTo(b1.x, b1.y); ctx.lineTo(b0.x, b0.y);
      ctx.closePath(); ctx.stroke();
      ctx.save();
      ctx.translate((t0.x + b1.x) / 2, (t0.y + b1.y) / 2);
      let ang = Math.atan2(t1.y - t0.y, t1.x - t0.x);
      if (Math.cos(ang) < 0) ang += Math.PI;
      ctx.rotate(ang);
      const clothLen = Math.hypot(t1.x - t0.x, t1.y - t0.y);
      let size = 27;
      ctx.font = `800 ${size}px ${FONT_UI}`;
      while (ctx.measureText(word).width > clothLen - 18 && size > 16) {
        size -= 1;
        ctx.font = `800 ${size}px ${FONT_UI}`;
      }
      text(ctx, word, 0, 1, size, '#fff7e6');
      ctx.restore();
    }
    // Named board along the sheet edge.
    const a = project(side * 2.92, 15.5, 0.62);
    const b = project(side * 2.92, 32, 0.62);
    const c = project(side * 2.92, 32, 0);
    const d = project(side * 2.92, 15.5, 0);
    poly(ctx, [a, b, c, d], rink.banner);
    ctx.save();
    // Anchor the board name toward the far end: centred, it ran off
    // the frame edge under the push-in camera.
    const anchor = project(side * 2.92, 27.5, 0.31);
    ctx.translate(anchor.x, anchor.y);
    let ang = Math.atan2(b.y - a.y, b.x - a.x);
    if (Math.cos(ang) < 0) ang += Math.PI;
    ctx.rotate(ang);
    text(ctx, rink.name, 0, 1, 23, '#1c2733', 'center', FONT, 700);
    ctx.restore();
    // Far board segment in boards colour with stripes.
    const a2 = project(side * 2.92, 32.4, 0.62);
    const b2 = project(side * 2.92, 40.5, 0.62);
    const c2 = project(side * 2.92, 40.5, 0);
    const d2 = project(side * 2.92, 32.4, 0);
    poly(ctx, [a2, b2, c2, d2], rink.boards);
  }
}

// ---- ice & wear -----------------------------------------------------------------

function sheetPath(ctx) {
  const hw = SHEET.halfWidth;
  const corners = [
    project(-hw, -1.5), project(hw, -1.5), project(hw, SHEET.length), project(-hw, SHEET.length),
  ];
  ctx.beginPath();
  corners.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  return corners;
}

/** What shows through the ice at this rink — texture, not decoration. */
function drawIcePattern(ctx, world) {
  const rink = world.rink;
  const rand = makeRandom(hashString(rink.id) ^ 0x9e37);
  const hw = SHEET.halfWidth;
  ctx.save();
  sheetPath(ctx);
  ctx.clip();
  if (rink.id === 'frozen-lake' || rink.id === 'harbour') {
    // Cracks branching under the surface + trapped bubbles.
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 26; i += 1) {
      let x = (rand() * 2 - 1) * hw;
      let y = 6 + rand() * 33;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let p = project(x, y);
      ctx.moveTo(p.x, p.y);
      for (let j = 0; j < 5; j += 1) {
        x += (rand() - 0.5) * 0.9;
        y += (rand() - 0.3) * 2.2;
        p = project(x, y);
        ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < 130; i += 1) {
      const p = project((rand() * 2 - 1) * hw, rand() * SHEET.length);
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.8, 0.016 * p.scale), 0, Math.PI * 2);
      ctx.fill();
    }
    if (rink.id === 'harbour') { // dark water showing through thin patches
      for (let i = 0; i < 6; i += 1) {
        const p = project((rand() * 2 - 1) * hw * 0.85, 10 + rand() * 28);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, 0.48 * p.scale, 0.2 * p.scale, rand() * 0.8 - 0.4, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(38,74,96,0.22)';
        ctx.fill();
      }
    }
  } else if (rink.id === 'chapel' || rink.id === 'long-house' || rink.id === 'warehouse') {
    // Floorboards / dock planks under a skin of ice.
    ctx.strokeStyle = rink.id === 'warehouse' ? 'rgba(90,110,130,0.2)' : 'rgba(120,90,60,0.24)';
    ctx.lineWidth = 2;
    for (let x = -hw; x <= hw; x += 0.47) {
      const a = project(x, -1); const b = project(x, SHEET.length);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(90,70,50,0.3)';
    for (let y = 2; y < SHEET.length; y += rink.id === 'warehouse' ? 3.1 : 6.4) {
      const a = project(-hw, y); const b = project(hw, y);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  } else if (rink.id === 'night-market') {
    // Roof tiles under the ice.
    ctx.strokeStyle = 'rgba(140,90,110,0.18)';
    ctx.lineWidth = 2;
    for (let y = 0; y < SHEET.length; y += 1.7) {
      for (let x = -hw; x < hw; x += 0.62) {
        const p = project(x + 0.31, y);
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, 0.31 * p.scale, 0.16 * p.scale, 0, 0, Math.PI);
        ctx.stroke();
      }
    }
  } else if (rink.id === 'granary') {
    // Straw caught in the ice.
    ctx.strokeStyle = 'rgba(190,150,70,0.55)';
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 240; i += 1) {
      const p = project((rand() * 2 - 1) * hw, rand() * SHEET.length);
      const a = rand() * Math.PI;
      const l = 0.14 * p.scale;
      ctx.beginPath();
      ctx.moveTo(p.x - Math.cos(a) * l, p.y - Math.sin(a) * l * 0.4);
      ctx.lineTo(p.x + Math.cos(a) * l, p.y + Math.sin(a) * l * 0.4);
      ctx.stroke();
    }
  } else if (rink.id === 'foundry') {
    // Steel plate seams, rivets, warm patches.
    ctx.strokeStyle = 'rgba(70,76,88,0.5)';
    ctx.lineWidth = 2.4;
    for (let y = 0; y < SHEET.length; y += 4) {
      const a = project(-hw, y); const b = project(hw, y);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    const a = project(0, -1); const b = project(0, SHEET.length);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.fillStyle = 'rgba(60,66,78,0.65)';
    for (let y = 2; y < SHEET.length; y += 4) {
      for (const x of [-2.1, -0.25, 0.25, 2.1]) {
        const p = project(x, y);
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.2, 0.03 * p.scale), 0, Math.PI * 2); ctx.fill();
      }
    }
    for (let i = 0; i < 7; i += 1) {
      const p = project((rand() * 2 - 1) * hw * 0.8, 8 + rand() * 30);
      const grad = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, 0.9 * p.scale);
      grad.addColorStop(0, 'rgba(255,160,80,0.12)');
      grad.addColorStop(1, 'rgba(255,160,80,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 0.9 * p.scale, 0.38 * p.scale, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Frost speckle, denser where the rink is frosty.
  const speckles = Math.floor(420 * rink.frost);
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  for (let i = 0; i < speckles; i += 1) {
    const p = project((rand() * 2 - 1) * hw, rand() * SHEET.length);
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(0.7, 0.02 * p.scale), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawIce(ctx, world) {
  const rink = world.rink;
  const hw = SHEET.halfWidth;
  const corners = sheetPath(ctx);
  const grad = ctx.createLinearGradient(0, corners[2].y, 0, corners[0].y);
  grad.addColorStop(0, rink.ice);
  grad.addColorStop(1, rink.iceDeep);
  ctx.fillStyle = grad;
  ctx.fill();
  drawIcePattern(ctx, world);
  // House rings (wear is drawn over them, so roads visibly cross the house).
  ellipseAt(ctx, 0, SHEET.teeY, SHEET.houseR, HC ? '#0072b2' : '#1f5fa8');
  ellipseAt(ctx, 0, SHEET.teeY, SHEET.houseR * 0.67, '#f4f7fa');
  ellipseAt(ctx, 0, SHEET.teeY, SHEET.houseR * 0.34, HC ? '#e69f00' : '#c0392b');
  ellipseAt(ctx, 0, SHEET.teeY, 0.16, '#f4f7fa');
  // Lines: hog, tee, back, centre.
  const line = (y, colour, widthM = 0.05) => {
    poly(ctx, [
      project(-hw, y - widthM), project(hw, y - widthM),
      project(hw, y + widthM), project(-hw, y + widthM),
    ], colour);
  };
  line(SHEET.hogY, 'rgba(192,57,43,0.8)', 0.08);
  line(SHEET.backY, 'rgba(30,40,55,0.55)');
  line(SHEET.teeY, 'rgba(30,40,55,0.35)', 0.03);
  poly(ctx, [
    project(-0.03, -1), project(0.03, -1), project(0.03, SHEET.length), project(-0.03, SHEET.length),
  ], 'rgba(30,40,55,0.18)');
  // Hack.
  poly(ctx, [project(-0.35, 0.35), project(0.35, 0.35), project(0.35, 0.75), project(-0.35, 0.75)], '#33404f');
}

function drawWear(ctx, world) {
  // The memory of the ice, as smooth ribbons: glossy cyan where the brush has
  // been (with specular streaks along the sweep direction), matte grey frost
  // where untouched ice has roughened (with scratch marks).
  const cell = 0.25;
  const cols = Math.ceil((SHEET.halfWidth * 2) / cell);
  const rows = Math.ceil(SHEET.length / cell);
  const rand = makeRandom(0xbeef);
  const streaks = [];
  for (let cy = 0; cy < rows; cy += 1) {
    for (let cx = 0; cx < cols; cx += 1) {
      const v = world.wear[cy * cols + cx];
      const jitter = rand();
      if (Math.abs(v) < 0.1) continue;
      const x = -SHEET.halfWidth + (cx + 0.5) * cell;
      const y = (cy + 0.5) * cell;
      if (Math.hypot(x, y - SHEET.teeY) < SHEET.houseR * 0.99) continue;
      const p = project(x, y);
      if (p.y < 130 || p.y > VIEW.height + 30) continue;
      const w = cell * p.scale * 1.4;
      const h = Math.max(1.6, cell * p.scale * 0.52);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, w, h, 0, 0, Math.PI * 2);
      if (v > 0) {
        // Slick: deep glossy cyan, unmistakable against matte rough.
        ctx.fillStyle = `rgba(38,148,225,${Math.min(0.6, 0.14 + v * 0.52)})`;
      } else {
        // Rough: slate matte that swallows light — the opposite of
        // the glossy road, readable at judge size without a label,
        // but never so dark the sheet turns to asphalt.
        ctx.fillStyle = `rgba(88,104,120,${Math.min(0.27, 0.05 - v * 0.55)})`;
      }
      ctx.fill();
      if (v > 0.42 && jitter < 0.85) streaks.push({ p, v, jitter });
      if (v < -0.1 && jitter < 0.4) {
        // Frost scratches + grit on rough ice.
        ctx.strokeStyle = `rgba(245,250,255,${Math.min(0.6, -v * 1.4)})`;
        ctx.lineWidth = Math.max(1.2, 0.02 * p.scale);
        ctx.beginPath();
        ctx.moveTo(p.x - w * 0.55, p.y + (jitter - 0.35) * h);
        ctx.lineTo(p.x + w * 0.55, p.y - (jitter - 0.35) * h);
        ctx.moveTo(p.x - w * 0.4, p.y - (jitter - 0.2) * h);
        ctx.lineTo(p.x + w * 0.35, p.y + (jitter - 0.2) * h);
        ctx.stroke();
      }
    }
  }
  // Specular shine down polished lanes: bright dashes along the road.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const { p, v, jitter } of streaks) {
    const len = 0.42 * p.scale;
    ctx.strokeStyle = `rgba(225,250,255,${Math.min(0.8, (v - 0.3) * 1.05)})`;
    ctx.lineWidth = Math.max(1.8, 0.06 * p.scale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p.x + (jitter - 0.5) * 0.1 * p.scale, p.y + len / 2);
    ctx.lineTo(p.x + (jitter - 0.5) * 0.06 * p.scale, p.y - len / 2);
    ctx.stroke();
  }
  ctx.restore();
  ctx.lineCap = 'butt';
  // Ring outlines back on top so the house still reads under a road.
  const ring = (r, colour) => {
    const p = project(0, SHEET.teeY);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * p.scale, r * p.scale * 0.42, 0, 0, Math.PI * 2);
    ctx.strokeStyle = colour;
    ctx.lineWidth = 3;
    ctx.stroke();
  };
  ring(SHEET.houseR, 'rgba(16,44,84,0.85)');
  ring(SHEET.houseR * 0.67, 'rgba(90,115,140,0.75)');
  ring(SHEET.houseR * 0.34, 'rgba(140,30,20,0.8)');
}

// ---- stones & brush ---------------------------------------------------------

/**
 * The named ice condition, drawn on the sheet itself: frost creeping from
 * the boards, a glossy wet patch before the house, wind streaks running
 * sideways, heavy ice gone dull. One condition, big and unmistakable.
 */
function drawCondition(ctx, world) {
  const cond = world.iceCondition();
  const rand = makeRandom(0xc01d);
  if (cond.id === 'frost') {
    ctx.fillStyle = 'rgba(245,250,255,0.5)';
    for (let i = 0; i < 260; i += 1) {
      const side = rand() < 0.5 ? -1 : 1;
      const x = side * (SHEET.halfWidth - rand() * rand() * 1.5);
      const y = 6 + rand() * 33;
      const p = project(x, y);
      if (p.y < 120 || p.y > VIEW.height) continue;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 0.16 * p.scale, 0.07 * p.scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (cond.id === 'heavy') {
    const corners = sheetPath(ctx);
    ctx.fillStyle = 'rgba(96,102,110,0.22)';
    ctx.fill();
    ctx.fillStyle = 'rgba(70,64,52,0.5)';
    for (let i = 0; i < 180; i += 1) {
      const p = project((rand() - 0.5) * 4.4, 6 + rand() * 33);
      if (p.y < 120 || p.y > VIEW.height) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1, 0.016 * p.scale), 0, Math.PI * 2);
      ctx.fill();
    }
    void corners;
  } else if (cond.id === 'wet' && cond.patch) {
    const p = cond.patch;
    const c = project(p.x, p.y);
    const rx = p.rx * c.scale; const ry = p.ry * c.scale * 0.42;
    const grad = ctx.createRadialGradient(c.x, c.y, rx * 0.1, c.x, c.y, rx);
    grad.addColorStop(0, 'rgba(64,150,215,0.4)');
    grad.addColorStop(0.75, 'rgba(64,150,215,0.26)');
    grad.addColorStop(1, 'rgba(64,150,215,0)');
    ctx.save();
    ctx.translate(c.x, c.y); ctx.scale(1, ry / rx); ctx.translate(-c.x, -c.y);
    ctx.beginPath(); ctx.arc(c.x, c.y, rx, 0, Math.PI * 2);
    ctx.fillStyle = grad; ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(215,245,255,0.8)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 5; i += 1) {
      const yy = c.y - ry * 0.6 + i * ry * 0.3;
      ctx.beginPath();
      ctx.moveTo(c.x - rx * 0.55 + i * 14, yy);
      ctx.lineTo(c.x + rx * 0.2 + i * 14, yy - 6);
      ctx.stroke();
    }
    // Label sits left-above the patch with a leader line: below-right
    // it collided with the touch CURL buttons during aim.
    const lx = c.x - rx - 196; const ly = c.y - ry * 0.72;
    ctx.strokeStyle = 'rgba(215,245,255,0.85)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(lx + 184, ly + 30);
    ctx.lineTo(c.x - rx * 0.55, c.y - ry * 0.35);
    ctx.stroke();
    panel(ctx, lx, ly, 184, 38, 'rgba(13,58,92,0.95)', 'rgba(255,255,255,0.6)');
    text(ctx, 'WET PATCH', lx + 92, ly + 20, 23, '#ffffff');
  } else if (cond.id === 'crosswind') {
    const dir = cond.windDir || 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 26; i += 1) {
      const y = 8 + rand() * 30;
      const drift = ((world.time * 2.2 + rand() * 4) % 4.6) - 2.3;
      const x = dir > 0 ? drift : -drift;
      const p = project(x, y);
      if (p.y < 120 || p.y > VIEW.height) continue;
      ctx.lineWidth = Math.max(1.6, 0.02 * p.scale);
      ctx.beginPath();
      const alen = Math.min(0.34 * p.scale, 84);
      ctx.moveTo(p.x - dir * alen, p.y);
      ctx.lineTo(p.x + dir * alen, p.y - 3);
      ctx.stroke();
      // arrow head
      ctx.beginPath();
      ctx.moveTo(p.x + dir * alen, p.y - 3);
      ctx.lineTo(p.x + dir * (alen - 14), p.y - 9);
      ctx.moveTo(p.x + dir * alen, p.y - 3);
      ctx.lineTo(p.x + dir * (alen - 14), p.y + 3);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }
}

function drawStoneBody(ctx, def, team, cx, cy, r, wear = null) {
  // Shadow.
  ctx.beginPath();
  ctx.ellipse(cx + r * 0.18, cy + r * 0.36, r * 1.02, r * 0.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20,35,50,0.35)';
  ctx.fill();
  // Side wall, so a big foreground stone has thickness, not a plate.
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.17, r, r * 0.78, 0, 0, Math.PI * 2);
  ctx.fillStyle = shade('#39424e', 0.9 + (hashString(def.name) % 5) * 0.05);
  ctx.fill();
  // Granite body, tinted per stone so individuals differ at a glance.
  const tint = 0.88 + (hashString(def.name) % 5) * 0.07;
  const grad = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.55, r * 0.2, cx, cy, r * 1.25);
  grad.addColorStop(0, shade('#9aa5b1', tint));
  grad.addColorStop(0.55, shade('#6b7684', tint));
  grad.addColorStop(1, shade('#454e5a', tint));
  ctx.beginPath();
  ctx.ellipse(cx, cy, r, r * 0.78, 0, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,28,38,0.6)';
  ctx.lineWidth = Math.max(1, r * 0.05);
  ctx.stroke();
  // Speckled granite.
  if (r > 26) {
    const rand = makeRandom(hashString(def.name));
    ctx.fillStyle = 'rgba(240,245,250,0.35)';
    for (let i = 0; i < 26; i += 1) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * 0.92;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * d * r, cy + Math.sin(a) * d * r * 0.78, Math.max(0.8, r * 0.022), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Coloured band with the stone's own mark.
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy - r * 0.12, r * 0.63, r * 0.44, 0, 0, Math.PI * 2);
  // HC: Okabe-Ito orange vs blue, never red-vs-blue alone.
  ctx.fillStyle = HC ? (team === 0 ? '#e69f00' : '#0072b2') : def.band;
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  const by = cy - r * 0.12;
  if (def.mark === 'stripe2') {
    ctx.fillRect(cx - r * 0.72, by - r * 0.3, r * 1.44, r * 0.13);
    ctx.fillRect(cx - r * 0.72, by + r * 0.18, r * 1.44, r * 0.13);
  } else if (def.mark === 'dots') {
    for (let i = -2; i <= 2; i += 1) {
      ctx.beginPath();
      ctx.arc(cx + i * r * 0.3, by + (i % 2 ? r * 0.16 : -r * 0.16), r * 0.085, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (def.mark === 'ring') {
    ctx.lineWidth = r * 0.1;
    ctx.beginPath();
    ctx.ellipse(cx, by, r * 0.46, r * 0.3, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (def.mark === 'cross') {
    ctx.fillRect(cx - r * 0.09, by - r * 0.42, r * 0.18, r * 0.84);
    ctx.fillRect(cx - r * 0.5, by - r * 0.09, r * 1.0, r * 0.18);
  } else if (def.mark === 'slash') {
    ctx.lineWidth = r * 0.16;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.55, by + r * 0.34);
    ctx.lineTo(cx + r * 0.55, by - r * 0.34);
    ctx.stroke();
  } else if (def.mark === 'stripe3') {
    for (const off of [-0.3, 0, 0.3]) ctx.fillRect(cx - r * 0.72, by + off * r - r * 0.055, r * 1.44, r * 0.11);
  } else if (def.mark === 'ringdot') {
    ctx.lineWidth = r * 0.09;
    ctx.beginPath(); ctx.ellipse(cx, by, r * 0.46, r * 0.3, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, by, r * 0.13, 0, Math.PI * 2); ctx.fill();
  } else if (def.mark === 'checker') {
    for (let ix = -2; ix <= 2; ix += 1) {
      for (let iy = -1; iy <= 1; iy += 1) {
        if ((ix + iy) % 2 === 0) ctx.fillRect(cx + ix * r * 0.28 - r * 0.13, by + iy * r * 0.28 - r * 0.13, r * 0.26, r * 0.26);
      }
    }
  } else if (def.mark === 'chevron') {
    ctx.lineWidth = r * 0.15; ctx.lineCap = 'round';
    for (const off of [-0.34, 0.06]) {
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.5, by + off * r + r * 0.22);
      ctx.lineTo(cx, by + off * r - r * 0.16);
      ctx.lineTo(cx + r * 0.5, by + off * r + r * 0.22);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  } else if (def.mark === 'half') {
    ctx.fillRect(cx - r * 0.72, by - r * 0.5, r * 0.72, r * 1.0);
    ctx.beginPath(); ctx.arc(cx + r * 0.34, by, r * 0.14, 0, Math.PI * 2); ctx.fill();
  } else if (def.mark === 'diamond') {
    ctx.beginPath();
    ctx.moveTo(cx, by - r * 0.4); ctx.lineTo(cx + r * 0.42, by);
    ctx.lineTo(cx, by + r * 0.4); ctx.lineTo(cx - r * 0.42, by);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = HC ? (team === 0 ? '#e69f00' : '#0072b2') : def.band;
    ctx.beginPath(); ctx.arc(cx, by, r * 0.12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
  } else if (def.mark === 'star') {
    ctx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const d = i % 2 ? r * 0.16 : r * 0.38;
      const px = cx + Math.cos(a) * d;
      const py = by + Math.sin(a) * d * 0.72;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }
  if (HC && r > 13) {
    // Pattern, not just colour: your stones wear diagonal stripes,
    // theirs wear a dot grid — readable in greyscale.
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    if (team === 0) {
      ctx.save();
      ctx.translate(cx, by);
      ctx.rotate(-0.6);
      for (let i = -3; i <= 3; i += 1) ctx.fillRect(i * r * 0.34 - r * 0.07, -r * 0.7, r * 0.14, r * 1.4);
      ctx.restore();
    } else {
      for (let ix = -2; ix <= 2; ix += 1) {
        for (let iy = -1; iy <= 1; iy += 1) {
          ctx.beginPath();
          ctx.arc(cx + ix * r * 0.3, by + iy * r * 0.3, r * 0.075, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
  ctx.restore();
  if (HC && r > 13) {
    // Shape badge + rim rhythm: triangle + solid ring (you) against
    // square + dashed ring (them).
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 0.97, r * 0.75, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2.5, r * 0.09);
    ctx.setLineDash(team === 0 ? [] : [r * 0.32, r * 0.22]);
    ctx.stroke();
    ctx.setLineDash([]);
    const bx = cx + r * 0.72; const byy = cy - r * 0.62; const br = Math.max(7, r * 0.3);
    ctx.beginPath();
    ctx.arc(bx, byy, br, 0, Math.PI * 2);
    ctx.fillStyle = '#000000';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    if (team === 0) {
      ctx.beginPath();
      ctx.moveTo(bx, byy - br * 0.55);
      ctx.lineTo(bx + br * 0.55, byy + br * 0.45);
      ctx.lineTo(bx - br * 0.55, byy + br * 0.45);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillRect(bx - br * 0.42, byy - br * 0.42, br * 0.84, br * 0.84);
    }
  }
  // Condition you can see, accumulated mark by mark: chip bites at the
  // angle the hit landed, scratch lines rough ice wrote, shine arcs
  // that multiply as polish builds. Staged wear without recorded marks
  // synthesises the same count deterministically from the levels.
  if (wear && r > 15) {
    if (wear.polish >= 0.25) {
      const arcs = 1 + Math.floor(wear.polish * 2.4);
      ctx.lineCap = 'round';
      for (let i = 0; i < arcs; i += 1) {
        ctx.beginPath();
        ctx.ellipse(cx, cy - r * 0.1, r * (0.86 - i * 0.13), r * (0.62 - i * 0.1),
          0, Math.PI * (1.08 + i * 0.12), Math.PI * (1.62 - i * 0.05));
        ctx.strokeStyle = `rgba(230,248,255,${0.3 + wear.polish * 0.45})`;
        ctx.lineWidth = Math.max(2, r * 0.08);
        ctx.stroke();
      }
      ctx.lineCap = 'butt';
    }
    const marks = (wear.marks && wear.marks.length) ? wear.marks : [
      ...Array.from({ length: Math.floor(wear.chip * 4) }, (_, i) => ({
        kind: 'chip', angle: ((hashString(def.name) + i * 137) % 360) / 360 * Math.PI * 2,
        size: 0.7 + wear.chip,
      })),
      ...Array.from({ length: Math.floor(wear.scratch * 6) }, (_, i) => ({
        kind: 'scratch', angle: ((hashString(def.name) ^ (i * 89)) % 360) / 360 * Math.PI * 2,
        size: 0.8,
      })),
    ];
    for (const m of marks) {
      if (m.kind === 'scratch') {
        const d = r * 0.62;
        const px = cx + Math.cos(m.angle) * d;
        const py = cy + Math.sin(m.angle) * d * 0.72;
        const tx = -Math.sin(m.angle); const ty = Math.cos(m.angle) * 0.72;
        ctx.strokeStyle = 'rgba(235,242,248,0.8)';
        ctx.lineWidth = Math.max(1.2, r * 0.035);
        ctx.beginPath();
        ctx.moveTo(px - tx * r * 0.2 * m.size, py - ty * r * 0.2 * m.size);
        ctx.lineTo(px + tx * r * 0.2 * m.size, py + ty * r * 0.2 * m.size);
        ctx.stroke();
      } else {
        const px = cx + Math.cos(m.angle) * r * 0.97;
        const py = cy + Math.sin(m.angle) * r * 0.74;
        const cr = r * 0.15 * m.size;
        ctx.beginPath();
        ctx.moveTo(px - cr, py + cr * 0.5);
        ctx.lineTo(px - cr * 0.25, py - cr * 0.85);
        ctx.lineTo(px + cr * 0.8, py - cr * 0.35);
        ctx.lineTo(px + cr, py + cr * 0.55);
        ctx.lineTo(px + cr * 0.1, py + cr * 0.25);
        ctx.closePath();
        ctx.fillStyle = '#dfe6ec';
        ctx.fill();
        ctx.strokeStyle = 'rgba(30,40,52,0.8)';
        ctx.lineWidth = Math.max(1.2, r * 0.04);
        ctx.stroke();
      }
    }
  }
  // Handle: gooseneck + grip in the stone's handle colour.
  ctx.beginPath();
  ctx.ellipse(cx, cy - r * 0.24, r * 0.36, r * 0.21, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#2c3542';
  ctx.fill();
  // Grip shape is part of the stone's identity: bar, knob or loop.
  ctx.fillStyle = def.handle || '#e8edf2';
  ctx.strokeStyle = def.handle || '#e8edf2';
  if (def.grip === 'knob') {
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.36, r * 0.17, 0, Math.PI * 2);
    ctx.fill();
  } else if (def.grip === 'loop') {
    ctx.lineWidth = Math.max(2.5, r * 0.09);
    ctx.beginPath();
    ctx.ellipse(cx, cy - r * 0.36, r * 0.24, r * 0.15, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else { // bar
    ctx.beginPath();
    ctx.ellipse(cx, cy - r * 0.34, r * 0.34, r * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.08, cy - r * 0.38, r * 0.12, r * 0.05, -0.3, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fill();
}

function drawStones(ctx, world) {
  const sorted = [...world.stones].filter((s) => s.live).sort((a, b) => b.y - a.y);
  const labels = [];
  for (const s of sorted) {
    const p = project(s.x, s.y);
    const r = SHEET.stoneR * p.scale * 1.65;
    // Motion streaks behind a travelling stone.
    const speed = Math.hypot(s.vx || 0, s.vy || 0);
    if (speed > 1.1) {
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineCap = 'round';
      for (const off of [-0.5, 0, 0.5]) {
        ctx.lineWidth = Math.max(1.6, r * 0.09);
        ctx.beginPath();
        ctx.moveTo(p.x + off * r * 0.8, p.y + r * 0.3);
        ctx.lineTo(p.x + off * r * 0.8 - (s.vx / speed) * r * 1.7, p.y + r * 0.3 + (s.vy / speed) * r * 1.15);
        ctx.stroke();
      }
      ctx.lineCap = 'butt';
    }
    drawStoneBody(ctx, s.def, s.team, p.x, p.y, r, world.wearOf(s.def.name));
    if (r > 12) {
      const size = Math.max(16, Math.min(23, r * 0.78));
      const wearTag = world.wearLabel(s.def.name);
      // Long tags only where they earn it: the moving stone, or damage.
      const showTag = wearTag === 'CHIPPED' || wearTag === 'BATTERED'
        || (world.moving === s && wearTag !== 'FRESH' && wearTag !== 'MARKED');
      const label = showTag ? `${s.def.name} · ${wearTag}` : s.def.name;
      ctx.font = `800 ${size}px ${FONT_UI}`;
      // Priority decides who keeps a label in a crowded house: the moving
      // stone, damaged granite and shot stone always speak; quiet stones
      // in a pile go unlabelled rather than stacking text on text.
      const distTee = Math.hypot(s.x, s.y - SHEET.teeY);
      const priority = (world.moving === s ? 100 : 0)
        + (wearTag === 'CHIPPED' || wearTag === 'BATTERED' ? 80 : 0)
        + (distTee <= SHEET.houseR ? 60 - distTee * 12 : 0)
        + (s.guard ? 35 : 0);
      labels.push({
        name: label, team: s.team, size, priority,
        w: ctx.measureText(label).width + 16, h: size * 1.42,
        x: p.x, y: p.y - r - size * 0.85, sx: p.x, sy: p.y - r * 0.8,
      });
    }
  }
  // Nudge labels off the impact starburst first, then resolve overlaps.
  if (world.impact && world.time - world.impact.at < 0.7) {
    const ip = project(world.impact.x, world.impact.y);
    for (const l of labels) {
      if (Math.abs(l.x - ip.x) < l.w / 2 + 16 && Math.abs(l.y - ip.y) < 34) {
        l.x += l.x < VIEW.width / 2 ? -64 : 64;
        l.y -= 38;
      }
    }
  }
  // Resolve label overlaps by pushing boxes apart vertically (leader lines
  // reconnect any label that had to move).
  for (let pass = 0; pass < 28; pass += 1) {
    let moved = false;
    for (let i = 0; i < labels.length; i += 1) {
      for (let j = i + 1; j < labels.length; j += 1) {
        const a = labels[i]; const b = labels[j];
        const overlapX = (a.w + b.w) / 2 - Math.abs(a.x - b.x);
        const overlapY = (a.h + b.h) / 2 + 3 - Math.abs(a.y - b.y);
        if (overlapX > 0 && overlapY > 0) {
          const push = overlapY / 2 + 1;
          if (a.y <= b.y) { a.y -= push; b.y += push; } else { a.y += push; b.y -= push; }
          const pushX = Math.min(overlapX / 1.6, 42);
          if (a.x <= b.x) { a.x -= pushX; b.x += pushX; } else { a.x += pushX; b.x -= pushX; }
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  // Greedy declutter: highest priority first; a low-priority label that
  // still overlaps an accepted one is hidden, not stacked.
  const accepted = [];
  for (const l of [...labels].sort((a, b) => b.priority - a.priority)) {
    const clash = accepted.some((a) => Math.abs(a.x - l.x) < (a.w + l.w) / 2 - 14
      && Math.abs(a.y - l.y) < (a.h + l.h) / 2 - 6);
    if (clash && l.priority < 70) { l.hidden = true; continue; }
    accepted.push(l);
  }
  world.debugLabels = {
    shown: labels.filter((l) => !l.hidden).length,
    hidden: labels.filter((l) => l.hidden).length,
  };
  for (const l of labels) {
    if (l.hidden) continue;
    l.y = Math.max(204, l.y);
    l.x = Math.max(170, Math.min(1110, l.x));
    if (Math.abs(l.y - (l.sy - l.size * 0.85)) > 8) {
      ctx.strokeStyle = 'rgba(20,30,45,0.65)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(l.x, l.y + l.h / 2);
      ctx.lineTo(l.sx, l.sy);
      ctx.stroke();
    }
    panel(ctx, l.x - l.w / 2, l.y - l.h / 2, l.w, l.h,
      l.team === 0 ? 'rgba(140,35,25,0.94)' : 'rgba(22,62,110,0.94)', 'rgba(255,255,255,0.4)');
    text(ctx, l.name, l.x, l.y + 1, l.size, '#ffffff');
  }
  // Impact starburst on a hard hit.
  if (world.impact && world.time - world.impact.at < 0.7) {
    const p = project(world.impact.x, world.impact.y);
    const age = world.time - world.impact.at;
    const R = (0.35 + age * 0.9) * p.scale;
    ctx.strokeStyle = `rgba(255,220,120,${0.95 - age * 1.2})`;
    ctx.lineWidth = Math.max(2, 0.05 * p.scale);
    ctx.lineCap = 'round';
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + 0.4;
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(a) * R * 0.45, p.y + Math.sin(a) * R * 0.3);
      ctx.lineTo(p.x + Math.cos(a) * R, p.y + Math.sin(a) * R * 0.66);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }
}

function drawBrush(ctx, world) {
  // Brush trail: elongated polished smears, fading.
  for (const p of world.phase === PHASE_SLIDE ? world.trail : []) {
    const q = project(p.x, p.y);
    const a = Math.max(0, 0.17 - p.age * 0.13);
    ctx.beginPath();
    ctx.ellipse(q.x, q.y, Math.min(52, 0.34 * q.scale), Math.min(20, 0.13 * q.scale), 0, 0, Math.PI * 2);
    ctx.fillStyle = p.team === 0 ? `rgba(255,214,170,${a})` : `rgba(170,214,255,${a})`;
    ctx.fill();
  }
  if (!world.brush.active || !world.moving) return;
  const b = world.brush;
  // The polish being deposited, visible as it lands: a glossy cyan
  // smear under the brush, brighter the fresher the crew's legs.
  const bp = project(b.x, b.y - 0.35);
  ctx.beginPath();
  ctx.ellipse(bp.x, bp.y, Math.min(96, 0.62 * bp.scale), Math.min(30, 0.19 * bp.scale), 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(64,190,255,${0.16 + 0.3 * Math.min(1.1, b.power || 1)})`;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(bp.x, bp.y, Math.min(46, 0.3 * bp.scale), Math.min(15, 0.1 * bp.scale), 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(225,250,255,0.5)';
  ctx.fill();
  const crew = (b.crew && b.crew.length) ? b.crew
    : world.crewFor(b.team).slice(0, b.count || 1).map((c) => ({
      ...c, side: c.slot === 0 ? -1 : 1, dx: c.slot === 0 ? -0.88 : 0.88, dy: 0.25 - c.slot * 0.55,
    }));
  for (const c of crew) {
    const p = project(b.x + c.dx, b.y + c.dy);
    const h = 1.74 * p.scale;
    // Tired sweepers visibly labour: slower brush, deeper lean cycle.
    const pace = 0.55 + 0.45 * c.stamina;
    drawPerson(ctx, p.x, p.y, h, c.outfit, 'sweep', -c.side, world.time * pace + c.slot * 0.37);
    // Name + legs over each sweeper — who is spending what.
    const label = c.name;
    ctx.font = `800 17px ${FONT_UI}`;
    const w = Math.max(64, ctx.measureText(label).width + 22);
    const lx = Math.max(w / 2 + 8, Math.min(VIEW.width - w / 2 - 8,
      p.x + c.side * (w / 2 + 40)));
    const ly = Math.max(210, Math.min(VIEW.height - 150, p.y - h * 0.58));
    panel(ctx, lx - w / 2, ly - 17, w, 42,
      b.team === 0 ? 'rgba(120,28,18,0.94)' : 'rgba(16,52,96,0.94)', 'rgba(255,255,255,0.45)');
    text(ctx, label, lx, ly - 4, 17, '#ffffff');
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(lx - w / 2 + 8, ly + 9, w - 16, 7);
    ctx.fillStyle = c.stamina > 0.55 ? '#8fe3a8' : c.stamina > 0.3 ? '#f2c94c' : '#ff8a7a';
    ctx.fillRect(lx - w / 2 + 8, ly + 9, (w - 16) * Math.max(0, Math.min(1, c.stamina)), 7);
  }
  // Ice spray off the brush heads, thicker with fresher legs.
  const rand = makeRandom(Math.floor(world.time * 24));
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  const spray = Math.round(8 + 12 * Math.min(1.1, b.power || 1));
  for (let i = 0; i < spray; i += 1) {
    const q = project(b.x + (rand() - 0.5) * 0.9, b.y - rand() * 0.5);
    ctx.beginPath();
    ctx.arc(q.x, q.y - rand() * 0.22 * q.scale, Math.max(1, 0.02 * q.scale), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** The two skips at the house: opponent calling the line, your vice watching. */
/** Roads from earlier ends, ghost-labelled on the ice with builder and
 *  end — the memory is signed, so riding it is a named theft. */
function drawRoadLabels(ctx, world) {
  if (world.phase === PHASE_END || world.phase === PHASE_OVER) return;
  const seen = new Set();
  const roads = [...world.roadMemory]
    .filter((r) => world.laneRoadMetres(r.lane) >= 8)
    .sort((a, b) => b.cells - a.cells)
    .filter((r) => {
      // One signed label per team: neighbouring lane buckets of the
      // same road must not sign it twice.
      if (seen.has(r.team)) return false;
      seen.add(r.team);
      return true;
    })
    .slice(0, 2);
  roads.forEach((road, i) => {
    // Aim zoom + panel own the foreground; AI cup panel owns the left.
    const y = world.phase === PHASE_AIM ? 32.5 - i * 2.6
      : world.phase === PHASE_AI ? 27 - i * 3.4 : 25.5 - i * 4.2;
    const p = project(road.lane, y);
    if (p.y < 150 || p.y > VIEW.height - 60) return;
    const who = road.team === 0 ? 'YOUR' : `${world.opponent.team}'S`;
    const label = `${who} END-${road.end} ROAD · ${world.laneRoadMetres(road.lane)}M`;
    ctx.font = `800 18px ${FONT_UI}`;
    const w = ctx.measureText(label).width + 30;
    // Chip sits beside its lane, leader tick onto the polish itself.
    const side = world.phase === PHASE_AI ? 1 : (road.lane <= 0 ? -1 : 1);
    // Chips hug the boards, clear of sweepers and the stone; the
    // leader line does the pointing.
    const lx = side < 0 ? w / 2 + 18 : VIEW.width - w / 2 - 18;
    const ly = Math.max(196, Math.min(VIEW.height - 90, p.y));
    ctx.strokeStyle = road.team === 0 ? 'rgba(255,170,140,0.9)' : 'rgba(140,220,255,0.9)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(lx - side * w / 2, ly);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    panel(ctx, lx - w / 2, ly - 20, w, 40,
      road.team === 0 ? 'rgba(90,26,18,0.92)' : 'rgba(14,44,80,0.92)',
      road.team === 0 ? 'rgba(255,170,140,0.8)' : 'rgba(140,220,255,0.8)');
    text(ctx, label, lx, ly + 1, 18, '#ffffff');
  });
}

function drawSkips(ctx, world) {
  const opp = world.opponent;
  const rp = project(3.32, 33.0);
  drawPerson(ctx, rp.x, rp.y, 1.78 * rp.scale, opp.outfit, 'call', -1, world.time);
  const label = opp.name;
  ctx.font = `800 17px ${FONT_UI}`;
  const w = ctx.measureText(label).width + 18;
  panel(ctx, rp.x - w / 2 + 10, rp.y + 8, w, 27,
    'rgba(22,62,110,0.94)', 'rgba(255,255,255,0.4)');
  text(ctx, label, rp.x + 10, rp.y + 22, 17, '#ffffff');
  const lp = project(-3.32, 33.0);
  drawPerson(ctx, lp.x, lp.y, 1.74 * lp.scale, PLAYER_OUTFIT, 'watch', 1, world.time);
}

// ---- HUD --------------------------------------------------------------------

function ordinal(n) {
  return `${n}${['TH', 'ST', 'ND', 'RD'][n] || 'TH'}`;
}

/** Cup standings rows, big type. With showMove, each row carries its
 *  table movement this end (▲2 / ▼1 / —) from the scored end's ledger. */
function drawStandings(ctx, world, x, y, w, rowH = 34, fontSize = 21, showMove = false) {
  const table = world.standings();
  const cupMove = showMove && world.lastEndSummary ? world.lastEndSummary.cupMove : null;
  table.forEach((e, i) => {
    const ry = y + i * rowH;
    const isYou = e.team === 'YOU';
    const isOpp = e.team === world.opponent.team;
    if (isYou || isOpp) {
      panel(ctx, x, ry - rowH / 2 + 2, w, rowH - 3,
        isYou ? 'rgba(140,35,25,0.92)' : 'rgba(22,62,110,0.92)', 'rgba(255,255,255,0.35)');
    }
    text(ctx, `${i + 1}`, x + 24, ry + 1, fontSize, '#f2c94c');
    text(ctx, e.name, x + 52, ry + 1, fontSize, '#ffffff', 'left');
    if (cupMove && cupMove[e.team]) {
      const mv = cupMove[e.team].move;
      text(ctx, mv > 0 ? `▲${mv}` : mv < 0 ? `▼${-mv}` : '—',
        x + w - 122, ry + 1, fontSize - 3,
        mv > 0 ? '#8fe3a8' : mv < 0 ? '#ffb3a3' : '#8fa3ba');
    }
    if (e.delta > 0) text(ctx, `+${e.delta}`, x + w - 78, ry + 1, fontSize - 2, '#8fe3a8');
    text(ctx, `${e.pts}`, x + w - 30, ry + 1, fontSize + 2, '#ffffff');
  });
  return y + table.length * rowH;
}

/** Fit one line into a width by shrinking, never by clipping. */
function fitText(ctx, str, x, y, maxW, size, colour, align = 'left', weight = 700) {
  let s = size;
  ctx.font = `${weight} ${s}px ${FONT_UI}`;
  while (ctx.measureText(str).width > maxW && s > 14) {
    s -= 1;
    ctx.font = `${weight} ${s}px ${FONT_UI}`;
  }
  text(ctx, str, x, y, s, colour, align, FONT_UI, weight);
  return s;
}

/**
 * Stone condition table: all twelve named stones, yours and theirs,
 * with the one word the granite has earned. Chips gold, polish green.
 */
function drawStoneTable(ctx, world, x, y, w) {
  const labelW = 86;
  const chipW = (w - labelW - 5 * 6) / 6;
  for (let team = 0; team < 2; team += 1) {
    const ry = y + team * 46;
    text(ctx, team === 0 ? 'YOURS' : world.opponent.team, x + labelW / 2, ry + 20,
      18, team === 0 ? '#ff8a7a' : '#8fc3f2');
    for (let i = 0; i < 6; i += 1) {
      const def = STONES[team * 6 + i];
      const label = world.wearLabel(def.name);
      const cx = x + labelW + i * (chipW + 6);
      const border = label === 'CHIPPED' || label === 'BATTERED' ? '#f2c94c'
        : label === 'POLISHED' ? '#8fe3a8' : 'rgba(255,255,255,0.22)';
      panel(ctx, cx, ry, chipW, 40,
        team === 0 ? 'rgba(90,26,18,0.9)' : 'rgba(18,48,86,0.9)', border);
      // The stone itself, small: band mark, grip and marks included.
      drawStoneBody(ctx, def, team, cx + 24, ry + 22, 17, world.wearOf(def.name));
      text(ctx, def.name, cx + chipW / 2 + 14, ry + 13, 16, '#ffffff');
      text(ctx, label, cx + chipW / 2 + 14, ry + 30, 14,
        label === 'CHIPPED' || label === 'BATTERED' ? '#ffd98a'
          : label === 'POLISHED' ? '#8fe3a8' : '#aebfd2');
    }
  }
  return y + 92;
}

/** Last ledger entries, one named consequence per line. */
function drawLedger(ctx, world, x, y, w, count = 2, fontSize = 20) {
  const entries = world.ledger.slice(-count);
  entries.forEach((e, i) => {
    const ry = y + i * (fontSize + 12);
    text(ctx, `E${e.end}`, x + 22, ry, fontSize - 2, '#f2c94c');
    let title = e.title;
    ctx.font = `700 ${fontSize}px ${FONT_UI}`;
    if (ctx.measureText(title).width > w - 64) {
      while (ctx.measureText(`${title}…`).width > w - 64 && title.length > 8) title = title.slice(0, -1);
      title = `${title.trimEnd()}…`;
    }
    text(ctx, title, x + 52, ry, fontSize, e.team === 0 ? '#ffb3a3' : '#a8d2f5', 'left');
  });
  return y + entries.length * (fontSize + 12);
}

const RINK_SHORT = ['WAREHOUSE', 'FROZEN LAKE', 'NIGHT MKT', 'GRANARY',
  'HARBOUR', 'CHAPEL', 'FOUNDRY', 'LONG HOUSE'];

/**
 * The champion path as a drawn ladder: eight mini houses, the skip waiting
 * at each, YOU on the current rink, ticks behind you, locks ahead.
 */
function drawBracket(ctx, world, x, y, w, h, cols = 8, names = true, anim = null) {
  const rows = Math.ceil(RINKS.length / cols);
  const cellW = w / cols;
  const cellH = h / rows;
  for (let row = 0; row < rows; row += 1) {
    const cy = y + row * cellH + cellH * 0.34;
    ctx.strokeStyle = 'rgba(242,201,76,0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + cellW / 2, cy);
    ctx.lineTo(x + w - cellW / 2, cy);
    ctx.stroke();
  }
  RINKS.forEach((rink, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cx = x + col * cellW + cellW / 2;
    const cy = y + row * cellH + cellH * 0.34;
    const r = Math.min(cellW * 0.32, cellH * 0.3, 40);
    const done = world.cup.champion || i < world.rinkIndex
      || (anim && i === anim.from && anim.p > 0.55);
    const current = !world.cup.champion && i === world.rinkIndex && !anim;
    ctx.save();
    if (!done && !current) ctx.globalAlpha = 0.45;
    if (current || (anim && i === anim.to)) {
      const pulse = anim && i === anim.to ? 1 + Math.sin(world.time * 6) * 0.14 : 1;
      ctx.beginPath();
      ctx.arc(cx, cy, (r + 9) * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = '#f2c94c';
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = rink.banner; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.66, 0, Math.PI * 2);
    ctx.fillStyle = '#f4f7fa'; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = '#c0392b'; ctx.fill();
    text(ctx, String(i + 1), cx, cy + 1, Math.max(15, r * 0.62), '#ffffff');
    if (done) text(ctx, '✓', cx + r * 0.85, cy - r * 0.8, 24, '#8fe3a8');
    if (current) {
      if (cellH < 90) {
        // Small bracket (cup panel): the tag sits on the house itself —
        // beside it covered the next house, above it covered the row
        // above's skip label (the old AHL overlap).
        panel(ctx, cx - 23, cy - 11, 46, 22, 'rgba(140,35,25,0.97)', '#f2c94c');
        text(ctx, 'YOU', cx, cy + 1, 15, '#ffffff');
      } else {
        // Tag hugs the house top so it clears the panel header and
        // the neighbouring skip labels.
        panel(ctx, cx - 34, cy - r - 12, 68, 26, 'rgba(140,35,25,0.97)', '#f2c94c');
        text(ctx, 'YOU', cx, cy - r + 2, 17, '#ffffff');
      }
    }
    const skip = OPPONENTS[Math.min(i, OPPONENTS.length - 1)].team;
    if (names) {
      text(ctx, RINK_SHORT[i], cx, cy + r + 17, 17, current ? '#f2c94c' : '#d7e2ee');
      text(ctx, i === RINKS.length - 1 ? `${skip} ★` : skip, cx, cy + r + 39, 17, '#8fa3ba');
    } else if (current) {
      // The YOU ring reaches r+9; the skip label gets its own dark
      // backing below the ring instead of being struck through by it.
      panel(ctx, cx - 30, cy + r + 8, 60, 22, 'rgba(13,19,27,0.97)', 'rgba(242,201,76,0.6)');
      text(ctx, skip, cx, cy + r + 20, 15, '#f2c94c');
    } else {
      text(ctx, skip, cx, cy + r + 12, 15, '#aebfd2');
    }
    ctx.restore();
  });
  if (anim) {
    // The YOU tag travels the ladder to the newly unlocked rink.
    const cell = (i) => ({
      x: x + (i % cols) * cellW + cellW / 2,
      y: y + Math.floor(i / cols) * cellH + cellH * 0.34,
    });
    const a = cell(anim.from); const b = cell(anim.to);
    const e = anim.p < 0.5 ? 2 * anim.p * anim.p : 1 - ((-2 * anim.p + 2) ** 2) / 2;
    const tx = a.x + (b.x - a.x) * e;
    const ty = a.y + (b.y - a.y) * e - Math.sin(e * Math.PI) * 26;
    const r = Math.min(cellW * 0.32, cellH * 0.3, 40);
    panel(ctx, tx - 38, ty - r - 14, 76, 30, 'rgba(140,35,25,0.97)', '#f2c94c');
    text(ctx, 'YOU →', tx, ty - r + 2, 18, '#ffffff');
  }
}

/** Parallel matches on the other rinks: who is scoring while you play. */
function parallelRows(world) {
  if (world.cup.parallel && world.cup.parallel.length) return world.cup.parallel;
  const others = world.cup.entries.filter((e) => e.team !== 'YOU' && e.team !== world.opponent.team);
  const rows = [];
  for (let i = 0; i + 1 < others.length; i += 2) {
    rows.push({
      a: others[i].team, b: others[i + 1].team, aPts: 0, bPts: 0,
      rink: RINKS[(world.rinkIndex + 1 + i / 2) % RINKS.length].name,
    });
  }
  if (others.length % 2 === 1) {
    rows.push({ a: others[others.length - 1].team, b: 'BYE', aPts: 0, bPts: 0, rink: 'scouting' });
  }
  return rows;
}

function rinkShort(fullName) {
  const i = RINKS.findIndex((r) => r.name === fullName);
  return i >= 0 ? RINK_SHORT[i] : fullName;
}

function drawParallel(ctx, world, x, y, w, rowH = 32, fontSize = 19) {
  parallelRows(world).forEach((m, i) => {
    const ry = y + i * rowH;
    const label = m.b === 'BYE' ? `${m.a} — BYE` : `${m.a} ${m.aPts}–${m.bPts} ${m.b}`;
    text(ctx, label, x, ry, fontSize, '#ffffff', 'left');
    text(ctx, rinkShort(m.rink), x + w, ry, fontSize - 3, '#8fa3ba', 'right', FONT_UI, 600);
  });
}

function drawTopBar(ctx, world) {
  const opp = world.opponent;
  panel(ctx, 24, 16, VIEW.width - 48, 76, 'rgba(13,19,27,0.96)');
  text(ctx, 'YOU', 118, 42, 27, '#ff8a7a');
  text(ctx, String(world.score[0]), 118, 74, 31, '#ffffff');
  text(ctx, opp.team, VIEW.width - 118, 42, 27, '#8fc3f2');
  text(ctx, String(world.score[1]), VIEW.width - 118, 74, 31, '#ffffff');
  // The named duel of this end is the headline — road ownership, live.
  const duel = world.duelState();
  let duelSize = 27;
  ctx.font = `800 ${duelSize}px ${FONT_UI}`;
  while (ctx.measureText(duel.title).width > 560 && duelSize > 20) {
    duelSize -= 1;
    ctx.font = `800 ${duelSize}px ${FONT_UI}`;
  }
  text(ctx, duel.title, VIEW.width / 2, 37, duelSize,
    duel.team === 0 ? '#ffb3a3' : duel.team === 1 ? '#8fc3f2' : '#ffffff');
  const hammerTeam = world.hammer === 0 ? 'YOUR HAMMER' : `${opp.team} HAMMER`;
  const rematches = world.rematchCount ? world.rematchCount() : 0;
  const finalTag = world.rinkIndex >= RINKS.length - 1 ? 'THE FINAL · ' : '';
  const rematchTag = rematches > 0
    ? ` · REMATCH ${rematches + 1} +${Math.min(6, rematches * 2)}%` : '';
  const subLine = `${finalTag}END ${Math.min(world.end, world.endsTotal)} OF ${world.endsTotal} · ${hammerTeam} · TABLE ${ordinal(world.cupPosition())} OF 7 · RINK ${world.rinkIndex + 1}/8${rematchTag}`;
  let subSize = 19;
  ctx.font = `700 ${subSize}px ${FONT_UI}`;
  while (ctx.measureText(subLine).width > 596 && subSize > 15) {
    subSize -= 1;
    ctx.font = `700 ${subSize}px ${FONT_UI}`;
  }
  text(ctx, subLine, VIEW.width / 2, 74, subSize, '#f2c94c');
  for (let team = 0; team < 2; team += 1) {
    const left = MATCH.stonesPerEnd - world.thrown[team];
    const baseX = team === 0 ? 215 : VIEW.width - 215;
    for (let i = 0; i < MATCH.stonesPerEnd; i += 1) {
      ctx.beginPath();
      ctx.arc(baseX + (team === 0 ? i : -i) * 27, 48, 9.5, 0, Math.PI * 2);
      ctx.fillStyle = i < left ? (team === 0 ? '#c0392b' : '#1f5fa8') : 'rgba(255,255,255,0.18)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
}

/** One banner queue. Aim phase: top (panel owns the bottom). Otherwise a
 *  lower-third over the empty foreground ice, clear of the house. */
function drawBanner(ctx, world) {
  if (!world.banner || world.phase === PHASE_END) return;
  const { title, sub, team, kind, quote, audit } = world.banner;
  const callout = kind === 'callout';
  // During the opponent's turn the cup table owns the left side, so the
  // banner shifts right instead of stacking over it. While your stone
  // slides, the HOLD TO SWEEP button owns the bottom right — the banner
  // (audit line included) must end before it, never slide under it.
  const sweepOwned = world.phase === PHASE_SLIDE && world.moving && world.moving.team === 0;
  const centre = world.phase === PHASE_AI ? 806 : sweepOwned ? 472 : VIEW.width / 2;
  const maxW = world.phase === PHASE_AI ? 720 : sweepOwned ? 800
    : world.phase === PHASE_AIM ? 640 : 800; // aim: chip left, weight right
  const rightLimit = sweepOwned ? 948 : world.phase === PHASE_AIM ? 1124 : VIEW.width - 16;
  let titleSize = 37;
  ctx.font = `800 ${titleSize}px ${FONT_UI}`;
  while (ctx.measureText(title).width > maxW && titleSize > 26) {
    titleSize -= 2;
    ctx.font = `800 ${titleSize}px ${FONT_UI}`;
  }
  const titleW = ctx.measureText(title).width;
  let subSize = 21;
  ctx.font = `600 ${subSize}px ${FONT_UI}`;
  while (ctx.measureText(sub).width > maxW + 20 && subSize > 18) {
    subSize -= 1;
    ctx.font = `600 ${subSize}px ${FONT_UI}`;
  }
  const subW = ctx.measureText(sub).width;
  const quoteText = callout && quote ? `\u201c${quote}\u201d — ${world.opponent.name}` : '';
  ctx.font = `italic 600 20px ${FONT}`;
  const quoteW = quoteText ? ctx.measureText(quoteText).width : 0;
  // The miss-audit rides inside the same banner — one queue, one box,
  // forecast vs actual under the consequence it explains. It wraps at
  // its own dash into two lines at full size instead of shrinking
  // into microtext: forecast/actual first, cause and profit second.
  let auditLines = [];
  let auditSize = 19;
  if (audit) {
    const cut = audit.indexOf(' \u2014 ');
    auditLines = cut > 0 ? [audit.slice(0, cut), audit.slice(cut + 3)] : [audit];
    ctx.font = `800 ${auditSize}px ${FONT_UI}`;
    while (Math.max(...auditLines.map((l) => ctx.measureText(l).width)) > maxW
      && auditSize > 16) {
      auditSize -= 1;
      ctx.font = `800 ${auditSize}px ${FONT_UI}`;
    }
  }
  const auditW = audit
    ? Math.max(...auditLines.map((l) => ctx.measureText(l).width)) : 0;
  const leftLimit = world.phase === PHASE_AIM ? 404 : 16; // ice-report chip owns top-left
  const w = Math.min(rightLimit - leftLimit,
    Math.max(titleW, subW, quoteW, auditW, 440) + (callout ? 118 : 60));
  const x = Math.max(leftLimit, Math.min(rightLimit - w, centre - w / 2));
  const h = (callout && quote ? 108 : 88) + (audit ? auditLines.length * 27 + 8 : 0);
  const y = world.phase === PHASE_AIM || world.phase === PHASE_AI ? 104
    : VIEW.height - 132 - (audit ? auditLines.length * 27 - 22 : 0);
  panel(ctx, x, y, w, h, team === 2 ? 'rgba(46,58,72,0.97)' : team === 0 ? 'rgba(120,28,18,0.95)' : 'rgba(16,52,96,0.95)',
    callout ? '#f2c94c' : 'rgba(255,255,255,0.45)');
  const tx = x + w / 2 + (callout ? 34 : 0);
  if (callout) {
    // Speech chip: the skip's face-mark beside their named act.
    const ax = x + 44; const ay = y + h / 2;
    ctx.beginPath(); ctx.arc(ax, ay, 27, 0, Math.PI * 2);
    ctx.fillStyle = world.opponent.outfit.coat; ctx.fill();
    ctx.strokeStyle = '#f2c94c'; ctx.lineWidth = 3; ctx.stroke();
    const initials = world.opponent.name.split(' ')
      .map((part) => part[0]).slice(0, 2).join('');
    text(ctx, initials, ax, ay + 1, 21, '#ffffff');
  }
  if (callout && quote) {
    text(ctx, title, tx, y + 27, Math.min(titleSize, 33), '#ffffff');
    text(ctx, quoteText, tx, y + 59, 20, '#f2c94c', 'center', FONT, 600);
    text(ctx, sub, tx, y + 87, Math.min(subSize, 20), '#ffe9c9', 'center', FONT_UI, 600);
  } else {
    text(ctx, title, tx, y + 31, titleSize, '#ffffff');
    text(ctx, sub, tx, y + 64, subSize, '#ffe9c9', 'center', FONT_UI, 600);
  }
  auditLines.forEach((line, i) => {
    text(ctx, line, tx, y + h - 14 - (auditLines.length - 1 - i) * 27,
      auditSize, '#ffd98a', 'center', FONT_UI, 800);
  });
}

/** The cup while the opponent thinks: table, parallel rinks, bracket, ledger. */
function drawCupPanel(ctx, world) {
  if (world.phase !== PHASE_AI) return;
  const x = 20; const y = 104; const w = 336;
  panel(ctx, x, y, w, 640, 'rgba(13,19,27,0.95)');
  text(ctx, 'LONG HOUSE CUP', x + w / 2, y + 30, 25, '#f2c94c', 'center', FONT, 700);
  text(ctx, `rink ${world.rinkIndex + 1} of 8 · next: ${world.nextRink().name}`,
    x + w / 2, y + 60, 17, '#aebfd2', 'center', FONT_UI, 600);
  drawStandings(ctx, world, x + 12, y + 84, w - 24, 29, 20);
  const ly = y + 84 + 7 * 29 + 12;
  text(ctx, 'ELSEWHERE THIS END', x + 24, ly, 17, '#8fa3ba', 'left');
  drawParallel(ctx, world, x + 24, ly + 26, w - 48, 26, 19);
  const by = ly + 26 + 3 * 26 + 10;
  text(ctx, 'CHAMPION PATH', x + 24, by, 17, '#8fa3ba', 'left');
  drawBracket(ctx, world, x + 14, by + 10, w - 28, 116, 4, false);
  const sy = by + 10 + 116 + 12;
  drawLedger(ctx, world, x + 4, sy + 14, w - 12, 1, 18);
  // The last stone's miss-audit, wrapped inside this same panel —
  // forecast vs actual while the next skip reads the ice.
  if (world.lastAudit && world.lastAudit.end === world.end) {
    const parts = world.lastAudit.line.split(' · ');
    const lines = [parts[0], parts.slice(1).join(' · ')];
    lines.forEach((line, i) => {
      fitText(ctx, line, x + 24, sy + 42 + i * 23, w - 48, 17, '#ffd98a', 'left', 800);
    });
  }
}

/**
 * End of an end, as a named ledger: the duel it was fought under, the
 * shot that decided it, roads built/stolen/refused/blocked by name,
 * the biggest hit and biggest miss, all twelve stones' condition, and
 * the cup table moving — genre currency, never a generic grade.
 */
function drawEndPanel(ctx, world) {
  if (world.phase !== PHASE_END || !world.lastEndSummary) return;
  const s = world.lastEndSummary;
  const opp = world.opponent;
  const w = 880; const h = 648;
  const x = VIEW.width / 2 - w / 2; const y = 104;
  panel(ctx, x, y, w, h, 'rgba(13,19,27,0.985)', 'rgba(242,201,76,0.55)');
  text(ctx, s.title, VIEW.width / 2, y + 38, 42, s.team === 0 ? '#ff8a7a' : '#8fc3f2', 'center', FONT, 700);
  text(ctx, s.sub, VIEW.width / 2, y + 72, 21, '#d7e2ee', 'center', FONT_UI, 600);
  if (s.duel) {
    fitText(ctx, s.duel.title, VIEW.width / 2, y + 100, w - 120, 22, '#f2c94c', 'center', 800);
  }
  // SHOT OF THE END: the named throw that decided it, from real events,
  // with the final house as a mini diagram beside it.
  if (s.highlight) {
    const hy = y + 116;
    panel(ctx, x + 36, hy, w - 72, 80, s.highlight.team === 0 ? 'rgba(90,26,18,0.95)' : 'rgba(18,48,86,0.95)',
      'rgba(242,201,76,0.8)');
    text(ctx, '★ SHOT OF THE END', x + 60, hy + 24, 18, '#f2c94c', 'left', FONT_UI, 800);
    fitText(ctx, s.highlight.title, x + 60, hy + 54, w - 320, 26, '#ffffff', 'left', 800);
    const cx = x + w - 118; const cy = hy + 40; const R = 37;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fillStyle = '#1f5fa8'; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.67, 0, Math.PI * 2); ctx.fillStyle = '#f4f7fa'; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.34, 0, Math.PI * 2); ctx.fillStyle = '#c0392b'; ctx.fill();
    for (const st of s.house || []) {
      const px = cx + Math.max(-1.15, Math.min(1.15, st.x / (SHEET.houseR + 0.4))) * R;
      const py = cy - Math.max(-1.15, Math.min(1.15, (st.y - SHEET.teeY) / (SHEET.houseR + 0.4))) * R;
      ctx.beginPath(); ctx.arc(px, py, 8, 0, Math.PI * 2);
      ctx.fillStyle = st.team === 0 ? '#c0392b' : '#1f5fa8'; ctx.fill();
      ctx.strokeStyle = st.name === s.shotName ? '#f2c94c' : '#ffffff';
      ctx.lineWidth = st.name === s.shotName ? 3.5 : 1.6; ctx.stroke();
    }
    text(ctx, 'final house', cx, hy + 72, 15, '#aebfd2', 'center', FONT_UI, 600);
  }
  const gy = y + 216;
  text(ctx, 'LONG HOUSE CUP — MOVEMENT', x + 216, gy, 21, '#f2c94c', 'center', FONT, 700);
  drawStandings(ctx, world, x + 36, gy + 32, 360, 27, 19, true);
  text(ctx, 'ROAD LEDGER', x + 636, gy, 21, '#f2c94c', 'center', FONT, 700);
  const roads = s.roads || { built: [0, 0], stolen: [0, 0], refused: [0, 0], blocked: [0, 0], acts: [] };
  const actLine = (kind, verb) => {
    const acts = roads.acts.filter((a) => a.kind === kind);
    if (!acts.length) return null;
    if (acts.length === 1) {
      const a = acts[0];
      return `${a.name} ${verb}${a.builtEnd ? ` end-${a.builtEnd}` : ''} (${a.metres} m)`;
    }
    // Several acts of one kind: names together, metres totalled —
    // never a line that has to shrink into illegibility.
    const names = [...new Set(acts.map((a) => a.name))].join(' + ');
    const metres = kind === 'refused'
      ? Math.max(...acts.map((a) => a.metres))
      : acts.reduce((sum, a) => sum + a.metres, 0);
    return `${names} ${verb} ${acts.length} times (${metres} m)`;
  };
  const roadRows = [
    ['built', `you ${roads.built[0]} m — ${opp.team} ${roads.built[1]} m`],
    ['stolen', actLine('stolen', 'rode') || `you ${roads.stolen[0]} — ${opp.team} ${roads.stolen[1]}`],
    ['refused', actLine('refused', 'refused') || 'nobody — every road was ridden'],
    ['blocked', actLine('blocked', 'guarded') || 'no guard planted on a road'],
  ];
  if (s.biggestHit) {
    roadRows.push(['biggest hit',
      `${s.biggestHit.hitter} → ${s.biggestHit.victim} · ${s.biggestHit.speed.toFixed(1)} m/s`]);
  }
  if (s.biggestMiss) {
    roadRows.push(['biggest miss',
      `${s.biggestMiss.name} ${Math.abs(s.biggestMiss.deltaY).toFixed(1)} m ${s.biggestMiss.deltaY >= 0 ? 'long' : 'short'} of forecast`]);
  }
  const ice = world.iceReport();
  roadRows.push(['ice report',
    `rough ${ice.roughPct}% · slick ${ice.slickPct}% · ${ice.roughenWord}`]);
  roadRows.forEach((row, i) => {
    const ry = gy + 30 + i * 29;
    text(ctx, row[0], x + 428, ry, 18, '#8fa3ba', 'left', FONT_UI, 600);
    fitText(ctx, row[1], x + w - 36, ry, 300, 19, '#ffffff', 'right', 800);
  });
  // All twelve stones, named, with the condition the match has given them.
  const ty = gy + 32 + 7 * 27 + 8;
  text(ctx, 'GRANITE LEDGER — STONE CONDITION', x + 36, ty, 18, '#f2c94c', 'left', FONT_UI, 800);
  drawStoneTable(ctx, world, x + 36, ty + 14, w - 72);
  // Parallel rinks as a scoreboard, not a footnote: three boxes, named skips.
  parallelRows(world).forEach((m, i) => {
    const bw = (w - 72 - 24) / 3;
    const bx = x + 36 + i * (bw + 12);
    panel(ctx, bx, y + h - 100, bw, 50, 'rgba(22,34,48,0.95)', 'rgba(255,255,255,0.25)');
    text(ctx, m.b === 'BYE' ? `${m.a} BYE` : `${m.a} ${m.aPts}–${m.bPts} ${m.b}`,
      bx + bw / 2, y + h - 86, 19, '#ffffff');
    text(ctx, rinkShort(m.rink), bx + bw / 2, y + h - 62, 17, '#8fa3ba', 'center', FONT_UI, 600);
  });
  const nextText = world.end >= world.endsTotal
    ? 'final count coming up'
    : `end ${world.end + 1} next · ICE: ${world.conditionLabel(world.end + 1)} · ${world.hammer === 0 ? 'your hammer' : `${opp.team} hammer`} · click to continue`;
  text(ctx, nextText, VIEW.width / 2, y + h - 24, 19, '#f2c94c', 'center', FONT_UI, 700);
}

export const ORDER_BUTTON = { x: 40, y: VIEW.height - 132, w: 586, h: 52 };
export const RESET_BUTTON = { x: 884, y: 140, w: 176, h: 46 };
export const RECORDS_BUTTON = { x: 220, y: 140, w: 196, h: 46 };
export const CONTRAST_BUTTON = { x: 1004, y: 600, w: 192, h: 38 };
export const PACE_BUTTONS = [
  { x: 250, y: 472, w: 380, h: 54 },
  { x: 650, y: 472, w: 380, h: 54 },
];

/** Road ghost replay: the last throw down this lane, drawn as a dotted
 *  trail with a translucent stone where it stopped, named by stone and
 *  end. Aim-phase only; toggle G. It reads the road back to you. */
function drawGhost(ctx, world) {
  if (world.phase !== PHASE_AIM) return;
  const g = world.ghostForAim ? world.ghostForAim() : null;
  if (!g) return;
  ctx.save();
  ctx.setLineDash([3, 11]);
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(20,40,60,0.55)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  g.path.forEach((pt, i) => {
    const q = project(pt.x, pt.y);
    if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
  });
  ctx.stroke();
  ctx.strokeStyle = g.team === 0 ? 'rgba(255,170,140,0.95)' : 'rgba(140,220,255,0.95)';
  ctx.lineWidth = 3.6;
  ctx.stroke();
  ctx.restore();
  const end = project(g.finalX, g.finalY);
  const r = Math.max(14, SHEET.stoneR * end.scale * 1.65);
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.beginPath();
  ctx.ellipse(end.x, end.y, r, r * 0.78, 0, 0, Math.PI * 2);
  ctx.fillStyle = g.team === 0 ? '#ff9a7a' : '#7ac8f2';
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.ellipse(end.x, end.y, r, r * 0.78, 0, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([7, 6]);
  ctx.stroke();
  ctx.setLineDash([]);
  // Label rides right of the house with a leader line — centred on the
  // ghost stone it stacked onto the house stone labels.
  const label = `GHOST: ${g.name} · END ${g.end} (G)`;
  ctx.font = `800 19px ${FONT_UI}`;
  const w = ctx.measureText(label).width + 30;
  const lx = Math.max(16, Math.min(985 - w, end.x + 64));
  const ly = Math.max(252, Math.min(452, end.y + 58));
  ctx.strokeStyle = 'rgba(140,220,255,0.8)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(lx, ly + 18);
  ctx.lineTo(end.x + r * 0.7, end.y);
  ctx.stroke();
  panel(ctx, lx, ly, w, 36, 'rgba(13,32,48,0.94)', 'rgba(140,220,255,0.8)');
  text(ctx, label, lx + w / 2, ly + 19, 19, '#cfeeff');
}

/** Cup records: the named numbers the cup remembers about you, big
 *  enough to read at a glance. Opened from title/over (V or button);
 *  persists with the cup, wiped by RESET CUP. */
function drawRecords(ctx, world) {
  if (!world.showRecords) return;
  const rec = world.cup.records || {};
  ctx.fillStyle = 'rgba(6,10,16,0.72)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const x = 170; const y = 104; const w = 940; const h = 584;
  panel(ctx, x, y, w, h, 'rgba(13,19,27,0.99)', 'rgba(242,201,76,0.7)');
  text(ctx, 'CUP RECORDS', VIEW.width / 2, y + 46, 46, '#f2c94c', 'center', FONT, 700);
  text(ctx, 'what the ice remembers about you', VIEW.width / 2, y + 86, 21, '#aebfd2', 'center', FONT, 400);
  const bt = rec.bestTakeout;
  const be = rec.biggestEnd;
  const rows = [
    ['BEST TAKEOUT', bt ? `${bt.name} REMOVED ${bt.n}` : '—',
      bt ? `${bt.victims.join(' + ')} · end ${bt.end} vs ${bt.opp}` : 'no removal yet'],
    ['ROADS YOU STOLE', `${rec.roadsStolen || 0}`, 'their polish, your stone'],
    ['GUARDS HELD', `${rec.guardsHeld || 0}`, 'still standing at the count'],
    ['BIGGEST END', be ? `${be.pts} POINTS` : '—',
      be ? `end ${be.end} vs ${be.opp}` : 'no scoring end yet'],
    ['CUP TITLES', `${rec.championCount || 0}`, 'Long House Cups raised'],
  ];
  rows.forEach((row, i) => {
    const ry = y + 150 + i * 74;
    if (i % 2 === 0) panel(ctx, x + 36, ry - 32, 520, 64, 'rgba(28,40,56,0.9)', 'rgba(255,255,255,0.14)');
    text(ctx, row[0], x + 60, ry - 12, 20, '#8fa3ba', 'left', FONT_UI, 800);
    text(ctx, row[1], x + 60, ry + 16, 30, '#ffffff', 'left', FONT_UI, 800);
    ctx.font = `800 30px ${FONT_UI}`;
    const valueW = ctx.measureText(row[1]).width;
    ctx.font = `600 18px ${FONT_UI}`;
    const detailW = ctx.measureText(row[2]).width;
    // Long value + long detail: detail moves up beside the label.
    if (valueW + detailW > 452) {
      text(ctx, row[2], x + 532, ry - 12, 18, '#aebfd2', 'right', FONT_UI, 600);
    } else {
      text(ctx, row[2], x + 532, ry + 14, 18, '#aebfd2', 'right', FONT_UI, 600);
    }
  });
  // Head-to-head against every skip, from your side.
  const hx = x + 596;
  text(ctx, 'HEAD-TO-HEAD', hx + 150, y + 128, 23, '#f2c94c', 'center', FONT, 700);
  text(ctx, 'W — L — T', hx + 150, y + 156, 18, '#8fa3ba');
  OPPONENTS.forEach((opp, i) => {
    const ry = y + 196 + i * 56;
    const hrec = (rec.headToHead || {})[opp.team] || { w: 0, l: 0, t: 0 };
    if (i % 2 === 0) panel(ctx, hx, ry - 24, 300, 48, 'rgba(28,40,56,0.9)', 'rgba(255,255,255,0.14)');
    text(ctx, opp.team, hx + 22, ry, 22, '#ffffff', 'left', FONT_UI, 800);
    text(ctx, `${hrec.w} — ${hrec.l} — ${hrec.t}`, hx + 278, ry, 24,
      hrec.w > hrec.l ? '#8fe3a8' : hrec.l > hrec.w ? '#ffb3a3' : '#ffffff', 'right', FONT_UI, 800);
  });
  text(ctx, 'V OR TAP TO CLOSE · RESET CUP WIPES THESE', VIEW.width / 2, y + h - 30, 19, '#f2c94c');
}

function drawAim(ctx, world) {
  if (world.phase !== PHASE_AIM) return;
  const def = world.currentStone();
  const fc = world.forecast(world.aim.angle, world.aim.power, world.aim.curl);
  const fcSweep = world.forecast(world.aim.angle, world.aim.power, world.aim.curl, { sweep: true });
  // Two forecast paths over worn ice: every segment is coloured and
  // weighted by the ice under it — slick road runs thick and bright
  // (cyan on SAVE, yellow on SWEEP), rough ice thin and orange, fresh
  // ice neutral. The fork is readable on the sheet, not just priced
  // in the panel. HC keeps the dash rhythms (long = save, dots = sweep).
  const segStyle = (kind, slick) => {
    if (slick > 0.3) {
      return kind === 'save'
        ? { colour: '#4fd8ff', width: HC ? 8 : 7 }
        : { colour: '#ffe45c', width: HC ? 8.5 : 8 };
    }
    if (slick < -0.08) {
      return kind === 'save'
        ? { colour: '#ff8a4d', width: 3.2 }
        : { colour: '#e07a2e', width: 4 };
    }
    return kind === 'save'
      ? { colour: '#ffffff', width: HC ? 5.5 : 3.8 }
      : { colour: HC ? '#ffd60a' : 'rgba(242,201,76,0.95)', width: HC ? 6 : 4.4 };
  };
  const drawForecast = (path, kind) => {
    // Dark underlay first so segments read on pale ice.
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.setLineDash(kind === 'save' ? (HC ? [20, 9] : [11, 9]) : (HC ? [2, 9] : [4, 10]));
    ctx.strokeStyle = kind === 'save' ? 'rgba(0,0,0,0.75)' : 'rgba(120,80,10,0.8)';
    ctx.lineWidth = HC ? 10 : 8;
    ctx.beginPath();
    path.forEach((pt, i) => {
      const q = project(pt.x, pt.y);
      if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
    });
    ctx.stroke();
    ctx.restore();
    for (let i = 1; i < path.length; i += 1) {
      const a = path[i - 1]; const b = path[i];
      const st = segStyle(kind, ((a.slick || 0) + (b.slick || 0)) / 2);
      const pa = project(a.x, a.y); const pb = project(b.x, b.y);
      ctx.save();
      ctx.lineCap = 'round';
      if (HC) ctx.setLineDash(kind === 'save' ? [20, 9] : [2, 9]);
      ctx.strokeStyle = st.colour;
      ctx.lineWidth = st.width;
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
      ctx.restore();
    }
  };
  drawForecast(fcSweep.path, 'sweep');
  drawForecast(fc.path, 'save');
  // On-ice segment labels: the longest slick and rough runs of the SAVE
  // forecast, named where they happen. One each — no label soup.
  const longestRun = (path, test) => {
    let best = null; let run = null;
    for (let i = 1; i < path.length; i += 1) {
      const a = path[i - 1]; const b = path[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (test(((a.slick || 0) + (b.slick || 0)) / 2)) {
        if (!run) run = { len: 0, pts: [a] };
        run.len += len;
        run.pts.push(b);
        run.mid = run.pts[Math.floor(run.pts.length / 2)];
      } else if (run) {
        if (!best || run.len > best.len) best = run;
        run = null;
      }
    }
    if (run && (!best || run.len > best.len)) best = run;
    return best;
  };
  const segLabels = [];
  const slickRun = longestRun(fc.path, (v) => v > 0.3);
  if (slickRun && slickRun.len > 3.5) {
    segLabels.push({ pt: slickRun.mid, text: 'SLICK ROAD — RUNS LONG', colour: '#4fd8ff', side: 1 });
  }
  const roughRun = longestRun(fc.path, (v) => v < -0.08);
  if (roughRun && roughRun.len > 1.2) {
    segLabels.push({ pt: roughRun.mid, text: 'ROUGH ICE — GRABS + BENDS', colour: '#ff8a4d', side: -1 });
  }
  segLabels.forEach((label, i) => {
    const q = project(label.pt.x, label.pt.y);
    ctx.font = `800 19px ${FONT_UI}`;
    const w = ctx.measureText(label.text).width + 32;
    let lx = q.x + label.side * (w / 2 + 46);
    lx = Math.max(w / 2 + 14, Math.min(VIEW.width - w / 2 - 14, lx));
    let ly = Math.max(232, Math.min(500, q.y + (label.side < 0 ? 40 : 0)));
    if (i > 0 && Math.abs(ly - segLabels[0].ly) < 52) ly = segLabels[0].ly + 52;
    label.ly = ly;
    ctx.strokeStyle = label.colour; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(q.x, q.y); ctx.stroke();
    panel(ctx, lx - w / 2, ly - 20, w, 40, 'rgba(13,22,32,0.94)', label.colour);
    text(ctx, label.text, lx, ly + 1, 19, label.colour);
  });
  for (const [f, colour, sweep] of [[fc, '#ffffff', false], [fcSweep, HC ? '#ffd60a' : '#f2c94c', true]]) {
    const end = project(f.x, f.y);
    ctx.strokeStyle = colour;
    ctx.lineWidth = HC ? 6 : 4.5;
    ctx.beginPath();
    if (HC && sweep) {
      ctx.moveTo(end.x, end.y - 20); ctx.lineTo(end.x + 20, end.y);
      ctx.lineTo(end.x, end.y + 20); ctx.lineTo(end.x - 20, end.y);
      ctx.closePath();
    } else {
      ctx.arc(end.x, end.y, 16, 0, Math.PI * 2);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(end.x, end.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
  }
  // Fork panel: the priced choice. Sweeping buys metres now and leaves a
  // polished road the opponent can ride; saving the ice keeps the rough
  // lane and the guard honest. Both outcomes are forecast by name.
  const outcome = (f) => {
    const d = Math.hypot(f.x, f.y - SHEET.teeY);
    if (f.hitName) return `hits ${f.hitName}`;
    if (d <= SHEET.houseR) return `${d.toFixed(1)} m from the button`;
    if (f.y < SHEET.hogY) return 'short of the hog line';
    if (f.y > SHEET.backY) return 'through the house';
    return 'guards the house';
  };
  const gain = fcSweep.y - fc.y;
  const opp = world.opponent;
  const wearLabel = world.wearLabel(def.name);
  panel(ctx, 24, VIEW.height - 332, 618, 308);
  text(ctx, `${def.name} TO THROW`, 50, VIEW.height - 298, 31, '#ffffff', 'left');
  text(ctx, wearLabel, 616, VIEW.height - 298, 24,
    wearLabel === 'CHIPPED' || wearLabel === 'BATTERED' ? '#ffb3a3'
      : wearLabel === 'POLISHED' ? '#8fe3a8' : '#c8d4e2', 'right');
  // The granite in the forecast, by name and in metres against fresh.
  const stoneNote = `${def.kg.toFixed(1)} kg · ${world.stoneForecastNote(def, fc)} · curl ${world.aim.curl > 0 ? '⟲' : '⟳'}`;
  let noteSize = 20;
  ctx.font = `600 ${noteSize}px ${FONT_UI}`;
  while (ctx.measureText(stoneNote).width > 566 && noteSize > 16) {
    noteSize -= 1;
    ctx.font = `600 ${noteSize}px ${FONT_UI}`;
  }
  text(ctx, stoneNote, 50, VIEW.height - 270, noteSize, '#c8d4e2', 'left', FONT_UI, 600);
  const cond = world.iceCondition();
  const iceLine = `ICE: ${world.conditionLabel()} — ${cond.effect}`;
  let iceSize = 19;
  ctx.font = `700 ${iceSize}px ${FONT_UI}`;
  while (ctx.measureText(iceLine).width > 566 && iceSize > 15) {
    iceSize -= 1;
    ctx.font = `700 ${iceSize}px ${FONT_UI}`;
  }
  text(ctx, iceLine, 50, VIEW.height - 248, iceSize, '#9fd8f2', 'left', FONT_UI, 700);
  // The duel in the panel: who owns which lane, and what it costs.
  const duel = world.duelState();
  let duelDetailSize = 20;
  ctx.font = `700 ${duelDetailSize}px ${FONT_UI}`;
  while (ctx.measureText(duel.detail).width > 566 && duelDetailSize > 16) {
    duelDetailSize -= 1;
    ctx.font = `700 ${duelDetailSize}px ${FONT_UI}`;
  }
  text(ctx, duel.detail, 50, VIEW.height - 224, duelDetailSize,
    duel.team === 1 ? '#ffb3a3' : '#8fe3a8', 'left', FONT_UI, 700);
  // The hammer, priced: what this throw does to the last stone.
  const hc = world.hammerContext(0);
  text(ctx, `${hc.who} · ${hc.price}`, 50, VIEW.height - 198, 20,
    hc.mine ? '#8fe3a8' : '#ffb3a3', 'left', FONT_UI, 800);
  const fitLine = (str, y, colour) => {
    let size = 22;
    ctx.font = `700 ${size}px ${FONT_UI}`;
    while (ctx.measureText(str).width > 566 && size > 17) {
      size -= 1;
      ctx.font = `700 ${size}px ${FONT_UI}`;
    }
    text(ctx, str, 50, y, size, colour, 'left', FONT_UI, 700);
  };
  fitLine(`SAVE ICE  ${outcome(fc)} — rough kept, no road for ${opp.team}`,
    VIEW.height - 172, '#ffffff');
  // The crew is priced into the fork: names, legs, and what tired
  // brushes do to the metres on offer.
  const crew = world.crewLabel(0, 2);
  fitLine(`SWEEP  ${gain >= 0.1 ? `+${gain.toFixed(1)} m ` : ''}${outcome(fcSweep)} · ${crew.names} ${crew.pct}%${crew.tired ? ' tired' : ' legs'} · road for ${opp.team}`,
    VIEW.height - 146, '#f2c94c');
  // Stone order, priced by wear: swap the next two stones before throwing.
  // The forecast below is the swapped stone on the same aim, so the choice
  // is numbers, not vibes: battered now / polished for the hammer, or not.
  const next = world.nextStone(0);
  const ob = ORDER_BUTTON;
  if (next) {
    const nextLabel = world.wearLabel(next.name);
    const fcNext = world.forecast(world.aim.angle, world.aim.power, world.aim.curl, { def: next });
    panel(ctx, ob.x, ob.y, ob.w, ob.h, 'rgba(38,52,72,0.97)', 'rgba(242,201,76,0.65)');
    text(ctx, `⇄ Q / TAP SWAP: ${next.name} ${nextLabel} NOW · SAVE ${def.name} ${wearLabel}`,
      ob.x + ob.w / 2, ob.y + 17, 20, '#f2c94c');
    text(ctx, `swapped forecast: ${outcome(fcNext)} · ${def.name} waits ${world.thrown[0] >= 4 ? 'for the hammer' : 'one throw'}`,
      ob.x + ob.w / 2, ob.y + 40, 18, '#c8d4e2', 'center', FONT_UI, 600);
  } else {
    panel(ctx, ob.x, ob.y, ob.w, ob.h, 'rgba(24,32,44,0.95)', 'rgba(255,255,255,0.22)');
    text(ctx, `LAST STONE — ${def.name} ${wearLabel} CARRIES IT`, ob.x + ob.w / 2, ob.y + 17, 20, '#ffffff');
    text(ctx, 'no swap left this end', ob.x + ob.w / 2, ob.y + 40, 18, '#8fa3ba', 'center', FONT_UI, 600);
  }
  const table = world.standings();
  const pos = world.cupPosition();
  const ahead = pos > 1 ? table[pos - 2] : null;
  const cupLine = ahead
    ? `CUP ${ordinal(pos)} · ${world.cupEntry('YOU').pts} PTS — ${ahead.pts - world.cupEntry('YOU').pts + 1} pts pass ${ahead.team}`
    : `CUP 1ST · ${world.cupEntry('YOU').pts} PTS — the table is yours to lose`;
  text(ctx, cupLine, 50, VIEW.height - 64, 20, '#a8d2f5', 'left', FONT_UI, 700);
  // Stone in hand, giant in the foreground, thrower crouched beside it.
  drawPerson(ctx, 692, VIEW.height - 6, 218, PLAYER_OUTFIT, 'crouch', 1, world.time);
  drawStoneBody(ctx, def, 0, 842, VIEW.height - 58, 104, world.wearOf(def.name));
  // Weight meter.
  const mx = VIEW.width - 86; const my = 176; const mh = 330;
  panel(ctx, mx - 32, my - 48, 96, mh + 78);
  text(ctx, 'WEIGHT', mx + 16, my - 24, 18, '#c8d4e2');
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(mx, my, 32, mh);
  const fillH = mh * world.aim.power;
  const grad = ctx.createLinearGradient(0, my + mh, 0, my);
  grad.addColorStop(0, '#57b26a');
  grad.addColorStop(0.65, '#f2c94c');
  grad.addColorStop(1, '#e5534b');
  ctx.fillStyle = grad;
  ctx.fillRect(mx, my + mh - fillH, 32, fillH);
  text(ctx, 'HOLD', mx + 16, my + mh + 24, 17, '#8fa3ba', 'center', FONT_UI, 700);
  // Touch curl buttons (mouse/keyboard A/D still work): the selected
  // side is gold, same price as the keyboard — rotation direction.
  for (const b of CURL_BUTTONS) {
    const selected = world.aim.curl === b.curl;
    panel(ctx, b.x, b.y, b.w, b.h,
      selected ? 'rgba(120,84,10,0.97)' : 'rgba(24,32,44,0.92)',
      selected ? '#f2c94c' : 'rgba(255,255,255,0.35)');
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, 22,
      selected ? '#ffffff' : '#aebfd2');
  }
}

// ---- screens ------------------------------------------------------------------

function drawTitle(ctx, world) {
  drawScene(ctx, world, false);
  ctx.fillStyle = 'rgba(10,16,24,0.45)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  panel(ctx, VIEW.width / 2 - 440, 124, 880, 452, 'rgba(14,20,28,0.92)', 'rgba(242,201,76,0.55)');
  text(ctx, 'SWEEP THE', VIEW.width / 2, 192, 60, '#ffffff', 'center', FONT, 700);
  text(ctx, 'LONG HOUSE', VIEW.width / 2, 256, 82, '#f2c94c', 'center', FONT, 700);
  text(ctx, 'The ice remembers every sweep.', VIEW.width / 2, 312, 28, '#d7e2ee', 'center', FONT, 400);
  text(ctx, 'A path you polish stays polished — for your next stone, and for theirs.',
    VIEW.width / 2, 352, 22, '#aebfd2', 'center', FONT_UI, 600);
  text(ctx, `LONG HOUSE CUP · rink ${world.rinkIndex + 1} of 8: ${world.opponent.name} at ${world.rink.name}`,
    VIEW.width / 2, 392, 23, '#ffffff', 'center', FONT_UI, 700);
  text(ctx, world.opponent.line, VIEW.width / 2, 422, 21, '#f2c94c', 'center', FONT, 400);
  // Pace choice: same cup, shorter or full match. 1/2 or click to choose.
  PACES.forEach((pace, i) => {
    const b = PACE_BUTTONS[i];
    const selected = world.endsTotal === pace.ends;
    panel(ctx, b.x, b.y, b.w, b.h,
      selected ? 'rgba(120,28,18,0.97)' : 'rgba(24,32,44,0.95)',
      selected ? '#f2c94c' : 'rgba(255,255,255,0.3)');
    text(ctx, `${pace.key} · ${pace.label}${selected ? ' ✓' : ''}`,
      b.x + b.w / 2, b.y + b.h / 2 + 1, 24, selected ? '#ffffff' : '#aebfd2');
  });
  text(ctx, world.rinkIndex >= RINKS.length - 1
    ? 'THE FINAL · ENTER OR TAP TO PLAY · Q SWAPS · M MUTES'
    : 'ENTER OR TAP TO PLAY · Q SWAPS · G GHOST · M MUTES', VIEW.width / 2, 554, 21, '#ffffff');
  // Explicit cup reset (saved progress is otherwise kept across reloads).
  panel(ctx, RESET_BUTTON.x, RESET_BUTTON.y, RESET_BUTTON.w, RESET_BUTTON.h,
    'rgba(24,32,44,0.95)', 'rgba(255,255,255,0.4)');
  text(ctx, 'RESET CUP (R)', RESET_BUTTON.x + RESET_BUTTON.w / 2,
    RESET_BUTTON.y + RESET_BUTTON.h / 2 + 1, 19, '#ffb3a3');
  panel(ctx, RECORDS_BUTTON.x, RECORDS_BUTTON.y, RECORDS_BUTTON.w, RECORDS_BUTTON.h,
    'rgba(24,32,44,0.95)', 'rgba(242,201,76,0.65)');
  text(ctx, 'RECORDS (V)', RECORDS_BUTTON.x + RECORDS_BUTTON.w / 2,
    RECORDS_BUTTON.y + RECORDS_BUTTON.h / 2 + 1, 19, '#f2c94c');
  // The eight rinks as a drawn champion path, under the title card.
  panel(ctx, 64, 592, VIEW.width - 128, 184, 'rgba(14,20,28,0.92)', 'rgba(242,201,76,0.45)');
  text(ctx, 'THE EIGHT RINKS — WIN TO ADVANCE, THE ICEMAN WAITS AT THE END',
    VIEW.width / 2, 620, 20, '#f2c94c', 'center', FONT_UI, 700);
  drawBracket(ctx, world, 88, 636, VIEW.width - 176, 128, 8, true);
  // Contrast toggle lives in the bracket header — every spot inside
  // the title card collided with the title or the skip's line.
  panel(ctx, CONTRAST_BUTTON.x, CONTRAST_BUTTON.y, CONTRAST_BUTTON.w, CONTRAST_BUTTON.h,
    world.contrast ? 'rgba(120,84,10,0.97)' : 'rgba(24,32,44,0.95)',
    world.contrast ? '#ffd60a' : 'rgba(255,255,255,0.4)');
  text(ctx, `CONTRAST (C)${world.contrast ? ' ✓' : ''}`,
    CONTRAST_BUTTON.x + CONTRAST_BUTTON.w / 2,
    CONTRAST_BUTTON.y + CONTRAST_BUTTON.h / 2 + 1, 18,
    world.contrast ? '#ffffff' : '#aebfd2');
}

function drawOver(ctx, world) {
  drawScene(ctx, world, false);
  const opp = world.opponent;
  const won = world.score[0] > world.score[1];
  const tied = world.score[0] === world.score[1];
  ctx.fillStyle = 'rgba(10,16,24,0.5)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  panel(ctx, VIEW.width / 2 - 460, 88, 920, 492, 'rgba(14,20,28,0.985)', 'rgba(242,201,76,0.55)');
  const overTitle = world.cup.champion ? 'CUP CHAMPION'
    : tied ? 'HONOURS EVEN' : won ? 'THE HOUSE IS YOURS' : `${opp.team} TAKES THE HOUSE`;
  let overSize = 46;
  ctx.font = `700 ${overSize}px ${FONT}`;
  while (ctx.measureText(overTitle).width > 500 && overSize > 32) {
    overSize -= 2;
    ctx.font = `700 ${overSize}px ${FONT}`;
  }
  text(ctx, overTitle, 672, 132, overSize, won ? '#f2c94c' : '#ffffff', 'center', FONT, 700);
  if (world.cup.champion) {
    // The cup, giant, with deterministic confetti — champion flow only.
    const cx = 1012; const topY = 262;
    const rand = makeRandom(20261229);
    const colours = ['#f2c94c', '#e5638c', '#6fc3df', '#8fe3a8', '#f4ead5'];
    for (let i = 0; i < 55; i += 1) {
      const fx = 240 + rand() * (VIEW.width - 480);
      const fy = 110 + ((rand() * 460 + world.time * (26 + rand() * 30)) % 460);
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(rand() * Math.PI + world.time * 2);
      ctx.fillStyle = colours[i % colours.length];
      ctx.fillRect(-7, -3, 14, 6);
      ctx.restore();
    }
    const glow = ctx.createRadialGradient(cx, topY - 52, 4, cx, topY - 52, 130);
    glow.addColorStop(0, 'rgba(255,220,120,0.55)');
    glow.addColorStop(1, 'rgba(255,220,120,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, topY - 52, 130, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f2c94c';
    ctx.beginPath();
    ctx.moveTo(cx - 52, topY - 108); ctx.lineTo(cx + 52, topY - 108);
    ctx.quadraticCurveTo(cx + 46, topY - 30, cx, topY - 24);
    ctx.quadraticCurveTo(cx - 46, topY - 30, cx - 52, topY - 108);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#f2c94c'; ctx.lineWidth = 9;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.arc(cx + side * 60, topY - 82, 21, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillRect(cx - 9, topY - 26, 18, 34);
    ctx.fillRect(cx - 38, topY + 6, 76, 14);
    text(ctx, '★', cx, topY - 70, 34, '#7a5410');
  }
  panel(ctx, RECORDS_BUTTON.x, 108, RECORDS_BUTTON.w, RECORDS_BUTTON.h,
    'rgba(24,32,44,0.95)', 'rgba(242,201,76,0.65)');
  text(ctx, 'RECORDS (V)', RECORDS_BUTTON.x + RECORDS_BUTTON.w / 2, 132, 19, '#f2c94c');
  text(ctx, `${world.score[0]} — ${world.score[1]}`, VIEW.width / 2, 186, 62, '#ffffff', 'center', FONT, 700);
  text(ctx, `YOU vs ${opp.name} · ${world.rink.name} · ${world.endsTotal} ends`, VIEW.width / 2, 224, 21, '#aebfd2', 'center', FONT_UI, 600);
  // Cup table movement across the whole match, from the snapshot taken
  // when the match started — points and places, both named.
  const tableNow = world.standings();
  const moveOf = (team) => {
    const start = (world.cupStart || {})[team];
    const now = tableNow.findIndex((e) => e.team === team) + 1;
    const pts = world.cupEntry(team) ? world.cupEntry(team).pts : 0;
    if (!start) return `${team} ${ordinal(now)}`;
    return `${team} ${ordinal(start.pos)} → ${ordinal(now)} (${pts - start.pts >= 0 ? '+' : ''}${pts - start.pts} pts)`;
  };
  fitText(ctx, `CUP TABLE: ${moveOf('YOU')} · ${moveOf(opp.team)}`,
    world.cup.champion ? 596 : VIEW.width / 2, 248,
    world.cup.champion ? 660 : 760, 20, '#8fe3a8', 'center', 800);
  // Granite ledger in one line: how the twelve stones came through.
  const labels = STONES.map((d) => world.wearLabel(d.name));
  const countLabel = (l) => labels.filter((v) => v === l).length;
  const worst = STONES.reduce((a, d) => (world.wearOf(d.name).chip > world.wearOf(a.name).chip ? d : a), STONES[0]);
  fitText(ctx, `GRANITE: ${countLabel('BATTERED') + countLabel('CHIPPED')} chipped · ${countLabel('POLISHED')} polished · worst ${worst.name} ${world.wearLabel(worst.name)}`,
    VIEW.width / 2, 272, 760, 19, '#ffd98a', 'center', 700);
  text(ctx, 'LONG HOUSE CUP', 366, 298, 21, '#f2c94c', 'center', FONT, 700);
  drawStandings(ctx, world, 216, 320, 300, 23, 18);
  text(ctx, 'STORY LEDGER', 812, 298, 21, '#f2c94c', 'center', FONT, 700);
  const afterLedger = drawLedger(ctx, world, 560, 320, 504, 3, 18);
  const r = world.rivalry;
  const refusedNames = world.matchRoadActs.filter((a) => a.kind === 'refused')
    .map((a) => a.name).join(', ');
  const rows = [
    ['roads laid', `${Math.round(world.roadsBuilt[0])} m — ${Math.round(world.roadsBuilt[1])} m`],
    ['stolen · refused · blocked',
      `${r.roadsStolen[0] + r.roadsStolen[1]} · ${r.refused[1]}${refusedNames ? ` (${refusedNames})` : ''} · ${r.blocked[0] + r.blocked[1]}`],
    ['takeouts', `${world.takeouts[0]} — ${world.takeouts[1]}`],
  ];
  if (r.biggestHit) {
    rows.push(['biggest hit',
      `${r.biggestHit.hitter} → ${r.biggestHit.victim} · ${r.biggestHit.speed.toFixed(1)} m/s · end ${r.biggestHit.end}`]);
  }
  rows.forEach((row, i) => {
    const ry = Math.max(afterLedger + 8, 406) + i * 22;
    text(ctx, row[0], 584, ry, 18, '#8fa3ba', 'left', FONT_UI, 600);
    fitText(ctx, row[1], 1064, ry, 300, 19, '#ffffff', 'right', 800);
  });
  // The match as a strip of named duels, end by end.
  const ends = world.endLedger || [];
  if (ends.length) {
    const bw = (848 - (ends.length - 1) * 8) / ends.length;
    ends.forEach((e, i) => {
      const bx = 216 + i * (bw + 8);
      panel(ctx, bx, 486, bw, 56,
        e.points[0] > 0 ? 'rgba(90,26,18,0.95)' : e.points[1] > 0 ? 'rgba(18,48,86,0.95)' : 'rgba(22,34,48,0.95)',
        'rgba(242,201,76,0.45)');
      text(ctx, `END ${e.end} · ${e.points[0]}–${e.points[1]}`, bx + bw / 2, 502, 17, '#ffffff');
      fitText(ctx, e.duelShort, bx + bw / 2, 526, bw - 12, 15, '#f2c94c', 'center', 800);
    });
  }
  const nextLine = world.cup.champion
    ? 'LONG HOUSE CUP CHAMPION — ENTER for a new cup run'
    : won
      ? `UNLOCKED: ${world.nextRink().name} vs ${world.nextOpponent().name} — ENTER`
      : tied
        ? `HONOURS EVEN — ENTER to replay ${world.rink.name}`
        : `REMATCH at ${world.rink.name} — win to unlock ${world.nextRink().name} · ENTER`;
  text(ctx, nextLine, VIEW.width / 2, 562, 21, '#f2c94c');
  panel(ctx, 64, 588, VIEW.width - 128, 188, 'rgba(14,20,28,0.92)', 'rgba(242,201,76,0.45)');
  text(ctx, world.cup.champion ? 'CHAMPION PATH — COMPLETE'
    : world.unlockAnim ? `CHAMPION PATH — ${world.nextRink().name} UNLOCKED` : 'CHAMPION PATH',
  VIEW.width / 2, 614, 20, '#f2c94c', 'center', FONT_UI, 700);
  const anim = world.unlockAnim
    ? { ...world.unlockAnim, p: Math.min(1, (world.time - world.unlockAnim.t0) / 2.4) }
    : null;
  drawBracket(ctx, world, 88, 628, VIEW.width - 176, 132, 8, true, anim);
}

/** One held sign per side naming this rink's prop; on a big moment it
 *  flips to the moment. Drawn after the skips so the word is never
 *  hidden behind a person, and placed where no HUD panel owns the
 *  pixels (WEIGHT right, cup panel left in AI phase, slide panel top). */
function drawSigns(ctx, world) {
  const rink = world.rink;
  const PROP_SIGN = {
    warehouse: 'FORKLIFT!', 'frozen-lake': 'REEDS!', 'night-market': 'NOODLES!',
    granary: 'SILOS!', harbour: 'LIGHTHOUSE!', chapel: 'CANDLES!',
    foundry: 'COOLING PIT!', 'long-house': 'THE CUP!',
  };
  const moment = world.crowd && world.crowd.excite > 0.25
    ? { takeout: 'TAKEOUT!', button: 'BUTTON!', steal: 'STOLEN!' }[world.crowd.kind]
    : null;
  for (const side of [-1, 1]) {
    if (side < 0 && world.phase === PHASE_AI) continue; // cup panel owns the left
    const word = moment || PROP_SIGN[rink.id] || 'HURRY HARD!';
    const p = project(side * 3.9, 32.5, 0.82);
    const w = Math.min(146, Math.max(100, word.length * 12.5));
    let sx = Math.max(w / 2 + 10, Math.min(VIEW.width - w / 2 - 10, p.x));
    if (side > 0 && world.phase === PHASE_AI) sx = Math.min(sx, 1085);
    panel(ctx, sx - w / 2, p.y - 19, w, 38, '#f4ead5', rink.banner);
    text(ctx, word, sx, p.y + 1, 19, '#2c2118');
  }
}

function drawScene(ctx, world, propsFront = true) {
  drawBackdrop(ctx, world);
  if (!propsFront) drawProps(ctx, world);
  drawStands(ctx, world);
  // Props stand behind the terraces but taller than the crowd —
  // drawn after the stands in play so stalls, boats, silos and
  // chimneys actually read instead of hiding behind seated bodies.
  // On title/result screens the panel is the subject, so props go
  // back behind the crowd where they belong.
  if (propsFront) drawProps(ctx, world);
  drawIce(ctx, world);
  drawWear(ctx, world);
  drawCondition(ctx, world);
  drawRoadLabels(ctx, world);
  drawSkips(ctx, world);
  drawSigns(ctx, world);
  drawBrush(ctx, world);
  drawStones(ctx, world);
}

export const TUTORIAL_SKIP = { x: 1036, y: 452, w: 196, h: 52 };

/**
 * First-throw onboarding: three contextual steps (aim, weight, the
 * sweep/save fork) in one big panel, skippable, gone for the rest of the
 * cup run once done. Never drawn for staged screenshots.
 */
function drawTutorial(ctx, world) {
  if (world.cup.tutorialDone || world.staging || world.tutorialOff) return;
  const stage = world.cup.tutorialStage;
  const steps = [
    ['1/3 · AIM', 'Move the mouse to pick your line.', 'A / D sets the curl. The dashed paths', 'forecast SAVE ICE vs SWEEP.'],
    ['2/3 · WEIGHT', 'Hold to charge, release to throw.', 'Watch the WEIGHT meter — draw weight', 'stops in the house, firm weight removes.'],
    ['3/3 · SWEEP OR SAVE?', 'Hold SPACE to sweep: farther now,', 'but the polished road stays for them.', 'Or save the ice and keep the lane rough.'],
  ];
  const [title, ...lines] = steps[Math.min(stage, 2)];
  const x = 688; const y = 268; const w = 544; const h = 168;
  panel(ctx, x, y, w, h, 'rgba(14,20,28,0.96)', '#f2c94c');
  text(ctx, title, x + 28, y + 44, 34, '#f2c94c', 'left', FONT, 700);
  lines.forEach((line, i) => {
    text(ctx, line, x + 28, y + 84 + i * 30, 23, '#ffffff', 'left', FONT_UI, 600);
  });
  const b = TUTORIAL_SKIP;
  panel(ctx, b.x, b.y, b.w, b.h, 'rgba(38,52,72,0.97)', 'rgba(255,255,255,0.5)');
  text(ctx, 'SKIP (T)', b.x + b.w / 2, b.y + b.h / 2 + 1, 22, '#ffffff');
}

function drawGhostChip(ctx, world) {
  // Only the OFF state needs a chip; a live ghost labels itself on the
  // ice, and no-ghost needs no furniture.
  if (world.phase !== PHASE_AIM || world.ghostOn) return;
  const label = 'GHOST OFF (G)';
  ctx.font = `800 19px ${FONT_UI}`;
  const w = ctx.measureText(label).width + 34;
  // Above the aim panel: top-left already carries the ice chip and
  // the banner, and stacking chips there hid both.
  panel(ctx, 24, 418, w, 42, 'rgba(13,32,48,0.92)', 'rgba(140,220,255,0.65)');
  text(ctx, label, 24 + w / 2, 440, 19, '#cfeeff');
}

function drawConditionChip(ctx, world) {
  if (world.phase === PHASE_END || world.phase === PHASE_OVER) return;
  if (world.phase === PHASE_AI) return; // cup panel owns the left
  // One merged chip: the end's named condition over its ice report —
  // how much sheet is rough, how much is slick road, and this rink's
  // roughening rate. No second HUD box for the same ice.
  const ice = world.iceReport();
  const label = `ICE REPORT · ${world.conditionLabel()}`;
  const sub = `rough ${ice.roughPct}% · slick ${ice.slickPct}% · ${ice.roughenWord}`;
  ctx.font = `800 20px ${FONT_UI}`;
  const w1 = ctx.measureText(label).width;
  ctx.font = `700 17px ${FONT_UI}`;
  const w = Math.max(w1, ctx.measureText(sub).width) + 36;
  panel(ctx, 24, 104, w, 66, 'rgba(46,58,72,0.95)', 'rgba(159,216,242,0.7)');
  text(ctx, label, 24 + w / 2, 124, 20, '#cfeeff');
  text(ctx, sub, 24 + w / 2, 150, 17, '#aebfd2', 'center', FONT_UI, 700);
}

export function render(ctx, world, screen) {
  HC = !!world.contrast;
  world._screen = screen;
  updateCamera(world, screen);
  ctx.clearRect(0, 0, VIEW.width, VIEW.height);
  if (screen === SCREEN_TITLE) { drawTitle(ctx, world); drawRecords(ctx, world); return; }
  if (screen === SCREEN_OVER || world.phase === PHASE_OVER) {
    drawOver(ctx, world); drawRecords(ctx, world); return;
  }
  drawScene(ctx, world);
  drawGhost(ctx, world);
  drawAim(ctx, world);
  drawTopBar(ctx, world);
  drawConditionChip(ctx, world);
  drawGhostChip(ctx, world);
  drawCupPanel(ctx, world);
  drawBanner(ctx, world);
  drawEndPanel(ctx, world);
  drawTutorial(ctx, world);
  drawRecords(ctx, world);
  if (world.phase === PHASE_SLIDE && world.moving) {
    // The live priced choice, while the stone is still moving.
    const s = world.moving;
    const sweeping = world.brush.active;
    panel(ctx, VIEW.width - 452, 104, 428, 106,
      'rgba(16,22,30,0.92)', sweeping ? 'rgba(242,201,76,0.7)' : 'rgba(255,255,255,0.3)');
    const crewNow = world.crewLabel(s.team,
      sweeping ? (world.brush.count || 2)
        : (s.team === 0 || world.opponent.style === 'highway' ? 2 : 1));
    if (s.team === 0) {
      text(ctx, sweeping ? `SWEEPING ${s.def.name} — +DISTANCE` : 'SAVE THE ICE?',
        VIEW.width - 238, 132, 24, sweeping ? '#f2c94c' : '#ffffff');
      fitText(ctx, sweeping
        ? `${crewNow.names} ${crewNow.pct}% legs · road stays for ${world.opponent.team}`
        : `${crewNow.names} ready — farther now, road later`,
      VIEW.width - 238, 166, 404, 19, '#c8d4e2', 'center', 600);
    } else {
      text(ctx, sweeping ? `${world.opponent.team} SWEEPS ${s.def.name}` : `${s.def.name} RUNS ON ROUGH ICE`,
        VIEW.width - 238, 132, 24, '#a8d2f5');
      fitText(ctx, sweeping
        ? `${crewNow.names} ${crewNow.pct}% legs · polish lands for everyone`
        : `${world.opponent.name} saves ${crewNow.names}' legs and polish`,
      VIEW.width - 238, 166, 404, 19, '#c8d4e2', 'center', 600);
    }
    text(ctx, world.fastForward ? 'FAST-FORWARDING…' : 'ENTER = FAST-FORWARD',
      VIEW.width - 238, 194, 17, '#8fa3ba', 'center', FONT_UI, 700);
    if (s.team === 0) {
      // Big touch SWEEP button: hold with a second finger (or mouse).
      // Gold while sweeping — the road price is in the panel above.
      const b = SWEEP_BUTTON;
      panel(ctx, b.x, b.y, b.w, b.h,
        sweeping ? 'rgba(140,96,10,0.97)' : 'rgba(24,32,44,0.94)',
        sweeping ? '#f2c94c' : 'rgba(255,255,255,0.45)');
      text(ctx, sweeping ? 'SWEEPING!' : 'HOLD TO SWEEP', b.x + b.w / 2, b.y + 44, 34,
        sweeping ? '#ffffff' : '#f2c94c');
      text(ctx, 'farther now · road stays', b.x + b.w / 2, b.y + 86, 19,
        '#e8dcc2', 'center', FONT_UI, 600);
    }
  }
}

export { RINKS, STONES, PLAYER };
