import { describe, expect, it } from 'vitest';
import { DOGS } from '../data/dogs';
import { REGIONS } from '../data/regions';
import { setWorldWords } from '../data/worldText';
import { createInitialState } from '../state/gameState';
import { BOND_NEED } from './bond';
import { sanitizeProfile } from './profile';
import { deserialize, serialize } from './save';
import {
  TITLES,
  chosenTitleId,
  findTitle,
  setProfileTitle,
  shownTitle,
  announceTitles,
  freshTitleIds,
  markTitlesSeen,
  titleCount,
  titleToastText,
  titleUnlocked,
  titleViews,
} from './titles';

const fresh = () => createInitialState(0);
const withWins = (wins: number) => {
  const s = fresh();
  return { ...s, quests: { ...s.quests, wins } };
};

describe('稱號清單', () => {
  it('十五個、id 不重複、名字最多五個字', () => {
    expect(TITLES).toHaveLength(15);
    expect(new Set(TITLES.map((t) => t.id)).size).toBe(TITLES.length);
    for (const t of TITLES) {
      expect(Array.from(t.name).length).toBeLessThanOrEqual(5);
      expect(t.id).toMatch(/^[a-z0-9-]{1,24}$/);
      expect(t.goal).toBeGreaterThan(0);
    }
  });

  it('新存檔一個都還沒拿到', () => {
    const s = fresh();
    expect(titleCount(s)).toEqual({ owned: 0, total: 15 });
    for (const t of TITLES) expect(titleUnlocked(s, t.id)).toBe(false);
    expect(titleUnlocked(s, 'no-such')).toBe(false);
  });
});

describe('拿到稱號的條件', () => {
  it('勝場：10／100／500', () => {
    expect(titleUnlocked(withWins(9), 'win-10')).toBe(false);
    expect(titleUnlocked(withWins(10), 'win-10')).toBe(true);
    expect(titleUnlocked(withWins(499), 'win-500')).toBe(false);
    expect(titleCount(withWins(500)).owned).toBe(3);
  });

  it('主線：前三章、十章全部', () => {
    const s = fresh();
    const ids = REGIONS.flatMap((r) => r.stages.map((x) => x.id));
    const ch3 = REGIONS.slice(0, 3).reduce((n, r) => n + r.stages.length, 0);
    expect(titleUnlocked({ ...s, cleared: ids.slice(0, ch3 - 1) }, 'stage-3')).toBe(false);
    expect(titleUnlocked({ ...s, cleared: ids.slice(0, ch3) }, 'stage-3')).toBe(true);
    // 不是主線的關卡不算
    expect(titleUnlocked({ ...s, cleared: [...ids.slice(0, ch3 - 1), 'tower-1'] }, 'stage-3')).toBe(
      false,
    );
    expect(titleUnlocked({ ...s, cleared: ids }, 'stage-all')).toBe(true);
  });

  it('夥伴、登天塔、簽到、老鼠幫', () => {
    const s = fresh();
    const all = DOGS.map((d) => d.id);
    expect(titleUnlocked({ ...s, owned: all.slice(0, 20) }, 'partner-20')).toBe(true);
    expect(titleUnlocked({ ...s, owned: all.slice(0, 49) }, 'partner-50')).toBe(false);
    expect(titleUnlocked({ ...s, tower: { ...s.tower, best: 30 } }, 'tower-30')).toBe(true);
    expect(titleUnlocked({ ...s, tower: { ...s.tower, best: 99 } }, 'tower-100')).toBe(false);
    expect(titleUnlocked({ ...s, signin: { ...s.signin, count: 14 } }, 'signin-14')).toBe(true);
    expect(titleUnlocked({ ...s, rats: { ...s.rats, total: 10 } }, 'rats-10')).toBe(true);
  });

  it('好感度：合計 50 級、有一位滿級', () => {
    const s = fresh();
    const max = BOND_NEED.reduce((n, x) => n + x, 0);
    const one = { ...s, bond: { ...s.bond, points: { [s.owned[0]]: max } } };
    expect(titleUnlocked(one, 'bond-max')).toBe(true);
    expect(titleUnlocked(one, 'bond-50')).toBe(false);
    const owned = DOGS.slice(0, 5).map((d) => d.id);
    const five = {
      ...s,
      owned,
      bond: { ...s.bond, points: Object.fromEntries(owned.map((id) => [id, max])) },
    };
    expect(titleUnlocked(five, 'bond-50')).toBe(true);
    // 沒有的夥伴不算
    const ghost = { ...s, owned: [], bond: { ...s.bond, points: { [DOGS[0].id]: max } } };
    expect(titleUnlocked(ghost, 'bond-max')).toBe(false);
  });
});

