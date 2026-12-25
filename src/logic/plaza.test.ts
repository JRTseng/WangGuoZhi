import { describe, expect, it } from 'vitest';
import { findDog } from '../data/dogs';
import { createRng } from './battle';
import { rectInside, rectsOverlap } from './layout';
import {
  BLINK_MAX_MS,
  BLINK_MIN_MS,
  PLAZA_ACTORS,
  PLAZA_LAYERS,
  PLAZA_MAX_PAN,
  PLAZA_PAN_STRETCH,
  PLAZA_PARALLAX,
  breathMs,
  bubbleRect,
  canStand,
  clampPan,
  depthScale,
  layerMargin,
  nextBlinkMs,
  nextLine,
  pathClear,
  photoSpots,
  pickTarget,
  plazaButtons,
  plazaGround,
  plazaWorld,
  startSpots,
} from './plaza';

const W = 844;
const H = 390;
const g = plazaGround(W, H);

describe('Q 版廣場：角色與台詞', () => {
  it('五隻狗將都是遊戲裡有的角色，每隻至少兩句不重複的話', () => {
    expect(PLAZA_ACTORS.map((a) => a.id)).toEqual([
      'daer',
      'heixuan',
      'changxu',
      'xiaosuan',
      'abai',
    ]);
    for (const a of PLAZA_ACTORS) {
      expect(findDog(a.id), a.id).toBeTruthy();
      expect(a.lines.length).toBeGreaterThanOrEqual(2);
      expect(new Set(a.lines).size).toBe(a.lines.length);
    }
  });

  it('連點輪流說下一句，說完一輪從頭來', () => {
    const lines = ['a', 'b', 'c'];
    expect(nextLine(lines, -1)).toBe(0);
    expect(nextLine(lines, 0)).toBe(1);
    expect(nextLine(lines, 2)).toBe(0);
    expect(nextLine([], -1)).toBe(-1);
  });
});

describe('Q 版廣場：拖曳景深', () => {
  it('越近的層動越多，天空最少、前景最多', () => {
    const order = ['sky', 'hall', 'mid', 'actors', 'front'] as const;
    for (let i = 1; i < order.length; i++) {
      expect(PLAZA_PARALLAX[order[i]]).toBeGreaterThan(PLAZA_PARALLAX[order[i - 1]]);
    }
    // 噴泉站在地面上，兩層要一起動才不會滑開
    expect(PLAZA_PARALLAX.ground).toBe(PLAZA_PARALLAX.mid);
    // 地面要比中景先畫
    expect(PLAZA_LAYERS.indexOf('ground')).toBeLessThan(PLAZA_LAYERS.indexOf('mid'));
  });

  it('拖曳量有上限，拖過頭只能再多拉一點；每層多留的邊夠用，不會露出邊', () => {
    expect(clampPan(50)).toBe(50);
    expect(clampPan(-PLAZA_MAX_PAN)).toBe(-PLAZA_MAX_PAN);
    expect(clampPan(9999)).toBe(PLAZA_MAX_PAN + PLAZA_PAN_STRETCH);
    expect(clampPan(-9999)).toBe(-(PLAZA_MAX_PAN + PLAZA_PAN_STRETCH));
    expect(clampPan(PLAZA_MAX_PAN + 8)).toBeLessThan(PLAZA_MAX_PAN + 8);
    for (const l of PLAZA_LAYERS) {
      expect(layerMargin(l)).toBeGreaterThanOrEqual(Math.abs(clampPan(9999)) * PLAZA_PARALLAX[l]);
    }
  });
});

describe('Q 版廣場：呼吸與眨眼', () => {
  it('眨眼間隔在 2 到 5 秒之間；每隻呼吸節奏不一樣', () => {
    expect(nextBlinkMs(0)).toBe(BLINK_MIN_MS);
    expect(nextBlinkMs(1)).toBe(BLINK_MAX_MS);
    expect(nextBlinkMs(0.5)).toBe((BLINK_MIN_MS + BLINK_MAX_MS) / 2);
    expect(new Set(PLAZA_ACTORS.map((_, i) => breathMs(i))).size).toBe(PLAZA_ACTORS.length);
  });
});

