import type { ThemeId } from '../data/regions';
import { lobbyLook, lobbyLookKey, type LobbyLook } from './lobbyLook';

/**
 * 戰鬥畫面 3D 背景（T080）的規則。場景是「野外的戰場」（木柵營門、營帳、瞭望台），
 * 每一章的配色與遠景直接用主頁那十二張背景的設定；蓋場景在 src/scenes/components/battle3d.ts。
 * 戰鬥中背景不會動，所以蓋好只畫一張圖留著，同一章再打就直接拿來用。
 */

/** 戰鬥固定用白天的樣子（本來就是晚上的章節照舊是晚上） */
export function battleLook(theme: ThemeId): LobbyLook {
  return lobbyLook(theme, 'day');
}

/** 畫好的圖叫什麼名字：同一章、同樣大小的畫面共用一張 */
export function battleBackdropKey(theme: ThemeId, w: number, h: number, ratio: number): string {
  return `battle3d|${lobbyLookKey(theme, 'day')}|${Math.round(w * ratio)}x${Math.round(h * ratio)}`;
}

/**
 * 戰鬥要不要用 3D 背景：低畫質不開；網址 battle3d=0 關掉、battle3d=1 強制打開。
 * 自動化測試的機器沒有顯示卡，預設不開，免得每個測試都變慢。
 */
export function battle3dWanted(search: string, webdriver: boolean, quality: string): boolean {
  const q = new URLSearchParams(search).get('battle3d');
  if (q === '0') return false;
  if (q === '1') return true;
  return !webdriver && quality !== 'low';
}

/** 畫好的圖最多留幾張（一張手機大小的圖約十幾 MB 記憶體） */
export const BATTLE_BACKDROP_KEEP = 3;

/**
 * 記下剛用過哪一張：最近用的排最後；超過上限時回傳要丟掉的那些（最久沒用的）。
 * list 是目前留著的名字（舊到新），不會被改動。
 */
export function touchBackdrop(
  list: readonly string[],
  key: string,
  keep: number = BATTLE_BACKDROP_KEEP,
): { list: string[]; drop: string[] } {
  const next = [...list.filter((k) => k !== key), key];
  const over = Math.max(0, next.length - Math.max(1, keep));
  return { list: next.slice(over), drop: next.slice(0, over) };
}
