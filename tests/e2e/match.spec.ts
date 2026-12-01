import { expect, test, type Page } from '@playwright/test';
import { openLobby, openMinigame, tap, waitScene, wgz } from './helpers';

const match = async (page: Page) => (await wgz(page)).match!;

/** 從主頁進訓練場 */
async function openTraining(page: Page) {
  await tap(page, (await wgz(page)).lobby!.buttons.train);
  await waitScene(page, 'TrainingScene');
}

/** 翻第 cell 張，等規則真的算進去（翻開了，或這一次翻完了） */
async function flip(page: Page, cell: number) {
  const before = await match(page);
  await tap(page, before.cells[cell]);
  await page.waitForFunction(
    ([c, left, first]) => {
      const m = window.__WGZ__?.match;
      return !!m && (m.first === c || m.left !== left || (first !== null && m.first === null));
    },
    [cell, before.left, before.first] as const,
  );
}

/** 第 face 號的兩張牌 */
const cellsOf = (faces: number[], face: number): number[] =>
  faces.map((f, i) => (f === face ? i : -1)).filter((i) => i >= 0);

test('每日小遊戲翻牌找夥伴：選狗、翻牌配對、拿經驗；同一天再玩沒有獎勵', async ({ page }) => {
  // 步驟多、截圖多，CI 的機器慢的時候會貼近 120 秒，所以放寬三倍
  test.slow();
  await openLobby(page, '?fast=1');
  await openTraining(page);
  await openMinigame(page, 'match');

  // 開始前：預設主頁那隻，五隻狗都能選
  let m = await match(page);
  expect(m).toMatchObject({ phase: 'intro', ready: true, dogId: 'daer', best: 0, total: 6 });
  expect(m.pick.map((c) => c.id).sort()).toEqual([
    'abai',
    'changxu',
    'daer',
    'heixuan',
    'xiaosuan',
  ]);
  expect(m.reward.max).toBeGreaterThan(m.reward.min);
  await tap(
    page,
    m.pick.find((c) => c.id === 'xiaosuan')!,
  );
  await page.waitForFunction(() => window.__WGZ__?.match?.dogId === 'xiaosuan');
  await page.screenshot({ path: 'artifacts/screenshots/landscape/match-intro.png' });

  // 開始：12 張牌都在畫面裡、都蓋著；牌面是六個不同的夥伴，自己有的五隻都在裡面
  await tap(page, (await match(page)).start);
  await page.waitForFunction(() => window.__WGZ__?.match?.phase === 'play');
  m = await match(page);
  expect(m.cells).toHaveLength(12);
  expect(m.faces).toHaveLength(12);
  expect(m).toMatchObject({ found: 0, left: 12, first: null });
  expect(m.up.every((u) => !u)).toBe(true);
  expect(new Set(m.faceIds).size).toBe(6);
  for (const id of ['abai', 'changxu', 'daer', 'heixuan', 'xiaosuan']) {
    expect(m.faceIds).toContain(id);
  }
  for (const r of m.cells) {
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(844);
    expect(r.y).toBeGreaterThanOrEqual(56);
    expect(r.y + r.height).toBeLessThanOrEqual(390);
  }
  await page.screenshot({ path: 'artifacts/screenshots/landscape/match-start.png' });

  // 翻兩張不一樣的：算一次，兩張先亮著
  const faces = m.faces;
  const a = cellsOf(faces, 0);
  const b = cellsOf(faces, 1);
  await flip(page, a[0]);
  m = await match(page);
  expect(m).toMatchObject({ first: a[0], left: 12 });
  await page.screenshot({ path: 'artifacts/screenshots/landscape/match-first.png' });
  // 同一張再點一次不算
  await tap(page, m.cells[a[0]]);
  await page.waitForTimeout(150);
  expect((await match(page)).first).toBe(a[0]);
  await flip(page, b[0]);
  m = await match(page);
  expect(m).toMatchObject({ first: null, left: 11, found: 0 });
  expect(m.up[a[0]] && m.up[b[0]]).toBe(true);

  // 配成四對
  for (const f of [0, 1, 2, 3]) {
    const [x, y] = cellsOf(faces, f);
    await flip(page, x);
    await flip(page, y);
  }
  m = await match(page);
  expect(m).toMatchObject({ found: 4, left: 7, phase: 'play' });
  expect(m.up.filter(Boolean)).toHaveLength(8);
  await page.screenshot({ path: 'artifacts/screenshots/landscape/match-play.png' });

  // 剩下七次都翻不一樣的：次數用完，結算
  const c = cellsOf(faces, 4);
  const d = cellsOf(faces, 5);
  for (let i = 0; i < 7; i++) {
    await flip(page, c[i % 2]);
    await flip(page, d[i % 2]);
  }
  await page.waitForFunction(() => window.__WGZ__?.match?.phase === 'result');
  m = await match(page);
  const res = m.result!;
  expect(res).toMatchObject({
    found: 4,
    tries: 12,
    rewarded: true,
    newBest: true,
    snack: null,
    fromLevel: 1,
  });
  expect(res.exp).toBe(Math.round(m.reward.min + ((m.reward.max - m.reward.min) / 6) * 4));
  expect(res.toLevel).toBeGreaterThan(1);
  expect(m).toMatchObject({ ready: false, best: 4 });
  await page.screenshot({ path: 'artifacts/screenshots/landscape/match-result.png' });

  // 回訓練場：另外兩個還沒玩所以紅點還在，選單裡翻牌找夥伴寫玩過了；小算升級了
  await tap(page, res.back);
  await waitScene(page, 'TrainingScene');
  const after = (await wgz(page)).training!;
  expect(after.minigameButton.ready).toBe(true);
  expect(after.rows.find((r) => r.id === 'xiaosuan')!.level).toBe(res.toLevel);
  await tap(page, after.minigameButton);
  await page.waitForFunction(() => !!window.__WGZ__?.training?.minigameMenu);
  expect((await wgz(page)).training!.minigameMenu!.games.map((g) => [g.id, g.ready])).toEqual([
    ['frisbee', true],
    ['dig', true],
    ['match', false],
  ]);
  await page.screenshot({ path: 'artifacts/screenshots/landscape/match-menu-played.png' });

  // 重新整理後還是今天玩過，最佳紀錄留著
  await page.reload();
  await waitScene(page, 'LobbyScene');
  await openTraining(page);
  await openMinigame(page, 'match');
  m = await match(page);
  expect(m).toMatchObject({ phase: 'intro', ready: false, best: 4 });
});

