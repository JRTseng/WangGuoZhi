import { battleBond, bondUpNote } from './bond';
import { wt } from '../data/worldText';
import { DOGS, findDog } from '../data/dogs';
import { BACKGROUNDS } from '../data/backgrounds';
import { findRegionOfStage, findStage } from '../data/regions';
import type { Resources } from '../data/resources';
import type { ExpeditionRecord, GameState, PendingBattle } from '../state/gameState';
import {
  BATTLE_TEAM_MAX,
  BATTLE_TEAM_MIN,
  DEFEAT_REWARD_RATE,
  createRng,
  mixSeed,
  resolveBattle,
  scaleReward,
  winChance,
  type BattleDog,
  type BattleInput,
  type BattleResult,
} from './battle';
import {
  addGear,
  dropNote,
  gearPerks,
  grantExclusives,
  rollDrop,
  type WornState,
} from './equipment';
import { exclusiveGearOf, findGear } from '../data/equipment';
import { battleRoleOf, teamCells } from './formation';
import { newSkills, perkText, perksOf, sumPerks } from './levelSkills';
import { addLordExp, lordExpOf, lordNotes } from './lord';
import {
  addExp,
  dogStats,
  expeditionExp,
  initialProgress,
  progressOf,
  sumUps,
  type DogExpGain,
} from './leveling';
import { isStageUnlocked, unlockedBackgrounds } from './progress';
import { towerCanFight, towerWin } from './tower';
import { applyRatLoot, ratCanFight, ratLootText, ratWin, rollRatLoot } from './ratRaid';
import { ratTierOf } from '../data/rats';
import { WAR_POINTS, addWarPoints } from './war';
import { TOWER_FLOORS, towerFloorOf } from '../data/tower';
import { countQuest } from './quests';
import { addSnacks, snackDrop, snackLabel } from './snacks';
import { runBlock, spendRun, type TimeOptions } from './stamina';
import { markWounds } from './wounds';
import { battleStars, recordStars, starNote } from './stageStars';

/** 一支出征隊伍最多幾隻 */
export const TEAM_SIZE = BATTLE_TEAM_MAX;
/** 一支出征隊伍最少幾隻 */
export const TEAM_MIN = BATTLE_TEAM_MIN;

export type RunError =
  | 'stage-not-found'
  | 'stage-locked'
  | 'wrong-team-size'
  | 'duplicate-dog'
  | 'dog-not-found'
  | 'dog-not-owned'
  | 'dog-busy'
  | 'no-runs'
  | 'no-stamina';

export type RunResult =
  { ok: true; state: GameState; record: ExpeditionRecord } | { ok: false; error: RunError };

/** 出征紀錄只留最近幾筆（重播戰鬥與結算用），不讓存檔越長越大 */
export const HISTORY_MAX = 30;
/** 第一次通關要送的狗已經先從召募抽到時，改送幾個碎片（和重複抽到一樣） */
export const GIFT_DUPLICATE_SHARDS = 10;

/**
 * 目前不能出征的狗狗 id：在訓練場寄宿中的狗（T021）。
 * T019 起出征當下就打完，所以沒有狗會「出征中」。
 */
export function busyDogIds(state?: Pick<GameState, 'boarding'>): Set<string> {
  return new Set((state?.boarding ?? []).map((s) => s.dogId));
}

/** 可出征的狗狗 id：擁有的，依 DOGS 順序 */
export function idleDogIds(state: GameState): string[] {
  const busy = busyDogIds(state);
  return DOGS.map((d) => d.id).filter((id) => state.owned.includes(id) && !busy.has(id));
}

