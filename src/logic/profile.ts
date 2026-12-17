import { DOGS, FACTION_NAMES, findDog } from '../data/dogs';
import { REGIONS } from '../data/regions';
import type { GameState } from '../state/gameState';
import { BOND_MAX_LEVEL, bondLevel, whisperTotal } from './bond';
import { codexCount, codexPageCount } from './codex';
import { formatAmount } from './format';
import { currentChapterIndex } from './progress';
import { teamPower } from './team';

/**
 * 城主名片（T058）：玩家替自己取的名字，加上從現有存檔算出來的十二格戰績。
 * 全部是純函式；戰績不另外記，存檔只多一個名字。
 */
export interface ProfileState {
  /** 玩家取的城主名字；空字串是還沒取（畫面上顯示預設名字） */
  name: string;
  /** 自己選的稱號 id（T059，清單見 src/logic/titles.ts）；空字串是照城主等級的稱號 */
  title: string;
  /** 已經通知過玩家的稱號 id（T060）；拿到了但不在這裡的，下次回主頁會跳通知 */
  known: string[];
  /** 通知過但玩家還沒打開「換稱號」看過的稱號 id（T060）；有的話名片入口亮紅點 */
  fresh: string[];
  /** 已經發過賀禮（骨頭幣）的稱號 id（T061）；拿到了但不在這裡的，下次回主頁會補發 */
  paid: string[];
  /** 自己選的頭像框 id（T062，清單見 src/logic/frames.ts）；空字串是預設的金邊 */
  frame: string;
  /** 已經通知過、也發過賀禮的頭像框 id（T063）；拿到了但不在這裡的，下次回主頁會跳通知並送骨頭幣 */
  frameKnown: string[];
  /** 通知過但玩家還沒打開「換頭像框」看過的頭像框 id（T063）；有的話名片入口亮紅點 */
  frameFresh: string[];
  /** 自己選的頭像（T064，規則見 src/logic/avatar.ts）：夥伴 id；空字串是跟著主頁夥伴 */
  avatar: string;
}

export const EMPTY_PROFILE: ProfileState = {
  name: '',
  title: '',
  known: [],
  fresh: [],
  paid: [],
  frame: '',
  frameKnown: [],
  frameFresh: [],
  avatar: '',
};

/** 名字最多幾個字 */
export const PROFILE_NAME_MAX = 8;

/** 還沒取名字時顯示的名字 */
export const DEFAULT_PROFILE_NAME = '無名城主';

/** 把玩家打的字整理成能存的名字：拿掉換行與控制字元、前後空白，最多 PROFILE_NAME_MAX 個字 */
export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const flat = Array.from(raw)
    .map((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code < 0x20 || code === 0x7f ? ' ' : ch;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(flat).slice(0, PROFILE_NAME_MAX).join('').trim();
}

type HasProfile = Pick<GameState, 'profile'>;

/** 畫面上顯示的城主名字 */
export function profileName(state: HasProfile): string {
  return state.profile.name || DEFAULT_PROFILE_NAME;
}

/** 改名字；整理後和原本一樣就回傳同一個 state */
export function setProfileName<S extends HasProfile>(state: S, raw: string): S {
  const name = cleanName(raw);
  if (name === state.profile.name) return state;
  return { ...state, profile: { ...state.profile, name } };
}

const TITLE_ID = /^[a-z0-9-]{1,24}$/;
/** 稱號 id 的清單：只留長得像 id 的字串、去掉重複，最多 64 個 */
function idList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const ids = raw.filter((x): x is string => typeof x === 'string' && TITLE_ID.test(x));
  return [...new Set(ids)].slice(0, 64);
}

export function sanitizeProfile(raw: unknown): ProfileState {
  const v = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  // 稱號只存 id；這裡只擋怪東西，id 認不認得、拿到了沒由 shownTitle 判斷
  const title = typeof v.title === 'string' && TITLE_ID.test(v.title) ? v.title : '';
  return {
    name: cleanName(v.name),
    title,
    known: idList(v.known),
    fresh: idList(v.fresh),
    paid: idList(v.paid),
    // 頭像框也只存 id；拿到了沒由 shownFrame 判斷
    frame: typeof v.frame === 'string' && TITLE_ID.test(v.frame) ? v.frame : '',
    frameKnown: idList(v.frameKnown),
    frameFresh: idList(v.frameFresh),
    // 頭像只存夥伴 id；有沒有這隻由 chosenAvatarId 判斷
    avatar: typeof v.avatar === 'string' && TITLE_ID.test(v.avatar) ? v.avatar : '',
  };
}

export type ProfileStatId =
  | 'stages'
  | 'wins'
  | 'partners'
  | 'top'
  | 'power'
  | 'tower'
  | 'pulls'
  | 'bond'
  | 'whispers'
  | 'gear'
  | 'signin'
  | 'rats';

/** 名片上的一格戰績 */
export interface ProfileStat {
  id: ProfileStatId;
  label: string;
  /** 大字 */
  value: string;
  /** 大字下面的小字補充 */
  note: string;
}

