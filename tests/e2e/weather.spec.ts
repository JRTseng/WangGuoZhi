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

/** 改存檔裡「我的家」的場景與風格，再帶著指定的天氣進「我的家」 */
async function openHome(
  page: Parameters<typeof wgz>[0],
  weather: string,
  home: { area: string; style?: string },
  extra: (state: { settings: Record<string, unknown> }) => void = () => undefined,
) {
  await page.evaluate(
    ([patch, fn]) => {
      const save = JSON.parse(localStorage.getItem('wgz-save')!);
      Object.assign(save.state.home, patch);
      new Function('state', `(${fn})(state)`)(save.state);
      localStorage.setItem('wgz-save', JSON.stringify(save));
    },
    [home, extra.toString()] as const,
  );
  await openLobby(page, `?fast=1${weather ? `&weather=${weather}` : ''}`);
  await tap(page, (await wgz(page)).lobby!.buttons.home);
  await waitScene(page, 'HomeScene');
  await page.waitForFunction(() => (window.__WGZ__?.home?.pets.length ?? 0) > 0);
  return (await wgz(page)).home!;
}

test('T056 庭院天氣：下雨下雪有雨絲雪花、角色撐傘，屋內只聽得到小聲的雨', async ({ page }) => {
  await openLobby(page, '?fast=1');
  // 先進一次組隊畫面再回來，確定存檔已經寫出來
  await tap(page, (await wgz(page)).lobby!.buttons.team);
  await waitScene(page, 'TeamScene');
  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'LobbyScene');

  // 晴天：沒有雨雪、不撐傘、沒有雨聲
  let h = await openHome(page, '', { area: 'yard', style: 'meadow' });
  expect(h.weather).toBe('clear');
  expect(h.weatherMoving).toBe(0);
  expect(h.umbrellas.every((u) => u === null)).toBe(true);
  expect((await wgz(page)).audio!.ambience).toBeNull();

  // 下雨：雨絲、葉子傘、雨聲
  h = await openHome(page, 'rain', { area: 'yard' });
  expect(h.weather).toBe('rain');
  expect(h.weatherMoving).toBeGreaterThan(0);
  expect(h.umbrellas.length).toBeGreaterThan(0);
  expect(h.umbrellas.every((u) => u === 'leaf' || u === null)).toBe(true);
  expect(h.umbrellas).toContain('leaf');
  let s = await wgz(page);
  expect(s.audio!.ambience).toBe('rain');
  const outside = s.audio!.ambienceLevel;
  expect(outside).toBeGreaterThan(0);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/home-yard-rain.png` });

  // 屋內：看不到雨、不撐傘，雨聲比較小
  h = await openHome(page, 'rain', { area: 'indoor' });
  expect(h.weather).toBe('rain');
  expect(h.weatherMoving).toBe(0);
  expect(h.umbrellas.every((u) => u === null)).toBe(true);
  s = await wgz(page);
  expect(s.audio!.ambience).toBe('rain');
  expect(s.audio!.ambienceLevel).toBeGreaterThan(0);
  expect(s.audio!.ambienceLevel).toBeLessThan(outside);

  // 回主頁雨聲回到原本的音量；去別的畫面就停
  await tap(page, s.backButton!);
  await waitScene(page, 'LobbyScene');
  expect((await wgz(page)).audio!.ambienceLevel).toBeCloseTo(outside);

  // 下雪：雪花、油紙傘、沒有聲音
  h = await openHome(page, 'snow', { area: 'yard' });
  expect(h.weather).toBe('snow');
  expect(h.weatherMoving).toBeGreaterThan(0);
  expect(h.umbrellas).toContain('paper');
  expect((await wgz(page)).audio!.ambience).toBeNull();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/home-yard-snow.png` });

  // 起霧與彩虹
  h = await openHome(page, 'fog', { area: 'yard' });
  expect(h.weather).toBe('fog');
  expect(h.weatherMoving).toBeGreaterThan(0);
  expect(h.umbrellas.every((u) => u === null)).toBe(true);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/home-yard-fog.png` });
  h = await openHome(page, 'rainbow', { area: 'yard' });
  expect(h.weather).toBe('rainbow');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/home-yard-rainbow.png` });
});

test('T056 庭院天氣：風格的限制、低畫質、天氣開關', async ({ page }) => {
  await openLobby(page, '?fast=1');
  await tap(page, (await wgz(page)).lobby!.buttons.team);
  await waitScene(page, 'TeamScene');
  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'LobbyScene');

  // 沙漠不下雨、雪地的雨變成雪、晚上沒有彩虹
  expect((await openHome(page, 'rain', { area: 'yard', style: 'desert' })).weather).toBe('clear');
  expect((await openHome(page, 'rain', { area: 'yard', style: 'snow' })).weather).toBe('snow');
  expect((await openHome(page, 'rainbow', { area: 'yard', style: 'night' })).weather).toBe('clear');

  // 低畫質：沒有會動的雨絲，傘還是撐著
  let h = await openHome(page, 'rain', { area: 'yard', style: 'meadow' }, (state) => {
    state.settings.quality = 'low';
  });
  expect(h.weather).toBe('rain');
  expect(h.weatherMoving).toBe(0);
  expect(h.umbrellas).toContain('leaf');

  // 天氣關掉：庭院固定晴天，沒有傘也沒有雨聲
  h = await openHome(page, 'rain', { area: 'yard' }, (state) => {
    state.settings.quality = 'high';
    state.settings.weather = false;
  });
  expect(h.weather).toBe('clear');
  expect(h.weatherMoving).toBe(0);
  expect(h.umbrellas.every((u) => u === null)).toBe(true);
  expect((await wgz(page)).audio!.ambience).toBeNull();
});
