  ;; Dynamic timeline NPC scheduler, enemy AI (patrol/spot/chase/attack),
  ;; and tactical melee + ranged combat resolution.

  ;; Chebyshev tile distance: max(|x1 - x0|, |y1 - y0|)
  (func $chebyshev_dist (param $x0 i32) (param $y0 i32) (param $x1 i32) (param $y1 i32) (result i32)
    (call $max_i32
      (call $abs_i32 (i32.sub (local.get $x1) (local.get $x0)))
      (call $abs_i32 (i32.sub (local.get $y1) (local.get $y0)))
    )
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

  ;; Resolve a melee strike from attacker_id -> target_id.
  ;; Emits EVT_MELEE_ATTACK (value = damage dealt, 0 = miss) and applies damage.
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

    ;; Pack (hit_chance << 16) | (target_id & 0xFFFF) into event flags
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

    (if (local.get $is_player)
      (then
        (call $vitals_spend_stamina (i32.const 30))
        (call $skill_add_xp (global.get $SKILL_MELEE) (select (i32.const 20) (i32.const 7) (i32.gt_s (local.get $dmg) (i32.const 0))))
      )
    )

    (if (i32.gt_s (local.get $dmg) (i32.const 0))
      (then
        (drop (call $ecs_apply_damage (local.get $target_id) (local.get $dmg)))
        ;; Hostile hits on player may inflict Bleeding (35% base, 17% with Iron Skin)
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
    (call $set_dirty (i32.or (global.get $DIRTY_RENDER) (i32.or (global.get $DIRTY_HEADER) (global.get $DIRTY_LOG))))
  )

  ;; Resolve a ranged shot from attacker_id toward (tx, ty).
  ;; Hits any living occupant at (tx, ty) if roll < hit_chance; emits EVT_RANGED_SHOT either way.
  (func $resolve_ranged_shot (param $attacker_id i32) (param $tx i32) (param $ty i32) (param $hit_chance i32)
    (local $ax i32)
    (local $ay i32)
    (local $target_id i32)
    (local $roll i32)
    (local $dmg i32)

    (local.set $ax (call $ent_x (local.get $attacker_id)))
    (local.set $ay (call $ent_y (local.get $attacker_id)))
    (local.set $target_id (call $world_tile_occupant (local.get $tx) (local.get $ty)))
    (local.set $dmg (i32.const 0))

    (if (i32.and (i32.gt_s (local.get $target_id) (i32.const 0)) (call $ent_is_alive (local.get $target_id)))
      (then
        (local.set $roll (i32.rem_u (call $rng_next) (i32.const 100)))
        (if (i32.lt_u (local.get $roll) (local.get $hit_chance))
          (then
            ;; Ranged shot damage: equipped weapon dmg + Marksmanship (+2/lvl) + Deadeye (+8 & 22% crit)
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
        )
        (call $skill_add_xp (global.get $SKILL_RANGED) (select (i32.const 20) (i32.const 7) (i32.gt_s (local.get $dmg) (i32.const 0))))
      )
      (else
        (local.set $target_id (i32.const -1))
      )
    )

    ;; Pack (hit_chance << 16) | (target_id & 0xFFFF) into event flags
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

    (if (i32.and (i32.gt_s (local.get $target_id) (i32.const 0)) (i32.gt_s (local.get $dmg) (i32.const 0)))
      (then (drop (call $ecs_apply_damage (local.get $target_id) (local.get $dmg))))
    )
    (call $set_dirty (i32.or (global.get $DIRTY_RENDER) (i32.or (global.get $DIRTY_HEADER) (global.get $DIRTY_LOG))))
  )

  ;; Pick the best single adjacent step for NPC `id` toward goal (gx, gy).
  ;; Returns tick cost spent (always > 0).
  (func $ai_step_toward (param $id i32) (param $gx i32) (param $gy i32) (result i32)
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
    ;; Start with current squared distance so NPC only moves closer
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
          (if (i32.lt_s (local.get $d2) (local.get $best_dist2))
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

    ;; Only emit visible NPC movement events so off-screen enemies stay silent in fog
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
    )

    (local.get $step_cost)
  )

  ;; Execute a single AI action for hostile entity `id` and advance its ENT_NEXT_TICK.
  (func $ai_act (param $id i32)
    (local $ex i32)
    (local $ey i32)
    (local $px i32)
    (local $py i32)
    (local $dist i32)
    (local $speed i32)
    (local $cost i32)
    (local $dir i32)
    (local $nx i32)
    (local $ny i32)
    (local $vis_before i32)
    (local $vis_after i32)

    (local.set $ex (call $ent_x (local.get $id)))
    (local.set $ey (call $ent_y (local.get $id)))
    (local.set $px (i32.load (global.get $HDR_PLAYER_X)))
    (local.set $py (i32.load (global.get $HDR_PLAYER_Y)))
    (local.set $speed (call $max_i32 (i32.const 20) (call $ent_speed (local.get $id))))
    (local.set $dist (call $chebyshev_dist (local.get $ex) (local.get $ey) (local.get $px) (local.get $py)))

    ;; Check if enemy spots the player
    (if (i32.and
          (i32.le_s (local.get $dist) (global.get $ENEMY_VISION_RADIUS))
          (call $los_clear (local.get $ex) (local.get $ey) (local.get $px) (local.get $py)))
      (then
        (call $ent_set_ai_state (local.get $id) (global.get $AI_CHASE))
        (i32.store16 (i32.add (global.get $ENT_LAST_PX_BASE) (i32.shl (local.get $id) (i32.const 1))) (local.get $px))
        (i32.store16 (i32.add (global.get $ENT_LAST_PY_BASE) (i32.shl (local.get $id) (i32.const 1))) (local.get $py))
      )
    )

    ;; 1. Adjacent to player -> Melee Attack! (cancels any active player auto-walk)
    (if (i32.and (i32.le_s (local.get $dist) (i32.const 1)) (call $ent_is_alive (i32.load (global.get $HDR_PLAYER_ID))))
      (then
        (i32.store (global.get $HDR_ACTIVE_PATH_LEN) (i32.const 0))
        (i32.store (global.get $HDR_ACTIVE_PATH_IDX) (i32.const 0))
        (call $resolve_melee (local.get $id) (i32.load (global.get $HDR_PLAYER_ID)) (i32.const 72))
        (local.set $cost (call $max_i32 (i32.const 40) (i32.div_u (i32.const 13500) (local.get $speed))))
        (call $ent_set_next_tick (local.get $id) (i32.add (call $ent_next_tick (local.get $id)) (local.get $cost)))
        (return)
      )
    )

    ;; 2. Chasing player (or investigating last known position)
    (if (i32.eq (call $ent_ai_state (local.get $id)) (global.get $AI_CHASE))
      (then
        (local.set $nx (i32.load16_s (i32.add (global.get $ENT_LAST_PX_BASE) (i32.shl (local.get $id) (i32.const 1)))))
        (local.set $ny (i32.load16_s (i32.add (global.get $ENT_LAST_PY_BASE) (i32.shl (local.get $id) (i32.const 1)))))
        (if (i32.and (i32.eq (local.get $ex) (local.get $nx)) (i32.eq (local.get $ey) (local.get $ny)))
          (then
            ;; Reached last known tile without finding player -> return to patrol
            (call $ent_set_ai_state (local.get $id) (global.get $AI_PATROL))
            (local.set $cost (i32.const 100))
          )
          (else
            (local.set $cost (call $ai_step_toward (local.get $id) (local.get $nx) (local.get $ny)))
          )
        )
        (call $ent_set_next_tick (local.get $id) (i32.add (call $ent_next_tick (local.get $id)) (local.get $cost)))
        (return)
      )
    )

    ;; 3. Patrol / Wander (35% chance to take 1 random cardinal step)
    (if (i32.lt_u (i32.rem_u (call $rng_next) (i32.const 100)) (i32.const 35))
      (then
        (local.set $dir (i32.rem_u (call $rng_next) (i32.const 4)))
        (local.set $nx (i32.add (local.get $ex) (call $astar_dir_dx (local.get $dir))))
        (local.set $ny (i32.add (local.get $ey) (call $astar_dir_dy (local.get $dir))))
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
            )
          )
        )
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
        (br_if $done (i32.ge_s (local.get $iters) (i32.const 96)))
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
