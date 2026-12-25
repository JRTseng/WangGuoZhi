import Phaser from 'phaser';
import type { PlazaLayer } from '../../logic/plaza';

/**
 * Q 版汪州城廣場（T072）的圖。
 *
 * 目標是用高畫質插畫分層（天空、大殿、中景、地面、角色、前景）。插畫還沒產出來以前，
 * 每一層先用程式畫一張「替身」頂著，讓互動可以先做先試。
 *
 * 圖到了以後怎麼換：
 *   1. 把 WebP 放進 src/assets/plaza/，在這個檔案最上面 import
 *   2. 場景圖登記在 PLAZA_LAYER_ART（鍵是層的名字），角色登記在 PLAZA_ACTOR_ART（鍵是角色 id）
 *   3. 有登記的用圖、沒登記的照舊用替身，可以一層一層、一隻一隻換
 * 每張圖的工具、提示詞、日期、手動修改記在 docs/plaza/ART-LOG.md。
 */

/** 一層場景圖：圖要比畫面寬（左右留給拖曳），高度對齊畫面 */
export interface PlazaLayerArt {
  url: string;
}

/** 一隻角色的圖：全部同一個尺寸、腳底對齊圖的下緣中央 */
export interface PlazaActorArt {
  /** 正面站姿、平常表情（基準圖） */
  idle: string;
  /** 同姿勢閉眼；沒有就不眨眼 */
  blink?: string;
  /** 同姿勢開心笑眼；沒有就用平常表情 */
  smile?: string;
  /** 招呼動作；沒有就用笑眼 */
  greet?: string;
  /** 站在廣場上的高度（版面點數，最近的時候） */
  height: number;
}

export const PLAZA_LAYER_ART: Partial<Record<PlazaLayer, PlazaLayerArt>> = {};
export const PLAZA_ACTOR_ART: Record<string, PlazaActorArt> = {};

export type PlazaFace = 'idle' | 'blink' | 'smile' | 'greet';
const FACES: readonly PlazaFace[] = ['idle', 'blink', 'smile', 'greet'];

export const layerKey = (layer: PlazaLayer): string => `plaza-layer-${layer}`;
export const actorKey = (id: string, face: PlazaFace): string => `plaza-actor-${id}-${face}`;

/** 角色這個表情實際用哪張圖（缺的往回找） */
export function actorTexture(id: string, face: PlazaFace): string {
  const art = PLAZA_ACTOR_ART[id];
  if (!art) return '';
  if (face === 'greet' && !art.greet) face = 'smile';
  if (face === 'smile' && !art.smile) face = 'idle';
  if (face === 'blink' && !art.blink) face = 'idle';
  return actorKey(id, face);
}

/** 進廣場時才載圖，不拖慢遊戲開機 */
export function preloadPlazaArt(scene: Phaser.Scene): void {
  for (const [layer, art] of Object.entries(PLAZA_LAYER_ART)) {
    if (art) scene.load.image(layerKey(layer as PlazaLayer), art.url);
  }
  for (const [id, art] of Object.entries(PLAZA_ACTOR_ART)) {
    for (const face of FACES) {
      const url = art[face];
      if (url) scene.load.image(actorKey(id, face), url);
    }
  }
}

// ---------------------------------------------------------------------------
// 替身：用程式畫的六層。座標是「加寬後的那張圖」：x 從 0 到 w + 2 * margin，畫面中央在 cx。
// 光從左上來，反光都是固定的淺色塊，不閃。
// ---------------------------------------------------------------------------

type G = Phaser.GameObjects.Graphics;

export interface StandIn {
  node: Phaser.GameObjects.Container;
  /** 會動的東西（雲、水、樹枝、花瓣）；減少動態時不啟動 */
  animate?: () => void;
}

const C = {
  roof: 0x2f9d94,
  roofDark: 0x1f746f,
  roofLight: 0x67c9bd,
  gold: 0xf2c14e,
  goldDark: 0xc48a1f,
  pillar: 0xc8402f,
  pillarDark: 0x962a20,
  wall: 0xf7ead3,
  wallShade: 0xe3cfae,
  stone: 0xf3efe6,
  stoneShade: 0xd5cdbd,
  stoneLine: 0xb9ae9a,
  trunk: 0x7a4e32,
  blossom: 0xf9a8c4,
  blossomLight: 0xffd3e2,
  blossomDark: 0xe77aa6,
  leaf: 0x5aa860,
  leafDark: 0x3d8048,
  banner: 0x2f6fc2,
  water: 0x8fd6ee,
  waterLight: 0xd9f4fb,
} as const;

