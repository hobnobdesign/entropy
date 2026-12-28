# Entropy — Design & Architecture Source of Truth

> Living reference document for the **Entropy** project. Keep this updated as architecture, memory layouts, scope, and milestones evolve.

---

## 1. Vision & Inspirations

**Entropy** is a 2.5D isometric, grid-based, turn-based open-world survival RPG.

**Core Inspirations:**
* **Project Zomboid** — Grounded survival, tension, visibility/fog-of-war, containers/scavenging, injuries.
* **RimWorld** — Systemic simulation, body/status modeling, emergent stories, clean tactical readability.
* **Dwarf Fortress** — Deep composable world & item simulation, deterministic world state.
* **Kenshi** — Open-world exploration, usage-based skill progression, limb/injury consequences, gritty freedom.
* **Doors of Trithius** — Tactile turn-based travel/combat, dynamic time/AP pacing, skill trees, crafting, smooth visual feedback over discrete turns.

**Guiding Principle:** *Start small, plan big from the beginning.* Build playable vertical slices while keeping the foundational memory layout, data structures, and JS ↔ WASM boundary clean enough to scale to deep systemic simulation.

---

## 2. Locked-In Technical Stack & Scope

| Area | Decision | Rationale |
| :--- | :--- | :--- |
| **Simulation Core** | Hand-written **WebAssembly Text (WAT)** compiled via **WABT (`wat2wasm`)** | Full control over flat linear memory, zero GC pauses, zero-copy GPU buffer generation, deterministic simulation. |
| **Renderer** | **Custom WebGL2** | Instanced sprite/tile rendering directly from WASM memory, GPU depth sorting, shader-based fog-of-war & dynamic lighting. |
| **UI Layer** | **Vanilla JS + HTML/CSS DOM** (no frameworks) | Dense survival/RPG UIs (inventories, crafting, skill trees, logs) thrive in native DOM; driven by WASM dirty-flag bitmasks. |
| **Turn System** | **Dynamic AP / Time-Unit Timeline** | Every action costs ticks/AP scaled by actor speed; the world advances dynamically around the player (*Doors of Trithius* style). |
| **World Verticality** | **Single-level 2.5D isometric** (like *Kenshi* / *RimWorld*) | Keeps pathfinding, FOV, picking, and chunk storage clean and tractable for initial scope (revisit only if scope intentionally expands later). |
| **Tooling & Tests** | **Node.js** build script + native Node WASM headless test runner | Single-source-of-truth memory layout generation, modular `.wat` assembly, and fast CLI unit tests for A*, FOV, and turn logic. |

---

## 3. Core Architecture: JS Shell vs. WASM Simulation

**Golden Rule:** WASM owns 100% of authoritative game state and simulation rules. JavaScript is a thin presentation, input, UI, asset-packing, and storage shell.

* **WASM Core Owns:**
  * World chunks, tile state, spatial occupancy, pathfinding (A*), line-of-sight & shadowcasting FOV.
  * Entity state (SoA ECS), stats, body/injuries, inventories/containers, skills/XP, crafting rules, AI, turn timeline.
  * Seeded PRNG and deterministic state transitions (Save/Load = serialized simulation arenas).
* **JS Shell Owns:**
  * WebGL2 renderer, sprite/tile texture atlases, camera pan/zoom, animations/tweens, particles, audio.
  * Input handling (screen click → isometric tile picking → high-level commands).
  * Vanilla DOM HUD & drawers (vitals, AP preview, inventory, crafting, skill trees, combat log).
  * Boot-time JSON content loading & packing into WASM static data tables; IndexedDB/file persistence.

---

## 4. The Cohesive JS ↔ WASM Game Loop

Two decoupled loops keep the simulation 100% deterministic while the game feels smooth at 60fps:

