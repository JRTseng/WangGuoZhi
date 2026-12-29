import type { ThemeId } from '../data/regions';
import { touchBackdrop } from './battleLook';
import { lobbyLook, lobbyLookKey, type LobbyLook } from './lobbyLook';

/**
 * 出征地圖 3D 背景（T082）的規則。場景是「從高處往下看的行軍路線」：一條土路彎過原野，
 * 每一關的圓點底下是一塊空地與一處營地，最後一關是頭目的山寨。
 * 天空、地面、樹的花葉、白天或晚上照那一章的配色（主頁那十二張背景的設定）；
 * 蓋場景在 src/scenes/components/map3d.ts。背景不會動，蓋好只畫一張圖留著。
 */

export interface Point {
  x: number;
  y: number;
}

/** 鏡頭：在高處往下看 pitch 度；畫面上的地平線藏在標題列後面，整個畫面都是地 */
export const MAP_CAMERA = {
  radius: 100,
  target: [0, 0, -78] as const,
  fov: 34,
  pitch: 15,
};

/** 鏡頭的眼睛在世界的哪裡 */
export function mapEye(): { x: number; y: number; z: number } {
  const p = (MAP_CAMERA.pitch * Math.PI) / 180;
  const [tx, ty, tz] = MAP_CAMERA.target;
  return {
    x: tx,
    y: ty + Math.sin(p) * MAP_CAMERA.radius,
    z: tz + Math.cos(p) * MAP_CAMERA.radius,
  };
}

/**
 * 畫面上的一點（畫面座標）落在地面的哪裡（世界座標 x、z）。
 * 用來把每一關的營地蓋在圓點正下方。點在地平線以上就沒有答案，回傳 null。
 */
export function groundUnder(
  sx: number,
  sy: number,
  w: number,
  h: number,
): { x: number; z: number } | null {
  const p = (MAP_CAMERA.pitch * Math.PI) / 180;
  const tanV = Math.tan((MAP_CAMERA.fov * Math.PI) / 360);
  const tanH = (tanV * w) / h;
  const nx = (sx / w) * 2 - 1;
  const ny = 1 - (sy / h) * 2;
  // 鏡頭的右、上、前三個方向
  const dx = nx * tanH;
  const dy = ny * tanV * Math.cos(p) - Math.sin(p);
  const dz = -ny * tanV * Math.sin(p) - Math.cos(p);
  if (dy >= -1e-6) return null;
  const eye = mapEye();
  const t = -eye.y / dy;
  return { x: eye.x + dx * t, z: eye.z + dz * t };
}

/** 每一站蓋什麼：營帳、火盆與兵器架、瞭望台、戰鼓，輪流；最後一站是頭目的山寨 */
export type MapStopKind = 'camp' | 'fire' | 'watch' | 'drum' | 'fort';

const STOP_CYCLE: readonly MapStopKind[] = ['camp', 'fire', 'watch', 'drum'];

export function mapStopKinds(count: number): MapStopKind[] {
  const n = Math.max(0, Math.floor(count));
  return Array.from({ length: n }, (_, i) =>
    i === n - 1 ? 'fort' : STOP_CYCLE[i % STOP_CYCLE.length],
  );
}

/** 出征地圖用白天的樣子（本來就是晚上的章節照舊是晚上） */
export function mapLook(theme: ThemeId): LobbyLook {
  return lobbyLook(theme, 'day');
}

/** 畫好的圖叫什麼名字：同一章、同樣大小的畫面、圓點在同樣的位置共用一張 */
export function mapBackdropKey(
  theme: ThemeId,
  w: number,
  h: number,
  ratio: number,
  stops: readonly Point[],
): string {
  const size = `${Math.round(w * ratio)}x${Math.round(h * ratio)}`;
  const at = stops.map((s) => `${Math.round(s.x)},${Math.round(s.y)}`).join(';');
  return `map3d|${lobbyLookKey(theme, 'day')}|${size}|${at}`;
}

/**
 * 出征地圖要不要用 3D 背景：低畫質不開；網址 map3d=0 關掉、map3d=1 強制打開。
 * 自動化測試的機器沒有顯示卡，預設不開。
 */
export function map3dWanted(search: string, webdriver: boolean, quality: string): boolean {
  const q = new URLSearchParams(search).get('map3d');
  if (q === '0') return false;
  if (q === '1') return true;
  return !webdriver && quality !== 'low';
}

/** 畫好的圖最多留幾張（十章換來換去，留最近看的三章） */
export const MAP_BACKDROP_KEEP = 3;

/** 記下剛用過哪一張，超過上限回傳要丟掉的（和戰鬥背景同一套） */
export function touchMapBackdrop(
  list: readonly string[],
  key: string,
): { list: string[]; drop: string[] } {
  return touchBackdrop(list, key, MAP_BACKDROP_KEEP);
}

/**
 * 3D 背景上面蓋多厚的一層米白色，圓點與關卡名字才清楚。
 * 原本畫的背景蓋 0.35；3D 的比較細緻，蓋薄一點才看得到，晚上的章節再薄一點免得發灰。
 */
export function mapVeil(night: boolean): number {
  return night ? 0.08 : 0.14;
}

/**
 * 一棵高 tall 的樹（或別的高東西）種在 (x, z)，會不會擋到後面的 target（圓點、路）。
 * 鏡頭從 +z 那邊斜斜往下看，所以東西會蓋住它正後方一段距離內的地面。
 */
export function hidesBehind(
  x: number,
  z: number,
  tall: number,
  target: { x: number; z: number },
  halfWidth: number,
): boolean {
  const reach = tall / Math.tan((MAP_CAMERA.pitch * Math.PI) / 180);
  const back = z - target.z;
  return Math.abs(x - target.x) < halfWidth && back > 0 && back < reach;
}
