import type { Resources } from '../data/resources';
import type { GameState } from '../state/gameState';
import { canPet } from './bond';
import { guideFinished } from './guide';
import type { Rect } from './layout';
import { mallGiftReady } from './mall';
import { MINIGAMES, type MinigameId } from './minigames';
import { DAILY_BONUS, rewardText } from './quests';
import { RAT_RAID, ratVisible, ratWavesLeft } from './ratRaid';
import { signinReady } from './signin';
import { dayKey, type TimeOptions } from './stamina';

/**
 * 今日行程（T053）：新手指引帶完以後，主頁同一條橫幅改成「今天還有哪些事沒做」，
 * 一次帶一件、點了直接去；點橫幅左邊可以打開整張清單。全部做完領一份小禮物，隔天 05:00 換新的一天。
 * 全部是純函式，回傳新的狀態。
 *
 * - 每一件「今天做了沒」都從現有的進度看出來（簽到日期、今天摸過誰、商城買了幾次…），不另外記。
 * - 存檔只記「哪一天領過全部做完的禮物」（`today.claimed`）。
 * - 老鼠幫只有在已經解鎖、而且在活動時段內才列出來；其他幾件每天都有。
 */

/** 存檔：哪一天（以 05:00 為界的日期字串）領過全部做完的禮物；空字串是還沒領過 */
export interface TodayState {
  claimed: string;
}

export const EMPTY_TODAY: TodayState = { claimed: '' };

/** 全部做完的禮物（暫定） */
export const TODAY_REWARD: Resources = { food: 300, bones: 20 };

/** 這一件要去哪裡做；pet 是摸主頁中間的夥伴，小遊戲直接開那個小遊戲 */
export type TodayTarget = 'reward' | 'pet' | 'mall' | 'quest' | 'rats' | MinigameId;

type TodayFields = Pick<
  GameState,
  | 'signin'
  | 'bond'
  | 'owned'
  | 'mall'
  | 'quests'
  | 'daily'
  | 'frisbee'
  | 'dig'
  | 'match'
  | 'rats'
  | 'cleared'
  | 'resources'
  | 'shards'
  | 'gear'
  | 'snacks'
>;

/** 清單上的一列 */
export interface TodayRow {
  id: string;
  /** 橫幅上寫的字，例：到「獎勵」簽到 */
  title: string;
  /** 清單上寫的字，例：簽到 */
  short: string;
  target: TodayTarget;
  done: boolean;
}

/** 今天摸過任何一個夥伴了沒；全部夥伴好感度都滿了（沒得摸）也算做完 */
function pettedToday(state: TodayFields, now: number, o?: TimeOptions): boolean {
  if (state.bond.day === dayKey(now, o) && state.bond.petted.length > 0) return true;
  return !state.owned.some((id) => canPet(state, id, now, o));
}

/** 今天的每日任務加碼獎勵（完成 3 個每日任務）領了沒 */
function dailyBonusClaimed(state: TodayFields, now: number, o?: TimeOptions): boolean {
  return state.daily.day === dayKey(now, o) && state.quests.daily.claimed.includes(DAILY_BONUS.id);
}

/** 今天要做的事，照順序列出來 */
export function todayRows(state: TodayFields, now: number, o?: TimeOptions): TodayRow[] {
  const rows: TodayRow[] = [
    {
      id: 'signin',
      title: '到「獎勵」簽到',
      short: '簽到',
      target: 'reward',
      done: !signinReady(state, now, o),
    },
    {
      id: 'pet',
      title: '摸摸主頁的夥伴',
      short: '摸摸夥伴',
      target: 'pet',
      done: pettedToday(state, now, o),
    },
    {
      id: 'gift',
      title: '到「商城」領每日禮物',
      short: '領商城每日禮物',
      target: 'mall',
      done: !mallGiftReady(state, now, o),
    },
    ...MINIGAMES.map((m) => ({
      id: m.id,
      title: `玩一場「${m.name}」`,
      short: `小遊戲：${m.name}`,
      target: m.id,
      // 小遊戲的 ready 只看自己的那一格存檔
      done: !m.ready(state as GameState, now, o),
    })),
    {
      id: 'quest',
      title: `到「任務」領每日加碼獎勵`,
      short: `完成 ${DAILY_BONUS.target} 個每日任務並領加碼`,
      target: 'quest',
      done: dailyBonusClaimed(state, now, o),
    },
  ];
  if (ratVisible(state, now, o)) {
    const wins = RAT_RAID.dailyWins - ratWavesLeft(state, now, o);
    rows.push({
      id: 'rats',
      title: `趕走刺青老鼠幫（${wins}／${RAT_RAID.dailyWins}）`,
      short: `趕走刺青老鼠幫 ${wins}／${RAT_RAID.dailyWins}`,
      target: 'rats',
      done: wins >= RAT_RAID.dailyWins,
    });
  }
  return rows;
}

/** 橫幅與清單要顯示的內容 */
export interface TodayView {
  rows: TodayRow[];
  /** 做完幾件 */
  done: number;
  total: number;
  /** 下一件還沒做的；全部做完是 null */
  next: TodayRow | null;
  /** 全部做完了 */
  complete: boolean;
  /** 今天的禮物領過了 */
  claimed: boolean;
  reward: Resources;
}

