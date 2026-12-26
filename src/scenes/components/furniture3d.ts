import type * as THREE_NS from 'three';
import { FURN3D_BOX } from './furnitureArt';
import { marbleMaps, stuccoMaps, woodMaps, type Maps } from './plaza3dKit';

/**
 * 「我的家」家具的立體模型（T078）。
 *
 * Jimmy 2026-12-26 看了 3D 背景後說「傢俱跟戶外的狗屋還是都沒有精緻化」。
 * 做法：每件家具用程式建一個立體模型（和背景同一套：分件的細節、程式貼圖、光影），
 * 在一個小小的「拍照台」算成一張去背的圖，再交給原本的畫面當圖片用。
 * 這樣擺放、拖曳、角色走到前面或後面、趴上去、鑽進去，全部照原本的規則，不用重寫。
 *
 * 單位就是原本畫家具用的格子：x 往右、y 往上、z 往鏡頭；家具的腳踩在 y = 0。
 * 「front」的零件另外再拍一張，疊在角色前面（紙箱的前板、泳池的水面、帳篷的門簾）。
 */

type Three = typeof THREE_NS;
type Mesh = THREE_NS.Mesh;
type Mat = THREE_NS.Material;
type RoundedBox =
  typeof import('three/examples/jsm/geometries/RoundedBoxGeometry.js').RoundedBoxGeometry;

/** 一張家具圖涵蓋的範圍（和 2D 畫的一樣以腳下中央為原點，y 往下是正的） */
export { FURN3D_BOX };

/** 鏡頭往下看幾度；原點在圖上的 y（留一點給往鏡頭伸出來的部分） */
const TILT = (20 * Math.PI) / 180;
const ORIGIN_Y = -8;

const WOOD = 0xb98a5a;
const WOOD_D = 0x8a5a30;
const CREAM = 0xfff3e0;
const RED = 0xd9534f;
const BLUE = 0x4f9fd8;
const GREEN = 0x5fae5a;
const YELLOW = 0xf4c430;
const GREY = 0xa9adb5;
const WATER = 0x6fc4ea;
const PINK = 0xf29bb5;

/** 建模用的小工具：每個函式放一個零件，位置的 y 都是「底部」的高度 */
class Kit {
  readonly root: THREE_NS.Group;
  private inFront = false;
  private readonly cache = new Map<string, Mat>();

  constructor(
    private readonly T: Three,
    private readonly Rounded: RoundedBox,
    private readonly tex: { wood: Maps; stone: Maps; cloth: Maps },
  ) {
    this.root = new T.Group();
  }

  private m(key: string, make: () => Mat): Mat {
    let v = this.cache.get(key);
    if (!v) {
      v = make();
      this.cache.set(key, v);
    }
    return v;
  }

  private textured(
    kind: 'wood' | 'stone' | 'cloth',
    color: number,
    rough: number,
    bump: number,
  ): Mat {
    const T = this.T;
    return this.m(`${kind}${color}`, () => {
      const maps = this.tex[kind];
      return new T.MeshStandardMaterial({
        color,
        map: maps.map,
        normalMap: maps.normalMap,
        normalScale: new T.Vector2(bump, bump),
        roughness: rough,
      });
    });
  }

  /** 木頭 */
  W(color: number = WOOD): Mat {
    return this.textured('wood', color, 0.62, 1.1);
  }
  /** 布、軟墊 */
  C(color: number): Mat {
    return this.textured('cloth', color, 0.96, 1.6);
  }
  /** 石頭、陶 */
  S(color: number): Mat {
    return this.textured('stone', color, 0.8, 1);
  }
  /** 上漆的平滑表面、塑膠 */
  P(color: number, rough = 0.55): Mat {
    return this.m(
      `p${color}|${rough}`,
      () => new this.T.MeshStandardMaterial({ color, roughness: rough }),
    );
  }
  /** 金屬（啞光，不會閃） */
  M(color: number): Mat {
    return this.m(
      `m${color}`,
      () => new this.T.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.55 }),
    );
  }
  /** 會發光的（燈、火、螢幕） */
  G(color: number, power = 1): Mat {
    return this.m(
      `g${color}|${power}`,
      () =>
        new this.T.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: power,
          roughness: 0.8,
        }),
    );
  }
  /** 水、玻璃 */
  A(color: number, opacity = 0.8): Mat {
    return this.m(
      `a${color}|${opacity}`,
      () =>
        new this.T.MeshStandardMaterial({
          color,
          roughness: 0.18,
          metalness: 0.05,
          transparent: true,
          opacity,
        }),
    );
  }

  /** 之後放的零件算「擋在角色前面」的那一層 */
  front(fn: () => void): void {
    this.inFront = true;
    fn();
    this.inFront = false;
  }

  private add(geo: THREE_NS.BufferGeometry, mat: Mat, x: number, y: number, z: number): Mesh {
    const mesh = new this.T.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.front = this.inFront;
    this.root.add(mesh);
    return mesh;
  }

  /** 方塊：寬、高、深；r 是圓角。貼圖照實際大小鋪 */
  b(w: number, h: number, d: number, x: number, y: number, z: number, mat: Mat, r = 1.5): Mesh {
    const rad = Math.min(r, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01);
    const geo = rad > 0.2 ? new this.Rounded(w, h, d, 3, rad) : new this.T.BoxGeometry(w, h, d);
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const ax = Math.abs(nor.getX(i));
      const ay = Math.abs(nor.getY(i));
      const az = Math.abs(nor.getZ(i));
      // 木紋順著最長的那一邊
      let u: number;
      let v: number;
      if (ay >= ax && ay >= az)
        [u, v] = w >= d ? [pos.getZ(i), pos.getX(i)] : [pos.getX(i), pos.getZ(i)];
      else if (ax >= az) [u, v] = h >= d ? [pos.getZ(i), pos.getY(i)] : [pos.getY(i), pos.getZ(i)];
      else [u, v] = h >= w ? [pos.getX(i), pos.getY(i)] : [pos.getY(i), pos.getX(i)];
      uv.setXY(i, u / 60, v / 60);
    }
    return this.add(geo, mat, x, y + h / 2, z);
  }

  /** 圓柱或圓台：上半徑、下半徑、高 */
  c(rt: number, rb: number, h: number, x: number, y: number, z: number, mat: Mat, seg = 24): Mesh {
    return this.add(new this.T.CylinderGeometry(rt, rb, h, seg), mat, x, y + h / 2, z);
  }

  /** 球：中心在 (x, y, z)；s 可以壓扁拉長 */
  s(
    r: number,
    x: number,
    y: number,
    z: number,
    mat: Mat,
    s: [number, number, number] = [1, 1, 1],
  ): Mesh {
    const mesh = this.add(new this.T.SphereGeometry(r, 24, 16), mat, x, y, z);
    mesh.scale.set(s[0], s[1], s[2]);
    return mesh;
  }

  /** 旋轉體：輪廓 [半徑, 高度]，由上往下寫（面才會朝外） */
  l(profile: [number, number][], x: number, y: number, z: number, mat: Mat, seg = 28): Mesh {
    const T = this.T;
    const geo = new T.LatheGeometry(
      profile.map(([r, h]) => new T.Vector2(r, h)),
      seg,
    );
    const mesh = this.add(geo, mat, x, y, z);
    (mat as THREE_NS.MeshStandardMaterial).side = T.DoubleSide;
    return mesh;
  }

  /** 圓環：大半徑、管子半徑；預設平放在地上 */
  t(R: number, r: number, x: number, y: number, z: number, mat: Mat, flat = true): Mesh {
    const mesh = this.add(new this.T.TorusGeometry(R, r, 12, 32), mat, x, y, z);
    if (flat) mesh.rotation.x = Math.PI / 2;
    return mesh;
  }

  /** 圓錐或多角錐 */
  k(r: number, h: number, x: number, y: number, z: number, mat: Mat, seg = 20): Mesh {
    return this.add(new this.T.ConeGeometry(r, h, seg), mat, x, y + h / 2, z);
  }

  /** 圓錐面的一片（傘面）：從 a0 開始、張開 span 這麼多 */
  sector(
    r: number,
    h: number,
    a0: number,
    span: number,
    x: number,
    y: number,
    z: number,
    mat: Mat,
  ): Mesh {
    const T = this.T;
    (mat as THREE_NS.MeshStandardMaterial).side = T.DoubleSide;
    return this.add(new T.ConeGeometry(r, h, 3, 1, true, a0, span), mat, x, y + h / 2, z);
  }

  /** 立著的一片多邊形（布、板子）：點是 [x, y]，放在深度 z */
  poly(pts: [number, number][], z: number, mat: Mat): Mesh {
    const T = this.T;
    const shape = new T.Shape(pts.map(([x, y]) => new T.Vector2(x, y)));
    const geo = new T.ShapeGeometry(shape);
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 60, uv.getY(i) / 60);
    (mat as THREE_NS.MeshStandardMaterial).side = T.DoubleSide;
    return this.add(geo, mat, 0, 0, z);
  }

  /** 兩點之間的一根桿子 */
  rod(a: [number, number, number], b: [number, number, number], r: number, mat: Mat): Mesh {
    const T = this.T;
    const va = new T.Vector3(...a);
    const vb = new T.Vector3(...b);
    const len = va.distanceTo(vb);
    const mesh = this.add(new T.CylinderGeometry(r, r, len, 10), mat, 0, 0, 0);
    mesh.position.copy(va).add(vb).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), vb.sub(va).normalize());
    return mesh;
  }

  /** 平躺的橢圓片（水面、地毯）：寬 w、深 d */
  disc(w: number, d: number, x: number, y: number, z: number, mat: Mat, thick = 1): Mesh {
    const mesh = this.add(
      new this.T.CylinderGeometry(0.5, 0.5, thick, 40),
      mat,
      x,
      y + thick / 2,
      z,
    );
    mesh.scale.set(w, 1, d);
    mesh.castShadow = thick > 2;
    return mesh;
  }

  /** 一團葉子或花：幾顆小球聚在一起 */
  puff(x: number, y: number, z: number, r: number, colors: number[], n = 7, seed = 1): void {
    let k = seed * 7919 + 13;
    const rnd = (): number => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2;
      const e = rnd() * 0.9;
      const q = r * (0.45 + rnd() * 0.3);
      const mesh = this.add(
        new this.T.IcosahedronGeometry(q, 2),
        this.P(colors[i % colors.length], 0.95),
        x + Math.cos(a) * r * 0.6 * (1 - e * 0.5),
        y + e * r * 0.9,
        z + Math.sin(a) * r * 0.5,
      );
      mesh.scale.y = 0.9;
    }
  }

  /** 火焰：幾片發光的尖錐 */
  flame(x: number, y: number, z: number, s: number): void {
    this.k(9 * s, 34 * s, x, y, z, this.G(0xf28a2a, 1.3), 8);
    this.k(6 * s, 24 * s, x - 7 * s, y, z + 2 * s, this.G(0xf2a03d, 1.3), 8).rotation.z = 0.25;
    this.k(6 * s, 22 * s, x + 8 * s, y, z + 1 * s, this.G(0xf28a2a, 1.3), 8).rotation.z = -0.3;
    this.k(4.5 * s, 18 * s, x + 1 * s, y, z + 5 * s, this.G(YELLOW, 1.5), 8);
  }
}

