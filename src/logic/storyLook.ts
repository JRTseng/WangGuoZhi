import type { ThemeId } from '../data/regions';
import { touchBackdrop } from './battleLook';
import { lobbyLook, lobbyLookKey, type LobbyLook } from './lobbyLook';

/**
 * 劇情畫面 3D 背景（T084）的規則。場景是營地裡的「營火旁」：傍晚大家圍著營火說話的地方。
 * 營火在畫面中間偏右，旁邊幾段當椅子的圓木、放茶壺的樹樁、木箱與木桶，後面是營帳、旗子與木柵營門。
 * 說話的角色站在畫面左邊，那一塊地留空。
 * 配色與遠景照這段劇情發生在哪一章（主頁那十二張的設定），天色固定用傍晚；
 * 蓋場景在 src/scenes/components/story3d.ts。背景不會動，蓋好只畫一張圖留著。
 */

export interface StoryCamera {
  radius: number;
  target: readonly [number, number, number];
  fov: number;
  /** 往下看幾度 */
  pitch: number;
}

/** 鏡頭比戰場近、往下看多一點：地平線在畫面上面三成，下面的地夠放營火與說話的角色 */
export const STORY_CAMERA: StoryCamera = { radius: 22, target: [0, 2.2, -22], fov: 32, pitch: 6 };

const rad = (deg: number): number => (deg * Math.PI) / 180;

/** 鏡頭在哪裡（x 一定是 0） */
export function storyEye(): { y: number; z: number } {
  const c = STORY_CAMERA;
  return {
    y: c.target[1] + Math.sin(rad(c.pitch)) * c.radius,
    z: c.target[2] + Math.cos(rad(c.pitch)) * c.radius,
  };
}

/** 地平線在畫面的哪裡（0 是最上面、1 是最下面） */
export function storyHorizon(): number {
  const c = STORY_CAMERA;
  return (1 - Math.tan(rad(c.pitch)) / Math.tan(rad(c.fov / 2))) / 2;
}

/**
 * 畫面上的一點（nx、ny 都是 0～1，左上角是 0、0）落在地上的哪裡；
 * 這一點在地平線上面（看到的是天空）就回傳 null。aspect 是畫面的寬除以高。
 */
export function storyGroundAt(
  nx: number,
  ny: number,
  aspect: number,
): { x: number; z: number } | null {
  const c = STORY_CAMERA;
  const half = Math.tan(rad(c.fov / 2));
  // 這一點的視線比水平低幾度
  const down = rad(c.pitch) + Math.atan((ny * 2 - 1) * half);
  if (down <= 0.001) return null;
  const eye = storyEye();
  const ground = eye.y / Math.tan(down);
  // 沿著鏡頭正前方的距離（算左右要用這個）
  const along = Math.hypot(ground, eye.y) * Math.cos(down - rad(c.pitch));
  return { x: (nx * 2 - 1) * half * aspect * along, z: eye.z - ground };
}

/** 說話的角色站在畫面的哪裡（和 StoryScene 橫式的排法一樣：左邊一成八、對話框上緣） */
export const STORY_SPEAKER = { nx: 0.18, ny: 252 / 390 };

/** 說話的角色腳下那一塊地：橢圓，裡面不放任何東西 */
export const STORY_SPOT = { x: -9.3, z: -24, rx: 5.5, rz: 5 };

/** 這個位置是不是在要留空的那一塊地上（margin 是東西自己的半徑） */
export function onStorySpot(x: number, z: number, margin = 0): boolean {
  const s = STORY_SPOT;
  const dx = (x - s.x) / (s.rx + margin);
  const dz = (z - s.z) / (s.rz + margin);
  return dx * dx + dz * dz < 1;
}

/** 木柵那一排在哪裡（和戰場一樣） */
export const STORY_FENCE_Z = -50;

/** 營火在哪裡 */
export const STORY_FIRE = { x: 5, z: -27 };

export type StoryPropKind =
  | 'campfire'
  | 'log'
  | 'stump'
  | 'crates'
  | 'barrel'
  | 'lantern'
  | 'banner'
  | 'rack'
  | 'tent'
  | 'watch';