describe('換稱號', () => {
  it('沒挑照城主等級的稱號', () => {
    const s = fresh();
    expect(shownTitle(s)).toBe('小城主');
    expect(shownTitle({ ...s, lord: { level: 20, exp: 0 } })).toBe('太守');
    expect(chosenTitleId(s)).toBe('');
  });

  it('拿到的才能掛，掛了就顯示它', () => {
    const s = withWins(10);
    expect(setProfileTitle(s, 'win-100')).toBe(s);
    expect(setProfileTitle(s, 'no-such')).toBe(s);
    const next = setProfileTitle(s, 'win-10');
    expect(next.profile.title).toBe('win-10');
    expect(shownTitle(next)).toBe('初出茅廬');
    expect(setProfileTitle(next, 'win-10')).toBe(next);
    // 換回照城主等級
    const back = setProfileTitle(next, '');
    expect(back.profile.title).toBe('');
    expect(shownTitle(back)).toBe('小城主');
    // 名字不受影響
    expect(
      setProfileTitle({ ...s, profile: { ...s.profile, name: '阿明' } }, 'win-10').profile,
    ).toMatchObject({
      name: '阿明',
      title: 'win-10',
    });
  });

  it('存檔裡掛著其實沒拿到的稱號：照城主等級顯示', () => {
    const s = { ...fresh(), profile: { ...fresh().profile, title: 'win-500' } };
    expect(chosenTitleId(s)).toBe('');
    expect(shownTitle(s)).toBe('小城主');
    expect(titleViews(s)[0].chosen).toBe(true);
  });

  it('清單：第一格照城主等級，進度最多到目標', () => {
    const s = setProfileTitle(withWins(120), 'win-100');
    const views = titleViews(s);
    expect(views).toHaveLength(16);
    expect(views[0]).toMatchObject({ id: '', name: '小城主', unlocked: true, chosen: false });
    expect(views.find((v) => v.id === 'win-100')).toMatchObject({
      unlocked: true,
      chosen: true,
      progress: 100,
      goal: 100,
    });
    expect(views.find((v) => v.id === 'win-500')).toMatchObject({
      unlocked: false,
      progress: 120,
      goal: 500,
    });
    expect(views.filter((v) => v.chosen)).toHaveLength(1);
  });

  it('喵國的城主稱號跟著換說法，自選稱號不變', () => {
    const s = { ...withWins(10), lord: { level: 60, exp: 0 } };
    setWorldWords('cat');
    try {
      expect(shownTitle(s)).toBe('喵王');
      expect(shownTitle(setProfileTitle(s, 'win-10'))).toBe('初出茅廬');
    } finally {
      setWorldWords('dog');
    }
  });
});

describe('稱號的存檔', () => {
  it('存了讀回來還在', () => {
    const s = setProfileTitle(withWins(10), 'win-10');
    expect(deserialize(serialize(s, 0), 0).state.profile).toMatchObject({
      name: '',
      title: 'win-10',
    });
  });

  it('怪東西當成沒挑；舊存檔沒有 title 也讀得進來', () => {
    expect(sanitizeProfile({ name: '阿明' })).toMatchObject({ name: '阿明', title: '' });
    expect(sanitizeProfile({ name: '阿明', title: 7 })).toMatchObject({ name: '阿明', title: '' });
    expect(sanitizeProfile({ title: '<b>壞</b>' })).toMatchObject({ name: '', title: '' });
    expect(sanitizeProfile({ title: 'win-10' })).toMatchObject({ name: '', title: 'win-10' });
    expect(findTitle('win-10')?.name).toBe('初出茅廬');
  });
});

