import { LAYOUT } from "./generated_layout.js";
import { WasmBridge } from "./wasm_bridge.js";
import { IsoRenderer } from "./renderer.js";
import { DrawerUI } from "./ui.js";

const dom = {
  canvas:          document.getElementById("gl-canvas"),
  hitVignette:     document.getElementById("hit-vignette"),
  fxLayer:         document.getElementById("fx-layer"),
  hpText:          document.getElementById("stat-hp"),
  hpFill:          document.getElementById("hp-bar-fill"),
  turn:            document.getElementById("stat-turn"),
  apText:          document.getElementById("stat-ap"),
  apFill:          document.getElementById("ap-bar-fill"),
  apPreview:       document.getElementById("ap-bar-preview"),
  carryText:       document.getElementById("stat-carry"),
  kills:           document.getElementById("stat-kills"),
  path:            document.getElementById("stat-path"),
  cursorBadge:     document.getElementById("cursor-badge"),
  gameoverBanner:  document.getElementById("gameover-banner"),
  gameoverSummary: document.getElementById("gameover-summary"),
  logList:         document.getElementById("log-list"),
  drawer:          document.getElementById("side-drawer"),
  drawerTitle:     document.getElementById("drawer-title"),
  drawerBody:      document.getElementById("drawer-body"),
  btnDrawerClose:  document.getElementById("btn-drawer-close"),
  proximityPanel:  document.getElementById("proximity-panel"),
  proximityTitle:  document.getElementById("proximity-title"),
  proximityBody:   document.getElementById("proximity-body"),
  btnTakeAll:      document.getElementById("btn-take-all"),
  btnPickup:       document.getElementById("btn-pickup"),
  btnInv:          document.getElementById("btn-inv"),
  btnCraft:        document.getElementById("btn-craft"),
  btnShoot:        document.getElementById("btn-shoot"),
  btnEndTurn:      document.getElementById("btn-end-turn"),
  btnRestart:      document.getElementById("btn-restart"),
  btnGoRestart:    document.getElementById("btn-gameover-restart"),
};

