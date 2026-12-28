import { LAYOUT } from "./generated_layout.js";

export const ISO = Object.freeze({
  TILE_W: 64.0,
  TILE_H: 32.0,
  HALF_W: 32.0,
  HALF_H: 16.0,
  ELEV_H: 26.0,
});

// ---------------------------------------------------------------------------
// Pass 1 (Opaque World) + Pass 1.5 (X-Ray Behind-Wall/Tree Silhouette Pass)
//   Sprites: 0=Tile, 1=Player(+Held Weapon & Backpack), 2=Cursor(Corner Brackets),
//            3=Wall, 4=Tree, 5=PathMarker(Dot/TurnRing/Goal), 6=Enemy(+HP bar),
//            7=LootDrop, 8=SoundPing, 9=Corpse(+Unlooted Glint)
// ---------------------------------------------------------------------------
const WORLD_VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aQuad;
layout(location = 1) in vec4 aTransform; // world_x, world_y, layer_z, sprite_id
layout(location = 2) in vec4 aColorVis;  // r, g, b, vis

uniform vec2 uViewport;
uniform vec3 uCamera; // camX, camY, zoom
uniform vec3 uIso;    // halfW, halfH, elevH

out vec2 vLocal;
out vec3 vColor;
out float vVis;
out float vSprite;
out float vElev;
out vec2 vWorldPos;

void main() {
  float wx = aTransform.x;
  float wy = aTransform.y;
  float lz = aTransform.z;
  float sprite = aTransform.w;

  float elev = floor(lz + 0.001);
  float subZ = lz - elev;
  float elevPx = (elev - 1.0) * 6.5;

  float px = (wx - wy) * uIso.x;
  float py = (wx + wy) * uIso.y - elevPx;

  vec2 size = vec2(uIso.x * 2.0, uIso.y * 2.0);
  vec2 offset = vec2(0.0, 0.0);

  if (sprite < 0.5) {
    // 0: Terrain tile with 2.5D beveled earth/rock skirt when elevated (elev > 0)!
    if (elev > 0.5) {
      size = vec2(uIso.x * 2.0, uIso.y * 2.72);
      offset = vec2(0.0, uIso.y * 0.36);
    }
  } else if (sprite > 0.5 && sprite < 1.5) {
    // 1: Player (extra width so held spears, rifles, crossbows & backpack render cleanly)
    float hop = max(0.0, subZ - 0.45) * uIso.z;
    size = vec2(uIso.x * 1.48, uIso.y * 2.65);
    offset = vec2(0.0, -uIso.y * 0.92 - hop);
  } else if (sprite > 2.5 && sprite < 3.5) {
    // 3: Stone Wall Block
    size = vec2(uIso.x * 2.0, uIso.y * 4.0);
    offset = vec2(0.0, -uIso.y);
  } else if (sprite > 3.5 && sprite < 4.5) {
    // 4: Pine Tree
    size = vec2(uIso.x * 1.65, uIso.y * 4.2);
    offset = vec2(0.0, -uIso.y * 1.15);
  } else if (sprite > 4.5 && sprite < 5.5) {
    // 5: Grounded Path Step / Turn Boundary / Destination Marker
    size = vec2(uIso.x * 1.85, uIso.y * 1.85);
  } else if (sprite > 5.5 && sprite < 6.5) {
    // 6: Armed Hostile Raider + Visually Held Weapon + HP bar
    float hop = max(0.0, subZ - 0.45) * uIso.z;
    size = vec2(uIso.x * 1.48, uIso.y * 2.85);
    offset = vec2(0.0, -uIso.y * 0.96 - hop);
  } else if (sprite > 6.5 && sprite < 7.5) {
    // 7: Ground Loot Satchel/Crate
    size = vec2(uIso.x * 0.92, uIso.y * 1.20);
    offset = vec2(0.0, -uIso.y * 0.18);
  } else if (sprite > 7.5 && sprite < 8.5) {
    // 8: Behind-Wall Sound Ping Ring
    size = vec2(uIso.x * 1.45, uIso.y * 1.75);
    offset = vec2(0.0, -uIso.y * 0.35);
  } else if (sprite > 8.5 && sprite < 9.5) {
    // 9: Species-Accurate Fallen Corpse / Carcass in Blood Pool
    size = vec2(uIso.x * 1.75, uIso.y * 1.75);
    offset = vec2(0.0, -uIso.y * 0.08);
  } else if (sprite > 9.5 && sprite < 10.5) {
    // 10: Hostile Predator (0=Wolf, 1=Boar, 2=Grizzly Bear)
    float hop = max(0.0, subZ - 0.45) * uIso.z;
    float sub = floor(aColorVis.a);
    float scale = (sub > 1.5) ? 1.26 : ((sub > 0.5) ? 0.96 : 0.94);
    size = vec2(uIso.x * 1.42 * scale, uIso.y * 2.25 * scale);
    offset = vec2(0.0, -uIso.y * (0.58 * scale) - hop);
  } else if (sprite > 10.5 && sprite < 11.5) {
    // 11: Non-Hostile Wildlife (0=Deer, 1=Wild Hare, 2=Wild Bison)
    float hop = max(0.0, subZ - 0.45) * uIso.z;
    float sub = floor(aColorVis.a);
    float scale = (sub > 1.5) ? 1.28 : ((sub > 0.5) ? 0.64 : 1.05);
    size = vec2(uIso.x * 1.40 * scale, uIso.y * 2.35 * scale);
    offset = vec2(0.0, -uIso.y * (0.64 * scale) - hop);
  } else if (sprite > 11.5) {
    // 12: Lit Campfire (warm flickering flames & hearth stones)
    size = vec2(uIso.x * 1.45, uIso.y * 2.20);
    offset = vec2(0.0, -uIso.y * 0.45);
  }

  vec2 worldPx = vec2(px, py) + offset + aQuad * size;
  vec2 screenRel = (worldPx - uCamera.xy) * uCamera.z;

  vec2 ndc;
  ndc.x = screenRel.x / (uViewport.x * 0.5);
  ndc.y = -screenRel.y / (uViewport.y * 0.5);

  float depth = 0.5 - ((wx + wy) * 0.002 + subZ * 0.0008 + elev * 0.00004);

  gl_Position = vec4(ndc, depth, 1.0);
  vLocal = aQuad * 2.0;
  vColor = aColorVis.rgb;
  vVis = aColorVis.a;
  vSprite = sprite;
  vElev = elev;
  vWorldPos = vec2(wx, wy);
}
`;

const WORLD_FRAG_SRC = `#version 300 es
precision highp float;

uniform float uXray;
uniform float uTime;
uniform float uAiming;
uniform vec4  uDayTint;    // r, g, b, ambient brightness (0.32 night .. 1.0 day)
uniform vec4  uTorchLight; // wx, wy, radius, active(0/1)
uniform vec4  uFireLight;  // wx, wy, radius, active(0/1)

in vec2 vLocal;
in vec3 vColor;
in float vVis;
in float vSprite;
in float vElev;
in vec2 vWorldPos;

out vec4 outColor;

vec3 applyFogTint(vec3 col, float vis) {
  if (vis > 0.75) return col;
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  vec3 muted = mix(vec3(luma), col, 0.40);
  return muted * vec3(0.38, 0.44, 0.54);
}

vec3 applyDayNightLight(vec3 col, vec2 wpos) {
  vec3 lit = col * uDayTint.rgb * uDayTint.a;
  float flick = 0.92 + 0.08 * sin(uTime * 11.0 + wpos.x * 2.1 + wpos.y * 1.7);
  float warm = 0.0;
  if (uTorchLight.w > 0.5) {
    float d = length(wpos - uTorchLight.xy);
    warm = max(warm, clamp(1.0 - d / max(0.5, uTorchLight.z), 0.0, 1.0));
  }
  if (uFireLight.w > 0.5) {
    float d = length(wpos - uFireLight.xy);
    warm = max(warm, clamp(1.0 - d / max(0.5, uFireLight.z), 0.0, 1.0));
  }
  if (warm > 0.01) {
    // Warm amber firelight lifts shadows and casts cozy golden glow at night!
    vec3 fireCol = col * vec3(1.18, 0.96, 0.74) * flick;
    lit = mix(lit, max(lit, fireCol), pow(warm, 0.85) * 0.95);
  }
  return lit;
}

