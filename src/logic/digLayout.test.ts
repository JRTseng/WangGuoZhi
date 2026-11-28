import { describe, expect, it } from 'vitest';
import { DIG_CELLS, DIG_COLS } from './dig';
import { digLayout } from './digLayout';

describe('聞聞挖寶的排版', () => {
  for (const [w, h] of [
    [844, 390],
    [667, 375],
    [932, 430],
  ] as const) {
    it(`${w}×${h}：土堆都在畫面裡、不重疊、夠大好點`, () => {
      const l = digLayout(w, h);
      expect(l.cells).toHaveLength(DIG_CELLS);
      for (const c of l.cells) {
        expect(c.x).toBeGreaterThanOrEqual(0);
        expect(c.x + c.width).toBeLessThanOrEqual(w);
        // 不蓋到標題列與計分那一行
        expect(c.y).toBeGreaterThanOrEqual(56 + 30);
        expect(c.y + c.height).toBeLessThanOrEqual(h);
        expect(c.width).toBeGreaterThanOrEqual(44);
        expect(c.height).toBeGreaterThanOrEqual(44);
      }
      // 同一列一格接一格，下一列在正下方
      expect(l.cells[1].x).toBe(l.cells[0].x + l.cells[0].width);
      expect(l.cells[DIG_COLS].y).toBe(l.cells[0].y + l.cells[0].height);
      expect(l.cells[DIG_COLS].x).toBe(l.cells[0].x);
      // 左右置中
      const right = w - (l.grid.x + l.grid.width);
      expect(Math.abs(l.grid.x - right)).toBeLessThanOrEqual(1);
    });
  }
});
