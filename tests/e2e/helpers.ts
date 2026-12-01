import type { Page } from '@playwright/test';

export interface R {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const wgz = (page: Page) => page.evaluate(() => window.__WGZ__!);

/** 點遊戲座標中某個矩形的中心（FIT 縮放後換算成頁面座標，直式、橫式都適用） */
export async function tap(page: Page, r: R, fx = 0.5, fy = 0.5) {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('找不到 canvas');
  const gw = await page.evaluate(() => window.__WGZ__?.size?.width ?? 390);
  const s = box.width / gw;
  await page.mouse.click(box.x + (r.x + r.width * fx) * s, box.y + (r.y + r.height * fy) * s);
}

/**
 * 從一個矩形的中心按住，拖到另一個矩形的中心放開。
 * hold > 0 是長按拿起：狗一被拿起來就拖，最多等 hold 毫秒（按太久不動會變成看資料）
 */
export async function drag(page: Page, from: R, to: R, hold = 0) {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('找不到 canvas');
  const gw = await page.evaluate(() => window.__WGZ__?.size?.width ?? 390);
  const s = box.width / gw;
  const at = (r: R) => [box.x + (r.x + r.width / 2) * s, box.y + (r.y + r.height / 2) * s] as const;
  const [x1, y1] = at(from);
  const [x2, y2] = at(to);
  await page.mouse.move(x1, y1);
  await page.mouse.down();
  if (hold > 0) {
    await page
      .waitForFunction(() => !!window.__WGZ__?.picker?.lifting, null, { timeout: hold })
      .catch(() => undefined);
  }
  await page.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps: 6 });
  await page.mouse.move(x2, y2, { steps: 6 });
  await page.mouse.up();
}

/** 按住遊戲座標中某個矩形的中心不動，等到 until 成立才放開（長按；機器再慢也等得到） */
export async function holdUntil(page: Page, r: R, until: () => boolean) {
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('找不到 canvas');
  const gw = await page.evaluate(() => window.__WGZ__?.size?.width ?? 390);
  const s = box.width / gw;
  await page.mouse.move(box.x + (r.x + r.width / 2) * s, box.y + (r.y + r.height / 2) * s);
  await page.mouse.down();
  await page.waitForFunction(until);
  // 長按開出來的視窗要等下一格畫面才點得到（Phaser 下一格才把新的可點區域排進去）。
  // 機器很慢時長按是在畫面更新途中觸發的，馬上放開再點會點不到遮罩、視窗關不掉（2026-11-18 CI 因此卡住）
  await page.evaluate(
    () =>
      new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))),
  );
  await page.mouse.up();
}

export async function waitScene(page: Page, scene: string) {
  await page.waitForFunction((s) => window.__WGZ__?.scene === s, scene);
}

/**
 * 開遊戲並等到主頁。
 * 體力與每日次數目前預設先放開（src/logic/stamina.ts 的 LIMITS_DEFAULT）；T019 的規則都還在，
 * 所以畫面測試預設加 limits=1 把限制打開照舊驗證。要測「不限體力」的畫面就自己在網址寫 limits=0。
 * 自動跳出簽到也預設關掉（signin=0）。
 */
export async function openLobby(page: Page, query = '') {
  if (!query.includes('limits=')) query += `${query ? '&' : '?'}limits=1`;
  // 每天第一次進主頁會自動跳出簽到（T026）；測試預設關掉，要測它就自己在網址寫 signin=1
  if (!query.includes('signin=')) query += '&signin=0';
  // 還沒選陣營會先被帶去選陣營畫面（T029）；測試預設關掉，要測它就自己在網址寫 faction=1
  if (!query.includes('faction=')) query += '&faction=0';
  await page.goto(`/${query}`);
  await waitScene(page, 'LobbyScene');
}

/**
 * 在出征地圖點第 1 章某一關 → 選隊伍 → 按開戰（T019：沒有等待，直接進戰鬥或結算）。
 * team 沒給就用預設隊伍；有給就把選取調整成剛好這幾隻。
 */
