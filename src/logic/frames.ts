import { REGIONS } from '../data/regions';
import type { GameState } from '../state/gameState';
import { bondLevel } from './bond';

/**
 * 頭像框（T062）：玩到一定程度會拿到頭像框，在城主名片上挑一個，
 * 名片與主頁帳號卡的頭像都換成那個框。沒挑（或挑的那個不算數）就是原本的金邊。
 * 全部是純函式；拿到了沒從現有存檔算，存檔只多一個 `profile.frame`（頭像框 id）。
 * 頭像框只是外觀，不影響攻防。條件數字都是暫定。怎麼畫在 src/scenes/components/avatarFrame.ts。
 * T063：拿到新頭像框回主頁會跳通知、送一筆骨頭幣（每個框一次），入口亮紅點、清單標「新」；
 * 存檔多 `profile.frameKnown`（通知並發過賀禮的）與 `profile.frameFresh`（還沒看過的）。
 */
export type FrameOrnament =
  'none' | 'leaf' | 'petal' | 'flag' | 'cloud' | 'heart' | 'star' | 'crown';

export interface FrameDef {
  /** 存檔裡的 id；預設金邊是空字串 */
  id: string;
  /** 名字（最多四個字，格子裡才放得下） */
  name: string;
  /** 怎麼拿到，例：「城主 Lv.10」 */
  hint: string;
  /** 條件要到多少 */
  goal: number;
  /** 現在的進度（可以超過 goal） */
  progress: (state: FrameFields) => number;
  /** 外圈的顏色 */
  ring: number;
  /** 外圈外面那條細邊的顏色 */
  edge: number;
  /** 框上的裝飾顏色 */
  deco: number;
  /** 框上的裝飾 */
  ornament: FrameOrnament;
  /** 拿到時送的骨頭幣（T063，暫定）；預設金邊是 0 */
  bones: number;
}

type FrameFields = Pick<GameState, 'cleared' | 'quests' | 'owned' | 'tower' | 'bond' | 'lord'>;

const STAGE_IDS = new Set(REGIONS.flatMap((r) => r.stages.map((s) => s.id)));

/** 預設的金邊：一開始就有 */
export const DEFAULT_FRAME: FrameDef = {
  id: '',
  name: '金邊',
  hint: '一開始就有',
  goal: 1,
  progress: () => 1,
  ring: 0xd99a1c,
  edge: 0x8a5a1a,
  deco: 0xd99a1c,
  ornament: 'none',
  bones: 0,
};

export const FRAMES: readonly FrameDef[] = [
  {
    id: 'bamboo',
    name: '竹葉框',
    hint: '城主 Lv.10',
    goal: 10,
    progress: (s) => s.lord.level,
    ring: 0x6fae4a,
    edge: 0x3f6f2a,
    deco: 0x8fcf5a,
    ornament: 'leaf',
    bones: 30,
  },
  {
    id: 'sakura',
    name: '櫻花框',
    hint: '夥伴 30 隻',
    goal: 30,
    progress: (s) => s.owned.length,
    ring: 0xf2a3bd,
    edge: 0xc76a8c,
    deco: 0xffd0df,
    ornament: 'petal',
    bones: 40,
  },
  {
    id: 'banner',
    name: '戰旗框',
    hint: '打贏 200 場',
    goal: 200,
    progress: (s) => s.quests.wins,
    ring: 0xc8452f,
    edge: 0x7a2318,
    deco: 0xf0b23a,
    ornament: 'flag',
    bones: 60,
  },
  {
    id: 'cloud',
    name: '雲朵框',
    hint: '登天塔第 50 層',
    goal: 50,
    progress: (s) => s.tower.best,
    ring: 0x7fb6e6,
    edge: 0x3f78ad,
    deco: 0xffffff,
    ornament: 'cloud',
    bones: 60,
  },
  {
    id: 'heart',
    name: '愛心框',
    hint: '好感度合計 100 級',
    goal: 100,
    progress: (s) => s.owned.reduce((n, id) => n + bondLevel(s.bond.points[id] ?? 0), 0),
    ring: 0xf07a8c,
    edge: 0xb8405a,
    deco: 0xff5d7a,
    ornament: 'heart',
    bones: 60,
  },
  {
    id: 'star',
    name: '星光框',
    hint: '城主 Lv.30',
    goal: 30,
    progress: (s) => s.lord.level,
    ring: 0x7a6ad8,
    edge: 0x3d3391,
    deco: 0xffe27a,
    ornament: 'star',
    bones: 80,
  },
  {
    id: 'crown',
    name: '王冠框',
    hint: '十章全部通關',
    goal: STAGE_IDS.size,
    progress: (s) => s.cleared.filter((id) => STAGE_IDS.has(id)).length,
    ring: 0xf2c230,
    edge: 0x9a6a10,
    deco: 0xe0452c,
    ornament: 'crown',
    bones: 150,
  },
];

/** 找頭像框；空字串是預設金邊，認不得回傳 undefined */
export function findFrame(id: string): FrameDef | undefined {
  if (id === '') return DEFAULT_FRAME;
  return FRAMES.find((f) => f.id === id);
}

/** 這個頭像框拿到了沒（預設金邊一定有） */
export function frameUnlocked(state: FrameFields, id: string): boolean {
  const f = findFrame(id);
  return !!f && f.progress(state) >= f.goal;
}

type ShownFields = FrameFields & Pick<GameState, 'profile'>;