1. **JS Presentation Loop (`requestAnimationFrame` @ 60fps):**
   * **Hover / Preview (read-only):** Convert mouse `(mx, my)` → iso tile `(tx, ty)` and query WASM (`preview_path(tx, ty)`) for path tiles & tick/AP cost.
   * **Input → Command Queue:** Clicks and hotkeys push fixed-size `i32` commands (`CLICK_TILE`, `USE_SKILL`, `ATTACK`, `CRAFT`, `WAIT`, `EQUIP`) into WASM's Command Buffer.
   * **Simulation Step:** When no blocking animation is playing, JS invokes `wasm.step()` (or `wasm.step_auto_move()` while following a planned multi-tile path).
   * **Event Playback:** JS drains the WASM Event Buffer (`EntityMoved`, `ProjectileFired`, `DamageDealt`, `SoundEmitted`, `Interrupted`) and plays smooth tweens/FX over real `dt`.
   * **Zero-Copy WebGL2 Render:** JS uploads the WASM Render Instance Buffer directly via `gl.bufferSubData(gl.ARRAY_BUFFER, 0, renderView)`.
   * **Dirty-Flag DOM Sync:** JS checks `dirty_flags` from WASM Page 0 and updates only the DOM panels whose bits are set, then clears the flags.

2. **WASM Discrete Simulation Step (Dynamic Timeline):**
   * Global integer clock `world_tick`; each acting entity has `next_tick` and `speed` (baseline `100`).
   * Action tick cost: `cost = (base_cost * 100) / effective_speed` (modified by encumbrance, injuries, fatigue, skills).
   * Executing a player action updates state atomically, advances `player.next_tick += cost`, and emits visual events.
   * Multi-tile click-to-move stores the path in WASM and steps **one tile per beat** so spotting an enemy or hazard immediately cancels auto-walk.
   * WASM then advances nearby active NPCs whose `next_tick <= player.next_tick` (via a binary min-heap), running their AI and emitting their events.
   * Once the player is next on the timeline again, WASM recomputes FOV, packs visible instances into the Render Instance Buffer, sets UI `dirty_flags`, and returns `WAITING_FOR_PLAYER`.

---

## 5. Memory Layout Strategy (Fixed Arenas, No `malloc`)

Linear memory is partitioned into static, fixed-size Struct-of-Arrays (SoA) arenas.

| Arena / Region | Owner / Direction | Purpose |
| :--- | :--- | :--- |
| **Page 0: Header & Control Block** | Shared | `world_tick`, `rng_state`, `player_id`, `turn_state`, `dirty_flags`, buffer lengths/offsets, debug state. |
| **Command Queue** | JS → WASM | Fixed-size `i32` command records (`type, arg0, arg1, arg2`). |
| **Event Buffer** | WASM → JS | Fixed-size 32-byte visual/audio/log events emitted per sim step. |
| **Render Instance Buffer** | WASM → WebGL2 | GPU-ready interleaved instance array (`world_x, world_y, sprite_id, light_vis, tint_rgba, flags`). |
| **Static Data Tables** | JS → WASM (boot) | Read-only binary tables packed by JS from `data/*.json` (tiles, items, tag-based recipes, skills, creatures). No JSON parsing in WAT. |
| **World Chunk Pool** | WASM | Fixed pool of active chunks (e.g., 9×9 chunks × 16×16 tiles). Compact tile records (terrain, wall/object, flags, visibility, occupant entity ID, item pile head). |
| **ECS / Entity SoA Pools** | WASM | Parallel arrays indexed by `entity_id` (`comp_mask[]`, `pos_x[]`, `pos_y[]`, `next_tick[]`, `speed[]`, `hp[]`, `ai_state[]`), plus dedicated pools for Items, Inventory/Containers, Skills/XP, and Status Effects. |
| **Scratchpad Arena** | WASM | Temporary working memory for A* open/closed heaps, path buffer, and FOV shadowcasting. Cleared fast via `memory.fill`. |

### Single-Source-of-Truth Layout Generation
To eliminate JS ↔ WAT offset drift bugs:
* `schema/layout.mjs` defines every arena base address, capacity, struct stride, and field offset.
* `tools/build.mjs` reads `schema/layout.mjs` and emits matching constants for both WAT and JS, concatenates modular `.wat` source files into one module, and invokes `wat2wasm` to produce the final `.wasm` binary.

