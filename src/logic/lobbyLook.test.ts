import { describe, expect, it } from 'vitest';
import { BACKGROUNDS } from '../data/backgrounds';
import { DAY_TIMES } from './atmosphere';
import {
  lobby3dRedrawMs,
  lobby3dWanted,
  lobbyLook,
  lobbyLookKey,
  lobbyOverlayTime,
  mixHex,
} from './lobbyLook';

describe('主頁 3D 背景的樣子（T079）', () => {
  it('十二張背景都有自己的樣子', () => {
    expect(BACKGROUNDS).toHaveLength(12);
    const keys = new Set<string>();
    for (const b of BACKGROUNDS) {
      const look = lobbyLook(b.id, 'day');
      expect(look.id).toBe(b.id);
      expect(look.crown.length).toBeGreaterThanOrEqual(3);
      keys.add(`${look.sky.join()}|${look.ground.join()}|${look.backdrop}|${look.far}`);
    }
    expect(keys.size).toBe(12);
  });

  it('本來就是晚上的背景不跟著時段變', () => {
    for (const id of ['snow', 'marsh', 'volcano', 'palace', 'lantern'] as const) {
      expect(lobbyLook(id, 'day').night).toBe(true);
      for (const t of DAY_TIMES) expect(lobbyLook(id, t)).toEqual(lobbyLook(id, 'day'));
    }
  });

  it('白天的背景：清晨與黃昏只換天空，夜晚整個變成晚上', () => {
    const day = lobbyLook('slope', 'day');
    const dawn = lobbyLook('slope', 'dawn');
    const dusk = lobbyLook('slope', 'dusk');
    const night = lobbyLook('slope', 'night');
    expect(day.night).toBe(false);
    expect(dawn.night).toBe(false);
    expect(dusk.night).toBe(false);
    expect(dawn.sky).not.toEqual(day.sky);
    expect(dusk.sky).not.toEqual(day.sky);
    expect(dawn.ground).toEqual(day.ground);
    expect(night.night).toBe(true);
    expect(night.ground).not.toEqual(day.ground);
    // 晚上的天空比白天暗
    expect(night.sky[0] & 255).toBeLessThan(day.sky[0] & 255);
  });

  it('只有雪嶺積雪、只有夜宴與燈會多掛燈籠', () => {
    const of = (k: 'snowy' | 'festive') =>
      BACKGROUNDS.filter((b) => lobbyLook(b.id, 'day')[k]).map((b) => b.id);
    expect(of('snowy')).toEqual(['snow']);
    expect(of('festive')).toEqual(['palace', 'lantern']);
  });

  it('樣子一樣就不用重蓋：同一張背景同一個時段名字一樣，換了才不同', () => {
    expect(lobbyLookKey('slope', 'day')).toBe(lobbyLookKey('slope', 'day'));
    expect(lobbyLookKey('slope', 'day')).not.toBe(lobbyLookKey('slope', 'dusk'));
    expect(lobbyLookKey('slope', 'day')).not.toBe(lobbyLookKey('slope', 'night'));
    expect(lobbyLookKey('slope', 'day')).not.toBe(lobbyLookKey('coast', 'day'));
    expect(lobbyLookKey('snow', 'day')).toBe(lobbyLookKey('snow', 'night'));
  });

  it('3D 自己是晚上時，上面的時段色調不再壓暗', () => {
    expect(lobbyOverlayTime('night')).toBe('day');
    expect(lobbyOverlayTime('dusk')).toBe('dusk');
    expect(lobbyOverlayTime('dawn')).toBe('dawn');
    expect(lobbyOverlayTime('day')).toBe('day');
  });

  it('開關：低畫質與自動化測試預設不開，網址可以指定', () => {
    expect(lobby3dWanted('', false, 'medium')).toBe(true);
    expect(lobby3dWanted('', false, 'high')).toBe(true);
    expect(lobby3dWanted('', false, 'low')).toBe(false);
    expect(lobby3dWanted('', true, 'high')).toBe(false);
    expect(lobby3dWanted('?lobby3d=1', true, 'low')).toBe(true);
    expect(lobby3dWanted('?lobby3d=0', false, 'high')).toBe(false);
  });

  it('只有高畫質會一直重畫', () => {
    expect(lobby3dRedrawMs('high')).toBeGreaterThan(0);
    expect(lobby3dRedrawMs('medium')).toBe(0);
  });

  it('混色', () => {
    expect(mixHex(0x000000, 0xffffff, 0.5)).toBe(0x808080);
    expect(mixHex(0x102030, 0xffffff, 0)).toBe(0x102030);
  });
});