/** 把狗狗轉成戰鬥用的攻防、定位：攻防 = 基礎值 + 升級成長值 + 裝備加成。站位另外由 battleTeamOf 填 */
export function battleDogOf(
  state: Pick<GameState, 'dogs'> & WornState,
  dogId: string,
): BattleDog | undefined {
  const d = findDog(dogId);
  if (!d) return undefined;
  const s = dogStats(state, d);
  const role = battleRoleOf(d.role);
  const learned = perksOf(role, s.level);
  const worn = gearPerks(state, d.id);
  const perks = learned && worn ? sumPerks([learned, worn]) : (learned ?? worn);
  return {
    id: d.id,
    name: d.name,
    attack: s.attack,
    defense: s.defense,
    level: s.level,
    hasSkill: !!d.skill,
    ...(role ? { role } : {}),
    ...(role === '補血' ? { heal: true } : {}),
    ...(d.rarity === 'SSR' ? { ssr: true } : {}),
    ...(d.rarity ? { rarity: d.rarity } : {}),
    ...(d.afterHeal ? { afterHeal: true } : {}),
    ...(d.trait ? { trait: d.trait } : {}),
    ...(perks ? { perks } : {}),
  };
}

/** 一支隊伍的戰鬥資料：攻防、定位，加上目前陣型的站位（T023） */
export function battleTeamOf(
  state: Pick<GameState, 'dogs' | 'formation'> & WornState,
  dogIds: readonly string[],
): BattleDog[] {
  const known = dogIds.filter((id) => !!findDog(id));
  const cells = teamCells(state, known);
  return known.map((id, i) => ({
    ...battleDogOf(state, id)!,
    row: cells[i].row,
    lane: cells[i].lane,
  }));
}

/** 這一關最多能上陣幾隻（T018）：跟著敵人數量；找不到關卡就用隊伍上限 */
export function stageTeamMax(stageId: string): number {
  return Math.min(TEAM_SIZE, findStage(stageId)?.teamMax ?? TEAM_SIZE);
}

type BattleSource = Pick<ExpeditionRecord, 'stageId' | 'team' | 'seed'>;

/** 這一仗的開場資料：關卡自己的敵人陣容，加上隊伍與種子 */
export function battleInputOf(exp: BattleSource): BattleInput {
  const stage = findStage(exp.stageId);
  return {
    team: exp.team,
    recommendedPower: stage?.recommendedPower ?? 0,
    enemies: stage?.enemies ?? [],
    scale: stage?.scale ?? 1,
    seed: exp.seed,
  };
}

/**
 * 這次出征的戰鬥（勝負 + 回合紀錄）。只看關卡、出發當下的隊伍與種子，
 * 以及我方放招的時機（ultTurns；沒有就是自動放招），所以之後用紀錄重算出來都一樣。
 */
export function expeditionBattle(
  exp: BattleSource & { ultTurns?: readonly number[] },
): BattleResult {
  return resolveBattle(battleInputOf(exp), exp.ultTurns ? { ultTurns: exp.ultTurns } : {});
}

/** 選隊伍畫面的「勝率約 N%」：用目前的攻防與陣型、自動放招模擬很多場 */
export function stageWinChance(
  state: Pick<GameState, 'dogs' | 'formation'> & WornState,
  stageId: string,
  dogIds: readonly string[],
): number {
  if (dogIds.length < TEAM_MIN || dogIds.length > stageTeamMax(stageId)) return 0;
  return winChance(battleInputOf({ stageId, team: battleTeamOf(state, dogIds), seed: 0 }));
}

/** 這次出征的獎勵：勝利全額，敗北只拿一部分 */
export function expeditionReward(exp: Pick<ExpeditionRecord, 'stageId'>, win: boolean): Resources {
  const stage = findStage(exp.stageId);
  const full = stage ? { ...stage.reward } : { food: 0, bones: 0 };
  // 爬塔與老鼠幫打輸沒有獎勵（不花體力，不能讓人一直輸著拿）
  if (!win && (towerFloorOf(exp.stageId) || ratTierOf(exp.stageId))) return { food: 0, bones: 0 };
  return win ? full : scaleReward(full, DEFEAT_REWARD_RATE);
}

/** 升級亂數的種子：由這一仗的種子與隊伍位置算出，所以同一次出征怎麼算結果都一樣 */
const LEVEL_SEED_SALT = 0x7005;

/**
 * 這次出征讓隊伍每隻狗拿到的經驗與升級結果（打輸一半）。
 * 回傳新的養成進度與每隻狗的收穫，不改原狀態。
 */
