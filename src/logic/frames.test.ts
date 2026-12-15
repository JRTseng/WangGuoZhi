import { describe, expect, it } from 'vitest';
import { REGIONS } from '../data/regions';
import { createInitialState } from '../state/gameState';
import { BOND_NEED } from './bond';
import {
  DEFAULT_FRAME,
  FRAMES,
  chosenFrameId,
  findFrame,
  frameCount,
  frameUnlocked,
  frameViews,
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
