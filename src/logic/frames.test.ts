import { describe, expect, it } from 'vitest';
import { REGIONS } from '../data/regions';
import { createInitialState } from '../state/gameState';
import { BOND_NEED } from './bond';
import {
  DEFAULT_FRAME,
  FRAMES,
  announceFrames,
  chosenFrameId,
  findFrame,
  frameCount,
  frameToastText,
  frameUnlocked,
  frameViews,
  freshFrameIds,
  joinToasts,
  markFramesSeen,
  setProfileFrame,
  shownFrame,
} from './frames';
import { sanitizeProfile } from './profile';
import { deserialize, serialize } from './save';

const fresh = () => createInitialState(0);
const withLord = (level: number) => ({ ...fresh(), lord: { level, exp: 0 } });

describe('頭像框清單', () => {
  it('七個加預設金邊、id 不重複、名字最多四個字', () => {
    expect(FRAMES).toHaveLength(7);
    expect(new Set(FRAMES.map((f) => f.id)).size).toBe(FRAMES.length);
    for (const f of FRAMES) {
      expect(f.id).toMatch(/^[a-z0-9-]{1,24}$/);
      expect(Array.from(f.name).length).toBeLessThanOrEqual(4);
      expect(f.goal).toBeGreaterThan(0);
      expect(f.ornament).not.toBe('none');
    }
    expect(new Set(FRAMES.map((f) => f.ornament)).size).toBe(FRAMES.length);
    expect(findFrame('')).toBe(DEFAULT_FRAME);
    expect(findFrame('bamboo')?.name).toBe('竹葉框');
    expect(findFrame('nope')).toBeUndefined();
  });

  it('新存檔只有預設金邊', () => {
    const s = fresh();
    expect(frameCount(s)).toEqual({ owned: 1, total: 8 });
    expect(frameUnlocked(s, '')).toBe(true);
    for (const f of FRAMES) expect(frameUnlocked(s, f.id)).toBe(false);
    expect(frameUnlocked(s, 'nope')).toBe(false);
    const views = frameViews(s);
    expect(views).toHaveLength(8);
    expect(views[0]).toMatchObject({ id: '', unlocked: true, chosen: true });
    expect(views.filter((v) => v.unlocked)).toHaveLength(1);
    expect(views.filter((v) => v.chosen)).toHaveLength(1);
  });
});

describe('拿到頭像框的條件', () => {
  it('城主等級：Lv.10 竹葉框、Lv.30 星光框', () => {
    expect(frameUnlocked(withLord(9), 'bamboo')).toBe(false);
    expect(frameUnlocked(withLord(10), 'bamboo')).toBe(true);
    expect(frameUnlocked(withLord(29), 'star')).toBe(false);
    expect(frameUnlocked(withLord(30), 'star')).toBe(true);
    expect(frameCount(withLord(30))).toEqual({ owned: 3, total: 8 });
  });

  it('勝場、登天塔、夥伴數、好感度、全部通關', () => {
    const s = fresh();
    expect(frameUnlocked({ ...s, quests: { ...s.quests, wins: 199 } }, 'banner')).toBe(false);
    expect(frameUnlocked({ ...s, quests: { ...s.quests, wins: 200 } }, 'banner')).toBe(true);
    expect(frameUnlocked({ ...s, tower: { ...s.tower, best: 50 } }, 'cloud')).toBe(true);
    const many = Array.from({ length: 30 }, (_, i) => `dog-${i}`);
    expect(frameUnlocked({ ...s, owned: many.slice(0, 29) }, 'sakura')).toBe(false);
    expect(frameUnlocked({ ...s, owned: many }, 'sakura')).toBe(true);
    // 十隻夥伴好感度都滿級，合計 100 級
    const max = BOND_NEED[BOND_NEED.length - 1];
    const ten = many.slice(0, 10);
    const points = Object.fromEntries(ten.map((id) => [id, max]));
    expect(frameUnlocked({ ...s, owned: ten, bond: { ...s.bond, points } }, 'heart')).toBe(true);
    expect(
      frameUnlocked({ ...s, owned: ten.slice(0, 9), bond: { ...s.bond, points } }, 'heart'),
    ).toBe(false);
    const all = REGIONS.flatMap((r) => r.stages.map((x) => x.id));
    expect(frameUnlocked({ ...s, cleared: all.slice(1) }, 'crown')).toBe(false);
    expect(frameUnlocked({ ...s, cleared: [...all, 'not-a-stage'] }, 'crown')).toBe(true);
  });

  it('清單上的進度最多寫到目標', () => {
    const v = frameViews(withLord(45)).find((x) => x.id === 'bamboo')!;
    expect(v).toMatchObject({ unlocked: true, progress: 10, goal: 10 });
    const w = frameViews(withLord(12)).find((x) => x.id === 'star')!;
    expect(w).toMatchObject({ unlocked: false, progress: 12, goal: 30 });
  });
});

