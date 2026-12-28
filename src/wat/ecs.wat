  ;; Struct-of-Arrays (SoA) Entity Component System inside ECS_POOLS_BASE.
  ;; Slot 0 is unused (null sentinel); Slot 1 is the Player; Slots 2..MAX_ENTITIES-1 are NPCs.

  (func $ecs_reset
    (memory.fill (global.get $ECS_POOLS_BASE) (i32.const 0) (global.get $ECS_POOLS_SIZE))
    (i32.store (global.get $HDR_ENTITY_COUNT) (i32.const 0))
  )

  ;; Field getters/setters
  (func $ent_flags (param $id i32) (result i32)
    (i32.load16_u (i32.add (global.get $ENT_FLAGS_BASE) (i32.shl (local.get $id) (i32.const 1))))
  )
  (func $ent_set_flags (param $id i32) (param $v i32)
    (i32.store16 (i32.add (global.get $ENT_FLAGS_BASE) (i32.shl (local.get $id) (i32.const 1))) (local.get $v))
  )
  (func $ent_is_alive (export "ent_is_alive") (param $id i32) (result i32)
    (if (i32.or (i32.le_s (local.get $id) (i32.const 0)) (i32.ge_s (local.get $id) (global.get $MAX_ENTITIES)))
      (then (return (i32.const 0)))
    )
    (i32.ne (i32.and (call $ent_flags (local.get $id)) (global.get $EFLAG_ALIVE)) (i32.const 0))
  )

  (func $ent_is_corpse (export "ent_is_corpse") (param $id i32) (result i32)
    (if (i32.or (i32.le_s (local.get $id) (i32.const 0)) (i32.ge_s (local.get $id) (global.get $MAX_ENTITIES)))
      (then (return (i32.const 0)))
    )
    (i32.ne (i32.and (call $ent_flags (local.get $id)) (global.get $EFLAG_CORPSE)) (i32.const 0))
  )

  (func $ent_x (export "ent_x") (param $id i32) (result i32)
    (i32.load16_s (i32.add (global.get $ENT_X_BASE) (i32.shl (local.get $id) (i32.const 1))))
  )
  (func $ent_y (export "ent_y") (param $id i32) (result i32)
    (i32.load16_s (i32.add (global.get $ENT_Y_BASE) (i32.shl (local.get $id) (i32.const 1))))
  )
  (func $ent_hp (export "ent_hp") (param $id i32) (result i32)
    (i32.load16_s (i32.add (global.get $ENT_HP_BASE) (i32.shl (local.get $id) (i32.const 1))))
  )
  (func $ent_max_hp (export "ent_max_hp") (param $id i32) (result i32)
    (i32.load16_s (i32.add (global.get $ENT_MAX_HP_BASE) (i32.shl (local.get $id) (i32.const 1))))
  )
  (func $ent_speed (param $id i32) (result i32)
    (i32.load16_s (i32.add (global.get $ENT_SPEED_BASE) (i32.shl (local.get $id) (i32.const 1))))
  )
  (func $ent_atk_dmg (param $id i32) (result i32)
    (i32.load16_s (i32.add (global.get $ENT_ATK_DMG_BASE) (i32.shl (local.get $id) (i32.const 1))))
  )
  (func $ent_next_tick (param $id i32) (result i32)
    (i32.load (i32.add (global.get $ENT_NEXT_TICK_BASE) (i32.shl (local.get $id) (i32.const 2))))
  )
  (func $ent_set_next_tick (param $id i32) (param $t i32)
    (i32.store (i32.add (global.get $ENT_NEXT_TICK_BASE) (i32.shl (local.get $id) (i32.const 2))) (local.get $t))
  )
  (func $ent_kind (export "ent_kind") (param $id i32) (result i32)
    (i32.load8_u (i32.add (global.get $ENT_KIND_BASE) (local.get $id)))
  )
  (func $ent_ai_state (param $id i32) (result i32)
    (i32.load8_u (i32.add (global.get $ENT_AI_STATE_BASE) (local.get $id)))
  )
  (func $ent_set_ai_state (param $id i32) (param $s i32)
    (i32.store8 (i32.add (global.get $ENT_AI_STATE_BASE) (local.get $id)) (local.get $s))
  )
  (func $ent_seen (param $id i32) (result i32)
    (i32.load8_u (i32.add (global.get $ENT_SEEN_BASE) (local.get $id)))
  )
  (func $ent_set_seen (param $id i32) (param $s i32)
    (i32.store8 (i32.add (global.get $ENT_SEEN_BASE) (local.get $id)) (local.get $s))
  )

  ;; Spawn an entity into a specific slot (1 for player, or next free slot >= 2).
  ;; Returns allocated entity_id, or -1 if pool full or tile occupied/impassable.
  (func $ecs_spawn
    (param $slot_hint i32)
    (param $x i32)
    (param $y i32)
    (param $kind i32)
    (param $faction i32)
    (param $flags i32)
    (param $max_hp i32)
    (param $speed i32)
    (param $atk_dmg i32)
    (result i32)
    (local $id i32)
    (local $taddr i32)

    (if (i32.eqz (call $world_is_tile_free (local.get $x) (local.get $y)))
      (then (return (i32.const -1)))
    )

    (if (i32.gt_s (local.get $slot_hint) (i32.const 0))
      (then (local.set $id (local.get $slot_hint)))
      (else
        ;; Find first free slot in [2 .. MAX_ENTITIES-1]
        (local.set $id (i32.const 2))
        (block $found
          (loop $scan
            (if (i32.ge_s (local.get $id) (global.get $MAX_ENTITIES))
              (then (return (i32.const -1)))
            )
            (br_if $found (i32.eqz (call $ent_is_alive (local.get $id))))
            (local.set $id (i32.add (local.get $id) (i32.const 1)))
            (br $scan)
          )
        )
      )
    )

    (call $ent_set_flags (local.get $id) (i32.or (local.get $flags) (global.get $EFLAG_ALIVE)))
    (i32.store16 (i32.add (global.get $ENT_X_BASE)          (i32.shl (local.get $id) (i32.const 1))) (local.get $x))
    (i32.store16 (i32.add (global.get $ENT_Y_BASE)          (i32.shl (local.get $id) (i32.const 1))) (local.get $y))
    (i32.store16 (i32.add (global.get $ENT_HP_BASE)         (i32.shl (local.get $id) (i32.const 1))) (local.get $max_hp))
    (i32.store16 (i32.add (global.get $ENT_MAX_HP_BASE)     (i32.shl (local.get $id) (i32.const 1))) (local.get $max_hp))
    (i32.store16 (i32.add (global.get $ENT_SPEED_BASE)      (i32.shl (local.get $id) (i32.const 1))) (local.get $speed))
    (i32.store16 (i32.add (global.get $ENT_ATK_DMG_BASE)    (i32.shl (local.get $id) (i32.const 1))) (local.get $atk_dmg))
    (i32.store   (i32.add (global.get $ENT_NEXT_TICK_BASE)  (i32.shl (local.get $id) (i32.const 2))) (i32.load (global.get $HDR_WORLD_TICK)))
    (i32.store8  (i32.add (global.get $ENT_KIND_BASE)       (local.get $id)) (local.get $kind))
    (i32.store8  (i32.add (global.get $ENT_FACTION_BASE)    (local.get $id)) (local.get $faction))
    (i32.store8  (i32.add (global.get $ENT_AI_STATE_BASE)   (local.get $id)) (global.get $AI_PATROL))
    (i32.store8  (i32.add (global.get $ENT_SEEN_BASE)       (local.get $id)) (i32.const 0))
    (i32.store16 (i32.add (global.get $ENT_LAST_PX_BASE)    (i32.shl (local.get $id) (i32.const 1))) (i32.const -1))
    (i32.store16 (i32.add (global.get $ENT_LAST_PY_BASE)    (i32.shl (local.get $id) (i32.const 1))) (i32.const -1))
    (i32.store16 (i32.add (global.get $ENT_RENDER_IDX_BASE) (i32.shl (local.get $id) (i32.const 1))) (i32.const -1))

    ;; Register spatial occupancy on world tile
    (local.set $taddr (call $world_tile_addr (local.get $x) (local.get $y)))
    (i32.store16 (i32.add (local.get $taddr) (global.get $TILE_OFF_OCCUPANT)) (local.get $id))

    (i32.store (global.get $HDR_ENTITY_COUNT) (i32.add (i32.load (global.get $HDR_ENTITY_COUNT)) (i32.const 1)))
    (local.get $id)
  )

  ;; Move an existing living entity cleanly, updating spatial tile occupancy.
  (func $ecs_move_entity (param $id i32) (param $nx i32) (param $ny i32)
    (local $ox i32)
    (local $oy i32)
    (local $oaddr i32)
    (local $naddr i32)

    (local.set $ox (call $ent_x (local.get $id)))
    (local.set $oy (call $ent_y (local.get $id)))

    (local.set $oaddr (call $world_tile_addr (local.get $ox) (local.get $oy)))
    (if (i32.eq (i32.load16_s (i32.add (local.get $oaddr) (global.get $TILE_OFF_OCCUPANT))) (local.get $id))
      (then (i32.store16 (i32.add (local.get $oaddr) (global.get $TILE_OFF_OCCUPANT)) (i32.const -1)))
    )

    (i32.store16 (i32.add (global.get $ENT_X_BASE) (i32.shl (local.get $id) (i32.const 1))) (local.get $nx))
    (i32.store16 (i32.add (global.get $ENT_Y_BASE) (i32.shl (local.get $id) (i32.const 1))) (local.get $ny))

    (local.set $naddr (call $world_tile_addr (local.get $nx) (local.get $ny)))
    (i32.store16 (i32.add (local.get $naddr) (global.get $TILE_OFF_OCCUPANT)) (local.get $id))

    ;; Keep Page 0 player shortcuts synced when player moves
    (if (i32.eq (local.get $id) (i32.load (global.get $HDR_PLAYER_ID)))
      (then
        (i32.store (global.get $HDR_PLAYER_X) (local.get $nx))
        (i32.store (global.get $HDR_PLAYER_Y) (local.get $ny))
      )
    )
  )

  ;; Apply damage to entity; handles death, tile cleanup, kill tracking, and GAME_OVER.
  ;; Returns 1 if entity died, else 0.
  (func $ecs_apply_damage (param $id i32) (param $dmg i32) (result i32)
    (local $hp i32)
    (local $x i32)
    (local $y i32)
    (local $taddr i32)

    (if (i32.eqz (call $ent_is_alive (local.get $id)))
      (then (return (i32.const 0)))
    )

    (local.set $hp (i32.sub (call $ent_hp (local.get $id)) (local.get $dmg)))
    (if (i32.lt_s (local.get $hp) (i32.const 0))
      (then (local.set $hp (i32.const 0)))
    )
    (i32.store16 (i32.add (global.get $ENT_HP_BASE) (i32.shl (local.get $id) (i32.const 1))) (local.get $hp))

    ;; Sync Page 0 player HP
    (if (i32.eq (local.get $id) (i32.load (global.get $HDR_PLAYER_ID)))
      (then
        (i32.store (global.get $HDR_PLAYER_HP) (local.get $hp))
        (call $set_dirty (global.get $DIRTY_VITALS))
      )
    )

    (if (i32.gt_s (local.get $hp) (i32.const 0))
      (then (return (i32.const 0)))
    )

    ;; Entity died
    (local.set $x (call $ent_x (local.get $id)))
    (local.set $y (call $ent_y (local.get $id)))
    (call $ent_set_flags
      (local.get $id)
      (i32.and (call $ent_flags (local.get $id)) (i32.xor (global.get $EFLAG_ALIVE) (i32.const -1)))
    )

    (local.set $taddr (call $world_tile_addr (local.get $x) (local.get $y)))
    (if (i32.eq (i32.load16_s (i32.add (local.get $taddr) (global.get $TILE_OFF_OCCUPANT))) (local.get $id))
      (then (i32.store16 (i32.add (local.get $taddr) (global.get $TILE_OFF_OCCUPANT)) (i32.const -1)))
    )

    (i32.store (global.get $HDR_ENTITY_COUNT) (i32.sub (i32.load (global.get $HDR_ENTITY_COUNT)) (i32.const 1)))

    (if (i32.eq (local.get $id) (i32.load (global.get $HDR_PLAYER_ID)))
      (then
        (i32.store (global.get $HDR_TURN_STATE) (global.get $TURN_GAME_OVER))
        (i32.store (global.get $HDR_ACTIVE_PATH_LEN) (i32.const 0))
        (i32.store (global.get $HDR_ACTIVE_PATH_IDX) (i32.const 0))
      )
      (else
        ;; Keep dead hostile as a lootable corpse (EFLAG_CORPSE) instead of spawning a crate!
        (call $ent_set_flags
          (local.get $id)
          (i32.or (call $ent_flags (local.get $id)) (global.get $EFLAG_CORPSE))
        )
        (i32.store (global.get $HDR_KILLS) (i32.add (i32.load (global.get $HDR_KILLS)) (i32.const 1)))
        (call $items_populate_corpse_loot (local.get $id) (call $ent_kind (local.get $id)) (local.get $x) (local.get $y))
      )
    )

    (call $push_event
      (global.get $EVT_ENTITY_DIED)
      (local.get $id)
      (local.get $x) (local.get $y)
      (local.get $x) (local.get $y)
      (call $ent_kind (local.get $id))
      (i32.const 0)
    )
    (i32.const 1)
  )

  ;; Clear all NPCs & corpses (slots 2..MAX_ENTITIES-1) when streaming into a new open-world sector,
  ;; preserving player slot 1 completely!
  (func $ecs_clear_npcs_for_sector
    (local $id i32)
    (local.set $id (i32.const 2))
    (block $done
      (loop $lp
        (br_if $done (i32.ge_s (local.get $id) (global.get $MAX_ENTITIES)))
        (call $ent_set_flags (local.get $id) (i32.const 0))
        (i32.store8  (i32.add (global.get $ENT_SEEN_BASE) (local.get $id)) (i32.const 0))
        (i32.store16 (i32.add (global.get $ENT_RENDER_IDX_BASE) (i32.shl (local.get $id) (i32.const 1))) (i32.const -1))
        (local.set $id (i32.add (local.get $id) (i32.const 1)))
        (br $lp)
      )
    )
    (i32.store (global.get $HDR_ENTITY_COUNT) (i32.const 1))
  )

  ;; Spawn hostiles for a sector (scales HP & damage gently with distance from Sector (0,0)).
  (func $ecs_spawn_sector_enemies (param $sx i32) (param $sy i32)
    (local $n i32)
    (local $tries i32)
    (local $ex i32)
    (local $ey i32)
    (local $px i32)
    (local $py i32)
    (local $dist i32)
    (local $roll i32)
    (local $id i32)
    (local $tier i32)
    (local $hp_bonus i32)
    (local $dmg_bonus i32)

    (local.set $px (i32.load (global.get $HDR_PLAYER_X)))
    (local.set $py (i32.load (global.get $HDR_PLAYER_Y)))
    (local.set $tier (i32.add (call $abs_i32 (local.get $sx)) (call $abs_i32 (local.get $sy))))
    (local.set $hp_bonus (i32.mul (local.get $tier) (i32.const 8)))
    (local.set $dmg_bonus (i32.mul (local.get $tier) (i32.const 2)))

    ;; Classic guaranteed ruin encounters in starting Sector (0, 0)
    (if (i32.and (i32.eqz (local.get $sx)) (i32.eqz (local.get $sy)))
      (then
        (drop (call $ecs_spawn (i32.const 0) (i32.const 26) (i32.const 27) (global.get $KIND_SCAVENGER) (global.get $FACTION_HOSTILE) (global.get $EFLAG_HOSTILE) (i32.const 45) (i32.const 90)  (i32.const 12)))
        (drop (call $ecs_spawn (i32.const 0) (i32.const 39) (i32.const 28) (global.get $KIND_SCOUT)     (global.get $FACTION_HOSTILE) (global.get $EFLAG_HOSTILE) (i32.const 32) (i32.const 118) (i32.const 9)))
        (drop (call $ecs_spawn (i32.const 0) (i32.const 30) (i32.const 38) (global.get $KIND_BRUTE)     (global.get $FACTION_HOSTILE) (global.get $EFLAG_HOSTILE) (i32.const 75) (i32.const 75)  (i32.const 18)))
      )
    )

    ;; Scatter 15 roaming hostiles safely away from the player's entry tile
    (local.set $n (i32.const 0))
    (local.set $tries (i32.const 0))
    (block $done
      (loop $lp
        (br_if $done (i32.ge_s (local.get $n) (i32.const 15)))
        (br_if $done (i32.ge_s (local.get $tries) (i32.const 400)))
        (local.set $tries (i32.add (local.get $tries) (i32.const 1)))

        (local.set $ex (i32.add (i32.const 3) (i32.rem_u (call $rng_next) (i32.const 58))))
        (local.set $ey (i32.add (i32.const 3) (i32.rem_u (call $rng_next) (i32.const 58))))
        (local.set $dist
          (i32.add
            (call $abs_i32 (i32.sub (local.get $ex) (local.get $px)))
            (call $abs_i32 (i32.sub (local.get $ey) (local.get $py)))
          )
        )

        (if (i32.and (i32.ge_s (local.get $dist) (i32.const 13)) (call $world_is_tile_free (local.get $ex) (local.get $ey)))
          (then
            (local.set $roll (i32.rem_u (call $rng_next) (i32.const 10)))
            (if (i32.lt_u (local.get $roll) (i32.const 5))
              (then
                (local.set $id (call $ecs_spawn (i32.const 0) (local.get $ex) (local.get $ey)
                  (global.get $KIND_SCAVENGER) (global.get $FACTION_HOSTILE) (global.get $EFLAG_HOSTILE)
                  (i32.add (i32.const 45) (local.get $hp_bonus)) (i32.const 90) (i32.add (i32.const 12) (local.get $dmg_bonus))))
              )
              (else
                (if (i32.lt_u (local.get $roll) (i32.const 8))
                  (then
                    (local.set $id (call $ecs_spawn (i32.const 0) (local.get $ex) (local.get $ey)
                      (global.get $KIND_SCOUT) (global.get $FACTION_HOSTILE) (global.get $EFLAG_HOSTILE)
                      (i32.add (i32.const 32) (local.get $hp_bonus)) (i32.const 118) (i32.add (i32.const 9) (local.get $dmg_bonus))))
                  )
                  (else
                    (local.set $id (call $ecs_spawn (i32.const 0) (local.get $ex) (local.get $ey)
                      (global.get $KIND_BRUTE) (global.get $FACTION_HOSTILE) (global.get $EFLAG_HOSTILE)
                      (i32.add (i32.const 75) (local.get $hp_bonus)) (i32.const 75) (i32.add (i32.const 18) (local.get $dmg_bonus))))
                  )
                )
              )
            )
            (if (i32.gt_s (local.get $id) (i32.const 0))
              (then (local.set $n (i32.add (local.get $n) (i32.const 1))))
            )
          )
        )
        (br $lp)
      )
    )
  )
