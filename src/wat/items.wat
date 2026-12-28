  ;; Data-driven Stackable Items, Equipment, Nested Containers (Backpack),
  ;; Lootable Enemy Corpses, Ground Salvage, and Tag-Bitmask Crafting.

  ;; -------------------------------------------------------------------------
  ;; Static Definition Lookups (packed from data/items.json & data/recipes.json)
  ;; -------------------------------------------------------------------------
  (func $idef_addr (param $def_id i32) (result i32)
    (i32.add (global.get $ITEM_DEF_BASE) (i32.mul (local.get $def_id) (global.get $ITEM_DEF_STRIDE)))
  )
  (func $idef_tags (param $def_id i32) (result i32)
    (i32.load (i32.add (call $idef_addr (local.get $def_id)) (global.get $IDEF_OFF_TAGS)))
  )
  (func $idef_weight (param $def_id i32) (result i32)
    (i32.load (i32.add (call $idef_addr (local.get $def_id)) (global.get $IDEF_OFF_WEIGHT)))
  )
  (func $idef_damage (param $def_id i32) (result i32)
    (i32.load (i32.add (call $idef_addr (local.get $def_id)) (global.get $IDEF_OFF_DAMAGE)))
  )
  (func $idef_range (param $def_id i32) (result i32)
    (i32.load (i32.add (call $idef_addr (local.get $def_id)) (global.get $IDEF_OFF_RANGE)))
  )
  (func $idef_ap_cost (param $def_id i32) (result i32)
    (i32.load (i32.add (call $idef_addr (local.get $def_id)) (global.get $IDEF_OFF_AP_COST)))
  )
  (func $idef_heal (param $def_id i32) (result i32)
    (i32.load (i32.add (call $idef_addr (local.get $def_id)) (global.get $IDEF_OFF_HEAL)))
  )
  (func $idef_hunger (param $def_id i32) (result i32)
    (i32.load (i32.add (call $idef_addr (local.get $def_id)) (global.get $IDEF_OFF_HUNGER)))
  )
  (func $idef_thirst (param $def_id i32) (result i32)
    (i32.load (i32.add (call $idef_addr (local.get $def_id)) (global.get $IDEF_OFF_THIRST)))
  )
  (func $idef_max_dur (param $def_id i32) (result i32)
    (i32.load (i32.add (call $idef_addr (local.get $def_id)) (global.get $IDEF_OFF_MAX_DUR)))
  )
  (func $idef_cap_bonus (param $def_id i32) (result i32)
    (i32.load (i32.add (call $idef_addr (local.get $def_id)) (global.get $IDEF_OFF_CAP_BONUS)))
  )
  (func $idef_max_stack (param $def_id i32) (result i32)
    (call $max_i32 (i32.const 1) (i32.load (i32.add (call $idef_addr (local.get $def_id)) (global.get $IDEF_OFF_MAX_STACK))))
  )
  (func $idef_vis_model (param $def_id i32) (result i32)
    (i32.load (i32.add (call $idef_addr (local.get $def_id)) (global.get $IDEF_OFF_VIS_MODEL)))
  )

  (func $rdef_addr (param $recipe_id i32) (result i32)
    (i32.add (global.get $RECIPE_DEF_BASE) (i32.mul (local.get $recipe_id) (global.get $RECIPE_DEF_STRIDE)))
  )

  ;; -------------------------------------------------------------------------
  ;; Runtime Item Instance Helpers (ITEMS_BASE, stride 16)
  ;; -------------------------------------------------------------------------
  (func $item_addr (param $id i32) (result i32)
    (i32.add (global.get $ITEMS_BASE) (i32.mul (local.get $id) (global.get $ITEM_INST_STRIDE)))
  )
  (func $item_def_id (param $id i32) (result i32)
    (i32.load16_u (i32.add (call $item_addr (local.get $id)) (global.get $ITEM_OFF_DEF_ID)))
  )
  (func $item_loc (param $id i32) (result i32)
    (i32.load8_u (i32.add (call $item_addr (local.get $id)) (global.get $ITEM_OFF_LOC)))
  )
  (func $item_x (param $id i32) (result i32)
    (i32.load16_s (i32.add (call $item_addr (local.get $id)) (global.get $ITEM_OFF_X)))
  )
  (func $item_y (param $id i32) (result i32)
    (i32.load16_s (i32.add (call $item_addr (local.get $id)) (global.get $ITEM_OFF_Y)))
  )
  (func $item_qty (param $id i32) (result i32)
    (i32.load16_s (i32.add (call $item_addr (local.get $id)) (global.get $ITEM_OFF_QTY)))
  )
  (func $item_dur (param $id i32) (result i32)
    (i32.load16_s (i32.add (call $item_addr (local.get $id)) (global.get $ITEM_OFF_DUR)))
  )
  (func $item_max_dur (param $id i32) (result i32)
    (i32.load16_s (i32.add (call $item_addr (local.get $id)) (global.get $ITEM_OFF_MAX_DUR)))
  )
  (func $item_owner (param $id i32) (result i32)
    (i32.load16_s (i32.add (call $item_addr (local.get $id)) (global.get $ITEM_OFF_OWNER)))
  )

  (func $item_is_carried (param $id i32) (result i32)
    (local $loc i32)
    (local.set $loc (call $item_loc (local.get $id)))
    (i32.and (i32.ge_u (local.get $loc) (global.get $ILOC_INVENTORY))
             (i32.le_u (local.get $loc) (global.get $ILOC_IN_CONTAINER)))
  )

  (func $item_is_craft_material (param $id i32) (result i32)
    (local $loc i32)
    (local.set $loc (call $item_loc (local.get $id)))
    (i32.or (i32.eq (local.get $loc) (global.get $ILOC_INVENTORY))
            (i32.eq (local.get $loc) (global.get $ILOC_IN_CONTAINER)))
  )

  (func $item_is_lootable (param $id i32) (result i32)
    (local $loc i32)
    (local.set $loc (call $item_loc (local.get $id)))
    (i32.or (i32.eq (local.get $loc) (global.get $ILOC_GROUND))
            (i32.eq (local.get $loc) (global.get $ILOC_CORPSE)))
  )

  ;; Returns 1 if corpse entity_id still holds at least one unlooted item.
  (func $corpse_has_loot (param $corpse_id i32) (result i32)
    (local $id i32)
    (local.set $id (i32.const 1))
    (block $done
      (loop $lp
        (br_if $done (i32.ge_s (local.get $id) (global.get $MAX_ITEMS)))
        (if (i32.and
              (i32.eq (call $item_loc (local.get $id)) (global.get $ILOC_CORPSE))
              (i32.eq (call $item_owner (local.get $id)) (local.get $corpse_id)))
          (then (return (i32.const 1)))
        )
        (local.set $id (i32.add (local.get $id) (i32.const 1)))
        (br $lp)
      )
    )
    (i32.const 0)
  )

  (func $items_reset
    (memory.fill (global.get $ITEMS_BASE) (i32.const 0) (global.get $ITEMS_POOL_SIZE))
    (i32.store (global.get $HDR_ITEM_COUNT) (i32.const 0))
    (i32.store (global.get $HDR_EQ_MELEE_ITEM) (i32.const -1))
    (i32.store (global.get $HDR_EQ_RANGED_ITEM) (i32.const -1))
    (i32.store (global.get $HDR_EQ_BACKPACK_ITEM) (i32.const -1))
    (i32.store (global.get $HDR_CARRY_WEIGHT) (i32.const 0))
    (i32.store (global.get $HDR_CARRY_CAPACITY) (global.get $BASE_CARRY_CAPACITY))
    (i32.store (global.get $HDR_PACK_WEIGHT) (i32.const 0))
    (i32.store (global.get $HDR_PACK_CAPACITY) (i32.const 0))
    (i32.store (global.get $HDR_TORCH_LIT) (i32.const 0))
  )

  ;; Find an existing stack with matching (def_id, loc, x, y, owner) that has room for +qty.
  ;; For TAG_PERISHABLE foods, ONLY merges if freshness is within ~14% (maxDur / 7) so fresh meat
  ;; never inherits stale meat's rapid decay timer!
  (func $item_find_merge_slot
    (param $def_id i32)
    (param $loc i32)
    (param $x i32)
    (param $y i32)
    (param $owner i32)
    (param $add_qty i32)
    (param $new_dur i32)
    (result i32)
    (local $max_s i32)
    (local $id i32)
    (local $is_perish i32)
    (local $tol i32)

    (local.set $max_s (call $idef_max_stack (local.get $def_id)))
    (if (i32.le_s (local.get $max_s) (i32.const 1))
      (then (return (i32.const -1)))
    )

    (local.set $is_perish
      (i32.ne (i32.and (call $idef_tags (local.get $def_id)) (global.get $TAG_PERISHABLE)) (i32.const 0))
    )
    (local.set $tol (call $max_i32 (i32.const 1) (i32.div_s (call $idef_max_dur (local.get $def_id)) (i32.const 7))))

    (local.set $id (i32.const 1))
    (block $done
      (loop $lp
        (br_if $done (i32.ge_s (local.get $id) (global.get $MAX_ITEMS)))
        (if (i32.and
              (i32.eq (call $item_loc (local.get $id)) (local.get $loc))
              (i32.eq (call $item_def_id (local.get $id)) (local.get $def_id)))
          (then
            (if (i32.and
                  (i32.and (i32.eq (call $item_x (local.get $id)) (local.get $x))
                           (i32.eq (call $item_y (local.get $id)) (local.get $y)))
                  (i32.eq (call $item_owner (local.get $id)) (local.get $owner)))
              (then
                (if (i32.le_s (i32.add (call $item_qty (local.get $id)) (local.get $add_qty)) (local.get $max_s))
                  (then
                    (if (i32.or (i32.eqz (local.get $is_perish))
                                (i32.le_s (call $abs_i32 (i32.sub (call $item_dur (local.get $id)) (local.get $new_dur))) (local.get $tol)))
                      (then (return (local.get $id)))
                    )
                  )
                )
              )
            )
          )
        )
        (local.set $id (i32.add (local.get $id) (i32.const 1)))
        (br $lp)
      )
    )
    (i32.const -1)
  )

  ;; Merge `add_qty` items with freshness `new_dur` into existing stack `merge_id` (weighted average freshness!).
  (func $item_merge_into (param $merge_id i32) (param $add_qty i32) (param $new_dur i32)
    (local $addr i32)
    (local $old_qty i32)
    (local $tot_qty i32)
    (local $old_dur i32)
    (local $avg_dur i32)

    (local.set $addr (call $item_addr (local.get $merge_id)))
    (local.set $old_qty (call $item_qty (local.get $merge_id)))
    (local.set $tot_qty (i32.add (local.get $old_qty) (local.get $add_qty)))
    (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_QTY)) (local.get $tot_qty))

    (if (i32.gt_s (call $item_max_dur (local.get $merge_id)) (i32.const 0))
      (then
        (local.set $old_dur (call $item_dur (local.get $merge_id)))
        (local.set $avg_dur
          (i32.div_s
            (i32.add (i32.mul (local.get $old_dur) (local.get $old_qty))
                     (i32.mul (local.get $new_dur) (local.get $add_qty)))
            (call $max_i32 (i32.const 1) (local.get $tot_qty))
          )
        )
        (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_DUR)) (local.get $avg_dur))
      )
    )
  )

  ;; Allocate or merge a fresh stackable item into (loc, x, y, owner) with quantity `qty`.
  (func $item_spawn
    (param $def_id i32)
    (param $loc i32)
    (param $x i32)
    (param $y i32)
    (param $qty i32)
    (param $owner i32)
    (result i32)
    (local $merge_id i32)
    (local $id i32)
    (local $addr i32)
    (local $fresh_dur i32)

    (if (i32.or (i32.le_s (local.get $def_id) (i32.const 0))
                (i32.ge_s (local.get $def_id) (global.get $ITEM_DEF_MAX)))
      (then (return (i32.const -1)))
    )

    (local.set $fresh_dur (call $idef_max_dur (local.get $def_id)))

    ;; Merge into existing matching stack if stackable & freshness matches
    (local.set $merge_id
      (call $item_find_merge_slot
        (local.get $def_id) (local.get $loc) (local.get $x) (local.get $y) (local.get $owner) (local.get $qty) (local.get $fresh_dur)
      )
    )
    (if (i32.gt_s (local.get $merge_id) (i32.const 0))
      (then
        (call $item_merge_into (local.get $merge_id) (local.get $qty) (local.get $fresh_dur))
        (return (local.get $merge_id))
      )
    )

    ;; Allocate fresh slot
    (local.set $id (i32.const 1))
    (block $found
      (loop $scan
        (if (i32.ge_s (local.get $id) (global.get $MAX_ITEMS))
          (then (return (i32.const -1)))
        )
        (br_if $found (i32.eq (call $item_loc (local.get $id)) (global.get $ILOC_FREE)))
        (local.set $id (i32.add (local.get $id) (i32.const 1)))
        (br $scan)
      )
    )

    (local.set $addr (call $item_addr (local.get $id)))
    (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_DEF_ID))  (local.get $def_id))
    (i32.store8  (i32.add (local.get $addr) (global.get $ITEM_OFF_LOC))     (local.get $loc))
    (i32.store8  (i32.add (local.get $addr) (global.get $ITEM_OFF_FLAGS))   (i32.const 0))
    (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_X))       (local.get $x))
    (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_Y))       (local.get $y))
    (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_DUR))     (call $idef_max_dur (local.get $def_id)))
    (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_MAX_DUR)) (call $idef_max_dur (local.get $def_id)))
    (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_QTY))     (call $max_i32 (i32.const 1) (local.get $qty)))
    (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_OWNER))   (local.get $owner))

    (i32.store (global.get $HDR_ITEM_COUNT) (i32.add (i32.load (global.get $HDR_ITEM_COUNT)) (i32.const 1)))
    (local.get $id)
  )

  (func $item_free (param $id i32)
    (local $addr i32)
    (if (i32.or (i32.le_s (local.get $id) (i32.const 0)) (i32.ge_s (local.get $id) (global.get $MAX_ITEMS)))
      (then (return))
    )
    (if (i32.eq (call $item_loc (local.get $id)) (global.get $ILOC_FREE))
      (then (return))
    )
    (local.set $addr (call $item_addr (local.get $id)))
    (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_DEF_ID)) (i32.const 0))
    (i32.store8  (i32.add (local.get $addr) (global.get $ITEM_OFF_LOC))    (global.get $ILOC_FREE))
    (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_QTY))    (i32.const 0))
    (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_OWNER))  (i32.const 0))
    (i32.store (global.get $HDR_ITEM_COUNT) (i32.sub (i32.load (global.get $HDR_ITEM_COUNT)) (i32.const 1)))
  )

  ;; Recalculate SEPARATE Pocket weight/cap and Backpack weight/cap, melee dmg, and Lit Torch flag!
  (func $items_recalc_stats
    (local $id i32)
    (local $loc i32)
    (local $wt i32)
    (local $pkt_wt i32)
    (local $pack_wt i32)
    (local $pkt_cap i32)
    (local $pack_cap i32)
    (local $bp_id i32)
    (local $melee_id i32)
    (local $dmg i32)
    (local $torch i32)

    (local.set $pkt_wt (i32.const 0))
    (local.set $pack_wt (i32.const 0))
    (local.set $id (i32.const 1))
    (block $done
      (loop $lp
        (br_if $done (i32.ge_s (local.get $id) (global.get $MAX_ITEMS)))
        (if (call $item_is_carried (local.get $id))
          (then
            (local.set $loc (call $item_loc (local.get $id)))
            (local.set $wt (i32.mul (call $idef_weight (call $item_def_id (local.get $id))) (call $item_qty (local.get $id))))
            (if (i32.eq (local.get $loc) (global.get $ILOC_IN_CONTAINER))
              (then (local.set $pack_wt (i32.add (local.get $pack_wt) (local.get $wt))))
              (else (local.set $pkt_wt  (i32.add (local.get $pkt_wt)  (local.get $wt))))
            )
          )
        )
        (local.set $id (i32.add (local.get $id) (i32.const 1)))
        (br $lp)
      )
    )

    ;; Pockets have their own fixed weight cap (80 + Athletics*8 + Pack Mule +30)
    (local.set $pkt_cap
      (i32.add
        (global.get $BASE_CARRY_CAPACITY)
        (i32.mul (i32.sub (call $skill_level (global.get $SKILL_ATHLETICS)) (i32.const 1)) (i32.const 8))
      )
    )
    (if (call $has_perk (global.get $PERK_PACK_MULE))
      (then (local.set $pkt_cap (i32.add (local.get $pkt_cap) (i32.const 30))))
    )

    ;; Backpack has its own independent capacity (100w + Pack Mule +20w) when worn!
    (local.set $pack_cap (i32.const 0))
    (local.set $bp_id (i32.load (global.get $HDR_EQ_BACKPACK_ITEM)))
    (if (i32.gt_s (local.get $bp_id) (i32.const 0))
      (then
        (local.set $pack_cap (call $idef_cap_bonus (call $item_def_id (local.get $bp_id))))
        (if (call $has_perk (global.get $PERK_PACK_MULE))
          (then (local.set $pack_cap (i32.add (local.get $pack_cap) (i32.const 20))))
        )
      )
    )

    (i32.store (global.get $HDR_CARRY_WEIGHT)   (local.get $pkt_wt))
    (i32.store (global.get $HDR_CARRY_CAPACITY) (local.get $pkt_cap))
    (i32.store (global.get $HDR_PACK_WEIGHT)    (local.get $pack_wt))
    (i32.store (global.get $HDR_PACK_CAPACITY)  (local.get $pack_cap))

    (local.set $dmg (i32.const 12))
    (local.set $torch (i32.const 0))
    (local.set $melee_id (i32.load (global.get $HDR_EQ_MELEE_ITEM)))
    (if (i32.gt_s (local.get $melee_id) (i32.const 0))
      (then
        (local.set $dmg (call $max_i32 (i32.const 12) (call $idef_damage (call $item_def_id (local.get $melee_id)))))
        (if (i32.ne (i32.and (call $idef_tags (call $item_def_id (local.get $melee_id))) (global.get $TAG_LIGHT_SOURCE)) (i32.const 0))
          (then (local.set $torch (i32.const 1)))
        )
      )
    )
    (i32.store (global.get $HDR_TORCH_LIT) (local.get $torch))
    (i32.store16
      (i32.add (global.get $ENT_ATK_DMG_BASE) (i32.shl (i32.load (global.get $HDR_PLAYER_ID)) (i32.const 1)))
      (local.get $dmg)
    )
  )

  ;; Encode player's visually equipped gear into a compact integer for WebGL2:
  ;;   meleeVis (0..7) + rangedVis (0..7) * 8 + hasBackpack (0..1) * 64
  (func $player_visual_gear_mask (result i32)
    (local $m_id i32)
    (local $r_id i32)
    (local $b_id i32)
    (local $m_vis i32)
    (local $r_vis i32)
    (local $b_vis i32)

    (local.set $m_id (i32.load (global.get $HDR_EQ_MELEE_ITEM)))
    (if (i32.gt_s (local.get $m_id) (i32.const 0))
      (then (local.set $m_vis (call $idef_vis_model (call $item_def_id (local.get $m_id)))))
    )
    (local.set $r_id (i32.load (global.get $HDR_EQ_RANGED_ITEM)))
    (if (i32.gt_s (local.get $r_id) (i32.const 0))
      (then (local.set $r_vis (call $idef_vis_model (call $item_def_id (local.get $r_id)))))
    )
    (local.set $b_id (i32.load (global.get $HDR_EQ_BACKPACK_ITEM)))
    (if (i32.gt_s (local.get $b_id) (i32.const 0))
      (then (local.set $b_vis (i32.const 1)))
    )
    (i32.add
      (local.get $m_vis)
      (i32.add (i32.shl (local.get $r_vis) (i32.const 3)) (i32.shl (local.get $b_vis) (i32.const 6)))
    )
  )

  (func $player_melee_ap (result i32)
    (local $id i32)
    (local $c i32)
    (local.set $id (i32.load (global.get $HDR_EQ_MELEE_ITEM)))
    (if (i32.gt_s (local.get $id) (i32.const 0))
      (then
        (local.set $c (call $idef_ap_cost (call $item_def_id (local.get $id))))
        (if (i32.gt_s (local.get $c) (i32.const 0))
          (then (return (local.get $c)))
        )
      )
    )
    (global.get $COST_MELEE_AP)
  )

  (func $player_ranged_dmg (result i32)
    (local $id i32)
    (local $d i32)
    (local.set $id (i32.load (global.get $HDR_EQ_RANGED_ITEM)))
    (if (i32.gt_s (local.get $id) (i32.const 0))
      (then
        (local.set $d (call $idef_damage (call $item_def_id (local.get $id))))
        (if (i32.gt_s (local.get $d) (i32.const 0))
          (then (return (local.get $d)))
        )
      )
    )
    (i32.const 16)
  )

  (func $player_ranged_range (result i32)
    (local $id i32)
    (local $r i32)
    (local.set $r (global.get $RANGED_MAX_RANGE))
    (local.set $id (i32.load (global.get $HDR_EQ_RANGED_ITEM)))
    (if (i32.gt_s (local.get $id) (i32.const 0))
      (then
        (if (i32.gt_s (call $idef_range (call $item_def_id (local.get $id))) (i32.const 0))
          (then (local.set $r (call $idef_range (call $item_def_id (local.get $id)))))
        )
      )
    )
    (if (call $has_perk (global.get $PERK_STEADY_AIM))
      (then (local.set $r (i32.add (local.get $r) (i32.const 1))))
    )
    (local.get $r)
  )

  (func $player_ranged_ap (result i32)
    (local $id i32)
    (local $c i32)
    (local.set $id (i32.load (global.get $HDR_EQ_RANGED_ITEM)))
    (if (i32.gt_s (local.get $id) (i32.const 0))
      (then
        (local.set $c (call $idef_ap_cost (call $item_def_id (local.get $id))))
        (if (i32.gt_s (local.get $c) (i32.const 0))
          (then (return (local.get $c)))
        )
      )
    )
    (global.get $COST_RANGED_AP)
  )

  ;; Free only ground & corpse items when streaming into a new sector (keeps ALL carried/equipped/backpack gear!).
  (func $items_clear_world_items_for_sector
    (local $id i32)
    (local.set $id (i32.const 1))
    (block $done
      (loop $lp
        (br_if $done (i32.ge_s (local.get $id) (global.get $MAX_ITEMS)))
        (if (call $item_is_lootable (local.get $id))
          (then (call $item_free (local.get $id)))
        )
        (local.set $id (i32.add (local.get $id) (i32.const 1)))
        (br $lp)
      )
    )
  )

  ;; Reduce durability on a weapon item; breaks & unequips cleanly if dur hits 0!
  (func $items_wear_weapon (param $id i32) (param $amt i32)
    (local $max_d i32)
    (local $dur i32)
    (local $def_id i32)
    (local $loc i32)
    (if (i32.or (i32.le_s (local.get $id) (i32.const 0)) (i32.ge_s (local.get $id) (global.get $MAX_ITEMS)))
      (then (return))
    )
    (local.set $max_d (call $item_max_dur (local.get $id)))
    (if (i32.le_s (local.get $max_d) (i32.const 0))
      (then (return))
    )
    (local.set $dur (i32.sub (call $item_dur (local.get $id)) (local.get $amt)))
    (if (i32.gt_s (local.get $dur) (i32.const 0))
      (then
        (i32.store16 (i32.add (call $item_addr (local.get $id)) (global.get $ITEM_OFF_DUR)) (local.get $dur))
        (call $set_dirty (global.get $DIRTY_INVENTORY))
        (return)
      )
    )
    ;; Weapon broke!
    (local.set $def_id (call $item_def_id (local.get $id)))
    (local.set $loc (call $item_loc (local.get $id)))
    (if (i32.eq (local.get $loc) (global.get $ILOC_EQUIP_MELEE))
      (then (i32.store (global.get $HDR_EQ_MELEE_ITEM) (i32.const -1)))
    )
    (if (i32.eq (local.get $loc) (global.get $ILOC_EQUIP_RANGED))
      (then (i32.store (global.get $HDR_EQ_RANGED_ITEM) (i32.const -1)))
    )
    (call $item_free (local.get $id))
    (call $items_recalc_stats)
    (call $push_event
      (global.get $EVT_ITEM_BROKEN) (i32.load (global.get $HDR_PLAYER_ID))
      (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
      (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
      (local.get $def_id) (i32.const 0)
    )
    (call $set_dirty (i32.or (global.get $DIRTY_INVENTORY) (i32.or (global.get $DIRTY_RENDER) (global.get $DIRTY_LOG))))
  )

  ;; Tick freshness on all carried perishable foods (`TAG_PERISHABLE`); spoils & removes at dur <= 0!
  (func $items_tick_perishables (param $delta i32)
    (local $id i32)
    (local $def_id i32)
    (local $dur i32)
    (local $changed i32)

    (if (i32.le_s (local.get $delta) (i32.const 0)) (then (return)))
    (local.set $changed (i32.const 0))
    (local.set $id (i32.const 1))
    (block $done
      (loop $lp
        (br_if $done (i32.ge_s (local.get $id) (global.get $MAX_ITEMS)))
        (if (call $item_is_carried (local.get $id))
          (then
            (local.set $def_id (call $item_def_id (local.get $id)))
            (if (i32.and
                  (i32.ne (i32.and (call $idef_tags (local.get $def_id)) (global.get $TAG_PERISHABLE)) (i32.const 0))
                  (i32.gt_s (call $item_max_dur (local.get $id)) (i32.const 0)))
              (then
                (local.set $dur (i32.sub (call $item_dur (local.get $id)) (local.get $delta)))
                (if (i32.le_s (local.get $dur) (i32.const 0))
                  (then
                    (call $item_free (local.get $id))
                    (call $push_event
                      (global.get $EVT_ITEM_SPOILED) (i32.load (global.get $HDR_PLAYER_ID))
                      (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
                      (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
                      (local.get $def_id) (i32.const 0)
                    )
                    (local.set $changed (i32.const 1))
                  )
                  (else
                    (i32.store16 (i32.add (call $item_addr (local.get $id)) (global.get $ITEM_OFF_DUR)) (local.get $dur))
                  )
                )
              )
            )
          )
        )
        (local.set $id (i32.add (local.get $id) (i32.const 1)))
        (br $lp)
      )
    )
    (if (local.get $changed)
      (then
        (call $items_recalc_stats)
        (call $set_dirty (i32.or (global.get $DIRTY_INVENTORY) (global.get $DIRTY_LOG)))
      )
    )
  )

  ;; Spawn contextual interior loot inside a stamped building based on its real-world purpose:
  ;;   poi_type 0 = Village Home (cloth, bandages, vessel)
  ;;   poi_type 1 = General Store (canned rations, clean water, bandages, scrap metal)
  ;;   poi_type 2 = Isolated Farmstead (wood, rusty pipe, raw meat, animal hide)
  ;;   poi_type 3 = Roadside Workshop (scrap metal, crossbow, backpack)
  (func $items_spawn_poi_loot (param $x0 i32) (param $y0 i32) (param $w i32) (param $h i32) (param $poi_type i32)
    (local $ix i32)
    (local $iy i32)
    (local.set $ix (i32.add (local.get $x0) (i32.const 2)))
    (local.set $iy (i32.add (local.get $y0) (i32.const 2)))

    (if (i32.eqz (local.get $poi_type))
      (then
        (drop (call $item_spawn (i32.const 6)  (global.get $ILOC_GROUND) (local.get $ix) (local.get $iy) (i32.const 2) (i32.const 0))) ;; Cloth Rags x2
        (drop (call $item_spawn (i32.const 7)  (global.get $ILOC_GROUND) (i32.add (local.get $ix) (i32.const 2)) (local.get $iy) (i32.const 1) (i32.const 0))) ;; Clean Bandage
        (drop (call $item_spawn (i32.const 19) (global.get $ILOC_GROUND) (local.get $ix) (i32.add (local.get $iy) (i32.const 1)) (i32.const 1) (i32.const 0))) ;; Water Vessel
        (return)
      )
    )
    (if (i32.eq (local.get $poi_type) (i32.const 1))
      (then
        (drop (call $item_spawn (i32.const 14) (global.get $ILOC_GROUND) (local.get $ix) (local.get $iy) (i32.const 2) (i32.const 0))) ;; Canned Rations x2
        (drop (call $item_spawn (i32.const 21) (global.get $ILOC_GROUND) (i32.add (local.get $ix) (i32.const 2)) (local.get $iy) (i32.const 1) (i32.const 0))) ;; Clean Water
        (drop (call $item_spawn (i32.const 5)  (global.get $ILOC_GROUND) (i32.add (local.get $ix) (i32.const 3)) (i32.add (local.get $iy) (i32.const 1)) (i32.const 2) (i32.const 0))) ;; Scrap Metal x2
        (drop (call $item_spawn (i32.const 8)  (global.get $ILOC_GROUND) (local.get $ix) (i32.add (local.get $iy) (i32.const 2)) (i32.const 1) (i32.const 0))) ;; Herbal Salve
        (return)
      )
    )
    (if (i32.eq (local.get $poi_type) (i32.const 2))
      (then
        (drop (call $item_spawn (i32.const 2)  (global.get $ILOC_GROUND) (local.get $ix) (local.get $iy) (i32.const 1) (i32.const 0))) ;; Rusty Pipe
        (drop (call $item_spawn (i32.const 4)  (global.get $ILOC_GROUND) (i32.add (local.get $ix) (i32.const 2)) (local.get $iy) (i32.const 2) (i32.const 0))) ;; Wooden Branch x2
        (drop (call $item_spawn (i32.const 17) (global.get $ILOC_GROUND) (local.get $ix) (i32.add (local.get $iy) (i32.const 2)) (i32.const 2) (i32.const 0))) ;; Animal Hide x2
        (drop (call $item_spawn (i32.const 16) (global.get $ILOC_GROUND) (i32.add (local.get $ix) (i32.const 3)) (i32.add (local.get $iy) (i32.const 1)) (i32.const 1) (i32.const 0))) ;; Raw Meat
        (return)
      )
    )
    ;; Roadside Workshop
    (drop (call $item_spawn (i32.const 5)  (global.get $ILOC_GROUND) (local.get $ix) (local.get $iy) (i32.const 2) (i32.const 0))) ;; Scrap Metal x2
    (drop (call $item_spawn (i32.const 3)  (global.get $ILOC_GROUND) (i32.add (local.get $ix) (i32.const 2)) (local.get $iy) (i32.const 1) (i32.const 0))) ;; Scrap Crossbow
    (drop (call $item_spawn (i32.const 12) (global.get $ILOC_GROUND) (local.get $ix) (i32.add (local.get $iy) (i32.const 2)) (i32.const 1) (i32.const 0))) ;; Canvas Backpack
  )

  ;; Spawn purposeful POI loot inside settlements + sparse natural herbs/branches in the wild (NO random forest junk!).
  (func $items_spawn_sector_loot (param $sx i32) (param $sy i32)
    (local $n i32)
    (local $tries i32)
    (local $lx i32)
    (local $ly i32)
    (local $def i32)
    (local $sec_seed i32)
    (local $theme i32)

    (if (i32.le_s (i32.load (global.get $HDR_ITEM_DEF_COUNT)) (i32.const 0))
      (then (return))
    )

    (if (i32.and (i32.eqz (local.get $sx)) (i32.eqz (local.get $sy)))
      (then
        ;; Small abandoned traveler's roadside bundle at crossroads (32, 32)
        (drop (call $item_spawn (i32.const 5)  (global.get $ILOC_GROUND) (i32.const 33) (i32.const 32) (i32.const 2) (i32.const 0))) ;; Scrap Metal x2
        (drop (call $item_spawn (i32.const 9)  (global.get $ILOC_GROUND) (i32.const 31) (i32.const 32) (i32.const 2) (i32.const 0))) ;; Wild Herbs x2
        (drop (call $item_spawn (i32.const 12) (global.get $ILOC_GROUND) (i32.const 32) (i32.const 30) (i32.const 1) (i32.const 0))) ;; Canvas Backpack

        ;; Meaningful interior loot inside Sector (0,0)'s purposeful buildings!
        (call $items_spawn_poi_loot (i32.const 23) (i32.const 24) (i32.const 7) (i32.const 6) (i32.const 0)) ;; West Hamlet Home A
        (call $items_spawn_poi_loot (i32.const 14) (i32.const 24) (i32.const 7) (i32.const 6) (i32.const 0)) ;; West Hamlet Home B
        (call $items_spawn_poi_loot (i32.const 35) (i32.const 24) (i32.const 8) (i32.const 6) (i32.const 1)) ;; Bandit-Held General Store
        (call $items_spawn_poi_loot (i32.const 23) (i32.const 36) (i32.const 8) (i32.const 6) (i32.const 2)) ;; Isolated Farmstead
      )
      (else
        (local.set $sec_seed
          (i32.or
            (i32.xor
              (i32.load (global.get $HDR_WORLD_SEED))
              (i32.xor (i32.mul (local.get $sx) (i32.const 73856093))
                       (i32.mul (local.get $sy) (i32.const 19349663)))
            )
            (i32.const 1)
          )
        )
        (local.set $theme (i32.rem_u (call $abs_i32 (local.get $sec_seed)) (i32.const 3)))
        (if (i32.eqz (local.get $theme))
          (then
            (call $items_spawn_poi_loot (i32.const 16) (i32.const 23) (i32.const 7) (i32.const 6) (i32.const 0))
            (call $items_spawn_poi_loot (i32.const 24) (i32.const 23) (i32.const 7) (i32.const 6) (i32.const 0))
            (call $items_spawn_poi_loot (i32.const 20) (i32.const 35) (i32.const 7) (i32.const 6) (i32.const 0))
            (call $items_spawn_poi_loot (i32.const 36) (i32.const 24) (i32.const 8) (i32.const 6) (i32.const 1))
          )
          (else
            (if (i32.eq (local.get $theme) (i32.const 1))
              (then
                (call $items_spawn_poi_loot (i32.const 18) (i32.const 38) (i32.const 8) (i32.const 6) (i32.const 2))
                (call $items_spawn_poi_loot (i32.const 36) (i32.const 24) (i32.const 9) (i32.const 6) (i32.const 3))
              )
              (else
                (call $items_spawn_poi_loot (i32.const 36) (i32.const 35) (i32.const 9) (i32.const 6) (i32.const 1))
                (call $items_spawn_poi_loot (i32.const 15) (i32.const 18) (i32.const 7) (i32.const 6) (i32.const 0))
              )
            )
          )
        )
      )
    )

    ;; Outdoors in nature: ONLY sparse Wild Herbs (7) & fallen Wooden Branches (4) — zero random forest clutter!
    (local.set $n (i32.const 0))
    (local.set $tries (i32.const 0))
    (block $done
      (loop $lp
        (br_if $done (i32.ge_s (local.get $n) (i32.const 11)))
        (br_if $done (i32.ge_s (local.get $tries) (i32.const 200)))
        (local.set $tries (i32.add (local.get $tries) (i32.const 1)))

        (local.set $lx (i32.add (i32.const 3) (i32.rem_u (call $rng_next) (i32.const 58))))
        (local.set $ly (i32.add (i32.const 3) (i32.rem_u (call $rng_next) (i32.const 58))))
        (if (i32.and (call $world_is_passable (local.get $lx) (local.get $ly))
                     (i32.eq (call $world_tile_terrain (local.get $lx) (local.get $ly)) (global.get $TERRAIN_GRASS)))
          (then
            (local.set $def (select (i32.const 9) (i32.const 4) (i32.lt_u (local.get $n) (i32.const 7))))
            (drop (call $item_spawn (local.get $def) (global.get $ILOC_GROUND) (local.get $lx) (local.get $ly) (i32.const 1) (i32.const 0)))
            (local.set $n (i32.add (local.get $n) (i32.const 1)))
          )
        )
        (br $lp)
      )
    )
  )

  ;; Spawn starter kit (stacked!) + Sector (0,0) salvage.
  (func $items_spawn_initial_world_loot
    (local $knife_id i32)
    (local $sling_id i32)

    (if (i32.le_s (i32.load (global.get $HDR_ITEM_DEF_COUNT)) (i32.const 0))
      (then (return))
    )

    (local.set $knife_id (call $item_spawn (i32.const 1)  (global.get $ILOC_EQUIP_MELEE)  (i32.const 1) (i32.const 0) (i32.const 1) (i32.const 0)))
    (i32.store (global.get $HDR_EQ_MELEE_ITEM) (local.get $knife_id))
    (local.set $sling_id (call $item_spawn (i32.const 23) (global.get $ILOC_EQUIP_RANGED) (i32.const 1) (i32.const 0) (i32.const 1) (i32.const 0)))
    (i32.store (global.get $HDR_EQ_RANGED_ITEM) (local.get $sling_id))
    (drop (call $item_spawn (i32.const 6)  (global.get $ILOC_INVENTORY) (i32.const 1) (i32.const 0) (i32.const 2) (i32.const 0)))
    (drop (call $item_spawn (i32.const 7)  (global.get $ILOC_INVENTORY) (i32.const 1) (i32.const 0) (i32.const 1) (i32.const 0)))
    (drop (call $item_spawn (i32.const 4)  (global.get $ILOC_INVENTORY) (i32.const 1) (i32.const 0) (i32.const 1) (i32.const 0)))
    (drop (call $item_spawn (i32.const 14) (global.get $ILOC_INVENTORY) (i32.const 1) (i32.const 0) (i32.const 1) (i32.const 0))) ;; Starter Canned Rations

    (call $items_spawn_sector_loot (i32.const 0) (i32.const 0))
    (call $items_recalc_stats)
  )

  ;; Populate loot directly ON a fallen corpse (ILOC_CORPSE, owner = corpse_id):
  ;;   - Armed Raiders drop their ACTUAL equipped weapon + salvage!
  ;;   - Animals drop Raw Meat (16) and Animal Hide (17)!
  (func $items_populate_corpse_loot (param $corpse_id i32) (param $kind i32) (param $x i32) (param $y i32)
    (local $roll i32)
    (local $def i32)
    (local $wep i32)
    (if (i32.le_s (i32.load (global.get $HDR_ITEM_DEF_COUNT)) (i32.const 0))
      (then (return))
    )

    ;; Animals (KIND_WOLF=4 .. KIND_BISON=9) drop Raw Meat & Animal Hide
    (if (i32.ge_s (local.get $kind) (global.get $KIND_WOLF))
      (then
        (if (i32.eq (local.get $kind) (global.get $KIND_HARE))
          (then
            (drop (call $item_spawn (i32.const 16) (global.get $ILOC_CORPSE) (local.get $x) (local.get $y) (i32.const 1) (local.get $corpse_id)))
            (return)
          )
        )
        (if (i32.or (i32.eq (local.get $kind) (global.get $KIND_BEAR))
                    (i32.eq (local.get $kind) (global.get $KIND_BISON)))
          (then
            (drop (call $item_spawn (i32.const 16) (global.get $ILOC_CORPSE) (local.get $x) (local.get $y) (i32.const 3) (local.get $corpse_id)))
            (drop (call $item_spawn (i32.const 17) (global.get $ILOC_CORPSE) (local.get $x) (local.get $y) (i32.const 2) (local.get $corpse_id)))
            (return)
          )
        )
        ;; Wolf, Boar, Deer
        (drop (call $item_spawn (i32.const 16) (global.get $ILOC_CORPSE) (local.get $x) (local.get $y) (i32.const 2) (local.get $corpse_id)))
        (drop (call $item_spawn (i32.const 17) (global.get $ILOC_CORPSE) (local.get $x) (local.get $y) (i32.const 1) (local.get $corpse_id)))
        (return)
      )
    )

    ;; Humanoid Raider drops their ACTUAL equipped weapon!
    (local.set $wep (call $ent_weapon_def (local.get $corpse_id)))
    (if (i32.gt_s (local.get $wep) (i32.const 0))
      (then
        (drop (call $item_spawn (local.get $wep) (global.get $ILOC_CORPSE) (local.get $x) (local.get $y) (i32.const 1) (local.get $corpse_id)))
      )
    )

    (local.set $roll (i32.rem_u (call $rng_next) (i32.const 100)))
    (if (i32.eq (local.get $kind) (global.get $KIND_BRUTE))
      (then
        (drop (call $item_spawn (i32.const 5) (global.get $ILOC_CORPSE) (local.get $x) (local.get $y) (i32.const 2) (local.get $corpse_id)))
      )
      (else
        (if (i32.eq (local.get $kind) (global.get $KIND_SCOUT))
          (then
            (local.set $def (select (i32.const 7) (i32.const 6) (i32.lt_u (local.get $roll) (i32.const 55))))
            (drop (call $item_spawn (local.get $def) (global.get $ILOC_CORPSE) (local.get $x) (local.get $y) (i32.const 2) (local.get $corpse_id)))
          )
          (else
            (local.set $def (select (i32.const 5) (i32.const 6) (i32.lt_u (local.get $roll) (i32.const 55))))
            (drop (call $item_spawn (local.get $def) (global.get $ILOC_CORPSE) (local.get $x) (local.get $y) (i32.const 1) (local.get $corpse_id)))
            (if (i32.lt_u (i32.rem_u (call $rng_next) (i32.const 100)) (i32.const 45))
              (then
                (drop (call $item_spawn (i32.const 7) (global.get $ILOC_CORPSE) (local.get $x) (local.get $y) (i32.const 1) (local.get $corpse_id)))
              )
            )
          )
        )
      )
    )
  )

  ;; Choose best container for adding `qty` of `def_id` (freshness `dur`) to player:
  ;;   1. Equipped Backpack FIRST if Backpack already holds a mergeable stack of `def_id` and has weight room!
  ;;   2. Pockets if Pockets have weight room!
  ;;   3. Equipped Backpack if Backpack has weight room!
  ;;   0 = Overburdened (neither container has weight room).
  (func $player_choose_dest_loc (param $def_id i32) (param $qty i32) (param $dur i32) (result i32)
    (local $wt i32)
    (local $bp_id i32)
    (local $pid i32)

    (local.set $wt (i32.mul (call $idef_weight (local.get $def_id)) (local.get $qty)))
    (local.set $bp_id (i32.load (global.get $HDR_EQ_BACKPACK_ITEM)))
    (local.set $pid   (i32.load (global.get $HDR_PLAYER_ID)))

    ;; Priority 1: Already stacked in Backpack & Backpack has room -> keep organized in Backpack!
    (if (i32.and
          (i32.gt_s (local.get $bp_id) (i32.const 0))
          (i32.le_s (i32.add (i32.load (global.get $HDR_PACK_WEIGHT)) (local.get $wt))
                    (i32.load (global.get $HDR_PACK_CAPACITY))))
      (then
        (if (i32.gt_s
              (call $item_find_merge_slot
                (local.get $def_id) (global.get $ILOC_IN_CONTAINER)
                (local.get $pid) (local.get $bp_id) (i32.const 0)
                (local.get $qty) (local.get $dur)
              )
              (i32.const 0))
          (then (return (global.get $ILOC_IN_CONTAINER)))
        )
      )
    )

    ;; Priority 2: Pockets have weight room
    (if (i32.le_s (i32.add (i32.load (global.get $HDR_CARRY_WEIGHT)) (local.get $wt))
                  (i32.load (global.get $HDR_CARRY_CAPACITY)))
      (then (return (global.get $ILOC_INVENTORY)))
    )

    ;; Priority 3: Overflow into equipped Backpack
    (if (i32.and
          (i32.gt_s (local.get $bp_id) (i32.const 0))
          (i32.le_s (i32.add (i32.load (global.get $HDR_PACK_WEIGHT)) (local.get $wt))
                    (i32.load (global.get $HDR_PACK_CAPACITY))))
      (then (return (global.get $ILOC_IN_CONTAINER)))
    )

    (i32.const 0)
  )

  ;; -------------------------------------------------------------------------
  ;; Stack-Aware Tag-Based Crafting Verification & Execution
  ;; -------------------------------------------------------------------------
  (func $can_craft_recipe (export "can_craft_recipe") (param $recipe_id i32) (result i32)
    (local $raddr i32)
    (local $out_def i32)
    (local $req1 i32)
    (local $cnt1 i32)
    (local $req2 i32)
    (local $cnt2 i32)
    (local $tool i32)
    (local $has_tool i32)
    (local $m1 i32)
    (local $m2 i32)
    (local $both i32)
    (local $id i32)
    (local $def_id i32)
    (local $tags i32)
    (local $qty i32)
    (local $ok1 i32)
    (local $ok2 i32)
    (local $rflags i32)

    (if (i32.or (i32.le_s (local.get $recipe_id) (i32.const 0))
                (i32.ge_s (local.get $recipe_id) (global.get $RECIPE_DEF_MAX)))
      (then (return (i32.const 0)))
    )
    (local.set $raddr   (call $rdef_addr (local.get $recipe_id)))
    (local.set $out_def (i32.load (i32.add (local.get $raddr) (global.get $RDEF_OFF_OUT_DEF_ID))))
    (local.set $rflags  (i32.load (i32.add (local.get $raddr) (global.get $RDEF_OFF_FLAGS))))
    (if (i32.and
          (i32.eqz (local.get $out_def))
          (i32.eqz (i32.and (local.get $rflags) (global.get $RFLAG_PLACES_FIRE))))
      (then (return (i32.const 0)))
    )
    (if (i32.ne (i32.and (local.get $rflags) (global.get $RFLAG_NEEDS_FIRE)) (i32.const 0))
      (then
        (if (i32.eqz (call $world_is_near_campfire (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))))
          (then (return (i32.const 0)))
        )
      )
    )

    (local.set $req1 (i32.load (i32.add (local.get $raddr) (global.get $RDEF_OFF_REQ_TAG1))))
    (local.set $cnt1 (i32.load (i32.add (local.get $raddr) (global.get $RDEF_OFF_REQ_CNT1))))
    (local.set $req2 (i32.load (i32.add (local.get $raddr) (global.get $RDEF_OFF_REQ_TAG2))))
    (local.set $cnt2 (i32.load (i32.add (local.get $raddr) (global.get $RDEF_OFF_REQ_CNT2))))
    (local.set $tool (i32.load (i32.add (local.get $raddr) (global.get $RDEF_OFF_TOOL_TAG))))
    (local.set $has_tool (i32.eqz (local.get $tool)))

    (local.set $m1 (i32.const 0))
    (local.set $m2 (i32.const 0))
    (local.set $both (i32.const 0))

    (local.set $id (i32.const 1))
    (block $done
      (loop $lp
        (br_if $done (i32.ge_s (local.get $id) (global.get $MAX_ITEMS)))
        (if (call $item_is_carried (local.get $id))
          (then
            (local.set $def_id (call $item_def_id (local.get $id)))
            (local.set $tags   (call $idef_tags (local.get $def_id)))
            (local.set $qty    (call $item_qty (local.get $id)))
            (if (i32.ne (i32.and (local.get $tags) (local.get $tool)) (i32.const 0))
              (then (local.set $has_tool (i32.const 1)))
            )
            ;; Count ALL unequipped materials across Pockets AND Backpack, excluding self-output (e.g. Roasted Meat -> Roasted Meat)!
            (if (i32.and (call $item_is_craft_material (local.get $id))
                         (i32.or (i32.eqz (local.get $out_def)) (i32.ne (local.get $def_id) (local.get $out_def))))
              (then
                (local.set $ok1 (i32.and (i32.gt_s (local.get $cnt1) (i32.const 0))
                                         (i32.ne (i32.and (local.get $tags) (local.get $req1)) (i32.const 0))))
                (local.set $ok2 (i32.and (i32.gt_s (local.get $cnt2) (i32.const 0))
                                         (i32.ne (i32.and (local.get $tags) (local.get $req2)) (i32.const 0))))
                (if (i32.and (local.get $ok1) (local.get $ok2))
                  (then (local.set $both (i32.add (local.get $both) (local.get $qty))))
                  (else
                    (if (local.get $ok1) (then (local.set $m1 (i32.add (local.get $m1) (local.get $qty)))))
                    (if (local.get $ok2) (then (local.set $m2 (i32.add (local.get $m2) (local.get $qty)))))
                  )
                )
              )
            )
          )
        )
        (local.set $id (i32.add (local.get $id) (i32.const 1)))
        (br $lp)
      )
    )

    (if (i32.eqz (local.get $has_tool))
      (then (return (i32.const 0)))
    )

    (i32.ge_s
      (local.get $both)
      (i32.add
        (call $max_i32 (i32.const 0) (i32.sub (local.get $cnt1) (local.get $m1)))
        (call $max_i32 (i32.const 0) (i32.sub (local.get $cnt2) (local.get $m2)))
      )
    )
  )

  ;; Consume `count` total units across ALL unequipped carried items (Pockets + Backpack) matching `tag_mask`.
  ;; Skips `exclude_def_id` (so crafting Roasted Meat never eats Roasted Meat!).
  ;; Always selects the matching perishable closest to spoilage (lowest dur) FIRST before fresh/non-perishable items!
  (func $consume_tagged_materials (param $tag_mask i32) (param $count i32) (param $avoid_tag i32) (param $exclude_def_id i32)
    (local $rem i32)
    (local $pass i32)
    (local $id i32)
    (local $def_id i32)
    (local $tags i32)
    (local $qty i32)
    (local $take i32)
    (local $best_id i32)
    (local $best_score i32)
    (local $score i32)

    (local.set $rem (local.get $count))
    (local.set $pass (i32.const 0))
    (block $all_done
      (loop $pass_lp
        (br_if $all_done (i32.le_s (local.get $rem) (i32.const 0)))
        (br_if $all_done (i32.ge_s (local.get $pass) (i32.const 2)))

        (block $pick_done
          (loop $pick_lp
            (br_if $pick_done (i32.le_s (local.get $rem) (i32.const 0)))

            ;; Find best candidate across Pockets + Backpack:
            ;;   Perishable items score = dur (0..32767) -> lowest remaining freshness consumed FIRST!
            ;;   Non-perishable items score = 100000 + id -> consumed only after perishables!
            (local.set $best_id (i32.const -1))
            (local.set $best_score (i32.const 2000000000))
            (local.set $id (i32.const 1))
            (block $scan_done
              (loop $scan
                (br_if $scan_done (i32.ge_s (local.get $id) (global.get $MAX_ITEMS)))
                (if (call $item_is_craft_material (local.get $id))
                  (then
                    (local.set $def_id (call $item_def_id (local.get $id)))
                    (if (i32.or (i32.eqz (local.get $exclude_def_id)) (i32.ne (local.get $def_id) (local.get $exclude_def_id)))
                      (then
                        (local.set $tags (call $idef_tags (local.get $def_id)))
                        (if (i32.ne (i32.and (local.get $tags) (local.get $tag_mask)) (i32.const 0))
                          (then
                            (if (i32.or (i32.eq (local.get $pass) (i32.const 1))
                                        (i32.eqz (i32.and (local.get $tags) (local.get $avoid_tag))))
                              (then
                                (if (i32.and (i32.ne (i32.and (local.get $tags) (global.get $TAG_PERISHABLE)) (i32.const 0))
                                             (i32.gt_s (call $item_max_dur (local.get $id)) (i32.const 0)))
                                  (then (local.set $score (call $max_i32 (i32.const 0) (call $item_dur (local.get $id)))))
                                  (else (local.set $score (i32.add (i32.const 100000) (local.get $id))))
                                )
                                (if (i32.lt_s (local.get $score) (local.get $best_score))
                                  (then
                                    (local.set $best_score (local.get $score))
                                    (local.set $best_id (local.get $id))
                                  )
                                )
                              )
                            )
                          )
                        )
                      )
                    )
                  )
                )
                (local.set $id (i32.add (local.get $id) (i32.const 1)))
                (br $scan)
              )
            )

            (br_if $pick_done (i32.le_s (local.get $best_id) (i32.const 0)))
            (local.set $qty (call $item_qty (local.get $best_id)))
            (local.set $take (call $min_i32 (local.get $rem) (local.get $qty)))
            (local.set $rem (i32.sub (local.get $rem) (local.get $take)))
            (if (i32.ge_s (local.get $take) (local.get $qty))
              (then (call $item_free (local.get $best_id)))
              (else
                (i32.store16
                  (i32.add (call $item_addr (local.get $best_id)) (global.get $ITEM_OFF_QTY))
                  (i32.sub (local.get $qty) (local.get $take))
                )
              )
            )
            (br $pick_lp)
          )
        )
        (local.set $pass (i32.add (local.get $pass) (i32.const 1)))
        (br $pass_lp)
      )
    )
  )

  ;; -------------------------------------------------------------------------
  ;; Player Item, Corpse-Looting & Crafting Commands
  ;; -------------------------------------------------------------------------

  ;; Pick up a ground OR corpse item (or first nearby lootable item if target_id <= 0).
  ;; Automatically merges into existing matching inventory stacks!
  (func $cmd_pickup_item (param $target_id i32) (result i32)
    (local $px i32)
    (local $py i32)
    (local $id i32)
    (local $found i32)
    (local $addr i32)
    (local $def_id i32)
    (local $qty i32)
    (local $from_corpse i32)
    (local $wt i32)
    (local $cur_wt i32)
    (local $cap i32)
    (local $merge_id i32)

    (local.set $px (i32.load (global.get $HDR_PLAYER_X)))
    (local.set $py (i32.load (global.get $HDR_PLAYER_Y)))
    (local.set $found (i32.const -1))

    (if (i32.gt_s (local.get $target_id) (i32.const 0))
      (then
        (if (i32.and
              (call $item_is_lootable (local.get $target_id))
              (i32.le_s (call $chebyshev_dist (local.get $px) (local.get $py)
                                              (call $item_x (local.get $target_id))
                                              (call $item_y (local.get $target_id)))
                        (i32.const 1)))
          (then (local.set $found (local.get $target_id)))
        )
      )
      (else
        (local.set $id (i32.const 1))
        (block $done
          (loop $lp
            (br_if $done (i32.ge_s (local.get $id) (global.get $MAX_ITEMS)))
            (if (call $item_is_lootable (local.get $id))
              (then
                (if (i32.le_s (call $chebyshev_dist (local.get $px) (local.get $py)
                                                    (call $item_x (local.get $id))
                                                    (call $item_y (local.get $id)))
                              (i32.const 1))
                  (then
                    (local.set $found (local.get $id))
                    (br $done)
                  )
                )
              )
            )
            (local.set $id (i32.add (local.get $id) (i32.const 1)))
            (br $lp)
          )
        )
      )
    )

    (if (i32.le_s (local.get $found) (i32.const 0))
      (then (return (i32.const 0)))
    )

    (local.set $def_id (call $item_def_id (local.get $found)))
    (local.set $qty    (call $item_qty (local.get $found)))
    (local.set $from_corpse (i32.eq (call $item_loc (local.get $found)) (global.get $ILOC_CORPSE)))
    (local.set $wt     (i32.mul (call $idef_weight (local.get $def_id)) (local.get $qty)))
    (local.set $cur_wt (i32.load (global.get $HDR_CARRY_WEIGHT)))
    (local.set $cap    (i32.load (global.get $HDR_CARRY_CAPACITY)))

    ;; Smart container routing:
    ;;   1. Already stacked in equipped Backpack -> merge into Backpack!
    ;;   2. Pockets if room -> Pockets!
    ;;   3. Overflow into equipped Backpack!
    (local.set $id (call $player_choose_dest_loc (local.get $def_id) (local.get $qty) (call $item_dur (local.get $found))))
    (if (i32.eqz (local.get $id))
      (then
        (call $push_event
          (global.get $EVT_OVERBURDENED) (i32.load (global.get $HDR_PLAYER_ID))
          (local.get $px) (local.get $py) (local.get $px) (local.get $py)
          (local.get $wt) (i32.sub (local.get $cap) (local.get $cur_wt))
        )
        (call $set_dirty (global.get $DIRTY_LOG))
        (return (i32.const 0))
      )
    )

    (if (i32.eqz (call $ensure_player_ap (global.get $COST_PICKUP_AP) (i32.const 0)))
      (then (return (i32.const 0)))
    )

    (local.set $merge_id
      (call $item_find_merge_slot
        (local.get $def_id) (local.get $id)
        (i32.load (global.get $HDR_PLAYER_ID))
        (select (i32.load (global.get $HDR_EQ_BACKPACK_ITEM)) (i32.const 0) (i32.eq (local.get $id) (global.get $ILOC_IN_CONTAINER)))
        (i32.const 0)
        (local.get $qty) (call $item_dur (local.get $found))
      )
    )
    (if (i32.gt_s (local.get $merge_id) (i32.const 0))
      (then
        (call $item_merge_into (local.get $merge_id) (local.get $qty) (call $item_dur (local.get $found)))
        (call $item_free (local.get $found))
      )
      (else
        (local.set $addr (call $item_addr (local.get $found)))
        (i32.store8  (i32.add (local.get $addr) (global.get $ITEM_OFF_LOC))   (local.get $id))
        (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_X))     (i32.load (global.get $HDR_PLAYER_ID)))
        (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_Y))
          (select (i32.load (global.get $HDR_EQ_BACKPACK_ITEM)) (i32.const 0) (i32.eq (local.get $id) (global.get $ILOC_IN_CONTAINER))))
        (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_OWNER)) (i32.const 0))
      )
    )

    (call $items_recalc_stats)
    (call $push_event
      (global.get $EVT_ITEM_PICKED) (i32.load (global.get $HDR_PLAYER_ID))
      (local.get $px) (local.get $py) (local.get $px) (local.get $py)
      (local.get $def_id)
      (i32.or (i32.shl (local.get $qty) (i32.const 16)) (local.get $from_corpse))
    )
    (call $spend_player_ap (global.get $COST_PICKUP_AP) (i32.const 0))
    (call $set_dirty (i32.or (global.get $DIRTY_INVENTORY) (global.get $DIRTY_LOG)))
    (i32.const 1)
  )

  ;; Loot ALL nearby ground & corpse items (dist <= 1) that fit within carry capacity in one brisk 40 AP scoop!
  (func $cmd_pickup_all (result i32)
    (local $px i32)
    (local $py i32)
    (local $id i32)
    (local $def_id i32)
    (local $qty i32)
    (local $wt i32)
    (local $cur_wt i32)
    (local $cap i32)
    (local $from_corpse i32)
    (local $merge_id i32)
    (local $addr i32)
    (local $taken_any i32)
    (local $over_any i32)
    (local $over_wt i32)
    (local $bp_id i32)
    (local $pack_wt i32)
    (local $pack_cap i32)
    (local $dest_loc i32)
    (local $dest_y i32)

    (local.set $px (i32.load (global.get $HDR_PLAYER_X)))
    (local.set $py (i32.load (global.get $HDR_PLAYER_Y)))
    (local.set $taken_any (i32.const 0))
    (local.set $over_any (i32.const 0))
    (local.set $over_wt (i32.const 0))

    ;; Ensure player can afford the 40 AP scoop before modifying items
    (if (i32.eqz (call $ensure_player_ap (global.get $COST_PICKUP_AP) (i32.const 0)))
      (then (return (i32.const 0)))
    )

    (local.set $cur_wt   (i32.load (global.get $HDR_CARRY_WEIGHT)))
    (local.set $cap      (i32.load (global.get $HDR_CARRY_CAPACITY)))
    (local.set $bp_id    (i32.load (global.get $HDR_EQ_BACKPACK_ITEM)))
    (local.set $pack_wt  (i32.load (global.get $HDR_PACK_WEIGHT)))
    (local.set $pack_cap (i32.load (global.get $HDR_PACK_CAPACITY)))

    (local.set $id (i32.const 1))
    (block $done
      (loop $lp
        (br_if $done (i32.ge_s (local.get $id) (global.get $MAX_ITEMS)))
        (if (call $item_is_lootable (local.get $id))
          (then
            (if (i32.le_s (call $chebyshev_dist (local.get $px) (local.get $py)
                                                (call $item_x (local.get $id))
                                                (call $item_y (local.get $id)))
                          (i32.const 1))
              (then
                (local.set $def_id (call $item_def_id (local.get $id)))
                (local.set $qty    (call $item_qty (local.get $id)))
                (local.set $wt     (i32.mul (call $idef_weight (local.get $def_id)) (local.get $qty)))
                (local.set $dest_loc (i32.const 0))
                (local.set $dest_y (i32.const 0))
                ;; Priority 1: If already stacked in equipped Backpack & Backpack has room -> merge into Backpack!
                (if (i32.and (i32.gt_s (local.get $bp_id) (i32.const 0))
                             (i32.le_s (i32.add (local.get $pack_wt) (local.get $wt)) (local.get $pack_cap)))
                  (then
                    (if (i32.gt_s
                          (call $item_find_merge_slot
                            (local.get $def_id) (global.get $ILOC_IN_CONTAINER)
                            (i32.load (global.get $HDR_PLAYER_ID)) (local.get $bp_id) (i32.const 0)
                            (local.get $qty) (call $item_dur (local.get $id))
                          )
                          (i32.const 0))
                      (then
                        (local.set $dest_loc (global.get $ILOC_IN_CONTAINER))
                        (local.set $dest_y (local.get $bp_id))
                        (local.set $pack_wt (i32.add (local.get $pack_wt) (local.get $wt)))
                      )
                    )
                  )
                )
                ;; Priority 2: Pockets if room, else Priority 3: overflow into Backpack!
                (if (i32.eqz (local.get $dest_loc))
                  (then
                    (if (i32.le_s (i32.add (local.get $cur_wt) (local.get $wt)) (local.get $cap))
                      (then
                        (local.set $dest_loc (global.get $ILOC_INVENTORY))
                        (local.set $cur_wt (i32.add (local.get $cur_wt) (local.get $wt)))
                      )
                      (else
                        (if (i32.and (i32.gt_s (local.get $bp_id) (i32.const 0))
                                     (i32.le_s (i32.add (local.get $pack_wt) (local.get $wt)) (local.get $pack_cap)))
                          (then
                            (local.set $dest_loc (global.get $ILOC_IN_CONTAINER))
                            (local.set $dest_y (local.get $bp_id))
                            (local.set $pack_wt (i32.add (local.get $pack_wt) (local.get $wt)))
                          )
                        )
                      )
                    )
                  )
                )
                (if (i32.gt_s (local.get $dest_loc) (i32.const 0))
                  (then
                    (local.set $from_corpse (i32.eq (call $item_loc (local.get $id)) (global.get $ILOC_CORPSE)))
                    (local.set $merge_id
                      (call $item_find_merge_slot
                        (local.get $def_id) (local.get $dest_loc)
                        (i32.load (global.get $HDR_PLAYER_ID)) (local.get $dest_y) (i32.const 0)
                        (local.get $qty) (call $item_dur (local.get $id))
                      )
                    )
                    (if (i32.gt_s (local.get $merge_id) (i32.const 0))
                      (then
                        (call $item_merge_into (local.get $merge_id) (local.get $qty) (call $item_dur (local.get $id)))
                        (call $item_free (local.get $id))
                      )
                      (else
                        (local.set $addr (call $item_addr (local.get $id)))
                        (i32.store8  (i32.add (local.get $addr) (global.get $ITEM_OFF_LOC))   (local.get $dest_loc))
                        (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_X))     (i32.load (global.get $HDR_PLAYER_ID)))
                        (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_Y))     (local.get $dest_y))
                        (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_OWNER)) (i32.const 0))
                      )
                    )
                    (call $push_event
                      (global.get $EVT_ITEM_PICKED) (i32.load (global.get $HDR_PLAYER_ID))
                      (local.get $px) (local.get $py) (local.get $px) (local.get $py)
                      (local.get $def_id)
                      (i32.or (i32.shl (local.get $qty) (i32.const 16)) (local.get $from_corpse))
                    )
                    (local.set $taken_any (i32.const 1))
                  )
                  (else
                    (local.set $over_any (i32.const 1))
                    (local.set $over_wt (local.get $wt))
                  )
                )
              )
            )
          )
        )
        (local.set $id (i32.add (local.get $id) (i32.const 1)))
        (br $lp)
      )
    )

    (if (local.get $over_any)
      (then
        (call $push_event
          (global.get $EVT_OVERBURDENED) (i32.load (global.get $HDR_PLAYER_ID))
          (local.get $px) (local.get $py) (local.get $px) (local.get $py)
          (local.get $over_wt) (i32.sub (local.get $cap) (local.get $cur_wt))
        )
        (call $set_dirty (global.get $DIRTY_LOG))
      )
    )

    (if (local.get $taken_any)
      (then
        (call $items_recalc_stats)
        (call $spend_player_ap (global.get $COST_PICKUP_AP) (i32.const 0))
        (call $set_dirty (i32.or (global.get $DIRTY_INVENTORY) (i32.or (global.get $DIRTY_RENDER) (global.get $DIRTY_LOG))))
        (return (i32.const 1))
      )
    )
    (i32.const 0)
  )

  ;; Drop carried item stack onto player's current tile (merging with ground stack if any).
  (func $cmd_drop_item (param $id i32) (result i32)
    (local $loc i32)
    (local $addr i32)
    (local $px i32)
    (local $py i32)
    (local $i i32)
    (local $merge_id i32)
    (local $qty i32)

    (if (i32.or (i32.le_s (local.get $id) (i32.const 0)) (i32.ge_s (local.get $id) (global.get $MAX_ITEMS)))
      (then (return (i32.const 0)))
    )
    (if (i32.eqz (call $item_is_carried (local.get $id)))
      (then (return (i32.const 0)))
    )
    (if (i32.eqz (call $ensure_player_ap (global.get $COST_DROP_AP) (i32.const 0)))
      (then (return (i32.const 0)))
    )

    (local.set $loc (call $item_loc (local.get $id)))
    (if (i32.eq (local.get $loc) (global.get $ILOC_EQUIP_MELEE))
      (then (i32.store (global.get $HDR_EQ_MELEE_ITEM) (i32.const -1)))
    )
    (if (i32.eq (local.get $loc) (global.get $ILOC_EQUIP_RANGED))
      (then (i32.store (global.get $HDR_EQ_RANGED_ITEM) (i32.const -1)))
    )
    (if (i32.eq (local.get $loc) (global.get $ILOC_EQUIP_BACKPACK))
      (then
        (i32.store (global.get $HDR_EQ_BACKPACK_ITEM) (i32.const -1))
        (call $items_unpack_container_safely (local.get $id))
      )
    )

    (local.set $px (i32.load (global.get $HDR_PLAYER_X)))
    (local.set $py (i32.load (global.get $HDR_PLAYER_Y)))
    (local.set $qty (call $item_qty (local.get $id)))

    (local.set $merge_id
      (call $item_find_merge_slot
        (call $item_def_id (local.get $id))
        (global.get $ILOC_GROUND) (local.get $px) (local.get $py) (i32.const 0)
        (local.get $qty) (call $item_dur (local.get $id))
      )
    )
    (if (i32.gt_s (local.get $merge_id) (i32.const 0))
      (then
        (call $item_merge_into (local.get $merge_id) (local.get $qty) (call $item_dur (local.get $id)))
        (call $item_free (local.get $id))
      )
      (else
        (local.set $addr (call $item_addr (local.get $id)))
        (i32.store8  (i32.add (local.get $addr) (global.get $ITEM_OFF_LOC))   (global.get $ILOC_GROUND))
        (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_X))     (local.get $px))
        (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_Y))     (local.get $py))
        (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_OWNER)) (i32.const 0))
      )
    )

    (call $items_recalc_stats)
    (call $spend_player_ap (global.get $COST_DROP_AP) (i32.const 0))
    (call $set_dirty (global.get $DIRTY_INVENTORY))
    (i32.const 1)
  )

  ;; Safely unpack items inside a removed/dropped backpack: fit into Pockets up to pocket cap, drop excess on ground!
  (func $items_unpack_container_safely (param $bp_id i32)
    (local $i i32)
    (local $pkt_wt i32)
    (local $pkt_cap i32)
    (local $wt i32)
    (local $px i32)
    (local $py i32)
    (local $addr i32)

    (local.set $pkt_wt  (i32.load (global.get $HDR_CARRY_WEIGHT)))
    (local.set $pkt_cap (i32.load (global.get $HDR_CARRY_CAPACITY)))
    (local.set $px      (i32.load (global.get $HDR_PLAYER_X)))
    (local.set $py      (i32.load (global.get $HDR_PLAYER_Y)))
    (local.set $i (i32.const 1))
    (block $done
      (loop $lp
        (br_if $done (i32.ge_s (local.get $i) (global.get $MAX_ITEMS)))
        (if (i32.and (i32.eq (call $item_loc (local.get $i)) (global.get $ILOC_IN_CONTAINER))
                     (i32.eq (call $item_y (local.get $i)) (local.get $bp_id)))
          (then
            (local.set $wt (i32.mul (call $idef_weight (call $item_def_id (local.get $i))) (call $item_qty (local.get $i))))
            (local.set $addr (call $item_addr (local.get $i)))
            (if (i32.le_s (i32.add (local.get $pkt_wt) (local.get $wt)) (local.get $pkt_cap))
              (then
                (local.set $pkt_wt (i32.add (local.get $pkt_wt) (local.get $wt)))
                (i32.store8  (i32.add (local.get $addr) (global.get $ITEM_OFF_LOC)) (global.get $ILOC_INVENTORY))
                (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_Y))   (i32.const 0))
              )
              (else
                (i32.store8  (i32.add (local.get $addr) (global.get $ITEM_OFF_LOC))   (global.get $ILOC_GROUND))
                (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_X))     (local.get $px))
                (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_Y))     (local.get $py))
                (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_OWNER)) (i32.const 0))
              )
            )
          )
        )
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $lp)
      )
    )
  )

  ;; Equip (or unequip) melee weapon, ranged weapon, or backpack container.
  (func $cmd_equip_item (param $id i32) (result i32)
    (local $def_id i32)
    (local $tags i32)
    (local $loc i32)
    (local $target_loc i32)
    (local $hdr_slot i32)
    (local $prev_id i32)
    (local $addr i32)

    (if (i32.or (i32.le_s (local.get $id) (i32.const 0)) (i32.ge_s (local.get $id) (global.get $MAX_ITEMS)))
      (then (return (i32.const 0)))
    )
    (if (i32.eqz (call $item_is_carried (local.get $id)))
      (then (return (i32.const 0)))
    )

    (local.set $def_id (call $item_def_id (local.get $id)))
    (local.set $tags (call $idef_tags (local.get $def_id)))
    (local.set $loc (call $item_loc (local.get $id)))

    (if (i32.ne (i32.and (local.get $tags) (global.get $TAG_WEAPON_MELEE)) (i32.const 0))
      (then
        (local.set $target_loc (global.get $ILOC_EQUIP_MELEE))
        (local.set $hdr_slot (global.get $HDR_EQ_MELEE_ITEM))
      )
      (else
        (if (i32.ne (i32.and (local.get $tags) (global.get $TAG_WEAPON_RANGED)) (i32.const 0))
          (then
            (local.set $target_loc (global.get $ILOC_EQUIP_RANGED))
            (local.set $hdr_slot (global.get $HDR_EQ_RANGED_ITEM))
          )
          (else
            (if (i32.ne (i32.and (local.get $tags) (global.get $TAG_CONTAINER)) (i32.const 0))
              (then
                (local.set $target_loc (global.get $ILOC_EQUIP_BACKPACK))
                (local.set $hdr_slot (global.get $HDR_EQ_BACKPACK_ITEM))
              )
              (else (return (i32.const 0)))
            )
          )
        )
      )
    )

    (if (i32.eqz (call $ensure_player_ap (global.get $COST_EQUIP_AP) (i32.const 0)))
      (then (return (i32.const 0)))
    )

    (local.set $addr (call $item_addr (local.get $id)))
    (if (i32.eq (local.get $loc) (local.get $target_loc))
      (then
        (if (i32.eq (local.get $loc) (global.get $ILOC_EQUIP_BACKPACK))
          (then (call $items_unpack_container_safely (local.get $id)))
        )
        (i32.store8  (i32.add (local.get $addr) (global.get $ITEM_OFF_LOC)) (global.get $ILOC_INVENTORY))
        (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_Y))   (i32.const 0))
        (i32.store   (local.get $hdr_slot) (i32.const -1))
      )
      (else
        (local.set $prev_id (i32.load (local.get $hdr_slot)))
        (if (i32.gt_s (local.get $prev_id) (i32.const 0))
          (then
            (i32.store8  (i32.add (call $item_addr (local.get $prev_id)) (global.get $ITEM_OFF_LOC)) (global.get $ILOC_INVENTORY))
            (i32.store16 (i32.add (call $item_addr (local.get $prev_id)) (global.get $ITEM_OFF_Y))   (i32.const 0))
          )
        )
        (i32.store8  (i32.add (local.get $addr) (global.get $ITEM_OFF_LOC)) (local.get $target_loc))
        (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_Y))   (i32.const 0))
        (i32.store   (local.get $hdr_slot) (local.get $id))
        (call $push_event
          (global.get $EVT_ITEM_EQUIPPED) (i32.load (global.get $HDR_PLAYER_ID))
          (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
          (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
          (local.get $def_id) (local.get $target_loc)
        )
      )
    )

    (call $items_recalc_stats)
    (call $spend_player_ap (global.get $COST_EQUIP_AP) (i32.const 0))
    (call $set_dirty (i32.or (global.get $DIRTY_INVENTORY) (i32.or (global.get $DIRTY_RENDER) (global.get $DIRTY_LOG))))
    (i32.const 1)
  )

  ;; Toggle stashing an unequipped item stack into/out of equipped Backpack, respecting SEPARATE weight limits!
  (func $cmd_stash_item (param $id i32) (result i32)
    (local $bp_id i32)
    (local $loc i32)
    (local $dest_loc i32)
    (local $dest_y i32)
    (local $qty i32)
    (local $wt i32)
    (local $merge_id i32)
    (local $addr i32)

    (local.set $bp_id (i32.load (global.get $HDR_EQ_BACKPACK_ITEM)))
    (if (i32.le_s (local.get $bp_id) (i32.const 0))
      (then (return (i32.const 0)))
    )
    (if (i32.or (i32.le_s (local.get $id) (i32.const 0)) (i32.ge_s (local.get $id) (global.get $MAX_ITEMS)))
      (then (return (i32.const 0)))
    )

    (local.set $qty (call $item_qty (local.get $id)))
    (local.set $wt  (i32.mul (call $idef_weight (call $item_def_id (local.get $id))) (local.get $qty)))
    (local.set $loc (call $item_loc (local.get $id)))
    (if (i32.eq (local.get $loc) (global.get $ILOC_INVENTORY))
      (then
        (if (i32.gt_s (i32.add (i32.load (global.get $HDR_PACK_WEIGHT)) (local.get $wt))
                      (i32.load (global.get $HDR_PACK_CAPACITY)))
          (then
            (call $push_event
              (global.get $EVT_OVERBURDENED) (i32.load (global.get $HDR_PLAYER_ID))
              (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
              (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
              (local.get $wt) (i32.const 1)
            )
            (call $set_dirty (global.get $DIRTY_LOG))
            (return (i32.const 0))
          )
        )
        (local.set $dest_loc (global.get $ILOC_IN_CONTAINER))
        (local.set $dest_y (local.get $bp_id))
      )
      (else
        (if (i32.eq (local.get $loc) (global.get $ILOC_IN_CONTAINER))
          (then
            (if (i32.gt_s (i32.add (i32.load (global.get $HDR_CARRY_WEIGHT)) (local.get $wt))
                          (i32.load (global.get $HDR_CARRY_CAPACITY)))
              (then
                (call $push_event
                  (global.get $EVT_OVERBURDENED) (i32.load (global.get $HDR_PLAYER_ID))
                  (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
                  (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
                  (local.get $wt) (i32.const 0)
                )
                (call $set_dirty (global.get $DIRTY_LOG))
                (return (i32.const 0))
              )
            )
            (local.set $dest_loc (global.get $ILOC_INVENTORY))
            (local.set $dest_y (i32.const 0))
          )
          (else (return (i32.const 0)))
        )
      )
    )

    (local.set $merge_id
      (call $item_find_merge_slot
        (call $item_def_id (local.get $id))
        (local.get $dest_loc) (i32.load (global.get $HDR_PLAYER_ID)) (local.get $dest_y) (i32.const 0)
        (local.get $qty) (call $item_dur (local.get $id))
      )
    )
    (if (i32.gt_s (local.get $merge_id) (i32.const 0))
      (then
        (call $item_merge_into (local.get $merge_id) (local.get $qty) (call $item_dur (local.get $id)))
        (call $item_free (local.get $id))
      )
      (else
        (local.set $addr (call $item_addr (local.get $id)))
        (i32.store8  (i32.add (local.get $addr) (global.get $ITEM_OFF_LOC)) (local.get $dest_loc))
        (i32.store16 (i32.add (local.get $addr) (global.get $ITEM_OFF_Y))   (local.get $dest_y))
      )
    )

    (call $items_recalc_stats)
    (call $set_dirty (global.get $DIRTY_INVENTORY))
    (i32.const 1)
  )

  ;; Use ONE unit of a consumable medical, food, or water item stack.
  (func $cmd_use_item (param $id i32) (result i32)
    (local $def_id i32)
    (local $tags i32)
    (local $heal i32)
    (local $hunger_add i32)
    (local $thirst_add i32)
    (local $ap_cost i32)
    (local $hp i32)
    (local $max_hp i32)
    (local $new_hp i32)
    (local $gained_hp i32)
    (local $cured_bleed i32)
    (local $pid i32)
    (local $qty i32)
    (local $surv_lvl i32)
    (local $dur i32)
    (local $max_d i32)
    (local $orig_loc i32)
    (local $orig_y i32)
    (local $returned_bottle i32)

    (if (i32.or (i32.le_s (local.get $id) (i32.const 0)) (i32.ge_s (local.get $id) (global.get $MAX_ITEMS)))
      (then (return (i32.const 0)))
    )
    (if (i32.eqz (call $item_is_carried (local.get $id)))
      (then (return (i32.const 0)))
    )
    (local.set $def_id     (call $item_def_id (local.get $id)))
    (local.set $tags       (call $idef_tags (local.get $def_id)))
    (local.set $heal       (call $idef_heal (local.get $def_id)))
    (local.set $hunger_add (call $idef_hunger (local.get $def_id)))
    (local.set $thirst_add (call $idef_thirst (local.get $def_id)))
    (if (i32.and (i32.le_s (local.get $heal) (i32.const 0))
                 (i32.and (i32.le_s (local.get $hunger_add) (i32.const 0))
                          (i32.le_s (local.get $thirst_add) (i32.const 0))))
      (then (return (i32.const 0)))
    )

    ;; Stale perishable food (< 50% freshness) gives 75% nutrition
    (local.set $max_d (call $item_max_dur (local.get $id)))
    (local.set $dur   (call $item_dur (local.get $id)))
    (if (i32.and (i32.gt_s (local.get $max_d) (i32.const 0))
                 (i32.ne (i32.and (local.get $tags) (global.get $TAG_PERISHABLE)) (i32.const 0)))
      (then
        (if (i32.lt_s (i32.shl (local.get $dur) (i32.const 1)) (local.get $max_d))
          (then (local.set $hunger_add (i32.div_s (i32.mul (local.get $hunger_add) (i32.const 75)) (i32.const 100))))
        )
      )
    )

    (local.set $ap_cost (call $max_i32 (i32.const 50) (call $idef_ap_cost (local.get $def_id))))
    (if (i32.ne (i32.and (local.get $tags) (global.get $TAG_MEDICAL)) (i32.const 0))
      (then
        (local.set $surv_lvl (call $skill_level (global.get $SKILL_SURVIVAL)))
        (local.set $heal (i32.add (local.get $heal) (i32.mul (i32.sub (local.get $surv_lvl) (i32.const 1)) (i32.const 4))))
        (if (call $has_perk (global.get $PERK_FIELD_MEDIC))
          (then
            (local.set $heal (i32.div_s (i32.mul (local.get $heal) (i32.const 150)) (i32.const 100)))
            (local.set $ap_cost (call $max_i32 (i32.const 40) (i32.sub (local.get $ap_cost) (i32.const 30))))
          )
        )
      )
    )

    (if (i32.eqz (call $ensure_player_ap (local.get $ap_cost) (i32.const 0)))
      (then (return (i32.const 0)))
    )

    (local.set $pid (i32.load (global.get $HDR_PLAYER_ID)))
    (local.set $gained_hp (i32.const 0))
    (if (i32.gt_s (local.get $heal) (i32.const 0))
      (then
        (local.set $hp (i32.load (global.get $HDR_PLAYER_HP)))
        (local.set $max_hp (i32.load (global.get $HDR_PLAYER_MAX_HP)))
        (local.set $new_hp (call $min_i32 (local.get $max_hp) (i32.add (local.get $hp) (local.get $heal))))
        (local.set $gained_hp (i32.sub (local.get $new_hp) (local.get $hp)))
        (i32.store (global.get $HDR_PLAYER_HP) (local.get $new_hp))
        (i32.store16 (i32.add (global.get $ENT_HP_BASE) (i32.shl (local.get $pid) (i32.const 1))) (local.get $new_hp))
      )
      (else
        (if (i32.lt_s (local.get $heal) (i32.const 0))
          (then
            (drop (call $ecs_apply_damage (local.get $pid) (i32.sub (i32.const 0) (local.get $heal))))
            (local.set $gained_hp (local.get $heal))
          )
        )
      )
    )

    ;; Medical items cure active Bleeding!
    (local.set $cured_bleed (i32.const 0))
    (if (i32.and
          (i32.ne (i32.and (local.get $tags) (global.get $TAG_MEDICAL)) (i32.const 0))
          (i32.gt_s (i32.load (global.get $HDR_PLAYER_BLEED)) (i32.const 0)))
      (then
        (i32.store (global.get $HDR_PLAYER_BLEED) (i32.const 0))
        (local.set $cured_bleed (i32.const 1))
      )
    )

    ;; Food restores Hunger (x10 scale); Drinks restore Thirst (x10 scale)
    (if (i32.gt_s (local.get $hunger_add) (i32.const 0))
      (then
        (i32.store (global.get $HDR_PLAYER_HUNGER)
          (call $min_i32 (global.get $VITAL_MAX) (i32.add (i32.load (global.get $HDR_PLAYER_HUNGER)) (i32.mul (local.get $hunger_add) (i32.const 10))))
        )
      )
    )
    (if (i32.gt_s (local.get $thirst_add) (i32.const 0))
      (then
        (i32.store (global.get $HDR_PLAYER_THIRST)
          (call $min_i32 (global.get $VITAL_MAX) (i32.add (i32.load (global.get $HDR_PLAYER_THIRST)) (i32.mul (local.get $thirst_add) (i32.const 10))))
        )
      )
    )

    ;; Record container location before consuming so returned empty Water Bottle stays in the exact same pocket/pack!
    (local.set $orig_loc (call $item_loc (local.get $id)))
    (local.set $orig_y   (call $item_y (local.get $id)))
    (local.set $returned_bottle (i32.const 0))

    ;; Consume 1 unit from stack
    (local.set $qty (call $item_qty (local.get $id)))
    (if (i32.le_s (local.get $qty) (i32.const 1))
      (then (call $item_free (local.get $id)))
      (else
        (i32.store16 (i32.add (call $item_addr (local.get $id)) (global.get $ITEM_OFF_QTY)) (i32.sub (local.get $qty) (i32.const 1)))
      )
    )

    ;; Drinking Dirty or Clean Water ALWAYS returns your reusable empty Water Vessel (defId=19) in the same container!
    (if (i32.ne (i32.and (local.get $tags) (i32.or (global.get $TAG_WATER_DIRTY) (global.get $TAG_WATER_CLEAN))) (i32.const 0))
      (then
        (drop (call $item_spawn (i32.const 19) (local.get $orig_loc) (local.get $pid) (local.get $orig_y) (i32.const 1) (i32.const 0)))
        (local.set $returned_bottle (i32.const 2))
      )
    )

    (call $items_recalc_stats)
    (call $push_event
      (global.get $EVT_HEAL) (local.get $pid)
      (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
      (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
      (local.get $gained_hp)
      (i32.or
        (i32.shl (local.get $hunger_add) (i32.const 16))
        (i32.or (i32.shl (local.get $thirst_add) (i32.const 8))
                (i32.or (local.get $cured_bleed) (local.get $returned_bottle)))
      )
    )
    (if (i32.ne (i32.and (local.get $tags) (global.get $TAG_MEDICAL)) (i32.const 0))
      (then (call $skill_add_xp (global.get $SKILL_SURVIVAL) (i32.const 20)))
    )
    (call $spend_player_ap (local.get $ap_cost) (i32.const 0))
    (call $set_dirty (i32.or (global.get $DIRTY_INVENTORY) (i32.or (global.get $DIRTY_VITALS) (global.get $DIRTY_LOG))))
    (i32.const 1)
  )

  ;; Scoop Dirty Pond Water (defId=20) from an adjacent TERRAIN_WATER tile into a carried Water Vessel (defId=19).
  (func $cmd_collect_water (param $tx i32) (param $ty i32) (result i32)
    (local $px i32)
    (local $py i32)
    (local $vessel_id i32)
    (local $id i32)
    (local $qty i32)

    (local.set $px (i32.load (global.get $HDR_PLAYER_X)))
    (local.set $py (i32.load (global.get $HDR_PLAYER_Y)))

    (if (i32.lt_s (local.get $tx) (i32.const 0))
      (then
        (if (i32.eqz (call $world_is_near_water (local.get $px) (local.get $py)))
          (then (return (i32.const 0)))
        )
        (local.set $tx (local.get $px))
        (local.set $ty (local.get $py))
      )
      (else
        (if (i32.or (i32.ne (call $world_tile_terrain (local.get $tx) (local.get $ty)) (global.get $TERRAIN_WATER))
                    (i32.gt_s (call $chebyshev_dist (local.get $px) (local.get $py) (local.get $tx) (local.get $ty)) (i32.const 1)))
          (then (return (i32.const 0)))
        )
      )
    )

    (local.set $vessel_id (i32.const -1))
    (local.set $id (i32.const 1))
    (block $found
      (loop $lp
        (br_if $found (i32.ge_s (local.get $id) (global.get $MAX_ITEMS)))
        (if (call $item_is_carried (local.get $id))
          (then
            (if (i32.ne (i32.and (call $idef_tags (call $item_def_id (local.get $id))) (global.get $TAG_WATER_VESSEL)) (i32.const 0))
              (then
                (local.set $vessel_id (local.get $id))
                (br $found)
              )
            )
          )
        )
        (local.set $id (i32.add (local.get $id) (i32.const 1)))
        (br $lp)
      )
    )
    (if (i32.le_s (local.get $vessel_id) (i32.const 0))
      (then (return (i32.const 0)))
    )
    (if (i32.eqz (call $ensure_player_ap (i32.const 50) (i32.const 0)))
      (then (return (i32.const 0)))
    )

    ;; Preserve the Water Vessel's exact container (Pockets or Backpack!) when filling with Dirty Pond Water
    (local.set $id (call $item_loc (local.get $vessel_id)))
    (local.set $px (call $item_y (local.get $vessel_id)))
    (local.set $qty (call $item_qty (local.get $vessel_id)))
    (if (i32.le_s (local.get $qty) (i32.const 1))
      (then (call $item_free (local.get $vessel_id)))
      (else (i32.store16 (i32.add (call $item_addr (local.get $vessel_id)) (global.get $ITEM_OFF_QTY)) (i32.sub (local.get $qty) (i32.const 1))))
    )
    (drop (call $item_spawn (i32.const 20) (local.get $id) (i32.load (global.get $HDR_PLAYER_ID)) (local.get $px) (i32.const 1) (i32.const 0)))
    (call $items_recalc_stats)
    (call $push_event
      (global.get $EVT_WATER_COLLECTED) (i32.load (global.get $HDR_PLAYER_ID))
      (local.get $tx) (local.get $ty) (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
      (i32.const 20) (i32.const 0)
    )
    (call $skill_add_xp (global.get $SKILL_SURVIVAL) (i32.const 12))
    (call $spend_player_ap (i32.const 50) (i32.const 0))
    (call $set_dirty (i32.or (global.get $DIRTY_INVENTORY) (global.get $DIRTY_LOG)))
    (i32.const 1)
  )

  ;; Repair a damaged weapon using 1x [METAL] or 1x [WOOD] (+50% durability, 60 AP).
  (func $cmd_repair_item (param $id i32) (result i32)
    (local $def_id i32)
    (local $tags i32)
    (local $dur i32)
    (local $max_d i32)
    (local $orig_loc i32)
    (local $orig_y i32)
    (local $returned_bottle i32)
    (local $new_dur i32)
    (local $mat_tag i32)
    (local $scan i32)
    (local $found_mat i32)

    (if (i32.or (i32.le_s (local.get $id) (i32.const 0)) (i32.ge_s (local.get $id) (global.get $MAX_ITEMS)))
      (then (return (i32.const 0)))
    )
    (if (i32.eqz (call $item_is_carried (local.get $id))) (then (return (i32.const 0))))
    (local.set $def_id (call $item_def_id (local.get $id)))
    (local.set $tags   (call $idef_tags (local.get $def_id)))
    (local.set $dur    (call $item_dur (local.get $id)))
    (local.set $max_d  (call $item_max_dur (local.get $id)))
    (if (i32.or (i32.le_s (local.get $max_d) (i32.const 0))
                (i32.or (i32.ge_s (local.get $dur) (local.get $max_d))
                        (i32.ne (i32.and (local.get $tags) (global.get $TAG_PERISHABLE)) (i32.const 0))))
      (then (return (i32.const 0)))
    )

    (local.set $mat_tag (i32.or (global.get $TAG_METAL) (global.get $TAG_WOOD)))
    (local.set $found_mat (i32.const 0))
    (local.set $scan (i32.const 1))
    (block $f
      (loop $lp
        (br_if $f (i32.ge_s (local.get $scan) (global.get $MAX_ITEMS)))
        (if (i32.and (i32.ne (local.get $scan) (local.get $id)) (call $item_is_craft_material (local.get $scan)))
          (then
            (if (i32.ne (i32.and (call $idef_tags (call $item_def_id (local.get $scan))) (local.get $mat_tag)) (i32.const 0))
              (then
                (local.set $found_mat (i32.const 1))
                (br $f)
              )
            )
          )
        )
        (local.set $scan (i32.add (local.get $scan) (i32.const 1)))
        (br $lp)
      )
    )
    (if (i32.eqz (local.get $found_mat)) (then (return (i32.const 0))))
    (if (i32.eqz (call $ensure_player_ap (i32.const 60) (i32.const 0))) (then (return (i32.const 0))))

    (call $consume_tagged_materials (local.get $mat_tag) (i32.const 1) (i32.const 0) (i32.const 0))
    (local.set $new_dur (call $min_i32 (local.get $max_d) (i32.add (local.get $dur) (call $max_i32 (i32.const 10) (i32.shr_s (local.get $max_d) (i32.const 1))))))
    (i32.store16 (i32.add (call $item_addr (local.get $id)) (global.get $ITEM_OFF_DUR)) (local.get $new_dur))
    (call $items_recalc_stats)
    (call $push_event
      (global.get $EVT_ITEM_REPAIRED) (i32.load (global.get $HDR_PLAYER_ID))
      (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
      (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
      (local.get $def_id) (local.get $new_dur)
    )
    (call $skill_add_xp (global.get $SKILL_SURVIVAL) (i32.const 18))
    (call $spend_player_ap (i32.const 60) (i32.const 0))
    (call $set_dirty (i32.or (global.get $DIRTY_INVENTORY) (global.get $DIRTY_LOG)))
    (i32.const 1)
  )

  ;; Returns 1 if player carries (equipped, pockets, or backpack) any item with `tag_mask`.
  (func $player_has_tag (param $tag_mask i32) (result i32)
    (local $id i32)
    (local.set $id (i32.const 1))
    (block $done
      (loop $lp
        (br_if $done (i32.ge_s (local.get $id) (global.get $MAX_ITEMS)))
        (if (call $item_is_carried (local.get $id))
          (then
            (if (i32.ne (i32.and (call $idef_tags (call $item_def_id (local.get $id))) (local.get $tag_mask)) (i32.const 0))
              (then (return (i32.const 1)))
            )
          )
        )
        (local.set $id (i32.add (local.get $id) (i32.const 1)))
        (br $lp)
      )
    )
    (i32.const 0)
  )

  ;; Chop an adjacent Pine Tree (WALL_TREE) for Wooden Branches (def_id = 4).
  ;; Yields 2 Wood with any [SHARP] tool, or 1 Wood barehanded; fells the tree & opens LOS!
  ;; Puts as many branches as fit in carry capacity into pockets, and drops any excess at (tx, ty).
  ;; EVT_TREE_CHOPPED: value = total_qty, flags = (pocketed_qty << 16) | dropped_qty
  (func $cmd_chop_tree (param $tx i32) (param $ty i32) (result i32)
    (local $px i32)
    (local $py i32)
    (local $qty i32)
    (local $unit_wt i32)
    (local $cur_wt i32)
    (local $cap i32)
    (local $fit_qty i32)
    (local $drop_qty i32)
    (local $chop_ap i32)

    (if (i32.ne (call $world_tile_wall (local.get $tx) (local.get $ty)) (global.get $WALL_TREE))
      (then (return (i32.const 0)))
    )
    (local.set $px (i32.load (global.get $HDR_PLAYER_X)))
    (local.set $py (i32.load (global.get $HDR_PLAYER_Y)))
    (if (i32.gt_s (call $chebyshev_dist (local.get $px) (local.get $py) (local.get $tx) (local.get $ty)) (i32.const 1))
      (then (return (i32.const 0)))
    )
    (local.set $chop_ap (select (i32.const 60) (global.get $COST_CHOP_AP) (call $has_perk (global.get $PERK_LUMBERJACK))))
    (if (i32.eqz (call $ensure_player_ap (local.get $chop_ap) (i32.const 0)))
      (then (return (i32.const 0)))
    )

    ;; Carrying a [SHARP] tool yields 2 Wood (+1 extra with Lumberjack perk!)
    (local.set $qty (select (i32.const 2) (i32.const 1) (call $player_has_tag (global.get $TAG_SHARP))))
    (if (call $has_perk (global.get $PERK_LUMBERJACK))
      (then (local.set $qty (i32.add (local.get $qty) (i32.const 1))))
    )
    (call $world_clear_tree (local.get $tx) (local.get $ty))

    ;; Route felled wood unit-by-unit using smart Backpack-first stacking -> Pockets -> Backpack overflow -> ground!
    (local.set $fit_qty (i32.const 0))
    (local.set $drop_qty (i32.const 0))
    (local.set $cur_wt (i32.const 0))
    (block $chop_add_done
      (loop $chop_add_lp
        (br_if $chop_add_done (i32.ge_s (local.get $cur_wt) (local.get $qty)))
        (local.set $cap (call $player_choose_dest_loc (i32.const 4) (i32.const 1) (i32.const 0)))
        (if (i32.gt_s (local.get $cap) (i32.const 0))
          (then
            (drop (call $item_spawn (i32.const 4) (local.get $cap)
              (i32.load (global.get $HDR_PLAYER_ID))
              (select (i32.load (global.get $HDR_EQ_BACKPACK_ITEM)) (i32.const 0) (i32.eq (local.get $cap) (global.get $ILOC_IN_CONTAINER)))
              (i32.const 1) (i32.const 0)))
            (call $items_recalc_stats)
            (local.set $fit_qty (i32.add (local.get $fit_qty) (i32.const 1)))
          )
          (else
            (drop (call $item_spawn (i32.const 4) (global.get $ILOC_GROUND) (local.get $tx) (local.get $ty) (i32.const 1) (i32.const 0)))
            (local.set $drop_qty (i32.add (local.get $drop_qty) (i32.const 1)))
          )
        )
        (local.set $cur_wt (i32.add (local.get $cur_wt) (i32.const 1)))
        (br $chop_add_lp)
      )
    )

    (call $items_recalc_stats)
    (call $push_event
      (global.get $EVT_TREE_CHOPPED) (i32.load (global.get $HDR_PLAYER_ID))
      (local.get $tx) (local.get $ty) (local.get $tx) (local.get $ty)
      (local.get $qty)
      (i32.or (i32.shl (local.get $fit_qty) (i32.const 16)) (local.get $drop_qty))
    )
    (call $vitals_exert_thirst (i32.const 2))
    (call $items_wear_weapon (i32.load (global.get $HDR_EQ_MELEE_ITEM)) (i32.const 1))
    (call $skill_add_xp (global.get $SKILL_SURVIVAL) (i32.const 24))
    (call $spend_player_ap (local.get $chop_ap) (i32.const 0))
    (call $set_dirty (i32.or (global.get $DIRTY_INVENTORY) (i32.or (global.get $DIRTY_RENDER) (global.get $DIRTY_LOG))))
    (i32.const 1)
  )

  ;; Craft a recipe by ID using stack-aware bitwise tag matching (merges crafted output stack cleanly).
  (func $cmd_craft_recipe (param $recipe_id i32) (result i32)
    (local $raddr i32)
    (local $out_def i32)
    (local $ap_cost i32)
    (local $req1 i32)
    (local $cnt1 i32)
    (local $req2 i32)
    (local $cnt2 i32)
    (local $rflags i32)
    (local $placed i32)

    (if (i32.eqz (call $can_craft_recipe (local.get $recipe_id)))
      (then
        (call $push_event
          (global.get $EVT_CRAFT_FAILED) (i32.load (global.get $HDR_PLAYER_ID))
          (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
          (i32.const 0) (i32.const 0) (local.get $recipe_id) (i32.const 0)
        )
        (call $set_dirty (global.get $DIRTY_LOG))
        (return (i32.const 0))
      )
    )

    (local.set $raddr   (call $rdef_addr (local.get $recipe_id)))
    (local.set $out_def (i32.load (i32.add (local.get $raddr) (global.get $RDEF_OFF_OUT_DEF_ID))))
    (local.set $rflags  (i32.load (i32.add (local.get $raddr) (global.get $RDEF_OFF_FLAGS))))
    (local.set $ap_cost (i32.load (i32.add (local.get $raddr) (global.get $RDEF_OFF_AP_COST))))
    (local.set $ap_cost
      (call $max_i32
        (i32.shr_u (local.get $ap_cost) (i32.const 1))
        (i32.div_s
          (i32.mul
            (local.get $ap_cost)
            (call $max_i32 (i32.const 50) (i32.sub (i32.const 100) (i32.mul (i32.sub (call $skill_level (global.get $SKILL_SURVIVAL)) (i32.const 1)) (i32.const 6))))
          )
          (i32.const 100)
        )
      )
    )
    (local.set $req1 (i32.load (i32.add (local.get $raddr) (global.get $RDEF_OFF_REQ_TAG1))))
    (local.set $cnt1 (i32.load (i32.add (local.get $raddr) (global.get $RDEF_OFF_REQ_CNT1))))
    (local.set $req2 (i32.load (i32.add (local.get $raddr) (global.get $RDEF_OFF_REQ_TAG2))))
    (local.set $cnt2 (i32.load (i32.add (local.get $raddr) (global.get $RDEF_OFF_REQ_CNT2))))

    (if (i32.eqz (call $ensure_player_ap (local.get $ap_cost) (i32.const 0)))
      (then (return (i32.const 0)))
    )

    ;; Special structure recipe: Build Campfire directly on an adjacent open tile!
    (if (i32.ne (i32.and (local.get $rflags) (global.get $RFLAG_PLACES_FIRE)) (i32.const 0))
      (then
        (local.set $placed (call $world_place_campfire_near (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))))
        (if (i32.lt_s (local.get $placed) (i32.const 0))
          (then (return (i32.const 0)))
        )
        (if (i32.gt_s (local.get $cnt1) (i32.const 0))
          (then (call $consume_tagged_materials (local.get $req1) (local.get $cnt1) (local.get $req2) (i32.const 0)))
        )
        (call $items_recalc_stats)
        (call $push_event
          (global.get $EVT_CAMPFIRE_LIT) (i32.load (global.get $HDR_PLAYER_ID))
          (i32.shr_u (local.get $placed) (i32.const 8)) (i32.and (local.get $placed) (i32.const 255))
          (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
          (i32.const 0) (local.get $recipe_id)
        )
        (call $skill_add_xp (global.get $SKILL_SURVIVAL) (i32.const 28))
        (call $spend_player_ap (local.get $ap_cost) (i32.const 0))
        (call $set_dirty (i32.or (global.get $DIRTY_INVENTORY) (i32.or (global.get $DIRTY_RENDER) (global.get $DIRTY_LOG))))
        (return (i32.const 1))
      )
    )

    ;; Consume ingredients from Pockets & Backpack (spoilage-first, never self-consuming output def!)
    (if (i32.gt_s (local.get $cnt1) (i32.const 0))
      (then (call $consume_tagged_materials (local.get $req1) (local.get $cnt1) (local.get $req2) (local.get $out_def)))
    )
    (if (i32.gt_s (local.get $cnt2) (i32.const 0))
      (then (call $consume_tagged_materials (local.get $req2) (local.get $cnt2) (i32.const 0) (local.get $out_def)))
    )
    (call $items_recalc_stats)

    ;; Route crafted output into Backpack if already stacked there (or Pockets full), else Pockets!
    (local.set $placed (call $player_choose_dest_loc (local.get $out_def) (i32.const 1) (call $idef_max_dur (local.get $out_def))))
    (if (i32.eqz (local.get $placed))
      (then (local.set $placed (global.get $ILOC_INVENTORY)))
    )
    (drop (call $item_spawn (local.get $out_def) (local.get $placed)
      (i32.load (global.get $HDR_PLAYER_ID))
      (select (i32.load (global.get $HDR_EQ_BACKPACK_ITEM)) (i32.const 0) (i32.eq (local.get $placed) (global.get $ILOC_IN_CONTAINER)))
      (i32.const 1) (i32.const 0)))
    (call $items_recalc_stats)

    (call $push_event
      (global.get $EVT_CRAFTED) (i32.load (global.get $HDR_PLAYER_ID))
      (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
      (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
      (local.get $out_def) (local.get $recipe_id)
    )
    (call $skill_add_xp (global.get $SKILL_SURVIVAL) (i32.const 32))
    (call $spend_player_ap (local.get $ap_cost) (i32.const 0))
    (call $set_dirty (i32.or (global.get $DIRTY_INVENTORY) (global.get $DIRTY_LOG)))
    (i32.const 1)
  )
