import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LAYOUT, ARENAS } from "../src/web/generated_layout.js";
import { packStaticDataToWasm } from "../src/web/data_packer.js";
import { serializeWasmState, deserializeWasmState } from "../src/web/save_manager.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const WASM_PATH = path.join(ROOT, "build", "game.wasm");
const ITEMS_DATA = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "items.json"), "utf8"));
const RECIPES_DATA = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "recipes.json"), "utf8"));

async function loadSim() {
  const bytes = fs.readFileSync(WASM_PATH);
  const logs = [];

  const { instance } = await WebAssembly.instantiate(bytes, {
    env: {
      log_i32(tag, val) {
        logs.push({ tag, val });
      },
      assert_fail(code) {
        throw new Error(`WASM assert_fail(${code})`);
      },
    },
  });

  const exports = instance.exports;
  const mem = exports.memory;
  const view = new DataView(mem.buffer);
  const renderF32 = new Float32Array(
    mem.buffer,
    LAYOUT.RENDER_BASE,
    LAYOUT.RENDER_MAX_INSTANCES * LAYOUT.RENDER_INSTANCE_FLOATS
  );

  packStaticDataToWasm(mem.buffer, ITEMS_DATA, RECIPES_DATA);

  function readHdr(offset) {
    return view.getInt32(LAYOUT.HEADER_BASE + offset, true);
  }

  function queueCommand(type, arg0 = 0, arg1 = 0, arg2 = 0) {
    const count = readHdr(LAYOUT.HDR_CMD_COUNT);
    assert.ok(count < LAYOUT.CMD_MAX, "Command buffer overflow");
    const addr = LAYOUT.CMD_BASE + count * LAYOUT.CMD_STRIDE;
    view.setInt32(addr + LAYOUT.CMD_OFF_TYPE, type, true);
    view.setInt32(addr + LAYOUT.CMD_OFF_ARG0, arg0, true);
    view.setInt32(addr + LAYOUT.CMD_OFF_ARG1, arg1, true);
    view.setInt32(addr + LAYOUT.CMD_OFF_ARG2, arg2, true);
    view.setInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_CMD_COUNT, count + 1, true);
  }

  function readEvents() {
    const count = readHdr(LAYOUT.HDR_EVENT_COUNT);
    const events = [];
    for (let i = 0; i < count; i++) {
      const addr = LAYOUT.EVENT_BASE + i * LAYOUT.EVENT_STRIDE;
      events.push({
        type: view.getInt32(addr + LAYOUT.EVT_OFF_TYPE, true),
        actorId: view.getInt32(addr + LAYOUT.EVT_OFF_ACTOR_ID, true),
        x0: view.getInt32(addr + LAYOUT.EVT_OFF_X0, true),
        y0: view.getInt32(addr + LAYOUT.EVT_OFF_Y0, true),
        x1: view.getInt32(addr + LAYOUT.EVT_OFF_X1, true),
        y1: view.getInt32(addr + LAYOUT.EVT_OFF_Y1, true),
        value: view.getInt32(addr + LAYOUT.EVT_OFF_VALUE, true),
        flags: view.getInt32(addr + LAYOUT.EVT_OFF_FLAGS, true),
      });
    }
    return events;
  }

  function readAllItems() {
    const out = [];
    for (let id = 1; id < LAYOUT.MAX_ITEMS; id++) {
      const addr = LAYOUT.ITEMS_BASE + id * LAYOUT.ITEM_INST_STRIDE;
      const loc = view.getUint8(addr + LAYOUT.ITEM_OFF_LOC);
      if (loc === LAYOUT.ILOC_FREE) continue;
      out.push({
        id,
        defId: view.getUint16(addr + LAYOUT.ITEM_OFF_DEF_ID, true),
        loc,
        x: view.getInt16(addr + LAYOUT.ITEM_OFF_X, true),
        y: view.getInt16(addr + LAYOUT.ITEM_OFF_Y, true),
        qty: view.getInt16(addr + LAYOUT.ITEM_OFF_QTY, true),
        owner: view.getInt16(addr + LAYOUT.ITEM_OFF_OWNER, true),
      });
    }
    return out;
  }

  return { exports, mem, view, renderF32, logs, readHdr, queueCommand, readEvents, readAllItems };
}

test("memory arenas are non-overlapping and fit within initial pages", () => {
  for (let i = 1; i < ARENAS.length; i++) {
    assert.ok(
      ARENAS[i].base >= ARENAS[i - 1].end,
      `Arena ${ARENAS[i].name} overlaps ${ARENAS[i - 1].name}`
    );
  }
  const last = ARENAS[ARENAS.length - 1];
  assert.ok(
    last.end <= LAYOUT.INITIAL_PAGES * LAYOUT.PAGE_SIZE,
    "Arenas exceed initial WASM memory pages"
  );
});

test("init packs static data, spawns starter kit & ground loot, computes FOV and actor X-ray tail", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  assert.equal(sim.readHdr(LAYOUT.HDR_MAGIC), LAYOUT.ABI_MAGIC);
  assert.equal(sim.readHdr(LAYOUT.HDR_ITEM_DEF_COUNT), ITEMS_DATA.length);
  assert.equal(sim.readHdr(LAYOUT.HDR_RECIPE_DEF_COUNT), RECIPES_DATA.length);
  assert.ok(sim.readHdr(LAYOUT.HDR_EQ_MELEE_ITEM) > 0, "Expected starter Scrap Knife equipped");
  assert.ok(sim.readHdr(LAYOUT.HDR_EQ_RANGED_ITEM) > 0, "Expected starter Wooden Slingshot equipped");
  assert.ok(sim.readHdr(LAYOUT.HDR_ITEM_COUNT) >= 25 && sim.readHdr(LAYOUT.HDR_ITEM_COUNT) <= 46, "Expected curated POI loot without forest clutter");

  // Starter kit Cloth Rags x2 must be merged into a single stack of qty=2!
  const rags = sim.readAllItems().filter((it) => it.loc === LAYOUT.ILOC_INVENTORY && it.defId === 6);
  assert.equal(rags.length, 1, "Cloth Rags should be stacked into 1 slot");
  assert.equal(rags[0].qty, 2);

  // Ground loot must live inside the X-ray render tail (>= actorStart) so it's visible behind trees!
  const actorStart = sim.readHdr(LAYOUT.HDR_ACTOR_RENDER_START);
  const actorCount = sim.readHdr(LAYOUT.HDR_ACTOR_RENDER_COUNT);
  const renderCount = sim.readHdr(LAYOUT.HDR_RENDER_COUNT);
  assert.equal(actorStart + actorCount, renderCount);
  let lootInXrayTail = 0;
  for (let i = actorStart; i < renderCount; i++) {
    if (sim.renderF32[i * LAYOUT.RENDER_INSTANCE_FLOATS + 3] === LAYOUT.SPRITE_LOOT_DROP) lootInXrayTail++;
  }
  assert.ok(lootInXrayTail >= 1, "Ground loot must be packed in X-ray tail to shine behind trees");

  // Player render vis channel encodes equipped Scrap Knife (meleeVis=1) + Wooden Slingshot (rangedVis=3 -> 3<<3=24) => 1.0 + 25 = 26.0
  const pIdx = sim.readHdr(LAYOUT.HDR_PLAYER_RENDER_IDX);
  assert.equal(sim.renderF32[pIdx * LAYOUT.RENDER_INSTANCE_FLOATS + 7], 26.0);

  // Sector (0,0) hostiles should stay calm & welcoming (<= 10 Raiders + Predators total)
  let hostileCount = 0;
  for (let id = 2; id < LAYOUT.MAX_ENTITIES; id++) {
    if (sim.exports.ent_is_alive(id) && sim.exports.ent_faction(id) !== LAYOUT.FACTION_WILDLIFE) hostileCount++;
  }
  assert.ok(hostileCount >= 6 && hostileCount <= 10, `Expected toned-down Sector (0,0) hostiles (got ${hostileCount})`);

  // Terrain costs strictly differentiate Road < Stone < Grass < Mud
  assert.ok(LAYOUT.COST_ROAD < LAYOUT.COST_STONE);
  assert.ok(LAYOUT.COST_STONE < LAYOUT.COST_GRASS);
  assert.ok(LAYOUT.COST_GRASS < LAYOUT.COST_MUD);

  assert.equal(sim.exports.world_tile_vis(32, 32), LAYOUT.VIS_VISIBLE);
  assert.equal(sim.exports.world_tile_vis(1, 1), LAYOUT.VIS_UNSEEN);
});

