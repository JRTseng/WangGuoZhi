import { describe, expect, it } from 'vitest';
import { DOGS } from '../data/dogs';
import { REGIONS } from '../data/regions';
import { createInitialState } from '../state/gameState';
import { BOND_NEED } from './bond';
import {
  DEFAULT_PROFILE_NAME,
  PROFILE_NAME_MAX,
  bondSummary,
  cleanName,
  profileName,
  profileStats,
  sanitizeProfile,
  setProfileName,
  topPartner,
} from './profile';
import { deserialize, serialize } from './save';

const fresh = () => createInitialState(0);
const stat = (s: ReturnType<typeof fresh>, id: string) => profileStats(s).find((x) => x.id === id)!;

describe('城主名字', () => {
  it('去掉前後空白、換行與控制字元', () => {
    expect(cleanName('  阿明  ')).toBe('阿明');
    expect(cleanName('阿\n明\t城主')).toBe('阿 明 城主');
    expect(cleanName('\u0000\u0007')).toBe('');
    expect(cleanName('   ')).toBe('');
  });

  it('最多八個字，表情符號算一個字', () => {
    expect(cleanName('一二三四五六七八九十')).toBe('一二三四五六七八');
    expect(Array.from(cleanName('🐶🐶🐶🐶🐶🐶🐶🐶🐶🐶'))).toHaveLength(PROFILE_NAME_MAX);
    // 切到第八個字剛好是空白，尾巴的空白也要拿掉
    expect(cleanName('一二三四五六七 九')).toBe('一二三四五六七');
  });

  it('不是字串當成沒取', () => {
    expect(cleanName(undefined)).toBe('');
    expect(cleanName(123)).toBe('');
    expect(sanitizeProfile(null)).toEqual({
      name: '',
      title: '',
      known: [],
      fresh: [],
      paid: [],
      frame: '',
      frameKnown: [],
      frameFresh: [],
      avatar: '',
    });
    expect(sanitizeProfile({ name: 5 })).toEqual({
      name: '',
      title: '',
      known: [],
      fresh: [],
      paid: [],
      frame: '',
      frameKnown: [],
      frameFresh: [],
      avatar: '',
    });
    expect(sanitizeProfile({ name: '  大耳的主人  ' })).toMatchObject({
      name: '大耳的主人',
      title: '',
    });
  });

  it('沒取名字顯示預設，取了顯示取的', () => {
    const s = fresh();
    expect(profileName(s)).toBe(DEFAULT_PROFILE_NAME);
    const named = setProfileName(s, ' 阿明 ');
    expect(named.profile.name).toBe('阿明');
    expect(profileName(named)).toBe('阿明');
    expect(s.profile.name).toBe('');
  });

  it('名字沒變回傳同一個 state；清空回到預設', () => {
    const named = setProfileName(fresh(), '阿明');
    expect(setProfileName(named, '阿明 ')).toBe(named);
    const cleared = setProfileName(named, '   ');
    expect(cleared.profile.name).toBe('');
    expect(profileName(cleared)).toBe(DEFAULT_PROFILE_NAME);
  });

  it('存檔讀回來名字還在；舊存檔沒有這個欄位當成沒取', () => {
    const named = setProfileName(fresh(), '阿明');
    expect(deserialize(serialize(named, 0), 0).state.profile).toEqual({
      name: '阿明',
      title: '',
      known: [],
      fresh: [],
      paid: [],
      frame: '',
      frameKnown: [],
      frameFresh: [],
      avatar: '',
    });
    const file = JSON.parse(serialize(named, 0));
    delete file.state.profile;
    const old = deserialize(JSON.stringify(file), 0);
    expect(old.status).toBe('ok');
    expect(old.state.profile).toEqual({
      name: '',
      title: '',
      known: [],
      fresh: [],
      paid: [],
      frame: '',
      frameKnown: [],
      frameFresh: [],
      avatar: '',
    });
  });
});