function poly(g: G, pts: readonly (readonly [number, number])[], color: number, alpha = 1): void {
  g.fillStyle(color, alpha);
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath();
  g.fillPath();
}

/** 曲面屋頂：屋脊在上、屋簷往兩邊翹起來 */
function curvedRoof(g: G, cx: number, eaveY: number, half: number, rise: number): void {
  const ridgeHalf = half * 0.52;
  const side = (dir: 1 | -1, inset: number): [number, number][] => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      // 從屋脊往外：先陡後平，最後往上翹
      const x = cx + dir * (ridgeHalf + (half - ridgeHalf) * t);
      const y = eaveY - rise + rise * Math.pow(t, 0.62) - Math.pow(t, 6) * rise * 0.34 + inset;
      pts.push([x, y]);
    }
    return pts;
  };
  const right = side(1, 0);
  const left = side(-1, 0).reverse();
  const tipR = right[right.length - 1];
  const tipL = left[0];
  // 屋簷底：中間平、兩端跟著翹
  const under: [number, number][] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const x = tipR[0] + (tipL[0] - tipR[0]) * t;
    const u = Math.abs(t - 0.5) * 2;
    under.push([x, eaveY + 7 - Math.pow(u, 4) * (7 + rise * 0.3)]);
  }
  poly(g, [...left, ...right, ...under], C.roof);
  // 受光面（左半邊亮一點）、背光面
  poly(g, [...left, [cx, eaveY - rise], [cx, eaveY + 2]], C.roofLight, 0.35);
  poly(g, [[cx, eaveY - rise], ...right, [cx, eaveY + 2]], C.roofDark, 0.28);
  // 瓦溝
  g.lineStyle(1.2, C.roofDark, 0.55);
  for (let i = -7; i <= 7; i++) {
    const t = i / 7;
    g.lineBetween(cx + t * ridgeHalf, eaveY - rise + 2, cx + t * half * 0.93, eaveY + 3);
  }
  // 金邊：屋脊與屋簷
  g.fillStyle(C.gold, 1);
  g.fillRoundedRect(cx - ridgeHalf - 4, eaveY - rise - 5, ridgeHalf * 2 + 8, 7, 3);
  g.lineStyle(3, C.gold, 1);
  g.beginPath();
  g.moveTo(under[0][0], under[0][1]);
  for (const [x, y] of under) g.lineTo(x, y);
  g.strokePath();
  g.fillStyle(C.goldDark, 1);
  g.fillCircle(cx - ridgeHalf - 2, eaveY - rise - 4, 5);
  g.fillCircle(cx + ridgeHalf + 2, eaveY - rise - 4, 5);
}

function pillars(g: G, cx: number, top: number, bottom: number, half: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const x = cx - half + ((half * 2) / (n - 1)) * i;
    g.fillStyle(C.pillar, 1);
    g.fillRect(x - 5, top, 10, bottom - top);
    g.fillStyle(C.pillarDark, 1);
    g.fillRect(x + 1, top, 4, bottom - top);
    g.fillStyle(C.gold, 1);
    g.fillRect(x - 6, top, 12, 4);
    g.fillRect(x - 6, bottom - 4, 12, 4);
  }
}

function pawPrint(g: G, x: number, y: number, s: number, color: number, alpha = 1): void {
  g.fillStyle(color, alpha);
  g.fillEllipse(x, y + s * 0.25, s * 1.1, s * 0.9);
  for (const [dx, dy] of [
    [-0.62, -0.35],
    [-0.22, -0.72],
    [0.22, -0.72],
    [0.62, -0.35],
  ]) {
    g.fillEllipse(x + dx * s, y + dy * s, s * 0.38, s * 0.46);
  }
}