test("picking up nearby loot, equipping Canvas Backpack, and nesting items inside backpack works", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // Scrap Metal is guaranteed at (33, 32) — adjacent to spawn (32, 32)
  const metalBefore = sim.readAllItems().find((it) => it.loc === LAYOUT.ILOC_GROUND && it.defId === 5 && it.x === 33 && it.y === 32);
  assert.ok(metalBefore, "Expected Scrap Metal at (33, 32)");

  const wtBefore = sim.readHdr(LAYOUT.HDR_CARRY_WEIGHT);
  sim.queueCommand(LAYOUT.CMD_PICKUP_ITEM, metalBefore.id);
  sim.exports.step();

  const events = sim.readEvents();
  assert.ok(events.some((e) => e.type === LAYOUT.EVT_ITEM_PICKED && e.value === 5));
  assert.equal(sim.readHdr(LAYOUT.HDR_CARRY_WEIGHT), wtBefore + 20);

  // Walk 1 step north to (32, 31) so Canvas Backpack at (32, 30) is adjacent, pick it up, equip it, stash metal!
  sim.queueCommand(LAYOUT.CMD_CLICK_TILE, 32, 31);
  sim.exports.step();
  const bp = sim.readAllItems().find((it) => it.loc === LAYOUT.ILOC_GROUND && it.defId === 12);
  assert.ok(bp, "Expected Canvas Backpack at (32, 30)");

  sim.queueCommand(LAYOUT.CMD_PICKUP_ITEM, bp.id);
  sim.exports.step();
  sim.queueCommand(LAYOUT.CMD_EQUIP_ITEM, bp.id);
  sim.exports.step();

  assert.equal(sim.readHdr(LAYOUT.HDR_EQ_BACKPACK_ITEM), bp.id);
  assert.equal(sim.readHdr(LAYOUT.HDR_CARRY_CAPACITY), LAYOUT.BASE_CARRY_CAPACITY, "Equipping backpack must NOT inflate Pocket capacity");
  assert.equal(sim.readHdr(LAYOUT.HDR_PACK_CAPACITY), 100, "Backpack must provide its own independent 100w capacity");

  const pktWtBeforeStash = sim.readHdr(LAYOUT.HDR_CARRY_WEIGHT);
  sim.queueCommand(LAYOUT.CMD_STASH_ITEM, metalBefore.id);
  sim.exports.step();
  const stashed = sim.readAllItems().find((it) => it.id === metalBefore.id);
  assert.equal(stashed.loc, LAYOUT.ILOC_IN_CONTAINER);
  assert.equal(stashed.y, bp.id);
  assert.equal(sim.readHdr(LAYOUT.HDR_CARRY_WEIGHT), pktWtBeforeStash - 20, "Stashing into Backpack must free Pocket weight");
  assert.equal(sim.readHdr(LAYOUT.HDR_PACK_WEIGHT), 20, "Stashed item weight must count against Backpack capacity");
});

test("tag-based crafting consumes ingredients across pockets/backpack while preserving sharp tools", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // Player starts with Scrap Knife (equipped, TAG_SHARP), Wooden Branch (TAG_WOOD), 2x Cloth Rags
  // Pick up adjacent Scrap Metal x2 at (33, 32) -> satisfies Recipe 5: Reinforced Spear (1x WOOD + 1x METAL + Tool SHARP)
  assert.equal(sim.exports.can_craft_recipe(5), 0, "Missing METAL before pickup");

  const metal = sim.readAllItems().find((it) => it.loc === LAYOUT.ILOC_GROUND && it.defId === 5 && it.x === 33 && it.y === 32);
  sim.queueCommand(LAYOUT.CMD_PICKUP_ITEM, metal.id);
  sim.exports.step();

  assert.equal(sim.exports.can_craft_recipe(5), 1, "Should be craftable once METAL is picked up");

  const knifeId = sim.readHdr(LAYOUT.HDR_EQ_MELEE_ITEM);
  sim.queueCommand(LAYOUT.CMD_CRAFT_RECIPE, 5);
  sim.exports.step();

  const events = sim.readEvents();
  assert.ok(events.some((e) => e.type === LAYOUT.EVT_CRAFTED && e.value === 10));

  // Verify tool (Scrap Knife) was NOT consumed, and Reinforced Spear (defId=10) now exists in inventory!
  const itemsAfter = sim.readAllItems();
  assert.ok(itemsAfter.some((it) => it.id === knifeId), "Tool must be preserved after crafting");
  const spear = itemsAfter.find((it) => it.defId === 10 && it.loc === LAYOUT.ILOC_INVENTORY);
  assert.ok(spear, "Crafted Reinforced Spear must appear in inventory");

  // Equipping Reinforced Spear boosts player's melee attack damage to 31
  sim.queueCommand(LAYOUT.CMD_EQUIP_ITEM, spear.id);
  sim.exports.step();
  assert.equal(sim.readHdr(LAYOUT.HDR_EQ_MELEE_ITEM), spear.id);
  const dmg = sim.view.getInt16(LAYOUT.ENT_ATK_DMG_BASE + 1 * 2, true);
  assert.equal(dmg, 31);
});

test("using Clean Bandage restores player HP and emits EVT_HEAL", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // Simulate player taking 40 damage
  sim.view.setInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_PLAYER_HP, 60, true);
  sim.view.setInt16(LAYOUT.ENT_HP_BASE + 1 * 2, 60, true);

  const bandage = sim.readAllItems().find((it) => it.defId === 7 && it.loc === LAYOUT.ILOC_INVENTORY);
  assert.ok(bandage, "Expected starter Clean Bandage");

  sim.queueCommand(LAYOUT.CMD_USE_ITEM, bandage.id);
  sim.exports.step();

  const events = sim.readEvents();
  assert.ok(events.some((e) => e.type === LAYOUT.EVT_HEAL && e.value === 30));
  assert.equal(sim.readHdr(LAYOUT.HDR_PLAYER_HP), 90);
});

test("behind-wall sound ping appears in X-ray render tail when unseen hostile is within hearing range", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // Walk player to (26, 31) — 4 tiles south of ruin interior hostile #2 (behind solid stone wall!)
  sim.queueCommand(LAYOUT.CMD_CLICK_TILE, 26, 32);
  sim.exports.step();
  for (let i = 0; i < 8; i++) {
    if (sim.readHdr(LAYOUT.HDR_ACTIVE_PATH_IDX) >= sim.readHdr(LAYOUT.HDR_ACTIVE_PATH_LEN)) break;
    sim.queueCommand(LAYOUT.CMD_STEP_PATH);
    sim.exports.step();
  }

  // Verify at least one SPRITE_SOUND_PING exists in the X-ray render tail if enemy #2 is still unseen & within radius 6
  const actorStart = sim.readHdr(LAYOUT.HDR_ACTOR_RENDER_START);
  const actorCount = sim.readHdr(LAYOUT.HDR_ACTOR_RENDER_COUNT);
  let soundPings = 0;
  for (let i = actorStart; i < actorStart + actorCount; i++) {
    if (sim.renderF32[i * LAYOUT.RENDER_INSTANCE_FLOATS + 3] === LAYOUT.SPRITE_SOUND_PING) {
      soundPings++;
    }
  }
  const ex = sim.exports.ent_x(2);
  const ey = sim.exports.ent_y(2);
  const vis = sim.exports.world_tile_vis(ex, ey);
  const dist = Math.max(Math.abs(ex - sim.readHdr(LAYOUT.HDR_PLAYER_X)), Math.abs(ey - sim.readHdr(LAYOUT.HDR_PLAYER_Y)));
  if (vis !== LAYOUT.VIS_VISIBLE && dist <= LAYOUT.PLAYER_HEAR_RADIUS) {
    assert.ok(soundPings >= 1, "Expected behind-wall sound ping in X-ray render tail");
  }
});

