import { describe, expect, it } from 'vitest';
import { REGIONS } from '../data/regions';
import { createInitialState } from '../state/gameState';
import { sanitizeState } from './save';
import {
  STAR_CHESTS,
  chestRewardText,
  claimStarChests,
  sanitizeStarChests,
  starChestClaimable,
  starChestHint,
  starChestId,
  starChestLabel,
  starChests,
} from './starChest';

const R1 = REGIONS[0];
const R2 = REGIONS[1];
const ids = (r: typeof R1) => r.stages.map((s) => s.id);

/** 第一章每一關各幾顆星 */
function withStars(stars: number[]) {
  const st = createInitialState();
  const stageStars: Record<string, number> = {};
  const cleared: string[] = [];
  ids(R1).forEach((id, i) => {
    if (stars[i] > 0) {
      stageStars[id] = stars[i];
      cleared.push(id);
    }
  });
  return { ...st, stageStars, cleared };
}

describe('星星寶箱（T071）', () => {
  it('每一章三個寶箱：5／10／15 顆', () => {
    expect(STAR_CHESTS.map((c) => c.target)).toEqual([5, 10, 15]);
    expect(R1.stages.length * 3).toBe(15);
    const st = withStars([3, 2, 0, 0, 0]);
    expect(starChests(st, R1).map((c) => [c.done, c.claimed])).toEqual([
      [true, false],
      [false, false],
      [false, false],
    ]);
    expect(starChestClaimable(st, R1)).toBe(1);
    expect(starChestClaimable(st, R2)).toBe(0);
    expect(starChestClaimable(st)).toBe(1);
  });

  it('星星不夠不能開，按鈕與提示寫還差幾顆', () => {
    const st = withStars([3, 1, 0, 0, 0]);
    const r = claimStarChests(st, R1);
    expect(r.count).toBe(0);
    expect(r.state).toBe(st);
    expect(starChestLabel(st, R1)).toBe('寶箱 ★5');
    expect(starChestHint(st, R1)).toBe('再拿 1 顆星就能開寶箱（糧草 300）');
  });

  it('可以開的一次開完，獎勵入袋，每個只能開一次', () => {
    const st = withStars([3, 3, 3, 2, 1]);
    expect(starChestLabel(st, R1)).toBe('開寶箱 ×2');
    const r = claimStarChests(st, R1);
    expect(r.count).toBe(2);
    expect(r.reward).toEqual({ food: 300, bones: 30 });
    expect(r.state.resources.food).toBe(st.resources.food + 300);
    expect(r.state.resources.bones).toBe(st.resources.bones + 30);
    expect(r.state.starChests).toEqual([starChestId(R1.id, 5), starChestId(R1.id, 10)]);
    expect(claimStarChests(r.state, R1).count).toBe(0);
    expect(starChestLabel(r.state, R1)).toBe('寶箱 ★15');
    expect(starChestHint(r.state, R1)).toBe('再拿 3 顆星就能開寶箱（糧草 500、骨頭幣 60）');
  });

  it('集滿 15 顆開最後一個，之後寫全開', () => {
    let st = withStars([3, 3, 3, 3, 3]);
    const r = claimStarChests(st, R1);
    expect(r.count).toBe(3);
    expect(r.reward).toEqual({ food: 800, bones: 90 });
    st = r.state;
    expect(starChestLabel(st, R1)).toBe('寶箱全開');
    expect(starChestHint(st, R1)).toBe('這一章的星星寶箱都開過了');
    expect(starChestClaimable(st)).toBe(0);
  });

  it('星星上線前就通關的關卡算 1 星：整章通關就能開第一個', () => {
    const st = { ...createInitialState(), cleared: ids(R1) };
    expect(starChestClaimable(st, R1)).toBe(1);
  });

  it('獎勵文字不寫 0 的', () => {
    expect(chestRewardText({ food: 0, bones: 30 })).toBe('骨頭幣 30');
  });

  it('讀檔：認不得的丟掉、不重複；舊存檔沒有這一欄是空的', () => {
    const a = starChestId(R1.id, 5);
    expect(sanitizeStarChests([a, a, 'nope@5', `${R1.id}@7`, 3])).toEqual([a]);
    expect(sanitizeStarChests(undefined)).toEqual([]);
    const init = createInitialState();
    const old = JSON.parse(JSON.stringify(init)) as Record<string, unknown>;
    delete old.starChests;
    expect(sanitizeState(old, Date.now())?.starChests).toEqual([]);
    expect(sanitizeState({ ...old, starChests: [a] }, Date.now())?.starChests).toEqual([a]);
  });
});
