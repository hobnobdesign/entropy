  ;; Deterministic math & seeded PRNG (xorshift32).

  (func $abs_i32 (param $v i32) (result i32)
    (if (result i32) (i32.lt_s (local.get $v) (i32.const 0))
      (then (i32.sub (i32.const 0) (local.get $v)))
      (else (local.get $v))
    )
  )

  (func $min_i32 (param $a i32) (param $b i32) (result i32)
    (select (local.get $a) (local.get $b) (i32.lt_s (local.get $a) (local.get $b)))
  )

  (func $max_i32 (param $a i32) (param $b i32) (result i32)
    (select (local.get $a) (local.get $b) (i32.gt_s (local.get $a) (local.get $b)))
  )

  (func $clamp_i32 (param $v i32) (param $lo i32) (param $hi i32) (result i32)
    (call $min_i32 (call $max_i32 (local.get $v) (local.get $lo)) (local.get $hi))
  )

  ;; xorshift32 operating on HDR_RNG_STATE in Page 0.
  (func $rng_next (export "rng_next") (result i32)
    (local $x i32)
    (local.set $x (i32.load (global.get $HDR_RNG_STATE)))
    (if (i32.eqz (local.get $x))
      (then (local.set $x (i32.const -1831433054))) ;; 0x92D68CA2 non-zero fallback
    )
    (local.set $x (i32.xor (local.get $x) (i32.shl (local.get $x) (i32.const 13))))
    (local.set $x (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 17))))
    (local.set $x (i32.xor (local.get $x) (i32.shl (local.get $x) (i32.const 5))))
    (i32.store (global.get $HDR_RNG_STATE) (local.get $x))
    (local.get $x)
  )