export function expeditionGrowth(
  state: Pick<GameState, 'dogs'>,
  exp: Pick<ExpeditionRecord, 'stageId' | 'dogIds' | 'seed'>,
  win: boolean,
): { dogs: GameState['dogs']; gains: DogExpGain[] } {
  const stage = findStage(exp.stageId);
  // 爬塔與老鼠幫打輸沒有經驗
  const free = towerFloorOf(exp.stageId) || ratTierOf(exp.stageId);
  const amount = stage && (win || !free) ? expeditionExp(stage, win) : 0;
  const dogs = { ...state.dogs };
  const gains: DogExpGain[] = [];
  exp.dogIds.forEach((id, i) => {
    const d = findDog(id);
    if (!d) return;
    const before = progressOf(state, d);
    const rng = createRng(mixSeed(exp.seed, i + 1, LEVEL_SEED_SALT));
    const r = addExp(before, d.role, amount, rng, d.rarity);
    dogs[id] = r.progress;
    gains.push({
      dogId: id,
      exp: r.gained,
      fromLevel: before.level,
      toLevel: r.progress.level,
      ...sumUps(r.ups),
    });
  });
  return { dogs, gains };
}

export interface RunOptions extends TimeOptions {
  seed?: number;
  auto?: boolean;
}

/** 開戰前的檢查：通過回傳 null，不行回傳原因 */
function runError(
  state: GameState,
  stageId: string,
  dogIds: readonly string[],
  now: number,
  opts: TimeOptions,
): RunError | null {
  if (!findStage(stageId)) return 'stage-not-found';
  const unlocked = towerFloorOf(stageId)
    ? towerCanFight(state, stageId, now, opts)
    : ratTierOf(stageId)
      ? ratCanFight(state, stageId, now, opts)
      : isStageUnlocked(state, stageId);
  if (!unlocked) return 'stage-locked';
  if (dogIds.length < TEAM_MIN || dogIds.length > stageTeamMax(stageId)) return 'wrong-team-size';
  if (new Set(dogIds).size !== dogIds.length) return 'duplicate-dog';
  if (!dogIds.every((id) => DOGS.some((d) => d.id === id))) return 'dog-not-found';
  if (!dogIds.every((id) => state.owned.includes(id))) return 'dog-not-owned';
  const busy = busyDogIds(state);
  if (dogIds.some((id) => busy.has(id))) return 'dog-busy';
  const block = runBlock(state, stageId, now, opts);
  return block.ok ? null : block.reason;
}

/** 扣體力與次數，把這一仗的隊伍（攻防、站位）與種子定下來 */
function openBattle(
  state: GameState,
  stageId: string,
  dogIds: readonly string[],
  now: number,
  opts: RunOptions,
): { paid: GameState; ticket: PendingBattle } {
  return {
    paid: spendRun(state, stageId, now, opts),
    ticket: {
      stageId,
      dogIds: [...dogIds],
      team: battleTeamOf(state, dogIds),
      seed: (opts.seed ?? mixSeed(now, state.nextExpeditionNo)) >>> 0,
      at: now,
    },
  };
}

/** 掉落亂數的種子：和升級一樣由這一仗的種子算出，同一仗怎麼算都掉一樣的東西 */
const DROP_SEED_SALT = 0xd409;

/** 這一仗掉的裝備（T014）：打贏才會掉，第一次過關一定掉，機率與比重見 src/logic/equipment.ts；沒掉回傳 null */
export function expeditionDrop(
  exp: Pick<ExpeditionRecord, 'stageId' | 'seed'>,
  win: boolean,
  /** 第一次打贏這一關：一定掉一件 */
  firstClear = false,
): string | null {
  const stage = findStage(exp.stageId);
  if (!win || !stage) return null;
  const chapter = findRegionOfStage(exp.stageId)?.chapter ?? 1;
  const rng = createRng(mixSeed(exp.seed, DROP_SEED_SALT));
  return rollDrop(chapter, !!stage.boss, rng, firstClear)?.id ?? null;
}

