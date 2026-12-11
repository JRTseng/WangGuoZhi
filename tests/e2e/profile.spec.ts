import { expect, test, type Page } from '@playwright/test';
import { openLobby, patchSave, tap, waitScene, wgz } from './helpers';

const SHOTS = 'artifacts/screenshots/profile';
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(window.localStorage.getItem('wgz-save')!).state);

async function openProfile(page: Page) {
  await tap(page, (await wgz(page)).lobby!.buttons.account);
  await page.waitForFunction(() => !!window.__WGZ__?.settings?.rects.profile);
  await tap(page, (await wgz(page)).settings!.rects.profile);
  await waitScene(page, 'ProfileScene');
}

const stat = async (page: Page, id: string) =>
  (await wgz(page)).profile!.stats.find((s) => s.id === id)!;

test('城主名片：從設定面板進來，十二格戰績排在畫面裡，返回回主頁', async ({ page }) => {
  await openLobby(page, '?fast=1');
  await tap(page, (await wgz(page)).lobby!.buttons.account);
  await page.waitForFunction(() => !!window.__WGZ__?.settings?.rects.profile);
  const btn = (await wgz(page)).settings!.rects.profile;
  expect(btn.height).toBeGreaterThanOrEqual(44);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/profile-settings.png` });
  await tap(page, btn);
  await waitScene(page, 'ProfileScene');

  const p = (await wgz(page)).profile!;
  expect(p).toMatchObject({ name: '無名城主', named: false });
  expect(p.stats).toHaveLength(12);
  expect(p.rename.height).toBeGreaterThanOrEqual(44);
  for (const r of [p.card, p.rename, ...p.stats.map((s) => s.rect)]) {
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.y).toBeGreaterThanOrEqual(56);
    expect(r.x + r.width).toBeLessThanOrEqual(844);
    expect(r.y + r.height).toBeLessThanOrEqual(390);
  }
  // 新存檔：還沒打過、還沒爬塔
  expect((await stat(page, 'stages')).value).toMatch(/^0／\d+ 關$/);
  expect((await stat(page, 'wins')).value).toBe('0 場');
  expect((await stat(page, 'tower')).value).toBe('—');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/profile-new.png` });

  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'LobbyScene');
});

test('城主名片：改名字馬上換、重開還在，清空回到預設名字', async ({ page }) => {
  await openLobby(page, '?fast=1');
  await openProfile(page);
  await tap(page, (await wgz(page)).profile!.rename);
  const prompt = page.locator('#wgz-prompt');
  await expect(prompt).toBeVisible();
  await expect(prompt).toContainText('城主的名字');
  await page.screenshot({ path: `${SHOTS}/profile-rename.png` });
  // 輸入框自己就擋在八個字
  await expect(prompt.locator('input')).toHaveAttribute('maxlength', '8');
  await prompt.locator('input').fill('  阿明城主  ');
  await prompt.locator('button[data-act="ok"]').click();
  await expect(prompt).toHaveCount(0);
  await expect.poll(async () => (await wgz(page)).profile!.name).toBe('阿明城主');
  expect((await wgz(page)).profile!.named).toBe(true);
  expect((await saved(page)).profile).toEqual({ name: '阿明城主' });

  // 取消不會改
  await tap(page, (await wgz(page)).profile!.rename);
  await prompt.locator('input').fill('不要這個');
  await prompt.locator('button[data-act="cancel"]').click();
  await expect(prompt).toHaveCount(0);
  expect((await wgz(page)).profile!.name).toBe('阿明城主');

  // 重新整理還在
  await page.reload();
  await waitScene(page, 'LobbyScene');
  await openProfile(page);
  expect((await wgz(page)).profile!.name).toBe('阿明城主');

  // 恢復預設
  await tap(page, (await wgz(page)).profile!.rename);
  await prompt.locator('button[data-act="reset"]').click();
  await expect.poll(async () => (await wgz(page)).profile!.named).toBe(false);
  expect((await wgz(page)).profile!.name).toBe('無名城主');
  expect((await saved(page)).profile).toEqual({ name: '' });
});

test('城主名片：戰績跟著存檔的進度', async ({ page }) => {
  await openLobby(page, '?fast=1');
  const s = await saved(page);
  await patchSave(page, {
    profile: { name: '大耳的好朋友' },
    lord: { level: 23, exp: 800 },
    nextExpeditionNo: 1235,
    quests: { ...s.quests, wins: 1000 },
    gacha: { pulls: 42, sinceSSR: 0 },
    signin: { ...s.signin, count: 9, streak: 3 },
    rats: { ...s.rats, total: 17 },
    tower: { ...s.tower, best: 30 },
  });
  await openProfile(page);
  const p = (await wgz(page)).profile!;
  expect(p.name).toBe('大耳的好朋友');
  expect((await stat(page, 'wins')).value).toBe('1,000 場');
  expect((await stat(page, 'wins')).note).toBe('出征 1,234 場');
  expect((await stat(page, 'pulls')).value).toBe('42 次');
  expect((await stat(page, 'signin')).value).toBe('9 天');
  expect((await stat(page, 'rats')).value).toBe('17 波');
  expect((await stat(page, 'tower')).value).toBe('第 30 層');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/profile-played.png` });
});
