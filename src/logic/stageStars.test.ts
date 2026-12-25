import { describe, expect, it } from 'vitest';
import { REGIONS } from '../data/regions';
import { TOWER_FLOORS } from '../data/tower';
import { createInitialState } from '../state/gameState';
import { expeditionBattle, resultNotes, runExpedition } from './expedition';
import { sanitizeState } from './save';
import {
  STAR_BONES,
  battleStars,
  chapterStars,
  isStarStage,
  recordStars,
  sanitizeStageStars,
  savedStars,
  stageStars,
  starHint,
  starNote,
  starText,
  totalStars,
} from './stageStars';

const S1 = REGIONS[0].stages[0].id;
const S2 = REGIONS[0].stages[1].id;

describe('關卡星星（T070）', () => {
  it('照倒下幾位給星：沒人倒 3、倒 1 位 2、再多 1，打輸 0', () => {
    expect(battleStars(true, [10, 5, 1])).toBe(3);
    expect(battleStars(true, [10, 0, 1])).toBe(2);
    expect(battleStars(true, [10, 0, 0])).toBe(1);
    expect(battleStars(true, [0, 0, 0, 0, 3])).toBe(1);
    expect(battleStars(false, [10, 5, 1])).toBe(0);
  });

  it('只有主線關卡算星星', () => {
    expect(isStarStage(S1)).toBe(true);
    expect(isStarStage('no-such')).toBe(false);
    expect(TOWER_FLOORS).toBeGreaterThan(0);
    expect(isStarStage('tower-1')).toBe(false);
  });

  it('只記最好的一次，新的星才送骨頭幣', () => {
    const s0 = createInitialState(0);
    const a = recordStars(s0, S1, 2);
    expect(a.gain).toEqual({ stars: 2, best: 2, fresh: 2, bones: 2 * STAR_BONES });
    expect(savedStars(a.state, S1)).toBe(2);
    // 比較差的一次：不會蓋掉
    const b = recordStars(a.state, S1, 1);
    expect(b.gain).toEqual({ stars: 1, best: 2, fresh: 0, bones: 0 });
    expect(b.state).toBe(a.state);
    // 更好的一次：補上差的那一顆
    const c = recordStars(b.state, S1, 3);
    expect(c.gain).toEqual({ stars: 3, best: 3, fresh: 1, bones: STAR_BONES });
    expect(savedStars(c.state, S1)).toBe(3);
    // 沒打贏、不是主線：不記
    expect(recordStars(s0, S1, 0).gain).toBeNull();
    expect(recordStars(s0, 'tower-1', 3).gain).toBeNull();
  });

  it('星星上線前就通關的關卡顯示 1 星，重打照樣拿得到全部賀禮', () => {
    const old = { ...createInitialState(0), cleared: [S1] };
    expect(stageStars(old, S1)).toBe(1);
    expect(stageStars(old, S2)).toBe(0);
    expect(savedStars(old, S1)).toBe(0);
    expect(recordStars(old, S1, 3).gain?.bones).toBe(3 * STAR_BONES);
  });

  it('一章與十章的合計', () => {
    const st = { ...createInitialState(0), cleared: [S1, S2], stageStars: { [S1]: 3 } };
    expect(chapterStars(st, REGIONS[0])).toEqual({ got: 4, total: 15 });
    expect(chapterStars(st, REGIONS[1])).toEqual({ got: 0, total: 15 });
    expect(totalStars(st)).toEqual({ got: 4, total: REGIONS.length * 15 });
  });

  it('文字', () => {
    expect(starText(0)).toBe('☆☆☆');
    expect(starText(2)).toBe('★★☆');
    expect(starText(9)).toBe('★★★');
    expect(starNote({ stars: 3, best: 3, fresh: 2, bones: 10 })).toBe('評價 ★★★・骨頭幣 +10');
    expect(starNote({ stars: 3, best: 3, fresh: 0, bones: 0 })).toBe('評價 ★★★（全員站著）');
    expect(starNote({ stars: 2, best: 3, fresh: 0, bones: 0 })).toBe('評價 ★★☆（倒下 1 位）');
    expect(starNote({ stars: 1, best: 1, fresh: 0, bones: 0 })).toBe('評價 ★☆☆（倒下 2 位以上）');
    expect(starHint(3)).toBe('三星達成！可以掃蕩');
    expect(starHint(1)).toContain('沒有夥伴倒下');
  });

  it('讀檔整理：只留主線關卡、夾在 1～3', () => {
    expect(
      sanitizeStageStars({ [S1]: 2, [S2]: 99, 'tower-1': 3, x: 1, [REGIONS[1].stages[0].id]: 0 }),
    ).toEqual({ [S1]: 2, [S2]: 3 });
    expect(sanitizeStageStars(null)).toEqual({});
    expect(sanitizeStageStars([1])).toEqual({});
    // 舊存檔沒有這一欄
    const raw = JSON.parse(JSON.stringify(createInitialState(0)));
    delete raw.stageStars;
    expect(sanitizeState(raw, 0).stageStars).toEqual({});
  });

  it('出征結算：打贏照戰鬥結果記星、骨頭幣入袋、結算多一行評價；重打同樣星數不再送', () => {
    const st = createInitialState(0);
    const team = st.team;
    const r = runExpedition(st, S1, team, 1000, { seed: 7 });
    if (!r.ok) throw new Error(r.error);
    const fight = expeditionBattle(r.record);
    const want = battleStars(fight.win, fight.finalHp.team);
    expect(fight.win).toBe(true);
    expect(r.record.stars).toEqual({
      stars: want,
      best: want,
      fresh: want,
      bones: want * STAR_BONES,
    });
    expect(savedStars(r.state, S1)).toBe(want);
    const lordBones = r.record.lord?.bones ?? 0;
    expect(r.state.resources.bones).toBe(
      st.resources.bones + r.record.reward.bones + lordBones + want * STAR_BONES,
    );
    expect(resultNotes(st, r.state, r.record)[0]).toBe(
      `通過關卡！評價 ${starText(want)}・骨頭幣 +${want * STAR_BONES}`,
    );
    // 同一場再打一次（同樣的種子、隊伍沒升到會改變結果就一樣；不一樣也不會多送超過差額）
    const again = runExpedition(r.state, S1, team, 2000, { seed: 7 });
    if (!again.ok) throw new Error(again.error);
    const best = Math.max(want, again.record.stars?.stars ?? 0);
    expect(savedStars(again.state, S1)).toBe(best);
    expect(again.record.stars?.fresh).toBe(best - want);
    expect(resultNotes(r.state, again.state, again.record)[0]).toMatch(/^評價 /);
  });

  it('打輸沒有星星', () => {
    const st = {
      ...createInitialState(0),
      cleared: REGIONS.flatMap((r) => r.stages.map((s) => s.id)),
    };
    const last = REGIONS[REGIONS.length - 1].stages[4].id;
    const r = runExpedition(st, last, st.team, 1000, { seed: 7 });
    if (!r.ok) throw new Error(r.error);
    expect(r.record.win).toBe(false);
    expect(r.record.stars).toBeUndefined();
    expect(r.state.stageStars).toEqual({});
  });
});
