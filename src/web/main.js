import { LAYOUT } from "./generated_layout.js";
import { WasmBridge } from "./wasm_bridge.js";
import { IsoRenderer } from "./renderer.js";

const dom = {
  canvas:          document.getElementById("gl-canvas"),
  fxLayer:         document.getElementById("fx-layer"),
  hpText:          document.getElementById("stat-hp"),
  hpFill:          document.getElementById("hp-bar-fill"),
  turn:            document.getElementById("stat-turn"),
  apText:          document.getElementById("stat-ap"),
  apFill:          document.getElementById("ap-bar-fill"),
  apPreview:       document.getElementById("ap-bar-preview"),
  tick:            document.getElementById("stat-tick"),
  kills:           document.getElementById("stat-kills"),
  path:            document.getElementById("stat-path"),
  cursorBadge:     document.getElementById("cursor-badge"),
  gameoverBanner:  document.getElementById("gameover-banner"),
  gameoverSummary: document.getElementById("gameover-summary"),
  logList:         document.getElementById("log-list"),
  btnShoot:        document.getElementById("btn-shoot"),
  btnWait:         document.getElementById("btn-wait"),
  btnEndTurn:      document.getElementById("btn-end-turn"),
  btnCenter:       document.getElementById("btn-center"),
  btnRestart:      document.getElementById("btn-restart"),
  btnGoRestart:    document.getElementById("btn-gameover-restart"),
};

