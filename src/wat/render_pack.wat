  ;; Packs visible & explored world tiles (3-state Fog of War), 2.5D walls/trees,
  ;; preview path waypoints, hover cursor, visible hostile NPCs, and the player actor
  ;; into the WebGL2 Render Instance Buffer.
  ;; Each instance is 32 bytes = 8 x f32:
  ;;   [world_x, world_y, layer_z, sprite_id, r, g, b, vis]

  (func $reset_render_buffer
    (i32.store (global.get $HDR_RENDER_COUNT) (i32.const 0))
    (i32.store (global.get $HDR_PLAYER_RENDER_IDX) (i32.const -1))
    (i32.store (global.get $HDR_ACTOR_RENDER_START) (i32.const 0))
    (i32.store (global.get $HDR_ACTOR_RENDER_COUNT) (i32.const 0))
  )

  (func $push_render_instance
    (param $wx f32)
    (param $wy f32)
    (param $lz f32)
    (param $sprite f32)
    (param $r f32)
    (param $g f32)
    (param $b f32)
    (param $vis f32)
    (local $count i32)
    (local $addr i32)

    (local.set $count (i32.load (global.get $HDR_RENDER_COUNT)))
    (if (i32.ge_u (local.get $count) (global.get $RENDER_MAX_INSTANCES))
      (then (return))
    )

    (local.set $addr
      (i32.add
        (global.get $RENDER_BASE)
        (i32.mul (local.get $count) (global.get $RENDER_INSTANCE_STRIDE))
      )
    )

    (f32.store (i32.add (local.get $addr) (global.get $RND_OFF_WORLD_X))   (local.get $wx))
    (f32.store (i32.add (local.get $addr) (global.get $RND_OFF_WORLD_Y))   (local.get $wy))
    (f32.store (i32.add (local.get $addr) (global.get $RND_OFF_LAYER_Z))   (local.get $lz))
    (f32.store (i32.add (local.get $addr) (global.get $RND_OFF_SPRITE_ID)) (local.get $sprite))
    (f32.store (i32.add (local.get $addr) (global.get $RND_OFF_R))         (local.get $r))
    (f32.store (i32.add (local.get $addr) (global.get $RND_OFF_G))         (local.get $g))
    (f32.store (i32.add (local.get $addr) (global.get $RND_OFF_B))         (local.get $b))
    (f32.store (i32.add (local.get $addr) (global.get $RND_OFF_VIS))       (local.get $vis))

    (i32.store (global.get $HDR_RENDER_COUNT) (i32.add (local.get $count) (i32.const 1)))
  )

  ;; Pack world tiles (respecting 3-state Fog of War), props, path pips, cursor, visible enemies, and player.
  (func $pack_world_scene
    (local $tx i32)
    (local $ty i32)
    (local $addr i32)
    (local $terrain i32)
    (local $wall i32)
    (local $vis_state i32)
    (local $vis_f f32)
    (local $parity i32)
    (local $r f32)
    (local $g f32)
    (local $b f32)
    (local $i i32)
    (local $plen i32)
    (local $paddr i32)
    (local $sx i32)
    (local $sy i32)
    (local $cum i32)
    (local $ap i32)
    (local $hx i32)
    (local $hy i32)
    (local $px i32)
    (local $py i32)
    (local $id i32)
    (local $ex i32)
    (local $ey i32)
    (local $kind i32)
    (local $hp_ratio f32)
    (local $dist i32)
    (local $actor_start i32)
    (local $item_id i32)
    (local $ix i32)
    (local $iy i32)
    (local $wep_def i32)
    (local $gear_mask i32)
    (local $hp_pack f32)
    (local $hover_ent i32)
    (local $elev i32)
    (local $elev_f f32)

    (call $reset_render_buffer)

    ;; 1. Terrain & 2.5D Walls/Trees across 64x64 world (skip VIS_UNSEEN tiles!)
    (local.set $ty (i32.const 0))
    (block $by
      (loop $ly
        (br_if $by (i32.ge_s (local.get $ty) (global.get $WORLD_H)))
        (local.set $tx (i32.const 0))
        (block $bx
          (loop $lx
            (br_if $bx (i32.ge_s (local.get $tx) (global.get $WORLD_W)))

            (local.set $addr (call $world_tile_addr (local.get $tx) (local.get $ty)))
            (local.set $vis_state (i32.load8_u (i32.add (local.get $addr) (global.get $TILE_OFF_VIS))))

            (if (i32.gt_u (local.get $vis_state) (global.get $VIS_UNSEEN))
              (then
                (local.set $vis_f
                  (select (f32.const 1.0) (f32.const 0.36)
                    (i32.eq (local.get $vis_state) (global.get $VIS_VISIBLE))
                  )
                )
                (local.set $terrain (i32.load8_u (i32.add (local.get $addr) (global.get $TILE_OFF_TERRAIN))))
                (local.set $wall    (i32.load8_u (i32.add (local.get $addr) (global.get $TILE_OFF_WALL))))
                (local.set $elev    (call $world_tile_elev (local.get $tx) (local.get $ty)))
                (local.set $elev_f  (f32.convert_i32_s (local.get $elev)))
                (local.set $parity  (i32.and (i32.add (local.get $tx) (local.get $ty)) (i32.const 1)))

                (if (i32.eq (local.get $terrain) (global.get $TERRAIN_DIRT_ROAD))
                  (then
                    (local.set $r (select (f32.const 0.50) (f32.const 0.45) (local.get $parity)))
                    (local.set $g (select (f32.const 0.40) (f32.const 0.36) (local.get $parity)))
                    (local.set $b (select (f32.const 0.26) (f32.const 0.23) (local.get $parity)))
                  )
                  (else
                    (if (i32.eq (local.get $terrain) (global.get $TERRAIN_MUD))
                      (then
                        (local.set $r (select (f32.const 0.20) (f32.const 0.16) (local.get $parity)))
                        (local.set $g (select (f32.const 0.15) (f32.const 0.12) (local.get $parity)))
                        (local.set $b (select (f32.const 0.11) (f32.const 0.09) (local.get $parity)))
                      )
                      (else
                        (if (i32.eq (local.get $terrain) (global.get $TERRAIN_STONE_FLOOR))
                          (then
                            ;; Highland ridges slightly brighter rocky slate; building stone crisp grey
                            (local.set $r (select (f32.const 0.42) (f32.const 0.36) (i32.ge_s (local.get $elev) (i32.const 3))))
                            (local.set $g (select (f32.const 0.44) (f32.const 0.38) (i32.ge_s (local.get $elev) (i32.const 3))))
                            (local.set $b (select (f32.const 0.46) (f32.const 0.40) (i32.ge_s (local.get $elev) (i32.const 3))))
                            (if (i32.eqz (local.get $parity))
                              (then
                                (local.set $r (f32.sub (local.get $r) (f32.const 0.03)))
                                (local.set $g (f32.sub (local.get $g) (f32.const 0.03)))
                                (local.set $b (f32.sub (local.get $b) (f32.const 0.03)))
                              )
                            )
                          )
                          (else
                            (if (i32.eq (local.get $terrain) (global.get $TERRAIN_WATER))
                              (then
                                (local.set $r (select (f32.const 0.11) (f32.const 0.10) (local.get $parity)))
                                (local.set $g (select (f32.const 0.28) (f32.const 0.25) (local.get $parity)))
                                (local.set $b (select (f32.const 0.44) (f32.const 0.40) (local.get $parity)))
                              )
                              (else
                                ;; Grass tinted naturally by elevation: lush Valley (0), sunlit Plains (1), warm olive Hills (2+)
                                (if (i32.eqz (local.get $elev))
                                  (then
                                    (local.set $r (select (f32.const 0.15) (f32.const 0.13) (local.get $parity)))
                                    (local.set $g (select (f32.const 0.29) (f32.const 0.26) (local.get $parity)))
                                    (local.set $b (select (f32.const 0.18) (f32.const 0.16) (local.get $parity)))
                                  )
                                  (else
                                    (if (i32.ge_s (local.get $elev) (i32.const 2))
                                      (then
                                        (local.set $r (select (f32.const 0.30) (f32.const 0.26) (local.get $parity)))
                                        (local.set $g (select (f32.const 0.38) (f32.const 0.34) (local.get $parity)))
                                        (local.set $b (select (f32.const 0.21) (f32.const 0.19) (local.get $parity)))
                                      )
                                      (else
                                        (local.set $r (select (f32.const 0.22) (f32.const 0.19) (local.get $parity)))
                                        (local.set $g (select (f32.const 0.34) (f32.const 0.30) (local.get $parity)))
                                        (local.set $b (select (f32.const 0.21) (f32.const 0.18) (local.get $parity)))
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

                (call $push_render_instance
                  (f32.convert_i32_s (local.get $tx))
                  (f32.convert_i32_s (local.get $ty))
                  (local.get $elev_f)
                  (f32.convert_i32_s (global.get $SPRITE_TILE_DIAMOND))
                  (local.get $r) (local.get $g) (local.get $b)
                  (local.get $vis_f)
                )

                (if (i32.eq (local.get $wall) (global.get $WALL_STONE))
                  (then
                    (call $push_render_instance
                      (f32.convert_i32_s (local.get $tx))
                      (f32.convert_i32_s (local.get $ty))
                      (f32.add (local.get $elev_f) (f32.const 0.50))
                      (f32.convert_i32_s (global.get $SPRITE_WALL_BLOCK))
                      (f32.const 0.56) (f32.const 0.58) (f32.const 0.60)
                      (local.get $vis_f)
                    )
                  )
                  (else
                    (if (i32.eq (local.get $wall) (global.get $WALL_TREE))
                      (then
                        (call $push_render_instance
                          (f32.convert_i32_s (local.get $tx))
                          (f32.convert_i32_s (local.get $ty))
                          (f32.add (local.get $elev_f) (f32.const 0.50))
                          (f32.convert_i32_s (global.get $SPRITE_TREE))
                          (f32.const 0.18) (f32.const 0.45) (f32.const 0.24)
                          (local.get $vis_f)
                        )
                      )
                      (else
                        (if (i32.eq (local.get $wall) (global.get $WALL_CAMPFIRE))
                          (then
                            (call $push_render_instance
                              (f32.convert_i32_s (local.get $tx))
                              (f32.convert_i32_s (local.get $ty))
                              (f32.add (local.get $elev_f) (f32.const 0.35))
                              (f32.convert_i32_s (global.get $SPRITE_CAMPFIRE))
                              (f32.const 1.00) (f32.const 0.56) (f32.const 0.16)
                              (local.get $vis_f)
                            )
                          )
                        )
                      )
                    )
                  )
                )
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

    ;; 2. Preview Path grounded waypoint & turn-boundary markers
    ;;    vis = 1.0 (subtle step pip), 2.0 (turn-boundary ring where this turn's AP ends!), 3.0 (final destination ring)
    (local.set $ap (i32.load (global.get $HDR_PLAYER_AP)))
    (local.set $plen (i32.load (global.get $HDR_PREVIEW_LEN)))
    (local.set $i (i32.const 0))
    (block $bp
      (loop $lp
        (br_if $bp (i32.ge_s (local.get $i) (local.get $plen)))
        (local.set $paddr
          (i32.add (global.get $PREVIEW_PATH_BASE) (i32.mul (local.get $i) (global.get $PATH_STEP_STRIDE)))
        )
        (local.set $sx  (i32.load16_s (i32.add (local.get $paddr) (global.get $PSTEP_OFF_X))))
        (local.set $sy  (i32.load16_s (i32.add (local.get $paddr) (global.get $PSTEP_OFF_Y))))
        (local.set $cum (i32.load16_s (i32.add (local.get $paddr) (global.get $PSTEP_OFF_CUM_COST))))

        (if (i32.le_s (local.get $cum) (local.get $ap))
          (then
            ;; Grounded weathered-teal/sage tone for steps reachable this turn
            (local.set $r (f32.const 0.44))
            (local.set $g (f32.const 0.88))
            (local.set $b (f32.const 0.80))
          )
          (else
            ;; Grounded warm sandstone-amber tone for future turns
            (local.set $r (f32.const 0.92))
            (local.set $g (f32.const 0.64))
            (local.set $b (f32.const 0.30))
          )
        )

        ;; Detect turn boundary (this step fits in remaining AP, next step exceeds remaining AP)
        (local.set $vis_f (f32.const 1.0))
        (if (i32.eq (i32.add (local.get $i) (i32.const 1)) (local.get $plen))
          (then (local.set $vis_f (f32.const 3.0)))
          (else
            (if (i32.and
                  (i32.le_s (local.get $cum) (local.get $ap))
                  (i32.gt_s
                    (i32.load16_s
                      (i32.add
                        (i32.add (global.get $PREVIEW_PATH_BASE) (i32.mul (i32.add (local.get $i) (i32.const 1)) (global.get $PATH_STEP_STRIDE)))
                        (global.get $PSTEP_OFF_CUM_COST)
                      )
                    )
                    (local.get $ap)
                  ))
              (then (local.set $vis_f (f32.const 2.0)))
            )
          )
        )

        (call $push_render_instance
          (f32.convert_i32_s (local.get $sx))
          (f32.convert_i32_s (local.get $sy))
          (f32.add (f32.convert_i32_s (call $world_tile_elev (local.get $sx) (local.get $sy))) (f32.const 0.08))
          (f32.convert_i32_s (global.get $SPRITE_PATH_PIP))
          (local.get $r) (local.get $g) (local.get $b)
          (local.get $vis_f)
        )

        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $lp)
      )
    )

    ;; 3. Hover cursor ring (crimson if hostile/predator, emerald if wildlife, cyan/amber if walkable, red if blocked)
    (local.set $hx (i32.load (global.get $HDR_HOVER_X)))
    (local.set $hy (i32.load (global.get $HDR_HOVER_Y)))
    (if (i32.and (call $world_in_bounds (local.get $hx) (local.get $hy))
                 (i32.gt_u (call $world_tile_vis (local.get $hx) (local.get $hy)) (global.get $VIS_UNSEEN)))
      (then
        (local.set $hover_ent (i32.load (global.get $HDR_HOVER_ENTITY)))
        (if (i32.gt_s (local.get $hover_ent) (i32.const 1))
          (then
            (if (i32.eq (call $ent_faction (local.get $hover_ent)) (global.get $FACTION_WILDLIFE))
              (then
                ;; Peaceful / Defensive wildlife highlight: warm emerald-gold
                (local.set $r (f32.const 0.48))
                (local.set $g (f32.const 0.90))
                (local.set $b (f32.const 0.54))
              )
              (else
                ;; Hostile Raider or Predator target lock
                (local.set $r (f32.const 1.00))
                (local.set $g (f32.const 0.28))
                (local.set $b (f32.const 0.28))
              )
            )
          )
          (else
            (if (i32.eq (i32.load (global.get $HDR_HOVER_WALL)) (global.get $WALL_TREE))
              (then
                ;; Choppable Pine Tree highlight: warm forest-emerald
                (local.set $r (f32.const 0.45))
                (local.set $g (f32.const 0.92))
                (local.set $b (f32.const 0.48))
              )
              (else
                (if (i32.load (global.get $HDR_PREVIEW_REACHABLE))
                  (then
                    (if (i32.le_s (i32.load (global.get $HDR_PREVIEW_COST)) (local.get $ap))
                      (then
                        (local.set $r (f32.const 0.44))
                        (local.set $g (f32.const 0.88))
                        (local.set $b (f32.const 0.80))
                      )
                      (else
                        (local.set $r (f32.const 0.92))
                        (local.set $g (f32.const 0.66))
                        (local.set $b (f32.const 0.30))
                      )
                    )
                  )
                  (else
                    (local.set $r (f32.const 0.85))
                    (local.set $g (f32.const 0.26))
                    (local.set $b (f32.const 0.26))
                  )
                )
              )
            )
          )
        )

        (call $push_render_instance
          (f32.convert_i32_s (local.get $hx))
          (f32.convert_i32_s (local.get $hy))
          (f32.add (f32.convert_i32_s (call $world_tile_elev (local.get $hx) (local.get $hy))) (f32.const 0.18))
          (f32.convert_i32_s (global.get $SPRITE_CURSOR_RING))
          (local.get $r) (local.get $g) (local.get $b)
          (f32.const 1.0)
        )
      )
    )

    ;; 4. X-Ray Eligible Tail: Ground Loot + Lootable Corpses + Behind-wall Sound Pings + Visible Enemies + Player
    ;;    Packed contiguously so WebGL2's X-ray pass (gl.depthFunc(gl.GREATER)) reveals
    ;;    loot, corpses, actors & acoustic pings occluded behind foreground 2.5D walls or trees!
    (local.set $actor_start (i32.load (global.get $HDR_RENDER_COUNT)))
    (i32.store (global.get $HDR_ACTOR_RENDER_START) (local.get $actor_start))

    ;; 4a. Ground Loot Drops on visible/explored tiles (visible even behind trees via X-ray pass!)
    (local.set $item_id (i32.const 1))
    (block $bi
      (loop $li
        (br_if $bi (i32.ge_s (local.get $item_id) (global.get $MAX_ITEMS)))
        (if (i32.eq (call $item_loc (local.get $item_id)) (global.get $ILOC_GROUND))
          (then
            (local.set $ix (call $item_x (local.get $item_id)))
            (local.set $iy (call $item_y (local.get $item_id)))
            (local.set $vis_state (call $world_tile_vis (local.get $ix) (local.get $iy)))
            (if (i32.gt_u (local.get $vis_state) (global.get $VIS_UNSEEN))
              (then
                (local.set $vis_f (select (f32.const 1.0) (f32.const 0.42) (i32.eq (local.get $vis_state) (global.get $VIS_VISIBLE))))
                (call $push_render_instance
                  (f32.convert_i32_s (local.get $ix))
                  (f32.convert_i32_s (local.get $iy))
                  (f32.add (f32.convert_i32_s (call $world_tile_elev (local.get $ix) (local.get $iy))) (f32.const 0.22))
                  (f32.convert_i32_s (global.get $SPRITE_LOOT_DROP))
                  (f32.const 0.96) (f32.const 0.78) (f32.const 0.26)
                  (local.get $vis_f)
                )
              )
            )
          )
        )
        (local.set $item_id (i32.add (local.get $item_id) (i32.const 1)))
        (br $li)
      )
    )

    ;; 4b. Species-Accurate Fallen Corpses in Blood Pools!
    ;;     vis encodes (kind * 4 + (hasLoot ? 2 : 0) + (isVisible ? 1 : 0)) + 0.5; RGB = species coat/tunic!
    (local.set $id (i32.const 2))
    (block $bc
      (loop $lc
        (br_if $bc (i32.ge_s (local.get $id) (global.get $MAX_ENTITIES)))
        (if (call $ent_is_corpse (local.get $id))
          (then
            (local.set $ex (call $ent_x (local.get $id)))
            (local.set $ey (call $ent_y (local.get $id)))
            (local.set $vis_state (call $world_tile_vis (local.get $ex) (local.get $ey)))
            (if (i32.gt_u (local.get $vis_state) (global.get $VIS_UNSEEN))
              (then
                (local.set $kind (call $ent_kind (local.get $id)))
                ;; Pick authentic species coat/tunic color so fallen bodies are recognizable at a glance!
                (local.set $r (f32.const 0.86)) (local.set $g (f32.const 0.28)) (local.set $b (f32.const 0.24))
                (if (i32.eq (local.get $kind) (global.get $KIND_SCOUT)) (then (local.set $r (f32.const 0.94)) (local.set $g (f32.const 0.54)) (local.set $b (f32.const 0.18))))
                (if (i32.eq (local.get $kind) (global.get $KIND_BRUTE)) (then (local.set $r (f32.const 0.80)) (local.set $g (f32.const 0.18)) (local.set $b (f32.const 0.36))))
                (if (i32.eq (local.get $kind) (global.get $KIND_WOLF))  (then (local.set $r (f32.const 0.58)) (local.set $g (f32.const 0.62)) (local.set $b (f32.const 0.66))))
                (if (i32.eq (local.get $kind) (global.get $KIND_BOAR))  (then (local.set $r (f32.const 0.48)) (local.set $g (f32.const 0.30)) (local.set $b (f32.const 0.24))))
                (if (i32.eq (local.get $kind) (global.get $KIND_BEAR))  (then (local.set $r (f32.const 0.36)) (local.set $g (f32.const 0.22)) (local.set $b (f32.const 0.14))))
                (if (i32.eq (local.get $kind) (global.get $KIND_DEER))  (then (local.set $r (f32.const 0.78)) (local.set $g (f32.const 0.56)) (local.set $b (f32.const 0.34))))
                (if (i32.eq (local.get $kind) (global.get $KIND_HARE))  (then (local.set $r (f32.const 0.74)) (local.set $g (f32.const 0.68)) (local.set $b (f32.const 0.58))))
                (if (i32.eq (local.get $kind) (global.get $KIND_BISON)) (then (local.set $r (f32.const 0.44)) (local.set $g (f32.const 0.28)) (local.set $b (f32.const 0.19))))

                (local.set $vis_f
                  (f32.add
                    (f32.convert_i32_s
                      (i32.or
                        (i32.shl (local.get $kind) (i32.const 2))
                        (i32.or
                          (select (i32.const 2) (i32.const 0) (call $corpse_has_loot (local.get $id)))
                          (select (i32.const 1) (i32.const 0) (i32.eq (local.get $vis_state) (global.get $VIS_VISIBLE)))
                        )
                      )
                    )
                    (f32.const 0.5)
                  )
                )
                (call $push_render_instance
                  (f32.convert_i32_s (local.get $ex))
                  (f32.convert_i32_s (local.get $ey))
                  (f32.add (f32.convert_i32_s (call $world_tile_elev (local.get $ex) (local.get $ey))) (f32.const 0.24))
                  (f32.convert_i32_s (global.get $SPRITE_CORPSE))
                  (local.get $r) (local.get $g) (local.get $b)
                  (local.get $vis_f)
                )
              )
            )
          )
        )
        (local.set $id (i32.add (local.get $id) (i32.const 1)))
        (br $lc)
      )
    )

    ;; 4c. Sound / Proximity Sense pings for UNSEEN hostiles/predators lurking close behind walls
    (local.set $px (i32.load (global.get $HDR_PLAYER_X)))
    (local.set $py (i32.load (global.get $HDR_PLAYER_Y)))
    (local.set $id (i32.const 2))
    (block $bs
      (loop $ls
        (br_if $bs (i32.ge_s (local.get $id) (global.get $MAX_ENTITIES)))
        (if (i32.and (call $ent_is_alive (local.get $id))
                     (i32.ne (call $ent_faction (local.get $id)) (global.get $FACTION_WILDLIFE)))
          (then
            (local.set $ex (call $ent_x (local.get $id)))
            (local.set $ey (call $ent_y (local.get $id)))
            (if (i32.ne (call $world_tile_vis (local.get $ex) (local.get $ey)) (global.get $VIS_VISIBLE))
              (then
                (local.set $dist (call $chebyshev_dist (local.get $px) (local.get $py) (local.get $ex) (local.get $ey)))
                (if (i32.le_s (local.get $dist) (global.get $PLAYER_HEAR_RADIUS))
                  (then
                    (call $push_render_instance
                      (f32.convert_i32_s (local.get $ex))
                      (f32.convert_i32_s (local.get $ey))
                      (f32.const 0.60)
                      (f32.convert_i32_s (global.get $SPRITE_SOUND_PING))
                      (f32.const 1.00) (f32.const 0.48) (f32.const 0.22)
                      (f32.const 1.0)
                    )
                  )
                )
              )
            )
          )
        )
        (local.set $id (i32.add (local.get $id) (i32.const 1)))
        (br $ls)
      )
    )

    ;; 4d. Visible NPCs: Armed Raiders (with held weapons!), Wild Predators, and Non-Hostile Wildlife
    (local.set $id (i32.const 2))
    (block $be
      (loop $le
        (br_if $be (i32.ge_s (local.get $id) (global.get $MAX_ENTITIES)))
        (i32.store16 (i32.add (global.get $ENT_RENDER_IDX_BASE) (i32.shl (local.get $id) (i32.const 1))) (i32.const -1))

        (if (call $ent_is_alive (local.get $id))
          (then
            (local.set $ex (call $ent_x (local.get $id)))
            (local.set $ey (call $ent_y (local.get $id)))
            (if (i32.eq (call $world_tile_vis (local.get $ex) (local.get $ey)) (global.get $VIS_VISIBLE))
              (then
                (i32.store16
                  (i32.add (global.get $ENT_RENDER_IDX_BASE) (i32.shl (local.get $id) (i32.const 1)))
                  (i32.load (global.get $HDR_RENDER_COUNT))
                )
                (local.set $kind (call $ent_kind (local.get $id)))
                (local.set $hp_ratio
                  (f32.div
                    (f32.convert_i32_s (call $ent_hp (local.get $id)))
                    (f32.convert_i32_s (call $max_i32 (i32.const 1) (call $ent_max_hp (local.get $id))))
                  )
                )
                ;; Fractional HP packing in [0.02 .. 0.98] so floor(vis) cleanly holds weapon mask or animal sub-kind!
                (local.set $hp_pack
                  (f32.add (f32.const 0.02) (f32.mul (local.get $hp_ratio) (f32.const 0.96)))
                )

                (if (i32.ge_s (local.get $kind) (global.get $KIND_DEER))
                  (then
                    ;; Non-Hostile Wildlife: Deer (sub 0), Hare (sub 1), Wild Bison (sub 2)
                    (if (i32.eq (local.get $kind) (global.get $KIND_DEER))
                      (then
                        (local.set $r (f32.const 0.78)) (local.set $g (f32.const 0.56)) (local.set $b (f32.const 0.34))
                      )
                      (else
                        (if (i32.eq (local.get $kind) (global.get $KIND_HARE))
                          (then
                            (local.set $r (f32.const 0.74)) (local.set $g (f32.const 0.68)) (local.set $b (f32.const 0.58))
                          )
                          (else
                            ;; Wild Bison: deep shaggy chestnut
                            (local.set $r (f32.const 0.44)) (local.set $g (f32.const 0.28)) (local.set $b (f32.const 0.19))
                          )
                        )
                      )
                    )
                    (call $push_render_instance
                      (f32.convert_i32_s (local.get $ex))
                      (f32.convert_i32_s (local.get $ey))
                      (f32.add (f32.convert_i32_s (call $world_tile_elev (local.get $ex) (local.get $ey))) (f32.const 0.45))
                      (f32.convert_i32_s (global.get $SPRITE_ANIMAL_WILDLIFE))
                      (local.get $r) (local.get $g) (local.get $b)
                      (f32.add (f32.convert_i32_s (i32.sub (local.get $kind) (global.get $KIND_DEER))) (local.get $hp_pack))
                    )
                  )
                  (else
                    (if (i32.ge_s (local.get $kind) (global.get $KIND_WOLF))
                      (then
                        ;; Hostile Predators: Timber Wolf (sub 0), Feral Boar (sub 1), Grizzly Bear (sub 2)
                        (if (i32.eq (local.get $kind) (global.get $KIND_WOLF))
                          (then
                            (local.set $r (f32.const 0.60)) (local.set $g (f32.const 0.64)) (local.set $b (f32.const 0.68))
                          )
                          (else
                            (if (i32.eq (local.get $kind) (global.get $KIND_BOAR))
                              (then
                                (local.set $r (f32.const 0.48)) (local.set $g (f32.const 0.30)) (local.set $b (f32.const 0.24))
                              )
                              (else
                                ;; Grizzly Bear: dark umber apex coat
                                (local.set $r (f32.const 0.36)) (local.set $g (f32.const 0.22)) (local.set $b (f32.const 0.14))
                              )
                            )
                          )
                        )
                        (call $push_render_instance
                          (f32.convert_i32_s (local.get $ex))
                          (f32.convert_i32_s (local.get $ey))
                          (f32.add (f32.convert_i32_s (call $world_tile_elev (local.get $ex) (local.get $ey))) (f32.const 0.45))
                          (f32.convert_i32_s (global.get $SPRITE_ANIMAL_PREDATOR))
                          (local.get $r) (local.get $g) (local.get $b)
                          (f32.add (f32.convert_i32_s (i32.sub (local.get $kind) (global.get $KIND_WOLF))) (local.get $hp_pack))
                        )
                      )
                      (else
                        ;; Armed Humanoid Raiders: encode equipped weapon visual model in floor(vis) + hp_pack in fract(vis)!
                        (if (i32.eq (local.get $kind) (global.get $KIND_SCOUT))
                          (then
                            (local.set $r (f32.const 0.98)) (local.set $g (f32.const 0.56)) (local.set $b (f32.const 0.18))
                          )
                          (else
                            (if (i32.eq (local.get $kind) (global.get $KIND_BRUTE))
                              (then
                                (local.set $r (f32.const 0.85)) (local.set $g (f32.const 0.18)) (local.set $b (f32.const 0.36))
                              )
                              (else
                                (local.set $r (f32.const 0.92)) (local.set $g (f32.const 0.28)) (local.set $b (f32.const 0.24))
                              )
                            )
                          )
                        )

                        (local.set $gear_mask (i32.const 0))
                        (local.set $wep_def (call $ent_weapon_def (local.get $id)))
                        (if (i32.gt_s (local.get $wep_def) (i32.const 0))
                          (then
                            (if (i32.ne (i32.and (call $idef_tags (local.get $wep_def)) (global.get $TAG_WEAPON_RANGED)) (i32.const 0))
                              (then (local.set $gear_mask (i32.shl (call $idef_vis_model (local.get $wep_def)) (i32.const 3))))
                              (else (local.set $gear_mask (call $idef_vis_model (local.get $wep_def))))
                            )
                          )
                        )

                        (call $push_render_instance
                          (f32.convert_i32_s (local.get $ex))
                          (f32.convert_i32_s (local.get $ey))
                          (f32.add (f32.convert_i32_s (call $world_tile_elev (local.get $ex) (local.get $ey))) (f32.const 0.45))
                          (f32.convert_i32_s (global.get $SPRITE_ENEMY_MARKER))
                          (local.get $r) (local.get $g) (local.get $b)
                          (f32.add (f32.convert_i32_s (local.get $gear_mask)) (local.get $hp_pack))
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
        (br $le)
      )
    )

    ;; 5. Player actor marker (vis encodes 1.0 + visual gear bitmask for held weapons & backpack!)
    (if (call $ent_is_alive (i32.load (global.get $HDR_PLAYER_ID)))
      (then
        (i32.store (global.get $HDR_PLAYER_RENDER_IDX) (i32.load (global.get $HDR_RENDER_COUNT)))
        (local.set $px (i32.load (global.get $HDR_PLAYER_X)))
        (local.set $py (i32.load (global.get $HDR_PLAYER_Y)))
        (call $push_render_instance
          (f32.convert_i32_s (local.get $px))
          (f32.convert_i32_s (local.get $py))
          (f32.add (f32.convert_i32_s (call $world_tile_elev (local.get $px) (local.get $py))) (f32.const 0.45))
          (f32.convert_i32_s (global.get $SPRITE_ACTOR_MARKER))
          (f32.const 0.35) (f32.const 0.85) (f32.const 0.98)
          (f32.convert_i32_s (i32.add (i32.const 1) (call $player_visual_gear_mask)))
        )
      )
    )
    (i32.store
      (global.get $HDR_ACTOR_RENDER_COUNT)
      (i32.sub (i32.load (global.get $HDR_RENDER_COUNT)) (local.get $actor_start))
    )
  )
