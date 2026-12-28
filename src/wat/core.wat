  ;; Core lifecycle, AP/turn budget, FOV + dynamic NPC timeline stepping,
  ;; combat command dispatch, and event emission.

  (func $set_dirty (param $mask i32)
    (i32.store
      (global.get $HDR_DIRTY_FLAGS)
      (i32.or (i32.load (global.get $HDR_DIRTY_FLAGS)) (local.get $mask))
    )
  )

  (func $push_event
    (param $type i32)
    (param $actor_id i32)
    (param $x0 i32)
    (param $y0 i32)
    (param $x1 i32)
    (param $y1 i32)
    (param $value i32)
    (param $flags i32)
    (local $count i32)
    (local $addr i32)

    (local.set $count (i32.load (global.get $HDR_EVENT_COUNT)))
    (if (i32.ge_u (local.get $count) (global.get $EVENT_MAX))
      (then (return))
    )

    (local.set $addr
      (i32.add
        (global.get $EVENT_BASE)
        (i32.mul (local.get $count) (global.get $EVENT_STRIDE))
      )
    )

    (i32.store (i32.add (local.get $addr) (global.get $EVT_OFF_TYPE))     (local.get $type))
    (i32.store (i32.add (local.get $addr) (global.get $EVT_OFF_ACTOR_ID)) (local.get $actor_id))
    (i32.store (i32.add (local.get $addr) (global.get $EVT_OFF_X0))       (local.get $x0))
    (i32.store (i32.add (local.get $addr) (global.get $EVT_OFF_Y0))       (local.get $y0))
    (i32.store (i32.add (local.get $addr) (global.get $EVT_OFF_X1))       (local.get $x1))
    (i32.store (i32.add (local.get $addr) (global.get $EVT_OFF_Y1))       (local.get $y1))
    (i32.store (i32.add (local.get $addr) (global.get $EVT_OFF_VALUE))    (local.get $value))
    (i32.store (i32.add (local.get $addr) (global.get $EVT_OFF_FLAGS))    (local.get $flags))

    (i32.store (global.get $HDR_EVENT_COUNT) (i32.add (local.get $count) (i32.const 1)))
  )

  ;; Recompute hover preview path, hovered visible entity, LOS, and hit chance.
  (func $recompute_hover_info
    (local $px i32)
    (local $py i32)
    (local $hx i32)
    (local $hy i32)
    (local $len i32)
    (local $last_addr i32)
    (local $occ i32)
    (local $vis i32)
    (local $los i32)
    (local $cid i32)

    (local.set $px (i32.load (global.get $HDR_PLAYER_X)))
    (local.set $py (i32.load (global.get $HDR_PLAYER_Y)))
    (local.set $hx (i32.load (global.get $HDR_HOVER_X)))
    (local.set $hy (i32.load (global.get $HDR_HOVER_Y)))

    (i32.store (global.get $HDR_HOVER_ENTITY) (i32.const -1))
    (i32.store (global.get $HDR_HOVER_CORPSE) (i32.const -1))
    (i32.store (global.get $HDR_HOVER_LOS) (i32.const 0))
    (i32.store (global.get $HDR_HOVER_HIT_CHANCE) (i32.const 0))
    (i32.store (global.get $HDR_HOVER_TERRAIN) (i32.const -1))
    (i32.store (global.get $HDR_HOVER_MOVE_COST) (i32.const 0))
    (i32.store (global.get $HDR_HOVER_WALL) (i32.const 0))
    (i32.store (global.get $HDR_HOVER_ELEV) (i32.const 1))
    (i32.store (global.get $HDR_NEAR_CAMPFIRE) (call $world_is_near_campfire (local.get $px) (local.get $py)))
    (i32.store (global.get $HDR_NEAR_WATER)    (call $world_is_near_water (local.get $px) (local.get $py)))

    (if (i32.eqz (call $world_in_bounds (local.get $hx) (local.get $hy)))
      (then
        (i32.store (global.get $HDR_PREVIEW_LEN) (i32.const 0))
        (i32.store (global.get $HDR_PREVIEW_COST) (i32.const 0))
        (i32.store (global.get $HDR_PREVIEW_REACHABLE) (i32.const 0))
        (return)
      )
    )

    ;; LOS & hit chance check for targeting preview
    (local.set $los (call $los_clear (local.get $px) (local.get $py) (local.get $hx) (local.get $hy)))
    (i32.store (global.get $HDR_HOVER_LOS) (local.get $los))
    (if (local.get $los)
      (then
        (i32.store
          (global.get $HDR_HOVER_HIT_CHANCE)
          (call $calc_player_hit_chance (local.get $px) (local.get $py) (local.get $hx) (local.get $hy))
        )
      )
    )

    ;; Expose terrain & entity at hovered tile ONLY if explored/visible
    (local.set $vis (call $world_tile_vis (local.get $hx) (local.get $hy)))
    (if (i32.gt_u (local.get $vis) (global.get $VIS_UNSEEN))
      (then
        (i32.store (global.get $HDR_HOVER_TERRAIN) (call $world_tile_terrain (local.get $hx) (local.get $hy)))
        (i32.store (global.get $HDR_HOVER_MOVE_COST) (call $world_move_cost (local.get $hx) (local.get $hy)))
        (i32.store (global.get $HDR_HOVER_WALL) (call $world_tile_wall (local.get $hx) (local.get $hy)))
        (i32.store (global.get $HDR_HOVER_ELEV) (call $world_tile_elev (local.get $hx) (local.get $hy)))
        ;; Detect visible/explored fallen corpse on hovered tile for environmental storytelling!
        (local.set $cid (i32.const 2))
        (block $fc_done
          (loop $fc_lp
            (br_if $fc_done (i32.ge_s (local.get $cid) (global.get $MAX_ENTITIES)))
            (if (i32.and (call $ent_is_corpse (local.get $cid))
                         (i32.and (i32.eq (call $ent_x (local.get $cid)) (local.get $hx))
                                  (i32.eq (call $ent_y (local.get $cid)) (local.get $hy))))
              (then
                (i32.store (global.get $HDR_HOVER_CORPSE) (local.get $cid))
                (br $fc_done)
              )
            )
            (local.set $cid (i32.add (local.get $cid) (i32.const 1)))
            (br $fc_lp)
          )
        )
      )
    )
    (if (i32.eq (local.get $vis) (global.get $VIS_VISIBLE))
      (then
        (local.set $occ (call $world_tile_occupant (local.get $hx) (local.get $hy)))
        (if (i32.and (i32.gt_s (local.get $occ) (i32.const 0)) (call $ent_is_alive (local.get $occ)))
          (then (i32.store (global.get $HDR_HOVER_ENTITY) (local.get $occ)))
        )
      )
    )

    ;; Compute A* preview path (returns -1 if blocked/occupied/unseen)
    (local.set $len
      (call $astar_find_path
        (local.get $px) (local.get $py)
        (local.get $hx) (local.get $hy)
        (global.get $PREVIEW_PATH_BASE)
      )
    )

    (if (i32.lt_s (local.get $len) (i32.const 0))
      (then
        (i32.store (global.get $HDR_PREVIEW_LEN) (i32.const 0))
        (i32.store (global.get $HDR_PREVIEW_COST) (i32.const 0))
        (i32.store (global.get $HDR_PREVIEW_REACHABLE) (i32.const 0))
      )
      (else
        (i32.store (global.get $HDR_PREVIEW_LEN) (local.get $len))
        (i32.store (global.get $HDR_PREVIEW_REACHABLE) (i32.const 1))
        (if (i32.gt_s (local.get $len) (i32.const 0))
          (then
            (local.set $last_addr
              (i32.add
                (global.get $PREVIEW_PATH_BASE)
                (i32.mul (i32.sub (local.get $len) (i32.const 1)) (global.get $PATH_STEP_STRIDE))
              )
            )
            (i32.store
              (global.get $HDR_PREVIEW_COST)
              (i32.load16_s (i32.add (local.get $last_addr) (global.get $PSTEP_OFF_CUM_COST)))
            )
          )
          (else
            (i32.store (global.get $HDR_PREVIEW_COST) (i32.const 0))
          )
        )
      )
    )
  )

  ;; Advance world_tick by `delta`, run survival vitals, pump dynamic NPC timeline, and refresh FOV.
  (func $advance_world_time (param $delta i32)
    (local $new_tick i32)
    (if (i32.gt_s (local.get $delta) (i32.const 0))
      (then
        (local.set $new_tick (i32.add (i32.load (global.get $HDR_WORLD_TICK)) (local.get $delta)))
        (i32.store (global.get $HDR_WORLD_TICK) (local.get $new_tick))
        (call $vitals_tick (local.get $delta))
        (call $turn_advance_npcs (local.get $new_tick))
      )
    )
    (drop (call $fov_recompute (i32.const 1)))
  )

  ;; Seamlessly stream into a neighboring open-world procedural sector (sx, sy),
  ;; preserving ALL player vitals, equipment, inventory, backpack, skills & perks!
  (func $stream_to_sector (param $new_sx i32) (param $new_sy i32) (param $entry_x i32) (param $entry_y i32)
    (local $pid i32)
    (local $taddr i32)

    (i32.store (global.get $HDR_SECTOR_X) (local.get $new_sx))
    (i32.store (global.get $HDR_SECTOR_Y) (local.get $new_sy))
    (i32.store (global.get $HDR_ACTIVE_PATH_LEN) (i32.const 0))
    (i32.store (global.get $HDR_ACTIVE_PATH_IDX) (i32.const 0))

    (call $ecs_clear_npcs_for_sector)
    (call $items_clear_world_items_for_sector)
    (call $world_generate_sector (local.get $new_sx) (local.get $new_sy))

    ;; Ensure player entry tile is clear & passable, then place player there
    (if (i32.eqz (call $world_is_passable (local.get $entry_x) (local.get $entry_y)))
      (then
        (call $world_set_tile (local.get $entry_x) (local.get $entry_y) (global.get $TERRAIN_GRASS) (global.get $WALL_NONE) (i32.const 0) (global.get $COST_GRASS))
      )
    )
    (local.set $pid (i32.load (global.get $HDR_PLAYER_ID)))
    (i32.store16 (i32.add (global.get $ENT_X_BASE) (i32.shl (local.get $pid) (i32.const 1))) (local.get $entry_x))
    (i32.store16 (i32.add (global.get $ENT_Y_BASE) (i32.shl (local.get $pid) (i32.const 1))) (local.get $entry_y))
    (i32.store (global.get $HDR_PLAYER_X) (local.get $entry_x))
    (i32.store (global.get $HDR_PLAYER_Y) (local.get $entry_y))
    (local.set $taddr (call $world_tile_addr (local.get $entry_x) (local.get $entry_y)))
    (i32.store16 (i32.add (local.get $taddr) (global.get $TILE_OFF_OCCUPANT)) (local.get $pid))

    (call $ecs_spawn_sector_enemies (local.get $new_sx) (local.get $new_sy))
    (call $items_spawn_sector_loot (local.get $new_sx) (local.get $new_sy))
    (drop (call $fov_recompute (i32.const 0)))

    (call $push_event
      (global.get $EVT_SECTOR_CHANGED) (local.get $pid)
      (local.get $new_sx) (local.get $new_sy)
      (local.get $entry_x) (local.get $entry_y)
      (i32.const 0) (i32.const 0)
    )
    (call $set_dirty (global.get $DIRTY_ALL))
  )

  ;; End current turn: flush unused AP to world_tick (advancing dynamic NPCs!),
  ;; increment HDR_TURN_NUMBER, refill AP, and emit EVT_TURN_ENDED.
  (func $end_turn_internal (param $keep_active_path i32)
    (local $rem_ap i32)
    (local.set $rem_ap (i32.load (global.get $HDR_PLAYER_AP)))

    (if (i32.eqz (local.get $keep_active_path))
      (then
        (i32.store (global.get $HDR_ACTIVE_PATH_LEN) (i32.const 0))
        (i32.store (global.get $HDR_ACTIVE_PATH_IDX) (i32.const 0))
      )
    )

    (if (i32.gt_s (local.get $rem_ap) (i32.const 0))
      (then (call $advance_world_time (local.get $rem_ap)))
    )

    (if (i32.eq (i32.load (global.get $HDR_TURN_STATE)) (global.get $TURN_GAME_OVER))
      (then (return))
    )

    (i32.store (global.get $HDR_TURN_NUMBER) (i32.add (i32.load (global.get $HDR_TURN_NUMBER)) (i32.const 1)))
    (i32.store (global.get $HDR_PLAYER_AP)   (i32.load (global.get $HDR_PLAYER_MAX_AP)))

    (call $push_event
      (global.get $EVT_TURN_ENDED)
      (i32.load (global.get $HDR_PLAYER_ID))
      (i32.load (global.get $HDR_PLAYER_X)) (i32.load (global.get $HDR_PLAYER_Y))
      (i32.load (global.get $HDR_TURN_NUMBER)) (i32.load (global.get $HDR_PLAYER_AP))
      (local.get $rem_ap) (i32.const 0)
    )
    (call $set_dirty
      (i32.or
        (global.get $DIRTY_RENDER)
        (i32.or (global.get $DIRTY_HEADER)
          (i32.or (global.get $DIRTY_LOG) (global.get $DIRTY_PATH)))
      )
    )
  )

  ;; Ensure player has at least `cost` AP; auto-ends turn if needed.
  ;; Returns 1 if affordable (and player still alive), else 0.
  (func $ensure_player_ap (param $cost i32) (param $keep_path i32) (result i32)
    (if (i32.lt_s (i32.load (global.get $HDR_PLAYER_AP)) (local.get $cost))
      (then (call $end_turn_internal (local.get $keep_path)))
    )
    (if (i32.eq (i32.load (global.get $HDR_TURN_STATE)) (global.get $TURN_GAME_OVER))
      (then (return (i32.const 0)))
    )
    (i32.ge_s (i32.load (global.get $HDR_PLAYER_AP)) (local.get $cost))
  )

  ;; Deduct `cost` AP, advance dynamic world time (NPCs act & FOV refreshes), and auto-end turn if AP hits 0.
  (func $spend_player_ap (param $cost i32) (param $keep_path i32)
    (local $ap i32)
    (local.set $ap (i32.sub (i32.load (global.get $HDR_PLAYER_AP)) (local.get $cost)))
    (if (i32.lt_s (local.get $ap) (i32.const 0))
      (then (local.set $ap (i32.const 0)))
    )
    (i32.store (global.get $HDR_PLAYER_AP) (local.get $ap))
    (call $advance_world_time (local.get $cost))

    (if (i32.and
          (i32.le_s (i32.load (global.get $HDR_PLAYER_AP)) (i32.const 0))
          (i32.ne (i32.load (global.get $HDR_TURN_STATE)) (global.get $TURN_GAME_OVER)))
      (then (call $end_turn_internal (local.get $keep_path)))
    )
  )

  ;; Attempt ONE tile step along ACTIVE_PATH with auto-turn rollover and danger interrupt handling.
  (func $advance_one_path_step (result i32)
    (local $idx i32)
    (local $len i32)
    (local $addr i32)
    (local $nx i32)
    (local $ny i32)
    (local $cost i32)
    (local $px i32)
    (local $py i32)

    (if (i32.eq (i32.load (global.get $HDR_TURN_STATE)) (global.get $TURN_GAME_OVER))
      (then (return (i32.const 0)))
    )

    (local.set $idx (i32.load (global.get $HDR_ACTIVE_PATH_IDX)))
    (local.set $len (i32.load (global.get $HDR_ACTIVE_PATH_LEN)))
    (if (i32.ge_s (local.get $idx) (local.get $len))
      (then
        (i32.store (global.get $HDR_ACTIVE_PATH_LEN) (i32.const 0))
        (i32.store (global.get $HDR_ACTIVE_PATH_IDX) (i32.const 0))
        (return (i32.const 0))
      )
    )

    (local.set $addr
      (i32.add (global.get $ACTIVE_PATH_BASE) (i32.mul (local.get $idx) (global.get $PATH_STEP_STRIDE)))
    )
    (local.set $nx   (i32.load16_s (i32.add (local.get $addr) (global.get $PSTEP_OFF_X))))
    (local.set $ny   (i32.load16_s (i32.add (local.get $addr) (global.get $PSTEP_OFF_Y))))
    (local.set $cost (i32.load16_s (i32.add (local.get $addr) (global.get $PSTEP_OFF_STEP_COST))))

    ;; Ensure enough AP (may auto-end turn & let NPCs act, which could interrupt ACTIVE_PATH!)
    (if (i32.eqz (call $ensure_player_ap (local.get $cost) (i32.const 1)))
      (then (return (i32.const 0)))
    )
    ;; Re-check if danger/attack during turn rollover cancelled ACTIVE_PATH
    (if (i32.ge_s (i32.load (global.get $HDR_ACTIVE_PATH_IDX)) (i32.load (global.get $HDR_ACTIVE_PATH_LEN)))
      (then (return (i32.const 0)))
    )

    (local.set $px (i32.load (global.get $HDR_PLAYER_X)))
    (local.set $py (i32.load (global.get $HDR_PLAYER_Y)))

    ;; Re-validate passability & occupancy right before stepping
    (if (i32.eqz (call $world_is_tile_free (local.get $nx) (local.get $ny)))
      (then
        (i32.store (global.get $HDR_ACTIVE_PATH_LEN) (i32.const 0))
        (i32.store (global.get $HDR_ACTIVE_PATH_IDX) (i32.const 0))
        (call $push_event
          (global.get $EVT_PATH_BLOCKED)
          (i32.load (global.get $HDR_PLAYER_ID))
          (local.get $px) (local.get $py)
          (local.get $nx) (local.get $ny)
          (i32.const 0) (i32.const 0)
        )
        (call $set_dirty (i32.or (global.get $DIRTY_HEADER) (global.get $DIRTY_LOG)))
        (return (i32.const 0))
      )
    )

    ;; Commit player move
    (call $ecs_move_entity (i32.load (global.get $HDR_PLAYER_ID)) (local.get $nx) (local.get $ny))
    (i32.store (global.get $HDR_ACTIVE_PATH_IDX) (i32.add (local.get $idx) (i32.const 1)))
    (if (i32.ge_s (i32.add (local.get $idx) (i32.const 1)) (local.get $len))
      (then
        (i32.store (global.get $HDR_ACTIVE_PATH_LEN) (i32.const 0))
        (i32.store (global.get $HDR_ACTIVE_PATH_IDX) (i32.const 0))
      )
    )

    ;; Usage-based Athletics XP & exertion (zero hidden thirst penalty on normal walking; tiny exertion only in heavy Mud!)
    (if (i32.eq (call $world_tile_terrain (local.get $nx) (local.get $ny)) (global.get $TERRAIN_MUD))
      (then
        (call $skill_add_xp (global.get $SKILL_ATHLETICS) (i32.const 14))
        (call $vitals_exert_thirst (select (i32.const 0) (i32.const 1) (call $has_perk (global.get $PERK_MUD_RUNNER))))
      )
      (else
        (call $skill_add_xp (global.get $SKILL_ATHLETICS) (i32.const 6))
      )
    )

    ;; Open-world border crossing -> seamlessly stream neighboring sector!
    (if (i32.eqz (local.get $nx))
      (then
        (call $spend_player_ap (local.get $cost) (i32.const 0))
        (call $stream_to_sector (i32.sub (i32.load (global.get $HDR_SECTOR_X)) (i32.const 1)) (i32.load (global.get $HDR_SECTOR_Y)) (i32.const 62) (local.get $ny))
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $nx) (i32.sub (global.get $WORLD_W) (i32.const 1)))
      (then
        (call $spend_player_ap (local.get $cost) (i32.const 0))
        (call $stream_to_sector (i32.add (i32.load (global.get $HDR_SECTOR_X)) (i32.const 1)) (i32.load (global.get $HDR_SECTOR_Y)) (i32.const 1) (local.get $ny))
        (return (i32.const 1))
      )
    )
    (if (i32.eqz (local.get $ny))
      (then
        (call $spend_player_ap (local.get $cost) (i32.const 0))
        (call $stream_to_sector (i32.load (global.get $HDR_SECTOR_X)) (i32.sub (i32.load (global.get $HDR_SECTOR_Y)) (i32.const 1)) (local.get $nx) (i32.const 62))
        (return (i32.const 1))
      )
    )
    (if (i32.eq (local.get $ny) (i32.sub (global.get $WORLD_H) (i32.const 1)))
      (then
        (call $spend_player_ap (local.get $cost) (i32.const 0))
        (call $stream_to_sector (i32.load (global.get $HDR_SECTOR_X)) (i32.add (i32.load (global.get $HDR_SECTOR_Y)) (i32.const 1)) (local.get $nx) (i32.const 1))
        (return (i32.const 1))
      )
    )

    (call $push_event
      (global.get $EVT_ENTITY_MOVED)
      (i32.load (global.get $HDR_PLAYER_ID))
      (local.get $px) (local.get $py)
      (local.get $nx) (local.get $ny)
      (local.get $cost)
      (i32.sub (i32.load (global.get $HDR_PLAYER_AP)) (local.get $cost))
    )

    ;; Advance dynamic timeline (NPCs act, vitals tick, FOV updates & may interrupt remaining path)
    (call $spend_player_ap (local.get $cost) (i32.const 1))
    (i32.const 1)
  )

  ;; Execute player melee attack on adjacent hostile at (tx, ty) using equipped weapon AP.
  (func $cmd_player_melee (param $tx i32) (param $ty i32) (result i32)
    (local $px i32)
    (local $py i32)
    (local $target_id i32)
    (local $ap_cost i32)

    (local.set $ap_cost (call $player_melee_ap))
    (if (i32.eqz (call $ensure_player_ap (local.get $ap_cost) (i32.const 0)))
      (then (return (i32.const 0)))
    )

    (local.set $px (i32.load (global.get $HDR_PLAYER_X)))
    (local.set $py (i32.load (global.get $HDR_PLAYER_Y)))
    (if (i32.gt_s (call $chebyshev_dist (local.get $px) (local.get $py) (local.get $tx) (local.get $ty)) (i32.const 1))
      (then (return (i32.const 0)))
    )

    (local.set $target_id (call $world_tile_occupant (local.get $tx) (local.get $ty)))
    (if (i32.or (i32.le_s (local.get $target_id) (i32.const 1)) (i32.eqz (call $ent_is_alive (local.get $target_id))))
      (then (return (i32.const 0)))
    )

    (call $resolve_melee (i32.load (global.get $HDR_PLAYER_ID)) (local.get $target_id)
      (call $calc_player_hit_chance (local.get $px) (local.get $py) (local.get $tx) (local.get $ty))
    )
    (call $spend_player_ap (local.get $ap_cost) (i32.const 0))
    (i32.const 1)
  )

  ;; Execute player ranged shot toward (tx, ty) using equipped ranged weapon range & AP.
  (func $cmd_player_shoot (param $tx i32) (param $ty i32) (result i32)
    (local $px i32)
    (local $py i32)
    (local $dist i32)
    (local $hit i32)
    (local $ap_cost i32)

    (local.set $ap_cost (call $player_ranged_ap))
    (if (i32.eqz (call $ensure_player_ap (local.get $ap_cost) (i32.const 0)))
      (then (return (i32.const 0)))
    )

    (local.set $px (i32.load (global.get $HDR_PLAYER_X)))
    (local.set $py (i32.load (global.get $HDR_PLAYER_Y)))
    (local.set $dist (call $chebyshev_dist (local.get $px) (local.get $py) (local.get $tx) (local.get $ty)))
    (if (i32.or (i32.eqz (local.get $dist)) (i32.gt_s (local.get $dist) (call $player_ranged_range)))
      (then (return (i32.const 0)))
    )
    (if (i32.eqz (call $los_clear (local.get $px) (local.get $py) (local.get $tx) (local.get $ty)))
      (then (return (i32.const 0)))
    )

    (local.set $hit (call $calc_player_hit_chance (local.get $px) (local.get $py) (local.get $tx) (local.get $ty)))
    (call $resolve_ranged_shot (i32.load (global.get $HDR_PLAYER_ID)) (local.get $tx) (local.get $ty) (local.get $hit))
    (call $spend_player_ap (local.get $ap_cost) (i32.const 0))
    (i32.const 1)
  )

  ;; Initialize simulation state, 64x64 chunked world, player, hostiles, loot, and initial FOV.
  ;; Preserves HDR_ITEM_DEF_COUNT & HDR_RECIPE_DEF_COUNT packed into STATIC_DATA_BASE at boot.
  (func $init (export "init") (param $seed i32)
    (local $saved_idefs i32)
    (local $saved_rdefs i32)
    (local.set $saved_idefs (i32.load (global.get $HDR_ITEM_DEF_COUNT)))
    (local.set $saved_rdefs (i32.load (global.get $HDR_RECIPE_DEF_COUNT)))

    (memory.fill (global.get $HEADER_BASE)       (i32.const 0) (global.get $HEADER_SIZE))
    (memory.fill (global.get $CMD_BASE)          (i32.const 0) (global.get $CMD_SIZE))
    (memory.fill (global.get $EVENT_BASE)        (i32.const 0) (global.get $EVENT_SIZE))
    (memory.fill (global.get $PREVIEW_PATH_BASE) (i32.const 0) (global.get $PREVIEW_PATH_SIZE))
    (memory.fill (global.get $ACTIVE_PATH_BASE)  (i32.const 0) (global.get $ACTIVE_PATH_SIZE))
    (call $ecs_reset)
    (call $items_reset)

    (i32.store (global.get $HDR_ITEM_DEF_COUNT)   (local.get $saved_idefs))
    (i32.store (global.get $HDR_RECIPE_DEF_COUNT) (local.get $saved_rdefs))

    (i32.store (global.get $HDR_MAGIC)          (global.get $ABI_MAGIC))
    (i32.store (global.get $HDR_VERSION)        (global.get $ABI_VERSION))
    (i32.store (global.get $HDR_WORLD_TICK)     (i32.const 0))
    (i32.store (global.get $HDR_WORLD_SEED)
      (select (i32.const 1337) (local.get $seed) (i32.eqz (local.get $seed)))
    )
    (i32.store (global.get $HDR_SECTOR_X)       (i32.const 0))
    (i32.store (global.get $HDR_SECTOR_Y)       (i32.const 0))
    (i32.store (global.get $HDR_PLAYER_ID)      (i32.const 1))
    (i32.store (global.get $HDR_TURN_STATE)     (global.get $TURN_WAITING_FOR_PLAYER))
    (i32.store (global.get $HDR_TURN_NUMBER)    (i32.const 1))
    (i32.store (global.get $HDR_PLAYER_MAX_AP)  (global.get $DEFAULT_MAX_AP))
    (i32.store (global.get $HDR_PLAYER_AP)      (global.get $DEFAULT_MAX_AP))
    (i32.store (global.get $HDR_PLAYER_SPEED)   (global.get $DEFAULT_SPEED))
    (i32.store (global.get $HDR_PLAYER_HP)      (global.get $PLAYER_DEFAULT_HP))
    (i32.store (global.get $HDR_PLAYER_MAX_HP)  (global.get $PLAYER_DEFAULT_HP))
    (i32.store (global.get $HDR_PLAYER_HUNGER)  (global.get $VITAL_MAX))
    (i32.store (global.get $HDR_PLAYER_THIRST)  (global.get $VITAL_MAX))
    (i32.store (global.get $HDR_PLAYER_BLEED)   (i32.const 0))
    (i32.store (global.get $HDR_BLEED_ACCUM)    (i32.const 0))
    (i32.store (global.get $HDR_SURV_ACCUM)     (i32.const 0))
    (i32.store (global.get $HDR_TIME_REM)       (i32.const 0))
    (i32.store (global.get $HDR_PLAYER_X)       (i32.const 32))
    (i32.store (global.get $HDR_PLAYER_Y)       (i32.const 32))
    (i32.store (global.get $HDR_HOVER_X)        (i32.const -1))
    (i32.store (global.get $HDR_HOVER_Y)        (i32.const -1))
    (i32.store (global.get $HDR_HOVER_ENTITY)   (i32.const -1))

    (call $skills_init)
    (call $world_generate_sector (i32.const 0) (i32.const 0))

    ;; Spawn player into slot 1 at (32, 32)
    (drop
      (call $ecs_spawn
        (i32.const 1) (i32.const 32) (i32.const 32)
        (global.get $KIND_PLAYER) (global.get $FACTION_PLAYER) (global.get $EFLAG_PLAYER)
        (global.get $PLAYER_DEFAULT_HP) (global.get $DEFAULT_SPEED) (i32.const 18)
      )
    )
    (call $ecs_spawn_sector_enemies (i32.const 0) (i32.const 0))
    (call $items_spawn_initial_world_loot)
    (call $daynight_sync)
    (call $skills_recalc_derived)

    (drop (call $fov_recompute (i32.const 0)))
    (call $pack_world_scene)
    (call $set_dirty (global.get $DIRTY_ALL))
  )

  ;; Called by JS immediately after loading a binary Save snapshot into WASM memory.
  (func $post_load_refresh (export "post_load_refresh")
    (call $daynight_sync)
    (call $skills_recalc_derived)
    (call $items_recalc_stats)
    (call $recompute_hover_info)
    (call $pack_world_scene)
    (call $set_dirty (global.get $DIRTY_ALL))
  )

  ;; Update hovered tile and recompute live A* preview path + target inspection (read-only).
  (func $set_hover (export "set_hover") (param $tx i32) (param $ty i32)
    (if
      (i32.or
        (i32.ne (local.get $tx) (i32.load (global.get $HDR_HOVER_X)))
        (i32.ne (local.get $ty) (i32.load (global.get $HDR_HOVER_Y)))
      )
      (then
        (i32.store (global.get $HDR_HOVER_X) (local.get $tx))
        (i32.store (global.get $HDR_HOVER_Y) (local.get $ty))
        (call $recompute_hover_info)
        (call $pack_world_scene)
        (call $set_dirty
          (i32.or
            (global.get $DIRTY_RENDER)
            (i32.or (global.get $DIRTY_HEADER) (global.get $DIRTY_PATH))
          )
        )
      )
    )
  )

  ;; Consume queued commands from JS, execute simulation step, emit events & repack render buffer.
  (func $step (export "step") (result i32)
    (local $i i32)
    (local $cmd_count i32)
    (local $addr i32)
    (local $type i32)
    (local $arg0 i32)
    (local $arg1 i32)
    (local $px i32)
    (local $py i32)
    (local $plen i32)
    (local $rem_ap i32)
    (local $occ i32)
    (local $dist i32)
    (local $need_repack i32)

    (i32.store (global.get $HDR_EVENT_COUNT) (i32.const 0))

    (local.set $cmd_count (i32.load (global.get $HDR_CMD_COUNT)))
    (if (i32.gt_u (local.get $cmd_count) (global.get $CMD_MAX))
      (then (local.set $cmd_count (global.get $CMD_MAX)))
    )

    (local.set $i (i32.const 0))
    (block $break_cmd
      (loop $loop_cmd
        (br_if $break_cmd (i32.ge_u (local.get $i) (local.get $cmd_count)))

        (local.set $addr
          (i32.add (global.get $CMD_BASE) (i32.mul (local.get $i) (global.get $CMD_STRIDE)))
        )
        (local.set $type (i32.load (i32.add (local.get $addr) (global.get $CMD_OFF_TYPE))))
        (local.set $arg0 (i32.load (i32.add (local.get $addr) (global.get $CMD_OFF_ARG0))))
        (local.set $arg1 (i32.load (i32.add (local.get $addr) (global.get $CMD_OFF_ARG1))))

        ;; CMD_PING
        (if (i32.eq (local.get $type) (global.get $CMD_PING))
          (then
            (call $log_i32 (i32.const 1) (local.get $arg0))
            (call $push_event
              (global.get $EVT_PONG) (i32.const 0)
              (i32.const 0) (i32.const 0) (i32.const 0) (i32.const 0)
              (local.get $arg0) (i32.const 0)
            )
            (call $set_dirty (i32.or (global.get $DIRTY_HEADER) (global.get $DIRTY_LOG)))
          )
        )

        ;; Ignore gameplay actions if dead
        (if (i32.ne (i32.load (global.get $HDR_TURN_STATE)) (global.get $TURN_GAME_OVER))
          (then
            ;; CMD_CLICK_TILE: smart context action (melee adjacent enemy, shoot visible enemy in range, else walk!)
            (if (i32.eq (local.get $type) (global.get $CMD_CLICK_TILE))
              (then
                (local.set $px (i32.load (global.get $HDR_PLAYER_X)))
                (local.set $py (i32.load (global.get $HDR_PLAYER_Y)))
                (local.set $occ (call $world_tile_occupant (local.get $arg0) (local.get $arg1)))

                (if (i32.and
                      (i32.gt_s (local.get $occ) (i32.const 1))
                      (i32.eq (call $world_tile_vis (local.get $arg0) (local.get $arg1)) (global.get $VIS_VISIBLE)))
                  (then
                    (local.set $dist (call $chebyshev_dist (local.get $px) (local.get $py) (local.get $arg0) (local.get $arg1)))
                    (if (i32.le_s (local.get $dist) (i32.const 1))
                      (then
                        (if (call $cmd_player_melee (local.get $arg0) (local.get $arg1))
                          (then (local.set $need_repack (i32.const 1)))
                        )
                      )
                      (else
                        (if (call $cmd_player_shoot (local.get $arg0) (local.get $arg1))
                          (then (local.set $need_repack (i32.const 1)))
                        )
                      )
                    )
                  )
                  (else
                    (if (i32.and
                          (i32.eq (call $world_tile_wall (local.get $arg0) (local.get $arg1)) (global.get $WALL_TREE))
                          (i32.le_s (call $chebyshev_dist (local.get $px) (local.get $py) (local.get $arg0) (local.get $arg1)) (i32.const 1)))
                      (then
                        ;; Adjacent Pine Tree clicked -> chop for Wooden Branches!
                        (if (call $cmd_chop_tree (local.get $arg0) (local.get $arg1))
                          (then (local.set $need_repack (i32.const 1)))
                        )
                      )
                      (else
                        (if (i32.and
                              (i32.eq (call $world_tile_terrain (local.get $arg0) (local.get $arg1)) (global.get $TERRAIN_WATER))
                              (i32.le_s (call $chebyshev_dist (local.get $px) (local.get $py) (local.get $arg0) (local.get $arg1)) (i32.const 1)))
                          (then
                            ;; Adjacent Pond Water clicked -> fill empty Water Vessel with Dirty Pond Water!
                            (if (call $cmd_collect_water (local.get $arg0) (local.get $arg1))
                              (then (local.set $need_repack (i32.const 1)))
                            )
                          )
                          (else
                            ;; Standard A* click-to-move
                            (local.set $plen
                              (call $astar_find_path
                                (local.get $px) (local.get $py)
                                (local.get $arg0) (local.get $arg1)
                                (global.get $ACTIVE_PATH_BASE)
                              )
                            )
                            (if (i32.gt_s (local.get $plen) (i32.const 0))
                              (then
                                (i32.store (global.get $HDR_ACTIVE_PATH_LEN) (local.get $plen))
                                (i32.store (global.get $HDR_ACTIVE_PATH_IDX) (i32.const 0))
                                (if (call $advance_one_path_step)
                                  (then (local.set $need_repack (i32.const 1)))
                                )
                              )
                              (else
                                (if (i32.lt_s (local.get $plen) (i32.const 0))
                                  (then
                                    (call $push_event
                                      (global.get $EVT_PATH_BLOCKED)
                                      (i32.load (global.get $HDR_PLAYER_ID))
                                      (local.get $px) (local.get $py)
                                      (local.get $arg0) (local.get $arg1)
                                      (i32.const 0) (i32.const 0)
                                    )
                                    (call $set_dirty (i32.or (global.get $DIRTY_HEADER) (global.get $DIRTY_LOG)))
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
              )
            )

            ;; CMD_SHOOT_TILE: explicit ranged attack at any tile in range & LOS
            (if (i32.eq (local.get $type) (global.get $CMD_SHOOT_TILE))
              (then
                (if (call $cmd_player_shoot (local.get $arg0) (local.get $arg1))
                  (then (local.set $need_repack (i32.const 1)))
                )
              )
            )

            ;; CMD_MELEE_TILE: explicit melee attack
            (if (i32.eq (local.get $type) (global.get $CMD_MELEE_TILE))
              (then
                (if (call $cmd_player_melee (local.get $arg0) (local.get $arg1))
                  (then (local.set $need_repack (i32.const 1)))
                )
              )
            )

            ;; CMD_STEP_PATH: continue walking along committed ACTIVE_PATH
            (if (i32.eq (local.get $type) (global.get $CMD_STEP_PATH))
              (then
                (if (call $advance_one_path_step)
                  (then (local.set $need_repack (i32.const 1)))
                )
              )
            )

            ;; CMD_CANCEL_PATH
            (if (i32.eq (local.get $type) (global.get $CMD_CANCEL_PATH))
              (then
                (i32.store (global.get $HDR_ACTIVE_PATH_LEN) (i32.const 0))
                (i32.store (global.get $HDR_ACTIVE_PATH_IDX) (i32.const 0))
                (call $set_dirty (global.get $DIRTY_HEADER))
              )
            )

            ;; CMD_WAIT: spend up to 100 AP waiting (advances dynamic NPCs!)
            (if (i32.eq (local.get $type) (global.get $CMD_WAIT))
              (then
                (local.set $px (i32.load (global.get $HDR_PLAYER_X)))
                (local.set $py (i32.load (global.get $HDR_PLAYER_Y)))
                (local.set $rem_ap (i32.load (global.get $HDR_PLAYER_AP)))
                (if (i32.gt_s (local.get $rem_ap) (i32.const 100))
                  (then
                    (call $push_event
                      (global.get $EVT_WAITED) (i32.load (global.get $HDR_PLAYER_ID))
                      (local.get $px) (local.get $py) (local.get $px) (local.get $py)
                      (i32.const 100) (i32.sub (local.get $rem_ap) (i32.const 100))
                    )
                    (call $spend_player_ap (i32.const 100) (i32.const 0))
                  )
                  (else
                    (call $push_event
                      (global.get $EVT_WAITED) (i32.load (global.get $HDR_PLAYER_ID))
                      (local.get $px) (local.get $py) (local.get $px) (local.get $py)
                      (local.get $rem_ap) (i32.const 0)
                    )
                    (call $end_turn_internal (i32.const 0))
                  )
                )
                (local.set $need_repack (i32.const 1))
              )
            )

            ;; CMD_END_TURN
            (if (i32.eq (local.get $type) (global.get $CMD_END_TURN))
              (then
                (call $end_turn_internal (i32.const 0))
                (local.set $need_repack (i32.const 1))
              )
            )

            ;; Phase 3: Item, Equipment, Container & Tag-Based Crafting commands
            (if (i32.eq (local.get $type) (global.get $CMD_PICKUP_ITEM))
              (then
                (if (call $cmd_pickup_item (local.get $arg0))
                  (then (local.set $need_repack (i32.const 1)))
                )
              )
            )
            (if (i32.eq (local.get $type) (global.get $CMD_DROP_ITEM))
              (then
                (if (call $cmd_drop_item (local.get $arg0))
                  (then (local.set $need_repack (i32.const 1)))
                )
              )
            )
            (if (i32.eq (local.get $type) (global.get $CMD_EQUIP_ITEM))
              (then
                (if (call $cmd_equip_item (local.get $arg0))
                  (then (local.set $need_repack (i32.const 1)))
                )
              )
            )
            (if (i32.eq (local.get $type) (global.get $CMD_USE_ITEM))
              (then
                (if (call $cmd_use_item (local.get $arg0))
                  (then (local.set $need_repack (i32.const 1)))
                )
              )
            )
            (if (i32.eq (local.get $type) (global.get $CMD_STASH_ITEM))
              (then
                (if (call $cmd_stash_item (local.get $arg0))
                  (then (local.set $need_repack (i32.const 1)))
                )
              )
            )
            (if (i32.eq (local.get $type) (global.get $CMD_CRAFT_RECIPE))
              (then
                (if (call $cmd_craft_recipe (local.get $arg0))
                  (then (local.set $need_repack (i32.const 1)))
                )
              )
            )
            (if (i32.eq (local.get $type) (global.get $CMD_PICKUP_ALL))
              (then
                (if (call $cmd_pickup_all)
                  (then (local.set $need_repack (i32.const 1)))
                )
              )
            )
            (if (i32.eq (local.get $type) (global.get $CMD_UNLOCK_PERK))
              (then
                (if (call $cmd_unlock_perk (local.get $arg0))
                  (then (local.set $need_repack (i32.const 1)))
                )
              )
            )
            (if (i32.eq (local.get $type) (global.get $CMD_COLLECT_WATER))
              (then
                (if (call $cmd_collect_water (local.get $arg0) (local.get $arg1))
                  (then (local.set $need_repack (i32.const 1)))
                )
              )
            )
            (if (i32.eq (local.get $type) (global.get $CMD_REPAIR_ITEM))
              (then
                (if (call $cmd_repair_item (local.get $arg0))
                  (then (local.set $need_repack (i32.const 1)))
                )
              )
            )
          )
        )

        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $loop_cmd)
      )
    )

    (i32.store (global.get $HDR_CMD_COUNT) (i32.const 0))
    (i32.store (global.get $HDR_STEP_COUNT) (i32.add (i32.load (global.get $HDR_STEP_COUNT)) (i32.const 1)))

    (if (local.get $need_repack)
      (then
        (call $recompute_hover_info)
        (call $pack_world_scene)
        (call $set_dirty
          (i32.or (global.get $DIRTY_RENDER)
            (i32.or (global.get $DIRTY_HEADER)
              (i32.or (global.get $DIRTY_VITALS)
                (i32.or (global.get $DIRTY_PATH) (global.get $DIRTY_INVENTORY)))))
        )
      )
    )

    (i32.load (global.get $HDR_TURN_STATE))
  )

  ;; Convenience scalar getters
  (func $get_world_tick (export "get_world_tick") (result i32)
    (i32.load (global.get $HDR_WORLD_TICK))
  )

  (func $get_render_count (export "get_render_count") (result i32)
    (i32.load (global.get $HDR_RENDER_COUNT))
  )

  (func $get_preview_len (export "get_preview_len") (result i32)
    (i32.load (global.get $HDR_PREVIEW_LEN))
  )

  (func $get_preview_cost (export "get_preview_cost") (result i32)
    (i32.load (global.get $HDR_PREVIEW_COST))
  )
