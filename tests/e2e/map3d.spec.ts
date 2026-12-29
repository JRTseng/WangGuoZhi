import { expect, test, type Page } from '@playwright/test';
import { openLobby, patchSave, tap, waitScene, wgz } from './helpers';

const SHOTS = 'artifacts/screenshots/landscape';

async function openMap(page: Page) {
  await tap(page, (await wgz(page)).lobby!.buttons.expedition);
  await waitScene(page, 'CampaignScene');
}

const ready = (page: Page) =>
  page.waitForFunction(() => window.__WGZ__?.map?.backdrop3d === 'ready', null, {
    timeout: 120_000,
  });

test('T082 出征地圖 3D 背景：預設（自動化測試）不開，map3d=1 會畫好，再進來直接用', async ({
  page,
}) => {
  test.slow();
  // 自動化測試預設不開 3D 背景，地圖照舊用畫的
  await openLobby(page, '?fast=1');
  await openMap(page);
  expect((await wgz(page)).map!.backdrop3d).toBe('off');

  // 用 map3d=1 打開；下雨：雨絲照舊畫在 3D 背景上面
  await openLobby(page, '?fast=1&map3d=1&weather=rain');
  await patchSave(page, {
    cleared: ['luoyepo-1', 'luoyepo-2', 'luoyepo-3', 'luoyepo-4', 'luoyepo-5'],
  });
  await openMap(page);
  // 進度在第 2 章，先換回第 1 章
  await tap(page, (await wgz(page)).map!.chapters[0]);
  await page.waitForFunction(() => window.__WGZ__?.map?.chapter === 0);
  await ready(page);
  let s = await wgz(page);
  expect(s.map!.weather).toBe('rain');
  expect(s.map!.nodes).toHaveLength(5);
  await page.screenshot({ path: `${SHOTS}/map3d-slope-rain.png` });

  // 關卡照舊點得開
  await tap(page, s.map!.nodes[0]);
  await page.waitForFunction(() => !!window.__WGZ__?.map?.stagePanel);
  expect((await wgz(page)).map!.stagePanel!.stageId).toBe('luoyepo-1');
  await page.screenshot({ path: `${SHOTS}/map3d-stage-panel.png` });

  // 換到第 2 章：另一張圖，畫好再換上去
  await page.reload();
  await waitScene(page, 'LobbyScene');
  await openMap(page);
  await ready(page);
  s = await wgz(page);
  expect(s.map!.chapter).toBe(1);
  await page.screenshot({ path: `${SHOTS}/map3d-bamboo.png` });

  // 換回主頁再進來：畫好的圖留著，一進來就是 3D 背景
  await tap(page, s.backButton!);
  await waitScene(page, 'LobbyScene');
  await openMap(page);
  expect((await wgz(page)).map!.backdrop3d).toBe('ready');
});
