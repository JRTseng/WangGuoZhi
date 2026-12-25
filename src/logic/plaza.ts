import type { Rect } from './layout';

/**
 * Q 版汪州城廣場（T072）的規則：誰站在廣場上、說什麼、怎麼走、鏡頭怎麼拖。
 * 這裡只有算數，畫面在 src/scenes/PlazaScene.ts，圖在 src/scenes/components/plazaArt.ts。
 * 版面座標是橫式 844 x 390。
 */

export interface PlazaActorData {
  /** 角色 id（和 src/data/dogs.ts 一樣） */
  id: string;
  /** 點一下輪流說的話 */
  lines: readonly string[];
}

/** 站在廣場上的五隻狗將與招呼台詞（台詞取自 2026-12-25 的交接文件草稿） */
export const PLAZA_ACTORS: readonly PlazaActorData[] = [
  { id: 'daer', lines: ['汪！我是大耳，一起結義吧！', '慢慢來，大家都跟上了嗎？'] },
  { id: 'heixuan', lines: ['吼！第一回合就看我的！', '哪裡有架打？算我一份！'] },
  { id: 'changxu', lines: ['站到我身後，這一下我來擋。', '毛髮要順，義氣更要挺。'] },
  { id: 'xiaosuan', lines: ['我算過了，你今天會走運！', '借一點糧草，三成利息喔。'] },
  { id: 'abai', lines: ['汪～要不要吃包子？', '剛剛天上掉下來一個包子！'] },
];

/**
 * 六層，照「先畫的在後面」排；數字是拖曳時這一層跟著移動的比例（越近動越多）。
 * 地面排在中景前面畫：噴泉、樹、燈籠柱是站在地面上的，要蓋在石板上面。
 */
export const PLAZA_LAYERS = ['sky', 'hall', 'ground', 'mid', 'actors', 'front'] as const;
export type PlazaLayer = (typeof PLAZA_LAYERS)[number];
export const PLAZA_PARALLAX: Record<PlazaLayer, number> = {
  sky: 0.12,
  hall: 0.3,
  mid: 0.6,
  ground: 0.6,
  actors: 0.8,
  front: 1.25,
};

/** 鏡頭最多往左右拖多遠（版面點數） */
export const PLAZA_MAX_PAN = 110;
/** 放手後回正要多久 */
export const PLAZA_RECENTER_MS = 900;
/** 手指移動超過這麼多才算拖曳，不然算點一下 */
export const PLAZA_DRAG_THRESHOLD = 8;

/** 每一層的圖要比畫面寬多少（左右各多出這麼多），拖到底才不會露出邊 */
export function layerMargin(layer: PlazaLayer): number {
  return Math.ceil((PLAZA_MAX_PAN + PLAZA_PAN_STRETCH) * PLAZA_PARALLAX[layer]);
}

/** 拖過頭時還能再多拉一點點（橡皮筋），放手就彈回來 */
export const PLAZA_PAN_STRETCH = 24;

/** 拖曳量夾在範圍內；超過以後有阻力，最多多拉 PLAZA_PAN_STRETCH */
export function clampPan(pan: number): number {
  const over = Math.abs(pan) - PLAZA_MAX_PAN;
  if (over <= 0) return pan;
  return Math.sign(pan) * (PLAZA_MAX_PAN + Math.min(PLAZA_PAN_STRETCH, over * 0.25));
}

// ---- 呼吸與眨眼 ----

/** 呼吸：以腳底為基準上下縮放 1.5% */
export const BREATH_SCALE = 0.015;
export const BLINK_MS = 130;
export const BLINK_MIN_MS = 2000;
export const BLINK_MAX_MS = 5000;

/** 每隻的呼吸節奏錯開（毫秒，一次吸或吐） */
export function breathMs(index: number): number {
  return 1500 + ((index * 370) % 900);
}

/** 下一次眨眼還要等多久；rnd 是 0 到 1 的亂數 */
export function nextBlinkMs(rnd: number): number {
  return Math.round(BLINK_MIN_MS + (BLINK_MAX_MS - BLINK_MIN_MS) * clamp01(rnd));
}

// ---- 走動 ----

export interface PlazaGround {
  /** 可以走的範圍（腳底的位置） */
  area: Rect;
  /** 不能走進去的地方：噴泉、花台 */
  blocks: readonly Rect[];
}

/** 地面：腳可以踩的範圍，以及噴泉和兩邊花台 */
export function plazaGround(w: number, h: number): PlazaGround {
  const top = Math.round(h * 0.7);
  const bottom = Math.round(h * 0.9);
  const cx = w / 2;
  return {
    area: { x: 70, y: top, width: w - 140, height: bottom - top },
    blocks: [
      // 噴泉的水池
      { x: cx - 105, y: top - 40, width: 210, height: 58 },
      // 左右花台
      { x: 0, y: top - 40, width: 96, height: 52 },
      { x: w - 96, y: top - 40, width: 96, height: 52 },
    ],
  };
}

function inRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
}

/** 這個點能不能站：在範圍內，而且不在噴泉或花台裡 */
export function canStand(g: PlazaGround, x: number, y: number): boolean {
  return inRect(x, y, g.area) && !g.blocks.some((b) => inRect(x, y, b));
}

