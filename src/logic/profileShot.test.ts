import { describe, expect, it } from 'vitest';
import {
  pngBytesFromDataUrl,
  profileShotArea,
  profileShotFileName,
  profileShotFooter,
  shotDelivery,
} from './profileShot';

// 2026-12-19 16:30 UTC ＝ 台北 2026-12-20 00:30
const NOW = Date.UTC(2026, 11, 19, 16, 30);
const TAIPEI = -480;

describe('名片存成圖片（T066）', () => {
  it('檔名照手機當地的日期時間', () => {
    expect(profileShotFileName(NOW, TAIPEI)).toBe('wangguozhi-card-20261220-0030.png');
    expect(profileShotFileName(NOW, 0)).toBe('wangguozhi-card-20261219-1630.png');
    expect(profileShotFileName(Date.UTC(2027, 0, 5, 3, 7), 0)).toBe(
      'wangguozhi-card-20270105-0307.png',
    );
  });

  it('名片最下面那行字：遊戲名字、當地日期，有版本就接在後面', () => {
    expect(profileShotFooter(NOW, TAIPEI)).toBe('汪國志・2026/12/20');
    expect(profileShotFooter(NOW, 0, ' v0.1.0+abc1234 ')).toBe(
      '汪國志・2026/12/19・v0.1.0+abc1234',
    );
  });

  it('截標題列以下整個畫面，照解析度倍數放大', () => {
    expect(profileShotArea({ w: 844, h: 390 }, 56, 1)).toEqual({
      x: 0,
      y: 56,
      width: 844,
      height: 334,
    });
    expect(profileShotArea({ w: 844, h: 390 }, 56, 2.5)).toEqual({
      x: 0,
      y: 140,
      width: 2110,
      height: 835,
    });
    // 怪數字不會算出負的或零
    const odd = profileShotArea({ w: 844, h: 390 }, 999, 0);
    expect(odd.width).toBe(844);
    expect(odd.height).toBe(1);
  });

  it('手機能分享檔案才開分享選單，其他直接下載', () => {
    expect(shotDelivery({ canShareFiles: true, coarsePointer: true })).toBe('share');
    expect(shotDelivery({ canShareFiles: true, coarsePointer: false })).toBe('download');
    expect(shotDelivery({ canShareFiles: false, coarsePointer: true })).toBe('download');
  });

  it('data URL 解成 PNG 位元組，不是 PNG 的回傳 null', () => {
    const head = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3];
    const b64 = btoa(String.fromCharCode(...head));
    expect(Array.from(pngBytesFromDataUrl(`data:image/png;base64,${b64}`)!)).toEqual(head);
    expect(pngBytesFromDataUrl(`data:image/jpeg;base64,${b64}`)).toBeNull();
    expect(pngBytesFromDataUrl(`data:image/png;base64,${btoa('hello world')}`)).toBeNull();
    expect(pngBytesFromDataUrl('data:image/png;base64,***')).toBeNull();
    expect(pngBytesFromDataUrl(null)).toBeNull();
  });
});
