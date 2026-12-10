/**
 * 主頁天氣（T054）：季節照月份、一天分四段各抽一次天氣。全部是純函式，不存檔、不影響數值。
 * 畫法在 src/scenes/components/weatherArt.ts。
 */
import type { MoodKey } from './atmosphere';
import { seeded } from './sceneryShapes';
import { RESET_HOUR, dayKey, type TimeOptions } from './stamina';

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];

export const SEASON_NAMES: Record<Season, string> = {
  spring: '春',
  summer: '夏',
  autumn: '秋',
  winter: '冬',
};

export const WEATHERS = ['clear', 'fog', 'rain', 'snow', 'rainbow'] as const;
export type Weather = (typeof WEATHERS)[number];

export const WEATHER_NAMES: Record<Weather, string> = {
  clear: '晴',
  fog: '起霧',
  rain: '下雨',
  snow: '下雪',
  rainbow: '彩虹',
};

/** 月份（1～12）是哪一季：春 3～5、夏 6～8、秋 9～11、冬 12～2 */
export function seasonOfMonth(month: number): Season {
  const m = ((((Math.floor(month) - 1) % 12) + 12) % 12) + 1;
  if (m >= 3 && m <= 5) return 'spring';
  if (m >= 6 && m <= 8) return 'summer';
  if (m >= 9 && m <= 11) return 'autumn';
  return 'winter';
}

/** 這個時間是哪一季（照遊戲日，05:00 換日） */
export function seasonOf(now: number, o?: TimeOptions): Season {
  return seasonOfMonth(Number(dayKey(now, o).slice(5, 7)));
}

/** 一天分幾段、每段幾小時 */
export const SLOTS_PER_DAY = 4;
export const SLOT_HOURS = 24 / SLOTS_PER_DAY;
const HOUR_MS = 3_600_000;

export interface WeatherSlot {
  /** 遊戲日，例：'2026-12-08' */
  day: string;
  /** 第幾段：0 清晨（05～11）、1 午後（11～17）、2 傍晚（17～23）、3 深夜（23～05） */
  slot: number;
}

/** 這個時間落在哪一天的哪一段 */
export function weatherSlot(now: number, o?: TimeOptions): WeatherSlot {
  const tz = o?.tzOffsetMin ?? new Date(now).getTimezoneOffset();
  const local = now - tz * 60_000 - RESET_HOUR * HOUR_MS;
  const inDay = ((local % (24 * HOUR_MS)) + 24 * HOUR_MS) % (24 * HOUR_MS);
  return { day: dayKey(now, o), slot: Math.floor(inDay / (SLOT_HOURS * HOUR_MS)) };
}

/** 各季節的機率（百分比，加起來 100）。霧只在清晨那一段，其他時段霧的份併給晴天 */
export const WEATHER_ODDS: Record<
  Season,
  { clear: number; fog: number; rain: number; snow: number }
> = {
  spring: { clear: 50, fog: 20, rain: 30, snow: 0 },
  summer: { clear: 55, fog: 10, rain: 35, snow: 0 },
  autumn: { clear: 60, fog: 20, rain: 20, snow: 0 },
  winter: { clear: 40, fog: 15, rain: 15, snow: 30 },
};

/** 上一段下雨、這一段放晴時，出現彩虹的機率 */
export const RAINBOW_CHANCE = 0.6;

const hash = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const rndOf = (s: WeatherSlot): (() => number) => {
  const r = seeded(hash(`${s.day}#${s.slot}`));
  // 前幾個數字跟種子太像，先丟掉
  r();
  r();
  return r;
};

/** 不看彩虹，單抽這一段的天氣 */
function baseRoll(s: WeatherSlot, season: Season): Exclude<Weather, 'rainbow'> {
  const odds = WEATHER_ODDS[season];
  const roll = rndOf(s)() * 100;
  if (roll < odds.rain) return 'rain';
  if (roll < odds.rain + odds.snow) return 'snow';
  if (roll < odds.rain + odds.snow + odds.fog) return s.slot === 0 ? 'fog' : 'clear';
  return 'clear';
}