test("ranged shot deals damage, advances dynamic NPC timeline, and kills hostile with loot drop", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  assert.equal(sim.exports.ent_is_alive(2), 1);
  const startHp = sim.exports.ent_hp(2);
  const itemsBeforeKill = sim.readHdr(LAYOUT.HDR_ITEM_COUNT);

  // Approach the west ruin until hostile #2 is in LOS & ranged reach, then fire until defeated!
  let gotShotEvent = false;
  let killed = false;
  for (let iter = 0; iter < 30; iter++) {
    if (!sim.exports.ent_is_alive(2)) {
      killed = true;
      break;
    }
    const px = sim.readHdr(LAYOUT.HDR_PLAYER_X);
    const py = sim.readHdr(LAYOUT.HDR_PLAYER_Y);
    const ex = sim.exports.ent_x(2);
    const ey = sim.exports.ent_y(2);
    const dist = Math.max(Math.abs(ex - px), Math.abs(ey - py));
    const hasLos = sim.exports.los_clear(px, py, ex, ey) !== 0;

    if (hasLos && dist > 0 && dist <= LAYOUT.RANGED_MAX_RANGE) {
      sim.queueCommand(LAYOUT.CMD_SHOOT_TILE, ex, ey);
      sim.exports.step();
      const events = sim.readEvents();
      if (events.some((e) => e.type === LAYOUT.EVT_RANGED_SHOT)) gotShotEvent = true;
    } else {
      // Walk north on guaranteed-clear dirt road x=32 to (32, 27), then step west toward east doorway (29, 27)
      if (py > 27) {
        sim.queueCommand(LAYOUT.CMD_CLICK_TILE, 32, 27);
      } else if (px > 29) {
        sim.queueCommand(LAYOUT.CMD_CLICK_TILE, 29, 27);
      } else {
        sim.queueCommand(LAYOUT.CMD_WAIT);
      }
      sim.exports.step();
    }

    if (!sim.exports.ent_is_alive(2)) {
      killed = true;
      break;
    }
  }

  assert.equal(gotShotEvent, true, "Expected EVT_RANGED_SHOT");
  assert.equal(killed, true, `Expected hostile #2 killed (hp=${sim.exports.ent_hp(2)} / ${startHp})`);
  assert.ok(sim.readHdr(LAYOUT.HDR_KILLS) >= 1, "Expected kill counter incremented");
  assert.equal(sim.exports.ent_is_corpse(2), 1, "Dead hostile must become a lootable corpse");
  const corpseItems = sim.readAllItems().filter((it) => it.loc === LAYOUT.ILOC_CORPSE && it.owner === 2);
  assert.ok(corpseItems.length >= 1, "Loot must reside on the fallen corpse (ILOC_CORPSE) instead of a crate");
});

test("chopping an adjacent Pine Tree yields Wooden Branches, clears the tile, and enables crafting Makeshift Rifle", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // Locate the nearest visible Pine Tree around spawn plaza
  let tree = null;
  let bestD = 999;
  for (let y = 26; y <= 38; y++) {
    for (let x = 26; x <= 38; x++) {
      if (sim.exports.world_tile_wall(x, y) === LAYOUT.WALL_TREE) {
        const d = Math.abs(x - 32) + Math.abs(y - 32);
        if (d < bestD) {
          bestD = d;
          tree = { x, y };
        }
      }
    }
  }
  assert.ok(tree, "Expected a Pine Tree near spawn");
  assert.equal(sim.exports.world_is_passable(tree.x, tree.y), 0);

  // Find a passable visible tile adjacent to the tree and walk there
  let stand = null;
  for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    const ax = tree.x + dx;
    const ay = tree.y + dy;
    if (sim.exports.world_is_passable(ax, ay) && sim.exports.world_tile_vis(ax, ay) > 0) {
      stand = { x: ax, y: ay };
      break;
    }
  }
  assert.ok(stand, "Expected passable tile next to tree");

  sim.queueCommand(LAYOUT.CMD_CLICK_TILE, stand.x, stand.y);
  sim.exports.step();
  for (let i = 0; i < 16; i++) {
    if (sim.readHdr(LAYOUT.HDR_ACTIVE_PATH_IDX) >= sim.readHdr(LAYOUT.HDR_ACTIVE_PATH_LEN)) break;
    sim.queueCommand(LAYOUT.CMD_STEP_PATH);
    sim.exports.step();
  }
  assert.equal(sim.readHdr(LAYOUT.HDR_PLAYER_X), stand.x);
  assert.equal(sim.readHdr(LAYOUT.HDR_PLAYER_Y), stand.y);

  const woodBefore = sim.readAllItems()
    .filter((it) => it.loc === LAYOUT.ILOC_INVENTORY && it.defId === 4)
    .reduce((sum, it) => sum + it.qty, 0);

  // Left-click the adjacent Pine Tree to chop it!
  sim.queueCommand(LAYOUT.CMD_CLICK_TILE, tree.x, tree.y);
  sim.exports.step();

  const events = sim.readEvents();
  const chopEv = events.find((e) => e.type === LAYOUT.EVT_TREE_CHOPPED);
  assert.ok(chopEv && chopEv.value === 2, "Expected +2 Wood with sharp knife");
  assert.equal((chopEv.flags >>> 16) & 0xFFFF, 2, "All 2 Wood should be reported as pocketed");
  assert.equal(chopEv.flags & 0xFFFF, 0, "Zero Wood should be dropped when under carry cap");
  assert.equal(sim.exports.world_tile_wall(tree.x, tree.y), LAYOUT.WALL_NONE);
  assert.equal(sim.exports.world_is_passable(tree.x, tree.y), 1, "Felled tree tile should now be walkable");

  const woodAfter = sim.readAllItems()
    .filter((it) => it.loc === LAYOUT.ILOC_INVENTORY && it.defId === 4)
    .reduce((sum, it) => sum + it.qty, 0);
  assert.equal(woodAfter, woodBefore + 2, "Wooden Branches should stack cleanly (+2)");
});

test("CMD_PICKUP_ALL scoops all nearby ground loot in a single 40 AP action", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // At spawn (32, 32), Scrap Metal (33, 32) and Wild Herbs x2 (31, 32) are both adjacent
  const apBefore = sim.readHdr(LAYOUT.HDR_PLAYER_AP);
  sim.queueCommand(LAYOUT.CMD_PICKUP_ALL);
  sim.exports.step();

  const events = sim.readEvents();
  const picked = events.filter((e) => e.type === LAYOUT.EVT_ITEM_PICKED);
  assert.ok(picked.length >= 2, "Expected both adjacent stacks scooped in one action");
  assert.equal(sim.readHdr(LAYOUT.HDR_PLAYER_AP), apBefore - LAYOUT.COST_PICKUP_AP);
});

test("crafting Makeshift Rifle succeeds after picking up adjacent Scrap Metal x2", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // Recipe 7: Makeshift Rifle needs 2x [METAL] + 1x [WOOD] + Tool [TOOL]
  // Starter kit has Wooden Branch (1x WOOD) & Scrap Knife (TOOL). Adjacent (33,32) has Scrap Metal x2!
  assert.equal(sim.exports.can_craft_recipe(7), 0, "Cannot craft Makeshift Rifle before picking up metal");
  const metal = sim.readAllItems().find((it) => it.loc === LAYOUT.ILOC_GROUND && it.defId === 5 && it.x === 33 && it.y === 32);
  assert.ok(metal && metal.qty === 2, "Expected Scrap Metal x2 at (33, 32)");

  sim.queueCommand(LAYOUT.CMD_PICKUP_ITEM, metal.id);
  sim.exports.step();
  assert.equal(sim.exports.can_craft_recipe(7), 1, "Makeshift Rifle must be craftable immediately after picking up Scrap Metal x2");

  sim.queueCommand(LAYOUT.CMD_CRAFT_RECIPE, 7);
  sim.exports.step();
  const events = sim.readEvents();
  assert.ok(events.some((e) => e.type === LAYOUT.EVT_CRAFTED && e.value === 11), "Expected EVT_CRAFTED for Makeshift Rifle (defId=11)");
  const rifle = sim.readAllItems().find((it) => it.loc === LAYOUT.ILOC_INVENTORY && it.defId === 11);
  assert.ok(rifle, "Makeshift Rifle should exist in inventory");
});

test("Phase 4 survival vitals: hunger drains over ticks, Canned Rations restores hunger, Bandage cures bleeding", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  const hungerStart = sim.readHdr(LAYOUT.HDR_PLAYER_HUNGER);
  assert.equal(hungerStart, LAYOUT.VITAL_MAX);

  // Wait 500 ticks (1 full turn) so world_tick crosses the relaxed 450-tick survival pulse
  sim.queueCommand(LAYOUT.CMD_END_TURN);
  sim.exports.step();
  const hungerAfterWait = sim.readHdr(LAYOUT.HDR_PLAYER_HUNGER);
  assert.ok(hungerAfterWait < hungerStart, `Expected hunger to drain (${hungerAfterWait} < ${hungerStart})`);

  // Eat starter Canned Rations in inventory after dropping Hunger to 500 -> should restore +550 (capped at 1000)
  const rations = sim.readAllItems().find((it) => it.loc === LAYOUT.ILOC_INVENTORY && it.defId === 14);
  assert.ok(rations, "Expected starter Canned Rations in inventory");
  sim.view.setInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_PLAYER_HUNGER, 500, true);
  sim.queueCommand(LAYOUT.CMD_USE_ITEM, rations.id);
  sim.exports.step();
  assert.ok(sim.readHdr(LAYOUT.HDR_PLAYER_HUNGER) >= 950, "Eating Canned Rations should restore Hunger");

  // Inflict bleeding and verify Clean Bandage cures it and grants Survival XP
  sim.view.setInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_PLAYER_BLEED, 4, true);
  const survXpBefore = sim.exports.skill_xp(LAYOUT.SKILL_SURVIVAL);
  const bandage = sim.readAllItems().find((it) => it.loc === LAYOUT.ILOC_INVENTORY && it.defId === 7);
  sim.queueCommand(LAYOUT.CMD_USE_ITEM, bandage.id);
  sim.exports.step();
  assert.equal(sim.readHdr(LAYOUT.HDR_PLAYER_BLEED), 0, "Bandage must cure active bleeding");
  assert.ok(sim.exports.skill_xp(LAYOUT.SKILL_SURVIVAL) > survXpBefore, "Using medical item must grant Survival XP");
});

