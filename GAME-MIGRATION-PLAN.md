Monorepo Review & Implementation Proposal — TODO #1
1. Workspace Review (verified state)
Nx workspace (nx.json, tsconfig.base.json) with four projects:

    web/ — React + Vite + TanStack Router/Query/Store, Chakra/Tailwind, Storybook. Already has @react-three/fiber ^9.8.2, @react-three/drei ^10.7.9, three ^0.186.1, three-nebula ^13.3.0, @react-three/uikit installed, plus a working asset-free R3F proof-of-concept (web/src/app/components/R3FTest.stories.tsx).
    server/ — NestJS (TypeORM, BullMQ, Socket.IO, JWT…), server-e2e/, infra/ (docker-compose: Postgres+pgvector, Redis/FalkorDB, object storage).
    mobile/ — Expo RN app.
    libs/shared-types/ — shared enums incl. TransactionType.SLOT_BET / SLOT_WIN / JACKPOT_* — slot play is already anticipated in the money model.
    archive/ — legacy artifacts: lucky-charms-playcanvas-script.js (3,258 lines minified PlayCanvas), old-schema.js, old EVM/deposit/withdrawal services.

First priority TODO: "Convert lucky-charms-playcanvas-script.js from PlayCanvas to only use Three.js, ideally make this a generic slot game."
Legacy script analysis (from de-minified inspection)
The file bundles 16 pc.createScript classes:
Layer
	
Scripts
	
Role
Core logic
	
slotMachineLogic (~1,400 lines, the bulk)
	
5 reels × 3 rows, weighted reel strips (reel1..5_array, symbols 1–8 pay, 9 wild, 10 scatter/free-spins, 11 bonus), 20 paylines, getResult(), checkForPayouts() (nested ternary match ladder for 2/3/4/5-of-a-kind), 27-entry paytable (payout_mult1..27), free spins (≥3 scatters → +10), bonus pick-game (3× click boxes), spin physics (WIND UP → SPINNING states, velocity increments)
State/UI managers
	
balanceManager, betManager, winManager, autoPlayManager, doSpin, game
	
Balance roll-up animation, bet ladder 1→5→10→20→50→100 × 20 lines, win tiering (Normal/Big/Huge/Massive at 5×/25×/50× bet), auto-spin queue, spin orchestration via frame counters (stop reels at frames 200/220/240/260/280)
Render primitives
	
sprite, fontRenderer
	
Custom PlayCanvas Shader/VertexBuffer/Command immediate-mode HUD drawing + bitmap-font rendering
Visual extras
	
spriteAnim, coinParticle, standardButterfly(2), stoppingButterfly, lerpAndSlerpCamera(2)
	
Flipbook anim, particle trigger, ambient butterflies, camera A/B transitions
Engine glue
	
entity lookup by name (app.root.findByName("HUD")…), app.fire/on event bus, pc.TweenManager, .sound.play(...)
	
Everything is coupled through string-named entities — the main migration hazard
Key coupling facts: HUD/sprites are screen-space 2D drawn directly on the graphics device (not meshes); 3D symbols are cloned FBX entities positioned on a grid (x = -3.2…3.2 step 1.6; y rows 4.6/3.0/1.4); result RNG uses pc.math.random.
2. Proposed Implementation
Architecture principle: engine-free core + thin R3F shell
Split the monolith into three layers so the game becomes generic/data-driven and the Three.js part stays replaceable:

```
libs/slot-core            (NEW @nx/js library — zero dependencies, pure TS)
web/src/app/game            (R3F/Three.js presentation components)
libs/shared-types           (SpinResult / GameConfig contracts shared with server later)
```

Why a lib? The reel-strip/payline math must be reusable by the mobile app and eventually server-authoritative (TransactionType.SLOT_BET already exists in shared-types).
A. libs/slot-core — generic game core
Generate via npx nx g @nx/js:library slot-core --directory=libs/slot-core --bundler=none, then port:

    GameConfig (JSON) replaces all hard-coded lucky Charms constants:

