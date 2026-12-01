import { expect, test, type Page } from '@playwright/test';
import { openLobby, openMinigame, tap, waitScene, wgz } from './helpers';

const dig = async (page: Page) => (await wgz(page)).dig!;

/** 從主頁進訓練場 */
async function openTraining(page: Page) {
  await tap(page, (await wgz(page)).lobby!.buttons.train);
  await waitScene(page, 'TrainingScene');
}

/** 挖第 cell 格，等這一格真的挖開 */
async function digCell(page: Page, cell: number) {
  await tap(page, (await dig(page)).cells[cell]);
  await page.waitForFunction((c) => window.__WGZ__?.dig?.marks[c] !== null, cell);
}

/** 兩格隔幾格（6 欄，橫直斜都算一步） */
const distance = (a: number, b: number) =>
  Math.max(Math.abs((a % 6) - (b % 6)), Math.abs(Math.floor(a / 6) - Math.floor(b / 6)));

test('每日小遊戲聞聞挖寶：選單、選狗、照味道挖、拿經驗；同一天再玩沒有獎勵', async ({ page }) => {
  // 步驟多、截圖多，本機約 50 秒；CI 的機器慢的時候會貼近 120 秒，所以放寬三倍
  test.slow();
  await openLobby(page, '?fast=1');
  await openTraining(page);

  // 點「小遊戲」開選單：每個小遊戲各一張卡，今天都還有獎勵
  const t = (await wgz(page)).training!;
  expect(t.minigameButton.ready).toBe(true);
  expect(t.minigameMenu).toBeNull();
  await tap(page, t.minigameButton);
  await page.waitForFunction(() => !!window.__WGZ__?.training?.minigameMenu);
  const menu = (await wgz(page)).training!.minigameMenu!;
  expect(menu.games.map((g) => [g.id, g.ready])).toEqual([
    ['frisbee', true],
    ['dig', true],
    ['match', true],
  ]);
  for (const r of [...menu.games, menu.close]) {
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(844);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.y + r.height).toBeLessThanOrEqual(390);
    expect(r.height).toBeGreaterThanOrEqual(40);
  }
  expect(menu.games[0].y + menu.games[0].height).toBeLessThanOrEqual(menu.games[1].y);
  expect(menu.games[1].y + menu.games[1].height).toBeLessThanOrEqual(menu.games[2].y);
  expect(menu.games[2].y + menu.games[2].height).toBeLessThanOrEqual(menu.close.y);
  await page.screenshot({ path: 'artifacts/screenshots/landscape/dig-menu.png' });
  // 關掉再開、選聞聞挖寶
  await tap(page, menu.close);
  await page.waitForFunction(() => window.__WGZ__?.training?.minigameMenu === null);
  await openMinigame(page, 'dig');

  // 開始前：預設主頁那隻，五隻狗都能選
  let d = await dig(page);
  expect(d).toMatchObject({ phase: 'intro', ready: true, dogId: 'daer', best: 0, total: 3 });
  expect(d.treasure).toBe('骨頭');
  expect(d.pick.map((c) => c.id).sort()).toEqual([
    'abai',
    'changxu',
    'daer',
    'heixuan',
    'xiaosuan',
  ]);
  expect(d.reward.max).toBeGreaterThan(d.reward.min);
  await tap(
    page,
    d.pick.find((c) => c.id === 'xiaosuan')!,
  );
  await page.waitForFunction(() => window.__WGZ__?.dig?.dogId === 'xiaosuan');
  await page.screenshot({ path: 'artifacts/screenshots/landscape/dig-intro.png' });

  // 開始：18 個土堆都在畫面裡，埋了 3 個
  await tap(page, (await dig(page)).start);
  await page.waitForFunction(() => window.__WGZ__?.dig?.phase === 'play');
  d = await dig(page);
  expect(d.cells).toHaveLength(18);
  expect(d.treasures).toHaveLength(3);
  expect(d).toMatchObject({ found: 0, left: 7 });
  expect(d.marks.every((m) => m === null)).toBe(true);
  for (const r of d.cells) {
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(844);
    expect(r.y).toBeGreaterThanOrEqual(56);
    expect(r.y + r.height).toBeLessThanOrEqual(390);
  }
  await page.screenshot({ path: 'artifacts/screenshots/landscape/dig-start.png' });

  // 先挖兩格空的：聞到的味道和離最近的寶物的距離對得上
  const empties = d.cells.map((_, i) => i).filter((i) => !d.treasures.includes(i));
  const near = empties.find((i) => d.treasures.some((x) => distance(i, x) === 1))!;
  const farthest = [...empties].sort(
    (a, b) =>
      Math.min(...d.treasures.map((x) => distance(b, x))) -
      Math.min(...d.treasures.map((x) => distance(a, x))),
  )[0];
  await digCell(page, near);
  await digCell(page, farthest);
  d = await dig(page);
  expect(d.marks[near]).toBe(1);
  const far = Math.min(...d.treasures.map((x) => distance(farthest, x)));
  expect(d.marks[farthest]).toBe(far <= 1 ? 1 : far === 2 ? 2 : 3);
  expect(d).toMatchObject({ found: 0, left: 5 });
  // 再點一次挖過的格子不扣次數
  await tap(page, d.cells[near]);
  await page.waitForTimeout(150);
  expect((await dig(page)).left).toBe(5);

  // 挖到兩個寶物
  await digCell(page, d.treasures[0]);
  await digCell(page, d.treasures[1]);
  d = await dig(page);
  expect(d).toMatchObject({ found: 2, left: 3, phase: 'play' });
  expect(d.marks[d.treasures[0]]).toBe(0);
  await page.screenshot({ path: 'artifacts/screenshots/landscape/dig-play.png' });

  // 剩下三次都挖空的：次數用完，結算
  const rest = empties.filter((i) => i !== near && i !== farthest).slice(0, 3);
  for (const c of rest) await digCell(page, c);
  await page.waitForFunction(() => window.__WGZ__?.dig?.phase === 'result');
  d = await dig(page);
  const res = d.result!;
  expect(res).toMatchObject({
    found: 2,
    digs: 7,
    rewarded: true,
    newBest: true,
    snack: null,
    fromLevel: 1,
  });
  expect(res.exp).toBe(Math.round(d.reward.min + ((d.reward.max - d.reward.min) / 3) * 2));
  expect(res.toLevel).toBeGreaterThan(1);
  expect(d).toMatchObject({ ready: false, best: 2 });
  await page.screenshot({ path: 'artifacts/screenshots/landscape/dig-result.png' });

  // 再玩一次：寶物重新埋；三下全挖到就提早結束，沒有獎勵、等級不變
  await tap(page, res.again);
  await page.waitForFunction(
    () => window.__WGZ__?.dig?.phase === 'play' && window.__WGZ__.dig.left === 7,
  );
  d = await dig(page);
  for (const c of d.treasures) await digCell(page, c);
  await page.waitForFunction(() => window.__WGZ__?.dig?.phase === 'result');
  const again = (await dig(page)).result!;
  expect(again).toMatchObject({
    found: 3,
    digs: 3,
    rewarded: false,
    newBest: true,
    exp: 0,
    snack: null,
  });
  await page.screenshot({ path: 'artifacts/screenshots/landscape/dig-again.png' });

  // 回訓練場：接飛盤還沒玩所以紅點還在，選單裡聞聞挖寶寫玩過了；小算升級了
  await tap(page, again.back);
  await waitScene(page, 'TrainingScene');
  const after = (await wgz(page)).training!;
  expect(after.minigameButton.ready).toBe(true);
  expect(after.rows.find((r) => r.id === 'xiaosuan')!.level).toBe(res.toLevel);
  await tap(page, after.minigameButton);
  await page.waitForFunction(() => !!window.__WGZ__?.training?.minigameMenu);
  expect((await wgz(page)).training!.minigameMenu!.games.map((g) => [g.id, g.ready])).toEqual([
    ['frisbee', true],
    ['dig', false],
    ['match', true],
  ]);
  await page.screenshot({ path: 'artifacts/screenshots/landscape/dig-menu-played.png' });

  // 重新整理後還是今天玩過，最佳紀錄留著
  await page.reload();
  await waitScene(page, 'LobbyScene');
  await openTraining(page);
  await openMinigame(page, 'dig');
  d = await dig(page);
  expect(d).toMatchObject({ phase: 'intro', ready: false, best: 3 });
  await page.screenshot({ path: 'artifacts/screenshots/landscape/dig-played.png' });
});

test('聞聞挖寶：喵國埋的是小魚乾，沒找到的結束後會亮出來', async ({ page }) => {
  await openLobby(page, '?fast=1&faction=cat');
  await openTraining(page);
  await openMinigame(page, 'dig');
  let d = await dig(page);
  expect(d.treasure).toBe('小魚乾');
  await tap(page, d.start);
  await page.waitForFunction(() => window.__WGZ__?.dig?.phase === 'play');
  d = await dig(page);
  // 挖到一個，其他六次都挖空的
  await digCell(page, d.treasures[0]);
  const empties = d.cells.map((_, i) => i).filter((i) => !d.treasures.includes(i));
  for (const c of empties.slice(0, 6)) await digCell(page, c);
  await page.waitForFunction(() => window.__WGZ__?.dig?.phase === 'result');
  d = await dig(page);
  expect(d.result).toMatchObject({ found: 1, digs: 7, rewarded: true });
  // 沒挖到的兩格還是沒挖過的樣子（畫面上會把小魚乾亮出來）
  expect(d.marks[d.treasures[1]]).toBeNull();
  await page.screenshot({ path: 'artifacts/screenshots/landscape/dig-cat-result.png' });
});