---

## 6. Custom WebGL2 Isometric Pipeline

* **Instanced Quad Rendering:** One static unit quad VBO + one dynamic instance buffer streamed directly from WASM memory; draws terrain, walls, items, and actors in 1–2 instanced draw calls using a sprite/tile texture atlas.
* **GPU Depth Sorting:** Vertex shader derives `gl_Position.z` from `(tile_x + tile_y)` plus a small layer bias (`ground < decals/items < walls/actors < overlays`) using the WebGL2 depth buffer + alpha-cutout `discard` in the fragment shader. Translucent FX (fog, highlights, projectiles) render in a second blended pass.
* **Fog of War & Lighting:** Per-tile visibility (`0 = unseen`, `1 = explored/dimmed`, `2 = visible`) and light values passed directly in instance attributes (or an `R8`/`RGBA8` lightmap texture backed by WASM memory).
* **Mouse Picking:** Exact branchless 2×2 inverse isometric projection from `(mouse - camera)` to fractional `(tx, ty)`.

---

## 7. Core Systemic Pillars ("Plan Big")

* **ECS / SoA Composition:** Entities composed via component bitmasks rather than OOP hierarchies.
* **Data-Driven Content (`data/*.json`):** Tiles, items, recipes, skill trees, and creatures authored in JSON and packed into binary WASM tables at startup.
* **Unified Action System:** Every verb (`Move`, `Shoot`, `Melee`, `Reload`, `OpenDoor`, `Craft`, `Bandage`) carries `base_tick_cost`, validation, execution, noise level, and skill XP hooks.
* **Tag-Based Crafting & Nested Containers:** Recipes match item tag bitmasks (`HAS_CUTTING_EDGE`, `MAT_WOOD`, `LIQUID_WATER`) via fast bitwise `i32.and` checks. Items can act as containers holding other items.
* **Survival & Body Simulation:** Stamina, hunger, thirst, temperature, and wounds/bleeding/limb debuffs tied to `world_tick`.
* **Usage-Based Skills & Skill Trees:** Performing actions awards skill XP; skill trees unlock recipes, abilities, and action-cost/accuracy modifiers.
* **Determinism & Binary Saves:** Seeded PRNG in WASM + versioned snapshots of simulation arenas.

---

## 8. Planned Project Structure

```text
entropy/
├── DESIGN.md                  # This living source-of-truth document
├── tools/
│   └── build.mjs              # Generates layout constants (JS+WAT), merges & compiles .wat → .wasm
├── schema/
│   └── layout.mjs             # Single source of truth for memory map, struct sizes & field offsets
├── data/                      # JSON game definitions (tiles, items, recipes, skills, creatures)
├── src/
│   ├── wat/
│   │   ├── header.wat         # Memory import/export, globals, debug imports (log_i32, trap)
│   │   ├── math.wat           # Seeded PRNG, fixed-point helpers, min/max/abs
│   │   ├── world.wat          # Chunk lookup, tile getters/setters, passability, LOS blocking
│   │   ├── ecs.wat            # Entity spawn/despawn, SoA component pools
│   │   ├── astar.wat          # Binary heap + A* pathfinder in scratchpad
│   │   ├── fov.wat            # Shadowcasting FOV + 3-state fog-of-war
│   │   ├── turn.wat           # Timeline scheduler, player/NPC stepping, event emission
│   │   ├── actions.wat        # Unified actions (move, attack, interact, craft)
│   │   └── render_pack.wat    # Packs visible tiles/entities into the WebGL2 instance buffer
│   └── web/
│       ├── index.html
│       ├── style.css
│       ├── main.js            # Boot, JSON→binary data packing, requestAnimationFrame loop
│       ├── wasm_bridge.js     # Loads .wasm, exposes typed-array views & command helpers
│       ├── renderer.js        # Custom WebGL2 instanced iso renderer + shaders + camera
│       ├── input.js           # Camera pan/zoom, screen→iso tile picking, hotkeys
│       └── ui.js              # Dirty-flag driven vanilla DOM panels & combat log
└── tests/
    └── sim.test.mjs           # Headless Node.js unit tests instantiating game.wasm directly
```

