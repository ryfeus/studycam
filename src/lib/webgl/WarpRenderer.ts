import type { Adjustments, Frame } from "../../types/calibration";
import type { Size } from "../geometry/coordinateMapping";

const vertex = `
  attribute vec2 position;
  varying vec2 page;
  void main() {
    gl_Position = vec4(position, 0., 1.);
    // Video texture uploads and the corner editor both start at top left.
    page = position * vec2(0.5, -0.5) + 0.5;
  }
`;

const fragment = `
  precision highp float;
  varying vec2 page;
  uniform sampler2D frame;
  uniform mat3 transform;
  uniform float brightness;
  uniform float contrast;
  uniform vec2 texel;
  uniform float sharpen;
  uniform int mode;
  uniform float cutoff;

  vec3 processPage(vec2 uv) {
    // The homography can extend outside the camera. Leave those portions
    // blank instead of stretching the last row or column over the page.
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec3(1.0);
    vec3 color = texture2D(frame, uv).rgb;
    // Add a high-pass detail layer only when requested. Offsets are in
    // camera pixels so sharpening stays consistent across export sizes.
    if (sharpen > 0.0) {
      vec2 dx = vec2(texel.x, 0.0);
      vec2 dy = vec2(0.0, texel.y);
      vec3 blur = 0.25 * (texture2D(frame, uv - dx).rgb + texture2D(frame, uv + dx).rgb
                        + texture2D(frame, uv - dy).rgb + texture2D(frame, uv + dy).rgb);
      color += sharpen * (color - blur);
    }
    color = (color - 0.5) * contrast + 0.5 + brightness;
    if (mode == 0) return color;
    float luminance = dot(color, vec3(0.2126, 0.7152, 0.0722));
    return vec3(mode == 2 ? step(cutoff, luminance) : luminance);
  }

  void main() {
    vec3 p = transform * vec3(page, 1.);
    gl_FragColor = vec4(processPage(p.xy / p.z), 1.);
  }
`;

export type View = {
  transform: Float32Array;
  sourceSize: Size;
  size: Size;
  adjustments: Adjustments;
};

export function createRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false });
  if (!gl)
    throw new Error("WebGL is unavailable. Enable graphics acceleration or use another browser.");

  const program = gl.createProgram();
  const triangle = gl.createBuffer();
  const texture = gl.createTexture();
  const dispose = () => {
    gl.useProgram(null);
    gl.deleteTexture(texture);
    gl.deleteBuffer(triangle);
    gl.deleteProgram(program);
  };

  try {
    if (!program || !texture || !triangle) throw new Error("Could not allocate graphics resources.");
    for (const [type, code] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("Could not create a graphics shader.");
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader) || "Could not compile the page shader.");
      }
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || "Could not link the page shader.");
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const uniform = (name: string) => gl.getUniformLocation(program, name);
    const transform = uniform("transform"),
      brightness = uniform("brightness");
    const contrast = uniform("contrast"),
      sharpen = uniform("sharpen");
    const texel = uniform("texel"),
      mode = uniform("mode"),
      cutoff = uniform("cutoff");
    gl.uniform1i(uniform("frame"), 0);

    return {
      dispose,
      upload(source: Frame) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      },
      draw({ size, sourceSize, adjustments, transform: matrix }: View) {
        if (canvas.width !== size.width || canvas.height !== size.height) {
          canvas.width = size.width;
          canvas.height = size.height;
        }
        gl.viewport(0, 0, size.width, size.height);
        gl.uniformMatrix3fv(transform, false, matrix);
        gl.uniform1f(brightness, adjustments.brightness / 100);
        gl.uniform1f(contrast, 1 + adjustments.contrast / 100);
        gl.uniform2f(texel, 1 / sourceSize.width, 1 / sourceSize.height);
        gl.uniform1f(sharpen, adjustments.sharpen / 50);
        gl.uniform1i(mode, { color: 0, grayscale: 1, ink: 2 }[adjustments.filter]);
        gl.uniform1f(cutoff, adjustments.threshold / 100);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
