import { expect, test, type Page } from '@playwright/test';
import { openLobby, patchSave, tap, waitScene, wgz } from './helpers';
import { DOGS } from '../../src/data/dogs';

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
  expect((await saved(page)).profile).toMatchObject({ name: '阿明城主', title: '' });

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
  expect((await saved(page)).profile).toMatchObject({ name: '', title: '' });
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

test('自選稱號：新存檔只有城主等級的稱號，沒拿到的點了不會換', async ({ page }) => {
  await openLobby(page, '?fast=1');
  expect((await wgz(page)).lobby!.lord!.title).toBe('小城主');
  await openProfile(page);
  const p = (await wgz(page)).profile!;
  expect(p.title).toBe('小城主');
  expect(p.titles).toBeNull();
  expect(p.titleButton.height).toBeGreaterThanOrEqual(44);
  await tap(page, p.titleButton);
  await page.waitForFunction(() => !!window.__WGZ__?.profile?.titles);
  const t = (await wgz(page)).profile!.titles!;
  expect(t).toMatchObject({ owned: 0, total: 15 });
  expect(t.cells).toHaveLength(16);
  expect(t.cells[0]).toMatchObject({ id: '', unlocked: true, chosen: true });
  expect(t.cells.slice(1).every((c) => !c.unlocked)).toBe(true);
  for (const r of [t.close, ...t.cells.map((c) => c.rect)]) {
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(844);
    expect(r.y + r.height).toBeLessThanOrEqual(390);
    expect(r.height).toBeGreaterThanOrEqual(44);
  }
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/title-new.png` });
  // 還沒拿到的：點了沒反應，視窗還開著
  await tap(page, t.cells[1].rect);
  await page.waitForTimeout(150);
  expect((await wgz(page)).profile!.titles).not.toBeNull();
  expect((await saved(page)).profile.title).toBe('');
  // 關掉
  await tap(page, t.close);
  await expect.poll(async () => (await wgz(page)).profile!.titles).toBeNull();
  expect((await wgz(page)).profile!.title).toBe('小城主');
});

test('自選稱號：拿到的點一下掛上，名片、主頁帳號卡都換，重開還在，可以換回來', async ({ page }) => {
  await openLobby(page, '?fast=1');
  const s = await saved(page);
  await patchSave(page, {
    profile: { name: '阿明城主', title: '' },
    lord: { level: 23, exp: 800 },
    quests: { ...s.quests, wins: 120 },
    tower: { ...s.tower, best: 30 },
    signin: { ...s.signin, count: 14 },
  });
  await openProfile(page);
  expect((await wgz(page)).profile!.title).toBe('太守');
  await tap(page, (await wgz(page)).profile!.titleButton);
  await page.waitForFunction(() => !!window.__WGZ__?.profile?.titles);
  const t = (await wgz(page)).profile!.titles!;
  expect(t.owned).toBe(4);
  const cell = (id: string) => t.cells.find((c) => c.id === id)!;
  expect(cell('win-100')).toMatchObject({ unlocked: true, chosen: false, progress: 100 });
  expect(cell('win-500')).toMatchObject({ unlocked: false, progress: 120, goal: 500 });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/title-picker.png` });

  await tap(page, cell('win-100').rect);
  await expect.poll(async () => (await wgz(page)).profile!.title).toBe('百戰老將');
  expect((await wgz(page)).profile!.titles).toBeNull();
  expect((await saved(page)).profile).toMatchObject({ name: '阿明城主', title: 'win-100' });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/title-card.png` });

  // 再打開：掛著的那格標起來
  await tap(page, (await wgz(page)).profile!.titleButton);
  await page.waitForFunction(() => !!window.__WGZ__?.profile?.titles);
  expect((await wgz(page)).profile!.titles!.cells.filter((c) => c.chosen).map((c) => c.id)).toEqual(
    ['win-100'],
  );
  // 點視窗外面的遮罩也能關
  await tap(page, { x: 2, y: 180, width: 10, height: 30 });
  await expect.poll(async () => (await wgz(page)).profile!.titles).toBeNull();

  // 回主頁：帳號卡跟著換；重新整理還在
  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'LobbyScene');
  expect((await wgz(page)).lobby!.lord!.title).toBe('百戰老將');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/title-lobby.png` });
  await page.reload();
  await waitScene(page, 'LobbyScene');
  expect((await wgz(page)).lobby!.lord!.title).toBe('百戰老將');

  // 換回照城主等級
  await openProfile(page);
  await tap(page, (await wgz(page)).profile!.titleButton);
  await page.waitForFunction(() => !!window.__WGZ__?.profile?.titles);
  await tap(page, (await wgz(page)).profile!.titles!.cells[0].rect);
  await expect.poll(async () => (await wgz(page)).profile!.title).toBe('太守');
  expect((await saved(page)).profile.title).toBe('');
});

