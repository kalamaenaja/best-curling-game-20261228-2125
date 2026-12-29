// Mouse + keyboard: mouse aims, hold/release sets weight, A/D (or arrows) set curl,
// SPACE (or holding the mouse) sweeps while your stone slides.
import { VIEW } from './config.js';
import { project } from './render.js';

export class Input {
  constructor(canvas) {
    this.mouseX = VIEW.width / 2;
    this.mouseY = VIEW.height / 2;
    this.holding = false;
    this.holdTime = 0;
    this.sweepKey = false;
    this.curl = 1;
    this.pressed = new Set();
    const toLogical = (event) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((event.clientX - rect.left) / rect.width) * VIEW.width,
        y: ((event.clientY - rect.top) / rect.height) * VIEW.height,
      };
    };
    canvas.addEventListener('pointermove', (event) => {
      const p = toLogical(event);
      this.mouseX = p.x; this.mouseY = p.y;
    });
    canvas.addEventListener('pointerdown', (event) => {
      const p = toLogical(event);
      this.mouseX = p.x; this.mouseY = p.y;
      this.holding = true;
      this.holdTime = 0;
      this.pressed.add('pointer');
    });
    window.addEventListener('pointerup', () => {
      if (this.holding) this.pressed.add('release');
      this.holding = false;
    });
    window.addEventListener('keydown', (event) => {
      const key = event.key.toLowerCase();
      if (key === ' ') { this.sweepKey = true; event.preventDefault(); }
      if (key === 'a' || key === 'arrowleft') this.curl = 1;
      if (key === 'd' || key === 'arrowright') this.curl = -1;
      if (!event.repeat) this.pressed.add(key);
    });
    window.addEventListener('keyup', (event) => {
      if (event.key === ' ') this.sweepKey = false;
    });
  }

  /** Aim angle from the hack toward the mouse, in radians off centre. */
  aimAngle() {
    const hack = project(0, 0.6);
    const dx = this.mouseX - hack.x;
    const dy = hack.y - this.mouseY;
    if (dy <= 10) return 0;
    return Math.max(-0.09, Math.min(0.09, Math.atan2(dx, dy * 3.4)));
  }

  takePressed(key) {
    if (!this.pressed.has(key)) return false;
    this.pressed.delete(key);
    return true;
  }

  clearPressed() {
    this.pressed.clear();
  }
}
