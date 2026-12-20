# KACCHA RASTA

An open off-road world to share in the browser, made with Three.js and Rapier. Three cities far apart, a jungle, deep mud, a waterfall and the sea between them. Drive, work, unlock vehicles and powers, and run a city together, up to 12 players on a server. Made for PCs and laptops.

## Run it

```
npm install
npm run dev
```

Then open the address Vite prints. The multiplayer rooms run inside the dev server.

## Host it

The game needs a Node server that stays on, because the rooms live in its memory.

**Everything in one place** (Render, Railway or any Node host):

- Build: `npm install --include=dev && npm run build`
- Start: `npm start`

**Page on Vercel, rooms elsewhere:** set up the Node server as above, then import this repository in Vercel and add the environment variable `VITE_SERVER` with the server's address, for example `https://my-game.onrender.com`. Deploy again whenever that address changes.

Accounts are kept in `data/accounts.json` on the server, so give it a disk that lasts. Without one, accounts are lost when the server restarts.

## Credits

The vehicles, weapons, houses and people are by other artists under CC BY, CC0 and MIT licences. The authors are named in the game's credits and in the `LICENSE.txt` file of each folder in `public/`.
