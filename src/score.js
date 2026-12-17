// Style combo: every move adds points to a running combo; the multiplier
// grows every 4 moves. Standing on the ground drains the combo timer and
// when it empties the combo is banked (points × multiplier).

const COMBO_TIME = 3.5;

export class Score {
  constructor(hud, sound) {
    this.hud = hud;
    this.sound = sound;
    this.total = 0;
    this.count = 0;
    this.pts = 0;
    this.timer = 0;
    this.best = 0;
    try { this.best = +localStorage.getItem('toofan.bestScore') || 0; } catch { /* storage blocked */ }
  }

  get mult() { return Math.min(8, 1 + Math.floor(this.count / 4)); }

  add(label, base, show = true) {
    this.count++;
    this.pts += base;
    this.timer = COMBO_TIME;
    if (show && label) this.hud.popup(`${label} +${base}`);
  }

  bonus(label, pts) {
    this.total += pts;
    this.hud.popup(`${label} +${pts.toLocaleString()}`, true);
    this._saveBest();
  }

  bank() {
    if (this.count === 0) return;
    const gained = this.pts * this.mult;
    this.total += gained;
    if (this.count >= 4) {
      this.hud.popup(`COMBO x${this.mult}  +${gained.toLocaleString()}`, true);
      this.sound.play('combo');
    }
    this.count = 0;
    this.pts = 0;
    this.timer = 0;
    this._saveBest();
  }

  _saveBest() {
    if (this.total <= this.best) return;
    this.best = this.total;
    try { localStorage.setItem('toofan.bestScore', String(this.best)); } catch { /* storage blocked */ }
  }

  update(dt, player) {
    if (this.count > 0) {
      const onGround = player.state === 'ground' && player.rollT < 0 && player.slideT < 0;
      this.timer -= dt * (onGround ? 1.6 : 0.25);
      if (this.timer <= 0) this.bank();
    }
    this.hud.setScore(this.total, this.pts, this.mult, this.timer / COMBO_TIME);
  }

  onPlayer(type, data, player) {
    switch (type) {
      case 'attach': this.add('', 15, false); break;
      case 'release': {
        const s = Math.round(data.speed);
        if (data.grade === 'perfect') this.add('PERFECT RELEASE', 80 + s);
        else if (data.jump) this.add('BOOST', 40 + s);
        else this.add('', 10 + Math.round(s * 0.5), false);
        break;
      }
      case 'walljump': this.add('WALL JUMP', 40); break;
      case 'vault': this.add('VAULT', 50); break;
      case 'launch': data.perfect ? this.add('PERFECT LAUNCH', 140) : this.add('POINT LAUNCH', 75); break;
      case 'webzip': this.add('', 25, false); break;
      case 'superjump': this.add('CHARGED JUMP', 60); break;
      case 'boost': this.add('LANDING BOOST', 70); break;
      case 'zip': this.add('', 20, false); break;
      case 'trick': this.add(data.name, 150); break;
      case 'wallrun': this.add('', 15, false); break;
      case 'slide': this.add('SLIDE', 30); break;
      case 'slidejump': this.add('SLIDE JUMP', 60); break;
      case 'roll': if (this.count > 0) this.add('ROLL', 30); break;
      case 'heroland': this.add('HERO LANDING', 120); break;
      case 'fell': this.count = 0; this.pts = 0; this.timer = 0; break;
    }
  }
}