test('新稱號通知：回主頁跳通知、一路亮紅點，打開換稱號看過就收掉，不會再跳', async ({ page }) => {
  await openLobby(page, '?fast=1');
  // 新存檔沒有東西要通知
  expect((await wgz(page)).lobby).toMatchObject({ titleFresh: 0, titleToast: '' });
  const s = await saved(page);
  await patchSave(page, { quests: { ...s.quests, wins: 120 } });

  // 主頁：跳通知、帳號卡頭像亮紅點
  const lobby = (await wgz(page)).lobby!;
  expect(lobby.titleFresh).toBe(2);
  // 稱號賀禮（T061）：骨頭幣跟著通知一起入袋
  expect(lobby.titleToast).toBe(
    '拿到新稱號「初出茅廬」「百戰老將」，骨頭幣 +70\n到城主名片「換稱號」掛上',
  );
  expect(lobby.titleGift).toBe(70);
  const after = await saved(page);
  expect(after.resources.bones).toBe(s.resources.bones + 70);
  expect(after.profile).toMatchObject({
    known: ['win-10', 'win-100'],
    fresh: ['win-10', 'win-100'],
    paid: ['win-10', 'win-100'],
  });
  await page.screenshot({ path: `${SHOTS}/notice-lobby.png` });

  // 設定面板的「城主名片」按鈕亮紅點
  await tap(page, lobby.buttons.account);
  await page.waitForFunction(() => !!window.__WGZ__?.settings?.rects.profile);
  expect((await wgz(page)).settings!.profileDot).toBe(true);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/notice-settings.png` });
  await tap(page, (await wgz(page)).settings!.rects.profile);
  await waitScene(page, 'ProfileScene');

  // 名片的「換稱號」亮紅點；打開清單，剛拿到的兩格標「新」
  expect((await wgz(page)).profile!.titleDot).toBe(true);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/notice-card.png` });
  await tap(page, (await wgz(page)).profile!.titleButton);
  await page.waitForFunction(() => !!window.__WGZ__?.profile?.titles);
  const t = (await wgz(page)).profile!.titles!;
  expect(t.cells.filter((c) => c.fresh).map((c) => c.id)).toEqual(['win-10', 'win-100']);
  expect(t.cells.find((c) => c.id === 'win-500')!.bones).toBe(120);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/notice-picker.png` });
  expect((await saved(page)).profile.fresh).toEqual([]);

  // 關掉：紅點收掉，再打開也不標「新」
  await tap(page, t.close);
  await expect.poll(async () => (await wgz(page)).profile!.titles).toBeNull();
  expect((await wgz(page)).profile!.titleDot).toBe(false);
  await tap(page, (await wgz(page)).profile!.titleButton);
  await page.waitForFunction(() => !!window.__WGZ__?.profile?.titles);
  expect((await wgz(page)).profile!.titles!.cells.some((c) => c.fresh)).toBe(false);
  await tap(page, (await wgz(page)).profile!.titles!.close);
  await expect.poll(async () => (await wgz(page)).profile!.titles).toBeNull();

  // 回主頁、重新整理都不會再跳
  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'LobbyScene');
  expect((await wgz(page)).lobby).toMatchObject({ titleFresh: 0, titleToast: '' });
  await page.reload();
  await waitScene(page, 'LobbyScene');
  expect((await wgz(page)).lobby).toMatchObject({ titleFresh: 0, titleToast: '' });
  await tap(page, (await wgz(page)).lobby!.buttons.account);
  await page.waitForFunction(() => !!window.__WGZ__?.settings?.rects.profile);
  expect((await wgz(page)).settings!.profileDot).toBe(false);
});

test('稱號賀禮與帳號卡：以前通知過的稱號補發骨頭幣一次，帳號卡寫城主名字', async ({ page }) => {
  await openLobby(page, '?fast=1');
  expect((await wgz(page)).lobby!.lord!.name).toBe('無名城主');
  const s = await saved(page);
  // T061 之前的存檔：稱號通知過了，但還沒發過賀禮
  await patchSave(page, {
    quests: { ...s.quests, wins: 120 },
    profile: { name: '阿明城主', title: 'win-100', known: ['win-10', 'win-100'], fresh: [] },
  });
  const lobby = (await wgz(page)).lobby!;
  expect(lobby.lord).toMatchObject({ name: '阿明城主', title: '百戰老將' });
  expect(lobby.titleToast).toBe('補發稱號賀禮，骨頭幣 +70');
  expect(lobby.titleFresh).toBe(0);
  expect((await saved(page)).resources.bones).toBe(s.resources.bones + 70);
  await page.screenshot({ path: `${SHOTS}/gift-lobby.png` });
  // 重新整理不會再發
  await page.reload();
  await waitScene(page, 'LobbyScene');
  expect((await wgz(page)).lobby).toMatchObject({ titleToast: '', titleGift: 0 });
  expect((await saved(page)).resources.bones).toBe(s.resources.bones + 70);
});

test('頭像框：點名片頭像開清單，拿到的換得上、沒拿到的換不了，主頁帳號卡跟著換', async ({
  page,
}) => {
  await openLobby(page, '?fast=1');
  expect((await wgz(page)).lobby!.lord!.frame).toBe('');
  await openProfile(page);
  // 新存檔：只有預設金邊
  let p = (await wgz(page)).profile!;
  expect(p).toMatchObject({ frame: '', frameName: '金邊', frames: null });
  expect(p.frameButton.height).toBeGreaterThanOrEqual(44);
  await tap(page, p.frameButton);
  await page.waitForFunction(() => !!window.__WGZ__?.profile?.frames);
  let f = (await wgz(page)).profile!.frames!;
  expect(f).toMatchObject({ owned: 1, total: 8 });
  expect(f.cells).toHaveLength(8);
  for (const c of f.cells) {
    expect(c.rect.x).toBeGreaterThanOrEqual(0);
    expect(c.rect.y).toBeGreaterThanOrEqual(0);
    expect(c.rect.x + c.rect.width).toBeLessThanOrEqual(844);
    expect(c.rect.y + c.rect.height).toBeLessThanOrEqual(390);
    expect(c.rect.height).toBeGreaterThanOrEqual(44);
  }
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/frame-picker-new.png` });
  // 沒拿到的點了不會換，視窗也不會關
  await tap(page, f.cells.find((c) => c.id === 'crown')!.rect);
  await page.waitForTimeout(150);
  expect((await wgz(page)).profile!.frames).not.toBeNull();
  expect((await saved(page)).profile.frame).toBe('');
  await tap(page, f.close);
  await expect.poll(async () => (await wgz(page)).profile!.frames).toBeNull();

  // 玩到一半的存檔：城主 Lv.32、打贏 250 場、登天塔 60 層
  await openLobby(page, '?fast=1');
  const s = await saved(page);
  await patchSave(page, {
    profile: { ...s.profile, name: '阿明城主' },
    lord: { level: 32, exp: 800 },
    quests: { ...s.quests, wins: 250 },
    tower: { ...s.tower, best: 60 },
  });
  await openProfile(page);
  await tap(page, (await wgz(page)).profile!.frameButton);
  await page.waitForFunction(() => !!window.__WGZ__?.profile?.frames);
  f = (await wgz(page)).profile!.frames!;
  expect(f.owned).toBe(5);
  expect(f.cells.filter((c) => c.unlocked).map((c) => c.id)).toEqual([
    '',
    'bamboo',
    'banner',
    'cloud',
    'star',
  ]);
  expect(f.cells.find((c) => c.id === 'sakura')).toMatchObject({ unlocked: false, goal: 30 });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/frame-picker.png` });

  await tap(page, f.cells.find((c) => c.id === 'star')!.rect);
  await expect.poll(async () => (await wgz(page)).profile!.frame).toBe('star');
  p = (await wgz(page)).profile!;
  expect(p).toMatchObject({ frameName: '星光框', frames: null });
  expect((await saved(page)).profile.frame).toBe('star');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/frame-card.png` });

  // 再打開：用著的那格標起來；點遮罩關掉
  await tap(page, p.frameButton);
  await page.waitForFunction(() => !!window.__WGZ__?.profile?.frames);
  expect((await wgz(page)).profile!.frames!.cells.filter((c) => c.chosen).map((c) => c.id)).toEqual(
    ['star'],
  );
  await tap(page, { x: 2, y: 180, width: 10, height: 30 });
  await expect.poll(async () => (await wgz(page)).profile!.frames).toBeNull();

  // 回主頁：帳號卡的頭像跟著換；重新整理還在
  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'LobbyScene');
  expect((await wgz(page)).lobby!.lord!.frame).toBe('star');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/frame-lobby.png` });
  await page.reload();
  await waitScene(page, 'LobbyScene');
  expect((await wgz(page)).lobby!.lord!.frame).toBe('star');

  // 換回預設金邊
  await openProfile(page);
  await tap(page, (await wgz(page)).profile!.frameButton);
  await page.waitForFunction(() => !!window.__WGZ__?.profile?.frames);
  await tap(page, (await wgz(page)).profile!.frames!.cells[0].rect);
  await expect.poll(async () => (await wgz(page)).profile!.frame).toBe('');
  expect((await saved(page)).profile.frame).toBe('');
});

test('新頭像框通知：回主頁跳通知送骨頭幣、一路亮紅點，打開換頭像框看過就收掉，不會再跳', async ({
  page,
}) => {
  await openLobby(page, '?fast=1');
  // 新存檔沒有東西要通知
  expect((await wgz(page)).lobby).toMatchObject({ frameFresh: 0, frameToast: '', frameGift: 0 });
  const s = await saved(page);
  await patchSave(page, { lord: { level: 12, exp: 0 } });

  // 主頁：跳通知、骨頭幣入袋、帳號卡頭像亮紅點
  const lobby = (await wgz(page)).lobby!;
  expect(lobby.frameFresh).toBe(1);
  expect(lobby.frameToast).toBe('拿到新頭像框「竹葉框」，骨頭幣 +30\n到城主名片點頭像換上');
  expect(lobby.frameGift).toBe(30);
  const after = await saved(page);
  expect(after.resources.bones).toBe(s.resources.bones + 30);
  expect(after.profile).toMatchObject({ frameKnown: ['bamboo'], frameFresh: ['bamboo'] });
  await page.screenshot({ path: `${SHOTS}/frame-notice-lobby.png` });

  // 設定面板的「城主名片」按鈕亮紅點
  await tap(page, lobby.buttons.account);
  await page.waitForFunction(() => !!window.__WGZ__?.settings?.rects.profile);
  expect((await wgz(page)).settings!.profileDot).toBe(true);
  await tap(page, (await wgz(page)).settings!.rects.profile);
  await waitScene(page, 'ProfileScene');

  // 名片的頭像亮紅點（換稱號那顆不亮）；打開清單，剛拿到的那格標「新」
  expect((await wgz(page)).profile).toMatchObject({ frameDot: true, titleDot: false });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/frame-notice-card.png` });
  await tap(page, (await wgz(page)).profile!.frameButton);
  await page.waitForFunction(() => !!window.__WGZ__?.profile?.frames);
  const f = (await wgz(page)).profile!.frames!;
  expect(f.cells.filter((c) => c.fresh).map((c) => c.id)).toEqual(['bamboo']);
  expect(f.cells.find((c) => c.id === 'star')!.bones).toBe(80);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/frame-notice-picker.png` });
  expect((await saved(page)).profile.frameFresh).toEqual([]);

  // 關掉：紅點收掉，再打開也不標「新」
  await tap(page, f.close);
  await expect.poll(async () => (await wgz(page)).profile!.frames).toBeNull();
  expect((await wgz(page)).profile!.frameDot).toBe(false);
  await tap(page, (await wgz(page)).profile!.frameButton);
  await page.waitForFunction(() => !!window.__WGZ__?.profile?.frames);
  expect((await wgz(page)).profile!.frames!.cells.some((c) => c.fresh)).toBe(false);
  await tap(page, (await wgz(page)).profile!.frames!.close);
  await expect.poll(async () => (await wgz(page)).profile!.frames).toBeNull();

  // 回主頁、重新整理都不會再跳，骨頭幣也不會再送
  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'LobbyScene');
  expect((await wgz(page)).lobby).toMatchObject({ frameFresh: 0, frameToast: '', frameGift: 0 });
  await page.reload();
  await waitScene(page, 'LobbyScene');
  expect((await wgz(page)).lobby).toMatchObject({ frameFresh: 0, frameToast: '', frameGift: 0 });
  expect((await saved(page)).resources.bones).toBe(s.resources.bones + 30);
  await tap(page, (await wgz(page)).lobby!.buttons.account);
  await page.waitForFunction(() => !!window.__WGZ__?.settings?.rects.profile);
  expect((await wgz(page)).settings!.profileDot).toBe(false);
});

test('新頭像框通知：同時拿到稱號與頭像框，接成同一則通知，兩邊的骨頭幣都入袋', async ({ page }) => {
  await openLobby(page, '?fast=1');
  const s = await saved(page);
  await patchSave(page, { lord: { level: 10, exp: 0 }, quests: { ...s.quests, wins: 250 } });
  const lobby = (await wgz(page)).lobby!;
  expect(lobby).toMatchObject({ titleFresh: 2, titleGift: 70, frameFresh: 2, frameGift: 90 });
  expect(lobby.frameToast).toContain('拿到新頭像框「竹葉框」「戰旗框」，骨頭幣 +90');
  expect((await saved(page)).resources.bones).toBe(s.resources.bones + 160);
  await page.screenshot({ path: `${SHOTS}/frame-notice-both.png` });
});

const nextFrame = (page: Page) =>
  page.evaluate(
    () =>
      new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))),
  );

async function openAvatars(page: Page) {
  await tap(page, (await wgz(page)).profile!.avatarButton);
  await page.waitForFunction(() => !!window.__WGZ__?.profile?.avatars);
  await nextFrame(page);
  return (await wgz(page)).profile!.avatars!;
}

test('自選頭像：從自己有的夥伴挑一隻，名片與主頁帳號卡都換，主頁夥伴不動，可以換回來', async ({
  page,
}) => {
  await openLobby(page, '?fast=1');
  const lobbyDog = (await wgz(page)).lobby!.dogId;
  expect((await wgz(page)).lobby!.lord!.avatar).toBe(lobbyDog);
  const owned: string[] = (await saved(page)).owned;
  await openProfile(page);
  let p = (await wgz(page)).profile!;
  expect(p).toMatchObject({ avatar: lobbyDog, avatarChosen: '', avatars: null });
  // 名片下面三顆按鈕都夠大、都在名片裡
  for (const r of [p.rename, p.titleButton, p.avatarButton]) {
    expect(r.height).toBeGreaterThanOrEqual(44);
    expect(r.width).toBeGreaterThanOrEqual(44);
    expect(r.x).toBeGreaterThanOrEqual(p.card.x);
    expect(r.x + r.width).toBeLessThanOrEqual(p.card.x + p.card.width);
  }

  // 新存檔：第一格跟著主頁，後面是自己有的夥伴，一頁就放完
  let a = await openAvatars(page);
  expect(a).toMatchObject({ total: owned.length + 1, page: 0, pages: 1, prev: null, next: null });
  // 只有一個陣營的夥伴：沒有篩選那一排
  expect(a).toMatchObject({ filter: 'all', tabs: [] });
  expect(a.cells).toHaveLength(owned.length + 1);
  expect(a.cells[0]).toMatchObject({ id: '', name: '跟著主頁', dogId: lobbyDog, chosen: true });
  expect(
    a.cells
      .slice(1)
      .map((c) => c.id)
      .sort(),
  ).toEqual([...owned].sort());
  for (const c of a.cells) {
    expect(c.rect.x).toBeGreaterThanOrEqual(0);
    expect(c.rect.y).toBeGreaterThanOrEqual(0);
    expect(c.rect.x + c.rect.width).toBeLessThanOrEqual(844);
    expect(c.rect.y + c.rect.height).toBeLessThanOrEqual(390);
    expect(c.rect.width).toBeGreaterThanOrEqual(44);
    expect(c.rect.height).toBeGreaterThanOrEqual(44);
  }
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/avatar-picker-new.png` });

  // 挑一隻不是主頁夥伴的
  const pick = a.cells.find((c) => c.id !== '' && c.id !== lobbyDog)!;
  await tap(page, pick.rect);
  await expect.poll(async () => (await wgz(page)).profile!.avatar).toBe(pick.id);
  p = (await wgz(page)).profile!;
  expect(p).toMatchObject({ avatarChosen: pick.id, avatars: null });
  expect((await saved(page)).profile.avatar).toBe(pick.id);
  expect((await saved(page)).lobbyDogId).toBe(lobbyDog);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/avatar-card.png` });

  // 再打開：用著的那格標起來；點遮罩關掉
  a = await openAvatars(page);
  expect(a.cells.filter((c) => c.chosen).map((c) => c.id)).toEqual([pick.id]);
  await tap(page, { x: 2, y: 180, width: 10, height: 30 });
  await expect.poll(async () => (await wgz(page)).profile!.avatars).toBeNull();

  // 回主頁：帳號卡的頭像換了，主頁站著的還是原本那隻；重新整理還在
  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'LobbyScene');
  expect((await wgz(page)).lobby!).toMatchObject({ dogId: lobbyDog, lord: { avatar: pick.id } });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/avatar-lobby.png` });
  await page.reload();
  await waitScene(page, 'LobbyScene');
  expect((await wgz(page)).lobby!.lord!.avatar).toBe(pick.id);

  // 換回跟著主頁
  await openProfile(page);
  a = await openAvatars(page);
  await tap(page, a.cells[0].rect);
  await expect.poll(async () => (await wgz(page)).profile!.avatarChosen).toBe('');
  expect((await wgz(page)).profile!.avatar).toBe(lobbyDog);
  expect((await saved(page)).profile.avatar).toBe('');
});

