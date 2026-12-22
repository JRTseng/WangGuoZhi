import { expect, test } from '@playwright/test';
import { REGIONS } from '../../src/data/regions';
import { openLobby, openMinigame, patchSave, startBattle, tap, waitScene, wgz } from './helpers';

const SHOTS = 'artifacts/screenshots/landscape';
const audio = async (page: Parameters<typeof wgz>[0]) => (await wgz(page)).audio!;

test('T016 音樂與音效：第一次操作後才出聲，進戰鬥換曲，設定的開關馬上生效', async ({ page }) => {
  await openLobby(page, '?fast=1');
  // 還沒操作過：知道要播主頁那首，但瀏覽器還不讓出聲
  let a = await audio(page);
  expect(a.wanted).toBe('lobby');
  expect(a.unlocked).toBe(false);
  expect(a.playing).toBeNull();

  // 點一下（開設定）就解鎖，按鈕有點按音效
  await tap(page, (await wgz(page)).lobby!.buttons.account);
  await page.waitForFunction(() => !!window.__WGZ__?.settings);
  await page.waitForFunction(() => window.__WGZ__?.audio?.unlocked === true);
  a = await audio(page);
  expect(a.sfxCount).toBeGreaterThan(0);
  expect(a.lastSfx).toBe('tap');
  // 這台機器的瀏覽器能出聲的話，主頁那首已經開始播
  if (a.running) {
    await page.waitForFunction(() => window.__WGZ__?.audio?.playing === 'lobby');
  }

  // 設定面板有「音樂」「音效」兩個開關，預設都開
  let st = (await wgz(page)).settings!;
  expect(st.values.music).toBe(true);
  expect(st.values.sfx).toBe(true);
  await page.screenshot({ path: `${SHOTS}/audio-settings.png` });

  // 關掉音樂：馬上停（列的中間現在是音量按鈕，T051，所以點左邊的字）
  await tap(page, st.rects.music, 0.2);
  await page.waitForFunction(() => window.__WGZ__?.settings?.values.music === false);
  await page.waitForFunction(() => window.__WGZ__?.audio?.playing === null);

  // 關掉音效：之後怎麼點都不算
  await tap(page, (await wgz(page)).settings!.rects.sfx, 0.2);
  await page.waitForFunction(() => window.__WGZ__?.settings?.values.sfx === false);
  const before = (await audio(page)).sfxCount;
  await tap(page, (await wgz(page)).settings!.rects.push);
  await page.waitForFunction(() => window.__WGZ__?.settings?.values.push === true);
  expect((await audio(page)).sfxCount).toBe(before);

  // 重開遊戲，開關還在
  st = (await wgz(page)).settings!;
  await tap(page, st.rects.close);
  await page.waitForFunction(() => !window.__WGZ__?.settings);
  await page.reload();
  await waitScene(page, 'LobbyScene');
  await tap(page, (await wgz(page)).lobby!.buttons.account);
  await page.waitForFunction(() => !!window.__WGZ__?.settings);
  st = (await wgz(page)).settings!;
  expect(st.values.music).toBe(false);
  expect(st.values.sfx).toBe(false);

  // 都打開，再進戰鬥：換成戰鬥曲，打完有勝利或落敗的音效
  await tap(page, st.rects.music, 0.2);
  await page.waitForFunction(() => window.__WGZ__?.settings?.values.music === true);
  await tap(page, (await wgz(page)).settings!.rects.sfx, 0.2);
  await page.waitForFunction(() => window.__WGZ__?.settings?.values.sfx === true);
  if ((await audio(page)).running) {
    await page.waitForFunction(() => window.__WGZ__?.audio?.playing === 'lobby');
  }
  await tap(page, (await wgz(page)).settings!.rects.close);
  await page.waitForFunction(() => !window.__WGZ__?.settings);

  await startBattle(page, 0);
  await waitScene(page, 'BattleScene');
  await page.waitForFunction(() => window.__WGZ__?.audio?.wanted === 'battle');
  if ((await audio(page)).running) {
    await page.waitForFunction(() => window.__WGZ__?.audio?.playing === 'battle');
  }
  await page.waitForFunction(() => !!window.__WGZ__?.result, undefined, { timeout: 60_000 });
  const end = await wgz(page);
  expect(end.audio!.lastSfx).toBe(end.result!.win ? 'win' : 'lose');
});

