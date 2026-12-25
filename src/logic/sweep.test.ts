import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState, type GameState } from '../state/gameState';
import { runExpedition } from './expedition';
import { STAMINA_COST, STAMINA_MAX, limits, runsLeft } from './stamina';
import {
  SWEEP_RUNS,
  canSweep,
  sweepErrorText,
  sweepLabel,
  sweepLines,
  sweepStage,
  type SweepSummary,
} from './sweep';

const T0 = 1_800_000_000_000;
const TZ = { tzOffsetMin: -480 };
/** 體力與每日次數照規則算 */
const ON = { ...TZ, enforce: true };
const STAGE = 'luoyepo-1';

function fresh(extra: Partial<GameState> = {}): GameState {
  return { ...createInitialState(T0), ...extra };
}
const threeStar = (extra: Partial<GameState> = {}) =>
  fresh({ cleared: [STAGE], stageStars: { [STAGE]: 3 }, ...extra });

describe('三星掃蕩（T074）', () => {
  afterEach(() => {
    limits.stamina = true;
    limits.dailyRuns = true;
  });

  it('拿過三星的主線關卡才能掃蕩；舊通關顯示的一星、登天塔都不算', () => {
    expect(canSweep(threeStar(), STAGE)).toBe(true);
    expect(canSweep(fresh({ cleared: [STAGE] }), STAGE)).toBe(false);
    expect(canSweep(fresh({ cleared: [STAGE], stageStars: { [STAGE]: 2 } }), STAGE)).toBe(false);
    expect(canSweep(fresh({ stageStars: { 'tower-1': 3 } }), 'tower-1')).toBe(false);
    const r = sweepStage(fresh({ cleared: [STAGE] }), STAGE, T0, TZ);
    expect(r).toEqual({ ok: false, error: 'not-three-stars' });
  });

  it('一次連打五場，資源、經驗、紀錄和一場一場打加起來一樣', () => {
    // 體力與每日次數先放開（現在線上的設定）
    limits.stamina = false;
    limits.dailyRuns = false;
    const s = threeStar();
    const r = sweepStage(s, STAGE, T0, { ...TZ, seed: 7 });
    if (!r.ok) throw new Error(r.error);
    const sum = r.summary;
    expect(sum.runs).toBe(SWEEP_RUNS);
    expect(sum.stopped).toBeNull();
    expect(sum.wins).toBeGreaterThan(0);
    expect(r.state.nextExpeditionNo).toBe(s.nextExpeditionNo + SWEEP_RUNS);
    expect(r.state.history).toHaveLength(SWEEP_RUNS);
    expect(r.state.history.every((h) => h.auto && h.stageId === STAGE)).toBe(true);
    // 資源：合計寫的就是這一輪實際入袋的，至少有關卡獎勵那麼多
    expect(r.state.resources.food).toBe(s.resources.food + sum.reward.food);
    expect(r.state.resources.bones).toBe(s.resources.bones + sum.reward.bones);
    expect(sum.reward.food).toBeGreaterThanOrEqual(
      r.state.history.reduce((n, h) => n + h.reward.food, 0),
    );
    // 和手動一場一場打（同樣的種子）結果一樣
    let m = s;
    for (let i = 0; i < SWEEP_RUNS; i++) {
      const one = runExpedition(
        m,
        STAGE,
        sum.dogs.map((d) => d.dogId),
        T0,
        {
          ...TZ,
          seed: 7 + i,
          auto: true,
        },
      );
      if (!one.ok) throw new Error(one.error);
      m = one.state;
    }
    expect(r.state).toEqual(m);
    // 每隻夥伴的經驗合計
    for (const d of sum.dogs) {
      const total = r.state.history.reduce(
        (n, h) => n + (h.gains.find((g) => g.dogId === d.dogId)?.exp ?? 0),
        0,
      );
      expect(d.exp).toBe(total);
    }
    // 零食每場打贏都掉
    const snacks = Object.values(sum.snacks).reduce((a, b) => a + b, 0);
    expect(snacks).toBeGreaterThanOrEqual(sum.wins);
  });

  it('體力不夠打滿就打到不能打為止，一場都打不了回傳原因', () => {
    const s = threeStar();
    const low = { ...s, stamina: { ...s.stamina, value: STAMINA_COST * 2, updatedAt: T0 } };
    const r = sweepStage(low, STAGE, T0, ON);
    if (!r.ok) throw new Error(r.error);
    expect(r.summary.runs).toBe(2);
    expect(r.summary.stopped).toBe('no-stamina');
    expect(r.state.stamina.value).toBe(0);
    expect(sweepLines(r.summary)[0].text).toContain('（體力用完了）');

    const none = { ...s, stamina: { ...s.stamina, value: 0, updatedAt: T0 } };
    expect(sweepStage(none, STAGE, T0, ON)).toEqual({ ok: false, error: 'no-stamina' });
  });

  it('照每日次數：一天三次的關卡掃到第三場停', () => {
    const s = threeStar();
    expect(s.stamina.value).toBe(STAMINA_MAX);
    const r = sweepStage(s, STAGE, T0, ON);
    if (!r.ok) throw new Error(r.error);
    expect(r.summary.runs).toBe(3);
    expect(r.summary.stopped).toBe('no-runs');
    expect(runsLeft(r.state, STAGE, T0, ON)).toBe(0);
    expect(sweepStage(r.state, STAGE, T0, ON)).toEqual({ ok: false, error: 'no-runs' });
  });

  it('隊伍裡沒有夥伴就不能掃蕩；這一關能上幾隻就上幾隻', () => {
    expect(sweepStage(threeStar({ team: [] }), STAGE, T0, TZ)).toEqual({
      ok: false,
      error: 'no-team',
    });
    const boss = 'luoyepo-5';
    const s = fresh({
      cleared: ['luoyepo-1', 'luoyepo-2', 'luoyepo-3', 'luoyepo-4', boss],
      stageStars: { [boss]: 3 },
    });
    const r = sweepStage(s, boss, T0, { ...TZ, seed: 1 }, 1);
    if (!r.ok) throw new Error(r.error);
    expect(r.summary.runs).toBe(1);
    expect(r.summary.dogs.length).toBeLessThanOrEqual(4);
    expect(r.summary.dogs.length).toBeGreaterThan(0);
  });

  it('按鈕與提示的文字', () => {
    expect(sweepLabel()).toBe('掃蕩 ×5');
    expect(sweepErrorText('not-three-stars')).toBe('拿到三星的關卡才能掃蕩');
    expect(sweepErrorText('no-stamina')).toBe('體力不夠，沒辦法掃蕩');
    expect(sweepErrorText('no-runs')).toBe('這一關今天的次數用完了');
    expect(sweepErrorText('no-team')).toContain('隊伍');
  });

  it('合計面板：勝敗、資源、掉落、經驗、升級、城主、好感度', () => {
    const sum: SweepSummary = {
      stageId: STAGE,
      runs: 5,
      wins: 4,
      reward: { food: 1234, bones: 20 },
      dogs: [
        { dogId: 'daer', exp: 100, levels: 1 },
        { dogId: 'heixuan', exp: 100, levels: 0 },
      ],
      snacks: { small: 4 },
      gear: {},
      lord: { levels: 1, toLevel: 3 },
      bondUps: 2,
      stopped: null,
    };
    expect(sweepLines(sum).map((l) => l.text)).toEqual([
      '共 5 場・勝 4・敗 1',
      '糧草 +1,234・骨頭幣 +20',
      expect.stringMatching(/^撿到 .+ ×4$/),
      '出征的夥伴每位經驗 +100',
      '升級！大耳 +1',
      '城主升到 Lv.3',
      '好感度升級 ×2',
    ]);
    const plain = sweepLines({
      ...sum,
      snacks: {},
      lord: { levels: 0, toLevel: 2 },
      bondUps: 0,
      dogs: [
        { dogId: 'daer', exp: 100, levels: 0 },
        { dogId: 'heixuan', exp: 60, levels: 0 },
      ],
    });
    expect(plain).toHaveLength(3);
    expect(plain[2].text).toBe('大耳 +100、黑旋 +60');
  });
});
