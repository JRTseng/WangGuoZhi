import Phaser from 'phaser';
import { COLORS } from '../config';
import { REGIONS, chapterName, type StageData, type ThemeId } from '../data/regions';
import { RESOURCE_LABELS, type Resources } from '../data/resources';
import { ROW_NAMES } from '../logic/battle';
import { formatAmount } from '../logic/format';
import { layoutPath, type Rect } from '../logic/layout';
import {
  currentChapterIndex,
  isChapterUnlocked,
  stageNodeState,
  type NodeState,
} from '../logic/progress';
import { STAMINA_COST, costText, limits, runsLeft, runsText, staminaText } from '../logic/stamina';
import { getState, setState, tick, timeOptions } from '../state/store';
import { drawDogHead } from './components/dogArt';
import { makeTapArea } from './components/hitArea';
import { Scenery } from './components/Scenery';
import { buildMapBackdrop, mapBackdropWanted, readyMapBackdrop } from './components/mapBackdrop';
import { mapLook, mapVeil } from '../logic/mapLook';
import {
  addText,
  drawHeader,
  openModal,
  patchDebug,
  resetDebug,
  startFieldWeather,
  viewOf,
} from './ui';
import { fieldWeatherSuffix, type Weather } from '../logic/weather';
import { chapterStars, starHint, starText, stageStars } from '../logic/stageStars';
import {
  chestRewardText,
  claimStarChests,
  starChestClaimable,
  starChestHint,
  starChestLabel,
  starChests,
} from '../logic/starChest';
import {
  canSweep,
  sweepErrorText,
  sweepLabel,
  sweepLines,
  sweepStage,
  type SweepSummary,
} from '../logic/sweep';
import { playSfx } from './components/audio';

const BAR = 56;
const NODE_R = 28;
const BOSS_R = 58;

interface CampaignData {
  chapter?: number;
}

/**
 * 出征地圖：10 個章節分頁，每章 5 個小節用點和線連起來，最後一關是大隻的 Boss。
 * 打過的關卡打勾，可以挑戰的會閃，還沒開的上鎖。點關卡看詳情（體力、今日次數）→ 選隊伍開戰。
 */
export class CampaignScene extends Phaser.Scene {
  private chapter = 0;
  private modal: Phaser.GameObjects.Container | null = null;
  private toast: Phaser.GameObjects.Text | null = null;
  /** 3D 背景（T082）：沒開、載入中、好了、這台裝置開不了 */
  private backdrop3d: 'off' | 'loading' | 'ready' | 'failed' = 'off';

  constructor() {
    super('CampaignScene');
  }

  init(data: CampaignData): void {
    const st = tick();
    const want = data?.chapter ?? currentChapterIndex(st);
    this.chapter = isChapterUnlocked(st, want) ? want : currentChapterIndex(st);
  }

