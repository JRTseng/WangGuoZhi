import type { Rect } from './layout';

/** 左側功能選單 */
export const MENU_KEYS = ['team', 'quest', 'bag', 'background'] as const;
export type MenuKey = (typeof MENU_KEYS)[number];

/** 右上一排圓形小圖示 */
/** home 是「我的家」（T033）：腳印按鈕 */
/** rats 是活動事件「刺青老鼠幫」（T034）：只有在活動時段才畫出來 */
/** codex 是圖鑑（T038） */
export const SHORTCUT_KEYS = ['rats', 'home', 'codex', 'recruit', 'shop', 'reward'] as const;
export type ShortcutKey = (typeof SHORTCUT_KEYS)[number];

/** 右側小卡片 */
export const MINI_CARD_KEYS = ['event', 'train'] as const;
export type MiniCardKey = (typeof MINI_CARD_KEYS)[number];

export interface LobbyLayout {
  /** 左上頭像／等級／總戰力 */
  account: Rect;
  /** 陣營徽章（T029）：帳號卡旁邊的小牌子，點了去選陣營畫面 */
  faction: Rect;
  /** 右上資源（糧草、骨頭幣） */
  resources: Rect[];
  mail: Rect;
  shortcuts: Record<ShortcutKey, Rect>;
  menu: Record<MenuKey, Rect>;
  /** 左選單是否只顯示圖示（直式） */
  menuCompact: boolean;
  /** 出征大卡整張的外框 */
  expeditionCard: Rect;
  /** 出征大卡上半部（點了進地圖） */
  expedition: Rect;
  /** 出征卡底部左邊的體力條（點了補體力） */
  status: Rect;
  /** 出征卡底部右邊的「自動出征」勾選框 */
  auto: Rect;
  /** 自動出征有結果時，狗狗頭上的「看結果」提示 */
  autoBanner: Rect;
  /** 新手指引的橫幅（T052）：全部領完就不畫 */
  guide: Rect;
  story: Rect;
  miniCards: Record<MiniCardKey, Rect>;
  dog: { x: number; y: number; scale: number };
}

/**
 * 主頁版面（參考常見放置手遊大廳）：
 * 左上帳號、左側功能選單、右上資源與小圖示、右側（直式為下方）大卡片，中間是狗狗。
 */
export function lobbyLayout(w: number, h: number, landscape: boolean): LobbyLayout {
  return landscape ? landscapeLayout(w, h) : portraitLayout(w, h);
}

/** 右對齊排一列：最右邊是 items[last] */
function rowFromRight(right: number, y: number, size: number, h: number, gap: number, n: number) {
  return Array.from({ length: n }, (_, i) => ({
    x: right - (n - i) * size - (n - 1 - i) * gap,
    y,
    width: size,
    height: h,
  }));
}

function landscapeLayout(w: number, h: number): LobbyLayout {
  const m = 12;
  // 左選單
  const menuTop = 92;
  const menuW = 128;
  const gap = 8;
  const mh = Math.floor((h - menuTop - m - gap * 3) / 4);
  const menu = Object.fromEntries(
    MENU_KEYS.map((k, i) => [k, { x: m, y: menuTop + i * (mh + gap), width: menuW, height: mh }]),
  ) as Record<MenuKey, Rect>;

  // 右上：資源 + 信箱
  const mail: Rect = { x: w - m - 44, y: 10, width: 44, height: 34 };
  const resW = 140;
  const resources = [
    { x: mail.x - 8 - resW * 2 - 8, y: 10, width: resW, height: 34 },
    { x: mail.x - 8 - resW, y: 10, width: resW, height: 34 },
  ];
  // 六顆排一列：最左邊那顆不能蓋到狗狗頭上的「看結果」提示
  const sc = rowFromRight(w - m, 50, 54, 62, 6, SHORTCUT_KEYS.length);
  const shortcuts = Object.fromEntries(SHORTCUT_KEYS.map((k, i) => [k, sc[i]])) as Record<
    ShortcutKey,
    Rect
  >;

  // 右側大卡
  const cw = 270;
  const cx = w - m - cw;
  const top = 120;
  const avail = h - m - top;
  const expH = Math.round(avail * 0.44);
  const storyH = Math.round(avail * 0.26);
  const miniH = avail - expH - storyH - gap * 2;
  const statusH = 30;
  const expCard: Rect = { x: cx, y: top, width: cw, height: expH };
  const autoW = 98;
  const dog = { x: (m + menuW + cx) / 2, y: h - 52, scale: 1.15 };
  const story: Rect = { x: cx, y: top + expH + gap, width: cw, height: storyH };
  const my = story.y + storyH + gap;
  const mw = (cw - gap) / 2;
  return {
    account: { x: m, y: 8, width: 240, height: 74 },
    faction: { x: m + 240 + 8, y: 8 + 22, width: 84, height: 30 },
    resources,
    mail,
    shortcuts,
    menu,
    menuCompact: false,
    expeditionCard: expCard,
    expedition: { ...expCard, height: expH - statusH - 6 },
    status: {
      x: cx + 8,
      y: top + expH - statusH - 6,
      width: cw - 16 - autoW - 6,
      height: statusH,
    },
    auto: { x: cx + cw - 8 - autoW, y: top + expH - statusH - 6, width: autoW, height: statusH },
    autoBanner: bannerAbove(dog),
    // 帳號卡下面、左選單與右上小圖示之間的那一條
    guide: { x: m + menuW + 12, y: 86, width: sc[0].x - 8 - (m + menuW + 12), height: 30 },
    story,
    miniCards: {
      event: { x: cx, y: my, width: mw, height: miniH },
      train: { x: cx + mw + gap, y: my, width: mw, height: miniH },
    },
    dog,
  };
}

