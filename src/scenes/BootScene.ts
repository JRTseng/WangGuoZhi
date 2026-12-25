import Phaser from 'phaser';
import { COLORS, FONT_FAMILY } from '../config';
import { formatVersion } from '../logic/version';
import { renderScale } from '../logic/resolution';
import { preloadPhotoArt } from './components/photoArt';
import { viewOf } from './ui';

/** 開機畫面停留時間（毫秒） */
const BOOT_HOLD_MS = 800;

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  preload(): void {
    // 圖檔角色（T035）
    preloadPhotoArt(this);
  }

  create(): void {
    const { w: GAME_WIDTH, h: GAME_HEIGHT } = viewOf(this);
    const cx = GAME_WIDTH / 2;
    const version = formatVersion(__APP_VERSION__, __GIT_HASH__);

    this.add
      .text(cx, GAME_HEIGHT * 0.42, '汪國志', {
        fontFamily: FONT_FAMILY,
        fontSize: '64px',
        fontStyle: 'bold',
        color: COLORS.ink,
      })
      .setOrigin(0.5);

    this.add
      .text(cx, GAME_HEIGHT * 0.42 + 64, '汪州風雲，即將開幕', {
        fontFamily: FONT_FAMILY,
        fontSize: '20px',
        color: COLORS.inkSoft,
      })
      .setOrigin(0.5);

    this.add
      .text(cx, GAME_HEIGHT - 24, version, {
        fontFamily: 'monospace',
        fontSize: '14px',
        color: COLORS.inkSoft,
      })
      .setOrigin(0.5, 1);

    window.__WGZ__ = {
      scene: 'BootScene',
      version,
      orientation: GAME_WIDTH > GAME_HEIGHT ? 'landscape' : 'portrait',
      size: { width: GAME_WIDTH, height: GAME_HEIGHT },
      renderScale: renderScale.value,
    };

    // 載入畫面停一下再進主畫面；網址加 ?stay=boot 可停在這裡（截圖用）
    const stay = new URLSearchParams(window.location.search).get('stay') === 'boot';
    // 網址加 ?plaza=1 直接進 Q 版廣場（T072）、?plaza=3d 進 3D 場景版（T073 小樣）
    const plaza = new URLSearchParams(window.location.search).get('plaza');
    const first = plaza === '1' || plaza === '3d' ? 'PlazaScene' : 'LobbyScene';
    if (!stay) this.time.delayedCall(BOOT_HOLD_MS, () => this.scene.start(first));
  }
}