describe('換頭像框', () => {
  it('拿到的才換得上，換回預設金邊也可以', () => {
    const s = withLord(10);
    expect(setProfileFrame(s, 'star')).toBe(s);
    expect(setProfileFrame(s, 'nope')).toBe(s);
    expect(setProfileFrame(s, '')).toBe(s);
    const on = setProfileFrame(s, 'bamboo');
    expect(on.profile.frame).toBe('bamboo');
    expect(s.profile.frame).toBe('');
    expect(chosenFrameId(on)).toBe('bamboo');
    expect(shownFrame(on).name).toBe('竹葉框');
    expect(
      frameViews(on)
        .filter((v) => v.chosen)
        .map((v) => v.id),
    ).toEqual(['bamboo']);
    expect(setProfileFrame(on, 'bamboo')).toBe(on);
    const off = setProfileFrame(on, '');
    expect(off.profile.frame).toBe('');
    expect(shownFrame(off)).toBe(DEFAULT_FRAME);
  });

  it('存檔裡掛著其實沒拿到或認不得的框：照預設金邊畫', () => {
    const s = fresh();
    const bad = { ...s, profile: { ...s.profile, frame: 'crown' } };
    expect(chosenFrameId(bad)).toBe('');
    expect(shownFrame(bad)).toBe(DEFAULT_FRAME);
    expect(frameViews(bad)[0].chosen).toBe(true);
    const odd = { ...s, profile: { ...s.profile, frame: 'whatever' } };
    expect(shownFrame(odd)).toBe(DEFAULT_FRAME);
  });

  it('存檔：存得回來，舊存檔沒有就是預設，怪東西濾掉', () => {
    const on = setProfileFrame(withLord(10), 'bamboo');
    expect(deserialize(serialize(on, 0), 0).state.profile.frame).toBe('bamboo');
    const file = JSON.parse(serialize(on, 0));
    delete file.state.profile.frame;
    expect(deserialize(JSON.stringify(file), 0).state.profile.frame).toBe('');
    expect(sanitizeProfile({ frame: 'BAD ID' }).frame).toBe('');
    expect(sanitizeProfile({ frame: 7 }).frame).toBe('');
    expect(sanitizeProfile({ frame: 'star' }).frame).toBe('star');
  });
});

describe('新頭像框通知與賀禮（T063）', () => {
  it('每個框都有賀禮，預設金邊沒有', () => {
    for (const f of FRAMES) expect(f.bones).toBeGreaterThan(0);
    expect(DEFAULT_FRAME.bones).toBe(0);
    expect(FRAMES.reduce((n, f) => n + f.bones, 0)).toBe(480);
  });

  it('新存檔沒有東西要通知', () => {
    const s = fresh();
    const r = announceFrames(s);
    expect(r.state).toBe(s);
    expect(r).toMatchObject({ names: [], bones: 0 });
    expect(freshFrameIds(s)).toEqual([]);
  });

  it('拿到新框：通知一次、骨頭幣入袋一次、記成還沒看過', () => {
    const s = withLord(32);
    const r = announceFrames(s);
    expect(r.names).toEqual(['竹葉框', '星光框']);
    expect(r.bones).toBe(110);
    expect(r.state.resources.bones).toBe(s.resources.bones + 110);
    expect(r.state.profile.frameKnown).toEqual(['bamboo', 'star']);
    expect(freshFrameIds(r.state)).toEqual(['bamboo', 'star']);
    expect(
      frameViews(r.state)
        .filter((v) => v.fresh)
        .map((v) => v.id),
    ).toEqual(['bamboo', 'star']);
    expect(frameViews(r.state).find((v) => v.id === 'crown')).toMatchObject({
      fresh: false,
      bones: 150,
    });
    // 再呼叫一次：沒有新的
    const again = announceFrames(r.state);
    expect(again.state).toBe(r.state);
    expect(again.bones).toBe(0);
  });

  it('之後又拿到一個：只通知新的那個', () => {
    const a = announceFrames(withLord(10)).state;
    const r = announceFrames({ ...a, lord: { level: 30, exp: 0 } });
    expect(r.names).toEqual(['星光框']);
    expect(r.bones).toBe(80);
    expect(r.state.profile.frameKnown).toEqual(['bamboo', 'star']);
  });

  it('看過就收掉紅點；沒有的時候回傳同一個 state', () => {
    const r = announceFrames(withLord(10)).state;
    const seen = markFramesSeen(r);
    expect(freshFrameIds(seen)).toEqual([]);
    expect(seen.profile.frameKnown).toEqual(['bamboo']);
    expect(markFramesSeen(seen)).toBe(seen);
  });

  it('存檔裡記著還沒看過、其實沒拿到的框：不亮紅點', () => {
    const s = fresh();
    const odd = { ...s, profile: { ...s.profile, frameFresh: ['crown', 'whatever'] } };
    expect(freshFrameIds(odd)).toEqual([]);
  });

  it('通知的字', () => {
    expect(frameToastText([])).toBe('');
    expect(frameToastText(['竹葉框'], 30)).toBe(
      '拿到新頭像框「竹葉框」，骨頭幣 +30\n到城主名片點頭像換上',
    );
    expect(frameToastText(['甲', '乙', '丙', '丁'], 5)).toContain(
      '拿到新頭像框「甲」「乙」「丙」等 4 個，骨頭幣 +5',
    );
    expect(joinToasts('', '')).toBe('');
    expect(joinToasts('稱號\n去換', '')).toBe('稱號\n去換');
    expect(joinToasts('', '框\n去換')).toBe('框\n去換');
    expect(joinToasts('稱號\n去換', '框\n去換')).toBe('稱號\n框');
  });

  it('存檔：存得回來，舊存檔沒有就是空的，怪東西濾掉', () => {
    const r = announceFrames(withLord(10)).state;
    const back = deserialize(serialize(r, 0), 0).state.profile;
    expect(back.frameKnown).toEqual(['bamboo']);
    expect(back.frameFresh).toEqual(['bamboo']);
    const file = JSON.parse(serialize(r, 0));
    delete file.state.profile.frameKnown;
    delete file.state.profile.frameFresh;
    expect(deserialize(JSON.stringify(file), 0).state.profile).toMatchObject({
      frameKnown: [],
      frameFresh: [],
    });
    expect(sanitizeProfile({ frameKnown: ['star', 'BAD ID', 3, 'star'] }).frameKnown).toEqual([
      'star',
    ]);
    expect(sanitizeProfile({ frameFresh: 'star' }).frameFresh).toEqual([]);
  });
});
