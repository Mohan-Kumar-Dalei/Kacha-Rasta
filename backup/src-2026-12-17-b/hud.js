import * as THREE from 'three';
import { TUNE } from './config.js';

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
    for (const id of ['lock', 'perch', 'crosshair', 'ammo', 'flow']) this.el[id] = $(id);
    this.el.ammo.innerHTML = '<i></i>'.repeat(TUNE.shotMax);
    this._v = new THREE.Vector3();
    this._shown = 0;
  }

  setScore(total, comboPts, mult, comboFrac) {
    this.el.score.textContent = total.toLocaleString();
    this.el.combo.textContent = comboPts > 0 ? `x${mult}  +${comboPts.toLocaleString()}` : '';
    this.el.comboBar.style.width = `${Math.max(0, comboFrac) * 100}%`;
  }

  setSpeed(ms) { this.el.speed.textContent = Math.round(ms * 3.6); }

  _pin(el, x, y, z, camera) {
    const p = this._v.set(x, y, z).project(camera);
    const on = p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1;
    el.classList.toggle('hidden', !on);
    if (on) el.style.transform = `translate(${(p.x * 0.5 + 0.5) * innerWidth}px, ${(-p.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -50%)`;
  }

  // markers for what the next press would do: web shot lock, landing spot,
  // and a ring round the crosshair while a release would be perfect
  action(player, targets, camera) {
    const d = targets.locked, s = player.perch, E = this.el;
    if (d) { this._pin(E.lock, d.pos.x, d.pos.y, d.pos.z, camera); E.lock.dataset.hits = d.hits; } else E.lock.classList.add('hidden');
    if (s && s.kind !== 'wall' && player.state !== 'zip') this._pin(E.perch, s.x, s.y, s.z, camera); else E.perch.classList.add('hidden');
    const climb = Math.atan2(player.vel.y, Math.hypot(player.vel.x, player.vel.z)) * 57.3;
    E.crosshair.classList.toggle('sweet', player.state === 'swing' && player.stateTime > 0.25 && climb >= TUNE.sweetMin && climb <= TUNE.sweetMax);
    if (this._ammo !== targets.ammo) { this._ammo = targets.ammo; [...E.ammo.children].forEach((e, i) => e.classList.toggle('on', i < targets.ammo)); }
    E.flow.style.width = `${player.flow * 100}%`;
  }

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
