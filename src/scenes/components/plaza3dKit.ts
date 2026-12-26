import type * as THREE_NS from 'three';

/**
 * 3D 廣場（T074）用的零件：程式產生的材質貼圖（顏色＋凹凸）、曲面屋頂的形狀。
 * 做法參考 Jimmy 的「山月酒館」：貼圖和模型都用程式算出來，不放任何外部檔案。
 */

type Three = typeof THREE_NS;

// ---- 雜訊 ----

function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** 可以無縫重複的平滑雜訊：per 是一圈有幾格 */
function vnoise(x: number, y: number, per: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let fx = x - xi;
  let fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const m = (v: number): number => ((v % per) + per) % per;
  const a = hash(m(xi), m(yi));
  const b = hash(m(xi + 1), m(yi));
  const c = hash(m(xi), m(yi + 1));
  const d = hash(m(xi + 1), m(yi + 1));
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** 幾層雜訊疊起來（u、v 是 0 到 1，結果也大約 0 到 1） */
export function fbm(u: number, v: number, per: number, octaves = 4): number {
  let amp = 0.5;
  let sum = 0;
  let p = per;
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(u * p + i * 7.3, v * p + i * 3.1, p);
    p *= 2;
    amp *= 0.5;
  }
  return sum / (1 - Math.pow(0.5, octaves));
}

// ---- 貼圖 ----

export interface Maps {
  map: THREE_NS.CanvasTexture;
  normalMap: THREE_NS.CanvasTexture;
}

export type RGB = [number, number, number];

/**
 * 產生一組貼圖：sample 回傳每一點的顏色（0 到 1）與高度（0 到 1），
 * 凹凸貼圖由高度算出來。貼圖可以無縫重複。
 */
export function makeMaps(
  T: Three,
  size: number,
  bump: number,
  sample: (u: number, v: number) => { c: RGB; h: number },
): Maps {
  const colors = new Uint8ClampedArray(size * size * 4);
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const s = sample((x + 0.5) / size, (y + 0.5) / size);
      const i = (y * size + x) * 4;
      // 存成 sRGB
      colors[i] = Math.pow(Math.min(1, Math.max(0, s.c[0])), 1 / 2.2) * 255;
      colors[i + 1] = Math.pow(Math.min(1, Math.max(0, s.c[1])), 1 / 2.2) * 255;
      colors[i + 2] = Math.pow(Math.min(1, Math.max(0, s.c[2])), 1 / 2.2) * 255;
      colors[i + 3] = 255;
      heights[y * size + x] = s.h;
    }
  }
  const normals = new Uint8ClampedArray(size * size * 4);
  const at = (x: number, y: number): number =>
    heights[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * bump * size * 0.01;
      const dy = (at(x, y + 1) - at(x, y - 1)) * bump * size * 0.01;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      normals[i] = (-dx / len) * 127.5 + 127.5;
      // 畫布的 y 往下、貼圖的 v 往上
      normals[i + 1] = (dy / len) * 127.5 + 127.5;
      normals[i + 2] = (1 / len) * 127.5 + 127.5;
      normals[i + 3] = 255;
    }
  }
  const toTex = (data: Uint8ClampedArray, srgb: boolean): THREE_NS.CanvasTexture => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    img.data.set(data);
    ctx.putImageData(img, 0, 0);
    const tex = new T.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.anisotropy = 8;
    if (srgb) tex.colorSpace = T.SRGBColorSpace;
    return tex;
  };
  return { map: toTex(colors, true), normalMap: toTex(normals, false) };
}

const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const mul = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 琉璃瓦：一格貼圖是 4 行 4 列的筒瓦，每片顏色略有深淺，瓦溝比較暗 */
export function roofTileMaps(
  T: Three,
  base: RGB = [0.05, 0.36, 0.33],
  lite: RGB = [0.12, 0.52, 0.47],
): Maps {
  return makeMaps(T, 256, 5, (u, v) => {
    const cols = 4;
    const rows = 4;
    const cx = u * cols;
    const ci = Math.floor(cx);
    const fx = cx - ci;
    const ry = v * rows;
    const ri = Math.floor(ry);
    const fy = ry - ri;
    // 筒瓦是半圓，兩片之間是瓦溝
    const round = Math.sqrt(Math.max(0, 1 - Math.pow(fx * 2 - 1, 2) * 1.15));
    // 每一排壓著下一排，下緣凸起來
    const lap = smooth(0.0, 0.16, fy) * (1 - 0.25 * fy);
    const h = round * (0.55 + 0.45 * lap);
    const tint = hash(ci + 31, ri + 17);
    const n = fbm(u, v, 24, 3);
    let c = mix(base, lite, 0.25 + 0.5 * tint);
    c = mul(c, 0.55 + 0.55 * round);
    c = mul(c, 0.82 + 0.3 * n);
    c = mul(c, 0.7 + 0.3 * lap);
    return { c, h };
  });
}

