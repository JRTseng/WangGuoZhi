import { expect, test, type Page } from '@playwright/test';
import { openLobby, patchSave, tap, waitScene, wgz } from './helpers';

const SHOTS = 'artifacts/screenshots/whisper';
const bond = async (page: Page) => (await wgz(page)).lobby!.bond!;
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(window.localStorage.getItem('wgz-save')!).state);

/** 摸主頁角色一下，等泡泡換成新的一句 */
async function pet(page: Page, prev: string): Promise<string> {
  await tap(page, (await bond(page)).hit);
  await page.waitForFunction(
    (p) => !!window.__WGZ__?.lobby?.bond?.line && window.__WGZ__.lobby.bond.line !== p,
    prev,
  );
  return (await bond(page)).line;
}

/** 從主頁進圖鑑、打開某個角色的資料視窗，翻到「悄悄話」那一頁 */
async function openLines(page: Page, dogId: string) {
  await tap(page, (await wgz(page)).lobby!.buttons.codex);
  await waitScene(page, 'CodexScene');
  await tap(
    page,
    (await wgz(page)).codex!.cells.find((x) => x.id === dogId)!,
  );
  await page.waitForFunction((id) => window.__WGZ__?.codex?.panel === id, dogId);
  for (let i = 0; i < 3 && (await wgz(page)).codex!.panelTab !== 'lines'; i += 1) {
    const before = (await wgz(page)).codex!.panelTab;
    await tap(page, (await wgz(page)).codex!.panelTabButton!);
    await page.waitForFunction((b) => window.__WGZ__?.codex?.panelTab !== b, before);
  }
  expect((await wgz(page)).codex!.panelTab).toBe('lines');
}

test('悄悄話收集：摸到牠自己的話就記下來送骨頭幣，資料視窗多一頁看得到（T049）', async ({
  page,
}) => {
  await openLobby(page, '?fast=1');
  const dogId = (await wgz(page)).lobby!.dogId;
  expect((await bond(page)).heard).toBe(0);
  const bones = (await saved(page)).resources.bones as number;

  // 第一下是牠自己的話：記下一句、骨頭幣 +5；再摸兩下（共用的話、同一句自己的話）不會再送
  const first = await pet(page, '');
  expect((await bond(page)).heard).toBe(1);
  await page.screenshot({ path: `${SHOTS}/whisper-new.png` });
  const second = await pet(page, first);
  await pet(page, second);
  expect((await bond(page)).heard).toBe(1);
  await expect
    .poll(async () => (await saved(page)).resources.bones, { timeout: 10_000 })
    .toBe(bones + 5);
  expect((await saved(page)).bond.heard).toEqual({ [dogId]: 1 });

  // 資料視窗「悄悄話」那一頁：記下一句，另外兩句還是問號
  await openLines(page, dogId);
  await page.screenshot({ path: `${SHOTS}/whisper-page-one.png` });
  await tap(page, (await wgz(page)).codex!.panelClose!);
  await page.waitForFunction(() => window.__WGZ__?.codex?.panel === null);
  // 還沒有的角色：那一頁只看到問號
  const other = (await wgz(page)).codex!.cells.find((x) => !x.owned)!;
  await tap(page, other);
  await page.waitForFunction((id) => window.__WGZ__?.codex?.panel === id, other.id);
  expect((await wgz(page)).codex!.panelTab).toBe('lines');
  await page.screenshot({ path: `${SHOTS}/whisper-page-missing.png` });
});

test('悄悄話收集：好感度已經很高的角色，摸一下把前面的話一起補記（T049）', async ({ page }) => {
  await openLobby(page, '?fast=1');
  const dogId = (await wgz(page)).lobby!.dogId;
  await patchSave(page, { bond: { points: { [dogId]: 300 }, day: '', petted: [] } });
  const bones = (await saved(page)).resources.bones as number;
  await pet(page, '');
  expect((await bond(page)).heard).toBe(3);
  await expect
    .poll(async () => (await saved(page)).resources.bones, { timeout: 10_000 })
    .toBe(bones + 15);
  await page.screenshot({ path: `${SHOTS}/whisper-catch-up.png` });
  await openLines(page, dogId);
  await page.screenshot({ path: `${SHOTS}/whisper-page-all.png` });
});
