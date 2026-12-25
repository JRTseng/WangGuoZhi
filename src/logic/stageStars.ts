import { REGIONS, type RegionData } from '../data/regions';
import type { GameState } from '../state/gameState';

/**
 * 關卡星星（T070）：主線每一關打贏後照「倒下幾位夥伴」給 1～3 顆星，只記最好的一次。
 * - 1 星：打贏
 * - 2 星：打贏，倒下的夥伴最多 1 位
 * - 3 星：打贏，沒有夥伴倒下
 * 每多拿到一顆以前沒拿過的星，送一筆骨頭幣。登天塔與老鼠幫不算星星。全部是純函式。
 */

export const STAR_MAX = 3;
/** 每一顆新的星送多少骨頭幣 */
export const STAR_BONES = 5;

type Stars = Pick<GameState, 'stageStars'>;
type Shown = Pick<GameState, 'stageStars' | 'cleared'>;

const MAIN_STAGE_IDS: ReadonlySet<string> = new Set(
  REGIONS.flatMap((r) => r.stages.map((s) => s.id)),
);

/** 這一關算不算星星（只有主線十章的關卡算） */
export function isStarStage(stageId: string): boolean {
  return MAIN_STAGE_IDS.has(stageId);
}

/** 一仗打完拿幾顆星：finalHp 是我方每一位打完的血量，0 以下算倒下 */
export function battleStars(win: boolean, finalHp: readonly number[]): number {
  if (!win) return 0;
  const fallen = finalHp.filter((hp) => hp <= 0).length;
  return fallen === 0 ? 3 : fallen === 1 ? 2 : 1;
}

/** 存檔裡記的星數（還沒拿過星星賀禮的關卡是 0，就算已經通關） */
export function savedStars(state: Stars, stageId: string): number {
  return state.stageStars[stageId] ?? 0;
}

/** 畫面上顯示的星數：星星上線前就通關的關卡至少算 1 星 */
export function stageStars(state: Shown, stageId: string): number {
  const saved = savedStars(state, stageId);
  return Math.max(saved, state.cleared.includes(stageId) ? 1 : 0);
}

export interface StarGain {
  /** 這一仗的星數 */
  stars: number;
  /** 這一關記到的最好星數（打完後） */
  best: number;
  /** 比以前多拿了幾顆 */
  fresh: number;
  /** 新的星送的骨頭幣 */
  bones: number;
}

/** 把這一仗的星數記進去；不是主線關卡或沒打贏就原樣回傳、gain 為 null */
export function recordStars<T extends Stars>(
  state: T,
  stageId: string,
  stars: number,
): { state: T; gain: StarGain | null } {
  if (!isStarStage(stageId) || stars <= 0) return { state, gain: null };
  const got = Math.min(STAR_MAX, Math.floor(stars));
  const before = savedStars(state, stageId);
  const best = Math.max(before, got);
  const fresh = best - before;
  const gain: StarGain = { stars: got, best, fresh, bones: fresh * STAR_BONES };
  if (fresh === 0) return { state, gain };
  return { state: { ...state, stageStars: { ...state.stageStars, [stageId]: best } }, gain };
}

/** ★★☆ */
export function starText(stars: number): string {
  const n = Math.max(0, Math.min(STAR_MAX, Math.floor(stars)));
  return '★'.repeat(n) + '☆'.repeat(STAR_MAX - n);
}

/** 一章拿了幾顆、一共幾顆 */
export function chapterStars(state: Shown, region: RegionData): { got: number; total: number } {
  return {
    got: region.stages.reduce((sum, s) => sum + stageStars(state, s.id), 0),
    total: region.stages.length * STAR_MAX,
  };
}

/** 十章合計 */
export function totalStars(state: Shown): { got: number; total: number } {
  return REGIONS.reduce(
    (acc, r) => {
      const c = chapterStars(state, r);
      return { got: acc.got + c.got, total: acc.total + c.total };
    },
    { got: 0, total: 0 },
  );
}

/**
 * 結算面板的一行字。拿到新的星寫送多少：「評價 ★★★・骨頭幣 +15」；
 * 沒有新的星寫差在哪：「評價 ★★☆（倒下 1 位）」
 */
export function starNote(gain: StarGain): string {
  if (gain.fresh > 0) return `評價 ${starText(gain.stars)}・骨頭幣 +${gain.bones}`;
  const how = gain.stars >= 3 ? '全員站著' : gain.stars === 2 ? '倒下 1 位' : '倒下 2 位以上';
  return `評價 ${starText(gain.stars)}（${how}）`;
}

/** 關卡詳情的一行說明 */
export function starHint(stars: number): string {
  if (stars >= STAR_MAX) return '三星達成！可以掃蕩';
  return `沒有夥伴倒下拿三星（每顆新的星送骨頭幣 ${STAR_BONES}，三星可以掃蕩）`;
}

/** 讀檔時整理：只留主線關卡，星數夾在 1～3（0 星不記） */
export function sanitizeStageStars(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  for (const [id, n] of Object.entries(raw)) {
    if (isStarStage(id) && typeof n === 'number' && Number.isFinite(n) && n >= 1) {
      out[id] = Math.min(STAR_MAX, Math.floor(n));
    }
  }
  return out;
}