  create(): void {
    this.modal = null;
    this.toast = null;
    resetDebug(this);
    const { w, h, landscape } = viewOf(this);
    const region = REGIONS[this.chapter];
    const st = tick();

    // 天氣（T057）：和主頁同一次抽的結果；地圖是不會動的圖，雨絲雪花也是靜止的
    const weather = startFieldWeather(region.theme);
    const horizon = landscape ? 0.45 : 0.3;
    const sky: Rect = { x: 0, y: 0, width: w, height: h };
    const flat = new Scenery(this, sky, region.theme, 'low', horizon, 'day', weather).setDepth(-10);
    const veil = this.add.rectangle(0, 0, w, h, 0xf4e9d8, 0.35).setOrigin(0, 0).setDepth(-9);
    this.backdrop3d = 'off';

    const back = drawHeader(
      this,
      `出征・${chapterName(region.chapter)} ${region.name}${fieldWeatherSuffix(weather)}`,
      () => this.scene.start('LobbyScene'),
    );

    // ---- 章節分頁 ----
    const tabY = BAR + 8;
    const tabH = 40;
    // 十個章節：分頁只放數字，章名看標題列
    const tabsW = landscape ? Math.min(640, w - 32) : w - 32;
    const tabGap = 6;
    const tabW = (tabsW - tabGap * (REGIONS.length - 1)) / REGIONS.length;
    const tabX0 = (w - tabsW) / 2;
    const chapters = REGIONS.map((r, i) => {
      const rect = { x: tabX0 + i * (tabW + tabGap), y: tabY, width: tabW, height: tabH };
      const unlocked = isChapterUnlocked(st, i);
      const active = i === this.chapter;
      const c = this.add.container(rect.x, rect.y);
      const g = this.add.graphics();
      g.fillStyle(active ? COLORS.button : unlocked ? 0xfffaf2 : 0xb9a48c, 1);
      g.lineStyle(2, active ? 0x8a4a12 : COLORS.cardBorder, 1);
      g.fillRoundedRect(0, 0, tabW, tabH, 12);
      g.strokeRoundedRect(0, 0, tabW, tabH, 12);
      const label = unlocked ? `${r.chapter}` : '🔒';
      c.add([
        g,
        addText(
          this,
          tabW / 2,
          tabH / 2,
          label,
          15,
          active ? '#ffffff' : COLORS.ink,
          true,
        ).setOrigin(0.5),
      ]);
      // 這一章有星星寶箱可以開（T071）：分頁右上角亮紅點
      if (unlocked && !active && starChestClaimable(st, r) > 0) {
        c.add(this.add.circle(tabW - 5, 5, 5, 0xe0452b).setStrokeStyle(1.5, 0xffffff));
      }
      makeTapArea(c, tabW, tabH);
      c.on('pointerup', () => {
        if (this.modal) return;
        if (!unlocked) this.showToast('打倒上一章的 Boss 才能前往');
        else if (i !== this.chapter) this.scene.restart({ chapter: i });
      });
      return { id: r.id, unlocked, ...rect };
    });

    // ---- 章節介紹（直式才放） ----
    if (!landscape) {
      addText(this, w / 2, tabY + tabH + 14, region.description, 14, COLORS.ink)
        .setOrigin(0.5, 0)
        .setAlign('center');
    }

    // ---- 路線與節點 ----
    const area: Rect = landscape
      ? { x: 70, y: tabY + tabH + 70, width: w - 140, height: h - (tabY + tabH + 70) - 70 }
      : { x: 50, y: tabY + tabH + 160, width: w - 100, height: h - (tabY + tabH + 160) - 70 };
    const pts = layoutPath(region.stages.length, area, landscape);
    this.layBackdrop(region.theme, pts, weather, flat, veil);
    const states = region.stages.map((s) => stageNodeState(st, s.id));

    const path = this.add.graphics();
    for (let i = 1; i < pts.length; i++) {
      const done = states[i - 1] === 'cleared';
      this.drawSegment(path, pts[i - 1], pts[i], done);
    }

    const nodes = region.stages.map((s, i) =>
      this.drawNode(s, pts[i], states[i], landscape, stageStars(st, s.id)),
    );

    // ---- 這一章的星星（T070）與星星寶箱（T071）：一顆按鈕，點了把能開的寶箱一次開完 ----
    const chestBtn = addText(this, w - 16, tabY + tabH + 12, '', 15, '#8a5a12', true)
      .setOrigin(1, 0)
      .setPadding(8, 3, 8, 3);
    const chestDebug = () => {
      const now = tick();
      const ready = starChestClaimable(now, region);
      const sum = chapterStars(now, region);
      chestBtn
        .setText(`本章 ★ ${sum.got}／${sum.total}・${starChestLabel(now, region)}`)
        .setColor(ready > 0 ? '#ffffff' : '#8a5a12')
        .setBackgroundColor(ready > 0 ? '#d9622b' : '#fffaf2cc');
      const b = chestBtn.getBounds();
      return {
        label: chestBtn.text,
        claimable: ready,
        claimed: starChests(now, region).filter((c) => c.claimed).length,
        x: b.x,
        y: b.y,
        width: b.width,
        height: b.height,
      };
    };
    const chest0 = chestDebug();
    const chestZone = this.add
      .zone(w - 16, tabY + tabH + 2, Math.max(chest0.width, 200), 44)
      .setOrigin(1, 0)
      .setInteractive({ useHandCursor: true });
    chestZone.on('pointerup', () => {
      if (this.modal) return;
      const r = claimStarChests(getState(), region);
      let toast: string;
      if (r.count > 0) {
        setState(r.state);
        toast = `打開星星寶箱 ×${r.count}：${chestRewardText(r.reward)}`;
      } else {
        toast = starChestHint(getState(), region);
      }
      this.showToast(toast);
      patchDebug({
        resources: { ...getState().resources },
        map: { ...window.__WGZ__!.map!, chest: { ...chestDebug(), toast } },
      });
    });
    if (chest0.claimable > 0) {
      this.tweens.add({ targets: chestBtn, alpha: 0.6, duration: 600, yoyo: true, repeat: -1 });
      chestZone.once('pointerup', () => {
        this.tweens.killTweensOf(chestBtn);
        chestBtn.setAlpha(1);
      });
    }

    patchDebug({
      backButton: back,
      resources: { ...st.resources },
      map: {
        chapter: this.chapter,
        chapters,
        nodes,
        stagePanel: null,
        weather,
        backdrop3d: this.backdrop3d,
        chest: { ...chest0, toast: '' },
      },
    });
  }

