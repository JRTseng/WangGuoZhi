import { wt } from '../data/worldText';
import Phaser from 'phaser';
import { layDrillBackdrop } from './components/drillBackdrop';
import { PIXEL_SIZE } from '../logic/atmosphere';
import { bodyScale } from '../logic/dogSize';
import { COLORS, RARITY_COLORS } from '../config';
import { DOGS, findDog, type DogData } from '../data/dogs';
import { createRng, mixSeed } from '../logic/battle';
import {
  DIG_DIGS,
  DIG_SCENT_TEXT,
  DIG_TREASURES,
  digAt,
  digComment,
  digFound,
  digMarks,
  digOver,
  digReady,
  digReward,
  digsLeft,
  finishDig,
  newDigRun,
  type DigResult,
  type DigRun,
  type DigScent,
} from '../logic/dig';
import { digLayout, type DigLayout } from '../logic/digLayout';
import { gearOf } from '../logic/equipment';
import { frisbeeDefaultDog } from '../logic/frisbee';
import { frisbeeLayout, type FrisbeeLayout } from '../logic/frisbeeLayout';
import type { Rect } from '../logic/layout';
import { dogStats, formatGain } from '../logic/leveling';
import { snackLabel } from '../logic/snacks';
import { getState, setState, tick, timeOptions } from '../state/store';
import { playSfx } from './components/audio';
import { Button } from './components/Button';
import { drawDogHead } from './components/dogArt';
import { DogSprite } from './components/DogSprite';
import { makeTapArea } from './components/hitArea';
import { Scenery } from './components/Scenery';
import { addText, drawHeader, openModal, patchDebug, resetDebug, viewOf } from './ui';

const BAR = 56;
/** 最後一下挖完後多久跳出結算 */
const RESULT_DELAY_MS = 900;
/** 狗狗跑到土堆要多久 */
const RUN_MS = 220;

const DIRT = { top: 0xb9854f, side: 0x8f5f33, dark: 0x4a2f1a, hole: 0x2e1c10 } as const;
/** 味道的顏色：很近紅、有點近橘、很遠灰藍 */
const SCENT_COLOR: Record<DigScent, { text: string; stroke: string; fill: number }> = {
  0: { text: '#fff3b0', stroke: '#b5651d', fill: 0xf4c430 },
  1: { text: '#ffffff', stroke: '#c0392b', fill: 0xe0452b },
  2: { text: '#ffffff', stroke: '#b5651d', fill: 0xf0932b },
  3: { text: '#ffffff', stroke: '#5b6770', fill: 0x8fa3ad },
};

type Phase = 'intro' | 'play' | 'result';

/**
 * 訓練場每日小遊戲「聞聞挖寶」（T047）：訓練場右上角「小遊戲」進來。
 * 先選一隻狗，點土堆讓牠去挖；沒挖到會聞出寶物離多遠，照線索找下一個。
 * 一步一步來、不用趕時間。每天第一次玩有經驗，全部找到再送一個零食。
 * 規則都在 src/logic/dig.ts，這裡只管畫面與操作。
 */
export class DigScene extends Phaser.Scene {
  private layout!: DigLayout;
  private pick!: FrisbeeLayout;
  private phase: Phase = 'intro';
  private dogId = '';
  private ownedIds: string[] = [];
  private intro: Phaser.GameObjects.Container | null = null;
  private resultLayer: Phaser.GameObjects.Container | null = null;
  private resultRects: { again: Rect; back: Rect } | null = null;
  private result: DigResult | null = null;

  private sprite: DogSprite | null = null;
  private spriteScale = 1;
  private field!: Phaser.GameObjects.Graphics;
  /** 挖出來的寶物畫在狗狗前面，才不會被牠擋住 */
  private loot!: Phaser.GameObjects.Graphics;
  private labels: Phaser.GameObjects.Text[] = [];
  private scoreText!: Phaser.GameObjects.Text;
  private tip!: Phaser.GameObjects.Text;
  private run: DigRun = { treasures: [], dug: [] };
  /** 喵國埋的是小魚乾，汪國埋的是骨頭 */
  private cat = false;

  constructor() {
    super('DigScene');
  }

