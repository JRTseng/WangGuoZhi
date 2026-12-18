import { DOGS, type DogData, type DogRarity, type Faction, factionOf, findDog } from '../data/dogs';
import type { GameState } from '../state/gameState';

/**
 * 自選頭像（T064）：城主名片與主頁帳號卡的頭像原本固定是主頁夥伴，
 * 現在可以在名片上從自己有的夥伴裡挑一隻當頭像；沒挑就照舊跟著主頁夥伴。
 * 全部是純函式；存檔只多一個 `profile.avatar`（夥伴 id，空字串是跟著主頁夥伴）。
 * 頭像只是外觀，不影響攻防，也不會動到主頁站著的那一隻。
 */
type AvatarFields = Pick<GameState, 'owned' | 'lobbyDogId' | 'profile'>;

/** 選頭像的視窗一頁幾格（一列 8 格、3 列） */
export const AVATAR_COLS = 8;
export const AVATAR_PAGE_SIZE = 24;

const RARITY_ORDER: Readonly<Record<DogRarity, number>> = { SSR: 0, SR: 1, R: 2, N: 3 };

/** 自己挑的頭像 id；沒挑、認不得或其實沒有這隻都回傳空字串（跟著主頁夥伴） */
export function chosenAvatarId(state: AvatarFields): string {
  const id = state.profile.avatar;
  return id && state.owned.includes(id) && findDog(id) ? id : '';
}

/** 畫面上要畫的頭像是哪一隻：畫頭像一律用它 */
export function avatarDog(state: AvatarFields): DogData {
  return findDog(chosenAvatarId(state) || state.lobbyDogId) ?? DOGS[0];
}

/** 選頭像清單上的一格 */
export interface AvatarView {
  /** 夥伴 id；第一格「跟著主頁」是空字串 */
  id: string;
  /** 格子下面的字：夥伴名字，第一格是「跟著主頁」 */
  name: string;
  /** 這一格要畫哪一隻（第一格畫現在的主頁夥伴） */
  dog: DogData;
  /** 現在用的是不是這一格 */
  chosen: boolean;
}

/** 選頭像清單的篩選（T065）：全部、只看汪國、只看喵國；只在這次打開視窗時有用，不進存檔 */
export type AvatarFilter = 'all' | Faction;

/** 篩選那一排的一顆按鈕 */
export interface AvatarFilterTab {
  id: AvatarFilter;
  /** 按鈕上的字，例如「汪國 12」 */
  label: string;
  /** 這個篩選下有幾隻夥伴（不含第一格「跟著主頁」） */
  count: number;
}

const FILTER_NAMES: readonly { id: AvatarFilter; name: string }[] = [
  { id: 'all', name: '全部' },
  { id: 'dog', name: '汪國' },
  { id: 'cat', name: '喵國' },
];

/**
 * 篩選那一排有哪幾顆按鈕。只有一個陣營的夥伴時回傳空陣列（不用篩，畫面就不畫這一排）；
 * 兩個陣營的夥伴都有才是「全部／汪國／喵國」三顆。
 */
export function avatarFilterTabs(state: Pick<AvatarFields, 'owned'>): AvatarFilterTab[] {
  const count: Record<AvatarFilter, number> = { all: 0, dog: 0, cat: 0 };
  for (const id of new Set(state.owned)) {
    const dog = findDog(id);
    if (!dog) continue;
    count.all++;
    count[factionOf(dog)]++;
  }
  if (count.dog === 0 || count.cat === 0) return [];
  return FILTER_NAMES.map(({ id, name }) => ({
    id,
    label: `${name} ${count[id]}`,
    count: count[id],
  }));
}

/** 這個篩選現在能不能用；不能用（例如只有一個陣營的夥伴、認不得的值）就當成「全部」 */
export function avatarFilterOf(state: Pick<AvatarFields, 'owned'>, filter: unknown): AvatarFilter {
  return avatarFilterTabs(state).find((t) => t.id === filter)?.id ?? 'all';
}

/**
 * 選頭像的清單：第一格固定是「跟著主頁」，後面是自己有的夥伴，稀有度高的在前、同稀有度照圖鑑順序。
 * 給了篩選就只留那個陣營的夥伴，第一格「跟著主頁」不管怎麼篩都在。
 */
export function avatarViews(state: AvatarFields, filter: AvatarFilter = 'all'): AvatarView[] {
  const chosen = chosenAvatarId(state);
  const owned = new Set(state.owned);
  const dogs = DOGS.map((dog, index) => ({ dog, index }))
    .filter((d) => owned.has(d.dog.id) && (filter === 'all' || factionOf(d.dog) === filter))
    .sort(
      (a, b) =>
        RARITY_ORDER[a.dog.rarity ?? 'N'] - RARITY_ORDER[b.dog.rarity ?? 'N'] || a.index - b.index,
    );
  return [
    {
      id: '',
      name: '跟著主頁',
      dog: findDog(state.lobbyDogId) ?? DOGS[0],
      chosen: chosen === '',
    },
    ...dogs.map(({ dog }) => ({ id: dog.id, name: dog.name, dog, chosen: chosen === dog.id })),
  ];
}

/** 清單一共幾頁（至少一頁） */
export function avatarPageCount(total: number): number {
  return Math.max(1, Math.ceil(total / AVATAR_PAGE_SIZE));
}

/** 第 page 頁（從 0 算）的那幾格；頁數超出範圍就夾回來 */
export function avatarPage<T>(views: readonly T[], page: number): { page: number; items: T[] } {
  const p = Math.max(0, Math.min(avatarPageCount(views.length) - 1, Math.floor(page) || 0));
  return { page: p, items: views.slice(p * AVATAR_PAGE_SIZE, (p + 1) * AVATAR_PAGE_SIZE) };
}

/** 現在用的那一格在第幾頁（打開視窗時先翻到那一頁） */
export function avatarChosenPage(views: readonly AvatarView[]): number {
  const i = views.findIndex((v) => v.chosen);
  return i < 0 ? 0 : Math.floor(i / AVATAR_PAGE_SIZE);
}

/** 換頭像；空字串是跟著主頁夥伴。沒有這隻或和現在一樣就回傳同一個 state */
export function setProfileAvatar<S extends AvatarFields>(state: S, id: string): S {
  if (id !== '' && !(state.owned.includes(id) && findDog(id))) return state;
  if (id === state.profile.avatar) return state;
  return { ...state, profile: { ...state.profile, avatar: id } };
}
