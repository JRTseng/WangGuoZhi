/// <reference types="vite/client" />

/** build 時由 vite.config.ts 注入 */
declare const __APP_VERSION__: string;
declare const __GIT_HASH__: string;

/** 給 Playwright 判斷遊戲狀態用，不影響遊戲邏輯。座標為遊戲座標（直式 390 x 844、橫式 844 x 390）。 */
interface WgzDebugState {
  scene: string;
  version: string;
  /** 訓練場的 3D 背景（T083）：訓練場、板凳寄宿、三個小遊戲共用 */
  drill3d?: 'off' | 'loading' | 'ready' | 'failed';
  /** 劇情的 3D 背景（T084）：回顧清單與播放共用 */
  story3d?: 'off' | 'loading' | 'ready' | 'failed';
  /** 選隊伍的 3D 背景（T085）：組隊編排與出征選隊伍共用 */
  team3d?: 'off' | 'loading' | 'ready' | 'failed';
  orientation?: 'portrait' | 'landscape';
  /** 目前遊戲尺寸，測試用來把遊戲座標換成頁面座標 */
  size?: { width: number; height: number };
  /** 畫布用幾倍解析度畫（T008） */
  renderScale?: number;
  resources?: { food: number; bones: number };
  backButton?: WgzRect;
  /** 音樂與音效（T016）：想播哪首、實際在播哪首、有沒有操作過、播過幾個音效 */
  audio?: {
    wanted: 'lobby' | 'battle' | 'boss' | 'home' | 'play' | 'tower' | null;
    playing: 'lobby' | 'battle' | 'boss' | 'home' | 'play' | 'tower' | null;
    /** 音樂與音效現在的音量倍數（T051）：中是 1 */
    musicGain: number;
    sfxGain: number;
    unlocked: boolean;
    running: boolean;
    sfxCount: number;
    lastSfx: string | null;
    /** 環境音（T055）：想播哪個（現在只有雨聲）、音量（音效關掉是 0）、實際有沒有在響 */
    ambience: 'rain' | null;
    ambienceLevel: number;
    ambiencePlaying: boolean;
  };
  /** 存檔狀態（T006）：這次是新遊戲／讀檔成功／壞檔重置，以及最後一次存檔有沒有成功 */
  save?: { load: 'new' | 'ok' | 'reset'; saveOk: boolean };

  /** Q 版廣場（T072） */
  plaza?: {
    /** 有沒有開動態（系統設定減少動態效果、或網址 ?motion=0 時是 false） */
    motion: boolean;
    pan: number;
    dragging: boolean;
    lineup: boolean;
    uiHidden: boolean;
    /** 2D 插畫分層或 3D 場景（T073）；3D 場景要下載 three.js，蓋好了 ready 才是 true */
    mode: '2d' | '3d';
    ready: boolean;
    view: { yaw: number; pitch: number } | null;
    buttons: { photo: WgzRect; hide: WgzRect; back: WgzRect; mode: WgzRect };
    layers: { name: string; x: number; art: 'image' | 'standin' }[];
    actors: {
      id: string;
      rect: WgzRect;
      foot: { x: number; y: number };
      scale: number;
      mode: 'rest' | 'walk' | 'greet' | 'pose';
      face: 'idle' | 'blink' | 'smile' | 'greet';
      art: 'image' | 'standin';
      line: string | null;
      bubble: WgzRect | null;
    }[];
  };

