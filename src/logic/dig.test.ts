import { describe, expect, it } from 'vitest';
import { REGIONS } from '../data/regions';
import { createInitialState, type GameState } from '../state/gameState';
import { createRng } from './battle';
import {
  DIG_CELLS,
  DIG_COLS,
  DIG_DIGS,
  DIG_EXP_BASE,
  DIG_EXP_PER_FIND,
  DIG_TREASURES,
  digAt,
  digComment,
  digDistance,
  digFound,
  digMarks,
  digOver,
  digPlan,
  digReady,
  digReward,
  digScent,
  digsLeft,
  finishDig,
  newDigRun,
  sanitizeDig,
  type DigRun,
} from './dig';
import { stageExp } from './leveling';
import { MINIGAMES, minigamesReady } from './minigames';
import { finishFrisbee } from './frisbee';
import { deserialize, serialize } from './save';

const NOW = Date.UTC(2026, 10, 15, 4, 0, 0); // 台北 12:00
const O = { tzOffsetMin: -480 };
const DAY = 24 * 3_600_000;
const fresh = (): GameState => createInitialState(NOW);
/** 第 r 列第 c 欄是第幾格 */
const at = (r: number, c: number): number => r * DIG_COLS + c;
/** 把幾格都挖掉 */
const digAll = (run: DigRun, cells: number[]): DigRun =>
  cells.reduce((r, c) => digAt(r, c).run, run);

describe('聞聞挖寶：寶物埋在哪', () => {
  it('同一個種子埋的地方一樣，換種子會變', () => {
    expect(digPlan(42)).toEqual(digPlan(42));
    const plans = new Set(Array.from({ length: 30 }, (_, i) => digPlan(i).join(',')));
    expect(plans.size).toBeGreaterThan(20);
  });

  it('每一場都是三個不同的格子，都在場上', () => {
    for (let seed = 0; seed < 200; seed++) {
      const t = digPlan(seed);
      expect(t).toHaveLength(DIG_TREASURES);
      expect(new Set(t).size).toBe(DIG_TREASURES);
      for (const c of t) {
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThan(DIG_CELLS);
      }
    }
  });

  it('每一格都有機會埋到', () => {
    const seen = new Set<number>();
    for (let seed = 0; seed < 300; seed++) digPlan(seed).forEach((c) => seen.add(c));
    expect(seen.size).toBe(DIG_CELLS);
  });
});

describe('聞聞挖寶：聞到的味道', () => {
  it('隔幾格：橫、直、斜都算一步', () => {
    expect(digDistance(at(0, 0), at(0, 0))).toBe(0);
    expect(digDistance(at(0, 0), at(1, 1))).toBe(1);
    expect(digDistance(at(0, 0), at(2, 1))).toBe(2);
    expect(digDistance(at(1, 0), at(1, 5))).toBe(5);
    // 一列的最後一格和下一列的第一格不是隔壁
    expect(digDistance(at(0, 5), at(1, 0))).toBe(5);
  });

  it('隔壁是很近、隔一格是有點近、再遠是很遠', () => {
    const run: DigRun = { treasures: [at(1, 1)], dug: [] };
    expect(digScent(run, at(1, 1))).toBe(0);
    expect(digScent(run, at(0, 0))).toBe(1);
    expect(digScent(run, at(1, 2))).toBe(1);
    expect(digScent(run, at(1, 3))).toBe(2);
    expect(digScent(run, at(2, 3))).toBe(2);
    expect(digScent(run, at(1, 4))).toBe(3);
    expect(digScent(run, at(0, 5))).toBe(3);
  });

  it('聞的是最近的那一個；挖出來的不再算', () => {
    const run: DigRun = { treasures: [at(0, 0), at(2, 5)], dug: [] };
    expect(digScent(run, at(0, 1))).toBe(1);
    expect(digScent(run, at(1, 4))).toBe(1);
    const got = digAt(run, at(0, 0)).run;
    expect(digScent(got, at(0, 1))).toBe(3);
    expect(digScent(got, at(1, 4))).toBe(1);
  });

  it('挖過的格子留著當時的線索，不會因為後來挖到寶物就改寫', () => {
    let run: DigRun = { treasures: [at(0, 0), at(2, 5)], dug: [] };
    run = digAt(run, at(0, 1)).run;
    expect(digMarks(run)[at(0, 1)]).toBe(1);
    run = digAt(run, at(0, 0)).run;
    const marks = digMarks(run);
    expect(marks[at(0, 1)]).toBe(1);
    expect(marks[at(0, 0)]).toBe(0);
    expect(marks.filter((m) => m !== null)).toHaveLength(2);
  });
});

