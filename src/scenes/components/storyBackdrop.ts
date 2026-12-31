import Phaser from 'phaser';
import type { ThemeId } from '../../data/regions';
import {
  story3dWanted,
  storyBackdropKey,
  storyLook,
  touchStoryBackdrop,
} from '../../logic/storyLook';
import { renderScale } from '../../logic/resolution';
import { getState } from '../../state/store';
import { patchDebug, viewOf } from '../ui';

/**
 * 劇情的 3D 背景（T084）怎麼接到畫面上：和戰鬥、訓練場一樣，蓋好營火旁只畫一張圖存成貼圖，
 * 3D 場景馬上收掉；同一章的劇情再看就直接拿那張圖。
 */

export type StoryBackdropState = 'off' | 'loading' | 'ready' | 'failed';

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
export function storyBackdropWanted(): boolean {
  return story3dWanted(
    window.location.search,
    navigator.webdriver === true,
    getState().settings.quality,
  );
}

/** 蓋營火旁、畫成一張貼圖；同一張同時只蓋一次。回傳貼圖的名字 */
function build(scene: Phaser.Scene, theme: ThemeId, w: number, h: number): Promise<string> {
  const key = storyBackdropKey(theme, w, h, ratio());
  const textures = scene.textures;
  if (textures.exists(key)) return Promise.resolve(key);
  const running = building.get(key);
  if (running) return running;
  const auto = navigator.webdriver === true;
  const fx = new URLSearchParams(window.location.search).get('fx');
  const job = import('./story3d')
    .then((m) =>
      m.Story3D.make(w, h, storyLook(theme), {
        pixelRatio: ratio(),
        aoRays: auto && fx !== '1' ? 0 : 12,
        post: fx === '1' || (!auto && fx !== '0'),
      }),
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
      const next = touchStoryBackdrop(kept, key);
      kept = next.list;
      for (const old of next.drop) if (textures.exists(old)) textures.remove(old);
      return key;
    })
    .finally(() => building.delete(key));
  building.set(key, job);
  return job;
}

/**
 * 把營火旁鋪到這個畫面的最底下。還沒畫好先留著原本的背景（flat），好了淡入換上去；
 * 這台裝置開不了 3D 就一直用原本的。onReady 在換上去的時候叫一次（要順便調別的東西時用）。
 * 進度寫在 window.__WGZ__.story3d。
 */
export function layStoryBackdrop(
  scene: Phaser.Scene,
  theme: ThemeId,
  flat: Phaser.GameObjects.GameObject | null,
  onReady?: () => void,
): void {
  const mark = (state: StoryBackdropState): void => patchDebug({ story3d: state });
  if (!storyBackdropWanted()) {
    mark('off');
    return;
  }
  const { w, h } = viewOf(scene);
  const lay = (key: string): void => {
    scene.add.image(0, 0, key).setOrigin(0, 0).setDisplaySize(w, h).setDepth(-11);
    flat?.destroy();
    onReady?.();
    mark('ready');
  };
  const key = storyBackdropKey(theme, w, h, ratio());
  if (scene.textures.exists(key)) {
    kept = touchStoryBackdrop(kept, key).list;
    lay(key);
    return;
  }
  mark('loading');
  build(scene, theme, w, h)
    .then((done) => {
      if (!scene.sys.isActive()) return;
      if (navigator.webdriver === true) {
        lay(done);
        return;
      }
      const fade = scene.add
        .image(0, 0, done)
        .setOrigin(0, 0)
        .setDisplaySize(w, h)
        .setDepth(-9)
        .setAlpha(0);
      scene.tweens.add({
        targets: fade,
        alpha: 1,
        duration: 450,
        onComplete: () => {
          fade.destroy();
          lay(done);
        },
      });
    })
    .catch((err: unknown) => {
      console.warn('[story3d]', err);
      if (scene.sys.isActive()) mark('failed');
    });
}

/** 先把這一章的營火旁蓋起來，等一下播劇情通常已經好了；失敗就算了 */
export function prewarmStoryBackdrop(scene: Phaser.Scene, theme: ThemeId): void {
  if (!storyBackdropWanted()) return;
  const { w, h } = viewOf(scene);
  build(scene, theme, w, h).catch((err: unknown) => {
    console.warn('[story3d]', err);
  });
}
