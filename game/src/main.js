// Boot, fixed-step loop, screen flow, and the ?shot= / ?seed= / ?rink= hooks the
// dossier screenshots use. A match is QUICK 4 ends or CUP 6 ends (chosen on
// the title screen) against one skip at one rink; winning moves you to the
// next rink. Q swaps your next two stones; ENTER fast-forwards a slide.
import { OPPONENTS, PACES, RINKS, STEP, VIEW } from './config.js';
import { Input } from './input.js';
import {
  ORDER_BUTTON, PACE_BUTTONS, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, TUTORIAL_SKIP, render,
} from './render.js';
import { stageShot } from './shots.js';
import { Sound } from './sound.js';
import { PHASE_AIM, PHASE_END, PHASE_OVER, PHASE_SLIDE, World, createCup } from './world.js';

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

const shot = params.get('shot');
if (shot) {
  if (shot === 'rink' && !params.get('rink')) {
    rinkIndex = 2; opponentIndex = 2;
    world = new World(seed, rinkIndex, opponentIndex, cup, paceEnds);
  }
  screen = stageShot(shot, world).screen;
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

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.25) dt = 0.25;
  accumulator += dt;

  const inRect = (r) => input.mouseX >= r.x && input.mouseX <= r.x + r.w
    && input.mouseY >= r.y && input.mouseY <= r.y + r.h;
  if (screen === SCREEN_TITLE) {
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
      input.clearPressed();
    } else if (input.takePressed('enter') || input.takePressed('pointer')) {
      screen = SCREEN_PLAY;
      input.clearPressed();
    }
  } else if (world.phase === PHASE_OVER) {
    screen = SCREEN_OVER;
    PACES.forEach((pace) => {
      if (input.takePressed(pace.key)) paceEnds = pace.ends;
    });
    if (input.takePressed('enter') || input.takePressed('pointer')) {
      if (cup.champion) {
        const tutorialDone = cup.tutorialDone;
        cup = createCup();
        cup.tutorialDone = tutorialDone;
        rinkIndex = 0; opponentIndex = 0;
      } else if (world.score[0] > world.score[1]) {
        rinkIndex = (rinkIndex + 1) % RINKS.length;
        opponentIndex = Math.min(rinkIndex, OPPONENTS.length - 1);
      }
      // A loss or a tie is a rematch on the same rink against the same skip.
      matchCount += 1;
      world = new World(seed + rinkIndex * 31 + matchCount * 101,
        rinkIndex, opponentIndex, cup, paceEnds);
      screen = SCREEN_PLAY;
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
    if (screen === SCREEN_PLAY && !shot) {
      const sweeping = world.phase === PHASE_SLIDE
        && (input.sweepKey || input.holding);
      world.step(STEP, { sweep: sweeping });
    } else if (screen === SCREEN_TITLE || screen === SCREEN_OVER) {
      world.time += STEP; // banner/crowd/bracket-unlock animation only
    }
  }

  if (world.phase !== announcedPhase) {
    announcedPhase = world.phase;
    announce();
  }
  sound.update(world, dt);

  ctx.setTransform(canvas.width / VIEW.width, 0, 0, canvas.height / VIEW.height, 0, 0);
  render(ctx, world, screen);
}

requestAnimationFrame(frame);
