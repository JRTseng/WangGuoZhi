import { expect, test, type Page } from '@playwright/test';
import { openLobby, patchSave, tap, waitScene, wgz } from './helpers';

const SHOTS = 'artifacts/screenshots/guide';
const W = 844;
const guide = async (page: Page) => (await wgz(page)).lobby!.guide;
const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(window.localStorage.getItem('wgz-save')!).state);

/** 點橫幅領禮物，等到換成下一步（或全部領完） */
async function claim(page: Page) {
  const before = (await guide(page))!;
  expect(before.done).toBe(true);
  await tap(page, before.rect);
  await page.waitForFunction(
    (i) => window.__WGZ__?.lobby?.guide === null || window.__WGZ__?.lobby?.guide?.index !== i,
    before.index,
  );
}

test('新手指引：橫幅帶去做第一步，做完領禮物換下一步', async ({ page }) => {
  await openLobby(page);
  let g = (await guide(page))!;
  expect(g).toMatchObject({
    index: 0,
    total: 9,
    id: 'win',
    done: false,
    label: '指引 1／9　到「出征」打贏第一場',
    action: '前往 ›',
  });
  // 橫幅在畫面內、夠好按，不蓋到主頁其他按鈕
  expect(g.rect.x + g.rect.width).toBeLessThanOrEqual(W);
  expect(g.rect.height).toBeGreaterThanOrEqual(30);
  const b = (await wgz(page)).lobby!.buttons;
  for (const [key, r] of Object.entries(b)) {
    const apart =
      r.x >= g.rect.x + g.rect.width ||
      g.rect.x >= r.x + r.width ||
      r.y >= g.rect.y + g.rect.height ||
      g.rect.y >= r.y + r.height;
    expect(apart, key).toBe(true);
  }
  // 要去的「出征」外面有一圈
  expect(g.ring).toMatchObject({ x: b.expedition.x, y: b.expedition.y });
  await page.screenshot({ path: `${SHOTS}/guide-new.png` });

  // 點橫幅直接去出征地圖
  await tap(page, g.rect);
  await waitScene(page, 'CampaignScene');
  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'LobbyScene');

  // 打贏第一關以後：橫幅變成可以領
  await patchSave(page, { cleared: ['luoyepo-1'] });
  g = (await guide(page))!;
  expect(g).toMatchObject({
    index: 0,
    done: true,
    label: '完成！糧草 300',
    action: '領取',
    ring: null,
  });
  await page.screenshot({ path: `${SHOTS}/guide-ready.png` });
  const food = (await wgz(page)).resources!.food;
  await claim(page);
  g = (await guide(page))!;
  expect(g).toMatchObject({ index: 1, id: 'recruit', done: false });
  expect(g.ring).toEqual(b.recruit);
  await page.waitForFunction((f) => window.__WGZ__?.resources?.food === f, food + 300);
  expect((await saved(page)).guide.claimed).toEqual(['win']);
  await page.screenshot({ path: `${SHOTS}/guide-next.png` });

  // 下一步帶去召募
  await tap(page, g.rect);
  await waitScene(page, 'RecruitScene');
});

test('新手指引：摸摸那一步在主頁就能做', async ({ page }) => {
  await openLobby(page);
  await patchSave(page, { guide: { claimed: ['win', 'recruit', 'team', 'drill', 'gear'] } });
  let g = (await guide(page))!;
  expect(g).toMatchObject({ index: 5, id: 'pet', done: false, action: '怎麼做' });
  const hit = (await wgz(page)).lobby!.bond!.hit;
  expect(g.ring).toEqual(hit);
  await page.screenshot({ path: `${SHOTS}/guide-pet.png` });
  // 點橫幅只跳說明，不換畫面
  await tap(page, g.rect);
  expect((await wgz(page)).scene).toBe('LobbyScene');

  await tap(page, hit);
  await page.waitForFunction(() => window.__WGZ__?.lobby?.guide?.done === true);
  await claim(page);
  g = (await guide(page))!;
  expect(g).toMatchObject({ index: 6, id: 'quest' });
  expect((await saved(page)).guide.claimed).toContain('pet');
});

test('新手指引：每一步都做過的老玩家，點一下一次領完，橫幅就不見', async ({ page }) => {
  await openLobby(page);
  // 先進出一次組隊畫面，確定存檔寫出來了，才讀得到狗的資料
  await tap(page, (await wgz(page)).lobby!.buttons.team);
  await waitScene(page, 'TeamScene');
  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'LobbyScene');
  const st = await saved(page);
  await patchSave(page, {
    cleared: ['luoyepo-1', 'luoyepo-2', 'luoyepo-3', 'luoyepo-4', 'luoyepo-5'],
    gacha: { pulls: 10, sinceSSR: 10 },
    team: ['daer', 'heixuan', 'changxu', 'xiaosuan', 'abai'],
    dogs: { ...st.dogs, daer: { ...st.dogs.daer, drillAttack: 1 } },
    gear: { 'bib-douzhezou': 1 },
    equipped: { daer: { clothes: 'bib-douzhezou' } },
    bond: { ...st.bond, heard: { daer: 1 } },
    quests: { ...st.quests, claimed: ['main-luoyepo-mid'] },
    signin: { ...st.signin, day: '2026-01-01', streak: 1 },
  });
  const g = (await guide(page))!;
  expect(g).toMatchObject({ index: 0, done: true });
  const before = (await wgz(page)).resources!;
  await claim(page);
  expect(await guide(page)).toBeNull();
  await page.waitForFunction(
    (r) =>
      window.__WGZ__?.resources?.food === r.food + 1900 &&
      window.__WGZ__?.resources?.bones === r.bones + 190,
    before,
  );
  await page.screenshot({ path: `${SHOTS}/guide-finished.png` });

  // 重新整理後也不會再出現
  await page.reload();
  await waitScene(page, 'LobbyScene');
  expect(await guide(page)).toBeNull();
  expect((await saved(page)).guide.claimed).toHaveLength(9);
});
