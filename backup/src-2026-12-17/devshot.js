// Dev helpers:
//  window.__shot(name)  renders one frame and saves it via the dev server.
//  window.__strip(name, frames, everyMs, crop) saves a contact sheet of frames
//  (crop = [x, y, w, h] as fractions of the canvas) to check animation.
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
