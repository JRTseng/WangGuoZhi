import Phaser from 'phaser';
import { COLORS } from '../config';
import { DOGS, FACTION_NAMES, findDog } from '../data/dogs';
import { playerFaction } from '../logic/faction';
import type { Rect } from '../logic/layout';
import { lordExpNeeded, lordTitle } from '../logic/lord';
import {
  DEFAULT_PROFILE_NAME,
  PROFILE_NAME_MAX,
  profileName,
  profileStats,
  setProfileName,
} from '../logic/profile';
import { getState, setState } from '../state/store';
import { Button } from './components/Button';
import { closeTextPrompt, isTextPromptOpen, openTextPrompt } from './components/TextPrompt';
import { playSfx } from './components/audio';
import { drawDogHead } from './components/dogArt';
import { headLook } from './components/headLook';
import { addText, drawHeader, patchDebug, resetDebug, viewOf } from './ui';

const BAR = 56;
const GOLD = 0xd99a1c;
/** 一列幾格戰績 */
const COLS = 4;

/**
 * 城主名片（T058）：設定面板右上角「城主名片」進來。
 * 左邊是名片（主頁角色的頭像、城主名字、等級稱號、陣營），右邊十二格戰績。
 * 戰績都從現有存檔算（src/logic/profile.ts），這裡只有名字可以改。
 */
export class ProfileScene extends Phaser.Scene {
  private body!: Phaser.GameObjects.Container;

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
    this.body = this.add.container(0, 0);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => closeTextPrompt());
    this.render();
    patchDebug({ backButton: back });
  }

  private render(): void {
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
    const R = 46;
    const cy = card.y + 16 + R;
    g.fillStyle(0xfff1c9, 1);
    g.fillCircle(cx, cy, R);
    const dog = findDog(st.lobbyDogId) ?? DOGS[0];
    drawDogHead(g, cx, cy + 5, R * 0.62, dog.color, dog.accent, {
      ...headLook(st, dog.id),
      breed: dog.breed,
      photo: dog.id,
    });
    g.lineStyle(4, GOLD, 1);
    g.strokeCircle(cx, cy, R);
    g.lineStyle(1.5, 0x8a5a1a, 1);
    g.strokeCircle(cx, cy, R + 2);

    let y = cy + R + 10;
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
        `Lv.${lord.level}「${lordTitle(lord.level)}」・${FACTION_NAMES[playerFaction(st)]}`,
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

    const renameBtn: Rect = {
      x: card.x + 28,
      y: card.y + card.height - 44 - 26,
      width: card.width - 56,
      height: 44,
    };
    put(new Button(this, renameBtn, '改名字', () => this.rename(), 18));
    put(
      addText(
        this,
        cx,
        card.y + card.height - 8,
        `主頁夥伴：${dog.name}`,
        12,
        COLORS.inkSoft,
      ).setOrigin(0.5, 1),
    );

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
        card,
        stats: stats.map((s, i) => ({ ...s, rect: tiles[i] })),
      },
    });
  }

  /** 開打字視窗取名字；清空或按「恢復預設」回到預設名字 */
  private rename(): void {
    if (isTextPromptOpen()) return;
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
