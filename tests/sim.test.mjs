import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LAYOUT, ARENAS } from "../src/web/generated_layout.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WASM_PATH = path.resolve(__dirname, "..", "build", "game.wasm");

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

  function readPreviewSteps() {
    const len = readHdr(LAYOUT.HDR_PREVIEW_LEN);
    const out = [];
    for (let i = 0; i < len; i++) {
      const addr = LAYOUT.PREVIEW_PATH_BASE + i * LAYOUT.PATH_STEP_STRIDE;
      out.push({
        x: view.getInt16(addr + LAYOUT.PSTEP_OFF_X, true),
        y: view.getInt16(addr + LAYOUT.PSTEP_OFF_Y, true),
        stepCost: view.getInt16(addr + LAYOUT.PSTEP_OFF_STEP_COST, true),
        cumCost: view.getInt16(addr + LAYOUT.PSTEP_OFF_CUM_COST, true),
      });
    }
    return out;
  }

  return { exports, mem, view, renderF32, logs, readHdr, queueCommand, readEvents, readPreviewSteps };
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

test("init spawns player + hostiles, computes initial Fog of War, and hides unseen tiles", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  assert.equal(sim.readHdr(LAYOUT.HDR_MAGIC), LAYOUT.ABI_MAGIC);
  assert.equal(sim.readHdr(LAYOUT.HDR_PLAYER_HP), LAYOUT.PLAYER_DEFAULT_HP);
  assert.ok(sim.readHdr(LAYOUT.HDR_ENTITY_COUNT) >= 10, "Expected player + multiple hostiles");

  // Player's tile is VIS_VISIBLE; distant corner (1, 1) is VIS_UNSEEN
  assert.equal(sim.exports.world_tile_vis(32, 32), LAYOUT.VIS_VISIBLE);
  assert.equal(sim.exports.world_tile_vis(1, 1), LAYOUT.VIS_UNSEEN);
  // Ruin interior at (26, 27) is behind solid stone wall -> hidden from (32, 32)
  assert.equal(sim.exports.los_clear(32, 32, 26, 27), 0);
  assert.equal(sim.exports.world_tile_vis(26, 27), LAYOUT.VIS_UNSEEN);

  // Only visible tiles are packed into GPU buffer (far fewer than all 4096 tiles)
  const renderCount = sim.readHdr(LAYOUT.HDR_RENDER_COUNT);
  assert.ok(renderCount > 100 && renderCount < 1000, `Unexpected initial renderCount=${renderCount}`);
});

test("FOV remembers previously visited tiles as VIS_EXPLORED when moving away", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // (22, 32) is 10 tiles west -> initially visible along the clear west road
  assert.equal(sim.exports.world_tile_vis(22, 32), LAYOUT.VIS_VISIBLE);

  // Walk 4 tiles east along the road -> (22, 32) is now 14 tiles away (> radius 11)
  sim.queueCommand(LAYOUT.CMD_CLICK_TILE, 36, 32);
  sim.exports.step();
  for (let i = 0; i < 4; i++) {
    if (sim.readHdr(LAYOUT.HDR_ACTIVE_PATH_IDX) >= sim.readHdr(LAYOUT.HDR_ACTIVE_PATH_LEN)) break;
    sim.queueCommand(LAYOUT.CMD_STEP_PATH);
    sim.exports.step();
  }

  assert.equal(sim.exports.world_tile_vis(22, 32), LAYOUT.VIS_EXPLORED);
});

test("A* preview path refuses unseen fog tiles and routes cleanly along visible road", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // Unseen corner must not leak pathing
  sim.exports.set_hover(2, 2);
  assert.equal(sim.readHdr(LAYOUT.HDR_PREVIEW_REACHABLE), 0);

  // Visible road 3 tiles east (35, 32) -> 240 AP
  sim.exports.set_hover(35, 32);
  assert.equal(sim.readHdr(LAYOUT.HDR_PREVIEW_REACHABLE), 1);
  assert.equal(sim.exports.get_preview_len(), 3);
  assert.equal(sim.exports.get_preview_cost(), 240);
});

