// Boot, fixed-step loop, screen flow, and the ?shot= / ?seed= / ?rink= hooks the
// dossier screenshots use. A match is QUICK 4 ends or CUP 6 ends (chosen on
// the title screen) against one skip at one rink; winning moves you to the
// next rink. Q swaps your next two stones; ENTER fast-forwards a slide.
import { OPPONENTS, PACES, RINKS, STEP, VIEW } from './config.js';
import { Input } from './input.js';
import {
  CONTRAST_BUTTON, ORDER_BUTTON, PACE_BUTTONS, RECORDS_BUTTON, RESET_BUTTON,
  SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, TUTORIAL_SKIP, render,
} from './render.js';
import { stageShot } from './shots.js';
import { Sound } from './sound.js';
import {
  PHASE_AIM, PHASE_END, PHASE_OVER, PHASE_SLIDE, World, createCup, ensureRecords,
} from './world.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const seed = Number.parseInt(params.get('seed') || '1', 10) || 1;
let rinkIndex = Number.parseInt(params.get('rink') || '0', 10) || 0;
let opponentIndex = Number.parseInt(params.get('skip') || '0', 10) || 0;

// The cup table persists across matches; winning unlocks the next rink.
let cup = createCup();
let matchCount = 0;
let paceEnds = 6; // CUP by default; QUICK is 4
let world = new World(seed, rinkIndex, opponentIndex, cup, paceEnds);
let screen = SCREEN_TITLE;

// Cup persistence: the table, rink, pace and rematch counts survive a
// reload (localStorage). ?shot= staging ignores storage entirely so
// dossier frames stay deterministic; headless/private-mode failures
// are swallowed — the cup just lives in memory.
const SAVE_KEY = 'longhouse-cup-v1';
const shotParam = params.get('shot');
function loadCup() {
  if (shotParam) return null;
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.entries) || data.entries.length !== 7) return null;
    return data;
  } catch { return null; }
}
function saveCup() {
  if (shotParam) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      entries: cup.entries, champion: cup.champion,
      tutorialDone: cup.tutorialDone, rematches: cup.rematches || {},
      records: ensureRecords(cup), contrast: !!cup.contrast,
      ghostOn: cup.ghostOn !== false,
      rinkIndex, opponentIndex, paceEnds, matchCount,
    }));
  } catch { /* storage unavailable: play on in memory */ }
}
function resetCup() {
  // Records wipe with the cup; accessibility + ghost prefs survive.
  const { tutorialDone, contrast, ghostOn } = cup;
  cup = createCup();
  cup.tutorialDone = tutorialDone;
  cup.contrast = !!contrast;
  cup.ghostOn = ghostOn !== false;
  rinkIndex = 0; opponentIndex = 0; matchCount = 0;
  world = new World(seed, rinkIndex, opponentIndex, cup, paceEnds);
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
  saveCup();
}
const saved = loadCup();
if (saved && !params.get('rink')) {
  cup.entries = saved.entries;
  cup.champion = !!saved.champion;
  cup.tutorialDone = !!saved.tutorialDone;
  cup.rematches = saved.rematches || {};
  cup.records = saved.records || cup.records;
  ensureRecords(cup);
  cup.contrast = !!saved.contrast;
  cup.ghostOn = saved.ghostOn !== false;
  rinkIndex = Math.max(0, Math.min(RINKS.length - 1, saved.rinkIndex || 0));
  opponentIndex = Math.max(0, Math.min(OPPONENTS.length - 1, saved.opponentIndex || 0));
  paceEnds = saved.paceEnds === 4 ? 4 : 6;
  matchCount = saved.matchCount || 0;
  world = new World(seed + rinkIndex * 31 + matchCount * 101,
    rinkIndex, opponentIndex, cup, paceEnds);
}

const shot = shotParam;
if (shot) {
  if (shot === 'rink' && !params.get('rink')) {
    rinkIndex = 2; opponentIndex = 2;
    world = new World(seed, rinkIndex, opponentIndex, cup, paceEnds);
  }
  screen = stageShot(shot, world).screen;
  // Staged frames are normal-mode by default; contrast only when the
  // URL asks for it explicitly (?shot=final&contrast=1).
  world.contrast = params.get('contrast') === '1';
  cup.contrast = world.contrast;
}

const input = new Input(canvas);
const sound = new Sound();
window.addEventListener('pointerdown', () => sound.unlock());
window.addEventListener('keydown', (event) => {
  sound.unlock();
  if (event.key.toLowerCase() === 'm') sound.toggleMute();
});

