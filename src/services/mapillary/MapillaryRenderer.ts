import { APP_CONFIG } from '../../config/appConfig';
import type {
  PanoramaLayerRequest,
  PanoramaLoadState,
  PanoramaPreloadRequest,
  PanoramaRenderer,
  RendererInteractionHandlers,
  StageVeil,
} from '../../types/streetview';
import { toRadians } from '../../utils/distance';
import { clamp, normalizeAngle, shortestAngleDelta } from '../../utils/interpolation';
import type { MapillaryImageDetail } from './MapillaryApi';
import type { MapillaryDetailStore, MapillarySource } from './MapillarySource';

interface TextureEntry {
  state: PanoramaLoadState;
  detail: MapillaryImageDetail | null;
  texture: WebGLTexture | null;
  lastUsed: number;
}

const MAX_TEXTURES = 28;
/** Tangens-Grenze für 360°-Bilder (≈ 140° Bildwinkel – größer wird nie angefordert). */
const NO_LIMIT = 3;

const VERTEX_SHADER = `#version 300 es
in vec2 a_position;
out vec2 v_ndc;
void main() {
  v_ndc = a_position;
  gl_Position = vec4(a_position, 0.0, 1.0);
}`;

/**
 * Projiziert jedes Pixel als Sichtstrahl in das Bild: 360°-Bilder (equirektangular) und
 * normale Fotos (Lochkamera mit radialer Verzeichnung k1/k2) im selben Shader.
 * Bereiche außerhalb eines normalen Fotos werden abgedunkelt mit der Bildkante gefüllt.
 */
const FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec2 v_ndc;
uniform sampler2D u_tex;
uniform float u_yaw;
uniform float u_pitch;
uniform vec2 u_tanHalf;
uniform float u_imageYaw;
uniform int u_spherical;
uniform float u_focal;
uniform vec2 u_k;
uniform vec2 u_scale;
uniform float u_opacity;
out vec4 outColor;
const float PI = 3.14159265358979;
void main() {
  vec3 d = normalize(vec3(v_ndc.x * u_tanHalf.x, v_ndc.y * u_tanHalf.y, 1.0));
  float cp = cos(u_pitch);
  float sp = sin(u_pitch);
  vec3 r = vec3(d.x, d.y * cp + d.z * sp, -d.y * sp + d.z * cp);
  float az = atan(r.x, r.z) + u_yaw - u_imageYaw;
  float el = asin(clamp(r.y, -1.0, 1.0));
  vec3 color;
  if (u_spherical == 1) {
    vec2 uv = vec2(fract(0.5 + az / (2.0 * PI)), clamp(0.5 - el / PI, 0.0, 1.0));
    color = texture(u_tex, uv).rgb;
  } else {
    vec3 q = vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el));
    if (q.z <= 0.05) {
      color = vec3(0.02, 0.027, 0.04);
    } else {
      vec2 p = q.xy / q.z;
      float r2 = dot(p, p);
      p *= (1.0 + u_k.x * r2 + u_k.y * r2 * r2) * u_focal;
      vec2 uv = vec2(0.5 + p.x * u_scale.x, 0.5 - p.y * u_scale.y);
      float outside = length(max(vec2(0.0), abs(uv - 0.5) - 0.5));
      vec3 c = texture(u_tex, clamp(uv, 0.003, 0.997)).rgb;
      color = c * mix(0.16, 1.0, 1.0 - smoothstep(0.0, 0.22, outside));
    }
  }
  outColor = vec4(color, u_opacity);
}`;

interface Uniforms {
  yaw: WebGLUniformLocation | null;
  pitch: WebGLUniformLocation | null;
  tanHalf: WebGLUniformLocation | null;
  imageYaw: WebGLUniformLocation | null;
  spherical: WebGLUniformLocation | null;
  focal: WebGLUniformLocation | null;
  k: WebGLUniformLocation | null;
  scale: WebGLUniformLocation | null;
  opacity: WebGLUniformLocation | null;
  tex: WebGLUniformLocation | null;
}

/** Halbe Bildwinkel (als Tangens) eines normalen Fotos – Grenzen für Kamera und Zoom. */
function imageHalfExtents(detail: MapillaryImageDetail): { x: number; y: number } {
  const w = detail.width || 4;
  const h = detail.height || 3;
  const max = Math.max(w, h);
  return { x: 0.5 / (detail.focal * (max / w)), y: 0.5 / (detail.focal * (max / h)) };
}

/**
 * WebGL2-Renderer für Mapillary-Bilder. Überblendung, Push-in-Zoom und Kameraführung
 * kommen – wie bei Street View – aus der Playback Engine. Normale Fotos haben nur einen
 * begrenzten Bildwinkel: Blickrichtung und Zoom werden weich auf den Bildinhalt begrenzt.
 */
export class MapillaryRenderer implements PanoramaRenderer {
  readonly kind = 'mapillary' as const;
  private readonly canvas: HTMLCanvasElement;
  private readonly attribution: HTMLAnchorElement;
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram | null = null;
  private uniforms: Uniforms | null = null;
  private readonly entries = new Map<string, TextureEntry>();
  private handlers: RendererInteractionHandlers | null = null;
  private lastLayers: PanoramaLayerRequest[] = [];
  private drag: { x: number; y: number; heading: number; pitch: number } | null = null;
  private readonly cleanup: Array<() => void> = [];
  /** Weich nachgeführte Begrenzung (verhindert Sprünge beim Wechsel Foto ↔ 360°). */
  private limitTanX = NO_LIMIT;
  private limitTanY = NO_LIMIT;
  private lastFrameTime = 0;
  private attributionId: string | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly details: MapillaryDetailStore,
    private readonly source: MapillarySource,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab;';
    container.append(this.canvas);
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: false });
    if (!gl) throw new Error('WebGL 2 wird von diesem Browser nicht unterstützt.');
    this.gl = gl;
    this.setupGl();

    this.attribution = document.createElement('a');
    this.attribution.target = '_blank';
    this.attribution.rel = 'noopener noreferrer';
    this.attribution.style.cssText =
      'position:absolute;left:16px;top:calc(env(safe-area-inset-top, 0px) + 78px);z-index:2;font:500 11px/1.3 system-ui,sans-serif;' +
      'color:rgba(255,255,255,0.78);text-decoration:none;padding:3px 8px;border-radius:6px;background:rgba(0,0,0,0.35);display:none;';
    container.append(this.attribution);

    const onLost = (event: Event) => event.preventDefault();
    const onRestored = () => {
      for (const entry of this.entries.values()) entry.texture = null;
      this.entries.clear();
      this.setupGl();
    };
    this.canvas.addEventListener('webglcontextlost', onLost);
    this.canvas.addEventListener('webglcontextrestored', onRestored);
    this.cleanup.push(() => {
      this.canvas.removeEventListener('webglcontextlost', onLost);
      this.canvas.removeEventListener('webglcontextrestored', onRestored);
    });
    this.bindInteraction();
  }

  setInteractionHandlers(handlers: RendererInteractionHandlers | null): void {
    this.handlers = handlers;
  }

  getLoadState(panoId: string): PanoramaLoadState {
    return this.entries.get(panoId)?.state ?? 'unknown';
  }

  preload(items: PanoramaPreloadRequest[]): void {
    items.forEach((item, index) => this.ensure(item.panoId, 10 + index));
  }

  render(layers: PanoramaLayerRequest[], veil: StageVeil): void {
    this.container.dataset.veil = veil;
    const now = performance.now();
    for (const layer of layers) this.ensure(layer.panoId, 0);
    const ready = layers.filter((layer) => this.entries.get(layer.panoId)?.state === 'ready');
    // Nichts Neues bereit → letztes Bild stehen lassen statt schwarz zu blenden
    if (ready.length === 0 && this.lastLayers.length > 0 && layers.length > 0) return;
    this.lastLayers = ready;
    for (const layer of ready) {
      const entry = this.entries.get(layer.panoId);
      if (entry) entry.lastUsed = now;
    }
    this.draw(ready, now);
    this.updateAttribution(ready);
  }

  clear(): void {
    this.lastLayers = [];
    const gl = this.gl;
    gl.clearColor(0.02, 0.027, 0.043, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.container.dataset.veil = 'none';
    this.attribution.style.display = 'none';
    this.attributionId = null;
  }

  destroy(): void {
    this.cleanup.forEach((fn) => fn());
    for (const entry of this.entries.values()) if (entry.texture) this.gl.deleteTexture(entry.texture);
    this.entries.clear();
    this.canvas.remove();
    this.attribution.remove();
  }

  // ── Laden ──

  private ensure(id: string, priority: number): void {
    const existing = this.entries.get(id);
    if (existing) {
      existing.lastUsed = performance.now();
      return;
    }
    const entry: TextureEntry = { state: 'loading', detail: null, texture: null, lastUsed: performance.now() };
    this.entries.set(id, entry);
    this.evict();

    const timeout = window.setTimeout(() => {
      if (entry.state === 'loading') entry.state = 'failed';
    }, APP_CONFIG.stage.loadTimeoutMs * 1.5);

    this.details
      .load(id, priority)
      .then(async (detail) => {
        entry.detail = detail;
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.decoding = 'async';
        image.src = detail.url;
        await image.decode();
        if (this.entries.get(id) !== entry) return;
        entry.texture = this.upload(image);
        entry.state = entry.texture ? 'ready' : 'failed';
      })
      .catch(() => {
        entry.state = 'failed';
      })
      .finally(() => window.clearTimeout(timeout));
  }

  private upload(image: HTMLImageElement): WebGLTexture | null {
    const gl = this.gl;
    const texture = gl.createTexture();
    if (!texture) return null;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

  private evict(): void {
    if (this.entries.size <= MAX_TEXTURES) return;
    const visible = new Set(this.lastLayers.map((layer) => layer.panoId));
    const candidates = [...this.entries.entries()]
      .filter(([id, entry]) => !visible.has(id) && entry.state !== 'loading')
      .sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    for (const [id, entry] of candidates) {
      if (this.entries.size <= MAX_TEXTURES) break;
      if (entry.texture) this.gl.deleteTexture(entry.texture);
      this.entries.delete(id);
    }
  }

  // ── Zeichnen ──

  private setupGl(): void {
    const gl = this.gl;
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('Shader konnte nicht erstellt werden.');
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader-Fehler');
      return shader;
    };
    const program = gl.createProgram();
    if (!program) throw new Error('WebGL-Programm konnte nicht erstellt werden.');
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX_SHADER));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Link-Fehler');
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const location = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);

    const u = (name: string) => gl.getUniformLocation(program, name);
    this.uniforms = {
      yaw: u('u_yaw'),
      pitch: u('u_pitch'),
      tanHalf: u('u_tanHalf'),
      imageYaw: u('u_imageYaw'),
      spherical: u('u_spherical'),
      focal: u('u_focal'),
      k: u('u_k'),
      scale: u('u_scale'),
      opacity: u('u_opacity'),
      tex: u('u_tex'),
    };
    gl.uniform1i(this.uniforms.tex, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.program = program;
  }

  private resize(): { width: number; height: number } {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(this.container.clientWidth * ratio));
    const height = Math.max(1, Math.round(this.container.clientHeight * ratio));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    return { width, height };
  }

  private draw(layers: PanoramaLayerRequest[], now: number): void {
    const gl = this.gl;
    const uniforms = this.uniforms;
    if (!this.program || !uniforms || gl.isContextLost()) return;
    const { width, height } = this.resize();
    gl.viewport(0, 0, width, height);
    gl.clearColor(0.02, 0.027, 0.043, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const top = layers[layers.length - 1];
    if (!top) return;

    const aspect = width / height;
    const requestedFov = clamp(180 / 2 ** top.zoom, 10, 120);
    let tanX = Math.tan(toRadians(requestedFov / 2));

    // Grenzen aus dem dominanten Bild (höchste Deckkraft) – weich nachgeführt
    const dominant = layers.reduce((best, layer, index) => ((index === 0 ? 1 : layer.opacity) >= 0.5 ? layer : best), layers[0]!);
    const detail = this.entries.get(dominant.panoId)?.detail;
    const spherical = detail?.cameraType === 'spherical';
    const extents = detail && !spherical ? imageHalfExtents(detail) : { x: NO_LIMIT, y: NO_LIMIT };
    const elapsed = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    // Nach einer Pause (neue Fahrt, Sprung) direkt übernehmen, sonst weich nachführen
    const follow = elapsed > 0.5 ? 1 : 1 - Math.exp(-Math.max(0, elapsed) * 9);
    this.limitTanX += (extents.x - this.limitTanX) * follow;
    this.limitTanY += (extents.y - this.limitTanY) * follow;
    tanX = Math.min(tanX, this.limitTanX * 0.96, this.limitTanY * 0.96 * aspect);
    const tanY = tanX / aspect;

    // Blickrichtung bei normalen Fotos auf den Bildinhalt begrenzen
    let heading = top.heading;
    let pitch = top.pitch;
    const dominantCompass = this.source.candidate(dominant.panoId)?.compassAngle;
    if (!spherical && detail && dominantCompass !== undefined) {
      const maxYaw = Math.max(0, Math.atan(this.limitTanX) - Math.atan(tanX)) * (180 / Math.PI);
      const delta = shortestAngleDelta(dominantCompass, heading);
      heading = normalizeAngle(dominantCompass + clamp(delta, -maxYaw, maxYaw));
      const maxPitch = Math.max(0, Math.atan(this.limitTanY) - Math.atan(tanY)) * (180 / Math.PI);
      pitch = clamp(pitch, -maxPitch, maxPitch);
    }

    gl.uniform1f(uniforms.yaw, toRadians(heading));
    gl.uniform1f(uniforms.pitch, toRadians(pitch));
    gl.uniform2f(uniforms.tanHalf, tanX, tanY);
    gl.activeTexture(gl.TEXTURE0);

    layers.forEach((layer, index) => {
      const entry = this.entries.get(layer.panoId);
      const layerDetail = entry?.detail;
      if (!entry?.texture || !layerDetail) return;
      const compass = this.source.candidate(layer.panoId)?.compassAngle ?? heading;
      const max = Math.max(layerDetail.width || 4, layerDetail.height || 3);
      gl.bindTexture(gl.TEXTURE_2D, entry.texture);
      gl.uniform1f(uniforms.imageYaw, toRadians(compass));
      gl.uniform1i(uniforms.spherical, layerDetail.cameraType === 'spherical' ? 1 : 0);
      gl.uniform1f(uniforms.focal, layerDetail.focal);
      gl.uniform2f(uniforms.k, layerDetail.k1, layerDetail.k2);
      gl.uniform2f(uniforms.scale, max / (layerDetail.width || 4), max / (layerDetail.height || 3));
      gl.uniform1f(uniforms.opacity, index === 0 ? 1 : clamp(layer.opacity, 0, 1));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
  }

  private updateAttribution(layers: PanoramaLayerRequest[]): void {
    const top = layers[layers.length - 1];
    if (!top || top.panoId === this.attributionId) return;
    const detail = this.entries.get(top.panoId)?.detail;
    if (!detail) return;
    this.attributionId = top.panoId;
    this.attribution.textContent = `Bild © Mapillary${detail.creator ? ` · ${detail.creator}` : ''} · CC BY-SA`;
    this.attribution.href = `https://www.mapillary.com/app/?pKey=${encodeURIComponent(top.panoId)}`;
    this.attribution.style.display = '';
  }

  // ── Interaktion ──

  private bindInteraction(): void {
    const fovOf = (zoom: number) => clamp(180 / 2 ** zoom, 10, 120);
    const onDown = (event: PointerEvent) => {
      const top = this.lastLayers[this.lastLayers.length - 1];
      if (!top) return;
      this.drag = { x: event.clientX, y: event.clientY, heading: top.heading, pitch: top.pitch };
      this.canvas.setPointerCapture(event.pointerId);
      this.canvas.style.cursor = 'grabbing';
      this.handlers?.onInteractionStart();
    };
    const onMove = (event: PointerEvent) => {
      const top = this.lastLayers[this.lastLayers.length - 1];
      if (!this.drag || !top) return;
      const degreesPerPixel = fovOf(top.zoom) / Math.max(1, this.container.clientWidth);
      this.handlers?.onManualPov({
        heading: normalizeAngle(this.drag.heading - (event.clientX - this.drag.x) * degreesPerPixel),
        pitch: clamp(this.drag.pitch + (event.clientY - this.drag.y) * degreesPerPixel, -60, 60),
        zoom: top.zoom,
      });
    };
    const onUp = () => {
      this.drag = null;
      this.canvas.style.cursor = 'grab';
    };
    const onWheel = (event: WheelEvent) => {
      const top = this.lastLayers[this.lastLayers.length - 1];
      if (!top) return;
      event.preventDefault();
      this.handlers?.onInteractionStart();
      this.handlers?.onManualPov({ heading: top.heading, pitch: top.pitch, zoom: clamp(top.zoom - event.deltaY * 0.002, 0, 3.5) });
    };
    this.canvas.addEventListener('pointerdown', onDown);
    this.canvas.addEventListener('pointermove', onMove);
    this.canvas.addEventListener('pointerup', onUp);
    this.canvas.addEventListener('pointercancel', onUp);
    this.canvas.addEventListener('wheel', onWheel, { passive: false });
    this.cleanup.push(() => {
      this.canvas.removeEventListener('pointerdown', onDown);
      this.canvas.removeEventListener('pointermove', onMove);
      this.canvas.removeEventListener('pointerup', onUp);
      this.canvas.removeEventListener('pointercancel', onUp);
      this.canvas.removeEventListener('wheel', onWheel);
    });
  }
}
