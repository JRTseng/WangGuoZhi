import { expect, test, type Page } from '@playwright/test';
import { openLobby, patchSave, tap, waitScene, wgz } from './helpers';

const SHOTS = 'artifacts/screenshots/landscape';
async function openTower(page: Page) {
  await tap(page, (await wgz(page)).lobby!.buttons.event);
  await waitScene(page, 'TowerScene');
}

/** 登天塔開放、這週爬到第 23 層 */
async function climbed(page: Page) {
  // 週次寫成很久以後，進度才不會被當成上週的而重置
  await patchSave(page, {
    cleared: ['luoyepo-5', 'zhulindu-5', 'xuelingguan-5'],
    tower: { week: '2999-01-07', floor: 23, last: 0, best: 23, gear: [20] },
  });
}

test('T081 登天塔 3D 背景：預設（自動化測試）不開，tower3d=1 會畫好，再進來直接用', async ({
  page,
}) => {
  test.slow();
  // 自動化測試預設不開 3D 背景，塔照舊用畫的
  await openLobby(page, '?fast=1');
  await openTower(page);
  expect((await wgz(page)).tower!.backdrop3d).toBe('off');

  // 用 tower3d=1 打開；下一層在雪嶺關，雨天變成下雪：雪花照舊畫在 3D 背景上面
  await openLobby(page, '?fast=1&tower3d=1&weather=rain');
  await climbed(page);
  await openTower(page);
  await page.waitForFunction(() => window.__WGZ__?.tower?.backdrop3d === 'ready', null, {
    timeout: 120_000,
  });
  let s = await wgz(page);
  expect(s.tower!).toMatchObject({ weather: 'snow', open: true, next: 24 });
  // 塔換成 3D 以後按鈕照舊在畫面裡
  expect(s.tower!.fight!.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: `${SHOTS}/tower3d-snow.png` });

  // 回主頁再進來：畫好的圖留著，一進來就是 3D 背景
  await tap(page, s.backButton!);
  await waitScene(page, 'LobbyScene');
  await openTower(page);
  s = await wgz(page);
  expect(s.tower!.backdrop3d).toBe('ready');
  await page.screenshot({ path: `${SHOTS}/tower3d-again.png` });
});
