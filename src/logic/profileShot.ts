import type { Rect } from './layout';

/**
 * 名片存成圖片（T066）：把城主名片畫面（標題列以下）截成一張 PNG，
 * 手機用系統的分享選單送出去、電腦直接下載。這裡只有算檔名、範圍與解碼的純函式。
 */

const pad = (n: number): string => String(n).padStart(2, '0');
/** 把時間換成手機當地的年月日時分（tzOffsetMin 是 Date.getTimezoneOffset()） */
function localParts(now: number, tzOffsetMin: number) {
  const d = new Date(now - tzOffsetMin * 60_000);
  return {
    y: d.getUTCFullYear(),
    mo: pad(d.getUTCMonth() + 1),
    d: pad(d.getUTCDate()),
    h: pad(d.getUTCHours()),
    mi: pad(d.getUTCMinutes()),
  };
}

/** 圖片的檔名，例：「wangguozhi-card-20261220-0030.png」 */
export function profileShotFileName(now: number, tzOffsetMin: number): string {
  const p = localParts(now, tzOffsetMin);
  return `wangguozhi-card-${p.y}${p.mo}${p.d}-${p.h}${p.mi}.png`;
}

/** 圖片上名片最下面那行字，例：「汪國志・2026/12/20」；有版本就接在後面 */
export function profileShotFooter(now: number, tzOffsetMin: number, version = ''): string {
  const p = localParts(now, tzOffsetMin);
  const v = version.trim();
  return `汪國志・${p.y}/${p.mo}/${p.d}${v ? `・${v}` : ''}`;
}

/**
 * 要截的範圍（畫布像素）：標題列以下整個畫面。
 * view 是版面大小、bar 是標題列高度、scale 是解析度倍數（T008：畫布＝版面 × 倍數）。
 */
export function profileShotArea(view: { w: number; h: number }, bar: number, scale: number): Rect {
  const s = scale > 0 ? scale : 1;
  const top = Math.max(0, Math.min(view.h, bar));
  return {
    x: 0,
    y: Math.round(top * s),
    width: Math.max(1, Math.round(view.w * s)),
    height: Math.max(1, Math.round((view.h - top) * s)),
  };
}

export type ShotDelivery = 'share' | 'download';

/**
 * 圖片怎麼交給玩家：手機（手指操作、系統能分享檔案）開分享選單，可以存到相簿或傳給朋友；
 * 其他情況直接下載成檔案。
 */
export function shotDelivery(env: {
  canShareFiles: boolean;
  coarsePointer: boolean;
}): ShotDelivery {
  return env.canShareFiles && env.coarsePointer ? 'share' : 'download';
}

/** 把「data:image/png;base64,....」解成位元組；不是 base64 的 PNG 資料回傳 null */
export function pngBytesFromDataUrl(dataUrl: unknown): Uint8Array | null {
  if (typeof dataUrl !== 'string') return null;
  const m = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!m) return null;
  let bin: string;
  try {
    bin = atob(m[1]);
  } catch {
    return null;
  }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  // PNG 開頭固定是 89 50 4E 47
  if (bytes.length < 8 || bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e) return null;
  return bytes;
}
