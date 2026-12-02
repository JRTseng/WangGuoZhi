import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VOLUME,
  VOLUME_GAIN,
  VOLUME_LEVELS,
  isVolumeLevel,
  nextVolume,
  volumeGain,
  volumeText,
} from './volume';

describe('音量三段', () => {
  it('「中」是原本的音量，小比較小、大比較大', () => {
    expect(DEFAULT_VOLUME).toBe(2);
    expect(volumeGain(2)).toBe(1);
    expect(volumeGain(1)).toBeLessThan(1);
    expect(volumeGain(1)).toBeGreaterThan(0);
    expect(volumeGain(3)).toBeGreaterThan(1);
    // 太大聲會破音，最多不到兩倍
    expect(VOLUME_GAIN[3]).toBeLessThan(2);
  });

  it('按一下換下一段，三下回到原本', () => {
    expect(nextVolume(1)).toBe(2);
    expect(nextVolume(2)).toBe(3);
    expect(nextVolume(3)).toBe(1);
    for (const v of VOLUME_LEVELS) expect(nextVolume(nextVolume(nextVolume(v)))).toBe(v);
  });

  it('認不得的值當成「中」', () => {
    expect(isVolumeLevel(0)).toBe(false);
    expect(isVolumeLevel(4)).toBe(false);
    expect(isVolumeLevel('2')).toBe(false);
    expect(isVolumeLevel(3)).toBe(true);
    expect(volumeGain(undefined)).toBe(1);
    expect(volumeGain(9)).toBe(1);
  });

  it('按鈕上的字', () => {
    expect(VOLUME_LEVELS.map(volumeText)).toEqual(['音量 小', '音量 中', '音量 大']);
  });
});
