// Invisible Floating Joystick, 1:1 Relative Drag, and Keyboard Controller

import { LOGICAL_WIDTH, LOGICAL_HEIGHT } from './data.js';

export class FlightInput {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.mode = 'joystick'; // 'joystick' | 'drag'
    this.sensitivity = 1.0;

    // Active touch/mouse pointer tracking
    this.pointerId = null;
    this.originX = 0;
    this.originY = 0;
    this.curX = 0;
    this.curY = 0;
    this.lastX = 0;
    this.lastY = 0;

    // Pending 1:1 drag deltas in logical pixels
    this.dragDx = 0;
    this.dragDy = 0;

    // Keyboard state
    this.keys = new Set();

    this._bindEvents();
  }

  setMode(mode) {
    this.mode = mode === 'drag' ? 'drag' : 'joystick';
  }

  setSensitivity(val) {
    this.sensitivity = Math.max(0.5, Math.min(2.0, Number(val) || 1.0));
  }

  reset() {
    this.pointerId = null;
    this.dragDx = 0;
    this.dragDy = 0;
    this.keys.clear();
  }

  _bindEvents() {
    const c = this.canvas;

    c.addEventListener('pointerdown', (e) => {
      if (this.pointerId !== null) return;
      e.preventDefault();
      this.pointerId = e.pointerId;
      try { c.setPointerCapture(e.pointerId); } catch {}
      this.originX = e.clientX;
      this.originY = e.clientY;
      this.curX = e.clientX;
      this.curY = e.clientY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.callbacks.onUserInteract?.();
    }, { passive: false });

    c.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.pointerId) return;
      e.preventDefault();
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.curX = e.clientX;
      this.curY = e.clientY;

      if (this.mode === 'drag') {
        const rect = c.getBoundingClientRect();
        const sx = LOGICAL_WIDTH / Math.max(1, rect.width);
        const sy = LOGICAL_HEIGHT / Math.max(1, rect.height);
        this.dragDx += dx * sx * this.sensitivity;
        this.dragDy += dy * sy * this.sensitivity;
      } else {
        // Dynamic invisible joystick tether so quick reversals feel instantaneous
        const maxRadius = 46;
        const ox = this.curX - this.originX;
        const oy = this.curY - this.originY;
        const dist = Math.hypot(ox, oy);
        if (dist > maxRadius * 1.15) {
          const pull = dist - maxRadius * 1.15;
          this.originX += (ox / dist) * pull;
          this.originY += (oy / dist) * pull;
        }
      }
    }, { passive: false });

    const endPointer = (e) => {
      if (e.pointerId !== this.pointerId) return;
      this.pointerId = null;
    };

    c.addEventListener('pointerup', endPointer);
    c.addEventListener('pointercancel', endPointer);
    c.addEventListener('lostpointercapture', endPointer);

    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        // Only prevent default when game canvas is active
        if (this.callbacks.isPlaying?.()) e.preventDefault();
      }
      this.keys.add(code);
      if (!this.callbacks.isPlaying?.()) return;

      if (code === 'KeyQ' || code === 'KeyE' || code === 'AltLeft' || code === 'AltRight' || code === 'Tab') {
        e.preventDefault();
        this.callbacks.onCycleWeapon?.();
      } else if (code === 'Space' || code === 'KeyB') {
        this.callbacks.onMegaBomb?.();
      } else if (code === 'Escape' || code === 'KeyP') {
        this.callbacks.onPause?.();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  // Returns movement delta or normalized stick vector for this frame
  consumeMovement(dt) {
    // Keyboard movement always works as fallback
    let kx = 0;
    let ky = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) kx -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) kx += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) ky -= 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) ky += 1;
    if (kx !== 0 && ky !== 0) {
      const inv = 1 / Math.SQRT2;
      kx *= inv;
      ky *= inv;
    }

    const baseSpeed = 195 * this.sensitivity;

    if (this.pointerId !== null && this.mode === 'drag') {
      const dx = this.dragDx + kx * baseSpeed * dt;
      const dy = this.dragDy + ky * baseSpeed * dt;
      this.dragDx = 0;
      this.dragDy = 0;
      return { dx, dy, vxNorm: Math.max(-1, Math.min(1, dx / Math.max(0.001, baseSpeed * dt))) };
    }

    // Invisible floating joystick
    let jx = 0;
    let jy = 0;
    if (this.pointerId !== null && this.mode === 'joystick') {
      const maxRadius = 46;
      const rx = (this.curX - this.originX) / maxRadius;
      const ry = (this.curY - this.originY) / maxRadius;
      const mag = Math.hypot(rx, ry);
      const deadzone = 0.08;
      if (mag > deadzone) {
        const clamped = Math.min(1, (mag - deadzone) / (1 - deadzone));
        jx = (rx / mag) * clamped;
        jy = (ry / mag) * clamped;
      }
    }

    const vx = Math.max(-1, Math.min(1, jx + kx));
    const vy = Math.max(-1, Math.min(1, jy + ky));

    return {
      dx: vx * baseSpeed * dt,
      dy: vy * baseSpeed * dt,
      vxNorm: vx,
    };
  }
}
