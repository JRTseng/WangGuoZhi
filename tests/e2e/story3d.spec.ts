import { expect, test, type Page } from '@playwright/test';
import { openLobby, tap, waitScene, wgz } from './helpers';

const SHOTS = 'artifacts/screenshots/landscape';

async function openStories(page: Page) {
  await tap(page, (await wgz(page)).lobby!.buttons.story);
  await waitScene(page, 'StoryScene');
}

const ready = (page: Page) =>
  page.waitForFunction(() => window.__WGZ__?.story3d === 'ready', null, { timeout: 150_000 });

test('T084 劇情 3D 背景：預設（自動化測試）不開，story3d=1 會畫好，清單與播放照舊能點', async ({
  page,
}) => {
  test.slow();
  // 自動化測試預設不開 3D 背景，劇情照舊
  await openLobby(page);
  await openStories(page);
  expect((await wgz(page)).story3d).toBe('off');

  // 用 story3d=1 打開：回顧清單後面是營火旁，卡片照舊點得到
  await openLobby(page, '?story3d=1');
  await openStories(page);
  await ready(page);
  const s = (await wgz(page)).story!;
  expect(s.mode).toBe('list');
  await page.screenshot({ path: `${SHOTS}/story3d-list.png` });

  // 序章和清單是同一章的營火旁：一進去就是 3D 背景，點一下照舊下一句
  await tap(page, s.items[0]);
  await page.waitForFunction(() => window.__WGZ__?.story?.playing === 'prologue');
  expect((await wgz(page)).story3d).toBe('ready');
  await tap(page, { x: 100, y: 300, width: 0, height: 0 });
  await page.waitForFunction(() => window.__WGZ__?.story?.line === 1);
  await page.screenshot({ path: `${SHOTS}/story3d-play.png` });

  // 跳過回到清單，還是 3D 背景
  await tap(page, (await wgz(page)).story!.skip!);
  await page.waitForFunction(() => window.__WGZ__?.story?.mode === 'list');
  expect((await wgz(page)).story3d).toBe('ready');
});