  /**
   * 3D 背景（T082）：行軍路線蓋在每一關的圓點底下。畫好的圖留著就直接用；
   * 還沒畫好先用原本畫的背景，好了淡入換上去；這台裝置開不了 3D 就一直用原本的。
   */
  private layBackdrop(
    theme: ThemeId,
    pts: { x: number; y: number }[],
    weather: Weather,
    flat: Scenery,
    veil: Phaser.GameObjects.Rectangle,
  ): void {
    if (!mapBackdropWanted()) return;
    const { w, h } = viewOf(this);
    const mark = (state: 'loading' | 'ready' | 'failed'): void => {
      this.backdrop3d = state;
      const map = window.__WGZ__?.map;
      if (map) patchDebug({ map: { ...map, backdrop3d: state } });
    };
    const lay = (key: string): void => {
      this.add.image(0, 0, key).setOrigin(0, 0).setDisplaySize(w, h).setDepth(-11);
      // 原本那一層只留天氣與色調，蓋在 3D 圖上面；米白色那層蓋薄一點
      const look = mapLook(theme);
      new Scenery(this, { x: 0, y: 0, width: w, height: h }, theme, 'low', 0.45, 'day', weather, {
        shadeTime: 'day',
      }).setDepth(-10);
      flat.destroy();
      veil.setFillStyle(0xf4e9d8, mapVeil(look.night));
      mark('ready');
    };
    const ready = readyMapBackdrop(this, theme, w, h, pts);
    if (ready) {
      lay(ready);
      return;
    }
    this.backdrop3d = 'loading';
    buildMapBackdrop(this, theme, w, h, pts)
      .then((key) => {
        if (!this.sys.isActive() || !flat.active) return;
        if (navigator.webdriver === true) {
          lay(key);
          return;
        }
        const fade = this.add
          .image(0, 0, key)
          .setOrigin(0, 0)
          .setDisplaySize(w, h)
          .setDepth(-8.5)
          .setAlpha(0);
        this.tweens.add({
          targets: fade,
          alpha: 1,
          duration: 450,
          onComplete: () => {
            if (!flat.active) return;
            fade.destroy();
            lay(key);
          },
        });
      })
      .catch((err: unknown) => {
        console.warn('[map3d]', err);
        if (this.sys.isActive()) mark('failed');
      });
  }

  private drawSegment(
    g: Phaser.GameObjects.Graphics,
    a: { x: number; y: number },
    b: { x: number; y: number },
    done: boolean,
  ) {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const dash = 14;
    const n = Math.floor(len / dash);
    g.lineStyle(done ? 8 : 6, done ? 0x8a5a2b : 0x9c8b78, done ? 1 : 0.85);
    for (let k = 0; k < n; k++) {
      if (!done && k % 2 === 1) continue;
      const t0 = k / n;
      const t1 = (k + 1) / n;
      g.beginPath();
      g.moveTo(a.x + (b.x - a.x) * t0, a.y + (b.y - a.y) * t0);
      g.lineTo(a.x + (b.x - a.x) * t1, a.y + (b.y - a.y) * t1);
      g.strokePath();
    }
  }

