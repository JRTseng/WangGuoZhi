import { describe, expect, it } from 'vitest';
import { DOGS, factionOf } from '../data/dogs';
import { createInitialState } from '../state/gameState';
import {
  AVATAR_PAGE_SIZE,
  avatarChosenPage,
  avatarDog,
  avatarFilterOf,
  avatarFilterTabs,
  avatarPage,
  avatarPageCount,
  avatarViews,
  chosenAvatarId,
  setProfileAvatar,
} from './avatar';
import { sanitizeProfile } from './profile';
import { deserialize, serialize } from './save';

const fresh = () => createInitialState(0);
const withAvatar = (avatar: string) => {
  const s = fresh();
  return { ...s, profile: { ...s.profile, avatar } };
};

describe('自選頭像', () => {
  it('新存檔沒挑：頭像是主頁夥伴', () => {
    const s = fresh();
    expect(s.profile.avatar).toBe('');
    expect(chosenAvatarId(s)).toBe('');
    expect(avatarDog(s).id).toBe(s.lobbyDogId);
  });

  it('挑了自己有的夥伴就換，主頁夥伴不動', () => {
    const s = fresh();
    const other = s.owned.find((id) => id !== s.lobbyDogId)!;
    const next = setProfileAvatar(s, other);
    expect(next.profile.avatar).toBe(other);
    expect(avatarDog(next).id).toBe(other);
    expect(next.lobbyDogId).toBe(s.lobbyDogId);
    // 一樣的不會產生新 state
    expect(setProfileAvatar(next, other)).toBe(next);
    // 換回跟著主頁
    const back = setProfileAvatar(next, '');
    expect(back.profile.avatar).toBe('');
    expect(avatarDog(back).id).toBe(s.lobbyDogId);
    expect(setProfileAvatar(back, '')).toBe(back);
  });

  it('沒有的夥伴、認不得的 id 換不上', () => {
    const s = fresh();
    const missing = DOGS.find((d) => !s.owned.includes(d.id))!.id;
    expect(setProfileAvatar(s, missing)).toBe(s);
    expect(setProfileAvatar(s, 'nope')).toBe(s);
  });

  it('存檔裡掛著其實沒有的夥伴：照主頁夥伴畫', () => {
    const missing = DOGS.find((d) => !fresh().owned.includes(d.id))!.id;
    for (const id of [missing, 'nope']) {
      const s = withAvatar(id);
      expect(chosenAvatarId(s)).toBe('');
      expect(avatarDog(s).id).toBe(s.lobbyDogId);
    }
  });

  it('清單：第一格跟著主頁，後面是自己有的，稀有度高的在前', () => {
    const s = { ...fresh(), owned: DOGS.map((d) => d.id) };
    const views = avatarViews(s);
    expect(views).toHaveLength(DOGS.length + 1);
    expect(views[0]).toMatchObject({ id: '', name: '跟著主頁', chosen: true });
    expect(views[0].dog.id).toBe(s.lobbyDogId);
    expect(new Set(views.map((v) => v.id)).size).toBe(views.length);
    const order = ['SSR', 'SR', 'R', 'N'];
    const ranks = views.slice(1).map((v) => order.indexOf(v.dog.rarity ?? 'N'));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    // 新存檔只列自己有的
    expect(
      avatarViews(fresh())
        .map((v) => v.id)
        .slice(1)
        .sort(),
    ).toEqual([...fresh().owned].sort());
  });

  it('清單：挑了的那一格標起來，只有一格', () => {
    const s = fresh();
    const next = setProfileAvatar(s, s.owned[1]);
    expect(
      avatarViews(next)
        .filter((v) => v.chosen)
        .map((v) => v.id),
    ).toEqual([s.owned[1]]);
  });

  it('分頁：一頁 24 格，頁數超出範圍夾回來，先翻到用著的那一頁', () => {
    expect(avatarPageCount(0)).toBe(1);
    expect(avatarPageCount(AVATAR_PAGE_SIZE)).toBe(1);
    expect(avatarPageCount(AVATAR_PAGE_SIZE + 1)).toBe(2);
    const all = { ...fresh(), owned: DOGS.map((d) => d.id) };
    const views = avatarViews(all);
    const pages = avatarPageCount(views.length);
    expect(pages).toBe(Math.ceil((DOGS.length + 1) / AVATAR_PAGE_SIZE));
    expect(avatarPage(views, 0).items).toHaveLength(AVATAR_PAGE_SIZE);
    expect(avatarPage(views, 99).page).toBe(pages - 1);
    expect(avatarPage(views, -3).page).toBe(0);
    expect(avatarPage(views, Number.NaN).page).toBe(0);
    const seen = Array.from({ length: pages }, (_, p) => avatarPage(views, p).items).flat();
    expect(seen).toEqual(views);
    const last = views[views.length - 1];
    const picked = avatarViews(setProfileAvatar(all, last.id));
    expect(avatarChosenPage(picked)).toBe(pages - 1);
    expect(avatarChosenPage(views)).toBe(0);
  });
});

