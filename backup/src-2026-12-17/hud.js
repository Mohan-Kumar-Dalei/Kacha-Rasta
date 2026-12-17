import * as THREE from 'three';

// DOM overlay: score/combo, speed, mission panel, popups, prompt and an
// on-screen waypoint marker that clamps to the screen edge.

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.el = {
      score: $('score'), combo: $('combo'), comboBar: $('combo-bar').firstElementChild,
      speed: $('speed'), popups: $('popups'), prompt: $('prompt'),
      mission: $('hud-mission'), mTitle: $('mission-title'), mTimer: $('mission-timer'), mGoal: $('mission-goal'),
      wp: $('waypoint'), wpLabel: $('waypoint').querySelector('span'), wpArrow: $('waypoint').querySelector('.arrow'),
    };
    this._v = new THREE.Vector3();
    this._shown = 0;
  }

  setScore(total, comboPts, mult, comboFrac) {
    this.el.score.textContent = total.toLocaleString();
    this.el.combo.textContent = comboPts > 0 ? `x${mult}  +${comboPts.toLocaleString()}` : '';
    this.el.comboBar.style.width = `${Math.max(0, comboFrac) * 100}%`;
  }

  setSpeed(ms) { this.el.speed.textContent = Math.round(ms * 3.6); }

  popup(text, big = false) {
    if (this.el.popups.childElementCount > 4) this.el.popups.firstElementChild.remove();
    const d = document.createElement('div');
    d.className = 'popup' + (big ? ' big' : '');
    d.textContent = text;
    this.el.popups.appendChild(d);
    setTimeout(() => d.remove(), 1150);
  }

  prompt(text) {
    this.el.prompt.classList.toggle('hidden', !text);
    if (text) this.el.prompt.textContent = text;
  }

  mission(title, timer, goal) {
    this.el.mission.classList.toggle('hidden', !title);
    if (!title) return;
    this.el.mTitle.textContent = title;
    this.el.mTimer.textContent = timer;
    this.el.mGoal.textContent = goal;
  }

  waypoint(pos, camera, label) {
    const wp = this.el.wp;
    if (!pos) { wp.classList.add('hidden'); return; }
    wp.classList.remove('hidden');
    const p = this._v.copy(pos).project(camera);
    const behind = p.z > 1;
    let x = p.x, y = p.y;
    if (behind) { x = -x; y = -y; }
    const off = behind || Math.abs(x) > 0.92 || Math.abs(y) > 0.88;
    if (off) {
      const m = Math.max(Math.abs(x) / 0.92, Math.abs(y) / 0.85, 1e-3);
      x /= m; y /= m;
      if (behind && Math.abs(y) < 0.85) y = -0.85;
    }
    const sx = (x * 0.5 + 0.5) * innerWidth, sy = (-y * 0.5 + 0.5) * innerHeight;
    wp.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -50%)`;
    const ang = off ? Math.atan2(-y, x) * 180 / Math.PI - 90 : 0;
    this.el.wpArrow.style.transform = `rotate(${ang}deg)`;
    this.el.wpLabel.textContent = label;
  }
}