/** 現在用的頭像框 id；沒挑、認不得或其實還沒拿到都回傳空字串（預設金邊） */
export function chosenFrameId(state: ShownFields): string {
  const id = state.profile.frame;
  return id && frameUnlocked(state, id) ? id : '';
}

/** 畫面上要畫的頭像框：畫頭像一律用它 */
export function shownFrame(state: ShownFields): FrameDef {
  return findFrame(chosenFrameId(state)) ?? DEFAULT_FRAME;
}

/** 頭像框清單上的一格 */
export interface FrameView {
  id: string;
  name: string;
  hint: string;
  unlocked: boolean;
  /** 現在用的是不是這個 */
  chosen: boolean;
  /** 進度，最多到 goal */
  progress: number;
  goal: number;
  frame: FrameDef;
  /** 剛拿到、玩家還沒打開清單看過（T063），畫面上標「新」 */
  fresh: boolean;
  /** 拿到時送的骨頭幣（T063）；預設金邊是 0 */
  bones: number;
}

/** 頭像框清單：第一格固定是預設金邊，後面照 FRAMES 的順序 */
export function frameViews(state: ShownFields): FrameView[] {
  const chosen = chosenFrameId(state);
  const fresh = new Set(freshFrameIds(state));
  return [DEFAULT_FRAME, ...FRAMES].map((f) => {
    const p = Math.max(0, Math.floor(f.progress(state)));
    return {
      id: f.id,
      name: f.name,
      hint: f.hint,
      unlocked: p >= f.goal,
      chosen: chosen === f.id,
      progress: Math.min(p, f.goal),
      goal: f.goal,
      frame: f,
      fresh: fresh.has(f.id),
      bones: f.bones,
    };
  });
}

/** 拿到幾個頭像框（含預設金邊） */
export function frameCount(state: FrameFields): { owned: number; total: number } {
  return {
    owned: 1 + FRAMES.filter((f) => f.progress(state) >= f.goal).length,
    total: 1 + FRAMES.length,
  };
}

/** 換頭像框；空字串是預設金邊。還沒拿到或和現在一樣就回傳同一個 state */
export function setProfileFrame<S extends ShownFields>(state: S, id: string): S {
  if (!frameUnlocked(state, id)) return state;
  if (id === state.profile.frame) return state;
  return { ...state, profile: { ...state.profile, frame: id } };
}

// ---- 拿到新頭像框的通知與賀禮（T063） ----

type AnnounceFields = ShownFields & Pick<GameState, 'resources'>;

/** 剛拿到、還沒打開「換頭像框」看過的頭像框 id，照 FRAMES 的順序；有的話名片頭像亮紅點 */
export function freshFrameIds(state: ShownFields): string[] {
  const fresh = new Set(state.profile.frameFresh);
  return FRAMES.filter((f) => fresh.has(f.id) && f.progress(state) >= f.goal).map((f) => f.id);
}

/**
 * 回主頁時呼叫：找出拿到了但還沒通知過的頭像框，骨頭幣直接入袋，記成「通知過」與「還沒看過」。
 * 通知和賀禮記在同一份清單（frameKnown），所以每個框只通知一次、只送一次；
 * T063 之前就拿到的框，第一次會一起通知並補發。沒有新的就回傳同一個 state。
 */
export function announceFrames<S extends AnnounceFields>(
  state: S,
): { state: S; names: string[]; bones: number } {
  const known = new Set(state.profile.frameKnown);
  const got = FRAMES.filter((f) => f.progress(state) >= f.goal && !known.has(f.id));
  if (got.length === 0) return { state, names: [], bones: 0 };
  const ids = got.map((f) => f.id);
  const bones = got.reduce((n, f) => n + f.bones, 0);
  return {
    state: {
      ...state,
      resources: { ...state.resources, bones: state.resources.bones + bones },
      profile: {
        ...state.profile,
        frameKnown: [...state.profile.frameKnown, ...ids],
        frameFresh: [...new Set([...state.profile.frameFresh, ...ids])],
      },
    },
    names: got.map((f) => f.name),
    bones,
  };
}

/** 打開「換頭像框」看過了：紅點與「新」的記號收掉。本來就沒有就回傳同一個 state */
export function markFramesSeen<S extends ShownFields>(state: S): S {
  if (state.profile.frameFresh.length === 0) return state;
  return { ...state, profile: { ...state.profile, frameFresh: [] } };
}

/** 一次最多列幾個名字，再多就寫「等 N 個」 */
const TOAST_NAMES = 3;

/** 主頁跳的那句話；bones 是這次入袋的賀禮。沒有新頭像框回傳空字串 */
export function frameToastText(names: readonly string[], bones = 0): string {
  if (names.length === 0) return '';
  const list = names
    .slice(0, TOAST_NAMES)
    .map((n) => `「${n}」`)
    .join('');
  const head =
    names.length > TOAST_NAMES ? `拿到新頭像框${list}等 ${names.length} 個` : `拿到新頭像框${list}`;
  return `${head}${bones > 0 ? `，骨頭幣 +${bones}` : ''}\n到城主名片點頭像換上`;
}

/**
 * 同一次回主頁又有新稱號又有新頭像框：兩句話各留第一行（去哪裡換那一行放不下），接成一則通知。
 * 只有其中一個就原樣回傳。
 */
export function joinToasts(titleText: string, frameText: string): string {
  if (!titleText) return frameText;
  if (!frameText) return titleText;
  return `${titleText.split('\n')[0]}\n${frameText.split('\n')[0]}`;
}