test("Phase 4 skills & perks: Mud Runner cuts mud AP cost and Tier 2 Pack Mule boosts AP & carry cap", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // Locate a Mud tile to compare move cost before & after Mud Runner
  let mudTile = null;
  for (let y = 1; y < 63 && !mudTile; y++) {
    for (let x = 1; x < 63; x++) {
      if (sim.exports.world_tile_terrain(x, y) === LAYOUT.TERRAIN_MUD) {
        mudTile = { x, y };
        break;
      }
    }
  }
  assert.ok(mudTile, "Expected at least one Mud tile in Sector (0,0)");
  assert.equal(sim.exports.world_move_cost(mudTile.x, mudTile.y), LAYOUT.COST_MUD);

  // Attempting Tier 2 Pack Mule (id=1) before Tier 1 Mud Runner (id=0) must be rejected
  assert.equal(sim.readHdr(LAYOUT.HDR_SKILL_POINTS), 1);
  sim.queueCommand(LAYOUT.CMD_UNLOCK_PERK, 1);
  sim.exports.step();
  assert.equal(sim.readHdr(LAYOUT.HDR_PERK_MASK), 0, "Tier 2 perk must require Tier 1 prerequisite");
  assert.equal(sim.readHdr(LAYOUT.HDR_SKILL_POINTS), 1);

  // Unlock Tier 1 Mud Runner (id=0)
  sim.queueCommand(LAYOUT.CMD_UNLOCK_PERK, 0);
  sim.exports.step();
  assert.equal(sim.readHdr(LAYOUT.HDR_PERK_MASK), LAYOUT.PERK_MUD_RUNNER);
  assert.equal(sim.readHdr(LAYOUT.HDR_SKILL_POINTS), 0);
  assert.equal(sim.exports.world_move_cost(mudTile.x, mudTile.y), 117, "Mud Runner must reduce Mud AP cost to 117");

  // Grant 1 SP and unlock Tier 2 Pack Mule (id=1) -> +50 Max AP & +30 Pocket Cap (+20 Pack Cap when worn)
  const capBefore = sim.readHdr(LAYOUT.HDR_CARRY_CAPACITY);
  sim.view.setInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_SKILL_POINTS, 1, true);
  sim.queueCommand(LAYOUT.CMD_UNLOCK_PERK, 1);
  sim.exports.step();
  assert.ok((sim.readHdr(LAYOUT.HDR_PERK_MASK) & LAYOUT.PERK_PACK_MULE) !== 0);
  assert.equal(sim.readHdr(LAYOUT.HDR_PLAYER_MAX_AP), LAYOUT.DEFAULT_MAX_AP + 50);
  assert.equal(sim.readHdr(LAYOUT.HDR_CARRY_CAPACITY), capBefore + 30);
});

test("Phase 4 open-world sector streaming: walking to east edge transitions cleanly to Sector (1, 0)", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  assert.equal(sim.readHdr(LAYOUT.HDR_SECTOR_X), 0);
  assert.equal(sim.readHdr(LAYOUT.HDR_SECTOR_Y), 0);

  // Unlock Mud Runner first so we verify perks & carried items persist across sector transitions
  sim.queueCommand(LAYOUT.CMD_UNLOCK_PERK, 0);
  sim.exports.step();
  const knifeId = sim.readHdr(LAYOUT.HDR_EQ_MELEE_ITEM);

  // Walk east along guaranteed-open y=32 dirt road all the way to x=63
  let transitioned = false;
  for (let iter = 0; iter < 90; iter++) {
    const px = sim.readHdr(LAYOUT.HDR_PLAYER_X);
    const sx = sim.readHdr(LAYOUT.HDR_SECTOR_X);
    if (sx === 1) {
      transitioned = true;
      break;
    }
    // Keep player topped up on HP/Hunger during cross-country sprint test
    sim.view.setInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_PLAYER_HP, 100, true);
    sim.view.setInt16(LAYOUT.ENT_HP_BASE + 2, 100, true);
    sim.view.setInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_PLAYER_HUNGER, 900, true);

    const nextX = Math.min(63, px + 5);
    sim.queueCommand(LAYOUT.CMD_CLICK_TILE, nextX, 32);
    sim.exports.step();
    for (let s = 0; s < 8; s++) {
      if (sim.readHdr(LAYOUT.HDR_SECTOR_X) === 1) {
        transitioned = true;
        break;
      }
      if (sim.readHdr(LAYOUT.HDR_ACTIVE_PATH_IDX) >= sim.readHdr(LAYOUT.HDR_ACTIVE_PATH_LEN)) break;
      sim.queueCommand(LAYOUT.CMD_STEP_PATH);
      sim.exports.step();
    }
    if (transitioned) break;
  }

  assert.equal(transitioned, true, "Walking onto east edge x=63 must stream into Sector (1, 0)");
  assert.equal(sim.readHdr(LAYOUT.HDR_SECTOR_X), 1);
  assert.equal(sim.readHdr(LAYOUT.HDR_SECTOR_Y), 0);
  assert.equal(sim.readHdr(LAYOUT.HDR_PLAYER_X), 1, "Entering Sector (1, 0) from west should place player at x=1");
  assert.equal(sim.readHdr(LAYOUT.HDR_EQ_MELEE_ITEM), knifeId, "Equipped weapon must persist across sectors");
  assert.equal(sim.readHdr(LAYOUT.HDR_PERK_MASK), LAYOUT.PERK_MUD_RUNNER, "Unlocked perks must persist across sectors");
});

test("Phase 4 binary Save/Load round-trips authoritative WASM arenas cleanly", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // Mutate state: unlock Mud Runner, pick up Scrap Metal x2, walk to (34, 32)
  sim.queueCommand(LAYOUT.CMD_UNLOCK_PERK, 0);
  sim.exports.step();
  const metal = sim.readAllItems().find((it) => it.loc === LAYOUT.ILOC_GROUND && it.defId === 5 && it.x === 33 && it.y === 32);
  sim.queueCommand(LAYOUT.CMD_PICKUP_ITEM, metal.id);
  sim.exports.step();
  sim.queueCommand(LAYOUT.CMD_CLICK_TILE, 34, 32);
  sim.exports.step();
  for (let i = 0; i < 4; i++) {
    if (sim.readHdr(LAYOUT.HDR_ACTIVE_PATH_IDX) >= sim.readHdr(LAYOUT.HDR_ACTIVE_PATH_LEN)) break;
    sim.queueCommand(LAYOUT.CMD_STEP_PATH);
    sim.exports.step();
  }

  const savedX = sim.readHdr(LAYOUT.HDR_PLAYER_X);
  const savedY = sim.readHdr(LAYOUT.HDR_PLAYER_Y);
  const savedTick = sim.readHdr(LAYOUT.HDR_WORLD_TICK);
  const savedWeight = sim.readHdr(LAYOUT.HDR_CARRY_WEIGHT);
  const savedPerkMask = sim.readHdr(LAYOUT.HDR_PERK_MASK);
  const savedRenderCount = sim.readHdr(LAYOUT.HDR_RENDER_COUNT);

  const snapshot = serializeWasmState(sim.mem.buffer);
  assert.ok(snapshot.byteLength > 100000, "Snapshot must contain authoritative arenas");

  // Clobber simulation completely with a fresh init(999)
  sim.exports.init(999);
  assert.equal(sim.readHdr(LAYOUT.HDR_PLAYER_X), 32);
  assert.equal(sim.readHdr(LAYOUT.HDR_PERK_MASK), 0);

  // Restore snapshot and rebuild FOV + GPU render buffer via post_load_refresh()
  deserializeWasmState(sim.mem.buffer, snapshot);
  sim.exports.post_load_refresh();

  assert.equal(sim.readHdr(LAYOUT.HDR_PLAYER_X), savedX);
  assert.equal(sim.readHdr(LAYOUT.HDR_PLAYER_Y), savedY);
  assert.equal(sim.readHdr(LAYOUT.HDR_WORLD_TICK), savedTick);
  assert.equal(sim.readHdr(LAYOUT.HDR_CARRY_WEIGHT), savedWeight);
  assert.equal(sim.readHdr(LAYOUT.HDR_PERK_MASK), savedPerkMask);
  assert.equal(sim.readHdr(LAYOUT.HDR_RENDER_COUNT), savedRenderCount, "post_load_refresh must rebuild exact GPU render buffer");
});