test('翻牌找夥伴：喵國的牌面是貓；全部配成送零食；再玩一次沒有獎勵', async ({ page }) => {
  test.slow();
  await openLobby(page, '?fast=1&faction=cat');
  await openTraining(page);
  await openMinigame(page, 'match');
  let m = await match(page);
  await tap(page, m.start);
  await page.waitForFunction(() => window.__WGZ__?.match?.phase === 'play');
  m = await match(page);
  for (const id of ['juzuo', 'huwen', 'moling', 'xiaoman', 'xuetuan']) {
    expect(m.faceIds).toContain(id);
  }
  // 先翻錯一次，再全部配成
  await flip(page, cellsOf(m.faces, 0)[0]);
  await flip(page, cellsOf(m.faces, 1)[0]);
  for (let f = 0; f < 6; f++) {
    const [x, y] = cellsOf(m.faces, f);
    await flip(page, x);
    await flip(page, y);
  }
  await page.waitForFunction(() => window.__WGZ__?.match?.phase === 'result');
  m = await match(page);
  expect(m.result).toMatchObject({ found: 6, tries: 7, rewarded: true, newBest: true });
  expect(m.result!.snack).not.toBeNull();
  await page.screenshot({ path: 'artifacts/screenshots/landscape/match-cat-result.png' });

  // 再玩一次：重新發牌；六對直接配完就提早結束，沒有獎勵
  await tap(page, m.result!.again);
  await page.waitForFunction(
    () => window.__WGZ__?.match?.phase === 'play' && window.__WGZ__.match.left === 12,
  );
  m = await match(page);
  for (let f = 0; f < 6; f++) {
    const [x, y] = cellsOf(m.faces, f);
    await flip(page, x);
    await flip(page, y);
  }
  await page.waitForFunction(() => window.__WGZ__?.match?.phase === 'result');
  const again = (await match(page)).result!;
  expect(again).toMatchObject({
    found: 6,
    tries: 6,
    rewarded: false,
    newBest: false,
    exp: 0,
    snack: null,
  });
  await page.screenshot({ path: 'artifacts/screenshots/landscape/match-again.png' });
});