describe('聞聞挖寶：挖', () => {
  it('挖到寶物、沒挖到各回報什麼', () => {
    const run: DigRun = { treasures: [at(1, 1), at(2, 5), at(0, 4)], dug: [] };
    const a = digAt(run, at(1, 2));
    expect(a.outcome).toEqual({ cell: at(1, 2), found: false, scent: 1 });
    expect(digsLeft(a.run)).toBe(DIG_DIGS - 1);
    expect(digFound(a.run)).toBe(0);
    const b = digAt(a.run, at(1, 1));
    expect(b.outcome).toEqual({ cell: at(1, 1), found: true, scent: 0 });
    expect(digFound(b.run)).toBe(1);
    expect(run.dug).toEqual([]);
  });

  it('挖過的、不在場上的不算，也不扣次數', () => {
    const run = digAt(newDigRun(7), 3).run;
    for (const cell of [3, -1, DIG_CELLS, 2.5, NaN]) {
      const r = digAt(run, cell);
      expect(r.outcome).toBeNull();
      expect(r.run).toBe(run);
    }
  });

  it('寶物全找到就結束，剩下的次數不用挖完', () => {
    const run = newDigRun(11);
    const done = digAll(run, run.treasures);
    expect(digFound(done)).toBe(DIG_TREASURES);
    expect(digsLeft(done)).toBe(DIG_DIGS - DIG_TREASURES);
    expect(digOver(done)).toBe(true);
    const empty = Array.from({ length: DIG_CELLS }, (_, i) => i).find(
      (c) => !run.treasures.includes(c),
    )!;
    expect(digAt(done, empty).outcome).toBeNull();
  });

  it('次數用完就結束', () => {
    const run = newDigRun(5);
    const empties = Array.from({ length: DIG_CELLS }, (_, i) => i).filter(
      (c) => !run.treasures.includes(c),
    );
    const done = digAll(run, empties.slice(0, DIG_DIGS));
    expect(digOver(digAll(run, empties.slice(0, DIG_DIGS - 1)))).toBe(false);
    expect(digsLeft(done)).toBe(0);
    expect(digOver(done)).toBe(true);
    expect(digFound(done)).toBe(0);
    expect(digAt(done, run.treasures[0]).outcome).toBeNull();
  });

  it('照線索挖比亂挖找得多', () => {
    // 照線索：優先挖「和目前所有線索都對得上」的格子裡，最可能有寶物的那一格
    const smart = (seed: number): number => {
      let run = newDigRun(seed);
      const rng = createRng(seed + 999);
      while (!digOver(run)) {
        const marks = digMarks(run);
        const open = marks.map((m, i) => (m === null ? i : -1)).filter((i) => i >= 0);
        const score = (c: number): number =>
          marks.reduce<number>((sum, m, i) => {
            if (m === null || m === 0) return sum;
            const d = digDistance(c, i);
            if (m === 1) return sum + (d <= 1 ? 3 : 0);
            if (m === 2) return sum + (d === 2 ? 2 : d <= 1 ? -5 : 0);
            return sum + (d <= 2 ? -5 : 0);
          }, rng() * 0.5);
        open.sort((a, b) => score(b) - score(a));
        run = digAt(run, open[0]).run;
      }
      return digFound(run);
    };
    const blind = (seed: number): number => {
      const run = newDigRun(seed);
      return digFound(
        digAll(
          run,
          Array.from({ length: DIG_DIGS }, (_, i) => i),
        ),
      );
    };
    let s = 0;
    let b = 0;
    const N = 300;
    for (let seed = 0; seed < N; seed++) {
      s += smart(seed);
      b += blind(seed);
    }
    expect(s / N).toBeGreaterThan(b / N + 0.4);
    // 亂挖平均一個多一點，照線索平均接近兩個以上
    expect(b / N).toBeLessThan(1.6);
    expect(s / N).toBeGreaterThan(1.8);
  });
});