test("armed enemies carry real weapons and drop their equipped weapon on death", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // Guaranteed ruin Raiders in Sector (0,0): #2 Scavenger (Rusty Pipe=2), #3 Scout (Scrap Crossbow=3), #4 Brute (Iron Cleaver=13)
  assert.equal(sim.exports.ent_kind(2), LAYOUT.KIND_SCAVENGER);
  assert.equal(sim.exports.ent_weapon_def(2), 2, "Scavenger #2 should wield Rusty Pipe");
  assert.equal(sim.exports.ent_kind(3), LAYOUT.KIND_SCOUT);
  assert.equal(sim.exports.ent_weapon_def(3), 3, "Raider Scout #3 should wield Scrap Crossbow");
  assert.equal(sim.exports.ent_kind(4), LAYOUT.KIND_BRUTE);
  assert.equal(sim.exports.ent_weapon_def(4), 13, "Brute #4 should wield Iron Cleaver");

  // Defeat Scavenger #2 and verify their Rusty Pipe drops directly on their corpse!
  for (let iter = 0; iter < 30 && sim.exports.ent_is_alive(2); iter++) {
    const px = sim.readHdr(LAYOUT.HDR_PLAYER_X);
    const py = sim.readHdr(LAYOUT.HDR_PLAYER_Y);
    const ex = sim.exports.ent_x(2);
    const ey = sim.exports.ent_y(2);
    const dist = Math.max(Math.abs(ex - px), Math.abs(ey - py));
    if (sim.exports.los_clear(px, py, ex, ey) && dist <= LAYOUT.RANGED_MAX_RANGE) {
      sim.queueCommand(LAYOUT.CMD_SHOOT_TILE, ex, ey);
    } else if (py > 27) {
      sim.queueCommand(LAYOUT.CMD_CLICK_TILE, 32, 27);
    } else if (px > 29) {
      sim.queueCommand(LAYOUT.CMD_CLICK_TILE, 29, 27);
    } else {
      sim.queueCommand(LAYOUT.CMD_WAIT);
    }
    sim.exports.step();
  }
  assert.equal(sim.exports.ent_is_corpse(2), 1);
  assert.equal(sim.exports.ent_killed_by(2), LAYOUT.KIND_PLAYER, "Corpse must record killer's kind for environmental storytelling");
  const droppedPipe = sim.readAllItems().find((it) => it.loc === LAYOUT.ILOC_CORPSE && it.owner === 2 && it.defId === 2);
  assert.ok(droppedPipe, "Scavenger corpse must drop their actual equipped Rusty Pipe (defId=2)");
});

test("ecosystem spawns hostile predators & non-hostile wildlife with working flee & retaliation instincts", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // Verify predators (Wolf, Boar, Bear) & wildlife (Deer, Hare, Bison) all exist with proper factions
  const kinds = new Map();
  let hareId = -1;
  let deerId = -1;
  let bisonId = -1;
  for (let id = 2; id < LAYOUT.MAX_ENTITIES; id++) {
    if (!sim.exports.ent_is_alive(id)) continue;
    const k = sim.exports.ent_kind(id);
    kinds.set(k, (kinds.get(k) || 0) + 1);
    if (k === LAYOUT.KIND_HARE && hareId < 0) hareId = id;
    if (k === LAYOUT.KIND_DEER && deerId < 0) deerId = id;
    if (k === LAYOUT.KIND_BISON && bisonId < 0) bisonId = id;
  }

  assert.ok((kinds.get(LAYOUT.KIND_WOLF) || 0) >= 1, "Expected Timber Wolves");
  assert.ok((kinds.get(LAYOUT.KIND_BOAR) || 0) >= 1, "Expected Feral Boars");
  assert.ok((kinds.get(LAYOUT.KIND_BEAR) || 0) >= 1, "Expected Grizzly Bears");
  assert.ok((kinds.get(LAYOUT.KIND_DEER) || 0) >= 2, "Expected Forest Deer herd");
  assert.ok((kinds.get(LAYOUT.KIND_HARE) || 0) >= 1, "Expected Wild Hares");
  assert.ok((kinds.get(LAYOUT.KIND_BISON) || 0) >= 2, "Expected Wild Bison herd");
  assert.equal(sim.exports.ent_faction(deerId), LAYOUT.FACTION_WILDLIFE);
  assert.equal(sim.exports.ent_faction(bisonId), LAYOUT.FACTION_WILDLIFE);

  // Wild Hare #7 starts near spawn at (29, 34) — within flight radius (4) of player at (32, 32)!
  // After waiting a turn, Hare's flee instinct should trigger AI_FLEE and move it farther from (32, 32).
  const hareDistBefore = Math.max(Math.abs(sim.exports.ent_x(hareId) - 32), Math.abs(sim.exports.ent_y(hareId) - 32));
  sim.queueCommand(LAYOUT.CMD_WAIT);
  sim.exports.step();
  sim.queueCommand(LAYOUT.CMD_WAIT);
  sim.exports.step();
  const hareDistAfter = Math.max(Math.abs(sim.exports.ent_x(hareId) - 32), Math.abs(sim.exports.ent_y(hareId) - 32));
  assert.ok(
    hareDistAfter > hareDistBefore || sim.exports.ent_ai_state(hareId) === LAYOUT.AI_FLEE,
    `Expected Wild Hare to bolt away from player (dist ${hareDistBefore} -> ${hareDistAfter})`
  );

  // Calm Wild Bison should NOT target the player while unprovoked
  assert.notEqual(sim.exports.ent_target_id(bisonId), 1, "Unprovoked Wild Bison must stay peaceful toward player");

  // Shoot the Wild Bison (or provoke it in LOS) -> must retaliate and lock onto player!
  // Walk east along road until Bison is in LOS and ranged reach
  for (let i = 0; i < 12; i++) {
    const px = sim.readHdr(LAYOUT.HDR_PLAYER_X);
    const py = sim.readHdr(LAYOUT.HDR_PLAYER_Y);
    const bx = sim.exports.ent_x(bisonId);
    const by = sim.exports.ent_y(bisonId);
    const dist = Math.max(Math.abs(bx - px), Math.abs(by - py));
    if (sim.exports.los_clear(px, py, bx, by) && dist <= LAYOUT.RANGED_MAX_RANGE) {
      sim.queueCommand(LAYOUT.CMD_SHOOT_TILE, bx, by);
      sim.exports.step();
      break;
    }
    sim.queueCommand(LAYOUT.CMD_CLICK_TILE, Math.min(40, px + 3), 32);
    sim.exports.step();
    for (let s = 0; s < 4; s++) {
      if (sim.readHdr(LAYOUT.HDR_ACTIVE_PATH_IDX) >= sim.readHdr(LAYOUT.HDR_ACTIVE_PATH_LEN)) break;
      sim.queueCommand(LAYOUT.CMD_STEP_PATH);
      sim.exports.step();
    }
  }
  assert.equal(sim.exports.ent_target_id(bisonId), 1, "Provoked Wild Bison must retaliate against player");
  assert.equal(sim.exports.ent_ai_state(bisonId), LAYOUT.AI_CHASE);
});

