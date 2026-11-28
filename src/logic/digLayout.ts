import { DIG_CELLS, DIG_COLS, DIG_ROWS } from './dig';
import type { Rect } from './layout';

/**
 * 每日小遊戲「聞聞挖寶」（T047）場上的排版，只做橫式（遊戲固定橫向）。
 * 開始前選狗的視窗和接飛盤共用同一套排版（frisbeeLayout）。
 */
export interface DigLayout {
  /** 整片土堆佔的範圍 */
  grid: Rect;
  /** 每一格土堆（一列一列由左到右） */
  cells: Rect[];
  /** 上方的計分文字（左上角）與右邊的提示（右上角） */
  score: { x: number; y: number };
  tip: { x: number; y: number };
  /** 場上那隻狗的縮放 */
  dogScale: number;
}

const MAX_CELL_WIDTH = 112;
const MAX_CELL_HEIGHT = 96;
const MARGIN = 16;
/** 計分那一行佔的高度 */
const HUD = 38;

export function digLayout(w: number, h: number, top = 56): DigLayout {
  const cw = Math.min(MAX_CELL_WIDTH, Math.floor((w - MARGIN * 2) / DIG_COLS));
  const ch = Math.min(MAX_CELL_HEIGHT, Math.floor((h - top - HUD - 8) / DIG_ROWS));
  const grid: Rect = {
    x: Math.round((w - cw * DIG_COLS) / 2),
    y: h - 8 - ch * DIG_ROWS,
    width: cw * DIG_COLS,
    height: ch * DIG_ROWS,
  };
  const cells: Rect[] = Array.from({ length: DIG_CELLS }, (_, i) => ({
    x: grid.x + (i % DIG_COLS) * cw,
    y: grid.y + Math.floor(i / DIG_COLS) * ch,
    width: cw,
    height: ch,
  }));
  return {
    grid,
    cells,
    score: { x: MARGIN, y: top + 8 },
    tip: { x: w - MARGIN, y: top + 8 },
    dogScale: 0.4,
  };
}