  /** 主頁 */
  lobby?: {
    dogId: string;
    dogAction: string;
    /** 主頁狗狗的受傷外觀（T014）：0 沒事、1 剛回來、2 掛彩 */
    dogHurt?: number;
    background: string;
    /** 背景裡有幾個會動的東西（低畫質是 0） */
    backgroundMoving?: number;
    /** 主頁的 3D 背景（T079）：沒開、載入中、好了、這台裝置開不了 */
    backdrop3d?: 'off' | 'loading' | 'ready' | 'failed';
    /** 主頁那隻狗畫多大（T025：版面的大小乘上體型） */
    dogScale?: number;
    /** 主頁現在的時段（T025）：dawn／day／dusk／night */
    dayTime?: string;
    /** 主頁現在的天氣（T054）：clear／fog／rain／snow／rainbow */
    weather?: string;
    /** 天氣開關（T055）、小牌子的位置、主頁角色有沒有撐傘（leaf／paper／null） */
    weatherOn?: boolean;
    weatherChip?: WgzRect;
    umbrella?: string | null;
    /** 主頁那一行季節與天氣的字（T054），例：「冬・下雪」 */
    weatherLabel?: string;
    /** 任務有幾個獎勵可以領（T011）；大於 0 時「任務」亮紅點 */
    questReady?: number;
    /** 今天還能不能簽到（T026）；可以時「獎勵」亮紅點 */
    signinReady?: boolean;
    /** 圖鑑有幾段收集獎勵可以領（T038）；大於 0 時「圖鑑」亮紅點 */
    codexReady?: number;
    /** 商城今天的每日禮物還沒領（T039）；true 時「商城」亮紅點 */
    mallReady?: boolean;
    /** 信箱有幾封信還沒看或附件還沒領（T040）；大於 0 時「信箱」亮紅點 */
    mailReady?: number;
    /** 城主等級、經驗與稱號 */
    lord?: {
      level: number;
      exp: number;
      title: string;
      name?: string;
      frame?: string;
      avatar?: string;
    };
    /** 剛拿到、還沒看過的稱號有幾個（T060）；大於 0 時帳號卡頭像亮紅點 */
    titleFresh?: number;
    /** 這次進主頁跳的新稱號通知（T060）；沒有是空字串 */
    titleToast?: string;
    /** 這次進主頁入袋的稱號賀禮骨頭幣（T061）；沒有是 0 */
    titleGift?: number;
    /** 剛拿到、還沒看過的頭像框有幾個（T063）；大於 0 時帳號卡頭像也亮紅點 */
    frameFresh?: number;
    /** 這次進主頁跳的新頭像框通知（T063）；沒有是空字串 */
    frameToast?: string;
    /** 這次進主頁入袋的頭像框賀禮骨頭幣（T063）；沒有是 0 */
    frameGift?: number;
    /** 主頁角色的好感度（T042）：等級、累積點數、今天還能不能摸、剛剛說的話、可以摸的範圍 */
    bond?: {
      level: number;
      points: number;
      canPet: boolean;
      line: string;
      hit: WgzRect;
      /** 主頁角色記下了幾句悄悄話（T049） */
      heard: number;
    };
    /** 新手指引的橫幅（T052）：帶到第幾步、做完沒、橫幅與目標那一圈的位置；全部領完是 null */
    guide?: {
      index: number;
      total: number;
      id: string;
      done: boolean;
      label: string;
      action: string;
      rect: WgzRect;
      ring: WgzRect | null;
    } | null;
    /** 今日行程的橫幅（T053）：新手指引帶完才有；今天全部做完並領過禮物是 null */
    today?: {
      done: number;
      total: number;
      complete: boolean;
      /** 下一件還沒做的 id；全部做完是 null */
      next: string | null;
      label: string;
      action: string;
      rect: WgzRect;
      /** 橫幅右邊那顆「前往」 */
      go: WgzRect;
      ring: WgzRect | null;
      /** 清單視窗開著的時候：每一列與「前往」的位置 */
      panel: {
        rows: { id: string; done: boolean; rect: WgzRect; go: WgzRect | null }[];
        close: WgzRect;
      } | null;
    } | null;
    buttons: Record<
      | 'account'
      | 'faction'
      | 'mail'
      | 'rats'
      | 'home'
      | 'codex'
      | 'recruit'
      | 'shop'
      | 'reward'
      | 'team'
      | 'quest'
      | 'bag'
      | 'background'
      | 'expedition'
      | 'story'
      | 'event'
      | 'train',
      WgzRect
    >;
  };
  /** 每日小遊戲「翻牌找夥伴」（T050） */
  match?: {
    /** 最後一次翻完到結算跳出來之間還是 play */
    phase: 'intro' | 'play' | 'result';
    /** 今天還有沒有獎勵可拿 */
    ready: boolean;
    dogId: string;
    best: number;
    total: number;
    /** 今天的經驗獎勵範圍（一對都沒配成～全部配成） */
    reward: { min: number; max: number };
    /** 開始前的選狗格子與「開始」按鈕 */
    pick: ({ id: string; selected: boolean } & WgzRect)[];
    start: WgzRect;
    /** 桌上每一張牌 */
    cells: WgzRect[];
    /** 每一張牌是第幾號夥伴（給測試用，蓋著的時候畫面上看不到） */
    faces: number[];
    /** 第幾號是哪個夥伴 */
    faceIds: string[];
    /** 每一張牌現在是不是翻開的（配成的、剛翻的第一張、上一次沒配成的兩張） */
    up: boolean[];
    /** 這一次已經翻開的第一張，沒有是 null */
    first: number | null;
    found: number;
    left: number;
    result: {
      found: number;
      tries: number;
      rewarded: boolean;
      newBest: boolean;
      exp: number;
      fromLevel: number;
      toLevel: number;
      snack: { id: string; amount: number } | null;
      again: WgzRect;
      back: WgzRect;
    } | null;
  };
  /** 每日小遊戲「聞聞挖寶」（T047） */
  dig?: {
    /** 最後一下挖完到結算跳出來之間還是 play */
    phase: 'intro' | 'play' | 'result';
    /** 今天還有沒有獎勵可拿 */
    ready: boolean;
    dogId: string;
    best: number;
    total: number;
    /** 今天的經驗獎勵範圍（一個都沒找到～全部找到） */
    reward: { min: number; max: number };
    /** 開始前的選狗格子與「開始」按鈕 */
    pick: ({ id: string; selected: boolean } & WgzRect)[];
    start: WgzRect;
    /** 場上每一格土堆 */
    cells: WgzRect[];
    /** 寶物埋在哪幾格（給測試用，畫面上看不到） */
    treasures: number[];
    /** 每一格現在的樣子：沒挖過 null、挖到寶物 0、很近 1、有點近 2、很遠 3 */
    marks: (0 | 1 | 2 | 3 | null)[];
    found: number;
    left: number;
    /** 這個陣營埋的是什麼（骨頭／小魚乾） */
    treasure: string;
    result: {
      found: number;
      digs: number;
      rewarded: boolean;
      newBest: boolean;
      exp: number;
      fromLevel: number;
      toLevel: number;
      snack: { id: string; amount: number } | null;
      again: WgzRect;
      back: WgzRect;
    } | null;
  };
  /** 每日小遊戲「接飛盤」（T022） */
  frisbee?: {
    phase: 'intro' | 'play' | 'result';
    /** 今天還有沒有獎勵可拿 */
    ready: boolean;
    dogId: string;
    best: number;
    total: number;
    /** 今天的經驗獎勵範圍（一個都沒接到～全部接到） */
    reward: { min: number; max: number };
    /** 開始前的選狗格子與「開始」按鈕 */
    cells: ({ id: string; selected: boolean } & WgzRect)[];
    start: WgzRect;
    field: WgzRect;
    /** 這一場每個飛盤的落點（畫面 x）、第幾毫秒丟、飛多久 */
    plan: { landX: number; at: number; flight: number }[];
    /** 每個飛盤接到沒；還沒落地是 null */
    outcomes: (boolean | null)[];
    catches: number;
    dogX: number;
    /** 這一場過了幾毫秒 */
    elapsed: number;
    result: {
      catches: number;
      rewarded: boolean;
      newBest: boolean;
      exp: number;
      fromLevel: number;
      toLevel: number;
      snack: { id: string; amount: number } | null;
      again: WgzRect;
      back: WgzRect;
    } | null;
  };
  /** 任務畫面（T011） */
  quest?: {
    tab: 'main' | 'daily' | 'weekly' | 'feat';
    /** 分頁按鈕與各自有幾個獎勵可領 */
    tabs: Record<'main' | 'daily' | 'weekly' | 'feat', WgzRect & { count: number }>;
    claimAll: WgzRect & { count: number };
    rows: Array<
      WgzRect & {
        id: string;
        title: string;
        progress: number;
        target: number;
        done: boolean;
        claimed: boolean;
        food: number;
        bones: number;
        go: string | null;
        button: WgzRect;
      }
    >;
  };
  /** 選陣營畫面（T029） */
  faction?: {
    /** 現在的陣營；還沒選是空字串 */
    current: 'dog' | 'cat' | '';
    fresh: boolean;
    dog: WgzRect;
    cat: WgzRect;
  };
  /** 陣營積分戰畫面（T030） */
  war?: {
    faction: 'dog' | 'cat';
    points: number;
    dog: number;
    cat: number;
    leader: 'dog' | 'cat';
    claimed: number[];
    claimable: number[];
    hasResult: boolean;
    claim: WgzRect;
    result: WgzRect | null;
    switch: WgzRect;
  };
  /** 城主名片畫面（T058） */
  profile?: {
    /** 畫面上顯示的名字（沒取是預設名字） */
    name: string;
    /** 玩家有沒有自己取名字 */
    named: boolean;
    rename: WgzRect;
    /** 現在顯示的稱號（T059） */
    title: string;
    titleButton: WgzRect;
    /** 「換稱號」按鈕上有沒有紅點（T060：有還沒看過的新稱號） */
    titleDot: boolean;
    /** 選稱號的視窗；沒開是 null */
    titles: {
      close: WgzRect;
      owned: number;
      total: number;
      cells: {
        id: string;
        name: string;
        unlocked: boolean;
        chosen: boolean;
        progress: number;
        goal: number;
        /** 剛拿到、標著「新」（T060） */
        fresh: boolean;
        /** 拿到時送的骨頭幣（T061） */
        bones: number;
        rect: WgzRect;
      }[];
    } | null;
    /** 現在用的頭像框 id（T062；空字串是預設金邊）與名字 */
    frame: string;
    frameName: string;
    /** 名片上的頭像：點了開選頭像框的視窗 */
    frameButton: WgzRect;
    /** 頭像上有沒有紅點（T063：有還沒看過的新頭像框） */
    frameDot: boolean;
    /** 名片上畫的頭像是哪一隻（T064），和玩家自己挑的 id（空字串是跟著主頁夥伴） */
    avatar: string;
    avatarChosen: string;
    /** 「換頭像」按鈕 */
    avatarButton: WgzRect;
    /** 存成圖片（T066）：標題列右邊的按鈕、存過幾次、最後一次的檔名、怎麼交出去的（share／download）、圖有幾個位元組 */
    shot: { button: WgzRect; count: number; file: string; mode: string; bytes: number };
    /** 選頭像的視窗；沒開是 null */
    avatars: {
      close: WgzRect;
      /** 清單一共幾格（含第一格「跟著主頁」） */
      total: number;
      /** 現在的陣營篩選（T065）；只有一個陣營的夥伴時一律是 all */
      filter: 'all' | 'dog' | 'cat';
      /** 篩選那一排；只有一個陣營的夥伴時是空陣列 */
      tabs: {
        id: 'all' | 'dog' | 'cat';
        label: string;
        count: number;
        active: boolean;
        rect: WgzRect;
      }[];
      page: number;
      pages: number;
      /** 翻頁按鈕；只有一頁時是 null */
      prev: WgzRect | null;
      next: WgzRect | null;
      cells: { id: string; name: string; dogId: string; chosen: boolean; rect: WgzRect }[];
    } | null;
    /** 選頭像框的視窗；沒開是 null */
    frames: {
      close: WgzRect;
      owned: number;
      total: number;
      cells: {
        id: string;
        name: string;
        unlocked: boolean;
        chosen: boolean;
        progress: number;
        goal: number;
        /** 剛拿到、標著「新」（T063） */
        fresh: boolean;
        /** 拿到時送的骨頭幣（T063） */
        bones: number;
        rect: WgzRect;
      }[];
    } | null;
    card: WgzRect;
    stats: { id: string; label: string; value: string; note: string; rect: WgzRect }[];
  };
  /** 活動事件「刺青老鼠幫」畫面（T034） */
  rats?: {
    /** 這個畫面的天氣（T057） */
    weather: string;
    open: boolean;
    tier: number;
    wavesLeft: number;
    total: number;
    fight: WgzRect | null;
  };
  /** 登天塔畫面 */
  tower?: {
    /** 這個畫面的天氣（T057） */
    weather: string;
    /** 3D 背景（T081）：off 沒開、loading 還在蓋、ready 換上去了、failed 這台開不了 */
    backdrop3d: 'off' | 'loading' | 'ready' | 'failed';
    open: boolean;
    floor: number;
    last: number;
    best: number;
    /** 下一層（登頂了是 0） */
    next: number;
    gear: number[];
    fight: WgzRect | null;
    sweep: WgzRect | null;
    sweepTo: number;
  };
  /** 商城畫面（T039）：每一格是購買按鈕的位置與那樣商品 */
  mall?: {
    goods: Array<
      WgzRect & {
        slot: number;
        kind: 'gift' | 'snack' | 'snackPack' | 'shards' | 'rareShards' | 'gear';
        text: string;
        currency: 'free' | 'food' | 'bones';
        price: number;
        limit: number;
        left: number;
        block: 'unknown' | 'sold-out' | 'food' | 'bones' | null;
      }
    >;
    /** 最後一次跳出的提示 */
    toast: string;
  };
  /** 信箱畫面（T040） */
  mail?: {
    /** 這一頁的信（位置是清單那一列） */
    rows: Array<
      WgzRect & { id: string; kind: string; title: string; read: boolean; claimed: boolean }
    >;
    /** 信箱裡全部的信的 id，照畫面上的順序 */
    ids: string[];
    page: number;
    pages: number;
    prev: WgzRect;
    next: WgzRect;
    /** 打開的那封信；信箱空了是 null */
    open: {
      id: string;
      from: string;
      title: string;
      gifts: string[];
      read: boolean;
      claimed: boolean;
    } | null;
    claim: WgzRect & { enabled: boolean };
    remove: WgzRect & { enabled: boolean };
    claimAll: WgzRect & { count: number };
    clean: WgzRect & { count: number };
    /** 最後一次跳出的提示 */
    toast: string;
  };
  /** 圖鑑畫面（T038） */
  codex?: {
    /** 開著哪一頁（T043 起多了裝備與背景兩頁；欄位名字沿用 T038 的） */
    faction: 'dog' | 'cat' | 'gear' | 'background';
    owned: number;
    total: number;
    /** 分頁；count 是那一頁有幾段獎勵可以領 */
    tabs: Record<'dog' | 'cat' | 'gear' | 'background', WgzRect & { count: number }>;
    claim: WgzRect & { count: number };
    milestones: Array<{
      id: string;
      target: number;
      bones: number;
      done: boolean;
      claimed: boolean;
    }>;
    /** current：背景頁才有，主頁現在用的是不是這一張 */
    cells: Array<WgzRect & { id: string; rarity: string; owned: boolean; current?: boolean }>;
    /** 開著說明視窗的裝備 id（T043） */
    gearInfo: string | null;
    gearInfoClose?: WgzRect | null;
    /** 主頁現在用的背景（T043） */
    background: string;
    /** 開著資料視窗的角色 id */
    panel: string | null;
    panelClose: WgzRect | null;
    /** 資料視窗右半邊是哪一頁（T041）；沒開視窗是 null */
    panelTab: 'skills' | 'story' | 'lines' | null;
    /** 換頁按鈕 */
    panelTabButton: WgzRect | null;
  };
  /** 七日簽到畫面（T026） */
  signin?: {
    /** 今天還能不能領 */
    ready: boolean;
    /** 今天要領（或已經領了）的是第幾格，0～6 */
    index: number;
    /** 累計簽到幾天 */
    total: number;
    /** 這一輪已經連續簽了幾格 */
    streak: number;
    /** 上一輪因為漏簽斷掉 */
    broken: boolean;
    /** 第 7 天選了哪隻 SSR 狗（空字串是還沒選） */
    pick: string;
    /** 選狗的彈出框（開著才有） */
    picker: {
      cells: Array<WgzRect & { id: string; name: string; owned: boolean; picked: boolean }>;
      close: WgzRect;
    } | null;
    claim: WgzRect;
    cells: Array<
      WgzRect & {
        day: number;
        status: 'claimed' | 'today' | 'later';
        text: string;
        food: number;
        bones: number;
        snack: { id: string; amount: number } | null;
        shards: { dogId: string; amount: number } | null;
      }
    >;
  };
  /** 主頁出征卡底部的體力條（點了補體力） */
  status?: { label: string; enabled: boolean } & WgzRect;
  /** 目前體力（T019） */
  stamina?: { value: number; max: number };
  /** 主頁的自動出征：勾選框、累積了幾場還沒看、提示條（沒有結果為 null） */
  auto?: { enabled: boolean; runs: number; toggle: WgzRect; banner: WgzRect | null };
  /** 自動出征結果摘要視窗，沒開為 null */
  autoSummary?: {
    runs: number;
    wins: number;
    food: number;
    bones: number;
    stages: Record<string, number>;
  } | null;
  /** 補體力／加購次數的小視窗，沒開為 null */
  shop?: {
    kind: 'stamina' | 'runs';
    enabled: boolean;
    message: string;
    /** 今天還能買幾次 */
    left: number;
    ok: WgzRect;
    cancel: WgzRect;
  } | null;
  /** 結算面板顯示的獎勵與勝負，沒開為 null */
  result?: { food: number; bones: number; win: boolean; newDogId?: string } | null;
  /** 這一仗的關卡星星（T070）：這次幾顆、最好幾顆、多拿幾顆、送多少骨頭幣；沒有星星為 null */
  stageStars?: { stars: number; best: number; fresh: number; bones: number } | null;
  /** 結算面板上的「下一關」按鈕與它會去的關卡；沒有按鈕為 null */
  nextButton?: (WgzRect & { stageId: string }) | null;
  /** 「下一關」旁邊的「自動」勾選框：有沒有勾、倒數剩幾秒（沒在倒數為 null） */
  nextAuto?: (WgzRect & { on: boolean; seconds?: number | null }) | null;
  /** 這一仗掉的裝備 id（T014）；結算面板沒開或沒掉為 null */
  drop?: string | null;
  /** 結算面板上每隻狗的經驗與升級（T005），沒開為 null */
  growth?:
    | {
        dogId: string;
        exp: number;
        fromLevel: number;
        toLevel: number;
        attack: { fixed: number; bonus: number };
        defense: { fixed: number; bonus: number };
      }[]
    | null;
  /** 訓練場（TrainingScene） */
  training?: {
    /** 改台詞的打字視窗是不是開著（T017） */
    lineEditor: boolean;
    /** 餵零食的視窗；沒開為 null */
    feed?: {
      dogId: string;
      level: number;
      exp: number;
      rows: { id: string; count: number; enabled: boolean; one: WgzRect; ten: WgzRect }[];
      close: WgzRect;
    } | null;
    /** 右上角進板凳寄宿的按鈕（T021）：幾隻在寄宿／幾個位子 */
    boardingButton: { count: number; slots: number } & WgzRect;
    /** 寄宿左邊進每日小遊戲的按鈕（T022、T047）：還有沒有小遊戲今天有獎勵可拿（有就亮紅點） */
    minigameButton: { ready: boolean } & WgzRect;
    /** 點「小遊戲」開的選單（T047）：每個小遊戲一張卡（點了就進去）、今天還有沒有獎勵 */
    minigameMenu: {
      games: ({ id: 'frisbee' | 'dig' | 'match'; ready: boolean } & WgzRect)[];
      close: WgzRect;
    } | null;
    list: WgzRect;
    /** 目前的排序條件，以及說明列右邊的排序按鈕 */
    sort: 'rarity' | 'level' | 'power' | 'star' | 'role';
    sortChip: WgzRect;
    /** 「全部升星」按鈕：有幾隻狗的碎片夠升星（0 隻就不能按） */
    starAll: { ready: number; enabled: boolean } & WgzRect;
    scrollY: number;
    scrollMax: number;
    /** 目前糧草 */
    food: number;
    rows: ({
      id: string;
      /** 是不是在寄宿（T021） */
      boarding: boolean;
      level: number;
      exp: number;
      expNeed: number;
      attack: number;
      defense: number;
      power: number;
      /** 特訓按鈕（T020）：位置、已練次數、下一次花費、能不能按 */
      drill: {
        attack: { count: number; cost: number; enabled: boolean } & WgzRect;
        defense: { count: number; cost: number; enabled: boolean } & WgzRect;
      };
      /** 升星按鈕（T007）：目前幾星、手上碎片、升下一星要幾個、能不能按 */
      star: { star: number; shards: number; cost: number; enabled: boolean } & WgzRect;
      /** 「零食」小按鈕：點了開餵零食的視窗 */
      feedButton: WgzRect;
      /** 等級上限（看星數） */
      levelCap: number;
      /** 招式台詞那一條（T017）：點了可以改；line 是目前會喊的台詞，custom 代表是玩家自己填的 */
      skillLine: { skill: string; line: string; custom: boolean } & WgzRect;
    } & WgzRect)[];
  };
  /** 我的家（HomeScene，T033） */
  home?: {
    area: string;
    style: string;
    /** 現在的天氣（T056）；屋內看不到雨雪，但聽得到雨聲 */
    weather: string;
    /** 庭院裡雨絲、雪花、霧一共幾個會動的東西 */
    weatherMoving: number;
    /** 屋內或庭院的 3D 背景（T076、T077）：沒開、載入中、好了、這台裝置開不了 */
    backdrop3d: 'off' | 'loading' | 'ready' | 'failed';
    /** 家具的立體模型（T078）：沒開、載入中、好了、這台裝置開不了 */
    furniture3d: 'off' | 'loading' | 'ready' | 'failed';
    /** 每個角色手上的傘（順序同 residents）；沒撐是 null */
    umbrellas: (string | null)[];
    residents: string[];
    /** 擺出來的家具（這個場景的） */
    pieces: ({ id: string } & WgzRect)[];
    buttons: { style: WgzRect; furniture: WgzRect; residents: WgzRect; area: WgzRect };
    field: WgzRect;
    /** 最近一次跳出來的提示 */
    note: string;
    modal: {
      kind: string;
      cells: ({ id: string; on: boolean } & WgzRect)[];
      close: WgzRect;
      clear: WgzRect | null;
      prev: WgzRect | null;
      next: WgzRect | null;
    } | null;
    /** 住在家裡的角色現在可以點的範圍（T044）；牠們會走動，每一格更新 */
    pets: ({ id: string; level: number; canPet: boolean; moving: boolean } & WgzRect)[];
    /** 點了角色以後下面的互動卡（T044）：好感度、今天還能送幾次、三種零食 */
    card: {
      dogId: string;
      level: number;
      points: number;
      left: number;
      /** 玩家已經知道牠愛吃哪一種零食（T046）；還不知道是 null */
      fave: string | null;
      /** 牠剛說的話 */
      line: string;
      /** 記下了幾句悄悄話（T049） */
      heard: number;
      /** 這次送會加多少好感度（愛吃的加倍）；known：玩家已經知道這是牠愛吃的（T046） */
      gifts: ({ id: string; count: number; ok: boolean; gain: number; known: boolean } & WgzRect)[];
      close: WgzRect;
    } | null;
  };
  /** 倉庫（GearScene，T014） */
  gear?: {
    /** 現在在看哪隻狗 */
    dogId: string;
    tab: string;
    /** 狗狗下面那行提示（剛穿了什麼） */
    note: string;
    /** 總共擁有幾件裝備 */
    total: number;
    stats: {
      attack: number;
      defense: number;
      power: number;
      gearAttack: number;
      gearDefense: number;
    };
    prev: WgzRect;
    next: WgzRect;
    autoButton: WgzRect;
    /** 全部升星（T036）與現在有幾種裝備可以升 */
    starAllButton: WgzRect;
    starReady: number;
    /** 升星視窗；沒開為 null */
    starPanel: {
      gearId: string;
      star: number;
      ok: boolean;
      message: string;
      up: WgzRect;
      close: WgzRect;
    } | null;
    tabs: ({ key: string; active: boolean } & WgzRect)[];
    /** 五個裝備格：穿著的裝備 id，沒穿為 null */
    slots: ({ slot: string; gearId: string | null } & WgzRect)[];
    list: WgzRect;
    scrollY: number;
    scrollMax: number;
    /** 目前列出的裝備（已篩選），座標已扣掉捲動量 */
    items: ({
      id: string;
      slot: string;
      rarity: 'N' | 'R' | 'SR' | 'SSR';
      /** 擁有幾件、還沒被穿走的幾件 */
      count: number;
      spare: number;
      /** 現在這隻狗是不是穿著這一件 */
      wearing: boolean;
      /** 專屬裝備：只有這隻狗能穿（狗狗 id）；一般裝備為 null */
      exclusive: string | null;
      /** 幾星、現在材料夠不夠升星、點哪裡開升星視窗（T036） */
      star: number;
      canStar: boolean;
      icon: WgzRect;
      visible: boolean;
    } & WgzRect)[];
  };
  /** 召募畫面（T007） */
  recruit?: {
    buttons: { one: WgzRect; ten: WgzRect };
    /** 總共抽了幾次 */
    pulls: number;
    /** 再幾抽內必出 SSR */
    toPity: number;
    /** 已擁有幾隻／全部幾隻 */
    owned: number;
    total: number;
    /** 結果卡片還在一張一張跳出來 */
    revealing: boolean;
    /** 這次抽到的狗（照順序）與卡片位置 */
    results: ({
      dogId: string;
      rarity: 'N' | 'R' | 'SR' | 'SSR';
      isNew: boolean;
      shards: number;
    } & WgzRect)[];
  };
  /** 板凳寄宿畫面（T021） */
  boarding?: {
    /** 已開放幾個寄宿位 */
    open: number;
    /** 每小時大約拿多少經驗 */
    perHour: number;
    slots: ({
      state: 'dog' | 'empty' | 'locked';
      id?: string;
      /** 這次寄宿累積的經驗與升了幾級 */
      exp?: number;
      levels?: number;
      level?: number;
      /** 「接回」按鈕 */
      button?: WgzRect;
    } & WgzRect)[];
    list: WgzRect;
    scrollY: number;
    scrollMax: number;
    /** 還沒寄宿的狗：不能放的原因（可以放為 null）與「寄宿」按鈕 */
    rows: ({ id: string; level: number; block: string | null; button: WgzRect } & WgzRect)[];
  };
  /** 戰鬥畫面（BattleScene） */
  battle?: {
    stageId: string;
    /** 戰場的天氣（T057）與背景裡有幾個會動的東西 */
    weather: string;
    backgroundMoving: number;
    /** 戰鬥的 3D 背景（T080）：沒開、載入中、好了、這台裝置開不了 */
    backdrop3d: 'off' | 'loading' | 'ready' | 'failed';
    /** 打完才知道勝負（T023 起一步一步打），還在打的時候是 null */
    win: boolean | null;
    /** playing：播放中；result：已顯示結算 */
    phase: 'playing' | 'result';
    /** 已經播過幾次補血（T017） */
    heals: number;
    /** 目前倍速 1～4 */
    speed: number;
    /** 每一次出手播多久（毫秒，已含倍速） */
    stepMs: number;
    /** 已播完幾次出手／總共幾次 */
    index: number;
    total: number;
    /** 大絕招演出（T017）：已經播了幾次／整場會播幾次，以及正在播的那一招（沒有為 null） */
    ults: number;
    ultTotal: number;
    ult: {
      id: string;
      side: string;
      skill: string;
      line: string;
      kind: string;
      /** 字卡上那隻狗擺的專屬姿勢、身上畫了幾件裝備 */
      pose: string;
      gear: number;
    } | null;
    /** EN 值滿是多少（100） */
    enMax: number;
    /** 自動放招有沒有打勾，以及那顆勾選框的位置 */
    autoUlt: boolean;
    autoButton: WgzRect;
    /** 最後一次送給語音包掛點的提示 id（還沒有語音包，不會真的出聲） */
    voiceCue: string | null;
    round: number;
    skipped: boolean;
    skipButton: WgzRect;
    speedButton: WgzRect;
    /** en：目前的 EN 值（0～100），不會放大絕招的（野犬）為 null */
    team: WgzBattleUnit[];
    enemies: WgzBattleUnit[];
  };
  /** 存檔搬家視窗（T037），沒開為 undefined */
  transfer?: {
    /** 現在這份進度的存檔碼；還在算是空字串 */
    code: string;
    message: string;
    /** 「讀取」已按過一次，等「確定讀取」 */
    armed: boolean;
    restoreArmed: boolean;
    /** 有沒有讀取前的進度可以還原 */
    canRestore: boolean;
    summary: string;
  };
  /** 帳號與設定面板，沒開為 undefined */
  settings?: {
    values: {
      voice: boolean;
      music: boolean;
      sfx: boolean;
      musicVolume: number;
      sfxVolume: number;
      push: boolean;
      quality: string;
      effects: boolean;
      weather: boolean;
      skipBattle: boolean;
      battleSpeed: number;
      autoUlt: boolean;
      trainingSort: string;
    };
    rects: Record<string, WgzRect>;
    input: WgzRect;
    message: string;
    /** 「重新開始」已按過一次，等第二次確認 */
    resetArmed: boolean;
    /** 「城主名片」按鈕上有沒有紅點（T060：有還沒看過的新稱號） */
    profileDot: boolean;
  };