---

## 9. Roadmap & Milestones

### Phase 0 — Toolchain & Memory Bridge *(Complete)*
- [x] Verify `node` and `wat2wasm` in shell environment.
- [x] Create `schema/layout.mjs` (initial Page 0 header, command buffer, event buffer, render instance buffer + reserved arenas for Phases 1–4).
- [x] Create `tools/build.mjs` to generate layout constants (`build/generated_layout.wat` & `src/web/generated_layout.js`), concatenate `.wat` modules, and compile `build/game.wasm` via `wat2wasm`.
- [x] Create starter WAT modules (`src/wat/imports.wat`, `math.wat`, `render_pack.wat`, `core.wat`) with `env.log_i32` debug import, command queue, event buffer, and GPU render packer.
- [x] Create headless Node.js test harness (`tests/sim.test.mjs`) verifying WASM memory bridge (6/6 tests passing).
- [x] Create minimal local dev server (`tools/dev_server.mjs`) + `src/web/` shell rendering a WebGL2 instanced isometric scene driven directly from WASM linear memory.

### Phase 1 — Isometric Map, Camera & Click-to-Move *(Complete)*
- [x] Chunked single-level world storage (`src/wat/world.wat`: 4×4 chunks × 16×16 tiles = 64×64 world) + deterministic terrain/ruins/pond/crossroads test map generator.
- [x] Custom WebGL2 instanced isometric renderer (`src/web/renderer.js`) with 2.5D extruded stone walls, layered pine trees, explorer pawn, and GPU depth sorting.
- [x] Camera pan/zoom + exact inverse-isometric mouse-to-tile picking + hovered tile highlight (cyan/amber/red).
- [x] 8-directional A* pathfinder in `src/wat/astar.wat` using scratchpad binary min-heap, weighted terrain costs, and corner-cutting prevention + live hover thick WebGL2 path line & AP cost preview (cyan = this turn, amber = future turns).
- [x] Smooth tile-to-tile walking via `EVT_ENTITY_MOVED` GPU instance patching with per-turn AP budget (`500 AP` default), automatic turn end when AP hits 0, and seamless multi-turn path continuation across turns (`Esc` cancels mid-walk).

### Phase 2 — Dynamic Timeline, FOV & Tactical Combat *(Complete)*
- [x] SoA ECS entity pool (`src/wat/ecs.wat`) inside `ECS_POOLS_BASE` + spatial tile occupancy tracking (`TILE_OFF_OCCUPANT`) with player + 3 hostile archetypes (Scavenger, Raider Scout, Brute).
- [x] Dynamic tick-based NPC timeline scheduler & AI (`src/wat/turn.wat`: patrol, sight detection, chase, melee attack) advancing automatically alongside every player action.
- [x] Exact integer Bresenham LOS & 3-state Fog of War (`src/wat/fov.wat`: Unseen / Explored memory fog / Visible) rendered in WebGL2 shader, plus automatic auto-walk danger interrupts (`EVT_DANGER_SPOTTED`) when a new hostile enters FOV.
- [x] Melee (120 AP) & Ranged (150 AP) tactical combat with LOS/range hit chance calculation, targeting laser preview (`F` Shoot Mode or hover enemy), WebGL2 projectile tracers, integrated enemy overhead HP bars, floating damage/miss/spotted popups, HP/Kills HUD, and Game Over / Restart (`R`).