/** 0xRRGGBB（螢幕上的顏色）換成計算用的線性顏色 */
export function rgbOf(hex: number): RGB {
  const f = (v: number): number => Math.pow(v / 255, 2.2);
  return [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)];
}

/** 草地／沙地／雪地：灰白底的細顆粒與一叢一叢的深淺，顏色由材質另外上 */
export function turfMaps(T: Three): Maps {
  return makeMaps(T, 512, 2.2, (u, v) => {
    const patch = fbm(u, v, 5, 4);
    const blade = fbm(u, v * 0.6, 90, 3);
    const speck = fbm(u + 0.3, v + 0.6, 40, 2);
    const k = 0.72 + 0.3 * patch + 0.16 * blade - 0.08 * speck;
    return { c: [k, k, k * 0.98], h: 0.3 * patch + 0.7 * blade };
  });
}

/** 粉刷牆：灰白底、很淡的斑駁與刷痕，顏色由材質另外上 */
export function stuccoMaps(T: Three): Maps {
  return makeMaps(T, 256, 1.1, (u, v) => {
    const a = fbm(u, v, 5, 4);
    const b = fbm(u, v, 80, 3);
    const k = 0.86 + 0.12 * a + 0.06 * b;
    return { c: [k, k, k], h: 0.4 + 0.35 * a + 0.25 * b };
  });
}

/** 原木：淺色直木紋，一格貼圖是四片木板，顏色由材質另外上 */
export function woodMaps(T: Three): Maps {
  return makeMaps(T, 256, 2.4, (u, v) => {
    const boards = 4;
    const bx = u * boards;
    const bi = Math.floor(bx);
    const fx = bx - bi;
    const seam = smooth(0.0, 0.06, Math.min(fx, 1 - fx));
    const warp = fbm(u, v, 4, 3) * 0.05;
    const grain = fbm(u * 3 + warp + bi * 0.37, v * 0.07, 70, 4);
    const knot = smooth(0.78, 0.9, fbm(u + bi * 0.21, v, 7, 3));
    const k = (0.68 + 0.34 * grain) * (0.9 + 0.1 * hash(bi + 5, 3)) * (1 - 0.35 * knot);
    return { c: mul([1, 0.97, 0.92], k * (0.55 + 0.45 * seam)), h: seam * (0.5 + 0.5 * grain) };
  });
}

/** 石板地：錯開的大石板，縫比較深，表面有細細的顆粒 */
export function pavingMaps(T: Three): Maps {
  return makeMaps(T, 512, 3.2, (u, v) => {
    const rows = 4;
    const ry = v * rows;
    const ri = Math.floor(ry);
    const fy = ry - ri;
    const cols = 4;
    const cx = u * cols + (ri % 2) * 0.5;
    const ci = Math.floor(cx) % cols;
    const fx = cx - Math.floor(cx);
    const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
    const gap = smooth(0.012, 0.04, edge);
    const tint = hash(ci + 3, ri + 11);
    const grain = fbm(u, v, 48, 4);
    const blot = fbm(u + 0.37, v + 0.11, 6, 3);
    const warm: RGB = [0.8, 0.72, 0.58];
    const cool: RGB = [0.7, 0.68, 0.62];
    let c = mix(warm, cool, tint);
    c = mul(c, 0.8 + 0.22 * grain + 0.14 * blot);
    c = mix([0.36, 0.31, 0.25], c, gap);
    return { c, h: gap * (0.75 + 0.2 * grain) };
  });
}

/** 白石（台基、欄杆、噴泉）：很淡的雲紋與細顆粒 */
export function marbleMaps(T: Three): Maps {
  return makeMaps(T, 256, 1.4, (u, v) => {
    const cloud = fbm(u, v, 5, 4);
    const grain = fbm(u, v, 64, 3);
    const vein = smooth(0.47, 0.5, Math.abs(fbm(u + 0.2, v + 0.7, 4, 4) - 0.5) * -1 + 0.5);
    let c: RGB = [0.9, 0.87, 0.8];
    c = mul(c, 0.84 + 0.14 * cloud + 0.08 * grain);
    c = mix(c, [0.72, 0.7, 0.66], vein * 0.35);
    return { c, h: 0.5 + 0.3 * grain + 0.2 * cloud };
  });
}