  /** 按返回要回哪裡：從主頁的今日行程進來的回主頁（T053），其他回訓練場 */
  private backTo = 'TrainingScene';

  init(data?: { from?: string }): void {
    this.backTo = data?.from === 'lobby' ? 'LobbyScene' : 'TrainingScene';
  }

  create(): void {
    resetDebug(this);
    const { w, h } = viewOf(this);
    const st = tick();
    this.phase = 'intro';
    this.intro = null;
    this.resultLayer = null;
    this.resultRects = null;
    this.result = null;
    this.sprite = null;
    this.labels = [];
    this.run = { treasures: [], dug: [] };
    this.cat = st.faction === 'cat';
    this.ownedIds = DOGS.filter((d) => st.owned.includes(d.id)).map((d) => d.id);
    this.dogId = frisbeeDefaultDog(st);
    this.layout = digLayout(w, h, BAR);
    this.pick = frisbeeLayout(w, h, this.ownedIds.length, BAR);

    // 地平線拉得很高：整片都是可以挖的地
    const flat = new Scenery(
      this,
      { x: 0, y: BAR, width: w, height: h - BAR },
      st.backgroundId,
      st.settings.quality,
      0.1,
    ).setDepth(-10);
    // 3D 背景（T083）：練武場，畫好了換掉原本畫的
    layDrillBackdrop(this, 'pit', flat);
    const back = drawHeader(this, '每日小遊戲・聞聞挖寶', () => this.scene.start(this.backTo));

    this.field = this.add.graphics().setDepth(5);
    this.loot = this.add.graphics().setDepth(12);
    const l = this.layout;
    this.scoreText = addText(this, l.score.x, l.score.y, '', 17, '#ffffff', true)
      .setStroke('#3b2a1a', 4)
      .setDepth(30);
    this.tip = addText(this, l.tip.x, l.tip.y + 2, '', 14, '#ffffff', true)
      .setOrigin(1, 0)
      .setStroke('#3b2a1a', 4)
      .setDepth(30);

    // 每一格土堆一個可點的範圍
    l.cells.forEach((r, i) => {
      const c = this.add.container(r.x, r.y).setDepth(6);
      makeTapArea(c, r.width, r.height);
      c.on('pointerup', () => this.dig(i));
    });

    patchDebug({ backButton: back });
    this.openIntro();
  }

  private dog(): DogData {
    return findDog(this.dogId) ?? DOGS[0];
  }

  private treasureName(): string {
    return this.cat ? '小魚乾' : '骨頭';
  }

  /** 狗狗站在某一格的哪裡：土堆左邊一點，才不會擋住挖出來的東西 */
  private standAt(cell: number): { x: number; y: number } {
    const r = this.layout.cells[cell];
    return { x: r.x + r.width * 0.3, y: r.y + r.height - 8 };
  }

  /** 把上場的狗放到場地左上角待命（換狗、重玩時重畫） */
  private placeDog(): void {
    this.sprite?.destroy();
    const d = this.dog();
    const l = this.layout;
    const scale = (this.spriteScale = l.dogScale * bodyScale(d.size));
    this.sprite = new DogSprite(this, l.grid.x - 6, l.grid.y - 2, {
      color: d.color,
      accent: d.accent,
      gear: gearOf(getState(), d.id),
      pixel: PIXEL_SIZE / scale,
      breed: d.breed,
      photo: d.id,
    });
    this.sprite.setScale(scale).setDepth(10);
    this.sprite.play('wag');
  }

  // ---- 開始前：選狗、看獎勵 ----

