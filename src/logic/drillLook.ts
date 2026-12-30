import type { ThemeId } from '../data/regions';
import { touchBackdrop } from './battleLook';
import { lobbyLook, lobbyLookKey, type LobbyLook } from './lobbyLook';

/**
 * 訓練場 3D 背景（T083）的規則。場景是一座「練武場」：中間一大片踩平的沙地，
 * 後面是木柵與營門，沙地的後面與兩旁擺木人樁、箭靶、跳欄、梅花樁、兵器架、戰鼓、旗子、營帳。
 * 同一座練武場有兩個鏡頭：
 * - yard：站在場邊平平地看過去（訓練場列表、板凳寄宿、接飛盤）
 * - pit：從高處往下看，整個畫面都是沙地（聞聞挖寶、翻牌找夥伴，土堆與牌要擺在地上）
 * 天空、地面、樹的花葉、白天或晚上照玩家選的主頁背景（主頁那十二張的設定）；
 * 蓋場景在 src/scenes/components/drill3d.ts。背景不會動，蓋好只畫一張圖留著。
 */

export type DrillView = 'yard' | 'pit';

export interface DrillCamera {
  radius: number;
  target: readonly [number, number, number];
  fov: number;
  /** 往下看幾度 */
  pitch: number;
}

export const DRILL_CAMERA: Record<DrillView, DrillCamera> = {
  // 和戰場同一個鏡頭：地平線在畫面往下四成五，下面一大片沙地
  yard: { radius: 30, target: [0, 2.55, -20], fov: 30, pitch: 1.6 },
  // 高處往下看 32 度：地平線在畫面上緣之外，木柵剛好在標題列下面
  pit: { radius: 50.6, target: [0, 0, -21.6], fov: 34, pitch: 32 },
};

/** 地平線在畫面的哪裡（0 是最上面、1 是最下面；小於 0 就是看不到天空） */
export function drillHorizon(view: DrillView): number {
  const c = DRILL_CAMERA[view];
  const ny = Math.tan((c.pitch * Math.PI) / 180) / Math.tan((c.fov * Math.PI) / 360);
  return (1 - ny) / 2;
}

/** 木柵那一排在哪裡（和戰場一樣） */
export const DRILL_FENCE_Z = -50;

/**
 * 沙地：中間這一塊不放任何東西，列表、土堆、牌、接飛盤的夥伴都在這上面。
 * 前面窄、後面寬（從高處往下看，越遠看得越寬），所以是梯形。
 */
export const DRILL_FIELD = { front: 12, back: -41, halfFront: 19, halfBack: 35 };

/** 沙地在 z 這一排的半寬 */
export function drillFieldHalf(z: number): number {
  const f = DRILL_FIELD;
  const t = Math.min(1, Math.max(0, (f.front - z) / (f.front - f.back)));
  return f.halfFront + (f.halfBack - f.halfFront) * t;
}

export type DrillPropKind =
  | 'dummy'
  | 'target'
  | 'hurdle'
  | 'posts'
  | 'rack'
  | 'drum'
  | 'banner'
  | 'brazier'
  | 'tent'
  | 'watch';

export interface DrillProp {
  kind: DrillPropKind;
  x: number;
  z: number;
  /** 轉幾度（弧度）或放大幾倍，看是哪一種 */
  turn?: number;
  scale?: number;
}

/** 練武場擺了什麼、擺在哪裡：後面一排、兩旁各一排，中間的沙地留空 */
export const DRILL_PROPS: readonly DrillProp[] = [
  // 後面一排（木柵前面）
  { kind: 'banner', x: -6.6, z: -48.5 },
  { kind: 'banner', x: 5.4, z: -48.5 },
  { kind: 'dummy', x: -11, z: -44.5, turn: 0.25 },
  { kind: 'dummy', x: -15.5, z: -43.5, turn: -0.2 },
  { kind: 'dummy', x: -20, z: -44.5, turn: 0.1 },
  { kind: 'target', x: 11, z: -45, turn: -0.15 },
  { kind: 'target', x: 16, z: -45.5, turn: -0.05 },
  { kind: 'target', x: 21, z: -45, turn: -0.2 },
  { kind: 'brazier', x: -26, z: -46 },
  { kind: 'brazier', x: 26.5, z: -46 },
  // 左邊一排（從高處看在畫面左邊；越後面越靠外）
  { kind: 'rack', x: -36.5, z: -37, turn: -0.9 },
  { kind: 'posts', x: -32, z: -26 },
  { kind: 'drum', x: -27.5, z: -14 },
  // 右邊一排
  { kind: 'hurdle', x: 37, z: -37, turn: 0.5 },
  { kind: 'hurdle', x: 32.5, z: -27, turn: 0.35 },
  { kind: 'rack', x: 27.5, z: -15, turn: 0.9 },
  // 木柵後面
  { kind: 'tent', x: -19, z: -59, scale: 1.5, turn: 0.3 },
  { kind: 'tent', x: -31, z: -64, scale: 1.8, turn: -0.2 },
  { kind: 'watch', x: 21, z: -59 },
  { kind: 'tent', x: 33, z: -65, scale: 1.6, turn: -0.35 },
];

/** 這個位置是不是在要留空的沙地上（margin 是東西自己的半徑） */
export function onDrillField(x: number, z: number, margin = 0): boolean {
  const f = DRILL_FIELD;
  if (z > f.front + margin || z < f.back - margin) return false;
  return Math.abs(x) < drillFieldHalf(z) + margin;
}

/** 訓練場用白天的樣子（本來就是晚上的背景照舊是晚上） */
export function drillLook(theme: ThemeId): LobbyLook {
  return lobbyLook(theme, 'day');
}

/** 畫好的圖叫什麼名字：同一張背景、同一個鏡頭、同樣大小的畫面共用一張 */
export function drillBackdropKey(
  theme: ThemeId,
  view: DrillView,
  w: number,
  h: number,
  ratio: number,
): string {
  const size = `${Math.round(w * ratio)}x${Math.round(h * ratio)}`;
  return `drill3d|${view}|${lobbyLookKey(theme, 'day')}|${size}`;
}

/**
 * 訓練場要不要用 3D 背景：低畫質不開；網址 drill3d=0 關掉、drill3d=1 強制打開。
 * 自動化測試的機器沒有顯示卡，預設不開。
 */
export function drill3dWanted(search: string, webdriver: boolean, quality: string): boolean {
  const q = new URLSearchParams(search).get('drill3d');
  if (q === '0') return false;
  if (q === '1') return true;
  return !webdriver && quality !== 'low';
}

/** 畫好的圖最多留幾張（兩個鏡頭各一張，再留一張給換過主頁背景的） */
export const DRILL_BACKDROP_KEEP = 3;

/** 記下剛用過哪一張，超過上限回傳要丟掉的（和戰鬥背景同一套） */
export function touchDrillBackdrop(
  list: readonly string[],
  key: string,
): { list: string[]; drop: string[] } {
  return touchBackdrop(list, key, DRILL_BACKDROP_KEEP);
}

/**
 * 訓練場列表與板凳寄宿：3D 背景上面蓋多厚的一層米色，卡片外面的深色小字才清楚。
 * 晚上的背景很暗，深色的字會看不到，所以蓋厚一點。
 */
export function drillVeil(night: boolean): number {
  return night ? 0.62 : 0.45;
}
