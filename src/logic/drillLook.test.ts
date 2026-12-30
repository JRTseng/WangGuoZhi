import { describe, expect, it } from 'vitest';
import {
  DRILL_BACKDROP_KEEP,
  DRILL_CAMERA,
  DRILL_FENCE_Z,
  DRILL_FIELD,
  DRILL_PROPS,
  drill3dWanted,
  drillBackdropKey,
  drillFieldHalf,
  drillHorizon,
  drillLook,
  drillVeil,
  onDrillField,
  touchDrillBackdrop,
} from './drillLook';

describe('訓練場 3D 背景的規則（T083）', () => {
  it('站在場邊看：地平線在畫面中間偏上，下面一大片沙地', () => {
    const y = drillHorizon('yard');
    expect(y).toBeGreaterThan(0.35);
    expect(y).toBeLessThan(0.5);
  });

  it('從高處往下看：看不到天空，整個畫面都是地', () => {
    expect(drillHorizon('pit')).toBeLessThan(0);
    expect(DRILL_CAMERA.pit.pitch).toBeGreaterThan(DRILL_CAMERA.yard.pitch);
  });

  it('沙地前窄後寬', () => {
    expect(drillFieldHalf(DRILL_FIELD.front)).toBe(DRILL_FIELD.halfFront);
    expect(drillFieldHalf(DRILL_FIELD.back)).toBe(DRILL_FIELD.halfBack);
    expect(drillFieldHalf(-20)).toBeGreaterThan(DRILL_FIELD.halfFront);
    expect(drillFieldHalf(-20)).toBeLessThan(DRILL_FIELD.halfBack);
    // 超出前後就用最前、最後那一排的寬度
    expect(drillFieldHalf(100)).toBe(DRILL_FIELD.halfFront);
    expect(drillFieldHalf(-100)).toBe(DRILL_FIELD.halfBack);
  });

  it('沙地中間留空：沒有東西擺在沙地上', () => {
    expect(onDrillField(0, -20)).toBe(true);
    expect(onDrillField(0, DRILL_FENCE_Z)).toBe(false);
    for (const p of DRILL_PROPS) {
      expect(onDrillField(p.x, p.z), `${p.kind} (${p.x}, ${p.z})`).toBe(false);
    }
  });

  it('木人樁、箭靶、跳欄、梅花樁都有，營帳與瞭望台在木柵後面', () => {
    const kinds = new Set(DRILL_PROPS.map((p) => p.kind));
    for (const k of ['dummy', 'target', 'hurdle', 'posts', 'rack', 'drum'] as const) {
      expect(kinds.has(k), k).toBe(true);
    }
    for (const p of DRILL_PROPS) {
      const behind = p.z < DRILL_FENCE_Z;
      expect(behind, `${p.kind} (${p.x}, ${p.z})`).toBe(p.kind === 'tent' || p.kind === 'watch');
    }
  });

  it('照主頁背景換配色，本來是晚上的背景照舊是晚上', () => {
    expect(drillLook('slope').night).toBe(false);
    expect(drillLook('snow').night).toBe(true);
    expect(drillLook('slope').ground).not.toEqual(drillLook('bamboo').ground);
  });

  it('圖的名字：背景、鏡頭、畫面大小不一樣就是另一張', () => {
    const a = drillBackdropKey('slope', 'yard', 844, 390, 2);
    expect(drillBackdropKey('slope', 'yard', 844, 390, 2)).toBe(a);
    expect(drillBackdropKey('slope', 'pit', 844, 390, 2)).not.toBe(a);
    expect(drillBackdropKey('bamboo', 'yard', 844, 390, 2)).not.toBe(a);
    expect(drillBackdropKey('slope', 'yard', 844, 390, 3)).not.toBe(a);
  });

  it('低畫質與自動化測試預設不開，網址可以強制開關', () => {
    expect(drill3dWanted('', false, 'high')).toBe(true);
    expect(drill3dWanted('', false, 'low')).toBe(false);
    expect(drill3dWanted('', true, 'high')).toBe(false);
    expect(drill3dWanted('?drill3d=1', true, 'low')).toBe(true);
    expect(drill3dWanted('?drill3d=0', false, 'high')).toBe(false);
  });

  it('最多留三張，最久沒用的先丟', () => {
    let list: string[] = [];
    for (const k of ['a', 'b', 'c']) list = touchDrillBackdrop(list, k).list;
    expect(list).toHaveLength(DRILL_BACKDROP_KEEP);
    const next = touchDrillBackdrop(touchDrillBackdrop(list, 'a').list, 'd');
    expect(next.drop).toEqual(['b']);
    expect(next.list).toEqual(['c', 'a', 'd']);
  });

  it('列表上面那層米色：晚上蓋厚一點，深色的字才看得到', () => {
    expect(drillVeil(true)).toBeGreaterThan(drillVeil(false));
    expect(drillVeil(true)).toBeLessThan(1);
    expect(drillVeil(false)).toBeGreaterThan(0);
  });
});
