// Draws the city with WebGL. The ground is the flat picture of `page/draw.ts`. On it stand plain squares and designs, in
// three flat tones with hard shadows. A second pass draws a line wherever one thing ends and another begins.

import { HEIGHT, type Part, WIDTH } from "../sim";
import type { Color } from "../page/draw";
import type { Shown } from "../page/host";
import type { Camera } from "./camera.svelte";
import { joined, type Solid } from "./join";
import { Look, PER_COPY, PER_SQUARE, place, type Placed, tallAt } from "./place";

type Vector = [number, number, number];
/** `designs.json`. Colors are from 0 to 1. */
export interface Designs {
  designs: Record<string, { size: [number, number]; solids: Solid[] }>;
  /** In the shade, in between and in the sun. */
  tones: Vector[][];
  /** Which row is the grass. */
  grass: number;
  sun: Vector;
  /** The color of a shadow on grass. */
  shadow: Vector;
  ink: Vector;
  sky: Vector;
}

/** Below this small round things are drawn with fewer blocks, and the smallest not at all. */
const FINE_FROM = 34;
/** Shadows and lines are too small to see below this. Lines are at full strength so many pixels later. */
const DETAIL_FROM = 8;
const FULL_LINES = 24;
/** Screen pixels a tile for each pixel of a line's width. */
const LINE = 90;
/** More pixels than this for each screen pixel can't be told apart. */
export const DENSITY = 2;
/** Shadows are so much shorter than the sun makes them. */
const SHORTER = 0.5;
/** Tiles around the screen that are drawn too, because something tall can reach into it. */
const MARGIN = 4;
/** A triangle a player can't tell from a ball: below so many triangles, or larger than this, a solid stays as it is. */
const ROUND = { triangles: 18, largest: 0.4, least: 0.09, fatter: 0.56 };
/** What is no higher than this casts no shadow. */
const FLAT = 0.02;
/** The lines between tiles: their color, how solid they are and how wide in screen pixels. */
const GRID = { color: "808080", solid: 0.5, width: 1 };
/** Screen pixels a tile, from which the grid shows, and over how many more it gets to full strength. */
const [GRID_FROM, GRID_FADE] = [6, 10];
/** Floats in a corner of a design: place, direction, color and which solid. */
const PER_CORNER = 8;
const FLOAT = 4;
/** Of the edge of a square without a middle, in tiles. */
const THICK = "0.1";
/** The solid number of the grass under a design, which gets no line around it. */
const LAWN = -1;
/** And that of what fields have in common. */
const SHARED = -2;
const LAWN_HEIGHT = -0.0005;

const SCENE = `
  uniform mat4 view;
  uniform vec2 eye;
  // Bytes are all that the line pass gets: 0 never has a line, then the ground's uses, then everything that stands on it.
  int numberAt(vec2 at, int more) { return 16 + (more + int(at.x * 2.) * 37 + int(at.y * 2.) * 101) % 239; }`;
