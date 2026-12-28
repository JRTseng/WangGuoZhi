import { describe, expect, it } from 'vitest';
import { REGIONS } from '../data/regions';
import {
  TOWER_BACKDROP_KEEP,
  TOWER_TIERS,
  tierMarks,
  touchTowerBackdrop,
  tower3dWanted,
  towerBackdropKey,
  towerLook,
  towerRect,
} from './towerLook';

describe('登天塔 3D 背景（T081）', () => {
  it('每一章都有自己的樣子，名字各不相同', () => {
    const f = { x: 140, y: 223 };
    const keys = new Set(REGIONS.map((r) => towerBackdropKey(r.theme, 844, 390, 2, f)));
    expect(keys.size).toBe(new Set(REGIONS.map((r) => r.theme)).size);
    for (const r of REGIONS) expect(towerLook(r.theme).id).toBe(r.theme);
    expect(towerLook('slope').night).toBe(false);
    expect(towerLook('snow').night).toBe(true);
  });

  it('畫面大小、倍數或塔的位置不一樣就是另一張圖', () => {
    const f = { x: 140, y: 223 };
    const a = towerBackdropKey('cloud', 844, 390, 2, f);
    expect(towerBackdropKey('cloud', 844, 390, 2, { x: 140.2, y: 223.1 })).toBe(a);
    expect(towerBackdropKey('cloud', 844, 390, 3, f)).not.toBe(a);
    expect(towerBackdropKey('cloud', 700, 390, 2, f)).not.toBe(a);
    expect(towerBackdropKey('cloud', 844, 390, 2, { x: 125, y: 223 })).not.toBe(a);
  });

  it('塔畫在左邊一條，寬度最多 240、窄畫面是三成', () => {
    expect(towerRect(844, 390, 56)).toEqual({ x: 20, y: 68, width: 240, height: 310 });
    expect(towerRect(600, 390, 56).width).toBe(180);
  });

  it('低畫質與自動化測試預設不開，網址可以強制開關', () => {
    expect(tower3dWanted('', false, 'high')).toBe(true);
    expect(tower3dWanted('', false, 'medium')).toBe(true);
    expect(tower3dWanted('', false, 'low')).toBe(false);
    expect(tower3dWanted('', true, 'high')).toBe(false);
    expect(tower3dWanted('?tower3d=1', true, 'low')).toBe(true);
    expect(tower3dWanted('?fast=1&tower3d=0', false, 'high')).toBe(false);
  });

  it('畫好的圖只留最近用的幾張', () => {
    let list: string[] = [];
    for (const k of ['a', 'b', 'a']) list = touchTowerBackdrop(list, k).list;
    expect(list).toEqual(['b', 'a']);
    const next = touchTowerBackdrop(list, 'c');
    expect(next.list).toHaveLength(TOWER_BACKDROP_KEEP);
    expect(next.drop).toEqual(['b']);
  });

  it('十格的樣子：爬完的打勾、正在爬的寫進度、還沒到的只寫層數', () => {
    const none = tierMarks(0);
    expect(none).toHaveLength(TOWER_TIERS);
    expect(none[0]).toEqual({ tier: 0, state: 'here', label: '0／10', progress: 0 });
    expect(none[1]).toEqual({ tier: 1, state: 'todo', label: '20', progress: 0 });

    const mid = tierMarks(23);
    expect(mid.map((m) => m.state).slice(0, 4)).toEqual(['done', 'done', 'here', 'todo']);
    expect(mid[1].label).toBe('20 ✓');
    expect(mid[2].label).toBe('23／30');
    expect(mid[2].progress).toBeCloseTo(0.3);

    // 剛好爬完一格：那一格打勾，上面一格從 0 開始
    const edge = tierMarks(30);
    expect(edge[2].state).toBe('done');
    expect(edge[3]).toMatchObject({ state: 'here', label: '30／40', progress: 0 });

    const top = tierMarks(100);
    expect(top.every((m) => m.state === 'done')).toBe(true);
    expect(tierMarks(999)[9].label).toBe('100 ✓');
    expect(tierMarks(-5)[0].label).toBe('0／10');
  });
});
