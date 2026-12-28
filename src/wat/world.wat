  ;; Chunked 64x64 single-level world storage (4x4 chunks of 16x16 tiles),
  ;; smooth multi-octave biome/elevation generator (Valleys, Open Plains, Dense Forests, Hills/Ridges),
  ;; and purposeful Settlements/POIs (Clustered Village Homes, Bandit-Held General Stores,
  ;; Isolated Farmsteads with tilled plots, and Roadside Workshops).

  ;; Check if (tx, ty) is within [0..WORLD_W-1] x [0..WORLD_H-1].
  (func $world_in_bounds (param $tx i32) (param $ty i32) (result i32)
    (i32.and
      (i32.lt_u (local.get $tx) (global.get $WORLD_W))
      (i32.lt_u (local.get $ty) (global.get $WORLD_H))
    )
  )

  ;; Compute byte address of tile (tx, ty) stored in chunk-major order.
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

    (local.set $chunk_idx (i32.add (i32.mul (local.get $cy) (global.get $WORLD_CHUNKS_X)) (local.get $cx)))
    (local.set $local_idx (i32.add (i32.shl (local.get $ly) (i32.const 4)) (local.get $lx)))

    (i32.add
      (global.get $WORLD_CHUNKS_BASE)
      (i32.mul
        (i32.add (i32.shl (local.get $chunk_idx) (i32.const 8)) (local.get $local_idx))
        (global.get $TILE_STRIDE)
      )
    )
  )

  ;; Write all fields of a tile including elevation (0=Valley, 1=Plains, 2=Hill, 3=Ridge).
  (func $world_set_tile_elev
    (param $tx i32)
    (param $ty i32)
    (param $terrain i32)
    (param $wall i32)
    (param $flags i32)
    (param $move_cost i32)
    (param $elev i32)
    (local $addr i32)
    (local $eflags i32)

    (if (i32.eqz (call $world_in_bounds (local.get $tx) (local.get $ty)))
      (then (return))
    )
    (local.set $eflags
      (i32.or
        (i32.and (local.get $flags) (i32.xor (global.get $TFLAG_ELEV_MASK) (i32.const -1)))
        (i32.shl (i32.and (local.get $elev) (i32.const 3)) (global.get $TFLAG_ELEV_SHIFT))
      )
    )
    (local.set $addr (call $world_tile_addr (local.get $tx) (local.get $ty)))
    (i32.store8  (i32.add (local.get $addr) (global.get $TILE_OFF_TERRAIN))   (local.get $terrain))
    (i32.store8  (i32.add (local.get $addr) (global.get $TILE_OFF_WALL))      (local.get $wall))
    (i32.store8  (i32.add (local.get $addr) (global.get $TILE_OFF_FLAGS))     (local.get $eflags))
    (i32.store8  (i32.add (local.get $addr) (global.get $TILE_OFF_VIS))       (global.get $VIS_UNSEEN))
    (i32.store16 (i32.add (local.get $addr) (global.get $TILE_OFF_OCCUPANT))  (i32.const -1))
    (i32.store16 (i32.add (local.get $addr) (global.get $TILE_OFF_MOVE_COST)) (local.get $move_cost))
  )

  ;; Convenience setter defaulting to Plains elevation (1).
  (func $world_set_tile
    (param $tx i32)
    (param $ty i32)
    (param $terrain i32)
    (param $wall i32)
    (param $flags i32)
    (param $move_cost i32)
    (call $world_set_tile_elev (local.get $tx) (local.get $ty) (local.get $terrain) (local.get $wall) (local.get $flags) (local.get $move_cost) (i32.const 1))
  )

  ;; Returns tile elevation (0=Valley, 1=Plains, 2=Hill, 3=Ridge).
  (func $world_tile_elev (export "world_tile_elev") (param $tx i32) (param $ty i32) (result i32)
    (local $addr i32)
    (if (i32.eqz (call $world_in_bounds (local.get $tx) (local.get $ty)))
      (then (return (i32.const 1)))
    )
    (local.set $addr (call $world_tile_addr (local.get $tx) (local.get $ty)))
    (i32.and
      (i32.shr_u (i32.load8_u (i32.add (local.get $addr) (global.get $TILE_OFF_FLAGS))) (global.get $TFLAG_ELEV_SHIFT))
      (i32.const 3)
    )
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
  (func $world_tile_terrain (export "world_tile_terrain") (param $tx i32) (param $ty i32) (result i32)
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

  ;; Clear a felled tree on (tx, ty) back into walkable grass, preserving elevation & visibility.
  (func $world_clear_tree (param $tx i32) (param $ty i32)
    (local $addr i32)
    (local $elev_bits i32)
    (if (i32.eqz (call $world_in_bounds (local.get $tx) (local.get $ty)))
      (then (return))
    )
    (local.set $addr (call $world_tile_addr (local.get $tx) (local.get $ty)))
    (local.set $elev_bits (i32.and (i32.load8_u (i32.add (local.get $addr) (global.get $TILE_OFF_FLAGS))) (global.get $TFLAG_ELEV_MASK)))
    (i32.store8  (i32.add (local.get $addr) (global.get $TILE_OFF_WALL))      (global.get $WALL_NONE))
    (i32.store8  (i32.add (local.get $addr) (global.get $TILE_OFF_FLAGS))     (local.get $elev_bits))
    (i32.store16 (i32.add (local.get $addr) (global.get $TILE_OFF_MOVE_COST)) (global.get $COST_GRASS))
  )

  ;; Returns 1 if any tile within Chebyshev distance 2 has a lit Campfire!
  (func $world_is_near_campfire (export "world_is_near_campfire") (param $px i32) (param $py i32) (result i32)
    (local $dx i32)
    (local $dy i32)
    (local.set $dy (i32.const -2))
    (block $done
      (loop $ly
        (br_if $done (i32.gt_s (local.get $dy) (i32.const 2)))
        (local.set $dx (i32.const -2))
        (block $bx
          (loop $lx
            (br_if $bx (i32.gt_s (local.get $dx) (i32.const 2)))
            (if (i32.eq (call $world_tile_wall (i32.add (local.get $px) (local.get $dx)) (i32.add (local.get $py) (local.get $dy))) (global.get $WALL_CAMPFIRE))
              (then (return (i32.const 1)))
            )
            (local.set $dx (i32.add (local.get $dx) (i32.const 1)))
            (br $lx)
          )
        )
        (local.set $dy (i32.add (local.get $dy) (i32.const 1)))
        (br $ly)
      )
    )
    (i32.const 0)
  )

  ;; Returns 1 if any adjacent tile (dist <= 1) is TERRAIN_WATER (pond/stream).
  (func $world_is_near_water (export "world_is_near_water") (param $px i32) (param $py i32) (result i32)
    (local $dx i32)
    (local $dy i32)
    (local.set $dy (i32.const -1))
    (block $done
      (loop $ly
        (br_if $done (i32.gt_s (local.get $dy) (i32.const 1)))
        (local.set $dx (i32.const -1))
        (block $bx
          (loop $lx
            (br_if $bx (i32.gt_s (local.get $dx) (i32.const 1)))
            (if (i32.eq (call $world_tile_terrain (i32.add (local.get $px) (local.get $dx)) (i32.add (local.get $py) (local.get $dy))) (global.get $TERRAIN_WATER))
              (then (return (i32.const 1)))
            )
            (local.set $dx (i32.add (local.get $dx) (i32.const 1)))
            (br $lx)
          )
        )
        (local.set $dy (i32.add (local.get $dy) (i32.const 1)))
        (br $ly)
      )
    )
    (i32.const 0)
  )

  ;; Place a lit Campfire on an adjacent open walkable tile. Returns (fx << 8) | fy or -1 if blocked.
  (func $world_place_campfire_near (param $px i32) (param $py i32) (result i32)
    (local $dir i32)
    (local $fx i32)
    (local $fy i32)
    (local $addr i32)
    (local $elev_bits i32)

    (local.set $dir (i32.const 0))
    (block $done
      (loop $lp
        (br_if $done (i32.ge_u (local.get $dir) (i32.const 8)))
        (local.set $fx (i32.add (local.get $px) (call $astar_dir_dx (local.get $dir))))
        (local.set $fy (i32.add (local.get $py) (call $astar_dir_dy (local.get $dir))))
        (if (call $world_is_tile_free (local.get $fx) (local.get $fy))
          (then
            (local.set $addr (call $world_tile_addr (local.get $fx) (local.get $fy)))
            (local.set $elev_bits (i32.and (i32.load8_u (i32.add (local.get $addr) (global.get $TILE_OFF_FLAGS))) (global.get $TFLAG_ELEV_MASK)))
            (i32.store8  (i32.add (local.get $addr) (global.get $TILE_OFF_WALL))      (global.get $WALL_CAMPFIRE))
            ;; Campfire is impassable (don't stand in fire) but does NOT block LOS!
            (i32.store8  (i32.add (local.get $addr) (global.get $TILE_OFF_FLAGS))     (i32.or (local.get $elev_bits) (global.get $TFLAG_IMPASSABLE)))
            (i32.store16 (i32.add (local.get $addr) (global.get $TILE_OFF_MOVE_COST)) (i32.const 0))
            (return (i32.or (i32.shl (local.get $fx) (i32.const 8)) (local.get $fy)))
          )
        )
        (local.set $dir (i32.add (local.get $dir) (i32.const 1)))
        (br $lp)
      )
    )
    (i32.const -1)
  )

  ;; Returns cardinal movement cost (AP/ticks) for entering (tx, ty), or 0 if impassable.
  ;; Applies Mud Runner perk (-35% Mud cost -> 117 AP) and gentle ridge ruggedness (+15 on elev 3).
  (func $world_move_cost (export "world_move_cost") (param $tx i32) (param $ty i32) (result i32)
    (local $addr i32)
    (local $cost i32)
    (if (i32.eqz (call $world_is_passable (local.get $tx) (local.get $ty)))
      (then (return (i32.const 0)))
    )
    (local.set $addr (call $world_tile_addr (local.get $tx) (local.get $ty)))
    (local.set $cost (i32.load16_u (i32.add (local.get $addr) (global.get $TILE_OFF_MOVE_COST))))
    (if (i32.and
          (i32.eq (i32.load8_u (i32.add (local.get $addr) (global.get $TILE_OFF_TERRAIN))) (global.get $TERRAIN_MUD))
          (call $has_perk (global.get $PERK_MUD_RUNNER)))
      (then (return (i32.const 117)))
    )
    (local.get $cost)
  )

  ;; -------------------------------------------------------------------------
  ;; Deterministic 2D Smooth Integer Value Noise (0..100) for Biomes & Elevation
  ;; -------------------------------------------------------------------------
  (func $world_hash2d (param $gx i32) (param $gy i32) (param $salt i32) (result i32)
    (local $h i32)
    (local.set $h
      (i32.xor
        (i32.add (i32.mul (local.get $gx) (i32.const 374761393))
                 (i32.mul (local.get $gy) (i32.const 668265263)))
        (i32.xor (i32.load (global.get $HDR_WORLD_SEED)) (i32.mul (local.get $salt) (i32.const 1274126177)))
      )
    )
    (local.set $h (i32.mul (i32.xor (local.get $h) (i32.shr_u (local.get $h) (i32.const 13))) (i32.const 1274126177)))
    (i32.rem_u (i32.xor (local.get $h) (i32.shr_u (local.get $h) (i32.const 16))) (i32.const 101))
  )

  ;; Bilinearly interpolated value noise on grid spacing (1 << shift), returning 0..100.
  (func $world_smooth_noise (param $wx i32) (param $wy i32) (param $shift i32) (param $salt i32) (result i32)
    (local $gx i32)
    (local $gy i32)
    (local $fx i32)
    (local $fy i32)
    (local $span i32)
    (local $v00 i32)
    (local $v10 i32)
    (local $v01 i32)
    (local $v11 i32)
    (local $top i32)
    (local $bot i32)

    (local.set $span (i32.shl (i32.const 1) (local.get $shift)))
    (local.set $gx (i32.shr_s (local.get $wx) (local.get $shift)))
    (local.set $gy (i32.shr_s (local.get $wy) (local.get $shift)))
    (local.set $fx (i32.and (local.get $wx) (i32.sub (local.get $span) (i32.const 1))))
    (local.set $fy (i32.and (local.get $wy) (i32.sub (local.get $span) (i32.const 1))))

    (local.set $v00 (call $world_hash2d (local.get $gx) (local.get $gy) (local.get $salt)))
    (local.set $v10 (call $world_hash2d (i32.add (local.get $gx) (i32.const 1)) (local.get $gy) (local.get $salt)))
    (local.set $v01 (call $world_hash2d (local.get $gx) (i32.add (local.get $gy) (i32.const 1)) (local.get $salt)))
    (local.set $v11 (call $world_hash2d (i32.add (local.get $gx) (i32.const 1)) (i32.add (local.get $gy) (i32.const 1)) (local.get $salt)))

    (local.set $top (i32.add (local.get $v00) (i32.shr_s (i32.mul (i32.sub (local.get $v10) (local.get $v00)) (local.get $fx)) (local.get $shift))))
    (local.set $bot (i32.add (local.get $v01) (i32.shr_s (i32.mul (i32.sub (local.get $v11) (local.get $v01)) (local.get $fx)) (local.get $shift))))
    (i32.add (local.get $top) (i32.shr_s (i32.mul (i32.sub (local.get $bot) (local.get $top)) (local.get $fy)) (local.get $shift)))
  )

  ;; Stamp a purposeful stone building on leveled ground (elev=1) with 2 doorways.
  (func $world_stamp_building
    (param $x0 i32)
    (param $y0 i32)
    (param $w i32)
    (param $h i32)
    (local $x i32)
    (local $y i32)
    (local $is_border i32)
    (local $is_door i32)

    ;; Clear a 1-tile yard perimeter around the building so trees never block doorways!
    (local.set $y (i32.sub (local.get $y0) (i32.const 1)))
    (block $cy
      (loop $cly
        (br_if $cy (i32.gt_s (local.get $y) (i32.add (local.get $y0) (local.get $h))))
        (local.set $x (i32.sub (local.get $x0) (i32.const 1)))
        (block $cx
          (loop $clx
            (br_if $cx (i32.gt_s (local.get $x) (i32.add (local.get $x0) (local.get $w))))
            (if (i32.and (call $world_in_bounds (local.get $x) (local.get $y))
                         (i32.ne (call $world_tile_terrain (local.get $x) (local.get $y)) (global.get $TERRAIN_DIRT_ROAD)))
              (then
                (call $world_set_tile_elev (local.get $x) (local.get $y)
                  (global.get $TERRAIN_GRASS) (global.get $WALL_NONE) (i32.const 0) (global.get $COST_GRASS) (i32.const 1))
              )
            )
            (local.set $x (i32.add (local.get $x) (i32.const 1)))
            (br $clx)
          )
        )
        (local.set $y (i32.add (local.get $y) (i32.const 1)))
        (br $cly)
      )
    )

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
                (i32.or (i32.eq (local.get $x) (local.get $x0))
                        (i32.eq (local.get $x) (i32.sub (i32.add (local.get $x0) (local.get $w)) (i32.const 1))))
                (i32.or (i32.eq (local.get $y) (local.get $y0))
                        (i32.eq (local.get $y) (i32.sub (i32.add (local.get $y0) (local.get $h)) (i32.const 1))))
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
                (call $world_set_tile_elev (local.get $x) (local.get $y)
                  (global.get $TERRAIN_STONE_FLOOR) (global.get $WALL_STONE)
                  (i32.or (global.get $TFLAG_IMPASSABLE) (global.get $TFLAG_BLOCKS_LOS))
                  (i32.const 0) (i32.const 1))
              )
              (else
                (call $world_set_tile_elev (local.get $x) (local.get $y)
                  (global.get $TERRAIN_STONE_FLOOR) (global.get $WALL_NONE)
                  (i32.const 0) (global.get $COST_STONE) (i32.const 1))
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

  ;; Stamp a tilled crop plot beside an isolated Farmstead (alternating dirt & dark soil rows).
  (func $world_stamp_farm_plot (param $x0 i32) (param $y0 i32) (param $w i32) (param $h i32)
    (local $x i32)
    (local $y i32)
    (local.set $y (local.get $y0))
    (block $by
      (loop $ly
        (br_if $by (i32.ge_s (local.get $y) (i32.add (local.get $y0) (local.get $h))))
        (local.set $x (local.get $x0))
        (block $bx
          (loop $lx
            (br_if $bx (i32.ge_s (local.get $x) (i32.add (local.get $x0) (local.get $w))))
            (if (i32.and (local.get $y) (i32.const 1))
              (then
                (call $world_set_tile_elev (local.get $x) (local.get $y)
                  (global.get $TERRAIN_MUD) (global.get $WALL_NONE) (i32.const 0) (global.get $COST_MUD) (i32.const 1))
              )
              (else
                (call $world_set_tile_elev (local.get $x) (local.get $y)
                  (global.get $TERRAIN_DIRT_ROAD) (global.get $WALL_NONE) (i32.const 0) (global.get $COST_ROAD) (i32.const 1))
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

  ;; Carve a natural valley pond (elev=0) ringed by muddy banks!
  (func $world_stamp_pond (param $cx i32) (param $cy i32) (param $rx i32) (param $ry i32)
    (local $x i32)
    (local $y i32)
    (local $dx i32)
    (local $dy i32)
    (local $d i32)

    (local.set $y (i32.sub (local.get $cy) (i32.add (local.get $ry) (i32.const 1))))
    (block $by
      (loop $ly
        (br_if $by (i32.gt_s (local.get $y) (i32.add (local.get $cy) (i32.add (local.get $ry) (i32.const 1)))))
        (local.set $x (i32.sub (local.get $cx) (i32.add (local.get $rx) (i32.const 1))))
        (block $bx
          (loop $lx
            (br_if $bx (i32.gt_s (local.get $x) (i32.add (local.get $cx) (i32.add (local.get $rx) (i32.const 1)))))
            (if (call $world_in_bounds (local.get $x) (local.get $y))
              (then
                (local.set $dx (call $abs_i32 (i32.sub (local.get $x) (local.get $cx))))
                (local.set $dy (call $abs_i32 (i32.sub (local.get $y) (local.get $cy))))
                (local.set $d (i32.add (i32.mul (local.get $dx) (local.get $dx)) (i32.mul (local.get $dy) (local.get $dy))))
                (if (i32.le_s (local.get $d) (i32.mul (local.get $rx) (local.get $ry)))
                  (then
                    (call $world_set_tile_elev (local.get $x) (local.get $y)
                      (global.get $TERRAIN_WATER) (global.get $WALL_NONE)
                      (global.get $TFLAG_IMPASSABLE) (i32.const 0) (i32.const 0))
                  )
                  (else
                    (if (i32.and (i32.le_s (local.get $d) (i32.add (i32.mul (local.get $rx) (local.get $ry)) (i32.const 6)))
                                 (i32.ne (call $world_tile_terrain (local.get $x) (local.get $y)) (global.get $TERRAIN_DIRT_ROAD)))
                      (then
                        (call $world_set_tile_elev (local.get $x) (local.get $y)
                          (global.get $TERRAIN_MUD) (global.get $WALL_NONE) (i32.const 0) (global.get $COST_MUD) (i32.const 0))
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
  )

  ;; Populate a 64x64 procedural sector deterministically with Hills, Valleys, Dense Forests,
  ;; Open Plains, Natural Ponds, and Meaningful Settlements / POIs!
  (func $world_generate_sector (param $sx i32) (param $sy i32)
    (local $x i32)
    (local $y i32)
    (local $wx i32)
    (local $wy i32)
    (local $elev_n i32)
    (local $forest_n i32)
    (local $elev i32)
    (local $r i32)
    (local $dx i32)
    (local $dy i32)
    (local $is_edge i32)
    (local $sec_seed i32)
    (local $theme i32)

    ;; Deterministically seed PRNG for this (world_seed, sx, sy) sector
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
    (i32.store (global.get $HDR_RNG_STATE) (local.get $sec_seed))

    ;; 1. Multi-octave Elevation (Valleys / Open Plains / Hills / Ridges) & Clustered Dense Forests
    (local.set $y (i32.const 0))
    (block $by
      (loop $ly
        (br_if $by (i32.ge_s (local.get $y) (global.get $WORLD_H)))
        (local.set $x (i32.const 0))
        (block $bx
          (loop $lx
            (br_if $bx (i32.ge_s (local.get $x) (global.get $WORLD_W)))

            (local.set $wx (i32.add (i32.mul (local.get $sx) (i32.const 64)) (local.get $x)))
            (local.set $wy (i32.add (i32.mul (local.get $sy) (i32.const 64)) (local.get $y)))

            ;; Broad 16-tile hill/valley contour + 8-tile detail octave
            (local.set $elev_n
              (i32.div_s
                (i32.add
                  (i32.mul (call $world_smooth_noise (local.get $wx) (local.get $wy) (i32.const 4) (i32.const 11)) (i32.const 3))
                  (call $world_smooth_noise (local.get $wx) (local.get $wy) (i32.const 3) (i32.const 29))
                )
                (i32.const 4)
              )
            )
            ;; Clustered forest grove density (8-tile organic woodland bands vs open plains!)
            (local.set $forest_n (call $world_smooth_noise (local.get $wx) (local.get $wy) (i32.const 3) (i32.const 73)))

            ;; Map elevation noise -> 0 (Valley), 1 (Plains), 2 (Hill), 3 (Ridge)
            (local.set $elev (i32.const 1))
            (if (i32.lt_s (local.get $elev_n) (i32.const 34)) (then (local.set $elev (i32.const 0))))
            (if (i32.ge_s (local.get $elev_n) (i32.const 63)) (then (local.set $elev (i32.const 2))))
            (if (i32.ge_s (local.get $elev_n) (i32.const 79)) (then (local.set $elev (i32.const 3))))

            (local.set $is_edge
              (i32.or
                (i32.or (i32.eq (local.get $x) (i32.const 0)) (i32.eq (local.get $x) (i32.sub (global.get $WORLD_W) (i32.const 1))))
                (i32.or (i32.eq (local.get $y) (i32.const 0)) (i32.eq (local.get $y) (i32.sub (global.get $WORLD_H) (i32.const 1))))
              )
            )

            (if (local.get $is_edge)
              (then
                ;; Open walkable wilderness edge portal
                (call $world_set_tile_elev (local.get $x) (local.get $y)
                  (global.get $TERRAIN_GRASS) (global.get $WALL_NONE) (i32.const 0) (global.get $COST_GRASS) (local.get $elev))
              )
              (else
                (local.set $r (i32.rem_u (call $rng_next) (i32.const 100)))
                ;; Deepest valleys hold natural ponds & muddy wetlands
                (if (i32.and (i32.eqz (local.get $elev)) (i32.lt_s (local.get $elev_n) (i32.const 20)))
                  (then
                    (call $world_set_tile_elev (local.get $x) (local.get $y)
                      (global.get $TERRAIN_WATER) (global.get $WALL_NONE)
                      (global.get $TFLAG_IMPASSABLE) (i32.const 0) (i32.const 0))
                  )
                  (else
                    (if (i32.and (i32.eqz (local.get $elev)) (i32.lt_s (local.get $elev_n) (i32.const 28)))
                      (then
                        (call $world_set_tile_elev (local.get $x) (local.get $y)
                          (global.get $TERRAIN_MUD) (global.get $WALL_NONE)
                          (i32.const 0) (global.get $COST_MUD) (i32.const 0))
                      )
                      (else
                        ;; High rocky ridges have exposed highland stone
                        (if (i32.eq (local.get $elev) (i32.const 3))
                          (then
                            (if (i32.lt_u (local.get $r) (i32.const 14))
                              (then
                                (call $world_set_tile_elev (local.get $x) (local.get $y)
                                  (global.get $TERRAIN_STONE_FLOOR) (global.get $WALL_STONE)
                                  (i32.or (global.get $TFLAG_IMPASSABLE) (global.get $TFLAG_BLOCKS_LOS))
                                  (i32.const 0) (i32.const 3))
                              )
                              (else
                                (call $world_set_tile_elev (local.get $x) (local.get $y)
                                  (global.get $TERRAIN_STONE_FLOOR) (global.get $WALL_NONE)
                                  (i32.const 0) (i32.add (global.get $COST_STONE) (i32.const 25)) (i32.const 3))
                              )
                            )
                          )
                          (else
                            ;; Dense Forests (forest_n >= 60 -> 44% tree canopy) vs Light Woods (52..59 -> 14%) vs Open Plains (<52 -> open meadow!)
                            (if (i32.or
                                  (i32.and (i32.ge_s (local.get $forest_n) (i32.const 60)) (i32.lt_u (local.get $r) (i32.const 44)))
                                  (i32.and (i32.ge_s (local.get $forest_n) (i32.const 52)) (i32.lt_u (local.get $r) (i32.const 12))))
                              (then
                                (call $world_set_tile_elev (local.get $x) (local.get $y)
                                  (global.get $TERRAIN_GRASS) (global.get $WALL_TREE)
                                  (i32.or (global.get $TFLAG_IMPASSABLE) (global.get $TFLAG_BLOCKS_LOS))
                                  (i32.const 0) (local.get $elev))
                              )
                              (else
                                (call $world_set_tile_elev (local.get $x) (local.get $y)
                                  (global.get $TERRAIN_GRASS) (global.get $WALL_NONE)
                                  (i32.const 0)
                                  (select (i32.add (global.get $COST_GRASS) (i32.const 15)) (global.get $COST_GRASS) (i32.ge_s (local.get $elev) (i32.const 2)))
                                  (local.get $elev))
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

            (local.set $x (i32.add (local.get $x) (i32.const 1)))
            (br $lx)
          )
        )
        (local.set $y (i32.add (local.get $y) (i32.const 1)))
        (br $ly)
      )
    )

    ;; 2. Curated dirt crossroads running cleanly across sector borders (0..63)
    (local.set $x (i32.const 0))
    (block $br1
      (loop $lr1
        (br_if $br1 (i32.ge_s (local.get $x) (global.get $WORLD_W)))
        (call $world_set_tile_elev (local.get $x) (i32.const 32) (global.get $TERRAIN_DIRT_ROAD) (global.get $WALL_NONE) (i32.const 0) (global.get $COST_ROAD) (i32.const 1))
        (call $world_set_tile_elev (i32.const 32) (local.get $x) (global.get $TERRAIN_DIRT_ROAD) (global.get $WALL_NONE) (i32.const 0) (global.get $COST_ROAD) (i32.const 1))
        (local.set $x (i32.add (local.get $x) (i32.const 1)))
        (br $lr1)
      )
    )

    ;; 3. Purposeful Settlements & Points of Interest (POIs)
    (if (i32.and (i32.eqz (local.get $sx)) (i32.eqz (local.get $sy)))
      (then
        ;; Starting Sector (0,0):
        ;;   - West Hamlet Village: 2 clustered Homes linked by a side lane
        (call $world_stamp_building (i32.const 23) (i32.const 24) (i32.const 7) (i32.const 6)) ;; Home A
        (call $world_stamp_building (i32.const 14) (i32.const 24) (i32.const 7) (i32.const 6)) ;; Home B (neighboring house!)
        ;;   - North-East General Store (fortified & taken over by armed Bandits!)
        (call $world_stamp_building (i32.const 35) (i32.const 24) (i32.const 8) (i32.const 6)) ;; General Store
        ;;   - South-West Isolated Farmstead + Tilled Crop Patch on open plains
        (call $world_stamp_building (i32.const 23) (i32.const 36) (i32.const 8) (i32.const 6)) ;; Farmhouse
        (call $world_stamp_farm_plot (i32.const 16) (i32.const 37) (i32.const 6) (i32.const 5)) ;; Tilled Crops
        ;;   - Natural Valley Pond south-east of crossroads (collect water here!)
        (call $world_stamp_pond (i32.const 38) (i32.const 37) (i32.const 3) (i32.const 2))
        ;;   - Ensure a choppable Pine grove right near spawn plaza edge (28, 30) & (29, 30)
        (call $world_set_tile_elev (i32.const 28) (i32.const 30)
          (global.get $TERRAIN_GRASS) (global.get $WALL_TREE)
          (i32.or (global.get $TFLAG_IMPASSABLE) (global.get $TFLAG_BLOCKS_LOS)) (i32.const 0) (i32.const 1))
        (call $world_set_tile_elev (i32.const 29) (i32.const 30)
          (global.get $TERRAIN_GRASS) (global.get $WALL_TREE)
          (i32.or (global.get $TFLAG_IMPASSABLE) (global.get $TFLAG_BLOCKS_LOS)) (i32.const 0) (i32.const 1))
      )
      (else
        ;; Neighboring Sectors pick a coherent Settlement Theme deterministically!
        (local.set $theme (i32.rem_u (call $abs_i32 (local.get $sec_seed)) (i32.const 3)))
        (if (i32.eqz (local.get $theme))
          (then
            ;; Theme 0: Crossroads Village (3 clustered Homes + Bandit-Held Store)
            (call $world_stamp_building (i32.const 16) (i32.const 23) (i32.const 7) (i32.const 6))
            (call $world_stamp_building (i32.const 24) (i32.const 23) (i32.const 7) (i32.const 6))
            (call $world_stamp_building (i32.const 20) (i32.const 35) (i32.const 7) (i32.const 6))
            (call $world_stamp_building (i32.const 36) (i32.const 24) (i32.const 8) (i32.const 6)) ;; Store
            (call $world_stamp_pond (i32.const 44) (i32.const 40) (i32.const 3) (i32.const 2))
          )
          (else
            (if (i32.eq (local.get $theme) (i32.const 1))
              (then
                ;; Theme 1: Isolated Farmstead (with crop plot) + Roadside Workshop
                (call $world_stamp_building (i32.const 18) (i32.const 38) (i32.const 8) (i32.const 6))
                (call $world_stamp_farm_plot (i32.const 11) (i32.const 39) (i32.const 6) (i32.const 5))
                (call $world_stamp_building (i32.const 36) (i32.const 24) (i32.const 9) (i32.const 6)) ;; Workshop
                (call $world_stamp_pond (i32.const 22) (i32.const 20) (i32.const 3) (i32.const 2))
              )
              (else
                ;; Theme 2: Bandit Supply Store + Lone Wilderness Cabin + Valley Lake
                (call $world_stamp_building (i32.const 36) (i32.const 35) (i32.const 9) (i32.const 6)) ;; Bandit Store
                (call $world_stamp_building (i32.const 15) (i32.const 18) (i32.const 7) (i32.const 6)) ;; Lone Cabin
                (call $world_stamp_pond (i32.const 42) (i32.const 20) (i32.const 4) (i32.const 3))
              )
            )
          )
        )
      )
    )

    ;; 4. Ensure clear central crossroads around (32, 32)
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
            (if (i32.le_s (i32.add (local.get $dx) (local.get $dy)) (i32.const 2))
              (then
                (call $world_set_tile_elev (local.get $x) (local.get $y)
                  (global.get $TERRAIN_DIRT_ROAD) (global.get $WALL_NONE) (i32.const 0) (global.get $COST_ROAD) (i32.const 1))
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
