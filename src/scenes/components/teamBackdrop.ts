import Phaser from 'phaser';
import type { ThemeId } from '../../data/regions';
import {
  team3dWanted,
  teamBackdropKey,
  teamLook,
  teamMats,
  touchTeamBackdrop,
  type TeamBoard,
} from '../../logic/teamLook';
import { renderScale } from '../../logic/resolution';
import { getState } from '../../state/store';
import { patchDebug, viewOf } from '../ui';

/**
 * 選隊伍的 3D 背景（T085）怎麼接到畫面上：和戰鬥、訓練場、劇情一樣，蓋好點兵場只畫一張圖存成貼圖，
 * 3D 場景馬上收掉；同一張主頁背景、同一種九宮格再進來就直接拿那張圖。
 */

export type TeamBackdropState = 'off' | 'loading' | 'ready' | 'failed';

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
export function teamBackdropWanted(): boolean {
  return team3dWanted(
    window.location.search,
    navigator.webdriver === true,
    getState().settings.quality,
  );
}

/** 蓋點兵場、畫成一張貼圖；同一張同時只蓋一次。回傳貼圖的名字 */
function build(
  scene: Phaser.Scene,
  theme: ThemeId,
  board: TeamBoard,
  w: number,
  h: number,
): Promise<string> {
  const key = teamBackdropKey(theme, board, w, h, ratio());
  const textures = scene.textures;
  if (textures.exists(key)) return Promise.resolve(key);
  const running = building.get(key);
  if (running) return running;
  const auto = navigator.webdriver === true;
  const fx = new URLSearchParams(window.location.search).get('fx');
  const job = import('./team3d')
    .then((m) =>
      m.Team3D.raise(
        w,
        h,
        teamLook(theme),
        {
          pixelRatio: ratio(),
          aoRays: auto && fx !== '1' ? 0 : 12,
          post: fx === '1' || (!auto && fx !== '0'),
        },
        teamMats(w, h, board),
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
      const next = touchTeamBackdrop(kept, key);
      kept = next.list;
      for (const old of next.drop) if (textures.exists(old)) textures.remove(old);
      return key;
    })
    .finally(() => building.delete(key));
  building.set(key, job);
  return job;
}

/**
 * 把點兵場鋪到這個畫面的最底下（在原本那層米色的後面）。這台裝置開不了 3D 就一直用原本的。
 * onReady 在鋪好的時候叫一次：畫面要把米色變薄、九宮格變半透明；fade 是要不要慢慢變（剛蓋好才要）。
 * after 是要先等的事（出征選隊伍要先把戰鬥的背景蓋好，那個比較急）。
 * 進度寫在 window.__WGZ__.team3d。
 */
export function layTeamBackdrop(
  scene: Phaser.Scene,
  theme: ThemeId,
  board: TeamBoard,
  onReady: (fade: boolean) => void,
  after?: Promise<unknown>,
): void {
  const mark = (state: TeamBackdropState): void => patchDebug({ team3d: state });
  if (!teamBackdropWanted()) {
    mark('off');
    return;
  }
  const { w, h } = viewOf(scene);
  const lay = (key: string, fade: boolean): void => {
    scene.add.image(0, 0, key).setOrigin(0, 0).setDisplaySize(w, h).setDepth(-11);
    onReady(fade);
    mark('ready');
  };
  const key = teamBackdropKey(theme, board, w, h, ratio());
  if (scene.textures.exists(key)) {
    kept = touchTeamBackdrop(kept, key).list;
    lay(key, false);
    return;
  }
  mark('loading');
  (after ?? Promise.resolve())
    .catch(() => undefined)
    .then(() => {
      if (!scene.sys.isActive()) return null;
      return build(scene, theme, board, w, h);
    })
    .then((done) => {
      if (!done || !scene.sys.isActive()) return;
      lay(done, navigator.webdriver !== true);
    })
    .catch((err: unknown) => {
      console.warn('[team3d]', err);
      if (scene.sys.isActive()) mark('failed');
    });
}

/**
 * 把原本那層不透明的米色變薄到 veil，後面的點兵場才看得到；fade 就花 0.45 秒慢慢變。
 * 變完叫 done（九宮格這時候才換成半透明的）。
 */
export function thinFloor(
  scene: Phaser.Scene,
  floor: Phaser.GameObjects.Rectangle,
  veil: number,
  fade: boolean,
  done: () => void,
): void {
  if (!fade) {
    floor.setFillStyle(floor.fillColor, veil);
    done();
    return;
  }
  done();
  scene.tweens.addCounter({
    from: 1,
    to: veil,
    duration: 450,
    onUpdate: (tw) => floor.setFillStyle(floor.fillColor, tw.getValue() ?? veil),
  });
}
