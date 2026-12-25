import { expect, test } from '@playwright/test';
import {
  battleFromMap,
  enableSkipBattle,
  openLobby,
  patchSave,
  tap,
  waitScene,
  wgz,
} from './helpers';

const SHOTS = 'artifacts/screenshots/landscape';

test('T070 關卡星星：打贏照倒下幾位給星、新的星送骨頭幣，地圖與關卡面板看得到', async ({
  page,
}) => {
  await openLobby(page, '?fast=1&seed=3');
  await enableSkipBattle(page);
  const before = (await wgz(page)).resources!;

  // 地圖：還沒打過，本章 0 顆
  await tap(page, (await wgz(page)).lobby!.buttons.expedition);
  await waitScene(page, 'CampaignScene');
  expect((await wgz(page)).map!.nodes.map((n) => n.stars)).toEqual([0, 0, 0, 0, 0]);

  // 打第一關：結算有評價，新的星每顆骨頭幣 +5
  await battleFromMap(page, 0);
  await page.waitForFunction(() => !!window.__WGZ__?.result);
  let s = await wgz(page);
  expect(s.result).toMatchObject({ win: true });
  const got = s.stageStars!;
  expect(got.stars).toBeGreaterThanOrEqual(1);
  expect(got).toEqual({
    stars: got.stars,
    best: got.stars,
    fresh: got.stars,
    bones: got.stars * 5,
  });
  expect(s.resources!.bones).toBe(before.bones + s.result!.bones + got.bones);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/stars-result.png` });

  // 關掉結算 → 劇情 → 主頁 → 地圖：第一關掛著星星
  await tap(page, { x: 0, y: 380, width: 844, height: 6 });
  await waitScene(page, 'StoryScene');
  await tap(page, (await wgz(page)).story!.skip!);
  await waitScene(page, 'LobbyScene');
  await tap(page, (await wgz(page)).lobby!.buttons.expedition);
  await waitScene(page, 'CampaignScene');
  s = await wgz(page);
  expect(s.map!.nodes[0]).toMatchObject({ state: 'cleared', stars: got.stars });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/stars-map.png` });

  // 關卡面板寫著拿過最好的評價
  await tap(page, s.map!.nodes[0]);
  await page.waitForFunction(() => !!window.__WGZ__?.map?.stagePanel);
  expect((await wgz(page)).map!.stagePanel!.stars).toBe(got.stars);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/stars-stage-panel.png` });
});

test('T070 關卡星星：星星上線前就通關的關卡顯示一星，整章的合計照存檔算', async ({ page }) => {
  await openLobby(page, '?fast=1&seed=3');
  await patchSave(page, {
    cleared: ['luoyepo-1', 'luoyepo-2', 'luoyepo-3', 'luoyepo-4', 'luoyepo-5'],
    seenStories: ['prologue', 'ch1-first', 'ch1-boss'],
    stageStars: { 'luoyepo-1': 3, 'luoyepo-2': 2, 'luoyepo-5': 3, 'no-such': 3 },
  });
  await tap(page, (await wgz(page)).lobby!.buttons.expedition);
  await waitScene(page, 'CampaignScene');
  // 全部打過時預設停在第二章；切回第一章
  let map = (await wgz(page)).map!;
  await tap(page, map.chapters[0]);
  await page.waitForFunction(() => window.__WGZ__?.map?.chapter === 0);
  map = (await wgz(page)).map!;
  expect(map.nodes.map((n) => n.stars)).toEqual([3, 2, 1, 1, 3]);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/stars-map-chapter.png` });

  // 頭目關的面板：三星達成
  await tap(page, map.nodes[4]);
  await page.waitForFunction(() => !!window.__WGZ__?.map?.stagePanel);
  expect((await wgz(page)).map!.stagePanel!.stars).toBe(3);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/stars-boss-panel.png` });
});

test('T071 星星寶箱：整章星星集到 5／10／15 顆開寶箱，一次開完、只能開一次', async ({ page }) => {
  await openLobby(page, '?fast=1&seed=3');
  await patchSave(page, {
    cleared: ['luoyepo-1', 'luoyepo-2', 'luoyepo-3', 'luoyepo-4', 'luoyepo-5'],
    seenStories: ['prologue', 'ch1-first', 'ch1-boss'],
    stageStars: {
      'luoyepo-1': 3,
      'luoyepo-2': 3,
      'luoyepo-3': 2,
      'luoyepo-4': 2,
      'luoyepo-5': 1,
    },
  });
  await tap(page, (await wgz(page)).lobby!.buttons.expedition);
  await waitScene(page, 'CampaignScene');
  // 預設停在第二章：還沒有星星，按鈕寫下一個寶箱要幾顆；第一章的分頁亮紅點
  let map = (await wgz(page)).map!;
  const before = (await wgz(page)).resources!;
  expect(map.chapter).toBe(1);
  expect(map.chest).toMatchObject({ claimable: 0, claimed: 0 });
  expect(map.chest!.label).toContain('寶箱 ★5');
  await tap(page, map.chest!);
  await page.waitForFunction(() => !!window.__WGZ__?.map?.chest?.toast);
  expect((await wgz(page)).map!.chest!.toast).toBe('再拿 5 顆星就能開寶箱（糧草 300）');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/chest-hint.png` });

  // 第一章 11 顆：可以開兩個
  await tap(page, map.chapters[0]);
  await page.waitForFunction(() => window.__WGZ__?.map?.chapter === 0);
  map = (await wgz(page)).map!;
  expect(map.chest).toMatchObject({ claimable: 2, claimed: 0 });
  expect(map.chest!.label).toBe('本章 ★ 11／15・開寶箱 ×2');
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/chest-ready.png` });

  await tap(page, map.chest!);
  await page.waitForFunction(() => window.__WGZ__?.map?.chest?.claimed === 2);
  let s = await wgz(page);
  expect(s.map!.chest).toMatchObject({
    claimable: 0,
    label: '本章 ★ 11／15・寶箱 ★15',
    toast: '打開星星寶箱 ×2：糧草 300、骨頭幣 30',
  });
  expect(s.resources).toMatchObject({ food: before.food + 300, bones: before.bones + 30 });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/chest-opened.png` });

  // 再點一次不會再送
  await tap(page, s.map!.chest!);
  await page.waitForFunction(() => window.__WGZ__?.map?.chest?.toast.startsWith('再拿'));
  s = await wgz(page);
  expect(s.map!.chest!.toast).toBe('再拿 4 顆星就能開寶箱（糧草 500、骨頭幣 60）');
  expect(s.resources).toMatchObject({ food: before.food + 300, bones: before.bones + 30 });
});