/** 粉牆：米白色，有一點斑駁 */
export function plasterMaps(T: Three): Maps {
  return makeMaps(T, 256, 1.2, (u, v) => {
    const a = fbm(u, v, 6, 4);
    const b = fbm(u, v, 70, 3);
    const c = mul([0.93, 0.86, 0.72], 0.85 + 0.14 * a + 0.07 * b);
    return { c, h: 0.4 + 0.35 * a + 0.25 * b };
  });
}

/** 朱漆木頭：直的木紋，顏色深淺不一 */
export function lacquerMaps(T: Three): Maps {
  return makeMaps(T, 256, 1.6, (u, v) => {
    const warp = fbm(u, v, 4, 3) * 0.06;
    const grain = fbm(u + warp, v * 0.08, 60, 4);
    const a = fbm(u, v, 5, 3);
    const c = mul([0.62, 0.1, 0.07], 0.72 + 0.4 * grain + 0.16 * a);
    return { c, h: 0.4 + 0.6 * grain };
  });
}

/** 樹皮 */
export function barkMaps(T: Three): Maps {
  return makeMaps(T, 256, 4, (u, v) => {
    const warp = fbm(u, v, 5, 3) * 0.1;
    const ridge = Math.abs(fbm(u + warp, v * 0.25, 18, 4) - 0.5) * 2;
    const c = mul([0.33, 0.2, 0.13], 0.55 + 0.75 * ridge);
    return { c, h: ridge };
  });
}

/** 格子門窗：朱紅的框，裡面是斜格子，後面是暗的 */
export function latticeMaps(T: Three, door: boolean): Maps {
  return makeMaps(T, 256, 3.5, (u, v) => {
    const frame = Math.min(u, 1 - u, v, 1 - v);
    const red: RGB = [0.58, 0.09, 0.06];
    const dark: RGB = [0.1, 0.05, 0.04];
    const gold: RGB = [0.85, 0.6, 0.2];
    if (frame < 0.05) return { c: red, h: 1 };
    // 門的下半是實心的裙板，上半是格子；窗整片都是格子
    const solid = door && v > 0.58;
    if (solid) {
      const inset = Math.min(u - 0.05, 0.95 - u, v - 0.58, 0.95 - v);
      const panel = smooth(0.02, 0.06, inset);
      const stud = Math.hypot(u - 0.5, (v - 0.77) * 1.0) < 0.035;
      return { c: stud ? gold : mul(red, 0.75 + 0.25 * panel), h: stud ? 1 : 0.6 + 0.3 * panel };
    }
    const k = 7;
    const a = Math.abs((((u + v) * k) % 1) - 0.5);
    const b = Math.abs((((((u - v) * k) % 1) + 1) % 1) - 0.5);
    const bar = Math.min(a, b) < 0.1 || (door && Math.abs(v - 0.56) < 0.025);
    return { c: bar ? mul(red, 1.05) : dark, h: bar ? 0.8 : 0 };
  });
}