test('T051 音量與頭目戰音樂：音樂、音效各有小／中／大，對手有頭目換成頭目曲', async ({ page }) => {
  await openLobby(page, '?fast=1&battle=slow&seed=3');
  // 十章都開放、劇情都看過，才能直接打第十章頭目
  await patchSave(page, {
    cleared: REGIONS.flatMap((r) => r.stages.map((s) => s.id)),
    seenStories: [
      'prologue',
      'ch1-first',
      ...Array.from({ length: 10 }, (_, i) => `ch${i + 1}-boss`),
    ],
  });

  await tap(page, (await wgz(page)).lobby!.buttons.account);
  await page.waitForFunction(() => !!window.__WGZ__?.settings);
  let st = (await wgz(page)).settings!;
  // 預設都是「中」，就是原本的音量
  expect(st.values.musicVolume).toBe(2);
  expect(st.values.sfxVolume).toBe(2);
  expect((await audio(page)).musicGain).toBe(1);
  // 音量按鈕在自己那一列裡面、開關的左邊，沒有超出去
  for (const [row, vol] of [
    ['music', 'musicVolume'],
    ['sfx', 'sfxVolume'],
  ] as const) {
    const r = st.rects[row];
    const v = st.rects[vol];
    expect(v.x).toBeGreaterThan(r.x + 60);
    expect(v.x + v.width).toBeLessThan(r.x + r.width - 64);
    expect(v.y).toBeGreaterThanOrEqual(r.y);
    expect(v.y + v.height).toBeLessThanOrEqual(r.y + r.height);
  }

  // 音樂按一下變「大」，開關沒有跟著被關掉
  await tap(page, st.rects.musicVolume);
  await page.waitForFunction(() => window.__WGZ__?.settings?.values.musicVolume === 3);
  expect((await wgz(page)).settings!.values.music).toBe(true);
  expect((await audio(page)).musicGain).toBeGreaterThan(1);
  // 再按一下繞回「小」
  await tap(page, (await wgz(page)).settings!.rects.musicVolume);
  await page.waitForFunction(() => window.__WGZ__?.settings?.values.musicVolume === 1);
  expect((await audio(page)).musicGain).toBeLessThan(1);

  // 音效按一下變「大」，會響一聲讓人聽現在多大聲
  await tap(page, (await wgz(page)).settings!.rects.sfxVolume);
  await page.waitForFunction(() => window.__WGZ__?.settings?.values.sfxVolume === 3);
  const a = await audio(page);
  expect(a.lastSfx).toBe('equip');
  expect(a.sfxGain).toBeGreaterThan(1);
  expect((await wgz(page)).settings!.values.sfx).toBe(true);
  await page.waitForTimeout(150);
  await page.screenshot({ path: 'artifacts/screenshots/T051/volume-settings.png' });

  // 重開遊戲，音量還在
  await tap(page, (await wgz(page)).settings!.rects.close);
  await page.waitForFunction(() => !window.__WGZ__?.settings);
  await page.reload();
  await waitScene(page, 'LobbyScene');
  await tap(page, (await wgz(page)).lobby!.buttons.account);
  await page.waitForFunction(() => !!window.__WGZ__?.settings);
  st = (await wgz(page)).settings!;
  expect(st.values.musicVolume).toBe(1);
  expect(st.values.sfxVolume).toBe(3);
  await tap(page, st.rects.close);
  await page.waitForFunction(() => !window.__WGZ__?.settings);

  // 打第十章頭目：換成頭目曲；打完回地圖換回主頁那首
  await tap(page, (await wgz(page)).lobby!.buttons.expedition);
  await waitScene(page, 'CampaignScene');
  await tap(page, (await wgz(page)).map!.nodes[4]);
  await page.waitForFunction(() => window.__WGZ__?.map?.stagePanel?.stageId === 'wangdu-5');
  await tap(page, (await wgz(page)).map!.stagePanel!.go);
  await waitScene(page, 'ExpeditionScene');
  await tap(page, (await wgz(page)).expeditionPanel!.confirmButton!);
  await waitScene(page, 'BattleScene');
  await page.waitForFunction(() => window.__WGZ__?.audio?.wanted === 'boss');
  if ((await audio(page)).running) {
    await page.waitForFunction(() => window.__WGZ__?.audio?.playing === 'boss');
  }
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'artifacts/screenshots/T051/boss-battle.png' });
  await tap(page, (await wgz(page)).battle!.skipButton);
  await page.waitForFunction(() => !!window.__WGZ__?.result);
  await page.waitForTimeout(200);
  await tap(page, { x: 0, y: 380, width: 844, height: 6 });
  await waitScene(page, 'CampaignScene');
  expect((await audio(page)).wanted).toBe('lobby');
});

