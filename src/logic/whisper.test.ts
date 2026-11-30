import { describe, expect, it } from 'vitest';
import { PET_LINES } from '../data/petLines';
import { createInitialState } from '../state/gameState';
import {
  hearWhisper,
  heardCount,
  petDog,
  petLine,
  sanitizeBond,
  saysOwnLine,
  WHISPER_BONES,
  whisperRows,
  whisperToast,
  whisperTotal,
} from './bond';
import { sanitizeState } from './save';

const NOW = Date.UTC(2026, 11, 1, 4, 0, 0);
const fresh = () => createInitialState(NOW);
const withBond = (id: string, points: number) => {
  const s = fresh();
  return { ...s, bond: { ...s.bond, points: { ...s.bond.points, [id]: points } } };
};

describe('悄悄話收集（T049）', () => {
  const id = fresh().owned[0];
  const own = PET_LINES[id];

  it('saysOwnLine 和 petLine 是同一個規則：第 0、2、4… 下是自己的話', () => {
    for (let pick = 0; pick < 6; pick += 1) {
      expect(saysOwnLine(pick, own)).toBe(petLine(0, pick, undefined, own) === own[0]);
    }
    expect(saysOwnLine(0, null)).toBe(false);
    expect(saysOwnLine(0)).toBe(false);
  });

  it('一開始一句都沒記；聽到一句記一句、送骨頭幣，再聽一次不會重複送', () => {
    const s = fresh();
    expect(heardCount(s, id)).toBe(0);
    expect(whisperTotal(s)).toEqual({ heard: 0, total: Object.keys(PET_LINES).length * 3 });
    const r = hearWhisper(s, id);
    expect(r.fresh).toBe(1);
    expect(r.bones).toBe(WHISPER_BONES);
    expect(r.state.resources.bones).toBe(s.resources.bones + WHISPER_BONES);
    expect(heardCount(r.state, id)).toBe(1);
    expect(whisperTotal(r.state).heard).toBe(1);
    const again = hearWhisper(r.state, id);
    expect(again.fresh).toBe(0);
    expect(again.state).toBe(r.state);
  });

  it('好感度升到下一段再聽，記下一句；一下子就很親的，前面的話一起補記', () => {
    const a = hearWhisper(withBond(id, 0), id).state;
    const warm = { ...a, bond: { ...a.bond, points: { [id]: 60 } } };
    const b = hearWhisper(warm, id);
    expect(b.fresh).toBe(1);
    expect(heardCount(b.state, id)).toBe(2);

    const close = hearWhisper(withBond(id, 300), id);
    expect(close.fresh).toBe(3);
    expect(close.bones).toBe(3 * WHISPER_BONES);
    expect(heardCount(close.state, id)).toBe(3);
    expect(hearWhisper(close.state, id).fresh).toBe(0);
  });

  it('沒擁有的、認不得的角色不記', () => {
    const s = fresh();
    const other = Object.keys(PET_LINES).find((x) => !s.owned.includes(x))!;
    expect(hearWhisper(s, other).fresh).toBe(0);
    expect(hearWhisper(s, 'nobody').fresh).toBe(0);
  });

  it('資料視窗的三行：記下來的寫出那句話，還沒有的寫怎麼聽到', () => {
    const s = withBond(id, 60); // ♥3，熟了
    let rows = whisperRows(s, id);
    expect(rows.map((r) => r.label)).toEqual(['剛認識', '熟了', '很親']);
    expect(rows.every((r) => !r.heard)).toBe(true);
    expect(rows[0].text).toContain('摸摸牠就會說');
    expect(rows[1].text).toContain('摸摸牠就會說');
    expect(rows[2].text).toContain('♥7');
    rows = whisperRows(hearWhisper(s, id).state, id);
    expect(rows[0]).toEqual({ label: '剛認識', heard: true, text: `「${own[0]}」` });
    expect(rows[1].text).toBe(`「${own[1]}」`);
    expect(rows[2].heard).toBe(false);
    expect(whisperRows(s, 'nobody')).toEqual([]);
  });

  it('提示文字', () => {
    expect(whisperToast(0, 0)).toBe('');
    expect(whisperToast(1, 5)).toBe('記下一句新的悄悄話！骨頭幣 +5');
    expect(whisperToast(3, 15)).toBe('記下 3 句新的悄悄話！骨頭幣 +15');
  });

  it('換日、摸摸都不會把記下的悄悄話清掉；讀檔整理壞掉的值，舊存檔從 0 開始', () => {
    const s = hearWhisper(fresh(), id).state;
    const later = petDog(s, id, NOW + 3 * 24 * 60 * 60 * 1000).state;
    expect(heardCount(later, id)).toBe(1);
    expect(sanitizeState(JSON.parse(JSON.stringify(later)), NOW).bond.heard).toEqual({ [id]: 1 });

    expect(sanitizeBond({ heard: { [id]: 9.5, nobody: 2, x: 'a' } }).heard).toEqual({ [id]: 3 });
    expect(sanitizeBond({ heard: { [id]: 0 } }).heard).toEqual({});
    expect(sanitizeBond({ heard: 'x' }).heard).toEqual({});
    const old = { ...s, bond: { ...s.bond, heard: undefined } } as unknown as typeof s;
    expect(heardCount(old, id)).toBe(0);
    expect(hearWhisper(old, id).fresh).toBe(1);
  });
});
