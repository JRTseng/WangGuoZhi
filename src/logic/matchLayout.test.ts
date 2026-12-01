import { describe, expect, it } from 'vitest';
import { MATCH_CELLS, MATCH_COLS } from './match';
import { matchLayout } from './matchLayout';

describe('翻牌找夥伴的排版', () => {
  for (const [w, h] of [
    [844, 390],
    [667, 375],
    [932, 430],
  ] as const) {
    it(`${w}×${h}：牌都在畫面裡、不重疊、夠大好點，左邊留位子給狗`, () => {
      const l = matchLayout(w, h);
      expect(l.cells).toHaveLength(MATCH_CELLS);
      for (const c of l.cells) {
        expect(c.x).toBeGreaterThanOrEqual(0);
        expect(c.x + c.width).toBeLessThanOrEqual(w);
        // 不蓋到標題列與計分那一行
        expect(c.y).toBeGreaterThanOrEqual(56 + 30);
        expect(c.y + c.height).toBeLessThanOrEqual(h);
        expect(c.width - l.pad * 2).toBeGreaterThanOrEqual(60);
        expect(c.height - l.pad * 2).toBeGreaterThanOrEqual(80);
      }
      // 同一列一張接一張，下一列在正下方
      expect(l.cells[1].x).toBe(l.cells[0].x + l.cells[0].width);
      expect(l.cells[MATCH_COLS].y).toBe(l.cells[0].y + l.cells[0].height);
      expect(l.cells[MATCH_COLS].x).toBe(l.cells[0].x);
      // 狗站在牌的左邊，不會被牌蓋住
      expect(l.dog.x).toBeGreaterThan(30);
      expect(l.dog.x).toBeLessThan(l.grid.x - 30);
      expect(l.dog.y).toBeLessThanOrEqual(h);
    });
  }
});