  private openIntro(): void {
    this.phase = 'intro';
    this.intro?.destroy();
    this.sprite?.setVisible(false);
    this.clearField();
    this.scoreText.setText('');
    this.tip.setText('');
    const st = getState();
    const l = this.pick;
    const p = l.panel;
    const ready = digReady(st, Date.now(), timeOptions());
    const layer = (this.intro = this.add.container(0, 0).setDepth(40));
    const g = this.add.graphics();
    g.fillStyle(COLORS.card, 0.96);
    g.lineStyle(3, COLORS.cardBorder, 1);
    g.fillRoundedRect(p.x, p.y, p.width, p.height, 18);
    g.strokeRoundedRect(p.x, p.y, p.width, p.height, 18);
    // 視窗吃掉點擊，免得點到後面的土堆
    const blocker = this.add.zone(p.x, p.y, p.width, p.height).setOrigin(0, 0).setInteractive();
    layer.add([blocker, g]);
    layer.add([
      addText(
        this,
        p.x + 16,
        p.y + 12,
        wt(
          `地上埋了 ${DIG_TREASURES} 個${this.treasureName()}，點土堆讓狗狗挖；沒挖到牠會聞出離多遠，一場挖 ${DIG_DIGS} 次`,
        ),
        14,
        COLORS.ink,
        true,
      ),
      addText(
        this,
        p.x + 16,
        p.y + 36,
        wt(`選一隻狗上場（拿經驗的是牠）・最佳紀錄 ${st.dig.best}／${DIG_TREASURES}`),
        13,
        COLORS.inkSoft,
      ),
    ]);

    // 左邊：擁有的狗，點一下就換牠上場
    this.ownedIds.forEach((id, i) => {
      const r = l.cells[i];
      const d = findDog(id)!;
      const on = id === this.dogId;
      const pad = 3;
      g.fillStyle(on ? COLORS.cardSelected : 0xffffff, 1);
      g.lineStyle(on ? 3 : 1.5, on ? COLORS.button : RARITY_COLORS[d.rarity ?? 'N'], 1);
      g.fillRoundedRect(r.x + pad, r.y + pad, r.width - pad * 2, r.height - pad * 2, 9);
      g.strokeRoundedRect(r.x + pad, r.y + pad, r.width - pad * 2, r.height - pad * 2, 9);
      drawDogHead(g, r.x + r.width / 2, r.y + r.height / 2 + 3, r.width * 0.27, d.color, d.accent, {
        breed: d.breed,
        photo: d.id,
      });
      const c = this.add.container(r.x, r.y);
      makeTapArea(c, r.width, r.height);
      c.on('pointerup', () => {
        if (this.dogId === id) return;
        this.dogId = id;
        this.openIntro();
      });
      layer.add(c);
    });

    // 右邊：上場的狗、今天的獎勵、開始
    const d = this.dog();
    const s = dogStats(st, d);
    const preview = new DogSprite(this, l.preview.x, l.preview.y, {
      color: d.color,
      accent: d.accent,
      gear: gearOf(st, d.id),
      breed: d.breed,
      photo: d.id,
    });
    preview.setScale(l.preview.scale);
    preview.play('wag');
    layer.add(preview);
    const lo = digReward(st, 0).exp;
    const hi = digReward(st, DIG_TREASURES);
    const maxed = s.expNeed === 0;
    const rewardLine = !ready
      ? '今天的獎勵領過了，再玩只是好玩'
      : maxed
        ? '牠已經滿級，拿不到經驗'
        : `今天的獎勵：經驗 +${lo}～+${hi.exp}`;
    const bonusLine = ready
      ? `全部找到再送 ${snackLabel(hi.snack!.id, hi.snack!.amount)}`
      : '明天 05:00 後又有獎勵';
    layer.add([
      addText(
        this,
        l.paneX,
        l.preview.y + 8,
        `${d.name}\u3000Lv.${s.level}`,
        17,
        COLORS.ink,
        true,
      ).setOrigin(0.5, 0),
      addText(
        this,
        l.paneX,
        l.preview.y + 34,
        rewardLine,
        13,
        ready && !maxed ? '#2f7d32' : '#b5651d',
        true,
      ).setOrigin(0.5, 0),
      addText(this, l.paneX, l.preview.y + 54, bonusLine, 12, COLORS.inkSoft).setOrigin(0.5, 0),
    ]);
    const start = new Button(
      this,
      l.start,
      ready ? '開始' : '再玩一次',
      () => this.startPlay(),
      20,
    );
    start.setColor(COLORS.harvest);
    layer.add(start);
    this.publish();
  }

  // ---- 進行中 ----

