// Single source of truth for WASM linear memory layout, structs, and ABI enums.
// tools/build.mjs compiles this into both build/generated_layout.wat and src/web/generated_layout.js.

const PAGE_SIZE = 65536;

function alignUp(value, alignment) {
  return (value + alignment - 1) & ~(alignment - 1);
}

let cursor = 0;
function allocArena(sizeBytes, alignment = 16) {
  const base = alignUp(cursor, alignment);
  cursor = base + sizeBytes;
  return { base, size: sizeBytes, end: cursor };
}

// ---------------------------------------------------------------------------
// 1. World, Path, ECS, Items & Skills Geometry
// ---------------------------------------------------------------------------
const CHUNK_SIZE = 16;
const WORLD_CHUNKS_X = 4;
const WORLD_CHUNKS_Y = 4;
const WORLD_W = CHUNK_SIZE * WORLD_CHUNKS_X; // 64
const WORLD_H = CHUNK_SIZE * WORLD_CHUNKS_Y; // 64
const WORLD_TILES = WORLD_W * WORLD_H;       // 4096
const TILE_STRIDE = 8;

const PATH_MAX_STEPS = 256;
const PATH_STEP_STRIDE = 8;

const MAX_ENTITIES = 128;

// Static Data Tables (packed by JS from data/*.json at boot)
const ITEM_DEF_MAX = 64;
const ITEM_DEF_STRIDE = 52; // 13 x i32: id, tags, weight, dmg, range, ap, heal, hunger, thirst, max_dur, cap_bonus, max_stack, vis_model

const RECIPE_DEF_MAX = 64;
const RECIPE_DEF_STRIDE = 36; // 9 x i32 (+ flags: e.g. RFLAG_NEEDS_FIRE, RFLAG_PLACES_FIRE)

// Runtime Item Instances
const MAX_ITEMS = 512;
const ITEM_INST_STRIDE = 16;

// Skills (4 core usage-based skills)
const SKILL_COUNT = 4;

// ---------------------------------------------------------------------------
// 2. Arena Sizes & Capacities
// ---------------------------------------------------------------------------
const HEADER_SIZE = 4096;
const CMD_MAX = 64;
const CMD_STRIDE = 16;
const EVENT_MAX = 256;
const EVENT_STRIDE = 32;

const RENDER_MAX_INSTANCES = 16384;
const RENDER_INSTANCE_FLOATS = 8;
const RENDER_INSTANCE_STRIDE = RENDER_INSTANCE_FLOATS * 4;

const STATIC_DATA_SIZE  = 64 * 1024;
const WORLD_CHUNKS_SIZE = 256 * 1024;
const ECS_POOLS_SIZE    = 128 * 1024;
const ITEMS_POOL_SIZE   = 16 * 1024;
const SCRATCH_SIZE      = 96 * 1024;

const ARENA_HEADER       = allocArena(HEADER_SIZE, 4096);
const ARENA_CMD          = allocArena(CMD_MAX * CMD_STRIDE, 64);
const ARENA_EVENT        = allocArena(EVENT_MAX * EVENT_STRIDE, 64);
const ARENA_PREVIEW_PATH = allocArena(PATH_MAX_STEPS * PATH_STEP_STRIDE, 64);
const ARENA_ACTIVE_PATH  = allocArena(PATH_MAX_STEPS * PATH_STEP_STRIDE, 64);
const ARENA_RENDER       = allocArena(RENDER_MAX_INSTANCES * RENDER_INSTANCE_STRIDE, 64);
const ARENA_STATIC_DATA  = allocArena(STATIC_DATA_SIZE, 64);
const ARENA_WORLD_CHUNKS = allocArena(WORLD_CHUNKS_SIZE, 64);
const ARENA_ECS_POOLS    = allocArena(ECS_POOLS_SIZE, 64);
const ARENA_ITEMS_POOL   = allocArena(ITEMS_POOL_SIZE, 64);
const ARENA_SCRATCH      = allocArena(SCRATCH_SIZE, 64);

// Sub-allocations inside STATIC_DATA
const ITEM_DEF_BASE   = ARENA_STATIC_DATA.base;
const RECIPE_DEF_BASE = alignUp(ITEM_DEF_BASE + ITEM_DEF_MAX * ITEM_DEF_STRIDE, 64);

