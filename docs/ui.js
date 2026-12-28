import { LAYOUT } from "./generated_layout.js";
import { getItemIconSvg } from "./item_icons.js";

const CRAFT_CATEGORIES = [
  { id: "all",     label: "All" },
  { id: "ready",   label: "Ready" },
  { id: "camp",    label: "Camp & Water" },
  { id: "food",    label: "Food" },
  { id: "medical", label: "Medical" },
  { id: "weapons", label: "Weapons" },
  { id: "gear",    label: "Gear" },
];

const CRAFT_GROUP_LABELS = {
  camp:    "🔥 Camp, Fire & Water",
  food:    "🍖 Food & Cooking",
  medical: "🩹 Medical & Healing",
  weapons: "⚔ Weapons",
  gear:    "🎒 Gear & Containers",
};

const CRAFT_GROUP_ORDER = ["camp", "food", "medical", "weapons", "gear"];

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
 *  - Map-only Fixed Top-Right Hover Inspector (never hijacked by UI hover!)
 *  - Click-to-Open Floating Selection Menu on Inventory & Crafting items (includes ? More Info!)
 *  - Top-Left Status Effect Icon Bar (click for full treatment/help modal!)
 *  - Floating Top Nearby Loot Grid (shifts cleanly left of open right-side windows)
 *  - Right-Side Inventory (3-Slot Loadout + Separate Pocket/Pack Weight Grids)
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
    this.craftFilter = "all";
    this.selectedItemId = -1;
    this.selectedRecipeId = -1;
    this.dragPayload = null;
    this._itemById = new Map();
    this._lastBridge = null;
    this._activeStatuses = [];

    // Inventory tile / loadout slot click -> open floating Selection Action Menu!
    this.dom.invBody.addEventListener("click", (e) => {
      const tile = e.target.closest("[data-item-id]");
      if (!tile) {
        this.closeActionMenu();
        return;
      }
      e.stopPropagation();
      const id = Number(tile.dataset.itemId);
      if (id <= 0) return;
      if (this.selectedItemId === id && !this.dom.actionMenu.classList.contains("hidden")) {
        this.closeActionMenu();
        return;
      }
      this.openItemActionMenu(id, tile.getBoundingClientRect());
    });

    // Double-click shortcut on inventory tiles still works for instant equip/use
    this.dom.invBody.addEventListener("dblclick", (e) => {
      const tile = e.target.closest("[data-item-id]");
      if (!tile) return;
      const id = Number(tile.dataset.itemId);
      const it = this._itemById.get(id);
      if (!it) return;
      const def = this.itemMap.get(it.defId);
      if (!def) return;
      this.closeActionMenu();
      if (def.tags.includes("WEAPON_MELEE") || def.tags.includes("WEAPON_RANGED") || def.tags.includes("CONTAINER")) {
        this.onAction("equip", id);
      } else if (def.tags.includes("CONSUMABLE")) {
        this.onAction("use", id);
      }
    });

    // Crafting category tab click OR recipe row click -> filter OR open floating Selection Menu!
    this.dom.craftBody.addEventListener("click", (e) => {
      const tab = e.target.closest("button[data-craft-cat]");
      if (tab) {
        e.stopPropagation();
        this.closeActionMenu();
        this.craftFilter = tab.dataset.craftCat;
        if (this._lastBridge) this.render(this._lastBridge);
        return;
      }
      const row = e.target.closest("[data-recipe-id]");
      if (!row) {
        this.closeActionMenu();
        return;
      }
      e.stopPropagation();
      const recId = Number(row.dataset.recipeId);
      if (this.selectedRecipeId === recId && !this.dom.actionMenu.classList.contains("hidden")) {
        this.closeActionMenu();
        return;
      }
      this.openRecipeActionMenu(recId, row.getBoundingClientRect());
    });

    // Floating Selection Menu button handler
    this.dom.actionMenu.addEventListener("click", (e) => {
      e.stopPropagation();
      const btn = e.target.closest("button[data-action]");
      if (!btn || btn.disabled) return;
      const action = btn.dataset.action;
      const id = Number(btn.dataset.id);
      const defId = Number(btn.dataset.def || 0);
      this.closeActionMenu();
      if (action === "help_item") {
        this.openItemContextModal(id, defId);
        return;
      }
      this.onAction(action, id);
    });

    // Clicking anywhere outside closes the floating Selection Menu
    document.addEventListener("click", (e) => {
      if (this.dom.actionMenu.classList.contains("hidden")) return;
      if (e.target.closest("#item-action-menu")) return;
      if (e.target.closest("[data-item-id]") || e.target.closest("[data-recipe-id]")) return;
      this.closeActionMenu();
    });

    this.dom.proximityBody.addEventListener("click", (e) => {
      const tile = e.target.closest("[data-pickup-id]");
      if (tile) {
        this.closeActionMenu();
        this.onAction("pickup", Number(tile.dataset.pickupId));
      }
    });

    this.dom.skillsBody.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn || btn.disabled) return;
      this.onAction(btn.dataset.action, Number(btn.dataset.id));
    });

    this.dom.btnTakeAll.addEventListener("click", () => {
      this.closeActionMenu();
      this.onAction("pickup_all", 0);
    });

    // Status Effect Bar click -> Context/Help Modal (no Top-Right Inspector hijack!)
    this.dom.statusBar.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-status-id]");
      if (chip) {
        this.closeActionMenu();
        this.openStatusContextModal(chip.dataset.statusId);
      }
    });

    // Context Modal closing (X button or clicking backdrop)
    this.dom.btnContextClose.addEventListener("click", () => this.closeContextModal());
    this.dom.contextBackdrop.addEventListener("click", (e) => {
      if (e.target === this.dom.contextBackdrop) this.closeContextModal();
    });

    // Native HTML5 Drag & Drop across Inventory (Pockets <-> Backpack <-> Loadout <-> Drop) & Nearby Loot!
    this._bindDragAndDrop();
  }

  _bindDragAndDrop() {
    const startDrag = (e) => {
      const el = e.target.closest("[data-drag-id]");
      if (!el) return;
      const id = Number(el.dataset.dragId);
      const src = el.dataset.dragSrc || "pockets";
      if (id <= 0) return;
      this.closeActionMenu();
      this.dragPayload = { id, src };
      el.classList.add("dragging");
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", JSON.stringify(this.dragPayload));
      }
      const dropZone = this.dom.invBody.querySelector('[data-drop-zone="drop"]');
      if (dropZone && src !== "loot") dropZone.classList.remove("hidden");
    };

    const endDrag = () => {
      this.dragPayload = null;
      document.querySelectorAll(".dragging").forEach((el) => el.classList.remove("dragging"));
      document.querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));
      const dropZone = this.dom.invBody.querySelector('[data-drop-zone="drop"]');
      if (dropZone) dropZone.classList.add("hidden");
    };

    this.dom.invBody.addEventListener("dragstart", startDrag);
    this.dom.proximityBody.addEventListener("dragstart", startDrag);
    document.addEventListener("dragend", endDrag);

    this.dom.invBody.addEventListener("dragover", (e) => {
      if (!this.dragPayload) return;
      const zone = e.target.closest("[data-drop-zone]");
      if (!zone) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      this.dom.invBody.querySelectorAll(".drag-over").forEach((el) => {
        if (el !== zone) el.classList.remove("drag-over");
      });
      zone.classList.add("drag-over");
    });

    this.dom.invBody.addEventListener("dragleave", (e) => {
      const zone = e.target.closest("[data-drop-zone]");
      if (zone && !zone.contains(e.relatedTarget)) {
        zone.classList.remove("drag-over");
      }
    });

    this.dom.invBody.addEventListener("drop", (e) => {
      if (!this.dragPayload) return;
      const zone = e.target.closest("[data-drop-zone]");
      if (!zone) return;
      e.preventDefault();
      const target = zone.dataset.dropZone;
      const { id, src } = this.dragPayload;
      endDrag();

      if (src === "loot") {
        if (target === "pockets" || target === "pack" || target === "equip") {
          this.onAction("pickup", id);
        }
        return;
      }

      if (target === "drop") {
        this.onAction("drop", id);
      } else if (target === "pack" && src === "pockets") {
        this.onAction("stash", id);
      } else if (target === "pockets" && src === "pack") {
        this.onAction("stash", id);
      } else if (target === "pockets" && src === "equip") {
        this.onAction("equip", id);
      } else if (target === "equip" && (src === "pockets" || src === "pack")) {
        this.onAction("equip", id);
      }
    });
  }

  _positionActionMenu(anchorRect) {
    const menu = this.dom.actionMenu;
    menu.classList.remove("hidden");
    const mw = menu.offsetWidth || 244;
    const mh = menu.offsetHeight || 200;
    const pad = 10;

    // Prefer popping cleanly to the LEFT of the right-side drawer tile/row; fallback right if clipped
    let left = anchorRect.left - mw - 10;
    if (left < pad) left = anchorRect.right + 10;
    if (left + mw > window.innerWidth - pad) left = window.innerWidth - mw - pad;

    let top = anchorRect.top;
    if (top + mh > window.innerHeight - pad) top = window.innerHeight - mh - pad;
    if (top < pad) top = pad;

    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
  }

  closeActionMenu() {
    this.selectedItemId = -1;
    this.selectedRecipeId = -1;
    if (this.dom.actionMenu) this.dom.actionMenu.classList.add("hidden");
    this.dom.invBody.querySelectorAll(".selected").forEach((el) => el.classList.remove("selected"));
    this.dom.craftBody.querySelectorAll(".selected").forEach((el) => el.classList.remove("selected"));
  }

  openItemActionMenu(itemId, anchorRect) {
    const it = this._itemById.get(itemId);
    const def = it ? this.itemMap.get(it.defId) : null;
    if (!it || !def || !this._lastBridge) return;

    this.selectedItemId = itemId;
    this.selectedRecipeId = -1;
    this.dom.invBody.querySelectorAll(".selected").forEach((el) => el.classList.remove("selected"));
    this.dom.craftBody.querySelectorAll(".selected").forEach((el) => el.classList.remove("selected"));
    const targetTile = this.dom.invBody.querySelector(`[data-item-id="${itemId}"]`);
    if (targetTile) targetTile.classList.add("selected");

    const eqBp = this._lastBridge.readHdr(LAYOUT.HDR_EQ_BACKPACK_ITEM);
    const allItems = this._lastBridge.readAllItems();
    const hasRepairMat = allItems.some((x) => {
      if (x.loc !== LAYOUT.ILOC_INVENTORY && x.loc !== LAYOUT.ILOC_IN_CONTAINER) return false;
      const d = this.itemMap.get(x.defId);
      return d && (d.tags.includes("METAL") || d.tags.includes("WOOD"));
    });

    const isEq =
      it.loc === LAYOUT.ILOC_EQUIP_MELEE ||
      it.loc === LAYOUT.ILOC_EQUIP_RANGED ||
      it.loc === LAYOUT.ILOC_EQUIP_BACKPACK;
    const canEquip =
      def.tags.includes("WEAPON_MELEE") ||
      def.tags.includes("WEAPON_RANGED") ||
      def.tags.includes("CONTAINER");
    const canUse = def.tags.includes("CONSUMABLE");
    const isWater = def.tags.includes("WATER_CLEAN") || def.tags.includes("WATER_DIRTY");
    const isFood = def.tags.includes("FOOD");
    const useLabel = isWater ? "Drink" : isFood ? "Eat" : "Use";
    const canRepair = it.maxDur > 0 && !def.tags.includes("PERISHABLE") && it.dur < it.maxDur;

    const btns = [];
    if (canEquip) {
      btns.push(`<button class="iam-btn ${isEq ? "" : "iam-primary"}" data-action="equip" data-id="${it.id}"><span>${isEq ? "Unequip" : "Equip"}</span><span class="iam-hint">${isEq ? "To Pockets" : "40 AP"}</span></button>`);
    }
    if (canUse) {
      btns.push(`<button class="iam-btn iam-good" data-action="use" data-id="${it.id}"><span>${useLabel}</span><span class="iam-hint">${def.apCost ? `${def.apCost} AP` : "Consume"}</span></button>`);
    }
    if (canRepair) {
      btns.push(`<button class="iam-btn iam-primary" ${hasRepairMat ? "" : "disabled"} data-action="repair" data-id="${it.id}"><span>Repair (+50%)</span><span class="iam-hint">${hasRepairMat ? "1 Metal/Wood" : "Need Mat"}</span></button>`);
    }
    if (eqBp > 0 && !isEq) {
      const inContainer = it.loc === LAYOUT.ILOC_IN_CONTAINER;
      btns.push(`<button class="iam-btn" data-action="stash" data-id="${it.id}"><span>${inContainer ? "Move to Pockets" : "Move to Pack"}</span><span class="iam-hint">0 AP</span></button>`);
    }
    btns.push(`<button class="iam-btn iam-danger" data-action="drop" data-id="${it.id}"><span>Drop</span><span class="iam-hint">20 AP</span></button>`);
    btns.push(`<button class="iam-btn iam-info" data-action="help_item" data-id="${it.id}" data-def="${def.id}"><span>? More Information</span><span class="iam-hint">Guide</span></button>`);

    this.dom.actionMenu.innerHTML = `
      <div class="iam-head">
        <span class="item-icon">${getItemIconSvg(def.id)}</span>
        <div style="min-width:0; flex:1;">
          <div class="iam-title">${def.name}${it.qty > 1 ? ` ×${it.qty}` : ""}</div>
          <div class="stat-pills" style="margin-top:3px;">${this._statPillsHtml(def, it)}</div>
        </div>
      </div>
      <div class="iam-list">${btns.join("")}</div>
    `;
    this._positionActionMenu(anchorRect);
  }

  openRecipeActionMenu(recipeId, anchorRect) {
    const rec = this.recipes.find((r) => r.id === recipeId);
    if (!rec || !this._lastBridge) return;

    this.selectedRecipeId = recipeId;
    this.selectedItemId = -1;
    this.dom.invBody.querySelectorAll(".selected").forEach((el) => el.classList.remove("selected"));
    this.dom.craftBody.querySelectorAll(".selected").forEach((el) => el.classList.remove("selected"));
    const targetRow = this.dom.craftBody.querySelector(`[data-recipe-id="${recipeId}"]`);
    if (targetRow) targetRow.classList.add("selected");

    const ready = this._lastBridge.canCraftRecipe(rec.id);
    const outDef = rec.outputDefId > 0 ? this.itemMap.get(rec.outputDefId) : null;
    const placesFire = Array.isArray(rec.flags) && rec.flags.includes("PLACES_FIRE");
    const actionLabel = placesFire ? "Light Campfire" : "Craft Item";

    const btns = [
      `<button class="iam-btn ${ready ? "iam-good" : ""}" ${ready ? "" : "disabled"} data-action="craft" data-id="${rec.id}"><span>${actionLabel}</span><span class="iam-hint">${ready ? `${rec.apCost} AP` : "Missing reqs"}</span></button>`,
    ];
    if (outDef) {
      btns.push(`<button class="iam-btn iam-info" data-action="help_item" data-id="0" data-def="${outDef.id}"><span>? More Information</span><span class="iam-hint">Guide</span></button>`);
    }

    this.dom.actionMenu.innerHTML = `
      <div class="iam-head">
        <span class="item-icon">${getItemIconSvg(outDef ? outDef.id : 0)}</span>
        <div style="min-width:0; flex:1;">
          <div class="iam-title">${rec.name}</div>
          <div class="iam-sub">${rec.desc}</div>
        </div>
      </div>
      ${outDef ? `<div class="stat-pills">${this._statPillsHtml(outDef, null)}</div>` : ""}
      <div class="iam-list">${btns.join("")}</div>
    `;
    this._positionActionMenu(anchorRect);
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
    this.closeActionMenu();
    this._syncVisibility();
  }

  toggleCrafting() {
    this.craftOpen = !this.craftOpen;
    this.closeActionMenu();
    this._syncVisibility();
  }

  toggleSkills() {
    this.skillsOpen = !this.skillsOpen;
    this.closeActionMenu();
    this._syncVisibility();
  }

  closeAll() {
    this.invOpen = false;
    this.craftOpen = false;
    this.skillsOpen = false;
    this.closeActionMenu();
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
      .map((st) => `<button type="button" class="status-chip ${st.cls}" data-status-id="${st.id}" title="${st.name}: ${st.effects} (Click for guide)">${st.icon}<span>${st.name}</span></button>`)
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
      this.closeActionMenu();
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

    this.dom.btnSkills.innerHTML =
      skillState.points > 0 ? `Skills <span class="key-hint">+${skillState.points}</span>` : `Skills <span class="key-hint">K</span>`;
    this.dom.btnSkills.classList.toggle("sp-ready", skillState.points > 0);
    this.dom.btnCraft.classList.toggle("fire-ready", nearFire && !this.craftOpen);
    this.dom.btnCraft.innerHTML = nearFire ? `🔥 Craft <span class="key-hint">B</span>` : `Craft <span class="key-hint">B</span>`;
    this.dom.carryText.textContent = `${pktWt}/${pktCap}`;
    if (this.dom.packWrap && this.dom.packText) {
      this.dom.packWrap.classList.toggle("hidden", packCap <= 0);
      this.dom.packText.textContent = `${packWt}/${packCap}`;
    }

    // Preserve scroll positions across all drawer bodies so re-renders NEVER jiggle!
    const invScroll = this.dom.invBody.scrollTop;
    const craftScroll = this.dom.craftBody.scrollTop;
    const proxScroll = this.dom.proximityBody.scrollTop;
    const skillsScroll = this.dom.skillsBody.scrollTop;

    this.proximityVisible = totalNearby > 0;
    this._renderProximityPanel(corpses, nearbyGround, nearbyCorpseItems, totalNearby);
    this._syncVisibility();

    if (this.invOpen) {
      this._renderInventory(items, pktWt, pktCap, packWt, packCap, eqMelee, eqRanged, eqBp);
      this.dom.invBody.scrollTop = invScroll;
    }
    if (this.craftOpen) {
      this._renderCrafting(bridge, items, nearFire);
      this.dom.craftBody.scrollTop = craftScroll;
    }
    if (this.skillsOpen) {
      this._renderSkills(skillState);
      this.dom.skillsBody.scrollTop = skillsScroll;
    }
    this.dom.proximityBody.scrollTop = proxScroll;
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

  _renderTile(it, extraClass = "", mode = "inv", dragSrc = "pockets") {
    const def = this.itemMap.get(it.defId);
    if (!def) return "";
    const sel = mode === "inv" && it.id === this.selectedItemId ? "selected" : "";
    const qtyBadge = it.qty > 1 ? `<span class="tile-qty">×${it.qty}</span>` : "";
    const clickAttr = mode === "pickup" ? `data-pickup-id="${it.id}"` : `data-item-id="${it.id}"`;
    const src = mode === "pickup" ? "loot" : dragSrc;
    const titleHint = mode === "pickup"
      ? `${def.name}${it.qty > 1 ? ` ×${it.qty}` : ""} — Click or drag into Inventory`
      : `${def.name}${it.qty > 1 ? ` ×${it.qty}` : ""} — Click for options or drag to move/equip/drop`;
    return `
      <div class="item-tile ${extraClass} ${sel}" draggable="true" data-drag-id="${it.id}" data-drag-src="${src}" ${clickAttr} title="${titleHint}">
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
        <div class="loadout-tile equipped ${sel}" draggable="true" data-drag-id="${it.id}" data-drag-src="equip" data-item-id="${it.id}" title="${def.name} — Click for options or drag to Pockets/Map">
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

    this.dom.invBody.innerHTML = `
      <div class="inv-card gear-card" data-drop-zone="equip">
        <div class="card-banner"><span>Equipped Loadout</span><span>Click or drag gear</span></div>
        <div class="loadout-strip">
          ${renderLoadoutSlot("Melee", eqMelee)}
          ${renderLoadoutSlot("Ranged", eqRanged)}
          ${renderLoadoutSlot("Backpack", eqBp)}
        </div>
      </div>

      <div class="inv-card pockets-card" data-drop-zone="pockets">
        <div class="card-banner">
          <span>Pockets (${pockets.length})</span>
          <span>${pktWt}/${pktCap}w<span class="weight-mini"><span class="weight-mini-fill ${pktCls}" style="width:${pktPct}%"></span></span></span>
        </div>
        ${pockets.length
          ? `<div class="item-grid">${pockets.map((it) => this._renderTile(it, "", "inv", "pockets")).join("")}</div>`
          : `<div class="empty-note">Your pockets are empty (drag items here).</div>`}
      </div>

      ${eqBp > 0 ? `
        <div class="inv-card pack-card" data-drop-zone="pack">
          <div class="card-banner">
            <span>Canvas Backpack (${inPack.length})</span>
            <span>${packWt}/${packCap}w<span class="weight-mini"><span class="weight-mini-fill ${packCls}" style="width:${packPct}%"></span></span></span>
          </div>
          ${inPack.length
            ? `<div class="item-grid">${inPack.map((it) => this._renderTile(it, "", "inv", "pack")).join("")}</div>`
            : `<div class="empty-note">Drag any pocket item here to store in your 100w Backpack.</div>`}
        </div>
      ` : ""}

      <div class="drop-ground-zone hidden" data-drop-zone="drop">Drop Here (or onto Map) to Discard</div>
    `;
  }

  _countTagMaterials(items, tagName, excludeDefId = 0) {
    if (!tagName) return 0;
    let total = 0;
    for (const it of items) {
      if (it.loc !== LAYOUT.ILOC_INVENTORY && it.loc !== LAYOUT.ILOC_IN_CONTAINER) continue;
      if (excludeDefId > 0 && it.defId === excludeDefId) continue;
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
    const evaluated = this.recipes.map((rec) => ({
      rec,
      ready: bridge.canCraftRecipe(rec.id),
      cat: rec.category || "gear",
    }));
    const readyCount = evaluated.filter((e) => e.ready).length;

    const tabsHtml = CRAFT_CATEGORIES.map((cat) => {
      const isAct = this.craftFilter === cat.id;
      const isReadyTab = cat.id === "ready";
      const label = isReadyTab ? `${cat.label} (${readyCount})` : cat.label;
      return `<button type="button" class="craft-tab ${isAct ? "active" : ""} ${isReadyTab ? "ready-tab" : ""} ${isReadyTab && readyCount > 0 ? "has-ready" : ""}" data-craft-cat="${cat.id}">${label}</button>`;
    }).join("");

    const renderRow = ({ rec, ready }) => {
      const outDef = rec.outputDefId > 0 ? this.itemMap.get(rec.outputDefId) : null;
      const needsFire = Array.isArray(rec.flags) && rec.flags.includes("NEEDS_FIRE");
      const placesFire = Array.isArray(rec.flags) && rec.flags.includes("PLACES_FIRE");
      const reqPills = [];

      if (needsFire) {
        reqPills.push(`<span class="req-pill ${nearFire ? "met" : "unmet"}">${nearFire ? "✓ Near Campfire" : "✗ Needs Campfire"}</span>`);
      }
      if (rec.reqTag1 && rec.reqCount1 > 0) {
        const have1 = this._countTagMaterials(items, rec.reqTag1, rec.outputDefId || 0);
        const ok1 = have1 >= rec.reqCount1;
        reqPills.push(`<span class="req-pill ${ok1 ? "met" : "unmet"}">${ok1 ? "✓" : "✗"} ${have1}/${rec.reqCount1} [${rec.reqTag1}]</span>`);
      }
      if (rec.reqTag2 && rec.reqCount2 > 0) {
        const have2 = this._countTagMaterials(items, rec.reqTag2, rec.outputDefId || 0);
        const ok2 = have2 >= rec.reqCount2;
        reqPills.push(`<span class="req-pill ${ok2 ? "met" : "unmet"}">${ok2 ? "✓" : "✗"} ${have2}/${rec.reqCount2} [${rec.reqTag2}]</span>`);
      }
      if (rec.toolTag) {
        const hasTool = this._hasCarriedTag(items, rec.toolTag);
        reqPills.push(`<span class="req-pill ${hasTool ? "met" : "unmet"}">${hasTool ? "✓" : "✗"} Tool: [${rec.toolTag}]</span>`);
      }

      const sel = rec.id === this.selectedRecipeId ? "selected" : "";
      return `
        <div class="recipe-row ${ready ? "ready" : "missing"} ${sel}" data-recipe-id="${rec.id}" title="Click for Craft &amp; ? Info options">
          <div class="item-left">
            <span class="item-icon">${getItemIconSvg(outDef ? outDef.id : 0)}</span>
            <div class="item-info">
              <div class="item-name">${rec.name} <span class="muted">(${rec.apCost} AP)</span></div>
              <div class="recipe-req-list">${reqPills.join("")}</div>
              <div class="recipe-desc">${rec.desc}</div>
            </div>
          </div>
          <div class="item-actions">
            <span class="req-pill ${ready ? "met" : "unmet"}">${ready ? (placesFire ? "✓ Light" : "✓ Ready") : "Missing"}</span>
          </div>
        </div>
      `;
    };

    let listHtml = "";
    if (this.craftFilter === "all") {
      listHtml = CRAFT_GROUP_ORDER.map((grp) => {
        const grpItems = evaluated.filter((e) => e.cat === grp);
        if (!grpItems.length) return "";
        return `
          <div class="craft-group-head">${CRAFT_GROUP_LABELS[grp] || grp}</div>
          ${grpItems.map(renderRow).join("")}
        `;
      }).join("");
    } else if (this.craftFilter === "ready") {
      const readyItems = evaluated.filter((e) => e.ready);
      listHtml = readyItems.length
        ? readyItems.map(renderRow).join("")
        : `<div class="empty-note" style="padding:12px 4px;">No recipes currently ready — gather more materials or light a Campfire!</div>`;
    } else {
      const filtered = evaluated.filter((e) => e.cat === this.craftFilter);
      listHtml = filtered.length
        ? filtered.map(renderRow).join("")
        : `<div class="empty-note">No recipes in this category yet.</div>`;
    }

    this.dom.craftBody.innerHTML = `
      <div class="drawer-section">
        <div class="section-title">
          <span>Categories</span>
          ${nearFire ? `<span class="fire-pill">🔥 Campfire Active</span>` : `<span class="muted">Click recipe for menu</span>`}
        </div>
        <div class="craft-tabs">${tabsHtml}</div>
        ${listHtml}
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
