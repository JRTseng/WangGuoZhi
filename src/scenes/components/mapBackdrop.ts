import Phaser from 'phaser';
import type { ThemeId } from '../../data/regions';
import {
  map3dWanted,
  mapBackdropKey,
  mapLook,
  touchMapBackdrop,
  type Point,
} from '../../logic/mapLook';
import { renderScale } from '../../logic/resolution';
import { getState } from '../../state/store';

/**
 * 出征地圖的 3D 背景（T082）怎麼接到畫面上：和戰鬥、登天塔一樣，蓋好場景只畫一張圖存成貼圖，
 * 3D 場景馬上收掉；同一章再進來（打完一關回地圖、換分頁再換回來）直接拿那張圖。
 */

/** 留著的貼圖（舊到新） */
let kept: string[] = [];
/** 正在蓋的 */
const building = new Map<string, Promise<string>>();

function ratio(): number {
  // 解析度至少 2 倍；自動化測試的機器沒有顯示卡，照畫面的倍數
  return navigator.webdriver === true
    ? renderScale.value
    : Math.min(3, Math.max(2, renderScale.value));
}

/** 現在的設定要不要用 3D 背景 */
export function mapBackdropWanted(): boolean {
  return map3dWanted(
    window.location.search,
    navigator.webdriver === true,
    getState().settings.quality,
  );
}

/** 這一章的圖已經畫好了就回傳貼圖的名字 */
export function readyMapBackdrop(
  scene: Phaser.Scene,
  theme: ThemeId,
  w: number,
  h: number,
  stops: readonly Point[],
): string | null {
  const key = mapBackdropKey(theme, w, h, ratio(), stops);
  if (!scene.textures.exists(key)) return null;
  kept = touchMapBackdrop(kept, key).list;
  return key;
}

/** 蓋這一章的行軍路線、畫成一張貼圖；同一張同時只蓋一次。回傳貼圖的名字 */
export function buildMapBackdrop(
  scene: Phaser.Scene,
  theme: ThemeId,
  w: number,
  h: number,
  stops: readonly Point[],
): Promise<string> {
  const key = mapBackdropKey(theme, w, h, ratio(), stops);
  const textures = scene.textures;
  if (textures.exists(key)) return Promise.resolve(key);
  const running = building.get(key);
  if (running) return running;
  const auto = navigator.webdriver === true;
  const fx = new URLSearchParams(window.location.search).get('fx');
  const job = import('./map3d')
    .then((m) =>
      m.Map3D.make(
        w,
        h,
        mapLook(theme),
        {
          pixelRatio: ratio(),
          aoRays: auto && fx !== '1' ? 0 : 12,
          post: fx === '1' || (!auto && fx !== '0'),
        },
        stops,
      ),
    )
    .then((stage) => {
      try {
        stage.render(0);
        const tex = textures.createCanvas(key, stage.canvas.width, stage.canvas.height);
        if (!tex) throw new Error('貼圖建立失敗');
        tex.context.drawImage(stage.canvas, 0, 0);
        tex.refresh();
      } finally {
        stage.dispose();
      }
      const next = touchMapBackdrop(kept, key);
      kept = next.list;
      for (const old of next.drop) if (textures.exists(old)) textures.remove(old);
      return key;
    })
    .finally(() => building.delete(key));
  building.set(key, job);
  return job;
}