// Sub-allocations inside ECS_POOLS
let ecsCur = ARENA_ECS_POOLS.base;
function allocEcs(count, elemBytes) {
  const base = alignUp(ecsCur, Math.max(4, elemBytes));
  ecsCur = base + count * elemBytes;
  return base;
}

const ENT_FLAGS_BASE       = allocEcs(MAX_ENTITIES, 2);
const ENT_X_BASE           = allocEcs(MAX_ENTITIES, 2);
const ENT_Y_BASE           = allocEcs(MAX_ENTITIES, 2);
const ENT_HP_BASE          = allocEcs(MAX_ENTITIES, 2);
const ENT_MAX_HP_BASE      = allocEcs(MAX_ENTITIES, 2);
const ENT_SPEED_BASE       = allocEcs(MAX_ENTITIES, 2);
const ENT_ATK_DMG_BASE     = allocEcs(MAX_ENTITIES, 2);
const ENT_NEXT_TICK_BASE   = allocEcs(MAX_ENTITIES, 4);
const ENT_KIND_BASE        = allocEcs(MAX_ENTITIES, 1);
const ENT_FACTION_BASE     = allocEcs(MAX_ENTITIES, 1);
const ENT_AI_STATE_BASE    = allocEcs(MAX_ENTITIES, 1);
const ENT_SEEN_BASE        = allocEcs(MAX_ENTITIES, 1);
const ENT_LAST_PX_BASE     = allocEcs(MAX_ENTITIES, 2);
const ENT_LAST_PY_BASE     = allocEcs(MAX_ENTITIES, 2);
const ENT_RENDER_IDX_BASE  = allocEcs(MAX_ENTITIES, 2);
const ENT_WEAPON_DEF_BASE  = allocEcs(MAX_ENTITIES, 2);
const ENT_TARGET_ID_BASE   = allocEcs(MAX_ENTITIES, 2);
const ENT_KILLED_BY_BASE   = allocEcs(MAX_ENTITIES, 1);

// Sub-allocations inside SCRATCH for A* pathfinding
const ASTAR_G_BASE      = ARENA_SCRATCH.base;
const ASTAR_PARENT_BASE = ASTAR_G_BASE + WORLD_TILES * 4;
const ASTAR_STATE_BASE  = ASTAR_PARENT_BASE + WORLD_TILES * 2;
const ASTAR_HEAP_NODE   = alignUp(ASTAR_STATE_BASE + WORLD_TILES, 4);
const ASTAR_HEAP_F      = alignUp(ASTAR_HEAP_NODE + WORLD_TILES * 2, 4);
const ASTAR_REV_BUF     = alignUp(ASTAR_HEAP_F + WORLD_TILES * 4, 4);

const TOTAL_BYTES = alignUp(cursor, PAGE_SIZE);
const INITIAL_PAGES = TOTAL_BYTES / PAGE_SIZE;
const MAX_PAGES = 256;