const DESIGN = [
  `${SCENE}
  layout(location=0) in vec3 position;
  layout(location=1) in vec3 normal;
  layout(location=2) in vec2 tag; // color, solid
  layout(location=3) in vec3 copy; // middle of the lot, quarter turns
  uniform vec2 slide; // of a shadow, for each tile of height
  uniform bool isShadow;
  out vec3 facing;
  flat out int color, solid;
  void main() {
    vec2 to = vec2[4](vec2(1, 0), vec2(0, 1), vec2(-1, 0), vec2(0, -1))[int(copy.z)];
    mat2 turn = mat2(to.x, to.y, -to.y, to.x);
    vec3 at = vec3(turn * position.xy + (copy.xy - eye) * vec2(1, -1), position.z);
    if (isShadow) at = vec3(at.xy + slide * at.z, .0035);
    // The light stays where it is when a building turns.
    facing = vec3(turn * normal.xy, normal.z);
    color = int(tag.x);
    // Below -1: shared by all fields that face the same way, by color.
    solid = isShadow ? 0 : tag.y < -1.5 ? numberAt(vec2(copy.z * .5, 0), color)
      : tag.y < 0. ? 1 : numberAt(copy.xy, int(tag.y));
    gl_Position = view * vec4(at, 1);
  }`,
  `
  in vec3 facing;
  flat in int color, solid;
  uniform sampler2D tones;
  uniform vec3 sun, shade;
  uniform bool isShadow;
  out vec4 seen;
  void main() {
    float light = dot(normalize(gl_FrontFacing ? facing : -facing), sun);
    int tone = light < .2 ? 0 : light < .55 ? 1 : 2;
    seen = vec4(isShadow ? shade : texelFetch(tones, ivec2(tone, color), 0).rgb, float(solid) / 255.);
  }`,
] as const;
const SQUARE = [
  `${SCENE}
  layout(location=0) in vec4 rect;
  layout(location=1) in vec4 look; // color, and a Look
  out vec2 tile, from;
  flat out vec2 size;
  flat out vec3 color;
  flat out int kind, solid;
  void main() {
    size = rect.zw;
    from = vec2(gl_VertexID & 1, gl_VertexID >> 1) * size;
    tile = rect.xy + from;
    color = look.rgb / 255.;
    kind = int(look.a);
    solid = kind == ${Look.Block} ? numberAt(rect.xy, 0) : 0;
    gl_Position = view * vec4((tile - eye) * vec2(1, -1), float(kind) * .001 - .002, 1);
  }`,
  `
  in vec2 tile, from;
  flat in vec2 size;
  flat in vec3 color;
  flat in int kind, solid;
  uniform sampler2D ground, uses;
  uniform vec3 line;
  uniform bool isLayer;
  uniform vec4 grid; // color, strength
  uniform float thick; // of a grid line, in pixels
  out vec4 seen;
  void main() {
    if (kind == ${Look.Ground}) {
      vec2 most = size - 1.;
      int use = int(texelFetch(uses, ivec2(clamp(tile, vec2(0), most)), 0).r * 255. + .5);
      seen = vec4(texture(ground, tile / size).rgb, float(1 + use) / 255.);
      return;
    }
    if (kind == ${Look.Grid}) {
      vec2 away = abs(fract(tile + .5) - .5) / fwidth(tile);
      seen = vec4(grid.rgb, grid.a * clamp((thick + 1.) * .5 - min(away.x, away.y), 0., 1.));
      return;
    }
    // Under a layer a building is only its edge, or it would hide the colors.
    bool isHollow = kind == ${Look.Frame} || (isLayer && kind == ${Look.Block});
    vec2 edge = min(from, size - from);
    if (isHollow && min(edge.x, edge.y) > ${THICK}) discard;
    seen = vec4(isLayer && kind == ${Look.Block} ? line : color, float(solid) / 255.);
  }`,
] as const;
const INK = [
  `void main() { gl_Position = vec4(gl_VertexID == 1 ? 3 : -1, gl_VertexID == 2 ? 3 : -1, 0, 1); }`,
  `
  uniform sampler2D picture;
  uniform vec3 line;
  uniform float width, strength;
  out vec4 seen;
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy), most = textureSize(picture, 0) - 1;
    vec4 here = texelFetch(picture, at, 0);
    float differs = 0.;
    // How many of eight neighbors are something else makes the line's edge soft.
    for (int i = 0; i < 8; i++) {
      float way = float(i) * .785398;
      ivec2 to = clamp(ivec2(floor(gl_FragCoord.xy + width * vec2(cos(way), sin(way)))), ivec2(0), most);
      float other = texelFetch(picture, to, 0).a;
      if (abs(other - here.a) > .001 && other > 0. && here.a > 0.) differs++;
    }
    seen = vec4(mix(here.rgb, line, clamp(differs / 3., 0., 1.) * strength), 1);
  }`,
] as const;

