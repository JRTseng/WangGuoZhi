import Phaser from 'phaser';
import { COLORS, FONT_FAMILY } from '../config';
import { findDog } from '../data/dogs';
import { bodyScale } from '../logic/dogSize';
import type { Rect } from '../logic/layout';
import {
  BLINK_MS,
  BREATH_SCALE,
  GREET_MS,
  PLAZA_ACTORS,
  PLAZA_DRAG_THRESHOLD,
  PLAZA_LAYERS,
  PLAZA_MAX_PAN,
  PLAZA_PARALLAX,
  PLAZA_RECENTER_MS,
  WALK_REST_MAX_MS,
  WALK_REST_MIN_MS,
  WALK_SPEED,
  breathMs,
  bubbleRect,
  clampPan,
  depthScale,
  layerMargin,
  nextBlinkMs,
  nextLine,
  photoSpots,
  pickTarget,
  plazaButtons,
  plazaGround,
  plazaWorld,
  startSpots,
  type PlazaActorData,
  type PlazaGround,
  type PlazaLayer,
} from '../logic/plaza';
import { playSfx } from './components/audio';
import { Button } from './components/Button';
import { DogSprite } from './components/DogSprite';
import {
  PLAZA_ACTOR_ART,
  PLAZA_LAYER_ART,
  actorTexture,
  makePlazaLayer,
  preloadPlazaArt,
  type PlazaFace,
} from './components/plazaArt';
import { renderScale } from '../logic/resolution';
import { PLAZA3D_MAX_YAW, PLAZA3D_PITCH, Plaza3D } from './components/plaza3d';
import { patchDebug, resetDebug, viewOf } from './ui';

/** 3D 版：狗站在場景裡有幾個單位高（大殿的柱子約 3.2 單位） */
const WORLD_DOG_HEIGHT = 2.1;
const TEX_3D = 'plaza3d-canvas';

/** 替身（程式畫的狗）站在最近的地方時的縮放 */
const STANDIN_SCALE = 0.62;
/** 替身大概的寬高（DogSprite 自己的座標） */
const STANDIN_SIZE = { width: 150, height: 140 };

type Mode = 'rest' | 'walk' | 'greet' | 'pose';

interface Actor {
  data: PlazaActorData;
  index: number;
  /** 腳底在地面上的位置（規則用的座標，見 plazaGround） */
  pos: { x: number; y: number };
  /** 畫面上的位置與大小（2D 版等於 pos；3D 版是投影出來的） */
  root: Phaser.GameObjects.Container;
  /** 跳的時候只動這一層 */
  hopper: Phaser.GameObjects.Container;
  sprite: DogSprite | null;
  image: Phaser.GameObjects.Image | null;
  /** 站在最近的地方時的寬高（版面點數） */
  size: { width: number; height: number };
  /** 3D 版用：這隻狗原圖的高度（還沒乘 baseScale），用來換算成場景裡的大小 */
  rawHeight: number;
  baseScale: number;
  mode: Mode;
  /** 休息還剩多久、下一次眨眼還剩多久 */
  restMs: number;
  blinkMs: number;
  target: { x: number; y: number } | null;
  face: PlazaFace;
  lineIndex: number;
  /** 打招呼到什麼時候結束（實際時間，毫秒）；0 是沒有在打招呼 */
  greetUntil: number;
  hop: Phaser.Tweens.Tween | null;
  bubble: Phaser.GameObjects.Container | null;
  bubbleBg: Phaser.GameObjects.Graphics | null;
  bubbleSize: { width: number; height: number };
  bubbleText: string;
}

/**
 * Q 版汪州城廣場（T072）：五隻狗將站在三國風的廣場上，會呼吸、眨眼、走動，點一下會打招呼；
 * 左右拖曳時六層場景各動各的，放手慢慢回正。純觀賞，不讀也不寫存檔。
 * 現在只能從網址 ?plaza=1 進來（放在遊戲哪裡等 Jimmy 決定）。
 * 規則在 src/logic/plaza.ts，圖與替身在 components/plazaArt.ts。
 */
