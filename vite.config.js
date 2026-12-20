import { defineConfig } from 'vite';
import { attach } from './server/ws.js';

// The multiplayer rooms ride on the dev server itself: one port for everything.
// host: true lets other laptops on the same Wi-Fi open the game.
export default defineConfig({
  plugins: [{ name: 'rooms', configureServer: (s) => void attach(s.httpServer), configurePreviewServer: (s) => void attach(s.httpServer) }],
  server: { host: true }, worker: { format: 'es' }, build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
});
