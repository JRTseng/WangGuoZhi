import { wt } from '../data/worldText';
import Phaser from 'phaser';
import { layDrillBackdrop } from './components/drillBackdrop';
import { PIXEL_SIZE } from '../logic/atmosphere';
import { bodyScale } from '../logic/dogSize';
import { COLORS, RARITY_COLORS } from '../config';
import { DOGS, findDog, rosterOf, type DogData } from '../data/dogs';
import { createRng, mixSeed } from '../logic/battle';
import { gearOf } from '../logic/equipment';
import { frisbeeDefaultDog } from '../logic/frisbee';
import { frisbeeLayout, type FrisbeeLayout } from '../logic/frisbeeLayout';
import type { Rect } from '../logic/layout';
import { dogStats, formatGain } from '../logic/leveling';
import {
  MATCH_CELLS,
  MATCH_PAIRS,
  MATCH_TRIES,
  finishMatch,
  flipAt,
  matchComment,
  matchFaces,
  matchFound,
  matchOver,
  matchReady,
  matchReward,
  matchTriesLeft,
  matchUp,
  newMatchRun,
  type MatchResult,
  type MatchRun,
} from '../logic/match';
import { matchLayout, type MatchLayout } from '../logic/matchLayout';
import { snackLabel } from '../logic/snacks';
import { getState, setState, tick, timeOptions } from '../state/store';
import { playSfx } from './components/audio';
import { Button } from './components/Button';
import { drawDogHead } from './components/dogArt';
import { DogSprite } from './components/DogSprite';
import { makeTapArea } from './components/hitArea';
import { drawPaw } from './components/lobbyIcons';
import { Scenery } from './components/Scenery';
import { addText, drawHeader, openModal, patchDebug, resetDebug, viewOf } from './ui';

const BAR = 56;
/** 最後一次翻完後多久跳出結算 */
const RESULT_DELAY_MS = 900;
/** 沒配成的兩張牌亮多久才蓋回去（先點別張會馬上蓋回去） */
const MISS_SHOW_MS = 900;
/** 翻牌的動作多長 */
const FLIP_MS = 130;

const CARD = {
  back: 0xb5651d,
  backDark: 0x8a4a12,
  backLine: 0x5f3410,
  face: 0xfffaf2,
  done: 0xe9f6df,
  doneLine: 0x4f8a3c,
} as const;

type Phase = 'intro' | 'play' | 'result';

/**
 * 訓練場每日小遊戲「翻牌找夥伴」（T050）：訓練場右上角「小遊戲」進來。
 * 先選一隻狗，桌上蓋著 12 張牌，一次翻兩張，一樣的夥伴就配成一對。
 * 一步一步來、不用趕時間。每天第一次玩有經驗，全部配成再送一個零食。
 * 規則都在 src/logic/match.ts，這裡只管畫面與操作。
 */
export class MatchScene extends Phaser.Scene {
  private layout!: MatchLayout;
  private pick!: FrisbeeLayout;
  private phase: Phase = 'intro';
  private dogId = '';
  private ownedIds: string[] = [];
  private intro: Phaser.GameObjects.Container | null = null;
  private resultLayer: Phaser.GameObjects.Container | null = null;
  private resultRects: { again: Rect; back: Rect } | null = null;
  private result: MatchResult | null = null;

  private sprite: DogSprite | null = null;
  /** 每一張牌一張畫布（放在牌的正中間），翻牌時橫向縮一下 */
  private cards: Phaser.GameObjects.Graphics[] = [];
  private names: Phaser.GameObjects.Text[] = [];
  /** 每一張牌現在畫的是哪一面（'' 還沒畫） */
  private shown: string[] = [];
  private scoreText!: Phaser.GameObjects.Text;
  private tip!: Phaser.GameObjects.Text;
  private run: MatchRun = { faces: [], matched: [], first: null, tries: 0, miss: null };
  /** 第幾號是哪個夥伴 */
  private faceIds: string[] = [];
  /** 沒配成的兩張已經蓋回去了（規則上還記著，只是畫面先蓋） */
  private missHidden = false;
  private missTimer: Phaser.Time.TimerEvent | null = null;

