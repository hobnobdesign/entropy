  ;; Exact integer Bresenham Line-of-Sight and 3-state Fog of War (Unseen / Explored / Visible).
  ;; Sharing the exact same raycast for FOV and ranged shooting guarantees 100% WYSIWYG targeting.

  ;; Returns 1 if tile (tx, ty) blocks line of sight (walls, trees, out-of-bounds).
  (func $world_blocks_los (param $tx i32) (param $ty i32) (result i32)
    (local $addr i32)
    (local $flags i32)
    (if (i32.eqz (call $world_in_bounds (local.get $tx) (local.get $ty)))
      (then (return (i32.const 1)))
    )
    (local.set $addr (call $world_tile_addr (local.get $tx) (local.get $ty)))
    (local.set $flags (i32.load8_u (i32.add (local.get $addr) (global.get $TILE_OFF_FLAGS))))
    (i32.ne (i32.and (local.get $flags) (global.get $TFLAG_BLOCKS_LOS)) (i32.const 0))
  )

  ;; Exact integer Bresenham ray from (x0, y0) to (x1, y1).
  ;; Returns 1 if no strictly intermediate tile blocks LOS (the endpoint itself may be a wall so you can see walls!).
  (func $los_clear (export "los_clear") (param $x0 i32) (param $y0 i32) (param $x1 i32) (param $y1 i32) (result i32)
    (local $dx i32)
    (local $dy i32)
    (local $sx i32)
    (local $sy i32)
    (local $err i32)
    (local $e2 i32)
    (local $cx i32)
    (local $cy i32)

    (local.set $cx (local.get $x0))
    (local.set $cy (local.get $y0))
    (local.set $dx (call $abs_i32 (i32.sub (local.get $x1) (local.get $x0))))
    (local.set $dy (i32.sub (i32.const 0) (call $abs_i32 (i32.sub (local.get $y1) (local.get $y0)))))
    (local.set $sx (select (i32.const 1) (i32.const -1) (i32.lt_s (local.get $x0) (local.get $x1))))
    (local.set $sy (select (i32.const 1) (i32.const -1) (i32.lt_s (local.get $y0) (local.get $y1))))
    (local.set $err (i32.add (local.get $dx) (local.get $dy)))

    (block $done
      (loop $step
        (br_if $done (i32.and (i32.eq (local.get $cx) (local.get $x1)) (i32.eq (local.get $cy) (local.get $y1))))

        ;; Check blocker on intermediate tiles (skip origin)
        (if (i32.or (i32.ne (local.get $cx) (local.get $x0)) (i32.ne (local.get $cy) (local.get $y0)))
          (then
            (if (call $world_blocks_los (local.get $cx) (local.get $cy))
              (then (return (i32.const 0)))
            )
          )
        )

        (local.set $e2 (i32.shl (local.get $err) (i32.const 1)))
        (if (i32.ge_s (local.get $e2) (local.get $dy))
          (then
            (local.set $err (i32.add (local.get $err) (local.get $dy)))
            (local.set $cx  (i32.add (local.get $cx)  (local.get $sx)))
          )
        )
        (if (i32.le_s (local.get $e2) (local.get $dx))
          (then
            (local.set $err (i32.add (local.get $err) (local.get $dx)))
            (local.set $cy  (i32.add (local.get $cy)  (local.get $sy)))
          )
        )
        (br $step)
      )
    )
    (i32.const 1)
  )

  ;; Recompute 3-state Fog of War around the player and detect newly spotted hostiles.
  ;; Pass emit_interrupts = 1 during active gameplay (0 during init).
  ;; Returns 1 if a newly spotted hostile interrupted auto-walk, else 0.
  (func $fov_recompute (param $emit_interrupts i32) (result i32)
    (local $tx i32)
    (local $ty i32)
    (local $addr i32)
    (local $px i32)
    (local $py i32)
    (local $rad i32)
    (local $rad2 i32)
    (local $dx i32)
    (local $dy i32)
    (local $id i32)
    (local $ex i32)
    (local $ey i32)
    (local $vis i32)
    (local $was_seen i32)
    (local $interrupted i32)

    ;; 1. Demote all previously VIS_VISIBLE tiles to VIS_EXPLORED
    (local.set $ty (i32.const 0))
    (block $by
      (loop $ly
        (br_if $by (i32.ge_s (local.get $ty) (global.get $WORLD_H)))
        (local.set $tx (i32.const 0))
        (block $bx
          (loop $lx
            (br_if $bx (i32.ge_s (local.get $tx) (global.get $WORLD_W)))
            (local.set $addr (call $world_tile_addr (local.get $tx) (local.get $ty)))
            (if (i32.eq (i32.load8_u (i32.add (local.get $addr) (global.get $TILE_OFF_VIS))) (global.get $VIS_VISIBLE))
              (then
                (i32.store8 (i32.add (local.get $addr) (global.get $TILE_OFF_VIS)) (global.get $VIS_EXPLORED))
              )
            )
            (local.set $tx (i32.add (local.get $tx) (i32.const 1)))
            (br $lx)
          )
        )
        (local.set $ty (i32.add (local.get $ty) (i32.const 1)))
        (br $ly)
      )
    )

    ;; 2. Illuminate tiles within dynamic Day/Night vision radius (Torch & Campfire restore full night vision!)
    (local.set $px (i32.load (global.get $HDR_PLAYER_X)))
    (local.set $py (i32.load (global.get $HDR_PLAYER_Y)))
    (local.set $rad
      (select
        (global.get $PLAYER_VISION_RADIUS)
        (i32.add
          (global.get $PLAYER_NIGHT_VISION)
          (i32.div_s
            (i32.mul
              (call $max_i32 (i32.const 0) (i32.sub (i32.load (global.get $HDR_LIGHT_LEVEL)) (i32.const 32)))
              (i32.sub (global.get $PLAYER_VISION_RADIUS) (global.get $PLAYER_NIGHT_VISION))
            )
            (i32.const 68)
          )
        )
        (i32.or (i32.ne (i32.load (global.get $HDR_TORCH_LIT)) (i32.const 0))
                (i32.ne (i32.load (global.get $HDR_NEAR_CAMPFIRE)) (i32.const 0)))
      )
    )
    (local.set $rad (call $clamp_i32 (local.get $rad) (global.get $PLAYER_NIGHT_VISION) (global.get $PLAYER_VISION_RADIUS)))
    (local.set $rad2 (i32.mul (local.get $rad) (local.get $rad)))

    (local.set $dy (i32.sub (i32.const 0) (local.get $rad)))
    (block $bfy
      (loop $lfy
        (br_if $bfy (i32.gt_s (local.get $dy) (local.get $rad)))
        (local.set $dx (i32.sub (i32.const 0) (local.get $rad)))
        (block $bfx
          (loop $lfx
            (br_if $bfx (i32.gt_s (local.get $dx) (local.get $rad)))
            (if (i32.le_s (i32.add (i32.mul (local.get $dx) (local.get $dx)) (i32.mul (local.get $dy) (local.get $dy))) (local.get $rad2))
              (then
                (local.set $tx (i32.add (local.get $px) (local.get $dx)))
                (local.set $ty (i32.add (local.get $py) (local.get $dy)))
                (if (call $world_in_bounds (local.get $tx) (local.get $ty))
                  (then
                    (if (call $los_clear (local.get $px) (local.get $py) (local.get $tx) (local.get $ty))
                      (then
                        (local.set $addr (call $world_tile_addr (local.get $tx) (local.get $ty)))
                        (i32.store8 (i32.add (local.get $addr) (global.get $TILE_OFF_VIS)) (global.get $VIS_VISIBLE))
                      )
                    )
                  )
                )
              )
            )
            (local.set $dx (i32.add (local.get $dx) (i32.const 1)))
            (br $lfx)
          )
        )
        (local.set $dy (i32.add (local.get $dy) (i32.const 1)))
        (br $lfy)
      )
    )

    ;; 3. Update per-enemy visibility & interrupt auto-walk if a new hostile enters FOV!
    (local.set $interrupted (i32.const 0))
    (local.set $id (i32.const 2))
    (block $be
      (loop $le
        (br_if $be (i32.ge_s (local.get $id) (global.get $MAX_ENTITIES)))
        (if (call $ent_is_alive (local.get $id))
          (then
            (local.set $ex (call $ent_x (local.get $id)))
            (local.set $ey (call $ent_y (local.get $id)))
            (local.set $addr (call $world_tile_addr (local.get $ex) (local.get $ey)))
            (local.set $vis (i32.load8_u (i32.add (local.get $addr) (global.get $TILE_OFF_VIS))))
            (local.set $was_seen (call $ent_seen (local.get $id)))

            (if (i32.eq (local.get $vis) (global.get $VIS_VISIBLE))
              (then
                (call $ent_set_seen (local.get $id) (i32.const 1))
                (if (i32.and (i32.and (local.get $emit_interrupts) (i32.eqz (local.get $was_seen)))
                             (i32.ne (call $ent_faction (local.get $id)) (global.get $FACTION_WILDLIFE)))
                  (then
                    ;; Newly spotted hostile Raider or Predator! Cancel auto-walk and alert player!
                    (i32.store (global.get $HDR_ACTIVE_PATH_LEN) (i32.const 0))
                    (i32.store (global.get $HDR_ACTIVE_PATH_IDX) (i32.const 0))
                    (call $push_event
                      (global.get $EVT_DANGER_SPOTTED)
                      (local.get $id)
                      (local.get $ex) (local.get $ey)
                      (local.get $ex) (local.get $ey)
                      (call $ent_kind (local.get $id))
                      (i32.const 0)
                    )
                    (call $set_dirty (global.get $DIRTY_LOG))
                    (local.set $interrupted (i32.const 1))
                  )
                )
              )
              (else
                (call $ent_set_seen (local.get $id) (i32.const 0))
              )
            )
          )
        )
        (local.set $id (i32.add (local.get $id) (i32.const 1)))
        (br $le)
      )
    )

    (local.get $interrupted)
  )