const KIND_NAMES = {
  [LAYOUT.KIND_PLAYER]:    "You",
  [LAYOUT.KIND_SCAVENGER]: "Scavenger",
  [LAYOUT.KIND_SCOUT]:     "Raider Scout",
  [LAYOUT.KIND_BRUTE]:     "Brute",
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

async function boot() {
  const bridge = await WasmBridge.load("/build/game.wasm");
  const renderer = new IsoRenderer(dom.canvas);

  let runSeed = 1337;
  let shootMode = false;
  let pendingClick = null;
  let mouseOnCanvas = false;
  let lastPreview = { len: 0, totalCost: 0, reachable: false, steps: [] };

  // Active smooth walk tweens keyed by entity_id (player = 1, NPCs >= 2)
  const entityTweens = new Map();
  // Active visual combat tracers / slashes: { x0, y0, x1, y1, r, g, b, age, dur }
  const activeTracers = [];

  const playerVis = { x: 32, y: 32 };

  function spawnFloatText(tx, ty, text, className) {
    const pos = renderer.tileToScreen(tx, ty);
    const el = document.createElement("div");
    el.className = `float-text ${className}`;
    el.textContent = text;
    el.style.left = `${pos.x}px`;
    el.style.top = `${pos.y - 26 * renderer.camera.zoom}px`;
    dom.fxLayer.appendChild(el);
    el.addEventListener("animationend", () => el.remove(), { once: true });
  }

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
    pendingClick = null;
    setShootMode(false);
    dom.gameoverBanner.classList.add("hidden");
    dom.logList.innerHTML = "";

    const px = bridge.readHdr(LAYOUT.HDR_PLAYER_X);
    const py = bridge.readHdr(LAYOUT.HDR_PLAYER_Y);
    playerVis.x = px;
    playerVis.y = py;
    renderer.centerOnTile(px, py);

    appendLog(0, "Fog of War active. Hostiles prowl the ruins—click enemies to fight, or press F to aim.");
    syncDirtyState();
  }

  function buildOverlayLines() {
    const segs = [];
    const ap = bridge.readHdr(LAYOUT.HDR_PLAYER_AP);
    const hx = bridge.readHdr(LAYOUT.HDR_HOVER_X);
    const hy = bridge.readHdr(LAYOUT.HDR_HOVER_Y);
    const hoverEntId = bridge.readHdr(LAYOUT.HDR_HOVER_ENTITY);
    const hasLos = bridge.readHdr(LAYOUT.HDR_HOVER_LOS) !== 0;
    const hitChance = bridge.readHdr(LAYOUT.HDR_HOVER_HIT_CHANCE);
    const inBounds = hx >= 0 && hx < LAYOUT.WORLD_W && hy >= 0 && hy < LAYOUT.WORLD_H;

    // 1. Targeting laser line (in Shoot Mode, OR when hovering a visible hostile!)
    const aiming = inBounds && (shootMode || hoverEntId > 1);
    if (aiming) {
      const dist = Math.max(
        Math.abs(hx - bridge.readHdr(LAYOUT.HDR_PLAYER_X)),
        Math.abs(hy - bridge.readHdr(LAYOUT.HDR_PLAYER_Y))
      );
      const validShot = hasLos && dist > 0 && dist <= LAYOUT.RANGED_MAX_RANGE;
      segs.push({
        x0: playerVis.x,
        y0: playerVis.y,
        x1: hx,
        y1: hy,
        r: validShot ? 1.0 : 0.92,
        g: validShot ? (hitChance >= 70 ? 0.42 : 0.65) : 0.18,
        b: validShot ? 0.30 : 0.22,
        a: validShot ? 0.88 : 0.45,
      });
    } else if (lastPreview.len > 0) {
      // 2. Normal A* hover path line (cyan = this turn, amber = next turns)
      let prevX = playerVis.x;
      let prevY = playerVis.y;
      for (let i = 0; i < lastPreview.steps.length; i++) {
        const s = lastPreview.steps[i];
        const thisTurn = s.cumCost <= ap;
        segs.push({
          x0: prevX,
          y0: prevY,
          x1: s.x,
          y1: s.y,
          r: thisTurn ? 0.25 : 0.98,
          g: thisTurn ? 0.94 : 0.62,
          b: thisTurn ? 0.90 : 0.20,
          a: thisTurn ? 0.92 : 0.78,
        });
        prevX = s.x;
        prevY = s.y;
      }
    }

    // 3. Active projectile tracer bolts & melee slash arcs
    for (const tr of activeTracers) {
      const p = Math.min(1, tr.age / tr.dur);
      const alpha = (1 - p) * 0.98;
      // Short streaking bolt head moving along (x0,y0) -> (x1,y1)
      const headT = Math.min(1, p * 1.45);
      const tailT = Math.max(0, headT - 0.45);
      segs.push({
        x0: tr.x0 + (tr.x1 - tr.x0) * tailT,
        y0: tr.y0 + (tr.y1 - tr.y0) * tailT,
        x1: tr.x0 + (tr.x1 - tr.x0) * headT,
        y1: tr.y0 + (tr.y1 - tr.y0) * headT,
        r: tr.r,
        g: tr.g,
        b: tr.b,
        a: alpha,
      });
    }

    renderer.uploadOverlayLines(segs);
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

    // Hostile target or explicit Shoot Mode readout
    if (hoverEntId > 1 || shootMode) {
      const ent = hoverEntId > 1 ? bridge.readEntity(hoverEntId) : null;
      const name = ent ? (KIND_NAMES[ent.kind] || "Hostile") : "Tile";
      const hpTag = ent ? ` (${ent.hp}/${ent.maxHp} HP)` : "";

      if (!shootMode && ent && dist <= 1) {
        const spend = Math.min(ap, LAYOUT.COST_MELEE_AP);
        dom.apPreview.style.left = `${((ap - spend) / Math.max(1, maxAp)) * 100}%`;
        dom.apPreview.style.width = `${(spend / Math.max(1, maxAp)) * 100}%`;
        dom.path.textContent = `Melee ${name}${hpTag} · ${LAYOUT.COST_MELEE_AP} AP (${hitChance}%)`;
        dom.path.className = "blocked";
        if (mouseOnCanvas) {
          dom.cursorBadge.textContent = `Melee ${name}${hpTag} · ${LAYOUT.COST_MELEE_AP} AP (${hitChance}%)`;
          dom.cursorBadge.className = "cursor-badge combat";
        }
        return;
      }

      if (hasLos && dist > 0 && dist <= LAYOUT.RANGED_MAX_RANGE) {
        const spend = Math.min(ap, LAYOUT.COST_RANGED_AP);
        dom.apPreview.style.left = `${((ap - spend) / Math.max(1, maxAp)) * 100}%`;
        dom.apPreview.style.width = `${(spend / Math.max(1, maxAp)) * 100}%`;
        dom.path.textContent = `Shoot ${name}${hpTag} · ${LAYOUT.COST_RANGED_AP} AP (${hitChance}%)`;
        dom.path.className = "blocked";
        if (mouseOnCanvas) {
          dom.cursorBadge.textContent = `Shoot ${name}${hpTag} · ${LAYOUT.COST_RANGED_AP} AP (${hitChance}%)`;
          dom.cursorBadge.className = "cursor-badge combat";
        }
      } else {
        dom.apPreview.style.width = "0%";
        const reason = dist > LAYOUT.RANGED_MAX_RANGE ? "Out of range" : (dist === 0 ? "Self" : "No LOS");
        dom.path.textContent = `${name}${hpTag} · ${reason}`;
        dom.path.className = "blocked";
        if (mouseOnCanvas) {
          dom.cursorBadge.textContent = `${name}${hpTag} · ${reason}`;
          dom.cursorBadge.className = "cursor-badge blocked";
        }
      }
      return;
    }

    // Standard movement path preview
    if (lastPreview.reachable && lastPreview.len > 0 && maxAp > 0) {
      const spend = Math.min(ap, lastPreview.totalCost);
      dom.apPreview.style.left = `${((ap - spend) / maxAp) * 100}%`;
      dom.apPreview.style.width = `${(spend / maxAp) * 100}%`;
    } else {
      dom.apPreview.style.width = "0%";
    }

    if (!lastPreview.reachable) {
      dom.path.textContent = "Blocked / Unseen";
      dom.path.className = "blocked";
      if (mouseOnCanvas) {
        dom.cursorBadge.textContent = "Blocked";
        dom.cursorBadge.className = "cursor-badge blocked";
      }
      return;
    }

    if (lastPreview.len === 0) {
      dom.path.textContent = "Current tile";
      dom.path.className = "ok";
      dom.cursorBadge.classList.add("hidden");
      return;
    }

    let stepsThisTurn = 0;
    for (const s of lastPreview.steps) {
      if (s.cumCost <= ap) stepsThisTurn++;
      else break;
    }

    if (lastPreview.totalCost <= ap) {
      dom.path.textContent = `${lastPreview.len} tiles · ${lastPreview.totalCost} AP`;
      dom.path.className = "ok";
      if (mouseOnCanvas) {
        dom.cursorBadge.textContent = `${lastPreview.totalCost} AP (${lastPreview.len}t)`;
        dom.cursorBadge.className = "cursor-badge ok";
      }
    } else {
      const totalTurns = 1 + Math.ceil((lastPreview.totalCost - ap) / Math.max(1, maxAp));
      dom.path.textContent = `${lastPreview.len} tiles · ${lastPreview.totalCost} AP (${totalTurns}T)`;
      dom.path.className = "multi";
      if (mouseOnCanvas) {
        dom.cursorBadge.textContent = `${lastPreview.totalCost} AP · ${stepsThisTurn}/${lastPreview.len} this turn`;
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
          fromX: ev.x0,
          fromY: ev.y0,
          toX: ev.x1,
          toY: ev.y1,
          curX: ev.x0,
          curY: ev.y0,
          curZ: 0.45,
          t: 0,
          duration: STEP_TWEEN_SEC,
        });
        if (ev.actorId === playerId) {
          playerVis.x = ev.x0;
          playerVis.y = ev.y0;
        }
      } else if (ev.type === LAYOUT.EVT_DANGER_SPOTTED) {
        const name = KIND_NAMES[ev.value] || "Hostile";
        pendingClick = null;
        appendLog(tick, `DANGER! Spotted ${name} at (${ev.x0}, ${ev.y0}) — auto-walk halted.`, "warn");
        spawnFloatText(ev.x0, ev.y0, "SPOTTED!", "alert");
      } else if (ev.type === LAYOUT.EVT_MELEE_ATTACK) {
        const isPlayer = ev.actorId === playerId;
        activeTracers.push({
          x0: ev.x0, y0: ev.y0, x1: ev.x1, y1: ev.y1,
          r: isPlayer ? 0.55 : 1.0,
          g: isPlayer ? 0.96 : 0.30,
          b: isPlayer ? 1.0 : 0.25,
          age: 0, dur: 0.14,
        });
        if (ev.value > 0) {
          if (isPlayer) {
            appendLog(tick, `You strike hostile for ${ev.value} melee damage!`, "good");
            spawnFloatText(ev.x1, ev.y1, `-${ev.value}`, "dmg-enemy");
          } else {
            appendLog(tick, `Hostile strikes you for ${ev.value} damage!`, "combat");
            spawnFloatText(ev.x1, ev.y1, `-${ev.value}`, "dmg-player");
          }
        } else {
          appendLog(tick, isPlayer ? "Your melee strike misses!" : "Hostile swings and misses!");
          spawnFloatText(ev.x1, ev.y1, "MISS", "miss");
        }
      } else if (ev.type === LAYOUT.EVT_RANGED_SHOT) {
        activeTracers.push({
          x0: ev.x0, y0: ev.y0, x1: ev.x1, y1: ev.y1,
          r: 1.0, g: 0.88, b: 0.38,
          age: 0, dur: TRACER_DURATION_SEC,
        });
        if (ev.flags > 0 && ev.value > 0) {
          appendLog(tick, `Ranged shot hits for ${ev.value} damage!`, "good");
          spawnFloatText(ev.x1, ev.y1, `-${ev.value}`, "dmg-enemy");
        } else if (ev.flags > 0) {
          appendLog(tick, "Ranged shot misses the target!");
          spawnFloatText(ev.x1, ev.y1, "MISS", "miss");
        } else {
          appendLog(tick, `Fired a shot at (${ev.x1}, ${ev.y1}).`);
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
          appendLog(tick, `${name} defeated!`, "good");
          spawnFloatText(ev.x0, ev.y0, "DEFEATED!", "kill");
        }
      } else if (ev.type === LAYOUT.EVT_TURN_ENDED) {
        appendLog(tick, `Turn ${ev.x1} — AP refilled (${ev.y1}).`);
      } else if (ev.type === LAYOUT.EVT_WAITED) {
        appendLog(tick, `Waited (${ev.value} AP).`);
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
      const { data, count } = bridge.getRenderSlice();
      renderer.uploadInstances(data, count);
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
      dom.tick.textContent = String(bridge.readHdr(LAYOUT.HDR_WORLD_TICK));
      dom.kills.textContent = String(bridge.readHdr(LAYOUT.HDR_KILLS));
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

  function dispatchWait() {
    if (entityTweens.has(bridge.readHdr(LAYOUT.HDR_PLAYER_ID))) return;
    bridge.queueCommand(LAYOUT.CMD_WAIT);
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
    } else if (e.code === "KeyC") {
      renderer.centerOnTile(playerVis.x, playerVis.y);
    } else if (e.code === "KeyR") {
      startNewRun((runSeed + 97) | 0);
    } else if (e.code === "Escape") {
      setShootMode(false);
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

  dom.btnShoot.addEventListener("click", () => setShootMode(!shootMode));
  dom.btnWait.addEventListener("click", dispatchWait);
  dom.btnEndTurn.addEventListener("click", dispatchEndTurn);
  dom.btnCenter.addEventListener("click", () => renderer.centerOnTile(playerVis.x, playerVis.y));
  dom.btnRestart.addEventListener("click", () => startNewRun((runSeed + 97) | 0));
  dom.btnGoRestart.addEventListener("click", () => startNewRun((runSeed + 97) | 0));

  startNewRun(1337);

  let prevTime = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - prevTime) / 1000);
    prevTime = now;

    // Camera pan
    const panSpeed = 380 / renderer.camera.zoom;
    if (keys.has("KeyW") || keys.has("ArrowUp"))    renderer.camera.y -= panSpeed * dt;
    if (keys.has("KeyS") || keys.has("ArrowDown"))  renderer.camera.y += panSpeed * dt;
    if (keys.has("KeyA") || keys.has("ArrowLeft"))  renderer.camera.x -= panSpeed * dt;
    if (keys.has("KeyD") || keys.has("ArrowRight")) renderer.camera.x += panSpeed * dt;

    // Advance combat tracer VFX
    let needOverlayRefresh = false;
    for (let i = activeTracers.length - 1; i >= 0; i--) {
      activeTracers[i].age += dt;
      needOverlayRefresh = true;
      if (activeTracers[i].age >= activeTracers[i].dur) {
        activeTracers.splice(i, 1);
      }
    }

    // Advance smooth walk tweens for player + visible NPCs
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

    if (entityTweens.size > 0) {
      applyActiveTweensToGpu();
    }

    // Chain next walk step once player finishes the current 1-tile tween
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
    if (needOverlayRefresh) {
      buildOverlayLines();
    }
    renderer.render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
  appendLog(0, `BOOT ERROR: ${err.message}`, "warn");
});
