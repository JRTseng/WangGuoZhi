import type { GameState } from '../state/gameState';
import { digReady } from './dig';
import { frisbeeReady } from './frisbee';
import { matchReady } from './match';
import type { TimeOptions } from './stamina';

/**
 * 訓練場的每日小遊戲清單（T047、T050）：訓練場右上角「小遊戲」點開會列出這幾個，
 * 每個各自一天第一次玩有獎勵。之後要加新的小遊戲，往這裡加一筆就會出現在選單上。
 */
export type MinigameId = 'frisbee' | 'dig' | 'match';

export interface MinigameDef {
  id: MinigameId;
  name: string;
  /** 選單上的一句說明 */
  desc: string;
  /** 要開哪個畫面 */
  scene: string;
  /** 今天還有沒有獎勵可拿 */
  ready: (state: GameState, now: number, o?: TimeOptions) => boolean;
}

export const MINIGAMES: readonly MinigameDef[] = [
  {
    id: 'frisbee',
    name: '接飛盤',
    desc: '按著左右滑，帶狗狗跑去接飛盤',
    scene: 'FrisbeeScene',
    ready: frisbeeReady,
  },
  {
    id: 'dig',
    name: '聞聞挖寶',
    desc: '照狗狗聞到的味道，挖出埋起來的寶物',
    scene: 'DigScene',
    ready: digReady,
  },
  {
    id: 'match',
    name: '翻牌找夥伴',
    desc: '一次翻兩張牌，記住位置把一樣的夥伴配成一對',
    scene: 'MatchScene',
    ready: matchReady,
  },
];

/** 今天還有獎勵可拿的小遊戲有幾個（有就在訓練場的「小遊戲」亮紅點） */
export function minigamesReady(state: GameState, now: number, o?: TimeOptions): number {
  return MINIGAMES.filter((m) => m.ready(state, now, o)).length;
}
