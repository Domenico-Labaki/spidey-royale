# Spidey Royale

[Play in your browser](https://domenico-labaki.github.io/spidey-royale/)

A rooftop battle royale set in New York City. Set a callsign and pick a fighter. Your browser remembers your callsign, fighter and anonymous player ID. No sign-in is required. Clearing site storage creates a new identity.

## Play

- **Quick Play** pairs people who chose the same bot setting. Online rooms require 2–10 people. Bot fill adds AI fighters until there are ten contenders.
- **Private** creates a room with a five-character code and an invite link. The host controls bot fill and can launch with two people. A full room launches automatically.
- **Solo** runs a practice match against bots on your device. Toggle Free roam for a peaceful flight and travel shortcuts on the map.
- The last surviving fighter wins. A simultaneous final knockout ends in a draw. Stay within the shrinking ring. Gold bandits have 52 HP and remain in battle even when bot fill is off. Defeat each one yourself, then recruit within 15 m. There is no crew size limit. A knockout by a crew member does not earn another recruit.

## Controls

**M N B** is the default keyboard layout. Open **Controls** on the title screen or in the **Esc** menu to switch to **Classic**, or select an action and press a letter to remap it. Choosing an assigned key swaps the two actions. The move list and prompts reflect your bindings. On the title screen use left and right to pick a fighter, up and down to choose a mode and Enter to start.

| Action | M N B | Classic | Standard controller |
| --- | --- | --- | --- |
| Move or swim | WASD | WASD | Left stick |
| Look independently | Arrows or drag | Arrows or drag | Right stick |
| Swing or glide | Hold Space | Hold Space | Hold RT |
| Twin brake or air brake | Double-tap Space | Double-tap Space | Double-tap RT |
| Jump or kick off a wall | Shift | Shift | LB |
| Directional zip | Shift + Space | Shift + Space | LB + RT |
| Strike, technique, dodge | M, N, B | J, K, L | X, Y, B |
| Sprint, climb, dive or boost | J | M | Left stick click, A, LT |
| City map | Tap K | Tap B | View |
| Interact or recruit | K + M | B + J | RB |
| Use equipped power | K + N | B + K | D-pad down |
| Move list | K + B | B + L | D-pad left |
| Next objective | K + J | B + M | D-pad right |
| Menu | Esc | Esc | Menu |

**Five action letters.** Hold the map key before pressing a shortcut. Release it without choosing a shortcut to see the map. For an interaction you can also tap Ctrl or Command alone. The movement key chooses a skill when pressed. Hold it on foot to sprint, against a wall to climb, in free fall to dive or on a swing or glide to boost. Release and press again to change skills. Sprinting into a building will not start a climb.

On touchscreens, move with the stick and drag the view to look. Hold Swing or Glide to travel. Double-tap Swing or Glide to brake. Press Jump at the same time to zip. Tap the power slot to activate a pickup.

### Pick a roof

1. Start in **Solo** with **Free roam** on. Aim at a visible wall or roof edge and **hold Space**. The line takes about 0.13 seconds to reach its target. Aim is fixed when you press. Releasing before the line attaches cancels the cast.
2. **Double-tap Space** to brake between two separate anchors. Two quick taps bring you to a gradual stop. Hold the second press to stay braced and release to drop. The glider uses air brakes. S steers backward. During a swing, brushing a wall keeps the line attached. Release **Space** to let go. The line reels back over 0.10 seconds. Press and hold again during that animation to queue the next shot.
3. The turquoise marker on a roof predicts touchdown if you release now and maintain your steering. Steer into a reachable edge or climb to the lip to pull straight onto the roof automatically. Press **Shift** on foot to jump immediately. Hold it for a higher jump.
4. Press **Shift + Space** together for a low forward launch. During a swing, keep Space down and tap Shift to zip. Add any WASD direction to aim, including diagonals. It works on foot and in the air. If no anchor is in range, you still get a short burst. A brief cooldown prevents repeated upward launches.

The label below health shows casting, attachment, retraction, brake and zip recovery. In the storm, follow the yellow arrow toward the safe ring. The number shows how far you have to travel to cross the boundary.

Spider-Man favors longer arcs. Black Cat fires a grapple with a quick winch for tight turns. Venom’s tendrils stretch before pulling him into an arc. Green Goblin uses Space to deploy his board. When falling, tap Space for a bomb lift. If already gliding, release and press again. Hold after launch to glide. The lift deals no damage and only fires again once you start descending. Hold the movement key to climb. Powered flight and braking draw on a six-second reserve. Coasting still works after it runs out. Land or swim to refill.

### Win a duel

Press once per action. One slightly early follow-up can be buffered. **M → M → M** is a grounded sequence. Try **M → N** to launch a rival. Stay grounded or press **Shift** to follow, then **M → N** to strike and slam. In Classic the full input is **J → K → Shift → J → K**. Either full example deals 25 damage against a rival without powers. An unboosted 200 HP fighter can survive seven clean sequences.

Dodge with **B** just before impact, then press **M** or **N** to counter. Use **S + N** up close to grab, then **M** to strike, aim and press **N** to throw, or use **S + N** again for a downward throw. A damaging impact breaks the victim’s line, glide or rooftop pull-up. A fully absorbed hit preserves movement. Consecutive hits share one stun deadline.

The HUD shows the current sequence, follow-ups and remaining time. All 36 entries for each fighter are available immediately, including openers, contextual branches, counters and finishes. In a battle, use Strike and Technique to cycle surviving fighters while spectating.

Human opponents have a red PLAYER tag and a white ring on the map. Bots have a BOT tag and a hollow marker. Small dots show neutral bandits in gold, your crew in teal and enemy guards in orange.

## Explore New York

Select **Solo** and enable **Free roam**. Tap B in Classic or K in M N B to open the map. Use the numbered shortcuts 1–8 for fast travel, or Tab and Enter to select a map control. Switch between Manhattan, the five boroughs and a close view. Fast travel is disabled in competitive play.

The loading percentage tracks completed startup files and final setup. On supported browsers the game caches the client and visited districts. A subsequent launch checks the small HTML page for updates. The browser may evict stored files, and online matches always need a connection.

The battle ring, starting positions and city activities are centered on Manhattan. A Web Worker draws nearby neighborhoods as you move through the other boroughs. The server loads collision data for active rooms. An initial visit may briefly show loading while the browser fetches that area.

Pass two gates and beat the other route to the finish. Raid the stronghold by defeating its three guards and reaching the locker. Strike the flying courier and catch its falling parcel. Follow rooftop beacons to hidden caches. A signal cache appears after 35 seconds.

Move close to collect one temporary power. Spend it before collecting another. Rush increases traversal speed by 15%. Guard absorbs up to 18 damage. Echo sends a harmless double along your recent path. Rage adds three damage to each of the next three unblocked rival hits for up to six seconds.

## Run locally

Use Node.js 24 and run `npm ci`. Start the WebSocket server with `npm start`, then run `npm run dev` in another terminal. The server defaults to port 8787. Practice and free roam run without a server.

- `npm test` runs deterministic Node tests for traversal, combat, discovery, multiplayer and scoring.
- `npm run test:browser` builds a production preview and verifies the M N B controls, remapping, move list and saved boroughs with a fresh Chrome profile. Install Chrome or set `CHROME_CHANNEL` to a locally installed Playwright Chromium channel.
- `npm run test:motion` stress-tests 1,200 deterministic movement routes and checks anchor selection in streamed boroughs.
- After a build, `npm run test:peers` checks two independent browser profiles against a local test host. `npm run test:devices` exercises emulated touch and gamepad input. Pass a directory after `--` to save screenshots.
- `npm run test:seam` checks a cold and warm cross-district dive in two browsers. Stop any other server on port 8787 before the two-player tests.
- `npm run test:replay` saves screenshots and the input recording for two roof approaches and four duels in `replay/`. The test hooks exist only in temporary builds.
- `npm run build` writes the static GitHub Pages client to `dist/`.
- `npm run bench -- 2 12 off` and `npm run bench -- 10 15 off` exercise the running local server with simulated clients. Each measurement reports server-to-client application traffic. Browser, transport, TLS and HTTP overhead vary. For the two-room soak run `npm run bench -- 10 1800 off soak`. Replace `1800 off soak` with `60 off dense` or `60 off spread` for the isolated crew and convergence tests.

## Hosting and data

Rendering is capped at 60 FPS. Physics runs at 30 ticks per second. Client and server use protocol 9. A version mismatch prevents joining until the matching build is available. GitHub Actions checks and publishes the static client on main. Render runs the authoritative Node server with a 30 Hz simulation and 10 Hz snapshot stream. Button presses and releases go out on the next simulation step. Continuous steering updates at 10 Hz. Faraway and idle actors send fewer updates. The server defaults to two concurrent rooms, stores live matches in memory and exposes `/health`, `/play` and `/leaders`. Restarting the server ends active rooms. A sleeping instance can take time to accept the first connection.

Set `DATABASE_URL` only on the server for optional Neon scoring. Match results use a single write and the leaderboard caches reads for two minutes. The leaderboard shows callsigns and match totals. Local games and forfeits do not post scores. The optional server variables `ORIGINS`, `MAX_ROOMS` and `PORT` control access and capacity. Use `VITE_ARENA` to point the client at a different HTTP service.

## Credits

An unofficial fan project. The character designs draw on supplied reference pictures. The game uses custom costumes, animation, shaders, effects and synthesized audio. No commercial game files are included. The characters belong to their respective rights holders. No endorsement is implied.

The five-borough map uses simplified NYC Open Data geography rotated to align with Manhattan avenues. Horizontal distances are compressed to about 21% of real scale. The street centerlines, bridges, shores and named tower locations follow the survey. Major towers keep their original game heights (about 53% of real height). Low roofs are raised into stepped 16–42 m tiers to support repeated swings. Adjacent narrow properties share a facade where the gap would be too small to use. This produces 13,755 Manhattan roofs and 174,302 roofs from the 865,164 additional surveyed footprints in 191 streamed districts. To regenerate the map from the earlier data, see [the optional map builder](tools/city_blocks.py). Small outbuildings are omitted. Facades, vehicles, road markings, bridge geometry, vegetation and water reflections are stylized. Neighborhood names use approximate statistical areas outside Manhattan. See [city sources](public/notices/City.txt), [CC0 anatomy sources](public/notices/Anatomy.txt) and [third-party notices](public/notices).
