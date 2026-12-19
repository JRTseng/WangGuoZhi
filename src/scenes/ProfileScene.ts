import Phaser from 'phaser';
import { COLORS } from '../config';
import { FACTION_NAMES } from '../data/dogs';
import {
  AVATAR_COLS,
  type AvatarFilter,
  avatarChosenPage,
  avatarDog,
  avatarFilterOf,
  avatarFilterTabs,
  avatarPage,
  avatarPageCount,
  avatarViews,
  chosenAvatarId,
  setProfileAvatar,
} from '../logic/avatar';
import { playerFaction } from '../logic/faction';
import type { Rect } from '../logic/layout';
import {
  type FrameView,
  frameCount,
  frameViews,
  freshFrameIds,
  markFramesSeen,
  setProfileFrame,
  shownFrame,
} from '../logic/frames';
import { lordExpNeeded } from '../logic/lord';
import {
  DEFAULT_PROFILE_NAME,
  PROFILE_NAME_MAX,
  profileName,
  profileStats,
  setProfileName,
} from '../logic/profile';
import {
  pngBytesFromDataUrl,
  profileShotArea,
  profileShotFileName,
  profileShotFooter,
  shotDelivery,
} from '../logic/profileShot';
import { renderScale } from '../logic/resolution';
import { formatVersion } from '../logic/version';
import {
  freshTitleIds,
  markTitlesSeen,
  setProfileTitle,
  shownTitle,
  titleCount,
  titleViews,
} from '../logic/titles';
import { getState, setState } from '../state/store';
import { Button } from './components/Button';
import { closeTextPrompt, isTextPromptOpen, openTextPrompt } from './components/TextPrompt';
import { playSfx } from './components/audio';
import { drawAvatarFrame } from './components/avatarFrame';
import { drawDogHead } from './components/dogArt';
import { headLook } from './components/headLook';
import { addText, drawHeader, openModal, patchDebug, resetDebug, viewOf } from './ui';
import { makeTapArea } from './components/hitArea';

const BAR = 56;
const GOLD = 0xd99a1c;
const RED = 0xe0452c;
/** 篩選按鈕沒選到的顏色 */
const TAB_IDLE = 0x9c8468;
/** 一列幾格戰績 */
const COLS = 4;

/**
 * 城主名片（T058）：設定面板右上角「城主名片」進來。
 * 左邊是名片（頭像：主頁角色或自己挑的夥伴 T064、城主名字、等級稱號、陣營），右邊十二格戰績。
 * 戰績都從現有存檔算（src/logic/profile.ts），這裡只有名字可以改。
 */
export class ProfileScene extends Phaser.Scene {
  private body!: Phaser.GameObjects.Container;
  /** 選稱號（T059）、選頭像框（T062）或選頭像（T064）的視窗；沒開是 null */
  private picker: Phaser.GameObjects.Container | null = null;
  /** 正在截圖（T066）：這一格畫的是沒有按鈕的名片，截完才畫回來 */
  private shooting = false;
  /** 標題列右邊「存成圖片」的可點範圍 */
  private shotBtn: Rect = { x: 0, y: 0, width: 0, height: 0 };
  /** 存過幾次、最後一次的檔名與怎麼交出去的（測試看） */
  private shot: { count: number; file: string; mode: string; bytes: number } = {
    count: 0,
    file: '',
    mode: '',
    bytes: 0,
  };
  private toast: Phaser.GameObjects.Container | null = null;

  constructor() {
    super('ProfileScene');
  }

