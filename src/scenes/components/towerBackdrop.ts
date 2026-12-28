import Phaser from 'phaser';
import type { ThemeId } from '../../data/regions';
import {
  touchTowerBackdrop,
  tower3dWanted,
  towerBackdropKey,
  towerLook,
} from '../../logic/towerLook';
import { renderScale } from '../../logic/resolution';
import { getState } from '../../state/store';
import type { TowerPoint } from './tower3d';

/**
 * 登天塔的 3D 背景（T081）怎麼接到畫面上：和戰鬥背景一樣，蓋好場景只畫一張圖存成貼圖，
 * 3D 場景馬上收掉；同一章再進來直接拿那張圖。另外記下塔的十格在畫面上的位置，
 * 給畫面把層數標在塔上。
 */

export interface TowerBackdrop {
  /** 貼圖的名字 */
  key: string;
  /** 十格各自正面中間在畫面上的位置（由下往上） */
  tiers: TowerPoint[];
}

/** 留著的貼圖（舊到新）與它們的十格位置 */
let kept: string[] = [];
const tiersOf = new Map<string, TowerPoint[]>();
/** 正在蓋的 */
const building = new Map<string, Promise<TowerBackdrop>>();

function ratio(): number {
  // 解析度至少 2 倍；自動化測試的機器沒有顯示卡，照畫面的倍數
  return navigator.webdriver === true
    ? renderScale.value
    : Math.min(3, Math.max(2, renderScale.value));
}

/** 現在的設定要不要用 3D 背景 */
export function towerBackdropWanted(): boolean {
  return tower3dWanted(
    window.location.search,
    navigator.webdriver === true,
    getState().settings.quality,
  );
}

/** 這一章的圖已經畫好了就回傳 */
export function readyTowerBackdrop(
  scene: Phaser.Scene,
  theme: ThemeId,
  w: number,
  h: number,
  focus: { x: number; y: number },
): TowerBackdrop | null {
  const key = towerBackdropKey(theme, w, h, ratio(), focus);
  const tiers = tiersOf.get(key);
  if (!tiers || !scene.textures.exists(key)) return null;
  kept = touchTowerBackdrop(kept, key).list;
  return { key, tiers };
}

/** 蓋這一章的塔、畫成一張貼圖；同一張同時只蓋一次 */
export function buildTowerBackdrop(
  scene: Phaser.Scene,
  theme: ThemeId,
  w: number,
  h: number,
  focus: { x: number; y: number },
): Promise<TowerBackdrop> {
  const ready = readyTowerBackdrop(scene, theme, w, h, focus);
  if (ready) return Promise.resolve(ready);
  const key = towerBackdropKey(theme, w, h, ratio(), focus);
  const running = building.get(key);
  if (running) return running;
  const textures = scene.textures;
  const auto = navigator.webdriver === true;
  const fx = new URLSearchParams(window.location.search).get('fx');
  const job = import('./tower3d')
    .then((m) =>
      m.Tower3D.make(
        w,
        h,
        towerLook(theme),
        {
          pixelRatio: ratio(),
          aoRays: auto && fx !== '1' ? 0 : 12,
          post: fx === '1' || (!auto && fx !== '0'),
        },
        focus,
      ),
    )
    .then((stage) => {
      let tiers: TowerPoint[];
      try {
        stage.render(0);
        tiers = stage.tierPoints();
        if (textures.exists(key)) textures.remove(key);
        const tex = textures.createCanvas(key, stage.canvas.width, stage.canvas.height);
        if (!tex) throw new Error('貼圖建立失敗');
        tex.context.drawImage(stage.canvas, 0, 0);
        tex.refresh();
      } finally {
        stage.dispose();
      }
      tiersOf.set(key, tiers);
      const next = touchTowerBackdrop(kept, key);
      kept = next.list;
      for (const old of next.drop) {
        tiersOf.delete(old);
        if (textures.exists(old)) textures.remove(old);
      }
      return { key, tiers };
    })
    .finally(() => building.delete(key));
  building.set(key, job);
  return job;
}