function portraitLayout(w: number, h: number): LobbyLayout {
  const m = 12;
  const gap = 8;
  // 右上：兩個資源上下排
  const resW = 140;
  const resources = [
    { x: w - m - resW, y: 12, width: resW, height: 32 },
    { x: w - m - resW, y: 50, width: resW, height: 32 },
  ];
  // 第二列：召募／商城／獎勵／信箱 靠右
  const row = rowFromRight(w - m, 94, 48, 60, 5, SHORTCUT_KEYS.length + 1);
  const shortcuts = Object.fromEntries(SHORTCUT_KEYS.map((k, i) => [k, row[i]])) as Record<
    ShortcutKey,
    Rect
  >;
  const mail = row[row.length - 1];

  // 左選單：只放圖示
  const ms = 64;
  const menuTop = 172;
  const menu = Object.fromEntries(
    MENU_KEYS.map((k, i) => [k, { x: m, y: menuTop + i * (ms + 10), width: ms, height: ms }]),
  ) as Record<MenuKey, Rect>;

  // 下方大卡：出征在最底（拇指好按），上面是劇情 + 兩張小卡
  const cw = w - m * 2;
  const expH = 128;
  const statusH = 34;
  const expY = h - m - expH;
  const rowH = 88;
  const rowY = expY - gap - rowH;
  const storyW = Math.round((cw - gap) * 0.5);
  const miniW = (cw - storyW - gap * 2) / 2;
  const autoW = 112;
  const dog = { x: w * 0.56, y: rowY - 40, scale: 1.35 };
  return {
    account: { x: m, y: 12, width: 216, height: 70 },
    faction: { x: m + 216 + 8, y: 12 + 20, width: 84, height: 30 },
    resources,
    mail,
    shortcuts,
    menu,
    menuCompact: true,
    expeditionCard: { x: m, y: expY, width: cw, height: expH },
    expedition: { x: m, y: expY, width: cw, height: expH - statusH - 8 },
    status: {
      x: m + 8,
      y: expY + expH - statusH - 8,
      width: cw - 16 - autoW - 8,
      height: statusH,
    },
    auto: { x: m + cw - 8 - autoW, y: expY + expH - statusH - 8, width: autoW, height: statusH },
    autoBanner: bannerAbove(dog),
    guide: { x: m + ms + 12, y: 162, width: w - m * 2 - ms - 12, height: 34 },
    story: { x: m, y: rowY, width: storyW, height: rowH },
    miniCards: {
      event: { x: m + storyW + gap, y: rowY, width: miniW, height: rowH },
      train: { x: m + storyW + gap * 2 + miniW, y: rowY, width: miniW, height: rowH },
    },
    dog,
  };
}

/** 狗狗頭上的提示條位置（貼著頭頂，上面那一條留給新手指引） */
function bannerAbove(dog: { x: number; y: number; scale: number }): Rect {
  const width = 220;
  return { x: dog.x - width / 2, y: dog.y - 150 * dog.scale - 44, width, height: 36 };
}

/** 版面上所有可點的區塊（給測試檢查重疊與出界） */
export function tappableRects(L: LobbyLayout): Record<string, Rect> {
  return {
    account: L.account,
    faction: L.faction,
    mail: L.mail,
    ...L.shortcuts,
    ...L.menu,
    expedition: L.expedition,
    status: L.status,
    auto: L.auto,
    autoBanner: L.autoBanner,
    guide: L.guide,
    story: L.story,
    ...L.miniCards,
  };
}
