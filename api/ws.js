import http from 'node:http';
import { attach } from '../server/ws.js';

// On Vercel the rooms live in this function. A connection may last five minutes
// there, so players are asked to move to a fresh one shortly before that.
const server = http.createServer((req, res) => res.writeHead(426).end('The game connects here'));
attach(server, { all: true, swap: 270000 });
export default server;
