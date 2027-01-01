import Phaser from 'phaser';
import type { ThemeId } from '../../data/regions';
import {
  battle3dWanted,
  battleBackdropKey,
  battleLook,
  touchBackdrop,
} from '../../logic/battleLook';
import { renderScale } from '../../logic/resolution';
import { getState } from '../../state/store';

/**
 * 戰鬥的 3D 背景（T080）怎麼接到畫面上：蓋好場景只畫一張圖，存成貼圖留著，3D 場景馬上收掉
 *（戰鬥中背景不會動，不用一直佔著顯示卡）。同一章再打就直接拿那張圖，不用重蓋。
 * 選隊伍的時候就先蓋（prewarm），進戰鬥通常已經好了。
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
export function battleBackdropWanted(): boolean {
  return battle3dWanted(
    window.location.search,
    navigator.webdriver === true,
    getState().settings.quality,
  );
}

function keyOf(theme: ThemeId, w: number, h: number): string {
  return battleBackdropKey(theme, w, h, ratio());
}

/** 這一章的圖已經畫好了就回傳貼圖的名字 */
export function readyBattleBackdrop(
  scene: Phaser.Scene,
  theme: ThemeId,
  w: number,
  h: number,
): string | null {
  const key = keyOf(theme, w, h);
  if (!scene.textures.exists(key)) return null;
  kept = touchBackdrop(kept, key).list;
  return key;
}

/** 蓋這一章的戰場、畫成一張貼圖；同一張同時只蓋一次。回傳貼圖的名字 */
export function buildBattleBackdrop(
  scene: Phaser.Scene,
  theme: ThemeId,
  w: number,
  h: number,
): Promise<string> {
  const key = keyOf(theme, w, h);
  const textures = scene.textures;
  if (textures.exists(key)) return Promise.resolve(key);
  const running = building.get(key);
  if (running) return running;
  const auto = navigator.webdriver === true;
  const fx = new URLSearchParams(window.location.search).get('fx');
  const job = import('./battle3d')
    .then((m) =>
      m.Battle3D.create(w, h, battleLook(theme), {
        pixelRatio: ratio(),
        aoRays: auto && fx !== '1' ? 0 : 12,
        post: fx === '1' || (!auto && fx !== '0'),
      }),
    )
    .then((stage) => {
      try {
        stage.render(0);
        const cw = stage.canvas.width;
        const ch = stage.canvas.height;
        const tex = textures.createCanvas(key, cw, ch);
        if (!tex) throw new Error('貼圖建立失敗');
        tex.context.drawImage(stage.canvas, 0, 0);
        tex.refresh();
      } finally {
        stage.dispose();
      }
      const next = touchBackdrop(kept, key);
      kept = next.list;
      for (const old of next.drop) if (textures.exists(old)) textures.remove(old);
      return key;
    })
    .finally(() => building.delete(key));
  building.set(key, job);
  return job;
}

/** 選隊伍時先蓋起來；失敗就算了，進戰鬥會用原本畫的背景。回傳的 Promise 蓋完（或不用蓋）就好了 */
export function prewarmBattleBackdrop(
  scene: Phaser.Scene,
  theme: ThemeId,
  w: number,
  h: number,
): Promise<void> {
  if (!battleBackdropWanted()) return Promise.resolve();
  return buildBattleBackdrop(scene, theme, w, h).then(
    () => undefined,
    (err: unknown) => {
      console.warn('[battle3d]', err);
    },
  );
}
