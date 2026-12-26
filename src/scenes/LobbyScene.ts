import Phaser from 'phaser';
import { avatarDog } from '../logic/avatar';
import { COLORS } from '../config';
import { BACKGROUNDS } from '../data/backgrounds';
import { DOGS, FACTION_NAMES, findDog } from '../data/dogs';
import { warReady } from '../logic/war';
import { chooseFaction, factionFromSearch, needFactionPick, playerFaction } from '../logic/faction';
import { grantTryDog, tryDogFromSearch } from '../logic/tryDog';
import { claimableCount, countQuest } from '../logic/quests';
import { markSigninShown, signinPopup, signinPopupFromSearch, signinReady } from '../logic/signin';
import { towerOpen } from '../logic/tower';
import { codexClaimable } from '../logic/codex';
import {
  claimGuide,
  guideAction,
  guideClaimText,
  guideLabel,
  guideView,
  type GuideTarget,
} from '../logic/guide';
import { wt } from '../data/worldText';
import { bioOf } from '../data/bios';
import { petLinesOf } from '../data/petLines';
import {
  bondUpText,
  bondView,
  canPet,
  heardCount,
  hearWhisper,
  petDog,
  petLine,
  saysOwnLine,
  whisperToast,
} from '../logic/bond';
import { mallGiftReady } from '../logic/mall';
import { MINIGAMES } from '../logic/minigames';
import {
  claimToday,
  todayAction,
  todayClaimText,
  todayLabel,
  todayPanelLayout,
  todayView,
  todayVisible,
  type TodayTarget,
  type TodayView,
} from '../logic/today';
import { rewardText } from '../logic/quests';
import { mailPending } from '../logic/mail';
import { ratVisible, ratWavesLeft } from '../logic/ratRaid';
import { bodyScale } from '../logic/dogSize';
import { REGIONS, findStage } from '../data/regions';
import { RESOURCE_LABELS, type Resources } from '../data/resources';
import { STORIES } from '../data/stories';
import { clearAutoSummary, setAuto } from '../logic/auto';
import {
  announceFrames,
  frameToastText,
  freshFrameIds,
  joinToasts,
  shownFrame,
} from '../logic/frames';
import { lordExpNeeded } from '../logic/lord';
import { profileName } from '../logic/profile';
import { announceTitles, freshTitleIds, shownTitle, titleToastText } from '../logic/titles';
import { formatAmount, formatCountdown } from '../logic/format';
import { tapRect, type Rect } from '../logic/layout';
import { gearOf } from '../logic/equipment';
import { woundLevel, type WoundLevel } from '../logic/wounds';
import { headLook } from './components/headLook';
import { findGear } from '../data/equipment';
import { dogStats } from '../logic/leveling';
import { lobbyLayout, tappableRects, type LobbyLayout } from '../logic/lobbyLayout';
import {
  currentChapterIndex,
  isStoryUnlocked,
  nextBackground,
  stageNodeState,
  unlockedBackgrounds,
} from '../logic/progress';
import { STAMINA_MAX, limits, msUntilNextPoint, staminaText } from '../logic/stamina';
import { teamPower } from '../logic/team';
import { acknowledgeLoad, getState, saveStatus, setState, tick, timeOptions } from '../state/store';
import { playSfx, setAmbience } from './components/audio';
import { Button } from './components/Button';
import { drawAvatarFrame } from './components/avatarFrame';
import { drawDogHead } from './components/dogArt';
import { DogSprite, HURT_ACTIONS } from './components/DogSprite';
import { makeTapArea } from './components/hitArea';
import { drawLobbyIcon, drawPanel, drawPaw } from './components/lobbyIcons';
import { LOBBY, LobbyCard, MenuItem, RoundShortcut } from './components/LobbyWidgets';
import { PIXEL_SIZE, type DayTime } from '../logic/atmosphere';
import {
  ambienceFor,
  seasonOf,
  umbrellaFor,
  weatherChipText,
  weatherToggleText,
} from '../logic/weather';
import { mixColor } from '../logic/sceneryShapes';
import { Scenery } from './components/Scenery';
import type { Lobby3D } from './components/lobby3d';
import {
  lobby3dRedrawMs,
  lobby3dWanted,
  lobbyLook,
  lobbyLookKey,
  lobbyOverlayTime,
} from '../logic/lobbyLook';
import { renderScale } from '../logic/resolution';
import { drawWeatherIcon } from './components/weatherArt';
import { SettingsPanel } from './components/SettingsPanel';
import { StaminaShop } from './components/StaminaShop';
import {
  addText,
  applyRenderScale,
  currentDayTime,
  currentWeather,
  openModal,
  patchDebug,
  resetDebug,
  viewOf,
} from './ui';

/** 主頁狗狗換動作的間隔 */
const ACTION_MS = 3000;
/** 畫面刷新間隔（只刷新顯示，計時以時間戳為準） */
const REFRESH_MS = 250;
/** 3D 背景畫好以後貼到主頁上的那張貼圖 */
const TEX_LOBBY3D = 'lobby3d-canvas';

/**
 * 主頁面（放置型遊戲大廳，版面參考常見放置手遊）：
 * - 會動的背景（依進度／活動取得，可切換），中間是玩家選的狗狗，會輪流換動作
 * - 左上：頭像、城主等級、總戰力（點了開帳號與設定）
 * - 左側：功能選單（武將／任務／倉庫／背景）
 * - 右上：資源列、信箱，下方一排召募／商城／獎勵（獎勵是七日簽到）
 * - 右側（直式為下方）：出征大卡（底部是體力條與「自動出征」勾選框）、劇情章節卡、活動與訓練小卡
 */
export class LobbyScene extends Phaser.Scene {
  private layout!: LobbyLayout;
  private scenery: Scenery | null = null;
  /** 3D 背景（T079）：載好以前、或這台裝置開不了，就用原本畫的背景 */
  private stage3d: Lobby3D | null = null;
  /** 蓋好了、還在淡入的那一座 */
  private stage3dPending: Lobby3D | null = null;
  private stage3dKey = '';
  /** 每開始蓋一座就加一：等的時候又換了背景或重開主頁，舊的那座就不要了 */
  private stage3dToken = 0;
  private stage3dState: 'off' | 'loading' | 'ready' | 'failed' = 'off';
  private stage3dImage: Phaser.GameObjects.Image | null = null;
  private stage3dTex: Phaser.Textures.Texture | null = null;
  private stage3dDrawn = 0;
  private weatherChip: Phaser.GameObjects.Container | null = null;
  private weatherChipRect: Rect | undefined;
  private dog!: DogSprite;
  private statusButton!: Button;
  private progressBar!: Phaser.GameObjects.Graphics;
  private autoBox!: Phaser.GameObjects.Graphics;
  private autoDrawn: boolean | null = null;
  private autoBanner!: Button;
  private shop: StaminaShop | null = null;
  private summary: Phaser.GameObjects.Container | null = null;
  /** 主頁狗狗畫出來時的受傷程度；恢復了要重畫 */
  private dogHurt: WoundLevel = 0;
  private resourceTexts: Partial<Record<keyof Resources, Phaser.GameObjects.Text>> = {};
  private settings: SettingsPanel | null = null;
  private storyCard!: LobbyCard;
  private questItem!: MenuItem;
  private rewardShortcut!: RoundShortcut;
  private codexShortcut!: RoundShortcut;
  private mallShortcut!: RoundShortcut;
  private mailShortcut!: RoundShortcut;
  /** 陣營徽章上的紅點：積分戰有獎勵可以領 */
  private factionDot: Phaser.GameObjects.Arc | null = null;
  /** 帳號卡頭像上的紅點（T060）：有還沒看過的新稱號 */
  private titleDot: Phaser.GameObjects.Arc | null = null;
  private expeditionCard!: LobbyCard;
  private toast: Phaser.GameObjects.Text | null = null;
  private nameplate!: Phaser.GameObjects.Text;
  private bubble: Phaser.GameObjects.Text | null = null;
  private petHit: Rect = { x: 0, y: 0, width: 0, height: 0 };
  private petLineText = '';
  /** 這次進主頁每個角色被摸了幾次：第一下說牠自己的悄悄話（T048） */
  private petTimes = new Map<string, number>();
  /** 新手指引（T052）：橫幅、目標按鈕外面那一圈、現在畫的是哪一步 */
  private guideBox: Phaser.GameObjects.Container | null = null;
  private guideRing: Phaser.GameObjects.Graphics | null = null;
  private guideKey = '';
  /** 今日行程（T053）：清單視窗、橫幅右邊那顆的位置 */
  private todayPanel: Phaser.GameObjects.Container | null = null;
  private todayPanelDebug: NonNullable<
    NonNullable<NonNullable<WgzDebugState['lobby']>['today']>['panel']
  > | null = null;

