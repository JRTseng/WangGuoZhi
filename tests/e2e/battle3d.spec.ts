import { expect, test, type Page } from '@playwright/test';
import { battleFromMap, openLobby, tap, waitScene, wgz } from './helpers';

const SHOTS = 'artifacts/screenshots/landscape';
const ALL = ['daer', 'heixuan', 'changxu', 'xiaosuan', 'abai'];

const inBattle = (page: Page, stageId: string) =>
  page.waitForFunction(
    (id) => window.__WGZ__?.scene === 'BattleScene' && window.__WGZ__?.battle?.stageId === id,
    stageId,
  );

test('T080 戰鬥 3D 背景：預設（自動化測試）不開，battle3d=1 會畫好，同一章再打直接用', async ({
  page,
}) => {
  test.slow();
  // 自動化測試預設不開 3D 背景
  await openLobby(page, '?fast=1&battle=slow&seed=7&limits=0');
  await tap(page, (await wgz(page)).lobby!.buttons.expedition);
  await battleFromMap(page, 0, ALL);
  await inBattle(page, 'luoyepo-1');
  expect((await wgz(page)).battle!.backdrop3d).toBe('off');

  // 用 battle3d=1 打開；下雨：雨絲照舊畫在 3D 背景上面
  await openLobby(page, '?fast=1&battle=slow&seed=7&limits=0&battle3d=1&weather=rain');
  await tap(page, (await wgz(page)).lobby!.buttons.expedition);
  await battleFromMap(page, 0, ALL);
  await inBattle(page, 'luoyepo-1');
  await page.waitForFunction(() => window.__WGZ__?.battle?.backdrop3d === 'ready', null, {
    timeout: 120_000,
  });
  let s = await wgz(page);
  expect(s.battle!.weather).toBe('rain');
  expect(s.battle!.backgroundMoving).toBeGreaterThan(0);
  await page.screenshot({ path: `${SHOTS}/battle3d-slope-rain.png` });

  // 打完按下一關（同一章）：畫好的圖留著，一進戰鬥就是 3D 背景
  await tap(page, s.battle!.skipButton);
  await page.waitForFunction(() => !!window.__WGZ__?.result);
  s = await wgz(page);
  expect(s.result!.win).toBe(true);
  await tap(page, s.nextButton!);
  await waitScene(page, 'StoryScene');
  await tap(page, (await wgz(page)).story!.skip!);
  await inBattle(page, 'luoyepo-2');
  expect((await wgz(page)).battle!.backdrop3d).toBe('ready');
  await page.screenshot({ path: `${SHOTS}/battle3d-slope-next.png` });
});
