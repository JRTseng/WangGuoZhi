import { findDog } from '../data/dogs';
import { REGIONS } from '../data/regions';
import type { DigState, GameState } from '../state/gameState';
import { createRng } from './battle';
import { boardingStage } from './boarding';
import { addExp, progressOf, stageExp, sumUps, type DogExpGain } from './leveling';
import { addSnacks, snackDrop, type SnackId } from './snacks';
import { dayKey, type TimeOptions } from './stamina';

/**
 * 訓練場每日小遊戲「聞聞挖寶」（T047）：地上一片土堆，裡面埋了幾個寶物，
 * 點土堆讓狗狗去挖；沒挖到的話牠會聞出寶物離這裡多遠，照著線索找下一個。
 * 一步一步來、不用趕時間。每天第一次玩有獎勵（05:00 換日），之後可以再玩但沒有獎勵。
 * 全部是純函式；時間、亂數由呼叫端傳入。
 */

/** 土堆排成幾欄幾列 */
export const DIG_COLS = 6;
export const DIG_ROWS = 3;
export const DIG_CELLS = DIG_COLS * DIG_ROWS;
/** 埋了幾個寶物、一場能挖幾次 */
export const DIG_TREASURES = 3;
export const DIG_DIGS = 7;

/** 獎勵：參加就有「最高已通關關卡經驗」的 BASE 倍，每找到一個再加 PER_FIND 倍（和接飛盤同一個範圍） */
export const DIG_EXP_BASE = 0.5;
export const DIG_EXP_PER_FIND = 0.4;

/**
 * 聞到的味道：0 是挖到了；1 很近（寶物就在隔壁，斜的也算）；
 * 2 有點近（隔一格）；3 很遠（隔兩格以上）
 */
export type DigScent = 0 | 1 | 2 | 3;

export const DIG_SCENT_TEXT: Record<DigScent, string> = {
  0: '挖到了！',
  1: '很近',
  2: '有點近',
  3: '很遠',
};

/** 一場的狀況：寶物埋在哪幾格、照順序挖過哪幾格 */
export interface DigRun {
  treasures: number[];
  dug: number[];
}

/** 這一場寶物埋在哪幾格（由小到大）；同一個種子結果一樣 */
export function digPlan(seed: number, count: number = DIG_TREASURES): number[] {
  const rng = createRng(seed);
  const n = Math.min(DIG_CELLS, Math.max(0, Math.floor(count)));
  const cells = Array.from({ length: DIG_CELLS }, (_, i) => i);
  // 洗牌後拿前幾格
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  return cells.slice(0, n).sort((a, b) => a - b);
}

export function newDigRun(seed: number): DigRun {
  return { treasures: digPlan(seed), dug: [] };
}

const validCell = (cell: number): boolean =>
  Number.isInteger(cell) && cell >= 0 && cell < DIG_CELLS;

/** 兩格隔幾格（橫、直、斜都算一步） */
export function digDistance(a: number, b: number): number {
  const dx = Math.abs((a % DIG_COLS) - (b % DIG_COLS));
  const dy = Math.abs(Math.floor(a / DIG_COLS) - Math.floor(b / DIG_COLS));
  return Math.max(dx, dy);
}

/**
 * 在這一格聞到什麼：只聞「還沒被挖出來」的寶物，挖出來一個以後線索會跟著變。
 * 寶物都挖完了就一律很遠。
 */
export function digScent(run: DigRun, cell: number): DigScent {
  if (run.treasures.includes(cell)) return 0;
  const left = run.treasures.filter((t) => !run.dug.includes(t));
  if (left.length === 0) return 3;
  const d = Math.min(...left.map((t) => digDistance(t, cell)));
  return d <= 1 ? 1 : d === 2 ? 2 : 3;
}

/** 找到幾個了 */
export function digFound(run: DigRun): number {
  return run.treasures.filter((t) => run.dug.includes(t)).length;
}

/** 還能挖幾次 */
export function digsLeft(run: DigRun, digs: number = DIG_DIGS): number {
  return Math.max(0, digs - run.dug.length);
}

/** 這一場結束了沒：寶物全找到，或次數用完 */
export function digOver(run: DigRun, digs: number = DIG_DIGS): boolean {
  return digFound(run) >= run.treasures.length || digsLeft(run, digs) <= 0;
}

export interface DigOutcome {
  cell: number;
  /** 這一下挖到寶物沒 */
  found: boolean;
  /** 沒挖到時聞到的味道（挖到是 0） */
  scent: DigScent;
}

/**
 * 挖一格。挖過的、不在場上的、已經結束的都不算（outcome 是 null、不扣次數）。
 * 沒挖到時的味道是「挖完這一下之後」聞到的。
 */
