  ;; Chunked 64x64 single-level world storage (4x4 chunks of 16x16 tiles)
  ;; and deterministic test wilderness/ruins generator.

  ;; Check if (tx, ty) is within [0..WORLD_W-1] x [0..WORLD_H-1].
  (func $world_in_bounds (param $tx i32) (param $ty i32) (result i32)
    (i32.and
      (i32.lt_u (local.get $tx) (global.get $WORLD_W))
      (i32.lt_u (local.get $ty) (global.get $WORLD_H))
    )
  )

  ;; Compute byte address of tile (tx, ty) stored in chunk-major order:
  ;; chunk_idx = (ty >> 4) * WORLD_CHUNKS_X + (tx >> 4)
  ;; local_idx = (ty & 15) * 16 + (tx & 15)
  ;; tile_idx  = chunk_idx * 256 + local_idx
  (func $world_tile_addr (param $tx i32) (param $ty i32) (result i32)
    (local $cx i32)
    (local $cy i32)
    (local $lx i32)
    (local $ly i32)
    (local $chunk_idx i32)
    (local $local_idx i32)

    (local.set $cx (i32.shr_u (local.get $tx) (i32.const 4)))
    (local.set $cy (i32.shr_u (local.get $ty) (i32.const 4)))
    (local.set $lx (i32.and (local.get $tx) (i32.const 15)))
    (local.set $ly (i32.and (local.get $ty) (i32.const 15)))

    (local.set $chunk_idx
      (i32.add
        (i32.mul (local.get $cy) (global.get $WORLD_CHUNKS_X))
        (local.get $cx)
      )
    )
    (local.set $local_idx
      (i32.add (i32.shl (local.get $ly) (i32.const 4)) (local.get $lx))
    )

    (i32.add
      (global.get $WORLD_CHUNKS_BASE)
      (i32.mul
        (i32.add (i32.shl (local.get $chunk_idx) (i32.const 8)) (local.get $local_idx))
        (global.get $TILE_STRIDE)
      )
    )
  )

  ;; Write all fields of a tile.
  (func $world_set_tile
    (param $tx i32)
    (param $ty i32)
    (param $terrain i32)
    (param $wall i32)
    (param $flags i32)
    (param $move_cost i32)
    (local $addr i32)

    (if (i32.eqz (call $world_in_bounds (local.get $tx) (local.get $ty)))
      (then (return))
    )
    (local.set $addr (call $world_tile_addr (local.get $tx) (local.get $ty)))
    (i32.store8  (i32.add (local.get $addr) (global.get $TILE_OFF_TERRAIN))   (local.get $terrain))
    (i32.store8  (i32.add (local.get $addr) (global.get $TILE_OFF_WALL))      (local.get $wall))
    (i32.store8  (i32.add (local.get $addr) (global.get $TILE_OFF_FLAGS))     (local.get $flags))
    (i32.store8  (i32.add (local.get $addr) (global.get $TILE_OFF_VIS))       (global.get $VIS_UNSEEN))
    (i32.store16 (i32.add (local.get $addr) (global.get $TILE_OFF_OCCUPANT))  (i32.const -1))
    (i32.store16 (i32.add (local.get $addr) (global.get $TILE_OFF_MOVE_COST)) (local.get $move_cost))
  )

  ;; Returns 1 if tile (tx, ty) is in bounds and terrain-passable, else 0.
  (func $world_is_passable (export "world_is_passable") (param $tx i32) (param $ty i32) (result i32)
    (local $addr i32)
    (local $flags i32)
    (if (i32.eqz (call $world_in_bounds (local.get $tx) (local.get $ty)))
      (then (return (i32.const 0)))
    )
    (local.set $addr (call $world_tile_addr (local.get $tx) (local.get $ty)))
    (local.set $flags (i32.load8_u (i32.add (local.get $addr) (global.get $TILE_OFF_FLAGS))))
    (i32.eqz (i32.and (local.get $flags) (global.get $TFLAG_IMPASSABLE)))
  )

  ;; Returns occupant entity_id at (tx, ty), or -1 if empty/out-of-bounds.
  (func $world_tile_occupant (export "world_tile_occupant") (param $tx i32) (param $ty i32) (result i32)
    (local $addr i32)
    (if (i32.eqz (call $world_in_bounds (local.get $tx) (local.get $ty)))
      (then (return (i32.const -1)))
    )
    (local.set $addr (call $world_tile_addr (local.get $tx) (local.get $ty)))
    (i32.load16_s (i32.add (local.get $addr) (global.get $TILE_OFF_OCCUPANT)))
  )

  ;; Returns visibility state (0=UNSEEN, 1=EXPLORED, 2=VISIBLE) at (tx, ty).
  (func $world_tile_vis (export "world_tile_vis") (param $tx i32) (param $ty i32) (result i32)
    (local $addr i32)
    (if (i32.eqz (call $world_in_bounds (local.get $tx) (local.get $ty)))
      (then (return (global.get $VIS_UNSEEN)))
    )
    (local.set $addr (call $world_tile_addr (local.get $tx) (local.get $ty)))
    (i32.load8_u (i32.add (local.get $addr) (global.get $TILE_OFF_VIS)))
  )

  ;; Returns 1 if tile (tx, ty) is terrain-passable AND currently unoccupied.
  (func $world_is_tile_free (param $tx i32) (param $ty i32) (result i32)
    (if (i32.eqz (call $world_is_passable (local.get $tx) (local.get $ty)))
      (then (return (i32.const 0)))
    )
    (i32.lt_s (call $world_tile_occupant (local.get $tx) (local.get $ty)) (i32.const 0))
  )

  ;; Returns terrain_id at (tx, ty), or -1 if out of bounds.
  (func $world_tile_terrain (param $tx i32) (param $ty i32) (result i32)
    (local $addr i32)
    (if (i32.eqz (call $world_in_bounds (local.get $tx) (local.get $ty)))
      (then (return (i32.const -1)))
    )
    (local.set $addr (call $world_tile_addr (local.get $tx) (local.get $ty)))
    (i32.load8_u (i32.add (local.get $addr) (global.get $TILE_OFF_TERRAIN)))
  )

  ;; Returns wall_id at (tx, ty), or 0 if out of bounds.
  (func $world_tile_wall (export "world_tile_wall") (param $tx i32) (param $ty i32) (result i32)
    (local $addr i32)
    (if (i32.eqz (call $world_in_bounds (local.get $tx) (local.get $ty)))
      (then (return (i32.const 0)))
    )
    (local.set $addr (call $world_tile_addr (local.get $tx) (local.get $ty)))
    (i32.load8_u (i32.add (local.get $addr) (global.get $TILE_OFF_WALL)))
  )

  ;; Clear a felled tree on (tx, ty) back into walkable grass, preserving current visibility.
  (func $world_clear_tree (param $tx i32) (param $ty i32)
    (local $addr i32)
    (if (i32.eqz (call $world_in_bounds (local.get $tx) (local.get $ty)))
      (then (return))
    )
    (local.set $addr (call $world_tile_addr (local.get $tx) (local.get $ty)))
    (i32.store8  (i32.add (local.get $addr) (global.get $TILE_OFF_WALL))      (global.get $WALL_NONE))
    (i32.store8  (i32.add (local.get $addr) (global.get $TILE_OFF_FLAGS))     (i32.const 0))
    (i32.store16 (i32.add (local.get $addr) (global.get $TILE_OFF_MOVE_COST)) (global.get $COST_GRASS))
  )

  ;; Returns cardinal movement cost (AP/ticks) for entering (tx, ty), or 0 if impassable.
  (func $world_move_cost (param $tx i32) (param $ty i32) (result i32)
    (local $addr i32)
    (if (i32.eqz (call $world_is_passable (local.get $tx) (local.get $ty)))
      (then (return (i32.const 0)))
    )
    (local.set $addr (call $world_tile_addr (local.get $tx) (local.get $ty)))
    (i32.load16_u (i32.add (local.get $addr) (global.get $TILE_OFF_MOVE_COST)))
  )

  ;; Carve a rectangular ruined stone building with 2 doorways so A* has rich navigation puzzles.
  (func $world_stamp_ruin
    (param $x0 i32)
    (param $y0 i32)
    (param $w i32)
    (param $h i32)
    (local $x i32)
    (local $y i32)
    (local $is_border i32)
    (local $is_door i32)

    (local.set $y (local.get $y0))
    (block $by
      (loop $ly
        (br_if $by (i32.ge_s (local.get $y) (i32.add (local.get $y0) (local.get $h))))
        (local.set $x (local.get $x0))
        (block $bx
          (loop $lx
            (br_if $bx (i32.ge_s (local.get $x) (i32.add (local.get $x0) (local.get $w))))

            (local.set $is_border
              (i32.or
                (i32.or
                  (i32.eq (local.get $x) (local.get $x0))
                  (i32.eq (local.get $x) (i32.sub (i32.add (local.get $x0) (local.get $w)) (i32.const 1)))
                )
                (i32.or
                  (i32.eq (local.get $y) (local.get $y0))
                  (i32.eq (local.get $y) (i32.sub (i32.add (local.get $y0) (local.get $h)) (i32.const 1)))
                )
              )
            )

            ;; South & East mid-wall doorways
            (local.set $is_door
              (i32.or
                (i32.and
                  (i32.eq (local.get $y) (i32.sub (i32.add (local.get $y0) (local.get $h)) (i32.const 1)))
                  (i32.eq (local.get $x) (i32.add (local.get $x0) (i32.shr_s (local.get $w) (i32.const 1))))
                )
                (i32.and
                  (i32.eq (local.get $x) (i32.sub (i32.add (local.get $x0) (local.get $w)) (i32.const 1)))
                  (i32.eq (local.get $y) (i32.add (local.get $y0) (i32.shr_s (local.get $h) (i32.const 1))))
                )
              )
            )

            (if (i32.and (local.get $is_border) (i32.eqz (local.get $is_door)))
              (then
                (call $world_set_tile
                  (local.get $x) (local.get $y)
                  (global.get $TERRAIN_STONE_FLOOR)
                  (global.get $WALL_STONE)
                  (i32.or (global.get $TFLAG_IMPASSABLE) (global.get $TFLAG_BLOCKS_LOS))
                  (i32.const 0)
                )
              )
              (else
                (call $world_set_tile
                  (local.get $x) (local.get $y)
                  (global.get $TERRAIN_STONE_FLOOR)
                  (global.get $WALL_NONE)
                  (i32.const 0)
                  (global.get $COST_STONE)
                )
              )
            )

            (local.set $x (i32.add (local.get $x) (i32.const 1)))
            (br $lx)
          )
        )
        (local.set $y (i32.add (local.get $y) (i32.const 1)))
        (br $ly)
      )
    )
  )

  ;; Populate the 64x64 test world deterministically from HDR_RNG_STATE.
  (func $world_generate_test_map
    (local $x i32)
    (local $y i32)
    (local $r i32)
    (local $dx i32)
    (local $dy i32)
    (local $dist_spawn i32)
    (local $border_wall i32)

    ;; 1. Base terrain, water borders, mud patches, and scattered trees
    (local.set $y (i32.const 0))
    (block $by
      (loop $ly
        (br_if $by (i32.ge_s (local.get $y) (global.get $WORLD_H)))
        (local.set $x (i32.const 0))
        (block $bx
          (loop $lx
            (br_if $bx (i32.ge_s (local.get $x) (global.get $WORLD_W)))

            (local.set $border_wall
              (i32.or
                (i32.or (i32.eq (local.get $x) (i32.const 0)) (i32.eq (local.get $x) (i32.sub (global.get $WORLD_W) (i32.const 1))))
                (i32.or (i32.eq (local.get $y) (i32.const 0)) (i32.eq (local.get $y) (i32.sub (global.get $WORLD_H) (i32.const 1))))
              )
            )

            (if (local.get $border_wall)
              (then
                (call $world_set_tile
                  (local.get $x) (local.get $y)
                  (global.get $TERRAIN_WATER)
                  (global.get $WALL_NONE)
                  (global.get $TFLAG_IMPASSABLE)
                  (i32.const 0)
                )
              )
              (else
                (local.set $r (i32.rem_u (call $rng_next) (i32.const 100)))
                (if (i32.lt_u (local.get $r) (i32.const 11))
                  (then
                    ;; Forest tree obstacle
                    (call $world_set_tile
                      (local.get $x) (local.get $y)
                      (global.get $TERRAIN_GRASS)
                      (global.get $WALL_TREE)
                      (i32.or (global.get $TFLAG_IMPASSABLE) (global.get $TFLAG_BLOCKS_LOS))
                      (i32.const 0)
                    )
                  )
                  (else
                    (if (i32.lt_u (local.get $r) (i32.const 24))
                      (then
                        ;; Slow muddy bog (180 AP — A* routes around!)
                        (call $world_set_tile
                          (local.get $x) (local.get $y)
                          (global.get $TERRAIN_MUD)
                          (global.get $WALL_NONE)
                          (i32.const 0)
                          (global.get $COST_MUD)
                        )
                      )
                      (else
                        ;; Standard wild grass (105 AP)
                        (call $world_set_tile
                          (local.get $x) (local.get $y)
                          (global.get $TERRAIN_GRASS)
                          (global.get $WALL_NONE)
                          (i32.const 0)
                          (global.get $COST_GRASS)
                        )
                      )
                    )
                  )
                )
              )
            )

            (local.set $x (i32.add (local.get $x) (i32.const 1)))
            (br $lx)
          )
        )
        (local.set $y (i32.add (local.get $y) (i32.const 1)))
        (br $ly)
      )
    )

    ;; 2. Fast dirt crossroads through the center (80 AP per tile)
    (local.set $x (i32.const 2))
    (block $br1
      (loop $lr1
        (br_if $br1 (i32.ge_s (local.get $x) (i32.const 62)))
        (call $world_set_tile (local.get $x) (i32.const 32) (global.get $TERRAIN_DIRT_ROAD) (global.get $WALL_NONE) (i32.const 0) (global.get $COST_ROAD))
        (call $world_set_tile (i32.const 32) (local.get $x) (global.get $TERRAIN_DIRT_ROAD) (global.get $WALL_NONE) (i32.const 0) (global.get $COST_ROAD))
        (local.set $x (i32.add (local.get $x) (i32.const 1)))
        (br $lr1)
      )
    )

    ;; 3. Stamp 3 ruined stone structures near spawn for pathfinding around walls
    (call $world_stamp_ruin (i32.const 23) (i32.const 24) (i32.const 7) (i32.const 6))
    (call $world_stamp_ruin (i32.const 35) (i32.const 25) (i32.const 8) (i32.const 6))
    (call $world_stamp_ruin (i32.const 26) (i32.const 35) (i32.const 9) (i32.const 6))

    ;; 4. Small pond near (38, 36) to force routing around water
    (local.set $y (i32.const 35))
    (block $bp_y
      (loop $lp_y
        (br_if $bp_y (i32.gt_s (local.get $y) (i32.const 38)))
        (local.set $x (i32.const 36))
        (block $bp_x
          (loop $lp_x
            (br_if $bp_x (i32.gt_s (local.get $x) (i32.const 40)))
            (call $world_set_tile
              (local.get $x) (local.get $y)
              (global.get $TERRAIN_WATER)
              (global.get $WALL_NONE)
              (global.get $TFLAG_IMPASSABLE)
              (i32.const 0)
            )
            (local.set $x (i32.add (local.get $x) (i32.const 1)))
            (br $lp_x)
          )
        )
        (local.set $y (i32.add (local.get $y) (i32.const 1)))
        (br $lp_y)
      )
    )

    ;; 5. Ensure clear spawn plaza around (32, 32)
    (local.set $y (i32.const 30))
    (block $bs_y
      (loop $ls_y
        (br_if $bs_y (i32.gt_s (local.get $y) (i32.const 34)))
        (local.set $x (i32.const 30))
        (block $bs_x
          (loop $ls_x
            (br_if $bs_x (i32.gt_s (local.get $x) (i32.const 34)))
            (local.set $dx (call $abs_i32 (i32.sub (local.get $x) (i32.const 32))))
            (local.set $dy (call $abs_i32 (i32.sub (local.get $y) (i32.const 32))))
            (local.set $dist_spawn (i32.add (local.get $dx) (local.get $dy)))
            (if (i32.le_s (local.get $dist_spawn) (i32.const 2))
              (then
                (call $world_set_tile
                  (local.get $x) (local.get $y)
                  (global.get $TERRAIN_DIRT_ROAD)
                  (global.get $WALL_NONE)
                  (i32.const 0)
                  (global.get $COST_ROAD)
                )
              )
            )
            (local.set $x (i32.add (local.get $x) (i32.const 1)))
            (br $ls_x)
          )
        )
        (local.set $y (i32.add (local.get $y) (i32.const 1)))
        (br $ls_y)
      )
    )
  )
