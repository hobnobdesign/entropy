import { LAYOUT } from "./generated_layout.js";
import { getItemIconSvg } from "./item_icons.js";

const CORPSE_NAMES = {
  [LAYOUT.KIND_SCAVENGER]: "Scavenger Corpse",
  [LAYOUT.KIND_SCOUT]:     "Raider Scout Corpse",
  [LAYOUT.KIND_BRUTE]:     "Brute Corpse",
  [LAYOUT.KIND_WOLF]:      "Timber Wolf Carcass",
  [LAYOUT.KIND_BOAR]:      "Feral Boar Carcass",
  [LAYOUT.KIND_BEAR]:      "Grizzly Bear Carcass",
  [LAYOUT.KIND_DEER]:      "Forest Deer Carcass",
  [LAYOUT.KIND_HARE]:      "Wild Hare Carcass",
  [LAYOUT.KIND_BISON]:     "Wild Bison Carcass",
};

const STATUS_DEFS = {
  bleeding: {
    id: "bleeding",
    name: "Bleeding",
    cls: "danger",
    icon: `<svg viewBox="0 0 20 20"><path d="M10 2C10 2 4 9 4 13a6 6 0 0 0 12 0c0-4-6-11-6-11z" fill="#ef4d4a" stroke="#300909" stroke-width="1.4"/><path d="M8 12c0 1.4.8 2.5 2 2.5" stroke="#ffb8b8" stroke-width="1.3" fill="none" stroke-linecap="round"/></svg>`,
    effects: "-3 HP every 150 ticks until treated or clotted.",
    summary: "Open wound losing blood rapidly.",
    howToFix: "Open Inventory (I) and use a Clean Bandage or Herbal Salve. Out of bandages? Open Crafting (B) and craft a Clean Bandage from 2× [CLOTH] (Cloth Rags or Animal Hide).",
  },
  starving: {
    id: "starving",
    name: "Starving",
    cls: "danger",
    icon: `<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" fill="#541414" stroke="#ef4d4a" stroke-width="1.6"/><path d="M7 6v8M13 6v8M7 10h6" stroke="#ff9c99" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    effects: "-10% Speed & -2 HP every 150 ticks.",
    summary: "Zero calories left; body is breaking down.",
    howToFix: "Eat Canned Rations, Trail Meal, Roasted Meat, or Wild Herbs from Inventory (I). Hunt Deer/Hares for Raw Meat and roast it beside a Campfire (B -> Build Campfire).",
  },
  hungry: {
    id: "hungry",
    name: "Hungry",
    cls: "warn",
    icon: `<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" fill="#472d0e" stroke="#f79e33" stroke-width="1.5"/><path d="M6 12c1.5-2.5 6.5-2.5 8 0" stroke="#ffd48a" stroke-width="1.6" fill="none" stroke-linecap="round"/><circle cx="7.5" cy="8" r="1" fill="#ffd48a"/><circle cx="12.5" cy="8" r="1" fill="#ffd48a"/></svg>`,
    effects: "Below 20% Food: -10% Movement Speed. Drops to Starving at 0%.",
    summary: "Running low on food reserves.",
    howToFix: "Scavenge General Stores or Farmsteads for Canned Rations, forage Wild Herbs, or hunt wildlife and cook Roasted Meat beside a lit Campfire.",
  },
  dehydrated: {
    id: "dehydrated",
    name: "Dehydrated",
    cls: "danger",
    icon: `<svg viewBox="0 0 20 20"><path d="M10 2C10 2 4 9 4 13a6 6 0 0 0 12 0c0-4-6-11-6-11z" fill="#1b3a54" stroke="#ef4d4a" stroke-width="1.5"/><path d="M7 10l6 6M13 10l-6 6" stroke="#ff8a80" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    effects: "-14% Speed & -3 HP every 150 ticks.",
    summary: "Severe fluid loss! Rapidly fatal if ignored.",
    howToFix: "1. Craft a Water Vessel (B -> 2× [CLOTH] or 1× [METAL]). 2. Stand next to a pond & click water to collect Dirty Pond Water. 3. Build a Campfire (2× [WOOD]) and Purify Water into Clean Water, then Drink it!",
  },
  parched: {
    id: "parched",
    name: "Parched",
    cls: "warn",
    icon: `<svg viewBox="0 0 20 20"><path d="M10 2C10 2 4 9 4 13a6 6 0 0 0 12 0c0-4-6-11-6-11z" fill="#184a6b" stroke="#45d4ff" stroke-width="1.5"/><path d="M7 13h6" stroke="#ffd48a" stroke-width="1.6" stroke-linecap="round"/></svg>`,
    effects: "Below 20% Water: -14% Movement Speed. Drops to Dehydrated at 0%.",
    summary: "Thirst is setting in — find water soon.",
    howToFix: "Drink Clean Water (or Canned Rations / Wild Herbs for a small boost). Craft a Water Vessel, scoop pond water, and boil it at a Campfire.",
  },
  well_fed: {
    id: "well_fed",
    name: "Well-Fed",
    cls: "buff",
    icon: `<svg viewBox="0 0 20 20"><path d="M10 17s-6.5-4-6.5-8.5A3.5 3.5 0 0 1 10 6a3.5 3.5 0 0 1 6.5 2.5C16.5 13 10 17 10 17z" fill="#45d87e" stroke="#0c2e19" stroke-width="1.3"/></svg>`,
    effects: "+5% Movement Speed & +1 HP passive recovery every 150 ticks.",
    summary: "Food & Water are both above 80% with no active bleeding!",
    howToFix: "Maintain Food ≥ 80% and Water ≥ 80% to keep enjoying faster speed and passive healing.",
  },
  night_dark: {
    id: "night_dark",
    name: "Night Darkness",
    cls: "night",
    icon: `<svg viewBox="0 0 20 20"><path d="M13.5 3.5a6.5 6.5 0 1 0 3 11.5A5.5 5.5 0 0 1 13.5 3.5z" fill="#9fb6ff" stroke="#18224a" stroke-width="1.3"/></svg>`,
    effects: "Vision radius reduced (6 tiles instead of 11).",
    summary: "Darkness limits how far you can spot Raiders & Predators.",
    howToFix: "Craft a Lit Torch (B -> 1× [WOOD] + 1× [CLOTH]) and equip it in your Melee slot, or build a Campfire (2× [WOOD]) to restore full 11-tile night vision!",
  },
  torch_lit: {
    id: "torch_lit",
    name: "Torch Lit",
    cls: "fire",
    icon: `<svg viewBox="0 0 20 20"><path d="M6 17l5-8" stroke="#9e6b3b" stroke-width="2.4" stroke-linecap="round"/><path d="M12.5 2.5c2 2.5 3 4 2.2 6.5a3 3 0 0 1-5.2-1c.5-2 1.8-3.5 3-5.5z" fill="#ff8b24"/><circle cx="12" cy="7.5" r="1.4" fill="#ffe66d"/></svg>`,
    effects: "Restores full 11-tile vision at night & casts warm firelight. Burns while equipped.",
    summary: "Illuminating the dark around you.",
    howToFix: "Unequip your Lit Torch during daytime (I -> Unequip) to save its burn durability for future nights!",
  },
  campfire_warmth: {
    id: "campfire_warmth",
    name: "Campfire Nearby",
    cls: "fire",
    icon: `<svg viewBox="0 0 20 20"><path d="M10 2c2.5 3.5 5 6 5 9.5a5 5 0 0 1-10 0c0-2.5 1.5-4.5 2.5-6 0 1.5.8 2.2 1.5 2.2-.8-2.2 0-4 1-5.7z" fill="#ff7c24"/><path d="M10 7.5c1.5 2 2.2 3 2.2 4.5a2.2 2.2 0 0 1-4.4 0c0-1.5 1-2.8 2.2-4.5z" fill="#ffe66d"/></svg>`,
    effects: "Illuminates night darkness & unlocks Purify Water + Roasted Meat in Crafting (B).",
    summary: "Standing beside a warm lit Campfire.",
    howToFix: "Open Crafting (B) while standing within 2 tiles of the fire to boil Dirty Pond Water or cook Raw Meat.",
  },
  heavy_load: {
    id: "heavy_load",
    name: "Nearly Full",
    cls: "warn",
    icon: `<svg viewBox="0 0 20 20"><rect x="4" y="6" width="12" height="11" rx="2" fill="#7a5e36" stroke="#f79e33" stroke-width="1.4"/><path d="M7 6V4.5a3 3 0 0 1 6 0V6" fill="none" stroke="#ffd48a" stroke-width="1.5"/></svg>`,
    effects: "Pockets are ≥ 90% full; heavier pickups will overflow into Backpack or fail.",
    summary: "Running short on pocket space.",
    howToFix: "Equip a Canvas Backpack (gives its own independent 100w container!), click 'To Pack' on items in Inventory (I), or drop unneeded salvage.",
  },
};

/**
 * Tactile Vanilla DOM UI manager:
 *  - Fixed Top-Right Hover Inspector (no cursor-blocking tooltips!)
 *  - Top-Left Status Effect Icon Bar (hover -> Top-Right Inspector, click -> Context/Help Modal!)
 *  - Floating Top Nearby Loot Grid (shifts cleanly left of open right-side windows)
 *  - Right-Side Inventory (3-Slot Loadout + Separate Pocket/Pack Weight Grids + Pinned Inspector with ? Help)
 *  - Independent Crafting & Skill Tree Panels
 */
export class DrawerUI {
  constructor(dom, itemMap, recipes, skillsData, onAction) {
    this.dom = dom;
    this.itemMap = itemMap;
    this.recipes = recipes;
    this.skillsData = skillsData;
    this.onAction = onAction;

    this.invOpen = false;
    this.craftOpen = false;
    this.skillsOpen = false;
    this.proximityVisible = false;
    this.selectedItemId = -1;
    this.uiHoverActive = false;
    this._itemById = new Map();
    this._lastBridge = null;
    this._activeStatuses = [];

    const delegateBtn = (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn || btn.disabled) return;
      if (btn.dataset.action === "help_item") {
        this.openItemContextModal(Number(btn.dataset.id), Number(btn.dataset.def || 0));
        return;
      }
      this.onAction(btn.dataset.action, Number(btn.dataset.id));
    };

    this.dom.invBody.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-action]");
      if (btn && !btn.disabled) {
        if (btn.dataset.action === "help_item") {
          this.openItemContextModal(Number(btn.dataset.id), Number(btn.dataset.def || 0));
          return;
        }
        this.onAction(btn.dataset.action, Number(btn.dataset.id));
        return;
      }
      const tile = e.target.closest("[data-item-id]");
      if (tile) {
        const id = Number(tile.dataset.itemId);
        if (id > 0) {
          this.selectedItemId = id;
          if (this._lastBridge) this.render(this._lastBridge);
        }
      }
    });

    this.dom.invBody.addEventListener("dblclick", (e) => {
      const tile = e.target.closest("[data-item-id]");
      if (!tile) return;
      const id = Number(tile.dataset.itemId);
      const it = this._itemById.get(id);
      if (!it) return;
      const def = this.itemMap.get(it.defId);
      if (!def) return;
      if (def.tags.includes("WEAPON_MELEE") || def.tags.includes("WEAPON_RANGED") || def.tags.includes("CONTAINER")) {
        this.onAction("equip", id);
      } else if (def.tags.includes("CONSUMABLE")) {
        this.onAction("use", id);
      }
    });

    this.dom.proximityBody.addEventListener("click", (e) => {
      const tile = e.target.closest("[data-pickup-id]");
      if (tile) {
        this.uiHoverActive = false;
        this.onAction("pickup", Number(tile.dataset.pickupId));
      }
    });

    this.dom.craftBody.addEventListener("click", delegateBtn);
    this.dom.skillsBody.addEventListener("click", delegateBtn);
    this.dom.btnTakeAll.addEventListener("click", () => {
      this.uiHoverActive = false;
      this.onAction("pickup_all", 0);
    });

    // Status Effect Bar click -> Context/Help Modal; hover -> Fixed Top-Right Inspector!
    this.dom.statusBar.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-status-id]");
      if (chip) this.openStatusContextModal(chip.dataset.statusId);
    });
    this.dom.statusBar.addEventListener("mousemove", (e) => {
      const chip = e.target.closest("[data-status-id]");
      if (!chip) return;
      const st = STATUS_DEFS[chip.dataset.statusId];
      if (!st) return;
      this.uiHoverActive = true;
      this.setHoverInspectorHtml(`
        <div class="hi-head">
          ${st.icon}
          <div>
            <div class="hi-title">${st.name}</div>
            <div class="hi-sub">${st.summary}</div>
          </div>
        </div>
        <div class="hi-desc">${st.effects}</div>
        <div class="hi-hint">Click this status icon for full treatment &amp; survival guide</div>
      `);
    });
    this.dom.statusBar.addEventListener("mouseleave", () => {
      this.uiHoverActive = false;
      if (this.onHoverReset) this.onHoverReset();
    });

    // Hovering any item in Inventory / Nearby / Crafting updates the FIXED Top-Right Inspector!
    const handleUiHover = (e) => {
      const el = e.target.closest("[data-tip-item], [data-tip-def]");
      if (!el) return;
      const itemId = el.dataset.tipItem ? Number(el.dataset.tipItem) : 0;
      const defId = el.dataset.tipDef ? Number(el.dataset.tipDef) : 0;
      const mode = el.dataset.tipMode || "inv";
      const it = itemId > 0 ? this._itemById.get(itemId) : null;
      const def = this.itemMap.get(it ? it.defId : defId);
      if (!def) return;
      this.uiHoverActive = true;
      const qtyStr = it && it.qty > 1 ? ` ×${it.qty}` : "";
      const hint = mode === "pickup"
        ? "Click tile to pick up"
        : mode === "equip"
          ? "Click slot to inspect / repair / unequip"
          : mode === "craft"
            ? "Crafting output preview · Click ? for full details"
            : "Click to select · Double-click to equip or use";
      this.setHoverInspectorHtml(`
        <div class="hi-head">
          <span class="item-icon">${getItemIconSvg(def.id)}</span>
          <div style="min-width:0; flex:1;">
            <div class="hi-title">${def.name}${qtyStr}</div>
            <div class="stat-pills" style="margin-top:2px;">${this._statPillsHtml(def, it)}</div>
          </div>
        </div>
        <div class="hi-desc">${def.desc || ""}</div>
        <div class="hi-hint">${hint}</div>
      `);
    };

    for (const host of [this.dom.invBody, this.dom.proximityBody, this.dom.craftBody]) {
      host.addEventListener("mousemove", handleUiHover);
      host.addEventListener("mouseleave", () => {
        this.uiHoverActive = false;
        if (this.onHoverReset) this.onHoverReset();
      });
    }

    // Context Modal closing (X button or clicking backdrop)
    this.dom.btnContextClose.addEventListener("click", () => this.closeContextModal());
    this.dom.contextBackdrop.addEventListener("click", (e) => {
      if (e.target === this.dom.contextBackdrop) this.closeContextModal();
    });
  }

  setHoverInspectorHtml(html) {
    if (this.dom.hoverInspectorBody) {
      this.dom.hoverInspectorBody.innerHTML = html;
    }
  }

  openStatusContextModal(statusId) {
    const st = STATUS_DEFS[statusId];
    if (!st) return;
    this.dom.contextTitle.textContent = `Status Effect — ${st.name}`;
    this.dom.contextBody.innerHTML = `
      <div class="hi-head" style="gap:10px;">
        <div style="transform:scale(1.35);">${st.icon}</div>
        <div>
          <div class="inspector-title">${st.name}</div>
          <div class="muted">${st.summary}</div>
        </div>
      </div>
      <div class="ctx-box ${st.cls === "buff" || st.cls === "fire" ? "cure" : "penalty"}">
        <div class="ctx-label">Mechanical Effects</div>
        <div>${st.effects}</div>
      </div>
      <div class="ctx-box cure">
        <div class="ctx-label">What To Do / How To Treat</div>
        <div>${st.howToFix}</div>
      </div>
    `;
    this.dom.contextBackdrop.classList.remove("hidden");
  }

  openItemContextModal(itemId, fallbackDefId = 0) {
    const it = itemId > 0 ? this._itemById.get(itemId) : null;
    const def = this.itemMap.get(it ? it.defId : fallbackDefId);
    if (!def) return;

    const usedIn = this.recipes.filter((r) =>
      (r.reqTag1 && def.tags.includes(r.reqTag1)) ||
      (r.reqTag2 && def.tags.includes(r.reqTag2)) ||
      (r.toolTag && def.tags.includes(r.toolTag))
    );
    const usedHtml = usedIn.length
      ? usedIn.map((r) => `<span class="tag-chip">${r.name}</span>`).join(" ")
      : `<span class="muted">Not used as a crafting ingredient.</span>`;

    const tips = [];
    if (def.tags.includes("WEAPON_MELEE") || def.tags.includes("WEAPON_RANGED")) {
      tips.push("Equip to boost combat stats. Wears down on hits — repair with 1× [METAL] or [WOOD] before durability hits 0.");
    }
    if (def.tags.includes("LIGHT_SOURCE")) {
      tips.push("Restores full 11-tile vision at night and casts warm firelight. Unequip during daytime to preserve burn duration!");
    }
    if (def.tags.includes("WATER_VESSEL")) {
      tips.push("Stand next to any Valley Pond and left-click the water (or click 'Fill Water') to gather Dirty Pond Water.");
    }
    if (def.tags.includes("WATER_DIRTY")) {
      tips.push("Build a Campfire (B -> 2× [WOOD]) and stand nearby to Purify Water safely. Drinking raw causes stomach sickness (-6 HP).");
    }
    if (def.tags.includes("PERISHABLE")) {
      tips.push("Decays over time (Fresh -> Stale -> Spoiling). Fresh & stale stacks stay separated so new food lasts its full life span.");
    }
    if (def.tags.includes("CONTAINER")) {
      tips.push("Equip to gain an independent 100w Backpack container separate from your Pockets.");
    }

    this.dom.contextTitle.textContent = `Item Guide — ${def.name}`;
    this.dom.contextBody.innerHTML = `
      <div class="hi-head" style="gap:10px;">
        <span class="item-icon" style="width:36px; height:36px;">${getItemIconSvg(def.id)}</span>
        <div>
          <div class="inspector-title">${def.name}</div>
          <div class="item-tags" style="margin-top:3px;">${(def.tags || []).map((t) => `<span class="tag-chip">${t}</span>`).join("")}</div>
        </div>
      </div>
      <div class="stat-pills">${this._statPillsHtml(def, it)}</div>
      <div class="ctx-box">
        <div class="ctx-label">Description</div>
        <div>${def.desc}</div>
      </div>
      ${tips.length ? `
        <div class="ctx-box cure">
          <div class="ctx-label">Survival Tips</div>
          <div>${tips.join("<br/><br/>")}</div>
        </div>
      ` : ""}
      <div class="ctx-box">
        <div class="ctx-label">Usable In Recipes</div>
        <div class="item-tags" style="margin-top:4px;">${usedHtml}</div>
      </div>
    `;
    this.dom.contextBackdrop.classList.remove("hidden");
  }

  closeContextModal() {
    this.dom.contextBackdrop.classList.add("hidden");
  }

  toggleInventory() {
    this.invOpen = !this.invOpen;
    this._syncVisibility();
  }

  toggleCrafting() {
    this.craftOpen = !this.craftOpen;
    this._syncVisibility();
  }

  toggleSkills() {
    this.skillsOpen = !this.skillsOpen;
    this._syncVisibility();
  }

  closeAll() {
    this.invOpen = false;
    this.craftOpen = false;
    this.skillsOpen = false;
    this.closeContextModal();
    this._syncVisibility();
  }

  _syncVisibility() {
    this.dom.invPanel.classList.toggle("hidden", !this.invOpen);
    this.dom.craftPanel.classList.toggle("hidden", !this.craftOpen);
    this.dom.craftPanel.classList.toggle("beside-inv", this.invOpen && this.craftOpen);
    this.dom.skillsPanel.classList.toggle("hidden", !this.skillsOpen);

    // Nearby Loot always floats UP TOP cleanly to the LEFT of open right-side windows!
    this.dom.proximityPanel.classList.toggle("shift-two", this.invOpen && this.craftOpen);

    this.dom.btnInv.classList.toggle("active-tab", this.invOpen);
    this.dom.btnCraft.classList.toggle("active-tab", this.craftOpen);
    this.dom.btnSkills.classList.toggle("active-tab", this.skillsOpen);
  }

  renderStatusBar(bridge) {
    const hunger = bridge.readHdr(LAYOUT.HDR_PLAYER_HUNGER);
    const thirst = bridge.readHdr(LAYOUT.HDR_PLAYER_THIRST);
    const bleed = bridge.readHdr(LAYOUT.HDR_PLAYER_BLEED);
    const pktWt = bridge.readHdr(LAYOUT.HDR_CARRY_WEIGHT);
    const pktCap = Math.max(1, bridge.readHdr(LAYOUT.HDR_CARRY_CAPACITY));
    const dn = bridge.readDayNight();

    const active = [];
    if (bleed > 0) active.push(STATUS_DEFS.bleeding);
    if (hunger <= 0) active.push(STATUS_DEFS.starving);
    else if (hunger <= 350) active.push(STATUS_DEFS.hungry);

    if (thirst <= 0) active.push(STATUS_DEFS.dehydrated);
    else if (thirst <= 350) active.push(STATUS_DEFS.parched);

    if (hunger >= 800 && thirst >= 800 && bleed === 0) active.push(STATUS_DEFS.well_fed);
    if (dn.lightLevel <= 45 && !dn.torchLit && !dn.nearFire) active.push(STATUS_DEFS.night_dark);
    if (dn.torchLit) active.push(STATUS_DEFS.torch_lit);
    if (dn.nearFire) active.push(STATUS_DEFS.campfire_warmth);
    if (pktWt / pktCap >= 0.90) active.push(STATUS_DEFS.heavy_load);

    this._activeStatuses = active;
    this.dom.statusBar.innerHTML = active
      .map((st) => `<button type="button" class="status-chip ${st.cls}" data-status-id="${st.id}">${st.icon}<span>${st.name}</span></button>`)
      .join("");
  }

  render(bridge) {
    this._lastBridge = bridge;
    const items = bridge.readAllItems();
    this._itemById = new Map(items.map((it) => [it.id, it]));
    const corpses = bridge.readCorpses();
    const skillState = bridge.readSkills();

    const px = bridge.readHdr(LAYOUT.HDR_PLAYER_X);
    const py = bridge.readHdr(LAYOUT.HDR_PLAYER_Y);
    const pktWt = bridge.readHdr(LAYOUT.HDR_CARRY_WEIGHT);
    const pktCap = bridge.readHdr(LAYOUT.HDR_CARRY_CAPACITY);
    const packWt = bridge.readHdr(LAYOUT.HDR_PACK_WEIGHT);
    const packCap = bridge.readHdr(LAYOUT.HDR_PACK_CAPACITY);
    const eqMelee = bridge.readHdr(LAYOUT.HDR_EQ_MELEE_ITEM);
    const eqRanged = bridge.readHdr(LAYOUT.HDR_EQ_RANGED_ITEM);
    const eqBp = bridge.readHdr(LAYOUT.HDR_EQ_BACKPACK_ITEM);
    const nearFire = bridge.readHdr(LAYOUT.HDR_NEAR_CAMPFIRE) !== 0;
    const nearWater = bridge.readHdr(LAYOUT.HDR_NEAR_WATER) !== 0;

    this.renderStatusBar(bridge);

    const isAdjacent = (x, y) => Math.max(Math.abs(x - px), Math.abs(y - py)) <= 1;
    const nearbyGround = items.filter((it) => it.loc === LAYOUT.ILOC_GROUND && isAdjacent(it.x, it.y));
    const nearbyCorpseItems = items.filter((it) => it.loc === LAYOUT.ILOC_CORPSE && isAdjacent(it.x, it.y));
    const totalNearby = nearbyGround.length + nearbyCorpseItems.length;

    const carried = items.filter(
      (it) => it.loc >= LAYOUT.ILOC_INVENTORY && it.loc <= LAYOUT.ILOC_IN_CONTAINER
    );
    const hasEmptyVessel = carried.some((it) => this.itemMap.get(it.defId)?.tags?.includes("WATER_VESSEL"));

    if (this.selectedItemId > 0 && !carried.some((it) => it.id === this.selectedItemId)) {
      this.selectedItemId = carried.length > 0 ? carried[0].id : -1;
    } else if (this.selectedItemId <= 0 && carried.length > 0) {
      this.selectedItemId = eqMelee > 0 ? eqMelee : carried[0].id;
    }

    // HUD buttons & separate Pocket / Backpack weight readouts
    this.dom.btnPickup.textContent = totalNearby > 0 ? `Loot (${totalNearby}) [G]` : "Loot [G]";
    this.dom.btnPickup.classList.toggle("loot-ready", totalNearby > 0);

    if (this.dom.btnWater) {
      this.dom.btnWater.classList.toggle("hidden", !nearWater);
      this.dom.btnWater.disabled = !hasEmptyVessel;
      this.dom.btnWater.classList.toggle("water-ready", nearWater && hasEmptyVessel);
      this.dom.btnWater.textContent = hasEmptyVessel ? "Fill Water" : "Need Vessel";
    }

    this.dom.btnSkills.textContent =
      skillState.points > 0 ? `Skills (+${skillState.points}) [K]` : "Skills (K)";
    this.dom.btnSkills.classList.toggle("sp-ready", skillState.points > 0);
    this.dom.btnCraft.classList.toggle("fire-ready", nearFire && !this.craftOpen);
    this.dom.btnCraft.textContent = nearFire ? "🔥 Craft (B)" : "Craft (B)";
    this.dom.carryText.textContent = `${pktWt}/${pktCap}`;
    if (this.dom.packWrap && this.dom.packText) {
      this.dom.packWrap.classList.toggle("hidden", packCap <= 0);
      this.dom.packText.textContent = `${packWt}/${packCap}`;
    }

    this.proximityVisible = totalNearby > 0;
    this._renderProximityPanel(corpses, nearbyGround, nearbyCorpseItems, totalNearby);
    this._syncVisibility();

    if (this.invOpen) {
      this._renderInventory(items, pktWt, pktCap, packWt, packCap, eqMelee, eqRanged, eqBp);
    }
    if (this.craftOpen) {
      this._renderCrafting(bridge, items, nearFire);
    }
    if (this.skillsOpen) {
      this._renderSkills(skillState);
    }
  }

  _categoryClass(def) {
    if (!def) return "cat-mat";
    if (def.tags.includes("WEAPON_MELEE") || def.tags.includes("WEAPON_RANGED")) return "cat-weapon";
    if (def.tags.includes("WATER_CLEAN") || def.tags.includes("WATER_DIRTY") || def.tags.includes("WATER_VESSEL")) return "cat-water";
    if (def.tags.includes("MEDICAL")) return "cat-med";
    if (def.tags.includes("FOOD")) return "cat-food";
    return "cat-mat";
  }

  _durBarHtml(it) {
    if (!it || !it.maxDur || it.maxDur <= 0) return "";
    const pct = Math.max(0, Math.min(100, Math.round((it.dur / it.maxDur) * 100)));
    const cls = pct > 50 ? "dur-good" : pct > 22 ? "dur-mid" : "dur-low";
    return `<div class="tile-dur-track"><div class="tile-dur-fill ${cls}" style="width:${pct}%"></div></div>`;
  }

  _statPillsHtml(def, it) {
    const pills = [];
    if (def.damage > 0) pills.push(`<span class="stat-pill dmg">DMG ${def.damage}</span>`);
    if (def.range > 1) pills.push(`<span class="stat-pill dmg">RNG ${def.range}</span>`);
    if (def.apCost > 0) pills.push(`<span class="stat-pill">AP ${def.apCost}</span>`);
    if (def.heal > 0) pills.push(`<span class="stat-pill med">+${def.heal} HP</span>`);
    if (def.heal < 0) pills.push(`<span class="stat-pill warn">${def.heal} HP (Raw!)</span>`);
    if (def.hunger > 0) pills.push(`<span class="stat-pill food">+${def.hunger} Food</span>`);
    if (def.thirst > 0) pills.push(`<span class="stat-pill water">+${def.thirst} Water</span>`);
    if (def.capBonus > 0) pills.push(`<span class="stat-pill">+${def.capBonus}w Pack</span>`);
    if (def.tags.includes("LIGHT_SOURCE")) pills.push(`<span class="stat-pill food">Light</span>`);

    if (it && it.maxDur > 0) {
      const pct = Math.max(0, Math.min(100, Math.round((it.dur / it.maxDur) * 100)));
      if (def.tags.includes("PERISHABLE")) {
        const label = pct > 50 ? `Fresh ${pct}%` : pct > 20 ? `Stale ${pct}%` : `Spoiling ${pct}%`;
        pills.push(`<span class="stat-pill ${pct <= 20 ? "warn" : "food"}">${label}</span>`);
      } else if (def.tags.includes("LIGHT_SOURCE")) {
        pills.push(`<span class="stat-pill ${pct <= 25 ? "warn" : "food"}">Burn ${pct}%</span>`);
      } else {
        pills.push(`<span class="stat-pill ${pct <= 25 ? "warn" : ""}">DUR ${it.dur}/${it.maxDur}</span>`);
      }
    } else if (def.maxDur > 0 && !it) {
      pills.push(`<span class="stat-pill">${def.tags.includes("PERISHABLE") ? "Perishable" : `DUR ${def.maxDur}`}</span>`);
    }
    pills.push(`<span class="stat-pill">${def.weight}w</span>`);
    return pills.join("");
  }

  _renderTile(it, extraClass = "", mode = "inv") {
    const def = this.itemMap.get(it.defId);
    if (!def) return "";
    const sel = mode === "inv" && it.id === this.selectedItemId ? "selected" : "";
    const qtyBadge = it.qty > 1 ? `<span class="tile-qty">×${it.qty}</span>` : "";
    const clickAttr = mode === "pickup" ? `data-pickup-id="${it.id}"` : `data-item-id="${it.id}"`;
    return `
      <div class="item-tile ${extraClass} ${sel}" ${clickAttr} data-tip-item="${it.id}" data-tip-mode="${mode}">
        <span class="tile-cat-dot ${this._categoryClass(def)}"></span>
        ${qtyBadge}
        ${getItemIconSvg(def.id)}
        ${this._durBarHtml(it)}
      </div>
    `;
  }

  _renderProximityPanel(corpses, nearbyGround, nearbyCorpseItems, totalNearby) {
    if (totalNearby === 0) {
      this.dom.proximityPanel.classList.add("hidden");
      return;
    }

    this.dom.proximityPanel.classList.remove("hidden");
    this.dom.proximityTitle.textContent = `Nearby Loot (${totalNearby})`;

    const sections = [];

    if (nearbyCorpseItems.length > 0) {
      const byCorpse = new Map();
      for (const it of nearbyCorpseItems) {
        if (!byCorpse.has(it.owner)) byCorpse.set(it.owner, []);
        byCorpse.get(it.owner).push(it);
      }
      for (const [corpseId, cItems] of byCorpse) {
        const corpse = corpses.find((c) => c.id === corpseId);
        const label = corpse ? (CORPSE_NAMES[corpse.kind] || "Fallen Body") : "Fallen Body";
        sections.push(`
          <div class="drawer-section">
            <div class="section-title corpse-title"><span>${label}</span><span>Click to loot</span></div>
            <div class="item-grid">
              ${cItems.map((it) => this._renderTile(it, "corpse-tile", "pickup")).join("")}
            </div>
          </div>
        `);
      }
    }

    if (nearbyGround.length > 0) {
      sections.push(`
        <div class="drawer-section">
          <div class="section-title"><span>On Ground</span><span>Click to pick up</span></div>
          <div class="item-grid">
            ${nearbyGround.map((it) => this._renderTile(it, "ground-tile", "pickup")).join("")}
          </div>
        </div>
      `);
    }

    this.dom.proximityBody.innerHTML = sections.join("");
  }

  _renderInventory(items, pktWt, pktCap, packWt, packCap, eqMelee, eqRanged, eqBp) {
    const byId = this._itemById;
    const pockets = items.filter((it) => it.loc === LAYOUT.ILOC_INVENTORY);
    const inPack = eqBp > 0 ? items.filter((it) => it.loc === LAYOUT.ILOC_IN_CONTAINER && it.y === eqBp) : [];
    const hasRepairMat = items.some((it) => {
      if (it.loc !== LAYOUT.ILOC_INVENTORY && it.loc !== LAYOUT.ILOC_IN_CONTAINER) return false;
      const d = this.itemMap.get(it.defId);
      return d && (d.tags.includes("METAL") || d.tags.includes("WOOD"));
    });

    const renderLoadoutSlot = (label, itemId) => {
      const it = byId.get(itemId);
      const def = it ? this.itemMap.get(it.defId) : null;
      if (!it || !def) {
        return `
          <div class="loadout-tile">
            <span class="loadout-slot-tag">${label}</span>
            <div class="loadout-icon muted" style="font-size:16px; opacity:0.35;">—</div>
            <div class="loadout-name muted">Empty</div>
            <div class="loadout-sub">&nbsp;</div>
          </div>
        `;
      }
      const sel = it.id === this.selectedItemId ? "selected" : "";
      const sub = def.damage > 0
        ? (def.range > 1 ? `${def.damage} DMG · R${def.range}` : `${def.damage} DMG`)
        : (def.capBonus > 0 ? `${packWt}/${packCap}w` : `${def.weight}w`);
      return `
        <div class="loadout-tile equipped ${sel}" data-item-id="${it.id}" data-tip-item="${it.id}" data-tip-mode="equip">
          <span class="loadout-slot-tag">${label}</span>
          <div class="loadout-icon">${getItemIconSvg(def.id)}</div>
          <div class="loadout-name">${def.name}</div>
          <div class="loadout-sub">${sub}</div>
          ${this._durBarHtml(it)}
        </div>
      `;
    };

    const pktPct = Math.min(100, Math.round((pktWt / Math.max(1, pktCap)) * 100));
    const pktCls = pktPct >= 95 ? "full" : pktPct >= 75 ? "heavy" : "";
    const packPct = packCap > 0 ? Math.min(100, Math.round((packWt / packCap) * 100)) : 0;
    const packCls = packPct >= 95 ? "full" : packPct >= 75 ? "heavy" : "";

    const selItem = byId.get(this.selectedItemId) || null;
    const selDef = selItem ? this.itemMap.get(selItem.defId) : null;
    let inspectorHtml = `<div class="inv-inspector"><span class="empty-note">Select any item tile to inspect stats &amp; actions.</span></div>`;

    if (selItem && selDef) {
      const isEq = selItem.loc === LAYOUT.ILOC_EQUIP_MELEE || selItem.loc === LAYOUT.ILOC_EQUIP_RANGED || selItem.loc === LAYOUT.ILOC_EQUIP_BACKPACK;
      const canEquip = selDef.tags.includes("WEAPON_MELEE") || selDef.tags.includes("WEAPON_RANGED") || selDef.tags.includes("CONTAINER");
      const canUse = selDef.tags.includes("CONSUMABLE");
      const isWater = selDef.tags.includes("WATER_CLEAN") || selDef.tags.includes("WATER_DIRTY");
      const isFood = selDef.tags.includes("FOOD");
      const useLabel = isWater ? "Drink" : isFood ? "Eat" : "Use";
      const canRepair = selItem.maxDur > 0 && !selDef.tags.includes("PERISHABLE") && selItem.dur < selItem.maxDur;

      const btns = [];
      if (canEquip) {
        btns.push(`<button class="${isEq ? "btn-dim" : "btn-primary"}" data-action="equip" data-id="${selItem.id}">${isEq ? "Unequip" : "Equip"}</button>`);
      }
      if (canUse) {
        btns.push(`<button class="btn-good" data-action="use" data-id="${selItem.id}">${useLabel}</button>`);
      }
      if (canRepair) {
        btns.push(`<button class="btn-primary" ${hasRepairMat ? "" : "disabled"} data-action="repair" data-id="${selItem.id}" title="Costs 1 Metal or Wood (+50% durability)">Repair</button>`);
      }
      if (eqBp > 0 && !isEq) {
        const inContainer = selItem.loc === LAYOUT.ILOC_IN_CONTAINER;
        btns.push(`<button data-action="stash" data-id="${selItem.id}">${inContainer ? "To Pockets" : "To Pack"}</button>`);
      }
      btns.push(`<button class="btn-dim" data-action="drop" data-id="${selItem.id}">Drop</button>`);
      btns.push(`<button class="btn-help-icon" data-action="help_item" data-id="${selItem.id}" data-def="${selDef.id}" title="Open full item details &amp; recipe guide">?</button>`);

      inspectorHtml = `
        <div class="inv-inspector">
          <div class="inspector-top">
            <span class="item-icon">${getItemIconSvg(selDef.id)}</span>
            <div style="min-width:0; flex:1;">
              <div class="inspector-title">${selDef.name}${selItem.qty > 1 ? ` ×${selItem.qty}` : ""}</div>
              <div class="inspector-sub">${selDef.desc}</div>
            </div>
          </div>
          <div class="stat-pills">${this._statPillsHtml(selDef, selItem)}</div>
          <div class="inspector-actions">${btns.join("")}</div>
        </div>
      `;
    }

    this.dom.invBody.innerHTML = `
      <div class="inv-card gear-card">
        <div class="card-banner"><span>Equipped Loadout</span><span>Click to inspect</span></div>
        <div class="loadout-strip">
          ${renderLoadoutSlot("Melee", eqMelee)}
          ${renderLoadoutSlot("Ranged", eqRanged)}
          ${renderLoadoutSlot("Backpack", eqBp)}
        </div>
      </div>

      <div class="inv-card pockets-card">
        <div class="card-banner">
          <span>Pockets (${pockets.length})</span>
          <span>${pktWt}/${pktCap}w<span class="weight-mini"><span class="weight-mini-fill ${pktCls}" style="width:${pktPct}%"></span></span></span>
        </div>
        ${pockets.length
          ? `<div class="item-grid">${pockets.map((it) => this._renderTile(it, "", "inv")).join("")}</div>`
          : `<div class="empty-note">Your pockets are empty.</div>`}
      </div>

      ${eqBp > 0 ? `
        <div class="inv-card pack-card">
          <div class="card-banner">
            <span>Canvas Backpack (${inPack.length})</span>
            <span>${packWt}/${packCap}w<span class="weight-mini"><span class="weight-mini-fill ${packCls}" style="width:${packPct}%"></span></span></span>
          </div>
          ${inPack.length
            ? `<div class="item-grid">${inPack.map((it) => this._renderTile(it, "", "inv")).join("")}</div>`
            : `<div class="empty-note">Separate 100w pack space — click 'To Pack' to move items here.</div>`}
        </div>
      ` : ""}

      ${inspectorHtml}
    `;
  }

  _countTagMaterials(items, tagName) {
    if (!tagName) return 0;
    let total = 0;
    for (const it of items) {
      if (it.loc !== LAYOUT.ILOC_INVENTORY && it.loc !== LAYOUT.ILOC_IN_CONTAINER) continue;
      const def = this.itemMap.get(it.defId);
      if (def && def.tags.includes(tagName)) total += it.qty;
    }
    return total;
  }

  _hasCarriedTag(items, tagName) {
    if (!tagName) return true;
    for (const it of items) {
      if (it.loc < LAYOUT.ILOC_INVENTORY || it.loc > LAYOUT.ILOC_IN_CONTAINER) continue;
      const def = this.itemMap.get(it.defId);
      if (def && def.tags.includes(tagName)) return true;
    }
    return false;
  }

  _renderCrafting(bridge, items, nearFire) {
    const rows = this.recipes.map((rec) => {
      const ready = bridge.canCraftRecipe(rec.id);
      const outDef = rec.outputDefId > 0 ? this.itemMap.get(rec.outputDefId) : null;
      const needsFire = Array.isArray(rec.flags) && rec.flags.includes("NEEDS_FIRE");
      const placesFire = Array.isArray(rec.flags) && rec.flags.includes("PLACES_FIRE");
      const reqPills = [];

      if (needsFire) {
        reqPills.push(`<span class="req-pill ${nearFire ? "met" : "unmet"}">${nearFire ? "✓ Near Campfire" : "✗ Needs Campfire"}</span>`);
      }
      if (rec.reqTag1 && rec.reqCount1 > 0) {
        const have1 = this._countTagMaterials(items, rec.reqTag1);
        const ok1 = have1 >= rec.reqCount1;
        reqPills.push(`<span class="req-pill ${ok1 ? "met" : "unmet"}">${ok1 ? "✓" : "✗"} ${have1}/${rec.reqCount1} [${rec.reqTag1}]</span>`);
      }
      if (rec.reqTag2 && rec.reqCount2 > 0) {
        const have2 = this._countTagMaterials(items, rec.reqTag2);
        const ok2 = have2 >= rec.reqCount2;
        reqPills.push(`<span class="req-pill ${ok2 ? "met" : "unmet"}">${ok2 ? "✓" : "✗"} ${have2}/${rec.reqCount2} [${rec.reqTag2}]</span>`);
      }
      if (rec.toolTag) {
        const hasTool = this._hasCarriedTag(items, rec.toolTag);
        reqPills.push(`<span class="req-pill ${hasTool ? "met" : "unmet"}">${hasTool ? "✓" : "✗"} Tool: [${rec.toolTag}]</span>`);
      }

      const tipAttr = outDef ? `data-tip-def="${outDef.id}" data-tip-mode="craft"` : "";
      return `
        <div class="recipe-row ${ready ? "ready" : "missing"}" ${tipAttr}>
          <div class="item-left">
            <span class="item-icon">${getItemIconSvg(outDef ? outDef.id : 0)}</span>
            <div class="item-info">
              <div class="item-name">${rec.name} <span class="muted">(${rec.apCost} AP)</span></div>
              <div class="recipe-req-list">${reqPills.join("")}</div>
              <div class="recipe-desc">${rec.desc}</div>
            </div>
          </div>
          <div class="item-actions">
            ${outDef ? `<button class="btn-help-icon" data-action="help_item" data-id="0" data-def="${outDef.id}" title="Item guide">?</button>` : ""}
            <button class="${ready ? "btn-good" : ""}" ${ready ? "" : "disabled"} data-action="craft" data-id="${rec.id}">${placesFire ? "Light" : "Craft"}</button>
          </div>
        </div>
      `;
    });

    this.dom.craftBody.innerHTML = `
      <div class="drawer-section">
        <div class="section-title">
          <span>Recipes</span>
          ${nearFire ? `<span class="fire-pill">🔥 Campfire Active</span>` : `<span class="muted">Build Campfire for Water/Cooking</span>`}
        </div>
        ${rows.join("")}
      </div>
    `;
  }

  _renderSkills(skillState) {
    this.dom.skillsTitle.textContent = `Skills & Perks — ${skillState.points} Skill Point${skillState.points === 1 ? "" : "s"}`;
    const branches = this.skillsData.skills.map((sk) => {
      const live = skillState.skills.find((s) => s.id === sk.id) || { level: 1, xp: 0, nextXp: 100 };
      const xpPct = Math.min(100, Math.round((live.xp / Math.max(1, live.nextXp)) * 100));
      const perks = this.skillsData.perks.filter((p) => p.skillId === sk.id);

      const perkCards = perks.map((pk) => {
        const bit = 1 << pk.id;
        const unlocked = (skillState.perkMask & bit) !== 0;
        const prereqMet = pk.requires === null || (skillState.perkMask & (1 << pk.requires)) !== 0;
        const canUnlock = !unlocked && prereqMet && skillState.points > 0;
        return `
          <div class="perk-card ${unlocked ? "unlocked" : canUnlock ? "available" : ""}">
            <div>
              <div class="perk-name">T${pk.tier}: ${pk.name}</div>
              <div class="perk-desc">${pk.desc}</div>
            </div>
            <div>
              ${unlocked
                ? `<span class="req-pill met">Unlocked</span>`
                : `<button class="${canUnlock ? "btn-good" : ""}" ${canUnlock ? "" : "disabled"} data-action="unlock_perk" data-id="${pk.id}">Unlock</button>`}
            </div>
          </div>
        `;
      }).join("");

      return `
        <div class="skill-branch">
          <div class="skill-head">
            <strong>${sk.name} · Lv.${live.level}</strong>
            <span class="muted">${live.xp}/${live.nextXp} XP</span>
          </div>
          <div class="bar-track"><div class="bar-fill xp" style="width:${xpPct}%"></div></div>
          <div class="skill-desc">${sk.desc}</div>
          ${perkCards}
        </div>
      `;
    });

    this.dom.skillsBody.innerHTML = `<div class="skills-grid">${branches.join("")}</div>`;
  }
}
