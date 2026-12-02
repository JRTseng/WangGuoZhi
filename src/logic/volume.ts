/**
 * 音量（T051）：音樂與音效各自有「小／中／大」三段，設定面板按一下換下一段。
 * 「中」就是原本的音量，舊存檔沒有這個欄位時補「中」，聽起來和以前一樣。
 */

export type VolumeLevel = 1 | 2 | 3;

export const VOLUME_LEVELS: readonly VolumeLevel[] = [1, 2, 3];

export const DEFAULT_VOLUME: VolumeLevel = 2;

export const VOLUME_LABEL: Readonly<Record<VolumeLevel, string>> = { 1: '小', 2: '中', 3: '大' };

/** 每一段是原本音量的幾倍 */
export const VOLUME_GAIN: Readonly<Record<VolumeLevel, number>> = { 1: 0.4, 2: 1, 3: 1.6 };

export function isVolumeLevel(v: unknown): v is VolumeLevel {
  return v === 1 || v === 2 || v === 3;
}

/** 這一段的音量倍數；認不得的值當成「中」 */
export function volumeGain(level: unknown): number {
  return VOLUME_GAIN[isVolumeLevel(level) ? level : DEFAULT_VOLUME];
}

/** 按一下換下一段：小 → 中 → 大 → 小 */
export function nextVolume(level: VolumeLevel): VolumeLevel {
  return level === 3 ? 1 : ((level + 1) as VolumeLevel);
}

/** 設定面板按鈕上的字 */
export function volumeText(level: VolumeLevel): string {
  return `音量 ${VOLUME_LABEL[level]}`;
}
