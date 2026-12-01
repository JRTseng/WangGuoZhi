import { describe, expect, it } from 'vitest';
import { REGIONS } from '../data/regions';
import { createInitialState, type GameState } from '../state/gameState';
import { createRng } from './battle';
import { finishDig, newDigRun } from './dig';
import { finishFrisbee } from './frisbee';
import { stageExp } from './leveling';
import {
  MATCH_CELLS,
  MATCH_EXP_BASE,
  MATCH_EXP_PER_PAIR,
  MATCH_PAIRS,
  MATCH_TRIES,
  finishMatch,
  flipAt,
  matchComment,
  matchDeal,
  matchFaces,
  matchFound,
  matchOver,
  matchReady,
  matchReward,
  matchTriesLeft,
  matchUp,
  newMatchRun,
  sanitizeMatch,
  type MatchRun,
} from './match';
import { MINIGAMES, minigamesReady } from './minigames';
import { deserialize, serialize } from './save';

const NOW = Date.UTC(2026, 10, 15, 4, 0, 0); // 台北 12:00
const O = { tzOffsetMin: -480 };
const DAY = 24 * 3_600_000;
const fresh = (): GameState => createInitialState(NOW);
/** 第 face 號的兩格 */
const cellsOf = (run: MatchRun, face: number): number[] =>
  run.faces.map((f, i) => (f === face ? i : -1)).filter((i) => i >= 0);
/** 照順序翻幾格 */
const flipAll = (run: MatchRun, cells: number[]): MatchRun =>
  cells.reduce((r, c) => flipAt(r, c).run, run);
/** 直接配成前 n 對 */
const runWith = (n: number, seed = 3): MatchRun => {
  const run = newMatchRun(seed);
  return flipAll(run, Array.from({ length: n }, (_, f) => cellsOf(run, f)).flat());
};

describe('翻牌找夥伴：發牌', () => {
  it('同一個種子發的牌一樣，換種子會變', () => {
    expect(matchDeal(7)).toEqual(matchDeal(7));
    const kinds = new Set(Array.from({ length: 20 }, (_, s) => matchDeal(s).join(',')));
    expect(kinds.size).toBeGreaterThan(15);
  });

  it('每個號碼剛好兩張，一共 12 張', () => {
    for (let seed = 0; seed < 50; seed++) {
      const faces = matchDeal(seed);
      expect(faces).toHaveLength(MATCH_CELLS);
      for (let f = 0; f < MATCH_PAIRS; f++) {
        expect(faces.filter((x) => x === f)).toHaveLength(2);
      }
    }
  });

  it('牌面先挑自己有的夥伴，不夠再從還沒有的補；不會重複', () => {
    const owned = ['a', 'b', 'c'];
    const others = ['d', 'e', 'f', 'g', 'h', 'a'];
    const faces = matchFaces(owned, others, 5);
    expect(faces).toHaveLength(MATCH_PAIRS);
    expect(new Set(faces).size).toBe(MATCH_PAIRS);
    expect([...faces.slice(0, 3)].sort()).toEqual(owned);
    expect(faces.slice(3).every((id) => others.includes(id) && !owned.includes(id))).toBe(true);
    expect(matchFaces(owned, others, 5)).toEqual(faces);
    // 有很多隻的時候全部從自己有的挑，每次不一定同一批
    const many = Array.from({ length: 20 }, (_, i) => `m${i}`);
    const picks = new Set<string>();
    for (let seed = 0; seed < 30; seed++) {
      const f = matchFaces(many, others, seed);
      expect(f.every((id) => many.includes(id))).toBe(true);
      f.forEach((id) => picks.add(id));
    }
    expect(picks.size).toBeGreaterThan(15);
    // 全部加起來不夠就有幾個算幾個
    expect(matchFaces(['a'], ['b'], 1)).toHaveLength(2);
  });
});