const minus = (a: Vector, b: Vector) => a.map((n, i) => n - b[i]!) as Vector;
const cross = ([a, b, c]: Vector, [d, e, f]: Vector): Vector => [
  b * f - c * e,
  c * d - a * f,
  a * e - b * d,
];
const heightOf = ({ points }: Solid) =>
  points.reduce((most, n, i) => (i % 3 === 2 ? Math.max(most, n) : most), 0);

/** From far away small round things, such as the crown of a tree, have eight sides. The smallest are gone. */
function simpler(solids: Solid[]): Solid[] {
  return solids.flatMap((solid) => {
    const { color, points, triangles } = solid;
    const ends = [0, 1, 2].map((axis) => {
      const all = points.filter((_, i) => i % 3 === axis);
      return [Math.min(...all), Math.max(...all)] as const;
    });
    const size = Math.max(...ends.map(([from, to]) => to - from));
    if (triangles.length / 3 < ROUND.triangles || size > ROUND.largest) return [solid];
    if (size < ROUND.least) return [];
    const corner = (axis: number, side: number) =>
      ends.map(
        ([from, to], i) => (from + to) / 2 + (i === axis ? side * (to - from) * ROUND.fatter : 0),
      );
    return [
      {
        color,
        // Around the middle, then the top and the bottom.
        points: [
          corner(0, 1),
          corner(1, 1),
          corner(0, -1),
          corner(1, -1),
          corner(2, 1),
          corner(2, -1),
        ].flat(),
        triangles: [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4, 1, 0, 5, 2, 1, 5, 3, 2, 5, 0, 3, 5],
      },
    ];
  });
}

/** A design as triangles around the middle of its lot. What casts a shadow is first, `casting` corners of it. */
function cornersOf([across, down]: [number, number], solids: Solid[], grass: number) {
  const corners: number[] = [];
  const isUp = (solid: Solid) => heightOf(solid) > FLAT;
  const add = ({ color, points, triangles, isShared }: Solid, number: number) => {
    const point = (i: number) => points.slice(i * 3, i * 3 + 3) as Vector;
    for (let t = 0; t < triangles.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((n) => point(triangles[t + n]!)) as [Vector, Vector, Vector];
      const normal = cross(minus(b, a), minus(c, a));
      const long = Math.hypot(...normal) || 1;
      for (const [x, y, z] of [a, b, c])
        corners.push(
          x - across / 2,
          y - down / 2,
          z,
          ...normal.map((n) => n / long),
          color,
          isShared ? SHARED : number,
        );
    }
  };
  const [up, flat] = [solids.filter(isUp), solids.filter((solid) => !isUp(solid))];
  up.forEach(add);
  const casting = corners.length / PER_CORNER;
  flat.forEach((solid, n) => add(solid, up.length + n));
  const z = LAWN_HEIGHT;
  const points = [0, 0, z, across, 0, z, across, down, z, 0, down, z];
  add({ color: grass, points, triangles: [0, 1, 2, 0, 2, 3] }, LAWN);
  return { corners: Float32Array.from(corners), casting };
}

interface Mesh {
  array: WebGLVertexArrayObject;
  copies: WebGLBuffer;
  corners: number;
  casting: number;
}
interface Program {
  program: WebGLProgram;
  at: Record<string, WebGLUniformLocation | null>;
}

export class Renderer {
  #gl: WebGL2RenderingContext;
  #canvas: HTMLCanvasElement;
  #designs: Designs;
  #programs: { design: Program; square: Program; ink: Program };
  /** Each design near by and from far away. */
  #meshes: Map<string, { fine: Mesh; coarse: Mesh }>;
  #heights: Map<string, number>;
  #highest: number;
  #squares: { array: WebGLVertexArrayObject; copies: WebGLBuffer };
  #tones: WebGLTexture;
  #ground: WebGLTexture;
  #uses: WebGLTexture;
  #picture: WebGLTexture;
  #depth: WebGLRenderbuffer;
  #target: WebGLFramebuffer;
  /** Grows with the most that was ever on the screen, so that a frame makes no garbage. */
  #seen = new Float32Array(1024);

