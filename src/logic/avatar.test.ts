import { describe, expect, it } from 'vitest';
import { DOGS } from '../data/dogs';
import { createInitialState } from '../state/gameState';
import {
  AVATAR_PAGE_SIZE,
  avatarChosenPage,
  avatarDog,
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