test('T074 三星掃蕩：三星的關卡按「掃蕩」連打五場、跳合計，沒三星的沒有這顆按鈕', async ({
  page,
}) => {
  // 體力與每日次數照線上現在的設定先不限，所以打滿五場
  await openLobby(page, '?fast=1&seed=3&limits=0');
  await patchSave(page, {
    cleared: ['luoyepo-1', 'luoyepo-2'],
    seenStories: ['prologue', 'ch1-first'],
    stageStars: { 'luoyepo-1': 3, 'luoyepo-2': 2 },
  });
  const before = (await wgz(page)).resources!;
  await tap(page, (await wgz(page)).lobby!.buttons.expedition);
  await waitScene(page, 'CampaignScene');
  let map = (await wgz(page)).map!;

  // 兩星的關卡：沒有掃蕩按鈕
  await tap(page, map.nodes[1]);
  await page.waitForFunction(() => window.__WGZ__?.map?.stagePanel?.stageId === 'luoyepo-2');
  expect((await wgz(page)).map!.stagePanel!.sweep).toBeNull();
  await tap(page, { x: 2, y: 2, width: 6, height: 6 });
  await page.waitForFunction(() => !window.__WGZ__?.map?.stagePanel);

  // 三星的關卡：開戰按鈕右邊多一顆「掃蕩 ×5」
  await tap(page, map.nodes[0]);
  await page.waitForFunction(() => window.__WGZ__?.map?.stagePanel?.stageId === 'luoyepo-1');
  const panel = (await wgz(page)).map!.stagePanel!;
  expect(panel.sweep).not.toBeNull();
  expect(panel.sweep!.x).toBeGreaterThan(panel.go.x + panel.go.width);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/sweep-panel.png` });

  // 按下去：不進戰鬥畫面，直接跳合計，資源入袋
  await tap(page, panel.sweep!);
  await page.waitForFunction(() => !!window.__WGZ__?.map?.sweepSummary);
  const s = await wgz(page);
  const sum = s.map!.sweepSummary!;
  expect(s.scene).toBe('CampaignScene');
  expect(sum).toMatchObject({ stageId: 'luoyepo-1', runs: 5 });
  expect(sum.wins).toBeGreaterThan(0);
  expect(sum.lines[0]).toBe(`共 5 場・勝 ${sum.wins}・敗 ${5 - sum.wins}`);
  expect(sum.food).toBeGreaterThan(0);
  expect(s.resources).toEqual({ food: before.food + sum.food, bones: before.bones + sum.bones });
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${SHOTS}/sweep-summary.png` });

  // 點一下關掉，回到地圖
  await tap(page, sum);
  await page.waitForFunction(() => !window.__WGZ__?.map?.sweepSummary);
  map = (await wgz(page)).map!;
  expect(map.nodes[0]).toMatchObject({ state: 'cleared', stars: 3 });
  expect((await wgz(page)).resources).toEqual(s.resources);
});
