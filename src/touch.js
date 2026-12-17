// Phone and tablet controls. A floating stick on the left half moves, a drag
// on the right half looks around, and the round buttons press game buttons.
// Everything is written into `input.virtual`, which Input.poll() reads.

const STICK_R = 50;          // px from centre to full tilt
const LOOK_SENS = 0.0055;    // radians of camera turn per px of drag

export function installTouch(input) {
  const v = input.virtual;
  const $ = (id) => document.getElementById(id);
  const zone = $('stick-zone'), stick = $('stick'), knob = $('knob'), look = $('look-zone');

  // ---- move stick: appears where the thumb lands, springs back when lifted
  let stickId = null, cx = 0, cy = 0;
  const homeStick = () => { stick.style.left = ''; stick.style.top = ''; knob.style.transform = ''; };
  zone.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    stickId = e.pointerId;
    zone.setPointerCapture(e.pointerId);
    const r = zone.getBoundingClientRect();
    cx = e.clientX; cy = e.clientY;
    stick.style.left = `${cx - r.left}px`;
    stick.style.top = `${cy - r.top}px`;
    e.preventDefault();
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > STICK_R) { dx *= STICK_R / d; dy *= STICK_R / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    // a small dead zone, then full speed comes quickly
    const k = Math.min(1, Math.max(0, (d / STICK_R - 0.12) / 0.75)) / (Math.hypot(dx, dy) || 1);
    v.move.x = dx * k;
    v.move.y = -dy * k;
  });
  const endStick = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    v.move.x = v.move.y = 0;
    homeStick();
  };
  zone.addEventListener('pointerup', endStick);
  zone.addEventListener('pointercancel', endStick);

  // ---- look: drag anywhere on the right half
  const lookers = new Map();
  look.addEventListener('pointerdown', (e) => {
    lookers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    look.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  look.addEventListener('pointermove', (e) => {
    const p = lookers.get(e.pointerId);
    if (!p) return;
    v.lookX += (e.clientX - p.x) * LOOK_SENS;
    v.lookY += (e.clientY - p.y) * LOOK_SENS;
    p.x = e.clientX; p.y = e.clientY;
  });
  const endLook = (e) => lookers.delete(e.pointerId);
  look.addEventListener('pointerup', endLook);
  look.addEventListener('pointercancel', endLook);

  // ---- buttons: held while a finger is on them; a drag off the button lets go
  for (const btn of document.querySelectorAll('#buttons [data-btn]')) {
    const name = btn.dataset.btn;
    const ids = new Set();
    const set = () => { v.held[name] = ids.size > 0; btn.classList.toggle('on', ids.size > 0); };
    btn.addEventListener('pointerdown', (e) => {
      ids.add(e.pointerId);
      btn.setPointerCapture(e.pointerId);
      set();
      e.preventDefault();
    });
    const up = (e) => { ids.delete(e.pointerId); set(); };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', up);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // let go of everything when the app goes to the background
  const reset = () => {
    v.move.x = v.move.y = 0;
    for (const k of Object.keys(v.held)) v.held[k] = false;
    document.querySelectorAll('#buttons .on').forEach((b) => b.classList.remove('on'));
    stickId = null; lookers.clear(); homeStick();
  };
  addEventListener('blur', reset);
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); });
}
