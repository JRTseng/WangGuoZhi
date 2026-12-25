import type { GameState } from '../state/gameState';
import { findDog } from '../data/dogs';
import { findGear } from '../data/equipment';
import { autoTeamFor } from './auto';
import { TEAM_MIN, runExpedition, type RunError, type RunOptions } from './expedition';
import { formatAmount } from './format';
import { snackLabel } from './snacks';
import { STAR_MAX, isStarStage, savedStars } from './stageStars';

/**
 * 三星掃蕩（T074）：拿過三星的主線關卡，可以在關卡面板按「掃蕩」一口氣打好幾場，
 * 不進戰鬥畫面、不用再選隊伍，打完看一張合計。
 * 每一場都是真的打（和「略過戰鬥」同一套算法），體力、每日次數、掉落、經驗、任務都照算。
 * 全部是純函式。
 */

/** 按一次掃蕩最多打幾場 */
export const SWEEP_RUNS = 5;

/** 這一關能不能掃蕩：主線關卡，而且真的拿過三星（星星上線前通關、畫面顯示 1 星的不算） */
export function canSweep(state: Pick<GameState, 'stageStars'>, stageId: string): boolean {
  return isStarStage(stageId) && savedStars(state, stageId) >= STAR_MAX;
}

/** 掃蕩一輪的合計 */
export interface SweepSummary {
  stageId: string;
  runs: number;
  wins: number;
  /** 這一輪一共入袋多少（關卡獎勵加上城主升級、好感度升級送的） */
  reward: { food: number; bones: number };
  /** 每隻夥伴合計拿到的經驗與升了幾級，照隊伍順序 */
  dogs: { dogId: string; exp: number; levels: number }[];
  /** 撿到的零食：id → 幾包 */
  snacks: Record<string, number>;
  /** 撿到的裝備：id → 幾件 */
  gear: Record<string, number>;
  /** 城主升了幾級、升到幾級 */
  lord: { levels: number; toLevel: number };
  /** 好感度升級幾次 */
  bondUps: number;
  /** 沒打滿就停下來的原因；打滿了是 null */
  stopped: RunError | null;
}

export type SweepResult =
  | { ok: true; state: GameState; summary: SweepSummary }
  | { ok: false; error: RunError | 'not-three-stars' | 'no-team' };

/**
 * 掃蕩：用組隊編排的隊伍（這一關能上幾隻就挑戰力最高的幾隻）連打最多 count 場。
 * 體力或今日次數不夠就打到不能打為止；一場都打不了回傳原因。
 */
export function sweepStage(
  state: GameState,
  stageId: string,
  now: number,
  opts: RunOptions = {},
  count: number = SWEEP_RUNS,
): SweepResult {
  if (!canSweep(state, stageId)) return { ok: false, error: 'not-three-stars' };
  const team = autoTeamFor(state, stageId);
  if (team.length < TEAM_MIN) return { ok: false, error: 'no-team' };
  const sum: SweepSummary = {
    stageId,
    runs: 0,
    wins: 0,
    reward: { food: 0, bones: 0 },
    dogs: team.map((dogId) => ({ dogId, exp: 0, levels: 0 })),
    snacks: {},
    gear: {},
    lord: { levels: 0, toLevel: state.lord.level },
    bondUps: 0,
    stopped: null,
  };
  let s = state;
  for (let i = 0; i < count; i++) {
    // 每一場用不同的種子：指定了 seed（測試用）就往後加，沒指定照時間與出征編號算
    const r = runExpedition(s, stageId, team, now, {
      ...opts,
      seed: opts.seed === undefined ? undefined : opts.seed + i,
      auto: true,
    });
    if (!r.ok) {
      if (sum.runs === 0) return { ok: false, error: r.error };
      sum.stopped = r.error;
      break;
    }
    s = r.state;
    const rec = r.record;
    sum.runs += 1;
    if (rec.win) sum.wins += 1;
    for (const g of rec.gains) {
      const d = sum.dogs.find((x) => x.dogId === g.dogId);
      if (!d) continue;
      d.exp += g.exp;
      d.levels += g.toLevel - g.fromLevel;
    }
    if (rec.dropSnack) {
      sum.snacks[rec.dropSnack.id] = (sum.snacks[rec.dropSnack.id] ?? 0) + rec.dropSnack.amount;
    }
    if (rec.dropGearId) sum.gear[rec.dropGearId] = (sum.gear[rec.dropGearId] ?? 0) + 1;
    if (rec.lord) {
      sum.lord.levels += rec.lord.toLevel - rec.lord.fromLevel;
      sum.lord.toLevel = rec.lord.toLevel;
    }
    sum.bondUps += rec.bondUps?.length ?? 0;
  }
  sum.reward = {
    food: s.resources.food - state.resources.food,
    bones: s.resources.bones - state.resources.bones,
  };
  return { ok: true, state: s, summary: sum };
}

