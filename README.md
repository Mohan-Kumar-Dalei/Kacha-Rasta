# TOOFAN: Neon Bay (SwingHero)

An open-world web-swinging game in a neon city, built with three.js and Rapier.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173 (also on your network for a phone)
npm run build      # production build in dist/
npm run preview    # serve the build, with the installable app and offline cache
npm run icons      # redraw the app icons in public/icons
```

## Controls

**Keyboard and mouse**

- **W A S D** move, **mouse** look
- **Hold left-click or Shift**: swing in the air, sprint and wall-run on the ground
- **Space**: jump; in the air a web zip; while sprinting hold it for a charged jump
- **C**: dive in the air; while sprinting, **slide** (Space during a slide = slide jump)
- **Right-click or F**: zip to the marked edge
- **E or middle-click**: web shot, **Q**: trick
- **G**: start a mission at a beam, grab a stranded person
- **R** respawn, **T** skip time, **Y** change weather, **Esc** pause

**Phone and tablet**

- Left thumb: move stick (it appears where you touch)
- Right thumb: drag to look
- Buttons: SWING, JUMP, ZIP, TRICK, DIVE, and START / GRAB near a mission

## Missions

- **Ring Rush** (orange beam): fly through the rings before the timer runs out.
- **Rooftop Rescue** (green beam): someone is stranded on a high roof. Land next
  to them, grab them with **G**, and carry them to the green pad on the street.

## Install as an app

After `npm run build`, host `dist/` over HTTPS (or use `npm run preview` on the
same computer). In Chrome or Edge use **Install app**; on a phone use
**Add to Home screen**. The game then opens full screen and works offline.

## Credits

The hero body is based on Quaternius' Superhero model (CC0), see
`public/models/toofan/LICENSE.txt`.
