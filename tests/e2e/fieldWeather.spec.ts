import { expect, test, type Page } from '@playwright/test';
import { openLobby, tap, waitScene, wgz } from './helpers';

const SHOTS = 'artifacts/screenshots/landscape';

/** 帶著指定的天氣從主頁走到第 1 章第 1 關的戰鬥畫面，回傳路上各畫面的狀態 */
async function marchInto(page: Page, weather: string) {
  // &battle=slow：戰鬥放慢，來得及截圖
  await openLobby(page, `?fast=1&battle=slow${weather ? `&weather=${weather}` : ''}`);
  const lobbyLevel = (await wgz(page)).audio!.ambienceLevel;
  await tap(page, (await wgz(page)).lobby!.buttons.expedition);
  await waitScene(page, 'CampaignScene');
  const map = await wgz(page);
  if (weather) {
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/field-map-${weather}.png` });
  }
  await tap(page, map.map!.nodes[0]);
  await page.waitForFunction(() => !!window.__WGZ__?.map?.stagePanel);
  await tap(page, (await wgz(page)).map!.stagePanel!.go);
  await waitScene(page, 'ExpeditionScene');
  const pick = await wgz(page);
  await tap(page, pick.expeditionPanel!.confirmButton!);
  await waitScene(page, 'BattleScene');
  await page.waitForFunction(() => (window.__WGZ__?.battle?.index ?? 0) >= 2);
  const battle = await wgz(page);
  if (weather) await page.screenshot({ path: `${SHOTS}/field-battle-${weather}.png` });
  return { lobbyLevel, map, pick, battle };
}

test('T057 出征路上的天氣：地圖與戰鬥跟著下雨，雨聲一路小聲下到戰場', async ({ page }) => {
  const clear = await marchInto(page, '');
  expect(clear.map.map!.weather).toBe('clear');
  expect(clear.battle.battle!.weather).toBe('clear');
  expect(clear.battle.audio!.ambience).toBeNull();

  const rain = await marchInto(page, 'rain');
  expect(rain.lobbyLevel).toBeGreaterThan(0);
  // 地圖：下雨、雨聲比主頁小
  expect(rain.map.map!.weather).toBe('rain');
  expect(rain.map.audio!.ambience).toBe('rain');
  expect(rain.map.audio!.ambienceLevel).toBeGreaterThan(0);
  expect(rain.map.audio!.ambienceLevel).toBeLessThan(rain.lobbyLevel);
  // 選隊伍：沒有場景圖，雨聲接著下
  expect(rain.pick.audio!.ambience).toBe('rain');
  expect(rain.pick.audio!.ambienceLevel).toBeCloseTo(rain.map.audio!.ambienceLevel);
  // 戰鬥：背景多了會動的雨絲，雨聲還在
  expect(rain.battle.battle!.weather).toBe('rain');
  expect(rain.battle.battle!.backgroundMoving).toBeGreaterThan(
    clear.battle.battle!.backgroundMoving,
  );
  expect(rain.battle.audio!.ambience).toBe('rain');
});

test('T057 出征路上的天氣：下雪有雪花沒有聲音，起霧與彩虹看得到', async ({ page }) => {
  const snow = await marchInto(page, 'snow');
  expect(snow.map.map!.weather).toBe('snow');
  expect(snow.battle.battle!.weather).toBe('snow');
  expect(snow.battle.battle!.backgroundMoving).toBeGreaterThan(0);
  expect(snow.battle.audio!.ambience).toBeNull();

  const fog = await marchInto(page, 'fog');
  expect(fog.battle.battle!.weather).toBe('fog');
  const rainbow = await marchInto(page, 'rainbow');
  expect(rainbow.map.map!.weather).toBe('rainbow');
  expect(rainbow.battle.battle!.weather).toBe('rainbow');
});

test('T057 出征路上的天氣：登天塔也有，天氣關掉就到處晴天，離開出征雨聲就停', async ({ page }) => {
  await openLobby(page, '?fast=1&weather=rain');
  await tap(page, (await wgz(page)).lobby!.buttons.event);
  await waitScene(page, 'TowerScene');
  let s = await wgz(page);
  expect(s.tower!.weather).toBe('rain');
  expect(s.audio!.ambience).toBe('rain');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/field-tower-rain.png` });

  // 回主頁再去訓練場：雨聲停
  await tap(page, s.backButton!);
  await waitScene(page, 'LobbyScene');
  await tap(page, (await wgz(page)).lobby!.buttons.team);
  await waitScene(page, 'TeamScene');
  await page.waitForFunction(() => window.__WGZ__?.audio?.ambience === null);

  // 天氣關掉：地圖晴天、沒有雨聲
  await page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('wgz-save')!);
    save.state.settings.weather = false;
    localStorage.setItem('wgz-save', JSON.stringify(save));
  });
  await openLobby(page, '?fast=1&weather=rain');
  await tap(page, (await wgz(page)).lobby!.buttons.expedition);
  await waitScene(page, 'CampaignScene');
  s = await wgz(page);
  expect(s.map!.weather).toBe('clear');
  expect(s.audio!.ambience).toBeNull();
});
