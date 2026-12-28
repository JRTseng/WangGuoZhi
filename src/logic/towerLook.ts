import type { ThemeId } from '../data/regions';
import type { Rect } from './layout';
import { lobbyLook, lobbyLookKey, type LobbyLook } from './lobbyLook';
import { touchBackdrop } from './battleLook';

/**
 * 登天塔畫面 3D 背景（T081）的規則。場景是「雲海上的山頂立著一座十層寶塔」，
 * 天空、屋瓦、樹的花葉、白天或晚上照下一層那一章的配色（主頁那十二張背景的設定）；
 * 蓋場景在 src/scenes/components/tower3d.ts。背景不會動，蓋好只畫一張圖留著。
 */

/** 畫面上的塔有幾格（一格代表十層） */
export const TOWER_TIERS = 10;
/** 一格代表幾層 */
export const TIER_FLOORS = 10;

/** 塔畫在畫面的哪一塊（左邊一條）；bar 是上面標題列的高度 */
export function towerRect(w: number, h: number, bar: number): Rect {
  return { x: 20, y: bar + 12, width: Math.min(240, w * 0.3), height: h - bar - 24 };
}

/** 登天塔用白天的樣子（本來就是晚上的章節照舊是晚上） */
export function towerLook(theme: ThemeId): LobbyLook {
  return lobbyLook(theme, 'day');
}

/** 畫好的圖叫什麼名字：同一章、同樣大小的畫面、塔在同一個位置共用一張 */
export function towerBackdropKey(
  theme: ThemeId,
  w: number,
  h: number,
  ratio: number,
  focus: { x: number; y: number },
): string {
  const size = `${Math.round(w * ratio)}x${Math.round(h * ratio)}`;
  return `tower3d|${lobbyLookKey(theme, 'day')}|${size}|${Math.round(focus.x)},${Math.round(focus.y)}`;
}

/**
 * 登天塔要不要用 3D 背景：低畫質不開；網址 tower3d=0 關掉、tower3d=1 強制打開。
 * 自動化測試的機器沒有顯示卡，預設不開。
 */
export function tower3dWanted(search: string, webdriver: boolean, quality: string): boolean {
  const q = new URLSearchParams(search).get('tower3d');
  if (q === '0') return false;
  if (q === '1') return true;
  return !webdriver && quality !== 'low';
}

/** 畫好的圖最多留幾張 */
export const TOWER_BACKDROP_KEEP = 2;

/** 記下剛用過哪一張，超過上限回傳要丟掉的（和戰鬥背景同一套） */
export function touchTowerBackdrop(
  list: readonly string[],
  key: string,
): { list: string[]; drop: string[] } {
  return touchBackdrop(list, key, TOWER_BACKDROP_KEEP);
}

export interface TierMark {
  /** 第幾格，0 是最下面 */
  tier: number;
  /** done：整格爬完；here：正在這一格；todo：還沒到 */
  state: 'done' | 'here' | 'todo';
  /** 寫在這一格上的字 */
  label: string;
  /** 這一格爬了多少（0～1） */
  progress: number;
}

/** 這週爬到第 floor 層時，十格各自的樣子（由下往上） */
export function tierMarks(floor: number): TierMark[] {
  const at = Math.max(0, Math.min(TOWER_TIERS * TIER_FLOORS, Math.floor(floor)));
  return Array.from({ length: TOWER_TIERS }, (_, i) => {
    const top = (i + 1) * TIER_FLOORS;
    const done = at >= top;
    const here = !done && at >= i * TIER_FLOORS;
    return {
      tier: i,
      state: done ? 'done' : here ? 'here' : 'todo',
      label: done ? `${top} ✓` : here ? `${at}／${top}` : `${top}`,
      progress: done ? 1 : here ? (at - i * TIER_FLOORS) / TIER_FLOORS : 0,
    };
  });
}
