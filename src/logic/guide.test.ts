import { describe, expect, it } from 'vitest';
import { REGIONS } from '../data/regions';
import { createInitialState, type GameState } from '../state/gameState';
import {
  GUIDE_STEPS,
  claimGuide,
  guideAction,
  guideClaimText,
  guideFinished,
  guideLabel,
  guideView,
  sanitizeGuide,
} from './guide';
import { deserialize, serialize } from './save';

const fresh = () => createInitialState(0);
const bossStage = REGIONS[0].stages[REGIONS[0].stages.length - 1].id;

/** 每一步都做過的存檔（老玩家） */
function veteran(): GameState {
  const st = fresh();
  return {
    ...st,
    cleared: REGIONS[0].stages.map((s) => s.id),
    gacha: { pulls: 10, sinceSSR: 10 },
    team: ['daer', 'heixuan', 'changxu', 'xiaosuan', st.owned[4]],
    dogs: { ...st.dogs, daer: { ...st.dogs.daer, drillAttack: 1 } },
    equipped: { daer: { clothes: 'any' } } as GameState['equipped'],
    bond: { ...st.bond, heard: { daer: 1 } },
    quests: { ...st.quests, claimed: ['x'] },
    signin: { ...st.signin, day: '2026-12-01' },
  };
}

describe('新手指引：每一步', () => {
  it('九步、id 不重複、每一步都有禮物', () => {
    expect(GUIDE_STEPS).toHaveLength(9);
    expect(new Set(GUIDE_STEPS.map((s) => s.id)).size).toBe(GUIDE_STEPS.length);
    for (const s of GUIDE_STEPS) {
      expect(s.reward.food + s.reward.bones, s.id).toBeGreaterThan(0);
      expect(s.title.length, s.id).toBeLessThanOrEqual(14);
    }
  });

  it('新遊戲：第一步是打贏第一場，每一步都還沒做', () => {
    const st = fresh();
    const v = guideView(st)!;
    expect(v.index).toBe(0);
    expect(v.total).toBe(9);
    expect(v.step.id).toBe('win');
    expect(v.done).toBe(false);
    expect(guideLabel(v)).toBe('指引 1／9　到「出征」打贏第一場');
    expect(guideAction(v)).toBe('前往 ›');
    for (const s of GUIDE_STEPS) expect(s.done(st), s.id).toBe(false);
  });

  it('每一步各看各的進度', () => {
    const st = fresh();
    const done = (id: string, s: GameState) => GUIDE_STEPS.find((x) => x.id === id)!.done(s);
    expect(done('win', { ...st, cleared: ['1-1'] })).toBe(true);
    expect(done('recruit', { ...st, gacha: { pulls: 1, sinceSSR: 1 } })).toBe(true);
    expect(done('team', { ...st, team: ['a', 'b', 'c', 'd'] })).toBe(false);
    expect(done('team', { ...st, team: ['a', 'b', 'c', 'd', 'e'] })).toBe(true);
    expect(done('drill', { ...st, dogs: { daer: { ...st.dogs.daer, drillDefense: 2 } } })).toBe(
      true,
    );
    expect(done('gear', { ...st, equipped: { daer: {} } })).toBe(false);
    expect(done('gear', veteran())).toBe(true);
    expect(done('pet', { ...st, bond: { ...st.bond, heard: { daer: 0 } } })).toBe(false);
    expect(done('pet', { ...st, bond: { ...st.bond, heard: { daer: 2 } } })).toBe(true);
    expect(
      done('quest', {
        ...st,
        quests: { ...st.quests, daily: { counts: {}, claimed: ['daily-run'] } },
      }),
    ).toBe(true);
    expect(done('signin', { ...st, signin: { ...st.signin, day: '2026-12-04' } })).toBe(true);
    expect(done('boss', { ...st, cleared: ['1-1'] })).toBe(false);
    expect(done('boss', { ...st, cleared: [bossStage] })).toBe(true);
  });
});

