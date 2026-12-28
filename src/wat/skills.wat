  ;; Phase 4: Usage-Based Skills, 8-Perk Skill Trees & Survival Vitals (Hunger, Stamina, Bleeding).

  (func $has_perk (param $perk_bit i32) (result i32)
    (i32.ne (i32.and (i32.load (global.get $HDR_PERK_MASK)) (local.get $perk_bit)) (i32.const 0))
  )

  (func $skill_level (export "skill_level") (param $skill_id i32) (result i32)
    (i32.load (i32.add (global.get $HDR_SKILL_LVL_BASE) (i32.shl (local.get $skill_id) (i32.const 2))))
  )

  (func $skill_xp (export "skill_xp") (param $skill_id i32) (result i32)
    (i32.load (i32.add (global.get $HDR_SKILL_XP_BASE) (i32.shl (local.get $skill_id) (i32.const 2))))
  )

  (func $skills_init
    (local $i i32)
    (i32.store (global.get $HDR_SKILL_POINTS) (i32.const 1)) ;; Start with 1 Skill Point so player can explore tree early!
    (i32.store (global.get $HDR_PERK_MASK) (i32.const 0))
    (local.set $i (i32.const 0))
    (block $done
      (loop $lp
        (br_if $done (i32.ge_s (local.get $i) (global.get $SKILL_COUNT)))
        (i32.store (i32.add (global.get $HDR_SKILL_LVL_BASE) (i32.shl (local.get $i) (i32.const 2))) (i32.const 1))
        (i32.store (i32.add (global.get $HDR_SKILL_XP_BASE)  (i32.shl (local.get $i) (i32.const 2))) (i32.const 0))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $lp)
      )
    )
  )

  ;; Recompute derived player stats (Max HP, Max AP, Speed) from Skills, Perks & Vitals.
  (func $skills_recalc_derived
    (local $ath i32)
    (local $max_hp i32)
    (local $max_ap i32)
    (local $spd i32)
    (local $hunger i32)
    (local $stam i32)
    (local $pid i32)

    (local.set $ath (call $skill_level (global.get $SKILL_ATHLETICS)))
    (local.set $max_hp (global.get $PLAYER_DEFAULT_HP))
    (if (call $has_perk (global.get $PERK_IRON_SKIN))
      (then (local.set $max_hp (i32.add (local.get $max_hp) (i32.const 25))))
    )

    (local.set $max_ap (global.get $DEFAULT_MAX_AP))
    (if (call $has_perk (global.get $PERK_PACK_MULE))
      (then (local.set $max_ap (i32.add (local.get $max_ap) (i32.const 50))))
    )

    ;; Base speed 100 + 4% per Athletics level above 1; mild penalty if starving/exhausted
    (local.set $spd (i32.add (global.get $DEFAULT_SPEED) (i32.mul (i32.sub (local.get $ath) (i32.const 1)) (i32.const 4))))
    (local.set $hunger (i32.load (global.get $HDR_PLAYER_HUNGER)))
    (local.set $stam   (i32.load (global.get $HDR_PLAYER_STAMINA)))
    (if (i32.lt_s (local.get $hunger) (i32.const 200))
      (then (local.set $spd (i32.sub (local.get $spd) (i32.const 10))))
    )
    (if (i32.lt_s (local.get $stam) (i32.const 200))
      (then (local.set $spd (i32.sub (local.get $spd) (i32.const 12))))
    )
    (local.set $spd (call $max_i32 (i32.const 65) (local.get $spd)))

    (i32.store (global.get $HDR_PLAYER_MAX_HP) (local.get $max_hp))
    (i32.store (global.get $HDR_PLAYER_MAX_AP) (local.get $max_ap))
    (i32.store (global.get $HDR_PLAYER_SPEED)  (local.get $spd))

    (local.set $pid (i32.load (global.get $HDR_PLAYER_ID)))
    (if (i32.gt_s (local.get $pid) (i32.const 0))
      (then
        (i32.store16 (i32.add (global.get $ENT_MAX_HP_BASE) (i32.shl (local.get $pid) (i32.const 1))) (local.get $max_hp))
        (i32.store16 (i32.add (global.get $ENT_SPEED_BASE)  (i32.shl (local.get $pid) (i32.const 1))) (local.get $spd))
      )
    )
  )

  ;; Award usage-based XP to a skill; handles multi-level-up and grants +1 Skill Point per level!
  (func $skill_add_xp (param $skill_id i32) (param $amount i32)
    (local $lvl_addr i32)
    (local $xp_addr i32)
    (local $lvl i32)
    (local $xp i32)
    (local $needed i32)

    (if (i32.or (i32.lt_s (local.get $skill_id) (i32.const 0))
                (i32.ge_s (local.get $skill_id) (global.get $SKILL_COUNT)))
      (then (return))
    )

    (local.set $lvl_addr (i32.add (global.get $HDR_SKILL_LVL_BASE) (i32.shl (local.get $skill_id) (i32.const 2))))
    (local.set $xp_addr  (i32.add (global.get $HDR_SKILL_XP_BASE)  (i32.shl (local.get $skill_id) (i32.const 2))))
    (local.set $lvl (i32.load (local.get $lvl_addr)))
    (local.set $xp  (i32.add (i32.load (local.get $xp_addr)) (local.get $amount)))

    (block $done
      (loop $check
        (local.set $needed (i32.mul (local.get $lvl) (i32.const 100)))
        (br_if $done (i32.lt_s (local.get $xp) (local.get $needed)))
        (local.set $xp (i32.sub (local.get $xp) (local.get $needed)))
        (local.set $lvl (i32.add (local.get $lvl) (i32.const 1)))
        (i32.store (global.get $HDR_SKILL_POINTS) (i32.add (i32.load (global.get $HDR_SKILL_POINTS)) (i32.const 1)))
        (call $push_event
          (global.get $EVT_LEVEL_UP) (i32.load (global.get $HDR_PLAYER_ID))
          (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
          (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
          (local.get $skill_id) (local.get $lvl)
        )
        (call $set_dirty (i32.or (global.get $DIRTY_SKILLS) (global.get $DIRTY_LOG)))
        (br $check)
      )
    )

    (i32.store (local.get $lvl_addr) (local.get $lvl))
    (i32.store (local.get $xp_addr)  (local.get $xp))
    (call $skills_recalc_derived)
    (call $items_recalc_stats)
    (call $set_dirty (global.get $DIRTY_SKILLS))
  )

  ;; Spend 1 Skill Point to unlock perk `perk_id` (0..7), enforcing tier-2 prerequisites.
  (func $cmd_unlock_perk (param $perk_id i32) (result i32)
    (local $bit i32)
    (local $mask i32)
    (local $pts i32)
    (local $req_bit i32)

    (if (i32.or (i32.lt_s (local.get $perk_id) (i32.const 0)) (i32.gt_s (local.get $perk_id) (i32.const 7)))
      (then (return (i32.const 0)))
    )
    (local.set $pts (i32.load (global.get $HDR_SKILL_POINTS)))
    (if (i32.le_s (local.get $pts) (i32.const 0))
      (then (return (i32.const 0)))
    )

    (local.set $bit (i32.shl (i32.const 1) (local.get $perk_id)))
    (local.set $mask (i32.load (global.get $HDR_PERK_MASK)))
    (if (i32.ne (i32.and (local.get $mask) (local.get $bit)) (i32.const 0))
      (then (return (i32.const 0)))
    )

    ;; Odd perk IDs (1, 3, 5, 7) are Tier 2 and require the preceding Tier 1 perk (perk_id - 1)
    (if (i32.and (local.get $perk_id) (i32.const 1))
      (then
        (local.set $req_bit (i32.shl (i32.const 1) (i32.sub (local.get $perk_id) (i32.const 1))))
        (if (i32.eqz (i32.and (local.get $mask) (local.get $req_bit)))
          (then (return (i32.const 0)))
        )
      )
    )

    (i32.store (global.get $HDR_PERK_MASK) (i32.or (local.get $mask) (local.get $bit)))
    (i32.store (global.get $HDR_SKILL_POINTS) (i32.sub (local.get $pts) (i32.const 1)))

    (call $skills_recalc_derived)
    (call $items_recalc_stats)

    ;; Iron Skin immediately grants +25 current HP as well; Pack Mule tops off +50 AP
    (if (i32.eq (local.get $perk_id) (i32.const 3))
      (then
        (i32.store (global.get $HDR_PLAYER_HP)
          (call $min_i32 (i32.load (global.get $HDR_PLAYER_MAX_HP)) (i32.add (i32.load (global.get $HDR_PLAYER_HP)) (i32.const 25)))
        )
        (i32.store16
          (i32.add (global.get $ENT_HP_BASE) (i32.shl (i32.load (global.get $HDR_PLAYER_ID)) (i32.const 1)))
          (i32.load (global.get $HDR_PLAYER_HP))
        )
      )
    )
    (if (i32.eq (local.get $perk_id) (i32.const 1))
      (then
        (i32.store (global.get $HDR_PLAYER_AP)
          (call $min_i32 (i32.load (global.get $HDR_PLAYER_MAX_AP)) (i32.add (i32.load (global.get $HDR_PLAYER_AP)) (i32.const 50)))
        )
      )
    )

    (call $push_event
      (global.get $EVT_PERK_UNLOCKED) (i32.load (global.get $HDR_PLAYER_ID))
      (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
      (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
      (local.get $perk_id) (i32.const 0)
    )
    (call $set_dirty (i32.or (global.get $DIRTY_SKILLS) (i32.or (global.get $DIRTY_VITALS) (i32.or (global.get $DIRTY_INVENTORY) (global.get $DIRTY_LOG)))))
    (i32.const 1)
  )

  ;; Spend stamina (clamped at 0).
  (func $vitals_spend_stamina (param $amt i32)
    (local $s i32)
    (local.set $s (call $max_i32 (i32.const 0) (i32.sub (i32.load (global.get $HDR_PLAYER_STAMINA)) (local.get $amt))))
    (i32.store (global.get $HDR_PLAYER_STAMINA) (local.get $s))
    (call $skills_recalc_derived)
    (call $set_dirty (global.get $DIRTY_VITALS))
  )

  ;; Advance survival vitals (Hunger drain, passive Stamina regen, Bleeding/Starving damage) by `delta` ticks.
  (func $vitals_tick (param $delta i32)
    (local $acc i32)
    (local $hunger i32)
    (local $stam i32)
    (local $bleed i32)
    (local $pid i32)

    (if (i32.or (i32.le_s (local.get $delta) (i32.const 0))
                (i32.eq (i32.load (global.get $HDR_TURN_STATE)) (global.get $TURN_GAME_OVER)))
      (then (return))
    )

    ;; Gentle passive stamina recovery over time (+delta / 14)
    (local.set $stam
      (call $min_i32
        (global.get $VITAL_MAX)
        (i32.add (i32.load (global.get $HDR_PLAYER_STAMINA)) (i32.div_s (local.get $delta) (i32.const 14)))
      )
    )
    (i32.store (global.get $HDR_PLAYER_STAMINA) (local.get $stam))

    ;; Accumulate ticks and fire survival pulse every 150 ticks (~1.5 actions)
    (local.set $acc (i32.add (i32.load (global.get $HDR_BLEED_ACCUM)) (local.get $delta)))
    (block $done
      (loop $pulse
        (br_if $done (i32.lt_s (local.get $acc) (i32.const 150)))
        (br_if $done (i32.eq (i32.load (global.get $HDR_TURN_STATE)) (global.get $TURN_GAME_OVER)))
        (local.set $acc (i32.sub (local.get $acc) (i32.const 150)))

        ;; Hunger drains 6 points per 150 ticks (~1.6% per turn)
        (local.set $hunger (call $max_i32 (i32.const 0) (i32.sub (i32.load (global.get $HDR_PLAYER_HUNGER)) (i32.const 6))))
        (i32.store (global.get $HDR_PLAYER_HUNGER) (local.get $hunger))

        (local.set $pid (i32.load (global.get $HDR_PLAYER_ID)))

        ;; Starving damage if hunger reaches 0
        (if (i32.eqz (local.get $hunger))
          (then
            (drop (call $ecs_apply_damage (local.get $pid) (i32.const 2)))
            (call $push_event
              (global.get $EVT_BLEED_TICK) (local.get $pid)
              (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
              (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
              (i32.const 2) (i32.const 0)
            )
          )
        )

        ;; Bleeding wound damage (3 HP per pulse until cured by Bandage/Salve or expires)
        (local.set $bleed (i32.load (global.get $HDR_PLAYER_BLEED)))
        (if (i32.gt_s (local.get $bleed) (i32.const 0))
          (then
            (local.set $bleed (i32.sub (local.get $bleed) (i32.const 1)))
            (i32.store (global.get $HDR_PLAYER_BLEED) (local.get $bleed))
            (drop (call $ecs_apply_damage (local.get $pid) (i32.const 3)))
            (call $push_event
              (global.get $EVT_BLEED_TICK) (local.get $pid)
              (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
              (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
              (i32.const 3) (local.get $bleed)
            )
            (call $set_dirty (global.get $DIRTY_LOG))
          )
        )

        (br $pulse)
      )
    )

    (i32.store (global.get $HDR_BLEED_ACCUM) (local.get $acc))
    (call $skills_recalc_derived)
    (call $set_dirty (global.get $DIRTY_VITALS))
  )