/** 前一段（跨日就是前一天的最後一段） */
export function previousSlot(s: WeatherSlot): WeatherSlot {
  if (s.slot > 0) return { day: s.day, slot: s.slot - 1 };
  const d = new Date(`${s.day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return { day: d.toISOString().slice(0, 10), slot: SLOTS_PER_DAY - 1 };
}

/** 這一段的天氣（還沒套場景的限制） */
export function rollWeather(s: WeatherSlot): Weather {
  const season = seasonOfMonth(Number(s.day.slice(5, 7)));
  const now = baseRoll(s, season);
  if (now !== 'clear') return now;
  const prev = previousSlot(s);
  const before = baseRoll(prev, seasonOfMonth(Number(prev.day.slice(5, 7))));
  if (before === 'rain') {
    const r = rndOf(s);
    r();
    if (r() < RAINBOW_CHANCE) return 'rainbow';
  }
  return 'clear';
}

/** 本來就是晚上的場景（看不到彩虹） */
const DARK_SCENES: readonly MoodKey[] = ['snow', 'lantern', 'marsh', 'volcano', 'palace'];

/** 場景自己的限制：沙漠不下雨雪也不起霧、火山不下雪、雪嶺的雨變成雪、晚上的場景沒有彩虹 */
export function weatherInScene(weather: Weather, scene: MoodKey): Weather {
  if (scene === 'desert') return weather === 'rainbow' || weather === 'clear' ? weather : 'clear';
  if (scene === 'volcano' && weather === 'snow') return 'clear';
  if (scene === 'snow' && weather === 'rain') return 'snow';
  if (weather === 'rainbow' && DARK_SCENES.includes(scene)) return 'clear';
  return weather;
}

/** 這個時間、這個場景的天氣 */
export function weatherFor(now: number, scene: MoodKey, o?: TimeOptions): Weather {
  return weatherInScene(rollWeather(weatherSlot(now, o)), scene);
}

/** 網址的 ?weather=rain（測試與預覽用）；沒寫或寫錯回傳 null */
export function weatherFromSearch(search: string): Weather | null {
  const raw = new URLSearchParams(search).get('weather');
  return (WEATHERS as readonly string[]).includes(raw ?? '') ? (raw as Weather) : null;
}

/** 主頁那一行字，例：「冬・下雪」 */
export function weatherLabel(season: Season, weather: Weather): string {
  return `${SEASON_NAMES[season]}・${WEATHER_NAMES[weather]}`;
}

export interface WeatherLook {
  /** 整張場景再乘上去的顏色（白色等於不變） */
  tint: number;
  /** 光束與太陽柔光亮度的倍數 */
  rays: number;
  /** 地平線的霧多加多少 */
  haze: number;
  /** 四角壓暗多加多少 */
  vignette: number;
}

/** 各天氣對光線的影響 */
export const WEATHER_LOOK: Record<Weather, WeatherLook> = {
  clear: { tint: 0xffffff, rays: 1, haze: 0, vignette: 0 },
  fog: { tint: 0xeef2f4, rays: 0.5, haze: 0.2, vignette: 0 },
  rain: { tint: 0x9cabc8, rays: 0, haze: 0.08, vignette: 0.08 },
  snow: { tint: 0xcfdcf2, rays: 0.35, haze: 0.1, vignette: 0.03 },
  rainbow: { tint: 0xffffff, rays: 1.15, haze: 0.04, vignette: 0 },
};

/** 各畫質的雨絲與雪花數量（低畫質沒有） */
export const RAIN_BY_QUALITY = { low: 0, medium: 60, high: 110 } as const;
export const SNOW_BY_QUALITY = { low: 0, medium: 40, high: 80 } as const;

/** 兩個顏色一個一個色版相乘（疊兩層色調用） */
export function multiplyTint(a: number, b: number): number {
  const ch = (shift: number) =>
    Math.round((((a >> shift) & 0xff) * ((b >> shift) & 0xff)) / 255) << shift;
  return ch(16) | ch(8) | ch(0);
}

// ---- T055 天氣延伸：開關、雨聲、主頁角色撐傘 ----

/** 天氣開關關掉時一律當晴天（設定存在 settings.weather，預設開） */
export function effectiveWeather(on: boolean, weather: Weather): Weather {
  return on ? weather : 'clear';
}

/** 小牌子上的字：開著是「冬・下雪」，關掉是「冬・天氣關」 */
export function weatherChipText(on: boolean, season: Season, weather: Weather): string {
  return on ? weatherLabel(season, weather) : `${SEASON_NAMES[season]}・天氣關`;
}

/** 點小牌子切換開關後跳出來的那句話 */
export function weatherToggleText(on: boolean): string {
  return on ? '天氣打開了：跟著季節與時段變化' : '天氣關掉了：到處都固定晴天，再點一下打開';
}

/** 主頁角色手上的傘：葉子傘（下雨）、油紙傘（下雪） */
export type Umbrella = 'leaf' | 'paper';

export const WEATHER_UMBRELLA: Record<Weather, Umbrella | null> = {
  clear: null,
  fog: null,
  rain: 'leaf',
  snow: 'paper',
  rainbow: null,
};

export function umbrellaFor(weather: Weather): Umbrella | null {
  return WEATHER_UMBRELLA[weather];
}

/** 環境音：現在只有雨聲；雪、霧、彩虹都安安靜靜 */
export type Ambience = 'rain';

export const WEATHER_AMBIENCE: Record<Weather, Ambience | null> = {
  clear: null,
  fog: null,
  rain: 'rain',
  snow: null,
  rainbow: null,
};

export function ambienceFor(weather: Weather): Ambience | null {
  return WEATHER_AMBIENCE[weather];
}

export interface AmbienceLayer {
  /** 雜訊要過哪一種濾波器 */
  filter: 'lowpass' | 'highpass' | 'bandpass';
  /** 濾波器的頻率（Hz） */
  freq: number;
  q: number;
  /** 這一層的音量（0～1） */
  gain: number;
  /** 音量慢慢起伏的速度（Hz）與幅度（佔 gain 的比例）；0 就是不起伏 */
  swellHz: number;
  swell: number;
}

/**
 * 環境音的配方：一樣用雜訊當場合成，沒有音檔。
 * 雨聲三層：沙沙的雨絲、打在葉子上的悶聲、遠遠的低頻。
 */
export const AMBIENCE_LAYERS: Record<Ambience, readonly AmbienceLayer[]> = {
  rain: [
    { filter: 'highpass', freq: 4200, q: 0.5, gain: 0.16, swellHz: 0.13, swell: 0.25 },
    { filter: 'bandpass', freq: 1400, q: 0.7, gain: 0.2, swellHz: 0.07, swell: 0.3 },
    { filter: 'lowpass', freq: 320, q: 0.5, gain: 0.22, swellHz: 0, swell: 0 },
  ],
};

/** 環境音整體的音量（再乘上設定裡音效的小／中／大）；要比音樂小聲，當背景就好 */
export const AMBIENCE_VOLUME = 0.32;
/** 環境音淡入淡出的時間常數（秒） */
export const AMBIENCE_FADE = 0.6;

/** 環境音現在該多大聲：音效關掉就是 0；scale 是場合的倍數（在屋內聽比較小聲，T056） */
export function ambienceLevel(sfxOn: boolean, sfxGain: number, scale = 1): number {
  return sfxOn ? AMBIENCE_VOLUME * sfxGain * scale : 0;
}

// ---- T056「我的家」庭院天氣 ----

/** 「我的家」的風格裡，和天氣有關的那幾樣（完整的在 src/logic/home.ts 的 HomeStyle） */
export interface HomeWeatherStyle {
  id: string;
  night?: boolean;
  drift?: 'petal' | 'snow' | 'leaf' | 'firefly';
}

/** 風格自己的限制：沙漠綠洲不下雨雪也不起霧、雪地的雨變成雪、晚上的風格沒有彩虹 */
export function weatherAtHome(weather: Weather, style: HomeWeatherStyle): Weather {
  if (style.id === 'desert') return weather === 'rainbow' ? weather : 'clear';
  if (style.drift === 'snow' && weather === 'rain') return 'snow';
  if (style.night && weather === 'rainbow') return 'clear';
  return weather;
}

/** 下雨下雪時，風格原本飄的花瓣、葉子、螢火蟲先收起來，才不會和雨雪疊在一起 */
export function homeDriftIn<T extends string>(
  weather: Weather,
  drift: T | undefined,
): T | undefined {
  return weather === 'rain' || weather === 'snow' ? undefined : drift;
}

/** 庭院各畫質的雨絲與雪花數量（低畫質沒有） */
export const HOME_RAIN_BY_QUALITY = { low: 0, medium: 40, high: 70 } as const;
export const HOME_SNOW_BY_QUALITY = { low: 0, medium: 28, high: 48 } as const;

/** 在屋內聽到的雨聲比庭院小（隔著屋頂） */
export const INDOOR_AMBIENCE_SCALE = 0.45;

/** 「我的家」雨聲的倍數：庭院原本的音量，屋內小聲一點 */
export function homeAmbienceScale(area: 'indoor' | 'yard'): number {
  return area === 'indoor' ? INDOOR_AMBIENCE_SCALE : 1;
}

/** 庭院裡的角色撐不撐傘：下雨下雪才撐，正在用家具（睡覺、泡澡…）的時候先收起來 */
export function homeUmbrella(weather: Weather, usingFurniture: boolean): Umbrella | null {
  return usingFurniture ? null : umbrellaFor(weather);
}

/** 標題後面多加的字：晴天不加，其他例如「・下雨」 */
export function homeWeatherSuffix(weather: Weather): string {
  return weather === 'clear' ? '' : `・${WEATHER_NAMES[weather]}`;
}

// ---- T057 出征路上的天氣（出征地圖、選隊伍、戰鬥、登天塔、老鼠幫） ----

/** 有雨聲的畫面：主頁（T055）、「我的家」（T056），加上出征路上這幾個 */
export const FIELD_SCENES = [
  'CampaignScene',
  'ExpeditionScene',
  'BattleScene',
  'TowerScene',
  'RatScene',
] as const;

/** 這個畫面自己會管雨聲嗎；不會管的畫面一進去就把雨聲關掉 */
export function keepsAmbience(sceneKey: string): boolean {
  return (
    sceneKey === 'LobbyScene' ||
    sceneKey === 'HomeScene' ||
    (FIELD_SCENES as readonly string[]).includes(sceneKey)
  );
}

/** 出征路上的雨聲比主頁小，才不會蓋過打鬥的音效 */
export const FIELD_AMBIENCE_SCALE = 0.6;

/** 標題後面多加的字（和「我的家」同一套）：晴天不加，其他例如「・下雨」 */
export function fieldWeatherSuffix(weather: Weather): string {
  return homeWeatherSuffix(weather);
}

/**
 * 戰鬥畫面背景再壓暗多少：晴天照原本的 0.12；
 * 下雨的色調本來就暗了，少壓一點，角色與數字才不會糊在一起。
 */
export const BATTLE_SHADE: Record<Weather, number> = {
  clear: 0.12,
  fog: 0.1,
  rain: 0.04,
  snow: 0.08,
  rainbow: 0.12,
};

export function battleShade(weather: Weather): number {
  return BATTLE_SHADE[weather];
}
