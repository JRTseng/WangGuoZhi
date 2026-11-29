import { expect, test, type Page } from '@playwright/test';
import { PET_LINES } from '../../src/data/petLines';
import { openLobby, patchSave, tap, waitScene, wgz } from './helpers';

const SHOTS = 'artifacts/screenshots/petlines';
const bond = async (page: Page) => (await wgz(page)).lobby!.bond!;
const home = async (page: Page) => (await wgz(page)).home!;

/** 摸主頁角色一下，等泡泡換成新的一句 */
async function pet(page: Page, prev: string): Promise<string> {
  await tap(page, (await bond(page)).hit);
  await page.waitForFunction(
    (p) => !!window.__WGZ__?.lobby?.bond?.line && window.__WGZ__.lobby.bond.line !== p,
    prev,
  );
  return (await bond(page)).line;
}

test('悄悄話：主頁第一下說牠自己的話，之後和共用的話輪流；好感度高了換一句（T048）', async ({
  page,
}) => {
  await openLobby(page, '?fast=1');
  const dogId = (await wgz(page)).lobby!.dogId;
  const [shy, , close] = PET_LINES[dogId];

  // 剛認識：第一下是牠自己的話，第二下是大家共用的，第三下又回到自己的
  const first = await pet(page, '');
  expect(first).toBe(shy);
  await page.screenshot({ path: `${SHOTS}/petline-shy.png` });
  const second = await pet(page, first);
  expect(Object.values(PET_LINES).flat()).not.toContain(second);
  expect(await pet(page, second)).toBe(shy);

  // 好感度 ♥7 以上：換成最親的那一句
  await patchSave(page, { bond: { points: { [dogId]: 300 }, day: '', petted: [] } });
  expect((await bond(page)).level).toBe(7);
  expect(await pet(page, '')).toBe(close);
  await page.screenshot({ path: `${SHOTS}/petline-close.png` });
});

test('悄悄話：喵國的角色也有自己的話；「我的家」點角色一樣先說自己的（T048）', async ({ page }) => {
  await openLobby(page, '?fast=1&faction=cat');
  const catId = (await wgz(page)).lobby!.dogId;
  expect(await pet(page, '')).toBe(PET_LINES[catId][0]);
  await page.screenshot({ path: `${SHOTS}/petline-cat.png` });

  await tap(page, (await wgz(page)).lobby!.buttons.home);
  await waitScene(page, 'HomeScene');
  for (let i = 0; i < 40 && !(await home(page)).card; i += 1) {
    const pets = (await home(page)).pets;
    await tap(page, pets.find((x) => !x.moving) ?? pets[0], 0.5, 0.45);
    await page
      .waitForFunction(() => !!window.__WGZ__?.home?.card, null, { timeout: 700 })
      .catch(() => undefined);
  }
  const card = (await home(page)).card!;
  expect(card.line).toBe(PET_LINES[card.dogId][card.level >= 7 ? 2 : card.level >= 3 ? 1 : 0]);
  await page.screenshot({ path: `${SHOTS}/petline-home.png` });
});