/**
 * 結算一仗：算勝負、加資源與經驗（經驗滿了自動升級）、寫一筆紀錄。
 * 打贏才記為通過該關（解鎖下一關）；打輸只拿部分獎勵與一半經驗。
 * 第一次打贏有 firstClearDog 的關卡，那隻狗會加入（紀錄的 newDogId）。
 * ultTurns 是玩家手動放招的時機；沒有就用自動放招。
 */
function settleBattle(
  state: GameState,
  ticket: PendingBattle,
  opts: { ultTurns?: readonly number[]; auto?: boolean } = {},
): { state: GameState; record: ExpeditionRecord } {
  const stage = findStage(ticket.stageId);
  const exp = {
    stageId: ticket.stageId,
    dogIds: [...ticket.dogIds],
    team: ticket.team,
    seed: ticket.seed,
    ...(opts.ultTurns ? { ultTurns: [...opts.ultTurns] } : {}),
  };
  const fight = expeditionBattle(exp);
  const { win } = fight;
  const reward = expeditionReward(exp, win);
  const growth = expeditionGrowth(state, exp, win);
  const floor = towerFloorOf(exp.stageId);
  // 老鼠幫（T034）：打贏給一堆隨機寶物，不走一般的掉落
  const rat = ratTierOf(exp.stageId);
  const loot = win && rat ? rollRatLoot(exp.seed, rat, state.owned) : undefined;
  // 塔的每一層每週都會重打，不算「第一次過關必掉裝備」
  const firstClear = win && !floor && !rat && !state.cleared.includes(exp.stageId);
  const dropGearId = rat ? null : expeditionDrop(exp, win, firstClear);
  // 經驗零食：打贏就有，看章節與是不是頭目關
  const dropSnack =
    win && stage && !rat
      ? snackDrop(findRegionOfStage(exp.stageId)?.chapter ?? 1, !!stage.boss)
      : undefined;
  // 第一次打贏有送狗的關卡：狗狗加入（已經擁有就不再送）
  const gift = firstClear ? findDog(stage?.firstClearDog ?? '') : undefined;
  const newDog = gift && !state.owned.includes(gift.id) ? gift : undefined;
  // 送的狗已經先從召募抽到了：改送碎片，可以拿去升星
  const giftShards =
    gift && !newDog ? { dogId: gift.id, amount: GIFT_DUPLICATE_SHARDS } : undefined;
  // 城主經驗：升級的話送資源
  const lordStep = addLordExp(state, lordExpOf(win));
  const record: ExpeditionRecord = {
    id: `exp-${state.nextExpeditionNo}`,
    ...exp,
    at: ticket.at,
    reward,
    win,
    gains: growth.gains,
    ...(opts.auto ? { auto: true } : {}),
    ...(dropGearId ? { dropGearId } : {}),
    lord: lordStep.gain,
    ...(dropSnack ? { dropSnack } : {}),
    ...(loot ? { loot } : {}),
    ...(newDog ? { newDogId: newDog.id } : {}),
    ...(giftShards ? { giftShards } : {}),
  };
  const base: GameState = {
    ...state,
    pending: null,
    // 受傷外觀：出戰的狗休息一下，打輸的全部掛彩（不影響數值）
    wounds: markWounds(state, exp.dogIds, win, ticket.at),
    gear: dropGearId ? addGear(state, dropGearId).gear : state.gear,
    snacks: dropSnack ? addSnacks(state, dropSnack.id, dropSnack.amount).snacks : state.snacks,
    lord: lordStep.state.lord,
    resources: {
      food: lordStep.state.resources.food + reward.food,
      bones: lordStep.state.resources.bones + reward.bones,
    },
    dogs: newDog ? { ...growth.dogs, [newDog.id]: initialProgress(newDog) } : growth.dogs,
    owned: newDog ? [...state.owned, newDog.id] : state.owned,
    shards: giftShards
      ? {
          ...state.shards,
          [giftShards.dogId]: (state.shards[giftShards.dogId] ?? 0) + giftShards.amount,
        }
      : state.shards,
    nextExpeditionNo: state.nextExpeditionNo + 1,
    cleared:
      !win || floor || rat || state.cleared.includes(exp.stageId)
        ? state.cleared
        : [...state.cleared, exp.stageId],
    history: [...state.history, record].slice(-HISTORY_MAX),
    // 任務（T011）：每日的出征／打贏次數與累計勝場
    quests: countQuest(countQuest(state, 'battle'), 'win', win ? 1 : 0).quests,
  };
  // 爬塔：記這週的進度，到了有限定裝備的那一層就送
  const climbed = win && floor ? towerWin(base, floor, ticket.at) : undefined;
  if (climbed?.gearId) record.towerGearId = climbed.gearId;
  // 老鼠幫：寶物入袋，記今天打贏幾波
  const raided = loot ? ratWin(applyRatLoot(base, loot), ticket.at) : undefined;
  // 陣營積分戰（T030）：出征、爬塔都幫自己的陣營賺積分
  const warPoints = floor
    ? win
      ? WAR_POINTS.tower
      : 0
    : win
      ? WAR_POINTS.win
      : rat
        ? 0
        : WAR_POINTS.lose;
  if (warPoints > 0) record.warPoints = warPoints;
  const scored = addWarPoints(climbed?.state ?? raided ?? base, warPoints, ticket.at);
  // 好感度（T042）：一起出征的每一隻都加一點，升級的禮物直接入袋
  const bonded = battleBond(scored, exp.dogIds, win);
  if (bonded.ups.length > 0) record.bondUps = bonded.ups;
  // 關卡星星（T070）：主線打贏照倒下幾位給星，新的星送骨頭幣
  const starred = recordStars(bonded.state, exp.stageId, battleStars(win, fight.finalHp.team));
  if (starred.gain) record.stars = starred.gain;
  const next = starred.gain?.bones
    ? {
        ...starred.state,
        resources: {
          ...starred.state.resources,
          bones: starred.state.resources.bones + starred.gain.bones,
        },
      }
    : starred.state;
  // 新夥伴有專屬裝備的話一起送（T014）
  return { record, state: newDog ? grantExclusives(next) : next };
}

