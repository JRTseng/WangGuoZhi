import { describe, expect, it } from 'vitest';
import { REGIONS } from '../data/regions';
import { layoutPath } from './layout';
import {
  MAP_BACKDROP_KEEP,
  MAP_CAMERA,
  groundUnder,
  hidesBehind,
  map3dWanted,
  mapBackdropKey,
  mapEye,
  mapLook,
  mapStopKinds,
  mapVeil,
  touchMapBackdrop,
} from './mapLook';

const PTS = layoutPath(5, { x: 70, y: 174, width: 704, height: 146 }, true);

describe('出征地圖 3D 背景（T082）', () => {
  it('每一章都有自己的樣子，名字各不相同', () => {
    const keys = new Set(REGIONS.map((r) => mapBackdropKey(r.theme, 844, 390, 2, PTS)));
    expect(keys.size).toBe(new Set(REGIONS.map((r) => r.theme)).size);
    for (const r of REGIONS) expect(mapLook(r.theme).id).toBe(r.theme);
  });

  it('畫面大小、倍數或圓點的位置不一樣就是另一張圖', () => {
    const a = mapBackdropKey('slope', 844, 390, 2, PTS);
    expect(
      mapBackdropKey(
        'slope',
        844,
        390,
        2,
        PTS.map((p) => ({ x: p.x + 0.2, y: p.y })),
      ),
    ).toBe(a);
    expect(mapBackdropKey('slope', 844, 390, 3, PTS)).not.toBe(a);
    expect(mapBackdropKey('slope', 700, 390, 2, PTS)).not.toBe(a);
    expect(mapBackdropKey('slope', 844, 390, 2, PTS.slice(0, 4))).not.toBe(a);
    expect(
      mapBackdropKey(
        'slope',
        844,
        390,
        2,
        PTS.map((p) => ({ x: p.x, y: p.y + 20 })),
      ),
    ).not.toBe(a);
  });

  it('預設開、低畫質與自動化測試不開，網址可以強制開關', () => {
    expect(map3dWanted('', false, 'high')).toBe(true);
    expect(map3dWanted('', false, 'low')).toBe(false);
    expect(map3dWanted('', true, 'high')).toBe(false);
    expect(map3dWanted('?map3d=1', true, 'low')).toBe(true);
    expect(map3dWanted('?map3d=0', false, 'high')).toBe(false);
  });

  it('最後一站是頭目的山寨，前面幾站輪流蓋不同的營地', () => {
    expect(mapStopKinds(5)).toEqual(['camp', 'fire', 'watch', 'drum', 'fort']);
    expect(mapStopKinds(1)).toEqual(['fort']);
    expect(mapStopKinds(0)).toEqual([]);
    const seven = mapStopKinds(7);
    expect(seven[6]).toBe('fort');
    expect(seven.slice(0, 6).includes('fort')).toBe(false);
  });

  it('畫面正中間落在鏡頭看的那一點；越下面越近、越右邊越右', () => {
    const mid = groundUnder(422, 195, 844, 390)!;
    expect(mid.x).toBeCloseTo(0, 5);
    expect(mid.z).toBeCloseTo(MAP_CAMERA.target[2], 5);
    const low = groundUnder(422, 300, 844, 390)!;
    expect(low.z).toBeGreaterThan(mid.z);
    expect(low.z).toBeLessThan(mapEye().z);
    const right = groundUnder(700, 195, 844, 390)!;
    expect(right.x).toBeGreaterThan(0);
    expect(groundUnder(144, 195, 844, 390)!.x).toBeCloseTo(-right.x, 5);
  });

  it('地平線藏在標題列後面：分頁以下整片都是地，五個圓點都落在地上', () => {
    expect(groundUnder(422, 0, 844, 390)).toBeNull();
    expect(groundUnder(422, 56, 844, 390)).not.toBeNull();
    const spots = PTS.map((p) => groundUnder(p.x, p.y, 844, 390)!);
    for (const s of spots) expect(s).not.toBeNull();
    // 由左到右一站一站過去，站與站之間隔得開
    for (let i = 1; i < spots.length; i++) {
      expect(spots[i].x).toBeGreaterThan(spots[i - 1].x);
      expect(Math.hypot(spots[i].x - spots[i - 1].x, spots[i].z - spots[i - 1].z)).toBeGreaterThan(
        20,
      );
    }
  });

  it('樹種在圓點正前方會擋到，種在旁邊或後面不會', () => {
    const stop = { x: 0, z: -70 };
    expect(hidesBehind(0, -60, 8, stop, 6)).toBe(true);
    expect(hidesBehind(10, -60, 8, stop, 6)).toBe(false);
    expect(hidesBehind(0, -80, 8, stop, 6)).toBe(false);
    expect(hidesBehind(0, -20, 8, stop, 6)).toBe(false);
  });

  it('最多留三張；3D 背景上面那層比原本薄，晚上更薄', () => {
    let list: string[] = [];
    for (const k of ['a', 'b', 'c']) list = touchMapBackdrop(list, k).list;
    const next = touchMapBackdrop(list, 'd');
    expect(next.list).toHaveLength(MAP_BACKDROP_KEEP);
    expect(next.drop).toEqual(['a']);
    expect(mapVeil(false)).toBeLessThan(0.35);
    expect(mapVeil(true)).toBeLessThan(mapVeil(false));
  });
});