  private startPlay(): void {
    this.intro?.destroy();
    this.intro = null;
    this.resultLayer?.destroy();
    this.resultLayer = null;
    this.resultRects = null;
    this.result = null;
    this.placeDog();
    this.run = newDigRun(mixSeed(Date.now(), 0xd166ed));
    this.phase = 'play';
    this.drawField();
    this.drawHud();
    this.publish();
  }

  /** 點了第 cell 格：規則當場算完，狗狗跑過去只是演出 */
  private dig(cell: number): void {
    if (this.phase !== 'play') return;
    const r = digAt(this.run, cell);
    if (!r.outcome) return;
    this.run = r.run;
    const o = r.outcome;
    playSfx(o.found ? 'equip' : 'tap');
    this.drawField();
    this.drawHud();
    this.runTo(cell);
    this.popNote(cell, o.found ? `${this.treasureName()}！` : DIG_SCENT_TEXT[o.scent], o.scent);
    if (digOver(this.run)) {
      // 結果先定下來，畫面晚一點再跳，讓最後一下看得到
      this.phase = 'result';
      this.time.delayedCall(RESULT_DELAY_MS, () => this.finish());
    }
    this.publish();
  }

  /** 狗狗跑到剛挖的那一格，到了抖兩下像在刨土 */
  private runTo(cell: number): void {
    const sp = this.sprite;
    if (!sp) return;
    const to = this.standAt(cell);
    const s = this.spriteScale;
    // 跑去左邊的格子時臉朝左，站定後臉朝土堆（右邊）
    sp.setScale(to.x < sp.x ? -s : s, s);
    this.tweens.killTweensOf(sp);
    this.tweens.add({
      targets: sp,
      x: to.x,
      y: to.y,
      duration: RUN_MS,
      ease: 'Sine.easeOut',
      onComplete: () => {
        sp.setScale(s, s);
        this.tweens.add({ targets: sp, y: to.y - 7, duration: 80, yoyo: true, repeat: 1 });
      },
    });
  }

  /** 剛挖的那一格冒出一句話，往上飄走 */
  private popNote(cell: number, text: string, scent: DigScent): void {
    const r = this.layout.cells[cell];
    const c = SCENT_COLOR[scent];
    const note = addText(this, r.x + r.width / 2, r.y + 8, text, 18, c.text, true)
      .setOrigin(0.5)
      .setStroke(c.stroke, 4)
      .setDepth(31);
    this.tweens.add({
      targets: note,
      y: note.y - 26,
      alpha: 0,
      duration: 900,
      onComplete: () => note.destroy(),
    });
  }

  private clearField(): void {
    this.field.clear();
    this.loot.clear();
    this.labels.forEach((t) => t.destroy());
    this.labels = [];
  }

  /** 整片地重畫：沒挖的是土堆；挖過的是洞，洞上面是寶物或味道 */
  private drawField(): void {
    this.clearField();
    const g = this.field;
    const marks = digMarks(this.run);
    const over = digOver(this.run);
    this.layout.cells.forEach((r, i) => {
      const cx = r.x + r.width / 2;
      const base = r.y + r.height - 14;
      const m = marks[i];
      if (m === null) {
        // 結束後把沒找到的寶物亮出來
        if (over && this.run.treasures.includes(i)) {
          this.mound(g, cx, base, 0.55);
          this.treasure(this.loot, cx + 6, base - 34, 0.8, 0.75);
        } else {
          this.mound(g, cx, base, 1);
        }
        return;
      }
      this.hole(g, cx + 8, base);
      if (m === 0) {
        this.treasure(this.loot, cx + 8, base - 30, 1, 1);
        return;
      }
      // 味道：越近圈越多、顏色越紅
      const c = SCENT_COLOR[m];
      const waves = 4 - m;
      for (let k = 0; k < waves; k++) {
        g.lineStyle(3, c.fill, 0.9 - k * 0.22);
        g.beginPath();
        g.arc(cx + 8, base - 8, 16 + k * 9, Math.PI * 1.15, Math.PI * 1.85);
        g.strokePath();
      }
      this.labels.push(
        addText(this, cx + 8, base - 44 - waves * 4, DIG_SCENT_TEXT[m], 14, c.text, true)
          .setOrigin(0.5)
          .setStroke(c.stroke, 4)
          .setDepth(7),
      );
    });
  }