ts
   interface SlotGameConfig {
     grid: { reels: number; rows: number };                 // 5 × 3 today
     reelStrips: Record<number, SymbolId[]>;                // was reel1_array..reel5_array
     paylines: number[][];                                  // was payline1..20 row-index maps
     paytable: { symbol: SymbolId; pays: Record<count, multiplier> }[]; // was resultN/payout_multN
     specialSymbols: { scatter; wild; bonus };              // ids 10, 9, 11 today
     features: { freeSpins?: {...}; bonusGame?: {...} };    // tunable flags
     bets: number[]; linesBetMultiplier: number;            // [1,5,10,20,50,100] × 20
     rtpTarget?: number;                                    // new: enables calibration
   }
   export const luckyCharms: SlotGameConfig = …              // first "theme pack"

    Pure functions replacing the spaghetti: evaluateSpin(config, stopPositions): SpinResult — replaces the nested-ternary checkForPayouts ladder with a clean left-to-right consecutive-match scan per payline (skip-wild, cap-at-scatter semantics preserved); spinOnce(rng) picks stop positions from strips (replaces pc.math.random with an injectable Rng so the server can seed it later).
    FSM replacing frame-counter orchestration (doSpin.update magic numbers 200/220/…): explicit states IDLE → WIND_UP → SPINNING → REEL_STOP(n) → PAYLINE_ANIM → WIN_PRESENTATION → IDLE driven by elapsed seconds, emitting typed events (spin.started, reel.stopped, win.calculated, feature.freeSpinsAwarded) on a tiny internal emitter — direct analogue of the PlayCanvas app.fire/on bus but decoupled from any scene graph.
    Managers become plain classes consuming/emitting those events: BalanceState (retains the stepped count-up cadence 1/5/10/100/1000), BetState (ladder + max-bet guard), WinState (tier thresholds 5×/25×/50× total bet → Normal/Big/Huge/Massive), AutoPlayController (10/25/50/100 + queue delay 100/250 frames → seconds).

B. web/src/app/game — Three.js / R3F presentation
Mapping each PlayCanvas subsystem:
PlayCanvas
	
Three.js replacement
pc.Entity tree + findByName wiring
	
React component tree; engine instance provided via context/Zustand store (matches existing @tanstack/react-store usage)
Cloned FBX symbol meshes
	
GLTFLoader/useGLTF models per symbol id, instanced on the same grid (x −3.2…3.2 step 1.6, rows y 4.6/3.0/1.4); symbols pool recycled like buildSymbols/removeSymbols
Reel scroll physics (updateSymbolPositions, velocity 0.5 max, ±0.005/0.008 increments)
	
useFrame loop translating symbol groups with wrap-around; keep constants as motion section of config
sprite custom shader/immediate-mode HUD
	
drei <Html> overlay or @react-three/uikit panels (both already installed) for spin/bet/auto buttons — DOM-quality hit-testing replaces the sprite click raycast; payline lines via <Line> (drei)
fontRenderer bitmap font
	
drei <Text> (troika) with bundled font — consistent with the repo's "no network assets" story convention
spriteAnim flipbooks
	
UV-offset material animation on a sprite sheet atlas
coinParticle
	
already-installed three-nebula emitter (triggered when win ≥ 5× bet, same threshold)
butterflies / camera lerps
	
procedural sine-path meshes; camera moves via maath/easing lerp/slerp between two named transform presets
pc.sound.play(...)
	
Howler.js or plain HTMLAudioElement keyed by the same names ("Reel Start", "Win 3", …)
pc.Application.tween
	
GSAP
Deliverables: <SlotMachine config={luckyCharms} /> story in Storybook (nx storybook web), driven entirely by props + engine events — swapping luckyCharms for another JSON theme proves genericity.
C. Server hooks (deferred, cheap later)
POST /games/slot/spin returning seeded SpinResult using the same slot-core lib; balance writes via existing transaction types. Out of scope for this TODO but the library boundary makes it a drop-in.
Rollout plan

    Scaffold libs/slot-core, extract config + types, port evaluateSpin + FSM.
    Build R3F shell: scene, symbol pool, reel motion, HUD overlay, audio, particles.
    Wire shell ↔ engine events; verify full loop (spin → stops → payline anim → win tiers → free spins → bonus pick → autoplay).
    Add second minimal theme config to validate genericity; archive original file untouched.

### DEVELOPER NOTES

Most of the above implementation is already in place, what is needed right now is to: 
-   Wire in the `howler.js` and `GSAP` libraries within the test slot machine game (they need to be available for use, the test slot machine game does not need to play audio but should be easy to add for other slot games.)
-   Ensure that the exact animation flow from the original game is replicated (i.e. reel spinning should match PlayCanvas implementation properly)
-   Replace the nomenclature from "Butterflies" to something generic like "Floating Particles", the Floating Particles should be configurable so that they can be turned on or off. 