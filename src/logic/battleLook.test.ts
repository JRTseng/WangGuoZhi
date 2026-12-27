import { describe, expect, it } from 'vitest';
import { REGIONS } from '../data/regions';
import {
  BATTLE_BACKDROP_KEEP,
  battle3dWanted,
  battleBackdropKey,
  battleLook,
  touchBackdrop,
} from './battleLook';

describe('戰鬥 3D 背景（T080）', () => {
  it('每一章都有自己的樣子，名字各不相同', () => {
    const keys = new Set(REGIONS.map((r) => battleBackdropKey(r.theme, 844, 390, 2)));
    expect(keys.size).toBe(new Set(REGIONS.map((r) => r.theme)).size);
    for (const r of REGIONS) {
      const look = battleLook(r.theme);
      expect(look.id).toBe(r.theme);
      expect(look.crown.length).toBeGreaterThan(0);
    }
  });

  it('白天的章節是白天，本來就是晚上的章節照舊是晚上', () => {
    expect(battleLook('slope').night).toBe(false);
    expect(battleLook('snow').night).toBe(true);
    expect(battleLook('palace').festive).toBe(true);
  });

  it('畫面大小或倍數不同就是另一張圖', () => {
    const a = battleBackdropKey('slope', 844, 390, 2);
    expect(battleBackdropKey('slope', 844, 390, 2)).toBe(a);
    expect(battleBackdropKey('slope', 844, 390, 3)).not.toBe(a);
    expect(battleBackdropKey('slope', 390, 844, 2)).not.toBe(a);
    expect(a).toContain('1688x780');
  });

  it('低畫質與自動化測試預設不開，網址可以指定', () => {
    expect(battle3dWanted('', false, 'medium')).toBe(true);
    expect(battle3dWanted('', false, 'high')).toBe(true);
    expect(battle3dWanted('', false, 'low')).toBe(false);
    expect(battle3dWanted('', true, 'high')).toBe(false);
    expect(battle3dWanted('?battle3d=1', true, 'low')).toBe(true);
    expect(battle3dWanted('?fast=1&battle3d=0', false, 'high')).toBe(false);
  });

  it('畫好的圖只留最近用的幾張，最久沒用的丟掉', () => {
    let list: string[] = [];
    for (const k of ['a', 'b', 'c']) list = touchBackdrop(list, k).list;
    expect(list).toEqual(['a', 'b', 'c']);
    expect(list.length).toBe(BATTLE_BACKDROP_KEEP);
    // 再用一次 a：排到最後，不會被丟
    const again = touchBackdrop(list, 'a');
    expect(again).toEqual({ list: ['b', 'c', 'a'], drop: [] });
    const more = touchBackdrop(again.list, 'd');
    expect(more).toEqual({ list: ['c', 'a', 'd'], drop: ['b'] });
    expect(touchBackdrop(['x', 'y'], 'z', 1)).toEqual({ list: ['z'], drop: ['x', 'y'] });
  });
});