// ---------------------------------------------------------------------------
// 3. Constants & Field Offsets
// ---------------------------------------------------------------------------
export const SCHEMA = {
  PAGE_SIZE,
  INITIAL_PAGES,
  MAX_PAGES,
  TOTAL_BYTES,

  ABI_MAGIC: 0x454E5452, // "ENTR"
  ABI_VERSION: 9,

  CHUNK_SIZE,
  WORLD_CHUNKS_X,
  WORLD_CHUNKS_Y,
  WORLD_W,
  WORLD_H,
  WORLD_TILES,
  TILE_STRIDE,
  MAX_ENTITIES,
  SKILL_COUNT,

  // Static Data & Items
  ITEM_DEF_BASE,
  ITEM_DEF_MAX,
  ITEM_DEF_STRIDE,
  RECIPE_DEF_BASE,
  RECIPE_DEF_MAX,
  RECIPE_DEF_STRIDE,
  ITEMS_BASE: ARENA_ITEMS_POOL.base,
  ITEMS_POOL_SIZE: ARENA_ITEMS_POOL.size,
  MAX_ITEMS,
  ITEM_INST_STRIDE,

  // Arena base addresses & sizes
  HEADER_BASE: ARENA_HEADER.base,
  HEADER_SIZE: ARENA_HEADER.size,

  CMD_BASE: ARENA_CMD.base,
  CMD_MAX,
  CMD_STRIDE,
  CMD_SIZE: ARENA_CMD.size,

  EVENT_BASE: ARENA_EVENT.base,
  EVENT_MAX,
  EVENT_STRIDE,
  EVENT_SIZE: ARENA_EVENT.size,

  PREVIEW_PATH_BASE: ARENA_PREVIEW_PATH.base,
  PREVIEW_PATH_SIZE: ARENA_PREVIEW_PATH.size,

  ACTIVE_PATH_BASE: ARENA_ACTIVE_PATH.base,
  ACTIVE_PATH_SIZE: ARENA_ACTIVE_PATH.size,

  PATH_MAX_STEPS,
  PATH_STEP_STRIDE,

  RENDER_BASE: ARENA_RENDER.base,
  RENDER_MAX_INSTANCES,
  RENDER_INSTANCE_FLOATS,
  RENDER_INSTANCE_STRIDE,
  RENDER_SIZE: ARENA_RENDER.size,

  STATIC_DATA_BASE: ARENA_STATIC_DATA.base,
  STATIC_DATA_SIZE: ARENA_STATIC_DATA.size,

  WORLD_CHUNKS_BASE: ARENA_WORLD_CHUNKS.base,
  WORLD_CHUNKS_SIZE: ARENA_WORLD_CHUNKS.size,

  ECS_POOLS_BASE: ARENA_ECS_POOLS.base,
  ECS_POOLS_SIZE: ARENA_ECS_POOLS.size,

  SCRATCH_BASE: ARENA_SCRATCH.base,
  SCRATCH_SIZE: ARENA_SCRATCH.size,

  // ECS SoA array bases
  ENT_FLAGS_BASE,
  ENT_X_BASE,
  ENT_Y_BASE,
  ENT_HP_BASE,
  ENT_MAX_HP_BASE,
  ENT_SPEED_BASE,
  ENT_ATK_DMG_BASE,
  ENT_NEXT_TICK_BASE,
  ENT_KIND_BASE,
  ENT_FACTION_BASE,
  ENT_AI_STATE_BASE,
  ENT_SEEN_BASE,
  ENT_LAST_PX_BASE,
  ENT_LAST_PY_BASE,
  ENT_RENDER_IDX_BASE,
  ENT_WEAPON_DEF_BASE,
  ENT_TARGET_ID_BASE,
  ENT_KILLED_BY_BASE,

  // A* scratchpad sub-offsets
  ASTAR_G_BASE,
  ASTAR_PARENT_BASE,
  ASTAR_STATE_BASE,
  ASTAR_HEAP_NODE,
  ASTAR_HEAP_F,
  ASTAR_REV_BUF,

  // Page 0 Header field byte offsets (all i32 / u32, 4-byte aligned)
  HDR_MAGIC:              0,
  HDR_VERSION:            4,
  HDR_WORLD_TICK:         8,
  HDR_RNG_STATE:          12,
  HDR_PLAYER_ID:          16,
  HDR_TURN_STATE:         20,
  HDR_DIRTY_FLAGS:        24,
  HDR_CMD_COUNT:          28,
  HDR_EVENT_COUNT:        32,
  HDR_RENDER_COUNT:       36,
  HDR_STEP_COUNT:         40,
  HDR_PLAYER_X:           44,
  HDR_PLAYER_Y:           48,
  HDR_HOVER_X:            52,
  HDR_HOVER_Y:            56,
  HDR_TURN_NUMBER:        60,
  HDR_PLAYER_AP:          64,
  HDR_PLAYER_MAX_AP:      68,
  HDR_PLAYER_SPEED:       72,
  HDR_PREVIEW_LEN:        76,
  HDR_PREVIEW_COST:       80,
  HDR_PREVIEW_REACHABLE:  84,
  HDR_ACTIVE_PATH_LEN:    88,
  HDR_ACTIVE_PATH_IDX:    92,
  HDR_PLAYER_RENDER_IDX:  96,
  HDR_PLAYER_HP:          100,
  HDR_PLAYER_MAX_HP:      104,
  HDR_ENTITY_COUNT:       108,
  HDR_KILLS:              112,
  HDR_HOVER_ENTITY:       116,
  HDR_HOVER_LOS:          120,
  HDR_HOVER_HIT_CHANCE:   124,
  HDR_ITEM_DEF_COUNT:     128,
  HDR_RECIPE_DEF_COUNT:   132,
  HDR_ITEM_COUNT:         136,
  HDR_EQ_MELEE_ITEM:      140,
  HDR_EQ_RANGED_ITEM:     144,
  HDR_EQ_BACKPACK_ITEM:   148,
  HDR_CARRY_WEIGHT:       152,
  HDR_CARRY_CAPACITY:     156,
  HDR_ACTOR_RENDER_START: 160,
  HDR_ACTOR_RENDER_COUNT: 164,
  HDR_HOVER_TERRAIN:      168,
  HDR_HOVER_MOVE_COST:    172,
  HDR_HOVER_WALL:         176,

  // Phase 4/5: Survival Vitals, Skills, Perks & Open-World Sectors
  HDR_WORLD_SEED:         180,
  HDR_SECTOR_X:           184,
  HDR_SECTOR_Y:           188,
  HDR_PLAYER_HUNGER:      192, // 0..1000 (1000 = 100% full)
  HDR_PLAYER_THIRST:      196, // 0..1000 (1000 = 100% hydrated)
  HDR_PLAYER_BLEED:       200, // remaining bleed ticks (0 = healthy)
  HDR_BLEED_ACCUM:        204, // tick accumulator for bleed/hunger/thirst pulses
  HDR_SKILL_POINTS:       208,
  HDR_PERK_MASK:          212, // bitmask of unlocked perks (0..7)
  HDR_SKILL_LVL_BASE:     216, // 4 x i32: [Athletics, Melee, Marksmanship, Survival] (bytes 216..231)
  HDR_SKILL_XP_BASE:      232, // 4 x i32: current XP per skill (bytes 232..247)
  HDR_NEAR_CAMPFIRE:      248, // 1 if player is within 2 tiles of a lit campfire
  HDR_NEAR_WATER:         252, // 1 if player is adjacent to a water tile
  HDR_HOVER_ELEV:         256, // elevation (0..3) of hovered tile
  HDR_PACK_WEIGHT:        260, // weight of items inside equipped backpack
  HDR_PACK_CAPACITY:      264, // max weight capacity of equipped backpack (0 if none)
  HDR_TIME_OF_DAY:        268, // 0..3999 tick within current day/night cycle
  HDR_DAY_NUMBER:         272, // 1-indexed survival day counter
  HDR_LIGHT_LEVEL:        276, // 0..100 ambient daylight percentage
  HDR_TORCH_LIT:          280, // 1 if player holds an equipped lit Torch
  HDR_HOVER_CORPSE:       284, // entity_id of visible/explored corpse on hovered tile, or -1
  HDR_SURV_ACCUM:         288, // relaxed 450-tick accumulator for Food/Water/Well-Fed pulses
  HDR_TIME_REM:           292, // exact mod-3 remainder for unified slow perishable/torch clock

  // ItemDef field byte offsets (stride 52 = 13 x i32)
  IDEF_OFF_ID:        0,
  IDEF_OFF_TAGS:      4,
  IDEF_OFF_WEIGHT:    8,
  IDEF_OFF_DAMAGE:    12,
  IDEF_OFF_RANGE:     16,
  IDEF_OFF_AP_COST:   20,
  IDEF_OFF_HEAL:      24,
  IDEF_OFF_HUNGER:    28,
  IDEF_OFF_THIRST:    32,
  IDEF_OFF_MAX_DUR:   36, // >0: weapon durability hits OR perishable food ticks! 0 = indestructible/non-perishable
  IDEF_OFF_CAP_BONUS: 40,
  IDEF_OFF_MAX_STACK: 44,
  IDEF_OFF_VIS_MODEL: 48,

  // RecipeDef field byte offsets (stride 36 = 9 x i32)
  RDEF_OFF_ID:         0,
  RDEF_OFF_OUT_DEF_ID: 4,
  RDEF_OFF_AP_COST:    8,
  RDEF_OFF_REQ_TAG1:   12,
  RDEF_OFF_REQ_CNT1:   16,
  RDEF_OFF_REQ_TAG2:   20,
  RDEF_OFF_REQ_CNT2:   24,
  RDEF_OFF_TOOL_TAG:   28,
  RDEF_OFF_FLAGS:      32,

  // Recipe flags
  RFLAG_NEEDS_FIRE:  1 << 0, // Must stand within 2 tiles of a lit Campfire
  RFLAG_PLACES_FIRE: 1 << 1, // Places a lit Campfire prop onto an adjacent walkable tile!

  // Item Instance field byte offsets (stride 16)
  ITEM_OFF_DEF_ID:   0,
  ITEM_OFF_LOC:      2,
  ITEM_OFF_FLAGS:    3,
  ITEM_OFF_X:        4,
  ITEM_OFF_Y:        6,
  ITEM_OFF_DUR:      8,
  ITEM_OFF_MAX_DUR:  10,
  ITEM_OFF_QTY:      12,
  ITEM_OFF_OWNER:    14,

  // Item locations
  ILOC_FREE:             0,
  ILOC_GROUND:           1,
  ILOC_INVENTORY:        2,
  ILOC_EQUIP_MELEE:      3,
  ILOC_EQUIP_RANGED:     4,
  ILOC_EQUIP_BACKPACK:   5,
  ILOC_IN_CONTAINER:     6,
  ILOC_CORPSE:           7,

  // Item Tag Bitmasks (u32)
  TAG_SHARP:         1 << 0,
  TAG_WOOD:          1 << 1,
  TAG_CLOTH:         1 << 2,
  TAG_METAL:         1 << 3,
  TAG_MEDICAL:       1 << 4,
  TAG_WEAPON_MELEE:  1 << 5,
  TAG_WEAPON_RANGED: 1 << 6,
  TAG_AMMO:          1 << 7,
  TAG_CONTAINER:     1 << 8,
  TAG_CONSUMABLE:    1 << 9,
  TAG_CORDAGE:       1 << 10,
  TAG_TOOL:          1 << 11,
  TAG_HERB:          1 << 12,
  TAG_FOOD:          1 << 13,
  TAG_WATER_VESSEL:  1 << 14, // Empty container that can collect pond water (Waterskin / Scrap Canteen)
  TAG_WATER_DIRTY:   1 << 15, // Unpurified pond water (purify at Campfire!)
  TAG_WATER_CLEAN:   1 << 16, // Purified safe drinking water
  TAG_PERISHABLE:    1 << 17, // Food whose dur ticks down with world_tick until spoiled!
  TAG_LIGHT_SOURCE:  1 << 18, // Casts warm light & restores night vision when equipped!

  // Skill IDs
  SKILL_ATHLETICS: 0,
  SKILL_MELEE:     1,
  SKILL_RANGED:    2,
  SKILL_SURVIVAL:  3,

  // Perk Bitmasks
  PERK_MUD_RUNNER:   1 << 0,
  PERK_PACK_MULE:    1 << 1,
  PERK_HEAVY_STRIKE: 1 << 2,
  PERK_IRON_SKIN:    1 << 3,
  PERK_STEADY_AIM:   1 << 4,
  PERK_DEADEYE:      1 << 5,
  PERK_LUMBERJACK:   1 << 6,
  PERK_FIELD_MEDIC:  1 << 7,

  // Tile record field byte offsets (stride 8)
  TILE_OFF_TERRAIN:   0,
  TILE_OFF_WALL:      1,
  TILE_OFF_FLAGS:     2,
  TILE_OFF_VIS:       3,
  TILE_OFF_OCCUPANT:  4,
  TILE_OFF_MOVE_COST: 6,

  // Path step record field byte offsets (stride 8)
  PSTEP_OFF_X:         0,
  PSTEP_OFF_Y:         2,
  PSTEP_OFF_STEP_COST: 4,
  PSTEP_OFF_CUM_COST:  6,

  // Command record field byte offsets (stride 16)
  CMD_OFF_TYPE: 0,
  CMD_OFF_ARG0: 4,
  CMD_OFF_ARG1: 8,
  CMD_OFF_ARG2: 12,

  // Event record field byte offsets (stride 32)
  EVT_OFF_TYPE:     0,
  EVT_OFF_ACTOR_ID: 4,
  EVT_OFF_X0:       8,
  EVT_OFF_Y0:       12,
  EVT_OFF_X1:       16,
  EVT_OFF_Y1:       20,
  EVT_OFF_VALUE:    24,
  EVT_OFF_FLAGS:    28,

  // Render instance field byte offsets (stride 32 = 8 x f32)
  RND_OFF_WORLD_X:   0,
  RND_OFF_WORLD_Y:   4,
  RND_OFF_LAYER_Z:   8,
  RND_OFF_SPRITE_ID: 12,
  RND_OFF_R:         16,
  RND_OFF_G:         20,
  RND_OFF_B:         24,
  RND_OFF_VIS:       28,

  // Terrain IDs
  TERRAIN_GRASS:       0,
  TERRAIN_DIRT_ROAD:   1,
  TERRAIN_MUD:         2,
  TERRAIN_STONE_FLOOR: 3,
  TERRAIN_WATER:       4,

  // Wall / Prop IDs
  WALL_NONE:        0,
  WALL_STONE:       1,
  WALL_RUIN_PILLAR: 2,
  WALL_TREE:        3,
  WALL_CAMPFIRE:    4,

  // Tile flags bitmask (bits 4..5 encode elevation 0..3: 0=Valley, 1=Plains, 2=Hill, 3=Ridge)
  TFLAG_IMPASSABLE: 1 << 0,
  TFLAG_BLOCKS_LOS: 1 << 1,
  TFLAG_ELEV_SHIFT: 4,
  TFLAG_ELEV_MASK:  3 << 4,

  // Visibility states
  VIS_UNSEEN:   0,
  VIS_EXPLORED: 1,
  VIS_VISIBLE:  2,

  // Entity flags
  EFLAG_ALIVE:   1 << 0,
  EFLAG_PLAYER:  1 << 1,
  EFLAG_HOSTILE: 1 << 2,
  EFLAG_CORPSE:  1 << 3,

  // Entity kinds
  KIND_PLAYER:    0,
  KIND_SCAVENGER: 1,
  KIND_SCOUT:     2,
  KIND_BRUTE:     3,
  KIND_WOLF:      4,
  KIND_BOAR:      5,
  KIND_BEAR:      6,
  KIND_DEER:      7,
  KIND_HARE:      8,
  KIND_BISON:     9,

  // Factions
  FACTION_PLAYER:   0,
  FACTION_HOSTILE:  1, // Armed Raiders
  FACTION_PREDATOR: 2, // Hostile wild animals (Wolves, Boars, Bears)
  FACTION_WILDLIFE: 3, // Non-hostile animals (Deer, Hares, Bison)

  // AI instinct states
  AI_IDLE:   0,
  AI_PATROL: 1,
  AI_CHASE:  2,
  AI_FLEE:   3,
  AI_GRAZE:  4,

  // Vision, Hearing, Day/Night & Movement Costs
  PLAYER_VISION_RADIUS: 11,
  PLAYER_NIGHT_VISION:  6,
  PLAYER_HEAR_RADIUS:   6,
  DAY_CYCLE_TICKS:      36000, // 36,000 ticks = 72 turns per full relaxed 24-hour Day/Night (~50t Day + ~22t Dusk/Night)
  DAY_START_OFFSET:     4500,  // Start at bright Morning (~8 AM)!
  ENEMY_VISION_RADIUS:  9,
  RANGED_MAX_RANGE:     9,
  BASE_CARRY_CAPACITY:  80,
  COST_ROAD:            75,
  COST_STONE:           90,
  COST_GRASS:           105,
  COST_MUD:             180,
  COST_MIN_HEUR:        75,
  COST_MELEE_AP:        120,
  COST_RANGED_AP:       150,
  COST_PICKUP_AP:       40,
  COST_EQUIP_AP:        40,
  COST_DROP_AP:         20,
  COST_CHOP_AP:         110,
  DEFAULT_MAX_AP:       500,
  DEFAULT_SPEED:        100,
  PLAYER_DEFAULT_HP:    100,
  VITAL_MAX:            1000,

  // Turn states
  TURN_WAITING_FOR_PLAYER: 0,
  TURN_RUNNING:            1,
  TURN_GAME_OVER:          2,

  // Dirty bitmask flags
  DIRTY_HEADER:    1 << 0,
  DIRTY_RENDER:    1 << 1,
  DIRTY_VITALS:    1 << 2,
  DIRTY_INVENTORY: 1 << 3,
  DIRTY_LOG:       1 << 4,
  DIRTY_SKILLS:    1 << 5,
  DIRTY_INSPECT:   1 << 6,
  DIRTY_PATH:      1 << 7,
  DIRTY_ALL:       0xFF,

  // Command types (JS -> WASM)
  CMD_NONE:         0,
  CMD_PING:         1,
  CMD_CLICK_TILE:   2,
  CMD_WAIT:         3,
  CMD_STEP_PATH:    4,
  CMD_END_TURN:     5,
  CMD_CANCEL_PATH:  6,
  CMD_SHOOT_TILE:   7,
  CMD_MELEE_TILE:   8,
  CMD_PICKUP_ITEM:  9,
  CMD_DROP_ITEM:    10,
  CMD_EQUIP_ITEM:   11,
  CMD_USE_ITEM:     12,
  CMD_STASH_ITEM:   13,
  CMD_CRAFT_RECIPE: 14,
  CMD_PICKUP_ALL:    15,
  CMD_UNLOCK_PERK:   16, // arg0 = perk_id (0..7)
  CMD_COLLECT_WATER: 17, // arg0 = tx, arg1 = ty (or -1 to auto-find adjacent water)
  CMD_REPAIR_ITEM:   18, // arg0 = item_id

  // Event types (WASM -> JS)
  EVT_NONE:              0,
  EVT_PONG:              1,
  EVT_ENTITY_MOVED:      2,
  EVT_WAITED:            3,
  EVT_TURN_ENDED:        4,
  EVT_AP_EXHAUSTED:      5,
  EVT_PATH_BLOCKED:      6,
  EVT_DANGER_SPOTTED:    7,
  EVT_MELEE_ATTACK:      8,
  EVT_RANGED_SHOT:       9,
  EVT_ENTITY_DIED:       10,
  EVT_ITEM_PICKED:       11,
  EVT_ITEM_EQUIPPED:     12,
  EVT_HEAL:              13, // value=hp_gained, flags=(hunger_add<<16)|(thirst_add<<8)|(bleed_cured?1:0)
  EVT_CRAFTED:           14,
  EVT_OVERBURDENED:      15,
  EVT_CRAFT_FAILED:      16,
  EVT_TREE_CHOPPED:      17,
  EVT_LEVEL_UP:          18, // value=skill_id, flags=new_level
  EVT_PERK_UNLOCKED:     19, // value=perk_id
  EVT_BLEED_TICK:        20, // value=dmg, flags=cause (0=starve, 1=bleed, 2=dehydrate)
  EVT_SECTOR_CHANGED:    21, // x0=new_sector_x, y0=new_sector_y, x1=new_px, y1=new_py
  EVT_WATER_COLLECTED:   22, // x0=wx, y0=wy, value=dirty_def_id
  EVT_CAMPFIRE_LIT:      23, // x0=fx, y0=fy
  EVT_ITEM_BROKEN:       24, // value=def_id
  EVT_ITEM_SPOILED:      25, // value=def_id
  EVT_ITEM_REPAIRED:     26, // value=def_id, flags=new_dur
  EVT_ENTITY_SOUND:      27, // x0=ex, y0=ey, x1=dist, y1=terrain, value=kind, flags=los_clear(0/1)

  // Sprite IDs
  SPRITE_TILE_DIAMOND:     0,
  SPRITE_ACTOR_MARKER:     1,
  SPRITE_CURSOR_RING:      2,
  SPRITE_WALL_BLOCK:       3,
  SPRITE_TREE:             4,
  SPRITE_PATH_PIP:         5,
  SPRITE_ENEMY_MARKER:     6,
  SPRITE_LOOT_DROP:        7,
  SPRITE_SOUND_PING:       8,
  SPRITE_CORPSE:           9,
  SPRITE_ANIMAL_PREDATOR:  10,
  SPRITE_ANIMAL_WILDLIFE:  11,
  SPRITE_CAMPFIRE:         12,
};

export const ARENAS = [
  { name: "HEADER",       ...ARENA_HEADER },
  { name: "CMD",          ...ARENA_CMD },
  { name: "EVENT",        ...ARENA_EVENT },
  { name: "PREVIEW_PATH", ...ARENA_PREVIEW_PATH },
  { name: "ACTIVE_PATH",  ...ARENA_ACTIVE_PATH },
  { name: "RENDER",       ...ARENA_RENDER },
  { name: "STATIC_DATA",  ...ARENA_STATIC_DATA },
  { name: "WORLD_CHUNKS", ...ARENA_WORLD_CHUNKS },
  { name: "ECS_POOLS",    ...ARENA_ECS_POOLS },
  { name: "ITEMS_POOL",   ...ARENA_ITEMS_POOL },
  { name: "SCRATCH",      ...ARENA_SCRATCH },
];