  /** 組隊畫面 */
  team?: {
    slots: ({ id: string | null } & WgzRect)[];
    /** 目前列出的狗（已篩選、排序） */
    dogs: ({
      id: string;
      owned: boolean;
      inTeam: boolean;
      busy: boolean;
      visible: boolean;
    } & WgzRect)[];
    /** 擁有幾隻 */
    owned: number;
    panel: string | null;
    /** 資訊面板上顯示的等級與經驗（沒開為 null） */
    panelStats?: {
      level: number;
      exp: number;
      expNeed: number;
      power: number;
      star: number;
    } | null;
    panelButtons: {
      team?: WgzRect;
      lobby?: WgzRect;
      gear?: WgzRect;
      close?: WgzRect;
      tab?: WgzRect;
    } | null;
    /** 資料面板上的成長技能：學會幾個、一共幾個 */
    panelSkills?: { learned: number; total: number } | null;
    lobbyDogId: string;
  };

  /** 選狗元件（組隊編排與出征選狗共用，T015） */
  picker?: {
    filter: { role: string; status: string };
    sort: string;
    roleChips: ({ key: string } & WgzRect)[];
    statusChips: ({ key: string } & WgzRect)[];
    sortChip: WgzRect;
    autoButton: WgzRect;
    /** 五組隊伍的分頁 */
    teamTabs: ({ index: number; active: boolean } & WgzRect)[];
    /** 現在是第幾組（0～4） */
    teamIndex: number;
    /** 隊伍每一隻站第幾排（0 前、1 中、2 後），和 slots 一一對應 */
    rows: number[];
    /** 照隊伍順序的 5 個位置：有狗的是牠站的那一格，其餘是還空著的格子 */
    slots: ({ id: string | null } & WgzRect)[];
    /** 陣型九宮格的九格（row 0 前、1 中、2 後；lane 0 上、1 中、2 下），空格 id 為 null */
    board: ({ row: number; lane: number; id: string | null } & WgzRect)[];
    /** 九宮格三排（直行）的範圍，索引就是第幾排 */
    boardRows: WgzRect[];
    /** 九宮格下面的提示訊息（例如隊伍滿了），沒有為空字串 */
    notice: string;
    /** 九宮格是不是半透明的（T085：後面鋪了 3D 點兵場） */
    glass: boolean;
    /** 正拖在手上的狗，沒有為 null */
    lifting: string | null;
    /** 卡片格可見範圍 */
    grid: WgzRect;
    /** 目前列出的狗（已篩選、排序），座標已扣掉捲動量 */
    cells: ({
      id: string;
      owned: boolean;
      busy: boolean;
      selected: boolean;
      visible: boolean;
    } & WgzRect)[];
    scrollY: number;
    scrollMax: number;
  };

