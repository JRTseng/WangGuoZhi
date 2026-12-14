import { REGIONS } from '../data/regions';
import type { GameState } from '../state/gameState';
import { BOND_MAX_LEVEL, bondLevel, whisperTotal } from './bond';
import { codexPageCount } from './codex';
import { lordTitle } from './lord';

/**
 * 自選稱號（T059）：玩到一定程度會拿到稱號，在城主名片上挑一個掛著，
 * 主頁帳號卡、設定面板、名片都顯示它。沒挑（或挑的那個不算數）就照城主等級的稱號。
 * 全部是純函式；拿到了沒從現有存檔算，存檔只多一個 `profile.title`（稱號 id），
 * 以及通知用的 `profile.known`／`profile.fresh`（T060）。
 * 稱號只是顯示用，不影響攻防。條件數字都是暫定。
 * 稱號賀禮（T061）：每個稱號拿到時送一次骨頭幣（`bones`），發過的記在 `profile.paid`。
 */
export interface TitleDef {
  id: string;
  /** 稱號（最多五個字，帳號卡才放得下） */
  name: string;
  /** 怎麼拿到，例：「打贏 100 場」 */
  hint: string;
  /** 條件要到多少 */
  goal: number;
  /** 現在的進度（可以超過 goal） */
  progress: (state: TitleFields) => number;
  /** 拿到時送的骨頭幣（T061 稱號賀禮，暫定） */
  bones: number;
}

type TitleFields = Pick<
  GameState,
  | 'cleared'
  | 'quests'
  | 'owned'
  | 'tower'
  | 'bond'
  | 'gear'
  | 'gearStars'
  | 'signin'
  | 'rats'
  | 'redeemedCodes'
>;

const STAGE_IDS = new Set(REGIONS.flatMap((r) => r.stages.map((s) => s.id)));
const STAGE_TOTAL = STAGE_IDS.size;
/** 前三章一共幾關 */
const STAGE_CH3 = REGIONS.slice(0, 3).reduce((n, r) => n + r.stages.length, 0);

const clearedCount = (s: TitleFields): number => s.cleared.filter((id) => STAGE_IDS.has(id)).length;
const bondLevels = (s: TitleFields): number[] =>
  s.owned.map((id) => bondLevel(s.bond.points[id] ?? 0));

export const TITLES: readonly TitleDef[] = [
  {
    id: 'win-10',
    name: '初出茅廬',
    hint: '打贏 10 場',
    goal: 10,
    progress: (s) => s.quests.wins,
    bones: 20,
  },
  {
    id: 'win-100',
    name: '百戰老將',
    hint: '打贏 100 場',
    goal: 100,
    progress: (s) => s.quests.wins,
    bones: 50,
  },
  {
    id: 'win-500',
    name: '常勝將軍',
    hint: '打贏 500 場',
    goal: 500,
    progress: (s) => s.quests.wins,
    bones: 120,
  },
  {
    id: 'stage-3',
    name: '開疆闢土',
    hint: '通關前三章',
    goal: STAGE_CH3,
    progress: clearedCount,
    bones: 30,
  },
  {
    id: 'stage-all',
    name: '一統天下',
    hint: '十章全部通關',
    goal: STAGE_TOTAL,
    progress: clearedCount,
    bones: 150,
  },
  {
    id: 'partner-20',
    name: '慧眼伯樂',
    hint: '夥伴 20 隻',
    goal: 20,
    progress: (s) => s.owned.length,
    bones: 30,
  },
  {
    id: 'partner-50',
    name: '萬獸之友',
    hint: '夥伴 50 隻',
    goal: 50,
    progress: (s) => s.owned.length,
    bones: 80,
  },
  {
    id: 'tower-30',
    name: '登高望遠',
    hint: '登天塔爬到第 30 層',
    goal: 30,
    progress: (s) => s.tower.best,
    bones: 40,
  },
  {
    id: 'tower-100',
    name: '摘星手',
    hint: '登天塔爬到第 100 層',
    goal: 100,
    progress: (s) => s.tower.best,
    bones: 150,
  },
  {
    id: 'bond-50',
    name: '摸摸大師',
    hint: '好感度合計 50 級',
    goal: 50,
    progress: (s) => bondLevels(s).reduce((n, lv) => n + lv, 0),
    bones: 40,
  },
  {
    id: 'bond-max',
    name: '知心好友',
    hint: '一位夥伴好感度滿級',
    goal: 1,
    progress: (s) => bondLevels(s).filter((lv) => lv >= BOND_MAX_LEVEL).length,
    bones: 60,
  },
  {
    id: 'whisper-30',
    name: '順風耳',
    hint: '聽過 30 句悄悄話',
    goal: 30,
    progress: (s) => whisperTotal(s).heard,
    bones: 40,
  },
  {
    id: 'gear-30',
    name: '收藏家',
    hint: '收集 30 種裝備',
    goal: 30,
    progress: (s) => codexPageCount(s, 'gear').owned,
    bones: 40,
  },
  {
    id: 'signin-14',
    name: '全勤寶寶',
    hint: '累計簽到 14 天',
    goal: 14,
    progress: (s) => s.signin.count,
    bones: 40,
  },
  {
    id: 'rats-10',
    name: '捕鼠高手',
    hint: '趕走老鼠幫 10 波',
    goal: 10,
    progress: (s) => s.rats.total,
    bones: 30,
  },
];

