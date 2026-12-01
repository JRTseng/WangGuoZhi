import { findDog } from '../data/dogs';
import { REGIONS } from '../data/regions';
import type { GameState, MatchState } from '../state/gameState';
import { createRng } from './battle';
import { boardingStage } from './boarding';
import { addExp, progressOf, stageExp, sumUps, type DogExpGain } from './leveling';
import { addSnacks, snackDrop, type SnackId } from './snacks';
import { dayKey, type TimeOptions } from './stamina';

/**
 * 訓練場每日小遊戲「翻牌找夥伴」（T050）：桌上蓋著幾張牌，每個夥伴各有兩張，
 * 一次翻兩張，一樣就配成一對留著，不一樣就蓋回去；記住位置把全部配出來。
 * 一步一步來、不用趕時間。每天第一次玩有獎勵（05:00 換日），之後可以再玩但沒有獎勵。
 * 全部是純函式；時間、亂數由呼叫端傳入。
 */

/** 牌排成幾欄幾列 */
export const MATCH_COLS = 6;
export const MATCH_ROWS = 2;
export const MATCH_CELLS = MATCH_COLS * MATCH_ROWS;
/** 一共幾對、一場能翻幾次（翻兩張算一次） */
export const MATCH_PAIRS = MATCH_CELLS / 2;
export const MATCH_TRIES = 12;

/** 獎勵：參加就有「最高已通關關卡經驗」的 BASE 倍，每配成一對再加 PER_PAIR 倍（和另外兩個小遊戲同一個範圍） */
export const MATCH_EXP_BASE = 0.5;
export const MATCH_EXP_PER_PAIR = 0.2;

/**
 * 一場的狀況：
 * - faces：每一格是第幾號夥伴（0～對數-1，每個號碼剛好兩格）
 * - matched：配成的號碼（照配成的順序）
 * - first：這一次已經翻開的第一張（還沒翻第二張），沒有是 null
 * - tries：翻了幾次（翻完第二張才算一次）
 * - miss：上一次沒配成的那兩格（畫面讓它們多亮一下再蓋回去），沒有是 null
 */
export interface MatchRun {
  faces: number[];
  matched: number[];
  first: number | null;
  tries: number;
  miss: [number, number] | null;
}

/** 這一場每一格是第幾號夥伴；同一個種子結果一樣 */
export function matchDeal(seed: number, pairs: number = MATCH_PAIRS): number[] {
  const rng = createRng(seed);
  const n = Math.max(0, Math.floor(pairs));
  const cells = Array.from({ length: n * 2 }, (_, i) => Math.floor(i / 2));
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  return cells;
}

export function newMatchRun(seed: number): MatchRun {
  return { faces: matchDeal(seed), matched: [], first: null, tries: 0, miss: null };
}

/**
 * 牌面要畫哪幾個夥伴：先從自己有的裡面挑，不夠再從還沒有的補；同一個種子結果一樣。
 * 回傳的第 i 個就是第 i 號。
 */