/** 彩繪橫樑：青綠底、金線、一格一格的花樣；左右可以無縫重複 */
export function paintedBeamTexture(T: Three): THREE_NS.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 64;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#1c5f8f';
  c.fillRect(0, 0, 256, 64);
  c.fillStyle = '#1f8a6b';
  c.fillRect(0, 14, 256, 36);
  c.fillStyle = '#d9a63a';
  c.fillRect(0, 0, 256, 5);
  c.fillRect(0, 59, 256, 5);
  c.fillRect(0, 12, 256, 3);
  c.fillRect(0, 49, 256, 3);
  for (let i = 0; i < 4; i++) {
    const x = i * 64 + 32;
    c.fillStyle = '#d9a63a';
    c.beginPath();
    c.ellipse(x, 32, 22, 13, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = i % 2 ? '#b8322a' : '#1c5f8f';
    c.beginPath();
    c.ellipse(x, 32, 17, 9, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#f3e3b0';
    c.beginPath();
    c.arc(x, 32, 4, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#d9a63a';
    c.fillRect(i * 64 - 1, 14, 3, 36);
  }
  const tex = new T.CanvasTexture(cv);
  tex.wrapS = T.RepeatWrapping;
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// ---- 曲面屋頂 ----

interface Sample {
  x: number;
  z: number;
  /** 0 是邊的中間、1 是角 */
  corner: number;
  /** 沿著屋簷走了多遠 */
  along: number;
}

/** 繞一圈的取樣點：corners 是外框的角（逆時針），每一邊取 n 段 */
function perimeter(corners: [number, number][], n: number): Sample[] {
  const out: Sample[] = [];
  let along = 0;
  for (let k = 0; k < corners.length; k++) {
    const a = corners[k];
    const b = corners[(k + 1) % corners.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      out.push({
        x: a[0] + (b[0] - a[0]) * t,
        z: a[1] + (b[1] - a[1]) * t,
        corner: Math.abs(t - 0.5) * 2,
        along: along + len * t,
      });
    }
    along += len;
  }
  // 收尾：回到第一個角，貼圖才接得起來
  out.push({ x: corners[0][0], z: corners[0][1], corner: 1, along });
  return out;
}

export interface RoofShape {
  /** 屋簷外框的角（逆時針，x、z） */
  outer: [number, number][];
  /** 屋脊那一圈的角，數量和 outer 一樣 */
  inner: [number, number][];
  /** 屋脊比屋簷高多少 */
  rise: number;
  /** 屋角往上翹多少 */
  lift: number;
}

/** 四角屋頂：屋脊是一條線（hw 大於 hd 時） */
export function rectRoof(hw: number, hd: number, rise: number, lift: number): RoofShape {
  const ridge = Math.max(0.05, hw - hd * 0.92);
  return {
    outer: [
      [hw, hd],
      [hw, -hd],
      [-hw, -hd],
      [-hw, hd],
    ],
    inner: [
      [ridge, 0.06],
      [ridge, -0.06],
      [-ridge, -0.06],
      [-ridge, 0.06],
    ],
    rise,
    lift,
  };
}

/** 多角攢尖頂（塔、亭子）：屋脊收成一個尖 */
export function polyRoof(radius: number, sides: number, rise: number, lift: number): RoofShape {
  const ring = (r: number): [number, number][] =>
    Array.from({ length: sides }, (_, i) => {
      const a = -(i / sides) * Math.PI * 2 + Math.PI / sides;
      return [Math.cos(a) * r, Math.sin(a) * r] as [number, number];
    });
  return { outer: ring(radius), inner: ring(radius * 0.06), rise, lift };
}

/** 屋面上的一點：t 0 是屋脊、1 是屋簷。坡度上陡下緩，屋角翹起來並往外伸一點 */
export function roofPoint(
  shape: RoofShape,
  o: { x: number; z: number; corner: number },
  i: { x: number; z: number },
  t: number,
): [number, number, number] {
  const flare = 1 + 0.07 * Math.pow(o.corner, 3) * Math.pow(t, 3);
  const k = Math.pow(t, 0.92);
  const x = i.x + (o.x * flare - i.x) * k;
  const z = i.z + (o.z * flare - i.z) * k;
  const y =
    shape.rise * Math.pow(1 - t, 1.9) + shape.lift * Math.pow(o.corner, 2.6) * Math.pow(t, 3);
  return [x, y, z];
}

/**
 * 屋面的網格。貼圖座標：u 沿著屋簷（一格貼圖寬 tile 公尺）、v 從屋脊到屋簷。
 * 回傳屋面，以及屋簷那一圈的點（給瓦當、封簷板用）。
 */
export function roofGeometry(
  T: Three,
  shape: RoofShape,
  perSide: number,
  rows: number,
  tile: number,
): { geo: THREE_NS.BufferGeometry; eave: [number, number, number][]; slope: number } {
  const outer = perimeter(shape.outer, perSide);
  const inner = perimeter(shape.inner, perSide);
  const cols = outer.length;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const eave: [number, number, number][] = [];
  // 屋面的斜長，貼圖直的方向用
  const mid = Math.floor(perSide / 2);
  let slope = 0;
  let last = roofPoint(shape, outer[mid], inner[mid], 0);
  for (let j = 1; j <= rows; j++) {
    const p = roofPoint(shape, outer[mid], inner[mid], j / rows);
    slope += Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]);
    last = p;
  }
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    for (let c = 0; c < cols; c++) {
      const p = roofPoint(shape, outer[c], inner[c], t);
      pos.push(p[0], p[1], p[2]);
      uv.push(outer[c].along / tile, (t * slope) / tile);
      if (j === rows) eave.push(p);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = j * cols + c;
      const b = a + 1;
      const d = a + cols;
      const e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return { geo, eave, slope };
}

/** 一圈直的帶子（封簷板）：沿著 ring 往下 drop 公尺 */
export function bandGeometry(
  T: Three,
  ring: [number, number, number][],
  drop: number,
  inset = 0,
): THREE_NS.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  ring.forEach((p, i) => {
    pos.push(p[0], p[1], p[2]);
    pos.push(p[0] * (1 - inset), p[1] - drop, p[2] * (1 - inset));
    if (i < ring.length - 1) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