  create(): void {
    resetDebug(this);
    const { w, h } = viewOf(this);
    this.add.rectangle(0, 0, w, h, COLORS.background).setOrigin(0, 0);
    const back = drawHeader(
      this,
      '城主名片',
      () => {
        if (isTextPromptOpen()) return;
        this.scene.start('LobbyScene');
      },
      BAR,
    );
    // 存成圖片（T066）：標題列右邊，把名片與戰績截成一張圖
    this.shotBtn = { x: w - 4 - 112, y: 4, width: 112, height: BAR - 8 };
    addText(this, this.shotBtn.x + this.shotBtn.width - 14, BAR / 2, '存成圖片', 19, COLORS.barText)
      .setOrigin(1, 0.5)
      .setDepth(50);
    this.add
      .zone(this.shotBtn.x, this.shotBtn.y, this.shotBtn.width, this.shotBtn.height)
      .setOrigin(0, 0)
      .setDepth(50)
      .setInteractive({ cursor: 'pointer' })
      .on('pointerup', () => this.saveShot());
    this.body = this.add.container(0, 0);
    this.picker = null;
    this.shooting = false;
    this.toast = null;
    this.shot = { count: 0, file: '', mode: '', bytes: 0 };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => closeTextPrompt());
    this.render();
    patchDebug({ backButton: back });
  }

  /** shot：畫給截圖用的名片（T066），不畫按鈕、紅點與「換框」小牌子，最下面改寫遊戲名字與日期 */
  private render(shot = false): void {
    const { w, h } = viewOf(this);
    const st = getState();
    this.body.removeAll(true);
    const g = this.add.graphics();
    this.body.add(g);
    const put = <T extends Phaser.GameObjects.GameObject>(obj: T): T => {
      this.body.add(obj);
      return obj;
    };
    const m = 20;
    const top = BAR + 12;
    const bottom = h - 14;

    // ---- 左邊：名片 ----
    const card: Rect = { x: m, y: top, width: 236, height: bottom - top };
    g.fillStyle(0x000000, 0.12);
    g.fillRoundedRect(card.x + 1, card.y + 4, card.width, card.height, 16);
    g.fillStyle(COLORS.card, 1);
    g.lineStyle(3, GOLD, 1);
    g.fillRoundedRect(card.x, card.y, card.width, card.height, 16);
    g.strokeRoundedRect(card.x, card.y, card.width, card.height, 16);
    const cx = card.x + card.width / 2;
    // 頭像往下讓一點，頭像框頭頂的裝飾（王冠、旗子）才不會頂出名片
    const R = 42;
    const cy = card.y + 30 + R;
    g.fillStyle(0xfff1c9, 1);
    g.fillCircle(cx, cy, R);
    const dog = avatarDog(st);
    drawDogHead(g, cx, cy + 5, R * 0.62, dog.color, dog.accent, {
      ...headLook(st, dog.id),
      breed: dog.breed,
      photo: dog.id,
    });
    const frame = shownFrame(st);
    drawAvatarFrame(g, cx, cy, R, frame);
    // 點頭像換頭像框（T062）；右下角一顆小牌子提醒可以點
    const frameBtn: Rect = { x: cx - R, y: cy - R, width: R * 2, height: R * 2 };
    const frameDot = freshFrameIds(st).length > 0;
    if (!shot) {
      const tagW = 40;
      g.fillStyle(0x8a5a1a, 1);
      g.fillRoundedRect(cx + R - tagW + 12, cy + R - 14, tagW, 18, 9);
      g.lineStyle(1.5, GOLD, 1);
      g.strokeRoundedRect(cx + R - tagW + 12, cy + R - 14, tagW, 18, 9);
      put(
        addText(this, cx + R - tagW / 2 + 12, cy + R - 5, '換框', 12, '#fff6e8', true).setOrigin(
          0.5,
        ),
      );
      const avatar = put(this.add.container(frameBtn.x, frameBtn.y));
      makeTapArea(avatar, frameBtn.width, frameBtn.height);
      avatar.on('pointerup', () => this.openFramePicker());
      // 有還沒看過的新頭像框（T063）：頭像右上角亮紅點，打開清單看過就收掉
      if (frameDot) {
        put(this.add.circle(cx + R * 0.74, cy - R * 0.74, 7, RED).setStrokeStyle(2, 0xffffff));
      }
    }

    let y = cy + R + 12;
    const name = profileName(st);
    const nameText = put(addText(this, cx, y, name, 22, COLORS.ink, true).setOrigin(0.5, 0));
    // 八個全形字加表情符號可能比名片寬：縮到放得下
    const maxW = card.width - 24;
    if (nameText.width > maxW) nameText.setScale(maxW / nameText.width);
    y += 30;
    const lord = st.lord;
    put(
      addText(
        this,
        cx,
        y,
        `Lv.${lord.level}「${shownTitle(st)}」・${FACTION_NAMES[playerFaction(st)]}`,
        15,
        '#8a4a12',
        true,
      ).setOrigin(0.5, 0),
    );
    y += 24;
    const need = lordExpNeeded(lord.level);
    const barW = card.width - 56;
    const barX = cx - barW / 2;
    g.fillStyle(0xe9dcc8, 1);
    g.fillRoundedRect(barX, y, barW, 8, 4);
    const fill = need === 0 ? barW : Math.max(0, Math.min(1, lord.exp / need)) * barW;
    g.fillStyle(GOLD, 1);
    if (fill >= 4) g.fillRoundedRect(barX, y, fill, 8, 4);
    y += 12;
    put(
      addText(
        this,
        cx,
        y,
        need ? `城主經驗 ${lord.exp}／${need}` : '城主等級已滿',
        12,
        COLORS.inkSoft,
      ).setOrigin(0.5, 0),
    );

    // 名片下面兩顆並排：改名字、換稱號（T059）
    const btnGap = 6;
    const btnW = (card.width - 20 - btnGap * 2) / 3;
    const btnY = card.y + card.height - 44 - 26;
    const btnAt = (i: number): Rect => ({
      x: card.x + 10 + i * (btnW + btnGap),
      y: btnY,
      width: btnW,
      height: 44,
    });
    const renameBtn = btnAt(0);
    const titleBtn = btnAt(1);
    const avatarBtn = btnAt(2);
    const titleDot = freshTitleIds(st).length > 0;
    if (shot) {
      const now = Date.now();
      const tz = new Date().getTimezoneOffset();
      put(addText(this, cx, btnY + 6, '汪國志', 20, '#8a4a12', true).setOrigin(0.5, 0));
      put(
        addText(
          this,
          cx,
          btnY + 34,
          profileShotFooter(now, tz, formatVersion(__APP_VERSION__, __GIT_HASH__)).replace(
            /^汪國志・/,
            '',
          ),
          12,
          COLORS.inkSoft,
        ).setOrigin(0.5, 0),
      );
    } else {
      put(new Button(this, renameBtn, '改名字', () => this.rename(), 16));
      put(new Button(this, titleBtn, '換稱號', () => this.openPicker(), 16));
      // 換頭像（T064）：從自己有的夥伴裡挑一隻當頭像
      put(new Button(this, avatarBtn, '換頭像', () => this.openAvatarPicker(), 16));
      // 有還沒看過的新稱號：按鈕右上角亮紅點（T060），打開清單看過就收掉
      if (titleDot) {
        put(
          this.add
            .circle(titleBtn.x + titleBtn.width - 3, titleBtn.y + 3, 7, RED)
            .setStrokeStyle(2, 0xffffff),
        );
      }
      put(
        addText(
          this,
          cx,
          card.y + card.height - 8,
          chosenAvatarId(st) ? `頭像：${dog.name}` : `主頁夥伴：${dog.name}`,
          12,
          COLORS.inkSoft,
        ).setOrigin(0.5, 1),
      );
    }

    // ---- 右邊：十二格戰績 ----
    const stats = profileStats(st);
    const gx = card.x + card.width + 12;
    const gw = w - m - gx;
    const gap = 8;
    const rows = Math.ceil(stats.length / COLS);
    const tw = (gw - gap * (COLS - 1)) / COLS;
    const th = (bottom - top - gap * (rows - 1)) / rows;
    const tiles: Rect[] = [];
    stats.forEach((s, i) => {
      const x = gx + (i % COLS) * (tw + gap);
      const ty = top + Math.floor(i / COLS) * (th + gap);
      tiles.push({ x, y: ty, width: tw, height: th });
      g.fillStyle(COLORS.card, 1);
      g.lineStyle(2, COLORS.cardBorder, 1);
      g.fillRoundedRect(x, ty, tw, th, 12);
      g.strokeRoundedRect(x, ty, tw, th, 12);
      put(addText(this, x + tw / 2, ty + 10, s.label, 13, COLORS.inkSoft, true).setOrigin(0.5, 0));
      const value = put(
        addText(this, x + tw / 2, ty + th / 2 + 1, s.value, 21, COLORS.ink, true).setOrigin(0.5),
      );
      if (value.width > tw - 12) value.setScale((tw - 12) / value.width);
      const note = put(
        addText(this, x + tw / 2, ty + th - 9, s.note, 12, COLORS.inkSoft).setOrigin(0.5, 1),
      );
      if (note.width > tw - 10) note.setScale((tw - 10) / note.width);
    });

    patchDebug({
      profile: {
        name,
        named: st.profile.name !== '',
        rename: renameBtn,
        title: shownTitle(st),
        titleButton: titleBtn,
        titleDot,
        titles: null,
        frame: frame.id,
        frameName: frame.name,
        frameButton: frameBtn,
        frameDot,
        frames: null,
        avatar: dog.id,
        avatarChosen: chosenAvatarId(st),
        avatarButton: avatarBtn,
        avatars: null,
        shot: { button: this.shotBtn, ...this.shot },
        card,
        stats: stats.map((s, i) => ({ ...s, rect: tiles[i] })),
      },
    });
  }

  /**
   * 選頭像的視窗（T064）：第一格「跟著主頁」，後面是自己有的夥伴；一頁 24 格，多的翻頁。
   * 沒給頁數就先翻到現在用的那一頁。
   */
  private openAvatarPicker(page?: number, filter?: AvatarFilter): void {
    if (isTextPromptOpen()) return;
    if (page === undefined && filter === undefined) {
      if (this.picker) return;
      playSfx('tap');
    }
    this.closePicker(false);
    const st = getState();
    // 篩選只在這次打開有用：每次從名片打開都先看全部（T065）
    const tabs = avatarFilterTabs(st);
    const active = avatarFilterOf(st, filter);
    const views = avatarViews(st, active);
    const pages = avatarPageCount(views.length);
    const shown = avatarPage(views, page ?? avatarChosenPage(views));
    const frame = shownFrame(st);
    const { layer, box } = openModal(this, { width: 812, height: 366 }, () => this.closePicker());
    this.picker = layer;
    const g = this.add.graphics();
    layer.add(g);
    layer.add(addText(this, box.x + 18, box.y + 12, '換頭像', 22, COLORS.ink, true));
    layer.add(
      addText(
        this,
        box.x + 100,
        box.y + 18,
        tabs.length > 0
          ? `夥伴 ${views.length - 1} 隻・頭像只是好看，不影響攻防`
          : `夥伴 ${views.length - 1} 隻・頭像只是好看，主頁站著的夥伴不會跟著換`,
        13,
        COLORS.inkSoft,
      ),
    );
    const close: Rect = { x: box.x + box.width - 44 - 8, y: box.y + 4, width: 44, height: 44 };
    const closeBtn = this.add.container(close.x, close.y);
    closeBtn.add(addText(this, 22, 22, '✕', 22, COLORS.inkSoft, true).setOrigin(0.5));
    makeTapArea(closeBtn, 44, 44);
    closeBtn.on('pointerup', () => this.closePicker());
    layer.add(closeBtn);

    // 兩個陣營的夥伴都有才有篩選：關閉鈕左邊一排「全部／汪國／喵國」，換了回到第一頁
    const tabW = 88;
    const tabRects: Rect[] = tabs.map((_, i) => ({
      x: close.x - 6 - (tabs.length - i) * (tabW + 6) + 6,
      y: box.y + 4,
      width: tabW,
      height: 44,
    }));
    tabs.forEach((t, i) => {
      const btn = new Button(
        this,
        tabRects[i],
        t.label,
        () => {
          if (t.id === active) return;
          playSfx('tap');
          this.openAvatarPicker(0, t.id);
        },
        15,
      );
      if (t.id !== active) btn.setColor(TAB_IDLE);
      layer.add(btn);
    });

    const pad = 14;
    const gap = 6;
    const rows = 3;
    const top = box.y + 52;
    // 超過一頁才在下面留翻頁那一列
    const pagerH = pages > 1 ? 44 + gap : 0;
    const tw = (box.width - pad * 2 - gap * (AVATAR_COLS - 1)) / AVATAR_COLS;
    const th = (box.y + box.height - pad - pagerH - top - gap * (rows - 1)) / rows;
    const cells: Rect[] = [];
    const art = this.add.graphics();
    layer.add(art);
    shown.items.forEach((v, i) => {
      const x = box.x + pad + (i % AVATAR_COLS) * (tw + gap);
      const y = top + Math.floor(i / AVATAR_COLS) * (th + gap);
      cells.push({ x, y, width: tw, height: th });
      g.fillStyle(v.chosen ? 0xfff1c9 : COLORS.card, 1);
      g.lineStyle(v.chosen ? 3 : 2, v.chosen ? GOLD : COLORS.cardBorder, 1);
      g.fillRoundedRect(x, y, tw, th, 10);
      g.strokeRoundedRect(x, y, tw, th, 10);
      // 上面畫戴著現在頭像框的頭像，下面一行名字
      const r = Math.min(26, (th - 26) / 2.5);
      const ax = x + tw / 2;
      const ay = y + 8 + r * 1.2;
      art.fillStyle(0xfff1c9, 1);
      art.fillCircle(ax, ay, r);
      drawDogHead(art, ax, ay + r * 0.1, r * 0.62, v.dog.color, v.dog.accent, {
        ...headLook(st, v.dog.id),
        breed: v.dog.breed,
        photo: v.dog.id,
      });
      drawAvatarFrame(art, ax, ay, r, frame);
      const cell = this.add.container(x, y);
      const label = addText(
        this,
        tw / 2,
        th - 5,
        v.chosen && v.id !== '' ? `${v.name}・用著` : v.name,
        12,
        v.chosen ? '#8a4a12' : COLORS.ink,
        v.chosen || v.id === '',
      ).setOrigin(0.5, 1);
      if (label.width > tw - 6) label.setScale((tw - 6) / label.width);
      cell.add(label);
      makeTapArea(cell, tw, th, 0);
      cell.on('pointerup', () => {
        const next = setProfileAvatar(getState(), v.id);
        if (next !== getState()) setState(next);
        this.closePicker();
      });
      layer.add(cell);
    });

    let prev: Rect | null = null;
    let next: Rect | null = null;
    if (pages > 1) {
      const by = box.y + box.height - pad - 44;
      const mid = box.x + box.width / 2;
      prev = { x: mid - 60 - 108, y: by, width: 108, height: 44 };
      next = { x: mid + 60, y: by, width: 108, height: 44 };
      const prevBtn = new Button(
        this,
        prev,
        '上一頁',
        () => this.openAvatarPicker(shown.page - 1, active),
        17,
      ).setEnabled(shown.page > 0);
      const nextBtn = new Button(
        this,
        next,
        '下一頁',
        () => this.openAvatarPicker(shown.page + 1, active),
        17,
      ).setEnabled(shown.page < pages - 1);
      layer.add([prevBtn, nextBtn]);
      layer.add(
        addText(this, mid, by + 22, `${shown.page + 1}／${pages}`, 17, COLORS.ink, true).setOrigin(
          0.5,
        ),
      );
    }
    patchDebug({
      profile: {
        ...window.__WGZ__!.profile!,
        avatars: {
          close,
          total: views.length,
          filter: active,
          tabs: tabs.map((t, i) => ({ ...t, active: t.id === active, rect: tabRects[i] })),
          page: shown.page,
          pages,
          prev,
          next,
          cells: shown.items.map((v, i) => ({
            id: v.id,
            name: v.name,
            dogId: v.dog.id,
            chosen: v.chosen,
            rect: cells[i],
          })),
        },
      },
    });
  }

  /** 選稱號的視窗：第一格照城主等級，後面十五個稱號；拿到的點一下就掛上，沒拿到的寫條件與進度 */
  private openPicker(): void {
    if (isTextPromptOpen()) return;
    this.closePicker(false);
    const st = getState();
    // 先照「還沒看過」的樣子畫（剛拿到的標「新」），再記成看過了
    const views = titleViews(st);
    const count = titleCount(st);
    const seen = markTitlesSeen(st);
    if (seen !== st) setState(seen);
    const { layer, box } = openModal(this, { width: 812, height: 366 }, () => this.closePicker());
    this.picker = layer;
    const g = this.add.graphics();
    layer.add(g);
    layer.add(addText(this, box.x + 18, box.y + 12, '換稱號', 22, COLORS.ink, true));
    layer.add(
      addText(
        this,
        box.x + 100,
        box.y + 18,
        `已拿到 ${count.owned}／${count.total} 個・稱號只是掛著好看，不影響攻防`,
        13,
        COLORS.inkSoft,
      ),
    );
    const close: Rect = { x: box.x + box.width - 44 - 8, y: box.y + 4, width: 44, height: 44 };
    const closeBtn = this.add.container(close.x, close.y);
    closeBtn.add(addText(this, 22, 22, '✕', 22, COLORS.inkSoft, true).setOrigin(0.5));
    makeTapArea(closeBtn, 44, 44);
    closeBtn.on('pointerup', () => this.closePicker());
    layer.add(closeBtn);

    const pad = 14;
    const gap = 6;
    const top = box.y + 52;
    const tw = (box.width - pad * 2 - gap * (COLS - 1)) / COLS;
    const rows = Math.ceil(views.length / COLS);
    const th = (box.y + box.height - pad - top - gap * (rows - 1)) / rows;
    const cells: Rect[] = [];
    views.forEach((v, i) => {
      const x = box.x + pad + (i % COLS) * (tw + gap);
      const y = top + Math.floor(i / COLS) * (th + gap);
      cells.push({ x, y, width: tw, height: th });
      g.fillStyle(v.chosen ? 0xfff1c9 : v.unlocked ? COLORS.card : 0xe9e2d6, 1);
      g.lineStyle(v.chosen ? 3 : 2, v.chosen ? GOLD : COLORS.cardBorder, 1);
      g.fillRoundedRect(x, y, tw, th, 10);
      g.strokeRoundedRect(x, y, tw, th, 10);
      const cell = this.add.container(x, y);
      cell.add(
        addText(
          this,
          tw / 2,
          8,
          v.unlocked ? v.name : `🔒 ${v.name}`,
          17,
          v.unlocked ? COLORS.ink : COLORS.inkSoft,
          true,
        ).setOrigin(0.5, 0),
      );
      if (v.fresh) {
        // 剛拿到的：右上角一顆紅色的「新」
        const tag = this.add.graphics();
        tag.fillStyle(RED, 1);
        tag.fillRoundedRect(tw - 30, 4, 26, 18, 9);
        cell.add(tag);
        cell.add(addText(this, tw - 17, 13, '新', 12, '#ffffff', true).setOrigin(0.5));
      }
      const hint = addText(this, tw / 2, 32, v.hint, 12, COLORS.inkSoft).setOrigin(0.5, 0);
      if (hint.width > tw - 10) hint.setScale((tw - 10) / hint.width);
      cell.add(hint);
      // 還沒拿到的：進度後面寫拿到時送多少骨頭幣（T061 稱號賀禮）
      const foot = addText(
        this,
        tw / 2,
        th - 6,
        v.chosen
          ? '掛著中'
          : v.unlocked
            ? '點一下掛上'
            : `${v.progress}／${v.goal}${v.bones > 0 ? `・骨頭幣 ${v.bones}` : ''}`,
        12,
        v.chosen ? '#8a4a12' : COLORS.inkSoft,
        v.chosen,
      ).setOrigin(0.5, 1);
      if (foot.width > tw - 8) foot.setScale((tw - 8) / foot.width);
      cell.add(foot);
      // 一格緊貼一格，可點範圍不往外補
      makeTapArea(cell, tw, th, 0);
      cell.on('pointerup', () => {
        if (!v.unlocked) return;
        const next = setProfileTitle(getState(), v.id);
        if (next !== getState()) setState(next);
        this.closePicker();
      });
      layer.add(cell);
    });
    patchDebug({
      profile: {
        ...window.__WGZ__!.profile!,
        titles: {
          close,
          owned: count.owned,
          total: count.total,
          cells: views.map((v, i) => ({
            id: v.id,
            name: v.name,
            unlocked: v.unlocked,
            chosen: v.chosen,
            progress: v.progress,
            goal: v.goal,
            fresh: v.fresh,
            bones: v.bones,
            rect: cells[i],
          })),
        },
      },
    });
  }

  /** 選頭像框的視窗（T062）：第一格預設金邊，後面七個；每格畫出框的樣子，拿到的點一下就換上 */
  private openFramePicker(): void {
    if (isTextPromptOpen() || this.picker) return;
    playSfx('tap');
    const st = getState();
    // 先照「還沒看過」的樣子畫（剛拿到的標「新」），再記成看過了
    const views = frameViews(st);
    const count = frameCount(st);
    const seen = markFramesSeen(st);
    if (seen !== st) setState(seen);
    const { layer, box } = openModal(this, { width: 812, height: 366 }, () => this.closePicker());
    this.picker = layer;
    const g = this.add.graphics();
    layer.add(g);
    layer.add(addText(this, box.x + 18, box.y + 12, '換頭像框', 22, COLORS.ink, true));
    layer.add(
      addText(
        this,
        box.x + 122,
        box.y + 18,
        `已拿到 ${count.owned}／${count.total} 個・頭像框只是好看，不影響攻防`,
        13,
        COLORS.inkSoft,
      ),
    );
    const close: Rect = { x: box.x + box.width - 44 - 8, y: box.y + 4, width: 44, height: 44 };
    const closeBtn = this.add.container(close.x, close.y);
    closeBtn.add(addText(this, 22, 22, '✕', 22, COLORS.inkSoft, true).setOrigin(0.5));
    makeTapArea(closeBtn, 44, 44);
    closeBtn.on('pointerup', () => this.closePicker());
    layer.add(closeBtn);

    const dog = avatarDog(st);
    const look = { ...headLook(st, dog.id), breed: dog.breed, photo: dog.id };
    const pad = 14;
    const gap = 6;
    const top = box.y + 52;
    const tw = (box.width - pad * 2 - gap * (COLS - 1)) / COLS;
    const rows = Math.ceil(views.length / COLS);
    const th = (box.y + box.height - pad - top - gap * (rows - 1)) / rows;
    const cells: Rect[] = [];
    views.forEach((v: FrameView, i) => {
      const x = box.x + pad + (i % COLS) * (tw + gap);
      const y = top + Math.floor(i / COLS) * (th + gap);
      cells.push({ x, y, width: tw, height: th });
      g.fillStyle(v.chosen ? 0xfff1c9 : v.unlocked ? COLORS.card : 0xe9e2d6, 1);
      g.lineStyle(v.chosen ? 3 : 2, v.chosen ? GOLD : COLORS.cardBorder, 1);
      g.fillRoundedRect(x, y, tw, th, 10);
      g.strokeRoundedRect(x, y, tw, th, 10);
      // 左邊畫出戴上這個框的頭像，右邊三行字
      const r = Math.min(34, th * 0.27);
      const ax = x + 16 + r * 1.3;
      const ay = y + th / 2 + r * 0.12;
      const art = this.add.graphics();
      art.fillStyle(0xfff1c9, 1);
      art.fillCircle(ax, ay, r);
      drawDogHead(art, ax, ay + r * 0.1, r * 0.62, dog.color, dog.accent, look);
      drawAvatarFrame(art, ax, ay, r, v.frame);
      if (!v.unlocked) art.setAlpha(0.45);
      layer.add(art);
      const cell = this.add.container(x, y);
      const tx = 16 + r * 2.6 + 12;
      const textW = tw - tx - 6;
      const fit = (t: Phaser.GameObjects.Text): Phaser.GameObjects.Text => {
        if (t.width > textW) t.setScale(textW / t.width);
        return t;
      };
      cell.add(
        fit(
          addText(
            this,
            tx,
            th / 2 - 24,
            v.unlocked ? v.name : `🔒 ${v.name}`,
            17,
            v.unlocked ? COLORS.ink : COLORS.inkSoft,
            true,
          ).setOrigin(0, 0.5),
        ),
      );
      cell.add(fit(addText(this, tx, th / 2, v.hint, 12, COLORS.inkSoft).setOrigin(0, 0.5)));
      cell.add(
        fit(
          addText(
            this,
            tx,
            th / 2 + 22,
            v.chosen
              ? '使用中'
              : v.unlocked
                ? '點一下換上'
                : `${v.progress}／${v.goal}${v.bones > 0 ? `・骨頭幣 ${v.bones}` : ''}`,
            12,
            v.chosen ? '#8a4a12' : COLORS.inkSoft,
            v.chosen,
          ).setOrigin(0, 0.5),
        ),
      );
      if (v.fresh) {
        // 剛拿到的：右上角一顆紅色的「新」
        const tag = this.add.graphics();
        tag.fillStyle(RED, 1);
        tag.fillRoundedRect(tw - 30, 4, 26, 18, 9);
        cell.add(tag);
        cell.add(addText(this, tw - 17, 13, '新', 12, '#ffffff', true).setOrigin(0.5));
      }
      makeTapArea(cell, tw, th, 0);
      cell.on('pointerup', () => {
        if (!v.unlocked) return;
        const next = setProfileFrame(getState(), v.id);
        if (next !== getState()) setState(next);
        this.closePicker();
      });
      layer.add(cell);
    });
    patchDebug({
      profile: {
        ...window.__WGZ__!.profile!,
        frames: {
          close,
          owned: count.owned,
          total: count.total,
          cells: views.map((v, i) => ({
            id: v.id,
            name: v.name,
            unlocked: v.unlocked,
            chosen: v.chosen,
            progress: v.progress,
            goal: v.goal,
            fresh: v.fresh,
            bones: v.bones,
            rect: cells[i],
          })),
        },
      },
    });
  }

  /**
   * 存成圖片（T066）：先把名片畫成沒有按鈕的樣子，等這一格畫完截下標題列以下的畫面，
   * 再畫回原本的樣子，把圖交給玩家（手機開分享選單、其他直接下載）。
   */
  private saveShot(): void {
    if (isTextPromptOpen() || this.picker || this.shooting) return;
    playSfx('tap');
    this.shooting = true;
    this.toast?.destroy(true);
    this.toast = null;
    this.render(true);
    const area = profileShotArea(viewOf(this), BAR, renderScale.value);
    this.game.renderer.snapshotArea(
      area.x,
      area.y,
      area.width,
      area.height,
      (snap) => {
        if (!this.shooting || !this.scene.isActive()) return;
        this.shooting = false;
        this.render();
        const bytes = pngBytesFromDataUrl(snap instanceof HTMLImageElement ? snap.src : null);
        if (!bytes) {
          this.say('這次沒有截成功，再按一次試試。');
          return;
        }
        this.deliver(bytes);
      },
      'image/png',
    );
  }

  /** 把截好的圖交給玩家 */
  private deliver(bytes: Uint8Array): void {
    const name = profileShotFileName(Date.now(), new Date().getTimezoneOffset());
    const blob = new Blob([bytes as BlobPart], { type: 'image/png' });
    const done = (mode: string, msg: string): void => {
      this.shot = { count: this.shot.count + 1, file: name, mode, bytes: bytes.length };
      if (!this.scene.isActive()) return;
      const cur = window.__WGZ__?.profile;
      if (cur) patchDebug({ profile: { ...cur, shot: { button: this.shotBtn, ...this.shot } } });
      this.say(msg);
    };
    const download = (): void => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = url;
      a.download = name;
      document.body.append(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      done('download', `名片已存成圖片「${name}」`);
    };
    let file: File | null;
    try {
      file = new File([blob], name, { type: 'image/png' });
    } catch {
      file = null;
    }
    const mode = shotDelivery({
      canShareFiles: !!file && !!navigator.canShare?.({ files: [file] }),
      coarsePointer: window.matchMedia?.('(pointer: coarse)').matches === true,
    });
    if (mode !== 'share' || !file) {
      download();
      return;
    }
    navigator
      .share({ files: [file], title: '汪國志 城主名片' })
      .then(() => done('share', '名片圖片已送出'))
      .catch((err: unknown) => {
        // 玩家自己關掉分享選單：什麼都不做；其他失敗改成直接下載
        if (err instanceof DOMException && err.name === 'AbortError') return;
        download();
      });
  }

  /** 畫面下面跳一句話，過一下自己消失 */
  private say(msg: string): void {
    this.toast?.destroy(true);
    const { w, h } = viewOf(this);
    const text = addText(this, 0, 0, msg, 15, '#ffffff', true).setOrigin(0.5);
    const bw = text.width + 32;
    const bg = this.add.graphics();
    bg.fillStyle(0x3a2a1a, 0.92);
    bg.fillRoundedRect(-bw / 2, -18, bw, 36, 18);
    const box = this.add.container(w / 2, h - 40, [bg, text]).setDepth(90);
    this.toast = box;
    this.time.delayedCall(2600, () => {
      if (this.toast !== box) return;
      box.destroy(true);
      this.toast = null;
    });
  }

  /** 關掉選稱號的視窗；redraw 時把名片重畫一次（稱號可能換了） */
  private closePicker(redraw = true): void {
    this.picker?.destroy(true);
    this.picker = null;
    if (redraw) this.render();
  }

  /** 開打字視窗取名字；清空或按「恢復預設」回到預設名字 */
  private rename(): void {
    if (isTextPromptOpen() || this.picker) return;
    playSfx('tap');
    openTextPrompt({
      title: '城主的名字',
      note: `最多 ${PROFILE_NAME_MAX} 個字，只有自己看得到。\n留空就叫「${DEFAULT_PROFILE_NAME}」。`,
      value: getState().profile.name,
      placeholder: DEFAULT_PROFILE_NAME,
      maxLength: PROFILE_NAME_MAX,
      onSubmit: (value) => {
        const next = setProfileName(getState(), value);
        if (next === getState()) return;
        setState(next);
        this.render();
      },
    });
  }
}