float sdSeg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0.0, 1.0);
  return length(pa - ba * h);
}

void main() {
  if (vVis <= 0.01) discard;

  vec3 col = vColor;
  float alpha = 1.0;
  float scan = 0.82 + 0.18 * sin(gl_FragCoord.y * 1.4 - uTime * 5.0);

  if (vSprite < 0.5) {
    // 0: SPRITE_TILE_DIAMOND (with 2.5D earth/rock side skirts for raised Hills & Plains!)
    if (vElev > 0.5) {
      // Top diamond lives in y in [-1.0, +0.47], earth cliff skirt extends below to +1.0
      float ty = (vLocal.y + 0.265) / 0.735;
      float dTop = abs(vLocal.x) + abs(ty);
      float skirtTop = 0.47 - abs(vLocal.x) * 0.735;
      float skirtBot = skirtTop + 0.52;
      if (dTop <= 1.0) {
        float edge = smoothstep(0.90, 1.0, dTop);
        col = mix(col, col * 0.68, edge);
      } else if (vLocal.y >= skirtTop && vLocal.y <= skirtBot) {
        vec3 earth = (vElev > 2.5) ? vec3(0.38, 0.40, 0.42) : vec3(0.30, 0.23, 0.17);
        col = earth * (vLocal.x < 0.0 ? 0.92 : 0.64);
      } else {
        discard;
      }
    } else {
      float d = abs(vLocal.x) + abs(vLocal.y);
      if (d > 1.0) discard;
      float edge = smoothstep(0.91, 1.0, d);
      col = mix(col, col * 0.62, edge);
    }
    col = applyFogTint(col, vVis);

  } else if (vSprite < 1.5) {
    // 1: SPRITE_ACTOR_MARKER (Player + Visually Held Weapon + Backpack)
    vec2 p = vLocal;
    int gear = max(0, int(vVis + 0.5) - 1);
    int meleeVis = gear & 7;
    int rangedVis = (gear >> 3) & 7;
    int hasBackpack = (gear >> 6) & 1;

    vec2 bp = vec2(p.x * 1.52, p.y);
    vec2 hp = vec2(bp.x * 1.85, (bp.y + 0.52) * 2.6);
    float head = dot(hp, hp);
    float body = abs(bp.x) * 1.55 + abs(bp.y - 0.08) * 1.08;
    bool inHead = (head < 0.30);
    bool inBody = (body < 0.72 && bp.y > -0.35 && bp.y < 0.78);
    bool inPack = (hasBackpack > 0) &&
                  (p.x > -0.60 && p.x < -0.22 && p.y > -0.20 && p.y < 0.42);

    bool showRanged = (rangedVis > 0) && (uAiming > 0.5 || meleeVis == 0);
    bool inWepMetal = false;
    bool inWepWood = false;
    bool inTorchFlame = false;

    if (showRanged) {
      if (rangedVis == 1) {
        float stock = sdSeg(p, vec2(0.18, 0.14), vec2(0.76, -0.06));
        float bow   = sdSeg(p, vec2(0.46, -0.34), vec2(0.68, 0.24));
        float bolt  = sdSeg(p, vec2(0.56, 0.01), vec2(0.86, -0.10));
        inWepWood  = (stock < 0.075 || bow < 0.055);
        inWepMetal = (bolt < 0.042);
      } else {
        float stock  = sdSeg(p, vec2(0.14, 0.18), vec2(0.42, 0.06));
        float barrel = sdSeg(p, vec2(0.36, 0.08), vec2(0.92, -0.18));
        inWepWood  = (stock < 0.075);
        inWepMetal = (barrel < 0.055);
      }
    } else if (meleeVis == 1) {
      float grip  = sdSeg(p, vec2(0.24, 0.20), vec2(0.40, 0.12));
      float blade = sdSeg(p, vec2(0.40, 0.12), vec2(0.68, -0.14));
      inWepWood  = (grip < 0.055);
      inWepMetal = (blade < 0.060);
    } else if (meleeVis == 2) {
      float pipe = sdSeg(p, vec2(0.22, 0.30), vec2(0.78, -0.34));
      inWepWood  = (pipe < 0.070);
      inWepMetal = (pipe < 0.038);
    } else if (meleeVis == 3) {
      float shaft = sdSeg(p, vec2(0.28, 0.72), vec2(0.64, -0.56));
      float tip   = sdSeg(p, vec2(0.64, -0.56), vec2(0.76, -0.94));
      inWepWood  = (shaft < 0.055);
      inWepMetal = (tip < 0.075);
    } else if (meleeVis == 4) {
      float grip  = sdSeg(p, vec2(0.24, 0.22), vec2(0.42, 0.10));
      float blade = sdSeg(p, vec2(0.44, 0.06), vec2(0.76, -0.26));
      inWepWood  = (grip < 0.055);
      inWepMetal = (blade < 0.115);
    } else if (meleeVis == 5) {
      // Lit Torch held in hand!
      float handle = sdSeg(p, vec2(0.26, 0.30), vec2(0.56, -0.24));
      float sway = sin(uTime * 13.0) * 0.05;
      float flame = length(vec2((p.x - 0.58 - sway) * 1.15, (p.y + 0.38) * 0.85));
      inWepWood = (handle < 0.068);
      inTorchFlame = (flame < 0.19);
    }

    if (uXray > 0.5) {
      if (!inHead && !inBody && !inPack && !inWepMetal && !inWepWood && !inTorchFlame) discard;
      col = mix(vec3(0.25, 0.92, 1.0), vec3(0.88, 1.0, 1.0), (inWepMetal || inWepWood || inTorchFlame) ? 0.65 : 0.25) * scan;
      alpha = 0.65;
    } else {
      vec2 sp = vec2(bp.x * 1.45, (bp.y - 0.78) * 3.8);
      if (inTorchFlame) {
        float core = length(p - vec2(0.58, -0.34));
        col = mix(vec3(1.0, 0.95, 0.50), vec3(1.0, 0.45, 0.10), clamp(core * 5.5, 0.0, 1.0));
      } else if (inWepMetal) {
        col = (meleeVis == 2 && !showRanged) ? vec3(0.76, 0.45, 0.32) : vec3(0.86, 0.93, 0.98);
      } else if (inWepWood) {
        col = (meleeVis == 2 && !showRanged) ? vec3(0.56, 0.30, 0.20) : vec3(0.64, 0.43, 0.24);
      } else if (inHead) {
        float shade = 1.08 - bp.x * 0.25 - (bp.y + 0.52) * 0.2;
        col = vec3(0.92, 0.96, 1.0) * shade;
      } else if (inBody) {
        float shade = 1.0 - bp.x * 0.28 - bp.y * 0.18;
        float rim = smoothstep(0.56, 0.72, body);
        col = mix(col * shade, vec3(0.95, 1.0, 1.0), rim * 0.25);
      } else if (inPack) {
        bool strap = (p.y > 0.02 && p.y < 0.12);
        col = strap ? vec3(0.82, 0.68, 0.42) : vec3(0.58, 0.45, 0.27);
      } else if (dot(sp, sp) < 0.45) {
        col = vec3(0.04, 0.06, 0.08);
      } else {
        discard;
      }
    }

  } else if (vSprite < 2.5) {
    // 2: SPRITE_CURSOR_RING — grounded tactical corner brackets + subtle soft tile projection
    float d = abs(vLocal.x) + abs(vLocal.y);
    if (d > 1.0) discard;
    bool inBracket = (d > 0.84) && (abs(vLocal.x) > 0.52 || abs(vLocal.y) > 0.52);
    if (inBracket) {
      float pulse = 0.85 + 0.15 * sin(uTime * 5.0);
      col = mix(col, vec3(1.0), 0.22);
      alpha = 0.82 * pulse;
    } else {
      // Soft atmospheric ground wash so cursor feels projected onto the soil
      alpha = 0.13 * smoothstep(0.0, 1.0, d);
    }

  } else if (vSprite < 3.5) {
    // 3: SPRITE_WALL_BLOCK
    float x = vLocal.x;
    float y = vLocal.y;
    float topD = abs(x) + abs((y + 0.5) * 2.0);
    float yTop = -0.5 * abs(x);
    float yBot = yTop + 1.0;

    if (topD <= 1.0) {
      float rim = smoothstep(0.86, 1.0, topD);
      col = mix(col * 1.16, col * 0.85, rim);
    } else if (y >= yTop && y <= yBot) {
      float band = step(0.90, fract((y - yTop) * 3.0));
      if (x < 0.0) col = mix(col * 0.84, col * 0.68, band);
      else         col = mix(col * 0.60, col * 0.46, band);
      if (abs(x) < 0.04) col *= 1.08;
    } else {
      discard;
    }
    col = applyFogTint(col, vVis);

  } else if (vSprite < 4.5) {
    // 4: SPRITE_TREE
    float x = vLocal.x;
    float y = vLocal.y;
    float t1 = (y + 0.95) / 1.00;
    bool inTop = (y >= -0.95 && y <= 0.05 && abs(x) <= t1 * 0.62);
    float t2 = (y + 0.45) / 0.93;
    bool inBot = (y >= -0.45 && y <= 0.48 && abs(x) <= t2 * 0.85);
    bool inTrunk = (y >= 0.42 && y <= 0.82 && abs(x) <= 0.14);
    vec2 sp = vec2(x * 1.15, (y - 0.82) * 3.8);
    bool inShadow = (dot(sp, sp) < 0.55);

    if (inTop)        col = col * ((x < 0.0 ? 1.14 : 0.78) * (1.05 - t1 * 0.18));
    else if (inBot)   col = col * ((x < 0.0 ? 0.96 : 0.66) * (1.02 - t2 * 0.16));
    else if (inTrunk) col = vec3(0.34, 0.23, 0.15) * (x < 0.0 ? 1.05 : 0.75);
    else if (inShadow) col = vec3(0.05, 0.09, 0.06);
    else discard;
    col = applyFogTint(col, vVis);

  } else if (vSprite < 5.5) {
    // 5: SPRITE_PATH_PIP — subtle grounded step dot (vis=1), turn-boundary ring (vis=2), destination reticle (vis=3)
    float d = abs(vLocal.x) + abs(vLocal.y);
    if (vVis < 1.5) {
      // Understated grounded waypoint dot (blends cleanly with ground chevrons)
      if (d > 0.22) discard;
      alpha = 0.52 * (1.0 - smoothstep(0.10, 0.22, d));
      col = mix(col, vec3(1.0), 0.25);
    } else if (vVis < 2.5) {
      // Turn-boundary ground diamond ring: shows exact tile where Turn 1 pauses!
      if (d > 0.62 || d < 0.44) discard;
      float pulse = 0.80 + 0.20 * sin(uTime * 4.0);
      col = mix(col, vec3(1.0, 0.95, 0.78), 0.35);
      alpha = 0.82 * pulse;
    } else {
      // Destination grounded reticle: crisp inner ring + gentle center dot
      bool ring = (d >= 0.36 && d <= 0.50);
      bool dotC = (d <= 0.14);
      if (!ring && !dotC) discard;
      col = mix(col, vec3(1.0), 0.30);
      alpha = ring ? 0.78 : 0.85;
    }

  } else if (vSprite < 6.5) {
    // 6: SPRITE_ENEMY_MARKER — Armed Raider + Held Weapon + Overhead HP Bar
    vec2 p = vLocal;
    int gear = int(floor(vVis));
    int meleeVis = gear & 7;
    int rangedVis = (gear >> 3) & 7;
    float hpRatio = clamp((fract(vVis) - 0.02) / 0.96, 0.0, 1.0);

    vec2 bp = vec2(p.x * 1.48, p.y);
    vec2 hp = vec2(bp.x * 1.90, (bp.y + 0.42) * 2.8);
    float head = dot(hp, hp);
    float body = abs(bp.x) * 1.32 + abs(bp.y - 0.16) * 1.02;
    bool inHead = (head < 0.28);
    bool inBody = (body < 0.76 && bp.y > -0.26 && bp.y < 0.80);

    bool inWepMetal = false;
    bool inWepWood = false;
    if (rangedVis > 0) {
      if (rangedVis == 1) {
        // Scrap Crossbow in enemy hands
        float stock = sdSeg(p, vec2(0.16, 0.18), vec2(0.76, -0.02));
        float bow   = sdSeg(p, vec2(0.46, -0.30), vec2(0.68, 0.28));
        float bolt  = sdSeg(p, vec2(0.54, 0.04), vec2(0.86, -0.06));
        inWepWood  = (stock < 0.075 || bow < 0.055);
        inWepMetal = (bolt < 0.042);
      } else {
        // Makeshift Rifle in enemy hands
        float stock  = sdSeg(p, vec2(0.12, 0.22), vec2(0.42, 0.10));
        float barrel = sdSeg(p, vec2(0.36, 0.12), vec2(0.92, -0.14));
        inWepWood  = (stock < 0.075);
        inWepMetal = (barrel < 0.055);
      }
    } else if (meleeVis == 1) {
      float grip  = sdSeg(p, vec2(0.22, 0.24), vec2(0.38, 0.16));
      float blade = sdSeg(p, vec2(0.38, 0.16), vec2(0.68, -0.10));
      inWepWood  = (grip < 0.055);
      inWepMetal = (blade < 0.060);
    } else if (meleeVis == 2) {
      float pipe = sdSeg(p, vec2(0.20, 0.34), vec2(0.78, -0.30));
      inWepWood  = (pipe < 0.070);
      inWepMetal = (pipe < 0.038);
    } else if (meleeVis == 3) {
      float shaft = sdSeg(p, vec2(0.26, 0.74), vec2(0.64, -0.52));
      float tip   = sdSeg(p, vec2(0.64, -0.52), vec2(0.76, -0.90));
      inWepWood  = (shaft < 0.055);
      inWepMetal = (tip < 0.075);
    } else if (meleeVis == 4) {
      float grip  = sdSeg(p, vec2(0.22, 0.26), vec2(0.40, 0.14));
      float blade = sdSeg(p, vec2(0.42, 0.10), vec2(0.76, -0.22));
      inWepWood  = (grip < 0.055);
      inWepMetal = (blade < 0.115);
    }

    if (uXray > 0.5) {
      if (!inHead && !inBody && !inWepMetal && !inWepWood) discard;
      col = mix(vec3(1.0, 0.28, 0.24), vec3(1.0, 0.80, 0.42), (inWepMetal || inWepWood) ? 0.65 : smoothstep(0.45, 0.78, body)) * scan;
      alpha = 0.66;
    } else if (p.y >= -0.96 && p.y <= -0.80 && abs(p.x) <= 0.54) {
      bool border = (p.y < -0.93 || p.y > -0.83 || abs(p.x) > 0.50);
      if (border) col = vec3(0.05, 0.05, 0.06);
      else {
        float barX = (p.x + 0.50) / 1.00;
        col = (barX <= hpRatio) ? mix(vec3(0.95, 0.22, 0.20), vec3(0.30, 0.92, 0.42), hpRatio) : vec3(0.18, 0.10, 0.12);
      }
    } else {
      vec2 sp = vec2(bp.x * 1.4, (bp.y - 0.80) * 4.0);
      if (inWepMetal) {
        col = (meleeVis == 2 && rangedVis == 0) ? vec3(0.76, 0.45, 0.32) : vec3(0.88, 0.94, 0.98);
      } else if (inWepWood) {
        col = (meleeVis == 2 && rangedVis == 0) ? vec3(0.56, 0.30, 0.20) : vec3(0.64, 0.43, 0.24);
      } else if (inHead) {
        if (abs(bp.y + 0.42) < 0.05 && abs(bp.x) < 0.18) col = vec3(1.0, 0.92, 0.45);
        else col = vec3(0.24, 0.18, 0.20) * (1.1 - bp.x * 0.3);
      } else if (inBody) {
        float shade = 1.0 - bp.x * 0.30 - bp.y * 0.18;
        float rim = smoothstep(0.60, 0.76, body);
        col = mix(col * shade, vec3(1.0, 0.82, 0.70), rim * 0.22);
      } else if (dot(sp, sp) < 0.48) {
        col = vec3(0.05, 0.03, 0.04);
      } else discard;
    }

  } else if (vSprite < 7.5) {
    // 7: SPRITE_LOOT_DROP — golden salvage crate (X-ray visible behind trees/walls!)
    vec2 p = vLocal;
    float box = max(abs(p.x) * 1.30, abs(p.y - 0.15) * 1.50);
    if (box > 0.74) discard;
    if (uXray > 0.5) {
      float rim = smoothstep(0.45, 0.74, box);
      col = mix(vec3(1.0, 0.82, 0.24), vec3(1.0, 0.98, 0.75), rim) * scan;
      alpha = 0.76;
    } else {
      if (box > 0.60) col = vec3(0.26, 0.18, 0.07);
      else {
        float clasp = (abs(p.x) < 0.15 && abs(p.y - 0.08) < 0.15) ? 1.0 : 0.0;
        float shade = (p.y < 0.05) ? 1.15 : 0.82;
        col = mix(col * shade, vec3(1.0, 0.96, 0.72), clasp);
      }
      col = applyFogTint(col, vVis);
    }

  } else if (vSprite < 8.5) {
    // 8: SPRITE_SOUND_PING — pulsing acoustic radar ring behind walls
    vec2 p = vLocal;
    float r = length(vec2(p.x, p.y * 1.35));
    float pulse = fract(uTime * 0.95);
    float ring1 = abs(r - (0.20 + pulse * 0.72));
    float ring2 = abs(r - (0.20 + fract(pulse + 0.5) * 0.72));
    float core = step(r, 0.20);
    if (ring1 > 0.09 && ring2 > 0.09 && core < 0.5) discard;
    float fade = (core > 0.5) ? 0.92 : (1.0 - r * 0.85);
    col = mix(vec3(1.0, 0.42, 0.18), vec3(1.0, 0.85, 0.42), core);
    alpha = clamp(fade, 0.25, 0.92);

  } else if (vSprite < 9.5) {
    // 9: SPRITE_CORPSE — Species-Accurate Fallen Body Sprawled in a Pool of Blood!
    vec2 p = vLocal;
    int code = int(floor(vVis));
    int kind = code >> 2;
    bool hasLoot = ((code >> 1) & 1) == 1;
    bool isVis = (code & 1) == 1;

    // Organic irregular crimson blood pool beneath the fallen body
    vec2 bp1 = vec2((p.x + 0.04) * 1.05, (p.y - 0.22) * 2.15);
    vec2 bp2 = vec2((p.x - 0.26) * 1.65, (p.y - 0.30) * 2.75);
    float pool = min(dot(bp1, bp1), dot(bp2, bp2));
    bool inPool = (pool < 0.62);

    bool inBody = false;
    bool inHead = false;
    bool inAccent = false;

    if (kind <= 3) {
      // Fallen Humanoid Raider: sprawled colored tunic, fallen dark helmet & outstretched limbs
      float torso = sdSeg(p, vec2(-0.34, 0.16), vec2(0.24, 0.24));
      float leg1  = sdSeg(p, vec2(-0.32, 0.18), vec2(-0.62, 0.38));
      float leg2  = sdSeg(p, vec2(-0.32, 0.14), vec2(-0.58, 0.02));
      float arm1  = sdSeg(p, vec2(0.14, 0.18),  vec2(0.32, -0.06));
      float head  = length(p - vec2(0.42, 0.24));
      inBody = (torso < 0.20 || leg1 < 0.085 || leg2 < 0.085 || arm1 < 0.075);
      inHead = (head < 0.16);
    } else if (kind == 4) {
      // Fallen Timber Wolf: grey sprawled quadruped + pointed ears + bushy tail
      float torso = sdSeg(p, vec2(-0.34, 0.18), vec2(0.26, 0.20));
      float tail  = sdSeg(p, vec2(-0.36, 0.18), vec2(-0.68, 0.32));
      float ear1  = sdSeg(p, vec2(0.38, 0.12),  vec2(0.46, -0.06));
      float head  = length(p - vec2(0.40, 0.20));
      inBody   = (torso < 0.17 || tail < 0.08 || ear1 < 0.055);
      inHead   = (head < 0.14);
      inAccent = (tail < 0.05 && p.x < -0.52);
    } else if (kind == 5) {
      // Fallen Feral Boar: stout bristled brown body + visible curved ivory tusks!
      float torso = length((p - vec2(-0.04, 0.20)) * vec2(1.0, 1.55));
      float tusk  = sdSeg(p, vec2(0.42, 0.22), vec2(0.64, 0.04));
      inBody   = (torso < 0.36);
      inHead   = (length(p - vec2(0.36, 0.22)) < 0.18);
      inAccent = (tusk < 0.058);
    } else if (kind == 6) {
      // Fallen Grizzly Bear: massive dark umber carcass + round ears!
      float torso = length((p - vec2(-0.06, 0.18)) * vec2(0.82, 1.35));
      float head  = length(p - vec2(0.46, 0.18));
      float ear   = length(p - vec2(0.46, -0.02));
      inBody   = (torso < 0.44 || ear < 0.09);
      inHead   = (head < 0.21);
      inAccent = (length(p - vec2(0.62, 0.22)) < 0.10);
    } else if (kind == 7) {
      // Fallen Forest Deer: fawn body + unmistakable branching tan antlers + white tail!
      float torso = sdSeg(p, vec2(-0.32, 0.22), vec2(0.22, 0.18));
      float neck  = sdSeg(p, vec2(0.20, 0.18),  vec2(0.40, 0.06));
      float ant1  = sdSeg(p, vec2(0.42, 0.02),  vec2(0.64, -0.26));
      float ant2  = sdSeg(p, vec2(0.42, 0.02),  vec2(0.34, -0.28));
      float tail  = length(p - vec2(-0.46, 0.22));
      inBody   = (torso < 0.16 || neck < 0.09);
      inHead   = (length(p - vec2(0.44, 0.06)) < 0.11);
      inAccent = (ant1 < 0.042 || ant2 < 0.042 || tail < 0.095);
    } else if (kind == 8) {
      // Fallen Wild Hare: small compact carcass + long upright ears + white tail!
      float torso = length((p - vec2(-0.02, 0.24)) * vec2(1.45, 2.0));
      float ear1  = sdSeg(p, vec2(0.18, 0.16), vec2(0.36, -0.10));
      float ear2  = sdSeg(p, vec2(0.22, 0.20), vec2(0.42, 0.02));
      float tail  = length(p - vec2(-0.28, 0.26));
      inBody   = (torso < 0.28 || ear1 < 0.05 || ear2 < 0.05);
      inAccent = (tail < 0.09);
    } else {
      // Fallen Wild Bison: huge shaggy dark carcass + curved ivory horns!
      float torso = length((p - vec2(-0.08, 0.18)) * vec2(0.80, 1.32));
      float head  = length(p - vec2(0.44, 0.20));
      float horn1 = sdSeg(p, vec2(0.46, 0.04), vec2(0.66, -0.16));
      float horn2 = sdSeg(p, vec2(0.40, 0.04), vec2(0.30, -0.18));
      inBody   = (torso < 0.44);
      inHead   = (head < 0.20);
      inAccent = (horn1 < 0.05 || horn2 < 0.05);
    }

    float pulse = 0.78 + 0.22 * sin(uTime * 4.5);
    float glint = abs(p.x - 0.05) * 4.0 + abs(p.y + 0.44) * 2.8;
    bool inGlint = hasLoot && isVis && (glint < 0.50 * pulse);

    if (uXray > 0.5) {
      if (!inBody && !inHead && !inGlint) discard;
      col = (inGlint ? vec3(1.0, 0.88, 0.30) : mix(col, vec3(0.95, 0.40, 0.35), 0.45)) * scan;
      alpha = inGlint ? 0.85 : 0.60;
    } else if (inGlint) {
      col = mix(vec3(1.0, 0.82, 0.22), vec3(1.0, 1.0, 0.82), 1.0 - glint);
    } else if (inAccent) {
      col = (kind == 7 && p.x < -0.25) ? vec3(0.96, 0.96, 0.92) : vec3(0.90, 0.86, 0.74);
      col = applyFogTint(col, isVis ? 1.0 : 0.40);
    } else if (inHead) {
      col = (kind <= 3) ? vec3(0.22, 0.18, 0.20) : col * 0.85;
      col = applyFogTint(col, isVis ? 1.0 : 0.40);
    } else if (inBody) {
      col = col * (0.88 - p.y * 0.22);
      col = applyFogTint(col, isVis ? 1.0 : 0.40);
    } else if (inPool) {
      float rim = smoothstep(0.38, 0.62, pool);
      col = mix(vec3(0.46, 0.04, 0.06), vec3(0.24, 0.02, 0.04), rim);
      alpha = 0.88;
      col = applyFogTint(col, isVis ? 1.0 : 0.40);
    } else {
      discard;
    }

  } else if (vSprite < 10.5) {
    // 10: SPRITE_ANIMAL_PREDATOR — 0=Timber Wolf, 1=Feral Boar, 2=Grizzly Bear
    vec2 p = vLocal;
    int sub = int(floor(vVis));
    float hpRatio = clamp((fract(vVis) - 0.02) / 0.96, 0.0, 1.0);

    bool inBody = false;
    bool inAccent = false;
    bool inEye = false;
    bool inLeg = false;

    if (sub == 0) {
      // Timber Wolf: sleek quadruped, pointed ears, bushy tail, glowing amber eye
      float torso = sdSeg(p, vec2(-0.34, 0.14), vec2(0.28, 0.06));
      float head  = length((p - vec2(0.46, -0.10)) * vec2(1.0, 1.35));
      float snout = sdSeg(p, vec2(0.48, -0.08), vec2(0.72, -0.02));
      float ear1  = sdSeg(p, vec2(0.38, -0.22), vec2(0.36, -0.44));
      float ear2  = sdSeg(p, vec2(0.48, -0.22), vec2(0.50, -0.42));
      float tail  = sdSeg(p, vec2(-0.42, 0.12), vec2(-0.78, -0.06));
      float leg1  = sdSeg(p, vec2(-0.28, 0.22), vec2(-0.36, 0.68));
      float leg2  = sdSeg(p, vec2(0.20, 0.16),  vec2(0.26, 0.68));
      inBody   = (torso < 0.24 || head < 0.20 || snout < 0.10 || ear1 < 0.065 || ear2 < 0.065 || tail < 0.10);
      inLeg    = (leg1 < 0.075 || leg2 < 0.075);
      inEye    = (length(p - vec2(0.52, -0.13)) < 0.055);
      inAccent = (tail < 0.065 && p.x < -0.56);
    } else if (sub == 1) {
      // Feral Boar: stout bristled body, low snout, curved ivory tusks
      float torso = length((p - vec2(-0.04, 0.16)) * vec2(0.95, 1.45));
      float head  = length((p - vec2(0.44, 0.14)) * vec2(1.15, 1.35));
      float tusk  = sdSeg(p, vec2(0.56, 0.18), vec2(0.76, -0.04));
      float crest = sdSeg(p, vec2(-0.30, -0.10), vec2(0.26, -0.16));
      float leg1  = sdSeg(p, vec2(-0.28, 0.34), vec2(-0.32, 0.72));
      float leg2  = sdSeg(p, vec2(0.22, 0.34),  vec2(0.28, 0.72));
      inBody   = (torso < 0.44 || head < 0.26 || crest < 0.09);
      inLeg    = (leg1 < 0.085 || leg2 < 0.085);
      inAccent = (tusk < 0.065);
      inEye    = (length(p - vec2(0.48, 0.06)) < 0.05);
    } else {
      // Grizzly Bear: massive hunched shoulders, broad head, round ears
      float torso = length((p - vec2(-0.06, 0.10)) * vec2(0.88, 1.15));
      float hump  = length((p - vec2(0.18, -0.10)) * vec2(1.15, 1.15));
      float head  = length((p - vec2(0.48, -0.06)) * vec2(1.10, 1.20));
      float ear1  = length(p - vec2(0.36, -0.32));
      float ear2  = length(p - vec2(0.56, -0.30));
      float leg1  = sdSeg(p, vec2(-0.36, 0.30), vec2(-0.40, 0.76));
      float leg2  = sdSeg(p, vec2(0.24, 0.26),  vec2(0.30, 0.76));
      inBody   = (torso < 0.48 || hump < 0.34 || head < 0.27 || ear1 < 0.10 || ear2 < 0.10);
      inLeg    = (leg1 < 0.13 || leg2 < 0.13);
      inAccent = (length((p - vec2(0.64, 0.02)) * vec2(1.4, 1.4)) < 0.14);
      inEye    = (length(p - vec2(0.54, -0.10)) < 0.045);
    }

    if (uXray > 0.5) {
      if (!inBody && !inLeg && !inAccent) discard;
      col = vec3(1.0, 0.48, 0.22) * scan;
      alpha = 0.65;
    } else if (p.y >= -0.94 && p.y <= -0.78 && abs(p.x) <= 0.50) {
      bool border = (p.y < -0.91 || p.y > -0.81 || abs(p.x) > 0.46);
      if (border) col = vec3(0.05, 0.05, 0.06);
      else {
        float barX = (p.x + 0.46) / 0.92;
        col = (barX <= hpRatio) ? mix(vec3(0.95, 0.30, 0.18), vec3(0.96, 0.68, 0.24), hpRatio) : vec3(0.18, 0.10, 0.12);
      }
    } else {
      vec2 sp = vec2(p.x * 1.15, (p.y - 0.74) * 3.8);
      if (inEye)         col = vec3(1.0, 0.85, 0.25);
      else if (inAccent) col = (sub == 1) ? vec3(0.95, 0.92, 0.82) : (sub == 0 ? vec3(0.84, 0.86, 0.88) : vec3(0.54, 0.38, 0.25));
      else if (inBody)   col = col * (1.06 - p.y * 0.32 - p.x * 0.12);
      else if (inLeg)    col = col * 0.62;
      else if (dot(sp, sp) < 0.48) col = vec3(0.05, 0.04, 0.04);
      else discard;
    }

  } else if (vSprite < 11.5) {
    // 11: SPRITE_ANIMAL_WILDLIFE — 0=Forest Deer, 1=Wild Hare, 2=Wild Bison
    vec2 p = vLocal;
    int sub = int(floor(vVis));
    float hpRatio = clamp((fract(vVis) - 0.02) / 0.96, 0.0, 1.0);

    bool inBody = false;
    bool inAccent = false;
    bool inLeg = false;
    bool inEye = false;

    if (sub == 0) {
      // Forest Deer: graceful body, raised neck, branching antlers, white tail tuft
      float torso  = sdSeg(p, vec2(-0.30, 0.16), vec2(0.24, 0.12));
      float neck   = sdSeg(p, vec2(0.22, 0.10),  vec2(0.40, -0.30));
      float head   = sdSeg(p, vec2(0.36, -0.32), vec2(0.56, -0.26));
      float ant1   = sdSeg(p, vec2(0.36, -0.40), vec2(0.24, -0.76));
      float ant2   = sdSeg(p, vec2(0.42, -0.40), vec2(0.56, -0.74));
      float ant3   = sdSeg(p, vec2(0.30, -0.58), vec2(0.14, -0.66));
      float leg1   = sdSeg(p, vec2(-0.26, 0.22), vec2(-0.32, 0.76));
      float leg2   = sdSeg(p, vec2(0.18, 0.20),  vec2(0.24, 0.76));
      float tail   = length(p - vec2(-0.46, 0.12));
      inBody   = (torso < 0.21 || neck < 0.11 || head < 0.11);
      inLeg    = (leg1 < 0.055 || leg2 < 0.055);
      inAccent = (ant1 < 0.045 || ant2 < 0.045 || ant3 < 0.04 || tail < 0.11);
      inEye    = (length(p - vec2(0.46, -0.33)) < 0.04);
    } else if (sub == 1) {
      // Wild Hare: compact nimble oval body, tall upright ears, fluffy white tail!
      float torso = length((p - vec2(-0.04, 0.22)) * vec2(1.15, 1.35));
      float head  = length((p - vec2(0.30, 0.02))  * vec2(1.30, 1.30));
      float ear1  = sdSeg(p, vec2(0.22, -0.10), vec2(0.10, -0.64));
      float ear2  = sdSeg(p, vec2(0.30, -0.10), vec2(0.28, -0.60));
      float tail  = length(p - vec2(-0.44, 0.24));
      inBody   = (torso < 0.38 || head < 0.22 || ear1 < 0.08 || ear2 < 0.075);
      inAccent = (tail < 0.14);
      inEye    = (length(p - vec2(0.36, -0.02)) < 0.045);
    } else {
      // Wild Bison: huge shaggy humped shoulders, low head, curved ivory horns
      float torso = length((p - vec2(-0.08, 0.14)) * vec2(0.86, 1.20));
      float hump  = length((p - vec2(0.18, -0.08)) * vec2(0.95, 1.05));
      float head  = length((p - vec2(0.48, 0.10))  * vec2(1.10, 1.15));
      float horn1 = sdSeg(p, vec2(0.44, -0.08), vec2(0.36, -0.38));
      float horn2 = sdSeg(p, vec2(0.56, -0.08), vec2(0.70, -0.34));
      float leg1  = sdSeg(p, vec2(-0.36, 0.34), vec2(-0.40, 0.78));
      float leg2  = sdSeg(p, vec2(0.24, 0.32),  vec2(0.28, 0.78));
      inBody   = (torso < 0.46 || hump < 0.38 || head < 0.26);
      inLeg    = (leg1 < 0.11 || leg2 < 0.11);
      inAccent = (horn1 < 0.055 || horn2 < 0.055);
      inEye    = (length(p - vec2(0.54, 0.04)) < 0.045);
    }

    if (uXray > 0.5) {
      if (!inBody && !inLeg && !inAccent) discard;
      col = vec3(0.48, 0.92, 0.62) * scan;
      alpha = 0.58;
    } else if (hpRatio < 0.98 && p.y >= -0.94 && p.y <= -0.78 && abs(p.x) <= 0.46) {
      // Show HP bar on wildlife only once wounded so calm herds look clean & natural!
      bool border = (p.y < -0.91 || p.y > -0.81 || abs(p.x) > 0.42);
      if (border) col = vec3(0.05, 0.05, 0.06);
      else {
        float barX = (p.x + 0.42) / 0.84;
        col = (barX <= hpRatio) ? vec3(0.42, 0.88, 0.56) : vec3(0.16, 0.14, 0.12);
      }
    } else {
      vec2 sp = vec2(p.x * 1.15, (p.y - 0.76) * 3.8);
      if (inEye)         col = vec3(0.08, 0.07, 0.06);
      else if (inAccent) col = (sub == 0 && p.x < -0.25) ? vec3(0.96, 0.96, 0.92) : (sub == 1 ? vec3(0.96, 0.95, 0.90) : vec3(0.86, 0.82, 0.72));
      else if (inBody)   col = col * (1.08 - p.y * 0.28 - p.x * 0.10);
      else if (inLeg)    col = col * 0.64;
      else if (dot(sp, sp) < 0.45) col = vec3(0.04, 0.06, 0.04);
      else discard;
    }

  } else {
    // 12: SPRITE_CAMPFIRE — crossed firewood logs, stone hearth ring & animated flickering flames!
    vec2 p = vLocal;
    float glowR = length(vec2(p.x * 1.0, (p.y - 0.25) * 1.7));
    float log1 = sdSeg(p, vec2(-0.56, 0.48), vec2(0.56, 0.14));
    float log2 = sdSeg(p, vec2(-0.56, 0.14), vec2(0.56, 0.48));
    float sway = sin(uTime * 11.0 + p.y * 5.0) * 0.09 * (0.4 - p.y);
    vec2 fp = vec2(p.x - sway, p.y);
    float outerFlame = length(vec2(fp.x * 1.9, (fp.y + 0.06) * 1.15)) - 0.44 * clamp(0.65 - fp.y * 0.55, 0.1, 1.0);
    float innerFlame = length(vec2((fp.x - sway * 0.5) * 2.6, (fp.y - 0.02) * 1.5)) - 0.26 * clamp(0.60 - fp.y * 0.5, 0.1, 1.0);
    bool inStone = (abs(glowR - 0.58) < 0.10 && p.y > 0.10);

    if (innerFlame < 0.0 && p.y < 0.32 && p.y > -0.78) {
      col = vec3(1.0, 0.94, 0.52);
    } else if (outerFlame < 0.0 && p.y < 0.36 && p.y > -0.88) {
      float t = clamp((0.36 - p.y) / 1.15, 0.0, 1.0);
      col = mix(vec3(1.0, 0.42, 0.08), vec3(1.0, 0.78, 0.22), 1.0 - t * 0.4);
    } else if (log1 < 0.10 || log2 < 0.10) {
      col = vec3(0.38, 0.23, 0.12);
    } else if (inStone) {
      col = vec3(0.46, 0.46, 0.48);
    } else if (glowR < 0.95) {
      float flick = 0.85 + 0.15 * sin(uTime * 13.0);
      col = vec3(1.0, 0.52, 0.14);
      alpha = (1.0 - glowR / 0.95) * 0.32 * flick;
    } else {
      discard;
    }
    col = applyFogTint(col, vVis);
  }

  // Apply organic Day/Night lighting & warm Torch/Campfire firelight on non-X-ray, non-UI, non-flame sprites
  if (uXray < 0.5 && vSprite < 11.5 && (vSprite < 1.5 || (vSprite > 2.5 && vSprite < 4.5) || (vSprite > 5.5 && vSprite < 7.5) || vSprite > 8.5)) {
    col = applyDayNightLight(col, vWorldPos);
  }

  outColor = vec4(col, alpha);
}
`;

// ---------------------------------------------------------------------------
// Pass 2: Ground-Plane Isometric Path Shader (depth-sorted UNDER walls, trees & actors!)
//   Projects flat onto the 2:1 isometric ground plane with animated directional chevrons.
// ---------------------------------------------------------------------------
const GROUND_PATH_VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aSegQuad;    // x in [0, 1] along segment, y in [-1, +1] across width
layout(location = 1) in vec4 aEndpoints;  // x0, y0, x1, y1 in world tile space
layout(location = 2) in vec4 aColor;      // r, g, b, alpha
layout(location = 3) in vec2 aDistRange;  // cumulative tile distance [d0, d1]

uniform vec2 uViewport;
uniform vec3 uCamera;
uniform vec3 uIso;

out float vDist;
out float vCross;
out vec4 vColor;

void main() {
  vec2 p0 = aEndpoints.xy;
  vec2 p1 = aEndpoints.zw;
  vec2 diff = p1 - p0;
  float len = max(length(diff), 0.0001);
  vec2 dir = diff / len;
  vec2 perp = vec2(-dir.y, dir.x);

  // Ribbon width defined in WORLD TILE SPACE -> natural 2:1 isometric ground foreshortening!
  float halfWidthTiles = 0.17;
  vec2 tilePos = mix(p0, p1, aSegQuad.x) + perp * (aSegQuad.y * halfWidthTiles);

  vec2 worldPx = vec2(
    (tilePos.x - tilePos.y) * uIso.x,
    (tilePos.x + tilePos.y) * uIso.y
  );
  vec2 screenRel = (worldPx - uCamera.xy) * uCamera.z;

  vec2 ndc;
  ndc.x = screenRel.x / (uViewport.x * 0.5);
  ndc.y = -screenRel.y / (uViewport.y * 0.5);

  // Exact world ground-plane depth (layer_z = 0.09: above floor 0.00, UNDER walls/trees/actors!)
  float depth = 0.5 - ((tilePos.x + tilePos.y) * 0.002 + 0.09 * 0.0008);

  gl_Position = vec4(ndc, depth, 1.0);
  vDist = mix(aDistRange.x, aDistRange.y, aSegQuad.x);
  vCross = aSegQuad.y;
  vColor = aColor;
}
`;

