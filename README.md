# Spidey Royale

[Play in your browser](https://domenico-labaki.github.io/spidey-royale/)

A rooftop battle royale set in New York City. Set a callsign and pick a fighter. Your browser remembers your callsign, fighter and anonymous player ID. No sign-in is required. Clearing site storage creates a new identity.

## Play

- **Quick Play** pairs people who chose the same bot setting. Online rooms require 2–10 people. Bot fill adds AI fighters until there are ten contenders.
- **Private** creates a room with a five-character code and an invite link. The host controls bot fill and can launch with two people. A full room launches automatically.
- **Solo** runs a practice match against bots on your device. Toggle Free roam for a peaceful flight and travel shortcuts on the map.
- The last surviving fighter wins. Stay within the shrinking ring. Gold bandits remain in battle even when bot fill is off. Defeat each one yourself, then recruit within 15 m. There is no crew size limit. A knockout by a crew member does not earn another recruit.

## Keyboard-first controls

Open **Controls** from the title screen or the **Esc** menu. Choose **Classic** or **M N B**. To customize either layout, select an action and press a letter. Choosing an assigned key swaps the two actions. The browser remembers your layout. At the title screen, choose a fighter with the left and right arrows and a mode with up and down. Press Enter to play.

| Action | Classic | M N B | Gamepad |
| --- | --- | --- | --- |
| Move and swim | WASD | WASD | Left stick |
| Look around | Arrow keys or drag | Arrow keys or drag | Right stick |
| Swing or glide | Hold Space | Hold Space | Hold RT |
| Jump or air dash | Tap Shift | Tap Shift | A |
| Climb | Shift + W at a wall | Shift + W at a wall | Hold A into the wall |
| Dive | Shift + S | Shift + S | LT |
| Strike or launch | J or K | M or N | X or Y |
| Ranged move or signature | Shift + J or Shift + K | Shift + M or Shift + N | LB or D-pad up |
| Interact, recruit or spend a power | E | B | RB to interact, D-pad down for power |
| Dodge | Shift + E | Shift + B | B |
| Map | M | G | View |
| Next objective | T or E on map | T or B on map | D-pad right |
| Move list or menu | B or Esc | L or Esc | Menu |

Hold Space to swing from one anchor. Release and press Space again to grab another, even during a dive. Use the down arrow to look at the rooftops and WASD to adjust your approach. The turquoise ring predicts a rooftop landing if you release travel while keeping the same steering. Move into water to swim. Hold Space while swimming for more speed or tap Shift to leap out. Tap once for each strike. Holding the key will never extend a chain. Try **K J J K** in Classic or **N M M N** in M N B to launch, chase and slam. Every fighter has 35 unlocked sequences. Turn the slam into a six-press sequence with **K J J (Shift + J) J K** or **N M M (Shift + M) M N**. Release Shift after the ranged attack. The HUD shows your sequence, follow-ups and remaining time. The move list updates when you change keys.

Human opponents have a red PLAYER tag and a white ring on the map. Bots have a BOT tag and a hollow marker. Small dots show neutral bandits in gold, your crew in teal and enemy guards in orange.

## Explore New York

Select **Solo** and enable **Free roam**. Open the map with M in Classic or G in M N B. Use the numbered shortcuts 1–8 for fast travel, or Tab and Enter to select a map control. Switch between Manhattan, the five boroughs and a close view. Fast travel is disabled in competitive play.

The loading percentage tracks completed startup files and final setup. On supported browsers the game caches the client and visited districts. A subsequent launch checks the small HTML page for updates. The browser may evict stored files, and online matches always need a connection.

The battle ring, starting positions and city activities are centered on Manhattan. A Web Worker draws nearby neighborhoods as you move through the other boroughs. The server loads collision data for active rooms. An initial visit may briefly show loading while the browser fetches that area.

Pass two gates and beat the other route to the finish. Raid the stronghold by defeating its three guards and reaching the locker. Strike the flying courier and catch its falling parcel. Follow rooftop beacons to hidden caches. A signal cache appears after 35 seconds.

Walk or fly close to collect one temporary power. Spend it before collecting another. Rush increases traversal speed, Guard absorbs damage, Echo sends a harmless double along your recent path, and Rage builds signature energy from hits on rival fighters.

## Run locally

Use Node.js 24 and run `npm ci`. Start the WebSocket server with `npm start`, then run `npm run dev` in another terminal. The server defaults to port 8787. Practice and free roam run without a server.

- `npm test` runs deterministic Node tests for traversal, combat, discovery, multiplayer and scoring.
- `npm run test:browser` builds a production preview and verifies the M N B controls, remapping, move list and saved boroughs with a fresh Chrome profile. Install Chrome or set `CHROME_CHANNEL` to a locally installed Playwright Chromium channel.
- `npm run build` writes the static GitHub Pages client to `dist/`.
- `npm run bench -- 2 12 off` and `npm run bench -- 10 15 off` exercise the running local server with simulated clients. Each measurement reports server-to-client application traffic. Browser, transport, TLS and HTTP overhead vary.

## Hosting and data

GitHub Actions checks and publishes the static client on main. Render runs the authoritative Node server with a 30 Hz simulation and 10 Hz snapshot stream. Button presses and releases go out on the next simulation step. Continuous steering updates at 10 Hz. Faraway and idle actors send fewer updates. The server defaults to two concurrent rooms, stores live matches in memory and exposes `/health`, `/play` and `/leaders`. Restarting the server ends active rooms. A sleeping instance can take time to accept the first connection.

Set `DATABASE_URL` only on the server for optional Neon scoring. Match results use a single write and the leaderboard caches reads for two minutes. The leaderboard shows callsigns and match totals. Local games and forfeits do not post scores. The optional server variables `ORIGINS`, `MAX_ROOMS` and `PORT` control access and capacity. Use `VITE_ARENA` to point the client at a different HTTP service.

## Credits

An unofficial fan project. The character designs draw on supplied reference pictures. The game uses custom costumes, animation, shaders, effects and synthesized audio. No commercial game files are included. The characters belong to their respective rights holders. No endorsement is implied.

The five-borough map uses simplified NYC Open Data geography rotated to align with Manhattan avenues. Horizontal distances are compressed to about 21% of real scale and heights to about 53%. Manhattan groups some adjacent footprints. The other boroughs use 191 streamed tiles with 865,164 additional footprints. Small outbuildings are omitted. Facades, vehicles, road markings, bridge geometry, vegetation and water reflections are stylized. Neighborhood names use approximate statistical areas outside Manhattan. See [city sources](public/notices/City.txt), [CC0 anatomy sources](public/notices/Anatomy.txt) and [third-party notices](public/notices).
