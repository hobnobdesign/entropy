// Single source of truth for WASM linear memory layout, structs, and ABI enums.
// tools/build.mjs compiles this into both build/generated_layout.wat and src/web/generated_layout.js.

const PAGE_SIZE = 65536; // 64 KiB standard WebAssembly page

function alignUp(value, alignment) {
  return (value + alignment - 1) & ~(alignment - 1);
}

// Allocate non-overlapping arenas sequentially from byte 0.
let cursor = 0;
function allocArena(sizeBytes, alignment = 16) {
  const base = alignUp(cursor, alignment);
  cursor = base + sizeBytes;
  return { base, size: sizeBytes, end: cursor };
}

// ---------------------------------------------------------------------------
// 1. World, Path & ECS Geometry
// ---------------------------------------------------------------------------
const CHUNK_SIZE = 16;          // 16 x 16 tiles per chunk
const WORLD_CHUNKS_X = 4;       // 4 x 4 active chunks
const WORLD_CHUNKS_Y = 4;
const WORLD_W = CHUNK_SIZE * WORLD_CHUNKS_X; // 64
const WORLD_H = CHUNK_SIZE * WORLD_CHUNKS_Y; // 64
const WORLD_TILES = WORLD_W * WORLD_H;       // 4096
const TILE_STRIDE = 8;          // 8 bytes per tile

const PATH_MAX_STEPS = 256;
const PATH_STEP_STRIDE = 8;     // 4 x i16: x, y, step_cost, cum_cost

const MAX_ENTITIES = 128;       // Slot 0 unused (null); slot 1 = player; 2..127 = NPCs

// ---------------------------------------------------------------------------
// 2. Arena Sizes & Capacities
// ---------------------------------------------------------------------------
const HEADER_SIZE = 4096; // Page 0 control block (4 KiB)

const CMD_MAX = 64;
const CMD_STRIDE = 16; // 4 x i32: type, arg0, arg1, arg2

const EVENT_MAX = 256;
const EVENT_STRIDE = 32; // 8 x i32: type, actor_id, x0, y0, x1, y1, value, flags

const RENDER_MAX_INSTANCES = 16384;
const RENDER_INSTANCE_FLOATS = 8;
const RENDER_INSTANCE_STRIDE = RENDER_INSTANCE_FLOATS * 4; // 32 bytes (8 x f32)

const STATIC_DATA_SIZE = 64 * 1024;   // 64 KiB: JSON->binary game definitions
const WORLD_CHUNKS_SIZE = 256 * 1024; // 256 KiB: active chunk pool
const ECS_POOLS_SIZE = 128 * 1024;    // 128 KiB: SoA entity/item/skill pools
const SCRATCH_SIZE = 96 * 1024;       // 96 KiB: A* open/closed heaps & scratchpad

const ARENA_HEADER       = allocArena(HEADER_SIZE, 4096);
const ARENA_CMD          = allocArena(CMD_MAX * CMD_STRIDE, 64);
const ARENA_EVENT        = allocArena(EVENT_MAX * EVENT_STRIDE, 64);
const ARENA_PREVIEW_PATH = allocArena(PATH_MAX_STEPS * PATH_STEP_STRIDE, 64);
const ARENA_ACTIVE_PATH  = allocArena(PATH_MAX_STEPS * PATH_STEP_STRIDE, 64);
const ARENA_RENDER       = allocArena(RENDER_MAX_INSTANCES * RENDER_INSTANCE_STRIDE, 64);
const ARENA_STATIC_DATA  = allocArena(STATIC_DATA_SIZE, 64);
const ARENA_WORLD_CHUNKS = allocArena(WORLD_CHUNKS_SIZE, 64);
const ARENA_ECS_POOLS    = allocArena(ECS_POOLS_SIZE, 64);
const ARENA_SCRATCH      = allocArena(SCRATCH_SIZE, 64);