test('自選頭像：夥伴多了分頁，翻頁挑得到後面的，再打開先翻到用著的那一頁', async ({ page }) => {
  await openLobby(page, '?fast=1');
  const s = await saved(page);
  const all = DOGS.filter((d) => (d.faction ?? 'dog') === 'dog').map((d) => d.id);
  // 存檔裡掛著其實沒有的夥伴：照主頁夥伴畫
  await patchSave(page, { owned: all, profile: { ...s.profile, avatar: 'nope' } });
  const lobbyDog = (await wgz(page)).lobby!.dogId;
  expect((await wgz(page)).lobby!.lord!.avatar).toBe(lobbyDog);
  await openProfile(page);
  expect((await wgz(page)).profile!).toMatchObject({ avatar: lobbyDog, avatarChosen: '' });

  let a = await openAvatars(page);
  const pages = Math.ceil((all.length + 1) / 24);
  expect(pages).toBeGreaterThan(1);
  expect(a).toMatchObject({ total: all.length + 1, page: 0, pages });
  expect(a.cells).toHaveLength(24);
  expect(a.prev!.height).toBeGreaterThanOrEqual(44);
  expect(a.next!.height).toBeGreaterThanOrEqual(44);
  for (const r of [a.prev!, a.next!, ...a.cells.map((c) => c.rect)]) {
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(844);
    expect(r.y + r.height).toBeLessThanOrEqual(390);
    expect(r.height).toBeGreaterThanOrEqual(44);
  }
  // 格子不會壓到翻頁按鈕
  expect(Math.max(...a.cells.map((c) => c.rect.y + c.rect.height))).toBeLessThanOrEqual(a.prev!.y);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/avatar-picker-pages.png` });

  // 第一頁按「上一頁」不會動
  await tap(page, a.prev!);
  await page.waitForTimeout(150);
  expect((await wgz(page)).profile!.avatars!.page).toBe(0);

  // 翻到最後一頁
  const first = a.cells.map((c) => c.id);
  for (let i = 1; i < pages; i++) {
    await tap(page, (await wgz(page)).profile!.avatars!.next!);
    await expect.poll(async () => (await wgz(page)).profile!.avatars?.page).toBe(i);
    await nextFrame(page);
  }
  a = (await wgz(page)).profile!.avatars!;
  expect(a.cells).toHaveLength(all.length + 1 - 24 * (pages - 1));
  expect(a.cells.some((c) => first.includes(c.id))).toBe(false);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/avatar-picker-last.png` });
  // 最後一頁按「下一頁」不會動
  await tap(page, a.next!);
  await page.waitForTimeout(150);
  expect((await wgz(page)).profile!.avatars!.page).toBe(pages - 1);

  const pick = a.cells[a.cells.length - 1];
  await tap(page, pick.rect);
  await expect.poll(async () => (await wgz(page)).profile!.avatar).toBe(pick.id);
  expect((await saved(page)).profile.avatar).toBe(pick.id);

  // 再打開：直接在用著的那一頁
  a = await openAvatars(page);
  expect(a.page).toBe(pages - 1);
  expect(a.cells.filter((c) => c.chosen).map((c) => c.id)).toEqual([pick.id]);
  await tap(page, a.close);
  await expect.poll(async () => (await wgz(page)).profile!.avatars).toBeNull();
});