### Phase 3 — Data Packing, Items, Inventory & Tag-Based Crafting *(Complete)*
- [x] JSON → binary table packer (`src/web/data_packer.js`) loading `data/items.json` (13 survival items with tag bitmasks) & `data/recipes.json` (7 tag-based recipes) directly into `STATIC_DATA_BASE`.
- [x] Runtime item & nested container pool (`src/wat/items.wat` in `ITEMS_BASE`): stackable materials/consumables (`qty` & `maxStack`), starter kit, ground salvage (`SPRITE_LOOT_DROP`), lootable fallen enemy corpses (`EFLAG_CORPSE`, `ILOC_CORPSE`, `SPRITE_CORPSE` with unlooted glint), pickup/drop/equip/use actions, carry weight & Canvas Backpack (`+100` cap + nested item stashing), and equipped weapon combat stats.
- [x] Bitwise stack-aware tag-based crafting (`can_craft_recipe` & `CMD_CRAFT_RECIPE`) consuming ingredients across pockets & backpack while preserving tools, Pine Tree wood harvesting (`$cmd_chop_tree` with carry-cap overflow reporting), 1-scoop `CMD_PICKUP_ALL`, dedicated stable Inventory/Crafting drawer, and auto-appearing contextual **Nearby Loot** panel (`src/web/ui.js`, `src/web/item_icons.js`).
- [x] Readability, terrain & visual polish: WebGL2 X-ray silhouette pass (`gl.depthFunc(gl.GREATER)`) revealing loot, corpses, player & visible hostiles behind trees/walls; grounded depth-sorted isometric path shader with animated marching chevrons & corner-bracket cursor; shoulder-height aerial laser/tracer pass; acoustic sonar pings (`SPRITE_SOUND_PING`); visually held weapons & backpack on the player sprite; high-contrast pill combat popups showing `% hit`; distinct terrain AP costs (Road 75 / Stone 90 / Grass 105 / Mud 180) with live terrain & exact turn-count hover readouts.

### Phase 4 — Survival Vitals, Skill Trees & Open-World Streaming *(Complete)*
- [x] Survival vitals (`HDR_PLAYER_HUNGER`, `HDR_PLAYER_STAMINA`, `HDR_PLAYER_BLEED`) advancing deterministically with `world_tick` (`src/wat/skills.wat`), edible rations/herbs/trail meals (`data/items.json`, `data/recipes.json`), and bleeding wounds cured by medical items.
- [x] Usage-based XP & 4-branch / 8-perk Skill Tree (`data/skills.json`, `src/wat/skills.wat`, `#skills-panel` via `K`) affecting terrain AP costs (`Mud Runner`), carry cap & AP (`Pack Mule`), melee/ranged damage & crits (`Heavy Strike`, `Deadeye`), max HP & bleed resistance (`Iron Skin`), range & accuracy (`Steady Aim`), harvesting (`Lumberjack`), and healing (`Field Medic`).
- [x] Deterministic procedural open-world sector streaming (`$world_generate_sector`, `$stream_to_sector` on map edges `x=0/63` or `y=0/63`) with difficulty scaling by Manhattan distance from Sector `(0, 0)`, preserving player gear, inventory, vitals, and skills seamlessly across sectors.
- [x] Versioned binary Save/Load (`src/web/save_manager.js`, `F5` Save / `F9` Load to IndexedDB + `post_load_refresh` WASM export) snapshotting authoritative WASM simulation arenas directly with ABI version validation.
- [x] Inventory/Crafting/Nearby UX upgrade: unified top-right dock stacking **Nearby Loot** directly above **Inventory** (same glance zone!), clearly framed **Equipped Gear** vs **Pockets** vs **Backpack** cards inside Inventory, simultaneous side-by-side **Inventory (`I`) + Crafting (`B`)** panels, and live green/red per-ingredient crafting checklists (`✓ 2/2 [METAL]`).
- [x] Armed enemies & living wilderness ecosystem: Raiders now wield real weapons visibly in-hand (`Rusty Pipe`, `Scrap Knife`, `Reinforced Spear`, `Iron Cleaver`, `Scrap Crossbow`, `Makeshift Rifle`), shoot ranged weapons in combat, and drop their exact equipped weapon on death; added **Hostile Wild Predators** (`Timber Wolf`, `Feral Boar`, `Grizzly Bear`) and **Non-Hostile Wildlife** (`Forest Deer`, `Wild Hare`, `Wild Bison`) with full ecosystem instincts (grazing, herding, fleeing threats, pack hunting, territorial charging, defensive retaliation, and inter-species clashes) plus `Raw Meat`, `Animal Hide`, and `Roasted Meat` crafting.

