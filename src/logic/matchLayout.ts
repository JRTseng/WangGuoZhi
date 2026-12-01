import type { Rect } from './layout';
import { MATCH_CELLS, MATCH_COLS, MATCH_ROWS } from './match';

/**
 * 每日小遊戲「翻牌找夥伴」（T050）場上的排版，只做橫式（遊戲固定橫向）。
 * 左邊留一條給上場的狗站，右邊是牌。
 * 開始前選狗的視窗和接飛盤共用同一套排版（frisbeeLayout）。
 */
export interface MatchLayout {
  /** 整片牌佔的範圍 */
  grid: Rect;
  /** 每一張牌可以點的範圍（一列一列由左到右，彼此相連） */
  cells: Rect[];
  /** 牌畫出來比可點的範圍四邊各縮多少 */
  pad: number;
  /** 上方的計分文字（左上角）與右邊的提示（右上角） */
  score: { x: number; y: number };
  tip: { x: number; y: number };
  /** 上場那隻狗站的位置（腳底）與縮放 */
  dog: { x: number; y: number };
  dogScale: number;
}

const MAX_CELL_WIDTH = 108;
const MAX_CELL_HEIGHT = 136;
const MARGIN = 16;
/** 計分那一行佔的高度 */
const HUD = 38;
/** 左邊留給狗站的寬度 */
const DOG_STRIP = 104;

export function matchLayout(w: number, h: number, top = 56): MatchLayout {
  const cw = Math.min(MAX_CELL_WIDTH, Math.floor((w - MARGIN - DOG_STRIP) / MATCH_COLS));
  const ch = Math.min(MAX_CELL_HEIGHT, Math.floor((h - top - HUD - 8) / MATCH_ROWS));
  const gw = cw * MATCH_COLS;
  const gh = ch * MATCH_ROWS;
  const grid: Rect = {
    x: DOG_STRIP + Math.round((w - MARGIN - DOG_STRIP - gw) / 2),
    y: top + HUD + Math.round((h - top - HUD - 8 - gh) / 2),
    width: gw,
    height: gh,
  };
  const cells: Rect[] = Array.from({ length: MATCH_CELLS }, (_, i) => ({
    x: grid.x + (i % MATCH_COLS) * cw,
    y: grid.y + Math.floor(i / MATCH_COLS) * ch,
    width: cw,
    height: ch,
  }));
  return {
    grid,
    cells,
    pad: 5,
    score: { x: MARGIN, y: top + 8 },
    tip: { x: w - MARGIN, y: top + 8 },
    dog: { x: Math.round(grid.x / 2) + 4, y: grid.y + gh - 14 },
    dogScale: 0.5,
  };
}
