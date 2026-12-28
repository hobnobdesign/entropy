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

/**
 * Tactile Icon-Grid Vanilla DOM UI manager:
 *  - Top-Right Nearby Loot Icon Grid (hover for instant stats, 1-click to pick up!)
 *  - Right-Side Inventory: 3-Slot Visual Loadout Strip + Pockets Grid + Backpack Grid + Pinned Inspector
 *  - Independent Crafting Panel (docks cleanly left of right-dock, with live fire & ingredient pills!)
 *  - Skill Tree & Perks Panel (hotkey K)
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
    this._itemById = new Map();
    this._lastBridge = null;

    // Delegated clicks for crafting, skills, and inspector buttons
    const delegateBtn = (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn || btn.disabled) return;
      this.onAction(btn.dataset.action, Number(btn.dataset.id));
    };

    this.dom.invBody.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-action]");
      if (btn && !btn.disabled) {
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

    // Double-click any inventory tile for smart default action (Equip weapon/pack OR Eat/Drink/Heal!)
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

    // Single-click any Nearby Loot tile to pick it up immediately!
    this.dom.proximityBody.addEventListener("click", (e) => {
      const tile = e.target.closest("[data-pickup-id]");
      if (tile) {
        this._hideTooltip();
        this.onAction("pickup", Number(tile.dataset.pickupId));
      }
    });

    this.dom.craftBody.addEventListener("click", delegateBtn);
    this.dom.skillsBody.addEventListener("click", delegateBtn);
    this.dom.btnTakeAll.addEventListener("click", () => {
      this._hideTooltip();
      this.onAction("pickup_all", 0);
    });

    // Floating Hover Stat Tooltip across Nearby Loot, Inventory, and Crafting!
    const handleHover = (e) => {
      const el = e.target.closest("[data-tip-item], [data-tip-def]");
      if (!el) {
        this._hideTooltip();
        return;
      }
      const itemId = el.dataset.tipItem ? Number(el.dataset.tipItem) : 0;
      const defId = el.dataset.tipDef ? Number(el.dataset.tipDef) : 0;
      const mode = el.dataset.tipMode || "inv";
      const it = itemId > 0 ? this._itemById.get(itemId) : null;
      const def = this.itemMap.get(it ? it.defId : defId);
      if (!def) {
        this._hideTooltip();
        return;
      }
      this._showTooltip(e.clientX, e.clientY, def, it, mode);
    };

    for (const host of [this.dom.invBody, this.dom.proximityBody, this.dom.craftBody]) {
      host.addEventListener("mousemove", handleHover);
      host.addEventListener("mouseleave", () => this._hideTooltip());
    }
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
    this._hideTooltip();
    this._syncVisibility();
  }

  _syncVisibility() {
    this.dom.invPanel.classList.toggle("hidden", !this.invOpen);
    this.dom.craftPanel.classList.toggle("hidden", !this.craftOpen);
    this.dom.craftPanel.classList.toggle("beside-inv", (this.invOpen || this.proximityVisible) && this.craftOpen);
    this.dom.skillsPanel.classList.toggle("hidden", !this.skillsOpen);

    this.dom.btnInv.classList.toggle("active-tab", this.invOpen);
    this.dom.btnCraft.classList.toggle("active-tab", this.craftOpen);
    this.dom.btnSkills.classList.toggle("active-tab", this.skillsOpen);
  }

  render(bridge) {
    this._lastBridge = bridge;
    const items = bridge.readAllItems();
    this._itemById = new Map(items.map((it) => [it.id, it]));
    const corpses = bridge.readCorpses();
    const skillState = bridge.readSkills();

    const px = bridge.readHdr(LAYOUT.HDR_PLAYER_X);
    const py = bridge.readHdr(LAYOUT.HDR_PLAYER_Y);
    const weight = bridge.readHdr(LAYOUT.HDR_CARRY_WEIGHT);
    const cap = bridge.readHdr(LAYOUT.HDR_CARRY_CAPACITY);
    const eqMelee = bridge.readHdr(LAYOUT.HDR_EQ_MELEE_ITEM);
    const eqRanged = bridge.readHdr(LAYOUT.HDR_EQ_RANGED_ITEM);
    const eqBp = bridge.readHdr(LAYOUT.HDR_EQ_BACKPACK_ITEM);
    const nearFire = bridge.readHdr(LAYOUT.HDR_NEAR_CAMPFIRE) !== 0;
    const nearWater = bridge.readHdr(LAYOUT.HDR_NEAR_WATER) !== 0;

    const isAdjacent = (x, y) => Math.max(Math.abs(x - px), Math.abs(y - py)) <= 1;
    const nearbyGround = items.filter((it) => it.loc === LAYOUT.ILOC_GROUND && isAdjacent(it.x, it.y));
    const nearbyCorpseItems = items.filter((it) => it.loc === LAYOUT.ILOC_CORPSE && isAdjacent(it.x, it.y));
    const totalNearby = nearbyGround.length + nearbyCorpseItems.length;

    const carried = items.filter(
      (it) => it.loc >= LAYOUT.ILOC_INVENTORY && it.loc <= LAYOUT.ILOC_IN_CONTAINER
    );
    const hasEmptyVessel = carried.some((it) => this.itemMap.get(it.defId)?.tags?.includes("WATER_VESSEL"));

    // Keep selection valid if selected item was consumed/dropped
    if (this.selectedItemId > 0 && !carried.some((it) => it.id === this.selectedItemId)) {
      this.selectedItemId = carried.length > 0 ? carried[0].id : -1;
    } else if (this.selectedItemId <= 0 && carried.length > 0) {
      this.selectedItemId = eqMelee > 0 ? eqMelee : carried[0].id;
    }

    // HUD buttons & contextual indicators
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
    this.dom.carryText.textContent = `${weight}/${cap}`;

    // Always keep Top-Right Nearby Loot synced & shift Crafting left if right dock has anything visible
    this.proximityVisible = totalNearby > 0;
    this._renderProximityPanel(corpses, nearbyGround, nearbyCorpseItems, totalNearby);
    this.dom.craftPanel.classList.toggle("beside-inv", (this.invOpen || this.proximityVisible) && this.craftOpen);

    if (this.invOpen) {
      this._renderInventory(items, weight, cap, eqMelee, eqRanged, eqBp);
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
    if (def.capBonus > 0) pills.push(`<span class="stat-pill">+${def.capBonus}w Cap</span>`);

    if (it && it.maxDur > 0) {
      const pct = Math.max(0, Math.min(100, Math.round((it.dur / it.maxDur) * 100)));
      if (def.tags.includes("PERISHABLE")) {
        const label = pct > 50 ? `Fresh ${pct}%` : pct > 20 ? `Stale ${pct}%` : `Spoiling ${pct}%`;
        pills.push(`<span class="stat-pill ${pct <= 20 ? "warn" : "food"}">${label}</span>`);
      } else {
        pills.push(`<span class="stat-pill ${pct <= 25 ? "warn" : ""}">DUR ${it.dur}/${it.maxDur}</span>`);
      }
    } else if (def.maxDur > 0 && !it) {
      pills.push(`<span class="stat-pill">${def.tags.includes("PERISHABLE") ? "Perishable" : `DUR ${def.maxDur}`}</span>`);
    }
    pills.push(`<span class="stat-pill">${def.weight}w</span>`);
    return pills.join("");
  }

  _showTooltip(cx, cy, def, it, mode) {
    const tip = this.dom.itemTooltip;
    if (!tip) return;
    const qty = it ? it.qty : 1;
    const qtyStr = qty > 1 ? ` ×${qty}` : "";
    const tagsHtml = (def.tags || [])
      .filter((t) => !["CONSUMABLE", "PERISHABLE"].includes(t))
      .map((t) => `<span class="tag-chip">${t.replace("WEAPON_", "").replace("WATER_", "")}</span>`)
      .join("");
    const hint = mode === "pickup"
      ? "Click tile to pick up"
      : mode === "equip"
        ? "Click to inspect / repair / unequip"
        : "Click to select · Double-click to equip/use";

    tip.innerHTML = `
      <div class="inspector-top">
        <span class="item-icon">${getItemIconSvg(def.id)}</span>
        <div>
          <div class="inspector-title">${def.name}${qtyStr}</div>
          <div class="item-tags" style="margin-top:2px;">${tagsHtml}</div>
        </div>
      </div>
      <div class="stat-pills">${this._statPillsHtml(def, it)}</div>
      <div class="recipe-desc">${def.desc || ""}</div>
      <div class="tooltip-hint">${hint}</div>
    `;
    tip.classList.remove("hidden");

    const w = 256;
    const h = tip.offsetHeight || 140;
    let left = cx - w - 16;
    if (left < 10) left = cx + 16;
    let top = cy - 18;
    if (top + h > window.innerHeight - 12) top = window.innerHeight - h - 12;
    if (top < 58) top = 58;
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  _hideTooltip() {
    if (this.dom.itemTooltip) this.dom.itemTooltip.classList.add("hidden");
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

  _renderInventory(items, weight, cap, eqMelee, eqRanged, eqBp) {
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
        : (def.capBonus > 0 ? `+${def.capBonus}w` : `${def.weight}w`);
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

    const wtPct = Math.min(100, Math.round((weight / Math.max(1, cap)) * 100));
    const wtCls = wtPct >= 95 ? "full" : wtPct >= 75 ? "heavy" : "";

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

      inspectorHtml = `
        <div class="inv-inspector">
          <div class="inspector-top">
            <span class="item-icon">${getItemIconSvg(selDef.id)}</span>
            <div>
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
          <span>${weight}/${cap}w<span class="weight-mini"><span class="weight-mini-fill ${wtCls}" style="width:${wtPct}%"></span></span></span>
        </div>
        ${pockets.length
          ? `<div class="item-grid">${pockets.map((it) => this._renderTile(it, "", "inv")).join("")}</div>`
          : `<div class="empty-note">Your pockets are empty.</div>`}
      </div>

      ${eqBp > 0 ? `
        <div class="inv-card pack-card">
          <div class="card-banner"><span>Inside Canvas Backpack</span><span>${inPack.length} stacks</span></div>
          ${inPack.length
            ? `<div class="item-grid">${inPack.map((it) => this._renderTile(it, "", "inv")).join("")}</div>`
            : `<div class="empty-note">Select a pocket item &amp; click "To Pack" to organize.</div>`}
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
            <button class="${ready ? "btn-good" : ""}" ${ready ? "" : "disabled"} data-action="craft" data-id="${rec.id}">${placesFire ? "Light" : "Craft"}</button>
          </div>
        </div>
      `;
    });

    this.dom.craftBody.innerHTML = `
      <div class="drawer-section">
        <div class="section-title">
          <span>Recipes</span>
          ${nearFire ? `<span class="fire-pill">🔥 Campfire Active</span>` : `<span class="muted">Build a Campfire to boil water &amp; cook</span>`}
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
