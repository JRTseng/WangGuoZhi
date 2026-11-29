import { describe, expect, it } from 'vitest';
import { petLine } from '../logic/bond';
import { DOGS } from './dogs';
import { PET_LINES, PET_LINE_LIMIT, petLinesOf } from './petLines';

describe('角色自己的悄悄話（T048）', () => {
  it('100 個角色每一個都有三句，沒有多出來的 id', () => {
    const ids = DOGS.map((d) => d.id);
    expect(ids).toHaveLength(100);
    expect(Object.keys(PET_LINES).sort()).toEqual([...ids].sort());
    for (const d of DOGS) expect(petLinesOf(d.id), d.name).toHaveLength(3);
  });

  it('每一句都有字，而且不超過字數上限（太長泡泡會超出畫面）', () => {
    for (const d of DOGS) {
      for (const line of petLinesOf(d.id)!) {
        expect(line.trim(), d.name).toBe(line);
        expect(line.length, d.name).toBeGreaterThan(0);
        expect(line.length, `${d.name}：${line}`).toBeLessThanOrEqual(PET_LINE_LIMIT);
      }
    }
  });

  it('300 句沒有重複的，也沒有和大家共用的話撞在一起', () => {
    const all = Object.values(PET_LINES).flat();
    expect(all).toHaveLength(300);
    expect(new Set(all).size).toBe(300);
    const shared = new Set<string>();
    for (const lv of [0, 5, 9]) for (let i = 0; i < 6; i += 1) shared.add(petLine(lv, i));
    expect(all.filter((l) => shared.has(l))).toEqual([]);
  });

  it('好感度越高說的越親：摸第一下就是牠自己那一段的話', () => {
    const [shy, warm, close] = petLinesOf('daer')!;
    expect(petLine(0, 0, undefined, petLinesOf('daer'))).toBe(shy);
    expect(petLine(3, 0, undefined, petLinesOf('daer'))).toBe(warm);
    expect(petLine(10, 0, undefined, petLinesOf('daer'))).toBe(close);
  });

  it('認不得的 id 回傳 null', () => {
    expect(petLinesOf('nobody')).toBeNull();
    expect(petLinesOf('constructor')).toBeNull();
  });
});