export function matchFaces(
  owned: readonly string[],
  others: readonly string[],
  seed: number,
  count: number = MATCH_PAIRS,
): string[] {
  const rng = createRng(seed);
  const shuffle = (ids: readonly string[]): string[] => {
    const a = [...new Set(ids)];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const mine = shuffle(owned);
  const rest = shuffle(others.filter((id) => !owned.includes(id)));
  return [...mine, ...rest].slice(0, Math.max(0, Math.floor(count)));
}

const pairsOf = (run: MatchRun): number => Math.floor(run.faces.length / 2);

/** 配成幾對了 */
export function matchFound(run: MatchRun): number {
  return run.matched.length;
}

/** 還能翻幾次 */
export function matchTriesLeft(run: MatchRun, tries: number = MATCH_TRIES): number {
  return Math.max(0, tries - run.tries);
}

/** 這一場結束了沒：全部配成，或次數用完 */
export function matchOver(run: MatchRun, tries: number = MATCH_TRIES): boolean {
  return matchFound(run) >= pairsOf(run) || matchTriesLeft(run, tries) <= 0;
}

/** 每一格現在是不是翻開的：配成的、這一次翻的第一張、上一次沒配成的那兩張 */
export function matchUp(run: MatchRun): boolean[] {
  return run.faces.map(
    (f, i) => run.matched.includes(f) || run.first === i || (run.miss?.includes(i) ?? false),
  );
}

export interface MatchOutcome {
  cell: number;
  /** first：翻開第一張；pair：第二張一樣，配成一對；miss：第二張不一樣 */
  kind: 'first' | 'pair' | 'miss';
  /** 這一次翻的另一張（kind 是 first 時沒有） */
  other: number | null;
}

/**
 * 翻一格。已經配成的、這一次剛翻開的那一張、不在場上的、已經結束的都不算
 * （outcome 是 null、不扣次數）。上一次沒配成的牌算是蓋回去了，可以再翻。
 */
export function flipAt(
  run: MatchRun,
  cell: number,
  tries: number = MATCH_TRIES,
): { run: MatchRun; outcome: MatchOutcome | null } {
  const valid = Number.isInteger(cell) && cell >= 0 && cell < run.faces.length;
  if (
    !valid ||
    matchOver(run, tries) ||
    run.first === cell ||
    run.matched.includes(run.faces[cell])
  ) {
    return { run, outcome: null };
  }
  if (run.first === null) {
    return {
      run: { ...run, first: cell, miss: null },
      outcome: { cell, kind: 'first', other: null },
    };
  }
  const other = run.first;
  if (run.faces[other] === run.faces[cell]) {
    return {
      run: {
        ...run,
        matched: [...run.matched, run.faces[cell]],
        first: null,
        tries: run.tries + 1,
        miss: null,
      },
      outcome: { cell, kind: 'pair', other },
    };
  }
  return {
    run: { ...run, first: null, tries: run.tries + 1, miss: [other, cell] },
    outcome: { cell, kind: 'miss', other },
  };
}

type MatchFields = Pick<GameState, 'match'>;

/** 今天還能不能拿獎勵（每天第一次玩才有） */
export function matchReady(state: MatchFields, now: number, o?: TimeOptions): boolean {
  return state.match.day !== dayKey(now, o);
}

/** 配成 found 對可以拿多少經驗；全部配成再送一個零食 */
export function matchReward(
  state: Pick<GameState, 'cleared'>,
  found: number,
  total: number = MATCH_PAIRS,
): { exp: number; snack: { id: SnackId; amount: number } | null } {
  const stage = boardingStage(state);
  const n = Math.min(total, Math.max(0, Math.floor(found)));
  const exp = Math.max(1, Math.round(stageExp(stage) * (MATCH_EXP_BASE + MATCH_EXP_PER_PAIR * n)));
  const chapter = REGIONS.findIndex((r) => r.stages.some((s) => s.id === stage.id)) + 1;
  return { exp, snack: n >= total ? snackDrop(Math.max(1, chapter), false) : null };
}

export interface MatchResult {
  found: number;
  total: number;
  /** 翻了幾次 */
  tries: number;
  /** 這一場有沒有獎勵（今天第一次才有） */
  rewarded: boolean;
  /** 是不是刷新了最佳紀錄 */
  newBest: boolean;
  gain: DogExpGain | null;
  snack: { id: SnackId; amount: number } | null;
}

/**
 * 玩完結算：今天第一次玩就把經驗給上場的狗、全部配成再送零食，並記下今天玩過了；
 * 不是第一次只更新最佳紀錄。
 */
export function finishMatch<
  S extends Pick<GameState, 'match' | 'owned' | 'dogs' | 'cleared' | 'snacks'>,
>(
  state: S,
  dogId: string,
  run: MatchRun,
  now: number,
  rng: () => number,
  o?: TimeOptions,
): { state: S; result: MatchResult } {
  const total = pairsOf(run);
  const n = matchFound(run);
  const tries = run.tries;
  const newBest = n > state.match.best;
  const best = Math.max(state.match.best, n);
  const dog = findDog(dogId);
  if (!matchReady(state, now, o) || !dog || !state.owned.includes(dogId)) {
    return {
      state: newBest ? { ...state, match: { ...state.match, best } } : state,
      result: { found: n, total, tries, rewarded: false, newBest, gain: null, snack: null },
    };
  }
  const reward = matchReward(state, n, total);
  const before = progressOf(state, dog);
  const r = addExp(before, dog.role, reward.exp, rng, dog.rarity);
  let next: S = {
    ...state,
    dogs: { ...state.dogs, [dogId]: r.progress },
    match: { day: dayKey(now, o), best },
  };
  if (reward.snack) next = addSnacks(next, reward.snack.id, reward.snack.amount);
  return {
    state: next,
    result: {
      found: n,
      total,
      tries,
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
export function matchComment(found: number, total: number = MATCH_PAIRS): string {
  if (found >= total) return '全部配成，記性真好！';
  if (found >= total - 2) return '差一點點，尾巴搖個不停';
  if (found > 0) return '配成幾對了，明天再來';
  return '一對都沒配成，但翻得很開心';
}

/** 讀檔時檢查：日期要是字串、最佳紀錄 0～對數 */
export function sanitizeMatch(raw: unknown): MatchState {
  if (typeof raw !== 'object' || raw === null) return { day: '', best: 0 };
  const v = raw as Record<string, unknown>;
  const day = typeof v.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.day) ? v.day : '';
  const best =
    typeof v.best === 'number' && Number.isFinite(v.best)
      ? Math.min(MATCH_PAIRS, Math.max(0, Math.floor(v.best)))
      : 0;
  return { day, best };
}
