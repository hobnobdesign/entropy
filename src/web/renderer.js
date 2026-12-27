import { LAYOUT } from "./generated_layout.js";

// Isometric tile geometry in world pixels at zoom = 1.0
export const ISO = Object.freeze({
  TILE_W: 64.0,
  TILE_H: 32.0,
  HALF_W: 32.0,
  HALF_H: 16.0,
  ELEV_H: 26.0,
});

// ---------------------------------------------------------------------------
// Pass 1: Instanced 2.5D Isometric World Shader
//   Sprites: 0=Tile, 1=Player, 2=Cursor, 3=Wall, 4=Tree, 5=PathPip, 6=Enemy(+HP bar)
// ---------------------------------------------------------------------------
const WORLD_VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aQuad;
layout(location = 1) in vec4 aTransform; // world_x, world_y, layer_z, sprite_id
layout(location = 2) in vec4 aColorVis;  // r, g, b, vis

uniform vec2 uViewport;
uniform vec3 uCamera; // camX, camY, zoom
uniform vec3 uIso;    // halfW, halfH, elevH

out vec2 vLocal;      // [-1, +1] inside quad
out vec3 vColor;
out float vVis;
out float vSprite;

void main() {
  float wx = aTransform.x;
  float wy = aTransform.y;
  float lz = aTransform.z;
  float sprite = aTransform.w;

  float px = (wx - wy) * uIso.x;
  float py = (wx + wy) * uIso.y;

  vec2 size = vec2(uIso.x * 2.0, uIso.y * 2.0);
  vec2 offset = vec2(0.0, 0.0);

  if (sprite > 0.5 && sprite < 1.5) {
    // 1: SPRITE_ACTOR_MARKER (Player)
    float hop = max(0.0, lz - 0.45) * uIso.z;
    size = vec2(uIso.x * 0.95, uIso.y * 2.45);
    offset = vec2(0.0, -uIso.y * 0.85 - hop);
  } else if (sprite > 2.5 && sprite < 3.5) {
    // 3: SPRITE_WALL_BLOCK
    size = vec2(uIso.x * 2.0, uIso.y * 4.0);
    offset = vec2(0.0, -uIso.y);
  } else if (sprite > 3.5 && sprite < 4.5) {
    // 4: SPRITE_TREE
    size = vec2(uIso.x * 1.65, uIso.y * 4.2);
    offset = vec2(0.0, -uIso.y * 1.15);
  } else if (sprite > 4.5 && sprite < 5.5) {
    // 5: SPRITE_PATH_PIP
    size = vec2(uIso.x * 0.72, uIso.y * 0.72);
  } else if (sprite > 5.5) {
    // 6: SPRITE_ENEMY_MARKER (Hostile NPC + built-in overhead HP bar)
    float hop = max(0.0, lz - 0.45) * uIso.z;
    size = vec2(uIso.x * 1.05, uIso.y * 2.75);
    offset = vec2(0.0, -uIso.y * 0.95 - hop);
  }

  vec2 worldPx = vec2(px, py) + offset + aQuad * size;
  vec2 screenRel = (worldPx - uCamera.xy) * uCamera.z;

  vec2 ndc;
  ndc.x = screenRel.x / (uViewport.x * 0.5);
  ndc.y = -screenRel.y / (uViewport.y * 0.5);

  float depth = 0.5 - ((wx + wy) * 0.002 + lz * 0.0008);

  gl_Position = vec4(ndc, depth, 1.0);
  vLocal = aQuad * 2.0;
  vColor = aColorVis.rgb;
  vVis = aColorVis.a;
  vSprite = sprite;
}
`;

const WORLD_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vLocal;
in vec3 vColor;
in float vVis;
in float vSprite;

out vec4 outColor;

vec3 applyFogTint(vec3 col, float vis) {
  if (vis > 0.75) return col;
  // Explored Fog of War: moody cool desaturated memory tint
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  vec3 muted = mix(vec3(luma), col, 0.40);
  return muted * vec3(0.38, 0.44, 0.54);
}

void main() {
  if (vVis <= 0.01) discard;

  vec3 col = vColor;

  if (vSprite < 0.5) {
    // 0: SPRITE_TILE_DIAMOND
    float d = abs(vLocal.x) + abs(vLocal.y);
    if (d > 1.0) discard;
    float edge = smoothstep(0.91, 1.0, d);
    col = mix(col, col * 0.62, edge);
    col = applyFogTint(col, vVis);

  } else if (vSprite < 1.5) {
    // 1: SPRITE_ACTOR_MARKER (Player explorer)
    vec2 p = vLocal;
    vec2 sp = vec2(p.x * 1.45, (p.y - 0.78) * 3.8);
    if (dot(sp, sp) < 0.45) {
      col = vec3(0.04, 0.06, 0.08);
    } else {
      vec2 hp = vec2(p.x * 1.85, (p.y + 0.52) * 2.6);
      float head = dot(hp, hp);
      float body = abs(p.x) * 1.55 + abs(p.y - 0.08) * 1.08;
      if (head < 0.30) {
        float shade = 1.08 - p.x * 0.25 - (p.y + 0.52) * 0.2;
        col = vec3(0.92, 0.96, 1.0) * shade;
      } else if (body < 0.72 && p.y > -0.35 && p.y < 0.78) {
        float shade = 1.0 - p.x * 0.28 - p.y * 0.18;
        float rim = smoothstep(0.56, 0.72, body);
        col = mix(col * shade, vec3(0.95, 1.0, 1.0), rim * 0.25);
      } else {
        discard;
      }
    }

  } else if (vSprite < 2.5) {
    // 2: SPRITE_CURSOR_RING
    float d = abs(vLocal.x) + abs(vLocal.y);
    if (d > 1.0 || d < 0.78) discard;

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

    if (inTop)      col = col * ((x < 0.0 ? 1.14 : 0.78) * (1.05 - t1 * 0.18));
    else if (inBot) col = col * ((x < 0.0 ? 0.96 : 0.66) * (1.02 - t2 * 0.16));
    else if (inTrunk) col = vec3(0.34, 0.23, 0.15) * (x < 0.0 ? 1.05 : 0.75);
    else if (inShadow) col = vec3(0.05, 0.09, 0.06);
    else discard;
    col = applyFogTint(col, vVis);

  } else if (vSprite < 5.5) {
    // 5: SPRITE_PATH_PIP
    float d = abs(vLocal.x) + abs(vLocal.y);
    if (d > 0.72) discard;
    if (d > 0.50) col = vec3(0.04, 0.08, 0.10);
    else          col = mix(vec3(1.0), col, 0.65);

  } else {
    // 6: SPRITE_ENEMY_MARKER (Hostile silhouette + built-in overhead HP bar)
    vec2 p = vLocal;
    float hpRatio = clamp((vVis - 0.50) * 2.0, 0.0, 1.0);

    // Overhead HP bar in y in [-0.96 .. -0.80], x in [-0.68 .. +0.68]
    if (p.y >= -0.96 && p.y <= -0.80 && abs(p.x) <= 0.68) {
      bool border = (p.y < -0.93 || p.y > -0.83 || abs(p.x) > 0.63);
      if (border) {
        col = vec3(0.05, 0.05, 0.06);
      } else {
        float barX = (p.x + 0.63) / 1.26;
        if (barX <= hpRatio) {
          col = mix(vec3(0.95, 0.22, 0.20), vec3(0.30, 0.92, 0.42), hpRatio);
        } else {
          col = vec3(0.18, 0.10, 0.12);
        }
      }
    } else {
      // Contact shadow
      vec2 sp = vec2(p.x * 1.4, (p.y - 0.80) * 4.0);
      if (dot(sp, sp) < 0.48) {
        col = vec3(0.05, 0.03, 0.04);
      } else {
        // Broad armored/hooded hostile silhouette
        vec2 hp = vec2(p.x * 1.9, (p.y + 0.42) * 2.8);
        float head = dot(hp, hp);
        float body = abs(p.x) * 1.32 + abs(p.y - 0.16) * 1.02;
        if (head < 0.28) {
          // Glowing visor/eyes accent
          if (abs(p.y + 0.42) < 0.05 && abs(p.x) < 0.18) {
            col = vec3(1.0, 0.92, 0.45);
          } else {
            col = vec3(0.24, 0.18, 0.20) * (1.1 - p.x * 0.3);
          }
        } else if (body < 0.76 && p.y > -0.26 && p.y < 0.80) {
          float shade = 1.0 - p.x * 0.30 - p.y * 0.18;
          float rim = smoothstep(0.60, 0.76, body);
          col = mix(col * shade, vec3(1.0, 0.82, 0.70), rim * 0.22);
        } else {
          discard;
        }
      }
    }
  }

  outColor = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Pass 2: Thick Isometric Ribbon Shader (path lines, LOS targeting laser, projectiles)
// ---------------------------------------------------------------------------
const LINE_VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aSegQuad;   // x in [0, 1], y in [-1, +1]
layout(location = 1) in vec4 aEndpoints; // x0, y0, x1, y1 (in tile coords)
layout(location = 2) in vec4 aColor;     // r, g, b, alpha

uniform vec2 uViewport;
uniform vec3 uCamera;
uniform vec3 uIso;
uniform float uLineWidth;

out vec2 vSegUv;
out vec4 vColor;

vec2 isoToScreenRel(vec2 tile) {
  vec2 worldPx = vec2(
    (tile.x - tile.y) * uIso.x,
    (tile.x + tile.y) * uIso.y
  );
  return (worldPx - uCamera.xy) * uCamera.z;
}

void main() {
  vec2 p0 = isoToScreenRel(aEndpoints.xy);
  vec2 p1 = isoToScreenRel(aEndpoints.zw);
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

const LINE_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vSegUv;
in vec4 vColor;
out vec4 outColor;

void main() {
  float edge = abs(vSegUv.y);
  float alpha = vColor.a * (1.0 - smoothstep(0.58, 1.0, edge));
  vec3 col = mix(vec3(1.0), vColor.rgb, smoothstep(0.0, 0.55, edge));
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

const MAX_OVERLAY_SEGS = LAYOUT.PATH_MAX_STEPS + 32;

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
    this.overlaySegCount = 0;

    this._patch3F = new Float32Array(3);
    this._overlayBuf = new Float32Array(MAX_OVERLAY_SEGS * 8);

    this.worldProg = createProgram(gl, WORLD_VERT_SRC, WORLD_FRAG_SRC);
    this.uWorldViewport = gl.getUniformLocation(this.worldProg, "uViewport");
    this.uWorldCamera   = gl.getUniformLocation(this.worldProg, "uCamera");
    this.uWorldIso      = gl.getUniformLocation(this.worldProg, "uIso");

    this.lineProg = createProgram(gl, LINE_VERT_SRC, LINE_FRAG_SRC);
    this.uLineViewport = gl.getUniformLocation(this.lineProg, "uViewport");
    this.uLineCamera   = gl.getUniformLocation(this.lineProg, "uCamera");
    this.uLineIso      = gl.getUniformLocation(this.lineProg, "uIso");
    this.uLineWidth    = gl.getUniformLocation(this.lineProg, "uLineWidth");

    this._initWorldBuffers();
    this._initLineBuffers();
    this.resize();
  }

  _initWorldBuffers() {
    const gl = this.gl;
    this.worldVao = gl.createVertexArray();
    gl.bindVertexArray(this.worldVao);

    const quadVerts = new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]);
    this.quadVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.instanceVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceVbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      LAYOUT.RENDER_MAX_INSTANCES * LAYOUT.RENDER_INSTANCE_STRIDE,
      gl.DYNAMIC_DRAW
    );

    const stride = LAYOUT.RENDER_INSTANCE_STRIDE;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);

    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 16);
    gl.vertexAttribDivisor(2, 1);

    gl.bindVertexArray(null);
  }

  _initLineBuffers() {
    const gl = this.gl;
    this.lineVao = gl.createVertexArray();
    gl.bindVertexArray(this.lineVao);

    const segVerts = new Float32Array([0.0, -1.0, 1.0, -1.0, 0.0, 1.0, 1.0, 1.0]);
    this.lineQuadVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineQuadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, segVerts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.lineSegVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineSegVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this._overlayBuf.byteLength, gl.DYNAMIC_DRAW);

    const stride = 8 * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);

    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 16);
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

  uploadInstances(float32Slice, count) {
    const gl = this.gl;
    this.instanceCount = count;
    if (count === 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, float32Slice);
  }

  /**
   * Patch ONLY the first 3 floats (world_x, world_y, layer_z) of any entity's GPU slot
   * for zero-allocation 60fps walk tweening of both the player and visible enemies.
   */
  patchInstancePos(renderIdx, wx, wy, lz) {
    if (renderIdx < 0 || renderIdx >= this.instanceCount) return;
    this._patch3F[0] = wx;
    this._patch3F[1] = wy;
    this._patch3F[2] = lz;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceVbo);
    gl.bufferSubData(
      gl.ARRAY_BUFFER,
      renderIdx * LAYOUT.RENDER_INSTANCE_STRIDE,
      this._patch3F
    );
  }

  /**
   * Upload combined overlay line segments: hover path (or targeting laser) + active combat tracers.
   */
  uploadOverlayLines(segments) {
    const count = Math.min(segments.length, MAX_OVERLAY_SEGS);
    this.overlaySegCount = count;
    if (count === 0) return;

    const buf = this._overlayBuf;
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
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineSegVbo);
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

  render() {
    const gl = this.gl;
    gl.clearColor(0.035, 0.045, 0.056, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (this.instanceCount > 0) {
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);

      gl.useProgram(this.worldProg);
      gl.uniform2f(this.uWorldViewport, this.viewW, this.viewH);
      gl.uniform3f(this.uWorldCamera, this.camera.x, this.camera.y, this.camera.zoom);
      gl.uniform3f(this.uWorldIso, ISO.HALF_W, ISO.HALF_H, ISO.ELEV_H);

      gl.bindVertexArray(this.worldVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.instanceCount);
      gl.bindVertexArray(null);
    }

    if (this.overlaySegCount > 0) {
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      gl.useProgram(this.lineProg);
      gl.uniform2f(this.uLineViewport, this.viewW, this.viewH);
      gl.uniform3f(this.uLineCamera, this.camera.x, this.camera.y, this.camera.zoom);
      gl.uniform3f(this.uLineIso, ISO.HALF_W, ISO.HALF_H, ISO.ELEV_H);
      gl.uniform1f(this.uLineWidth, Math.max(3.0, 4.4 * this.camera.zoom));

      gl.bindVertexArray(this.lineVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.overlaySegCount);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
    }
  }
}
