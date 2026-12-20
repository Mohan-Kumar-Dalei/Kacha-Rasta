# KACCHA RASTA

An open off-road world to share in the browser, made with Three.js and Rapier. Three cities far apart, a jungle, deep mud, a waterfall and the sea between them. Drive, work, unlock vehicles and powers, and run a city together, up to 12 players on a server. Made for PCs and laptops.

## Run it

```
npm install
npm run dev
```

Then open the address Vite prints. The multiplayer rooms run inside the dev server.

## Host it on Vercel

1. Make a free MongoDB Atlas cluster for the accounts. Under Network Access allow `0.0.0.0/0`, because Vercel has no fixed address, and use a long random database password.
2. In Vercel: Add New Project, then import this repository. `vercel.json` holds the settings.
3. Add these under Environment Variables, then deploy:
   - `MONGODB_URI`: the Atlas connection string
   - `ADMIN_PASSWORD`: at least 12 characters, opens the developer page

The rooms run in the function `api/ws.js`. Vercel ends every connection after five minutes, so the game moves to a fresh one just before that and the player keeps their seat. Vercel may also start a second copy of the server. Each room is then noted in MongoDB, and players who reach the wrong copy try again.

Never put real values in a file that goes to GitHub. `.env.example` lists the names; for your own computer copy it to `.env`, which stays out of git.

## Host it on your own server

Any Node host that stays on will do. Build with `npm install --include=dev && npm run build`, start with `npm start`. Without `MONGODB_URI`, accounts go to `data/accounts.json`, so that folder needs a disk that lasts. To keep the page on another host, build it there with `VITE_SERVER` set to the address of this server.

## Developer page

`/admin.html` gives a player game money: the developer password, the player's account name, the amount. **Unlock everything** opens every vehicle, weapon and power for that player for good. Guests have no account, so nothing can be sent to them.

## Credits

The vehicles, weapons, houses and people are by other artists under CC BY, CC0 and MIT licences. The authors are named in the game's credits and in the `LICENSE.txt` file of each folder in `public/`.