describe('翻牌找夥伴：翻牌', () => {
  it('翻第一張不算次數；第二張一樣就配成一對留著', () => {
    const run = newMatchRun(1);
    const [a, b] = cellsOf(run, run.faces[0]);
    const one = flipAt(run, a);
    expect(one.outcome).toEqual({ cell: a, kind: 'first', other: null });
    expect(one.run).toMatchObject({ first: a, tries: 0, matched: [] });
    expect(matchUp(one.run).filter(Boolean)).toHaveLength(1);
    const two = flipAt(one.run, b);
    expect(two.outcome).toEqual({ cell: b, kind: 'pair', other: a });
    expect(two.run).toMatchObject({ first: null, tries: 1, matched: [run.faces[0]], miss: null });
    expect(matchFound(two.run)).toBe(1);
    expect(matchTriesLeft(two.run)).toBe(MATCH_TRIES - 1);
    const up = matchUp(two.run);
    expect(up[a] && up[b]).toBe(true);
    expect(up.filter(Boolean)).toHaveLength(2);
  });

  it('第二張不一樣：算一次，兩張多亮一下，下一次翻牌就蓋回去', () => {
    const run = newMatchRun(1);
    const a = cellsOf(run, 0)[0];
    const b = cellsOf(run, 1)[0];
    const r = flipAll(run, [a]);
    const miss = flipAt(r, b);
    expect(miss.outcome).toEqual({ cell: b, kind: 'miss', other: a });
    expect(miss.run).toMatchObject({ first: null, tries: 1, matched: [], miss: [a, b] });
    expect(matchUp(miss.run).filter(Boolean)).toHaveLength(2);
    // 沒配成的牌可以馬上再翻
    const c = cellsOf(run, 0)[1];
    const next = flipAt(miss.run, c);
    expect(next.run.miss).toBeNull();
    expect(matchUp(next.run).filter(Boolean)).toHaveLength(1);
    const again = flipAt(next.run, a);
    expect(again.outcome?.kind).toBe('pair');
  });

  it('同一張點兩次、配成的、不在場上的都不算，也不扣次數', () => {
    const run = newMatchRun(2);
    const [a, b] = cellsOf(run, 0);
    const one = flipAt(run, a).run;
    expect(flipAt(one, a)).toEqual({ run: one, outcome: null });
    const two = flipAt(one, b).run;
    expect(flipAt(two, a).outcome).toBeNull();
    expect(flipAt(two, b).outcome).toBeNull();
    expect(flipAt(two, -1).outcome).toBeNull();
    expect(flipAt(two, MATCH_CELLS).outcome).toBeNull();
    expect(flipAt(two, 1.5).outcome).toBeNull();
    expect(two.tries).toBe(1);
  });

  it('全部配成就結束，剩下的次數不用翻完', () => {
    const done = runWith(MATCH_PAIRS);
    expect(matchFound(done)).toBe(MATCH_PAIRS);
    expect(done.tries).toBe(MATCH_PAIRS);
    expect(matchOver(done)).toBe(true);
    expect(matchUp(done).every(Boolean)).toBe(true);
    expect(flipAt(done, 0).outcome).toBeNull();
  });

  it('次數用完就結束', () => {
    let run = newMatchRun(4);
    const a = cellsOf(run, 0)[0];
    const b = cellsOf(run, 1)[0];
    for (let i = 0; i < MATCH_TRIES; i++) {
      expect(matchOver(run)).toBe(false);
      run = flipAll(run, [a, b]);
    }
    expect(run.tries).toBe(MATCH_TRIES);
    expect(matchTriesLeft(run)).toBe(0);
    expect(matchOver(run)).toBe(true);
    expect(matchFound(run)).toBe(0);
    expect(flipAt(run, cellsOf(run, 2)[0]).outcome).toBeNull();
  });

  it('記得住位置的配得比亂翻的多很多，而且常常能全部配成', () => {
    // 記性好：翻過的都記得；知道哪兩張一樣就去翻，不然翻沒看過的
    const smart = (seed: number): number => {
      let run = newMatchRun(seed);
      const seen = new Map<number, number>();
      const down = (): number[] =>
        run.faces.map((f, i) => (run.matched.includes(f) ? -1 : i)).filter((i) => i >= 0);
      const known = (): [number, number] | null => {
        const cells = down().filter((c) => seen.has(c));
        for (const x of cells) {
          const y = cells.find((c) => c !== x && seen.get(c) === seen.get(x));
          if (y !== undefined) return [x, y];
        }
        return null;
      };
      while (!matchOver(run)) {
        const k = known();
        if (k) {
          run = flipAll(run, k);
          continue;
        }
        const fresh1 = down().find((c) => !seen.has(c))!;
        seen.set(fresh1, run.faces[fresh1]);
        run = flipAt(run, fresh1).run;
        const mate = down().find(
          (c) => c !== fresh1 && seen.has(c) && seen.get(c) === run.faces[fresh1],
        );
        const second =
          mate ?? down().find((c) => !seen.has(c)) ?? down().find((c) => c !== fresh1)!;
        seen.set(second, run.faces[second]);
        run = flipAt(run, second).run;
      }
      return matchFound(run);
    };
    // 亂翻：每次隨便挑兩張還蓋著的
    const blind = (seed: number): number => {
      let run = newMatchRun(seed);
      const rng = createRng(seed + 999);
      while (!matchOver(run)) {
        const down = run.faces
          .map((f, i) => (run.matched.includes(f) || run.first === i ? -1 : i))
          .filter((i) => i >= 0);
        run = flipAt(run, down[Math.floor(rng() * down.length)]).run;
      }
      return matchFound(run);
    };
    const N = 300;
    let s = 0;
    let b = 0;
    let full = 0;
    for (let seed = 0; seed < N; seed++) {
      const got = smart(seed);
      s += got;
      if (got >= MATCH_PAIRS) full++;
      b += blind(seed);
    }
    expect(s / N).toBeGreaterThan(b / N + 2);
    expect(b / N).toBeLessThan(3);
    // 記性完美的話 10 次以內一定配得完，12 次留了兩次記錯的空間
    expect(full / N).toBeGreaterThan(0.95);
  });
});

