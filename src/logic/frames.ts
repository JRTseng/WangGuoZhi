import { REGIONS } from '../data/regions';
import type { GameState } from '../state/gameState';
import { bondLevel } from './bond';

/**
 * 頭像框（T062）：玩到一定程度會拿到頭像框，在城主名片上挑一個，
 * 名片與主頁帳號卡的頭像都換成那個框。沒挑（或挑的那個不算數）就是原本的金邊。
 * 全部是純函式；拿到了沒從現有存檔算，存檔只多一個 `profile.frame`（頭像框 id）。
 * 頭像框只是外觀，不影響攻防。條件數字都是暫定。怎麼畫在 src/scenes/components/avatarFrame.ts。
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
}

/** 頭像框清單：第一格固定是預設金邊，後面照 FRAMES 的順序 */
export function frameViews(state: ShownFields): FrameView[] {
  const chosen = chosenFrameId(state);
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