export class PlazaScene extends Phaser.Scene {
  private w = 844;
  private h = 390;
  private ground!: PlazaGround;
  private layers: { name: PlazaLayer; node: Phaser.GameObjects.Container; baseX: number }[] = [];
  private actorLayer!: Phaser.GameObjects.Container;
  private actors: Actor[] = [];
  private buttons: { photo: Button; hide: Button; back: Button; mode: Button } | null = null;
  private rects!: { photo: Rect; hide: Rect; back: Rect; mode: Rect };
  private hint: Phaser.GameObjects.Text | null = null;
  private pan = 0;
  private panTween: Phaser.Tweens.Tween | null = null;
  private drag: {
    startX: number;
    startY: number;
    startPan: number;
    startPitch: number;
    moved: boolean;
  } | null = null;
  private motion = true;
  private lineup = false;
  private uiHidden = false;
  private lastTick = 0;
  /** 2D 插畫分層，或 3D 場景（T073 小樣） */
  private mode: '2d' | '3d' = '2d';
  private stage3d: Plaza3D | null = null;
  private tex3d: Phaser.Textures.Texture | null = null;
  private pitch: number = PLAZA3D_PITCH.base;
  private startedAt = 0;

  constructor() {
    super('PlazaScene');
  }

  init(data?: { mode?: '2d' | '3d' }): void {
    const fromUrl = new URLSearchParams(window.location.search).get('plaza') === '3d' ? '3d' : '2d';
    this.mode = data?.mode ?? fromUrl;
  }

  preload(): void {
    preloadPlazaArt(this);
  }

  create(): void {
    resetDebug(this);
    const { w, h } = viewOf(this);
    this.w = w;
    this.h = h;
    this.ground = plazaGround(w, h);
    this.layers = [];
    this.actors = [];
    this.pan = 0;
    this.panTween = null;
    this.drag = null;
    this.lineup = false;
    this.uiHidden = false;
    this.lastTick = Date.now();
    this.startedAt = this.lastTick / 1000;
    // 系統設定「減少動態效果」時不飄花瓣、不搖、不自己走；網址 ?motion=0 也可以關（測試用）
    const search = new URLSearchParams(window.location.search);
    this.motion =
      search.get('motion') !== '0' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches !== true;

    this.stage3d = null;
    this.tex3d = null;
    this.pitch = PLAZA3D_PITCH.base;
    if (this.mode === '3d') this.start3d();
    for (const name of PLAZA_LAYERS) {
      const margin = layerMargin(name);
      // 3D 版的場景是 three.js 畫的，這裡只留角色那一層
      if (this.mode === '3d' && name !== 'actors') continue;
      if (name === 'actors') {
        this.actorLayer = this.add.container(0, 0);
        this.layers.push({ name, node: this.actorLayer, baseX: 0 });
        continue;
      }
      const made = makePlazaLayer(this, name, w, h, margin);
      made.node.setX(-margin);
      this.layers.push({ name, node: made.node, baseX: -margin });
      if (this.motion) made.animate?.();
    }
    this.layers.forEach((l, i) => l.node.setDepth(i));

    const spots = startSpots(this.ground, PLAZA_ACTORS.length);
    PLAZA_ACTORS.forEach((data, i) => this.actors.push(this.makeActor(data, i, spots[i])));

    this.rects = plazaButtons(w);
    this.buttons = {
      back: new Button(this, this.rects.back, '‹ 返回', () => this.scene.start('LobbyScene'), 17),
      photo: new Button(this, this.rects.photo, '合照', () => this.toggleLineup(), 17),
      mode: new Button(
        this,
        this.rects.mode,
        this.mode === '3d' ? '看 2D 版' : '看 3D 版',
        () => this.scene.restart({ mode: this.mode === '3d' ? '2d' : '3d' }),
        17,
      ),
      hide: new Button(this, this.rects.hide, '隱藏介面', () => this.setUiHidden(true), 17),
    };
    for (const b of Object.values(this.buttons)) b.setDepth(60);
    this.hint = this.add
      .text(w / 2, h - 18, '點一下畫面叫回按鈕', {
        fontFamily: FONT_FAMILY,
        fontSize: '14px',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setStroke('#3b2a1a', 4)
      .setDepth(60)
      .setAlpha(0);

    this.input.on(
      'pointerdown',
      (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
        // 按在按鈕上不算拖曳，也不算點狗
        if (over.length > 0) return;
        this.panTween?.stop();
        this.panTween = null;
        this.drag = {
          startX: p.worldX,
          startY: p.worldY,
          startPan: this.pan,
          startPitch: this.pitch,
          moved: false,
        };
      },
    );
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const d = this.drag;
      if (!d || !p.isDown) return;
      const dx = p.worldX - d.startX;
      const dy = p.worldY - d.startY;
      if (Math.hypot(dx, dy) > PLAZA_DRAG_THRESHOLD) d.moved = true;
      if (!d.moved) return;
      if (this.mode === '3d') {
        // 3D 版：左右拖是繞著廣場轉，上下拖是把鏡頭抬高、放低；轉到底就停，放手不回正
        this.pitch = Phaser.Math.Clamp(
          d.startPitch + dy * 0.12,
          PLAZA3D_PITCH.min,
          PLAZA3D_PITCH.max,
        );
        this.setPan(Phaser.Math.Clamp(d.startPan + dx, -PLAZA_MAX_PAN, PLAZA_MAX_PAN));
      } else {
        this.setPan(clampPan(d.startPan + dx));
      }
    });
    const release = (p: Phaser.Input.Pointer): void => {
      const d = this.drag;
      if (!d) return;
      this.drag = null;
      if (d.moved) {
        if (this.mode !== '3d') this.recenter();
      } else this.tapAt(p.worldX, p.worldY);
    };
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);