  /** 一個土堆 */
  private mound(g: Phaser.GameObjects.Graphics, x: number, y: number, s: number): void {
    const w = 78 * s;
    const h = 46 * s;
    g.fillStyle(0x000000, 0.18);
    g.fillEllipse(x, y + 3, w + 10, 14);
    g.fillStyle(DIRT.side, 1);
    g.lineStyle(2, DIRT.dark, 1);
    g.beginPath();
    g.arc(x, y, w / 2, Math.PI, 0);
    g.closePath();
    g.fillPath();
    g.strokePath();
    g.fillStyle(DIRT.top, 1);
    g.fillEllipse(x - w * 0.1, y - h * 0.5, w * 0.5, h * 0.36);
    // 幾顆小石頭
    g.fillStyle(DIRT.dark, 0.55);
    g.fillCircle(x + w * 0.2, y - h * 0.28, 2.5 * s);
    g.fillCircle(x - w * 0.26, y - h * 0.16, 2 * s);
    g.fillCircle(x + w * 0.02, y - h * 0.12, 1.8 * s);
  }

  /** 挖開的洞，旁邊兩小堆刨出來的土 */
  private hole(g: Phaser.GameObjects.Graphics, x: number, y: number): void {
    g.fillStyle(DIRT.side, 1);
    g.lineStyle(2, DIRT.dark, 1);
    g.fillEllipse(x, y, 72, 22);
    g.strokeEllipse(x, y, 72, 22);
    g.fillStyle(DIRT.hole, 1);
    g.fillEllipse(x, y + 1, 54, 13);
    g.fillStyle(DIRT.top, 1);
    g.fillEllipse(x + 34, y + 4, 20, 10);
    g.strokeEllipse(x + 34, y + 4, 20, 10);
  }

  /** 寶物：汪國是骨頭，喵國是小魚乾 */
  private treasure(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    s: number,
    alpha: number,
  ): void {
    // 後面一圈光
    g.fillStyle(0xfff3b0, 0.45 * alpha);
    g.fillCircle(x, y, 24 * s);
    g.lineStyle(2, COLORS.inkHex, alpha);
    if (this.cat) {
      g.fillStyle(0xf0c27b, alpha);
      g.fillEllipse(x - 3 * s, y, 30 * s, 14 * s);
      g.strokeEllipse(x - 3 * s, y, 30 * s, 14 * s);
      g.fillTriangle(x + 10 * s, y, x + 20 * s, y - 8 * s, x + 20 * s, y + 8 * s);
      g.strokeTriangle(x + 10 * s, y, x + 20 * s, y - 8 * s, x + 20 * s, y + 8 * s);
      g.fillStyle(COLORS.inkHex, alpha);
      g.fillCircle(x - 11 * s, y - 2 * s, 1.8 * s);
      return;
    }
    g.fillStyle(0xfffaf0, alpha);
    const half = 12 * s;
    const knob = 6 * s;
    for (const dx of [-half, half]) {
      for (const dy of [-4 * s, 4 * s]) {
        g.fillCircle(x + dx, y + dy, knob);
        g.strokeCircle(x + dx, y + dy, knob);
      }
    }
    g.fillRect(x - half, y - 5 * s, half * 2, 10 * s);
    g.lineBetween(x - half + 3 * s, y - 5 * s, x + half - 3 * s, y - 5 * s);
    g.lineBetween(x - half + 3 * s, y + 5 * s, x + half - 3 * s, y + 5 * s);
  }

  /** 上方：找到幾個、還能挖幾次 */
  private drawHud(): void {
    const left = digsLeft(this.run);
    this.scoreText.setText(
      `找到 ${digFound(this.run)}／${this.run.treasures.length}\u3000還能挖 ${left} 次`,
    );
    this.tip.setText(this.run.dug.length === 0 ? wt('點土堆讓狗狗挖；「很近」就是寶物在隔壁') : '');
  }

  // ---- 結算 ----

