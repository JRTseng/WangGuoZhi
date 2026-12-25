import { expect, test, type Page } from '@playwright/test';
import { tap, waitScene, wgz } from './helpers';

const SHOTS = 'artifacts/screenshots/landscape';

async function openPlaza(page: Page, query = '') {
  await page.goto(`/?plaza=1${query}`);
  await waitScene(page, 'PlazaScene');
  await page.waitForFunction(() => (window.__WGZ__?.plaza?.actors.length ?? 0) === 5);
}

const plaza = async (page: Page) => (await wgz(page)).plaza!;

test('T072 廣場：網址 ?plaza=1 進得來，五隻狗將都在畫面裡', async ({ page }) => {
  await openPlaza(page, '&motion=0');
  const p = await plaza(page);
  expect(p.actors.map((a) => a.id)).toEqual(['daer', 'heixuan', 'changxu', 'xiaosuan', 'abai']);
  for (const a of p.actors) {
    expect(a.rect.x).toBeGreaterThanOrEqual(0);
    expect(a.rect.x + a.rect.width).toBeLessThanOrEqual(844);
    expect(a.rect.y + a.rect.height).toBeLessThanOrEqual(390);
  }
  // 還沒有插畫：場景與角色都是替身
  expect(p.layers.every((l) => l.art === 'standin')).toBe(true);
  expect(p.motion).toBe(false);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/plaza.png` });
});

test('T072 廣場：點狗會停下來打招呼、冒出泡泡，連點換下一句，約 4 秒後恢復', async ({ page }) => {
  await openPlaza(page, '&motion=0');
  const first = (await plaza(page)).actors[0];
  await tap(page, first.rect);
  await page.waitForFunction(() => window.__WGZ__?.plaza?.actors[0].mode === 'greet');
  let a = (await plaza(page)).actors[0];
  expect(a.line).toBe('汪！我是大耳，一起結義吧！');
  expect(a.bubble!.x).toBeGreaterThanOrEqual(8);
  expect(a.bubble!.x + a.bubble!.width).toBeLessThanOrEqual(844 - 8);
  await page.screenshot({ path: `${SHOTS}/plaza-greet.png` });

  // 連點：換下一句，泡泡還是只有一個
  await tap(page, first.rect);
  await page.waitForFunction(
    () => window.__WGZ__?.plaza?.actors[0].line === '慢慢來，大家都跟上了嗎？',
  );
  await tap(page, first.rect);
  await page.waitForFunction(
    () => window.__WGZ__?.plaza?.actors[0].line === '汪！我是大耳，一起結義吧！',
  );
  // 其他狗不受影響
  expect((await plaza(page)).actors.slice(1).every((x) => x.line === null)).toBe(true);

  await page.waitForFunction(() => window.__WGZ__?.plaza?.actors[0].mode === 'rest', undefined, {
    timeout: 30000,
  });
  a = (await plaza(page)).actors[0];
  expect(a.line).toBeNull();
  expect(a.bubble).toBeNull();
});

test('T072 廣場：左右拖曳各層移動幅度不同，放手慢慢回正；拖曳不會觸發打招呼', async ({ page }) => {
  await openPlaza(page, '&motion=0');
  const box = (await page.locator('canvas').boundingBox())!;
  const from = (await plaza(page)).actors[2].rect;
  const x0 = box.x + from.x + from.width / 2;
  const y0 = box.y + from.y + from.height / 2;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x0 - 90, y0, { steps: 6 });
  await page.waitForFunction(() => window.__WGZ__?.plaza?.dragging === true);
  const p = await plaza(page);
  expect(p.pan).toBeCloseTo(-90, 0);
  const shift = Object.fromEntries(p.layers.map((l) => [l.name, l.x]));
  // 往左拖：越近的層往左移越多
  expect(shift.front).toBeLessThan(shift.mid);
  expect(shift.mid).toBeLessThan(shift.hall);
  expect(shift.hall).toBeLessThan(shift.sky);
  await page.screenshot({ path: `${SHOTS}/plaza-drag.png` });
  await page.mouse.up();
  await page.waitForFunction(() => window.__WGZ__?.plaza?.pan === 0);
  expect((await plaza(page)).actors.every((a) => a.line === null)).toBe(true);
});

test('T072 廣場：合照排成一排，隱藏介面後點一下畫面叫回按鈕，返回回主頁', async ({ page }) => {
  await openPlaza(page, '&motion=0&signin=0&faction=0');
  await tap(page, (await plaza(page)).buttons.photo);
  await page.waitForFunction(
    () =>
      window.__WGZ__?.plaza?.lineup === true &&
      window.__WGZ__.plaza.actors.every((a) => a.mode === 'pose'),
  );
  await page.waitForTimeout(300);
  const p = await plaza(page);
  const xs = p.actors.map((a) => a.foot.x);
  expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  expect(xs[4] - xs[0]).toBeLessThan(600);
  expect(p.actors.every((a) => a.face === 'smile')).toBe(true);

  await tap(page, p.buttons.hide);
  await page.waitForFunction(() => window.__WGZ__?.plaza?.uiHidden === true);
  await page.waitForTimeout(2200);
  await page.screenshot({ path: `${SHOTS}/plaza-photo.png` });
  // 介面藏起來時點一下只叫回按鈕，不會打招呼
  await tap(page, p.actors[2].rect);
  await page.waitForFunction(() => window.__WGZ__?.plaza?.uiHidden === false);
  expect((await plaza(page)).actors.every((a) => a.line === null)).toBe(true);

  await tap(page, p.buttons.photo);
  await page.waitForFunction(() => window.__WGZ__?.plaza?.lineup === false);
  await tap(page, p.buttons.back);
  await page.waitForFunction(() => window.__WGZ__?.scene !== 'PlazaScene');
});

test('T072 廣場：開著動態時狗會自己走動，而且不會走出地面', async ({ page }) => {
  await openPlaza(page);
  expect((await plaza(page)).motion).toBe(true);
  const before = (await plaza(page)).actors.map((a) => a.foot.x);
  await page.waitForFunction(
    (b) => (window.__WGZ__?.plaza?.actors.filter((a, i) => a.foot.x !== b[i]).length ?? 0) >= 2,
    before,
    { timeout: 60000 },
  );
  for (const a of (await plaza(page)).actors) {
    expect(a.foot.x).toBeGreaterThanOrEqual(70);
    expect(a.foot.x).toBeLessThanOrEqual(844 - 70);
    expect(a.scale).toBeGreaterThan(0.8);
    expect(a.scale).toBeLessThanOrEqual(1.001);
  }
});

test('T073 3D 廣場：網址 ?plaza=3d 進得來，拖曳會轉視角，點狗一樣會打招呼，可以切回 2D 版', async ({
  page,
}) => {
  test.slow();
  await page.goto('/?plaza=3d&motion=0');
  await waitScene(page, 'PlazaScene');
  await page.waitForFunction(() => window.__WGZ__?.plaza?.ready === true, undefined, {
    timeout: 60000,
  });
  let p = await plaza(page);
  expect(p.mode).toBe('3d');
  expect(p.view!.yaw).toBeCloseTo(0);
  for (const a of p.actors) {
    expect(a.rect.x).toBeGreaterThanOrEqual(0);
    expect(a.rect.x + a.rect.width).toBeLessThanOrEqual(844);
    expect(a.rect.y + a.rect.height).toBeLessThanOrEqual(390);
  }
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/plaza-3d.png` });

  await tap(page, p.actors[0].rect);
  await page.waitForFunction(
    () => window.__WGZ__?.plaza?.actors[0].line === '汪！我是大耳，一起結義吧！',
  );

  // 往左拖：鏡頭往右繞，放手以後停在那個角度（不回正）
  const box = (await page.locator('canvas').boundingBox())!;
  await page.mouse.move(box.x + 500, box.y + 150);
  await page.mouse.down();
  await page.mouse.move(box.x + 420, box.y + 190, { steps: 6 });
  await page.mouse.up();
  await page.waitForFunction(() => (window.__WGZ__?.plaza?.view?.yaw ?? 0) > 10);
  p = await plaza(page);
  expect(p.view!.yaw).toBeLessThanOrEqual(30);
  expect(p.view!.pitch).toBeGreaterThan(13);
  // 狗跟著場景一起轉：都還在畫面裡
  for (const a of p.actors) {
    expect(a.rect.x + a.rect.width).toBeGreaterThan(0);
    expect(a.rect.x).toBeLessThan(844);
  }
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/plaza-3d-turned.png` });

  await tap(page, p.buttons.mode);
  await page.waitForFunction(() => window.__WGZ__?.plaza?.mode === '2d');
  expect((await plaza(page)).layers.length).toBe(5);
  await tap(page, (await plaza(page)).buttons.mode);
  await page.waitForFunction(
    () => window.__WGZ__?.plaza?.mode === '3d' && window.__WGZ__.plaza.ready === true,
    undefined,
    { timeout: 60000 },
  );
});
