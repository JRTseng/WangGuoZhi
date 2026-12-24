import { REGIONS, type RegionData } from '../data/regions';
import { RESOURCE_LABELS, type Resources } from '../data/resources';
import type { GameState } from '../state/gameState';
import { formatAmount } from './format';
import { chapterStars } from './stageStars';

/**
 * 星星寶箱（T071）：主線每一章的星星集到 5／10／15 顆，各可以開一個寶箱。
 * 星數照畫面上顯示的算（星星上線前就通關的關卡算 1 星）。每個寶箱只能開一次。
 * 全部是純函式，回傳新的狀態。
 */

/** 每一章的三個寶箱：集到幾顆星、送什麼（暫定） */
export const STAR_CHESTS: readonly { target: number; reward: Resources }[] = [
  { target: 5, reward: { food: 300, bones: 0 } },
  { target: 10, reward: { food: 0, bones: 30 } },
  { target: 15, reward: { food: 500, bones: 60 } },
];

export const starChestId = (regionId: string, target: number): string => `${regionId}@${target}`;

const ALL_IDS: ReadonlySet<string> = new Set(
  REGIONS.flatMap((r) => STAR_CHESTS.map((c) => starChestId(r.id, c.target))),
);

type Fields = Pick<GameState, 'stageStars' | 'cleared' | 'starChests'>;

export interface StarChest {
  id: string;
  target: number;
  reward: Resources;
  /** 星星夠了 */
  done: boolean;
  /** 開過了 */
  claimed: boolean;
}

/** 這一章的三個寶箱 */
export function starChests(state: Fields, region: RegionData): StarChest[] {
  const { got } = chapterStars(state, region);
  return STAR_CHESTS.map((c) => {
    const id = starChestId(region.id, c.target);
    return {
      id,
      target: c.target,
      reward: c.reward,
      done: got >= c.target,
      claimed: state.starChests.includes(id),
    };
  });
}

/** 這一章有幾個寶箱可以開；沒指定哪一章就是十章加起來 */
export function starChestClaimable(state: Fields, region?: RegionData): number {
  const list = region ? [region] : REGIONS;
  return list.reduce(
    (n, r) => n + starChests(state, r).filter((c) => c.done && !c.claimed).length,
    0,
  );
}

/** 把這一章可以開的寶箱一次開完 */
export function claimStarChests<S extends Fields & Pick<GameState, 'resources'>>(
  state: S,
  region: RegionData,
): { state: S; reward: Resources; count: number } {
  const ready = starChests(state, region).filter((c) => c.done && !c.claimed);
  const reward: Resources = { food: 0, bones: 0 };
  for (const c of ready) {
    reward.food += c.reward.food;
    reward.bones += c.reward.bones;
  }
  if (ready.length === 0) return { state, reward, count: 0 };
  return {
    state: {
      ...state,
      resources: {
        ...state.resources,
        food: state.resources.food + reward.food,
        bones: state.resources.bones + reward.bones,
      },
      starChests: [...state.starChests, ...ready.map((c) => c.id)],
    },
    reward,
    count: ready.length,
  };
}

/** 「糧草 500、骨頭幣 60」（0 的不寫） */
export function chestRewardText(r: Resources): string {
  return (Object.keys(RESOURCE_LABELS) as (keyof Resources)[])
    .filter((k) => r[k] > 0)
    .map((k) => `${RESOURCE_LABELS[k]} ${formatAmount(r[k])}`)
    .join('、');
}

/** 地圖右上角那顆按鈕後半段的字 */
export function starChestLabel(state: Fields, region: RegionData): string {
  const list = starChests(state, region);
  const ready = list.filter((c) => c.done && !c.claimed).length;
  if (ready > 0) return `開寶箱 ×${ready}`;
  const next = list.find((c) => !c.claimed);
  return next ? `寶箱 ★${next.target}` : '寶箱全開';
}

/** 沒有寶箱可以開時，點按鈕說的話 */
export function starChestHint(state: Fields, region: RegionData): string {
  const next = starChests(state, region).find((c) => !c.claimed);
  if (!next) return '這一章的星星寶箱都開過了';
  const { got } = chapterStars(state, region);
  return `再拿 ${next.target - got} 顆星就能開寶箱（${chestRewardText(next.reward)}）`;
}

/** 讀檔時整理：認不得的 id 丟掉、不重複。舊存檔沒有這一欄就是都還沒開 */
export function sanitizeStarChests(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id === 'string' && ALL_IDS.has(id) && !out.includes(id)) out.push(id);
  }
  return out;
}