test("full water survival loop: craft Water Vessel, collect Dirty Pond Water, build Campfire, Purify & Drink", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // 1. Thirst starts full (1000) and drains gradually across full turns (450-tick relaxed pulse)
  assert.equal(sim.readHdr(LAYOUT.HDR_PLAYER_THIRST), LAYOUT.VITAL_MAX);
  sim.queueCommand(LAYOUT.CMD_END_TURN);
  sim.exports.step();
  assert.ok(sim.readHdr(LAYOUT.HDR_PLAYER_THIRST) < LAYOUT.VITAL_MAX, "Thirst must drain as world_tick advances");

  // 2. Craft Water Vessel (Hide) (Recipe 10: 2x CLOTH + SHARP) using starter Cloth Rags x2 & Scrap Knife
  assert.equal(sim.exports.can_craft_recipe(10), 1, "Should craft Water Vessel from starter Cloth Rags + Knife");
  sim.queueCommand(LAYOUT.CMD_CRAFT_RECIPE, 10);
  sim.exports.step();
  const vessel = sim.readAllItems().find((it) => it.loc === LAYOUT.ILOC_INVENTORY && it.defId === 19);
  assert.ok(vessel, "Crafted Water Vessel (defId=19) must appear in inventory");

  // 3. Find a passable tile adjacent to the Valley Pond and collect Dirty Pond Water!
  let pondTile = null;
  let bankTile = null;
  for (let y = 33; y <= 41 && !bankTile; y++) {
    for (let x = 33; x <= 42 && !bankTile; x++) {
      if (sim.exports.world_tile_terrain(x, y) === LAYOUT.TERRAIN_WATER) {
        for (const [dx, dy] of [[0,-1],[-1,0],[1,0],[0,1]]) {
          if (sim.exports.world_is_passable(x + dx, y + dy)) {
            pondTile = { x, y };
            bankTile = { x: x + dx, y: y + dy };
            break;
          }
        }
      }
    }
  }
  assert.ok(pondTile && bankTile, "Expected Valley Pond with walkable bank near spawn");

  // Walk to the pond bank (keep HP topped up in case the Bandit General Store Crossbow Scout takes potshots!)
  for (let iter = 0; iter < 15; iter++) {
    sim.view.setInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_PLAYER_HP, 100, true);
    sim.view.setInt16(LAYOUT.ENT_HP_BASE + 2, 100, true);
    if (sim.readHdr(LAYOUT.HDR_PLAYER_X) === bankTile.x && sim.readHdr(LAYOUT.HDR_PLAYER_Y) === bankTile.y) break;
    sim.queueCommand(LAYOUT.CMD_CLICK_TILE, bankTile.x, bankTile.y);
    sim.exports.step();
    for (let s = 0; s < 8; s++) {
      sim.view.setInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_PLAYER_HP, 100, true);
      sim.view.setInt16(LAYOUT.ENT_HP_BASE + 2, 100, true);
      if (sim.readHdr(LAYOUT.HDR_ACTIVE_PATH_IDX) >= sim.readHdr(LAYOUT.HDR_ACTIVE_PATH_LEN)) break;
      sim.queueCommand(LAYOUT.CMD_STEP_PATH);
      sim.exports.step();
    }
  }
  assert.equal(sim.readHdr(LAYOUT.HDR_PLAYER_X), bankTile.x);
  assert.equal(sim.readHdr(LAYOUT.HDR_PLAYER_Y), bankTile.y);

  // Click adjacent water tile to collect Dirty Pond Water (defId=20)
  sim.queueCommand(LAYOUT.CMD_CLICK_TILE, pondTile.x, pondTile.y);
  sim.exports.step();
  const dirtyWater = sim.readAllItems().find((it) => it.loc === LAYOUT.ILOC_INVENTORY && it.defId === 20);
  assert.ok(dirtyWater, "Clicking adjacent pond with Water Vessel must yield Dirty Pond Water (defId=20)");

  // 4. Purify Water (Recipe 13) & Roasted Meat (Recipe 9) MUST be blocked until a Campfire is built!
  assert.equal(sim.exports.can_craft_recipe(13), 0, "Cannot purify water without a nearby Campfire");
  assert.equal(sim.exports.can_craft_recipe(9), 0, "Cannot roast meat without a nearby Campfire");

  // Give starter Wooden Branch +1 (total 2 WOOD) and craft Build Campfire (Recipe 12)
  const branch = sim.readAllItems().find((it) => it.loc === LAYOUT.ILOC_INVENTORY && it.defId === 4);
  sim.view.setInt16(LAYOUT.ITEMS_BASE + branch.id * LAYOUT.ITEM_INST_STRIDE + LAYOUT.ITEM_OFF_QTY, 2, true);
  assert.equal(sim.exports.can_craft_recipe(12), 1, "Should be able to build Campfire with 2x WOOD");
  sim.queueCommand(LAYOUT.CMD_CRAFT_RECIPE, 12);
  sim.exports.step();
  assert.equal(sim.exports.world_is_near_campfire(bankTile.x, bankTile.y), 1, "Lit Campfire must be placed nearby");

  // 5. Purify Water (Recipe 13) & Roast Meat (Recipe 9) now unlock beside the Campfire!
  assert.equal(sim.exports.can_craft_recipe(13), 1, "Purify Water must unlock beside lit Campfire");
  assert.equal(sim.exports.can_craft_recipe(9), 1, "Roasted Meat must unlock beside lit Campfire");
  sim.queueCommand(LAYOUT.CMD_CRAFT_RECIPE, 13);
  sim.exports.step();
  const cleanWater = sim.readAllItems().find((it) => it.loc === LAYOUT.ILOC_INVENTORY && it.defId === 21);
  assert.ok(cleanWater, "Purify Water must produce Clean Water (defId=21)");

  // 6. Drink Clean Water -> restores Thirst AND returns empty Water Vessel (defId=19)!
  sim.view.setInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_PLAYER_THIRST, 300, true);
  sim.queueCommand(LAYOUT.CMD_USE_ITEM, cleanWater.id);
  sim.exports.step();
  assert.ok(sim.readHdr(LAYOUT.HDR_PLAYER_THIRST) >= 850, "Drinking Clean Water must restore Thirst");
  assert.ok(
    sim.readAllItems().some((it) => it.loc === LAYOUT.ILOC_INVENTORY && it.defId === 19),
    "Drinking water must return your reusable empty Water Vessel"
  );

  // Also roast starter food over the Campfire -> Roasted Meat (defId=18)
  sim.queueCommand(LAYOUT.CMD_CRAFT_RECIPE, 9);
  sim.exports.step();
  assert.ok(
    sim.readAllItems().some((it) => it.loc === LAYOUT.ILOC_INVENTORY && it.defId === 18),
    "Roasted Meat (defId=18) must craft beside Campfire"
  );
});

test("weapon durability wears down on use and CMD_REPAIR_ITEM restores it; perishable food expires while cans do not", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  const knifeId = sim.readHdr(LAYOUT.HDR_EQ_MELEE_ITEM);
  const knifeAddr = LAYOUT.ITEMS_BASE + knifeId * LAYOUT.ITEM_INST_STRIDE;
  const maxDur = sim.view.getInt16(knifeAddr + LAYOUT.ITEM_OFF_MAX_DUR, true);
  assert.equal(maxDur, 38, "Scrap Knife should initialize with maxDur=38 from items.json");

  // Simulate weapon wear down to 10/38 and repair using starter Wooden Branch!
  sim.view.setInt16(knifeAddr + LAYOUT.ITEM_OFF_DUR, 10, true);
  sim.queueCommand(LAYOUT.CMD_REPAIR_ITEM, knifeId);
  sim.exports.step();
  const repairedDur = sim.view.getInt16(knifeAddr + LAYOUT.ITEM_OFF_DUR, true);
  assert.ok(repairedDur > 10 && repairedDur <= maxDur, `Repair must restore durability (${repairedDur}/${maxDur})`);

  // Pick up adjacent perishable Wild Herbs (31, 32) and verify freshness ticks down while Canned Rations (maxDur=0) never expire!
  const herbs = sim.readAllItems().find((it) => it.loc === LAYOUT.ILOC_GROUND && it.defId === 9 && it.x === 31 && it.y === 32);
  sim.queueCommand(LAYOUT.CMD_PICKUP_ITEM, herbs.id);
  sim.exports.step();
  const hAddr = LAYOUT.ITEMS_BASE + herbs.id * LAYOUT.ITEM_INST_STRIDE;
  const hDurBefore = sim.view.getInt16(hAddr + LAYOUT.ITEM_OFF_DUR, true);
  assert.ok(hDurBefore > 0, "Perishable Wild Herbs must track freshness dur");

  sim.queueCommand(LAYOUT.CMD_WAIT);
  sim.exports.step();
  const hDurAfter = sim.view.getInt16(hAddr + LAYOUT.ITEM_OFF_DUR, true);
  assert.ok(hDurAfter < hDurBefore, `Perishable freshness must decay over ticks (${hDurBefore} -> ${hDurAfter})`);

  // Force near-expiration (dur=25) and wait 100t (~33 slow-ticks) -> must spoil and emit EVT_ITEM_SPOILED while Canned Rations stay intact!
  sim.view.setInt16(hAddr + LAYOUT.ITEM_OFF_DUR, 25, true);
  sim.queueCommand(LAYOUT.CMD_WAIT);
  sim.exports.step();
  const events = sim.readEvents();
  assert.ok(events.some((e) => e.type === LAYOUT.EVT_ITEM_SPOILED && e.value === 9), "Expired herbs must emit EVT_ITEM_SPOILED");
  assert.ok(
    sim.readAllItems().some((it) => it.loc === LAYOUT.ILOC_INVENTORY && it.defId === 14),
    "Canned Rations must never expire"
  );
});