type Model = (k: Kit) => void;

const MODELS: Record<string, Model> = {
  // ---------------- 屋內 ----------------
  sofa: (k) => {
    const body = k.C(0xc86f5a);
    const dark = k.C(0xb55a48);
    const seat = k.C(0xe08a72);
    for (const x of [-52, 52]) for (const z of [-14, 16]) k.c(3, 2.4, 6, x, 0, z, k.W(WOOD_D), 10);
    k.b(124, 16, 44, 0, 5, 0, dark, 5);
    k.b(124, 44, 14, 0, 18, -16, body, 7);
    k.b(50, 9, 30, -26, 20, 4, seat, 4.5);
    k.b(50, 9, 30, 26, 20, 4, seat, 4.5);
    for (const sx of [-1, 1]) k.b(18, 34, 44, sx * 61, 5, 0, dark, 8);
    k.b(22, 20, 8, -34, 30, -6, k.C(0xf6d98a), 4).rotation.x = -0.25;
  },
  armchair: (k) => {
    const body = k.C(0x5f9ea8);
    const dark = k.C(0x4a8792);
    for (const x of [-26, 26]) for (const z of [-12, 14]) k.c(3, 2.4, 6, x, 0, z, k.W(WOOD_D), 10);
    k.b(64, 14, 40, 0, 5, 0, dark, 5);
    k.b(60, 42, 14, 0, 16, -14, body, 8);
    k.b(44, 9, 28, 0, 18, 4, k.C(0x7fbcc6), 4.5);
    for (const sx of [-1, 1]) k.b(14, 30, 40, sx * 31, 5, 0, dark, 7);
  },
  rug: (k) => {
    k.disc(150, 100, 0, 0, 0, k.C(0xe9b872), 1.6);
    k.disc(116, 76, 0, 1.2, 0, k.C(0xf6dba0), 1);
    k.disc(70, 44, 0, 1.8, 0, k.C(RED), 0.8);
    k.t(66, 1.2, 0, 2, 0, k.C(0xc9903a)).scale.set(1, 0.67, 1);
  },
  cattree: (k) => {
    const rope = k.C(0xc9a86a);
    const pad = k.C(0xe6d3b3);
    k.b(70, 6, 46, 0, 0, 0, k.C(0xd8c3a5), 2.5);
    k.c(6, 6, 58, -2, 6, 0, rope);
    for (let y = 10; y < 60; y += 5) k.t(6.2, 0.9, -2, y, 0, k.C(0xa98a52));
    k.b(56, 6, 40, -12, 64, 0, pad, 2.5);
    k.c(6, 6, 50, 17, 70, 0, rope);
    for (let y = 74; y < 118; y += 5) k.t(6.2, 0.9, 17, y, 0, k.C(0xa98a52));
    k.b(60, 6, 40, 16, 120, 0, pad, 2.5);
    // 中間的小窩
    k.b(30, 26, 30, -24, 22, 6, k.C(WOOD), 6);
    k.s(8.5, -24, 35, 21.5, k.P(0x3a2616, 0.95), [1, 1, 0.25]);
    // 垂下來的小球
    k.rod([36, 120, 14], [38, 102, 16], 0.5, k.P(WOOD_D));
    k.s(5, 38, 98, 16, k.C(RED));
  },
  box: (k) => {
    const card = k.C(0xd9b27c);
    const inner = k.C(0x9a7446);
    k.b(80, 30, 3, 0, 0, -22, card, 0.5);
    for (const sx of [-1, 1]) k.b(3, 30, 46, sx * 38.5, 0, 0, card, 0.5);
    k.b(76, 2, 44, 0, 0, 0, inner, 0);
    // 打開的蓋子
    for (const sx of [-1, 1]) {
      const flap = k.b(22, 2, 44, sx * 50, 34, 0, k.C(0xcfa26a), 0.5);
      flap.rotation.z = sx * 0.75;
    }
    const back = k.b(78, 2, 20, 0, 36, -30, k.C(0xcfa26a), 0.5);
    back.rotation.x = -0.9;
    k.front(() => {
      k.b(80, 30, 3, 0, 0, 22, card, 0.5);
      k.b(8, 30, 0.6, 0, 0, 23.8, k.C(0xb98a5a), 0);
    });
  },
  yarn: (k) => {
    k.s(14, 0, 14, 0, k.C(PINK));
    for (const [rx, rz] of [
      [0.5, 0.2],
      [1.2, -0.6],
      [-0.7, 0.9],
      [1.9, 0.4],
    ]) {
      const ring = k.t(14.2, 0.9, 0, 14, 0, k.C(0xd9708f), false);
      ring.rotation.set(rx, 0, rz);
    }
    k.rod([10, 2, 8], [30, 1, 12], 0.9, k.C(PINK));
  },
  bed: (k) => {
    k.l(
      [
        [38, 12],
        [50, 14],
        [54, 8],
        [50, 0],
        [0, 0],
      ],
      0,
      0,
      0,
      k.C(0x7a9ad0),
      36,
    ).scale.set(1, 1, 0.7);
    k.t(44, 8, 0, 11, 0, k.C(0x7a9ad0)).scale.set(1, 0.7, 1);
    k.disc(76, 50, 0, 6, 0, k.C(CREAM), 5);
    k.b(26, 7, 16, -18, 11, -4, k.C(0xf6d9b8), 3.5);
  },
  bowl: (k) => {
    k.l(
      [
        [18, 14],
        [22, 16],
        [24, 14],
        [18, 0],
        [0, 0],
      ],
      0,
      0,
      0,
      k.P(RED, 0.4),
    );
    k.disc(36, 36, 0, 12, 0, k.P(0x8a5a30, 0.9), 1.5);
    for (const [x, z] of [
      [-6, 2],
      [5, -3],
      [1, 7],
      [-9, -6],
      [9, 6],
    ]) {
      k.s(3.2, x, 14.5, z, k.P(0xb98a5a, 0.9));
    }
    // 碗上的小骨頭圖案
    k.b(10, 2.4, 0.8, 0, 6, 21.5, k.P(CREAM), 0.4).rotation.x = -0.28;
  },
  plant: (k) => {
    k.l(
      [
        [18, 30],
        [20, 30],
        [20, 24],
        [17, 24],
        [13, 0],
        [0, 0],
      ],
      0,
      0,
      0,
      k.S(0xc9703f),
    );
    k.disc(32, 32, 0, 26, 0, k.P(0x5a3a22, 0.95), 1.5);
    const leaf = [GREEN, 0x4f9a4a, 0x6fbe6a];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const tall = 30 + (i % 3) * 10;
      const m = k.s(9, Math.cos(a) * 9, 28 + tall / 2, Math.sin(a) * 6, k.P(leaf[i % 3], 0.85), [
        1,
        tall / 18,
        0.45,
      ]);
      m.rotation.z = -Math.cos(a) * 0.35;
      m.rotation.y = a;
    }
    k.s(9, 0, 58, 0, k.P(0x6fbe6a, 0.85), [1, 2.6, 0.45]);
  },
  fishtank: (k) => {
    k.b(68, 22, 34, 0, 0, 0, k.W(WOOD_D), 2);
    k.b(60, 2, 28, 0, 22, 0, k.P(0x3a3f4a), 0.5);
    k.b(56, 6, 24, 0, 24, 0, k.P(0xe6d7a8, 0.95), 1);
    k.rod([-16, 30, -4], [-18, 52, -4], 1.4, k.P(GREEN, 0.9));
    k.rod([18, 30, -2], [20, 58, -2], 1.4, k.P(0x4f9a4a, 0.9));
    k.rod([22, 30, 3], [26, 46, 3], 1.4, k.P(GREEN, 0.9));
    // 魚
    k.s(6, 4, 48, 2, k.P(0xf2a03d, 0.5), [1.4, 0.9, 0.5]);
    k.k(4, 7, -6, 44.5, 2, k.P(0xf2a03d, 0.5), 4).rotation.z = -Math.PI / 2;
    k.s(4, -12, 36, 6, k.P(RED, 0.5), [1.4, 0.8, 0.5]);
    k.b(60, 46, 28, 0, 24, 0, k.A(0x9fdcf4, 0.38), 2);
    k.b(62, 3, 30, 0, 69, 0, k.P(0x3a3f4a), 1);
  },
  shelf: (k) => {
    const w = k.W(WOOD);
    k.b(72, 112, 4, 0, 0, -12, k.W(0x7a5230), 0.5);
    for (const sx of [-1, 1]) k.b(5, 112, 28, sx * 33.5, 0, 0, w, 1);
    for (const y of [0, 36, 72, 108]) k.b(72, 4, 28, 0, y, 0, w, 1);
    const books = [RED, BLUE, YELLOW, GREEN, 0x8e44ad, 0xe08a3c];
    for (const [row, y] of [76, 40].entries()) {
      for (let i = 0; i < 6; i++) {
        const h = 24 - ((i + row) % 3) * 3;
        k.b(7.6, h, 18, -24 + i * 9, y, 2, k.C(books[(i + row * 2) % 6]), 0.8);
      }
    }
    k.s(8, -14, 12, 2, k.S(0x8fc4e0), [1, 1, 1]);
    k.c(5, 6, 3, -14, 4, 2, k.S(0x6fa4c0));
    k.b(20, 14, 2, 14, 4, 2, k.W(WOOD_D), 0.6).rotation.x = -0.15;
    k.b(15, 9.5, 0.6, 14, 6.5, 3.4, k.P(0xbfe6f6), 0).rotation.x = -0.15;
  },
  lamp: (k) => {
    k.c(15, 17, 4, 0, 0, 0, k.M(0x6b5a48));
    k.c(2.4, 2.4, 82, 0, 4, 0, k.M(0x6b5a48), 12);
    k.s(7, 0, 82, 0, k.G(0xfff3c4, 1.6));
    k.l(
      [
        [12, 112],
        [22, 80],
      ],
      0,
      0,
      0,
      k.G(0xffe9a8, 0.55),
    );
    k.t(12, 0.8, 0, 112, 0, k.M(0x6b5a48));
    k.t(22, 0.8, 0, 80, 0, k.M(0x6b5a48));
  },
  table: (k) => {
    const w = k.W(WOOD);
    k.b(88, 6, 46, 0, 26, 0, w, 2.5);
    k.b(76, 5, 36, 0, 21, 0, k.W(WOOD_D), 1);
    for (const x of [-36, 36]) for (const z of [-16, 16]) k.b(6, 22, 6, x, 0, z, k.W(WOOD_D), 1.5);
    k.b(70, 3, 34, 0, 8, 0, k.W(WOOD_D), 1);
    // 茶杯與小碟
    k.c(9, 7, 1.5, -4, 32, 2, k.S(CREAM));
    k.l(
      [
        [5.5, 9],
        [6, 9],
        [5, 0],
        [0, 0],
      ],
      -4,
      33.5,
      2,
      k.S(CREAM),
      18,
    );
    k.t(3, 0.8, 3.5, 38, 2, k.S(CREAM), false);
    k.disc(9.5, 9.5, -4, 40.6, 2, k.P(0x8ab05a, 0.4), 0.6);
  },
  tv: (k) => {
    k.b(88, 22, 34, 0, 0, 0, k.W(WOOD_D), 2);
    for (const sx of [-1, 1]) k.b(38, 12, 1, sx * 21, 5, 17.2, k.W(WOOD), 0.4);
    for (const sx of [-1, 1]) k.s(1.6, sx * 21, 11, 18.4, k.M(0xd9b24a));
    k.b(22, 3, 14, 0, 22, 0, k.P(0x3a3f4a), 1);
    k.b(8, 6, 6, 0, 24, 0, k.P(0x3a3f4a), 1);
    k.b(80, 52, 6, 0, 30, 0, k.P(0x3a3f4a, 0.4), 3);
    // 螢幕：藍天綠地與太陽
    k.b(70, 26, 0.6, 0, 50, 3.2, k.G(0x8fd0f0, 0.75), 0);
    k.b(70, 16, 0.6, 0, 35, 3.2, k.G(0x8ccf6a, 0.7), 0);
    k.s(5, 18, 64, 3.4, k.G(0xfff3c4, 1.2), [1, 1, 0.15]);
  },
  fireplace: (k) => {
    const brick = k.S(0xc98f6a);
    for (const sx of [-1, 1]) k.b(18, 84, 30, sx * 38, 0, 0, brick, 1.5);
    k.b(94, 26, 30, 0, 58, 0, brick, 1.5);
    k.b(60, 60, 4, 0, 0, -12, k.P(0x2a1c12, 0.95), 0);
    k.b(110, 8, 38, 0, 84, 0, k.W(WOOD_D), 2);
    k.b(102, 4, 40, 0, 0, 2, k.S(0xa9a39a), 1);
    // 磚縫
    for (let y = 12; y < 84; y += 12)
      for (const sx of [-1, 1]) k.b(18.4, 0.8, 30.4, sx * 38, y, 0, k.P(0x9a6a4a, 0.95), 0);
    k.rod([-18, 6, 2], [16, 10, 0], 4, k.W(0x6a4426));
    k.rod([18, 6, 4], [-14, 11, -2], 4, k.W(0x6a4426));
    k.flame(0, 10, 2, 1);
    // 壁爐上的相框與小花瓶
    k.b(16, 14, 2, -30, 92, 0, k.W(WOOD), 0.8);
    k.b(11, 9, 0.6, -30, 94.5, 1.2, k.P(0xbfe6f6), 0);
    k.l(
      [
        [3, 12],
        [5, 6],
        [3.5, 0],
        [0, 0],
      ],
      30,
      92,
      0,
      k.S(0x8fc4e0),
      14,
    );
    k.s(4, 30, 108, 0, k.P(PINK, 0.9));
  },
  scratch: (k) => {
    k.b(52, 6, 40, 0, 0, 0, k.C(0xd8c3a5), 2.5);
    k.c(8, 8, 70, 0, 6, 0, k.C(0xc9a86a));
    for (let y = 10; y < 74; y += 4.5) k.t(8.2, 1, 0, y, 0, k.C(0xa98a52));
    k.b(36, 6, 30, 0, 76, 0, k.C(0xe6d3b3), 2.5);
    k.rod([14, 76, 10], [18, 62, 12], 0.5, k.P(WOOD_D));
    k.s(4, 18, 58, 12, k.C(BLUE));
  },
  tunnel: (k) => {
    const T2 = k.C(0x6fb0e0);
    const body = k.c(20, 20, 112, 0, 0, -2, T2, 28);
    body.rotation.z = Math.PI / 2;
    body.position.set(0, 20, -2);
    for (const x of [-56, -24, 4, 30, 56]) {
      const ring = k.t(20.6, 1.6, x, 20, -2, k.C(0x4f8ac0), false);
      ring.rotation.y = Math.PI / 2;
    }
    k.s(17, -56.5, 20, -2, k.P(0x22283a, 0.95), [0.08, 1, 1]);
    k.front(() => {
      const half = k.c(20.3, 20.3, 86, 13, 20, -2, T2, 28);
      half.rotation.z = Math.PI / 2;
      half.position.set(13, 20, -2);
      for (const x of [4, 30, 56]) {
        const ring = k.t(20.9, 1.6, x, 20, -2, k.C(0x4f8ac0), false);
        ring.rotation.y = Math.PI / 2;
      }
    });
  },
  cushion: (k) => {
    k.s(42, 0, 8, 0, k.C(0xf2c14b), [1, 0.2, 0.72]);
    k.s(30, 0, 12, 0, k.C(0xf6d98a), [1, 0.2, 0.72]);
    k.s(3, 0, 17.5, 0, k.C(0xd99a1c), [1, 0.5, 1]);
    for (const [x, z] of [
      [-40, 0],
      [40, 0],
    ]) {
      k.s(3, x, 8, z, k.C(0xd99a1c));
    }
  },
  clock: (k) => {
    k.b(44, 8, 26, 0, 0, 0, k.W(WOOD_D), 1.5);
    k.b(36, 70, 20, 0, 8, 0, k.W(WOOD), 2);
    k.b(42, 40, 24, 0, 76, 0, k.W(WOOD), 3);
    k.b(46, 6, 28, 0, 116, 0, k.W(WOOD_D), 2);
    k.c(15, 15, 2, 0, 95, 12, k.P(CREAM), 28).rotation.x = Math.PI / 2;
    k.t(15, 1.2, 0, 96, 12.6, k.M(0xd9b24a), false);
    k.b(1.4, 11, 0.8, 0, 96, 13.6, k.P(0x3a2616), 0);
    k.b(8, 1.4, 0.8, 3.5, 95.3, 13.6, k.P(0x3a2616), 0);
    k.b(24, 54, 1, 0, 16, 10.2, k.P(0x5a3a22, 0.9), 0.4);
    k.rod([0, 68, 11.5], [0, 34, 11.5], 0.7, k.M(0xd9b24a));
    k.s(6, 0, 30, 11.5, k.M(0xe3b24a), [1, 1, 0.4]);
  },
  toybox: (k) => {
    k.b(72, 30, 40, 0, 0, 0, k.W(0xe08a3c), 3);
    k.b(74, 6, 42, 0, 24, 0, k.W(0xc06a22), 2);
    k.s(5, 0, 12, 20.4, k.P(CREAM), [1, 1, 0.3]);
    k.s(9, -16, 36, 0, k.P(RED, 0.4));
    k.s(8, 4, 37, 4, k.P(BLUE, 0.4));
    k.b(14, 14, 14, 20, 30, -2, k.P(YELLOW, 0.5), 2).rotation.y = 0.5;
    k.s(6, -2, 36, -10, k.P(GREEN, 0.4));
  },
  fan: (k) => {
    k.c(17, 18, 4, 0, 0, 0, k.P(GREY, 0.4));
    k.c(3, 3, 46, 0, 4, 0, k.P(GREY, 0.4), 12);
    k.c(8, 8, 12, 0, 62, -4, k.P(0x8a8f98, 0.4)).rotation.x = Math.PI / 2;
    for (const z of [2, 8]) k.t(24, 1, 0, 68, z, k.M(0xd0d6da), false);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      k.rod([0, 68, 8.6], [Math.cos(a) * 24, 68 + Math.sin(a) * 24, 8], 0.4, k.M(0xd0d6da));
    }
    for (const a of [0.3, 2.4, 4.5]) {
      const blade = k.s(
        9,
        Math.cos(a) * 11,
        68 + Math.sin(a) * 11,
        5,
        k.P(0x8fc4e0, 0.35),
        [1.1, 0.75, 0.12],
      );
      blade.rotation.z = a;
    }
    k.s(4, 0, 68, 6, k.P(GREY, 0.4));
  },
  kotatsu: (k) => {
    k.disc(150, 96, 0, 0, 0, k.C(RED), 2);
    k.front(() => {
      // 垂下來的被子
      k.l(
        [
          [48, 34],
          [56, 30],
          [66, 6],
          [68, 2],
        ],
        0,
        0,
        0,
        k.C(0xe8756a),
        4,
      ).rotation.y = Math.PI / 4;
      k.b(100, 6, 66, 0, 34, 0, k.W(WOOD), 2.5);
      // 桌上的橘子
      k.s(6.5, -14, 46, 2, k.P(0xf28a2a, 0.6));
      k.s(6.5, 2, 46, 6, k.P(0xf28a2a, 0.6));
      k.s(6, -6, 56, 4, k.P(0xf28a2a, 0.6));
    });
  },
  fountainbowl: (k) => {
    k.l(
      [
        [18, 16],
        [20, 18],
        [21, 14],
        [18, 0],
        [0, 0],
      ],
      0,
      0,
      0,
      k.P(0x8fc4e0, 0.35),
    );
    k.disc(34, 34, 0, 13, 0, k.A(WATER, 0.85), 1.5);
    k.c(5, 6, 26, 0, 12, 0, k.P(0xe4eef0, 0.35), 16);
    k.s(5.5, 0, 39, 0, k.P(0xe4eef0, 0.35));
    for (const a of [0, 2.1, 4.2]) {
      k.rod(
        [Math.cos(a) * 3, 40, Math.sin(a) * 3],
        [Math.cos(a) * 11, 15, Math.sin(a) * 11],
        0.9,
        k.A(0xdff4fc, 0.8),
      );
    }
  },
  bone: (k) => {
    const c = k.P(CREAM, 0.6);
    const shaft = k.c(4.5, 4.5, 34, 0, 0, 0, c, 14);
    shaft.rotation.z = Math.PI / 2;
    shaft.position.set(0, 9, 0);
    for (const sx of [-1, 1])
      for (const dy of [-1, 1]) k.s(6.5, sx * 18, 9 + dy * 4.5, 0, c, [1, 1, 0.9]);
  },
  mouse: (k) => {
    k.s(10, 0, 8, 0, k.C(GREY), [1.5, 0.85, 0.95]);
    k.k(5, 9, -16, 3.5, 0, k.C(GREY), 12).rotation.z = Math.PI / 2;
    k.s(1.8, -21, 8, 0, k.P(PINK));
    for (const z of [-5, 5]) k.s(4.5, -7, 15.5, z, k.C(PINK), [0.5, 1, 1]);
    for (const z of [-3.2, 3.2]) k.s(1.2, -15, 10, z, k.P(0x2a2a30, 0.3));
    k.rod([14, 6, 0], [24, 4, 4], 0.9, k.C(0x8a8f98));
    k.rod([24, 4, 4], [32, 7, 2], 0.9, k.C(0x8a8f98));
  },

  // ---------------- 庭院 ----------------
  pool: (k) => {
    const rim = k.P(0xf4f8fb, 0.45);
    k.disc(168, 112, 0, 0, 0, k.P(0x4aa8d6, 0.6), 1.5);
    k.front(() => {
      k.disc(166, 110, 0, 9, 0, k.A(WATER, 0.82), 1.2);
      k.t(84, 8, 0, 8, 0, rim).scale.set(1.07, 0.72, 1);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        k.s(
          8.6,
          Math.cos(a) * 90,
          8,
          Math.sin(a) * 60,
          k.P(i % 2 ? 0x8fd0f0 : 0xf4f8fb, 0.45),
          [0.5, 1, 0.5],
        );
      }
      // 泳圈
      k.t(9, 4, 62, 12, -14, k.P(RED, 0.4));
      for (const a of [0, 1.57, 3.14, 4.71])
        k.s(4.3, 62 + Math.cos(a) * 9, 12, -14 + Math.sin(a) * 9, k.P(0xffffff, 0.4));
    });
  },
  frisbee: (k) => {
    k.l(
      [
        [0, 5],
        [12, 5],
        [17, 3],
        [17, 0],
      ],
      0,
      0,
      0,
      k.P(RED, 0.4),
    );
    k.t(10, 0.8, 0, 5.2, 0, k.P(0xf6a09c, 0.4));
  },
  ball: (k) => {
    k.s(13, 0, 13, 0, k.P(0xf2c14b, 0.45));
    k.t(13.1, 1.6, 0, 13, 0, k.P(RED, 0.45));
    const band = k.t(13.1, 1.6, 0, 13, 0, k.P(RED, 0.45), false);
    band.rotation.y = 0.6;
  },
  kennel: (k) => {
    const wall = k.W(0xe0b27a);
    const dark = k.W(0xa9713f);
    k.b(94, 4, 64, 0, 0, 0, dark, 1);
    // 牆：一片一片的橫木板
    for (let i = 0; i < 6; i++) k.b(88, 9, 56, 0, 4 + i * 8.6, 0, wall, 1.2);
    // 山牆
    for (let i = 0; i < 4; i++) k.b(72 - i * 20, 9, 56, 0, 55.6 + i * 8.6, 0, wall, 1.2);
    // 屋頂：兩片斜板加屋脊，上緣剛好在屋脊碰在一起
    const slope = 0.66;
    for (const sx of [-1, 1]) {
      const roof = k.b(66, 6, 68, sx * 27, 71, 0, k.W(0xc0563a), 1.5);
      roof.rotation.z = -sx * slope;
      // 一排一排壓著的屋瓦板
      for (let i = 0; i < 4; i++) {
        const along = i * 16 - 24;
        const lap = k.b(15, 1.6, 68.6, 0, 0, 0, k.W(0xa8442c), 0.4);
        lap.rotation.z = -sx * slope;
        lap.position.set(
          sx * (27 + along * Math.cos(slope)) + sx * 3.6 * Math.sin(slope),
          74 - along * Math.sin(slope) + 3.6 * Math.cos(slope),
          0,
        );
      }
    }
    const ridge = k.c(3.5, 3.5, 70, 0, 0, 0, k.W(0x8a3a24), 12);
    ridge.rotation.x = Math.PI / 2;
    ridge.position.set(0, 95, 0);
    // 門洞：拱形
    k.b(36, 24, 2, 0, 4, 28, k.P(0x2a1c12, 0.95), 0);
    const arch = k.c(18, 18, 2, 0, 0, 0, k.P(0x2a1c12, 0.95), 28);
    arch.rotation.x = Math.PI / 2;
    arch.position.set(0, 28, 28);
    k.t(18.5, 2.2, 0, 28, 29, dark, false);
    for (const sx of [-1, 1]) k.b(4, 26, 3, sx * 19.5, 4, 29, dark, 1);
    // 門牌與骨頭
    k.b(30, 11, 2, 0, 55, 29, k.P(CREAM, 0.7), 2);
    const bone = k.c(1.4, 1.4, 12, 0, 0, 0, k.P(0xb98a5a), 8);
    bone.rotation.z = Math.PI / 2;
    bone.position.set(0, 60.5, 30.4);
    for (const sx of [-1, 1])
      for (const dy of [-1, 1]) k.s(2, sx * 6.5, 60.5 + dy * 1.5, 30.4, k.P(0xb98a5a));
    // 門口的小踏墊
    k.disc(40, 16, 0, 0, 40, k.C(0x7a9ad0), 1.5);
  },
  parasol: (k) => {
    k.c(20, 22, 5, 0, 0, 0, k.S(GREY));
    k.c(2.6, 2.6, 104, 0, 5, 0, k.P(0xf4ead8, 0.5), 12);
    const T = 8;
    // 傘面：紅白相間的八片
    for (let i = 0; i < T; i++) {
      k.sector(
        66,
        34,
        (i / T) * Math.PI * 2,
        (Math.PI * 2) / T,
        0,
        94,
        0,
        k.C(i % 2 ? CREAM : RED),
      );
    }
    for (let i = 0; i < T; i++) {
      const a = (i / T) * Math.PI * 2;
      k.rod([0, 128, 0], [Math.sin(a) * 66, 94, Math.cos(a) * 66], 0.7, k.P(0xf4ead8, 0.5));
      k.s(2.4, Math.sin(a) * 66, 93, Math.cos(a) * 66, k.P(0xf4ead8, 0.5));
    }
    k.s(3.5, 0, 130, 0, k.M(0xe3b24a));
  },
  flowers: (k) => {
    const w = k.W(WOOD_D);
    k.b(100, 16, 4, 0, 0, 14, w, 1);
    k.b(100, 16, 4, 0, 0, -14, w, 1);
    for (const sx of [-1, 1]) k.b(4, 16, 28, sx * 48, 0, 0, w, 1);
    for (const x of [-49, 49])
      for (const z of [-15, 15]) k.b(6, 20, 6, x, 0, z, k.W(0x6a4426), 1.5);
    k.b(92, 13, 24, 0, 0, 0, k.P(0x4a3020, 0.95), 0);
    const cs = [RED, YELLOW, PINK, 0xffffff, 0x8e44ad];
    for (let i = 0; i < 5; i++) {
      const x = -38 + i * 19;
      const z = i % 2 ? -4 : 4;
      k.rod([x, 13, z], [x, 34, z], 1, k.P(0x4f9a4a, 0.9));
      k.s(4.5, x - 4, 22, z, k.P(GREEN, 0.9), [1.3, 0.4, 0.7]).rotation.z = 0.5;
      k.s(4.5, x + 4, 26, z, k.P(GREEN, 0.9), [1.3, 0.4, 0.7]).rotation.z = -0.5;
      for (let p = 0; p < 6; p++) {
        const a = (p / 6) * Math.PI * 2;
        k.s(
          3.6,
          x + Math.cos(a) * 4.6,
          38 + Math.sin(a) * 4.6,
          z + 0.5,
          k.P(cs[i], 0.8),
          [1, 1, 0.5],
        );
      }
      k.s(3, x, 38, z + 1.6, k.P(i === 1 ? 0xe08a3c : YELLOW, 0.8), [1, 1, 0.6]);
    }
    for (let i = 0; i < 9; i++)
      k.s(
        5,
        -42 + i * 10.5,
        14,
        (i % 3) * 5 - 5,
        k.P(i % 2 ? 0x5c9a52 : 0x6fae62, 0.95),
        [1.2, 0.7, 1],
      );
  },
  hammock: (k) => {
    const w = k.W(WOOD_D);
    for (const sx of [-1, 1]) {
      k.rod([sx * 76, 0, 0], [sx * 62, 70, 0], 3.2, w);
      k.b(10, 4, 44, sx * 76, 0, 0, w, 1.5);
      k.s(3.6, sx * 62, 71, 0, k.M(0xd9b24a));
    }
    k.b(150, 4, 8, 0, 0, 0, w, 1.5);
    // 吊床：中間垂下去的布
    const T = 12;
    for (let i = 0; i < T; i++) {
      const t0 = i / T;
      const t1 = (i + 1) / T;
      const sag = (t: number): [number, number] => [
        -50 + t * 100,
        34 + Math.pow(Math.abs(t - 0.5) * 2, 2) * 22,
      ];
      const [x0, y0] = sag(t0);
      const [x1, y1] = sag(t1);
      const strip = k.b(
        Math.hypot(x1 - x0, y1 - y0) + 0.6,
        2,
        36,
        (x0 + x1) / 2,
        (y0 + y1) / 2 - 1,
        0,
        k.C(i % 3 === 1 ? RED : 0xf6d98a),
        0.8,
      );
      strip.rotation.z = Math.atan2(y1 - y0, x1 - x0);
    }
    for (const sx of [-1, 1])
      for (const z of [-16, 0, 16]) k.rod([sx * 62, 70, 0], [sx * 50, 56, z], 0.6, k.C(0xe6d7a8));
  },
  catgrass: (k) => {
    k.l(
      [
        [16, 18],
        [18, 18],
        [18, 14],
        [13, 0],
        [0, 0],
      ],
      0,
      0,
      0,
      k.S(0x8fc4e0),
    );
    k.disc(30, 30, 0, 15, 0, k.P(0x4a3020, 0.95), 1.5);
    let s = 5;
    for (let i = 0; i < 22; i++) {
      s = (s * 16807) % 2147483647;
      const a = (i / 22) * Math.PI * 2;
      const r = 3 + (s % 9);
      const h = 20 + (s % 16);
      const blade = k.k(
        1.6,
        h,
        Math.cos(a) * r,
        16,
        Math.sin(a) * r * 0.8,
        k.P(i % 2 ? 0x6fbe6a : 0x58a858, 0.85),
        5,
      );
      blade.rotation.z = -Math.cos(a) * 0.22;
      blade.rotation.x = Math.sin(a) * 0.22;
    }
  },
  tree: (k) => {
    const bark = k.W(0x7a5230);
    k.l(
      [
        [7, 74],
        [8, 40],
        [10, 14],
        [15, 0],
      ],
      0,
      0,
      0,
      bark,
      14,
    );
    k.rod([0, 58, 0], [-22, 84, 2], 3.4, bark);
    k.rod([0, 62, 0], [22, 86, -2], 3.4, bark);
    const leaf = [0x4f9a4a, GREEN, 0x6fbe6a, 0x58a858];
    k.puff(-26, 80, 0, 30, leaf, 9, 1);
    k.puff(26, 80, 0, 30, leaf, 9, 2);
    k.puff(0, 100, 0, 34, leaf, 10, 3);
    for (const [x, y, z] of [
      [16, 84, 22],
      [-22, 78, 20],
      [4, 112, 24],
      [-36, 96, 12],
    ]) {
      k.s(5, x, y, z, k.P(RED, 0.4));
    }
  },
  bench: (k) => {
    const w = k.W(WOOD);
    const d = k.W(WOOD_D);
    for (const sx of [-1, 1]) {
      k.b(6, 24, 6, sx * 46, 0, 12, d, 1.5);
      k.b(6, 56, 6, sx * 46, 0, -14, d, 1.5);
      k.b(6, 5, 34, sx * 46, 22, -1, d, 1.5);
    }
    for (const z of [-8, 2, 12]) k.b(108, 4, 8.5, 0, 24, z, w, 1.5);
    for (const y of [34, 44, 54]) k.b(108, 7.5, 3.5, 0, y - 3, -15, w, 1.5).rotation.x = -0.12;
  },
  slide: (k) => {
    const pole = k.M(GREY);
    for (const z of [-12, 12]) {
      k.rod([-46, 0, z], [-46, 72, z], 2.6, pole);
      k.rod([-18, 0, z], [-18, 72, z], 2.6, pole);
      k.rod([-18, 72, z], [-18, 92, z], 1.6, pole);
      k.rod([-46, 72, z], [-46, 92, z], 1.6, pole);
      k.rod([-46, 92, z], [-18, 92, z], 1.6, pole);
    }
    for (const y of [18, 36, 54]) k.rod([-46, y, -12], [-46, y, 12], 1.8, pole);
    k.b(36, 5, 30, -32, 70, 0, k.P(YELLOW, 0.45), 2);
    // 滑道
    const len = Math.hypot(76, 68);
    const chute = k.b(len, 4, 26, 24, 34, 0, k.P(RED, 0.4), 1.5);
    chute.rotation.z = -Math.atan2(68, 76);
    for (const z of [-13.5, 13.5]) {
      const side = k.b(len, 9, 2.5, 24, 36, z, k.P(0xc0423e, 0.4), 1);
      side.rotation.z = -Math.atan2(68, 76);
    }
    k.b(14, 4, 26, 66, 0, 0, k.P(RED, 0.4), 1.5);
  },
  sandbox: (k) => {
    const w = k.W(WOOD);
    k.b(120, 14, 5, 0, 0, -30, w, 1.5);
    for (const sx of [-1, 1]) k.b(5, 14, 64, sx * 57.5, 0, 0, w, 1.5);
    k.b(112, 9, 58, 0, 0, 0, k.S(0xf1dba0), 0);
    k.k(13, 16, 30, 9, -8, k.S(0xe3c684), 20);
    k.l(
      [
        [6, 12],
        [5, 0],
        [0, 0],
      ],
      -30,
      9,
      -10,
      k.P(BLUE, 0.4),
      14,
    );
    k.rod([-30, 21, -10], [-30, 27, -10], 0.8, k.P(BLUE, 0.4));
    k.front(() => {
      k.b(120, 14, 5, 0, 0, 30, w, 1.5);
      for (const sx of [-1, 1]) k.b(9, 3, 9, sx * 57, 14, 30, k.W(WOOD_D), 1);
    });
  },
  tent: (k) => {
    const cloth = k.C(0xf2a03d);
    const dark = k.C(0xd98a2a);
    // 後面兩片斜的布
    for (const sx of [-1, 1]) {
      const side = k.b(104, 2, 80, sx * 29, 41, -4, sx > 0 ? dark : cloth, 0.6);
      side.rotation.z = -sx * 0.966;
    }
    k.b(4, 80, 2, 0, 0, -43, dark, 0.5);
    k.b(110, 1.5, 78, 0, 0, -4, k.C(0x7a9ad0), 0.5);
    k.rod([0, 84, -44], [0, 84, 38], 1.4, k.W(WOOD_D));
    k.front(() => {
      // 前面：左右兩片門簾，中間是開口
      tentFront(k, cloth);
      k.rod([0, 84, 38], [0, 96, 38], 0.9, k.W(WOOD_D));
      k.b(14, 8, 0.8, 7.5, 88, 38, k.C(RED), 0);
    });
  },
  bbq: (k) => {
    const iron = k.M(0x4a4a52);
    for (const [x, z] of [
      [-20, -12],
      [20, -12],
      [-20, 12],
      [20, 12],
    ]) {
      k.rod([x * 0.75, 30, z * 0.75], [x * 1.15, 0, z * 1.15], 1.6, iron);
    }
    k.l(
      [
        [27, 48],
        [28, 46],
        [20, 30],
        [0, 28],
      ],
      0,
      0,
      0,
      iron,
      28,
    );
    k.disc(52, 52, 0, 45, 0, k.G(0xd9482a, 0.9), 1);
    for (let i = -4; i <= 4; i++)
      k.rod(
        [i * 5.5, 47.5, -Math.sqrt(676 - i * i * 30)],
        [i * 5.5, 47.5, Math.sqrt(676 - i * i * 30)],
        0.5,
        k.M(0x8a8f98),
      );
    // 烤肉串
    for (const [x, z] of [
      [-10, -2],
      [8, 4],
    ]) {
      k.rod([x - 14, 49.5, z], [x + 14, 49.5, z], 0.5, k.W(0xe0c090));
      for (const dx of [-6, 0, 6])
        k.b(5, 4, 5, x + dx, 48.5, z, k.P(dx ? 0xc0563a : 0x6fae5a, 0.7), 1.5);
    }
    k.rod([-27, 40, 0], [-36, 40, 0], 1.4, k.W(WOOD_D));
    k.rod([27, 40, 0], [36, 40, 0], 1.4, k.W(WOOD_D));
  },
  fountain: (k) => {
    const stone = k.S(0xd9dde4);
    k.l(
      [
        [47, 16],
        [55, 16],
        [56, 12],
        [52, 9],
        [52, 4],
        [56, 2],
        [56, 0],
      ],
      0,
      0,
      0,
      stone,
      40,
    ).scale.set(1, 1, 0.75);
    k.disc(96, 72, 0, 11, 0, k.A(WATER, 0.85), 1.5);
    k.l(
      [
        [0, 52],
        [20, 53],
        [23, 57],
        [22, 50],
        [8, 44],
        [6, 40],
        [7, 16],
        [11, 10],
      ],
      0,
      0,
      0,
      stone,
      28,
    );
    k.disc(38, 38, 0, 54, 0, k.A(WATER, 0.85), 1);
    k.c(2.5, 3.5, 14, 0, 54, 0, stone, 12);
    k.s(4.5, 0, 70, 0, k.A(0xdff4fc, 0.85), [1, 1.2, 1]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      k.rod(
        [Math.cos(a) * 20, 54, Math.sin(a) * 20],
        [Math.cos(a) * 25, 14, Math.sin(a) * 25 * 0.8],
        0.9,
        k.A(0xdff4fc, 0.75),
      );
    }
  },
  swing: (k) => {
    const w = k.W(WOOD_D);
    for (const sx of [-1, 1]) {
      for (const z of [-22, 22]) k.rod([sx * 44, 0, z], [sx * 34, 104, 0], 3, w);
      k.rod([sx * 41, 30, -16], [sx * 41, 30, 16], 1.8, w);
    }
    k.rod([-40, 104, 0], [40, 104, 0], 3.4, w);
    for (const x of [-16, 16]) {
      k.rod([x, 104, 0], [x, 40, 0], 0.7, k.M(0x8a8f98));
      k.t(2.2, 0.7, x, 104, 0, k.M(0x8a8f98), false);
    }
    k.b(44, 4, 18, 0, 36, 0, k.P(RED, 0.5), 1.8);
  },
  tire: (k) => {
    const rubber = k.P(0x3a3f4a, 0.9);
    k.t(20, 9, 0, 9, 0, rubber).scale.set(1.25, 1, 1);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      k.b(5, 2.5, 4, Math.cos(a) * 34, 15.5, Math.sin(a) * 27, k.P(0x2a2e36, 0.9), 0.8).rotation.y =
        -a;
    }
    k.disc(26, 20, 0, 0, 0, k.P(0x74b957, 0.95), 2);
  },
  hurdle: (k) => {
    const white = k.P(0xffffff, 0.45);
    for (const sx of [-1, 1]) {
      k.c(3, 3, 46, sx * 38, 0, 0, white, 12);
      k.b(8, 3, 34, sx * 38, 0, 0, white, 1.4);
      k.s(3.6, sx * 38, 47, 0, k.P(RED, 0.45));
    }
    for (let i = 0; i < 6; i++) {
      const seg = k.c(3.2, 3.2, 12.4, 0, 0, 0, k.P(i % 2 ? 0xffffff : RED, 0.45), 14);
      seg.rotation.z = Math.PI / 2;
      seg.position.set(-31 + i * 12.4, 37, 0);
    }
    const low = k.c(2.4, 2.4, 74, 0, 0, 0, k.P(BLUE, 0.45), 12);
    low.rotation.z = Math.PI / 2;
    low.position.set(0, 20, 0);
  },
  agility: (k) => {
    const pole = k.M(GREY);
    k.b(46, 3, 30, 0, 0, 0, k.P(0x8a8f98, 0.5), 1.4);
    k.c(3, 3, 18, 0, 3, 0, pole, 12);
    const ring = k.t(30, 4.5, 0, 52, 0, k.P(YELLOW, 0.45), false);
    ring.rotation.y = 0.25;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const band = k.t(
        4.7,
        1.2,
        Math.cos(a) * 30 * Math.cos(0.25),
        52 + Math.sin(a) * 30,
        -Math.cos(a) * 30 * Math.sin(0.25),
        k.P(RED, 0.45),
        false,
      );
      band.rotation.set(Math.PI / 2, 0, a);
    }
  },
  lantern: (k) => {
    const stone = k.S(0xbfc4cc);
    k.l(
      [
        [9, 14],
        [14, 10],
        [15, 4],
        [17, 0],
      ],
      0,
      0,
      0,
      stone,
      6,
    );
    k.c(5.5, 6, 30, 0, 12, 0, stone, 6);
    k.c(15, 9, 6, 0, 42, 0, stone, 6);
    k.b(16, 16, 16, 0, 48, 0, k.G(0xffe9a8, 1.1), 0.5);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) k.b(3.6, 17, 3.6, sx * 8.6, 48, sz * 8.6, stone, 0.6);
    const roof = k.k(26, 16, 0, 65, 0, stone, 4);
    roof.rotation.y = Math.PI / 4;
    k.s(3.6, 0, 84, 0, stone);
  },
  pond: (k) => {
    k.disc(130, 84, 0, 0, 0, k.S(0x8a9a8a), 3);
    k.disc(112, 68, 0, 2.4, 0, k.A(0x5fb0d6, 0.9), 1.2);
    // 岸邊的石頭
    let s = 11;
    for (let i = 0; i < 14; i++) {
      s = (s * 16807) % 2147483647;
      const a = (i / 14) * Math.PI * 2 + 0.2;
      const r = 5 + (s % 5);
      k.s(
        r,
        Math.cos(a) * 62,
        3,
        Math.sin(a) * 40,
        k.S(i % 2 ? 0x9aa6a0 : 0x7d8c86),
        [1.2, 0.7, 1],
      );
    }
    // 荷葉、荷花、錦鯉
    k.disc(22, 18, -24, 3.6, -6, k.P(0x5fae5a, 0.7), 0.8);
    k.disc(18, 14, 26, 3.6, 10, k.P(0x4f9a4a, 0.7), 0.8);
    k.disc(13, 11, 36, 3.6, -14, k.P(0x5fae5a, 0.7), 0.8);
    for (let p = 0; p < 6; p++) {
      const a = (p / 6) * Math.PI * 2;
      k.s(3.4, -24 + Math.cos(a) * 3.4, 7, -6 + Math.sin(a) * 3.4, k.P(PINK, 0.7), [0.6, 1.2, 0.6]);
    }
    k.s(2.4, -24, 7.5, -6, k.P(YELLOW, 0.7));
    k.s(5, 6, 3.2, 14, k.P(0xf2a03d, 0.4), [1.7, 0.35, 0.7]);
    k.s(4, -6, 3.2, -18, k.P(0xf4f4f4, 0.4), [1.7, 0.35, 0.7]);
  },
  stump: (k) => {
    const bark = k.W(0x7a5230);
    k.l(
      [
        [25, 28],
        [26, 12],
        [30, 3],
        [33, 0],
      ],
      0,
      0,
      0,
      bark,
      18,
    );
    k.disc(50, 50, 0, 27, 0, k.P(0xe0b27a, 0.85), 1.5);
    k.t(15, 0.7, 0, 28.7, 0, k.P(0xcf9c60, 0.85));
    k.t(8, 0.7, 0, 28.7, 0, k.P(0xcf9c60, 0.85));
    k.t(21, 0.7, 0, 28.7, 0, k.P(0xcf9c60, 0.85));
    // 旁邊冒出來的小菇
    k.c(2, 2.4, 7, 30, 0, 14, k.P(CREAM, 0.8), 10);
    k.s(5.5, 30, 7, 14, k.P(RED, 0.5), [1, 0.6, 1]);
    k.c(1.4, 1.8, 5, 36, 0, 8, k.P(CREAM, 0.8), 10);
    k.s(4, 36, 5, 8, k.P(RED, 0.5), [1, 0.6, 1]);
  },
  snowman: (k) => {
    const snow = k.S(0xffffff);
    k.s(22, 0, 20, 0, snow, [1, 0.95, 1]);
    k.s(15, 0, 52, 0, snow);
    for (const sx of [-1, 1]) k.s(2, sx * 5.5, 56, 13.6, k.P(0x2a2a30, 0.4));
    const nose = k.k(2.6, 14, 0, 51, 20, k.P(0xf28a2a, 0.6), 10);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 51, 20);
    k.t(13, 3.2, 0, 41, 0, k.C(RED));
    k.b(6, 16, 3, 9, 26, 13, k.C(RED), 1.2).rotation.z = 0.15;
    k.c(13, 13, 2, 0, 65, 0, k.P(0x3a3f4a, 0.7));
    k.c(9.5, 9.5, 13, 0, 66, 0, k.P(0x3a3f4a, 0.7));
    k.c(9.7, 9.7, 3, 0, 67.5, 0, k.C(RED));
    for (const y of [14, 24, 33]) k.s(2, 0, y, 21.5 - Math.abs(y - 20) * 0.25, k.P(0x2a2a30, 0.4));
    k.rod([-18, 26, 0], [-38, 40, 4], 1.2, k.W(0x6a4426));
    k.rod([18, 26, 0], [38, 42, 4], 1.2, k.W(0x6a4426));
  },
  picnic: (k) => {
    k.b(118, 1.2, 76, 0, 0, 0, k.C(0xfafafa), 0.5);
    for (let i = 0; i < 6; i++) k.b(9.8, 1.4, 76, -49.2 + i * 19.7, 0.1, 0, k.C(RED), 0);
    for (let j = 0; j < 4; j++) k.b(118, 1.5, 9.5, 0, 0.15, -28.5 + j * 19, k.C(0xe9a09c), 0);
    // 野餐籃
    k.b(32, 18, 22, -10, 1.4, -10, k.W(0xcfa26a), 3);
    k.b(34, 3, 24, -10, 18, -10, k.W(0xb98a5a), 1.5);
    k.t(13, 1.2, -10, 21, -10, k.W(WOOD_D), false);
    k.b(14, 3, 20, -4, 20, -10, k.C(0xfafafa), 1).rotation.z = -0.5;
    // 蘋果與三明治
    k.s(6.5, 26, 8, 6, k.P(0xf28a2a, 0.5));
    k.s(6, 38, 7.5, -4, k.P(RED, 0.45));
    k.c(11, 11, 1.4, 14, 1.4, 22, k.S(CREAM));
    k.b(10, 5, 10, 14, 2.8, 22, k.P(0xf0d9a0, 0.9), 1.2).rotation.y = 0.6;
  },
  campfire: (k) => {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      k.s(
        6,
        Math.cos(a) * 28,
        3.5,
        Math.sin(a) * 20,
        k.S(i % 2 ? 0xa9adb5 : 0x8c9098),
        [1.1, 0.75, 1],
      );
    }
    k.disc(44, 30, 0, 0, 0, k.P(0x3a2a20, 0.95), 1.5);
    const log = k.W(0x7a5230);
    k.rod([-22, 4, 6], [16, 13, -4], 4.2, log);
    k.rod([22, 4, 6], [-16, 13, -4], 4.2, log);
    k.rod([0, 4, 12], [0, 14, -10], 4.2, log);
    k.flame(0, 10, 0, 1.15);
  },
};