  placed: Placed = { copies: new Map(), squares: new Float32Array(), tall: new Map(), plain: [] };

  /** Make a new one after the browser has taken the graphics away and given them back. */
  constructor(canvas: HTMLCanvasElement, designs: Designs) {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
    if (!gl) throw new Error("This browser has no WebGL 2.");
    this.#gl = gl;
    this.#canvas = canvas;
    this.#designs = designs;
    this.#programs = {
      design: this.#compile(...DESIGN),
      square: this.#compile(...SQUARE),
      ink: this.#compile(...INK),
    };
    const all = Object.entries(designs.designs);
    this.#heights = new Map(
      all.map(([name, { solids }]) => [name, Math.max(...solids.map(heightOf))]),
    );
    this.#highest = Math.max(...this.#heights.values());
    this.#meshes = new Map(
      all.map(([name, design]) => {
        const solids = joined(name, design.solids);
        const coarse = this.#mesh(design.size, simpler(solids));
        return [name, { fine: this.#mesh(design.size, solids), coarse }];
      }),
    );
    const copies = gl.createBuffer();
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, copies);
    for (const at of [0, 1]) this.#attribute(at, 4, PER_SQUARE, at * 4, 1);
    this.#squares = { array, copies };

    const { tones } = designs;
    this.#tones = this.#texture();
    const bytes = tones.flatMap((row) => row.flatMap((tone) => [...tone.map((n) => n * 255), 255]));
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      3,
      tones.length,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      Uint8Array.from(bytes, Math.round),
    );
    this.#ground = this.#texture(gl.LINEAR_MIPMAP_LINEAR);
    this.#uses = this.#texture();
    this.#picture = this.#texture();
    this.#depth = gl.createRenderbuffer();
    this.#target = gl.createFramebuffer();
    // It is drawn before the city is there.
    canvas.width = canvas.height = 0;
  }

  /** The grass of the designs, for the land around them. */
  static grass = ({ tones, grass }: Designs) => tones[grass]![2]!.map((n) => n * 255) as Color;
  /** The tile of the tall thing that is seen here on the screen, or null for the ground. */
  tallAt(camera: Camera, px: number, py: number): number | null {
    const heightOf = (design: string) => this.#heights.get(design)!;
    const ground = (height: number) => camera.groundAt(px, py + camera.rise(height));
    return tallAt(this.placed.tall, heightOf, this.#highest, ground);
  }

  #compile(corners: string, pixels: string): Program {
    const gl = this.#gl;
    const program = gl.createProgram();
    const parts = [
      [gl.VERTEX_SHADER, corners],
      [gl.FRAGMENT_SHADER, pixels],
    ] as const;
    const head = "#version 300 es\nprecision highp float; precision highp int;\n";
    for (const [type, text] of parts) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, head + text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost())
        throw new Error(gl.getShaderInfoLog(shader) ?? "");
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error(gl.getProgramInfoLog(program) ?? "");
    const at: Program["at"] = {};
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(program, i)!;
      at[name] = gl.getUniformLocation(program, name);
    }
    return { program, at };
  }
  /** Floats `from` on of every `each` in the bound buffer. With `copies` they change only once a copy. */
  #attribute(at: number, size: number, each: number, from: number, copies = 0) {
    const gl = this.#gl;
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, each * FLOAT, from * FLOAT);
    gl.vertexAttribDivisor(at, copies);
  }
  #mesh(size: [number, number], solids: Solid[]): Mesh {
    const gl = this.#gl;
    const { corners, casting } = cornersOf(size, solids, this.#designs.grass);
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    this.#attribute(0, 3, PER_CORNER, 0);
    this.#attribute(1, 3, PER_CORNER, 3);
    this.#attribute(2, 2, PER_CORNER, 6);
    const copies = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, copies);
    this.#attribute(3, PER_COPY, PER_COPY, 0, 1);
    return { array, copies, corners: corners.length / PER_CORNER, casting };
  }
  #texture(smaller: number = this.#gl.NEAREST): WebGLTexture {
    const gl = this.#gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, smaller);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

  /** What the ground looks like, one pixel a tile: see `paint`. And what it is used for, for the lines. */
  paint(tiles: OffscreenCanvas, { use }: Shown) {
    const gl = this.#gl;
    gl.bindTexture(gl.TEXTURE_2D, this.#ground);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, tiles);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, this.#uses);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, WIDTH, HEIGHT, 0, gl.RED, gl.UNSIGNED_BYTE, use);
  }
  place(city: Shown, parts: Part[]) {
    this.placed = place(city, parts);
  }

  #resize(width: number, height: number) {
    const [gl, canvas] = [this.#gl, this.#canvas];
    if (canvas.width === width && canvas.height === height) return;
    canvas.width = width;
    canvas.height = height;
    gl.bindTexture(gl.TEXTURE_2D, this.#picture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.#depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.#picture, 0);
    gl.framebufferRenderbuffer(
      gl.FRAMEBUFFER,
      gl.DEPTH_STENCIL_ATTACHMENT,
      gl.RENDERBUFFER,
      this.#depth,
    );
  }

  /** Puts the ones that are on the screen into a buffer, and says how many. */
  // ponytail: looks at every one each frame. Keep them by part of the map if a full one gets slow.
  #upload(all: Float32Array, each: number, buffer: WebGLBuffer, camera: Camera): number {
    const gl = this.#gl;
    const [a, b, c, d, e, f] = camera.matrix;
    const edge = MARGIN * camera.zoom;
    const [right, bottom] = [camera.width + edge, camera.height + edge];
    if (this.#seen.length < all.length) this.#seen = new Float32Array(all.length);
    let end = 0;
    for (let i = 0; i < all.length; i += each) {
      let [x, y, more] = [all[i]!, all[i + 1]!, 0];
      // A copy is placed by its middle, and a square by its corner.
      if (each === PER_SQUARE) {
        const [across, down] = [all[i + 2]!, all[i + 3]!];
        x += across / 2;
        y += down / 2;
        more = ((across + down) / 2) * camera.zoom;
      }
      const px = a * x + c * y + e;
      const py = b * x + d * y + f;
      if (px < -edge - more || py < -edge - more || px > right + more || py > bottom + more)
        continue;
      for (let n = 0; n < each; n++) this.#seen[end++] = all[i + n]!;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.#seen.subarray(0, end), gl.DYNAMIC_DRAW);
    return end / each;
  }

  /** `isLayer` when the ground shows a layer of the map: nothing stands on it then. */
  draw(camera: Camera, isLayer: boolean, hasGrid: boolean) {
    const gl = this.#gl;
    if (gl.isContextLost()) return;
    const { width, height, zoom, turn, tilt } = camera;
    const density = Math.min(DENSITY, devicePixelRatio);
    this.#resize(Math.round(width * density), Math.round(height * density));
    const { sun: light, shadow, ink, sky, tones, grass } = this.#designs;
    const { design, square, ink: lines } = this.#programs;

    // Only as deep as what is on the screen, because thin layers on the ground need every bit of it.
    const deep = -1 / ((height / 2 / zoom) * Math.tan(tilt) + MARGIN * 2);
    const [right, up] = [(2 * zoom) / width, (2 * zoom) / height];
    const [c, s, ct, st] = [Math.cos(turn), Math.sin(turn), Math.cos(tilt), Math.sin(tilt)];
    // One column after the other.
    const view = [
      [c * right, -s * ct * up, s * st * deep, 0],
      [s * right, c * ct * up, -c * st * deep, 0],
      [0, st * up, ct * deep, 0],
      [0, 0, 0, 1],
    ].flat();

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#target);
    gl.viewport(0, 0, this.#canvas.width, this.#canvas.height);
    gl.clearColor(...sky, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);

    const use = ({ program, at }: Program) => {
      gl.useProgram(program);
      gl.uniformMatrix4fv(at.view!, false, view);
      gl.uniform2f(at.eye!, camera.x, camera.y);
      return at;
    };
    const at = use(square);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.#uses);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.#ground);
    gl.uniform1i(at.ground!, 0);
    gl.uniform1i(at.uses!, 1);
    gl.uniform3fv(at.line!, ink);
    gl.uniform1i(at.isLayer!, Number(isLayer));
    gl.bindVertexArray(this.#squares.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#squares.copies);
    const whole = Float32Array.of(0, 0, WIDTH, HEIGHT, 0, 0, 0, Look.Ground);
    gl.bufferData(gl.ARRAY_BUFFER, whole, gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
    const { isFlat } = camera;
    if (!isFlat) {
      const { squares } = this.placed;
      const count = this.#upload(squares, PER_SQUARE, this.#squares.copies, camera);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }
    if (!isFlat && !isLayer) {
      const at = use(design);
      gl.bindTexture(gl.TEXTURE_2D, this.#tones);
      const long = Math.hypot(...light);
      const sun = light.map((n) => n / long) as Vector;
      gl.uniform3fv(at.sun!, sun);
      // A shadow makes any ground as much darker as it does grass.
      gl.uniform3fv(
        at.shade!,
        shadow.map((n, i) => n / tones[grass]![2]![i]!),
      );
      gl.uniform2f(at.slide!, (-sun[0] / sun[2]) * SHORTER, (-sun[1] / sun[2]) * SHORTER);
      const standing = [...this.placed.copies].map(([name, all]) => {
        const mesh = this.#meshes.get(name)![zoom < FINE_FROM ? "coarse" : "fine"];
        return { mesh, count: this.#upload(all, PER_COPY, mesh.copies, camera) };
      });
      const drawAll = (isShadow: boolean) => {
        gl.uniform1i(at.isShadow!, Number(isShadow));
        for (const { mesh, count } of standing) {
          gl.bindVertexArray(mesh.array);
          const corners = isShadow ? mesh.casting : mesh.corners;
          if (count) gl.drawArraysInstanced(gl.TRIANGLES, 0, corners, count);
        }
      };
      drawAll(false);
      if (zoom > DETAIL_FROM) {
        // Where two shadows meet it is no darker. The stencil counts them.
        gl.enable(gl.STENCIL_TEST);
        gl.stencilFunc(gl.EQUAL, 0, 1);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.ZERO, gl.SRC_COLOR, gl.ONE, gl.ZERO);
        drawAll(true);
        gl.disable(gl.BLEND);
        gl.disable(gl.STENCIL_TEST);
      }
    }

    const fade = Math.max(0, Math.min(1, (zoom - GRID_FROM) / GRID_FADE));
    if (hasGrid && fade) {
      // Last, over the ground and its shadows. What stands higher hides it.
      const at = use(square);
      const color = [0, 2, 4].map((n) => parseInt(GRID.color.slice(n, n + 2), 16) / 255) as Vector;
      gl.uniform4f(at.grid!, ...color, GRID.solid * fade);
      gl.uniform1f(at.thick!, GRID.width * density);
      gl.bindVertexArray(this.#squares.array);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.#squares.copies);
      const all = Float32Array.of(0, 0, WIDTH, HEIGHT, 0, 0, 0, Look.Grid);
      gl.bufferData(gl.ARRAY_BUFFER, all, gl.DYNAMIC_DRAW);
      gl.enable(gl.BLEND);
      // The alpha says what a pixel is, for the lines around things: it stays.
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.depthMask(false);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(lines.program);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, this.#picture);
    gl.uniform3fv(lines.at.line!, ink);
    gl.uniform1f(lines.at.width!, Math.max(0.7, Math.min(1, zoom / LINE) * density));
    const strength = Math.max(0, Math.min(1, (zoom - DETAIL_FROM) / FULL_LINES));
    gl.uniform1f(lines.at.strength!, strength);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** A browser only has so many graphics contexts. */
  end() {
    this.#gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