### Phase 5 — Grounded Survival, Biomes/POIs, Durability/Spoilage & Icon-Grid UX *(Complete)*
- [x] **Thirst & Water Purification Loop:** Replaced Stamina with **Thirst (`HDR_PLAYER_THIRST`)**; players craft a reusable **Water Vessel** (Hide or Metal), scoop **Dirty Pond Water** from adjacent ponds (1-click water tile or `Fill Water` button), craft & place a flickering **2.5D Campfire (`WALL_CAMPFIRE`)**, and purify water into **Clean Water** (or roast meat) while standing nearby.
- [x] **Real-World Biomes, 2.5D Elevation & Purposeful POIs:** Smooth multi-octave integer noise (`src/wat/world.wat`) generating **Valleys** (with natural ponds/mud banks), **Open Plains**, **Dense Clustered Forests**, and **Hills/Ridges** rendered with 2.5D beveled cliff skirts (`renderer.js`). Replaced random forest clutter with meaningful settlements (**Clustered Village Homes**, bandit-held **General Stores**, **Isolated Farmsteads** with tilled crop plots, and **Roadside Workshops**) with contextual interior loot and sparse natural herbs/branches outdoors.
- [x] **Weapon Durability & Perishable Food Expiration:** Weapons track per-hit durability (`ITEM_OFF_DUR / ITEM_OFF_MAX_DUR`), break at 0, and can be repaired (`CMD_REPAIR_ITEM`) with Metal or Wood; perishable food (`Raw Meat`, `Roasted Meat`, `Trail Meal`, `Wild Herbs`) decays smoothly over `world_tick` (`Fresh → Stale → Spoiling → Spoiled`) while `Canned Rations` never expire.
- [x] **Redesigned Icon-Grid Inventory & Fixed Top-Right Inspector:** 3-slot **Visual Loadout Strip** (Melee | Ranged | Pack), spacious 5-column **Icon Tile Grids** with inline durability/freshness bars, **separate Pocket vs. Backpack weight caps** (with smart pickup overflow & safe backpack unequip), floating top **Nearby Loot** cleanly to the left of open windows, and a **Fixed Top-Right Hover Inspector** (zero cursor-blocking modals!) showing any hovered map tile, creature, corpse, item, or status effect.
- [x] **Day/Night Cycle, Lit Torch, Species Corpses & Clickable Status Help:** Organic **4,000-tick Day/Night Cycle** (`~5.2` turns Day + `~2.8` turns Night) with smooth WebGL2 Dawn/Day/Dusk/Moonlit Night shading + warm flickering firelight pools; craftable **Lit Torch** (`1x [WOOD] + 1x [CLOTH]`, melee light source restoring full 11-tile night vision); **species-accurate fallen corpses in crimson blood pools** tracking who killed whom (`ENT_KILLED_BY_BASE`); **freshness-aware perishable stacking** (slower 4,800-tick Raw Meat decay; stale & fresh stacks stay separate); and iconized **Status Effects** (Bleeding, Hungry/Starving, Parched/Dehydrated, Well-Fed buff, Night Darkness, Torch Lit, Campfire Warmth, Heavy Load) with click-to-open **Context/Help Modal** (plus `?` item guides).
- [x] **Procedural Web Audio Foley, Spatial Distant Hearing, Relaxed Master Time Scale & Categorized Crafting UX:** Zero-dependency Web Audio synthesizer (`src/web/audio.js`) producing surface-accurate footsteps (Grass swish, Dirt gravel crunch, Mud wet squelch, Stone clack), stereo-panned wall-muffled **distant hearing** of unseen moving entities (`EVT_ENTITY_SOUND`), and crisp action foley (melee, slingshot/crossbow/rifle, tree chop, pond scoop, drinking + empty bottle clink, eating, campfire lighting, crafting, looting, mute `M`) with clean silence between actions. Unified relaxed **36,000-tick (72-turn) Master Time Scale** scaling Day/Night (`~50` turns Day + `~22` turns Dusk/Night), Food (`-4`/450t, ~0.44%/turn), Water (`-6`/450t, ~0.67%/turn), perishable decay, and Lit Torch burn cleanly together; toned-down Sector `(0, 0)` spawns (9 hostiles total, scaling up in deeper sectors); starter **Wooden Slingshot** equipped in Ranged slot; full-height docked Crafting panel with survival **Category Tabs** (`All`, `Ready`, `Camp & Water`, `Food`, `Medical`, `Weapons`, `Gear`); **click-to-open floating Selection Menus** on Inventory & Crafting items (with `? More Information`); map-only **Top-Right Hover Inspector**; quiet top-bar drawer toggles (`Inv I`, `Craft B`, `Skills K`); and a sleek **Bottom-Center Survivor Cockpit**.