const GROUND_PATH_FRAG_SRC = `#version 300 es
precision highp float;

uniform float uTime;
uniform float uGhost; // 0.0 = grounded visible trail, 1.0 = subtle occluded ghost behind walls/trees

in float vDist;
in float vCross;
in vec4 vColor;
out vec4 outColor;

void main() {
  float absC = abs(vCross);
  // Smooth fade emerging from underneath the explorer's boots
  float footFade = smoothstep(0.08, 0.48, vDist);

  // Animated marching directional chevrons flowing forward along the ground
  float phase = fract((vDist - absC * 0.28) * 1.85 - uTime * 1.9);
  float chevron = smoothstep(0.18, 0.42, phase) * (1.0 - smoothstep(0.58, 0.86, phase));

  // Soft feathered ribbon cross-section (organic ground glow, never hard neon edges)
  float softRibbon = 1.0 - smoothstep(0.20, 1.0, absC);
  float centerCore = 1.0 - smoothstep(0.0, 0.55, absC);

  float pattern = mix(0.22 * softRibbon, 1.0 * softRibbon, chevron);
  vec3 col = mix(vColor.rgb * 0.82, mix(vColor.rgb, vec3(1.0, 0.98, 0.92), 0.38), chevron * centerCore);
  float alpha = vColor.a * footFade * pattern;

  if (uGhost > 0.5) {
    // Behind walls/trees: restrained dotted hint so foreground structures still feel solid!
    alpha *= 0.24 * chevron;
  }

  if (alpha <= 0.015) discard;
  // Apply organic Day/Night lighting & warm Torch/Campfire firelight on non-X-ray, non-UI, non-flame sprites
  if (uXray < 0.5 && vSprite < 11.5 && (vSprite < 1.5 || (vSprite > 2.5 && vSprite < 4.5) || (vSprite > 5.5 && vSprite < 7.5) || vSprite > 8.5)) {
    col = applyDayNightLight(col, vWorldPos);
  }

  outColor = vec4(col, alpha);
}
`;