export async function battleFromMap(page: Page, nodeIndex = 0, team?: string[]) {
  await waitScene(page, 'CampaignScene');
  await tap(page, (await wgz(page)).map!.nodes[nodeIndex]);
  await page.waitForFunction(() => !!window.__WGZ__?.map?.stagePanel);
  await tap(page, (await wgz(page)).map!.stagePanel!.go);
  await waitScene(page, 'ExpeditionScene');
  if (team) {
    // 先把不要的拿下來，再把要的放上去：關卡有上陣上限（T018），滿了就加不進去
    for (const wanted of [false, true]) {
      for (const card of (await wgz(page)).expeditionPanel!.teamCards) {
        if (card.selected !== team.includes(card.id) && team.includes(card.id) === wanted) {
          await tap(page, card);
        }
      }
    }
    const picked = (await wgz(page)).expeditionPanel!.teamCards.filter((c) => c.selected);
    if (
      picked
        .map((c) => c.id)
        .sort()
        .join() !== [...team].sort().join()
    ) {
      throw new Error(`隊伍沒選對：${picked.map((c) => c.id).join()}`);
    }
  }
  await tap(page, (await wgz(page)).expeditionPanel!.confirmButton!);
}

/** 從主頁進出征地圖，打第 1 章某一關 */
export async function startBattle(page: Page, nodeIndex = 0, team?: string[]) {
  await tap(page, (await wgz(page)).lobby!.buttons.expedition);
  await battleFromMap(page, nodeIndex, team);
}

/** 在主頁打開設定的「略過戰鬥畫面」 */
export async function enableSkipBattle(page: Page) {
  await tap(page, (await wgz(page)).lobby!.buttons.account);
  await page.waitForFunction(() => !!window.__WGZ__?.settings);
  await tap(page, (await wgz(page)).settings!.rects.skipBattle);
  await page.waitForFunction(() => window.__WGZ__?.settings?.values.skipBattle === true);
  await tap(page, (await wgz(page)).settings!.rects.close);
  await page.waitForFunction(() => !window.__WGZ__?.settings);
}

/**
 * 把存檔改掉再重開遊戲（測試要直接跳到某個進度時用）。會先進一次組隊畫面再回來，確定存檔已經寫出來。
 * 只在這一頁第一次重開時改一次，之後的重新整理不會再改。
 */
export async function patchSave(page: Page, patch: Record<string, unknown>) {
  await tap(page, (await wgz(page)).lobby!.buttons.team);
  await waitScene(page, 'TeamScene');
  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'LobbyScene');
  await page.addInitScript((extra) => {
    if (sessionStorage.getItem('wgz-test-patch')) return;
    const raw = localStorage.getItem('wgz-save');
    if (!raw) return;
    sessionStorage.setItem('wgz-test-patch', '1');
    const file = JSON.parse(raw);
    Object.assign(file.state, extra);
    localStorage.setItem('wgz-save', JSON.stringify(file));
  }, patch);
  await page.reload();
  await waitScene(page, 'LobbyScene');
}

/** 在訓練場點「小遊戲」開選單，再點某一個小遊戲進去（T047） */
export async function openMinigame(page: Page, id: 'frisbee' | 'dig' | 'match') {
  await tap(page, (await wgz(page)).training!.minigameButton);
  await page.waitForFunction(() => !!window.__WGZ__?.training?.minigameMenu);
  // 選單要等下一格畫面才點得到（Phaser 下一格才把新的可點區域排進去）
  await page.evaluate(
    () =>
      new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))),
  );
  const game = (await wgz(page)).training!.minigameMenu!.games.find((g) => g.id === id)!;
  // 點卡片左半邊（右邊是「去玩」的圖示，一樣點得到）
  await tap(page, game, 0.3, 0.5);
  await waitScene(
    page,
    id === 'frisbee' ? 'FrisbeeScene' : id === 'dig' ? 'DigScene' : 'MatchScene',
  );
}