/** 掃蕩按鈕上的字 */
export function sweepLabel(count: number = SWEEP_RUNS): string {
  return `掃蕩 ×${count}`;
}

/** 不能掃蕩時跳的那句話 */
export function sweepErrorText(error: RunError | 'not-three-stars' | 'no-team'): string {
  switch (error) {
    case 'not-three-stars':
      return '拿到三星的關卡才能掃蕩';
    case 'no-team':
    case 'wrong-team-size':
    case 'dog-busy':
    case 'dog-not-owned':
    case 'dog-not-found':
    case 'duplicate-dog':
      return '隊伍裡沒有能出征的夥伴，先到「隊伍」排一下';
    case 'no-stamina':
      return '體力不夠，沒辦法掃蕩';
    case 'no-runs':
      return '這一關今天的次數用完了';
    default:
      return '這一關現在不能掃蕩';
  }
}

const STOP_TEXT: Partial<Record<RunError, string>> = {
  'no-stamina': '體力用完了',
  'no-runs': '今天的次數用完了',
};

export interface SweepLine {
  text: string;
  /** 重點行（標題下的勝敗、資源、升級）畫粗一點 */
  strong: boolean;
}

/** 合計面板一行一行的字 */
export function sweepLines(sum: SweepSummary): SweepLine[] {
  const lines: SweepLine[] = [];
  const stop = sum.stopped ? `（${STOP_TEXT[sum.stopped] ?? '打到這裡停下來'}）` : '';
  lines.push({
    text: `共 ${sum.runs} 場・勝 ${sum.wins}・敗 ${sum.runs - sum.wins}${stop}`,
    strong: true,
  });
  lines.push({
    text: `糧草 +${formatAmount(sum.reward.food)}・骨頭幣 +${formatAmount(sum.reward.bones)}`,
    strong: true,
  });
  const drops = [
    ...Object.entries(sum.snacks).map(([id, n]) => snackLabel(id, n)),
    ...Object.entries(sum.gear).map(([id, n]) => `${findGear(id)?.name ?? id} ×${n}`),
  ];
  if (drops.length > 0) lines.push({ text: `撿到 ${drops.join('、')}`, strong: false });
  const exp = sum.dogs[0]?.exp ?? 0;
  const sameExp = sum.dogs.every((d) => d.exp === exp);
  const ups = sum.dogs.filter((d) => d.levels > 0);
  if (sameExp) {
    lines.push({ text: `出征的夥伴每位經驗 +${formatAmount(exp)}`, strong: false });
  } else {
    lines.push({
      text: sum.dogs
        .map((d) => `${findDog(d.dogId)?.name ?? d.dogId} +${formatAmount(d.exp)}`)
        .join('、'),
      strong: false,
    });
  }
  if (ups.length > 0) {
    lines.push({
      text: `升級！${ups.map((d) => `${findDog(d.dogId)?.name ?? d.dogId} +${d.levels}`).join('、')}`,
      strong: true,
    });
  }
  if (sum.lord.levels > 0) {
    lines.push({ text: `城主升到 Lv.${sum.lord.toLevel}`, strong: true });
  }
  if (sum.bondUps > 0) lines.push({ text: `好感度升級 ×${sum.bondUps}`, strong: false });
  return lines;
}