test("world generation creates real terrain elevation (valleys, plains, hills) and contextual POI loot inside structures", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  const elevSeen = new Set();
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      elevSeen.add(sim.exports.world_tile_elev(x, y));
    }
  }
  assert.ok(elevSeen.has(0), "Expected Valley elevation (0)");
  assert.ok(elevSeen.has(1), "Expected Plains elevation (1)");
  assert.ok(elevSeen.has(2), "Expected Hill elevation (2)");

  // Bandit-Held General Store (35..42, 24..29) must contain Canned Rations & Clean Water inside its walls!
  const storeItems = sim.readAllItems().filter(
    (it) => it.loc === LAYOUT.ILOC_GROUND && it.x >= 35 && it.x <= 42 && it.y >= 24 && it.y <= 29
  );
  assert.ok(storeItems.some((it) => it.defId === 14), "General Store must contain Canned Rations");
  assert.ok(storeItems.some((it) => it.defId === 21), "General Store must contain Clean Water");

  // Isolated Farmstead (23..30, 36..41) must contain Rusty Pipe, Animal Hide & Raw Meat inside its walls!
  const farmItems = sim.readAllItems().filter(
    (it) => it.loc === LAYOUT.ILOC_GROUND && it.x >= 23 && it.x <= 30 && it.y >= 36 && it.y <= 41
  );
  assert.ok(farmItems.some((it) => it.defId === 2), "Farmstead must contain Rusty Pipe");
  assert.ok(farmItems.some((it) => it.defId === 17), "Farmstead must contain Animal Hide");
});

test("fresh perishable food stays separate from decayed stacks instead of inheriting rapid spoilage", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // Pick up adjacent fresh Wild Herbs (defId=9, maxDur=16000) at (31, 32)
  const herbs1 = sim.readAllItems().find((it) => it.loc === LAYOUT.ILOC_GROUND && it.defId === 9 && it.x === 31 && it.y === 32);
  sim.queueCommand(LAYOUT.CMD_PICKUP_ITEM, herbs1.id);
  sim.exports.step();

  // Age herbs1 down to 25% freshness (4000 / 16000)
  const h1Addr = LAYOUT.ITEMS_BASE + herbs1.id * LAYOUT.ITEM_INST_STRIDE;
  sim.view.setInt16(h1Addr + LAYOUT.ITEM_OFF_DUR, 4000, true);

  // Place a brand-new 100% fresh Wild Herbs stack at (31, 32) and pick it up -> MUST NOT merge into the 25% stale stack!
  const freeSlot = 150;
  const fAddr = LAYOUT.ITEMS_BASE + freeSlot * LAYOUT.ITEM_INST_STRIDE;
  sim.view.setUint16(fAddr + LAYOUT.ITEM_OFF_DEF_ID, 9, true);
  sim.view.setUint8(fAddr + LAYOUT.ITEM_OFF_LOC, LAYOUT.ILOC_GROUND);
  sim.view.setInt16(fAddr + LAYOUT.ITEM_OFF_X, 31, true);
  sim.view.setInt16(fAddr + LAYOUT.ITEM_OFF_Y, 32, true);
  sim.view.setInt16(fAddr + LAYOUT.ITEM_OFF_DUR, 16000, true);
  sim.view.setInt16(fAddr + LAYOUT.ITEM_OFF_MAX_DUR, 16000, true);
  sim.view.setInt16(fAddr + LAYOUT.ITEM_OFF_QTY, 1, true);
  sim.view.setInt16(fAddr + LAYOUT.ITEM_OFF_OWNER, 0, true);

  sim.queueCommand(LAYOUT.CMD_PICKUP_ITEM, freeSlot);
  sim.exports.step();

  const invHerbs = sim.readAllItems().filter((it) => it.loc === LAYOUT.ILOC_INVENTORY && it.defId === 9);
  assert.equal(invHerbs.length, 2, "Stale (25%) and Fresh (100%) perishable foods must stay as 2 separate stacks");
});

test("Day/Night cycle dims ambient light & vision at night, and crafting/equipping a Lit Torch restores full night vision", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // Starts in bright Morning daylight
  assert.equal(sim.readHdr(LAYOUT.HDR_DAY_NUMBER), 1);
  assert.equal(sim.readHdr(LAYOUT.HDR_LIGHT_LEVEL), 100);
  // Tile 9 tiles east along open y=32 road (41, 32) is visible in daylight!
  assert.equal(sim.exports.world_tile_vis(41, 32), LAYOUT.VIS_VISIBLE);

  // Advance world_tick to Midnight (abs_t = 28500 -> world_tick = 24000 since DAY_START_OFFSET = 4500)
  sim.view.setInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_WORLD_TICK, 24000, true);
  sim.queueCommand(LAYOUT.CMD_WAIT);
  sim.exports.step();
  assert.equal(sim.readHdr(LAYOUT.HDR_LIGHT_LEVEL), 32, "Nighttime ambient light must drop to 32%");
  assert.notEqual(sim.exports.world_tile_vis(41, 32), LAYOUT.VIS_VISIBLE, "Tile 9 spaces away must fall out of night vision without a Torch");

  // Craft Lit Torch (Recipe 14: 1x WOOD + 1x CLOTH) from starter Wooden Branch + Cloth Rags!
  assert.equal(sim.exports.can_craft_recipe(14), 1, "Should craft Lit Torch from starter Wood + Cloth");
  sim.queueCommand(LAYOUT.CMD_CRAFT_RECIPE, 14);
  sim.exports.step();
  const torch = sim.readAllItems().find((it) => it.loc === LAYOUT.ILOC_INVENTORY && it.defId === 22);
  assert.ok(torch, "Crafted Lit Torch (defId=22) must appear in inventory");

  // Equip Lit Torch in Melee slot -> sets HDR_TORCH_LIT=1 and immediately restores full 11-tile night vision!
  sim.queueCommand(LAYOUT.CMD_EQUIP_ITEM, torch.id);
  sim.exports.step();
  assert.equal(sim.readHdr(LAYOUT.HDR_TORCH_LIT), 1, "Equipping Lit Torch must activate HDR_TORCH_LIT");
  assert.equal(sim.exports.world_tile_vis(41, 32), LAYOUT.VIS_VISIBLE, "Lit Torch must restore full 11-tile vision at night!");

  // Verify Torch burns gently over ticks while equipped
  const tAddr = LAYOUT.ITEMS_BASE + torch.id * LAYOUT.ITEM_INST_STRIDE;
  const durBefore = sim.view.getInt16(tAddr + LAYOUT.ITEM_OFF_DUR, true);
  sim.queueCommand(LAYOUT.CMD_WAIT);
  sim.exports.step();
  const durAfter = sim.view.getInt16(tAddr + LAYOUT.ITEM_OFF_DUR, true);
  assert.ok(durAfter < durBefore, `Lit Torch must burn down while equipped (${durBefore} -> ${durAfter})`);
});

test("drinking Clean Water stored in Backpack returns empty Water Vessel to the exact same Backpack & flags EVT_HEAL", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // Spawn & equip Canvas Backpack (defId=12), then place Clean Water (defId=21) inside it
  const bpId = 152;
  const bpAddr = LAYOUT.ITEMS_BASE + bpId * LAYOUT.ITEM_INST_STRIDE;
  sim.view.setUint16(bpAddr + LAYOUT.ITEM_OFF_DEF_ID, 12, true);
  sim.view.setUint8(bpAddr + LAYOUT.ITEM_OFF_LOC, LAYOUT.ILOC_INVENTORY);
  sim.view.setInt16(bpAddr + LAYOUT.ITEM_OFF_QTY, 1, true);
  sim.view.setInt16(bpAddr + LAYOUT.ITEM_OFF_OWNER, 1, true);
  sim.queueCommand(LAYOUT.CMD_EQUIP_ITEM, bpId);
  sim.exports.step();
  assert.equal(sim.readHdr(LAYOUT.HDR_EQ_BACKPACK_ITEM), bpId, "Canvas Backpack must be equipped");

  const waterId = 153;
  const wAddr = LAYOUT.ITEMS_BASE + waterId * LAYOUT.ITEM_INST_STRIDE;
  sim.view.setUint16(wAddr + LAYOUT.ITEM_OFF_DEF_ID, 21, true);
  sim.view.setUint8(wAddr + LAYOUT.ITEM_OFF_LOC, LAYOUT.ILOC_IN_CONTAINER);
  sim.view.setInt16(wAddr + LAYOUT.ITEM_OFF_Y, bpId, true);
  sim.view.setInt16(wAddr + LAYOUT.ITEM_OFF_QTY, 1, true);
  sim.view.setInt16(wAddr + LAYOUT.ITEM_OFF_OWNER, 1, true);

  // Drop Thirst and drink Clean Water straight from Backpack
  sim.view.setInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_PLAYER_THIRST, 350, true);
  sim.queueCommand(LAYOUT.CMD_USE_ITEM, waterId);
  sim.exports.step();

  const events = sim.readEvents();
  const healEv = events.find((e) => e.type === LAYOUT.EVT_HEAL);
  assert.ok(healEv, "Drinking water must emit EVT_HEAL");
  assert.ok((healEv.flags & 2) !== 0, "EVT_HEAL must set returned_bottle flag bit (2)");
  assert.ok(sim.readHdr(LAYOUT.HDR_PLAYER_THIRST) >= 900, "Drinking Clean Water must restore Thirst");

  const returnedVessel = sim.readAllItems().find(
    (it) => it.loc === LAYOUT.ILOC_IN_CONTAINER && it.y === bpId && it.defId === 19
  );
  assert.ok(returnedVessel, "Empty Water Vessel (defId=19) must return directly into the Canvas Backpack!");
});

