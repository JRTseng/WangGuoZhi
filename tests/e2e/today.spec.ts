import { expect, test, type Page } from '@playwright/test';
import { openLobby, patchSave, tap, waitScene, wgz } from './helpers';

const SHOTS = 'artifacts/screenshots/today';
const W = 844;
const GUIDE_DONE = {
  claimed: ['win', 'recruit', 'team', 'drill', 'gear', 'pet', 'quest', 'signin', 'boss'],
};
const today = async (page: Page) => (await wgz(page)).lobby!.today;
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(window.localStorage.getItem('wgz-save')!).state);
/** 現在是哪個遊戲日（05:00 換日），和遊戲裡的算法一樣 */
const dayKey = (page: Page) =>
  page.evaluate(() =>
    new Date(Date.now() - new Date().getTimezoneOffset() * 60_000 - 5 * 3_600_000)
      .toISOString()
      .slice(0, 10),
  );
/** 新開的視窗要等下一格畫面才點得到 */
const nextFrame = (page: Page) =>
  page.evaluate(
    () =>
      new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))),
  );

test('今日行程：新手指引帶完以後，橫幅帶去做今天還沒做的事，點左邊開清單', async ({ page }) => {
  await openLobby(page);
  // 指引還沒帶完：沒有今日行程
  expect(await today(page)).toBeNull();
  await patchSave(page, { guide: GUIDE_DONE });
  expect((await wgz(page)).lobby!.guide).toBeNull();
  const t = (await today(page))!;
  expect(t).toMatchObject({
    done: 0,
    total: 7,
    complete: false,
    next: 'signin',
    label: '今日 0／7　到「獎勵」簽到',
    action: '前往 ›',
    panel: null,
  });
  // 橫幅在畫面內，不蓋到主頁其他按鈕
  expect(t.rect.x + t.rect.width).toBeLessThanOrEqual(W);
  const b = (await wgz(page)).lobby!.buttons;
  for (const [key, r] of Object.entries(b)) {
    const apart =
      r.x >= t.rect.x + t.rect.width ||
      t.rect.x >= r.x + r.width ||
      r.y >= t.rect.y + t.rect.height ||
      t.rect.y >= r.y + r.height;
    expect(apart, key).toBe(true);
  }
  // 要去的「獎勵」外面有一圈
  expect(t.ring).toEqual(b.reward);
  await page.screenshot({ path: `${SHOTS}/today-banner.png` });

  // 點右邊「前往」直接去簽到
  await tap(page, t.go);
  await waitScene(page, 'SigninScene');
  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'LobbyScene');

  // 點左邊打開清單
  await tap(page, t.rect, 0.2);
  await page.waitForFunction(() => !!window.__WGZ__?.lobby?.today?.panel);
  await nextFrame(page);
  let panel = (await today(page))!.panel!;
  expect(panel.rows.map((r) => r.id)).toEqual([
    'signin',
    'pet',
    'gift',
    'frisbee',
    'dig',
    'match',
    'quest',
  ]);
  for (const r of panel.rows) {
    expect(r.done, r.id).toBe(false);
    expect(r.go, r.id).not.toBeNull();
  }
  await page.screenshot({ path: `${SHOTS}/today-list.png` });

  // 右上角關得掉
  await tap(page, panel.close);
  await page.waitForFunction(() => window.__WGZ__?.lobby?.today?.panel === null);

  // 清單上點小遊戲的「前往」直接開那個小遊戲，按返回回主頁
  await tap(page, t.rect, 0.2);
  await page.waitForFunction(() => !!window.__WGZ__?.lobby?.today?.panel);
  await nextFrame(page);
  panel = (await today(page))!.panel!;
  await tap(page, panel.rows.find((r) => r.id === 'dig')!.go!);
  await waitScene(page, 'DigScene');
  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'LobbyScene');
});

test('今日行程：摸摸在主頁就能做，做完一件橫幅換下一件', async ({ page }) => {
  await openLobby(page);
  const day = await dayKey(page);
  await patchSave(page, { guide: GUIDE_DONE, signin: { day, streak: 1 } });
  let t = (await today(page))!;
  expect(t).toMatchObject({ done: 1, next: 'pet', action: '怎麼做' });
  const hit = (await wgz(page)).lobby!.bond!.hit;
  expect(t.ring).toEqual(hit);
  // 點「怎麼做」只跳說明，不換畫面
  await tap(page, t.go);
  expect((await wgz(page)).scene).toBe('LobbyScene');

  await tap(page, hit);
  await page.waitForFunction(() => window.__WGZ__?.lobby?.today?.next === 'gift');
  t = (await today(page))!;
  expect(t).toMatchObject({ done: 2, label: '今日 2／7　到「商城」領每日禮物' });
  expect(t.ring).toEqual((await wgz(page)).lobby!.buttons.shop);
  await page.screenshot({ path: `${SHOTS}/today-next.png` });

  // 清單上做完的打勾
  await tap(page, t.rect, 0.2);
  await page.waitForFunction(() => !!window.__WGZ__?.lobby?.today?.panel);
  const rows = (await today(page))!.panel!.rows;
  expect(rows.filter((r) => r.done).map((r) => r.id)).toEqual(['signin', 'pet']);
  expect(rows[0].go).toBeNull();
  await page.screenshot({ path: `${SHOTS}/today-list-partial.png` });
});

test('今日行程：全部做完領禮物，橫幅收起來到隔天', async ({ page }) => {
  await openLobby(page);
  const day = await dayKey(page);
  // 先進出一次組隊畫面，確定存檔寫出來了
  await tap(page, (await wgz(page)).lobby!.buttons.team);
  await waitScene(page, 'TeamScene');
  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'LobbyScene');
  const st = await saved(page);
  await patchSave(page, {
    guide: GUIDE_DONE,
    signin: { day, streak: 1 },
    bond: { ...st.bond, day, petted: [st.owned[0]] },
    mall: { day, bought: [1, 0, 0, 0, 0, 0] },
    frisbee: { ...st.frisbee, day },
    dig: { ...st.dig, day },
    match: { ...st.match, day },
    daily: { ...st.daily, day },
    quests: { ...st.quests, daily: { counts: {}, claimed: ['daily-all'] } },
  });
  const t = (await today(page))!;
  expect(t).toMatchObject({
    done: 7,
    total: 7,
    complete: true,
    next: null,
    label: '今日行程完成！糧草 300・骨頭幣 20',
    action: '領取',
    ring: null,
  });
  await page.screenshot({ path: `${SHOTS}/today-complete.png` });
  const before = (await wgz(page)).resources!;
  await tap(page, t.rect);
  await page.waitForFunction(() => window.__WGZ__?.lobby?.today === null);
  await page.waitForFunction(
    (r) =>
      window.__WGZ__?.resources?.food === r.food + 300 &&
      window.__WGZ__?.resources?.bones === r.bones + 20,
    before,
  );
  await page.screenshot({ path: `${SHOTS}/today-claimed.png` });

  // 重新整理後今天不會再出現
  await page.reload();
  await waitScene(page, 'LobbyScene');
  expect(await today(page)).toBeNull();
  expect((await saved(page)).today.claimed).toBe(day);
});
