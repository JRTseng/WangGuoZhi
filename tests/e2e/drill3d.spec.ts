import { expect, test, type Page } from '@playwright/test';
import { openLobby, openMinigame, tap, waitScene, wgz } from './helpers';

const SHOTS = 'artifacts/screenshots/landscape';

async function openTraining(page: Page) {
  await tap(page, (await wgz(page)).lobby!.buttons.train);
  await waitScene(page, 'TrainingScene');
}

const ready = (page: Page) =>
  page.waitForFunction(() => window.__WGZ__?.drill3d === 'ready', null, { timeout: 150_000 });

test('T083 訓練場 3D 背景：預設（自動化測試）不開，drill3d=1 會畫好，小遊戲與寄宿共用', async ({
  page,
}) => {
  test.slow();
  // 自動化測試預設不開 3D 背景，訓練場照舊
  await openLobby(page, '?fast=1');
  await openTraining(page);
  expect((await wgz(page)).drill3d).toBe('off');

  // 用 drill3d=1 打開：訓練場列表照舊點得到
  await openLobby(page, '?fast=1&drill3d=1');
  await openTraining(page);
  await ready(page);
  const t = (await wgz(page)).training!;
  expect(t.rows.length).toBeGreaterThan(0);
  await page.screenshot({ path: `${SHOTS}/drill3d-training.png` });

  // 板凳寄宿和訓練場同一張圖：一進去就是 3D 背景
  await tap(page, t.boardingButton);
  await waitScene(page, 'BoardingScene');
  expect((await wgz(page)).drill3d).toBe('ready');
  await page.screenshot({ path: `${SHOTS}/drill3d-boarding.png` });
  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'TrainingScene');

  // 接飛盤也是站在場邊看的那一張
  await openMinigame(page, 'frisbee');
  expect((await wgz(page)).drill3d).toBe('ready');
  await page.screenshot({ path: `${SHOTS}/drill3d-frisbee.png` });
  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'TrainingScene');

  // 聞聞挖寶是從高處往下看的另一張；畫好了土堆照舊點得到
  await openMinigame(page, 'dig');
  await ready(page);
  let d = (await wgz(page)).dig!;
  await tap(page, d.start);
  await page.waitForFunction(() => window.__WGZ__?.dig?.phase === 'play');
  d = (await wgz(page)).dig!;
  await tap(page, d.cells[0]);
  await page.waitForFunction(() => window.__WGZ__?.dig?.marks[0] !== null);
  await page.screenshot({ path: `${SHOTS}/drill3d-dig.png` });
  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'TrainingScene');

  // 翻牌找夥伴和聞聞挖寶同一張：一進去就是 3D 背景
  await openMinigame(page, 'match');
  expect((await wgz(page)).drill3d).toBe('ready');
  await page.screenshot({ path: `${SHOTS}/drill3d-match.png` });
});
