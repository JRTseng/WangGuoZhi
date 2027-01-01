import type { ThemeId } from '../data/regions';
import { touchBackdrop } from './battleLook';
import { DRILL_FIELD, drillFieldHalf } from './drillLook';
import type { Rect } from './layout';
import { lobbyLook, lobbyLookKey, type LobbyLook } from './lobbyLook';
import { layoutPicker } from './pickerLayout';

/**
 * 選隊伍畫面 3D 背景（T085）的規則。場景是營地裡的「點兵場」：從高處往下看一大片踩平的沙地，
 * 左邊地上排著九張草蓆（三排、每排三張），剛好在陣型九宮格每一格的後面；
 * 右邊是一座點將台（木台、階梯、令旗、放令箭的桌子），旁邊戰鼓、兵器架、旗子與營帳。
 * 組隊編排與出征選隊伍共用；兩個畫面的九宮格高度不一樣，所以草蓆各排一次。
 * 配色照玩家選的主頁背景（主頁那十二張的設定），蓋場景在 src/scenes/components/team3d.ts。
 * 背景不會動，蓋好只畫一張圖留著。
 */

export interface TeamCamera {
  radius: number;
  target: readonly [number, number, number];
  fov: number;
  /** 往下看幾度 */
  pitch: number;
}

/** 和練武場從高處看的那個鏡頭一樣：整個畫面都是地，木柵剛好在標題列下面 */
export const TEAM_CAMERA: TeamCamera = { radius: 50.6, target: [0, 0, -21.6], fov: 34, pitch: 32 };

const rad = (deg: number): number => (deg * Math.PI) / 180;

/** 鏡頭在哪裡（x 一定是 0） */
export function teamEye(): { y: number; z: number } {
  const c = TEAM_CAMERA;
  return {
    y: c.target[1] + Math.sin(rad(c.pitch)) * c.radius,
    z: c.target[2] + Math.cos(rad(c.pitch)) * c.radius,
  };
}

/**
 * 畫面上的一點（nx、ny 都是 0～1，左上角是 0、0）落在地上的哪裡。
 * 這個鏡頭整個畫面都是地，所以一定有答案。aspect 是畫面的寬除以高。
 */
export function teamGroundAt(nx: number, ny: number, aspect: number): { x: number; z: number } {
  const c = TEAM_CAMERA;
  const half = Math.tan(rad(c.fov / 2));
  // 這一點的視線比水平低幾度
  const down = rad(c.pitch) + Math.atan((ny * 2 - 1) * half);
  const eye = teamEye();
  const ground = eye.y / Math.tan(down);
  // 沿著鏡頭正前方的距離（算左右要用這個）
  const along = Math.hypot(ground, eye.y) * Math.cos(down - rad(c.pitch));
  return { x: (nx * 2 - 1) * half * aspect * along, z: eye.z - ground };
}

/** 哪一個畫面的九宮格：team 是組隊編排，go 是出征選隊伍（下面要留位置給出發按鈕，比較矮） */
export type TeamBoard = 'team' | 'go';

/** 標題列的高度，兩個畫面都一樣 */
const BAR = 56;

/** 九宮格的九個格子在畫面上的位置（和 TeamScene、ExpeditionScene 橫式的排法一樣） */
export function teamBoardCells(w: number, h: number, board: TeamBoard): Rect[] {
  const l = layoutPicker({
    w,
    h,
    landscape: true,
    top: BAR + 6,
    bottom: h - 12,
    slotsBottom: board === 'go' ? h - 66 - 48 : undefined,
    roleCount: 7,
    statusCount: 3,
  });
  return l.boardCells.flat();
}

export interface TeamMat {
  x: number;
  z: number;
  /** 草蓆的半徑 */
  r: number;
}

/** 草蓆最大、最小多大（格子很寬或很窄的時候不要跟著變得太誇張） */
export const TEAM_MAT_RADIUS = { min: 1.6, max: 3.2 };

/** 九張草蓆擺在地上的哪裡：每一格的中心往下一點（角色的頭在格子上半，草蓆在牠腳下） */
export function teamMats(w: number, h: number, board: TeamBoard): TeamMat[] {
  const aspect = w / h;
  return teamBoardCells(w, h, board).map((c) => {
    const ny = (c.y + c.height * 0.56) / h;
    const mid = teamGroundAt((c.x + c.width / 2) / w, ny, aspect);
    const left = teamGroundAt(c.x / w, ny, aspect);
    const right = teamGroundAt((c.x + c.width) / w, ny, aspect);
    const top = teamGroundAt((c.x + c.width / 2) / w, c.y / h, aspect);
    const bottom = teamGroundAt((c.x + c.width / 2) / w, (c.y + c.height) / h, aspect);
    // 左右、前後都要放得進格子裡
    const fit = Math.min((right.x - left.x) / 2, (bottom.z - top.z) / 2) * 0.8;
    const r = Math.min(TEAM_MAT_RADIUS.max, Math.max(TEAM_MAT_RADIUS.min, fit));
    return { x: mid.x, z: mid.z, r };
  });
}