  constructor() {
    super('LobbyScene');
  }

  create(): void {
    const { w, h, landscape } = viewOf(this);
    this.layout = lobbyLayout(w, h, landscape);
    this.settings = null;
    // 主頁重開：上一輪的 3D 背景在離開時已經收掉，這裡從頭來
    this.stage3d = null;
    this.stage3dPending = null;
    this.stage3dImage = null;
    this.stage3dTex = null;
    this.stage3dKey = '';
    this.stage3dState = 'off';
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.stage3dToken++;
      this.dropStage3d();
    });
    this.shop = null;
    this.summary = null;
    this.autoDrawn = null;
    this.toast = null;
    this.bubble = null;
    this.resourceTexts = {};
    this.guideBox = null;
    this.guideRing = null;
    this.guideKey = '';
    this.todayPanel = null;
    this.todayPanelDebug = null;
    resetDebug(this);

    // 網址指定陣營（測試用）
    const factionQuery = factionFromSearch(window.location.search);
    if (factionQuery.pick && getState().faction !== factionQuery.pick) {
      setState(chooseFaction(getState(), factionQuery.pick));
    }
    // 網址指定要試看的角色（T035）：直接拿到、放到主頁與隊伍
    const tryId = tryDogFromSearch(window.location.search);
    if (tryId) setState(grantTryDog(getState(), tryId));

    this.drawBackground();
    this.drawDog();
    this.drawAccount();
    this.drawFaction();
    this.drawResources();
    this.drawShortcuts();
    this.drawMenu();
    this.drawCards();
    this.drawStatus();

    const buttons: Partial<Record<string, Rect>> = { ...tappableRects(this.layout) };
    delete buttons.status;
    delete buttons.auto;
    delete buttons.autoBanner;
    delete buttons.guide;
    // 老鼠幫的按鈕只有活動時段才畫
    if (!ratVisible(getState(), Date.now(), timeOptions())) delete buttons.rats;
    patchDebug({
      lobby: {
        dogId: getState().lobbyDogId,
        dogAction: this.dog.action,
        dogHurt: this.dogHurt,
        dogScale: this.dog.scaleY,
        background: getState().backgroundId,
        backgroundMoving: this.scenery?.moving ?? 0,
        backdrop3d: this.stage3dState,
        dayTime: this.scenery?.time ?? 'day',
        weather: this.scenery?.weather ?? 'clear',
        weatherLabel: this.weatherText(),
        weatherOn: getState().settings.weather,
        weatherChip: this.weatherChipRect,
        umbrella: umbrellaFor(this.scenery?.weather ?? 'clear'),
        lord: {
          ...getState().lord,
          title: shownTitle(getState()),
          name: profileName(getState()),
          frame: shownFrame(getState()).id,
          avatar: avatarDog(getState()).id,
        },
        bond: this.bondDebug(),
        buttons: buttons as NonNullable<WgzDebugState['lobby']>['buttons'],
      },
      result: null,
    });

    this.drawGuide();
    this.refresh();
    this.time.addEvent({ delay: REFRESH_MS, loop: true, callback: () => this.refresh() });

    // 存檔壞掉被重置時講一次就好
    const save = saveStatus();
    patchDebug({ save });
    if (save.load === 'reset') {
      this.showToast('存檔讀不出來，已重新開始', 4000);
      acknowledgeLoad();
    }

    // 剛換過解析度重開的：把設定面板開回來
    const data = this.scene.settings.data as { openSettings?: boolean } | undefined;
    if (data?.openSettings) {
      data.openSettings = false;
      this.openSettings();
      return;
    }

    // 還沒選陣營：先去選（T029）。選完回主頁才會輪到簽到
    if (factionQuery.popup && needFactionPick(getState())) {
      this.scene.start('FactionScene');
      return;
    }

    // 每天第一次進主頁，今天還沒簽到就自動跳出簽到畫面（Jimmy 2026-11-17）；一天只跳一次
    const now = Date.now();
    if (
      save.load !== 'reset' &&
      signinPopupFromSearch(window.location.search) &&
      signinPopup(getState(), now, timeOptions())
    ) {
      setState(markSigninShown(getState(), now, timeOptions()));
      this.scene.start('SigninScene');
      return;
    }

    this.announceNewTitles();
  }

  /** 拿到新稱號（T060）：回主頁時跳一句通知、帳號卡頭像亮紅點；每個稱號只通知一次 */
  private announceNewTitles(): void {
    const r = announceTitles(getState());
    if (r.state !== getState()) setState(r.state);
    // 稱號賀禮（T061）：骨頭幣已經入袋，寫在同一句通知裡
    const titleText = titleToastText(r.names, r.bones);
    // 新頭像框（T063）：一樣跳通知、送骨頭幣，和稱號接成同一則
    const f = announceFrames(getState());
    if (f.state !== getState()) setState(f.state);
    const frameText = frameToastText(f.names, f.bones);
    const text = joinToasts(titleText, frameText);
    const fresh = freshTitleIds(getState()).length;
    const frameFresh = freshFrameIds(getState()).length;
    this.titleDot?.setVisible(fresh + frameFresh > 0);
    if (window.__WGZ__?.lobby) {
      window.__WGZ__.lobby.titleFresh = fresh;
      window.__WGZ__.lobby.titleToast = titleText;
      window.__WGZ__.lobby.titleGift = r.bones;
      window.__WGZ__.lobby.frameFresh = frameFresh;
      window.__WGZ__.lobby.frameToast = frameText;
      window.__WGZ__.lobby.frameGift = f.bones;
    }
    if (!text) return;
    playSfx('levelup');
    this.showToast(text, 3600);
  }

  // ---- 畫面 ----

  private drawBackground(): void {
    this.scenery?.destroy();
    const { w, h, landscape } = viewOf(this);
    const st = getState();
    const time = currentDayTime();
    this.syncStage3d(time);
    this.scenery = new Scenery(
      this,
      { x: 0, y: 0, width: w, height: h },
      st.backgroundId,
      st.settings.quality,
      landscape ? 0.6 : 0.5,
      // 主頁的光線跟著手機的時間：清晨、白天、黃昏、夜晚
      time,
      // 天氣跟著季節與日子換（T054）
      currentWeather(st.backgroundId),
      // 3D 背景好了：這一層只留天氣與色調，蓋在 3D 上面
      this.stage3d ? { shadeTime: lobbyOverlayTime(time) } : null,
    );
    this.scenery.setDepth(-10);
    this.drawWeatherChip();
    // 下雨有雨聲，角色撐葉子傘；下雪撐油紙傘（T055）
    setAmbience(ambienceFor(this.scenery.weather));
    // 主頁重開時 this.dog 還是上一輪已經清掉的那隻，要跳過
    const dog = this.dog as DogSprite | undefined;
    if (dog?.active) dog.setUmbrella(umbrellaFor(this.scenery.weather));
    this.lightDog();
    const lobby = window.__WGZ__?.lobby;
    if (lobby)
      patchDebug({
        lobby: {
          ...lobby,
          backgroundMoving: this.scenery.moving,
          dayTime: this.scenery.time,
          weather: this.scenery.weather,
          weatherLabel: this.weatherText(),
          weatherOn: getState().settings.weather,
          umbrella: umbrellaFor(this.scenery.weather),
        },
      });
  }

  /**
   * 主頁的 3D 背景（T079）：背景或時段的樣子換了就重蓋。
   * three.js 下載、場景蓋好以前先顯示原本畫的背景，好了再換上去。
   */
  private syncStage3d(time: DayTime): void {
    const st = getState();
    const want = lobby3dWanted(
      window.location.search,
      navigator.webdriver === true,
      st.settings.quality,
    );
    const key = want ? lobbyLookKey(st.backgroundId, time) : '';
    if (key === this.stage3dKey) return;
    this.dropStage3d();
    this.stage3dKey = key;
    const token = ++this.stage3dToken;
    this.stage3dState = want ? 'loading' : 'off';
    this.publish3d();
    if (!want) return;
    const { w, h } = viewOf(this);
    const auto = navigator.webdriver === true;
    const fx = new URLSearchParams(window.location.search).get('fx');
    const look = lobbyLook(st.backgroundId, time);
    void import('./components/lobby3d')
      .then((m) =>
        m.Lobby3D.create(w, h, look, {
          // 解析度至少 2 倍；自動化測試的機器沒有顯示卡，照畫面的倍數
          pixelRatio: auto ? renderScale.value : Math.min(3, Math.max(2, renderScale.value)),
          aoRays: auto && fx !== '1' ? 0 : 12,
          post: fx === '1' || (!auto && fx !== '0'),
        }),
      )
      .then((stage) => {
        // 等的時候已經換了背景或離開主頁：這一座不要了
        if (this.stage3dToken !== token) {
          stage.dispose();
          return;
        }
        stage.render(0);
        if (this.textures.exists(TEX_LOBBY3D)) this.textures.remove(TEX_LOBBY3D);
        const cw = stage.canvas.width;
        const ch = stage.canvas.height;
        const tex = this.textures.create(TEX_LOBBY3D, stage.canvas, cw, ch);
        if (!tex) throw new Error('貼圖建立失敗');
        tex.add('__BASE', 0, 0, 0, cw, ch);
        this.stage3dTex = tex;
        this.stage3dDrawn = Date.now();
        // 先疊在原本畫的背景上面淡入，淡入完再把原本的背景換成只有天氣與色調的那一層
        const img = (this.stage3dImage = this.add
          .image(0, 0, TEX_LOBBY3D)
          .setOrigin(0, 0)
          .setDisplaySize(w, h)
          .setDepth(-9.5)
          .setAlpha(0));
        const settle = (): void => {
          if (this.stage3dToken !== token) return;
          img.setAlpha(1).setDepth(-11);
          this.stage3d = stage;
          this.stage3dPending = null;
          this.stage3dState = 'ready';
          this.drawBackground();
          this.publish3d();
        };
        this.stage3dPending = stage;
        if (auto) settle();
        else this.tweens.add({ targets: img, alpha: 1, duration: 450, onComplete: settle });
      })
      .catch((err: unknown) => {
        console.warn('[lobby3d]', err);
        if (this.stage3dToken !== token) return;
        this.stage3dState = 'failed';
        this.publish3d();
      });
  }

  private dropStage3d(): void {
    if (this.stage3dImage) this.tweens.killTweensOf(this.stage3dImage);
    this.stage3dImage?.destroy();
    this.stage3dImage = null;
    (this.stage3dPending ?? this.stage3d)?.dispose();
    this.stage3dPending = null;
    this.stage3d = null;
    this.stage3dTex = null;
    if (this.textures.exists(TEX_LOBBY3D)) this.textures.remove(TEX_LOBBY3D);
  }

  private publish3d(): void {
    const lobby = window.__WGZ__?.lobby;
    if (lobby) patchDebug({ lobby: { ...lobby, backdrop3d: this.stage3dState } });
  }

  /** 高畫質：樹與旗子輕輕晃，一秒重畫十次左右；其他畫質畫一次就好 */
  update(time: number): void {
    if (!this.stage3d || !this.stage3dTex) return;
    const every = lobby3dRedrawMs(getState().settings.quality);
    if (every <= 0 || Date.now() - this.stage3dDrawn < every) return;
    this.stage3dDrawn = Date.now();
    this.stage3d.render(time / 1000);
    this.stage3dTex.source[0].update();
  }

  /** 狗跟著時段的光線染一點顏色，才像是站在場景裡（染一半就好，太重會看不清楚） */
  private lightDog(): void {
    (this.dog as DogSprite | undefined)?.setLight(
      mixColor(0xffffff, this.scenery?.tint ?? 0xffffff, 0.4),
    );
  }

  private drawDog(): void {
    const d = findDog(getState().lobbyDogId) ?? DOGS[0];
    const { x, y } = this.layout.dog;
    // 體型（T025）：小型狗小一點、大型狗大一點
    const scale = this.layout.dog.scale * bodyScale(d.size);
    this.dog = new DogSprite(this, x, y, {
      color: d.color,
      accent: d.accent,
      gear: gearOf(getState(), d.id),
      hurt: (this.dogHurt = woundLevel(getState(), d.id, Date.now())),
      pixel: PIXEL_SIZE / scale,
      breed: d.breed,
      photo: d.id,
      umbrella: umbrellaFor(this.scenery?.weather ?? 'clear'),
    });
    this.dog.setScale(scale);
    this.lightDog();
    this.dog.onActionChange = (a) =>
      patchDebug({ lobby: { ...window.__WGZ__!.lobby!, dogAction: a } });
    // 剛出征回來或掛彩：多半在舔傷口、休息（T014，純外觀）
    this.dog.startCycle(ACTION_MS, this.dogHurt > 0 ? HURT_ACTIONS : undefined);

    // 名牌：名字、等級與好感度（T042）
    this.nameplate = addText(this, x, y + 8, '', 16, '#ffffff', true)
      .setOrigin(0.5, 0)
      .setStroke(COLORS.ink, 4);
    this.petLineText = '';
    this.petTimes.clear();
    this.drawNameplate();

    // 點狗狗：摸摸牠。開心跳一下、說一句話；每個角色一天第一次摸會加好感度
    const hit: Rect = {
      x: x - 90 * scale,
      y: y - 150 * scale,
      width: 180 * scale,
      height: 150 * scale,
    };
    this.petHit = hit;
    this.add
      .zone(hit.x, hit.y, hit.width, hit.height)
      .setOrigin(0, 0)
      .setInteractive({ cursor: 'pointer' })
      .on('pointerup', () => this.pet(d.id, x, y, scale));
  }

  private drawNameplate(): void {
    const d = findDog(getState().lobbyDogId) ?? DOGS[0];
    const level = dogStats(getState(), d).level;
    const bond = bondView(getState(), d.id);
    this.nameplate.setText(`${d.name}\u3000Lv.${level}\u3000♥${bond.level}`);
  }

  private bondDebug(): NonNullable<NonNullable<WgzDebugState['lobby']>['bond']> {
    const st = getState();
    const id = (findDog(st.lobbyDogId) ?? DOGS[0]).id;
    const v = bondView(st, id);
    return {
      level: v.level,
      points: v.points,
      canPet: canPet(st, id, Date.now(), timeOptions()),
      line: this.petLineText,
      hit: this.petHit,
      heard: heardCount(st, id),
    };
  }

  /** 摸摸主頁角色（T042） */
  private pet(dogId: string, x: number, y: number, scale: number): void {
    if (this.busyWithPanel) return;
    this.dog.play('hop');
    const r = petDog(getState(), dogId, Date.now(), timeOptions());
    if (r.gained > 0) {
      // 每週任務（T045）「摸摸角色」算一次
      setState(countQuest(r.state, 'pet'));
      this.drawNameplate();
    }
    // 愛心從泡泡上面往上飄；有加好感度的那一次順便寫出加了多少
    const heart = addText(
      this,
      x,
      y - 150 * scale - 52,
      r.gained > 0 ? `♥ 好感 +${r.gained}` : '♥',
      r.gained > 0 ? 20 : 30,
      '#e0452b',
      true,
    )
      .setOrigin(0.5)
      .setStroke('#ffffff', 4)
      .setDepth(90);
    this.tweens.add({
      targets: heart,
      y: heart.y - 40,
      alpha: 0,
      duration: r.gained > 0 ? 1400 : 900,
      onComplete: () => heart.destroy(),
    });
    // 說一句話：好感度越高越黏人
    const times = this.petTimes.get(dogId) ?? 0;
    this.petTimes.set(dogId, times + 1);
    const own = petLinesOf(dogId);
    this.petLineText = petLine(bondView(getState(), dogId).level, times, bioOf(dogId)?.likes, own);
    // 說的是牠自己的悄悄話：記下來（T049），新的一句送一點骨頭幣
    const heard = saysOwnLine(times, own)
      ? hearWhisper(getState(), dogId)
      : { state: getState(), fresh: 0, bones: 0 };
    if (heard.fresh > 0) setState(heard.state);
    this.bubble?.destroy();
    const bubble = addText(this, x, y - 150 * scale - 4, this.petLineText, 15, COLORS.ink, true)
      .setOrigin(0.5, 1)
      .setBackgroundColor('#fffaf0')
      .setPadding(10, 6, 10, 6)
      .setDepth(90);
    this.bubble = bubble;
    this.tweens.add({
      targets: bubble,
      alpha: 0,
      delay: 1800,
      duration: 300,
      onComplete: () => {
        bubble.destroy();
        if (this.bubble === bubble) this.bubble = null;
      },
    });
    if (r.ups.length > 0 || heard.fresh > 0) {
      this.showToast(
        [bondUpText(r.ups), whisperToast(heard.fresh, heard.bones)].filter(Boolean).join('\n'),
        2600,
      );
    }
    patchDebug({ lobby: { ...window.__WGZ__!.lobby!, bond: this.bondDebug() } });
  }

  // ---- 新手指引（T052） ----

  /** 這一步要去的地方：主頁上哪一塊、點橫幅的時候做什麼 */
  private guideSpot(target: GuideTarget): { rect: Rect; go: () => void } {
    const L = this.layout;
    switch (target) {
      case 'expedition':
        return { rect: L.expeditionCard, go: () => this.scene.start('CampaignScene') };
      case 'recruit':
        return { rect: L.shortcuts.recruit, go: () => this.scene.start('RecruitScene') };
      case 'team':
        return { rect: L.menu.team, go: () => this.scene.start('TeamScene') };
      case 'train':
        return { rect: L.miniCards.train, go: () => this.scene.start('TrainingScene') };
      case 'bag':
        return { rect: L.menu.bag, go: () => this.scene.start('GearScene') };
      case 'quest':
        return { rect: L.menu.quest, go: () => this.scene.start('QuestScene') };
      case 'reward':
        return { rect: L.shortcuts.reward, go: () => this.scene.start('SigninScene') };
      case 'pet':
        return { rect: this.petHit, go: () => this.showToast('點一下中間的夥伴，摸摸牠', 2200) };
    }
  }

  /**
   * 畫新手指引的橫幅：左邊寫現在這一步，右邊一顆「前往」或「領取」。
   * 還沒做完時，要去的那顆按鈕外面多一圈會閃的金框。全部領完就不畫。
   */
  private drawGuide(): void {
    this.guideBox?.destroy();
    this.guideRing?.destroy();
    this.guideBox = null;
    this.guideRing = null;
    const v = guideView(getState());
    this.guideKey = this.bannerKey();
    if (!v) {
      this.patchGuideDebug();
      // 指引帶完以後，同一格換成今日行程（T053）
      this.drawToday();
      return;
    }
    this.patchTodayDebug();
    const r = this.layout.guide;
    const spot = this.guideSpot(v.step.target);
    const c = this.add.container(r.x, r.y).setDepth(6);
    const g = this.add.graphics();
    // 做完了整條變金色，提醒可以領
    drawPanel(g, 0, 0, r.width, r.height, r.height / 2, v.done ? 0x8a5a1a : LOBBY.panel, 0.92);
    if (v.done) {
      g.lineStyle(2, LOBBY.gold, 1);
      g.strokeRoundedRect(1, 1, r.width - 2, r.height - 2, r.height / 2 - 1);
    }
    const action = guideAction(v);
    const pillW = v.done ? 54 : 64;
    const px = r.width - pillW - 4;
    g.fillStyle(v.done ? COLORS.harvest : LOBBY.gold, 1);
    g.fillRoundedRect(px, 4, pillW, r.height - 8, (r.height - 8) / 2);
    c.add([
      g,
      addText(this, 14, r.height / 2, wt(guideLabel(v)), 13, LOBBY.text, true).setOrigin(0, 0.5),
      addText(
        this,
        px + pillW / 2,
        r.height / 2,
        action,
        13,
        v.done ? '#ffffff' : '#5a3a1c',
        true,
      ).setOrigin(0.5),
    ]);
    makeTapArea(c, r.width, r.height);
    c.on('pointerup', () => this.tapGuide());
    this.guideBox = c;
    if (v.done) {
      this.tweens.add({ targets: c, alpha: 0.82, duration: 700, yoyo: true, repeat: -1 });
    } else {
      // 目標外面那一圈
      const t = spot.rect;
      const ring = this.add.graphics().setDepth(6);
      ring.lineStyle(3, 0xfff1b8, 1);
      ring.strokeRoundedRect(t.x - 4, t.y - 4, t.width + 8, t.height + 8, 14);
      ring.lineStyle(1.5, 0xb5651d, 1);
      ring.strokeRoundedRect(t.x - 6, t.y - 6, t.width + 12, t.height + 12, 16);
      this.tweens.add({ targets: ring, alpha: 0.2, duration: 650, yoyo: true, repeat: -1 });
      this.guideRing = ring;
    }
    this.patchGuideDebug();
  }

  private patchGuideDebug(): void {
    const lobby = window.__WGZ__?.lobby;
    if (!lobby) return;
    const v = guideView(getState());
    patchDebug({
      lobby: {
        ...lobby,
        guide: v
          ? {
              index: v.index,
              total: v.total,
              id: v.step.id,
              done: v.done,
              label: wt(guideLabel(v)),
              action: guideAction(v),
              rect: this.layout.guide,
              ring: v.done ? null : this.guideSpot(v.step.target).rect,
            }
          : null,
      },
    });
  }

  /** 點橫幅：做完了就領禮物（連著做完的一起領），還沒做完就帶去做 */
  private tapGuide(): void {
    if (this.busyWithPanel) return;
    const v = guideView(getState());
    if (!v) return;
    if (!v.done) {
      this.guideSpot(v.step.target).go();
      return;
    }
    const r = claimGuide(getState());
    if (r.count === 0) return;
    setState(r.state);
    playSfx('levelup');
    this.showToast(guideClaimText(r.count, r.reward, r.finished), r.finished ? 3200 : 2200);
    this.drawGuide();
    this.refresh();
  }

  // ---- 今日行程（T053） ----

  /** 橫幅現在畫的是什麼；和上次不一樣就要重畫 */
  private bannerKey(): string {
    const st = getState();
    const gv = guideView(st);
    if (gv) return `${gv.index}:${gv.done}`;
    const now = Date.now();
    if (!todayVisible(st, now, timeOptions())) return 'none';
    const v = todayView(st, now, timeOptions());
    return `today:${v.rows.map((r) => (r.done ? 1 : 0)).join('')}:${v.next?.title ?? ''}`;
  }

  /** 這一件要去的地方：主頁上哪一塊、點了做什麼 */
  private todaySpot(target: TodayTarget): { rect: Rect; go: () => void } {
    const L = this.layout;
    switch (target) {
      case 'reward':
        return { rect: L.shortcuts.reward, go: () => this.scene.start('SigninScene') };
      case 'pet':
        return { rect: this.petHit, go: () => this.showToast('點一下中間的夥伴，摸摸牠', 2200) };
      case 'mall':
        return { rect: L.shortcuts.shop, go: () => this.scene.start('MallScene') };
      case 'quest':
        return { rect: L.menu.quest, go: () => this.scene.start('QuestScene') };
      case 'rats':
        return { rect: L.shortcuts.rats, go: () => this.scene.start('RatScene') };
      default: {
        // 小遊戲：直接開那一個，玩完按返回回主頁
        const game = MINIGAMES.find((m) => m.id === target)!;
        return {
          rect: L.miniCards.train,
          go: () => this.scene.start(game.scene, { from: 'lobby' }),
        };
      }
    }
  }

  /** 橫幅右邊那顆「前往」的位置（畫面座標） */
  private todayPill(v: TodayView): Rect {
    const r = this.layout.guide;
    const pillW = v.next ? 64 : 54;
    return { x: r.x + r.width - pillW - 4, y: r.y + 4, width: pillW, height: r.height - 8 };
  }

  /**
   * 畫今日行程的橫幅（和新手指引同一格）：左邊寫下一件還沒做的事，右邊一顆「前往」；
   * 點右邊那顆直接去，點左邊打開整張清單。全部做完整條變金色，點了領禮物；領完就收起來到隔天。
   */
  private drawToday(): void {
    const st = getState();
    const now = Date.now();
    if (!todayVisible(st, now, timeOptions())) {
      this.patchTodayDebug();
      return;
    }
    const v = todayView(st, now, timeOptions());
    const r = this.layout.guide;
    const pill = this.todayPill(v);
    const c = this.add.container(r.x, r.y).setDepth(6);
    const g = this.add.graphics();
    drawPanel(g, 0, 0, r.width, r.height, r.height / 2, v.complete ? 0x8a5a1a : LOBBY.panel, 0.92);
    if (v.complete) {
      g.lineStyle(2, LOBBY.gold, 1);
      g.strokeRoundedRect(1, 1, r.width - 2, r.height - 2, r.height / 2 - 1);
    }
    g.fillStyle(v.complete ? COLORS.harvest : LOBBY.gold, 1);
    g.fillRoundedRect(pill.x - r.x, 4, pill.width, pill.height, pill.height / 2);
    c.add([
      g,
      addText(this, 14, r.height / 2, wt(todayLabel(v)), 13, LOBBY.text, true).setOrigin(0, 0.5),
      addText(
        this,
        pill.x - r.x + pill.width / 2,
        r.height / 2,
        todayAction(v),
        13,
        v.complete ? '#ffffff' : '#5a3a1c',
        true,
      ).setOrigin(0.5),
    ]);
    makeTapArea(c, r.width, r.height);
    c.on('pointerup', (p: Phaser.Input.Pointer) => this.tapToday(p.worldX >= pill.x - 6));
    this.guideBox = c;
    if (v.complete) {
      this.tweens.add({ targets: c, alpha: 0.82, duration: 700, yoyo: true, repeat: -1 });
    } else if (v.next) {
      const t = this.todaySpot(v.next.target).rect;
      const ring = this.add.graphics().setDepth(6);
      ring.lineStyle(3, 0xfff1b8, 1);
      ring.strokeRoundedRect(t.x - 4, t.y - 4, t.width + 8, t.height + 8, 14);
      ring.lineStyle(1.5, 0xb5651d, 1);
      ring.strokeRoundedRect(t.x - 6, t.y - 6, t.width + 12, t.height + 12, 16);
      this.tweens.add({ targets: ring, alpha: 0.2, duration: 650, yoyo: true, repeat: -1 });
      this.guideRing = ring;
    }
    this.patchTodayDebug();
  }

  private patchTodayDebug(): void {
    const lobby = window.__WGZ__?.lobby;
    if (!lobby) return;
    const st = getState();
    const now = Date.now();
    if (guideView(st) || !todayVisible(st, now, timeOptions())) {
      patchDebug({ lobby: { ...lobby, today: null } });
      return;
    }
    const v = todayView(st, now, timeOptions());
    patchDebug({
      lobby: {
        ...lobby,
        today: {
          done: v.done,
          total: v.total,
          complete: v.complete,
          next: v.next?.id ?? null,
          label: wt(todayLabel(v)),
          action: todayAction(v),
          rect: this.layout.guide,
          go: this.todayPill(v),
          ring: v.next ? this.todaySpot(v.next.target).rect : null,
          panel: this.todayPanelDebug,
        },
      },
    });
  }

  /** 點橫幅：全部做完就領禮物；還沒做完，點右邊那顆直接去做，點左邊打開清單 */
  private tapToday(onPill: boolean): void {
    if (this.busyWithPanel) return;
    const v = todayView(getState(), Date.now(), timeOptions());
    if (v.complete) {
      this.claimTodayGift();
      return;
    }
    if (onPill && v.next) this.todaySpot(v.next.target).go();
    else this.openTodayPanel();
  }

  private claimTodayGift(): void {
    const r = claimToday(getState(), Date.now(), timeOptions());
    if (!r.ok) return;
    setState(r.state);
    playSfx('levelup');
    this.showToast(todayClaimText(r.reward), 3000);
    this.drawGuide();
    this.refresh();
  }

  private closeTodayPanel(): void {
    this.todayPanel?.destroy();
    this.todayPanel = null;
    this.todayPanelDebug = null;
    this.patchTodayDebug();
  }

  /** 今日行程的清單：每一件做了沒，還沒做的右邊有「前往」 */
  private openTodayPanel(): void {
    if (this.busyWithPanel) return;
    const v = todayView(getState(), Date.now(), timeOptions());
    const P = todayPanelLayout(v.rows.length);
    const { layer, box } = openModal(this, P.size, () => this.closeTodayPanel(), COLORS.harvest);
    this.todayPanel = layer;
    const at = (r: Rect): Rect => ({ ...r, x: box.x + r.x, y: box.y + r.y });
    const cx = box.x + box.width / 2;
    layer.add(
      addText(
        this,
        cx,
        box.y + 14,
        `今日行程 ${v.done}／${v.total}`,
        20,
        COLORS.ink,
        true,
      ).setOrigin(0.5, 0),
    );
    const close = at(P.close);
    const x = this.add.container(close.x, close.y);
    x.add(
      addText(this, close.width / 2, close.height / 2, '✕', 20, COLORS.inkSoft, true).setOrigin(
        0.5,
      ),
    );
    makeTapArea(x, close.width, close.height);
    x.on('pointerup', () => this.closeTodayPanel());
    layer.add(x);
    const rows = v.rows.map((row, i) => {
      const r = at(P.rows[i]);
      const go = at(P.go[i]);
      const g = this.add.graphics();
      g.fillStyle(row.done ? 0xeaf3df : 0xffffff, 1);
      g.lineStyle(2, row.done ? 0x9cc27f : COLORS.cardBorder, 1);
      g.fillRoundedRect(r.x, r.y, r.width, r.height, 10);
      g.strokeRoundedRect(r.x, r.y, r.width, r.height, 10);
      layer.add([
        g,
        addText(
          this,
          r.x + 12,
          r.y + r.height / 2,
          wt(row.short),
          14,
          row.done ? COLORS.inkSoft : COLORS.ink,
          true,
        ).setOrigin(0, 0.5),
      ]);
      if (row.done) {
        layer.add(
          addText(
            this,
            go.x + go.width / 2,
            go.y + go.height / 2,
            '✓ 完成',
            13,
            '#2f7d32',
            true,
          ).setOrigin(0.5),
        );
      } else {
        const label = row.target === 'pet' ? '怎麼做' : '前往 ›';
        layer.add(
          new Button(
            this,
            go,
            label,
            () => {
              this.closeTodayPanel();
              this.todaySpot(row.target).go();
            },
            13,
          ),
        );
      }
      return { id: row.id, done: row.done, rect: r, go: row.done ? null : go };
    });
    const gift = rewardText(v.reward);
    layer.add(
      addText(
        this,
        cx,
        box.y + P.footY,
        v.complete
          ? `全部做完了！關掉以後點橫幅領 ${rewardText(v.reward)}`
          : `全部做完可以領 ${gift}`,
        13,
        v.complete ? '#b5651d' : COLORS.inkSoft,
        v.complete,
      ).setOrigin(0.5, 0),
    );
    this.todayPanelDebug = { rows, close };
    this.patchTodayDebug();
  }

  /** 左上：大頭像（金框）+ 城主等級 + 總戰力 */
  private drawAccount(): void {
    const r = this.layout.account;
    const st = getState();
    const c = this.add.container(r.x, r.y);
    const g = this.add.graphics();
    const R = r.height / 2 - 3;
    const cx = R + 3;
    const cy = r.height / 2;
    // 文字底條（從頭像右側延伸出去，右端淡出）
    drawPanel(g, cx, 8, r.width - cx, r.height - 16, 14, LOBBY.panel, 0.85);
    drawPaw(g, r.width - 36, r.height - 22, 5, LOBBY.gold, 0.45);
    // 頭像
    // 頭像（T064）：城主名片上挑的夥伴，沒挑就是主頁夥伴
    const d = avatarDog(st);
    g.fillStyle(0xfff6e8, 1);
    g.fillCircle(cx, cy, R);
    drawDogHead(g, cx, cy + 4, R * 0.62, d.color, d.accent, {
      ...headLook(st, d.id),
      breed: d.breed,
      photo: d.id,
    });
    // 頭像框（T062）：城主名片上挑的那個
    drawAvatarFrame(g, cx, cy, R, shownFrame(st));
    const tx = cx + R + 10;
    // 城主名字（T061）、稱號、總戰力，最下面一條細的經驗條；等級改成頭像下面的小牌子
    const textW = r.width - tx - 8;
    const name = addText(this, tx, 9, profileName(st), 15, LOBBY.goldText, true);
    if (name.width > textW) name.setScale(textW / name.width);
    const need = lordExpNeeded(st.lord.level);
    const barW = Math.max(40, r.width - tx - 30);
    const barY = r.height - 14;
    g.fillStyle(0x000000, 0.35);
    g.fillRoundedRect(tx, barY, barW, 4, 2);
    g.fillStyle(LOBBY.gold, 1);
    const fill = need === 0 ? barW : Math.max(0, Math.min(1, st.lord.exp / need)) * barW;
    if (fill >= 2) g.fillRoundedRect(tx, barY, fill, 4, 2);
    // 等級小牌子：壓在頭像下緣
    const lv = addText(
      this,
      cx,
      r.height - 9,
      `Lv.${st.lord.level}`,
      12,
      '#fff6e8',
      true,
    ).setOrigin(0.5);
    const lvW = lv.width + 12;
    g.fillStyle(0x8a5a1a, 1);
    g.fillRoundedRect(cx - lvW / 2, r.height - 17, lvW, 16, 8);
    g.lineStyle(1.5, LOBBY.gold, 1);
    g.strokeRoundedRect(cx - lvW / 2, r.height - 17, lvW, 16, 8);
    c.add([
      g,
      name,
      lv,
      addText(this, tx, 27, shownTitle(st), 13, LOBBY.text, true),
      addText(this, tx, 42, `總戰力 ${formatAmount(teamPower(st, st.team))}`, 13, LOBBY.text, true),
      // 設定小齒輪
      addText(this, r.width - 8, r.height - 10, '⚙', 15, LOBBY.goldText).setOrigin(1, 1),
    ]);
    // 有還沒看過的新稱號：頭像右上角亮紅點（T060）
    this.titleDot = this.add
      .circle(cx + R * 0.72, cy - R * 0.72, 7, 0xe0452c)
      .setStrokeStyle(2, 0xffffff)
      .setVisible(freshTitleIds(st).length + freshFrameIds(st).length > 0);
    c.add(this.titleDot);
    makeTapArea(c, r.width, r.height);
    c.on('pointerup', () => this.openSettings());
  }

  /** 季節與天氣那一行字（T054），例：「冬・下雪」 */
  private weatherText(): string {
    return weatherChipText(
      getState().settings.weather,
      seasonOf(Date.now(), timeOptions()),
      this.scenery?.weather ?? 'clear',
    );
  }

  /** 點天氣小牌子（T055）：開或關天氣。關掉後主頁固定晴天，沒有雨雪霧、雨聲與傘 */
  private toggleWeather(): void {
    if (this.busyWithPanel) return;
    const st = getState();
    const on = !st.settings.weather;
    setState({ ...st, settings: { ...st.settings, weather: on } });
    playSfx('tap');
    this.drawBackground();
    this.showToast(weatherToggleText(on), 2400);
  }

  /** 天氣小牌子（T054）：陣營徽章右邊，一個小圖示加「冬・下雪」；換背景時跟著重畫，點一下開關天氣（T055） */
  private drawWeatherChip(): void {
    this.weatherChip?.destroy();
    const f = this.layout.faction;
    const weather = this.scenery?.weather ?? 'clear';
    const label = addText(
      this,
      f.height + 2,
      f.height / 2,
      this.weatherText(),
      13,
      LOBBY.text,
      true,
    );
    label.setOrigin(0, 0.5);
    const width = Math.ceil(f.height + 2 + label.width + 12);
    const c = this.add.container(f.x + f.width + 8, f.y);
    const g = this.add.graphics();
    drawPanel(g, 0, 0, width, f.height, f.height / 2, LOBBY.panel, 0.78);
    drawWeatherIcon(g, f.height / 2, f.height / 2, weather);
    c.add([g, label]);
    // 排在場景上面、其他介面下面：開著設定面板換畫質重畫時才不會蓋到面板
    c.setDepth(-5);
    makeTapArea(c, width, f.height);
    c.on('pointerup', () => this.toggleWeather());
    this.weatherChip = c;
    this.weatherChipRect = { x: c.x, y: c.y, width, height: f.height };
    const lobby = window.__WGZ__?.lobby;
    if (lobby) patchDebug({ lobby: { ...lobby, weatherChip: this.weatherChipRect } });
  }

  /** 陣營徽章（T029）：帳號卡旁邊，寫著汪國或喵國，點了去陣營積分戰（T030） */
  private drawFaction(): void {
    const r = this.layout.faction;
    const f = playerFaction(getState());
    const c = this.add.container(r.x, r.y);
    const g = this.add.graphics();
    const color = f === 'cat' ? 0x5a6fb0 : 0xb5651d;
    drawPanel(g, 0, 0, r.width, r.height, r.height / 2, LOBBY.panel, 0.9);
    g.fillStyle(color, 1);
    g.fillCircle(r.height / 2, r.height / 2, r.height / 2 - 4);
    drawPaw(g, r.height / 2, r.height / 2 + 1, 3.2, 0xffffff, 0.95);
    c.add([
      g,
      addText(
        this,
        r.height + 2,
        r.height / 2,
        `${FACTION_NAMES[f]} ›`,
        14,
        LOBBY.text,
        true,
      ).setOrigin(0, 0.5),
    ]);
    makeTapArea(c, r.width, r.height);
    // 點了去陣營積分戰（T030）；換陣營在那個畫面的右下角
    c.on('pointerup', () => this.scene.start('WarScene'));
    this.factionDot = this.add
      .circle(r.x + r.width - 2, r.y + 3, 6, 0xe0452c)
      .setStrokeStyle(2, 0xffffff)
      .setVisible(false);
  }

  /** 右上資源列（各帶「＋」）與信箱 */
  private drawResources(): void {
    const keys = Object.keys(RESOURCE_LABELS) as (keyof Resources)[];
    keys.forEach((key, i) => {
      const r = this.layout.resources[i];
      const g = this.add.graphics();
      drawPanel(g, r.x, r.y, r.width, r.height, r.height / 2, LOBBY.panel, 0.85);
      g.fillStyle(LOBBY.gold, 1);
      g.fillCircle(r.x + r.width - 15, r.y + r.height / 2, r.height / 2 - 6);
      const ix = r.x + 16;
      const iy = r.y + r.height / 2;
      if (key === 'food') {
        g.fillStyle(0xf2c14e, 1);
        g.fillEllipse(ix, iy, 12, 18);
      } else {
        drawLobbyIcon(g, 'train', ix, iy, 9, 0xf5f0e6);
      }
      this.resourceTexts[key] = addText(this, r.x + 30, iy, '', 14, LOBBY.text, true)
        .setOrigin(0, 0.5)
        .setName(`resource-${key}`);
      // ＋：去商城（T039）
      addText(this, r.x + r.width - 15, iy, '+', 16, '#5a3a1c', true).setOrigin(0.5);
      // 整條都可以點（T008：原本只有「＋」那個小字點得到）
      const hit = tapRect(r);
      this.add
        .zone(hit.x, hit.y, hit.width, hit.height)
        .setOrigin(0, 0)
        .setInteractive({ cursor: 'pointer' })
        .on('pointerup', () => this.scene.start('MallScene'));
    });

    // 信箱（T040）：有信還沒看、或附件還沒領就亮紅點
    this.mailShortcut = new RoundShortcut(this, this.layout.mail, '信箱', 'mail', 0x6b4a2e, () =>
      this.scene.start('MailScene'),
    );
  }

  /** 右上第二列：召募／商城／獎勵 */
  private drawShortcuts(): void {
    const S = this.layout.shortcuts;
    // 我的家（T033）：腳印按鈕，汪國是狗腳印、喵國是貓腳印
    const cat = playerFaction(getState()) === 'cat';
    // 活動事件：刺青老鼠幫（T034），在活動時段才出現，今天還有幾波沒打就亮紅點
    const st = getState();
    if (ratVisible(st, Date.now(), timeOptions())) {
      new RoundShortcut(this, S.rats, '老鼠幫', 'rat', 0x6f6a78, () =>
        this.scene.start('RatScene'),
      ).setDot(ratWavesLeft(st, Date.now(), timeOptions()) > 0);
    }
    new RoundShortcut(
      this,
      S.home,
      '我的家',
      cat ? 'pawCat' : 'paw',
      cat ? 0xd9708f : 0xb5651d,
      () => this.scene.start('HomeScene'),
    );
    // 圖鑑（T038）：有收集獎勵可以領就亮紅點
    this.codexShortcut = new RoundShortcut(this, S.codex, '圖鑑', 'codex', 0x8e6bb0, () =>
      this.scene.start('CodexScene'),
    );
    new RoundShortcut(this, S.recruit, '召募', 'recruit', 0xa83a2b, () =>
      this.scene.start('RecruitScene'),
    ).setDot(true);
    // 商城（T039）：今天的每日禮物還沒領就亮紅點
    this.mallShortcut = new RoundShortcut(this, S.shop, '商城', 'shop', 0x3f7fa8, () =>
      this.scene.start('MallScene'),
    );
    // 獎勵：七日簽到（T026），今天還沒簽就亮紅點
    this.rewardShortcut = new RoundShortcut(this, S.reward, '獎勵', 'reward', 0x4f8a3c, () =>
      this.scene.start('SigninScene'),
    );
  }

  /** 左側功能選單 */
  private drawMenu(): void {
    const M = this.layout.menu;
    const compact = this.layout.menuCompact;
    new MenuItem(this, M.team, '武將', 'team', compact, () => this.scene.start('TeamScene'));
    this.questItem = new MenuItem(this, M.quest, '任務', 'quest', compact, () =>
      this.scene.start('QuestScene'),
    );
    new MenuItem(this, M.bag, '倉庫', 'bag', compact, () => this.scene.start('GearScene'));
    new MenuItem(this, M.background, '背景', 'background', compact, () => this.switchBackground());
  }

  /** 右側大卡片 */
  private drawCards(): void {
    const L = this.layout;
    const st = getState();
    const leader = findDog(st.team[0] ?? st.lobbyDogId) ?? DOGS[0];
    this.expeditionCard = new LobbyCard(
      this,
      L.expedition,
      {
        title: '出征',
        icon: 'battle',
        color: 0xb5452b,
        subtitle: '',
        frame: L.expeditionCard,
        decorate: (g, w, h) => {
          // 右側淡淡的隊長頭像
          g.fillStyle(0xffffff, 0.12);
          g.fillCircle(w - h * 0.34, h * 0.36, h * 0.3);
          drawDogHead(g, w - h * 0.34, h * 0.39, h * 0.19, leader.color, leader.accent, {
            breed: leader.breed,
            photo: leader.id,
          });
        },
      },
      () => this.scene.start('CampaignScene'),
    );

    const unlocked = STORIES.filter((s) => isStoryUnlocked(st, s)).length;
    this.storyCard = new LobbyCard(
      this,
      L.story,
      {
        title: '劇情',
        icon: 'story',
        color: 0x6a4f98,
        subtitle: `第 ${REGIONS[currentChapterIndex(st)].chapter} 章 ${REGIONS[currentChapterIndex(st)].name}`,
        corner: `${unlocked} / ${STORIES.length}`,
        decorate: (g, w, h) => {
          g.fillStyle(0xffffff, 0.1);
          g.fillTriangle(w * 0.45, h, w * 0.75, h * 0.25, w, h);
          g.fillTriangle(w * 0.62, h, w * 0.88, h * 0.4, w, h * 0.7);
        },
      },
      () => this.scene.start('StoryScene', { mode: 'list' }),
    );

    const faint =
      (icon: 'event' | 'train') => (g: Phaser.GameObjects.Graphics, w: number, h: number) => {
        const ic = this.add.graphics();
        g.fillStyle(0xffffff, 0.1);
        g.fillCircle(w * 0.72, h * 0.58, Math.min(w, h) * 0.34);
        ic.destroy();
        drawLobbyIcon(g, icon, w * 0.72, h * 0.58, Math.min(w, h) * 0.2, 0xfff6e8);
      };
    new LobbyCard(
      this,
      L.miniCards.event,
      // 活動卡先給登天塔用（爬塔，每週重置）
      {
        title: '爬塔',
        icon: 'event',
        color: 0xc7832b,
        ...(towerOpen(st) ? {} : { tag: '第三章後開放' }),
        decorate: faint('event'),
      },
      () => this.scene.start('TowerScene'),
    );
    new LobbyCard(
      this,
      L.miniCards.train,
      { title: '訓練', icon: 'train', color: 0x2f7a74, decorate: faint('train') },
      () => this.scene.start('TrainingScene'),
    );
  }

  /** 出征卡底部：左邊體力條（點了補體力）、右邊「自動出征」勾選框；狗狗頭上是自動出征的結果提示 */
  private drawStatus(): void {
    const { landscape } = viewOf(this);
    const r = this.layout.status;
    this.progressBar = this.add.graphics();
    this.statusButton = new Button(this, r, '', () => this.openShop(), landscape ? 13 : 15);
    this.statusButton.setColor(0x6b4a2e);

    const a = this.layout.auto;
    const c = this.add.container(a.x, a.y);
    this.autoBox = this.add.graphics();
    c.add([
      this.autoBox,
      addText(this, 30, a.height / 2, '自動出征', landscape ? 13 : 15, LOBBY.text, true).setOrigin(
        0,
        0.5,
      ),
    ]);
    makeTapArea(c, a.width, a.height);
    c.on('pointerup', () => this.toggleAuto());

    this.autoBanner = new Button(this, this.layout.autoBanner, '', () => this.openSummary(), 15);
    this.autoBanner.setColor(COLORS.harvest).setDepth(5).setVisible(false).setEnabled(false);
  }

  /** 勾選框：打勾代表自動出征開著 */
  private drawAutoBox(on: boolean): void {
    if (this.autoDrawn === on) return;
    this.autoDrawn = on;
    const a = this.layout.auto;
    const g = this.autoBox;
    g.clear();
    drawPanel(g, 0, 0, a.width, a.height, a.height / 2, LOBBY.panel, 0.9);
    const cy = a.height / 2;
    g.fillStyle(on ? COLORS.harvest : 0xfff6e8, 1);
    g.lineStyle(2, LOBBY.gold, 1);
    g.fillRoundedRect(8, cy - 8, 16, 16, 4);
    g.strokeRoundedRect(8, cy - 8, 16, 16, 4);
    if (on) {
      g.lineStyle(3, 0xffffff, 1);
      g.beginPath();
      g.moveTo(11, cy);
      g.lineTo(15, cy + 4);
      g.lineTo(21, cy - 5);
      g.strokePath();
    }
  }

  // ---- 互動 ----

  private switchBackground(): void {
    const before = getState();
    const after = nextBackground(before);
    const owned = unlockedBackgrounds(before).length;
    if (after === before) {
      this.showToast(owned <= 1 ? '過關或參加活動可以取得更多背景' : '');
      return;
    }
    setState(after);
    this.drawBackground();
    const name = BACKGROUNDS.find((b) => b.id === after.backgroundId)?.name ?? '';
    this.showToast(`背景：${name}`);
    patchDebug({ lobby: { ...window.__WGZ__!.lobby!, background: after.backgroundId } });
  }

  private showToast(text: string, holdMs = 1600): void {
    this.toast?.destroy();
    if (!text) return;
    const { w, h } = viewOf(this);
    this.toast = addText(this, w / 2, h * 0.18, text, 16, '#ffffff', true)
      .setOrigin(0.5)
      .setAlign('center')
      .setBackgroundColor('#3b2a1acc')
      .setPadding(12, 6, 12, 6)
      .setDepth(90);
    const t = this.toast;
    this.tweens.add({
      targets: t,
      alpha: 0,
      delay: holdMs,
      duration: 400,
      onComplete: () => t.destroy(),
    });
  }

  private openSettings(): void {
    if (this.busyWithPanel) return;
    this.settings = new SettingsPanel(
      this,
      (qualityChanged) => {
        if (qualityChanged) {
          // 畫質也決定解析度（T008）：倍數有變就整個主頁重畫，設定面板接著開著
          if (applyRenderScale(this, getState().settings.quality)) {
            this.scene.restart({ openSettings: true });
            return;
          }
          this.drawBackground();
        }
        this.refresh();
      },
      () => {
        this.settings?.destroy();
        this.settings = null;
      },
    );
  }

  private get busyWithPanel(): boolean {
    return !!(this.settings || this.shop || this.summary || this.todayPanel);
  }

  private openShop(): void {
    // 體力先設成無限的期間不用補體力
    if (this.busyWithPanel || !limits.stamina) return;
    this.shop = new StaminaShop(this, 'stamina', '', () => {
      this.shop = null;
      this.refresh();
    });
  }

  private toggleAuto(): void {
    if (this.busyWithPanel) return;
    const st = tick();
    const on = !st.auto.enabled;
    setState(setAuto(st, on, Date.now()));
    if (on) {
      this.showToast(
        st.cleared.length > 0
          ? '自動出征已開：體力夠就自動打已通過的關卡'
          : '自動出征已開：先通過一關才會開始打',
      );
    } else {
      this.showToast('自動出征已關');
    }
    this.refresh();
  }

  /** 自動出征的結果摘要；看過就清掉 */
  private openSummary(): void {
    const sum = getState().auto.summary;
    if (this.busyWithPanel || !sum) return;
    const stages = Object.entries(sum.stages);
    const dogs = Object.entries(sum.dogs);
    const drops = Object.entries(sum.gear ?? {});
    const close = () => {
      this.summary?.destroy();
      this.summary = null;
      setState(clearAutoSummary(getState()));
      patchDebug({ autoSummary: null });
      this.refresh();
    };
    const { layer, box } = openModal(
      this,
      { width: 340, height: 190 + (stages.length + dogs.length + drops.length) * 24 },
      close,
      COLORS.harvest,
    );
    this.summary = layer;
    const cx = box.x + box.width / 2;
    let y = box.y + 32;
    const line = (t: string, size: number, color: string = COLORS.ink, bold = false) => {
      layer.add(addText(this, cx, y, t, size, color, bold).setOrigin(0.5));
      y += size + 8;
    };
    line('自動出征結果', 24, COLORS.ink, true);
    y += 4;
    line(`共 ${sum.runs} 場・勝 ${sum.wins}・敗 ${sum.runs - sum.wins}`, 17, '#4f8a3c', true);
    for (const [id, n] of stages) line(`${findStage(id)?.name ?? id} × ${n}`, 15, COLORS.inkSoft);
    line(
      `糧草 +${formatAmount(sum.reward.food)}・骨頭幣 +${formatAmount(sum.reward.bones)}`,
      17,
      COLORS.ink,
      true,
    );
    for (const [id, n] of drops) {
      line(`撿到裝備「${findGear(id)?.name ?? id}」× ${n}`, 15, '#b5651d', true);
    }
    for (const [id, d] of dogs) {
      line(
        `${findDog(id)?.name ?? id} 經驗 +${d.exp}${d.levels > 0 ? `・升 ${d.levels} 級！` : ''}`,
        15,
        d.levels > 0 ? '#b5651d' : COLORS.inkSoft,
        d.levels > 0,
      );
    }
    layer.add(
      addText(this, cx, box.y + box.height - 20, '點一下關閉', 14, COLORS.inkSoft).setOrigin(0.5),
    );
    // 點卡片本身也關閉
    const hit = this.add.zone(box.x, box.y, box.width, box.height).setOrigin(0, 0).setInteractive();
    hit.on('pointerup', close);
    layer.add(hit);
    patchDebug({
      autoSummary: { runs: sum.runs, wins: sum.wins, ...sum.reward, stages: { ...sum.stages } },
    });
  }

  /** 依目前狀態與時間更新畫面（資源、體力、自動出征、劇情紅點）；順便把體力與自動出征結算到現在 */
  private refresh(): void {
    const now = Date.now();
    const state = tick(now);
    // 主頁狗狗的傷好了（或剛掛彩）：整個畫面重畫一次
    if (!this.busyWithPanel && woundLevel(state, state.lobbyDogId, now) !== this.dogHurt) {
      this.scene.restart();
      return;
    }

    for (const key of Object.keys(this.resourceTexts) as (keyof Resources)[]) {
      const text = `${RESOURCE_LABELS[key]} ${formatAmount(state.resources[key])}`;
      const t = this.resourceTexts[key]!;
      if (t.text !== text) t.setText(text);
    }
    this.storyCard.setDot(
      STORIES.some((x) => isStoryUnlocked(state, x) && !state.seenStories.includes(x.id)),
    );
    // 任務有獎勵可領就亮紅點（T011）
    const questReady = claimableCount(state);
    this.questItem.setDot(questReady > 0);
    if (window.__WGZ__?.lobby && window.__WGZ__.lobby.questReady !== questReady) {
      window.__WGZ__.lobby.questReady = questReady;
    }
    // 今天還沒簽到就亮紅點（T026）
    const signin = signinReady(state, now, timeOptions());
    this.rewardShortcut.setDot(signin);
    this.factionDot?.setVisible(warReady(state, now, timeOptions()));
    if (window.__WGZ__?.lobby && window.__WGZ__.lobby.signinReady !== signin) {
      window.__WGZ__.lobby.signinReady = signin;
    }
    // 圖鑑有收集獎勵可以領就亮紅點（T038）
    const codexReady = codexClaimable(state);
    this.codexShortcut.setDot(codexReady > 0);
    if (window.__WGZ__?.lobby && window.__WGZ__.lobby.codexReady !== codexReady) {
      window.__WGZ__.lobby.codexReady = codexReady;
    }
    // 商城今天的每日禮物還沒領就亮紅點（T039）
    const mallReady = mallGiftReady(state, now, timeOptions());
    this.mallShortcut.setDot(mallReady);
    if (window.__WGZ__?.lobby && window.__WGZ__.lobby.mallReady !== mallReady) {
      window.__WGZ__.lobby.mallReady = mallReady;
    }
    const mailReady = mailPending(state, now, timeOptions());
    this.mailShortcut.setDot(mailReady > 0);
    if (window.__WGZ__?.lobby && window.__WGZ__.lobby.mailReady !== mailReady) {
      window.__WGZ__.lobby.mailReady = mailReady;
    }
    this.expeditionCard.setSubtitle(this.nextStageLabel());
    // 新手指引（T052）：這一步做完了、或換了一步，橫幅重畫
    // 今日行程（T053）也畫在同一格：做完一件、換日了一樣重畫
    if (this.bannerKey() !== this.guideKey) this.drawGuide();

    // 體力條：數字 + 下一點還要多久，上面一條細細的進度
    const r = this.layout.status;
    const value = state.stamina.value;
    const wait = msUntilNextPoint(state, now, timeOptions());
    this.statusButton.setText(
      !limits.stamina
        ? staminaText(value)
        : value >= STAMINA_MAX
          ? `${staminaText(value)} ＋`
          : `${staminaText(value)}・${formatCountdown(wait)} ＋`,
    );
    const p = limits.stamina ? Math.min(1, value / STAMINA_MAX) : 1;
    this.progressBar.clear();
    this.progressBar.fillStyle(COLORS.cardBorder, 1);
    this.progressBar.fillRoundedRect(r.x, r.y - 7, r.width, 4, 2);
    if (p > 0) {
      this.progressBar.fillStyle(p >= 1 ? COLORS.harvest : LOBBY.gold, 1);
      this.progressBar.fillRoundedRect(r.x, r.y - 7, Math.max(4, r.width * p), 4, 2);
    }

    this.drawAutoBox(state.auto.enabled);
    const runs = state.auto.summary?.runs ?? 0;
    this.autoBanner
      .setText(`自動出征打了 ${runs} 場・看結果`)
      .setVisible(runs > 0)
      .setEnabled(runs > 0);

    patchDebug({
      resources: { ...state.resources },
      status: { label: this.statusButton.text, enabled: this.statusButton.isEnabled, ...r },
      stamina: { value, max: STAMINA_MAX },
      auto: {
        enabled: state.auto.enabled,
        runs,
        toggle: this.layout.auto,
        banner: runs > 0 ? this.layout.autoBanner : null,
      },
    });
  }

  /** 出征卡副標：目前章節與下一個可打的關卡 */
  private nextStageLabel(): string {
    const st = getState();
    const region = REGIONS[currentChapterIndex(st)];
    const next = region.stages.find((x) => stageNodeState(st, x.id) === 'open');
    return `第 ${region.chapter} 章・${next ? `下一關 ${next.name}` : `${region.name}已全破`}`;
  }
}