    this.setPan(0);
    this.report();
  }

  // ---- 3D 場景 ----

  /** three.js 要先下載，場景蓋好才貼上來；這段時間先顯示一句話 */
  private start3d(): void {
    const loading = this.add
      .text(this.w / 2, this.h / 2, '3D 場景準備中…', {
        fontFamily: FONT_FAMILY,
        fontSize: '18px',
        color: COLORS.ink,
      })
      .setOrigin(0.5);
    // 解析度至少 2 倍，免得手機上糊掉；自動化測試的機器沒有顯示卡，照畫面的倍數（預設 1 倍）
    const ratio =
      navigator.webdriver === true
        ? renderScale.value
        : Math.min(3, Math.max(2, renderScale.value));
    let closed = false;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      closed = true;
      this.stage3d?.dispose();
      this.stage3d = null;
      this.tex3d = null;
      if (this.textures.exists(TEX_3D)) this.textures.remove(TEX_3D);
    });
    const auto = navigator.webdriver === true;
    const q = new URLSearchParams(window.location.search).get('fx');
    void Plaza3D.create(this.w, this.h, {
      pixelRatio: ratio,
      // 畫面測試不算光影、不開後製，跑得快；網址加 fx=1 可以強制打開來看
      aoRays: auto && q !== '1' ? 0 : 12,
      post: q === '1' || (!auto && q !== '0'),
      onProgress: (text) => {
        if (loading.active) loading.setText(text);
      },
    })
      .then((stage) => {
        if (closed) {
          stage.dispose();
          return;
        }
        loading.destroy();
        this.stage3d = stage;
        stage.setView((-this.pan / PLAZA_MAX_PAN) * PLAZA3D_MAX_YAW, this.pitch);
        stage.render(0);
        if (this.textures.exists(TEX_3D)) this.textures.remove(TEX_3D);
        // 不能用 addCanvas：那個要 2D 畫布，這張是 WebGL 畫布；直接當成貼圖來源，每一格重新上傳
        const cw = stage.canvas.width;
        const ch = stage.canvas.height;
        const tex = this.textures.create(TEX_3D, stage.canvas, cw, ch);
        if (!tex) throw new Error('貼圖建立失敗');
        tex.add('__BASE', 0, 0, 0, cw, ch);
        this.tex3d = tex;
        this.add.image(0, 0, TEX_3D).setOrigin(0, 0).setDisplaySize(this.w, this.h).setDepth(-1);
        for (const a of this.actors) this.fitScale(a);
      })
      .catch((err: unknown) => {
        console.warn('[plaza3d]', err);
        if (loading.active) loading.setText('這台裝置開不了 3D 場景，請按「看 2D 版」');
      });
  }

  // ---- 角色 ----

  private makeActor(data: PlazaActorData, index: number, at: { x: number; y: number }): Actor {
    const dog = findDog(data.id);
    const root = this.add.container(at.x, at.y);
    const hopper = this.add.container(0, 0);
    let sprite: DogSprite | null = null;
    let image: Phaser.GameObjects.Image | null = null;
    let size: { width: number; height: number };
    let baseScale = 1;
    let rawHeight: number;
    const art = PLAZA_ACTOR_ART[data.id];
    const key = actorTexture(data.id, 'idle');
    if (art && key && this.textures.exists(key)) {
      // 插畫：腳底對齊圖的下緣中央；影子另外畫（圖本身不帶影子）
      image = this.add.image(0, 0, key).setOrigin(0.5, 1);
      const s = art.height / image.height;
      image.setScale(s);
      size = { width: image.width * s, height: art.height };
      rawHeight = art.height;
      root.add(this.add.ellipse(0, 0, size.width * 0.7, 16, 0x000000, 0.16));
      hopper.add(image);
      if (this.motion) {
        this.tweens.add({
          targets: image,
          scaleY: s * (1 + BREATH_SCALE),
          duration: breathMs(index),
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }
    } else {
      // 替身：遊戲裡現有、照犬種畫的狗（平滑線條，不做像素化）
      baseScale = STANDIN_SCALE * bodyScale(dog?.size);
      sprite = new DogSprite(this, 0, 0, {
        color: dog?.color ?? 0xd9894a,
        accent: dog?.accent ?? 0xfff3e0,
        breed: dog?.breed,
      });
      sprite.play('idle');
      hopper.add(sprite);
      size = {
        width: STANDIN_SIZE.width * baseScale,
        height: STANDIN_SIZE.height * baseScale,
      };
      rawHeight = STANDIN_SIZE.height * STANDIN_SCALE;
    }
    root.add(hopper);
    this.actorLayer.add(root);
    const actor: Actor = {
      data,
      index,
      pos: { x: at.x, y: at.y },
      root,
      hopper,
      sprite,
      image,
      size,
      rawHeight,
      baseScale,
      mode: 'rest',
      restMs: 900 + index * 700,
      blinkMs: nextBlinkMs(Math.random()),
      target: null,
      face: 'idle',
      lineIndex: -1,
      greetUntil: 0,
      hop: null,
      bubble: null,
      bubbleBg: null,
      bubbleSize: { width: 0, height: 0 },
      bubbleText: '',
    };
    this.fitScale(actor);
    return actor;
  }

  /** 把狗放到畫面上：2D 版走遠縮小一點；3D 版照鏡頭投影 */
  private fitScale(a: Actor): void {
    if (this.mode === '3d') {
      const stage = this.stage3d;
      // 場景還在載：先藏起來，免得狗浮在空白畫面上
      a.root.setVisible(!!stage);
      if (!stage) return;
      const wpos = plazaWorld(this.ground, a.pos.x, a.pos.y);
      const at = stage.project(wpos.x, wpos.z);
      a.root.setPosition(at.x, at.y);
      a.root.setScale((a.baseScale * at.unit * WORLD_DOG_HEIGHT) / a.rawHeight);
      return;
    }
    a.root.setPosition(a.pos.x, a.pos.y);
    a.root.setScale(a.baseScale * depthScale(this.ground, a.pos.y));
  }

  /** 替身是側身的，照走的方向轉身；插畫是正面站姿，不翻（翻了旗子、武器會左右顛倒） */
  private turn(a: Actor, dir: 1 | -1): void {
    if (a.sprite) a.sprite.setScale(dir, 1);
  }

  private setFace(a: Actor, face: PlazaFace): void {
    if (a.face === face) return;
    const from = a.face;
    a.face = face;
    if (a.image) {
      const key = actorTexture(a.data.id, face);
      if (key && this.textures.exists(key)) a.image.setTexture(key);
      return;
    }
    if (!a.sprite) return;
    if (face === 'blink') a.sprite.blink(BLINK_MS);
    else if (face === 'greet' || face === 'smile') a.sprite.play('wag');
    else if (from !== 'blink') a.sprite.play('idle');
  }

  /** 這隻狗在畫面上的範圍（版面座標，算進拖曳的位移） */
  private actorRect(a: Actor): Rect {
    const s = a.root.scaleX / a.baseScale;
    const width = a.size.width * s;
    const height = a.size.height * s;
    return {
      x: this.actorLayer.x + a.root.x - width / 2,
      y: a.root.y - height,
      width,
      height,
    };
  }

  private tapAt(x: number, y: number): void {
    if (this.uiHidden) {
      this.setUiHidden(false);
      return;
    }
    // 站在前面的先判斷
    const sorted = [...this.actors].sort((p, q) => q.root.y - p.root.y);
    if (this.mode === '3d' && !this.stage3d) return;
    for (const a of sorted) {
      const r = this.actorRect(a);
      if (x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height) {
        this.greet(a);
        return;
      }
    }
  }

  /** 點一下：停下來、換招呼的樣子、跳一下、說一句；連點就換下一句，不會疊在一起 */
  private greet(a: Actor): void {
    playSfx('tap');
    a.hop?.stop();
    a.hopper.setY(0);
    a.target = null;
    if (!this.lineup) a.mode = 'greet';
    this.setFace(a, 'greet');
    a.lineIndex = nextLine(a.data.lines, a.lineIndex);
    this.showBubble(a, a.data.lines[a.lineIndex] ?? '');
    a.hop = this.tweens.add({
      targets: a.hopper,
      y: -20 / a.root.scaleX,
      duration: 170,
      yoyo: true,
      ease: 'Quad.easeOut',
    });
    a.greetUntil = Date.now() + GREET_MS;
  }

  private endGreet(a: Actor): void {
    a.greetUntil = 0;
    this.hideBubble(a);
    if (this.lineup) {
      this.setFace(a, 'smile');
      return;
    }
    this.setFace(a, 'idle');
    a.mode = 'rest';
    a.restMs = 600;
  }

  private showBubble(a: Actor, text: string): void {
    this.hideBubble(a);
    const label = this.add
      .text(0, 0, text, {
        fontFamily: FONT_FAMILY,
        fontSize: '15px',
        fontStyle: 'bold',
        color: COLORS.ink,
        wordWrap: { width: 200, useAdvancedWrap: true },
      })
      .setOrigin(0, 0);
    const width = Math.ceil(label.width) + 24;
    const height = Math.ceil(label.height) + 16;
    label.setPosition(12, 8);
    const bg = this.add.graphics();
    a.bubble = this.add.container(0, 0, [bg, label]).setDepth(40);
    a.bubbleBg = bg;
    a.bubbleSize = { width, height };
    a.bubbleText = text;
    this.placeBubble(a);
  }

  private hideBubble(a: Actor): void {
    a.bubble?.destroy();
    a.bubble = null;
    a.bubbleBg = null;
    a.bubbleText = '';
  }

  /** 泡泡跟著狗走，左右不超出畫面 */
  private placeBubble(a: Actor): Rect | null {
    if (!a.bubble || !a.bubbleBg) return null;
    const r = this.actorRect(a);
    const { width, height } = a.bubbleSize;
    const { rect, tailX } = bubbleRect(r.x + r.width / 2, r.y, width, height, this.w);
    a.bubble.setPosition(rect.x, rect.y);
    const g = a.bubbleBg;
    const tx = tailX - rect.x;
    g.clear();
    g.fillStyle(0xffffff, 0.96);
    g.lineStyle(2, COLORS.inkHex, 1);
    g.fillRoundedRect(0, 0, width, height, 12);
    g.strokeRoundedRect(0, 0, width, height, 12);
    g.fillTriangle(tx - 7, height - 1, tx + 7, height - 1, tx, height + 9);
    g.lineBetween(tx - 7, height, tx, height + 9);
    g.lineBetween(tx + 7, height, tx, height + 9);
    return rect;
  }

  // ---- 合照與隱藏介面 ----

  private toggleLineup(): void {
    this.lineup = !this.lineup;
    this.buttons?.photo.setText(this.lineup ? '解散' : '合照');
    if (this.lineup) {
      this.recenter();
      const spots = photoSpots(this.ground, this.actors.length);
      this.actors.forEach((a, i) => {
        a.greetUntil = 0;
        this.hideBubble(a);
        a.mode = 'pose';
        a.target = null;
        this.turn(a, 1);
        this.setFace(a, 'smile');
        this.tweens.add({
          targets: a.pos,
          x: spots[i].x,
          y: spots[i].y,
          duration: this.motion ? 700 : 0,
          ease: 'Sine.easeInOut',
          onUpdate: () => this.fitScale(a),
          onComplete: () => this.fitScale(a),
        });
      });
    } else {
      this.actors.forEach((a, i) => {
        if (a.greetUntil) return;
        this.setFace(a, 'idle');
        a.mode = 'rest';
        a.restMs = 500 + i * 400;
      });
    }
  }

  private setUiHidden(hidden: boolean): void {
    this.uiHidden = hidden;
    if (this.buttons) for (const b of Object.values(this.buttons)) b.setVisible(!hidden);
    if (!this.hint) return;
    this.tweens.killTweensOf(this.hint);
    if (hidden) {
      // 提示出現一下就淡掉，截圖不會拍到
      this.hint.setAlpha(1);
      this.tweens.add({ targets: this.hint, alpha: 0, delay: 1500, duration: 500 });
    } else {
      this.hint.setAlpha(0);
    }
  }

  // ---- 拖曳 ----

  private setPan(pan: number): void {
    this.pan = pan;
    if (this.mode === '3d') {
      // 手指往右拖，場景跟著往右轉（鏡頭往左繞）
      this.stage3d?.setView((-pan / PLAZA_MAX_PAN) * PLAZA3D_MAX_YAW, this.pitch);
      return;
    }
    for (const l of this.layers) l.node.setX(l.baseX + pan * PLAZA_PARALLAX[l.name]);
  }

  private recenter(): void {
    this.panTween?.stop();
    if (this.pan === 0) return;
    const state = { v: this.pan };
    this.panTween = this.tweens.add({
      targets: state,
      v: 0,
      duration: PLAZA_RECENTER_MS,
      ease: 'Cubic.easeOut',
      onUpdate: () => this.setPan(state.v),
      onComplete: () => {
        this.setPan(0);
        this.panTween = null;
      },
    });
  }

  // ---- 每一格 ----

  override update(): void {
    // 用實際時間算，不用 Phaser 的遊戲時間：手機卡頓或掉幀時遊戲時間會變慢，
    // 招呼會停太久、狗也走不動。離開分頁回來時一次最多補半秒，免得狗瞬間移動。
    const now = Date.now();
    if (this.stage3d && this.tex3d) {
      this.stage3d.render(this.motion ? now / 1000 - this.startedAt : 0);
      this.tex3d.source[0].update();
    }
    const dt = Math.min(Math.max(0, now - this.lastTick), 500);
    this.lastTick = now;
    for (const a of this.actors) {
      if (a.greetUntil && now >= a.greetUntil) this.endGreet(a);
      // 眨眼：2 到 5 秒一次；打招呼和合照的時候不眨（表情圖是另一張）
      if (this.motion && a.face === 'idle') {
        a.blinkMs -= dt;
        if (a.blinkMs <= 0) {
          a.blinkMs = nextBlinkMs(Math.random());
          this.setFace(a, 'blink');
          this.time.delayedCall(BLINK_MS, () => {
            if (a.face === 'blink') this.setFace(a, 'idle');
          });
        }
      }
      if (this.motion) this.walk(a, dt);
      if (this.mode === '3d') this.fitScale(a);
      if (a.bubble) this.placeBubble(a);
    }
    // 離鏡頭近的畫在前面
    this.actorLayer.sort('y');
    this.report();
  }

  private walk(a: Actor, dt: number): void {
    if (a.mode === 'rest') {
      a.restMs -= dt;
      if (a.restMs > 0) return;
      const to = pickTarget(this.ground, { x: a.pos.x, y: a.pos.y }, Math.random);
      if (to.x === a.pos.x && to.y === a.pos.y) {
        a.restMs = WALK_REST_MIN_MS;
        return;
      }
      a.target = to;
      a.mode = 'walk';
      this.turn(a, to.x >= a.pos.x ? 1 : -1);
      return;
    }
    if (a.mode !== 'walk' || !a.target) return;
    const dx = a.target.x - a.pos.x;
    const dy = a.target.y - a.pos.y;
    const dist = Math.hypot(dx, dy);
    const step = (WALK_SPEED * dt) / 1000;
    if (dist <= step) {
      a.pos.x = a.target.x;
      a.pos.y = a.target.y;
      a.target = null;
      a.mode = 'rest';
      a.restMs = WALK_REST_MIN_MS + Math.random() * (WALK_REST_MAX_MS - WALK_REST_MIN_MS);
      a.hopper.setY(0);
    } else {
      a.pos.x += (dx / dist) * step;
      a.pos.y += (dy / dist) * step;
      // 走路時小小地一顛一顛
      a.hopper.setY(-Math.abs(Math.sin(Date.now() / 140 + a.index)) * 3);
    }
    this.fitScale(a);
  }

  private report(): void {
    patchDebug({
      plaza: {
        motion: this.motion,
        mode: this.mode,
        ready: this.mode === '2d' || !!this.stage3d,
        view: this.stage3d?.view ?? null,
        pan: this.pan,
        dragging: !!this.drag?.moved,
        lineup: this.lineup,
        uiHidden: this.uiHidden,
        buttons: this.rects,
        layers: this.layers
          .filter((l) => l.name !== 'actors')
          .map((l) => ({
            name: l.name,
            x: l.node.x,
            art: PLAZA_LAYER_ART[l.name] ? ('image' as const) : ('standin' as const),
          })),
        actors: this.actors.map((a) => ({
          id: a.data.id,
          rect: this.actorRect(a),
          foot: { x: a.pos.x, y: a.pos.y },
          scale: a.root.scaleX / a.baseScale,
          mode: a.mode,
          face: a.face,
          art: a.image ? 'image' : 'standin',
          line: a.bubbleText || null,
          bubble: a.bubble
            ? {
                x: a.bubble.x,
                y: a.bubble.y,
                width: a.bubbleSize.width,
                height: a.bubbleSize.height,
              }
            : null,
        })),
      },
    });
  }
}
