import { LAYOUT } from "./generated_layout.js";
import { getItemIconSvg } from "./item_icons.js";

const CORPSE_NAMES = {
  [LAYOUT.KIND_SCAVENGER]: "Scavenger Corpse",
  [LAYOUT.KIND_SCOUT]:     "Raider Scout Corpse",
  [LAYOUT.KIND_BRUTE]:     "Brute Corpse",
};

/**
 * Vanilla DOM Inventory/Crafting Drawer (YOUR stuff) + Auto-Appearing Contextual
 * Proximity Loot Panel (nearby corpses & ground salvage).
 * Re-renders ONLY on WASM DIRTY_INVENTORY. Uses event delegation + inline SVG icons.
 */
export class DrawerUI {
  constructor(dom, itemMap, recipes, onAction) {
    this.dom = dom;
    this.itemMap = itemMap;
    this.recipes = recipes;
    this.onAction = onAction;
    this.activeTab = null; // null | "inventory" | "crafting"

    const delegate = (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn || btn.disabled) return;
      this.onAction(btn.dataset.action, Number(btn.dataset.id));
    };
    this.dom.drawerBody.addEventListener("click", delegate);
    this.dom.proximityBody.addEventListener("click", delegate);
    this.dom.btnTakeAll.addEventListener("click", () => this.onAction("pickup_all", 0));
  }

  toggleTab(tab) {
    this.activeTab = this.activeTab === tab ? null : tab;
    this._syncVisibility();
  }

  close() {
    this.activeTab = null;
    this._syncVisibility();
  }

  _syncVisibility() {
    const open = this.activeTab !== null;
    this.dom.drawer.classList.toggle("hidden", !open);
    this.dom.proximityPanel.classList.toggle("drawer-open", open);
    this.dom.btnInv.classList.toggle("active-tab", this.activeTab === "inventory");
    this.dom.btnCraft.classList.toggle("active-tab", this.activeTab === "crafting");
    if (open) {
      this.dom.drawerTitle.textContent =
        this.activeTab === "inventory" ? "Your Gear & Inventory" : "Tag-Based Crafting";
    }
  }

  render(bridge) {
    const items = bridge.readAllItems();
    const corpses = bridge.readCorpses();
    const px = bridge.readHdr(LAYOUT.HDR_PLAYER_X);
    const py = bridge.readHdr(LAYOUT.HDR_PLAYER_Y);
    const weight = bridge.readHdr(LAYOUT.HDR_CARRY_WEIGHT);
    const cap = bridge.readHdr(LAYOUT.HDR_CARRY_CAPACITY);
    const eqMelee = bridge.readHdr(LAYOUT.HDR_EQ_MELEE_ITEM);
    const eqRanged = bridge.readHdr(LAYOUT.HDR_EQ_RANGED_ITEM);
    const eqBp = bridge.readHdr(LAYOUT.HDR_EQ_BACKPACK_ITEM);

    const isAdjacent = (x, y) => Math.max(Math.abs(x - px), Math.abs(y - py)) <= 1;
    const nearbyGround = items.filter((it) => it.loc === LAYOUT.ILOC_GROUND && isAdjacent(it.x, it.y));
    const nearbyCorpseItems = items.filter((it) => it.loc === LAYOUT.ILOC_CORPSE && isAdjacent(it.x, it.y));
    const totalNearby = nearbyGround.length + nearbyCorpseItems.length;

    // HUD quick-loot badge & carry weight
    this.dom.btnPickup.textContent =
      totalNearby > 0 ? `Loot All (${totalNearby}) [G]` : "Loot [G]";
    this.dom.btnPickup.classList.toggle("loot-ready", totalNearby > 0);
    this.dom.carryText.textContent = `${weight}/${cap}`;

    // 1. Contextual Proximity Loot Panel (auto-appears when near loot, vanishes when clear!)
    this._renderProximityPanel(corpses, nearbyGround, nearbyCorpseItems, totalNearby);

    // 2. Main Drawer (strictly YOUR stuff or Crafting — never jumps when walking past bodies!)
    if (!this.activeTab) return;
    if (this.activeTab === "inventory") {
      this._renderInventory(items, weight, cap, eqMelee, eqRanged, eqBp);
    } else {
      this._renderCrafting(bridge);
    }
  }

  _tagChips(def) {
    if (!def || !def.tags || def.tags.length === 0) return "";
    return def.tags
      .map((t) => `<span class="tag-chip">${t.replace("WEAPON_", "")}</span>`)
      .join("");
  }

  _qtyBadge(qty) {
    return qty > 1 ? `<span class="qty-badge">×${qty}</span>` : "";
  }

  _renderProximityPanel(corpses, nearbyGround, nearbyCorpseItems, totalNearby) {
    if (totalNearby === 0) {
      this.dom.proximityPanel.classList.add("hidden");
      return;
    }

    this.dom.proximityPanel.classList.remove("hidden");
    this.dom.proximityPanel.classList.toggle("drawer-open", this.activeTab !== null);
    this.dom.proximityTitle.textContent = `Nearby Loot (${totalNearby})`;

    const corpseById = new Map(corpses.map((c) => [c.id, c]));
    const corpseGroups = new Map();
    for (const it of nearbyCorpseItems) {
      if (!corpseGroups.has(it.owner)) corpseGroups.set(it.owner, []);
      corpseGroups.get(it.owner).push(it);
    }

    let html = "";

    for (const [corpseId, cItems] of corpseGroups) {
      const c = corpseById.get(corpseId);
      const title = c ? (CORPSE_NAMES[c.kind] || "Fallen Body") : "Fallen Body";
      const rows = cItems
        .map((it) => {
          const def = this.itemMap.get(it.defId);
          const totalWt = (def?.weight ?? 0) * it.qty;
          return `
            <div class="item-row corpse-loot">
              <div class="item-left">
                <span class="item-icon">${getItemIconSvg(it.defId)}</span>
                <div class="item-info">
                  <div class="item-name">${def ? def.name : it.defId} ${this._qtyBadge(it.qty)} <span class="muted">(${totalWt}w)</span></div>
                  <div class="item-tags">${this._tagChips(def)}</div>
                </div>
              </div>
              <div class="item-actions">
                <button type="button" class="btn-good" data-action="pickup" data-id="${it.id}">Loot</button>
              </div>
            </div>`;
        })
        .join("");

      html += `
        <section class="drawer-section">
          <div class="section-title corpse-title">${title} (${cItems.length})</div>
          ${rows}
        </section>`;
    }

    if (nearbyGround.length > 0) {
      const rows = nearbyGround
        .map((it) => {
          const def = this.itemMap.get(it.defId);
          const totalWt = (def?.weight ?? 0) * it.qty;
          return `
            <div class="item-row ground">
              <div class="item-left">
                <span class="item-icon">${getItemIconSvg(it.defId)}</span>
                <div class="item-info">
                  <div class="item-name">${def ? def.name : it.defId} ${this._qtyBadge(it.qty)} <span class="muted">(${totalWt}w)</span></div>
                  <div class="item-tags">${this._tagChips(def)}</div>
                </div>
              </div>
              <div class="item-actions">
                <button type="button" class="btn-good" data-action="pickup" data-id="${it.id}">Take</button>
              </div>
            </div>`;
        })
        .join("");

      html += `
        <section class="drawer-section">
          <div class="section-title">On Ground (${nearbyGround.length})</div>
          ${rows}
        </section>`;
    }

    this.dom.proximityBody.innerHTML = html;
  }

  _renderInventory(items, weight, cap, eqMelee, eqRanged, eqBp) {
    const byId = new Map(items.map((it) => [it.id, it]));
    const pockets = items.filter((it) => it.loc === LAYOUT.ILOC_INVENTORY);
    const inPack = items.filter((it) => it.loc === LAYOUT.ILOC_IN_CONTAINER);

    const slotHtml = (label, itemId, emptyText) => {
      const it = byId.get(itemId);
      if (!it) {
        return `<div class="equip-slot"><span class="slot-label">${label}</span><span class="muted">${emptyText}</span></div>`;
      }
      const def = this.itemMap.get(it.defId);
      const stat = def.damage
        ? `${def.damage} dmg · ${def.apCost} AP`
        : def.capBonus
        ? `+${def.capBonus} cap`
        : "";
      return `
        <div class="equip-slot equipped">
          <div class="slot-left">
            <span class="item-icon">${getItemIconSvg(it.defId)}</span>
            <div>
              <span class="slot-label">${label}</span>
              <strong>${def.name}</strong> <span class="muted">${stat}</span>
            </div>
          </div>
          <button type="button" data-action="equip" data-id="${it.id}">Unequip</button>
        </div>`;
    };

    const itemRow = (it, inContainer) => {
      const def = this.itemMap.get(it.defId);
      if (!def) return "";
      const totalWt = def.weight * it.qty;
      const canEquip =
        def.tags.includes("WEAPON_MELEE") ||
        def.tags.includes("WEAPON_RANGED") ||
        def.tags.includes("CONTAINER");
      const canUse = def.heal > 0;
      const canStash = eqBp > 0;

      const btns = [];
      if (canUse) btns.push(`<button type="button" class="btn-good" data-action="use" data-id="${it.id}">Use (+${def.heal})</button>`);
      if (canEquip) btns.push(`<button type="button" data-action="equip" data-id="${it.id}">Equip</button>`);
      if (canStash) btns.push(`<button type="button" data-action="stash" data-id="${it.id}">${inContainer ? "Unpack" : "Pack"}</button>`);
      btns.push(`<button type="button" class="btn-dim" data-action="drop" data-id="${it.id}">Drop</button>`);

      return `
        <div class="item-row">
          <div class="item-left">
            <span class="item-icon">${getItemIconSvg(it.defId)}</span>
            <div class="item-info">
              <div class="item-name">${def.name} ${this._qtyBadge(it.qty)} <span class="muted">(${totalWt}w)</span></div>
              <div class="item-tags">${this._tagChips(def)}</div>
            </div>
          </div>
          <div class="item-actions">${btns.join("")}</div>
        </div>`;
    };

    this.dom.drawerBody.innerHTML = `
      <section class="drawer-section">
        <div class="section-title">Equipped Gear <span class="muted">Weight ${weight} / ${cap}</span></div>
        ${slotHtml("Melee", eqMelee, "Unarmed (12 dmg)")}
        ${slotHtml("Ranged", eqRanged, "Improvised (16 dmg)")}
        ${slotHtml("Backpack", eqBp, "None (+0 cap)")}
      </section>

      <section class="drawer-section">
        <div class="section-title">Pockets (${pockets.length} stacks)</div>
        ${pockets.length ? pockets.map((it) => itemRow(it, false)).join("") : `<div class="empty-note">Empty</div>`}
      </section>

      ${
        eqBp > 0
          ? `<section class="drawer-section">
               <div class="section-title">Inside Backpack (${inPack.length} stacks)</div>
               ${inPack.length ? inPack.map((it) => itemRow(it, true)).join("") : `<div class="empty-note">Backpack is empty. Click "Pack" on items to nest them here.</div>`}
             </section>`
          : ""
      }
    `;
  }

  _renderCrafting(bridge) {
    const rows = this.recipes
      .map((rec) => {
        const canCraft = bridge.canCraftRecipe(rec.id);
        const outDef = this.itemMap.get(rec.outputDefId);
        const reqs = [];
        if (rec.reqTag1 && rec.reqCount1 > 0) reqs.push(`${rec.reqCount1}× [${rec.reqTag1}]`);
        if (rec.reqTag2 && rec.reqCount2 > 0) reqs.push(`${rec.reqCount2}× [${rec.reqTag2}]`);
        if (rec.toolTag) reqs.push(`Tool: [${rec.toolTag}]`);

        return `
          <div class="recipe-row ${canCraft ? "ready" : "missing"}">
            <div class="item-left">
              <span class="item-icon">${getItemIconSvg(rec.outputDefId)}</span>
              <div class="item-info">
                <div class="item-name">${rec.name} <span class="muted">· ${rec.apCost} AP</span></div>
                <div class="recipe-reqs">${reqs.join(" + ")}</div>
                <div class="recipe-desc">${outDef ? outDef.desc : rec.desc}</div>
              </div>
            </div>
            <div class="item-actions">
              <button type="button" class="${canCraft ? "btn-good" : "btn-dim"}" ${canCraft ? "" : "disabled"} data-action="craft" data-id="${rec.id}">
                Craft
              </button>
            </div>
          </div>`;
      })
      .join("");

    this.dom.drawerBody.innerHTML = `
      <div class="empty-note" style="margin-bottom:8px;">
        Recipes match stacked item <strong>tags</strong> across pockets &amp; backpack. Tools are kept after crafting.
      </div>
      ${rows}
    `;
  }
}