---

## 10. Status Log

* **2026-12-27:** Defined project vision, tech stack (WAT + Custom WebGL2 + Vanilla JS/DOM), memory-arena architecture, dynamic timeline game loop, and phased roadmap.
* **2026-12-27:** Completed **Phase 0** — verified Node.js (`v26.15.1`) & `wat2wasm` (`1.0.42`), built single-source-of-truth layout codegen, WAT assembler/compiler pipeline, starter WAT sim modules, 6 passing headless Node WASM tests, custom WebGL2 instanced iso renderer, and zero-dependency dev server.
* **2026-12-27:** Completed **Phase 1** — built 64×64 chunked world & ruins generator (`world.wat`), 8-directional weighted A* pathfinder with binary min-heap (`astar.wat`), per-turn AP budget & step-by-step path execution (`core.wat`), 2.5D extruded walls/trees + thick AP-colored path line overlay (`renderer.js`), smooth tile-to-tile walk animation & AP preview HUD (`main.js`), and 6 passing headless WASM tests.
* **2026-12-27:** Completed **Phase 2** — built SoA ECS entity pool (`ecs.wat`), Bresenham LOS & 3-state Fog of War with auto-walk danger interrupts (`fov.wat`), dynamic tick-based NPC timeline AI & melee/ranged combat (`turn.wat`), Fog of War & enemy HP-bar shaders + targeting laser/tracers/floating combat popups (`renderer.js`, `main.js`), and 7 passing headless WASM tests.
* **2026-12-27:** Initialized Git repository and pushed Phases 0–2 to `https://github.com/hobnobdesign/entropy.git`.
* **2026-12-27:** Completed **Phase 3** — built JSON→binary data packer (`data/items.json`, `data/recipes.json`, `data_packer.js`), runtime items/equipment/nested backpack & bitwise tag-based crafting (`items.wat`, `ui.js`), WebGL2 X-ray behind-wall silhouette pass & acoustic sonar pings (`renderer.js`), world-anchored animated damage/heal/loot popups (`main.js`), and 6 passing headless WASM tests. Ready for **Phase 4**.
* **2026-12-27:** Completed **Phase 4** + Inventory/Crafting UX overhaul — moved **Nearby Loot** to top-left, framed **Equipped Gear** vs **Pockets** vs **Backpack** cards, enabled side-by-side **Inventory + Crafting** with live green/red ingredient checklists, added Hunger/Stamina/Bleeding vitals (`skills.wat`), 4 usage-based skills & 8-perk Skill Tree (`K`), deterministic open-world edge-streaming across procedural sectors `(sx, sy)`, IndexedDB binary Save/Load (`F5`/`F9`), and 14 passing headless WASM tests.
* **2026-12-27:** Added **Living Wilderness Ecosystem, Armed Enemies & Top-Right Loot Dock** — unified **Nearby Loot** directly above **Inventory** on the right side of the viewport; armed humanoid Raiders with real visible melee & ranged weapons (`Rusty Pipe`, `Scrap Crossbow`, `Iron Cleaver`, `Makeshift Rifle`) that they fire in combat and drop on death; added 3 hostile predators (`Timber Wolf`, `Feral Boar`, `Grizzly Bear`) and 3 non-hostile wildlife species (`Forest Deer`, `Wild Hare`, `Wild Bison`) with custom WebGL2 silhouettes, grazing/herding/fleeing/hunting/retaliation instincts, inter-species interactions, `Raw Meat`/`Animal Hide`/`Roasted Meat`, and 17 passing headless WASM tests.
* **2026-12-27:** Completed **Phase 5** — replaced Stamina with **Thirst & Water Purification** (craft Water Vessel → collect Dirty Pond Water → build 2.5D flickering Campfire → Purify Water / Roast Meat), added smooth multi-octave **Hills/Valleys/Dense Forests/Open Plains** elevation + purposeful **Village Homes / Bandit Stores / Isolated Farmsteads / Workshops** with contextual interior loot (removing forest clutter), activated **Weapon Durability + Repair** and **Perishable Food Expiration**, redesigned Inventory & Nearby Loot into a clean **5-column Icon Tile Grid + 3-Slot Visual Loadout Strip + Hover Stat Tooltip + Pinned Inspector**, and passed 19/19 headless WASM tests.
* **2026-12-27:** Added **Day/Night Cycle + Lit Torch, Species-Accurate Blood-Pool Corpses, Separate Pocket/Pack Weights, Freshness-Aware Stacking, Fixed Top-Right Inspector & Status Help Modals** — 4,000-tick organic Day/Night lighting + craftable handheld flickering Lit Torch; sprawled species corpses in crimson blood pools tracking who killed whom; independent Pocket (`80w`) vs. Backpack (`100w`) weight caps; slower Raw Meat decay (`4,800t`) with freshness-aware stack separation; top-left Status Effect icon chips + clickable treatment/item Context Modal (`?`); fixed Top-Right Hover Inspector replacing cursor-chasing tooltips; floating top Nearby Loot left of open panels; and 21/21 passing headless WASM tests.
* **2026-12-28:** Added **Unified Relaxed Time Scale, Categorized Full-Height Crafting, Toned-Down Spawn Hostiles & Starter Wooden Slingshot** — unified 36,000-tick (72-turn) day pacing across Day/Night, Food (~0.44%/turn), Water (~0.67%/turn), perishable spoilage & Torch burn; cut Sector `(0, 0)` hostiles from 22 down to 9 (scaling up in deeper sectors); equipped starter **Wooden Slingshot** (`11 DMG`, `range 7`, custom icon, held Y-fork sprite & elastic snap audio); stretched docked Crafting to full vertical height (`top: 12px`–`bottom: 12px`) with intuitive survival Category Tabs (`All`, `Ready`, `Camp & Water`, `Food`, `Medical`, `Weapons`, `Gear`); and passed 23/23 headless WASM tests.
* **2026-12-28:** Added **Smart Backpack-First Stacking, Spoilage-First Crafting, Zero-Jiggle Drawers & Inventory Drag-and-Drop** — picking up, chopping, collecting water, or crafting items that already exist in your Backpack now merges directly into the Backpack; crafting pulls from both Pockets & Backpack, never self-consumes output items (e.g. Roasted Meat), and always consumes perishables closest to spoilage first; fixed crafting/inventory scroll jiggle by decoupling map hover from drawer DOM rebuilds and preserving `scrollTop`; added native HTML5 Drag-and-Drop across Pockets, Canvas Backpack, Equipped Loadout, Nearby Loot, and dropping onto the map; and passed 24/24 headless WASM tests.