test('T067「我的家」的音樂：進家裡換成〈小窩搖籃〉，屋內庭院都是這首，回主頁換回來，關掉音樂就不播', async ({
  page,
}) => {
  await openLobby(page, '?fast=1&weather=clear');
  expect((await audio(page)).wanted).toBe('lobby');
  await tap(page, (await wgz(page)).lobby!.buttons.home);
  await waitScene(page, 'HomeScene');
  await page.waitForFunction(() => window.__WGZ__?.audio?.wanted === 'home');
  // 這台機器的瀏覽器能出聲的話，真的換成家裡那首
  if ((await audio(page)).running) {
    await page.waitForFunction(() => window.__WGZ__?.audio?.playing === 'home');
  }
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'artifacts/screenshots/T067/home-music.png' });

  // 換到庭院不換曲
  await tap(page, (await wgz(page)).home!.buttons.area);
  await page.waitForFunction(() => window.__WGZ__?.home?.area === 'yard');
  expect((await audio(page)).wanted).toBe('home');

  // 回主頁換回主頁那首
  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'LobbyScene');
  await page.waitForFunction(() => window.__WGZ__?.audio?.wanted === 'lobby');
  if ((await audio(page)).running) {
    await page.waitForFunction(() => window.__WGZ__?.audio?.playing === 'lobby');
  }

  // 設定把音樂關掉：進家裡也不播
  await tap(page, (await wgz(page)).lobby!.buttons.account);
  await page.waitForFunction(() => !!window.__WGZ__?.settings);
  await tap(page, (await wgz(page)).settings!.rects.music, 0.2);
  await page.waitForFunction(() => window.__WGZ__?.settings?.values.music === false);
  await tap(page, (await wgz(page)).settings!.rects.close);
  await page.waitForFunction(() => !window.__WGZ__?.settings);
  await tap(page, (await wgz(page)).lobby!.buttons.home);
  await waitScene(page, 'HomeScene');
  await page.waitForFunction(() => window.__WGZ__?.audio?.wanted === 'home');
  await page.waitForTimeout(300);
  expect((await audio(page)).playing).toBeNull();
});

test('T068 小遊戲的音樂：三個小遊戲都換成〈草地追追〉，回訓練場換回主頁那首', async ({ page }) => {
  test.slow();
  await openLobby(page, '?fast=1&weather=clear');
  expect((await audio(page)).wanted).toBe('lobby');
  await tap(page, (await wgz(page)).lobby!.buttons.train);
  await waitScene(page, 'TrainingScene');
  // 訓練場本身還是主頁那首
  expect((await audio(page)).wanted).toBe('lobby');

  for (const id of ['frisbee', 'dig', 'match'] as const) {
    await openMinigame(page, id);
    await page.waitForFunction(() => window.__WGZ__?.audio?.wanted === 'play');
    // 這台機器的瀏覽器能出聲的話，真的換成小遊戲那首
    if ((await audio(page)).running) {
      await page.waitForFunction(() => window.__WGZ__?.audio?.playing === 'play');
    }
    if (id === 'frisbee') {
      await page.waitForTimeout(600);
      await page.screenshot({ path: 'artifacts/screenshots/T068/minigame-music.png' });
    }
    // 回訓練場換回主頁那首
    await tap(page, (await wgz(page)).backButton!);
    await waitScene(page, 'TrainingScene');
    await page.waitForFunction(() => window.__WGZ__?.audio?.wanted === 'lobby');
  }
});

test('T069 登天塔的音樂：進塔與選隊伍換成〈登天謠〉，開打換頭目曲，回主頁換回來', async ({
  page,
}) => {
  test.slow();
  await openLobby(page, '?fast=1&weather=clear');
  expect((await audio(page)).wanted).toBe('lobby');
  // 還沒開放的登天塔也播這首
  await tap(page, (await wgz(page)).lobby!.buttons.event);
  await waitScene(page, 'TowerScene');
  await page.waitForFunction(() => window.__WGZ__?.audio?.wanted === 'tower');
  await tap(page, (await wgz(page)).backButton!);
  await waitScene(page, 'LobbyScene');
  await page.waitForFunction(() => window.__WGZ__?.audio?.wanted === 'lobby');

  const s = await page.evaluate(() => JSON.parse(window.localStorage.getItem('wgz-save')!).state);
  await patchSave(page, {
    cleared: ['luoyepo-5', 'zhulindu-5', 'xuelingguan-5'],
    settings: { ...s.settings, skipBattle: false },
  });
  await tap(page, (await wgz(page)).lobby!.buttons.event);
  await waitScene(page, 'TowerScene');
  await page.waitForFunction(() => window.__WGZ__?.audio?.wanted === 'tower');
  // 這台機器的瀏覽器能出聲的話，真的換成登天塔那首
  if ((await audio(page)).running) {
    await page.waitForFunction(() => window.__WGZ__?.audio?.playing === 'tower');
  }
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'artifacts/screenshots/T069/tower-music.png' });

  // 挑戰下一層：選隊伍時還是登天塔那首
  await tap(page, (await wgz(page)).tower!.fight!);
  await waitScene(page, 'ExpeditionScene');
  expect((await audio(page)).wanted).toBe('tower');
  // 開打：塔裡每一層都有頭目，換成頭目曲
  await tap(page, (await wgz(page)).expeditionPanel!.confirmButton!);
  await waitScene(page, 'BattleScene');
  await page.waitForFunction(() => window.__WGZ__?.audio?.wanted === 'boss');
});