function sky(scene: Phaser.Scene, w: number, h: number, m: number): StandIn {
  const W = w + m * 2;
  const node = scene.add.container(0, 0);
  const g = scene.add.graphics();
  g.fillGradientStyle(0x3f97e8, 0x3f97e8, 0xbfe6fb, 0xbfe6fb, 1);
  g.fillRect(0, 0, W, h * 0.62);
  // 遠山兩層
  const ridge = (base: number, amp: number, step: number, color: number, seed: number): void => {
    const pts: [number, number][] = [[0, h * 0.62]];
    for (let x = 0; x <= W + step; x += step) {
      const k = Math.sin(x * 0.011 + seed) * 0.6 + Math.sin(x * 0.027 + seed * 2.3) * 0.4;
      pts.push([x, base - amp * (0.5 + 0.5 * k)]);
    }
    pts.push([W, h * 0.62]);
    poly(g, pts, color);
  };
  ridge(h * 0.5, h * 0.16, 18, 0x9fcfd9, 1.2);
  ridge(h * 0.56, h * 0.12, 14, 0x79b98f, 4.1);
  node.add(g);
  // 雲：幾朵各自一個物件，可以慢慢飄
  const clouds: Phaser.GameObjects.Graphics[] = [];
  const spots = [
    [0.08, 0.1, 1.1],
    [0.34, 0.2, 0.8],
    [0.62, 0.08, 1.25],
    [0.88, 0.22, 0.9],
  ];
  for (const [fx, fy, s] of spots) {
    const c = scene.add.graphics({ x: W * fx, y: h * fy });
    c.fillStyle(0xe4f2fb, 1);
    c.fillEllipse(4, 8 * s, 120 * s, 26 * s);
    c.fillStyle(0xffffff, 1);
    c.fillEllipse(0, 0, 96 * s, 30 * s);
    c.fillEllipse(-30 * s, 4 * s, 58 * s, 24 * s);
    c.fillEllipse(34 * s, 5 * s, 64 * s, 22 * s);
    c.fillEllipse(6 * s, -12 * s, 54 * s, 26 * s);
    clouds.push(c);
    node.add(c);
  }
  return {
    node,
    animate: () => {
      clouds.forEach((c, i) => {
        scene.tweens.add({
          targets: c,
          x: c.x + 26 + i * 6,
          duration: 26000 + i * 5000,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      });
    },
  };
}

function hall(scene: Phaser.Scene, w: number, h: number, m: number): StandIn {
  const cx = w / 2 + m;
  const base = h * 0.56;
  const node = scene.add.container(0, 0);
  const g = scene.add.graphics();
  // 兩邊的高塔
  for (const dir of [-1, 1] as const) {
    const tx = cx + dir * w * 0.36;
    let y = base;
    for (let tier = 0; tier < 4; tier++) {
      const half = 30 - tier * 4.5;
      const bodyH = 24 - tier * 2;
      g.fillStyle(C.wall, 1);
      g.fillRect(tx - half * 0.62, y - bodyH, half * 1.24, bodyH);
      g.fillStyle(C.wallShade, 1);
      g.fillRect(tx + half * 0.2, y - bodyH, half * 0.42, bodyH);
      g.fillStyle(C.pillar, 1);
      g.fillRect(tx - half * 0.62, y - bodyH, 4, bodyH);
      g.fillRect(tx + half * 0.62 - 4, y - bodyH, 4, bodyH);
      curvedRoof(g, tx, y - bodyH, half, 13 - tier);
      y -= bodyH + 12 - tier;
    }
    g.fillStyle(C.gold, 1);
    g.fillRect(tx - 1.5, y - 16, 3, 18);
    g.fillCircle(tx, y - 17, 4);
  }
  // 白石台基與階梯
  const baseHalf = w * 0.27;
  g.fillStyle(C.stoneShade, 1);
  g.fillRect(cx - baseHalf, base - 22, baseHalf * 2, 24);
  g.fillStyle(C.stone, 1);
  g.fillRect(cx - baseHalf, base - 22, baseHalf * 2, 8);
  const stairTop = w * 0.085;
  const stairBottom = w * 0.13;
  const steps = 7;
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const y0 = base - 22 + 26 * t0;
    const y1 = base - 22 + 26 * t1;
    const half0 = stairTop + (stairBottom - stairTop) * t0;
    const half1 = stairTop + (stairBottom - stairTop) * t1;
    poly(
      g,
      [
        [cx - half0, y0],
        [cx + half0, y0],
        [cx + half1, y1],
        [cx - half1, y1],
      ],
      i % 2 === 0 ? C.stone : C.stoneShade,
    );
  }
  // 下層殿身
  const lowTop = base - 22 - 54;
  g.fillStyle(C.wall, 1);
  g.fillRect(cx - w * 0.21, lowTop, w * 0.42, 54);
  g.fillStyle(0x5a2f22, 1);
  g.fillRoundedRect(cx - 24, lowTop + 12, 48, 42, { tl: 10, tr: 10, bl: 0, br: 0 });
  g.fillStyle(C.gold, 1);
  g.fillCircle(cx - 6, lowTop + 36, 2.4);
  g.fillCircle(cx + 6, lowTop + 36, 2.4);
  pillars(g, cx, lowTop, base - 22, w * 0.2, 6);
  curvedRoof(g, cx, lowTop, w * 0.27, 34);
  // 上層殿身
  const upTop = lowTop - 34 - 26;
  g.fillStyle(C.wall, 1);
  g.fillRect(cx - w * 0.125, upTop, w * 0.25, 28);
  pillars(g, cx, upTop, upTop + 28, w * 0.115, 4);
  // 匾額：字由程式寫，不讓生圖工具寫中文字
  g.fillStyle(0x24406e, 1);
  g.fillRoundedRect(cx - 34, upTop + 5, 68, 19, 4);
  g.lineStyle(2, C.gold, 1);
  g.strokeRoundedRect(cx - 34, upTop + 5, 68, 19, 4);
  curvedRoof(g, cx, upTop, w * 0.18, 30);
  node.add(g);
  node.add(
    scene.add
      .text(cx, upTop + 14.5, '汪國志', {
        fontFamily: '"Noto Serif TC", "Songti TC", "PMingLiU", serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#f7d774',
      })
      .setOrigin(0.5),
  );
  return { node };
}

/** 桃花樹：樹冠是另外一個物件，可以輕輕搖 */
function peachTree(scene: Phaser.Scene, x: number, y: number, s: number): { trunk: G; crown: G } {
  const trunk = scene.add.graphics({ x, y });
  trunk.fillStyle(C.trunk, 1);
  poly(
    trunk,
    [
      [-7 * s, 0],
      [7 * s, 0],
      [4 * s, -52 * s],
      [-4 * s, -52 * s],
    ],
    C.trunk,
  );
  trunk.lineStyle(5 * s, C.trunk, 1);
  trunk.lineBetween(0, -40 * s, -22 * s, -66 * s);
  trunk.lineBetween(0, -44 * s, 24 * s, -70 * s);
  const crown = scene.add.graphics({ x, y: y - 62 * s });
  const blobs: [number, number, number, number][] = [
    [0, 6, 46, C.blossomDark],
    [-30, 2, 30, C.blossomDark],
    [32, 0, 30, C.blossomDark],
    [-4, -8, 42, C.blossom],
    [-28, -12, 26, C.blossom],
    [26, -14, 28, C.blossom],
    [-12, -24, 26, C.blossomLight],
    [8, -30, 20, C.blossomLight],
  ];
  for (const [bx, by, r, color] of blobs) {
    crown.fillStyle(color, 1);
    crown.fillCircle(bx * s, by * s, r * s);
  }
  return { trunk, crown };
}

function lanternPost(g: G, x: number, y: number, s: number): void {
  g.fillStyle(0x5a3a28, 1);
  g.fillRect(x - 2.5 * s, y - 78 * s, 5 * s, 78 * s);
  g.fillRect(x - 16 * s, y - 78 * s, 32 * s, 4 * s);
  for (const dx of [-13, 13]) {
    g.lineStyle(1, 0x5a3a28, 1);
    g.lineBetween(x + dx * s, y - 74 * s, x + dx * s, y - 68 * s);
    g.fillStyle(0xe0452b, 1);
    g.fillEllipse(x + dx * s, y - 60 * s, 14 * s, 17 * s);
    g.fillStyle(0xf47a5a, 1);
    g.fillEllipse(x + (dx - 2) * s, y - 62 * s, 5 * s, 9 * s);
    g.fillStyle(C.gold, 1);
    g.fillRect(x + (dx - 4) * s, y - 69.5 * s, 8 * s, 2.5 * s);
    g.fillRect(x + (dx - 4) * s, y - 52.5 * s, 8 * s, 2.5 * s);
  }
}

function mid(scene: Phaser.Scene, w: number, h: number, m: number): StandIn {
  const cx = w / 2 + m;
  const node = scene.add.container(0, 0);
  const gy = h * 0.66;
  const g = scene.add.graphics();
  // 桃花樹（遠一點的兩棵、近一點的兩棵）
  const trees = [
    peachTree(scene, cx - w * 0.3, gy - 14, 0.85),
    peachTree(scene, cx + w * 0.3, gy - 14, 0.85),
    peachTree(scene, cx - w * 0.46, gy + 2, 1.15),
    peachTree(scene, cx + w * 0.46, gy + 2, 1.15),
  ];
  for (const t of trees) node.add([t.trunk, t.crown]);
  // 燈籠柱與腳印旗
  lanternPost(g, cx - w * 0.2, gy - 4, 1);
  lanternPost(g, cx + w * 0.2, gy - 4, 1);
  const flags: G[] = [];
  for (const dir of [-1, 1] as const) {
    const fx = cx + dir * w * 0.385;
    g.fillStyle(0x6b4a2e, 1);
    g.fillRect(fx - 2, gy - 104, 4, 104);
    g.fillStyle(C.gold, 1);
    g.fillCircle(fx, gy - 106, 4);
    // 旗面獨立一個物件，之後換成圖可以做飄動
    const f = scene.add.graphics({ x: fx + 2, y: gy - 100 });
    f.fillStyle(C.banner, 1);
    f.fillRect(0, 0, 30, 56);
    poly(
      f,
      [
        [0, 56],
        [15, 48],
        [30, 56],
        [30, 64],
        [15, 56],
        [0, 64],
      ],
      C.banner,
    );
    f.fillStyle(0x245aa3, 1);
    f.fillRect(21, 0, 9, 56);
    f.lineStyle(2, C.gold, 1);
    f.strokeRect(1, 1, 28, 54);
    pawPrint(f, 15, 28, 9, C.gold);
    flags.push(f);
  }
  // 兩邊花台
  for (const dir of [-1, 1] as const) {
    const bx = dir < 0 ? cx - w / 2 - m : cx + w / 2 + m - 150;
    g.fillStyle(C.stoneShade, 1);
    g.fillRoundedRect(bx, gy - 6, 150, 20, 6);
    g.fillStyle(C.stone, 1);
    g.fillRoundedRect(bx, gy - 6, 150, 8, 4);
    g.fillStyle(C.leafDark, 1);
    g.fillEllipse(bx + 75, gy - 8, 140, 18);
    for (let i = 0; i < 9; i++) {
      const px = bx + 14 + i * 15;
      g.fillStyle(i % 3 === 0 ? 0xffe08a : i % 3 === 1 ? C.blossom : 0xffffff, 1);
      g.fillCircle(px, gy - 12 - (i % 2) * 3, 4);
      g.fillStyle(C.gold, 1);
      g.fillCircle(px, gy - 12 - (i % 2) * 3, 1.4);
    }
  }
  // 噴泉：白石水池、中柱、金色神犬像
  const fy = gy + 6;
  g.fillStyle(0x000000, 0.1);
  g.fillEllipse(cx, fy + 12, 216, 30);
  g.fillStyle(C.stoneShade, 1);
  g.fillEllipse(cx, fy + 6, 200, 40);
  g.fillStyle(C.stone, 1);
  g.fillEllipse(cx, fy - 2, 200, 36);
  g.fillStyle(C.water, 1);
  g.fillEllipse(cx, fy - 3, 178, 26);
  g.fillStyle(C.waterLight, 0.8);
  g.fillEllipse(cx - 34, fy - 6, 70, 8);
  g.fillStyle(C.stoneShade, 1);
  g.fillRect(cx - 12, fy - 42, 24, 40);
  g.fillStyle(C.stone, 1);
  g.fillRect(cx - 12, fy - 42, 13, 40);
  g.fillEllipse(cx, fy - 42, 64, 14);
  g.fillStyle(C.water, 1);
  g.fillEllipse(cx, fy - 44, 52, 8);
  // 神犬像：坐姿，固定的亮面，不閃
  const sy = fy - 46;
  g.fillStyle(C.goldDark, 1);
  g.fillEllipse(cx + 2, sy - 12, 30, 30);
  g.fillStyle(C.gold, 1);
  g.fillEllipse(cx, sy - 13, 28, 30);
  g.fillCircle(cx, sy - 36, 13);
  g.fillTriangle(cx - 12, sy - 42, cx - 9, sy - 56, cx - 3, sy - 46);
  g.fillTriangle(cx + 12, sy - 42, cx + 9, sy - 56, cx + 3, sy - 46);
  g.fillEllipse(cx, sy - 31, 12, 8);
  g.fillStyle(0xfbe6a2, 1);
  g.fillEllipse(cx - 5, sy - 40, 7, 9);
  g.fillEllipse(cx - 6, sy - 18, 7, 14);
  g.fillStyle(0x6b4a1a, 1);
  g.fillCircle(cx - 5, sy - 37, 1.6);
  g.fillCircle(cx + 5, sy - 37, 1.6);
  g.fillCircle(cx, sy - 32, 1.8);
  node.add(g);
  node.add(flags);
  // 水流：兩道從中柱落進水池的水，慢慢上下變淡
  const streams: G[] = [];
  for (const dir of [-1, 1] as const) {
    const s = scene.add.graphics({ x: cx + dir * 22, y: fy - 42 });
    s.fillStyle(C.waterLight, 0.9);
    s.fillRoundedRect(-3, 0, 6, 36, 3);
    streams.push(s);
    node.add(s);
  }
  return {
    node,
    animate: () => {
      trees.forEach((t, i) =>
        scene.tweens.add({
          targets: t.crown,
          angle: { from: -1.6, to: 1.6 },
          duration: 2600 + i * 400,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        }),
      );
      streams.forEach((s, i) =>
        scene.tweens.add({
          targets: s,
          alpha: { from: 0.95, to: 0.6 },
          scaleY: { from: 1, to: 0.94 },
          duration: 700 + i * 130,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        }),
      );
      flags.forEach((f, i) =>
        scene.tweens.add({
          targets: f,
          scaleX: { from: 1, to: 0.9 },
          duration: 1500 + i * 300,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        }),
      );
    },
  };
}

function ground(scene: Phaser.Scene, w: number, h: number, m: number): StandIn {
  const W = w + m * 2;
  const cx = w / 2 + m;
  const top = h * 0.56;
  const node = scene.add.container(0, 0);
  const g = scene.add.graphics();
  g.fillGradientStyle(0xe9dfca, 0xe9dfca, 0xf6efe0, 0xf6efe0, 1);
  g.fillRect(0, top, W, h - top);
  // 石板：往遠處匯聚的直線與越近越寬的橫線
  g.lineStyle(1, C.stoneLine, 0.55);
  for (let i = -14; i <= 14; i++) {
    g.lineBetween(cx + i * 26, top, cx + i * 92, h);
  }
  for (let i = 1; i <= 7; i++) {
    const y = top + (h - top) * Math.pow(i / 7, 1.7);
    g.lineBetween(0, y, W, y);
  }
  // 中央的肉球圖案（壓扁成地上的樣子）
  const py = h * 0.83;
  g.fillStyle(0xd9b56a, 0.55);
  g.fillEllipse(cx, py, 190, 62);
  g.fillStyle(0xf6efe0, 1);
  g.fillEllipse(cx, py, 172, 54);
  g.fillStyle(0xd9b56a, 0.7);
  g.fillEllipse(cx, py + 8, 66, 24);
  for (const [dx, dy] of [
    [-44, -4],
    [-17, -15],
    [17, -15],
    [44, -4],
  ]) {
    g.fillEllipse(cx + dx, py + dy, 22, 11);
  }
  // 白石欄杆在地面最遠處
  g.fillStyle(C.stoneShade, 1);
  g.fillRect(0, top - 2, W, 6);
  node.add(g);
  return { node };
}

function front(scene: Phaser.Scene, w: number, h: number, m: number): StandIn {
  const W = w + m * 2;
  const node = scene.add.container(0, 0);
  const g = scene.add.graphics();
  // 兩個下角的花叢
  for (const dir of [-1, 1] as const) {
    const bx = dir < 0 ? m + 30 : W - m - 30;
    g.fillStyle(C.leafDark, 1);
    g.fillEllipse(bx, h + 4, 300, 70);
    g.fillEllipse(dir < 0 ? 0 : W, h + 6, m * 2 + 120, 64);
    g.fillStyle(C.leaf, 1);
    g.fillEllipse(bx - dir * 30, h + 2, 210, 54);
    for (let i = 0; i < 12; i++) {
      const fx = bx + (i - 5.5) * 22;
      const fy = h - 16 - Math.abs(Math.sin(i * 1.7)) * 14;
      g.fillStyle(i % 3 === 0 ? 0xffe08a : i % 3 === 1 ? C.blossom : 0xffffff, 1);
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2;
        g.fillCircle(fx + Math.cos(a) * 4.5, fy + Math.sin(a) * 4.5, 3.6);
      }
      g.fillStyle(C.goldDark, 1);
      g.fillCircle(fx, fy, 2.4);
    }
  }
  node.add(g);
  // 兩個上角垂下來的桃花枝，各自一個物件可以搖
  const branches: G[] = [];
  for (const dir of [-1, 1] as const) {
    const b = scene.add.graphics({ x: dir < 0 ? m - 40 : W - m + 40, y: -6 });
    b.lineStyle(6, C.trunk, 1);
    b.beginPath();
    b.moveTo(0, 6);
    b.lineTo(dir * -70, 26);
    b.lineTo(dir * -150, 62);
    b.strokePath();
    b.lineStyle(3, C.trunk, 1);
    b.lineBetween(dir * -70, 26, dir * -96, 70);
    for (let i = 0; i < 16; i++) {
      const t = i / 15;
      const bx = dir * -(14 + t * 140);
      const by = 12 + t * 50 + Math.sin(i * 2.1) * 12;
      b.fillStyle(i % 3 === 0 ? C.blossomLight : i % 3 === 1 ? C.blossom : C.blossomDark, 1);
      b.fillCircle(bx, by, 9 + (i % 4));
    }
    branches.push(b);
    node.add(b);
  }
  // 花瓣：固定幾片輪流往下飄
  const petals: Phaser.GameObjects.Ellipse[] = [];
  for (let i = 0; i < 14; i++) {
    const p = scene.add.ellipse(0, -20, 7, 4.5, i % 2 === 0 ? C.blossom : C.blossomLight);
    p.setVisible(false);
    petals.push(p);
    node.add(p);
  }
  return {
    node,
    animate: () => {
      branches.forEach((b, i) =>
        scene.tweens.add({
          targets: b,
          angle: { from: -1.2, to: 1.8 },
          duration: 2400 + i * 500,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        }),
      );
      petals.forEach((p, i) => {
        const fall = (): void => {
          const x0 = ((i * 137 + Math.random() * 90) % W) + 0;
          p.setPosition(x0, -10 - Math.random() * 40).setVisible(true);
          p.setAngle(Math.random() * 360);
          scene.tweens.add({
            targets: p,
            x: x0 - 60 - Math.random() * 80,
            y: h + 12,
            angle: p.angle + 300,
            duration: 7000 + Math.random() * 5000,
            onComplete: fall,
          });
        };
        scene.time.delayedCall(i * 650, fall);
      });
    },
  };
}

const PAINTERS: Partial<
  Record<PlazaLayer, (scene: Phaser.Scene, w: number, h: number, m: number) => StandIn>
> = { sky, hall, mid, ground, front };

/**
 * 做出一層場景：有圖用圖、沒有就畫替身。
 * 回傳的容器寬 w + 2 * margin，畫面中央在 x = w / 2 + margin。
 */
export function makePlazaLayer(
  scene: Phaser.Scene,
  layer: PlazaLayer,
  w: number,
  h: number,
  margin: number,
): StandIn {
  if (PLAZA_LAYER_ART[layer] && scene.textures.exists(layerKey(layer))) {
    const img = scene.add.image(w / 2 + margin, h / 2, layerKey(layer));
    // 高度對齊畫面；圖不夠寬就再放大到蓋滿（寧可裁掉上下，也不要拖到底露出邊）
    img.setScale(Math.max(h / img.height, (w + margin * 2) / img.width));
    return { node: scene.add.container(0, 0, [img]) };
  }
  const painter = PAINTERS[layer];
  return painter ? painter(scene, w, h, margin) : { node: scene.add.container(0, 0) };
}