/** 從 a 直直走到 b 會不會穿過不能走的地方（每 6 點取樣） */
export function pathClear(
  g: PlazaGround,
  a: { x: number; y: number },
  b: { x: number; y: number },
): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 6));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (!canStand(g, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) return false;
  }
  return true;
}

/** 一次最多走多遠 */
export const WALK_MAX_STEP = 150;
/** 走路速度（每秒幾點） */
export const WALK_SPEED = 26;
/** 走到以後停多久再走（毫秒） */
export const WALK_REST_MIN_MS = 1800;
export const WALK_REST_MAX_MS = 5200;

/**
 * 挑下一個要走去的地方：主要是左右走，前後只動一點。
 * 試幾次都找不到能走的就留在原地。rnd 每次回傳 0 到 1 的亂數。
 */
export function pickTarget(
  g: PlazaGround,
  from: { x: number; y: number },
  rnd: () => number,
): { x: number; y: number } {
  for (let i = 0; i < 12; i++) {
    const dx = (rnd() * 2 - 1) * WALK_MAX_STEP;
    const dy = (rnd() * 2 - 1) * 14;
    const to = { x: Math.round(from.x + dx), y: Math.round(from.y + dy) };
    if (Math.abs(dx) < 30) continue;
    if (canStand(g, to.x, to.y) && pathClear(g, from, to)) return to;
  }
  return { x: from.x, y: from.y };
}

/** 走遠的時候縮小一點：最遠 0.82 倍、最近 1 倍 */
export function depthScale(g: PlazaGround, y: number): number {
  const t = clamp01((y - g.area.y) / g.area.height);
  return 0.82 + 0.18 * t;
}

/** 一開始站的位置：五隻左右排開、前後錯開，避開噴泉 */
export function startSpots(g: PlazaGround, count: number): { x: number; y: number }[] {
  const { area } = g;
  return Array.from({ length: count }, (_, i) => {
    const t = count === 1 ? 0.5 : i / (count - 1);
    return {
      x: Math.round(area.x + 40 + (area.width - 80) * t),
      y: Math.round(area.y + area.height * (i % 2 === 0 ? 0.72 : 0.38)),
    };
  });
}

/** 合照：五隻在畫面中間排成一排，中間的站前面一點 */
export function photoSpots(g: PlazaGround, count: number): { x: number; y: number }[] {
  const { area } = g;
  const gap = Math.min(118, (area.width - 60) / Math.max(1, count));
  const cx = area.x + area.width / 2;
  const mid = (count - 1) / 2;
  return Array.from({ length: count }, (_, i) => ({
    x: Math.round(cx + (i - mid) * gap),
    y: Math.round(area.y + area.height * (0.92 - 0.14 * Math.abs(i - mid))),
  }));
}

// ---- 打招呼 ----

/** 打招呼持續多久（毫秒） */
export const GREET_MS = 4000;

/** 連點時輪流說下一句 */
export function nextLine(lines: readonly string[], last: number): number {
  return lines.length === 0 ? -1 : (last + 1) % lines.length;
}

/**
 * 對話泡泡放哪裡：在頭上置中，但左右不超出畫面（留 margin）。
 * 回傳泡泡的範圍與尖角的 x（指向說話的狗）。
 */
export function bubbleRect(
  headX: number,
  headTop: number,
  bw: number,
  bh: number,
  viewW: number,
  margin = 8,
): { rect: Rect; tailX: number } {
  const x = Math.min(Math.max(headX - bw / 2, margin), Math.max(margin, viewW - margin - bw));
  const y = Math.max(margin, headTop - bh - 10);
  const tailX = Math.min(Math.max(headX, x + 14), x + bw - 14);
  return { rect: { x, y, width: bw, height: bh }, tailX };
}

/** 介面按鈕的位置：右上角兩顆（合照、隱藏介面），左上角返回 */
export function plazaButtons(w: number): { photo: Rect; hide: Rect; back: Rect; mode: Rect } {
  const bw = 92;
  const bh = 44;
  const hide = { x: w - 12 - bw - 12, y: 10, width: bw + 12, height: bh };
  const photo = { x: hide.x - 8 - bw, y: 10, width: bw, height: bh };
  return {
    back: { x: 12, y: 10, width: 84, height: bh },
    hide,
    photo,
    // 2D 插畫版與 3D 場景版互相切換（T073 小樣，比較用）
    mode: { x: photo.x - 8 - bw - 8, y: 10, width: bw + 8, height: bh },
  };
}

/**
 * 3D 版（T073）：地面上的位置換成 3D 場景的座標。
 * 場景以噴泉為中心（0, 0），x 往右、z 往鏡頭；噴泉半徑約 2.4，大殿在 z = -11。
 * 狗能走的範圍對到噴泉前面 z 2.9 到 6.8、左右各約 7 個單位。
 */
export function plazaWorld(g: PlazaGround, x: number, y: number): { x: number; z: number } {
  const { area } = g;
  return {
    x: ((x - (area.x + area.width / 2)) / (area.width / 2)) * 7.4,
    z: 2.9 + ((y - area.y) / area.height) * 3.9,
  };
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}
