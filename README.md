# Spidey Royale

Original rooftop action for the browser. Inspired by the traversal and arcade pacing of the GIN 421 Night Shift lab. A shared city and simulation run in local practice or on an authoritative Node WebSocket server. Online matches require 2–10 humans. Room hosts can fill the remaining places with AI opponents. Recruitable bandits are independent of that setting.

Use Node 24. Run `npm ci`, `npm start` and, in another terminal, `npm run dev`. Run `npm test` for simulation tests and `npm run bench -- 2 12 off` or `npm run bench -- 10 15` against the local server for traffic checks. The optional server-only DATABASE_URL enables Neon match records.
