import { LAYOUT } from "./generated_layout.js";
import { packStaticDataToWasm } from "./data_packer.js";

/**
 * Thin typed-array bridge over WASM linear memory.
 * Owns zero game state; writes commands and exposes typed read views.
 */
export class WasmBridge {
  constructor(instance) {
    this.instance = instance;
    this.exports = instance.exports;
    this.memory = instance.exports.memory;
    this._refreshViews();
  }

  static async load(url = "/build/game.wasm") {
    const imports = {
      env: {
        log_i32(tag, val) {
          console.log(`[wasm] tag=${tag} val=${val}`);
        },
        assert_fail(code) {
          throw new Error(`[wasm] assert_fail(${code})`);
        },
      },
    };

    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Failed to fetch ${url}: ${response.status}`);
    }

    let result;
    if (WebAssembly.instantiateStreaming) {
      result = await WebAssembly.instantiateStreaming(response, imports);
    } else {
      const bytes = await response.arrayBuffer();
      result = await WebAssembly.instantiate(bytes, imports);
    }
    return new WasmBridge(result.instance);
  }

  _refreshViews() {
    const buf = this.memory.buffer;
    this._bufferRef = buf;
    this.view = new DataView(buf);
    this.renderF32 = new Float32Array(
      buf,
      LAYOUT.RENDER_BASE,
      LAYOUT.RENDER_MAX_INSTANCES * LAYOUT.RENDER_INSTANCE_FLOATS
    );
  }

  _ensureFreshViews() {
    if (this._bufferRef !== this.memory.buffer) {
      this._refreshViews();
    }
  }

  packGameData(items, recipes) {
    this._ensureFreshViews();
    return packStaticDataToWasm(this.memory.buffer, items, recipes);
  }

  init(seed = 1337) {
    this.exports.init(seed | 0);
    this._ensureFreshViews();
  }

  readHdr(offset) {
    this._ensureFreshViews();
    return this.view.getInt32(LAYOUT.HEADER_BASE + offset, true);
  }

  writeHdr(offset, value) {
    this._ensureFreshViews();
    this.view.setInt32(LAYOUT.HEADER_BASE + offset, value | 0, true);
  }

  readDirtyFlags() {
    return this.readHdr(LAYOUT.HDR_DIRTY_FLAGS) >>> 0;
  }

  clearDirtyFlags(mask = LAYOUT.DIRTY_ALL) {
    const current = this.readDirtyFlags();
    this.writeHdr(LAYOUT.HDR_DIRTY_FLAGS, current & ~mask);
  }

  setHover(tx, ty) {
    this.exports.set_hover(tx | 0, ty | 0);
  }

  canCraftRecipe(recipeId) {
    return this.exports.can_craft_recipe(recipeId | 0) !== 0;
  }

  postLoadRefresh() {
    this.exports.post_load_refresh();
    this._ensureFreshViews();
  }

  readSkills() {
    this._ensureFreshViews();
    const skills = [];
    for (let i = 0; i < LAYOUT.SKILL_COUNT; i++) {
      const level = this.view.getInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_SKILL_LVL_BASE + i * 4, true);
      const xp = this.view.getInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_SKILL_XP_BASE + i * 4, true);
      skills.push({ id: i, level, xp, nextXp: level * 100 });
    }
    return {
      points: this.readHdr(LAYOUT.HDR_SKILL_POINTS),
      perkMask: this.readHdr(LAYOUT.HDR_PERK_MASK) >>> 0,
      skills,
    };
  }

  readEntity(id) {
    this._ensureFreshViews();
    if (id <= 0 || id >= LAYOUT.MAX_ENTITIES) return null;
    const flags = this.view.getUint16(LAYOUT.ENT_FLAGS_BASE + id * 2, true);
    if ((flags & LAYOUT.EFLAG_ALIVE) === 0) return null;
    return {
      id,
      flags,
      x:         this.view.getInt16(LAYOUT.ENT_X_BASE + id * 2, true),
      y:         this.view.getInt16(LAYOUT.ENT_Y_BASE + id * 2, true),
      hp:        this.view.getInt16(LAYOUT.ENT_HP_BASE + id * 2, true),
      maxHp:     this.view.getInt16(LAYOUT.ENT_MAX_HP_BASE + id * 2, true),
      speed:     this.view.getInt16(LAYOUT.ENT_SPEED_BASE + id * 2, true),
      kind:      this.view.getUint8(LAYOUT.ENT_KIND_BASE + id),
      faction:   this.view.getUint8(LAYOUT.ENT_FACTION_BASE + id),
      aiState:   this.view.getUint8(LAYOUT.ENT_AI_STATE_BASE + id),
      weaponDef: this.view.getInt16(LAYOUT.ENT_WEAPON_DEF_BASE + id * 2, true),
      renderIdx: this.view.getInt16(LAYOUT.ENT_RENDER_IDX_BASE + id * 2, true),
    };
  }

  /**
   * Read all fallen hostile corpses (EFLAG_CORPSE) for looting UI labels.
   */
  readCorpses() {
    this._ensureFreshViews();
    const out = [];
    for (let id = 2; id < LAYOUT.MAX_ENTITIES; id++) {
      const flags = this.view.getUint16(LAYOUT.ENT_FLAGS_BASE + id * 2, true);
      if ((flags & LAYOUT.EFLAG_CORPSE) === 0) continue;
      out.push({
        id,
        x:        this.view.getInt16(LAYOUT.ENT_X_BASE + id * 2, true),
        y:        this.view.getInt16(LAYOUT.ENT_Y_BASE + id * 2, true),
        kind:     this.view.getUint8(LAYOUT.ENT_KIND_BASE + id),
        killedBy: this.view.getUint8(LAYOUT.ENT_KILLED_BY_BASE + id),
      });
    }
    return out;
  }

  readDayNight() {
    this._ensureFreshViews();
    return {
      day:        this.readHdr(LAYOUT.HDR_DAY_NUMBER),
      timeOfDay:  this.readHdr(LAYOUT.HDR_TIME_OF_DAY),
      lightLevel: this.readHdr(LAYOUT.HDR_LIGHT_LEVEL),
      torchLit:   this.readHdr(LAYOUT.HDR_TORCH_LIT) !== 0,
      nearFire:   this.readHdr(LAYOUT.HDR_NEAR_CAMPFIRE) !== 0,
    };
  }

  /**
   * Read all active item instances from ITEMS_BASE (including stack qty & corpse owner).
   */
  readAllItems() {
    this._ensureFreshViews();
    const out = [];
    for (let id = 1; id < LAYOUT.MAX_ITEMS; id++) {
      const addr = LAYOUT.ITEMS_BASE + id * LAYOUT.ITEM_INST_STRIDE;
      const loc = this.view.getUint8(addr + LAYOUT.ITEM_OFF_LOC);
      if (loc === LAYOUT.ILOC_FREE) continue;
      out.push({
        id,
        defId:  this.view.getUint16(addr + LAYOUT.ITEM_OFF_DEF_ID, true),
        loc,
        x:      this.view.getInt16(addr + LAYOUT.ITEM_OFF_X, true),
        y:      this.view.getInt16(addr + LAYOUT.ITEM_OFF_Y, true),
        dur:    this.view.getInt16(addr + LAYOUT.ITEM_OFF_DUR, true),
        maxDur: this.view.getInt16(addr + LAYOUT.ITEM_OFF_MAX_DUR, true),
        qty:    this.view.getInt16(addr + LAYOUT.ITEM_OFF_QTY, true),
        owner:  this.view.getInt16(addr + LAYOUT.ITEM_OFF_OWNER, true),
      });
    }
    return out;
  }

  queueCommand(type, arg0 = 0, arg1 = 0, arg2 = 0) {
    this._ensureFreshViews();
    const count = this.readHdr(LAYOUT.HDR_CMD_COUNT);
    if (count >= LAYOUT.CMD_MAX) {
      console.warn("[wasm_bridge] Command queue full; dropping command", type);
      return false;
    }
    const addr = LAYOUT.CMD_BASE + count * LAYOUT.CMD_STRIDE;
    this.view.setInt32(addr + LAYOUT.CMD_OFF_TYPE, type | 0, true);
    this.view.setInt32(addr + LAYOUT.CMD_OFF_ARG0, arg0 | 0, true);
    this.view.setInt32(addr + LAYOUT.CMD_OFF_ARG1, arg1 | 0, true);
    this.view.setInt32(addr + LAYOUT.CMD_OFF_ARG2, arg2 | 0, true);
    this.writeHdr(LAYOUT.HDR_CMD_COUNT, count + 1);
    return true;
  }

  step() {
    const state = this.exports.step();
    this._ensureFreshViews();
    return state;
  }

  readEvents() {
    this._ensureFreshViews();
    const count = this.readHdr(LAYOUT.HDR_EVENT_COUNT);
    const out = new Array(count);
    for (let i = 0; i < count; i++) {
      const addr = LAYOUT.EVENT_BASE + i * LAYOUT.EVENT_STRIDE;
      out[i] = {
        type:    this.view.getInt32(addr + LAYOUT.EVT_OFF_TYPE, true),
        actorId: this.view.getInt32(addr + LAYOUT.EVT_OFF_ACTOR_ID, true),
        x0:      this.view.getInt32(addr + LAYOUT.EVT_OFF_X0, true),
        y0:      this.view.getInt32(addr + LAYOUT.EVT_OFF_Y0, true),
        x1:      this.view.getInt32(addr + LAYOUT.EVT_OFF_X1, true),
        y1:      this.view.getInt32(addr + LAYOUT.EVT_OFF_Y1, true),
        value:   this.view.getInt32(addr + LAYOUT.EVT_OFF_VALUE, true),
        flags:   this.view.getInt32(addr + LAYOUT.EVT_OFF_FLAGS, true),
      };
    }
    return out;
  }

  readPreviewPath() {
    this._ensureFreshViews();
    const len = this.readHdr(LAYOUT.HDR_PREVIEW_LEN);
    const steps = new Array(len);
    for (let i = 0; i < len; i++) {
      const addr = LAYOUT.PREVIEW_PATH_BASE + i * LAYOUT.PATH_STEP_STRIDE;
      steps[i] = {
        x:        this.view.getInt16(addr + LAYOUT.PSTEP_OFF_X, true),
        y:        this.view.getInt16(addr + LAYOUT.PSTEP_OFF_Y, true),
        stepCost: this.view.getInt16(addr + LAYOUT.PSTEP_OFF_STEP_COST, true),
        cumCost:  this.view.getInt16(addr + LAYOUT.PSTEP_OFF_CUM_COST, true),
      };
    }
    return {
      len,
      totalCost: this.readHdr(LAYOUT.HDR_PREVIEW_COST),
      reachable: this.readHdr(LAYOUT.HDR_PREVIEW_REACHABLE) !== 0,
      steps,
    };
  }

  getRenderSlice() {
    this._ensureFreshViews();
    const count = this.readHdr(LAYOUT.HDR_RENDER_COUNT);
    return {
      count,
      actorStart: this.readHdr(LAYOUT.HDR_ACTOR_RENDER_START),
      actorCount: this.readHdr(LAYOUT.HDR_ACTOR_RENDER_COUNT),
      data: this.renderF32.subarray(0, count * LAYOUT.RENDER_INSTANCE_FLOATS),
    };
  }
}
