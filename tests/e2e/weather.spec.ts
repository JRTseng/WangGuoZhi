import { expect, test } from '@playwright/test';
import { openLobby, patchSave, tap, waitScene, wgz } from './helpers';

const SHOTS = 'artifacts/screenshots/landscape';

test('T054 天氣：畫面測試固定晴天，網址可以指定下雨、下雪、起霧、彩虹', async ({ page }) => {
  await openLobby(page, '?fast=1');
  const clear = (await wgz(page)).lobby!;
  expect(clear.weather).toBe('clear');
  expect(clear.weatherLabel).toMatch(/^[春夏秋冬]・晴$/);

  for (const weather of ['rain', 'snow', 'fog', 'rainbow']) {
    await openLobby(page, `?fast=1&weather=${weather}`);
    const lobby = (await wgz(page)).lobby!;
    expect(lobby.weather).toBe(weather);
    // 雨、雪、霧都是會動的東西，比晴天多；彩虹不會動
    if (weather === 'rainbow') expect(lobby.backgroundMoving).toBe(clear.backgroundMoving);
    else expect(lobby.backgroundMoving!).toBeGreaterThan(clear.backgroundMoving!);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/weather-${weather}.png` });
  }
});

test('T054 天氣：黃沙道不下雨、雪嶺的雨變成雪、晚上的場景沒有彩虹', async ({ page }) => {
  await openLobby(page, '?fast=1&weather=rain');
  await patchSave(page, { backgroundId: 'desert' });
  expect((await wgz(page)).lobby!.weather).toBe('clear');

  await page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('wgz-save')!);
    save.state.backgroundId = 'snow';
    localStorage.setItem('wgz-save', JSON.stringify(save));
  });
  await openLobby(page, '?fast=1&weather=rain');
  expect((await wgz(page)).lobby!.weather).toBe('snow');

  await openLobby(page, '?fast=1&weather=rainbow');
  expect((await wgz(page)).lobby!.weather).toBe('clear');
});

test('T054 天氣：低畫質下雨沒有會動的東西', async ({ page }) => {
  await openLobby(page, '?fast=1&weather=rain');
  await patchSave(page, {});
  await page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('wgz-save')!);
    save.state.settings.quality = 'low';
    localStorage.setItem('wgz-save', JSON.stringify(save));
  });
  await openLobby(page, '?fast=1&weather=rain');
  const lobby = (await wgz(page)).lobby!;
  expect(lobby.weather).toBe('rain');
  expect(lobby.backgroundMoving).toBe(0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/weather-rain-low.png` });
});

test('T055 天氣延伸：下雨撐葉子傘有雨聲、下雪撐油紙傘，離開主頁雨聲就停', async ({ page }) => {
  await openLobby(page, '?fast=1&weather=rain');
  let s = await wgz(page);
  expect(s.lobby!.umbrella).toBe('leaf');
  expect(s.audio!.ambience).toBe('rain');
  expect(s.audio!.ambienceLevel).toBeGreaterThan(0);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/weather-umbrella-leaf.png` });

  // 音效關掉，雨聲也沒有
  await page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('wgz-save')!);
    save.state.settings.sfx = false;
    localStorage.setItem('wgz-save', JSON.stringify(save));
  });
  await openLobby(page, '?fast=1&weather=rain');
  s = await wgz(page);
  expect(s.audio!.ambience).toBe('rain');
  expect(s.audio!.ambienceLevel).toBe(0);

  await openLobby(page, '?fast=1&weather=snow');
  s = await wgz(page);
  expect(s.lobby!.umbrella).toBe('paper');
  expect(s.audio!.ambience).toBeNull();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/weather-umbrella-paper.png` });

  // 離開主頁雨聲就停
  await openLobby(page, '?fast=1&weather=rain');
  expect((await wgz(page)).audio!.ambience).toBe('rain');
  await tap(page, (await wgz(page)).lobby!.buttons.team);
  await waitScene(page, 'TeamScene');
  await page.waitForFunction(() => window.__WGZ__?.audio?.ambience === null);

  // 晴天不撐傘
  await openLobby(page, '?fast=1');
  expect((await wgz(page)).lobby!.umbrella).toBeNull();
});

test('T055 天氣延伸：點小牌子關掉天氣變晴天，再點打開，重新整理還記得', async ({ page }) => {
  await openLobby(page, '?fast=1&weather=rain');
  let lobby = (await wgz(page)).lobby!;
  expect(lobby.weatherOn).toBe(true);
  expect(lobby.weather).toBe('rain');

  await tap(page, lobby.weatherChip!);
  await page.waitForFunction(() => window.__WGZ__?.lobby?.weatherOn === false);
  let s = await wgz(page);
  expect(s.lobby!.weather).toBe('clear');
  expect(s.lobby!.umbrella).toBeNull();
  expect(s.lobby!.weatherLabel).toMatch(/^[春夏秋冬]・天氣關$/);
  expect(s.audio!.ambience).toBeNull();
  await page.screenshot({ path: `${SHOTS}/weather-off.png` });

  // 重新整理還是關著
  await openLobby(page, '?fast=1&weather=rain');
  lobby = (await wgz(page)).lobby!;
  expect(lobby.weatherOn).toBe(false);
  expect(lobby.weather).toBe('clear');

  await tap(page, lobby.weatherChip!);
  await page.waitForFunction(() => window.__WGZ__?.lobby?.weatherOn === true);
  s = await wgz(page);
  expect(s.lobby!.weather).toBe('rain');
  expect(s.lobby!.umbrella).toBe('leaf');
  expect(s.audio!.ambience).toBe('rain');
});