  constructor() {
    super('MatchScene');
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
    this.run = { faces: [], matched: [], first: null, tries: 0, miss: null };
    this.faceIds = [];
    this.missHidden = false;
    this.missTimer = null;
    this.ownedIds = DOGS.filter((d) => st.owned.includes(d.id)).map((d) => d.id);
    this.dogId = frisbeeDefaultDog(st);
    this.layout = matchLayout(w, h, BAR);
    this.pick = frisbeeLayout(w, h, this.ownedIds.length, BAR);

    const flat = new Scenery(
      this,
      { x: 0, y: BAR, width: w, height: h - BAR },
      st.backgroundId,
      st.settings.quality,
      0.1,
    ).setDepth(-10);
    // 3D 背景（T083）：練武場，畫好了換掉原本畫的
    layDrillBackdrop(this, 'pit', flat);
    const back = drawHeader(this, '每日小遊戲・翻牌找夥伴', () => this.scene.start(this.backTo));

    const l = this.layout;
    this.scoreText = addText(this, l.score.x, l.score.y, '', 17, '#ffffff', true)
      .setStroke('#3b2a1a', 4)
      .setDepth(30);
    this.tip = addText(this, l.tip.x, l.tip.y + 2, '', 14, '#ffffff', true)
      .setOrigin(1, 0)
      .setStroke('#3b2a1a', 4)
      .setDepth(30);

    // 每一張牌：一張畫布、一行名字、一個可點的範圍
    this.cards = [];
    this.names = [];
    this.shown = [];
    l.cells.forEach((r, i) => {
      const cx = r.x + r.width / 2;
      const cy = r.y + r.height / 2;
      this.cards.push(this.add.graphics().setPosition(cx, cy).setDepth(6).setVisible(false));
      this.names.push(
        addText(this, cx, r.y + r.height - l.pad - 8, '', 13, COLORS.ink, true)
          .setOrigin(0.5, 1)
          .setDepth(7)
          .setVisible(false),
      );
      this.shown.push('');
      const c = this.add.container(r.x, r.y).setDepth(8);
      makeTapArea(c, r.width, r.height);
      c.on('pointerup', () => this.flip(i));
    });

    patchDebug({ backButton: back });
    this.openIntro();
  }

  private dog(): DogData {
    return findDog(this.dogId) ?? DOGS[0];
  }

