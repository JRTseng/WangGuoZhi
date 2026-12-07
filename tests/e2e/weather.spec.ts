import { expect, test } from '@playwright/test';
import { openLobby, patchSave, wgz } from './helpers';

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