  /** 出征地圖 */
  map?: {
    /** 3D 背景（T082） */
    backdrop3d?: 'off' | 'loading' | 'ready' | 'failed';
    chapter: number;
    chapters: ({ id: string; unlocked: boolean } & WgzRect)[];
    nodes: ({
      id: string;
      state: 'locked' | 'open' | 'cleared';
      boss: boolean;
      /** 關卡星星（T070） */
      stars: number;
    } & WgzRect)[];
    stagePanel: {
      stageId: string;
      go: WgzRect;
      teamMax: number;
      enemies: number;
      stars: number;
      /** 三星掃蕩（T074）：掃蕩按鈕，還不能掃蕩是 null */
      sweep: WgzRect | null;
    } | null;
    /** 三星掃蕩（T074）：合計面板；掃蕩不了時是哪個原因 */
    sweepSummary?: {
      stageId: string;
      runs: number;
      wins: number;
      food: number;
      bones: number;
      lines: string[];
    } & WgzRect;
    sweepError?: string;
    /** 地圖的天氣（T057） */
    weather: string;
    /** 星星寶箱（T071）：右上角那顆按鈕 */
    chest?: { label: string; claimable: number; claimed: number; toast: string } & WgzRect;
  };

  /** 出征選隊伍（ExpeditionScene） */
  expeditionPanel?: {
    step: 'team';
    stageId: string;
    stages: never[];
    teamCards: ({ id: string; busy: boolean; selected: boolean } & WgzRect)[];
    confirmButton: ({ label: string; enabled: boolean } & WgzRect) | null;
    /** 體力不夠／次數用完時出現的「補體力／加次數」 */
    buyButton: ({ kind: 'stamina' | 'runs' } & WgzRect) | null;
    /** 這一關今天還剩幾次 */
    runsLeft: number;
    /** 選隊伍畫面顯示的勝率（0～1，模擬出來的） */
    winChance?: number;
    /** 長按狗狗圖示打開的素質與技能頁面 */
    info?: { dogId: string; learned: number; total: number; close: WgzRect | null } | null;
  };

  /** 劇情 */
  story?: {
    mode: 'list' | 'play';
    items: ({ id: string; unlocked: boolean } & WgzRect)[];
    playing: string | null;
    line: number;
    total: number;
    skip?: WgzRect;
  };
}

interface WgzRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Window {
  __WGZ__?: WgzDebugState;
  /** 畫面測試用：Phaser 遊戲本體（T008 檢查按鈕大小與字體） */
  __WGZ_GAME__?: import('phaser').Game;
}

interface WgzBattleUnit {
  id: string;
  hp: number;
  maxHp: number;
  en: number | null;
  /** 站第幾排（0 前、1 中、2 後）；armed：玩家點了「輪到牠就放大絕招」 */
  row: number;
  armed: boolean;
  x: number;
  y: number;
  r: number;
}