describe('翻牌找夥伴：獎勵', () => {
  it('參加就有經驗，配成越多越多；全部配成再送一個零食', () => {
    const st = fresh();
    const base = stageExp(REGIONS[0].stages[0]);
    expect(matchReward(st, 0)).toEqual({ exp: Math.round(base * MATCH_EXP_BASE), snack: null });
    expect(matchReward(st, 4).exp).toBe(
      Math.round(base * (MATCH_EXP_BASE + MATCH_EXP_PER_PAIR * 4)),
    );
    expect(matchReward(st, MATCH_PAIRS).snack).toEqual({ id: 'small', amount: 1 });
    expect(matchReward(st, 99).exp).toBe(matchReward(st, MATCH_PAIRS).exp);
    expect(matchReward(st, -3).exp).toBe(matchReward(st, 0).exp);
    // 和另外兩個小遊戲同一個範圍：最多 1.7 倍
    expect(MATCH_EXP_BASE + MATCH_EXP_PER_PAIR * MATCH_PAIRS).toBeCloseTo(1.7);
  });

  it('打到越後面的關卡，經驗跟零食越好', () => {
    const late = {
      ...fresh(),
      cleared: REGIONS.slice(0, 4).flatMap((r) => r.stages.map((s) => s.id)),
    };
    expect(matchReward(late, 1).exp).toBeGreaterThan(matchReward(fresh(), 1).exp);
    expect(matchReward(late, MATCH_PAIRS).snack).toEqual({ id: 'mid', amount: 1 });
  });

  it('每天第一次玩才有獎勵，05:00 換日後又可以拿', () => {
    const st = fresh();
    expect(matchReady(st, NOW, O)).toBe(true);
    const a = finishMatch(st, 'daer', runWith(4), NOW, createRng(1), O);
    expect(a.result).toMatchObject({
      found: 4,
      total: MATCH_PAIRS,
      tries: 4,
      rewarded: true,
      newBest: true,
    });
    expect(a.result.snack).toBeNull();
    expect(a.result.gain).toMatchObject({ dogId: 'daer', exp: matchReward(st, 4).exp });
    expect(a.state.match).toEqual({ day: '2026-11-15', best: 4 });
    expect(a.state.dogs.daer).not.toEqual(st.dogs.daer);
    expect(matchReady(a.state, NOW, O)).toBe(false);

    // 同一天再玩：沒有獎勵，只更新最佳紀錄
    const b = finishMatch(a.state, 'daer', runWith(MATCH_PAIRS), NOW + 60_000, createRng(1), O);
    expect(b.result).toMatchObject({ rewarded: false, newBest: true, gain: null, snack: null });
    expect(b.state.dogs).toBe(a.state.dogs);
    expect(b.state.snacks).toEqual({});
    expect(b.state.match).toEqual({ day: '2026-11-15', best: MATCH_PAIRS });
    const c = finishMatch(b.state, 'daer', runWith(1), NOW + 120_000, createRng(1), O);
    expect(c.state).toBe(b.state);
    expect(c.result.newBest).toBe(false);

    // 台北隔天 04:59 還是同一天，05:00 才換日
    const at0459 = Date.UTC(2026, 10, 15, 20, 59, 0);
    expect(matchReady(b.state, at0459, O)).toBe(false);
    expect(matchReady(b.state, at0459 + 60_000, O)).toBe(true);
    const d = finishMatch(b.state, 'heixuan', runWith(MATCH_PAIRS), NOW + DAY, createRng(1), O);
    expect(d.result).toMatchObject({ rewarded: true, newBest: false });
    expect(d.result.snack).toEqual({ id: 'small', amount: 1 });
    expect(d.state.snacks).toEqual({ small: 1 });
    expect(d.state.match).toEqual({ day: '2026-11-16', best: MATCH_PAIRS });
  });

  it('沒有的狗不給獎勵、也不算今天玩過', () => {
    const st = fresh();
    const no = finishMatch(st, 'nuantong', runWith(2), NOW, createRng(3), O);
    expect(no.result.rewarded).toBe(false);
    expect(matchReady(no.state, NOW, O)).toBe(true);
  });

  it('三個小遊戲各算各的：玩了一個，另外兩個今天還是有獎勵', () => {
    const st = fresh();
    expect(MINIGAMES.map((m) => m.id)).toEqual(['frisbee', 'dig', 'match']);
    expect(minigamesReady(st, NOW, O)).toBe(3);
    const a = finishMatch(st, 'daer', runWith(1), NOW, createRng(1), O).state;
    expect(minigamesReady(a, NOW, O)).toBe(2);
    expect(MINIGAMES.find((m) => m.id === 'match')!.ready(a, NOW, O)).toBe(false);
    const b = finishFrisbee(a, 'daer', 3, NOW, createRng(1), O).state;
    const c = finishDig(b, 'daer', newDigRun(1), NOW, createRng(1), O).state;
    expect(minigamesReady(c, NOW, O)).toBe(0);
    expect(minigamesReady(c, NOW + DAY, O)).toBe(3);
  });

  it('評語', () => {
    expect(matchComment(MATCH_PAIRS)).toContain('全部配成');
    expect(matchComment(0)).toContain('一對都沒配成');
    expect(new Set([0, 1, 4, MATCH_PAIRS].map((n) => matchComment(n))).size).toBe(4);
  });
});

describe('翻牌找夥伴：存檔', () => {
  it('存檔讀檔後還在；舊存檔沒有這個欄位就補預設值', () => {
    const st = finishMatch(fresh(), 'daer', runWith(5), NOW, createRng(1), O).state;
    const back = deserialize(serialize(st, NOW), NOW);
    expect(back.status).toBe('ok');
    expect(back.state.match).toEqual(st.match);

    const file = JSON.parse(serialize(fresh(), NOW));
    delete file.state.match;
    const old = deserialize(JSON.stringify(file), NOW);
    expect(old.status).toBe('ok');
    expect(old.state.match).toEqual({ day: '', best: 0 });
  });

  it('亂掉的內容會修好', () => {
    expect(sanitizeMatch(null)).toEqual({ day: '', best: 0 });
    expect(sanitizeMatch({ day: 5, best: 'x' })).toEqual({ day: '', best: 0 });
    expect(sanitizeMatch({ day: 'tomorrow', best: 99.7 })).toEqual({ day: '', best: MATCH_PAIRS });
    expect(sanitizeMatch({ day: '2026-11-15', best: 2 })).toEqual({ day: '2026-11-15', best: 2 });
  });
});
