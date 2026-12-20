import { defineConfig } from 'vite';
import { attach } from './server/ws.js';
import { admin } from './server/admin.js';

const rooms = (s) => { attach(s.httpServer); s.middlewares.use('/api/admin', admin); };

// The multiplayer rooms ride on the dev server itself: one port for everything.
// host: true lets other laptops on the same Wi-Fi open the game.
export default defineConfig({
  plugins: [{ name: 'rooms', configureServer: rooms, configurePreviewServer: rooms }],
  server: { host: true }, worker: { format: 'es' }, build: { target: 'es2022', chunkSizeWarningLimit: 4000, rolldownOptions: { input: ['index.html', 'admin.html'] } },
});