// ---------------------------------------------------------------------------
// Pass 3: Aerial Combat Lines (shoulder-height targeting laser & flying projectile bolts)
// ---------------------------------------------------------------------------
const AERIAL_LINE_VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aSegQuad;
layout(location = 1) in vec4 aEndpoints;
layout(location = 2) in vec4 aColor;

uniform vec2 uViewport;
uniform vec3 uCamera;
uniform vec3 uIso;
uniform float uLineWidth;

out vec2 vSegUv;
out vec4 vColor;

vec2 isoToAerialScreenRel(vec2 tile) {
  vec2 worldPx = vec2(
    (tile.x - tile.y) * uIso.x,
    (tile.x + tile.y) * uIso.y - uIso.y * 0.72
  );
  return (worldPx - uCamera.xy) * uCamera.z;
}

void main() {
  vec2 p0 = isoToAerialScreenRel(aEndpoints.xy);
  vec2 p1 = isoToAerialScreenRel(aEndpoints.zw);
  vec2 diff = p1 - p0;
  float len = max(length(diff), 0.0001);
  vec2 dir = diff / len;
  vec2 perp = vec2(-dir.y, dir.x);

  float halfW = uLineWidth * 0.5;
  vec2 pos = mix(p0, p1, aSegQuad.x) + perp * (aSegQuad.y * halfW);

  vec2 ndc;
  ndc.x = pos.x / (uViewport.x * 0.5);
  ndc.y = -pos.y / (uViewport.y * 0.5);

  gl_Position = vec4(ndc, 0.05, 1.0);
  vSegUv = aSegQuad;
  vColor = aColor;
}
`;

const AERIAL_LINE_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vSegUv;
in vec4 vColor;
out vec4 outColor;

void main() {
  float edge = abs(vSegUv.y);
  float alpha = vColor.a * (1.0 - smoothstep(0.55, 1.0, edge));
  vec3 col = mix(vec3(1.0), vColor.rgb, smoothstep(0.0, 0.55, edge));
  // Apply organic Day/Night lighting & warm Torch/Campfire firelight on non-X-ray, non-UI, non-flame sprites
  if (uXray < 0.5 && vSprite < 11.5 && (vSprite < 1.5 || (vSprite > 2.5 && vSprite < 4.5) || (vSprite > 5.5 && vSprite < 7.5) || vSprite > 8.5)) {
    col = applyDayNightLight(col, vWorldPos);
  }

  outColor = vec4(col, alpha);
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${info}`);
  }
  return shader;
}

