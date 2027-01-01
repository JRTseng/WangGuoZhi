import { expect, test, type Page } from '@playwright/test';
import { openLobby, tap, waitScene, wgz } from './helpers';

const SHOTS = 'artifacts/screenshots/landscape';

async function openTeam(page: Page) {
  await tap(page, (await wgz(page)).lobby!.buttons.team);
  await waitScene(page, 'TeamScene');
}

const ready = (page: Page) =>
  page.waitForFunction(
    () => window.__WGZ__?.team3d === 'ready' && window.__WGZ__?.picker?.glass === true,
    null,
    { timeout: 240_000 },
  );

test('T085 選隊伍 3D 背景：預設（自動化測試）不開，team3d=1 會畫好，組隊與出征選隊伍照舊能點', async ({
  page,
}) => {
  test.slow();
  // 自動化測試預設不開 3D 背景，九宮格照舊不透明
  await openLobby(page);
  await openTeam(page);
  expect((await wgz(page)).team3d).toBe('off');
  expect((await wgz(page)).picker!.glass).toBe(false);

  // 用 team3d=1 打開：後面是點兵場，九宮格變半透明
  await openLobby(page, '?team3d=1&limits=0');
  await openTeam(page);
  await ready(page);
  await page.screenshot({ path: `${SHOTS}/team3d-team.png` });

  // 照舊能編隊：點九宮格上的夥伴移出隊伍，再按自動編隊排回來
  let p = (await wgz(page)).picker!;
  const before = p.slots.filter((s) => s.id).length;
  expect(before).toBeGreaterThan(0);
  await tap(
    page,
    p.slots.find((s) => s.id)!,
  );
  await page.waitForFunction(
    (n) => window.__WGZ__!.picker!.slots.filter((s) => s.id).length === n - 1,
    before,
  );
  await tap(page, (await wgz(page)).picker!.autoButton);
  await page.waitForFunction(
    (n) => window.__WGZ__!.picker!.slots.filter((s) => s.id).length >= n,
    before,
  );
  p = (await wgz(page)).picker!;
  expect(p.glass).toBe(true);

  // 出征選隊伍也鋪點兵場（九宮格比較矮，草蓆另外排）；選好照舊能開戰
  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'LobbyScene');
  await tap(page, (await wgz(page)).lobby!.buttons.expedition);
  await waitScene(page, 'CampaignScene');
  await tap(page, (await wgz(page)).map!.nodes[0]);
  await page.waitForFunction(() => !!window.__WGZ__?.map?.stagePanel);
  await tap(page, (await wgz(page)).map!.stagePanel!.go);
  await waitScene(page, 'ExpeditionScene');
  await ready(page);
  await page.screenshot({ path: `${SHOTS}/team3d-expedition.png` });
  await tap(page, (await wgz(page)).expeditionPanel!.confirmButton!);
  await waitScene(page, 'BattleScene');
});