describe('換頭像的陣營篩選（T065）', () => {
  const dogs = DOGS.filter((d) => factionOf(d) === 'dog').map((d) => d.id);
  const cats = DOGS.filter((d) => factionOf(d) === 'cat').map((d) => d.id);

  it('只有一個陣營的夥伴：沒有篩選那一排', () => {
    expect(avatarFilterTabs(fresh())).toEqual([]);
    expect(avatarFilterTabs({ owned: dogs })).toEqual([]);
    expect(avatarFilterTabs({ owned: cats })).toEqual([]);
    expect(avatarFilterTabs({ owned: [] })).toEqual([]);
  });

  it('兩個陣營都有：全部／汪國／喵國三顆，寫著各有幾隻', () => {
    const owned = [...dogs.slice(0, 3), ...cats.slice(0, 2), 'nope', dogs[0]];
    expect(avatarFilterTabs({ owned })).toEqual([
      { id: 'all', label: '全部 5', count: 5 },
      { id: 'dog', label: '汪國 3', count: 3 },
      { id: 'cat', label: '喵國 2', count: 2 },
    ]);
  });

  it('篩了只留那個陣營，第一格「跟著主頁」都在，順序不變', () => {
    const s = { ...fresh(), owned: DOGS.map((d) => d.id) };
    const all = avatarViews(s);
    expect(avatarViews(s, 'all')).toEqual(all);
    for (const f of ['dog', 'cat'] as const) {
      const views = avatarViews(s, f);
      expect(views[0]).toMatchObject({ id: '', name: '跟著主頁' });
      expect(views.slice(1).every((v) => factionOf(v.dog) === f)).toBe(true);
      expect(views.slice(1)).toEqual(all.slice(1).filter((v) => factionOf(v.dog) === f));
    }
    expect(avatarViews(s, 'dog').length + avatarViews(s, 'cat').length).toBe(all.length + 1);
  });

  it('用著的那隻被篩掉時沒有任何一格標著，翻到第一頁', () => {
    const s = setProfileAvatar({ ...fresh(), owned: DOGS.map((d) => d.id) }, cats[0]);
    const views = avatarViews(s, 'dog');
    expect(views.some((v) => v.chosen)).toBe(false);
    expect(avatarChosenPage(views)).toBe(0);
    expect(
      avatarViews(s, 'cat')
        .filter((v) => v.chosen)
        .map((v) => v.id),
    ).toEqual([cats[0]]);
  });

  it('不能用的篩選當成全部', () => {
    const both = { owned: [dogs[0], cats[0]] };
    expect(avatarFilterOf(both, 'cat')).toBe('cat');
    expect(avatarFilterOf(both, 'dog')).toBe('dog');
    expect(avatarFilterOf(both, 'all')).toBe('all');
    expect(avatarFilterOf(both, 'bird')).toBe('all');
    expect(avatarFilterOf(both, undefined)).toBe('all');
    expect(avatarFilterOf({ owned: dogs }, 'cat')).toBe('all');
  });
});

describe('存檔', () => {
  it('舊存檔沒有 avatar 也讀得進來', () => {
    expect(sanitizeProfile({ name: '阿明' }).avatar).toBe('');
    expect(sanitizeProfile(undefined).avatar).toBe('');
  });

  it('怪東西擋掉', () => {
    for (const bad of [3, null, {}, 'a b', '<x>', 'x'.repeat(40)]) {
      expect(sanitizeProfile({ avatar: bad }).avatar).toBe('');
    }
    expect(sanitizeProfile({ avatar: 'daer' }).avatar).toBe('daer');
  });

  it('存了再讀還在', () => {
    const s = fresh();
    const next = setProfileAvatar(s, s.owned[1]);
    expect(deserialize(serialize(next, 0), 0).state.profile.avatar).toBe(s.owned[1]);
  });
});