function createProgram(gl, vertSrc, fragSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${info}`);
  }
  return prog;
}

const MAX_GROUND_SEGS = LAYOUT.PATH_MAX_STEPS;
const GROUND_SEG_FLOATS = 10; // x0,y0,x1,y1, r,g,b,a, d0,d1
const MAX_AERIAL_SEGS = 48;

export class IsoRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: false });
    if (!gl) {
      throw new Error("WebGL2 is required but not supported in this browser.");
    }
    this.gl = gl;
    this.camera = { x: 0, y: 64 * ISO.HALF_H, zoom: 1.25 };
    this.viewW = 1;
    this.viewH = 1;
    this.instanceCount = 0;
    this.actorStart = 0;
    this.actorCount = 0;
    this.groundSegCount = 0;
    this.aerialSegCount = 0;

    this._patch3F = new Float32Array(3);
    this._groundSegBuf = new Float32Array(MAX_GROUND_SEGS * GROUND_SEG_FLOATS);
    this._aerialSegBuf = new Float32Array(MAX_AERIAL_SEGS * 8);

    this.worldProg = createProgram(gl, WORLD_VERT_SRC, WORLD_FRAG_SRC);
    this.uWorldViewport = gl.getUniformLocation(this.worldProg, "uViewport");
    this.uWorldCamera   = gl.getUniformLocation(this.worldProg, "uCamera");
    this.uWorldIso      = gl.getUniformLocation(this.worldProg, "uIso");
    this.uWorldXray     = gl.getUniformLocation(this.worldProg, "uXray");
    this.uWorldTime     = gl.getUniformLocation(this.worldProg, "uTime");
    this.uWorldAiming   = gl.getUniformLocation(this.worldProg, "uAiming");
    this.uWorldDayTint  = gl.getUniformLocation(this.worldProg, "uDayTint");
    this.uWorldTorch    = gl.getUniformLocation(this.worldProg, "uTorchLight");
    this.uWorldFire     = gl.getUniformLocation(this.worldProg, "uFireLight");

    this.groundPathProg = createProgram(gl, GROUND_PATH_VERT_SRC, GROUND_PATH_FRAG_SRC);
    this.uGpViewport = gl.getUniformLocation(this.groundPathProg, "uViewport");
    this.uGpCamera   = gl.getUniformLocation(this.groundPathProg, "uCamera");
    this.uGpIso      = gl.getUniformLocation(this.groundPathProg, "uIso");
    this.uGpTime     = gl.getUniformLocation(this.groundPathProg, "uTime");
    this.uGpGhost    = gl.getUniformLocation(this.groundPathProg, "uGhost");

    this.aerialProg = createProgram(gl, AERIAL_LINE_VERT_SRC, AERIAL_LINE_FRAG_SRC);
    this.uAeViewport = gl.getUniformLocation(this.aerialProg, "uViewport");
    this.uAeCamera   = gl.getUniformLocation(this.aerialProg, "uCamera");
    this.uAeIso      = gl.getUniformLocation(this.aerialProg, "uIso");
    this.uAeWidth    = gl.getUniformLocation(this.aerialProg, "uLineWidth");

    this._initWorldBuffers();
    this._initPathBuffers();
    this.resize();
  }

  _initWorldBuffers() {
    const gl = this.gl;
    const quadVerts = new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]);
    this.quadVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);

    this.instanceVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceVbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      LAYOUT.RENDER_MAX_INSTANCES * LAYOUT.RENDER_INSTANCE_STRIDE,
      gl.DYNAMIC_DRAW
    );

    const stride = LAYOUT.RENDER_INSTANCE_STRIDE;

    this.worldVao = gl.createVertexArray();
    gl.bindVertexArray(this.worldVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceVbo);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 16);
    gl.vertexAttribDivisor(2, 1);

    this.xrayVao = gl.createVertexArray();
    gl.bindVertexArray(this.xrayVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceVbo);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 16);
    gl.vertexAttribDivisor(2, 1);

    gl.bindVertexArray(null);
  }

  _initPathBuffers() {
    const gl = this.gl;
    const segVerts = new Float32Array([0.0, -1.0, 1.0, -1.0, 0.0, 1.0, 1.0, 1.0]);
    this.segQuadVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.segQuadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, segVerts, gl.STATIC_DRAW);

    // Ground path VAO (stride 40 bytes = 10 floats)
    this.groundPathVao = gl.createVertexArray();
    gl.bindVertexArray(this.groundPathVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.segQuadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.groundSegVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.groundSegVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this._groundSegBuf.byteLength, gl.DYNAMIC_DRAW);

    const gStride = GROUND_SEG_FLOATS * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, gStride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, gStride, 16);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 2, gl.FLOAT, false, gStride, 32);
    gl.vertexAttribDivisor(3, 1);

    // Aerial laser/tracer VAO (stride 32 bytes = 8 floats)
    this.aerialVao = gl.createVertexArray();
    gl.bindVertexArray(this.aerialVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.segQuadVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.aerialSegVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.aerialSegVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this._aerialSegBuf.byteLength, gl.DYNAMIC_DRAW);

    const aStride = 8 * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, aStride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, aStride, 16);
    gl.vertexAttribDivisor(2, 1);

    gl.bindVertexArray(null);
  }

  resize() {
    const dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();
    this.viewW = Math.max(1, rect.width);
    this.viewH = Math.max(1, rect.height);
    const w = Math.round(this.viewW * dpr);
    const h = Math.round(this.viewH * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
  }

  centerOnTile(tx, ty) {
    this.camera.x = (tx - ty) * ISO.HALF_W;
    this.camera.y = (tx + ty) * ISO.HALF_H;
  }

  uploadInstances(float32Slice, count, actorStart = 0, actorCount = 0) {
    const gl = this.gl;
    this.instanceCount = count;
    this.actorStart = actorStart;
    this.actorCount = actorCount;
    if (count === 0) return;

    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, float32Slice);

    if (actorCount > 0) {
      const stride = LAYOUT.RENDER_INSTANCE_STRIDE;
      const baseByte = actorStart * stride;
      gl.bindVertexArray(this.xrayVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceVbo);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, baseByte);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, baseByte + 16);
      gl.bindVertexArray(null);
    }
  }

  patchInstancePos(renderIdx, wx, wy, lz) {
    if (renderIdx < 0 || renderIdx >= this.instanceCount) return;
    this._patch3F[0] = wx;
    this._patch3F[1] = wy;
    this._patch3F[2] = lz;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, renderIdx * LAYOUT.RENDER_INSTANCE_STRIDE, this._patch3F);
  }

  /**
   * Upload grounded world-space path segments ({ x0, y0, x1, y1, r, g, b, a, d0, d1 }).
   */
  uploadGroundPath(segments) {
    const count = Math.min(segments.length, MAX_GROUND_SEGS);
    this.groundSegCount = count;
    if (count === 0) return;

    const buf = this._groundSegBuf;
    for (let i = 0; i < count; i++) {
      const s = segments[i];
      const base = i * GROUND_SEG_FLOATS;
      buf[base + 0] = s.x0;
      buf[base + 1] = s.y0;
      buf[base + 2] = s.x1;
      buf[base + 3] = s.y1;
      buf[base + 4] = s.r;
      buf[base + 5] = s.g;
      buf[base + 6] = s.b;
      buf[base + 7] = s.a;
      buf[base + 8] = s.d0;
      buf[base + 9] = s.d1;
    }

    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.groundSegVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf.subarray(0, count * GROUND_SEG_FLOATS));
  }

  /**
   * Upload shoulder-height aerial combat lines (targeting laser + projectile bolts).
   */
  uploadAerialLines(segments) {
    const count = Math.min(segments.length, MAX_AERIAL_SEGS);
    this.aerialSegCount = count;
    if (count === 0) return;

    const buf = this._aerialSegBuf;
    for (let i = 0; i < count; i++) {
      const s = segments[i];
      const base = i * 8;
      buf[base + 0] = s.x0;
      buf[base + 1] = s.y0;
      buf[base + 2] = s.x1;
      buf[base + 3] = s.y1;
      buf[base + 4] = s.r;
      buf[base + 5] = s.g;
      buf[base + 6] = s.b;
      buf[base + 7] = s.a;
    }

    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.aerialSegVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf.subarray(0, count * 8));
  }

  screenToTile(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;

    const px = (sx - this.viewW * 0.5) / this.camera.zoom + this.camera.x;
    const py = (sy - this.viewH * 0.5) / this.camera.zoom + this.camera.y;

    const wx = 0.5 * (px / ISO.HALF_W + py / ISO.HALF_H);
    const wy = 0.5 * (py / ISO.HALF_H - px / ISO.HALF_W);
    return { tx: Math.round(wx), ty: Math.round(wy) };
  }

  tileToScreen(wx, wy) {
    const px = (wx - wy) * ISO.HALF_W;
    const py = (wx + wy) * ISO.HALF_H;
    return {
      x: (px - this.camera.x) * this.camera.zoom + this.viewW * 0.5,
      y: (py - this.camera.y) * this.camera.zoom + this.viewH * 0.5,
    };
  }

  render(timeSec = 0, aiming = false, lighting = null) {
    const gl = this.gl;
    const dayR = lighting?.dayR ?? 1.0;
    const dayG = lighting?.dayG ?? 1.0;
    const dayB = lighting?.dayB ?? 1.0;
    const dayA = lighting?.dayA ?? 1.0;
    gl.clearColor(0.025 * dayA + 0.01, 0.032 * dayA + 0.012, 0.044 * dayA + 0.018, 1.0);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (this.instanceCount > 0) {
      // Pass 1: Standard depth-sorted 2.5D isometric world
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      gl.useProgram(this.worldProg);
      gl.uniform2f(this.uWorldViewport, this.viewW, this.viewH);
      gl.uniform3f(this.uWorldCamera, this.camera.x, this.camera.y, this.camera.zoom);
      gl.uniform3f(this.uWorldIso, ISO.HALF_W, ISO.HALF_H, ISO.ELEV_H);
      gl.uniform1f(this.uWorldXray, 0.0);
      gl.uniform1f(this.uWorldTime, timeSec);
      gl.uniform1f(this.uWorldAiming, aiming ? 1.0 : 0.0);
      gl.uniform4f(this.uWorldDayTint, dayR, dayG, dayB, dayA);
      gl.uniform4f(this.uWorldTorch, lighting?.torchX ?? 0, lighting?.torchY ?? 0, lighting?.torchR ?? 6.5, lighting?.torchOn ? 1.0 : 0.0);
      gl.uniform4f(this.uWorldFire,  lighting?.fireX  ?? 0, lighting?.fireY  ?? 0, lighting?.fireR  ?? 6.0, lighting?.fireOn  ? 1.0 : 0.0);

      gl.bindVertexArray(this.worldVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.instanceCount);

      // Pass 2: Grounded World-Plane Movement Path (depth-tested UNDER walls, trees & actors!)
      if (this.groundSegCount > 0) {
        gl.depthMask(false);
        gl.useProgram(this.groundPathProg);
        gl.uniform2f(this.uGpViewport, this.viewW, this.viewH);
        gl.uniform3f(this.uGpCamera, this.camera.x, this.camera.y, this.camera.zoom);
        gl.uniform3f(this.uGpIso, ISO.HALF_W, ISO.HALF_H, ISO.ELEV_H);
        gl.uniform1f(this.uGpTime, timeSec);

        // 2a: Visible ground trail strictly above soil, occluded naturally by foreground walls/trees/actors
        gl.depthFunc(gl.LEQUAL);
        gl.uniform1f(this.uGpGhost, 0.0);
        gl.bindVertexArray(this.groundPathVao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.groundSegCount);

        // 2b: Subtle 24% ghosted chevron hint where the path curves behind a tall structure
        gl.depthFunc(gl.GREATER);
        gl.uniform1f(this.uGpGhost, 1.0);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.groundSegCount);
      }

      // Pass 2.5: X-Ray pass reveals loot, corpses, sound pings, visible enemies & player behind walls/trees
      if (this.actorCount > 0) {
        gl.useProgram(this.worldProg);
        gl.depthFunc(gl.GREATER);
        gl.depthMask(false);
        gl.uniform1f(this.uWorldXray, 1.0);
        gl.bindVertexArray(this.xrayVao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.actorCount);
      }

      gl.depthMask(true);
      gl.depthFunc(gl.LEQUAL);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
    }

    // Pass 3: Shoulder-height aerial combat lines (targeting laser & streaking projectile bolts)
    if (this.aerialSegCount > 0) {
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      gl.useProgram(this.aerialProg);
      gl.uniform2f(this.uAeViewport, this.viewW, this.viewH);
      gl.uniform3f(this.uAeCamera, this.camera.x, this.camera.y, this.camera.zoom);
      gl.uniform3f(this.uAeIso, ISO.HALF_W, ISO.HALF_H, ISO.ELEV_H);
      gl.uniform1f(this.uAeWidth, Math.max(2.6, 3.6 * this.camera.zoom));

      gl.bindVertexArray(this.aerialVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.aerialSegCount);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
    }
  }
}