  private drawNode(
    s: StageData,
    p: { x: number; y: number },
    state: NodeState,
    landscape: boolean,
    stars: number,
  ): { id: string; state: NodeState; boss: boolean; stars: number } & Rect {
    const boss = !!s.boss;
    const r = boss ? (landscape ? BOSS_R * 0.75 : BOSS_R) : NODE_R;
    const c = this.add.container(p.x, p.y);
    const g = this.add.graphics();
    const fill = state === 'cleared' ? 0x4f8a3c : state === 'open' ? COLORS.button : 0x9c8b78;

    if (state === 'open') {
      const glow = this.add.circle(0, 0, r + 10, 0xffd56b, 0.6);
      c.add(glow);
      this.tweens.add({
        targets: glow,
        scale: 1.25,
        alpha: 0.1,
        duration: 900,
        yoyo: true,
        repeat: -1,
      });
    }
    g.fillStyle(0x000000, 0.2);
    g.fillCircle(3, 5, r);
    g.fillStyle(boss ? (state === 'locked' ? 0x6d5f52 : 0x7a1f1f) : fill, 1);
    g.lineStyle(4, 0xfff6e8, 1);
    g.fillCircle(0, 0, r);
    g.strokeCircle(0, 0, r);
    c.add(g);

    if (boss) {
      const hg = this.add.graphics();
      // Boss 沒解鎖也照樣畫出來，讓玩家看到目標
      drawDogHead(hg, 0, 6, r * 0.62, s.boss!.color, s.boss!.accent, {
        fierce: true,
        breed: s.boss!.breed,
      });
      c.add(hg);
      c.add(
        addText(this, 0, -r - 4, 'BOSS', 15, '#ffffff', true)
          .setOrigin(0.5, 1)
          .setBackgroundColor('#c0392b')
          .setPadding(8, 2, 8, 2),
      );
      if (state === 'cleared')
        c.add(addText(this, r * 0.7, r * 0.5, '✓', 26, '#7CFC7C', true).setOrigin(0.5));
    } else {
      const num = s.id.split('-').pop() ?? '';
      const mark = state === 'cleared' ? '✓' : state === 'locked' ? '🔒' : num;
      c.add(
        addText(this, 0, 0, mark, state === 'locked' ? 18 : 24, '#ffffff', true).setOrigin(0.5),
      );
    }

    const label = boss ? `${s.boss!.breed}・${s.boss!.name}` : s.name;
    const ly = r + 6;
    c.add(
      addText(this, 0, ly, label, boss ? 16 : 14, state === 'locked' ? '#6d5f52' : COLORS.ink, true)
        .setOrigin(0.5, 0)
        .setBackgroundColor('#fffaf2cc')
        .setPadding(6, 2, 6, 2),
    );
    // 關卡星星（T070）：通關的關卡在名字下面掛三顆星
    if (state === 'cleared') {
      c.add(
        addText(this, 0, ly + (boss ? 26 : 23), starText(stars), 15, '#d98a00', true)
          .setOrigin(0.5, 0)
          .setStroke('#fffaf2', 3),
      );
    }
    const rect = { x: p.x - r, y: p.y - r, width: r * 2, height: r * 2 };
    const hit = this.add.zone(rect.x, rect.y, rect.width, rect.height).setOrigin(0, 0);
    hit.setInteractive({ cursor: 'pointer' }).on('pointerup', () => {
      if (this.modal) return;
      if (state === 'locked') this.showToast('先通過前一關才能挑戰');
      else this.openStage(s);
    });
    return { id: s.id, state, boss, stars, ...rect };
  }