export function digAt(
  run: DigRun,
  cell: number,
  digs: number = DIG_DIGS,
): { run: DigRun; outcome: DigOutcome | null } {
  if (!validCell(cell) || run.dug.includes(cell) || digOver(run, digs)) {
    return { run, outcome: null };
  }
  const next: DigRun = { treasures: run.treasures, dug: [...run.dug, cell] };
  const found = run.treasures.includes(cell);
  return { run: next, outcome: { cell, found, scent: found ? 0 : digScent(next, cell) } };
}

/**
 * 每一格現在看起來的樣子：沒挖過是 null；挖過的是寶物（0）或味道。
 * 味道照「挖的當下」記著，不會因為後來挖到寶物而改寫，免得玩家以為線索錯了。
 */
export function digMarks(run: DigRun): (DigScent | null)[] {
  const marks: (DigScent | null)[] = Array.from({ length: DIG_CELLS }, () => null);
  let step: DigRun = { treasures: run.treasures, dug: [] };
  for (const cell of run.dug) {
    const r = digAt(step, cell, Infinity);
    if (!r.outcome) continue;
    marks[cell] = r.outcome.scent;
    step = r.run;
  }
  return marks;
}

type DigFields = Pick<GameState, 'dig'>;

/** 今天還能不能拿獎勵（每天第一次玩才有） */
export function digReady(state: DigFields, now: number, o?: TimeOptions): boolean {
  return state.dig.day !== dayKey(now, o);
}

/** 找到 found 個可以拿多少經驗；全部找到再送一個零食 */
export function digReward(
  state: Pick<GameState, 'cleared'>,
  found: number,
  total: number = DIG_TREASURES,
): { exp: number; snack: { id: SnackId; amount: number } | null } {
  const stage = boardingStage(state);
  const n = Math.min(total, Math.max(0, Math.floor(found)));
  const exp = Math.max(1, Math.round(stageExp(stage) * (DIG_EXP_BASE + DIG_EXP_PER_FIND * n)));
  const chapter = REGIONS.findIndex((r) => r.stages.some((s) => s.id === stage.id)) + 1;
  return { exp, snack: n >= total ? snackDrop(Math.max(1, chapter), false) : null };
}

export interface DigResult {
  found: number;
  total: number;
  /** 用了幾次 */
  digs: number;
  /** 這一場有沒有獎勵（今天第一次才有） */
  rewarded: boolean;
  /** 是不是刷新了最佳紀錄 */
  newBest: boolean;
  gain: DogExpGain | null;
  snack: { id: SnackId; amount: number } | null;
}

/**
 * 玩完結算：今天第一次玩就把經驗給上場的狗、全部找到再送零食，並記下今天玩過了；
 * 不是第一次只更新最佳紀錄。
 */
export function finishDig<
  S extends Pick<GameState, 'dig' | 'owned' | 'dogs' | 'cleared' | 'snacks'>,
>(
  state: S,
  dogId: string,
  run: DigRun,
  now: number,
  rng: () => number,
  o?: TimeOptions,
): { state: S; result: DigResult } {
  const total = run.treasures.length;
  const n = digFound(run);
  const digs = run.dug.length;
  const newBest = n > state.dig.best;
  const best = Math.max(state.dig.best, n);
  const dog = findDog(dogId);
  if (!digReady(state, now, o) || !dog || !state.owned.includes(dogId)) {
    return {
      state: newBest ? { ...state, dig: { ...state.dig, best } } : state,
      result: { found: n, total, digs, rewarded: false, newBest, gain: null, snack: null },
    };
  }
  const reward = digReward(state, n, total);
  const before = progressOf(state, dog);
  const r = addExp(before, dog.role, reward.exp, rng, dog.rarity);
  let next: S = {
    ...state,
    dogs: { ...state.dogs, [dogId]: r.progress },
    dig: { day: dayKey(now, o), best },
  };
  if (reward.snack) next = addSnacks(next, reward.snack.id, reward.snack.amount);
  return {
    state: next,
    result: {
      found: n,
      total,
      digs,
      rewarded: true,
      newBest,
      gain: {
        dogId,
        exp: r.gained,
        fromLevel: before.level,
        toLevel: r.progress.level,
        ...sumUps(r.ups),
      },
      snack: reward.snack,
    },
  };
}

/** 結算的評語 */
export function digComment(found: number, total: number = DIG_TREASURES): string {
  if (found >= total) return '全部找到，鼻子真靈！';
  if (found >= 2) return '找到不少，尾巴搖個不停';
  if (found > 0) return '找到一個，明天再來';
  return '一個都沒找到，但挖得很開心';
}

/** 讀檔時檢查：日期要是字串、最佳紀錄 0～寶物的個數 */
export function sanitizeDig(raw: unknown): DigState {
  if (typeof raw !== 'object' || raw === null) return { day: '', best: 0 };
  const v = raw as Record<string, unknown>;
  const day = typeof v.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.day) ? v.day : '';
  const best =
    typeof v.best === 'number' && Number.isFinite(v.best)
      ? Math.min(DIG_TREASURES, Math.max(0, Math.floor(v.best)))
      : 0;
  return { day, best };
}