const KIND_NAMES = {
  [LAYOUT.KIND_PLAYER]:    "You",
  [LAYOUT.KIND_SCAVENGER]: "Scavenger",
  [LAYOUT.KIND_SCOUT]:     "Raider Scout",
  [LAYOUT.KIND_BRUTE]:     "Brute",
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

/**
 * Simulate exact turn count & steps-this-turn over A* path steps,
 * accounting for per-tile terrain/diagonal AP costs and turn rollover.
 */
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
  const [bridge, itemsJson, recipesJson] = await Promise.all([
    WasmBridge.load("/build/game.wasm"),
    fetch("/data/items.json", { cache: "no-store" }).then((r) => r.json()),
    fetch("/data/recipes.json", { cache: "no-store" }).then((r) => r.json()),
  ]);

  const itemMap = new Map(itemsJson.map((it) => [it.id, it]));
  bridge.packGameData(itemsJson, recipesJson);

  const renderer = new IsoRenderer(dom.canvas);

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
      // Punchy pop-in -> crisp readable apex hold -> smooth fade
      const scale = u < 0.14 ? 0.72 + (u / 0.14) * 0.48 : 1.20 - Math.min(0.20, (u - 0.14) * 0.40);
      const riseEase = 1 - Math.pow(1 - Math.min(1, u * 1.35), 2);
      const risePx = (32 + riseEase * 48) * Math.max(0.9, renderer.camera.zoom * 0.85);
      const driftX = p.spreadX * Math.min(1, u * 2.5);
      const opacity = u < 0.74 ? 1.0 : Math.max(0, 1.0 - (u - 0.74) / 0.26);

      p.el.style.transform = `translate(${(screen.x + driftX).toFixed(1)}px, ${(screen.y - risePx).toFixed(1)}px) translate(-50%, -100%) scale(${scale.toFixed(2)})`;
      p.el.style.opacity = opacity.toFixed(2);
    }
  }

  const drawerUI = new DrawerUI(dom, itemMap, recipesJson, (action, id) => {
    if (action === "pickup") bridge.queueCommand(LAYOUT.CMD_PICKUP_ITEM, id);
    else if (action === "pickup_all") bridge.queueCommand(LAYOUT.CMD_PICKUP_ALL);
    else if (action === "drop") bridge.queueCommand(LAYOUT.CMD_DROP_ITEM, id);
    else if (action === "equip") bridge.queueCommand(LAYOUT.CMD_EQUIP_ITEM, id);
    else if (action === "use") bridge.queueCommand(LAYOUT.CMD_USE_ITEM, id);
    else if (action === "stash") bridge.queueCommand(LAYOUT.CMD_STASH_ITEM, id);
    else if (action === "craft") bridge.queueCommand(LAYOUT.CMD_CRAFT_RECIPE, id);
    else return;
    bridge.step();
    handleEvents();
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

    appendLog(0, "Explore the ruins: Road 75 AP · Grass 105 AP · Mud 180 AP. Loot fallen bodies (G), Inventory (I), Craft (B).");
    syncDirtyState();
  }

  function getActiveCombatAp() {
    const eqMelee = bridge.readHdr(LAYOUT.HDR_EQ_MELEE_ITEM);
    const eqRanged = bridge.readHdr(LAYOUT.HDR_EQ_RANGED_ITEM);
    const items = bridge.readAllItems();
    const mItem = items.find((i) => i.id === eqMelee);
    const rItem = items.find((i) => i.id === eqRanged);
    const mDef = mItem ? itemMap.get(mItem.defId) : null;
    const rDef = rItem ? itemMap.get(rItem.defId) : null;
    return {
      meleeAp: mDef?.apCost || LAYOUT.COST_MELEE_AP,
      rangedAp: rDef?.apCost || LAYOUT.COST_RANGED_AP,
      rangedRange: rDef?.range || LAYOUT.RANGED_MAX_RANGE,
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
      // Ground-plane world-space path trail with cumulative tile distance for marching chevrons
      let prevX = playerVis.x;
      let prevY = playerVis.y;
      let cumDist = 0;
      for (let i = 0; i < lastPreview.steps.length; i++) {
        const s = lastPreview.steps[i];
        const segLen = Math.hypot(s.x - prevX, s.y - prevY);
        const thisTurn = s.cumCost <= ap;
        groundSegs.push({
          x0: prevX, y0: prevY, x1: s.x, y1: s.y,
          // Earthy weathered-teal for this turn; warm sandstone-amber for future turns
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

  function syncHoverAndOverlay() {
    lastPreview = bridge.readPreviewPath();
    const ap = bridge.readHdr(LAYOUT.HDR_PLAYER_AP);
    const maxAp = bridge.readHdr(LAYOUT.HDR_PLAYER_MAX_AP);
    const px = bridge.readHdr(LAYOUT.HDR_PLAYER_X);
    const py = bridge.readHdr(LAYOUT.HDR_PLAYER_Y);
    const hx = bridge.readHdr(LAYOUT.HDR_HOVER_X);
    const hy = bridge.readHdr(LAYOUT.HDR_HOVER_Y);
    const hoverEntId = bridge.readHdr(LAYOUT.HDR_HOVER_ENTITY);
    const hasLos = bridge.readHdr(LAYOUT.HDR_HOVER_LOS) !== 0;
    const hitChance = bridge.readHdr(LAYOUT.HDR_HOVER_HIT_CHANCE);
    const terrainId = bridge.readHdr(LAYOUT.HDR_HOVER_TERRAIN);
    const tileCost = bridge.readHdr(LAYOUT.HDR_HOVER_MOVE_COST);
    const wallId = bridge.readHdr(LAYOUT.HDR_HOVER_WALL);
    const inBounds = hx >= 0 && hx < LAYOUT.WORLD_W && hy >= 0 && hy < LAYOUT.WORLD_H;

    buildOverlayLines();

    if (!inBounds) {
      dom.path.textContent = "—";
      dom.path.className = "";
      dom.apPreview.style.width = "0%";
      dom.cursorBadge.classList.add("hidden");
      return;
    }

    const dist = Math.max(Math.abs(hx - px), Math.abs(hy - py));
    const { meleeAp, rangedAp, rangedRange } = getActiveCombatAp();

    if (hoverEntId > 1 || shootMode) {
      const ent = hoverEntId > 1 ? bridge.readEntity(hoverEntId) : null;
      const name = ent ? (KIND_NAMES[ent.kind] || "Hostile") : "Tile";
      const hpTag = ent ? ` (${ent.hp}/${ent.maxHp} HP)` : "";

      if (!shootMode && ent && dist <= 1) {
        const spend = Math.min(ap, meleeAp);
        dom.apPreview.style.left = `${((ap - spend) / Math.max(1, maxAp)) * 100}%`;
        dom.apPreview.style.width = `${(spend / Math.max(1, maxAp)) * 100}%`;
        dom.path.textContent = `Melee ${name}${hpTag} · ${meleeAp} AP · ${hitChance}% hit`;
        dom.path.className = "blocked";
        if (mouseOnCanvas) {
          dom.cursorBadge.textContent = `Melee ${name}${hpTag} · ${hitChance}% hit (${meleeAp} AP)`;
          dom.cursorBadge.className = "cursor-badge combat";
        }
        return;
      }

      if (hasLos && dist > 0 && dist <= rangedRange) {
        const spend = Math.min(ap, rangedAp);
        dom.apPreview.style.left = `${((ap - spend) / Math.max(1, maxAp)) * 100}%`;
        dom.apPreview.style.width = `${(spend / Math.max(1, maxAp)) * 100}%`;
        dom.path.textContent = `Shoot ${name}${hpTag} · ${rangedAp} AP · ${hitChance}% hit`;
        dom.path.className = "blocked";
        if (mouseOnCanvas) {
          dom.cursorBadge.textContent = `Shoot ${name}${hpTag} · ${hitChance}% hit (${rangedAp} AP)`;
          dom.cursorBadge.className = "cursor-badge combat";
        }
      } else {
        dom.apPreview.style.width = "0%";
        const reason = dist > rangedRange ? "Out of range" : (dist === 0 ? "Self" : "No LOS");
        dom.path.textContent = `${name}${hpTag} · ${reason}`;
        dom.path.className = "blocked";
        if (mouseOnCanvas) {
          dom.cursorBadge.textContent = `${name}${hpTag} · ${reason}`;
          dom.cursorBadge.className = "cursor-badge blocked";
        }
      }
      return;
    }

    const terrainLabel = terrainId >= 0 ? (TERRAIN_NAMES[terrainId] || "") : "";
    const terrainSuffix = terrainLabel && tileCost > 0 ? ` · ${terrainLabel} (${tileCost} AP)` : (terrainLabel ? ` · ${terrainLabel}` : "");

    if (lastPreview.reachable && lastPreview.len > 0 && maxAp > 0) {
      const spend = Math.min(ap, lastPreview.totalCost);
      dom.apPreview.style.left = `${((ap - spend) / maxAp) * 100}%`;
      dom.apPreview.style.width = `${(spend / maxAp) * 100}%`;
    } else {
      dom.apPreview.style.width = "0%";
    }

    if (!lastPreview.reachable) {
      if (wallId === LAYOUT.WALL_TREE) {
        const msg = dist <= 1
          ? `Pine Tree · Click to chop (${LAYOUT.COST_CHOP_AP} AP · +Wood)`
          : `Pine Tree · Walk adjacent to chop for Wood`;
        dom.path.textContent = msg;
        dom.path.className = "ok";
        if (mouseOnCanvas) {
          dom.cursorBadge.textContent = msg;
          dom.cursorBadge.className = "cursor-badge ok";
        }
        return;
      }
      dom.path.textContent = terrainLabel ? `Blocked (${terrainLabel})` : "Unseen / Blocked";
      dom.path.className = "blocked";
      if (mouseOnCanvas) {
        dom.cursorBadge.textContent = terrainLabel ? `Blocked · ${terrainLabel}` : "Blocked";
        dom.cursorBadge.className = "cursor-badge blocked";
      }
      return;
    }

    if (lastPreview.len === 0) {
      dom.path.textContent = `Standing${terrainSuffix}`;
      dom.path.className = "ok";
      dom.cursorBadge.classList.add("hidden");
      return;
    }

    const { turns, stepsThisTurn } = simulatePathTurns(lastPreview.steps, ap, maxAp);
    const turnWord = turns === 1 ? "1 turn" : `${turns} turns`;

    if (turns === 1) {
      dom.path.textContent = `${turnWord} · ${lastPreview.totalCost} AP (${lastPreview.len}t)${terrainSuffix}`;
      dom.path.className = "ok";
      if (mouseOnCanvas) {
        dom.cursorBadge.textContent = `${turnWord} · ${lastPreview.totalCost} AP${terrainSuffix}`;
        dom.cursorBadge.className = "cursor-badge ok";
      }
    } else {
      dom.path.textContent = `${turnWord} · ${lastPreview.totalCost} AP (${lastPreview.len}t)${terrainSuffix}`;
      dom.path.className = "multi";
      if (mouseOnCanvas) {
        dom.cursorBadge.textContent = `${turnWord} · ${lastPreview.totalCost} AP (${stepsThisTurn}/${lastPreview.len} now)${terrainSuffix}`;
        dom.cursorBadge.className = "cursor-badge multi";
      }
    }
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
        if (ev.actorId === playerId) {
          playerVis.x = ev.x0;
          playerVis.y = ev.y0;
        }
      } else if (ev.type === LAYOUT.EVT_DANGER_SPOTTED) {
        const name = KIND_NAMES[ev.value] || "Hostile";
        pendingClick = null;
        appendLog(tick, `DANGER! Spotted ${name} at (${ev.x0}, ${ev.y0}) — walk halted.`, "warn");
        spawnPopup(ev.x0, ev.y0, "SPOTTED!", "alert", 1.3);
      } else if (ev.type === LAYOUT.EVT_MELEE_ATTACK) {
        const isPlayer = ev.actorId === playerId;
        const hitChance = (ev.flags >>> 16) & 0xFFFF;
        activeTracers.push({
          x0: ev.x0, y0: ev.y0, x1: ev.x1, y1: ev.y1,
          r: isPlayer ? 0.55 : 1.0, g: isPlayer ? 0.96 : 0.30, b: isPlayer ? 1.0 : 0.25,
          age: 0, dur: 0.14,
        });
        if (ev.value > 0) {
          if (isPlayer) {
            appendLog(tick, `Melee hit for ${ev.value} dmg (${hitChance}% hit)!`, "good");
            spawnPopup(ev.x1, ev.y1, `-${ev.value} (${hitChance}%)`, "dmg-enemy", 1.4);
          } else {
            appendLog(tick, `Hostile hits you for ${ev.value} dmg (${hitChance}% hit)!`, "combat");
            spawnPopup(ev.x1, ev.y1, `-${ev.value} (${hitChance}%)`, "dmg-player", 1.45);
            flashDamageVignette();
          }
        } else {
          appendLog(tick, isPlayer ? `Melee strike missed (${hitChance}% hit)!` : `Hostile missed (${hitChance}% hit)!`);
          spawnPopup(ev.x1, ev.y1, `MISS (${hitChance}%)`, "miss", 1.1);
        }
      } else if (ev.type === LAYOUT.EVT_RANGED_SHOT) {
        const hitChance = (ev.flags >>> 16) & 0xFFFF;
        const targetId = ev.flags & 0xFFFF;
        const hitEntity = targetId > 0 && targetId !== 0xFFFF;
        activeTracers.push({
          x0: ev.x0, y0: ev.y0, x1: ev.x1, y1: ev.y1,
          r: 1.0, g: 0.88, b: 0.38, age: 0, dur: TRACER_DURATION_SEC,
        });
        if (hitEntity && ev.value > 0) {
          appendLog(tick, `Ranged hit for ${ev.value} dmg (${hitChance}% hit)!`, "good");
          spawnPopup(ev.x1, ev.y1, `-${ev.value} (${hitChance}%)`, "dmg-enemy", 1.4);
        } else if (hitEntity) {
          appendLog(tick, `Ranged shot missed (${hitChance}% hit)!`);
          spawnPopup(ev.x1, ev.y1, `MISS (${hitChance}%)`, "miss", 1.1);
        } else {
          appendLog(tick, `Fired shot at (${ev.x1}, ${ev.y1}).`);
        }
      } else if (ev.type === LAYOUT.EVT_ENTITY_DIED) {
        entityTweens.delete(ev.actorId);
        if (ev.actorId === playerId) {
          appendLog(tick, "You were slain in the ruins.", "combat");
          const turns = bridge.readHdr(LAYOUT.HDR_TURN_NUMBER);
          const kills = bridge.readHdr(LAYOUT.HDR_KILLS);
          dom.gameoverSummary.textContent = `Survived ${turns} turns · ${kills} hostiles defeated.`;
          dom.gameoverBanner.classList.remove("hidden");
        } else {
          const name = KIND_NAMES[ev.value] || "Hostile";
          appendLog(tick, `${name} slain! Walk over their body to loot it (G / I).`, "good");
          spawnPopup(ev.x0, ev.y0, "KILL!", "kill", 1.45);
        }
      } else if (ev.type === LAYOUT.EVT_ITEM_PICKED) {
        const def = itemMap.get(ev.value);
        const name = def ? def.name : `Item #${ev.value}`;
        const qty = Math.max(1, (ev.flags >>> 16) & 0xFFFF);
        const fromCorpse = (ev.flags & 1) !== 0;
        const qtyStr = qty > 1 ? ` ×${qty}` : "";
        appendLog(tick, `${fromCorpse ? "Looted" : "Picked up"} ${name}${qtyStr}.`, "good");
        spawnPopup(ev.x0, ev.y0, `+${name}${qtyStr}`, "loot", 1.2);
      } else if (ev.type === LAYOUT.EVT_ITEM_EQUIPPED) {
        const def = itemMap.get(ev.value);
        appendLog(tick, `Equipped ${def ? def.name : "gear"}.`);
      } else if (ev.type === LAYOUT.EVT_HEAL) {
        const def = itemMap.get(ev.flags);
        appendLog(tick, `Used ${def ? def.name : "medical item"} (+${ev.value} HP).`, "good");
        spawnPopup(ev.x0, ev.y0, `+${ev.value} HP`, "heal", 1.3);
      } else if (ev.type === LAYOUT.EVT_CRAFTED) {
        const def = itemMap.get(ev.value);
        const name = def ? def.name : "Item";
        appendLog(tick, `Crafted ${name}!`, "good");
        spawnPopup(ev.x0, ev.y0, `CRAFTED: ${name}`, "heal", 1.35);
      } else if (ev.type === LAYOUT.EVT_TREE_CHOPPED) {
        const pocketed = (ev.flags >>> 16) & 0xFFFF;
        const dropped = ev.flags & 0xFFFF;
        if (dropped === 0) {
          appendLog(tick, `Felled Pine Tree (+${pocketed} Wooden Branch added to pockets).`, "good");
          spawnPopup(ev.x0, ev.y0, `+${pocketed} Wood`, "loot", 1.25);
        } else if (pocketed > 0) {
          appendLog(tick, `Felled Pine Tree: +${pocketed} Wood pocketed, ${dropped} dropped on ground (carry cap full).`, "warn");
          spawnPopup(ev.x0, ev.y0, `+${pocketed} Wood (${dropped} dropped)`, "alert", 1.4);
        } else {
          appendLog(tick, `Felled Pine Tree: ${dropped} Wooden Branch dropped on ground — carry weight full!`, "warn");
          spawnPopup(ev.x0, ev.y0, `${dropped} Wood dropped (full!)`, "alert", 1.45);
        }
      } else if (ev.type === LAYOUT.EVT_OVERBURDENED) {
        appendLog(tick, `Too heavy (${ev.value}w) — equip a Canvas Backpack or drop gear!`, "warn");
      } else if (ev.type === LAYOUT.EVT_TURN_ENDED) {
        appendLog(tick, `Turn ${ev.x1} — AP refilled (${ev.y1}).`);
      } else if (ev.type === LAYOUT.EVT_PATH_BLOCKED) {
        appendLog(tick, `Cannot reach (${ev.x1}, ${ev.y1}).`, "warn");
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
      const ap = bridge.readHdr(LAYOUT.HDR_PLAYER_AP);
      const maxAp = bridge.readHdr(LAYOUT.HDR_PLAYER_MAX_AP);

      dom.hpText.textContent = `${hp} / ${maxHp}`;
      dom.hpFill.style.width = `${Math.max(0, Math.min(100, (hp / Math.max(1, maxHp)) * 100))}%`;
      dom.turn.textContent = String(bridge.readHdr(LAYOUT.HDR_TURN_NUMBER));
      dom.apText.textContent = `${ap} / ${maxAp}`;
      dom.apFill.style.width = `${Math.max(0, Math.min(100, (ap / Math.max(1, maxAp)) * 100))}%`;
      dom.kills.textContent = String(bridge.readHdr(LAYOUT.HDR_KILLS));
    }

    if (dirty & (LAYOUT.DIRTY_INVENTORY | LAYOUT.DIRTY_HEADER)) {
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

  // Input handlers
  const keys = new Set();
  let dragging = false;
  let lastMouseX = 0;
  let lastMouseY = 0;

  window.addEventListener("resize", () => renderer.resize());
  window.addEventListener("keydown", (e) => {
    keys.add(e.code);
    if (e.code === "Space") {
      e.preventDefault();
      dispatchEndTurn();
    } else if (e.code === "KeyF") {
      setShootMode(!shootMode);
    } else if (e.code === "KeyG") {
      dispatchQuickPickup();
    } else if (e.code === "KeyI") {
      drawerUI.toggleTab("inventory");
      drawerUI.render(bridge);
    } else if (e.code === "KeyB") {
      drawerUI.toggleTab("crafting");
      drawerUI.render(bridge);
    } else if (e.code === "KeyC") {
      renderer.centerOnTile(playerVis.x, playerVis.y);
    } else if (e.code === "KeyR") {
      startNewRun((runSeed + 97) | 0);
    } else if (e.code === "Escape") {
      setShootMode(false);
      drawerUI.close();
      pendingClick = null;
      bridge.queueCommand(LAYOUT.CMD_CANCEL_PATH);
      bridge.step();
    }
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));

  dom.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  dom.canvas.addEventListener("mouseleave", () => {
    mouseOnCanvas = false;
    dom.cursorBadge.classList.add("hidden");
  });

  dom.canvas.addEventListener("mousedown", (e) => {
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
    dom.cursorBadge.style.left = `${e.clientX}px`;
    dom.cursorBadge.style.top = `${e.clientY}px`;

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
      dom.cursorBadge.classList.add("hidden");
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

  dom.btnPickup.addEventListener("click", dispatchQuickPickup);
  dom.btnInv.addEventListener("click", () => { drawerUI.toggleTab("inventory"); drawerUI.render(bridge); });
  dom.btnCraft.addEventListener("click", () => { drawerUI.toggleTab("crafting"); drawerUI.render(bridge); });
  dom.btnDrawerClose.addEventListener("click", () => drawerUI.close());
  dom.btnShoot.addEventListener("click", () => setShootMode(!shootMode));
  dom.btnEndTurn.addEventListener("click", dispatchEndTurn);
  dom.btnRestart.addEventListener("click", () => startNewRun((runSeed + 97) | 0));
  dom.btnGoRestart.addEventListener("click", () => startNewRun((runSeed + 97) | 0));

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
      tw.curZ = 0.45 + Math.sin(tw.t * Math.PI) * 0.24;

      if (isPlayer) {
        playerVis.x = tw.curX;
        playerVis.y = tw.curY;
        needOverlayRefresh = true;
      }

      if (tw.t >= 1) {
        tw.curX = tw.toX;
        tw.curY = tw.toY;
        tw.curZ = 0.45;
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
    renderer.render(now / 1000, isAimingVisual);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
  appendLog(0, `BOOT ERROR: ${err.message}`, "warn");
});