/** 帳篷正面的兩片門簾（留中間的開口） */
function tentFront(k: Kit, cloth: Mat): void {
  for (const sx of [-1, 1]) {
    k.poly(
      [
        [sx * 58, 0],
        [0, 84],
        [sx * 4, 40],
        [sx * 16, 0],
      ],
      37,
      cloth,
    );
  }
}

export function hasFurnitureModel(id: string): boolean {
  return !!MODELS[id];
}

export interface FurnitureShot {
  body: HTMLCanvasElement;
  /** 擋在角色前面的那一層；沒有的家具是 null */
  front: HTMLCanvasElement | null;
}

/** 拍照台：建模型、打光、算成去背的圖 */
export class FurnitureStudio {
  private readonly renderer: THREE_NS.WebGLRenderer;
  private readonly scene: THREE_NS.Scene;
  private readonly camera: THREE_NS.OrthographicCamera;
  private readonly kit: Kit;
  private readonly floor: THREE_NS.Mesh;
  private readonly made = new Map<string, FurnitureShot>();

  /** scale：一格畫成幾個像素 */
  static async create(scale: number): Promise<FurnitureStudio> {
    const [T, { RoundedBoxGeometry }] = await Promise.all([
      import('three'),
      import('three/examples/jsm/geometries/RoundedBoxGeometry.js'),
    ]);
    return new FurnitureStudio(T, RoundedBoxGeometry, scale);
  }