  private openStage(s: StageData): void {
    const { landscape } = viewOf(this);
    const close = () => {
      this.modal?.destroy();
      this.modal = null;
      patchDebug({ map: { ...window.__WGZ__!.map!, stagePanel: null } });
    };
    const { layer, box } = openModal(
      this,
      landscape
        ? { width: 560, height: s.boss ? 372 : 340 }
        : { width: 340, height: s.boss ? 500 : 410 },
      close,
      s.boss ? 0xc0392b : COLORS.cardBorder,
    );
    this.modal = layer;
    const left = box.x + 22;
    let y = box.y + 20;
    if (s.boss) {
      const hg = this.add.graphics();
      drawDogHead(hg, box.x + box.width - 64, box.y + 70, 42, s.boss.color, s.boss.accent, {
        fierce: true,
        breed: s.boss.breed,
      });
      layer.add([hg, addText(this, left, y, 'BOSS 關', 15, '#c0392b', true)]);
      y += 24;
    }
    const stars = s.difficulty <= 7 ? '★'.repeat(s.difficulty) : `★×${s.difficulty}`;
    const title = addText(this, left, y, s.name, 24, COLORS.ink, true);
    layer.add(title);
    // 關卡星星（T070）：名字右邊是拿過最好的評價，最下面一行寫怎麼拿三星
    const best = stageStars(tick(), s.id);
    layer.add(addText(this, left + title.width + 12, y + 4, starText(best), 20, '#d98a00', true));
    y += 38;
    layer.add(addText(this, left, y, `難度 ${stars}`, 16, '#b5651d', true));
    y += 30;
    if (s.boss) {
      layer.add(addText(this, left, y, `守關：${s.boss.breed}「${s.boss.name}」`, 16, COLORS.ink));
      y += 28;
    }
    layer.add(
      addText(this, left, y, `${costText()}・建議戰力 ${s.recommendedPower}`, 16, COLORS.inkSoft),
    );
    y += 28;
    // 這一關的敵人與上陣數量（T018）
    layer.add(
      addText(
        this,
        left,
        y,
        `可上陣 ${s.teamMax} 隻・敵人 ${s.enemies.length} 隻`,
        16,
        COLORS.ink,
        true,
      ),
    );
    y += 24;
    layer.add(
      addText(this, left, y, lineupText(s), 13, COLORS.inkSoft).setWordWrapWidth(
        box.width - 44 - (s.boss && landscape ? 96 : 0),
        true,
      ),
    );
    y += landscape ? 30 : 58;
    const st = tick();
    const now = Date.now();
    const o = timeOptions();
    const runs = runsLeft(st, s.id, now, o);
    layer.add(
      addText(
        this,
        left,
        y,
        `目前${staminaText(st.stamina.value)}・${runsText(st, s.id, now, o)}`,
        16,
        runs > 0 && (!limits.stamina || st.stamina.value >= STAMINA_COST)
          ? COLORS.inkSoft
          : '#b0413e',
      ),
    );
    y += 28;
    layer.add(addText(this, left, y, `獎勵 ${rewardText(s.reward)}`, 16, COLORS.ink));
    y += 26;
    layer.add(addText(this, left, y, starHint(best), 13, best >= 3 ? '#d98a00' : COLORS.inkSoft));

    // 三星掃蕩（T074）：拿過三星的關卡，開戰按鈕右邊多一顆「掃蕩」
    const sweepable = canSweep(st, s.id);
    const full = box.width - 44;
    const sweepW = sweepable ? Math.round(full * 0.34) : 0;
    const go: Rect = {
      x: box.x + 22,
      y: box.y + box.height - 70,
      width: sweepable ? full - sweepW - 10 : full,
      height: 52,
    };
    const c = this.add.container(go.x, go.y);
    const g = this.add.graphics();
    g.fillStyle(s.boss ? 0xc0392b : COLORS.button, 1);
    g.fillRoundedRect(0, 0, go.width, go.height, 16);
    c.add([
      g,
      addText(this, go.width / 2, go.height / 2, '選隊伍開戰', 21, '#ffffff', true).setOrigin(0.5),
    ]);
    makeTapArea(c, go.width, go.height);
    c.on('pointerup', () =>
      this.scene.start('ExpeditionScene', { stageId: s.id, chapter: this.chapter }),
    );
    let sweep: Rect | null = null;
    if (sweepable) {
      sweep = { x: go.x + go.width + 10, y: go.y, width: sweepW, height: go.height };
      const sc = this.add.container(sweep.x, sweep.y);
      const sg = this.add.graphics();
      sg.fillStyle(0xd98a00, 1);
      sg.fillRoundedRect(0, 0, sweep.width, sweep.height, 16);
      sc.add([
        sg,
        addText(
          this,
          sweep.width / 2,
          sweep.height / 2,
          sweepLabel(),
          20,
          '#ffffff',
          true,
        ).setOrigin(0.5),
      ]);
      makeTapArea(sc, sweep.width, sweep.height);
      sc.on('pointerup', () => this.runSweep(s, close));
      layer.add(sc);
    }
    layer.add(c);
    patchDebug({
      map: {
        ...window.__WGZ__!.map!,
        stagePanel: {
          stageId: s.id,
          go,
          teamMax: s.teamMax,
          enemies: s.enemies.length,
          stars: best,
          sweep,
        },
      },
    });
  }