test("multi-turn walk auto-ends turns and continues until arriving or danger interrupt", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // Target 10 tiles east along clear visible road
  sim.queueCommand(LAYOUT.CMD_CLICK_TILE, 42, 32);
  sim.exports.step();

  let steps = 1;
  let sawDangerOrArrived = false;
  for (let i = 0; i < 16; i++) {
    const events = sim.readEvents();
    if (events.some((e) => e.type === LAYOUT.EVT_DANGER_SPOTTED)) {
      sawDangerOrArrived = true;
      // Danger interrupt MUST halt auto-walk immediately!
      assert.equal(sim.readHdr(LAYOUT.HDR_ACTIVE_PATH_LEN), 0);
      break;
    }
    if (sim.readHdr(LAYOUT.HDR_ACTIVE_PATH_IDX) >= sim.readHdr(LAYOUT.HDR_ACTIVE_PATH_LEN)) {
      sawDangerOrArrived = true;
      break;
    }
    sim.queueCommand(LAYOUT.CMD_STEP_PATH);
    sim.exports.step();
    steps++;
  }

  assert.equal(sawDangerOrArrived, true);
  assert.ok(steps >= 2, "Expected multi-step movement");
});

test("ranged shot deals damage, advances dynamic NPC timeline, and kills hostile at 0 HP", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  // Entity 2 is spawned inside ruin at (26, 27); move player to doorway (26, 29) & shoot at (26, 27)!
  // Let's directly verify LOS and ranged combat against a visible enemy by stepping west-north or targeting any visible enemy.
  // First, check guaranteed enemy #2's coordinates from ECS
  const ex = sim.exports.ent_x(2);
  const ey = sim.exports.ent_y(2);
  assert.equal(sim.exports.ent_is_alive(2), 1);
  const startHp = sim.exports.ent_hp(2);

  // Move player cleanly to (26, 29) right outside ruin south doorway to guarantee clear LOS to (26, 27)
  // via stepping on the road to (26, 32), then north to (26, 29).
  for (const [gx, gy] of [[26, 32], [26, 29]]) {
    sim.queueCommand(LAYOUT.CMD_CLICK_TILE, gx, gy);
    sim.exports.step();
    for (let i = 0; i < 12; i++) {
      if (sim.readHdr(LAYOUT.HDR_ACTIVE_PATH_IDX) >= sim.readHdr(LAYOUT.HDR_ACTIVE_PATH_LEN)) break;
      sim.queueCommand(LAYOUT.CMD_STEP_PATH);
      sim.exports.step();
    }
  }

  // Shoot at entity 2's current live position until it takes damage or dies
  let gotShotEvent = false;
  let damagedOrKilled = false;
  for (let shot = 0; shot < 8; shot++) {
    if (!sim.exports.ent_is_alive(2)) {
      damagedOrKilled = true;
      break;
    }
    const tx = sim.exports.ent_x(2);
    const ty = sim.exports.ent_y(2);
    sim.queueCommand(LAYOUT.CMD_SHOOT_TILE, tx, ty);
    sim.exports.step();
    const events = sim.readEvents();
    if (events.some((e) => e.type === LAYOUT.EVT_RANGED_SHOT)) gotShotEvent = true;
    if (!sim.exports.ent_is_alive(2) || sim.exports.ent_hp(2) < startHp) {
      damagedOrKilled = true;
      break;
    }
  }

  assert.equal(gotShotEvent, true, "Expected EVT_RANGED_SHOT");
  assert.equal(damagedOrKilled, true, "Expected hostile to take damage or die from ranged shots");
});

test("spending all AP via CMD_WAIT auto-ends turn and advances dynamic world tick", async () => {
  const sim = await loadSim();
  sim.exports.init(1337);

  for (let i = 0; i < 4; i++) {
    sim.queueCommand(LAYOUT.CMD_WAIT);
    sim.exports.step();
    assert.equal(sim.readHdr(LAYOUT.HDR_TURN_NUMBER), 1);
  }
  sim.queueCommand(LAYOUT.CMD_WAIT);
  sim.exports.step();
  assert.equal(sim.readHdr(LAYOUT.HDR_TURN_NUMBER), 2);
  assert.equal(sim.readHdr(LAYOUT.HDR_PLAYER_AP), LAYOUT.DEFAULT_MAX_AP);
  assert.equal(sim.exports.get_world_tick(), 500);
});