export function findTitle(id: string): TitleDef | undefined {
  return TITLES.find((t) => t.id === id);
}

/** 這個稱號拿到了沒 */
export function titleUnlocked(state: TitleFields, id: string): boolean {
  const t = findTitle(id);
  return !!t && t.progress(state) >= t.goal;
}

/** 稱號清單上的一格 */
export interface TitleView {
  id: string;
  name: string;
  hint: string;
  unlocked: boolean;
  /** 現在掛著的是不是這個 */
  chosen: boolean;
  /** 進度，最多到 goal */
  progress: number;
  goal: number;
  /** 剛拿到、玩家還沒打開清單看過（T060），畫面上標「新」 */
  fresh: boolean;
  /** 拿到時送的骨頭幣（T061）；「照城主等級」那一格是 0 */
  bones: number;
}

type ShownFields = TitleFields & Pick<GameState, 'profile' | 'lord'>;

/** 現在掛著的自選稱號 id；沒挑、認不得或其實還沒拿到都回傳空字串 */
export function chosenTitleId(state: ShownFields): string {
  const id = state.profile.title;
  return id && titleUnlocked(state, id) ? id : '';
}

/** 畫面上顯示的稱號：自己挑的，沒有就照城主等級 */
export function shownTitle(state: ShownFields): string {
  const t = findTitle(chosenTitleId(state));
  return t ? t.name : lordTitle(state.lord.level);
}

/** 稱號清單：第一格固定是「照城主等級」（id 是空字串），後面照 TITLES 的順序 */
export function titleViews(state: ShownFields): TitleView[] {
  const chosen = chosenTitleId(state);
  const fresh = new Set(freshTitleIds(state));
  return [
    {
      id: '',
      name: lordTitle(state.lord.level),
      hint: '跟著城主等級換',
      unlocked: true,
      chosen: chosen === '',
      progress: 1,
      goal: 1,
      fresh: false,
      bones: 0,
    },
    ...TITLES.map((t) => {
      const p = Math.max(0, Math.floor(t.progress(state)));
      return {
        id: t.id,
        name: t.name,
        hint: t.hint,
        unlocked: p >= t.goal,
        chosen: chosen === t.id,
        progress: Math.min(p, t.goal),
        goal: t.goal,
        fresh: fresh.has(t.id),
        bones: t.bones,
      };
    }),
  ];
}

