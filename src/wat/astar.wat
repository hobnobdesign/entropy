  ;; 8-directional A* pathfinder operating inside the SCRATCH arena.
  ;; Supports weighted terrain costs, diagonal cost (1.41x), and strict corner-cutting prevention.

  (global $astar_heap_len (mut i32) (i32.const 0))

  ;; Direction offsets for d in 0..7: N, E, S, W, NE, SE, SW, NW
  (func $astar_dir_dx (param $d i32) (result i32)
    (if (i32.or (i32.eq (local.get $d) (i32.const 1))
                (i32.or (i32.eq (local.get $d) (i32.const 4))
                        (i32.eq (local.get $d) (i32.const 5))))
      (then (return (i32.const 1)))
    )
    (if (i32.or (i32.eq (local.get $d) (i32.const 3))
                (i32.or (i32.eq (local.get $d) (i32.const 6))
                        (i32.eq (local.get $d) (i32.const 7))))
      (then (return (i32.const -1)))
    )
    (i32.const 0)
  )

  (func $astar_dir_dy (param $d i32) (result i32)
    (if (i32.or (i32.eq (local.get $d) (i32.const 0))
                (i32.or (i32.eq (local.get $d) (i32.const 4))
                        (i32.eq (local.get $d) (i32.const 7))))
      (then (return (i32.const -1)))
    )
    (if (i32.or (i32.eq (local.get $d) (i32.const 2))
                (i32.or (i32.eq (local.get $d) (i32.const 5))
                        (i32.eq (local.get $d) (i32.const 6))))
      (then (return (i32.const 1)))
    )
    (i32.const 0)
  )

  ;; Admissible octile heuristic using COST_MIN_HEUR (80 cardinal, 112 diagonal).
  (func $astar_heuristic (param $x i32) (param $y i32) (param $gx i32) (param $gy i32) (result i32)
    (local $dx i32)
    (local $dy i32)
    (local $dmin i32)
    (local $dmax i32)
    (local.set $dx (call $abs_i32 (i32.sub (local.get $x) (local.get $gx))))
    (local.set $dy (call $abs_i32 (i32.sub (local.get $y) (local.get $gy))))
    (local.set $dmin (call $min_i32 (local.get $dx) (local.get $dy)))
    (local.set $dmax (call $max_i32 (local.get $dx) (local.get $dy)))
    (i32.add
      (i32.mul (local.get $dmin) (i32.const 112))
      (i32.mul (i32.sub (local.get $dmax) (local.get $dmin)) (global.get $COST_MIN_HEUR))
    )
  )

  (func $astar_heap_push (param $node i32) (param $f i32)
    (local $i i32)
    (local $p i32)
    (local $pf i32)
    (local $pnode i32)

    (local.set $i (global.get $astar_heap_len))
    (if (i32.ge_u (local.get $i) (global.get $WORLD_TILES))
      (then (return))
    )
    (global.set $astar_heap_len (i32.add (local.get $i) (i32.const 1)))

    (block $done
      (loop $up
        (br_if $done (i32.eqz (local.get $i)))
        (local.set $p (i32.shr_u (i32.sub (local.get $i) (i32.const 1)) (i32.const 1)))
        (local.set $pf (i32.load (i32.add (global.get $ASTAR_HEAP_F) (i32.shl (local.get $p) (i32.const 2)))))
        (br_if $done (i32.ge_s (local.get $f) (local.get $pf)))

        (local.set $pnode (i32.load16_u (i32.add (global.get $ASTAR_HEAP_NODE) (i32.shl (local.get $p) (i32.const 1)))))
        (i32.store16 (i32.add (global.get $ASTAR_HEAP_NODE) (i32.shl (local.get $i) (i32.const 1))) (local.get $pnode))
        (i32.store   (i32.add (global.get $ASTAR_HEAP_F)    (i32.shl (local.get $i) (i32.const 2))) (local.get $pf))
        (local.set $i (local.get $p))
        (br $up)
      )
    )

    (i32.store16 (i32.add (global.get $ASTAR_HEAP_NODE) (i32.shl (local.get $i) (i32.const 1))) (local.get $node))
    (i32.store   (i32.add (global.get $ASTAR_HEAP_F)    (i32.shl (local.get $i) (i32.const 2))) (local.get $f))
  )

  (func $astar_heap_pop (result i32)
    (local $top i32)
    (local $len i32)
    (local $last_node i32)
    (local $last_f i32)
    (local $i i32)
    (local $left i32)
    (local $right i32)
    (local $best i32)
    (local $best_f i32)
    (local $rf i32)
    (local $bnode i32)

    (local.set $top (i32.load16_u (global.get $ASTAR_HEAP_NODE)))
    (local.set $len (i32.sub (global.get $astar_heap_len) (i32.const 1)))
    (global.set $astar_heap_len (local.get $len))

    (if (i32.gt_s (local.get $len) (i32.const 0))
      (then
        (local.set $last_node (i32.load16_u (i32.add (global.get $ASTAR_HEAP_NODE) (i32.shl (local.get $len) (i32.const 1)))))
        (local.set $last_f    (i32.load     (i32.add (global.get $ASTAR_HEAP_F)    (i32.shl (local.get $len) (i32.const 2)))))
        (local.set $i (i32.const 0))

        (block $done
          (loop $down
            (local.set $left (i32.add (i32.shl (local.get $i) (i32.const 1)) (i32.const 1)))
            (br_if $done (i32.ge_s (local.get $left) (local.get $len)))

            (local.set $best (local.get $left))
            (local.set $best_f (i32.load (i32.add (global.get $ASTAR_HEAP_F) (i32.shl (local.get $left) (i32.const 2)))))

            (local.set $right (i32.add (local.get $left) (i32.const 1)))
            (if (i32.lt_s (local.get $right) (local.get $len))
              (then
                (local.set $rf (i32.load (i32.add (global.get $ASTAR_HEAP_F) (i32.shl (local.get $right) (i32.const 2)))))
                (if (i32.lt_s (local.get $rf) (local.get $best_f))
                  (then
                    (local.set $best (local.get $right))
                    (local.set $best_f (local.get $rf))
                  )
                )
              )
            )

            (br_if $done (i32.le_s (local.get $last_f) (local.get $best_f)))

            (local.set $bnode (i32.load16_u (i32.add (global.get $ASTAR_HEAP_NODE) (i32.shl (local.get $best) (i32.const 1)))))
            (i32.store16 (i32.add (global.get $ASTAR_HEAP_NODE) (i32.shl (local.get $i) (i32.const 1))) (local.get $bnode))
            (i32.store   (i32.add (global.get $ASTAR_HEAP_F)    (i32.shl (local.get $i) (i32.const 2))) (local.get $best_f))
            (local.set $i (local.get $best))
            (br $down)
          )
        )

        (i32.store16 (i32.add (global.get $ASTAR_HEAP_NODE) (i32.shl (local.get $i) (i32.const 1))) (local.get $last_node))
        (i32.store   (i32.add (global.get $ASTAR_HEAP_F)    (i32.shl (local.get $i) (i32.const 2))) (local.get $last_f))
      )
    )

    (local.get $top)
  )

  ;; Run A* from (sx, sy) to (gx, gy), writing steps into out_buf_base (stride 8: x, y, step_cost, cum_cost).
  ;; Returns step count (>= 0) on success, or -1 if unreachable.
  (func $astar_find_path
    (param $sx i32)
    (param $sy i32)
    (param $gx i32)
    (param $gy i32)
    (param $out_buf i32)
    (result i32)

    (local $start_idx i32)
    (local $goal_idx i32)
    (local $curr i32)
    (local $cx i32)
    (local $cy i32)
    (local $curr_g i32)
    (local $dir i32)
    (local $dx i32)
    (local $dy i32)
    (local $nx i32)
    (local $ny i32)
    (local $nidx i32)
    (local $nstate i32)
    (local $base_cost i32)
    (local $step_cost i32)
    (local $new_g i32)
    (local $old_g i32)
    (local $speed i32)
    (local $found i32)
    (local $rev_len i32)
    (local $i i32)
    (local $node i32)
    (local $prev_g i32)
    (local $node_g i32)
    (local $out_addr i32)

    (if (i32.eqz (call $world_in_bounds (local.get $sx) (local.get $sy)))
      (then (return (i32.const -1)))
    )
    (if (i32.eqz (call $world_is_tile_free (local.get $gx) (local.get $gy)))
      (then (return (i32.const -1)))
    )
    ;; Do not leak unseen map layout by pathing into unexplored fog
    (if (i32.eq (call $world_tile_vis (local.get $gx) (local.get $gy)) (global.get $VIS_UNSEEN))
      (then (return (i32.const -1)))
    )
    (if (i32.and (i32.eq (local.get $sx) (local.get $gx)) (i32.eq (local.get $sy) (local.get $gy)))
      (then (return (i32.const 0)))
    )

    (local.set $speed (i32.load (global.get $HDR_PLAYER_SPEED)))
    (if (i32.le_s (local.get $speed) (i32.const 0))
      (then (local.set $speed (global.get $DEFAULT_SPEED)))
    )

    ;; Reset node visited states & heap
    (memory.fill (global.get $ASTAR_STATE_BASE) (i32.const 0) (global.get $WORLD_TILES))
    (global.set $astar_heap_len (i32.const 0))

    (local.set $start_idx (i32.add (i32.mul (local.get $sy) (global.get $WORLD_W)) (local.get $sx)))
    (local.set $goal_idx  (i32.add (i32.mul (local.get $gy) (global.get $WORLD_W)) (local.get $gx)))

    ;; Seed open set with start_idx
    (i32.store8  (i32.add (global.get $ASTAR_STATE_BASE)  (local.get $start_idx)) (i32.const 1))
    (i32.store   (i32.add (global.get $ASTAR_G_BASE)      (i32.shl (local.get $start_idx) (i32.const 2))) (i32.const 0))
    (i32.store16 (i32.add (global.get $ASTAR_PARENT_BASE) (i32.shl (local.get $start_idx) (i32.const 1))) (i32.const -1))
    (call $astar_heap_push
      (local.get $start_idx)
      (call $astar_heuristic (local.get $sx) (local.get $sy) (local.get $gx) (local.get $gy))
    )

    (local.set $found (i32.const 0))

    ;; Main A* search loop
    (block $search_done
      (loop $search_loop
        (br_if $search_done (i32.eqz (global.get $astar_heap_len)))

        (local.set $curr (call $astar_heap_pop))

        ;; Skip duplicate heap entry if already closed
        (if (i32.eq (i32.load8_u (i32.add (global.get $ASTAR_STATE_BASE) (local.get $curr))) (i32.const 2))
          (then (br $search_loop))
        )

        (if (i32.eq (local.get $curr) (local.get $goal_idx))
          (then
            (local.set $found (i32.const 1))
            (br $search_done)
          )
        )

        ;; Mark closed
        (i32.store8 (i32.add (global.get $ASTAR_STATE_BASE) (local.get $curr)) (i32.const 2))

        (local.set $cx (i32.rem_u (local.get $curr) (global.get $WORLD_W)))
        (local.set $cy (i32.div_u (local.get $curr) (global.get $WORLD_W)))
        (local.set $curr_g (i32.load (i32.add (global.get $ASTAR_G_BASE) (i32.shl (local.get $curr) (i32.const 2)))))

        ;; Expand 8 neighbors
        (local.set $dir (i32.const 0))
        (block $dir_done
          (loop $dir_loop
            (br_if $dir_done (i32.ge_u (local.get $dir) (i32.const 8)))

            (local.set $dx (call $astar_dir_dx (local.get $dir)))
            (local.set $dy (call $astar_dir_dy (local.get $dir)))
            (local.set $nx (i32.add (local.get $cx) (local.get $dx)))
            (local.set $ny (i32.add (local.get $cy) (local.get $dy)))

            (block $skip_neighbor
              (br_if $skip_neighbor (i32.eqz (call $world_is_tile_free (local.get $nx) (local.get $ny))))
              (br_if $skip_neighbor (i32.eq (call $world_tile_vis (local.get $nx) (local.get $ny)) (global.get $VIS_UNSEEN)))
              (local.set $base_cost (call $world_move_cost (local.get $nx) (local.get $ny)))
              (br_if $skip_neighbor (i32.eqz (local.get $base_cost)))

              ;; Diagonal corner-cutting check: both orthogonal neighbors must be passable
              (if (i32.ge_u (local.get $dir) (i32.const 4))
                (then
                  (br_if $skip_neighbor (i32.eqz (call $world_is_passable (local.get $nx) (local.get $cy))))
                  (br_if $skip_neighbor (i32.eqz (call $world_is_passable (local.get $cx) (local.get $ny))))
                  (local.set $step_cost (i32.div_u (i32.mul (local.get $base_cost) (i32.const 141)) (i32.const 100)))
                )
                (else
                  (local.set $step_cost (local.get $base_cost))
                )
              )

              ;; Apply actor speed scaling: (step_cost * 100) / speed
              (local.set $step_cost (i32.div_u (i32.mul (local.get $step_cost) (i32.const 100)) (local.get $speed)))
              (if (i32.lt_s (local.get $step_cost) (i32.const 1))
                (then (local.set $step_cost (i32.const 1)))
              )

              (local.set $nidx (i32.add (i32.mul (local.get $ny) (global.get $WORLD_W)) (local.get $nx)))
              (local.set $nstate (i32.load8_u (i32.add (global.get $ASTAR_STATE_BASE) (local.get $nidx))))
              (br_if $skip_neighbor (i32.eq (local.get $nstate) (i32.const 2)))

              (local.set $new_g (i32.add (local.get $curr_g) (local.get $step_cost)))

              (if (i32.eq (local.get $nstate) (i32.const 1))
                (then
                  (local.set $old_g (i32.load (i32.add (global.get $ASTAR_G_BASE) (i32.shl (local.get $nidx) (i32.const 2)))))
                  (br_if $skip_neighbor (i32.ge_s (local.get $new_g) (local.get $old_g)))
                )
              )

              ;; Record better path to neighbor
              (i32.store8  (i32.add (global.get $ASTAR_STATE_BASE)  (local.get $nidx)) (i32.const 1))
              (i32.store   (i32.add (global.get $ASTAR_G_BASE)      (i32.shl (local.get $nidx) (i32.const 2))) (local.get $new_g))
              (i32.store16 (i32.add (global.get $ASTAR_PARENT_BASE) (i32.shl (local.get $nidx) (i32.const 1))) (local.get $curr))

              (call $astar_heap_push
                (local.get $nidx)
                (i32.add
                  (local.get $new_g)
                  (call $astar_heuristic (local.get $nx) (local.get $ny) (local.get $gx) (local.get $gy))
                )
              )
            )

            (local.set $dir (i32.add (local.get $dir) (i32.const 1)))
            (br $dir_loop)
          )
        )

        (br $search_loop)
      )
    )

    (if (i32.eqz (local.get $found))
      (then (return (i32.const -1)))
    )

    ;; Trace parent pointers backward from goal -> start into ASTAR_REV_BUF
    (local.set $rev_len (i32.const 0))
    (local.set $node (local.get $goal_idx))
    (block $trace_done
      (loop $trace_loop
        (br_if $trace_done (i32.eq (local.get $node) (local.get $start_idx)))
        (br_if $trace_done (i32.ge_u (local.get $rev_len) (global.get $PATH_MAX_STEPS)))
        (i32.store16
          (i32.add (global.get $ASTAR_REV_BUF) (i32.shl (local.get $rev_len) (i32.const 1)))
          (local.get $node)
        )
        (local.set $rev_len (i32.add (local.get $rev_len) (i32.const 1)))
        (local.set $node (i32.load16_s (i32.add (global.get $ASTAR_PARENT_BASE) (i32.shl (local.get $node) (i32.const 1)))))
        (br_if $trace_done (i32.lt_s (local.get $node) (i32.const 0)))
        (br $trace_loop)
      )
    )

    ;; Write reversed sequence forward into out_buf (step 0 = first tile after player)
    (local.set $prev_g (i32.const 0))
    (local.set $i (i32.const 0))
    (block $write_done
      (loop $write_loop
        (br_if $write_done (i32.ge_u (local.get $i) (local.get $rev_len)))

        (local.set $node
          (i32.load16_u
            (i32.add
              (global.get $ASTAR_REV_BUF)
              (i32.shl (i32.sub (i32.sub (local.get $rev_len) (i32.const 1)) (local.get $i)) (i32.const 1))
            )
          )
        )
        (local.set $nx (i32.rem_u (local.get $node) (global.get $WORLD_W)))
        (local.set $ny (i32.div_u (local.get $node) (global.get $WORLD_W)))
        (local.set $node_g (i32.load (i32.add (global.get $ASTAR_G_BASE) (i32.shl (local.get $node) (i32.const 2)))))
        (local.set $step_cost (i32.sub (local.get $node_g) (local.get $prev_g)))
        (local.set $prev_g (local.get $node_g))

        (local.set $out_addr
          (i32.add
            (local.get $out_buf)
            (i32.mul (local.get $i) (global.get $PATH_STEP_STRIDE))
          )
        )
        (i32.store16 (i32.add (local.get $out_addr) (global.get $PSTEP_OFF_X))         (local.get $nx))
        (i32.store16 (i32.add (local.get $out_addr) (global.get $PSTEP_OFF_Y))         (local.get $ny))
        (i32.store16 (i32.add (local.get $out_addr) (global.get $PSTEP_OFF_STEP_COST)) (local.get $step_cost))
        (i32.store16 (i32.add (local.get $out_addr) (global.get $PSTEP_OFF_CUM_COST))
          (call $min_i32 (local.get $node_g) (i32.const 32767))
        )

        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $write_loop)
      )
    )

    (local.get $rev_len)
  )
