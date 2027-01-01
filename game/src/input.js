// Mouse + touch + keyboard: pointer aims, hold/release sets weight,
// A/D (or arrows, or the on-screen curl buttons) set curl, SPACE /
// holding the pointer / holding the big SWEEP button sweeps while your
// stone slides, Q swaps the next two stones. Aim is screen-based so
// the push-in camera never changes how the pointer feels. Touch uses
// the same pointer events; the SWEEP and curl buttons are tracked by
// pointer id so a second finger can sweep while the first aims.
import { VIEW } from './config.js';

// On-screen touch controls (logical 1280x800 coords, drawn by render.js).
export const SWEEP_BUTTON = { x: 964, y: 636, w: 292, h: 128 };
export const CURL_BUTTONS = [
  { x: 664, y: 536, w: 132, h: 72, curl: 1, label: '⟲ CURL' },
  { x: 812, y: 536, w: 132, h: 72, curl: -1, label: 'CURL ⟳' },
];
const inRect = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

export class Input {
  constructor(canvas) {
    this.mouseX = VIEW.width / 2;
    this.mouseY = VIEW.height / 2;
    this.holding = false;
    this.holdTime = 0;
    this.sweepKey = false;
    this.sweepTouch = false; // big SWEEP button held (touch or mouse)
    this.curl = 1;
    this.pressed = new Set();
    this.pointers = new Map(); // pointerId -> 'aim' | 'sweep' | 'curl'
    const toLogical = (event) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((event.clientX - rect.left) / rect.width) * VIEW.width,
        y: ((event.clientY - rect.top) / rect.height) * VIEW.height,
      };
    };
    canvas.addEventListener('pointermove', (event) => {
      if (this.pointers.get(event.pointerId) === 'sweep') return;
      const p = toLogical(event);
      this.mouseX = p.x; this.mouseY = p.y;
    });
    canvas.addEventListener('pointerdown', (event) => {
      const p = toLogical(event);
      // The SWEEP button is never a throw and never moves the aim.
      if (inRect(p, SWEEP_BUTTON) && this.sweepArmed) {
        this.pointers.set(event.pointerId, 'sweep');
        this.sweepTouch = true;
        event.preventDefault();
        return;
      }
      const curlBtn = CURL_BUTTONS.find((b) => inRect(p, b));
      if (curlBtn && this.curlArmed) {
        this.pointers.set(event.pointerId, 'curl');
        this.curl = curlBtn.curl;
        event.preventDefault();
        return;
      }
      this.pointers.set(event.pointerId, 'aim');
      this.mouseX = p.x; this.mouseY = p.y;
      this.holding = true;
      this.holdTime = 0;
      this.pressed.add('pointer');
    });
    const releasePointer = (event) => {
      const role = this.pointers.get(event.pointerId);
      this.pointers.delete(event.pointerId);
      if (role === 'sweep') {
        this.sweepTouch = [...this.pointers.values()].includes('sweep');
        return;
      }
      if (role === 'curl') return;
      if (this.holding) this.pressed.add('release');
      this.holding = false;
    };
    window.addEventListener('pointerup', releasePointer);
    window.addEventListener('pointercancel', releasePointer);
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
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

  /** Aim angle from the pointer, in radians off centre (fixed reference
   *  hack, so camera zoom does not change sensitivity). */
  aimAngle() {
    const dx = this.mouseX - VIEW.width / 2;
    const dy = 2255 - this.mouseY;
    if (dy <= 10) return 0;
    return Math.max(-0.09, Math.min(0.09, Math.atan2(dx, dy * 3.4)));
  }

  /** A click that was a button, not a throw: drop the hold and its release. */
  cancelHold() {
    this.holding = false;
    this.holdTime = 0;
    this.pressed.delete('release');
    this.pressed.delete('pointer');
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