type StatFields = Pick<
  GameState,
  | 'cleared'
  | 'quests'
  | 'owned'
  | 'dogs'
  | 'team'
  | 'tower'
  | 'gacha'
  | 'bond'
  | 'gear'
  | 'gearStars'
  | 'signin'
  | 'rats'
  | 'nextExpeditionNo'
  | 'redeemedCodes'
>;

const STAGE_TOTAL = REGIONS.reduce((n, r) => n + r.stages.length, 0);
const STAGE_IDS = new Set(REGIONS.flatMap((r) => r.stages.map((s) => s.id)));

/** 等級最高的夥伴（同級取先拿到的）；一隻都沒有回傳 null */
export function topPartner(
  state: Pick<GameState, 'owned' | 'dogs'>,
): { id: string; name: string; level: number } | null {
  let best: { id: string; name: string; level: number } | null = null;
  for (const id of state.owned) {
    const dog = findDog(id);
    if (!dog) continue;
    const level = state.dogs[id]?.level ?? dog.level ?? 1;
    if (!best || level > best.level) best = { id, name: dog.name, level };
  }
  return best;
}

/** 好感度：滿級幾隻、全部夥伴合計幾級 */
export function bondSummary(state: Pick<GameState, 'owned' | 'bond'>): {
  maxed: number;
  levels: number;
} {
  let maxed = 0;
  let levels = 0;
  for (const id of state.owned) {
    const lv = bondLevel(state.bond.points[id] ?? 0);
    levels += lv;
    if (lv >= BOND_MAX_LEVEL) maxed++;
  }
  return { maxed, levels };
}

/** 名片上的十二格戰績，照畫面上的順序（一列四格、三列） */
export function profileStats(state: StatFields): ProfileStat[] {
  const cleared = state.cleared.filter((id) => STAGE_IDS.has(id)).length;
  const chapter = cleared >= STAGE_TOTAL ? REGIONS.length : currentChapterIndex(state) + 1;
  const battles = Math.max(0, state.nextExpeditionNo - 1);
  const dog = codexCount(state, 'dog');
  const cat = codexCount(state, 'cat');
  const top = topPartner(state);
  const bond = bondSummary(state);
  const whispers = whisperTotal(state);
  const gear = codexPageCount(state, 'gear');
  return [
    {
      id: 'stages',
      label: '主線進度',
      value: `${cleared}／${STAGE_TOTAL} 關`,
      note: cleared >= STAGE_TOTAL ? '十章全部通關' : `打到第 ${chapter} 章`,
    },
    {
      id: 'wins',
      label: '累計勝場',
      value: `${formatAmount(state.quests.wins)} 場`,
      note: `出征 ${formatAmount(Math.max(battles, state.quests.wins))} 場`,
    },
    {
      id: 'partners',
      label: '夥伴',
      value: `${dog.owned + cat.owned}／${DOGS.length} 隻`,
      note: `${FACTION_NAMES.dog} ${dog.owned}・${FACTION_NAMES.cat} ${cat.owned}`,
    },
    {
      id: 'top',
      label: '最高等級',
      value: top ? `Lv.${top.level}` : '—',
      note: top ? top.name : '還沒有夥伴',
    },
    {
      id: 'power',
      label: '隊伍戰力',
      value: formatAmount(teamPower(state, state.team)),
      note: `上陣 ${state.team.length} 隻`,
    },
    {
      id: 'tower',
      label: '登天塔最高',
      value: state.tower.best > 0 ? `第 ${state.tower.best} 層` : '—',
      note: state.tower.best > 0 ? `這週第 ${state.tower.floor} 層` : '還沒爬過',
    },
    {
      id: 'pulls',
      label: '召募',
      value: `${formatAmount(state.gacha.pulls)} 次`,
      note: `${state.owned.filter((id) => findDog(id)?.rarity === 'SSR').length} 隻 SSR`,
    },
    {
      id: 'bond',
      label: '好感度',
      value: `合計 ${bond.levels} 級`,
      note: `滿級 ${bond.maxed} 隻`,
    },
    {
      id: 'whispers',
      label: '悄悄話',
      value: `${whispers.heard}／${whispers.total} 句`,
      note: whispers.heard >= whispers.total ? '全部聽過了' : '多摸摸夥伴',
    },
    {
      id: 'gear',
      label: '裝備種類',
      value: `${gear.owned}／${gear.total} 種`,
      note: `升星合計 ${Object.values(state.gearStars).reduce((n, s) => n + (s > 0 ? s : 0), 0)} 星`,
    },
    {
      id: 'signin',
      label: '累計簽到',
      value: `${state.signin.count} 天`,
      note: `連續第 ${state.signin.streak} 天`,
    },
    {
      id: 'rats',
      label: '趕走老鼠幫',
      value: `${state.rats.total} 波`,
      note: `今天 ${state.rats.wins} 波`,
    },
  ];
}
