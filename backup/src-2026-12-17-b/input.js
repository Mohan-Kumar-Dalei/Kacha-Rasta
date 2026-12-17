// Keyboard + mouse (pointer lock) + gamepad. Touch controls write into
// `this.virtual` (see touch.js). poll() returns one frame of input with
// edge flags (xxxPressed) that are true only on the frame they happen.

const BUTTONS = ['jump', 'swing', 'zip', 'trick', 'interact', 'sprint', 'respawn', 'pause', 'dive', 'shoot'];

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mouse = { swing: false, zip: false, shoot: false };
    this.look = { x: 0, y: 0 };
    this.virtual = { move: { x: 0, y: 0 }, held: {}, lookX: 0, lookY: 0 };
    this.prev = {};
    this.sensitivity = 0.0022;
    this.locked = false;
    this.enabled = true;

    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (['Space', 'Tab'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.swing = this.mouse.zip = this.mouse.shoot = false; });

    canvas.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      if (e.button === 0) this.mouse.swing = true;
      if (e.button === 1) { this.mouse.shoot = true; e.preventDefault(); }
      if (e.button === 2) this.mouse.zip = true;
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.swing = false;
      if (e.button === 1) this.mouse.shoot = false;
      if (e.button === 2) this.mouse.zip = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.look.x += e.movementX * this.sensitivity;
      this.look.y += e.movementY * this.sensitivity;
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) this.mouse.swing = this.mouse.zip = this.mouse.shoot = false;
    });
  }

  requestLock() {
    if (matchMedia('(pointer: coarse)').matches) return;
    try { this.canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* not allowed here */ }
  }

  poll(dt) {
    const k = this.keys;
    const held = {
      jump: k.has('Space'),
      swing: k.has('ShiftLeft') || k.has('ShiftRight') || this.mouse.swing,
      zip: k.has('KeyF') || this.mouse.zip,
      trick: k.has('KeyQ'),
      interact: k.has('KeyG'),
      shoot: k.has('KeyE') || this.mouse.shoot,
      dive: k.has('KeyC'),
      sprint: false,
      respawn: k.has('KeyR'),
      pause: k.has('Escape') || k.has('KeyP'),
    };
    let mx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let my = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    let lx = this.look.x, ly = this.look.y;
    this.look.x = this.look.y = 0;

    // gamepad
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      const dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);
      mx += dz(gp.axes[0]); my -= dz(gp.axes[1]);
      lx += dz(gp.axes[2]) * 2.6 * dt; ly += dz(gp.axes[3]) * 2.0 * dt;
      const b = (i) => gp.buttons[i]?.pressed;
      held.jump ||= b(0);
      held.zip ||= b(6) || b(4);
      held.dive ||= b(1);
      held.shoot ||= b(5);
      held.trick ||= b(2);
      held.interact ||= b(3);
      held.swing ||= b(7);
      held.respawn ||= b(8);
      held.pause ||= b(9);
      break;
    }

    // touch
    const v = this.virtual;
    mx += v.move.x; my += v.move.y;
    lx += v.lookX; ly += v.lookY;
    v.lookX = v.lookY = 0;
    for (const name of BUTTONS) held[name] ||= !!v.held[name];

    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    const out = { move: { x: mx, y: my }, lookX: lx, lookY: ly };
    for (const name of BUTTONS) {
      out[name + 'Held'] = held[name];
      out[name + 'Pressed'] = held[name] && !this.prev[name];
      this.prev[name] = held[name];
    }
    if (!this.enabled) {
      out.move.x = out.move.y = 0;
      for (const name of BUTTONS) if (name !== 'pause') out[name + 'Held'] = out[name + 'Pressed'] = false;
    }
    return out;
  }
}