  /** 三星掃蕩（T074）：連打幾場不進戰鬥畫面，打完跳合計；打不了就跳一句原因 */
  private runSweep(s: StageData, closePanel: () => void): void {
    const r = sweepStage(tick(), s.id, Date.now(), timeOptions());
    if (!r.ok) {
      this.showToast(sweepErrorText(r.error));
      patchDebug({ map: { ...window.__WGZ__!.map!, sweepError: r.error } });
      return;
    }
    setState(r.state);
    closePanel();
    playSfx('levelup');
    this.openSweepSummary(s, r.summary);
  }

  private openSweepSummary(s: StageData, sum: SweepSummary): void {
    const lines = sweepLines(sum);
    const close = () => {
      // 體力、資源、今日次數都變了：整張地圖重畫
      this.scene.restart({ chapter: this.chapter });
    };
    const { layer, box } = openModal(
      this,
      { width: 460, height: 118 + lines.length * 27 },
      close,
      0xd98a00,
    );
    this.modal = layer;
    const cx = box.x + box.width / 2;
    let y = box.y + 30;
    layer.add(addText(this, cx, y, `掃蕩「${s.name}」`, 22, COLORS.ink, true).setOrigin(0.5));
    y += 36;
    for (const l of lines) {
      layer.add(
        addText(this, cx, y, l.text, 16, l.strong ? COLORS.ink : COLORS.inkSoft, l.strong)
          .setOrigin(0.5)
          .setWordWrapWidth(box.width - 36, true),
      );
      y += 27;
    }
    layer.add(
      addText(this, cx, box.y + box.height - 20, '點一下關閉', 14, COLORS.inkSoft).setOrigin(0.5),
    );
    const hit = this.add.zone(box.x, box.y, box.width, box.height).setOrigin(0, 0).setInteractive();
    hit.on('pointerup', close);
    layer.add(hit);
    const st = getState();
    patchDebug({
      resources: { ...st.resources },
      map: {
        ...window.__WGZ__!.map!,
        stagePanel: null,
        sweepSummary: {
          stageId: sum.stageId,
          runs: sum.runs,
          wins: sum.wins,
          food: sum.reward.food,
          bones: sum.reward.bones,
          lines: lines.map((l) => l.text),
          ...box,
        },
      },
    });
  }

  private showToast(text: string): void {
    this.toast?.destroy();
    const { w, h } = viewOf(this);
    this.toast = addText(this, w / 2, h - 40, text, 16, '#ffffff', true)
      .setOrigin(0.5)
      .setBackgroundColor('#3b2a1acc')
      .setPadding(12, 6, 12, 6)
      .setDepth(90);
    const t = this.toast;
    this.tweens.add({
      targets: t,
      alpha: 0,
      delay: 1600,
      duration: 400,
      onComplete: () => t.destroy(),
    });
  }
}

/** 敵人陣容的文字：前排／中排／後排各有誰（同一種合併成「×N」） */
export function lineupText(s: StageData): string {
  const parts: string[] = [];
  ROW_NAMES.forEach((rowName, row) => {
    const count = new Map<string, number>();
    for (const e of s.enemies) {
      if (e.row !== row) continue;
      const name = e.name.replace(/[甲乙丙丁戊己庚辛壬]$/, '');
      count.set(name, (count.get(name) ?? 0) + 1);
    }
    if (count.size === 0) return;
    const list = [...count].map(([name, n]) => (n > 1 ? `${name}×${n}` : name)).join('、');
    parts.push(`${rowName}：${list}`);
  });
  return parts.join('\u3000');
}

function rewardText(r: Resources): string {
  return (Object.keys(RESOURCE_LABELS) as (keyof Resources)[])
    .map((k) => `${RESOURCE_LABELS[k]} ${formatAmount(r[k])}`)
    .join('、');
}