  /** 把上場的狗放到牌的左邊（換狗、重玩時重畫） */
  private placeDog(): void {
    this.sprite?.destroy();
    const d = this.dog();
    const l = this.layout;
    const scale = l.dogScale * bodyScale(d.size);
    this.sprite = new DogSprite(this, l.dog.x, l.dog.y, {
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
    const ready = matchReady(st, Date.now(), timeOptions());
    const layer = (this.intro = this.add.container(0, 0).setDepth(40));
    const g = this.add.graphics();
    g.fillStyle(COLORS.card, 0.96);
    g.lineStyle(3, COLORS.cardBorder, 1);
    g.fillRoundedRect(p.x, p.y, p.width, p.height, 18);
    g.strokeRoundedRect(p.x, p.y, p.width, p.height, 18);
    // 視窗吃掉點擊，免得點到後面的牌
    const blocker = this.add.zone(p.x, p.y, p.width, p.height).setOrigin(0, 0).setInteractive();
    layer.add([blocker, g]);
    layer.add([
      addText(
        this,
        p.x + 16,
        p.y + 12,
        wt(
          `桌上蓋著 ${MATCH_CELLS} 張牌，一次翻兩張，一樣的夥伴就配成一對；一場翻 ${MATCH_TRIES} 次`,
        ),
        14,
        COLORS.ink,
        true,
      ),
      addText(
        this,
        p.x + 16,
        p.y + 36,
        wt(`選一隻狗上場（拿經驗的是牠）・最佳紀錄 ${st.match.best}／${MATCH_PAIRS}`),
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
    const lo = matchReward(st, 0).exp;
    const hi = matchReward(st, MATCH_PAIRS);
    const maxed = s.expNeed === 0;
    const rewardLine = !ready
      ? '今天的獎勵領過了，再玩只是好玩'
      : maxed
        ? '牠已經滿級，拿不到經驗'
        : `今天的獎勵：經驗 +${lo}～+${hi.exp}`;
    const bonusLine = ready
      ? `全部配成再送 ${snackLabel(hi.snack!.id, hi.snack!.amount)}`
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
    const st = getState();
    const seed = mixSeed(Date.now(), 0x3a7c4);
    // 牌面：這個陣營的夥伴，先挑自己有的
    const roster = rosterOf(st.faction === 'cat' ? 'cat' : 'dog', st.owned).map((d) => d.id);
    this.faceIds = matchFaces(
      roster.filter((id) => st.owned.includes(id)),
      roster,
      seed,
    );
    this.run = newMatchRun(seed + 1);
    this.stopMissTimer();
    this.missHidden = false;
    this.phase = 'play';
    this.shown = this.shown.map(() => '');
    this.drawField(false);
    this.drawHud();
    this.publish();
  }

  /** 點了第 cell 張：規則當場算完，翻牌的動作只是演出 */
  private flip(cell: number): void {
    if (this.phase !== 'play') return;
    const r = flipAt(this.run, cell);
    if (!r.outcome) return;
    this.run = r.run;
    const o = r.outcome;
    this.stopMissTimer();
    this.missHidden = false;
    playSfx(o.kind === 'pair' ? 'equip' : 'tap');
    this.drawField(true);
    this.drawHud();
    if (o.kind === 'pair') {
      this.cheer();
      this.popNote(cell, '配成一對！', '#fff3b0', '#3d7a2c');
    } else if (o.kind === 'miss') {
      this.popNote(cell, '不一樣', '#ffffff', '#5b6770');
      // 多亮一下讓玩家記位置，再蓋回去；這段時間先點別張也可以
      this.missTimer = this.time.delayedCall(MISS_SHOW_MS, () => {
        this.missTimer = null;
        this.missHidden = true;
        if (this.phase === 'play') this.drawField(true);
      });
    }
    if (matchOver(this.run)) {
      // 結果先定下來，畫面晚一點再跳，讓最後一次看得到
      this.stopMissTimer();
      this.phase = 'result';
      this.time.delayedCall(RESULT_DELAY_MS, () => this.finish());
    }
    this.publish();
  }

  private stopMissTimer(): void {
    this.missTimer?.remove();
    this.missTimer = null;
  }

  /** 配成一對：狗狗開心跳兩下 */
  private cheer(): void {
    const sp = this.sprite;
    if (!sp) return;
    const y = this.layout.dog.y;
    this.tweens.killTweensOf(sp);
    sp.setY(y);
    this.tweens.add({ targets: sp, y: y - 12, duration: 110, yoyo: true, repeat: 1 });
  }

  /** 剛翻的那一張冒出一句話，往上飄走 */
  private popNote(cell: number, text: string, color: string, stroke: string): void {
    const r = this.layout.cells[cell];
    const note = addText(this, r.x + r.width / 2, r.y + 10, text, 17, color, true)
      .setOrigin(0.5)
      .setStroke(stroke, 4)
      .setDepth(31);
    this.tweens.add({
      targets: note,
      y: note.y - 24,
      alpha: 0,
      duration: 900,
      onComplete: () => note.destroy(),
    });
  }

  private clearField(): void {
    this.cards.forEach((g) => {
      this.tweens.killTweensOf(g);
      g.clear();
      g.setVisible(false).setScale(1);
    });
    this.names.forEach((t) => t.setVisible(false));
    this.shown = this.shown.map(() => '');
  }

  /** 每一張牌現在該畫哪一面：back 蓋著、face 翻開、done 配成、peek 結束後亮出來的 */
  private sideOf(cell: number, up: boolean[], over: boolean): string {
    const f = this.run.faces[cell];
    if (this.run.matched.includes(f)) return 'done';
    if (over) return 'peek';
    if (!up[cell]) return 'back';
    if (this.missHidden && this.run.miss?.includes(cell)) return 'back';
    return 'face';
  }

  /** 整桌牌重畫；只有換了面的那幾張會重畫，animate 的話換面時橫向縮一下像翻牌 */
  private drawField(animate: boolean): void {
    const up = matchUp(this.run);
    const over = matchOver(this.run);
    this.cards.forEach((g, i) => {
      const side = this.sideOf(i, up, over);
      if (this.shown[i] === side) return;
      const was = this.shown[i];
      this.shown[i] = side;
      this.drawCard(i, side);
      // 翻開變成配成只是換外框，不用再翻一次
      if (animate && !(was === 'face' && side === 'done')) {
        this.tweens.killTweensOf(g);
        g.setScale(0.12, 1);
        this.tweens.add({ targets: g, scaleX: 1, duration: FLIP_MS, ease: 'Sine.easeOut' });
      }
    });
  }

  /** 畫一張牌（畫布的原點在牌的正中間） */
  private drawCard(cell: number, side: string): void {
    const g = this.cards[cell];
    const name = this.names[cell];
    const r = this.layout.cells[cell];
    const pad = this.layout.pad;
    const w = r.width - pad * 2;
    const h = r.height - pad * 2;
    g.clear();
    g.setVisible(true).setAlpha(1);
    // 影子
    g.fillStyle(0x000000, 0.2);
    g.fillRoundedRect(-w / 2 + 2, -h / 2 + 4, w, h, 12);
    if (side === 'back') {
      name.setVisible(false);
      g.fillStyle(CARD.back, 1);
      g.lineStyle(3, CARD.backLine, 1);
      g.fillRoundedRect(-w / 2, -h / 2, w, h, 12);
      g.strokeRoundedRect(-w / 2, -h / 2, w, h, 12);
      g.lineStyle(2, 0xffe2c2, 0.55);
      g.strokeRoundedRect(-w / 2 + 7, -h / 2 + 7, w - 14, h - 14, 8);
      g.fillStyle(CARD.backDark, 1);
      g.fillCircle(0, 0, Math.min(w, h) * 0.3);
      drawPaw(g, 0, 2, Math.min(w, h) * 0.26, 0xffe2c2, 0.95);
      return;
    }
    const d = findDog(this.faceIds[this.run.faces[cell]]) ?? DOGS[0];
    const done = side === 'done';
    g.fillStyle(done ? CARD.done : CARD.face, 1);
    g.lineStyle(done ? 4 : 3, done ? CARD.doneLine : RARITY_COLORS[d.rarity ?? 'N'], 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 12);
    g.strokeRoundedRect(-w / 2, -h / 2, w, h, 12);
    drawDogHead(g, 0, -8, Math.min(w * 0.3, h * 0.26), d.color, d.accent, {
      breed: d.breed,
      photo: d.id,
    });
    if (done) {
      // 右上角一個勾
      const bx = w / 2 - 15;
      const by = -h / 2 + 15;
      g.fillStyle(CARD.doneLine, 1);
      g.fillCircle(bx, by, 10);
      g.lineStyle(3, 0xffffff, 1);
      g.beginPath();
      g.moveTo(bx - 5, by);
      g.lineTo(bx - 1, by + 4);
      g.lineTo(bx + 5, by - 4);
      g.strokePath();
    }
    // 結束後亮出來的（沒配成的）淡一點
    if (side === 'peek') g.setAlpha(0.72);
    name
      .setText(d.name)
      .setAlpha(side === 'peek' ? 0.72 : 1)
      .setVisible(true);
  }

  /** 上方：配成幾對、還能翻幾次 */
  private drawHud(): void {
    this.scoreText.setText(
      `配成 ${matchFound(this.run)}／${MATCH_PAIRS} 對\u3000還能翻 ${matchTriesLeft(this.run)} 次`,
    );
    this.tip.setText(
      this.run.tries === 0 && this.run.first === null ? '一次翻兩張，記住牠們在哪裡' : '',
    );
  }

  // ---- 結算 ----

  private finish(): void {
    if (this.result) return;
    const now = Date.now();
    const r = finishMatch(
      tick(),
      this.dogId,
      this.run,
      now,
      createRng(mixSeed(now, 0x3a7c)),
      timeOptions(),
    );
    setState(r.state);
    this.result = r.result;
    playSfx(r.result.gain && r.result.gain.toLevel > r.result.gain.fromLevel ? 'levelup' : 'win');
    this.openResult(r.result);
  }

  private openResult(res: MatchResult): void {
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
          text: `全部配成！再送 ${snackLabel(res.snack.id, res.snack.amount)}`,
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
        `配成 ${res.found}／${res.total} 對`,
        24,
        COLORS.ink,
        true,
      ).setOrigin(0.5, 0),
      addText(
        this,
        cx,
        box.y + 54,
        matchComment(res.found, res.total),
        14,
        COLORS.inkSoft,
      ).setOrigin(0.5, 0),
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
      match: {
        // 最後一次翻完到結算跳出來之間還算進行中，測試等 result 有值再點
        phase: this.phase === 'result' && !res ? 'play' : this.phase,
        ready: matchReady(st, Date.now(), timeOptions()),
        dogId: this.dogId,
        best: st.match.best,
        total: MATCH_PAIRS,
        reward: { min: matchReward(st, 0).exp, max: matchReward(st, MATCH_PAIRS).exp },
        pick: this.ownedIds.map((id, i) => ({
          ...this.pick.cells[i],
          id,
          selected: id === this.dogId,
        })),
        start: this.pick.start,
        cells: this.layout.cells,
        faces: [...this.run.faces],
        faceIds: [...this.faceIds],
        up: matchUp(this.run),
        first: this.run.first,
        found: matchFound(this.run),
        left: matchTriesLeft(this.run),
        result:
          res && this.resultRects
            ? {
                found: res.found,
                tries: res.tries,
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