describe('拿到新稱號的通知（T060）', () => {
  it('新存檔沒有東西要通知，回傳同一個 state', () => {
    const s = fresh();
    const r = announceTitles(s);
    expect(r.names).toEqual([]);
    expect(r.state).toBe(s);
    expect(freshTitleIds(s)).toEqual([]);
    expect(markTitlesSeen(s)).toBe(s);
  });

  it('拿到了還沒通知過的：通知一次，記成還沒看過；再呼叫就沒有了', () => {
    const r = announceTitles(withWins(120));
    expect(r.names).toEqual(['初出茅廬', '百戰老將']);
    expect(r.state.profile.known).toEqual(['win-10', 'win-100']);
    expect(freshTitleIds(r.state)).toEqual(['win-10', 'win-100']);
    const again = announceTitles(r.state);
    expect(again.names).toEqual([]);
    expect(again.state).toBe(r.state);
  });

  it('看過以後紅點收掉，之後再拿到新的只通知新的', () => {
    const seen = markTitlesSeen(announceTitles(withWins(120)).state);
    expect(freshTitleIds(seen)).toEqual([]);
    expect(seen.profile.known).toEqual(['win-10', 'win-100']);
    const more = announceTitles({ ...seen, quests: { ...seen.quests, wins: 500 } });
    expect(more.names).toEqual(['常勝將軍']);
    expect(freshTitleIds(more.state)).toEqual(['win-500']);
  });

  it('清單上剛拿到的標「新」，看過就不標', () => {
    const r = announceTitles(withWins(10)).state;
    const views = titleViews(r);
    expect(views.filter((v) => v.fresh).map((v) => v.id)).toEqual(['win-10']);
    expect(titleViews(markTitlesSeen(r)).some((v) => v.fresh)).toBe(false);
  });

  it('存檔裡寫著還沒看過、其實沒拿到或認不得的不算', () => {
    const s = fresh();
    const odd = { ...s, profile: { ...s.profile, fresh: ['win-500', 'nope'] } };
    expect(freshTitleIds(odd)).toEqual([]);
  });

  it('通知的那句話：三個以內全列，再多寫等 N 個', () => {
    expect(titleToastText([])).toBe('');
    expect(titleToastText(['百戰老將'])).toBe('拿到新稱號「百戰老將」\n到城主名片「換稱號」掛上');
    expect(titleToastText(['甲', '乙', '丙'])).toContain('拿到新稱號「甲」「乙」「丙」\n');
    expect(titleToastText(['甲', '乙', '丙', '丁', '戊'])).toContain(
      '拿到新稱號「甲」「乙」「丙」等 5 個',
    );
  });

  it('稱號賀禮（T061）：每個稱號都有骨頭幣，拿到時入袋一次', () => {
    for (const t of TITLES) expect(t.bones).toBeGreaterThan(0);
    const s = withWins(120);
    const r = announceTitles(s);
    expect(r.bones).toBe(70);
    expect(r.state.resources.bones).toBe(s.resources.bones + 70);
    expect(r.state.profile.paid).toEqual(['win-10', 'win-100']);
    const again = announceTitles(r.state);
    expect(again.bones).toBe(0);
    expect(again.state).toBe(r.state);
    expect(
      titleViews(s)
        .map((v) => v.bones)
        .slice(0, 3),
    ).toEqual([0, 20, 50]);
  });

  it('稱號賀禮：以前就通知過的稱號補發賀禮，但不再通知一次', () => {
    const s = withWins(120);
    const old = { ...s, profile: { ...s.profile, known: ['win-10', 'win-100'] } };
    const r = announceTitles(old);
    expect(r.names).toEqual([]);
    expect(r.bones).toBe(70);
    expect(r.state.profile.fresh).toEqual([]);
    expect(r.state.profile.paid).toEqual(['win-10', 'win-100']);
    expect(titleToastText(r.names, r.bones)).toBe('補發稱號賀禮，骨頭幣 +70');
    expect(titleToastText(['百戰老將'], 50)).toBe(
      '拿到新稱號「百戰老將」，骨頭幣 +50\n到城主名片「換稱號」掛上',
    );
  });

  it('存檔：paid 存得回來，怪東西濾掉', () => {
    expect(sanitizeProfile({ paid: ['win-10', 'win-10', 7, 'BAD ID'] }).paid).toEqual(['win-10']);
  });

  it('存檔：known／fresh 存得回來，舊存檔沒有就是空的，怪東西濾掉', () => {
    const r = announceTitles(withWins(10)).state;
    expect(deserialize(serialize(r, 0), 0).state.profile).toEqual({
      name: '',
      title: '',
      known: ['win-10'],
      fresh: ['win-10'],
      paid: ['win-10'],
      frame: '',
      frameKnown: [],
      frameFresh: [],
      avatar: '',
    });
    expect(sanitizeProfile({ name: '阿明', title: 'win-10' })).toEqual({
      name: '阿明',
      title: 'win-10',
      known: [],
      fresh: [],
      paid: [],
      frame: '',
      frameKnown: [],
      frameFresh: [],
      avatar: '',
    });
    expect(sanitizeProfile({ known: ['win-10', 'win-10', 5, 'BAD ID'], fresh: 'x' })).toMatchObject(
      {
        known: ['win-10'],
        fresh: [],
      },
    );
  });
});
