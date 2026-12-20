import { getEffect, type ChainItem } from "../catalog";
import { FIT, SHADERS, TRANSITION_SHADERS, VERTEX } from "./shaders";
import { transitionStrength, type TransitionPart } from "../transitions/transitions";

/*
 * Bitta WebGL dvigateli: manba (video yoki namuna sahnasi) → kadrga sig'dirish → effektlar zanjiri → ekran.
 * Ikki oraliq tekstura navbatma-navbat ishlatiladi. Shaderlar birinchi kerak bo'lganda kompilyatsiya qilinadi.
 * Kompyuter kuchsiz bo'lgani uchun chizish o'lchami chegaralanadi (chaqiruvchi canvas o'lchamini beradi).
 */

type Program = { program: WebGLProgram; uniforms: Record<string, WebGLUniformLocation | null> };
type Target = { fbo: WebGLFramebuffer; texture: WebGLTexture };

export class FxRenderer {
  private gl: WebGLRenderingContext;
  private programs = new Map<string, Program>();
  private source: WebGLTexture;
  private targets: Target[] = [];
  private size = { width: 0, height: 0 };
  private buffer: WebGLBuffer;
  readonly canvas: HTMLCanvasElement | OffscreenCanvas;

  constructor(canvas: HTMLCanvasElement | OffscreenCanvas) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl", { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false }) as WebGLRenderingContext | null;
    if (!gl || gl.isContextLost()) throw new Error("webgl-unavailable");
    this.gl = gl;
    this.buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.source = this.texture();
  }

  private texture(): WebGLTexture {
    const gl = this.gl;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

  private compile(key: string, fragment: string): Program {
    const cached = this.programs.get(key);
    if (cached) return cached;
    const gl = this.gl;
    const shader = (type: number, code: string) => {
      const item = gl.createShader(type)!;
      gl.shaderSource(item, code);
      gl.compileShader(item);
      if (!gl.getShaderParameter(item, gl.COMPILE_STATUS)) throw new Error(`shader ${key}: ${gl.getShaderInfoLog(item)}`);
      return item;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragment));
    gl.bindAttribLocation(program, 0, "a_pos");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`program ${key}: ${gl.getProgramInfoLog(program)}`);
    const uniforms: Program["uniforms"] = {};
    for (const name of ["u_tex", "u_res", "u_time", "u_a", "u_b", "u_scale"]) uniforms[name] = gl.getUniformLocation(program, name);
    const entry = { program, uniforms };
    this.programs.set(key, entry);
    return entry;
  }

  private ensureTargets(width: number, height: number) {
    if (this.size.width === width && this.size.height === height && this.targets.length === 2) return;
    const gl = this.gl;
    for (const target of this.targets) {
      gl.deleteFramebuffer(target.fbo);
      gl.deleteTexture(target.texture);
    }
    this.targets = [0, 1].map(() => {
      const texture = this.texture();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      return { fbo, texture };
    });
    this.size = { width, height };
  }

  private draw(program: Program, input: WebGLTexture, output: WebGLFramebuffer | null, set: (p: Program) => void) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, output);
    gl.viewport(0, 0, this.size.width, this.size.height);
    gl.useProgram(program.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, input);
    gl.uniform1i(program.uniforms.u_tex, 0);
    gl.uniform2f(program.uniforms.u_res, this.size.width, this.size.height);
    set(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /**
   * Bitta kadrni chizadi. time — klip boshidan soniya (eksportdagi FFmpeg `t` bilan bir xil).
   * Tayyor bo'lmagan (planned) yoki noma'lum effektlar o'tkazib yuboriladi.
   */
  render(source: TexImageSource, sourceWidth: number, sourceHeight: number, chain: readonly ChainItem[], time: number, parts: readonly TransitionPart[] = []) {
    const gl = this.gl;
    const width = this.canvas.width;
    const height = this.canvas.height;
    if (!width || !height || !sourceWidth || !sourceHeight) return;
    this.ensureTargets(width, height);

    gl.bindTexture(gl.TEXTURE_2D, this.source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

    const effectSteps = chain
      .filter((item) => SHADERS[item.id] && getEffect(item.id)?.status === "ready")
      .map((item) => {
        const [a, b] = getEffect(item.id)!.params.map((param) => item.params[param.key] ?? param.default);
        return { key: String(item.id), code: SHADERS[item.id], a: a ?? 0, b: b ?? 0 };
      });
    // O'tishlar effektlardan keyin; faqat o'z oynasida (kuch > 0) chiziladi
    const transitionSteps = parts
      .map((part) => ({ part, strength: transitionStrength(part, time) }))
      .filter(({ part, strength }) => strength > 0.001 && TRANSITION_SHADERS[part.id])
      .map(({ part, strength }) => ({ key: `t${part.id}`, code: TRANSITION_SHADERS[part.id], a: strength, b: part.dir }));
    const steps = [...effectSteps, ...transitionSteps];
    const canvasAspect = width / height;
    const sourceAspect = sourceWidth / sourceHeight;
    const scale = canvasAspect > sourceAspect ? [sourceAspect / canvasAspect, 1] : [1, canvasAspect / sourceAspect];

    const fit = this.compile("fit", FIT);
    this.draw(fit, this.source, steps.length ? this.targets[0].fbo : null, (p) => gl.uniform2f(p.uniforms.u_scale, scale[0], scale[1]));
    steps.forEach((step, index) => {
      const program = this.compile(step.key, step.code);
      const input = this.targets[index % 2].texture;
      const output = index === steps.length - 1 ? null : this.targets[(index + 1) % 2].fbo;
      this.draw(program, input, output, (p) => {
        gl.uniform1f(p.uniforms.u_time, time);
        gl.uniform1f(p.uniforms.u_a, step.a);
        gl.uniform1f(p.uniforms.u_b, step.b);
      });
    });
  }

  dispose() {
    const gl = this.gl;
    for (const { program } of this.programs.values()) gl.deleteProgram(program);
    for (const target of this.targets) {
      gl.deleteFramebuffer(target.fbo);
      gl.deleteTexture(target.texture);
    }
    gl.deleteTexture(this.source);
    gl.deleteBuffer(this.buffer);
    // Kontekstni "loseContext" bilan o'chirmaymiz: React o'sha canvas'ni qayta ulasa, o'lik kontekst qaytib kelardi

  }
}