describe('Q 版廣場：走動', () => {
  it('一開始與合照的位置都站得住，而且在畫面裡', () => {
    for (const spots of [startSpots(g, 5), photoSpots(g, 5)]) {
      expect(spots).toHaveLength(5);
      for (const s of spots) expect(canStand(g, s.x, s.y), JSON.stringify(s)).toBe(true);
      expect(new Set(spots.map((s) => s.x)).size).toBe(5);
    }
  });

  it('噴泉與花台裡不能站', () => {
    for (const b of g.blocks) {
      expect(canStand(g, b.x + b.width / 2, b.y + b.height / 2)).toBe(false);
    }
    expect(canStand(g, -10, g.area.y + 10)).toBe(false);
  });

  it('隨便走一千步，每一步都落在能站的地方、路上也不穿過噴泉與花台', () => {
    const rng = createRng(20261225);
    for (const start of startSpots(g, 5)) {
      let at = start;
      let moved = 0;
      for (let i = 0; i < 200; i++) {
        const to = pickTarget(g, at, rng);
        expect(canStand(g, to.x, to.y)).toBe(true);
        expect(pathClear(g, at, to)).toBe(true);
        if (to.x !== at.x) moved++;
        at = to;
      }
      expect(moved).toBeGreaterThan(150);
    }
  });

  it('走遠縮小、走近放大', () => {
    expect(depthScale(g, g.area.y)).toBeCloseTo(0.82);
    expect(depthScale(g, g.area.y + g.area.height)).toBeCloseTo(1);
    expect(depthScale(g, -999)).toBeCloseTo(0.82);
  });
});

describe('Q 版廣場：泡泡與按鈕', () => {
  it('泡泡不超出畫面，螢幕只有 360 寬也一樣；尖角還是指著狗', () => {
    for (const viewW of [844, 360]) {
      for (const headX of [0, 20, viewW / 2, viewW - 20, viewW]) {
        const { rect, tailX } = bubbleRect(headX, 200, 224, 54, viewW);
        expect(rect.x).toBeGreaterThanOrEqual(8);
        expect(rect.x + rect.width).toBeLessThanOrEqual(viewW - 8);
        expect(tailX).toBeGreaterThan(rect.x);
        expect(tailX).toBeLessThan(rect.x + rect.width);
      }
    }
    // 頭太靠上面時泡泡也不會跑出畫面
    expect(bubbleRect(100, 10, 200, 54, 844).rect.y).toBeGreaterThanOrEqual(8);
  });

  it('四顆按鈕都在畫面裡、不互相重疊、至少 44 高', () => {
    const b = plazaButtons(W);
    const all = [b.back, b.mode, b.photo, b.hide];
    for (const r of all) {
      expect(rectInside(r, { x: 0, y: 0, width: W, height: H })).toBe(true);
      expect(r.height).toBeGreaterThanOrEqual(44);
    }
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) expect(rectsOverlap(all[i], all[j])).toBe(false);
    }
  });
});

describe('3D 版廣場（T073）：地面位置換成場景座標', () => {
  it('能走的範圍都在噴泉前面（噴泉半徑 2.4），左右對稱', () => {
    const { area } = g;
    const tl = plazaWorld(g, area.x, area.y);
    const br = plazaWorld(g, area.x + area.width, area.y + area.height);
    expect(tl.x).toBeCloseTo(-br.x);
    expect(tl.z).toBeGreaterThan(2.4);
    expect(br.z).toBeGreaterThan(tl.z);
    const mid = plazaWorld(g, area.x + area.width / 2, area.y);
    expect(mid.x).toBeCloseTo(0);
  });
});
