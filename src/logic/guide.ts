import { REGIONS } from '../data/regions';
import type { Resources } from '../data/resources';
import type { GameState } from '../state/gameState';
import { rewardText } from './quests';

/**
 * 新手指引（T052）：主頁上面一條小橫幅，一次帶玩家做一件事，做完領一份小禮物再換下一件。
 * 全部是純函式，回傳新的狀態。
 *
 * - 每一步「做了沒」都從現有的進度看出來（過關紀錄、召募次數、隊伍、特訓次數…），不另外記。
 * - 存檔只記「領過哪幾步的禮物」（`guide.claimed`）；全部領完橫幅就不再出現。
 * - 現在這一步＝照順序第一個還沒領的。先做了後面的也沒關係，輪到時直接可以領。
 * - 老玩家的存檔每一步多半都做過了：點一下一次領完（`claimGuide` 會把連著做完的一起領）。
 */

/** 存檔：領過哪幾步的禮物 */
export interface GuideState {
  claimed: string[];
}

/** 這一步要去主頁的哪裡做；pet 是摸中間的夥伴，其他是主頁上的按鈕 */
export type GuideTarget =
  'expedition' | 'recruit' | 'team' | 'train' | 'bag' | 'quest' | 'reward' | 'pet';

type GuideFields = Pick<
  GameState,
  'cleared' | 'gacha' | 'team' | 'dogs' | 'equipped' | 'bond' | 'quests' | 'signin'
>;

export interface GuideStep {
  id: string;
  /** 橫幅上寫的字 */
  title: string;
  target: GuideTarget;
  /** 做完的禮物（暫定） */
  reward: Resources;
  done: (state: GuideFields) => boolean;
}

/** 隊伍排滿是幾隻 */
export const GUIDE_TEAM_SIZE = 5;

/** 第 1 章最後一關（頭目關）的 id */
const firstBossStage = (): string => {
  const stages = REGIONS[0].stages;
  return stages[stages.length - 1].id;
};

/** 指引的每一步，照順序帶 */
export const GUIDE_STEPS: readonly GuideStep[] = [
  {
    id: 'win',
    title: '到「出征」打贏第一場',
    target: 'expedition',
    reward: { food: 300, bones: 0 },
    done: (s) => s.cleared.length > 0,
  },
  {
    id: 'recruit',
    title: '到「召募」找新夥伴',
    target: 'recruit',
    reward: { food: 0, bones: 20 },
    done: (s) => s.gacha.pulls > 0,
  },
  {
    id: 'team',
    title: `到「武將」把隊伍排滿 ${GUIDE_TEAM_SIZE} 隻`,
    target: 'team',
    reward: { food: 300, bones: 0 },
    done: (s) => s.team.length >= GUIDE_TEAM_SIZE,
  },
  {
    id: 'drill',
    title: '到「訓練」做一次專項特訓',
    target: 'train',
    reward: { food: 0, bones: 20 },
    done: (s) =>
      Object.values(s.dogs).some((d) => (d.drillAttack ?? 0) + (d.drillDefense ?? 0) > 0),
  },
  {
    id: 'gear',
    title: '到「倉庫」穿上一件裝備',
    target: 'bag',
    reward: { food: 300, bones: 0 },
    done: (s) => Object.values(s.equipped).some((slots) => Object.values(slots).some(Boolean)),
  },
  {
    id: 'pet',
    title: '摸摸主頁的夥伴',
    target: 'pet',
    reward: { food: 0, bones: 10 },
    done: (s) => Object.values(s.bond.heard ?? {}).some((n) => n > 0),
  },
  {
    id: 'quest',
    title: '到「任務」領一次獎勵',
    target: 'quest',
    reward: { food: 0, bones: 20 },
    done: (s) =>
      s.quests.claimed.length > 0 ||
      s.quests.daily.claimed.length > 0 ||
      s.quests.weekly.claimed.length > 0,
  },
  {
    id: 'signin',
    title: '到「獎勵」簽到一次',
    target: 'reward',
    reward: { food: 0, bones: 20 },
    done: (s) => !!s.signin.day,
  },
  {
    id: 'boss',
    title: '打倒第 1 章的頭目',
    target: 'expedition',
    reward: { food: 1000, bones: 100 },
    done: (s) => s.cleared.includes(firstBossStage()),
  },
];