// Sub-allocations inside ECS_POOLS (Struct-of-Arrays indexed by entity_id 0..MAX_ENTITIES-1)
let ecsCur = ARENA_ECS_POOLS.base;
function allocEcs(count, elemBytes) {
  const base = alignUp(ecsCur, Math.max(4, elemBytes));
  ecsCur = base + count * elemBytes;
  return base;
}

const ENT_FLAGS_BASE       = allocEcs(MAX_ENTITIES, 2); // u16 bitmask
const ENT_X_BASE           = allocEcs(MAX_ENTITIES, 2); // i16
const ENT_Y_BASE           = allocEcs(MAX_ENTITIES, 2); // i16
const ENT_HP_BASE          = allocEcs(MAX_ENTITIES, 2); // i16
const ENT_MAX_HP_BASE      = allocEcs(MAX_ENTITIES, 2); // i16
const ENT_SPEED_BASE       = allocEcs(MAX_ENTITIES, 2); // i16
const ENT_ATK_DMG_BASE     = allocEcs(MAX_ENTITIES, 2); // i16
const ENT_NEXT_TICK_BASE   = allocEcs(MAX_ENTITIES, 4); // i32 timeline clock
const ENT_KIND_BASE        = allocEcs(MAX_ENTITIES, 1); // u8
const ENT_FACTION_BASE     = allocEcs(MAX_ENTITIES, 1); // u8
const ENT_AI_STATE_BASE    = allocEcs(MAX_ENTITIES, 1); // u8
const ENT_SEEN_BASE        = allocEcs(MAX_ENTITIES, 1); // u8 (1 = currently visible to player)
const ENT_LAST_PX_BASE     = allocEcs(MAX_ENTITIES, 2); // i16 last known player x
const ENT_LAST_PY_BASE     = allocEcs(MAX_ENTITIES, 2); // i16 last known player y
const ENT_RENDER_IDX_BASE  = allocEcs(MAX_ENTITIES, 2); // i16 GPU instance index (-1 if hidden)

// Sub-allocations inside SCRATCH for A* pathfinding (4096 tiles = 64x64)
const ASTAR_G_BASE      = ARENA_SCRATCH.base;                            // 4096 * 4 = 16384 B (i32)
const ASTAR_PARENT_BASE = ASTAR_G_BASE + WORLD_TILES * 4;                // 4096 * 2 =  8192 B (i16)
const ASTAR_STATE_BASE  = ASTAR_PARENT_BASE + WORLD_TILES * 2;           // 4096 * 1 =  4096 B (u8)
const ASTAR_HEAP_NODE   = alignUp(ASTAR_STATE_BASE + WORLD_TILES, 4);    // 4096 * 2 =  8192 B (i16)
const ASTAR_HEAP_F      = alignUp(ASTAR_HEAP_NODE + WORLD_TILES * 2, 4); // 4096 * 4 = 16384 B (i32)
const ASTAR_REV_BUF     = alignUp(ASTAR_HEAP_F + WORLD_TILES * 4, 4);    // 256  * 2 =   512 B (i16)

const TOTAL_BYTES = alignUp(cursor, PAGE_SIZE);
const INITIAL_PAGES = TOTAL_BYTES / PAGE_SIZE;
const MAX_PAGES = 256; // 16 MiB ceiling

