  ;; Dynamic timeline NPC scheduler, armed enemy AI (melee + ranged weapons),
  ;; multi-species animal instincts (graze / herd / flee / hunt / territorial / retaliate),
  ;; and tactical combat resolution.

  ;; Chebyshev tile distance: max(|x1 - x0|, |y1 - y0|)
  (func $chebyshev_dist (param $x0 i32) (param $y0 i32) (param $x1 i32) (param $y1 i32) (result i32)
    (call $max_i32
      (call $abs_i32 (i32.sub (local.get $x1) (local.get $x0)))
      (call $abs_i32 (i32.sub (local.get $y1) (local.get $y0)))
    )
  )

  ;; Returns ranged weapon max reach (2..8) for an armed NPC, or 0 if melee/unarmed.
  (func $npc_ranged_range (param $id i32) (result i32)
    (local $wep i32)
    (local.set $wep (call $ent_weapon_def (local.get $id)))
    (if (i32.le_s (local.get $wep) (i32.const 0))
      (then (return (i32.const 0)))
    )
    (if (i32.eqz (i32.and (call $idef_tags (local.get $wep)) (global.get $TAG_WEAPON_RANGED)))
      (then (return (i32.const 0)))
    )
    (call $min_i32 (i32.const 8) (call $max_i32 (i32.const 5) (call $idef_range (local.get $wep))))
  )

  ;; Compute hit chance (0..100) for player attacking target at (tx, ty) including Melee/Marksmanship & Steady Aim.
  (func $calc_player_hit_chance (param $px i32) (param $py i32) (param $tx i32) (param $ty i32) (result i32)
    (local $dist i32)
    (local $bonus i32)
    (local.set $dist (call $chebyshev_dist (local.get $px) (local.get $py) (local.get $tx) (local.get $ty)))
    (if (i32.le_s (local.get $dist) (i32.const 1))
      (then
        (local.set $bonus (i32.mul (i32.sub (call $skill_level (global.get $SKILL_MELEE)) (i32.const 1)) (i32.const 2)))
        (return (call $clamp_i32 (i32.add (i32.const 90) (local.get $bonus)) (i32.const 50) (i32.const 98)))
      )
    )
    (if (i32.gt_s (local.get $dist) (call $player_ranged_range))
      (then (return (i32.const 0)))
    )
    (local.set $bonus (i32.mul (i32.sub (call $skill_level (global.get $SKILL_RANGED)) (i32.const 1)) (i32.const 3)))
    (if (call $has_perk (global.get $PERK_STEADY_AIM))
      (then (local.set $bonus (i32.add (local.get $bonus) (i32.const 12))))
    )
    (call $clamp_i32
      (i32.add (i32.sub (i32.const 94) (i32.mul (local.get $dist) (i32.const 4))) (local.get $bonus))
      (i32.const 35)
      (i32.const 97)
    )
  )

  ;; React when `target_id` is attacked by `attacker_id`:
  ;; Prey panics and flees; Wild Bison / Boar / Bear / Raiders retaliate!
  (func $ai_on_attacked (param $target_id i32) (param $attacker_id i32)
    (local $tkind i32)
    (if (i32.or (i32.le_s (local.get $target_id) (i32.const 1))
                (i32.eqz (call $ent_is_alive (local.get $target_id))))
      (then (return))
    )
    (call $ent_set_target_id (local.get $target_id) (local.get $attacker_id))
    (i32.store16 (i32.add (global.get $ENT_LAST_PX_BASE) (i32.shl (local.get $target_id) (i32.const 1))) (call $ent_x (local.get $attacker_id)))
    (i32.store16 (i32.add (global.get $ENT_LAST_PY_BASE) (i32.shl (local.get $target_id) (i32.const 1))) (call $ent_y (local.get $attacker_id)))

    (local.set $tkind (call $ent_kind (local.get $target_id)))
    (if (i32.or (i32.eq (local.get $tkind) (global.get $KIND_DEER))
                (i32.eq (local.get $tkind) (global.get $KIND_HARE)))
      (then (call $ent_set_ai_state (local.get $target_id) (global.get $AI_FLEE)))
      (else (call $ent_set_ai_state (local.get $target_id) (global.get $AI_CHASE)))
    )
  )

  ;; Resolve a melee strike from attacker_id -> target_id.
  ;; Emits EVT_MELEE_ATTACK if player-involved or visible; applies damage & instincts.
  (func $resolve_melee (param $attacker_id i32) (param $target_id i32) (param $hit_chance i32)
    (local $ax i32)
    (local $ay i32)
    (local $tx i32)
    (local $ty i32)
    (local $roll i32)
    (local $base_dmg i32)
    (local $dmg i32)
    (local $is_player i32)
    (local $bleed_chance i32)
    (local $visible i32)

    (local.set $ax (call $ent_x (local.get $attacker_id)))
    (local.set $ay (call $ent_y (local.get $attacker_id)))
    (local.set $tx (call $ent_x (local.get $target_id)))
    (local.set $ty (call $ent_y (local.get $target_id)))
    (local.set $is_player (i32.eq (local.get $attacker_id) (i32.load (global.get $HDR_PLAYER_ID))))

    (local.set $roll (i32.rem_u (call $rng_next) (i32.const 100)))
    (if (i32.lt_u (local.get $roll) (local.get $hit_chance))
      (then
        (local.set $base_dmg (call $ent_atk_dmg (local.get $attacker_id)))
        (if (local.get $is_player)
          (then
            ;; Melee skill (+2/lvl) + Heavy Strike (+6 & 18% crit)
            (local.set $base_dmg
              (i32.add (local.get $base_dmg) (i32.mul (i32.sub (call $skill_level (global.get $SKILL_MELEE)) (i32.const 1)) (i32.const 2)))
            )
            (if (call $has_perk (global.get $PERK_HEAVY_STRIKE))
              (then (local.set $base_dmg (i32.add (local.get $base_dmg) (i32.const 6))))
            )
          )
        )
        (local.set $dmg
          (call $max_i32
            (i32.const 1)
            (i32.add (local.get $base_dmg) (i32.sub (i32.rem_u (call $rng_next) (i32.const 8)) (i32.const 2)))
          )
        )
        (if (i32.and (local.get $is_player)
                     (i32.and (call $has_perk (global.get $PERK_HEAVY_STRIKE))
                              (i32.lt_u (i32.rem_u (call $rng_next) (i32.const 100)) (i32.const 18))))
          (then (local.set $dmg (i32.div_s (i32.mul (local.get $dmg) (i32.const 150)) (i32.const 100))))
        )
      )
      (else
        (local.set $dmg (i32.const 0))
      )
    )

    ;; Emit visible/player-involved combat event
    (local.set $visible
      (i32.or
        (i32.or (local.get $is_player) (i32.eq (local.get $target_id) (i32.load (global.get $HDR_PLAYER_ID))))
        (i32.or (i32.eq (call $world_tile_vis (local.get $ax) (local.get $ay)) (global.get $VIS_VISIBLE))
                (i32.eq (call $world_tile_vis (local.get $tx) (local.get $ty)) (global.get $VIS_VISIBLE)))
      )
    )
    (if (local.get $visible)
      (then
        (call $push_event
          (global.get $EVT_MELEE_ATTACK)
          (local.get $attacker_id)
          (local.get $ax) (local.get $ay)
          (local.get $tx) (local.get $ty)
          (local.get $dmg)
          (i32.or
            (i32.shl (local.get $hit_chance) (i32.const 16))
            (i32.and (local.get $target_id) (i32.const 65535))
          )
        )
      )
    )

    (if (local.get $is_player)
      (then
        (call $vitals_exert_thirst (i32.const 3))
        (call $items_wear_weapon (i32.load (global.get $HDR_EQ_MELEE_ITEM)) (i32.const 1))
        (call $skill_add_xp (global.get $SKILL_MELEE) (select (i32.const 20) (i32.const 7) (i32.gt_s (local.get $dmg) (i32.const 0))))
      )
    )

    (if (i32.gt_s (local.get $dmg) (i32.const 0))
      (then
        (drop (call $ecs_apply_damage_by (local.get $target_id) (local.get $dmg) (local.get $attacker_id)))
        ;; Hostile/predator hits on player may inflict Bleeding (35% base, 17% with Iron Skin)
        (if (i32.and (i32.eqz (local.get $is_player))
                     (i32.eq (local.get $target_id) (i32.load (global.get $HDR_PLAYER_ID))))
          (then
            (local.set $bleed_chance (select (i32.const 17) (i32.const 35) (call $has_perk (global.get $PERK_IRON_SKIN))))
            (if (i32.lt_u (i32.rem_u (call $rng_next) (i32.const 100)) (local.get $bleed_chance))
              (then
                (i32.store (global.get $HDR_PLAYER_BLEED) (call $min_i32 (i32.const 8) (i32.add (i32.load (global.get $HDR_PLAYER_BLEED)) (i32.const 3))))
                (call $set_dirty (global.get $DIRTY_VITALS))
              )
            )
          )
        )
      )
    )
    ;; Trigger retaliation / flee instinct on surviving NPC targets
    (call $ai_on_attacked (local.get $target_id) (local.get $attacker_id))
    (if (local.get $visible)
      (then (call $set_dirty (i32.or (global.get $DIRTY_RENDER) (i32.or (global.get $DIRTY_HEADER) (global.get $DIRTY_LOG)))))
    )
  )

  ;; Resolve a ranged shot from attacker_id (Player OR Armed NPC!) toward (tx, ty).
  (func $resolve_ranged_shot (param $attacker_id i32) (param $tx i32) (param $ty i32) (param $hit_chance i32)
    (local $ax i32)
    (local $ay i32)
    (local $target_id i32)
    (local $roll i32)
    (local $dmg i32)
    (local $is_player i32)
    (local $visible i32)

    (local.set $ax (call $ent_x (local.get $attacker_id)))
    (local.set $ay (call $ent_y (local.get $attacker_id)))
    (local.set $is_player (i32.eq (local.get $attacker_id) (i32.load (global.get $HDR_PLAYER_ID))))
    (local.set $target_id (call $world_tile_occupant (local.get $tx) (local.get $ty)))
    (local.set $dmg (i32.const 0))

    (if (i32.and (i32.gt_s (local.get $target_id) (i32.const 0)) (call $ent_is_alive (local.get $target_id)))
      (then
        (local.set $roll (i32.rem_u (call $rng_next) (i32.const 100)))
        (if (i32.lt_u (local.get $roll) (local.get $hit_chance))
          (then
            (if (local.get $is_player)
              (then
                ;; Player ranged damage: equipped weapon dmg + Marksmanship (+2/lvl) + Deadeye (+8 & 22% crit)
                (local.set $dmg
                  (call $max_i32
                    (i32.const 1)
                    (i32.add
                      (i32.add
                        (call $player_ranged_dmg)
                        (i32.mul (i32.sub (call $skill_level (global.get $SKILL_RANGED)) (i32.const 1)) (i32.const 2))
                      )
                      (i32.sub (i32.rem_u (call $rng_next) (i32.const 8)) (i32.const 2))
                    )
                  )
                )
                (if (call $has_perk (global.get $PERK_DEADEYE))
                  (then
                    (local.set $dmg (i32.add (local.get $dmg) (i32.const 8)))
                    (if (i32.lt_u (i32.rem_u (call $rng_next) (i32.const 100)) (i32.const 22))
                      (then (local.set $dmg (i32.div_s (i32.mul (local.get $dmg) (i32.const 150)) (i32.const 100))))
                    )
                  )
                )
              )
              (else
                ;; Armed NPC ranged weapon damage (Scrap Crossbow / Makeshift Rifle)
                (local.set $dmg
                  (call $max_i32
                    (i32.const 2)
                    (i32.add (call $ent_atk_dmg (local.get $attacker_id))
                             (i32.sub (i32.rem_u (call $rng_next) (i32.const 6)) (i32.const 2)))
                  )
                )
              )
            )
          )
        )
        (if (local.get $is_player)
          (then
            (call $items_wear_weapon (i32.load (global.get $HDR_EQ_RANGED_ITEM)) (i32.const 1))
            (call $skill_add_xp (global.get $SKILL_RANGED) (select (i32.const 20) (i32.const 7) (i32.gt_s (local.get $dmg) (i32.const 0))))
          )
        )
      )
      (else
        (local.set $target_id (i32.const -1))
      )
    )

    (local.set $visible
      (i32.or
        (i32.or (local.get $is_player) (i32.eq (local.get $target_id) (i32.load (global.get $HDR_PLAYER_ID))))
        (i32.or (i32.eq (call $world_tile_vis (local.get $ax) (local.get $ay)) (global.get $VIS_VISIBLE))
                (i32.eq (call $world_tile_vis (local.get $tx) (local.get $ty)) (global.get $VIS_VISIBLE)))
      )
    )
    (if (local.get $visible)
      (then
        (call $push_event
          (global.get $EVT_RANGED_SHOT)
          (local.get $attacker_id)
          (local.get $ax) (local.get $ay)
          (local.get $tx) (local.get $ty)
          (local.get $dmg)
          (i32.or
            (i32.shl (local.get $hit_chance) (i32.const 16))
            (i32.and (local.get $target_id) (i32.const 65535))
          )
        )
      )
    )

    (if (i32.gt_s (local.get $target_id) (i32.const 0))
      (then
        (if (i32.gt_s (local.get $dmg) (i32.const 0))
          (then (drop (call $ecs_apply_damage_by (local.get $target_id) (local.get $dmg) (local.get $attacker_id))))
        )
        (call $ai_on_attacked (local.get $target_id) (local.get $attacker_id))
      )
    )
    (if (local.get $visible)
      (then (call $set_dirty (i32.or (global.get $DIRTY_RENDER) (i32.or (global.get $DIRTY_HEADER) (global.get $DIRTY_LOG)))))
    )
  )

  ;; Emit a spatial distant-footstep audio cue when an unseen entity moves within hearing range!
  (func $emit_distant_step_sound (param $id i32) (param $nx i32) (param $ny i32)
    (local $px i32)
    (local $py i32)
    (local $dist i32)
    (local $kind i32)
    (local $hear_rad i32)
    (local $has_los i32)

    (local.set $px (i32.load (global.get $HDR_PLAYER_X)))
    (local.set $py (i32.load (global.get $HDR_PLAYER_Y)))
    (local.set $dist (call $chebyshev_dist (local.get $px) (local.get $py) (local.get $nx) (local.get $ny)))
    (local.set $kind (call $ent_kind (local.get $id)))

    ;; Heavy creatures (Brute, Bear, Bison) thunder further (10 tiles); Hares are quiet (5 tiles); others 8 tiles!
    (local.set $hear_rad (i32.const 8))
    (if (i32.or (i32.eq (local.get $kind) (global.get $KIND_BRUTE))
                (i32.or (i32.eq (local.get $kind) (global.get $KIND_BEAR))
                        (i32.eq (local.get $kind) (global.get $KIND_BISON))))
      (then (local.set $hear_rad (i32.const 10)))
    )
    (if (i32.eq (local.get $kind) (global.get $KIND_HARE))
      (then (local.set $hear_rad (i32.const 5)))
    )

    (if (i32.le_s (local.get $dist) (local.get $hear_rad))
      (then
        (local.set $has_los (call $los_clear (local.get $px) (local.get $py) (local.get $nx) (local.get $ny)))
        (call $push_event
          (global.get $EVT_ENTITY_SOUND)
          (local.get $id)
          (local.get $nx) (local.get $ny)
          (local.get $dist) (call $world_tile_terrain (local.get $nx) (local.get $ny))
          (local.get $kind) (local.get $has_los)
        )
      )
    )
  )

  ;; Pick the best single adjacent step for NPC `id` toward (mode=0) or away from (mode=1) point (gx, gy).
  ;; Returns tick cost spent (always > 0).
  (func $ai_step_steer (param $id i32) (param $gx i32) (param $gy i32) (param $away i32) (result i32)
    (local $ex i32)
    (local $ey i32)
    (local $dir i32)
    (local $dx i32)
    (local $dy i32)
    (local $nx i32)
    (local $ny i32)
    (local $best_x i32)
    (local $best_y i32)
    (local $best_dist2 i32)
    (local $best_cost i32)
    (local $d2 i32)
    (local $better i32)
    (local $base_cost i32)
    (local $step_cost i32)
    (local $speed i32)
    (local $vis_before i32)
    (local $vis_after i32)

    (local.set $ex (call $ent_x (local.get $id)))
    (local.set $ey (call $ent_y (local.get $id)))
    (local.set $speed (call $max_i32 (i32.const 20) (call $ent_speed (local.get $id))))

    (local.set $best_x (i32.const -1))
    (local.set $best_y (i32.const -1))
    (local.set $dx (i32.sub (local.get $ex) (local.get $gx)))
    (local.set $dy (i32.sub (local.get $ey) (local.get $gy)))
    (local.set $best_dist2 (i32.add (i32.mul (local.get $dx) (local.get $dx)) (i32.mul (local.get $dy) (local.get $dy))))
    (local.set $best_cost (i32.const 100))

    (local.set $dir (i32.const 0))
    (block $bd
      (loop $ld
        (br_if $bd (i32.ge_u (local.get $dir) (i32.const 8)))
        (local.set $dx (call $astar_dir_dx (local.get $dir)))
        (local.set $dy (call $astar_dir_dy (local.get $dir)))
        (local.set $nx (i32.add (local.get $ex) (local.get $dx)))
        (local.set $ny (i32.add (local.get $ey) (local.get $dy)))

        (block $skip
          ;; Keep wandering/fleeing NPCs inside [1..62] so they don't clog sector edge portals
          (br_if $skip (i32.or (i32.le_s (local.get $nx) (i32.const 0)) (i32.ge_s (local.get $nx) (i32.const 63))))
          (br_if $skip (i32.or (i32.le_s (local.get $ny) (i32.const 0)) (i32.ge_s (local.get $ny) (i32.const 63))))
          (br_if $skip (i32.eqz (call $world_is_tile_free (local.get $nx) (local.get $ny))))
          (if (i32.ge_u (local.get $dir) (i32.const 4))
            (then
              (br_if $skip (i32.eqz (call $world_is_passable (local.get $nx) (local.get $ey))))
              (br_if $skip (i32.eqz (call $world_is_passable (local.get $ex) (local.get $ny))))
            )
          )
          (local.set $d2
            (i32.add
              (i32.mul (i32.sub (local.get $nx) (local.get $gx)) (i32.sub (local.get $nx) (local.get $gx)))
              (i32.mul (i32.sub (local.get $ny) (local.get $gy)) (i32.sub (local.get $ny) (local.get $gy)))
            )
          )
          (local.set $better
            (select
              (i32.gt_s (local.get $d2) (local.get $best_dist2))
              (i32.lt_s (local.get $d2) (local.get $best_dist2))
              (local.get $away)
            )
          )
          (if (local.get $better)
            (then
              (local.set $best_dist2 (local.get $d2))
              (local.set $best_x (local.get $nx))
              (local.set $best_y (local.get $ny))
              (local.set $base_cost (call $world_move_cost (local.get $nx) (local.get $ny)))
              (if (i32.ge_u (local.get $dir) (i32.const 4))
                (then (local.set $best_cost (i32.div_u (i32.mul (local.get $base_cost) (i32.const 141)) (i32.const 100))))
                (else (local.set $best_cost (local.get $base_cost)))
              )
            )
          )
        )

        (local.set $dir (i32.add (local.get $dir) (i32.const 1)))
        (br $ld)
      )
    )

    (if (i32.lt_s (local.get $best_x) (i32.const 0))
      (then (return (i32.div_u (i32.const 10000) (local.get $speed))))
    )

    (local.set $vis_before (call $world_tile_vis (local.get $ex) (local.get $ey)))
    (call $ecs_move_entity (local.get $id) (local.get $best_x) (local.get $best_y))
    (local.set $vis_after (call $world_tile_vis (local.get $best_x) (local.get $best_y)))

    (local.set $step_cost (call $max_i32 (i32.const 25) (i32.div_u (i32.mul (local.get $best_cost) (i32.const 100)) (local.get $speed))))

    (if (i32.or (i32.eq (local.get $vis_before) (global.get $VIS_VISIBLE))
                (i32.eq (local.get $vis_after)  (global.get $VIS_VISIBLE)))
      (then
        (call $push_event
          (global.get $EVT_ENTITY_MOVED)
          (local.get $id)
          (local.get $ex) (local.get $ey)
          (local.get $best_x) (local.get $best_y)
          (local.get $step_cost) (i32.const 0)
        )
        (call $set_dirty (global.get $DIRTY_RENDER))
      )
      (else
        (call $emit_distant_step_sound (local.get $id) (local.get $best_x) (local.get $best_y))
      )
    )

    (local.get $step_cost)
  )

  ;; Instinct target priority score for `id` considering `other` at Chebyshev distance `dist` (in LOS).
  ;; Returns 0 to ignore, or positive priority score to hunt/engage.
  (func $ai_target_priority (param $id i32) (param $other i32) (param $dist i32) (result i32)
    (local $kind i32)
    (local $fac i32)
    (local $ofac i32)
    (local $okind i32)

    (local.set $kind  (call $ent_kind (local.get $id)))
    (local.set $fac   (call $ent_faction (local.get $id)))
    (local.set $ofac  (call $ent_faction (local.get $other)))
    (local.set $okind (call $ent_kind (local.get $other)))

    ;; Always prioritize someone who actively provoked us (except same-faction raiders)
    (if (i32.and (i32.eq (call $ent_target_id (local.get $id)) (local.get $other))
                 (i32.le_s (local.get $dist) (i32.const 10)))
      (then (return (i32.sub (i32.const 120) (local.get $dist))))
    )

    ;; 1. Armed Raiders (FACTION_HOSTILE): fight Player & Predators, occasionally hunt nearby Deer/Hares
    (if (i32.eq (local.get $fac) (global.get $FACTION_HOSTILE))
      (then
        (if (i32.eq (local.get $ofac) (global.get $FACTION_PLAYER))
          (then (return (i32.sub (i32.const 105) (local.get $dist))))
        )
        (if (i32.eq (local.get $ofac) (global.get $FACTION_PREDATOR))
          (then (return (i32.sub (i32.const 95) (local.get $dist))))
        )
        (if (i32.and (i32.eq (local.get $ofac) (global.get $FACTION_WILDLIFE))
                     (i32.and (i32.le_s (local.get $dist) (i32.const 5))
                              (i32.ne (local.get $okind) (global.get $KIND_BISON))))
          (then (return (i32.sub (i32.const 40) (local.get $dist))))
        )
        (return (i32.const 0))
      )
    )

    ;; 2. Hostile Wild Predators (Wolf / Boar / Bear)
    (if (i32.eq (local.get $fac) (global.get $FACTION_PREDATOR))
      (then
        (if (i32.eq (local.get $kind) (global.get $KIND_WOLF))
          (then
            ;; Timber Wolf: pack hunter! Loves chasing Deer/Hares, attacks Raiders & Player (wary of Bears/Bison unless close)
            (if (i32.or (i32.eq (local.get $okind) (global.get $KIND_DEER))
                        (i32.eq (local.get $okind) (global.get $KIND_HARE)))
              (then (return (i32.sub (i32.const 100) (local.get $dist))))
            )
            (if (i32.or (i32.eq (local.get $ofac) (global.get $FACTION_PLAYER))
                        (i32.eq (local.get $ofac) (global.get $FACTION_HOSTILE)))
              (then (return (i32.sub (i32.const 86) (local.get $dist))))
            )
            (return (i32.const 0))
          )
        )
        (if (i32.eq (local.get $kind) (global.get $KIND_BOAR))
          (then
            ;; Feral Boar: territorial tusker — charges ANY non-boar intruder within 5 tiles!
            (if (i32.and (i32.le_s (local.get $dist) (i32.const 5))
                         (i32.ne (local.get $okind) (global.get $KIND_BOAR)))
              (then (return (i32.sub (i32.const 92) (local.get $dist))))
            )
            (return (i32.const 0))
          )
        )
        ;; Grizzly Bear: apex predator — engages Player, Raiders, Wolves, Boars, and Deer within 7 tiles!
        (if (i32.and (i32.le_s (local.get $dist) (i32.const 7))
                     (i32.ne (local.get $okind) (global.get $KIND_BEAR)))
          (then (return (i32.sub (i32.const 94) (local.get $dist))))
        )
        (return (i32.const 0))
      )
    )

    ;; 3. Defensive Grazer (Wild Bison): ignores calm Player, defends against Predators within 3 tiles!
    (if (i32.eq (local.get $kind) (global.get $KIND_BISON))
      (then
        (if (i32.and (i32.eq (local.get $ofac) (global.get $FACTION_PREDATOR))
                     (i32.le_s (local.get $dist) (i32.const 3)))
          (then (return (i32.sub (i32.const 88) (local.get $dist))))
        )
      )
    )
    (i32.const 0)
  )

  ;; Random calm wander step (keeps inside [1..62]).
  (func $ai_wander (param $id i32) (param $chance i32)
    (local $ex i32)
    (local $ey i32)
    (local $dir i32)
    (local $nx i32)
    (local $ny i32)
    (local $vis_before i32)
    (local $vis_after i32)

    (if (i32.ge_u (i32.rem_u (call $rng_next) (i32.const 100)) (local.get $chance))
      (then (return))
    )
    (local.set $ex (call $ent_x (local.get $id)))
    (local.set $ey (call $ent_y (local.get $id)))
    (local.set $dir (i32.rem_u (call $rng_next) (i32.const 4)))
    (local.set $nx (i32.add (local.get $ex) (call $astar_dir_dx (local.get $dir))))
    (local.set $ny (i32.add (local.get $ey) (call $astar_dir_dy (local.get $dir))))
    (if (i32.or (i32.le_s (local.get $nx) (i32.const 0)) (i32.ge_s (local.get $nx) (i32.const 63)))
      (then (return))
    )
    (if (i32.or (i32.le_s (local.get $ny) (i32.const 0)) (i32.ge_s (local.get $ny) (i32.const 63)))
      (then (return))
    )
    (if (call $world_is_tile_free (local.get $nx) (local.get $ny))
      (then
        (local.set $vis_before (call $world_tile_vis (local.get $ex) (local.get $ey)))
        (call $ecs_move_entity (local.get $id) (local.get $nx) (local.get $ny))
        (local.set $vis_after (call $world_tile_vis (local.get $nx) (local.get $ny)))
        (if (i32.or (i32.eq (local.get $vis_before) (global.get $VIS_VISIBLE))
                    (i32.eq (local.get $vis_after)  (global.get $VIS_VISIBLE)))
          (then
            (call $push_event
              (global.get $EVT_ENTITY_MOVED)
              (local.get $id)
              (local.get $ex) (local.get $ey)
              (local.get $nx) (local.get $ny)
              (i32.const 120) (i32.const 0)
            )
            (call $set_dirty (global.get $DIRTY_RENDER))
          )
          (else
            (call $emit_distant_step_sound (local.get $id) (local.get $nx) (local.get $ny))
          )
        )
      )
    )
  )

  ;; Execute a single instinct-driven AI action for entity `id` and advance ENT_NEXT_TICK.
  (func $ai_act (param $id i32)
    (local $ex i32)
    (local $ey i32)
    (local $kind i32)
    (local $speed i32)
    (local $cost i32)
    (local $other i32)
    (local $ox i32)
    (local $oy i32)
    (local $dist i32)
    (local $ofac i32)
    (local $best_target i32)
    (local $best_prio i32)
    (local $prio i32)
    (local $threat_id i32)
    (local $threat_dist i32)
    (local $flee_rad i32)
    (local $herd_id i32)
    (local $herd_dist i32)
    (local $rng_range i32)
    (local $tx i32)
    (local $ty i32)
    (local $hit_ch i32)
    (local $nx i32)
    (local $ny i32)

    (local.set $ex (call $ent_x (local.get $id)))
    (local.set $ey (call $ent_y (local.get $id)))
    (local.set $kind (call $ent_kind (local.get $id)))
    (local.set $speed (call $max_i32 (i32.const 20) (call $ent_speed (local.get $id))))

    ;; =======================================================================
    ;; BRANCH A: Skittish Prey Instinct (Forest Deer & Wild Hare)
    ;;           Flee predators/raiders/close players -> Herd with own kind -> Graze!
    ;; =======================================================================
    (if (i32.or (i32.eq (local.get $kind) (global.get $KIND_DEER))
                (i32.eq (local.get $kind) (global.get $KIND_HARE)))
      (then
        (local.set $flee_rad (select (i32.const 5) (i32.const 4) (i32.eq (local.get $kind) (global.get $KIND_DEER))))
        (local.set $threat_id (i32.const -1))
        (local.set $threat_dist (i32.const 99))
        (local.set $herd_id (i32.const -1))
        (local.set $herd_dist (i32.const 99))

        (local.set $other (i32.const 1))
        (block $sp_done
          (loop $sp_lp
            (br_if $sp_done (i32.ge_s (local.get $other) (global.get $MAX_ENTITIES)))
            (if (i32.and (i32.ne (local.get $other) (local.get $id)) (call $ent_is_alive (local.get $other)))
              (then
                (local.set $ox (call $ent_x (local.get $other)))
                (local.set $oy (call $ent_y (local.get $other)))
                (local.set $dist (call $chebyshev_dist (local.get $ex) (local.get $ey) (local.get $ox) (local.get $oy)))
                (if (i32.le_s (local.get $dist) (global.get $ENEMY_VISION_RADIUS))
                  (then
                    (if (call $los_clear (local.get $ex) (local.get $ey) (local.get $ox) (local.get $oy))
                      (then
                        (local.set $ofac (call $ent_faction (local.get $other)))
                        ;; Threat check: Predators/Raiders within 8, Player within flee_rad, or recent attacker within 9
                        (if (i32.or
                              (i32.or (i32.eq (local.get $ofac) (global.get $FACTION_PREDATOR))
                                      (i32.eq (local.get $ofac) (global.get $FACTION_HOSTILE)))
                              (i32.or
                                (i32.and (i32.eq (local.get $ofac) (global.get $FACTION_PLAYER))
                                         (i32.le_s (local.get $dist) (local.get $flee_rad)))
                                (i32.eq (call $ent_target_id (local.get $id)) (local.get $other))))
                          (then
                            (if (i32.lt_s (local.get $dist) (local.get $threat_dist))
                              (then
                                (local.set $threat_dist (local.get $dist))
                                (local.set $threat_id (local.get $other))
                              )
                            )
                          )
                          (else
                            ;; Herd instinct: notice same-species companions 4..9 tiles away
                            (if (i32.and (i32.eq (call $ent_kind (local.get $other)) (local.get $kind))
                                         (i32.and (i32.ge_s (local.get $dist) (i32.const 4))
                                                  (i32.lt_s (local.get $dist) (local.get $herd_dist))))
                              (then
                                (local.set $herd_dist (local.get $dist))
                                (local.set $herd_id (local.get $other))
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
            (local.set $other (i32.add (local.get $other) (i32.const 1)))
            (br $sp_lp)
          )
        )

        ;; 1. Flee nearest threat!
        (if (i32.gt_s (local.get $threat_id) (i32.const 0))
          (then
            (call $ent_set_ai_state (local.get $id) (global.get $AI_FLEE))
            (local.set $cost (call $ai_step_steer (local.get $id) (call $ent_x (local.get $threat_id)) (call $ent_y (local.get $threat_id)) (i32.const 1)))
            (call $ent_set_next_tick (local.get $id) (i32.add (call $ent_next_tick (local.get $id)) (local.get $cost)))
            (return)
          )
        )

        ;; 2. Drift gently toward herd companion
        (call $ent_set_target_id (local.get $id) (i32.const -1))
        (if (i32.and (i32.gt_s (local.get $herd_id) (i32.const 0))
                     (i32.lt_u (i32.rem_u (call $rng_next) (i32.const 100)) (i32.const 60)))
          (then
            (call $ent_set_ai_state (local.get $id) (global.get $AI_PATROL))
            (local.set $cost (call $ai_step_steer (local.get $id) (call $ent_x (local.get $herd_id)) (call $ent_y (local.get $herd_id)) (i32.const 0)))
            (call $ent_set_next_tick (local.get $id) (i32.add (call $ent_next_tick (local.get $id)) (local.get $cost)))
            (return)
          )
        )

        ;; 3. Calmly Graze / Forage
        (call $ent_set_ai_state (local.get $id) (global.get $AI_GRAZE))
        (call $ai_wander (local.get $id) (i32.const 32))
        (local.set $cost (call $max_i32 (i32.const 55) (i32.div_u (i32.const 14500) (local.get $speed))))
        (call $ent_set_next_tick (local.get $id) (i32.add (call $ent_next_tick (local.get $id)) (local.get $cost)))
        (return)
      )
    )

    ;; =======================================================================
    ;; BRANCH B: Armed Raiders, Wild Predators (Wolf/Boar/Bear) & Defensive Bison
    ;; =======================================================================
    (local.set $best_target (i32.const -1))
    (local.set $best_prio (i32.const 0))
    (local.set $herd_id (i32.const -1))
    (local.set $herd_dist (i32.const 99))

    (local.set $other (i32.const 1))
    (block $sb_done
      (loop $sb_lp
        (br_if $sb_done (i32.ge_s (local.get $other) (global.get $MAX_ENTITIES)))
        (if (i32.and (i32.ne (local.get $other) (local.get $id)) (call $ent_is_alive (local.get $other)))
          (then
            (local.set $ox (call $ent_x (local.get $other)))
            (local.set $oy (call $ent_y (local.get $other)))
            (local.set $dist (call $chebyshev_dist (local.get $ex) (local.get $ey) (local.get $ox) (local.get $oy)))
            (if (i32.le_s (local.get $dist) (global.get $ENEMY_VISION_RADIUS))
              (then
                (if (call $los_clear (local.get $ex) (local.get $ey) (local.get $ox) (local.get $oy))
                  (then
                    (local.set $prio (call $ai_target_priority (local.get $id) (local.get $other) (local.get $dist)))
                    (if (i32.gt_s (local.get $prio) (local.get $best_prio))
                      (then
                        (local.set $best_prio (local.get $prio))
                        (local.set $best_target (local.get $other))
                      )
                    )
                    ;; Pack / Herd instinct for Wolves & Bison
                    (if (i32.and
                          (i32.or (i32.eq (local.get $kind) (global.get $KIND_WOLF))
                                  (i32.eq (local.get $kind) (global.get $KIND_BISON)))
                          (i32.and (i32.eq (call $ent_kind (local.get $other)) (local.get $kind))
                                   (i32.and (i32.ge_s (local.get $dist) (i32.const 4))
                                            (i32.lt_s (local.get $dist) (local.get $herd_dist)))))
                      (then
                        (local.set $herd_dist (local.get $dist))
                        (local.set $herd_id (local.get $other))
                      )
                    )
                  )
                )
              )
            )
          )
        )
        (local.set $other (i32.add (local.get $other) (i32.const 1)))
        (br $sb_lp)
      )
    )

    ;; Engaged with a live visible target!
    (if (i32.gt_s (local.get $best_target) (i32.const 0))
      (then
        (local.set $tx (call $ent_x (local.get $best_target)))
        (local.set $ty (call $ent_y (local.get $best_target)))
        (local.set $dist (call $chebyshev_dist (local.get $ex) (local.get $ey) (local.get $tx) (local.get $ty)))

        (call $ent_set_target_id (local.get $id) (local.get $best_target))
        (call $ent_set_ai_state (local.get $id) (global.get $AI_CHASE))
        (i32.store16 (i32.add (global.get $ENT_LAST_PX_BASE) (i32.shl (local.get $id) (i32.const 1))) (local.get $tx))
        (i32.store16 (i32.add (global.get $ENT_LAST_PY_BASE) (i32.shl (local.get $id) (i32.const 1))) (local.get $ty))

        ;; 1. Adjacent -> Melee Attack!
        (if (i32.le_s (local.get $dist) (i32.const 1))
          (then
            (if (i32.eq (local.get $best_target) (i32.load (global.get $HDR_PLAYER_ID)))
              (then
                (i32.store (global.get $HDR_ACTIVE_PATH_LEN) (i32.const 0))
                (i32.store (global.get $HDR_ACTIVE_PATH_IDX) (i32.const 0))
              )
            )
            (call $resolve_melee (local.get $id) (local.get $best_target) (i32.const 74))
            (local.set $cost (call $max_i32 (i32.const 45) (i32.div_u (i32.const 13500) (local.get $speed))))
            (call $ent_set_next_tick (local.get $id) (i32.add (call $ent_next_tick (local.get $id)) (local.get $cost)))
            (return)
          )
        )

        ;; 2. Armed with Ranged Weapon (Scrap Crossbow / Makeshift Rifle) in LOS & range -> Shoot!
        (local.set $rng_range (call $npc_ranged_range (local.get $id)))
        (if (i32.and (i32.gt_s (local.get $rng_range) (i32.const 0))
                     (i32.le_s (local.get $dist) (local.get $rng_range)))
          (then
            (if (i32.eq (local.get $best_target) (i32.load (global.get $HDR_PLAYER_ID)))
              (then
                (i32.store (global.get $HDR_ACTIVE_PATH_LEN) (i32.const 0))
                (i32.store (global.get $HDR_ACTIVE_PATH_IDX) (i32.const 0))
              )
            )
            (local.set $hit_ch (call $clamp_i32 (i32.sub (i32.const 80) (i32.mul (local.get $dist) (i32.const 4))) (i32.const 38) (i32.const 76)))
            (call $resolve_ranged_shot (local.get $id) (local.get $tx) (local.get $ty) (local.get $hit_ch))
            (local.set $cost (call $max_i32 (i32.const 65) (i32.div_u (i32.const 16500) (local.get $speed))))
            (call $ent_set_next_tick (local.get $id) (i32.add (call $ent_next_tick (local.get $id)) (local.get $cost)))
            (return)
          )
        )

        ;; 3. Chase target!
        (local.set $cost (call $ai_step_steer (local.get $id) (local.get $tx) (local.get $ty) (i32.const 0)))
        (call $ent_set_next_tick (local.get $id) (i32.add (call $ent_next_tick (local.get $id)) (local.get $cost)))
        (return)
      )
    )

    ;; Clear dead target reference
    (if (i32.and (i32.gt_s (call $ent_target_id (local.get $id)) (i32.const 0))
                 (i32.eqz (call $ent_is_alive (call $ent_target_id (local.get $id)))))
      (then (call $ent_set_target_id (local.get $id) (i32.const -1)))
    )

    ;; Investigate last known position if chasing
    (if (i32.eq (call $ent_ai_state (local.get $id)) (global.get $AI_CHASE))
      (then
        (local.set $nx (i32.load16_s (i32.add (global.get $ENT_LAST_PX_BASE) (i32.shl (local.get $id) (i32.const 1)))))
        (local.set $ny (i32.load16_s (i32.add (global.get $ENT_LAST_PY_BASE) (i32.shl (local.get $id) (i32.const 1)))))
        (if (i32.or (i32.lt_s (local.get $nx) (i32.const 0))
                    (i32.and (i32.eq (local.get $ex) (local.get $nx)) (i32.eq (local.get $ey) (local.get $ny))))
          (then
            (call $ent_set_ai_state (local.get $id)
              (select (global.get $AI_GRAZE) (global.get $AI_PATROL) (i32.eq (local.get $kind) (global.get $KIND_BISON))))
            (call $ent_set_target_id (local.get $id) (i32.const -1))
            (local.set $cost (i32.const 100))
          )
          (else
            (local.set $cost (call $ai_step_steer (local.get $id) (local.get $nx) (local.get $ny) (i32.const 0)))
          )
        )
        (call $ent_set_next_tick (local.get $id) (i32.add (call $ent_next_tick (local.get $id)) (local.get $cost)))
        (return)
      )
    )

    ;; Pack / Herd cohesion for calm Wolves & Wild Bison
    (if (i32.and (i32.gt_s (local.get $herd_id) (i32.const 0))
                 (i32.lt_u (i32.rem_u (call $rng_next) (i32.const 100)) (i32.const 50)))
      (then
        (local.set $cost (call $ai_step_steer (local.get $id) (call $ent_x (local.get $herd_id)) (call $ent_y (local.get $herd_id)) (i32.const 0)))
        (call $ent_set_next_tick (local.get $id) (i32.add (call $ent_next_tick (local.get $id)) (local.get $cost)))
        (return)
      )
    )

    ;; Calm Patrol / Graze
    (if (i32.eq (local.get $kind) (global.get $KIND_BISON))
      (then
        (call $ent_set_ai_state (local.get $id) (global.get $AI_GRAZE))
        (call $ai_wander (local.get $id) (i32.const 25))
      )
      (else
        (call $ent_set_ai_state (local.get $id) (global.get $AI_PATROL))
        (call $ai_wander (local.get $id) (i32.const 35))
      )
    )

    (local.set $cost (call $max_i32 (i32.const 50) (i32.div_u (i32.const 14000) (local.get $speed))))
    (call $ent_set_next_tick (local.get $id) (i32.add (call $ent_next_tick (local.get $id)) (local.get $cost)))
  )

  ;; Dynamic timeline pump: advance all living NPCs whose ENT_NEXT_TICK <= target_tick
  ;; in chronological order (always picking the NPC with the smallest next_tick).
  (func $turn_advance_npcs (param $target_tick i32)
    (local $iters i32)
    (local $id i32)
    (local $best_id i32)
    (local $best_tick i32)
    (local $nt i32)

    (local.set $iters (i32.const 0))
    (block $done
      (loop $pump
        (br_if $done (i32.ge_s (local.get $iters) (i32.const 128)))
        (br_if $done (i32.eq (i32.load (global.get $HDR_TURN_STATE)) (global.get $TURN_GAME_OVER)))

        (local.set $best_id (i32.const -1))
        (local.set $best_tick (i32.add (local.get $target_tick) (i32.const 1)))

        (local.set $id (i32.const 2))
        (block $scan_done
          (loop $scan
            (br_if $scan_done (i32.ge_s (local.get $id) (global.get $MAX_ENTITIES)))
            (if (call $ent_is_alive (local.get $id))
              (then
                (local.set $nt (call $ent_next_tick (local.get $id)))
                (if (i32.lt_s (local.get $nt) (local.get $best_tick))
                  (then
                    (local.set $best_tick (local.get $nt))
                    (local.set $best_id (local.get $id))
                  )
                )
              )
            )
            (local.set $id (i32.add (local.get $id) (i32.const 1)))
            (br $scan)
          )
        )

        ;; Stop once every living NPC is scheduled strictly ahead of target_tick
        (br_if $done (i32.lt_s (local.get $best_id) (i32.const 0)))
        (br_if $done (i32.gt_s (local.get $best_tick) (local.get $target_tick)))

        (call $ai_act (local.get $best_id))
        (local.set $iters (i32.add (local.get $iters) (i32.const 1)))
        (br $pump)
      )
    )
  )