describe('名片戰績', () => {
  it('一共十二格、id 不重複、每格都有字', () => {
    const list = profileStats(fresh());
    expect(list).toHaveLength(12);
    expect(new Set(list.map((x) => x.id)).size).toBe(12);
    for (const x of list) {
      expect(x.label).not.toBe('');
      expect(x.value).not.toBe('');
      expect(x.note).not.toBe('');
    }
  });

  it('新存檔：都是 0 或起始值', () => {
    const s = fresh();
    const total = REGIONS.reduce((n, r) => n + r.stages.length, 0);
    expect(stat(s, 'stages')).toMatchObject({ value: `0／${total} 關`, note: '打到第 1 章' });
    expect(stat(s, 'wins')).toMatchObject({ value: '0 場', note: '出征 0 場' });
    expect(stat(s, 'partners').value).toBe(`${s.owned.length}／${DOGS.length} 隻`);
    expect(stat(s, 'tower')).toMatchObject({ value: '—', note: '還沒爬過' });
    expect(stat(s, 'pulls').value).toBe('0 次');
    expect(stat(s, 'bond')).toMatchObject({ value: '合計 0 級', note: '滿級 0 隻' });
    expect(stat(s, 'whispers').value).toMatch(/^0／\d+ 句$/);
    expect(stat(s, 'gear').value).toMatch(/^0／\d+ 種$/);
    expect(stat(s, 'signin').value).toBe('0 天');
    expect(stat(s, 'rats').value).toBe('0 波');
  });

  it('主線：通關數只算真的關卡，全破寫十章全部通關', () => {
    const first = REGIONS[0].stages.map((x) => x.id);
    const s = { ...fresh(), cleared: [...first, 'not-a-stage'] };
    expect(stat(s, 'stages')).toMatchObject({
      value: `${first.length}／${REGIONS.reduce((n, r) => n + r.stages.length, 0)} 關`,
      note: '打到第 2 章',
    });
    const all = { ...fresh(), cleared: REGIONS.flatMap((r) => r.stages.map((x) => x.id)) };
    expect(stat(all, 'stages').note).toBe('十章全部通關');
  });

  it('勝場、出征場數、召募、簽到、老鼠幫、登天塔跟著存檔', () => {
    const base = fresh();
    const s = {
      ...base,
      nextExpeditionNo: 1235,
      quests: { ...base.quests, wins: 1000 },
      gacha: { pulls: 42, sinceSSR: 0 },
      signin: { ...base.signin, count: 9, streak: 3 },
      rats: { day: '', wins: 2, total: 17 },
      tower: { ...base.tower, floor: 12, best: 30 },
    };
    expect(stat(s, 'wins')).toMatchObject({ value: '1,000 場', note: '出征 1,234 場' });
    expect(stat(s, 'pulls').value).toBe('42 次');
    expect(stat(s, 'signin')).toMatchObject({ value: '9 天', note: '連續第 3 天' });
    expect(stat(s, 'rats')).toMatchObject({ value: '17 波', note: '今天 2 波' });
    expect(stat(s, 'tower')).toMatchObject({ value: '第 30 層', note: '這週第 12 層' });
  });

  it('出征場數不會比勝場少（自動出征等沒算進編號的情況）', () => {
    const base = fresh();
    const s = { ...base, nextExpeditionNo: 3, quests: { ...base.quests, wins: 10 } };
    expect(stat(s, 'wins').note).toBe('出征 10 場');
  });

  it('最高等級的夥伴', () => {
    const s = fresh();
    const [a, b] = s.owned;
    const leveled = {
      ...s,
      dogs: { ...s.dogs, [b]: { ...s.dogs[b], level: 37 }, [a]: { ...s.dogs[a], level: 12 } },
    };
    const top = topPartner(leveled)!;
    expect(top).toMatchObject({ id: b, level: 37 });
    expect(stat(leveled, 'top')).toMatchObject({ value: 'Lv.37', note: top.name });
    expect(topPartner({ owned: [], dogs: {} })).toBeNull();
  });

  it('好感度：合計幾級、滿級幾隻，只算有的夥伴', () => {
    const s = fresh();
    const [a, b] = s.owned;
    const max = BOND_NEED[BOND_NEED.length - 1];
    const bonded = {
      ...s,
      bond: { ...s.bond, points: { [a]: max, [b]: BOND_NEED[2], 'not-owned': max } },
    };
    expect(bondSummary(bonded)).toEqual({ maxed: 1, levels: BOND_NEED.length - 1 + 2 });
    expect(stat(bonded, 'bond')).toMatchObject({
      value: `合計 ${BOND_NEED.length + 1} 級`,
      note: '滿級 1 隻',
    });
  });

  it('夥伴分陣營數、SSR 數、裝備種類與升星', () => {
    const s = fresh();
    const ssr = DOGS.filter((d) => d.rarity === 'SSR').slice(0, 2);
    const cat = DOGS.find((d) => d.faction === 'cat')!;
    const more = {
      ...s,
      owned: [...new Set([...s.owned, ...ssr.map((d) => d.id), cat.id])],
      gearStars: { x: 2, y: 3, z: 0 },
    };
    const partners = stat(more, 'partners');
    expect(partners.value).toBe(`${more.owned.length}／${DOGS.length} 隻`);
    expect(partners.note).toContain('喵國');
    expect(stat(more, 'pulls').note).toMatch(/^\d+ 隻 SSR$/);
    expect(stat(more, 'gear').note).toBe('升星合計 5 星');
  });
});