test('換頭像的陣營篩選：兩個陣營的夥伴都有才出現，篩了只剩那個陣營，翻頁照篩過的算', async ({
  page,
}) => {
  await openLobby(page, '?fast=1');
  const dogs = DOGS.filter((d) => (d.faction ?? 'dog') === 'dog').map((d) => d.id);
  const cats = DOGS.filter((d) => d.faction === 'cat').map((d) => d.id);
  const own = [...dogs, ...cats.slice(0, 7)];
  await patchSave(page, { owned: own });
  await openProfile(page);

  let a = await openAvatars(page);
  expect(a).toMatchObject({ filter: 'all', total: own.length + 1 });
  expect(a.tabs.map((t) => [t.id, t.label, t.active])).toEqual([
    ['all', `全部 ${own.length}`, true],
    ['dog', `汪國 ${dogs.length}`, false],
    ['cat', '喵國 7', false],
  ]);
  // 三顆都夠大、互相不疊、不壓到關閉鈕與下面的格子
  const top = Math.min(...a.cells.map((c) => c.rect.y));
  a.tabs.forEach((t, i) => {
    expect(t.rect.width).toBeGreaterThanOrEqual(44);
    expect(t.rect.height).toBeGreaterThanOrEqual(44);
    expect(t.rect.y).toBeGreaterThanOrEqual(0);
    expect(t.rect.y + t.rect.height).toBeLessThanOrEqual(top);
    const right = i + 1 < a.tabs.length ? a.tabs[i + 1].rect.x : a.close.x;
    expect(t.rect.x + t.rect.width).toBeLessThanOrEqual(right);
  });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/avatar-filter-all.png` });

  // 只看喵國：一頁放完，第一格「跟著主頁」還在
  await tap(page, a.tabs[2].rect);
  await expect.poll(async () => (await wgz(page)).profile!.avatars?.filter).toBe('cat');
  await nextFrame(page);
  a = (await wgz(page)).profile!.avatars!;
  expect(a).toMatchObject({ total: 8, page: 0, pages: 1, prev: null, next: null });
  expect(a.tabs.map((t) => t.active)).toEqual([false, false, true]);
  expect(a.cells[0]).toMatchObject({ id: '', name: '跟著主頁' });
  expect(
    a.cells
      .slice(1)
      .map((c) => c.id)
      .sort(),
  ).toEqual(cats.slice(0, 7).sort());
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/avatar-filter-cat.png` });

  // 再點同一顆不會動
  await tap(page, a.tabs[2].rect);
  await page.waitForTimeout(150);
  expect((await wgz(page)).profile!.avatars!.filter).toBe('cat');

  // 挑一隻貓當頭像
  const pick = a.cells[a.cells.length - 1];
  await tap(page, pick.rect);
  await expect.poll(async () => (await wgz(page)).profile!.avatar).toBe(pick.id);
  expect((await saved(page)).profile.avatar).toBe(pick.id);

  // 再打開：回到「全部」，先翻到用著的那一頁
  a = await openAvatars(page);
  expect(a.filter).toBe('all');
  expect(a.cells.filter((c) => c.chosen).map((c) => c.id)).toEqual([pick.id]);

  // 只看汪國：用著的是貓，所以沒有一格標著；翻頁照篩過的算，翻頁後篩選還在
  await tap(page, a.tabs[1].rect);
  await expect.poll(async () => (await wgz(page)).profile!.avatars?.filter).toBe('dog');
  await nextFrame(page);
  a = (await wgz(page)).profile!.avatars!;
  const pages = Math.ceil((dogs.length + 1) / 24);
  expect(pages).toBeGreaterThan(1);
  expect(a).toMatchObject({ total: dogs.length + 1, page: 0, pages });
  expect(a.cells.some((c) => c.chosen)).toBe(false);
  expect(a.cells.slice(1).every((c) => dogs.includes(c.id))).toBe(true);
  await tap(page, a.next!);
  await expect.poll(async () => (await wgz(page)).profile!.avatars?.page).toBe(1);
  await nextFrame(page);
  a = (await wgz(page)).profile!.avatars!;
  expect(a.filter).toBe('dog');
  expect(a.cells.every((c) => dogs.includes(c.id))).toBe(true);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/avatar-filter-dog-page2.png` });

  // 回「全部」
  await tap(page, a.tabs[0].rect);
  await expect.poll(async () => (await wgz(page)).profile!.avatars?.filter).toBe('all');
  await nextFrame(page);
  a = (await wgz(page)).profile!.avatars!;
  expect(a).toMatchObject({ total: own.length + 1, page: 0 });
  await tap(page, a.close);
  await expect.poll(async () => (await wgz(page)).profile!.avatars).toBeNull();
});

test('名片存成圖片：按標題列右邊的按鈕下載一張 PNG，圖上沒有按鈕，存完畫面回到原樣', async ({
  page,
}) => {
  await openLobby(page, '?fast=1');
  await patchSave(page, { profile: { name: '阿明城主' }, lord: { level: 23, exp: 800 } });
  await openProfile(page);

  const p = (await wgz(page)).profile!;
  const btn = p.shot.button;
  expect(p.shot).toMatchObject({ count: 0, file: '' });
  expect(btn.width).toBeGreaterThanOrEqual(44);
  expect(btn.height).toBeGreaterThanOrEqual(44);
  expect(btn.x + btn.width).toBeLessThanOrEqual(844);
  expect(btn.y + btn.height).toBeLessThanOrEqual(56);
  // 不壓到左邊的返回
  const back = (await wgz(page)).backButton!;
  expect(btn.x).toBeGreaterThan(back.x + back.width);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/shot-button.png` });

  const [download] = await Promise.all([page.waitForEvent('download'), tap(page, btn)]);
  const name = download.suggestedFilename();
  expect(name).toMatch(/^wangguozhi-card-\d{8}-\d{4}\.png$/);
  await download.saveAs(`${SHOTS}/shot-card.png`);
  await expect.poll(async () => (await wgz(page)).profile!.shot.count).toBe(1);
  const shot = (await wgz(page)).profile!.shot;
  expect(shot).toMatchObject({ file: name, mode: 'download' });
  expect(shot.bytes).toBeGreaterThan(5000);

  // 下載到的真的是一張 PNG，大小是標題列以下整個畫面（測試固定 1 倍：844 x 334）
  const fs = await import('node:fs');
  const buf = fs.readFileSync(`${SHOTS}/shot-card.png`);
  expect(buf.length).toBe(shot.bytes);
  expect([...buf.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  expect(buf.readUInt32BE(16)).toBe(844);
  expect(buf.readUInt32BE(20)).toBe(334);

  // 存完畫面回到原樣：按鈕都還在、還能按
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/shot-saved.png` });
  await tap(page, (await wgz(page)).profile!.avatarButton);
  await page.waitForFunction(() => !!window.__WGZ__?.profile?.avatars);
  // 視窗開著的時候按到「存成圖片」的位置只會把視窗關掉，不會存
  await tap(page, btn);
  await page.waitForFunction(() => !window.__WGZ__?.profile?.avatars);
  await page.waitForTimeout(300);
  expect((await wgz(page)).profile!.shot.count).toBe(1);

  // 再存一次也可以
  const [again] = await Promise.all([page.waitForEvent('download'), tap(page, btn)]);
  expect(again.suggestedFilename()).toMatch(/^wangguozhi-card-/);
  await expect.poll(async () => (await wgz(page)).profile!.shot.count).toBe(2);

  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'LobbyScene');
});