/** 拿到幾個稱號（不含照城主等級那一格） */
export function titleCount(state: TitleFields): { owned: number; total: number } {
  return {
    owned: TITLES.filter((t) => t.progress(state) >= t.goal).length,
    total: TITLES.length,
  };
}

/** 換稱號；空字串是照城主等級。還沒拿到或和現在一樣就回傳同一個 state */
export function setProfileTitle<S extends ShownFields>(state: S, id: string): S {
  if (id !== '' && !titleUnlocked(state, id)) return state;
  if (id === state.profile.title) return state;
  return { ...state, profile: { ...state.profile, title: id } };
}

// ---- 拿到新稱號的通知（T060） ----

type NoticeFields = TitleFields & Pick<GameState, 'profile'>;
type AnnounceFields = NoticeFields & Pick<GameState, 'resources'>;

/** 剛拿到、還沒打開「換稱號」看過的稱號 id，照 TITLES 的順序；有的話名片入口亮紅點 */
export function freshTitleIds(state: NoticeFields): string[] {
  const fresh = new Set(state.profile.fresh);
  return TITLES.filter((t) => fresh.has(t.id) && t.progress(state) >= t.goal).map((t) => t.id);
}

/**
 * 回主頁時呼叫：找出拿到了但還沒通知過的稱號，記成「通知過」與「還沒看過」；
 * 拿到了但還沒發過賀禮的（T061），骨頭幣直接入袋、記成「發過」。
 * 兩件事分開記：T061 之前就通知過的稱號，這裡會補發賀禮但不再通知一次。
 * names 是這次要跳通知的稱號名字、bones 是這次入袋的骨頭幣；都沒有就回傳同一個 state。
 */
export function announceTitles<S extends AnnounceFields>(
  state: S,
): { state: S; names: string[]; bones: number } {
  const known = new Set(state.profile.known);
  const paid = new Set(state.profile.paid);
  const have = TITLES.filter((t) => t.progress(state) >= t.goal);
  const got = have.filter((t) => !known.has(t.id));
  const pay = have.filter((t) => !paid.has(t.id));
  if (got.length === 0 && pay.length === 0) return { state, names: [], bones: 0 };
  const ids = got.map((t) => t.id);
  const bones = pay.reduce((n, t) => n + t.bones, 0);
  return {
    state: {
      ...state,
      resources: { ...state.resources, bones: state.resources.bones + bones },
      profile: {
        ...state.profile,
        known: [...state.profile.known, ...ids],
        fresh: [...new Set([...state.profile.fresh, ...ids])],
        paid: [...state.profile.paid, ...pay.map((t) => t.id)],
      },
    },
    names: got.map((t) => t.name),
    bones,
  };
}

/** 打開「換稱號」看過了：紅點與「新」的記號收掉。本來就沒有就回傳同一個 state */
export function markTitlesSeen<S extends NoticeFields>(state: S): S {
  if (state.profile.fresh.length === 0) return state;
  return { ...state, profile: { ...state.profile, fresh: [] } };
}

/** 一次最多列幾個名字，再多就寫「等 N 個」 */
const TOAST_NAMES = 3;

/**
 * 主頁跳的那句話；bones 是這次入袋的賀禮（T061）。
 * 沒有新稱號但有賀禮（補發以前拿到的）就只寫補發；兩個都沒有回傳空字串。
 */
export function titleToastText(names: readonly string[], bones = 0): string {
  const gift = bones > 0 ? `骨頭幣 +${bones}` : '';
  if (names.length === 0) return gift ? `補發稱號賀禮，${gift}` : '';
  const list = names
    .slice(0, TOAST_NAMES)
    .map((n) => `「${n}」`)
    .join('');
  const head =
    names.length > TOAST_NAMES ? `拿到新稱號${list}等 ${names.length} 個` : `拿到新稱號${list}`;
  return `${head}${gift ? `，${gift}` : ''}\n到城主名片「換稱號」掛上`;
}