export interface StoryProp {
  kind: StoryPropKind;
  x: number;
  z: number;
  /** 轉幾度（弧度）或放大幾倍，看是哪一種 */
  turn?: number;
  scale?: number;
}

/** 營火旁擺了什麼、擺在哪裡 */
export const STORY_PROPS: readonly StoryProp[] = [
  { kind: 'campfire', x: STORY_FIRE.x, z: STORY_FIRE.z },
  // 圍著營火當椅子的圓木：左、右、後面各一段
  { kind: 'log', x: 0.9, z: -26.4, turn: 1.25 },
  { kind: 'log', x: 9.3, z: -26.2, turn: -1.2 },
  { kind: 'log', x: 5.4, z: -31.4, turn: 0.08 },
  // 右前方放茶壺的樹樁
  { kind: 'stump', x: 10.6, z: -22.4 },
  // 右邊靠營帳的木箱與木桶
  { kind: 'crates', x: 15.6, z: -31.5, turn: 0.4 },
  { kind: 'barrel', x: 13.4, z: -34 },
  { kind: 'barrel', x: -17.5, z: -33.5 },
  { kind: 'lantern', x: -2.6, z: -37 },
  { kind: 'lantern', x: 12.6, z: -38.5 },
  { kind: 'rack', x: -8, z: -44.5 },
  { kind: 'banner', x: -6.6, z: -48.5 },
  { kind: 'banner', x: 5.4, z: -48.5 },
  // 營帳：木柵裡面左右各一頂，木柵外面還有一頂與瞭望台
  { kind: 'tent', x: -24, z: -41, scale: 1.45, turn: 0.55 },
  { kind: 'tent', x: 21, z: -41, scale: 1.55, turn: -0.5 },
  { kind: 'tent', x: -31, z: -64, scale: 1.8, turn: -0.2 },
  { kind: 'watch', x: 24, z: -60 },
];

/** 劇情固定用傍晚的樣子（本來就是晚上的章節照舊是晚上） */
export function storyLook(theme: ThemeId): LobbyLook {
  return lobbyLook(theme, 'dusk');
}

/** 畫好的圖叫什麼名字：同一章、同樣大小的畫面共用一張 */
export function storyBackdropKey(theme: ThemeId, w: number, h: number, ratio: number): string {
  return `story3d|${lobbyLookKey(theme, 'dusk')}|${Math.round(w * ratio)}x${Math.round(h * ratio)}`;
}

/**
 * 劇情要不要用 3D 背景：低畫質不開；網址 story3d=0 關掉、story3d=1 強制打開。
 * 自動化測試的機器沒有顯示卡，預設不開。
 */
export function story3dWanted(search: string, webdriver: boolean, quality: string): boolean {
  const q = new URLSearchParams(search).get('story3d');
  if (q === '0') return false;
  if (q === '1') return true;
  return !webdriver && quality !== 'low';
}

/** 畫好的圖最多留幾張（回顧清單一張、正在看的一張，再留一張） */
export const STORY_BACKDROP_KEEP = 3;

/** 記下剛用過哪一張，超過上限回傳要丟掉的（和戰鬥背景同一套） */
export function touchStoryBackdrop(
  list: readonly string[],
  key: string,
): { list: string[]; drop: string[] } {
  return touchBackdrop(list, key, STORY_BACKDROP_KEEP);
}

/** 劇情回顧清單：3D 背景上面蓋多厚的一層米色，卡片才不會和背景搶 */
export const STORY_LIST_VEIL = 0.4;

/**
 * 回顧清單的背景用哪一章的營火：玩家看過的劇情裡最後面的那一段；一段都沒看過就用第一段的。
 * arts 是全部劇情照順序的場景，seen 是每一段看過了沒。
 */
export function storyListTheme(arts: readonly ThemeId[], seen: readonly boolean[]): ThemeId {
  let pick = arts[0] ?? 'city';
  arts.forEach((a, i) => {
    if (seen[i]) pick = a;
  });
  return pick;
}