test("distant unseen entities moving within hearing range emit EVT_ENTITY_SOUND with terrain, distance & LOS flags", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // Advance several turns while entities roam behind buildings/trees around Sector (0,0)
  const soundEvents = [];
  for (let i = 0; i < 6; i++) {
    sim.queueCommand(LAYOUT.CMD_WAIT);
    sim.exports.step();
    for (const ev of sim.readEvents()) {
      if (ev.type === LAYOUT.EVT_ENTITY_SOUND) soundEvents.push(ev);
    }
  }

  assert.ok(soundEvents.length > 0, "Expected at least one EVT_ENTITY_SOUND from nearby unseen entities moving behind walls/trees");
  const sample = soundEvents[0];
  assert.ok(sample.x1 >= 1 && sample.x1 <= 10, `Expected valid hearing distance (${sample.x1})`);
  assert.ok(sample.y1 >= 0 && sample.y1 <= 4, `Expected valid terrain ID (${sample.y1})`);
  assert.ok(sample.value >= 1, `Expected valid entity kind (${sample.value})`);
});

test("picking up an item already in Backpack merges into Backpack, and crafting works directly from Backpack using closest-to-spoilage food first", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // Equip Canvas Backpack (defId=12)
  const bpId = 152;
  const bpAddr = LAYOUT.ITEMS_BASE + bpId * LAYOUT.ITEM_INST_STRIDE;
  sim.view.setUint16(bpAddr + LAYOUT.ITEM_OFF_DEF_ID, 12, true);
  sim.view.setUint8(bpAddr + LAYOUT.ITEM_OFF_LOC, LAYOUT.ILOC_INVENTORY);
  sim.view.setInt16(bpAddr + LAYOUT.ITEM_OFF_QTY, 1, true);
  sim.view.setInt16(bpAddr + LAYOUT.ITEM_OFF_OWNER, 1, true);
  sim.queueCommand(LAYOUT.CMD_EQUIP_ITEM, bpId);
  sim.exports.step();
  assert.equal(sim.readHdr(LAYOUT.HDR_EQ_BACKPACK_ITEM), bpId);

  // Stash Scrap Metal (defId=5, qty=1) in Backpack, then pick up Scrap Metal x2 at (33, 32) -> MUST merge into Backpack, NOT Pockets!
  const bpMetalId = 153;
  const bmAddr = LAYOUT.ITEMS_BASE + bpMetalId * LAYOUT.ITEM_INST_STRIDE;
  sim.view.setUint16(bmAddr + LAYOUT.ITEM_OFF_DEF_ID, 5, true);
  sim.view.setUint8(bmAddr + LAYOUT.ITEM_OFF_LOC, LAYOUT.ILOC_IN_CONTAINER);
  sim.view.setInt16(bmAddr + LAYOUT.ITEM_OFF_X, 1, true);
  sim.view.setInt16(bmAddr + LAYOUT.ITEM_OFF_Y, bpId, true);
  sim.view.setInt16(bmAddr + LAYOUT.ITEM_OFF_QTY, 1, true);
  sim.view.setInt16(bmAddr + LAYOUT.ITEM_OFF_OWNER, 0, true);

  const groundMetal = sim.readAllItems().find((it) => it.loc === LAYOUT.ILOC_GROUND && it.defId === 5 && it.x === 33 && it.y === 32);
  assert.ok(groundMetal, "Expected Scrap Metal at (33, 32)");
  sim.queueCommand(LAYOUT.CMD_PICKUP_ITEM, groundMetal.id);
  sim.exports.step();

  const packMetals = sim.readAllItems().filter((it) => it.loc === LAYOUT.ILOC_IN_CONTAINER && it.y === bpId && it.defId === 5);
  const pktMetals  = sim.readAllItems().filter((it) => it.loc === LAYOUT.ILOC_INVENTORY && it.defId === 5);
  assert.equal(packMetals.length, 1, "Picked-up Scrap Metal must merge directly into existing Backpack stack");
  assert.equal(packMetals[0].qty, 3, "Backpack Scrap Metal stack should grow from 1 -> 3");
  assert.equal(pktMetals.length, 0, "Pockets must NOT receive a duplicate Scrap Metal stack");

  // Place a Campfire adjacent, put 2 Raw Meat stacks in Backpack (stale dur=1200 & fresh dur=8800) + existing Roasted Meat in Pockets
  // Crafting Roasted Meat MUST consume the stale Raw Meat (dur=1200) first, NEVER Canned Rations or existing Roasted Meat!
  const branch = sim.readAllItems().find((it) => it.loc === LAYOUT.ILOC_INVENTORY && it.defId === 4);
  sim.view.setInt16(LAYOUT.ITEMS_BASE + branch.id * LAYOUT.ITEM_INST_STRIDE + LAYOUT.ITEM_OFF_QTY, 2, true);
  sim.queueCommand(LAYOUT.CMD_CRAFT_RECIPE, 12); // Build Campfire
  sim.exports.step();

  const staleMeatId = 154;
  const smAddr = LAYOUT.ITEMS_BASE + staleMeatId * LAYOUT.ITEM_INST_STRIDE;
  sim.view.setUint16(smAddr + LAYOUT.ITEM_OFF_DEF_ID, 16, true);
  sim.view.setUint8(smAddr + LAYOUT.ITEM_OFF_LOC, LAYOUT.ILOC_IN_CONTAINER);
  sim.view.setInt16(smAddr + LAYOUT.ITEM_OFF_X, 1, true);
  sim.view.setInt16(smAddr + LAYOUT.ITEM_OFF_Y, bpId, true);
  sim.view.setInt16(smAddr + LAYOUT.ITEM_OFF_DUR, 1200, true);
  sim.view.setInt16(smAddr + LAYOUT.ITEM_OFF_MAX_DUR, 9000, true);
  sim.view.setInt16(smAddr + LAYOUT.ITEM_OFF_QTY, 1, true);

  const freshMeatId = 155;
  const fmAddr = LAYOUT.ITEMS_BASE + freshMeatId * LAYOUT.ITEM_INST_STRIDE;
  sim.view.setUint16(fmAddr + LAYOUT.ITEM_OFF_DEF_ID, 16, true);
  sim.view.setUint8(fmAddr + LAYOUT.ITEM_OFF_LOC, LAYOUT.ILOC_IN_CONTAINER);
  sim.view.setInt16(fmAddr + LAYOUT.ITEM_OFF_X, 1, true);
  sim.view.setInt16(fmAddr + LAYOUT.ITEM_OFF_Y, bpId, true);
  sim.view.setInt16(fmAddr + LAYOUT.ITEM_OFF_DUR, 8800, true);
  sim.view.setInt16(fmAddr + LAYOUT.ITEM_OFF_MAX_DUR, 9000, true);
  sim.view.setInt16(fmAddr + LAYOUT.ITEM_OFF_QTY, 1, true);

  // Craft Roasted Meat #1 -> consumes staleMeatId (dur=1200), leaves freshMeatId (dur=8800) & Canned Rations intact!
  sim.queueCommand(LAYOUT.CMD_CRAFT_RECIPE, 9);
  sim.exports.step();
  assert.equal(sim.readAllItems().some((it) => it.id === staleMeatId), false, "Closest-to-spoilage Raw Meat must be consumed first");
  assert.equal(sim.readAllItems().some((it) => it.id === freshMeatId), true, "Fresh Raw Meat must be preserved");
  assert.equal(sim.readAllItems().some((it) => it.defId === 14 && it.loc === LAYOUT.ILOC_INVENTORY), true, "Canned Rations must be preserved");

  // Craft Roasted Meat #2 -> consumes freshMeatId, NEVER eats Roasted Meat #1, so Roasted Meat count grows 1 -> 2!
  sim.queueCommand(LAYOUT.CMD_CRAFT_RECIPE, 9);
  sim.exports.step();
  const roasts = sim.readAllItems().filter((it) => it.defId === 18 && (it.loc === LAYOUT.ILOC_INVENTORY || it.loc === LAYOUT.ILOC_IN_CONTAINER));
  const totalRoastQty = roasts.reduce((s, r) => s + r.qty, 0);
  assert.equal(totalRoastQty, 2, "Crafting a 2nd Roasted Meat must grow total Roasted Meat count from 1 -> 2 without self-consuming");
});