/** 今天的禮物領過了沒（手機時間被調回過去也算領過，免得來回調時間一直領） */
export function todayClaimed(
  state: Pick<GameState, 'today'>,
  now: number,
  o?: TimeOptions,
): boolean {
  return state.today.claimed >= dayKey(now, o);
}

export function todayView(
  state: TodayFields & Pick<GameState, 'today'>,
  now: number,
  o?: TimeOptions,
): TodayView {
  const rows = todayRows(state, now, o);
  const done = rows.filter((r) => r.done).length;
  return {
    rows,
    done,
    total: rows.length,
    next: rows.find((r) => !r.done) ?? null,
    complete: done >= rows.length,
    claimed: todayClaimed(state, now, o),
    reward: TODAY_REWARD,
  };
}

/**
 * 主頁要不要畫今日行程的橫幅：新手指引全部領完以後才出現；
 * 今天全部做完、禮物也領了就收起來，隔天再出現。
 */
export function todayVisible(
  state: TodayFields & Pick<GameState, 'today' | 'guide'>,
  now: number,
  o?: TimeOptions,
): boolean {
  if (!guideFinished(state)) return false;
  const v = todayView(state, now, o);
  return !(v.complete && v.claimed);
}

/**
 * 橫幅左邊的字：還沒做完寫下一件，例：「今日 3／8 到「獎勵」簽到」；
 * 全部做完寫能領什麼，例：「今日行程完成！糧草 300・骨頭幣 20」
 */
export function todayLabel(v: TodayView): string {
  if (!v.next) return `今日行程完成！${rewardText(v.reward)}`;
  return `今日 ${v.done}／${v.total}\u3000${v.next.title}`;
}

/** 橫幅右邊那顆按鈕的字 */
export function todayAction(v: TodayView): string {
  if (!v.next) return '領取';
  return v.next.target === 'pet' ? '怎麼做' : '前往 ›';
}

/** 領完跳出來的字 */
export function todayClaimText(reward: Resources): string {
  return `今日行程完成：${rewardText(reward)}\n明天 05:00 換新的一天`;
}

/** 領全部做完的禮物；還沒全部做完、或今天領過了就原封不動回傳、ok 為 false */
export function claimToday<S extends TodayFields & Pick<GameState, 'today' | 'resources'>>(
  state: S,
  now: number,
  o?: TimeOptions,
): { state: S; ok: boolean; reward: Resources } {
  const v = todayView(state, now, o);
  if (!v.complete || v.claimed) return { state, ok: false, reward: { food: 0, bones: 0 } };
  return {
    state: {
      ...state,
      resources: {
        ...state.resources,
        food: state.resources.food + v.reward.food,
        bones: state.resources.bones + v.reward.bones,
      },
      today: { claimed: dayKey(now, o) },
    },
    ok: true,
    reward: v.reward,
  };
}

/** 讀檔時整理：不是日期字串就當還沒領過 */
export function sanitizeToday(raw: unknown): TodayState {
  const claimed =
    typeof raw === 'object' && raw !== null ? (raw as { claimed?: unknown }).claimed : null;
  return {
    claimed: typeof claimed === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(claimed) ? claimed : '',
  };
}

// ---- 清單視窗的版面 ----

/** 清單一欄最多幾列（超過就排到第二欄） */
export const TODAY_ROWS_PER_COL = 4;

export interface TodayPanelLayout {
  /** 視窗要多大 */
  size: { width: number; height: number };
  /** 每一列相對於視窗左上角的位置 */
  rows: Rect[];
  /** 每一列右邊「前往」那顆的位置（相對於視窗左上角） */
  go: Rect[];
  /** 最下面那行字的 y（相對於視窗上緣） */
  footY: number;
  /** 右上角關閉鈕（相對於視窗左上角） */
  close: Rect;
}

/** 清單視窗：標題下面兩欄，每欄最多四列 */
export function todayPanelLayout(count: number): TodayPanelLayout {
  const width = 560;
  const pad = 16;
  const top = 54;
  const rowH = 44;
  const gap = 6;
  const colGap = 10;
  const cols = count > TODAY_ROWS_PER_COL ? 2 : 1;
  const perCol = Math.ceil(count / cols);
  const colW = (width - pad * 2 - colGap * (cols - 1)) / cols;
  const goW = 62;
  const rows: Rect[] = [];
  const go: Rect[] = [];
  for (let i = 0; i < count; i++) {
    const c = Math.floor(i / perCol);
    const r = i % perCol;
    const rect = {
      x: pad + c * (colW + colGap),
      y: top + r * (rowH + gap),
      width: colW,
      height: rowH,
    };
    rows.push(rect);
    go.push({ x: rect.x + rect.width - goW - 6, y: rect.y + 7, width: goW, height: rowH - 14 });
  }
  const footY = top + perCol * (rowH + gap) + 14;
  return {
    size: { width, height: footY + 26 },
    rows,
    go,
    footY,
    close: { x: width - 48, y: 6, width: 42, height: 42 },
  };
}
