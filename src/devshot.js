// Dev helpers:
//  window.__shot(name)  renders one frame and saves it via the dev server.
//  window.__strip(name, frames, everyMs, crop) saves a contact sheet of frames
//  (crop = [x, y, w, h] as fractions of the canvas) to check animation.
//  window.__film(name, opts) steps the game itself with scripted input and
//  films the hero from a fixed angle; returns the contact sheet's path and a log.
export function installShot(render, canvas) {
  if (!import.meta.env.DEV) return;
  const post = async (name, url) => {
    const r = await fetch('/__shot?name=' + encodeURIComponent(name), { method: 'POST', body: url });
    return r.text();
  };
  window.__shot = async (name = 'shot') => {
    render();
    return post(name, canvas.toDataURL('image/jpeg', 0.88));
  };
  const blank = () => {
    const o = { move: { x: 0, y: 0 }, lookX: 0, lookY: 0 };
    for (const b of ['jump', 'swing', 'zip', 'trick', 'interact', 'sprint', 'respawn', 'pause', 'dive', 'shoot']) o[b + 'Held'] = o[b + 'Pressed'] = false;
    return o;
  };
  // opts: setup(game), script(t, inp, game), skip (s before filming), frames,
  // every (s), view 'side'|'front'|'back'|'game', dist, crop, cols, log(game)
  window.__film = async (name, o) => {
    const G = window.__game, dt = 1 / 60;
    G.frozen = true;
    o.setup?.(G);
    const prev = {}, log = [];
    let t = 0;
    const step = () => {
      const inp = blank();
      o.script?.(t, inp, G);
      for (const k of Object.keys(inp)) if (k.endsWith('Held')) { const n = k.slice(0, -4) + 'Pressed'; inp[n] ||= inp[k] && !prev[k]; prev[k] = inp[k]; }
      G.advance(dt, inp);
      t += dt;
    };
    for (let i = 0; i < Math.round((o.skip || 0) / dt); i++) step();
    const n = o.frames || 8, cols = o.cols || Math.min(n, 6), rows = Math.ceil(n / cols);
    const crop = o.crop || [0.32, 0.12, 0.36, 0.76];
    const cw = Math.round(canvas.width * crop[2]), ch = Math.round(canvas.height * crop[3]), k = Math.min(1, 330 / cw);
    const sheet = document.createElement('canvas');
    sheet.width = Math.round(cw * k) * cols; sheet.height = Math.round(ch * k) * rows;
    const g = sheet.getContext('2d');
    const cam = G.camera, P = G.player;
    for (let i = 0; i < n; i++) {
      const keep = [cam.position.clone(), cam.quaternion.clone(), cam.fov];
      if (o.view !== 'game') {
        const f = P.vel.clone().setY(0); if (f.lengthSq() < 1) f.copy(P.facing); f.normalize();
        const s = f.clone().set(-f.z, 0, f.x), v = o.view || 'side', D = o.dist || 3.4;
        const c = P.pos.clone();
        if (v === 'side') c.addScaledVector(s, D); else if (v === 'left') c.addScaledVector(s, -D); else if (v === 'front') c.addScaledVector(f, D); else if (v === 'out') c.addScaledVector(P.wallN, D); else c.addScaledVector(f, -D);
        c.y += o.rise || 0;
        cam.position.copy(c); cam.lookAt(P.pos); cam.fov = 45; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      }
      render();
      g.drawImage(canvas, canvas.width * crop[0], canvas.height * crop[1], cw, ch, (i % cols) * Math.round(cw * k), Math.floor(i / cols) * Math.round(ch * k), Math.round(cw * k), Math.round(ch * k));
      cam.position.copy(keep[0]); cam.quaternion.copy(keep[1]); cam.fov = keep[2]; cam.updateProjectionMatrix();
      if (o.log) log.push(o.log(G, t));
      for (let j = 0; j < Math.max(1, Math.round((o.every || 0.05) / dt)); j++) step();
    }
    if (!o.stay) G.frozen = false;
    return { file: await post(name, sheet.toDataURL('image/jpeg', 0.85)), log };
  };
  window.__strip = async (name = 'strip', frames = 8, everyMs = 50, crop = [0.3, 0.1, 0.4, 0.8]) => {
    const cw = Math.round(canvas.width * crop[2]), ch = Math.round(canvas.height * crop[3]);
    const cols = Math.min(frames, 4), rows = Math.ceil(frames / cols);
    const sheet = document.createElement('canvas');
    sheet.width = cw * cols; sheet.height = ch * rows;
    const g = sheet.getContext('2d');
    for (let i = 0; i < frames; i++) {
      await new Promise((r) => setTimeout(r, everyMs));
      render();
      g.drawImage(canvas, canvas.width * crop[0], canvas.height * crop[1], cw, ch, (i % cols) * cw, Math.floor(i / cols) * ch, cw, ch);
    }
    return post(name, sheet.toDataURL('image/jpeg', 0.85));
  };
}
