# Spidey Royale

[Play in your browser](https://domenico-labaki.github.io/spidey-royale/)

A rooftop battle royale inspired by the GIN 421 Night Shift lab. Set a callsign and pick a fighter. Your browser remembers your callsign, fighter and anonymous player ID. No sign-in is required. Clearing site storage creates a new identity.

## Play

- **Quick Play** pairs people who chose the same bot setting. Online rooms require 2–10 people. Bot fill adds AI fighters until there are ten contenders.
- **Private** creates a room with a five-character code and an invite link. The host controls bot fill and can launch with two people. A full room launches automatically.
- **Solo** runs a practice match against bots on your device. Toggle Free roam for a peaceful flight and travel shortcuts on the map.
- The last surviving fighter wins. Stay within the shrinking ring. Gold bandits remain in battle even when bot fill is off. Defeat each one yourself, then recruit within 15 m. There is no crew size limit. A knockout by a crew member does not earn another recruit.

## Controls

| Action | Keyboard and mouse | Gamepad |
| --- | --- | --- |
| Move and look | WASD and mouse or arrows | Left and right sticks |
| Swing or glide | Hold Space or right mouse | Hold RT |
| Jump or air dash | Shift | A |
| Dive | V | LT |
| Strike, launch, ranged attack | Z or left mouse, X, C | X, Y, LB |
| Perfect dodge | F | B |
| Signature | Q | D-pad up |
| Recruit or interact | E | RB |
| Change objective | T | D-pad right |
| Use power | R | D-pad down |
| Map and zoom | M or Tab, then click or scroll | View, then select Zoom |
| Move list and menu | B and Esc | Menu |

Build momentum on the downswing and release for lift. Moving into a wall makes your fighter climb. Try **X Z Z X** to launch, chase and slam. Every fighter starts with all 22 sequences unlocked. Open the move list to see what each input does with your current fighter.

## Explore Manhattan

Pass two gates and beat the other route to the finish. Raid the stronghold by defeating its three guards and reaching the locker. Strike the flying courier and catch its falling parcel. Follow rooftop beacons to hidden caches. A signal cache appears after 35 seconds.

Walk or fly close to collect one temporary power. Spend it before collecting another. Rush increases traversal speed, Guard absorbs damage, Echo sends a harmless double along your recent path, and Rage builds signature energy from hits on rival fighters.

## Run locally

Use Node.js 24 and run `npm ci`. Start the WebSocket server with `npm start`, then run `npm run dev` in another terminal. The server defaults to port 8787. Practice and free roam run without a server.

- `npm test` runs deterministic Node tests for traversal, combat, discovery, multiplayer and scoring.
- `npm run build` writes the static GitHub Pages client to `dist/`.
- `npm run bench -- 2 12 off` and `npm run bench -- 10 15 off` exercise the running local server with simulated clients. Each measurement reports server-to-client application traffic. Browser, transport, TLS and HTTP overhead vary.

## Hosting and data

GitHub Actions checks and publishes the static client on main. Render runs the authoritative Node server with a 30 Hz simulation and 10 Hz snapshot stream. Faraway and idle actors send fewer updates. The server defaults to two concurrent rooms, stores live matches in memory and exposes `/health`, `/play` and `/leaders`. Restarting the server ends active rooms. A sleeping instance can take time to accept the first connection.

Set `DATABASE_URL` only on the server for optional Neon scoring. Match results use a single write and the leaderboard caches reads for two minutes. The leaderboard shows callsigns and match totals. Local games and forfeits do not post scores. The optional server variables `ORIGINS`, `MAX_ROOMS` and `PORT` control access and capacity. Use `VITE_ARENA` to point the client at a different HTTP service.

## Credits

An unofficial fan project. The character designs draw on supplied reference pictures. The game uses custom costumes, animation, shaders, effects and synthesized audio. No commercial game files are included. The characters belong to their respective rights holders. No endorsement is implied.

The compressed Manhattan map uses simplified NYC Open Data geometry. See [city sources](public/notices/City.txt), [CC0 anatomy sources](public/notices/Anatomy.txt) and [third-party notices](public/notices).