const STEP_IDS = new Set(GUIDE_STEPS.map((s) => s.id));

/** 橫幅現在要顯示的內容 */
export interface GuideView {
  /** 第幾步（從 0 算） */
  index: number;
  total: number;
  step: GuideStep;
  /** 這一步做完了，可以領禮物 */
  done: boolean;
}

/** 現在帶到哪一步；全部領完回傳 null（橫幅不用畫） */
export function guideView(state: GuideFields & Pick<GameState, 'guide'>): GuideView | null {
  const index = GUIDE_STEPS.findIndex((s) => !state.guide.claimed.includes(s.id));
  if (index < 0) return null;
  const step = GUIDE_STEPS[index];
  return { index, total: GUIDE_STEPS.length, step, done: step.done(state) };
}

/** 指引是不是全部領完了 */
export function guideFinished(state: Pick<GameState, 'guide'>): boolean {
  return GUIDE_STEPS.every((s) => state.guide.claimed.includes(s.id));
}

/**
 * 橫幅左邊的字：還沒做完寫要做什麼，例：「指引 2／9 到「召募」找新夥伴」；
 * 做完了寫能領什麼，例：「完成！骨頭幣 20」
 */
export function guideLabel(v: GuideView): string {
  if (v.done) return `完成！${rewardText(v.step.reward)}`;
  return `指引 ${v.index + 1}／${v.total}\u3000${v.step.title}`;
}

/** 橫幅右邊那顆按鈕的字 */
export function guideAction(v: GuideView): string {
  return v.done ? '領取' : v.step.target === 'pet' ? '怎麼做' : '前往 ›';
}

/** 領完跳出來的字，例：「指引完成：糧草 300」；一次領好幾步會寫幾步 */
export function guideClaimText(count: number, reward: Resources, finished: boolean): string {
  if (count <= 0) return '';
  const head = count > 1 ? `完成 ${count} 步指引` : '指引完成';
  const tail = finished ? '\n新手指引全部完成了！' : '';
  return `${head}：${rewardText(reward)}${tail}`;
}

/**
 * 領現在這一步的禮物；後面連著幾步也都做完了就一起領（老玩家一次領完）。
 * 現在這一步還沒做完就原封不動回傳、count 為 0。
 */
export function claimGuide<S extends GuideFields & Pick<GameState, 'guide' | 'resources'>>(
  state: S,
): { state: S; reward: Resources; count: number; finished: boolean } {
  const reward: Resources = { food: 0, bones: 0 };
  const claimed = [...state.guide.claimed];
  let count = 0;
  for (const step of GUIDE_STEPS) {
    if (claimed.includes(step.id)) continue;
    if (!step.done(state)) break;
    claimed.push(step.id);
    reward.food += step.reward.food;
    reward.bones += step.reward.bones;
    count++;
  }
  if (count === 0) return { state, reward, count, finished: guideFinished(state) };
  const next = {
    ...state,
    resources: {
      ...state.resources,
      food: state.resources.food + reward.food,
      bones: state.resources.bones + reward.bones,
    },
    guide: { claimed },
  };
  return { state: next, reward, count, finished: guideFinished(next) };
}

/** 讀檔時整理：認不得的 id 丟掉、重複的只留一個；舊存檔沒有這個欄位就是都還沒領 */
export function sanitizeGuide(raw: unknown): GuideState {
  const list =
    typeof raw === 'object' && raw !== null ? (raw as { claimed?: unknown }).claimed : null;
  if (!Array.isArray(list)) return { claimed: [] };
  const claimed: string[] = [];
  for (const id of list) {
    if (typeof id === 'string' && STEP_IDS.has(id) && !claimed.includes(id)) claimed.push(id);
  }
  return { claimed };
}