describe('聞聞挖寶：獎勵', () => {
  const runWith = (found: number, seed = 3): DigRun => {
    const run = newDigRun(seed);
    return digAll(run, run.treasures.slice(0, found));
  };

  it('參加就有經驗，找到越多越多；全部找到再送一個零食', () => {
    const st = fresh();
    const base = stageExp(REGIONS[0].stages[0]);
    expect(digReward(st, 0)).toEqual({ exp: Math.round(base * DIG_EXP_BASE), snack: null });
    expect(digReward(st, 2).exp).toBe(Math.round(base * (DIG_EXP_BASE + DIG_EXP_PER_FIND * 2)));
    expect(digReward(st, DIG_TREASURES).snack).toEqual({ id: 'small', amount: 1 });
    expect(digReward(st, 99).exp).toBe(digReward(st, DIG_TREASURES).exp);
    expect(digReward(st, -3).exp).toBe(digReward(st, 0).exp);
  });

  it('打到越後面的關卡，經驗跟零食越好', () => {
    const late = {
      ...fresh(),
      cleared: REGIONS.slice(0, 4).flatMap((r) => r.stages.map((s) => s.id)),
    };
    expect(digReward(late, 1).exp).toBeGreaterThan(digReward(fresh(), 1).exp);
    expect(digReward(late, DIG_TREASURES).snack).toEqual({ id: 'mid', amount: 1 });
  });

  it('每天第一次玩才有獎勵，05:00 換日後又可以拿', () => {
    const st = fresh();
    expect(digReady(st, NOW, O)).toBe(true);
    const a = finishDig(st, 'daer', runWith(2), NOW, createRng(1), O);
    expect(a.result).toMatchObject({ found: 2, total: 3, digs: 2, rewarded: true, newBest: true });
    expect(a.result.snack).toBeNull();
    expect(a.result.gain).toMatchObject({ dogId: 'daer', exp: digReward(st, 2).exp });
    expect(a.state.dig).toEqual({ day: '2026-11-15', best: 2 });
    expect(a.state.dogs.daer).not.toEqual(st.dogs.daer);
    expect(digReady(a.state, NOW, O)).toBe(false);

    // 同一天再玩：沒有獎勵，只更新最佳紀錄
    const b = finishDig(a.state, 'daer', runWith(3), NOW + 60_000, createRng(1), O);
    expect(b.result).toMatchObject({ rewarded: false, newBest: true, gain: null, snack: null });
    expect(b.state.dogs).toBe(a.state.dogs);
    expect(b.state.snacks).toEqual({});
    expect(b.state.dig).toEqual({ day: '2026-11-15', best: 3 });
    const c = finishDig(b.state, 'daer', runWith(1), NOW + 120_000, createRng(1), O);
    expect(c.state).toBe(b.state);
    expect(c.result.newBest).toBe(false);

    // 台北隔天 04:59 還是同一天，05:00 才換日
    const at0459 = Date.UTC(2026, 10, 15, 20, 59, 0);
    expect(digReady(b.state, at0459, O)).toBe(false);
    expect(digReady(b.state, at0459 + 60_000, O)).toBe(true);
    const d = finishDig(b.state, 'heixuan', runWith(3), NOW + DAY, createRng(1), O);
    expect(d.result).toMatchObject({ rewarded: true, newBest: false });
    expect(d.result.snack).toEqual({ id: 'small', amount: 1 });
    expect(d.state.snacks).toEqual({ small: 1 });
    expect(d.state.dig).toEqual({ day: '2026-11-16', best: 3 });
  });

  it('沒有的狗不給獎勵、也不算今天玩過', () => {
    const st = fresh();
    const no = finishDig(st, 'nuantong', runWith(2), NOW, createRng(3), O);
    expect(no.result.rewarded).toBe(false);
    expect(digReady(no.state, NOW, O)).toBe(true);
  });

  it('和接飛盤各算各的：玩了一個，另一個今天還是有獎勵', () => {
    const st = fresh();
    const ready = (s: GameState, id: string, now = NOW): boolean =>
      MINIGAMES.find((m) => m.id === id)!.ready(s, now, O);
    const all = minigamesReady(st, NOW, O);
    expect(all).toBe(MINIGAMES.length);
    const a = finishDig(st, 'daer', runWith(1), NOW, createRng(1), O).state;
    expect(minigamesReady(a, NOW, O)).toBe(all - 1);
    expect(ready(a, 'dig')).toBe(false);
    expect(ready(a, 'frisbee')).toBe(true);
    const b = finishFrisbee(a, 'daer', 3, NOW, createRng(1), O).state;
    expect(minigamesReady(b, NOW, O)).toBe(all - 2);
    expect(minigamesReady(b, NOW + DAY, O)).toBe(all);
  });

  it('評語', () => {
    expect(digComment(DIG_TREASURES)).toContain('全部找到');
    expect(digComment(0)).toContain('一個都沒找到');
    expect(new Set([0, 1, 2, 3].map((n) => digComment(n))).size).toBe(4);
  });
});

describe('聞聞挖寶：存檔', () => {
  it('存檔讀檔後還在；舊存檔沒有這個欄位就補預設值', () => {
    const run = newDigRun(1);
    const st = finishDig(fresh(), 'daer', digAll(run, run.treasures), NOW, createRng(1), O).state;
    const back = deserialize(serialize(st, NOW), NOW);
    expect(back.status).toBe('ok');
    expect(back.state.dig).toEqual(st.dig);

    const file = JSON.parse(serialize(fresh(), NOW));
    delete file.state.dig;
    const old = deserialize(JSON.stringify(file), NOW);
    expect(old.status).toBe('ok');
    expect(old.state.dig).toEqual({ day: '', best: 0 });
  });

  it('亂掉的內容會修好', () => {
    expect(sanitizeDig(null)).toEqual({ day: '', best: 0 });
    expect(sanitizeDig({ day: 5, best: 'x' })).toEqual({ day: '', best: 0 });
    expect(sanitizeDig({ day: 'tomorrow', best: 99.7 })).toEqual({ day: '', best: DIG_TREASURES });
    expect(sanitizeDig({ day: '2026-11-15', best: 2 })).toEqual({ day: '2026-11-15', best: 2 });
  });
});