/**
 * 出征（T019）：沒有等待時間，按下去就用自動放招打完（略過戰鬥畫面、自動出征用這個）。
 * 檢查：關卡存在且已解鎖、1 隻到這一關的上陣上限、不重複、狗存在且擁有、沒在寄宿、今天還有次數、體力夠。
 * seed 為這一仗的亂數種子；沒給就由時間與出征編號算出。
 */
export function runExpedition(
  state: GameState,
  stageId: string,
  dogIds: readonly string[],
  now: number,
  opts: RunOptions = {},
): RunResult {
  const error = runError(state, stageId, dogIds, now, opts);
  if (error) return { ok: false, error };
  const { paid, ticket } = openBattle(state, stageId, dogIds, now, opts);
  return { ok: true, ...settleBattle(paid, ticket, { auto: opts.auto }) };
}

/**
 * 開戰（T023，要進戰鬥畫面一步一步打的時候用）：檢查和 runExpedition 一樣，
 * 通過就扣體力與次數，把這一仗記在 state.pending，等戰鬥畫面打完再用 completeExpedition 結算。
 * 上一仗還沒結算（pending 還在）就先用自動放招把它算完。
 */
export function beginExpedition(
  state: GameState,
  stageId: string,
  dogIds: readonly string[],
  now: number,
  opts: RunOptions = {},
): { ok: true; state: GameState } | { ok: false; error: RunError } {
  const base = settlePending(state);
  const error = runError(base, stageId, dogIds, now, opts);
  if (error) return { ok: false, error };
  const { paid, ticket } = openBattle(base, stageId, dogIds, now, opts);
  return { ok: true, state: { ...paid, pending: ticket } };
}

/**
 * 把開戰中的那一仗結算掉。ultTurns 是玩家在戰鬥畫面實際放招的時機
 * （我方在整場第幾次出手時放了大絕招）；沒給就用自動放招。沒有開戰中的仗回傳 null。
 */
export function completeExpedition(
  state: GameState,
  ultTurns?: readonly number[],
): { state: GameState; record: ExpeditionRecord } | null {
  if (!state.pending) return null;
  return settleBattle(state, state.pending, { ultTurns });
}

