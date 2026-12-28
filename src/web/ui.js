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
 * Independent Vanilla DOM UI manager:
 *  - Top-Left Contextual Nearby Loot Panel (auto-shows/hides!)
 *  - Right-Side Inventory Panel (visually separated Gear / Pockets / Backpack cards)
 *  - Independent Crafting Panel (can be open SIMULTANEOUSLY beside Inventory, with live requirement counts!)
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

    const delegate = (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn || btn.disabled) return;
      this.onAction(btn.dataset.action, Number(btn.dataset.id));
    };

    this.dom.invBody.addEventListener("click", delegate);
    this.dom.craftBody.addEventListener("click", delegate);
    this.dom.skillsBody.addEventListener("click", delegate);
    this.dom.proximityBody.addEventListener("click", delegate);
    this.dom.btnTakeAll.addEventListener("click", () => this.onAction("pickup_all", 0));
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
    this.proximityVisible = false;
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
    const items = bridge.readAllItems();
    const corpses = bridge.readCorpses();
    const skillState = bridge.readSkills();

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

    // HUD buttons & carry telemetry
    this.dom.btnPickup.textContent = totalNearby > 0 ? `Loot (${totalNearby}) [G]` : "Loot [G]";
    this.dom.btnPickup.classList.toggle("loot-ready", totalNearby > 0);
    this.dom.btnSkills.textContent =
      skillState.points > 0 ? `Skills (+${skillState.points}) [K]` : "Skills (K)";
    this.dom.btnSkills.classList.toggle("sp-ready", skillState.points > 0);
    this.dom.carryText.textContent = `${weight}/${cap}`;

    // Always keep top-right Nearby Loot panel synced & shift Crafting left if both are shown
    this.proximityVisible = totalNearby > 0;
    this._renderProximityPanel(corpses, nearbyGround, nearbyCorpseItems, totalNearby);
    this.dom.craftPanel.classList.toggle("beside-inv", (this.invOpen || this.proximityVisible) && this.craftOpen);

    if (this.invOpen) {
      this._renderInventory(items, weight, cap, eqMelee, eqRanged, eqBp);
    }
    if (this.craftOpen) {
      this._renderCrafting(bridge, items);
    }
    if (this.skillsOpen) {
      this._renderSkills(skillState);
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
      const canUse = def.heal > 0 || def.hunger > 0;
      const useLabel =
        def.hunger > 0 && def.heal > 0
          ? `Eat (+${def.hunger}F)`
          : def.hunger > 0
          ? `Eat (+${def.hunger}F)`
          : `Use (+${def.heal}HP)`;
      const canStash = eqBp > 0;

      const btns = [];
      if (canUse) btns.push(`<button type="button" class="btn-good" data-action="use" data-id="${it.id}">${useLabel}</button>`);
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

    this.dom.invBody.innerHTML = `
      <div class="inv-card gear-card">
        <div class="card-banner">
          <span>Equipped Gear</span>
          <span class="muted">${weight} / ${cap} wt</span>
        </div>
        ${slotHtml("Melee", eqMelee, "Unarmed (12 dmg)")}
        ${slotHtml("Ranged", eqRanged, "Improvised (16 dmg)")}
        ${slotHtml("Backpack", eqBp, "None (+0 cap)")}
      </div>

      <div class="inv-card pockets-card">
        <div class="card-banner">
          <span>Pockets</span>
          <span class="muted">${pockets.length} stacks</span>
        </div>
        ${pockets.length ? pockets.map((it) => itemRow(it, false)).join("") : `<div class="empty-note">Your pockets are empty.</div>`}
      </div>

      ${
        eqBp > 0
          ? `<div class="inv-card pack-card">
               <div class="card-banner">
                 <span>Inside Canvas Backpack</span>
                 <span class="muted">${inPack.length} stacks</span>
               </div>
               ${inPack.length ? inPack.map((it) => itemRow(it, true)).join("") : `<div class="empty-note">Click "Pack" on pocket items to nest them here.</div>`}
             </div>`
          : ""
      }
    `;
  }

  _renderCrafting(bridge, items) {
    // Tally carried unequipped materials + all carried tools by tag for crystal-clear requirement pills!
    const matCounts = new Map();
    const carriedTools = new Set();

    for (const it of items) {
      const carried = it.loc >= LAYOUT.ILOC_INVENTORY && it.loc <= LAYOUT.ILOC_IN_CONTAINER;
      if (!carried) continue;
      const def = this.itemMap.get(it.defId);
      if (!def) continue;
      for (const t of def.tags) carriedTools.add(t);

      const isMat = it.loc === LAYOUT.ILOC_INVENTORY || it.loc === LAYOUT.ILOC_IN_CONTAINER;
      if (isMat) {
        for (const t of def.tags) {
          matCounts.set(t, (matCounts.get(t) || 0) + it.qty);
        }
      }
    }

    const reqPill = (tag, needed) => {
      const have = matCounts.get(tag) || 0;
      const met = have >= needed;
      return `<span class="req-pill ${met ? "met" : "unmet"}">${met ? "✓" : "✗"} ${have}/${needed} [${tag}]</span>`;
    };

    const toolPill = (tag) => {
      const met = carriedTools.has(tag);
      return `<span class="req-pill ${met ? "met" : "unmet"}">${met ? "✓" : "✗"} Tool: [${tag}]</span>`;
    };

    const rows = this.recipes
      .map((rec) => {
        const canCraft = bridge.canCraftRecipe(rec.id);
        const outDef = this.itemMap.get(rec.outputDefId);
        const pills = [];
        if (rec.reqTag1 && rec.reqCount1 > 0) pills.push(reqPill(rec.reqTag1, rec.reqCount1));
        if (rec.reqTag2 && rec.reqCount2 > 0) pills.push(reqPill(rec.reqTag2, rec.reqCount2));
        if (rec.toolTag) pills.push(toolPill(rec.toolTag));

        return `
          <div class="recipe-row ${canCraft ? "ready" : "missing"}">
            <div class="item-left">
              <span class="item-icon">${getItemIconSvg(rec.outputDefId)}</span>
              <div class="item-info">
                <div class="item-name">${rec.name} <span class="muted">· ${rec.apCost} AP</span></div>
                <div class="recipe-req-list">${pills.join("")}</div>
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

    this.dom.craftBody.innerHTML = `
      <div class="empty-note">
        Recipes match item <strong>tags</strong> (e.g. Wooden Branch = [WOOD]) across pockets &amp; backpack. Equipped tools are kept!
      </div>
      ${rows}
    `;
  }

  _renderSkills(skillState) {
    this.dom.skillsTitle.textContent = `Skills & Perks — ${skillState.points} Skill Point${skillState.points === 1 ? "" : "s"} Available`;

    const branchesHtml = this.skillsData.skills
      .map((sk) => {
        const live = skillState.skills[sk.id] || { level: 1, xp: 0, nextXp: 100 };
        const pct = Math.min(100, (live.xp / Math.max(1, live.nextXp)) * 100);
        const perks = this.skillsData.perks.filter((p) => p.skillId === sk.id);

        const perksHtml = perks
          .map((p) => {
            const bit = 1 << p.id;
            const unlocked = (skillState.perkMask & bit) !== 0;
            const reqMet = p.reqPerk < 0 || (skillState.perkMask & (1 << p.reqPerk)) !== 0;
            const canUnlock = !unlocked && reqMet && skillState.points > 0;
            const cls = unlocked ? "unlocked" : canUnlock ? "available" : "";

            const btn = unlocked
              ? `<button type="button" class="btn-good" disabled>Active</button>`
              : `<button type="button" class="${canUnlock ? "btn-primary" : "btn-dim"}" ${canUnlock ? "" : "disabled"} data-action="unlock_perk" data-id="${p.id}">Unlock</button>`;

            return `
              <div class="perk-card ${cls}">
                <div>
                  <div class="perk-name">T${p.tier} · ${p.name}</div>
                  <div class="perk-desc">${p.desc}</div>
                </div>
                ${btn}
              </div>`;
          })
          .join("");

        return `
          <div class="skill-branch">
            <div class="skill-head">
              <strong>${sk.name} · Lv.${live.level}</strong>
              <span class="muted">${live.xp} / ${live.nextXp} XP</span>
            </div>
            <div class="bar-track"><div class="bar-fill xp" style="width:${pct.toFixed(1)}%"></div></div>
            <div class="skill-desc">${sk.desc}</div>
            ${perksHtml}
          </div>`;
      })
      .join("");

    this.dom.skillsBody.innerHTML = `<div class="skills-grid">${branchesHtml}</div>`;
  }
}
