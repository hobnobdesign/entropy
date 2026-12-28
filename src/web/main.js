import { LAYOUT } from "./generated_layout.js";
import { WasmBridge } from "./wasm_bridge.js";
import { IsoRenderer } from "./renderer.js";
import { DrawerUI } from "./ui.js";
import { SoundEngine } from "./audio.js";
import { saveToIndexedDB, loadFromIndexedDB } from "./save_manager.js";

const dom = {
  canvas:             document.getElementById("gl-canvas"),
  hitVignette:        document.getElementById("hit-vignette"),
  fxLayer:            document.getElementById("fx-layer"),
  sectorBadge:        document.getElementById("stat-sector"),
  timeBadge:          document.getElementById("stat-time"),
  vitalHp:            document.getElementById("vital-hp"),
  vitalFood:          document.getElementById("vital-food"),
  vitalWater:         document.getElementById("vital-water"),
  hpText:             document.getElementById("stat-hp"),
  hpFill:             document.getElementById("hp-bar-fill"),
  hungerText:         document.getElementById("stat-hunger"),
  hungerFill:         document.getElementById("hunger-bar-fill"),
  thirstText:         document.getElementById("stat-thirst"),
  thirstFill:         document.getElementById("thirst-bar-fill"),
  turn:               document.getElementById("stat-turn"),
  apText:             document.getElementById("stat-ap"),
  apFill:             document.getElementById("ap-bar-fill"),
  apPreview:          document.getElementById("ap-bar-preview"),
  carryText:          document.getElementById("stat-carry"),
  packWrap:           document.getElementById("stat-pack-wrap"),
  packText:           document.getElementById("stat-pack"),
  kills:              document.getElementById("stat-kills"),
  btnMute:            document.getElementById("btn-mute"),
  statusBar:          document.getElementById("status-bar"),
  hoverInspectorBody: document.getElementById("hover-inspector-body"),
  actionMenu:         document.getElementById("item-action-menu"),
  contextBackdrop:    document.getElementById("context-modal-backdrop"),
  contextTitle:       document.getElementById("context-modal-title"),
  contextBody:        document.getElementById("context-modal-body"),
  btnContextClose:    document.getElementById("btn-context-close"),
  gameoverBanner:     document.getElementById("gameover-banner"),
  gameoverSummary:    document.getElementById("gameover-summary"),
  logList:            document.getElementById("log-list"),
  invPanel:           document.getElementById("inventory-panel"),
  invBody:            document.getElementById("inventory-body"),
  btnInvClose:        document.getElementById("btn-inv-close"),
  craftPanel:         document.getElementById("crafting-panel"),
  craftBody:          document.getElementById("crafting-body"),
  btnCraftClose:      document.getElementById("btn-craft-close"),
  skillsPanel:        document.getElementById("skills-panel"),
  skillsTitle:        document.getElementById("skills-title"),
  skillsBody:         document.getElementById("skills-body"),
  btnSkillsClose:     document.getElementById("btn-skills-close"),
  proximityPanel:     document.getElementById("proximity-panel"),
  proximityTitle:     document.getElementById("proximity-title"),
  proximityBody:      document.getElementById("proximity-body"),
  btnTakeAll:         document.getElementById("btn-take-all"),
  btnWater:           document.getElementById("btn-water"),
  btnPickup:          document.getElementById("btn-pickup"),
  btnInv:             document.getElementById("btn-inv"),
  btnCraft:           document.getElementById("btn-craft"),
  btnSkills:          document.getElementById("btn-skills"),
  btnShoot:           document.getElementById("btn-shoot"),
  btnEndTurn:         document.getElementById("btn-end-turn"),
  btnSave:            document.getElementById("btn-save"),
  btnLoad:            document.getElementById("btn-load"),
  btnRestart:         document.getElementById("btn-restart"),
  btnGoLoad:          document.getElementById("btn-gameover-load"),
  btnGoRestart:       document.getElementById("btn-gameover-restart"),
};

const KIND_NAMES = {
  [LAYOUT.KIND_PLAYER]:    "You",
  [LAYOUT.KIND_SCAVENGER]: "Scavenger",
  [LAYOUT.KIND_SCOUT]:     "Raider Scout",
  [LAYOUT.KIND_BRUTE]:     "Brute",
  [LAYOUT.KIND_WOLF]:      "Timber Wolf",
  [LAYOUT.KIND_BOAR]:      "Feral Boar",
  [LAYOUT.KIND_BEAR]:      "Grizzly Bear",
  [LAYOUT.KIND_DEER]:      "Forest Deer",
  [LAYOUT.KIND_HARE]:      "Wild Hare",
  [LAYOUT.KIND_BISON]:     "Wild Bison",
};

const AI_STATE_NAMES = {
  [LAYOUT.AI_IDLE]:   "Idle",
  [LAYOUT.AI_PATROL]: "Roaming",
  [LAYOUT.AI_CHASE]:  "Aggressive",
  [LAYOUT.AI_FLEE]:   "Fleeing",
  [LAYOUT.AI_GRAZE]:  "Grazing",
};

const TERRAIN_NAMES = {
  [LAYOUT.TERRAIN_GRASS]:       "Grass",
  [LAYOUT.TERRAIN_DIRT_ROAD]:   "Dirt Road",
  [LAYOUT.TERRAIN_MUD]:         "Mud",
  [LAYOUT.TERRAIN_STONE_FLOOR]: "Stone",
  [LAYOUT.TERRAIN_WATER]:       "Water",
};

const MAX_LOG_ITEMS = 45;
const STEP_TWEEN_SEC = 0.12;
const TRACER_DURATION_SEC = 0.18;

function appendLog(tick, text, className = "") {
  const li = document.createElement("li");
  if (className) li.className = className;
  const span = document.createElement("span");
  span.className = "tick";
  span.textContent = `[t=${tick}]`;
  li.appendChild(span);
  li.appendChild(document.createTextNode(text));
  dom.logList.prepend(li);
  while (dom.logList.children.length > MAX_LOG_ITEMS) {
    dom.logList.lastChild.remove();
  }
}

function simulatePathTurns(steps, currentAp, maxAp) {
  if (!steps.length) return { turns: 0, stepsThisTurn: 0 };
  let rem = currentAp;
  let turns = 1;
  let stepsThisTurn = 0;
  for (const s of steps) {
    if (rem < s.stepCost) {
      turns++;
      rem = maxAp;
    }
    rem -= s.stepCost;
    if (turns === 1) stepsThisTurn++;
  }
  return { turns, stepsThisTurn };
}