// Test handle for headless verification (state reads only).
window.__longhouse = {
  get world() { return world; },
  get screen() { return screen; },
  get cup() { return cup; },
  saveCup, resetCup,
};

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW.width, window.innerHeight / VIEW.height);
  canvas.width = Math.round(VIEW.width * scale * (window.devicePixelRatio || 1));
  canvas.height = Math.round(VIEW.height * scale * (window.devicePixelRatio || 1));
  canvas.style.width = `${Math.round(VIEW.width * scale)}px`;
  canvas.style.height = `${Math.round(VIEW.height * scale)}px`;
  canvas.style.left = `${Math.round((window.innerWidth - VIEW.width * scale) / 2)}px`;
  canvas.style.top = `${Math.round((window.innerHeight - VIEW.height * scale) / 2)}px`;
  canvas.style.position = 'fixed';
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

function announce() {
  status.textContent = `End ${world.end} of ${world.endsTotal}. Score you ${world.score[0]}, `
    + `${world.opponent.name} ${world.score[1]}. `
    + (world.phase === PHASE_AIM ? `${world.currentStone().name} to throw.` : '');
}

let last = performance.now();
let accumulator = 0;
let announcedPhase = '';
let saveTimer = 1.5;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.25) dt = 0.25;
  accumulator += dt;

  const inRect = (r) => input.mouseX >= r.x && input.mouseX <= r.x + r.w
    && input.mouseY >= r.y && input.mouseY <= r.y + r.h;
  // Accessibility + records + ghost toggles, any screen. C = contrast,
  // G = road ghost, V = cup records (also the RECORDS buttons).
  if (input.takePressed('c')) {
    cup.contrast = !cup.contrast;
    world.contrast = cup.contrast;
    saveCup();
  }
  if (input.takePressed('g')) {
    cup.ghostOn = cup.ghostOn === false;
    world.ghostOn = cup.ghostOn;
    saveCup();
  }
  if (input.takePressed('v')) world.showRecords = !world.showRecords;
  if (input.pressed.has('pointer')) {
    const recordsRect = screen === SCREEN_OVER || world.phase === PHASE_OVER
      ? { ...RECORDS_BUTTON, y: 108 } : RECORDS_BUTTON;
    if (world.showRecords) {
      world.showRecords = false;
      input.cancelHold();
      input.clearPressed();
    } else if ((screen === SCREEN_TITLE || screen === SCREEN_OVER
      || world.phase === PHASE_OVER) && inRect(recordsRect)) {
      world.showRecords = true;
      input.cancelHold();
      input.clearPressed();
    } else if (screen === SCREEN_TITLE && inRect(CONTRAST_BUTTON)) {
      cup.contrast = !cup.contrast;
      world.contrast = cup.contrast;
      saveCup();
      input.cancelHold();
      input.clearPressed();
    }
  }
  if (world.showRecords) {
    input.clearPressed(); // records open: the match waits
  } else if (screen === SCREEN_TITLE) {
    // Explicit reset: R or the RESET CUP button wipes the saved cup.
    if (input.takePressed('r')
      || (input.pressed.has('pointer') && inRect(RESET_BUTTON))) {
      resetCup();
      input.cancelHold();
      input.clearPressed();
    }
    // 1/2 or clicking a pace button chooses; ENTER / other click plays.
    let chosePace = false;
    PACES.forEach((pace, i) => {
      if (input.takePressed(pace.key)) chosePace = pace;
    });
    if (input.pressed.has('pointer')) {
      const hit = PACES.findIndex((pace, i) => inRect(PACE_BUTTONS[i]));
      if (hit >= 0) { chosePace = PACES[hit]; input.cancelHold(); }
    }
    if (chosePace) {
      paceEnds = chosePace.ends;
      world.endsTotal = paceEnds;
      saveCup();
      input.clearPressed();
    } else if (input.takePressed('enter') || input.takePressed('pointer')) {
      screen = SCREEN_PLAY;
      if (world.introPending) {
        world.introPending = false;
        world.pushBanner('THE FINAL — THE ICEMAN',
          `rink 8 of 8 · he has read every road you swept${world.rematchCount() ? ` · rematch ${world.rematchCount() + 1}: sharper still` : ''}`, 1, 3.6);
      }
      saveCup();
      input.cancelHold(); // the click that starts is not a throw
      input.clearPressed();
    }
  } else if (world.phase === PHASE_OVER) {
    screen = SCREEN_OVER;
    PACES.forEach((pace) => {
      if (input.takePressed(pace.key)) paceEnds = pace.ends;
    });
    if (input.takePressed('enter') || input.takePressed('pointer')) {
      if (cup.champion) {
        // A new cup run keeps the records (titles included) and prefs.
        const keep = {
          tutorialDone: cup.tutorialDone, records: ensureRecords(cup),
          contrast: cup.contrast, ghostOn: cup.ghostOn,
        };
        cup = createCup();
        Object.assign(cup, keep);
        rinkIndex = 0; opponentIndex = 0;
      } else if (world.score[0] > world.score[1]) {
        rinkIndex = (rinkIndex + 1) % RINKS.length;
        opponentIndex = Math.min(rinkIndex, OPPONENTS.length - 1);
      }
      // A loss or a tie is a rematch on the same rink against the same
      // skip — and the skip reads your ice better each time (+skill,
      // shown on the HUD).
      if (!cup.champion && world.score[0] <= world.score[1]) {
        cup.rematches = cup.rematches || {};
        cup.rematches[rinkIndex] = (cup.rematches[rinkIndex] || 0) + 1;
      }
      matchCount += 1;
      world = new World(seed + rinkIndex * 31 + matchCount * 101,
        rinkIndex, opponentIndex, cup, paceEnds);
      screen = SCREEN_PLAY;
      if (world.introPending) {
        world.introPending = false;
        world.pushBanner('THE FINAL — THE ICEMAN',
          `rink 8 of 8 · he has read every road you swept${world.rematchCount() ? ` · rematch ${world.rematchCount() + 1}: sharper still` : ''}`, 1, 3.6);
      }
      saveCup();
      input.cancelHold();
      input.clearPressed();
    }
  } else if (!cup.tutorialDone && !shot
    && (input.takePressed('t')
      || (input.pressed.has('pointer') && inRect(TUTORIAL_SKIP)))) {
    cup.tutorialDone = true;
    input.cancelHold();
    input.clearPressed();
  } else if ((world.phase === PHASE_SLIDE || world.phase === 'ai') && !shot
    && input.takePressed('enter')) {
    world.fastForward = true;
    input.clearPressed();
  } else if (world.phase === PHASE_END && !shot) {
    if (input.takePressed('enter') || input.takePressed('pointer')) {
      world.nextEnd();
      input.cancelHold(); // continuing is not a throw either
      input.clearPressed();
    }
  } else if (world.phase === PHASE_AIM && !shot) {
    // Stone order: Q or clicking the swap button trades the next two
    // stones (wear is the price). A button click is never a throw.
    if (input.takePressed('q')) world.swapNextStone(0);
    if (input.pressed.has('pointer') && inRect(ORDER_BUTTON)) {
      world.swapNextStone(0);
      input.cancelHold();
    }
    world.aim.angle = input.aimAngle();
    world.aim.curl = input.curl;
    if (input.holding) {
      if (!cup.tutorialDone && cup.tutorialStage === 0) cup.tutorialStage = 1;
      input.holdTime += dt;
      // Weight oscillates while held so timing is the skill.
      const t = input.holdTime % 2.4;
      world.aim.power = t < 1.2 ? 0.25 + (t / 1.2) * 0.75 : 1 - ((t - 1.2) / 1.2) * 0.75;
    }
    if (input.takePressed('release')) {
      if (!cup.tutorialDone) cup.tutorialStage = 2;
      world.playerThrow();
      input.clearPressed();
    }
  }

  while (accumulator >= STEP) {
    accumulator -= STEP;
    if (world.showRecords) {
      // paused behind the records panel
    } else if (screen === SCREEN_PLAY && !shot) {
      const sweeping = world.phase === PHASE_SLIDE
        && (input.sweepKey || input.holding || input.sweepTouch);
      world.step(STEP, { sweep: sweeping });
    } else if (screen === SCREEN_TITLE || screen === SCREEN_OVER) {
      world.time += STEP; // banner/crowd/bracket-unlock animation only
    }
  }

  input.sweepArmed = screen === SCREEN_PLAY && world.phase === PHASE_SLIDE
    && world.moving && world.moving.team === 0;
  input.curlArmed = screen === SCREEN_PLAY && world.phase === PHASE_AIM;
  // Persist cup points as they move (throttled; cheap JSON compare).
  saveTimer -= dt;
  if (saveTimer <= 0) { saveTimer = 1.5; saveCup(); }

  if (world.phase !== announcedPhase) {
    announcedPhase = world.phase;
    announce();
  }
  sound.update(world, dt);

  ctx.setTransform(canvas.width / VIEW.width, 0, 0, canvas.height / VIEW.height, 0, 0);
  render(ctx, world, screen);
}

requestAnimationFrame(frame);