/** 有開戰到一半就關掉的仗：用自動放招直接算完（開遊戲讀檔時呼叫）；沒有就原樣回傳 */
export function settlePending(state: GameState): GameState {
  return completeExpedition(state)?.state ?? state;
}

/**
 * 結算面板上額外的訊息：有沒有通過關卡、新夥伴、改送的碎片、新的主頁背景。
 * before 是開戰前的狀態，after 是結算後的狀態。
 */
export function resultNotes(
  before: Pick<GameState, 'cleared' | 'redeemedCodes'>,
  after: Pick<GameState, 'cleared' | 'redeemedCodes'>,
  record: ExpeditionRecord,
): string[] {
  const notes: string[] = [];
  const floor = towerFloorOf(record.stageId);
  const rat = ratTierOf(record.stageId);
  if (rat && !record.win) {
    notes.push('老鼠幫還沒趕跑，調整隊伍再來（不花體力）');
    notes.push(wt('狗狗們掛彩了，休息一下就好（不影響能力）'));
  } else if (rat) {
    notes.push('把刺青老鼠幫趕跑了！牠們丟下一堆寶物：');
    // 兩樣一行，結算面板才放得下
    const items = (record.loot ?? []).map(ratLootText);
    for (let i = 0; i < items.length; i += 2) notes.push(items.slice(i, i + 2).join('、'));
  } else if (!record.win && floor) {
    notes.push('這一層還沒過，調整隊伍再來（爬塔不花體力）');
    notes.push(wt('狗狗們掛彩了，休息一下就好（不影響能力）'));
  } else if (record.win && floor) {
    notes.push(floor >= TOWER_FLOORS ? '登上塔頂了！' : `通過第 ${floor} 層！`);
    const gift = findGear(record.towerGearId ?? '');
    if (gift) notes.push(`獲得爬塔限定飾品「${gift.name}」`);
  } else if (!record.win) {
    notes.push('只帶回三成物資，關卡還沒通過');
    notes.push(wt('狗狗們掛彩了，休息一下就好（不影響能力）'));
  } else if (!before.cleared.includes(record.stageId)) {
    // 關卡星星（T070）：第一次過關和評價寫在同一行，結算面板才不會多一行
    notes.push(record.stars ? `通過關卡！${starNote(record.stars)}` : '通過關卡！下一關已開放');
  } else if (record.stars) notes.push(starNote(record.stars));
  const drop = findGear(record.dropGearId ?? '');
  if (drop) notes.push(dropNote(drop));
  if (record.dropSnack) {
    notes.push(`獲得零食 ${snackLabel(record.dropSnack.id, record.dropSnack.amount)}（訓練場餵）`);
  }
  if (record.warPoints) notes.push(`陣營積分 +${record.warPoints}`);
  // 成長技能：這一仗升過 10 級的門檻就學會新的
  for (const g of record.gains) {
    const d = findDog(g.dogId);
    if (!d) continue;
    for (const sk of newSkills(battleRoleOf(d.role), g.fromLevel, g.toLevel)) {
      notes.push(`${d.name} 學會技能「${sk.name}」（${perkText(sk.perks)}）`);
    }
  }
  notes.push(...lordNotes(record.lord));
  if (record.bondUps?.length) notes.push(bondUpNote(record.bondUps));
  const gift = record.newDogId ? findDog(record.newDogId) : undefined;
  if (gift) {
    notes.push(`新夥伴「${gift.name}」加入！（${gift.breed}・${battleRoleOf(gift.role) ?? ''}）`);
    const own = exclusiveGearOf(gift.id);
    if (own) notes.push(`附贈專屬裝備「${own.name}」`);
  }
  if (record.giftShards) {
    const name = findDog(record.giftShards.dogId)?.name ?? '';
    notes.push(`已經有「${name}」了，改送碎片 ×${record.giftShards.amount}`);
  }
  const had = unlockedBackgrounds(before);
  for (const b of unlockedBackgrounds(after)) {
    if (!had.includes(b))
      notes.push(`獲得主頁背景「${BACKGROUNDS.find((x) => x.id === b)?.name}」`);
  }
  return notes;
}
