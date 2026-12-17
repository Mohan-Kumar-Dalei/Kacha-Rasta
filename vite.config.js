import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

// Dev-only: lets the page save a full-resolution screenshot to ./shots
const devShots = {
  name: 'dev-shots',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__shot', (req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const name = (new URL(req.url, 'http://x').searchParams.get('name') || 'shot').replace(/[^\w-]/g, '');
        const dir = path.resolve('shots');
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, name + '.jpg');
        fs.writeFileSync(file, Buffer.from(body.split(',')[1] || '', 'base64'));
        res.end(file);
      });
    });
  },
};

export default defineConfig({
  plugins: [devShots],
  build: {
    // main.js awaits Rapier's WASM init at the top level
    target: 'es2022',
    chunkSizeWarningLimit: 3000,
  },
});