  private finish(): void {
    if (this.result) return;
    const now = Date.now();
    const r = finishDig(
      tick(),
      this.dogId,
      this.run,
      now,
      createRng(mixSeed(now, 0xd16)),
      timeOptions(),
    );
    setState(r.state);
    this.result = r.result;
    playSfx(r.result.gain && r.result.gain.toLevel > r.result.gain.fromLevel ? 'levelup' : 'win');
    this.openResult(r.result);
  }

  private openResult(res: DigResult): void {
    const d = this.dog();
    const lines: { text: string; color: string }[] = [];
    if (res.newBest) lines.push({ text: '新紀錄！', color: '#b5651d' });
    if (res.rewarded && res.gain) {
      const g = res.gain;
      lines.push({
        text: g.exp > 0 ? `${d.name} 經驗 +${g.exp}` : `${d.name} 已經滿級，經驗沒有增加`,
        color: '#2f7d32',
      });
      if (g.toLevel > g.fromLevel) {
        lines.push({
          text: `Lv.${g.fromLevel} → Lv.${g.toLevel}\u3000${formatGain(g)}`,
          color: '#2f7d32',
        });
      }
      if (res.snack) {
        lines.push({
          text: `全部找到！再送 ${snackLabel(res.snack.id, res.snack.amount)}`,
          color: '#b5651d',
        });
      }
    } else {
      lines.push({ text: '今天的獎勵領過了，明天 05:00 後再來', color: COLORS.inkSoft });
    }

    const { layer, box } = openModal(this, { width: 440, height: 250 }, () => undefined);
    this.resultLayer = layer;
    const cx = box.x + box.width / 2;
    layer.add([
      addText(
        this,
        cx,
        box.y + 18,
        `找到 ${res.found}／${res.total} 個${this.treasureName()}`,
        24,
        COLORS.ink,
        true,
      ).setOrigin(0.5, 0),
      addText(this, cx, box.y + 54, digComment(res.found, res.total), 14, COLORS.inkSoft).setOrigin(
        0.5,
        0,
      ),
    ]);
    lines.forEach((ln, i) => {
      layer.add(
        addText(this, cx, box.y + 84 + i * 24, ln.text, 15, ln.color, true).setOrigin(0.5, 0),
      );
    });
    const bw = (box.width - 48) / 2;
    const by = box.y + box.height - 60;
    const back: Rect = { x: box.x + 16, y: by, width: bw, height: 46 };
    const again: Rect = { x: box.x + 32 + bw, y: by, width: bw, height: 46 };
    const backButton = new Button(this, back, '回訓練場', () => this.scene.start(this.backTo), 18);
    const againButton = new Button(this, again, '再玩一次（沒有獎勵）', () => this.startPlay(), 16);
    againButton.setColor(0x8a6f55);
    layer.add([backButton, againButton]);
    this.resultRects = { again, back };
    this.publish();
  }

  // ---- 給畫面測試看的狀態 ----

  private publish(): void {
    const st = getState();
    const res = this.result;
    patchDebug({
      dig: {
        // 最後一下挖完到結算跳出來之間還算進行中，測試等 result 有值再點
        phase: this.phase === 'result' && !res ? 'play' : this.phase,
        ready: digReady(st, Date.now(), timeOptions()),
        dogId: this.dogId,
        best: st.dig.best,
        total: DIG_TREASURES,
        reward: { min: digReward(st, 0).exp, max: digReward(st, DIG_TREASURES).exp },
        pick: this.ownedIds.map((id, i) => ({
          ...this.pick.cells[i],
          id,
          selected: id === this.dogId,
        })),
        start: this.pick.start,
        cells: this.layout.cells,
        treasures: [...this.run.treasures],
        marks: digMarks(this.run),
        found: digFound(this.run),
        left: digsLeft(this.run),
        treasure: this.treasureName(),
        result:
          res && this.resultRects
            ? {
                found: res.found,
                digs: res.digs,
                rewarded: res.rewarded,
                newBest: res.newBest,
                exp: res.gain?.exp ?? 0,
                fromLevel: res.gain?.fromLevel ?? 0,
                toLevel: res.gain?.toLevel ?? 0,
                snack: res.snack,
                ...this.resultRects,
              }
            : null,
      },
    });
  }
}