/** 草蓆底下那一塊踩平的泥地有多大：把九張草蓆框起來，四周再多留一點（寬螢幕的草蓆會排到沙地外面） */
export function teamMatPatch(mats: readonly TeamMat[]): {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
} {
  const pad = 2.2;
  return {
    x0: Math.min(...mats.map((m) => m.x - m.r)) - pad,
    x1: Math.max(...mats.map((m) => m.x + m.r)) + pad,
    z0: Math.min(...mats.map((m) => m.z - m.r)) - pad,
    z1: Math.max(...mats.map((m) => m.z + m.r)) + pad,
  };
}

/** 點將台在哪裡、多大（台面的寬與深） */
export const TEAM_STAGE = { x: 13, z: -25, width: 11, depth: 7.5, height: 1.5 };

export type TeamPropKind = 'stage' | 'drum' | 'rack' | 'banner' | 'brazier' | 'tent' | 'watch';

export interface TeamProp {
  kind: TeamPropKind;
  x: number;
  z: number;
  /** 轉幾度（弧度）或放大幾倍，看是哪一種 */
  turn?: number;
  scale?: number;
}

/** 點兵場擺了什麼、擺在哪裡：左邊留給草蓆，東西都在右邊與後面 */
export const TEAM_PROPS: readonly TeamProp[] = [
  { kind: 'stage', x: TEAM_STAGE.x, z: TEAM_STAGE.z },
  // 點將台兩旁
  { kind: 'drum', x: 5.5, z: -35.5 },
  { kind: 'drum', x: 22.5, z: -35.5 },
  { kind: 'brazier', x: 5, z: -15.5 },
  { kind: 'brazier', x: 22, z: -14.5 },
  { kind: 'rack', x: 29, z: -26, turn: 0.9 },
  { kind: 'rack', x: 25, z: -4, turn: 0.7 },
  // 後面一排旗子（木柵前面）
  { kind: 'banner', x: -27, z: -47.5 },
  { kind: 'banner', x: -17, z: -47.5 },
  { kind: 'banner', x: -6.6, z: -48.5 },
  { kind: 'banner', x: 5.4, z: -48.5 },
  { kind: 'banner', x: 16, z: -47.5 },
  { kind: 'banner', x: 26, z: -47.5 },
  // 木柵後面
  { kind: 'tent', x: -19, z: -59, scale: 1.5, turn: 0.3 },
  { kind: 'tent', x: -31, z: -64, scale: 1.8, turn: -0.2 },
  { kind: 'watch', x: 21, z: -59 },
  { kind: 'tent', x: 33, z: -65, scale: 1.6, turn: -0.35 },
];

/** 這個位置是不是在沙地上（沙地和練武場是同一塊） */
export function onTeamField(x: number, z: number, margin = 0): boolean {
  const f = DRILL_FIELD;
  if (z > f.front + margin || z < f.back - margin) return false;
  return Math.abs(x) < drillFieldHalf(z) + margin;
}

/** 選隊伍用白天的樣子（本來就是晚上的背景照舊是晚上） */
export function teamLook(theme: ThemeId): LobbyLook {
  return lobbyLook(theme, 'day');
}

/** 畫好的圖叫什麼名字：同一張背景、同一種九宮格、同樣大小的畫面共用一張 */
export function teamBackdropKey(
  theme: ThemeId,
  board: TeamBoard,
  w: number,
  h: number,
  ratio: number,
): string {
  const size = `${Math.round(w * ratio)}x${Math.round(h * ratio)}`;
  return `team3d|${board}|${lobbyLookKey(theme, 'day')}|${size}`;
}

/**
 * 選隊伍要不要用 3D 背景：低畫質不開；網址 team3d=0 關掉、team3d=1 強制打開。
 * 自動化測試的機器沒有顯示卡，預設不開。
 */
export function team3dWanted(search: string, webdriver: boolean, quality: string): boolean {
  const q = new URLSearchParams(search).get('team3d');
  if (q === '0') return false;
  if (q === '1') return true;
  return !webdriver && quality !== 'low';
}

/** 畫好的圖最多留幾張（兩種九宮格各一張，再留一張給換過主頁背景的） */
export const TEAM_BACKDROP_KEEP = 3;

/** 記下剛用過哪一張，超過上限回傳要丟掉的（和戰鬥背景同一套） */
export function touchTeamBackdrop(
  list: readonly string[],
  key: string,
): { list: string[]; drop: string[] } {
  return touchBackdrop(list, key, TEAM_BACKDROP_KEEP);
}

/**
 * 3D 背景上面蓋多厚的一層米色，九宮格下面那行深色小字才清楚。
 * 晚上的背景很暗，所以蓋厚一點。
 */
export function teamVeil(night: boolean): number {
  return night ? 0.4 : 0.2;
}

/**
 * 3D 背景換上去以後，九宮格變成半透明的，看得到後面的草蓆：
 * row 是三排的底、cell 是空著的格子（有角色的格子照舊不透明）。
 */
export const TEAM_GLASS = { row: 0.1, cell: 0.14 };
