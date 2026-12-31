import { describe, expect, it } from 'vitest';
import {
  STORY_BACKDROP_KEEP,
  STORY_CAMERA,
  STORY_FENCE_Z,
  STORY_FIRE,
  STORY_LIST_VEIL,
  STORY_PROPS,
  STORY_SPEAKER,
  STORY_SPOT,
  onStorySpot,
  story3dWanted,
  storyBackdropKey,
  storyEye,
  storyGroundAt,
  storyHorizon,
  storyListTheme,
  storyLook,
  touchStoryBackdrop,
} from './storyLook';

const ASPECT = 844 / 390;

describe('劇情 3D 背景的規則（T084）', () => {
  it('地平線在畫面上面三成左右，對話框上面還有一大片地', () => {
    const y = storyHorizon();
    expect(y).toBeGreaterThan(0.25);
    expect(y).toBeLessThan(0.4);
    // 比對話框的上緣高很多
    expect(y).toBeLessThan(STORY_SPEAKER.ny - 0.2);
  });

  it('鏡頭在地面上面、營火前面', () => {
    const eye = storyEye();
    expect(eye.y).toBeGreaterThan(2);
    expect(eye.z).toBeGreaterThan(STORY_FIRE.z + 15);
    expect(STORY_CAMERA.pitch).toBeGreaterThan(0);
  });

  it('畫面上的點換成地上的位置：中間正前方、越下面越近、天空是 null', () => {
    const mid = storyGroundAt(0.5, 0.6, ASPECT)!;
    expect(mid.x).toBeCloseTo(0, 6);
    const low = storyGroundAt(0.5, 0.9, ASPECT)!;
    expect(low.z).toBeGreaterThan(mid.z);
    expect(storyGroundAt(0.5, storyHorizon() - 0.05, ASPECT)).toBeNull();
    expect(storyGroundAt(0.2, 0.6, ASPECT)!.x).toBeLessThan(0);
    expect(storyGroundAt(0.8, 0.6, ASPECT)!.x).toBeGreaterThan(0);
  });

  it('說話的角色腳下就是留空的那一塊地', () => {
    const feet = storyGroundAt(STORY_SPEAKER.nx, STORY_SPEAKER.ny, ASPECT)!;
    expect(onStorySpot(feet.x, feet.z)).toBe(true);
    expect(Math.abs(feet.x - STORY_SPOT.x)).toBeLessThan(1.5);
    expect(Math.abs(feet.z - STORY_SPOT.z)).toBeLessThan(1.5);
  });

  it('留空的那一塊地上沒有擺東西，營火在右邊', () => {
    for (const p of STORY_PROPS) {
      expect(onStorySpot(p.x, p.z, 1), `${p.kind} (${p.x}, ${p.z})`).toBe(false);
    }
    expect(STORY_FIRE.x).toBeGreaterThan(STORY_SPOT.x + STORY_SPOT.rx);
    expect(onStorySpot(STORY_SPOT.x, STORY_SPOT.z)).toBe(true);
  });

  it('營火、圓木、樹樁、木箱、木桶都有；只有一頂營帳與瞭望台在木柵外面', () => {
    const kinds = new Set(STORY_PROPS.map((p) => p.kind));
    for (const k of ['campfire', 'log', 'stump', 'crates', 'barrel', 'lantern', 'tent'] as const) {
      expect(kinds.has(k), k).toBe(true);
    }
    expect(STORY_PROPS.filter((p) => p.kind === 'campfire')).toHaveLength(1);
    expect(STORY_PROPS.filter((p) => p.kind === 'log').length).toBeGreaterThanOrEqual(3);
    for (const p of STORY_PROPS.filter((q) => q.z < STORY_FENCE_Z)) {
      expect(['tent', 'watch']).toContain(p.kind);
    }
  });

  it('圓木圍著營火，不會壓在火上', () => {
    for (const p of STORY_PROPS.filter((q) => q.kind === 'log')) {
      const d = Math.hypot(p.x - STORY_FIRE.x, p.z - STORY_FIRE.z);
      expect(d).toBeGreaterThan(3);
      expect(d).toBeLessThan(6);
    }
  });

  it('固定用傍晚的樣子，本來是晚上的章節照舊是晚上', () => {
    expect(storyLook('slope').night).toBe(false);
    expect(storyLook('slope').sky).not.toEqual(storyLook('bamboo').sky);
    expect(storyLook('snow').snowy).toBe(true);
    expect(storyLook('volcano').night).toBe(true);
    expect(storyLook('city').backdrop).toBe('city');
  });

  it('貼圖的名字：同一章同樣大小共用，換章或換大小就不同', () => {
    const a = storyBackdropKey('slope', 844, 390, 2);
    expect(a).toBe(storyBackdropKey('slope', 844, 390, 2));
    expect(a).not.toBe(storyBackdropKey('snow', 844, 390, 2));
    expect(a).not.toBe(storyBackdropKey('slope', 844, 390, 3));
    expect(a.startsWith('story3d|')).toBe(true);
  });

  it('開關：低畫質與自動化測試預設不開，網址可以強制', () => {
    expect(story3dWanted('', false, 'high')).toBe(true);
    expect(story3dWanted('', false, 'medium')).toBe(true);
    expect(story3dWanted('', false, 'low')).toBe(false);
    expect(story3dWanted('', true, 'high')).toBe(false);
    expect(story3dWanted('?story3d=1', true, 'low')).toBe(true);
    expect(story3dWanted('?story3d=0', false, 'high')).toBe(false);
  });

  it('留圖：最多留幾張，最久沒用的先丟', () => {
    let list: string[] = [];
    for (const k of ['a', 'b', 'c']) list = touchStoryBackdrop(list, k).list;
    expect(list).toHaveLength(STORY_BACKDROP_KEEP);
    const next = touchStoryBackdrop(touchStoryBackdrop(list, 'a').list, 'd');
    expect(next.drop).toEqual(['b']);
    expect(next.list).toEqual(['c', 'a', 'd']);
  });

  it('回顧清單的背景：看到最後面的那一段；都沒看過用第一段', () => {
    const arts = ['city', 'slope', 'bamboo', 'snow'] as const;
    expect(storyListTheme(arts, [false, false, false, false])).toBe('city');
    expect(storyListTheme(arts, [true, true, false, false])).toBe('slope');
    expect(storyListTheme(arts, [true, false, true, false])).toBe('bamboo');
    expect(storyListTheme([], [])).toBe('city');
    expect(STORY_LIST_VEIL).toBeGreaterThan(0.2);
    expect(STORY_LIST_VEIL).toBeLessThan(0.7);
  });
});