  private constructor(T: Three, Rounded: RoundedBox, scale: number) {
    const w = Math.round(FURN3D_BOX.width * scale);
    const h = Math.round(FURN3D_BOX.height * scale);
    const canvas = document.createElement('canvas');
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene = new T.Scene();
    // 正交鏡頭：家具不管擺在哪裡大小都一樣，和原本的畫法一致
    const top = -FURN3D_BOX.y + ORIGIN_Y;
    const bottom = -(FURN3D_BOX.y + FURN3D_BOX.height) + ORIGIN_Y;
    this.camera = new T.OrthographicCamera(
      FURN3D_BOX.x,
      FURN3D_BOX.x + FURN3D_BOX.width,
      top,
      bottom,
      1,
      2000,
    );
    this.camera.position.set(0, Math.sin(TILT) * 600, Math.cos(TILT) * 600);
    this.camera.lookAt(0, 0, 0);
    // 光：和背景同一個方向（左前上方），加一點從右邊補的柔光
    this.scene.add(new T.HemisphereLight(0xeaf2ff, 0xd9c7a8, 1.55));
    const sun = new T.DirectionalLight(0xfff0d6, 2.6);
    sun.position.set(-120, 380, 170);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const sc = sun.shadow.camera;
    sc.left = -150;
    sc.right = 150;
    sc.top = 190;
    sc.bottom = -110;
    sc.near = 10;
    sc.far = 900;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.6;
    sun.shadow.radius = 5;
    this.scene.add(sun);
    const fill = new T.DirectionalLight(0xdfe8ff, 0.55);
    fill.position.set(200, 120, 160);
    this.scene.add(fill);
    // 地上的影子：只畫影子、其他透明
    this.floor = new T.Mesh(new T.PlaneGeometry(600, 600), new T.ShadowMaterial({ opacity: 0.26 }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.y = -0.05;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);
    this.kit = new Kit(T, Rounded, {
      wood: woodMaps(T),
      stone: marbleMaps(T),
      cloth: stuccoMaps(T),
    });
    this.scene.add(this.kit.root);
  }

  /** 算出一件家具的圖；算過的直接拿 */
  shot(id: string): FurnitureShot | null {
    const done = this.made.get(id);
    if (done) return done;
    const model = MODELS[id];
    if (!model) return null;
    const root = this.kit.root;
    for (const child of [...root.children]) {
      root.remove(child);
      (child as Mesh).geometry?.dispose();
    }
    model(this.kit);
    const parts = root.children as Mesh[];
    const hasFront = parts.some((p) => p.userData.front);
    const snap = (front: boolean): HTMLCanvasElement => {
      for (const p of parts) p.visible = !!p.userData.front === front;
      // 前面那一層不畫地上的影子，免得影子疊兩次
      this.floor.visible = !front;
      this.renderer.render(this.scene, this.camera);
      const out = document.createElement('canvas');
      out.width = this.renderer.domElement.width;
      out.height = this.renderer.domElement.height;
      out.getContext('2d')!.drawImage(this.renderer.domElement, 0, 0);
      return out;
    };
    const made: FurnitureShot = { body: snap(false), front: hasFront ? snap(true) : null };
    this.made.set(id, made);
    return made;
  }

  dispose(): void {
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