async function boot() {
  const [bridge, itemsJson, recipesJson, skillsJson] = await Promise.all([
    WasmBridge.load("/build/game.wasm"),
    fetch("/data/items.json", { cache: "no-store" }).then((r) => r.json()),
    fetch("/data/recipes.json", { cache: "no-store" }).then((r) => r.json()),
    fetch("/data/skills.json", { cache: "no-store" }).then((r) => r.json()),
  ]);

  const itemMap = new Map(itemsJson.map((it) => [it.id, it]));
  const skillMap = new Map(skillsJson.skills.map((s) => [s.id, s]));
  const perkMap = new Map(skillsJson.perks.map((p) => [p.id, p]));
  bridge.packGameData(itemsJson, recipesJson);

  const renderer = new IsoRenderer(dom.canvas);
  const audio = new SoundEngine();

  function unlockAudio() { audio.unlock(); }
  function toggleMuteAudio() {
    audio.unlock();
    const muted = audio.toggleMute();
    dom.btnMute.textContent = muted ? "🔇" : "🔊";
    dom.btnMute.classList.toggle("muted-audio", muted);
  }
  function calcIsoPan(tx, ty) {
    const px = bridge.readHdr(LAYOUT.HDR_PLAYER_X);
    const py = bridge.readHdr(LAYOUT.HDR_PLAYER_Y);
    const isoDx = (tx - px) - (ty - py);
    return Math.max(-0.9, Math.min(0.9, isoDx * 0.14));
  }

  let runSeed = 1337;
  let shootMode = false;
  let isAimingVisual = false;
  let pendingClick = null;
  let mouseOnCanvas = false;
  let lastPreview = { len: 0, totalCost: 0, reachable: false, steps: [] };
  let popupCounter = 0;

  const entityTweens = new Map();
  const activeTracers = [];
  const activePopups = [];
  const playerVis = { x: 32, y: 32 };

  function spawnPopup(wx, wy, text, className, duration = 1.35) {
    const el = document.createElement("div");
    el.className = `float-text ${className}`;
    el.textContent = text;
    dom.fxLayer.appendChild(el);
    const spreadX = ((popupCounter++ % 3) - 1) * 26;
    activePopups.push({ wx, wy, el, age: 0, dur: duration, spreadX });
  }

  function flashDamageVignette() {
    dom.hitVignette.classList.add("flash");
    setTimeout(() => dom.hitVignette.classList.remove("flash"), 240);
  }

  function updatePopups(dt) {
    for (let i = activePopups.length - 1; i >= 0; i--) {
      const p = activePopups[i];
      p.age += dt;
      if (p.age >= p.dur) {
        p.el.remove();
        activePopups.splice(i, 1);
        continue;
      }
      const u = p.age / p.dur;
      const screen = renderer.tileToScreen(p.wx, p.wy);
      const scale = u < 0.14 ? 0.72 + (u / 0.14) * 0.48 : 1.20 - Math.min(0.20, (u - 0.14) * 0.40);
      const riseEase = 1 - Math.pow(1 - Math.min(1, u * 1.35), 2);
      const risePx = (32 + riseEase * 48) * Math.max(0.9, renderer.camera.zoom * 0.85);
      const driftX = p.spreadX * Math.min(1, u * 2.5);
      const opacity = u < 0.74 ? 1.0 : Math.max(0, 1.0 - (u - 0.74) / 0.26);

      p.el.style.transform = `translate(${(screen.x + driftX).toFixed(1)}px, ${(screen.y - risePx).toFixed(1)}px) translate(-50%, -100%) scale(${scale.toFixed(2)})`;
      p.el.style.opacity = opacity.toFixed(2);
    }
  }

  const drawerUI = new DrawerUI(dom, itemMap, recipesJson, skillsJson, (action, id) => {
    unlockAudio();
    if (action === "pickup") bridge.queueCommand(LAYOUT.CMD_PICKUP_ITEM, id);
    else if (action === "pickup_all") bridge.queueCommand(LAYOUT.CMD_PICKUP_ALL);
    else if (action === "drop") { audio.playDrop(); bridge.queueCommand(LAYOUT.CMD_DROP_ITEM, id); }
    else if (action === "equip") bridge.queueCommand(LAYOUT.CMD_EQUIP_ITEM, id);
    else if (action === "use") bridge.queueCommand(LAYOUT.CMD_USE_ITEM, id);
    else if (action === "repair") bridge.queueCommand(LAYOUT.CMD_REPAIR_ITEM, id);
    else if (action === "stash") { audio.playUiClick(); bridge.queueCommand(LAYOUT.CMD_STASH_ITEM, id); }
    else if (action === "craft") bridge.queueCommand(LAYOUT.CMD_CRAFT_RECIPE, id);
    else if (action === "unlock_perk") bridge.queueCommand(LAYOUT.CMD_UNLOCK_PERK, id);
    else return;
    bridge.step();
    handleEvents();
    syncDirtyState();
  });

  function setShootMode(enabled) {
    shootMode = enabled;
    dom.btnShoot.classList.toggle("active-mode", shootMode);
    syncHoverAndOverlay();
  }

  function startNewRun(seed) {
    runSeed = seed;
    bridge.init(runSeed);
    entityTweens.clear();
    activeTracers.length = 0;
    for (const p of activePopups) p.el.remove();
    activePopups.length = 0;
    pendingClick = null;
    setShootMode(false);
    dom.gameoverBanner.classList.add("hidden");
    dom.logList.innerHTML = "";

    const px = bridge.readHdr(LAYOUT.HDR_PLAYER_X);
    const py = bridge.readHdr(LAYOUT.HDR_PLAYER_Y);
    playerVis.x = px;
    playerVis.y = py;
    renderer.centerOnTile(px, py);

    appendLog(0, "Explore Homes, Bandit Stores & Farmsteads. Craft a Water Vessel + Campfire to purify pond water!");
    syncDirtyState();
  }

  async function doQuickSave() {
    try {
      const bytes = await saveToIndexedDB(bridge.memory.buffer);
      const tick = bridge.readHdr(LAYOUT.HDR_WORLD_TICK);
      appendLog(tick, `Game saved (${Math.round(bytes / 1024)} KiB snapshot).`, "good");
      spawnPopup(playerVis.x, playerVis.y, "SAVED!", "heal", 1.1);
    } catch (err) {
      appendLog(0, `Save failed: ${err.message}`, "warn");
    }
  }

  async function doQuickLoad() {
    try {
      const savedAt = await loadFromIndexedDB(bridge.memory.buffer);
      if (!savedAt) {
        appendLog(0, "No saved game found yet (press F5 or Save first).", "warn");
        return;
      }
      bridge.postLoadRefresh();
      entityTweens.clear();
      activeTracers.length = 0;
      pendingClick = null;
      dom.gameoverBanner.classList.add("hidden");

      const px = bridge.readHdr(LAYOUT.HDR_PLAYER_X);
      const py = bridge.readHdr(LAYOUT.HDR_PLAYER_Y);
      playerVis.x = px;
      playerVis.y = py;
      renderer.centerOnTile(px, py);
      syncDirtyState();
      appendLog(bridge.readHdr(LAYOUT.HDR_WORLD_TICK), "Saved game restored from binary snapshot!", "good");
      spawnPopup(px, py, "LOADED!", "levelup", 1.2);
    } catch (err) {
      appendLog(0, `Load failed: ${err.message}`, "warn");
    }
  }

  function getActiveCombatAp() {
    const eqMelee = bridge.readHdr(LAYOUT.HDR_EQ_MELEE_ITEM);
    const eqRanged = bridge.readHdr(LAYOUT.HDR_EQ_RANGED_ITEM);
    const perkMask = bridge.readHdr(LAYOUT.HDR_PERK_MASK) >>> 0;
    const items = bridge.readAllItems();
    const mItem = items.find((i) => i.id === eqMelee);
    const rItem = items.find((i) => i.id === eqRanged);
    const mDef = mItem ? itemMap.get(mItem.defId) : null;
    const rDef = rItem ? itemMap.get(rItem.defId) : null;
    const steadyBonus = (perkMask & LAYOUT.PERK_STEADY_AIM) ? 1 : 0;
    return {
      meleeAp: mDef?.apCost || LAYOUT.COST_MELEE_AP,
      rangedAp: rDef?.apCost || LAYOUT.COST_RANGED_AP,
      rangedRange: (rDef?.range || LAYOUT.RANGED_MAX_RANGE) + steadyBonus,
    };
  }

  function buildOverlayLines() {
    const groundSegs = [];
    const aerialSegs = [];
    const ap = bridge.readHdr(LAYOUT.HDR_PLAYER_AP);
    const hx = bridge.readHdr(LAYOUT.HDR_HOVER_X);
    const hy = bridge.readHdr(LAYOUT.HDR_HOVER_Y);
    const hoverEntId = bridge.readHdr(LAYOUT.HDR_HOVER_ENTITY);
    const hasLos = bridge.readHdr(LAYOUT.HDR_HOVER_LOS) !== 0;
    const hitChance = bridge.readHdr(LAYOUT.HDR_HOVER_HIT_CHANCE);
    const inBounds = hx >= 0 && hx < LAYOUT.WORLD_W && hy >= 0 && hy < LAYOUT.WORLD_H;

    const dist = Math.max(
      Math.abs(hx - bridge.readHdr(LAYOUT.HDR_PLAYER_X)),
      Math.abs(hy - bridge.readHdr(LAYOUT.HDR_PLAYER_Y))
    );
    const aiming = inBounds && (shootMode || (hoverEntId > 1 && dist > 1));
    isAimingVisual = aiming;

    if (inBounds && (shootMode || hoverEntId > 1)) {
      const { rangedRange } = getActiveCombatAp();
      const validShot = hasLos && dist > 0 && dist <= rangedRange;
      aerialSegs.push({
        x0: playerVis.x, y0: playerVis.y, x1: hx, y1: hy,
        r: validShot ? 1.0 : 0.92,
        g: validShot ? (hitChance >= 70 ? 0.42 : 0.65) : 0.18,
        b: validShot ? 0.30 : 0.22,
        a: validShot ? 0.78 : 0.38,
      });
    } else if (lastPreview.len > 0) {
      let prevX = playerVis.x;
      let prevY = playerVis.y;
      let cumDist = 0;
      for (let i = 0; i < lastPreview.steps.length; i++) {
        const s = lastPreview.steps[i];
        const segLen = Math.hypot(s.x - prevX, s.y - prevY);
        const thisTurn = s.cumCost <= ap;
        groundSegs.push({
          x0: prevX, y0: prevY, x1: s.x, y1: s.y,
          r: thisTurn ? 0.42 : 0.92,
          g: thisTurn ? 0.88 : 0.64,
          b: thisTurn ? 0.80 : 0.30,
          a: thisTurn ? 0.72 : 0.56,
          d0: cumDist,
          d1: cumDist + segLen,
        });
        cumDist += segLen;
        prevX = s.x;
        prevY = s.y;
      }
    }

    for (const tr of activeTracers) {
      const p = Math.min(1, tr.age / tr.dur);
      const alpha = (1 - p) * 0.98;
      const headT = Math.min(1, p * 1.45);
      const tailT = Math.max(0, headT - 0.45);
      aerialSegs.push({
        x0: tr.x0 + (tr.x1 - tr.x0) * tailT,
        y0: tr.y0 + (tr.y1 - tr.y0) * tailT,
        x1: tr.x0 + (tr.x1 - tr.x0) * headT,
        y1: tr.y0 + (tr.y1 - tr.y0) * headT,
        r: tr.r, g: tr.g, b: tr.b, a: alpha,
      });
    }

    renderer.uploadGroundPath(groundSegs);
    renderer.uploadAerialLines(aerialSegs);
  }

  function getTimePhaseInfo(dn) {
    const tod = dn.timeOfDay;
    if (tod < 3600)  return { label: `Dawn · Day ${dn.day}`, cls: "dusk",  dayR: 1.08, dayG: 0.88, dayB: 0.72, dayA: 0.50 + (tod / 3600) * 0.50 };
    if (tod < 12600) return { label: `Morning · Day ${dn.day}`, cls: "",   dayR: 1.02, dayG: 1.00, dayB: 0.96, dayA: 1.00 };
    if (tod < 21600) return { label: `Afternoon · Day ${dn.day}`, cls: "", dayR: 1.00, dayG: 0.98, dayB: 0.94, dayA: 0.98 };
    if (tod < 25200) {
      const f = (tod - 21600) / 3600;
      return {
        label: `Dusk · Day ${dn.day}`, cls: "dusk",
        dayR: 1.08 - f * 0.36, dayG: 0.80 - f * 0.14, dayB: 0.64 + f * 0.44,
        dayA: 0.95 - f * 0.58,
      };
    }
    return { label: `Night ${dn.day}`, cls: "night", dayR: 0.62, dayG: 0.72, dayB: 1.08, dayA: 0.38 };
  }

  function findNearestCampfire(px, py) {
    let bestD = 999;
    let fx = 0, fy = 0, found = false;
    const minX = Math.max(0, px - 12);
    const maxX = Math.min(LAYOUT.WORLD_W - 1, px + 12);
    const minY = Math.max(0, py - 12);
    const maxY = Math.min(LAYOUT.WORLD_H - 1, py + 12);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (bridge.exports.world_tile_wall(x, y) === LAYOUT.WALL_CAMPFIRE) {
          const d = Math.hypot(x - px, y - py);
          if (d < bestD) { bestD = d; fx = x; fy = y; found = true; }
        }
      }
    }
    return { found, x: fx, y: fy };
  }

  function renderIdleInspector() {
    const dn = bridge.readDayNight();
    const phase = getTimePhaseInfo(dn);
    const sx = bridge.readHdr(LAYOUT.HDR_SECTOR_X);
    const sy = bridge.readHdr(LAYOUT.HDR_SECTOR_Y);
    const visRad = (dn.torchLit || dn.nearFire)
      ? LAYOUT.PLAYER_VISION_RADIUS
      : Math.round(LAYOUT.PLAYER_NIGHT_VISION + Math.max(0, dn.lightLevel - 32) / 68 * (LAYOUT.PLAYER_VISION_RADIUS - LAYOUT.PLAYER_NIGHT_VISION));
    const turnsToPhase = dn.timeOfDay < 21600
      ? `~${Math.max(1, Math.round((21600 - dn.timeOfDay) / 500))} turns to Dusk`
      : dn.timeOfDay < 25200
        ? "Sun setting..."
        : `~${Math.max(1, Math.round((36000 - dn.timeOfDay) / 500))} turns to Dawn`;
    drawerUI.setHoverInspectorHtml(`
      <div class="hi-title">${phase.label} <span class="muted">· Sector (${sx}, ${sy})</span></div>
      <div class="stat-pills">
        <span class="stat-pill">Light ${dn.lightLevel}%</span>
        <span class="stat-pill">Vision ${visRad} tiles</span>
        <span class="stat-pill">${turnsToPhase}</span>
      </div>
      <div class="hi-desc">Hover any map tile, creature, fallen corpse, tree, or pond to inspect it here.</div>
      <div class="hi-hint">Click any Inventory/Crafting item for its action menu &amp; ? guide</div>
    `);
  }

  function syncHoverAndOverlay() {
    lastPreview = bridge.readPreviewPath();
    const ap = bridge.readHdr(LAYOUT.HDR_PLAYER_AP);
    const maxAp = bridge.readHdr(LAYOUT.HDR_PLAYER_MAX_AP);
    const px = bridge.readHdr(LAYOUT.HDR_PLAYER_X);
    const py = bridge.readHdr(LAYOUT.HDR_PLAYER_Y);
    const hx = bridge.readHdr(LAYOUT.HDR_HOVER_X);
    const hy = bridge.readHdr(LAYOUT.HDR_HOVER_Y);
    const hoverEntId = bridge.readHdr(LAYOUT.HDR_HOVER_ENTITY);
    const hoverCorpseId = bridge.readHdr(LAYOUT.HDR_HOVER_CORPSE);
    const hasLos = bridge.readHdr(LAYOUT.HDR_HOVER_LOS) !== 0;
    const hitChance = bridge.readHdr(LAYOUT.HDR_HOVER_HIT_CHANCE);
    const terrainId = bridge.readHdr(LAYOUT.HDR_HOVER_TERRAIN);
    const tileCost = bridge.readHdr(LAYOUT.HDR_HOVER_MOVE_COST);
    const wallId = bridge.readHdr(LAYOUT.HDR_HOVER_WALL);
    const inBounds = hx >= 0 && hx < LAYOUT.WORLD_W && hy >= 0 && hy < LAYOUT.WORLD_H;

    buildOverlayLines();

    if (!inBounds || !mouseOnCanvas) {
      dom.apPreview.style.width = "0%";
      renderIdleInspector();
      return;
    }

    const dist = Math.max(Math.abs(hx - px), Math.abs(hy - py));
    const { meleeAp, rangedAp, rangedRange } = getActiveCombatAp();

    // 1. Hovering a live visible creature/raider (or Shoot Mode)
    if (hoverEntId > 1 || shootMode) {
      const ent = hoverEntId > 1 ? bridge.readEntity(hoverEntId) : null;
      const baseName = ent ? (KIND_NAMES[ent.kind] || "Creature") : "Target Tile";
      const wepDef = ent && ent.weaponDef > 0 ? itemMap.get(ent.weaponDef) : null;
      const facLabel = !ent ? "Aiming"
        : ent.faction === LAYOUT.FACTION_HOSTILE ? "Hostile Raider"
        : ent.faction === LAYOUT.FACTION_PREDATOR ? "Wild Predator"
        : (ent.kind === LAYOUT.KIND_BISON ? "Defensive Wildlife" : "Peaceful Wildlife");
      const instLabel = ent ? (AI_STATE_NAMES[ent.aiState] || "Active") : "";

      let actionHint = "";
      if (!shootMode && ent && dist <= 1) {
        const spend = Math.min(ap, meleeAp);
        dom.apPreview.style.left = `${((ap - spend) / Math.max(1, maxAp)) * 100}%`;
        dom.apPreview.style.width = `${(spend / Math.max(1, maxAp)) * 100}%`;
        actionHint = `Click to Melee Strike · ${hitChance}% hit (${meleeAp} AP)`;
      } else if (hasLos && dist > 0 && dist <= rangedRange) {
        const spend = Math.min(ap, rangedAp);
        dom.apPreview.style.left = `${((ap - spend) / Math.max(1, maxAp)) * 100}%`;
        dom.apPreview.style.width = `${(spend / Math.max(1, maxAp)) * 100}%`;
        actionHint = `Click to Shoot · ${hitChance}% hit (${rangedAp} AP)`;
      } else {
        dom.apPreview.style.width = "0%";
        const reason = dist > rangedRange ? "Out of ranged reach" : (dist === 0 ? "Self" : "Line of sight blocked");
        actionHint = reason;
      }

      drawerUI.setHoverInspectorHtml(`
        <div class="hi-title">${baseName}${wepDef ? ` <span class="muted">[${wepDef.name}]</span>` : ""}</div>
        <div class="stat-pills">
          ${ent ? `<span class="stat-pill dmg">HP ${ent.hp}/${ent.maxHp}</span>` : ""}
          <span class="stat-pill">${facLabel}</span>
          ${instLabel ? `<span class="stat-pill">${instLabel}</span>` : ""}
          ${hasLos && dist > 0 ? `<span class="stat-pill food">${hitChance}% Hit</span>` : ""}
        </div>
        <div class="hi-hint">${actionHint}</div>
      `);
      return;
    }

    const terrainLabel = terrainId >= 0 ? (TERRAIN_NAMES[terrainId] || "") : "";
    const elevId = bridge.readHdr(LAYOUT.HDR_HOVER_ELEV);
    const elevNames = ["Valley", "Plains", "Hill", "Ridge"];
    const elevLabel = elevId >= 0 && elevId <= 3 ? elevNames[elevId] : "Plains";

    if (lastPreview.reachable && lastPreview.len > 0 && maxAp > 0) {
      const spend = Math.min(ap, lastPreview.totalCost);
      dom.apPreview.style.left = `${((ap - spend) / maxAp) * 100}%`;
      dom.apPreview.style.width = `${(spend / maxAp) * 100}%`;
    } else {
      dom.apPreview.style.width = "0%";
    }

    // 2. Hovering a Fallen Corpse / Carcass -> show WHO died & WHO killed them!
    if (hoverCorpseId > 1) {
      const corpse = bridge.readCorpses().find((c) => c.id === hoverCorpseId);
      if (corpse) {
        const who = KIND_NAMES[corpse.kind] || "Creature";
        const killerName = corpse.killedBy !== 255 ? (KIND_NAMES[corpse.killedBy] || "Unknown") : null;
        const corpseLoot = bridge.readAllItems().filter((it) => it.loc === LAYOUT.ILOC_CORPSE && it.owner === corpse.id);
        const lootNote = corpseLoot.length > 0 ? `${corpseLoot.length} unlooted item${corpseLoot.length === 1 ? "" : "s"}` : "Looted clean";
        drawerUI.setHoverInspectorHtml(`
          <div class="hi-title">Fallen ${who}</div>
          <div class="stat-pills">
            ${killerName ? `<span class="stat-pill dmg">Slain by ${killerName}</span>` : `<span class="stat-pill">Slain in the wild</span>`}
            <span class="stat-pill ${corpseLoot.length > 0 ? "food" : ""}">${lootNote}</span>
          </div>
          <div class="hi-desc">Lying in a pool of blood on ${terrainLabel || "ground"} (${elevLabel}).</div>
          <div class="hi-hint">${dist <= 1 ? "Look at Nearby Loot to scavenge the body!" : "Walk adjacent to inspect & loot this body."}</div>
        `);
        return;
      }
    }

    // 3. Blocked / Interactive Terrain (Pine Tree, Lit Campfire, Pond Water, Walls)
    if (!lastPreview.reachable) {
      if (wallId === LAYOUT.WALL_TREE) {
        const chopAp = (bridge.readHdr(LAYOUT.HDR_PERK_MASK) & LAYOUT.PERK_LUMBERJACK) ? 60 : LAYOUT.COST_CHOP_AP;
        drawerUI.setHoverInspectorHtml(`
          <div class="hi-title">Pine Tree <span class="muted">(${elevLabel})</span></div>
          <div class="stat-pills"><span class="stat-pill med">Yields Wooden Branch</span><span class="stat-pill">${chopAp} AP</span></div>
          <div class="hi-desc">Dense timber source for Campfires, Torches, Spears, and Rifles.</div>
          <div class="hi-hint">${dist <= 1 ? "Click tree to chop down!" : "Walk adjacent to chop for Wood."}</div>
        `);
        return;
      }
      if (wallId === LAYOUT.WALL_CAMPFIRE) {
        drawerUI.setHoverInspectorHtml(`
          <div class="hi-title">Lit Campfire <span class="muted">(${elevLabel})</span></div>
          <div class="stat-pills"><span class="stat-pill food">🔥 Warmth &amp; Night Light</span><span class="stat-pill med">Purify &amp; Cook</span></div>
          <div class="hi-desc">Illuminates surrounding darkness and unlocks Purify Water &amp; Roasted Meat in Crafting (B).</div>
          <div class="hi-hint">Stand within 2 tiles and press B to boil water or roast meat!</div>
        `);
        return;
      }
      if (terrainId === LAYOUT.TERRAIN_WATER) {
        drawerUI.setHoverInspectorHtml(`
          <div class="hi-title">Valley Pond Water</div>
          <div class="stat-pills"><span class="stat-pill water">Collectible (50 AP)</span><span class="stat-pill warn">Needs Boiling</span></div>
          <div class="hi-desc">Freshwater pond. Requires an empty Water Vessel (Craft via B) to scoop Dirty Pond Water.</div>
          <div class="hi-hint">${dist <= 1 ? "Click water tile (or 'Fill Water') with a Water Vessel!" : "Walk adjacent with an empty Water Vessel."}</div>
        `);
        return;
      }
      drawerUI.setHoverInspectorHtml(`
        <div class="hi-title">${terrainLabel ? `${terrainLabel} (${elevLabel})` : "Unexplored Fog"}</div>
        <div class="stat-pills"><span class="stat-pill warn">${terrainLabel ? "Blocked / Impassable" : "Unseen"}</span></div>
        <div class="hi-desc">${terrainLabel ? "Solid obstacle blocking movement." : "Move closer to reveal this area."}</div>
      `);
      return;
    }

    // 4. Walkable Map Tile & Path Preview
    if (lastPreview.len === 0) {
      renderIdleInspector();
      return;
    }

    const isBorder = hx === 0 || hx === LAYOUT.WORLD_W - 1 || hy === 0 || hy === LAYOUT.WORLD_H - 1;
    const { turns, stepsThisTurn } = simulatePathTurns(lastPreview.steps, ap, maxAp);
    const turnWord = turns === 1 ? "1 turn" : `${turns} turns`;
    drawerUI.setHoverInspectorHtml(`
      <div class="hi-title">${terrainLabel} <span class="muted">· ${elevLabel} (${hx}, ${hy})</span></div>
      <div class="stat-pills">
        <span class="stat-pill ${turns === 1 ? "med" : "food"}">${turnWord} · ${lastPreview.totalCost} AP</span>
        <span class="stat-pill">Tile: ${tileCost} AP</span>
        ${isBorder ? `<span class="stat-pill food">→ Next Sector</span>` : ""}
      </div>
      <div class="hi-desc">${turns > 1 ? `Moves ${stepsThisTurn} of ${lastPreview.len} steps this turn, then auto-continues.` : `Reachable this turn (${lastPreview.len} step${lastPreview.len === 1 ? "" : "s"}).`}</div>
      <div class="hi-hint">Click to move here${isBorder ? " & travel to next Sector" : ""}</div>
    `);
  }

  function handleEvents() {
    const events = bridge.readEvents();
    const tick = bridge.readHdr(LAYOUT.HDR_WORLD_TICK);
    const playerId = bridge.readHdr(LAYOUT.HDR_PLAYER_ID);

    for (const ev of events) {
      if (ev.type === LAYOUT.EVT_ENTITY_MOVED) {
        entityTweens.set(ev.actorId, {
          fromX: ev.x0, fromY: ev.y0, toX: ev.x1, toY: ev.y1,
          curX: ev.x0, curY: ev.y0, curZ: 0.45, t: 0, duration: STEP_TWEEN_SEC,
        });
        const terrain = bridge.exports.world_tile_terrain(ev.x1, ev.y1);
        if (ev.actorId === playerId) {
          playerVis.x = ev.x0;
          playerVis.y = ev.y0;
          audio.playFootstep(terrain, { pan: 0, volume: 0.62 });
          drawerUI.render(bridge);
        } else {
          const px = bridge.readHdr(LAYOUT.HDR_PLAYER_X);
          const py = bridge.readHdr(LAYOUT.HDR_PLAYER_Y);
          const dist = Math.max(Math.abs(ev.x1 - px), Math.abs(ev.y1 - py));
          const ent = bridge.readEntity(ev.actorId);
          if (ent && dist <= 10) {
            audio.playDistantEntityStep(ev.x1 - px, ev.y1 - py, dist, terrain, ent.kind, true);
          }
        }
      } else if (ev.type === LAYOUT.EVT_ENTITY_SOUND) {
        // Unseen entity moving within hearing range -> stereo-panned, distance-attenuated, wall-muffled sound!
        const px = bridge.readHdr(LAYOUT.HDR_PLAYER_X);
        const py = bridge.readHdr(LAYOUT.HDR_PLAYER_Y);
        audio.playDistantEntityStep(ev.x0 - px, ev.y0 - py, ev.x1, ev.y1, ev.value, ev.flags !== 0);
      } else if (ev.type === LAYOUT.EVT_SECTOR_CHANGED) {
        entityTweens.clear();
        pendingClick = null;
        playerVis.x = ev.x1;
        playerVis.y = ev.y1;
        renderer.centerOnTile(ev.x1, ev.y1);
        audio.playSectorTravel();
        appendLog(tick, `Entered Sector (${ev.x0}, ${ev.y0})!`, "good");
        spawnPopup(ev.x1, ev.y1, `SECTOR (${ev.x0}, ${ev.y0})`, "levelup", 1.5);
      } else if (ev.type === LAYOUT.EVT_DANGER_SPOTTED) {
        const name = KIND_NAMES[ev.value] || "Hostile";
        pendingClick = null;
        audio.playDangerSpot();
        appendLog(tick, `DANGER! Spotted ${name} at (${ev.x0}, ${ev.y0}) — walk halted.`, "warn");
        spawnPopup(ev.x0, ev.y0, "SPOTTED!", "alert", 1.3);
      } else if (ev.type === LAYOUT.EVT_MELEE_ATTACK) {
        const isPlayer = ev.actorId === playerId;
        const hitChance = (ev.flags >>> 16) & 0xFFFF;
        const targetId = ev.flags & 0xFFFF;
        const hitPlayer = targetId === playerId;
        const atkEnt = !isPlayer ? bridge.readEntity(ev.actorId) : null;
        const tgtEnt = !hitPlayer && targetId > 1 ? bridge.readEntity(targetId) : null;
        const atkName = isPlayer ? "You" : (atkEnt ? (KIND_NAMES[atkEnt.kind] || "Hostile") : "Hostile");
        const tgtName = hitPlayer ? "you" : (tgtEnt ? (KIND_NAMES[tgtEnt.kind] || "target") : "target");
        activeTracers.push({
          x0: ev.x0, y0: ev.y0, x1: ev.x1, y1: ev.y1,
          r: isPlayer ? 0.55 : 1.0, g: isPlayer ? 0.96 : 0.30, b: isPlayer ? 1.0 : 0.25,
          age: 0, dur: 0.14,
        });
        audio.playMelee(ev.value > 0, isPlayer);
        if (ev.value > 0) {
          if (isPlayer) {
            appendLog(tick, `Melee hit ${tgtName} for ${ev.value} dmg (${hitChance}% hit)!`, "good");
            spawnPopup(ev.x1, ev.y1, `-${ev.value} (${hitChance}%)`, "dmg-enemy", 1.4);
          } else if (hitPlayer) {
            audio.playPlayerHurt();
            appendLog(tick, `${atkName} hits you for ${ev.value} dmg (${hitChance}% hit)!`, "combat");
            spawnPopup(ev.x1, ev.y1, `-${ev.value} (${hitChance}%)`, "dmg-player", 1.45);
            flashDamageVignette();
          } else {
            appendLog(tick, `${atkName} struck ${tgtName} for ${ev.value} dmg.`);
            spawnPopup(ev.x1, ev.y1, `-${ev.value}`, "dmg-enemy", 1.15);
          }
        } else {
          if (isPlayer) appendLog(tick, `Melee strike missed ${tgtName} (${hitChance}% hit)!`);
          else if (hitPlayer) appendLog(tick, `${atkName} missed you (${hitChance}% hit)!`);
          spawnPopup(ev.x1, ev.y1, `MISS`, "miss", 1.0);
        }
      } else if (ev.type === LAYOUT.EVT_RANGED_SHOT) {
        const isPlayer = ev.actorId === playerId;
        const hitChance = (ev.flags >>> 16) & 0xFFFF;
        const targetId = ev.flags & 0xFFFF;
        const hitPlayer = targetId === playerId;
        const hitEntity = targetId > 0 && targetId !== 0xFFFF;
        const atkEnt = !isPlayer ? bridge.readEntity(ev.actorId) : null;
        const atkName = isPlayer ? "You" : (atkEnt ? (KIND_NAMES[atkEnt.kind] || "Raider") : "Raider");
        let weaponType = "crossbow";
        if (isPlayer) {
          const eqR = bridge.readHdr(LAYOUT.HDR_EQ_RANGED_ITEM);
          const rIt = bridge.readAllItems().find((i) => i.id === eqR);
          if (rIt) weaponType = rIt.defId === 11 ? "rifle" : rIt.defId === 23 ? "slingshot" : "crossbow";
        } else if (atkEnt) {
          weaponType = atkEnt.weaponDef === 11 ? "rifle" : "crossbow";
        }
        audio.playRanged(weaponType, isPlayer ? 0 : calcIsoPan(ev.x0, ev.y0));
        activeTracers.push({
          x0: ev.x0, y0: ev.y0, x1: ev.x1, y1: ev.y1,
          r: isPlayer ? 1.0 : 1.0, g: isPlayer ? 0.88 : 0.34, b: isPlayer ? 0.38 : 0.24,
          age: 0, dur: TRACER_DURATION_SEC,
        });
        if (hitEntity && ev.value > 0) {
          if (isPlayer) {
            appendLog(tick, `Ranged hit for ${ev.value} dmg (${hitChance}% hit)!`, "good");
            spawnPopup(ev.x1, ev.y1, `-${ev.value} (${hitChance}%)`, "dmg-enemy", 1.4);
          } else if (hitPlayer) {
            audio.playPlayerHurt();
            appendLog(tick, `${atkName} shot you for ${ev.value} dmg (${hitChance}% hit)!`, "combat");
            spawnPopup(ev.x1, ev.y1, `-${ev.value} SHOT`, "dmg-player", 1.5);
            flashDamageVignette();
          } else {
            appendLog(tick, `${atkName} shot a creature for ${ev.value} dmg.`);
            spawnPopup(ev.x1, ev.y1, `-${ev.value}`, "dmg-enemy", 1.15);
          }
        } else if (hitEntity) {
          appendLog(tick, isPlayer ? `Ranged shot missed (${hitChance}% hit)!` : `${atkName}'s shot missed!`);
          spawnPopup(ev.x1, ev.y1, `MISS`, "miss", 1.05);
        } else {
          appendLog(tick, `Fired shot at (${ev.x1}, ${ev.y1}).`);
        }
      } else if (ev.type === LAYOUT.EVT_BLEED_TICK) {
        const cause = ev.flags === 1 ? "Bleeding" : ev.flags === 2 ? "Dehydration" : "Starvation";
        audio.playPlayerHurt();
        appendLog(tick, `${cause} deals ${ev.value} damage!`, "combat");
        spawnPopup(ev.x0, ev.y0, `-${ev.value} ${cause.toUpperCase()}`, "dmg-player", 1.25);
        flashDamageVignette();
      } else if (ev.type === LAYOUT.EVT_WATER_COLLECTED) {
        audio.playWaterScoop();
        appendLog(tick, "Collected Dirty Pond Water! Build a Campfire to purify it safely.", "good");
        spawnPopup(ev.x0, ev.y0, "+Dirty Water", "loot", 1.3);
      } else if (ev.type === LAYOUT.EVT_CAMPFIRE_LIT) {
        audio.playCampfireLit();
        appendLog(tick, `Lit a Campfire at (${ev.x0}, ${ev.y0})! Stand nearby to Purify Water & Roast Meat.`, "good");
        spawnPopup(ev.x0, ev.y0, "CAMPFIRE LIT!", "levelup", 1.45);
      } else if (ev.type === LAYOUT.EVT_ITEM_BROKEN) {
        const def = itemMap.get(ev.value);
        audio.playBlocked();
        appendLog(tick, `Your ${def ? def.name : "weapon"} BROKE from wear!`, "combat");
        spawnPopup(ev.x0, ev.y0, "WEAPON BROKE!", "alert", 1.5);
      } else if (ev.type === LAYOUT.EVT_ITEM_SPOILED) {
        const def = itemMap.get(ev.value);
        appendLog(tick, `${def ? def.name : "Perishable food"} spoiled and was discarded.`, "warn");
        spawnPopup(ev.x0, ev.y0, "FOOD SPOILED", "alert", 1.3);
      } else if (ev.type === LAYOUT.EVT_ITEM_REPAIRED) {
        const def = itemMap.get(ev.value);
        audio.playCraft();
        appendLog(tick, `Repaired ${def ? def.name : "weapon"} (Durability: ${ev.flags}).`, "good");
        spawnPopup(ev.x0, ev.y0, "REPAIRED!", "heal", 1.3);
      } else if (ev.type === LAYOUT.EVT_ENTITY_DIED) {
        entityTweens.delete(ev.actorId);
        audio.playDeath(ev.actorId === playerId ? 0 : calcIsoPan(ev.x0, ev.y0));
        if (ev.actorId === playerId) {
          appendLog(tick, "You were slain in the ruins.", "combat");
          const turns = bridge.readHdr(LAYOUT.HDR_TURN_NUMBER);
          const kills = bridge.readHdr(LAYOUT.HDR_KILLS);
          dom.gameoverSummary.textContent = `Survived ${turns} turns · ${kills} hostiles defeated.`;
          dom.gameoverBanner.classList.remove("hidden");
        } else {
          const name = KIND_NAMES[ev.value] || "Hostile";
          appendLog(tick, `${name} slain! Step near the body to loot it.`, "good");
          spawnPopup(ev.x0, ev.y0, "KILL!", "kill", 1.45);
          drawerUI.render(bridge);
        }
      } else if (ev.type === LAYOUT.EVT_ITEM_PICKED) {
        const def = itemMap.get(ev.value);
        const name = def ? def.name : `Item #${ev.value}`;
        const qty = Math.max(1, (ev.flags >>> 16) & 0xFFFF);
        const fromCorpse = (ev.flags & 1) !== 0;
        const qtyStr = qty > 1 ? ` ×${qty}` : "";
        audio.playPickup();
        appendLog(tick, `${fromCorpse ? "Looted" : "Picked up"} ${name}${qtyStr}.`, "good");
        spawnPopup(ev.x0, ev.y0, `+${name}${qtyStr}`, "loot", 1.2);
      } else if (ev.type === LAYOUT.EVT_ITEM_EQUIPPED) {
        const def = itemMap.get(ev.value);
        const isWeapon = def ? (def.tags.includes("WEAPON_MELEE") || def.tags.includes("WEAPON_RANGED")) : false;
        audio.playEquip(isWeapon);
        appendLog(tick, `Equipped ${def ? def.name : "gear"}.`);
      } else if (ev.type === LAYOUT.EVT_HEAL) {
        const hungerAdd = (ev.flags >>> 16) & 0xFFFF;
        const thirstAdd = (ev.flags >>> 8) & 0xFF;
        const curedBleed = (ev.flags & 1) !== 0;
        const returnedBottle = (ev.flags & 2) !== 0;
        if (thirstAdd > 0 && hungerAdd === 0) audio.playDrink(ev.value < 0);
        else if (hungerAdd > 0) audio.playEat();
        else audio.playHeal();
        const parts = [];
        if (ev.value > 0) parts.push(`+${ev.value} HP`);
        if (ev.value < 0) parts.push(`${ev.value} HP (Dirty!)`);
        if (hungerAdd > 0) parts.push(`+${hungerAdd}% Food`);
        if (thirstAdd > 0) parts.push(`+${thirstAdd}% Water`);
        if (curedBleed) parts.push("Bleed Stopped");
        if (returnedBottle) parts.push("Empty Bottle kept");
        const label = parts.join(" · ") || "Restored";
        appendLog(tick, `Consumed item (${label}).`, ev.value < 0 ? "warn" : "good");
        spawnPopup(ev.x0, ev.y0, label, ev.value < 0 ? "dmg-player" : "heal", 1.45);
      } else if (ev.type === LAYOUT.EVT_CRAFTED) {
        const def = itemMap.get(ev.value);
        const name = def ? def.name : "Item";
        audio.playCraft();
        appendLog(tick, `Crafted ${name}!`, "good");
        spawnPopup(ev.x0, ev.y0, `CRAFTED: ${name}`, "heal", 1.35);
      } else if (ev.type === LAYOUT.EVT_TREE_CHOPPED) {
        const pocketed = (ev.flags >>> 16) & 0xFFFF;
        const dropped = ev.flags & 0xFFFF;
        audio.playTreeChop();
        if (dropped === 0) {
          appendLog(tick, `Felled Pine Tree (+${pocketed} Wooden Branch in pockets).`, "good");
          spawnPopup(ev.x0, ev.y0, `+${pocketed} Wood`, "loot", 1.25);
        } else if (pocketed > 0) {
          appendLog(tick, `Felled Pine Tree: +${pocketed} Wood pocketed, ${dropped} dropped (carry cap full).`, "warn");
          spawnPopup(ev.x0, ev.y0, `+${pocketed} Wood (${dropped} dropped)`, "alert", 1.4);
        } else {
          appendLog(tick, `Felled Pine Tree: ${dropped} Wooden Branch dropped — carry cap full!`, "warn");
          spawnPopup(ev.x0, ev.y0, `${dropped} Wood dropped (full!)`, "alert", 1.45);
        }
      } else if (ev.type === LAYOUT.EVT_LEVEL_UP) {
        const sk = skillMap.get(ev.value);
        const sname = sk ? sk.name : "Skill";
        audio.playLevelUp();
        appendLog(tick, `LEVEL UP! ${sname} reached Lv.${ev.flags} (+1 Skill Point! Press K).`, "good");
        spawnPopup(ev.x0, ev.y0, `${sname.toUpperCase()} LV.${ev.flags}!`, "levelup", 1.6);
      } else if (ev.type === LAYOUT.EVT_PERK_UNLOCKED) {
        const pk = perkMap.get(ev.value);
        const pname = pk ? pk.name : "Perk";
        audio.playLevelUp();
        appendLog(tick, `Unlocked Perk: ${pname}!`, "good");
        spawnPopup(ev.x0, ev.y0, `PERK: ${pname}`, "levelup", 1.45);
      } else if (ev.type === LAYOUT.EVT_OVERBURDENED) {
        audio.playBlocked();
        appendLog(tick, `Too heavy (${ev.value}w) — equip Canvas Backpack or drop gear!`, "warn");
      } else if (ev.type === LAYOUT.EVT_TURN_ENDED) {
        audio.playTurnEnd();
        appendLog(tick, `Turn ${ev.x1} — AP refilled (${ev.y1}).`);
      } else if (ev.type === LAYOUT.EVT_PATH_BLOCKED) {
        audio.playBlocked();
        appendLog(tick, `Cannot reach (${ev.x1}, ${ev.y1}).`, "warn");
      } else if (ev.type === LAYOUT.EVT_CRAFT_FAILED) {
        audio.playBlocked();
      }
    }
  }

  function applyActiveTweensToGpu() {
    const playerId = bridge.readHdr(LAYOUT.HDR_PLAYER_ID);
    for (const [id, tw] of entityTweens) {
      let renderIdx = -1;
      if (id === playerId) {
        renderIdx = bridge.readHdr(LAYOUT.HDR_PLAYER_RENDER_IDX);
      } else {
        const ent = bridge.readEntity(id);
        renderIdx = ent ? ent.renderIdx : -1;
      }
      if (renderIdx >= 0) {
        renderer.patchInstancePos(renderIdx, tw.curX, tw.curY, tw.curZ);
      }
    }
  }

  function syncDirtyState() {
    const dirty = bridge.readDirtyFlags();
    if (dirty === 0) return;

    if (dirty & LAYOUT.DIRTY_RENDER) {
      const { data, count, actorStart, actorCount } = bridge.getRenderSlice();
      renderer.uploadInstances(data, count, actorStart, actorCount);
      applyActiveTweensToGpu();
    }

    if (dirty & (LAYOUT.DIRTY_HEADER | LAYOUT.DIRTY_VITALS)) {
      const hp = bridge.readHdr(LAYOUT.HDR_PLAYER_HP);
      const maxHp = bridge.readHdr(LAYOUT.HDR_PLAYER_MAX_HP);
      const hunger = bridge.readHdr(LAYOUT.HDR_PLAYER_HUNGER);
      const thirst = bridge.readHdr(LAYOUT.HDR_PLAYER_THIRST);
      const ap = bridge.readHdr(LAYOUT.HDR_PLAYER_AP);
      const maxAp = bridge.readHdr(LAYOUT.HDR_PLAYER_MAX_AP);
      const sx = bridge.readHdr(LAYOUT.HDR_SECTOR_X);
      const sy = bridge.readHdr(LAYOUT.HDR_SECTOR_Y);
      const dn = bridge.readDayNight();
      const phase = getTimePhaseInfo(dn);

      const hpPct = Math.max(0, Math.min(100, (hp / Math.max(1, maxHp)) * 100));
      const foodPct = Math.max(0, Math.min(100, hunger / 10));
      const waterPct = Math.max(0, Math.min(100, thirst / 10));

      dom.sectorBadge.textContent = `Sector ${sx}, ${sy}`;
      dom.timeBadge.textContent = phase.label;
      dom.timeBadge.className = `time-badge ${phase.cls}`;
      dom.hpText.textContent = `${hp}/${maxHp}`;
      dom.hpFill.style.width = `${hpPct}%`;
      dom.hungerText.textContent = `${Math.round(foodPct)}%`;
      dom.hungerFill.style.width = `${foodPct}%`;
      dom.thirstText.textContent = `${Math.round(waterPct)}%`;
      dom.thirstFill.style.width = `${waterPct}%`;

      dom.vitalHp.classList.toggle("vital-low", hpPct <= 35 && hpPct > 18);
      dom.vitalHp.classList.toggle("vital-crit", hpPct <= 18);
      dom.vitalFood.classList.toggle("vital-low", foodPct <= 35 && foodPct > 15);
      dom.vitalFood.classList.toggle("vital-crit", foodPct <= 15);
      dom.vitalWater.classList.toggle("vital-low", waterPct <= 35 && waterPct > 15);
      dom.vitalWater.classList.toggle("vital-crit", waterPct <= 15);

      dom.turn.textContent = String(bridge.readHdr(LAYOUT.HDR_TURN_NUMBER));
      dom.apText.textContent = `${ap}/${maxAp}`;
      dom.apFill.style.width = `${Math.max(0, Math.min(100, (ap / Math.max(1, maxAp)) * 100))}%`;
      dom.kills.textContent = String(bridge.readHdr(LAYOUT.HDR_KILLS));
      audio.updateAmbience(dn.lightLevel, dn.nearFire, dn.torchLit);
      drawerUI.renderStatusBar(bridge);
    }

    if (dirty & (LAYOUT.DIRTY_INVENTORY | LAYOUT.DIRTY_SKILLS)) {
      drawerUI.render(bridge);
    }

    if (dirty & (LAYOUT.DIRTY_PATH | LAYOUT.DIRTY_HEADER)) {
      syncHoverAndOverlay();
    }

    bridge.clearDirtyFlags(dirty);
  }

  function dispatchEndTurn() {
    pendingClick = null;
    bridge.queueCommand(LAYOUT.CMD_END_TURN);
    bridge.step();
    handleEvents();
  }

  function dispatchQuickPickup() {
    bridge.queueCommand(LAYOUT.CMD_PICKUP_ALL);
    bridge.step();
    handleEvents();
  }

  const keys = new Set();
  let dragging = false;
  let lastMouseX = 0;
  let lastMouseY = 0;

  window.addEventListener("resize", () => renderer.resize());
  window.addEventListener("keydown", (e) => {
    unlockAudio();
    keys.add(e.code);
    if (e.code === "Space") {
      e.preventDefault();
      dispatchEndTurn();
    } else if (e.code === "KeyM") {
      toggleMuteAudio();
    } else if (e.code === "KeyF") {
      audio.playUiClick();
      setShootMode(!shootMode);
    } else if (e.code === "KeyG") {
      dispatchQuickPickup();
    } else if (e.code === "KeyI") {
      audio.playUiClick();
      drawerUI.toggleInventory();
      drawerUI.render(bridge);
    } else if (e.code === "KeyB") {
      audio.playUiClick();
      drawerUI.toggleCrafting();
      drawerUI.render(bridge);
    } else if (e.code === "KeyK") {
      audio.playUiClick();
      drawerUI.toggleSkills();
      drawerUI.render(bridge);
    } else if (e.code === "KeyC") {
      renderer.centerOnTile(playerVis.x, playerVis.y);
    } else if (e.code === "KeyR") {
      startNewRun((runSeed + 97) | 0);
    } else if (e.code === "F5") {
      e.preventDefault();
      doQuickSave();
    } else if (e.code === "F9") {
      e.preventDefault();
      doQuickLoad();
    } else if (e.code === "Escape") {
      setShootMode(false);
      drawerUI.closeAll();
      pendingClick = null;
      bridge.queueCommand(LAYOUT.CMD_CANCEL_PATH);
      bridge.step();
    }
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));

  dom.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  dom.canvas.addEventListener("dragover", (e) => {
    if (drawerUI.dragPayload && drawerUI.dragPayload.src !== "loot") {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
    }
  });
  dom.canvas.addEventListener("drop", (e) => {
    if (!drawerUI.dragPayload || drawerUI.dragPayload.src === "loot") return;
    e.preventDefault();
    const { id } = drawerUI.dragPayload;
    drawerUI.dragPayload = null;
    audio.playDrop();
    bridge.queueCommand(LAYOUT.CMD_DROP_ITEM, id);
    bridge.step();
    handleEvents();
    syncDirtyState();
  });
  dom.canvas.addEventListener("mouseleave", () => {
    mouseOnCanvas = false;
    syncHoverAndOverlay();
  });

  dom.canvas.addEventListener("mousedown", (e) => {
    unlockAudio();
    drawerUI.closeActionMenu();
    if (e.button === 2 || e.button === 1) {
      dragging = true;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    } else if (e.button === 0) {
      const { tx, ty } = renderer.screenToTile(e.clientX, e.clientY);
      const playerId = bridge.readHdr(LAYOUT.HDR_PLAYER_ID);

      if (shootMode) {
        bridge.queueCommand(LAYOUT.CMD_SHOOT_TILE, tx, ty);
        bridge.step();
        handleEvents();
        setShootMode(false);
        return;
      }

      if (entityTweens.has(playerId)) {
        pendingClick = { tx, ty };
      } else {
        bridge.queueCommand(LAYOUT.CMD_CLICK_TILE, tx, ty);
        bridge.step();
        handleEvents();
      }
    }
  });

  window.addEventListener("mouseup", () => { dragging = false; });

  window.addEventListener("mousemove", (e) => {
    if (dragging) {
      const dx = (e.clientX - lastMouseX) / renderer.camera.zoom;
      const dy = (e.clientY - lastMouseY) / renderer.camera.zoom;
      renderer.camera.x -= dx;
      renderer.camera.y -= dy;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    } else if (e.target === dom.canvas) {
      mouseOnCanvas = true;
      const { tx, ty } = renderer.screenToTile(e.clientX, e.clientY);
      bridge.setHover(tx, ty);
    } else {
      mouseOnCanvas = false;
    }
  });

  dom.canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      renderer.camera.zoom = Math.min(3.5, Math.max(0.45, renderer.camera.zoom * factor));
    },
    { passive: false }
  );

  dom.btnMute.addEventListener("click", toggleMuteAudio);
  dom.btnWater.addEventListener("click", () => {
    unlockAudio();
    bridge.queueCommand(LAYOUT.CMD_COLLECT_WATER, -1, -1);
    bridge.step();
    handleEvents();
  });
  dom.btnPickup.addEventListener("click", () => { unlockAudio(); dispatchQuickPickup(); });
  dom.btnInv.addEventListener("click", () => { unlockAudio(); audio.playUiClick(); drawerUI.toggleInventory(); drawerUI.render(bridge); });
  dom.btnInvClose.addEventListener("click", () => { audio.playUiClick(); drawerUI.invOpen = false; drawerUI._syncVisibility(); });
  dom.btnCraft.addEventListener("click", () => { unlockAudio(); audio.playUiClick(); drawerUI.toggleCrafting(); drawerUI.render(bridge); });
  dom.btnCraftClose.addEventListener("click", () => { audio.playUiClick(); drawerUI.craftOpen = false; drawerUI._syncVisibility(); });
  dom.btnSkills.addEventListener("click", () => { unlockAudio(); audio.playUiClick(); drawerUI.toggleSkills(); drawerUI.render(bridge); });
  dom.btnSkillsClose.addEventListener("click", () => { audio.playUiClick(); drawerUI.skillsOpen = false; drawerUI._syncVisibility(); });
  dom.btnShoot.addEventListener("click", () => { unlockAudio(); audio.playUiClick(); setShootMode(!shootMode); });
  dom.btnEndTurn.addEventListener("click", () => { unlockAudio(); dispatchEndTurn(); });
  dom.btnSave.addEventListener("click", () => { unlockAudio(); audio.playUiClick(); doQuickSave(); });
  dom.btnLoad.addEventListener("click", () => { unlockAudio(); audio.playUiClick(); doQuickLoad(); });
  dom.btnGoLoad.addEventListener("click", () => { unlockAudio(); doQuickLoad(); });
  dom.btnRestart.addEventListener("click", () => { unlockAudio(); audio.playUiClick(); startNewRun((runSeed + 97) | 0); });
  dom.btnGoRestart.addEventListener("click", () => { unlockAudio(); startNewRun((runSeed + 97) | 0); });

  startNewRun(1337);

  let prevTime = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - prevTime) / 1000);
    prevTime = now;

    const panSpeed = 380 / renderer.camera.zoom;
    if (keys.has("KeyW") || keys.has("ArrowUp"))    renderer.camera.y -= panSpeed * dt;
    if (keys.has("KeyS") || keys.has("ArrowDown"))  renderer.camera.y += panSpeed * dt;
    if (keys.has("KeyA") || keys.has("ArrowLeft"))  renderer.camera.x -= panSpeed * dt;
    if (keys.has("KeyD") || keys.has("ArrowRight")) renderer.camera.x += panSpeed * dt;

    let needOverlayRefresh = false;
    for (let i = activeTracers.length - 1; i >= 0; i--) {
      activeTracers[i].age += dt;
      needOverlayRefresh = true;
      if (activeTracers[i].age >= activeTracers[i].dur) {
        activeTracers.splice(i, 1);
      }
    }

    const playerId = bridge.readHdr(LAYOUT.HDR_PLAYER_ID);
    let playerFinishedStep = false;
    for (const [id, tw] of entityTweens) {
      tw.t = Math.min(1, tw.t + dt / tw.duration);
      const isPlayer = id === playerId;
      const chaining =
        isPlayer &&
        bridge.readHdr(LAYOUT.HDR_ACTIVE_PATH_IDX) < bridge.readHdr(LAYOUT.HDR_ACTIVE_PATH_LEN);
      const ease = chaining ? tw.t : tw.t * tw.t * (3 - 2 * tw.t);

      tw.curX = tw.fromX + (tw.toX - tw.fromX) * ease;
      tw.curY = tw.fromY + (tw.toY - tw.fromY) * ease;
      const baseElev = bridge.exports.world_tile_elev(Math.round(tw.curX), Math.round(tw.curY));
      tw.curZ = baseElev + 0.45 + Math.sin(tw.t * Math.PI) * 0.24;

      if (isPlayer) {
        playerVis.x = tw.curX;
        playerVis.y = tw.curY;
        needOverlayRefresh = true;
      }

      if (tw.t >= 1) {
        tw.curX = tw.toX;
        tw.curY = tw.toY;
        tw.curZ = bridge.exports.world_tile_elev(tw.toX, tw.toY) + 0.45;
        applyActiveTweensToGpu();
        entityTweens.delete(id);
        if (isPlayer) {
          playerVis.x = tw.toX;
          playerVis.y = tw.toY;
          playerFinishedStep = true;
        }
      }
    }

    if (entityTweens.size > 0) applyActiveTweensToGpu();

    if (playerFinishedStep && bridge.readHdr(LAYOUT.HDR_TURN_STATE) !== LAYOUT.TURN_GAME_OVER) {
      const hasMore =
        bridge.readHdr(LAYOUT.HDR_ACTIVE_PATH_IDX) < bridge.readHdr(LAYOUT.HDR_ACTIVE_PATH_LEN);
      if (pendingClick) {
        const target = pendingClick;
        pendingClick = null;
        bridge.queueCommand(LAYOUT.CMD_CLICK_TILE, target.tx, target.ty);
        bridge.step();
        handleEvents();
      } else if (hasMore) {
        bridge.queueCommand(LAYOUT.CMD_STEP_PATH);
        bridge.step();
        handleEvents();
      }
    }

    syncDirtyState();
    if (needOverlayRefresh) buildOverlayLines();
    updatePopups(dt);

    const dn = bridge.readDayNight();
    const phase = getTimePhaseInfo(dn);
    const fire = findNearestCampfire(Math.round(playerVis.x), Math.round(playerVis.y));
    renderer.render(now / 1000, isAimingVisual, {
      dayR: phase.dayR, dayG: phase.dayG, dayB: phase.dayB, dayA: phase.dayA,
      torchOn: dn.torchLit, torchX: playerVis.x, torchY: playerVis.y, torchR: 7.0,
      fireOn: fire.found, fireX: fire.x, fireY: fire.y, fireR: 6.2,
    });
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
  appendLog(0, `BOOT ERROR: ${err.message}`, "warn");
});