describe('新手指引：領禮物', () => {
  it('還沒做完不能領', () => {
    const st = fresh();
    const r = claimGuide(st);
    expect(r.count).toBe(0);
    expect(r.state).toBe(st);
    expect(r.finished).toBe(false);
  });

  it('做完第一步：領到禮物，換下一步', () => {
    const st = { ...fresh(), cleared: ['1-1'] };
    expect(guideView(st)!.done).toBe(true);
    expect(guideLabel(guideView(st)!)).toBe('完成！糧草 300');
    expect(guideAction(guideView(st)!)).toBe('領取');
    const r = claimGuide(st);
    expect(guideClaimText(r.count, r.reward, r.finished)).toBe('指引完成：糧草 300');
    expect(r.count).toBe(1);
    expect(r.reward).toEqual({ food: 300, bones: 0 });
    expect(r.state.resources.food).toBe(st.resources.food + 300);
    expect(r.state.guide.claimed).toEqual(['win']);
    const v = guideView(r.state)!;
    expect(v.index).toBe(1);
    expect(v.step.id).toBe('recruit');
    expect(v.done).toBe(false);
    // 再領一次不會重複拿
    expect(claimGuide(r.state).count).toBe(0);
  });

  it('先做了後面的：輪到的時候連著做完的一起領，沒做的那一步停下來', () => {
    // 第 1、2 步做了，第 3 步（隊伍排滿）沒做，第 4 步做了
    const st = fresh();
    const s2: GameState = {
      ...st,
      cleared: ['1-1'],
      gacha: { pulls: 10, sinceSSR: 10 },
      dogs: { ...st.dogs, daer: { ...st.dogs.daer, drillAttack: 1 } },
    };
    const r = claimGuide(s2);
    expect(r.count).toBe(2);
    expect(r.reward).toEqual({ food: 300, bones: 20 });
    expect(guideView(r.state)!.step.id).toBe('team');
    expect(guideView(r.state)!.done).toBe(false);
  });

  it('老玩家：一次領完，橫幅不再出現', () => {
    const st = veteran();
    const r = claimGuide(st);
    expect(r.count).toBe(9);
    expect(r.finished).toBe(true);
    expect(r.reward).toEqual({
      food: GUIDE_STEPS.reduce((n, s) => n + s.reward.food, 0),
      bones: GUIDE_STEPS.reduce((n, s) => n + s.reward.bones, 0),
    });
    expect(r.state.resources.bones).toBe(st.resources.bones + r.reward.bones);
    expect(guideView(r.state)).toBeNull();
    expect(guideFinished(r.state)).toBe(true);
    expect(claimGuide(r.state).count).toBe(0);
    expect(guideClaimText(r.count, r.reward, r.finished)).toBe(
      '完成 9 步指引：糧草 1,900・骨頭幣 190\n新手指引全部完成了！',
    );
    expect(guideClaimText(0, { food: 0, bones: 0 }, false)).toBe('');
  });

  it('摸摸那一步不用換畫面，按鈕寫「怎麼做」', () => {
    const st = { ...fresh(), guide: { claimed: GUIDE_STEPS.slice(0, 5).map((s) => s.id) } };
    const v = guideView(st)!;
    expect(v.step.id).toBe('pet');
    expect(guideAction(v)).toBe('怎麼做');
  });
});

describe('新手指引：存檔', () => {
  it('認不得的丟掉、重複的只留一個', () => {
    expect(sanitizeGuide(undefined)).toEqual({ claimed: [] });
    expect(sanitizeGuide({ claimed: 'win' })).toEqual({ claimed: [] });
    expect(sanitizeGuide({ claimed: ['win', 'nope', 3, 'win', 'boss'] })).toEqual({
      claimed: ['win', 'boss'],
    });
  });

  it('存了再讀回來還在；舊存檔沒有這個欄位當成都還沒領', () => {
    const st = { ...fresh(), guide: { claimed: ['win', 'recruit'] } };
    expect(deserialize(serialize(st, 0), 0).state.guide).toEqual({ claimed: ['win', 'recruit'] });
    const file = JSON.parse(serialize(fresh(), 0)) as { state: Record<string, unknown> };
    delete file.state.guide;
    const old = deserialize(JSON.stringify(file), 0);
    expect(old.status).toBe('ok');
    expect(old.state.guide).toEqual({ claimed: [] });
  });
});