// ---------------------------------------------------------------------------
// 3. Constants & Field Offsets
// ---------------------------------------------------------------------------
export const SCHEMA = {
  // Memory geometry
  PAGE_SIZE,
  INITIAL_PAGES,
  MAX_PAGES,
  TOTAL_BYTES,

  // Magic & ABI version
  ABI_MAGIC: 0x454E5452, // "ENTR"
  ABI_VERSION: 3,

  // World & entity geometry
  CHUNK_SIZE,
  WORLD_CHUNKS_X,
  WORLD_CHUNKS_Y,
  WORLD_W,
  WORLD_H,
  WORLD_TILES,
  TILE_STRIDE,
  MAX_ENTITIES,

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
  HDR_HOVER_ENTITY:       116, // entity_id at hovered tile (if visible), else -1
  HDR_HOVER_LOS:          120, // 1 if clear LOS from player to hover tile
  HDR_HOVER_HIT_CHANCE:   124, // 0..100 estimated hit chance for ranged/melee on hovered tile

  // Tile record field byte offsets (stride 8)
  TILE_OFF_TERRAIN:   0, // u8
  TILE_OFF_WALL:      1, // u8
  TILE_OFF_FLAGS:     2, // u8
  TILE_OFF_VIS:       3, // u8
  TILE_OFF_OCCUPANT:  4, // i16 (-1 = empty)
  TILE_OFF_MOVE_COST: 6, // u16

  // Path step record field byte offsets (stride 8 = 4 x i16)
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

  // Tile flags bitmask
  TFLAG_IMPASSABLE: 1 << 0,
  TFLAG_BLOCKS_LOS: 1 << 1,

  // Visibility states
  VIS_UNSEEN:   0,
  VIS_EXPLORED: 1,
  VIS_VISIBLE:  2,

  // Entity flags
  EFLAG_ALIVE:   1 << 0,
  EFLAG_PLAYER:  1 << 1,
  EFLAG_HOSTILE: 1 << 2,

  // Entity kinds
  KIND_PLAYER:    0,
  KIND_SCAVENGER: 1,
  KIND_SCOUT:     2,
  KIND_BRUTE:     3,

  // Factions
  FACTION_PLAYER:  0,
  FACTION_HOSTILE: 1,

  // AI states
  AI_IDLE:   0,
  AI_PATROL: 1,
  AI_CHASE:  2,

  // Vision & Combat rules
  PLAYER_VISION_RADIUS: 11,
  ENEMY_VISION_RADIUS:  9,
  RANGED_MAX_RANGE:     9,
  COST_ROAD:            80,
  COST_GRASS:           100,
  COST_STONE:           95,
  COST_MUD:             160,
  COST_MIN_HEUR:        80,
  COST_MELEE_AP:        120,
  COST_RANGED_AP:       150,
  DEFAULT_MAX_AP:       500,
  DEFAULT_SPEED:        100,
  PLAYER_DEFAULT_HP:    100,

  // Turn states
  TURN_WAITING_FOR_PLAYER: 0,
  TURN_RUNNING:            1,
  TURN_GAME_OVER:          2,

  // Dirty bitmask flags (WASM -> JS UI/render sync)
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
  CMD_NONE:        0,
  CMD_PING:        1,
  CMD_CLICK_TILE:  2,
  CMD_WAIT:        3,
  CMD_STEP_PATH:   4,
  CMD_END_TURN:    5,
  CMD_CANCEL_PATH: 6,
  CMD_SHOOT_TILE:  7,
  CMD_MELEE_TILE:  8,

  // Event types (WASM -> JS)
  EVT_NONE:              0,
  EVT_PONG:              1,
  EVT_ENTITY_MOVED:      2,
  EVT_WAITED:            3,
  EVT_TURN_ENDED:        4,
  EVT_AP_EXHAUSTED:      5,
  EVT_PATH_BLOCKED:      6,
  EVT_DANGER_SPOTTED:    7,
  EVT_MELEE_ATTACK:      8, // actor_id=attacker, x0/y0=from, x1/y1=to, value=damage (0=miss), flags=target_id
  EVT_RANGED_SHOT:       9, // actor_id=attacker, x0/y0=from, x1/y1=to, value=damage (0=miss), flags=target_id
  EVT_ENTITY_DIED:       10, // actor_id=dead_id, x0/y0=pos, value=kind

  // Sprite IDs
  SPRITE_TILE_DIAMOND: 0,
  SPRITE_ACTOR_MARKER: 1,
  SPRITE_CURSOR_RING:  2,
  SPRITE_WALL_BLOCK:   3,
  SPRITE_TREE:         4,
  SPRITE_PATH_PIP:     5,
  SPRITE_ENEMY_MARKER: 6,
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
  { name: "SCRATCH",      ...ARENA_SCRATCH },
];
