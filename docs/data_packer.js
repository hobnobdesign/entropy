import { LAYOUT } from "./generated_layout.js";

export const TAG_BITS = Object.freeze({
  SHARP:         LAYOUT.TAG_SHARP,
  WOOD:          LAYOUT.TAG_WOOD,
  CLOTH:         LAYOUT.TAG_CLOTH,
  METAL:         LAYOUT.TAG_METAL,
  MEDICAL:       LAYOUT.TAG_MEDICAL,
  WEAPON_MELEE:  LAYOUT.TAG_WEAPON_MELEE,
  WEAPON_RANGED: LAYOUT.TAG_WEAPON_RANGED,
  AMMO:          LAYOUT.TAG_AMMO,
  CONTAINER:     LAYOUT.TAG_CONTAINER,
  CONSUMABLE:    LAYOUT.TAG_CONSUMABLE,
  CORDAGE:       LAYOUT.TAG_CORDAGE,
  TOOL:          LAYOUT.TAG_TOOL,
  HERB:          LAYOUT.TAG_HERB,
  FOOD:          LAYOUT.TAG_FOOD,
  WATER_VESSEL:  LAYOUT.TAG_WATER_VESSEL,
  WATER_DIRTY:   LAYOUT.TAG_WATER_DIRTY,
  WATER_CLEAN:   LAYOUT.TAG_WATER_CLEAN,
  PERISHABLE:    LAYOUT.TAG_PERISHABLE,
  LIGHT_SOURCE:  LAYOUT.TAG_LIGHT_SOURCE,
});

const RECIPE_FLAG_BITS = Object.freeze({
  NEEDS_FIRE:  LAYOUT.RFLAG_NEEDS_FIRE,
  PLACES_FIRE: LAYOUT.RFLAG_PLACES_FIRE,
});

function encodeRecipeFlags(flags) {
  if (!Array.isArray(flags)) return 0;
  let mask = 0;
  for (const f of flags) {
    const bit = RECIPE_FLAG_BITS[f];
    if (bit === undefined) throw new Error(`Unknown recipe flag: ${f}`);
    mask |= bit;
  }
  return mask;
}

export function encodeTagList(tags) {
  if (!Array.isArray(tags)) return 0;
  let mask = 0;
  for (const t of tags) {
    const bit = TAG_BITS[t];
    if (bit === undefined) throw new Error(`Unknown item tag: ${t}`);
    mask |= bit;
  }
  return mask;
}

export function encodeTag(tagName) {
  if (!tagName) return 0;
  const bit = TAG_BITS[tagName];
  if (bit === undefined) throw new Error(`Unknown recipe tag: ${tagName}`);
  return bit;
}

/**
 * Packs JSON item & recipe definitions directly into WASM STATIC_DATA_BASE binary tables.
 * Works identically in both browser and headless Node.js tests.
 */
export function packStaticDataToWasm(memoryBuffer, items, recipes) {
  const view = new DataView(memoryBuffer);

  // Clear static tables region
  new Uint8Array(
    memoryBuffer,
    LAYOUT.ITEM_DEF_BASE,
    LAYOUT.ITEM_DEF_MAX * LAYOUT.ITEM_DEF_STRIDE
  ).fill(0);
  new Uint8Array(
    memoryBuffer,
    LAYOUT.RECIPE_DEF_BASE,
    LAYOUT.RECIPE_DEF_MAX * LAYOUT.RECIPE_DEF_STRIDE
  ).fill(0);

  let itemCount = 0;
  for (const item of items) {
    if (item.id <= 0 || item.id >= LAYOUT.ITEM_DEF_MAX) {
      throw new Error(`Item id out of range: ${item.id}`);
    }
    const addr = LAYOUT.ITEM_DEF_BASE + item.id * LAYOUT.ITEM_DEF_STRIDE;
    view.setInt32(addr + LAYOUT.IDEF_OFF_ID,        item.id | 0, true);
    view.setInt32(addr + LAYOUT.IDEF_OFF_TAGS,      encodeTagList(item.tags), true);
    view.setInt32(addr + LAYOUT.IDEF_OFF_WEIGHT,    (item.weight || 0) | 0, true);
    view.setInt32(addr + LAYOUT.IDEF_OFF_DAMAGE,    (item.damage || 0) | 0, true);
    view.setInt32(addr + LAYOUT.IDEF_OFF_RANGE,     (item.range || 0) | 0, true);
    view.setInt32(addr + LAYOUT.IDEF_OFF_AP_COST,   (item.apCost || 0) | 0, true);
    view.setInt32(addr + LAYOUT.IDEF_OFF_HEAL,      (item.heal || 0) | 0, true);
    view.setInt32(addr + LAYOUT.IDEF_OFF_HUNGER,    (item.hunger || 0) | 0, true);
    view.setInt32(addr + LAYOUT.IDEF_OFF_THIRST,    (item.thirst || 0) | 0, true);
    view.setInt32(addr + LAYOUT.IDEF_OFF_MAX_DUR,   (item.maxDur || 0) | 0, true);
    view.setInt32(addr + LAYOUT.IDEF_OFF_CAP_BONUS, (item.capBonus || 0) | 0, true);
    view.setInt32(addr + LAYOUT.IDEF_OFF_MAX_STACK, (item.maxStack || 1) | 0, true);
    view.setInt32(addr + LAYOUT.IDEF_OFF_VIS_MODEL, (item.visModel || 0) | 0, true);
    itemCount++;
  }

  let recipeCount = 0;
  for (const rec of recipes) {
    if (rec.id <= 0 || rec.id >= LAYOUT.RECIPE_DEF_MAX) {
      throw new Error(`Recipe id out of range: ${rec.id}`);
    }
    const addr = LAYOUT.RECIPE_DEF_BASE + rec.id * LAYOUT.RECIPE_DEF_STRIDE;
    view.setInt32(addr + LAYOUT.RDEF_OFF_ID,         rec.id | 0, true);
    view.setInt32(addr + LAYOUT.RDEF_OFF_OUT_DEF_ID, rec.outputDefId | 0, true);
    view.setInt32(addr + LAYOUT.RDEF_OFF_AP_COST,    (rec.apCost || 100) | 0, true);
    view.setInt32(addr + LAYOUT.RDEF_OFF_REQ_TAG1,   encodeTag(rec.reqTag1), true);
    view.setInt32(addr + LAYOUT.RDEF_OFF_REQ_CNT1,   (rec.reqCount1 || 0) | 0, true);
    view.setInt32(addr + LAYOUT.RDEF_OFF_REQ_TAG2,   encodeTag(rec.reqTag2), true);
    view.setInt32(addr + LAYOUT.RDEF_OFF_REQ_CNT2,   (rec.reqCount2 || 0) | 0, true);
    view.setInt32(addr + LAYOUT.RDEF_OFF_TOOL_TAG,   encodeTag(rec.toolTag), true);
    view.setInt32(addr + LAYOUT.RDEF_OFF_FLAGS,      encodeRecipeFlags(rec.flags), true);
    recipeCount++;
  }

  view.setInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_ITEM_DEF_COUNT, itemCount, true);
  view.setInt32(LAYOUT.HEADER_BASE + LAYOUT.HDR_RECIPE_DEF_COUNT, recipeCount, true);
  return { itemCount, recipeCount };
}
