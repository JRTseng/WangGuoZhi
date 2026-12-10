import { describe, expect, it } from 'vitest';
import { MOODS, moodAt, type MoodKey } from './atmosphere';
import {
  AMBIENCE_LAYERS,
  AMBIENCE_VOLUME,
  FIELD_AMBIENCE_SCALE,
  FIELD_SCENES,
  battleShade,
  fieldWeatherSuffix,
  keepsAmbience,
  HOME_RAIN_BY_QUALITY,
  HOME_SNOW_BY_QUALITY,
  INDOOR_AMBIENCE_SCALE,
  homeAmbienceScale,
  homeDriftIn,
  homeUmbrella,
  homeWeatherSuffix,
  weatherAtHome,
  RAINBOW_CHANCE,
  SEASONS,
  SLOTS_PER_DAY,
  WEATHERS,
  WEATHER_LOOK,
  WEATHER_ODDS,
  multiplyTint,
  previousSlot,
  rollWeather,
  seasonOf,
  seasonOfMonth,
  weatherFor,
  weatherFromSearch,
  weatherInScene,
  weatherLabel,
  weatherSlot,
  ambienceFor,
  ambienceLevel,
  effectiveWeather,
  umbrellaFor,
  weatherChipText,
  weatherToggleText,
  type Weather,
  type WeatherSlot,
} from './weather';

// 台北時間（UTC+8）
const TPE = { tzOffsetMin: -480 };
const at = (iso: string) => Date.parse(`${iso}+08:00`);

/** 某個月的每一天、每一段 */
const slotsOfMonth = (ym: string, days: number): WeatherSlot[] =>
  Array.from({ length: days * SLOTS_PER_DAY }, (_, i) => ({
    day: `${ym}-${String(Math.floor(i / SLOTS_PER_DAY) + 1).padStart(2, '0')}`,
    slot: i % SLOTS_PER_DAY,
  }));

describe('季節', () => {
  it('春 3～5、夏 6～8、秋 9～11、冬 12～2', () => {
    expect([3, 4, 5].map(seasonOfMonth)).toEqual(['spring', 'spring', 'spring']);
    expect([6, 7, 8].map(seasonOfMonth)).toEqual(['summer', 'summer', 'summer']);
    expect([9, 10, 11].map(seasonOfMonth)).toEqual(['autumn', 'autumn', 'autumn']);
    expect([12, 1, 2].map(seasonOfMonth)).toEqual(['winter', 'winter', 'winter']);
  });

  it('照遊戲日算：3 月 1 日清晨 05:00 前還是冬天', () => {
    expect(seasonOf(at('2027-03-01T04:59:00'), TPE)).toBe('winter');
    expect(seasonOf(at('2027-03-01T05:00:00'), TPE)).toBe('spring');
  });
});

describe('時段', () => {
  it('一天從 05:00 起分四段，每段六小時', () => {
    expect(weatherSlot(at('2026-12-08T05:00:00'), TPE)).toEqual({ day: '2026-12-08', slot: 0 });
    expect(weatherSlot(at('2026-12-08T10:59:00'), TPE)).toEqual({ day: '2026-12-08', slot: 0 });
    expect(weatherSlot(at('2026-12-08T11:00:00'), TPE)).toEqual({ day: '2026-12-08', slot: 1 });
    expect(weatherSlot(at('2026-12-08T17:00:00'), TPE)).toEqual({ day: '2026-12-08', slot: 2 });
    expect(weatherSlot(at('2026-12-08T23:00:00'), TPE)).toEqual({ day: '2026-12-08', slot: 3 });
    expect(weatherSlot(at('2026-12-09T04:59:00'), TPE)).toEqual({ day: '2026-12-08', slot: 3 });
  });

  it('前一段：跨日回到前一天最後一段', () => {
    expect(previousSlot({ day: '2026-12-08', slot: 2 })).toEqual({ day: '2026-12-08', slot: 1 });
    expect(previousSlot({ day: '2027-01-01', slot: 0 })).toEqual({ day: '2026-12-31', slot: 3 });
  });
});

describe('抽天氣', () => {
  it('四季的機率加起來都是 100', () => {
    for (const s of SEASONS) {
      const o = WEATHER_ODDS[s];
      expect(o.clear + o.fog + o.rain + o.snow).toBe(100);
    }
    expect(RAINBOW_CHANCE).toBeGreaterThan(0);
    expect(RAINBOW_CHANCE).toBeLessThanOrEqual(1);
  });

  it('同一天同一段不管抽幾次都一樣', () => {
    const s = { day: '2026-12-08', slot: 1 };
    expect(rollWeather(s)).toBe(rollWeather({ ...s }));
    expect(weatherFor(at('2026-12-08T12:00:00'), 'slope', TPE)).toBe(
      weatherFor(at('2026-12-08T16:30:00'), 'slope', TPE),
    );
  });

  it('冬天以外不會下雪', () => {
    for (const ym of ['2027-04', '2027-07', '2027-10']) {
      for (const s of slotsOfMonth(ym, 30)) expect(rollWeather(s)).not.toBe('snow');
    }
  });

  it('冬天會下雪，也有晴天和雨天', () => {
    const seen = new Set(slotsOfMonth('2026-12', 31).map(rollWeather));
    expect(seen.has('snow')).toBe(true);
    expect(seen.has('clear')).toBe(true);
    expect(seen.has('rain')).toBe(true);
  });

  it('只有清晨那一段會起霧', () => {
    const year = ['2027-01', '2027-04', '2027-07', '2027-10'].flatMap((ym) => slotsOfMonth(ym, 30));
    expect(year.some((s) => rollWeather(s) === 'fog')).toBe(true);
    for (const s of year) if (rollWeather(s) === 'fog') expect(s.slot).toBe(0);
  });

  it('彩虹只出現在上一段下雨之後', () => {
    const year = ['2027-01', '2027-04', '2027-07', '2027-10'].flatMap((ym) => slotsOfMonth(ym, 30));
    const bows = year.filter((s) => rollWeather(s) === 'rainbow');
    expect(bows.length).toBeGreaterThan(0);
    for (const s of bows) expect(rollWeather(previousSlot(s))).toBe('rain');
  });

  it('大約一半的時間是晴天（含彩虹）', () => {
    const year = ['2027-01', '2027-04', '2027-07', '2027-10'].flatMap((ym) => slotsOfMonth(ym, 30));
    const fine = year.filter((s) => ['clear', 'rainbow'].includes(rollWeather(s))).length;
    expect(fine / year.length).toBeGreaterThan(0.45);
    expect(fine / year.length).toBeLessThan(0.8);
  });
});

describe('場景的限制', () => {
  const scenes = Object.keys(MOODS) as MoodKey[];

  it('黃沙道不下雨、不下雪、不起霧', () => {
    expect(weatherInScene('rain', 'desert')).toBe('clear');
    expect(weatherInScene('snow', 'desert')).toBe('clear');
    expect(weatherInScene('fog', 'desert')).toBe('clear');
    expect(weatherInScene('rainbow', 'desert')).toBe('rainbow');
  });

  it('赤焰嶺不下雪、雪嶺的雨變成雪', () => {
    expect(weatherInScene('snow', 'volcano')).toBe('clear');
    expect(weatherInScene('rain', 'volcano')).toBe('rain');
    expect(weatherInScene('rain', 'snow')).toBe('snow');
  });

  it('本來就是晚上的場景沒有彩虹，其他場景有', () => {
    for (const key of scenes) {
      expect(weatherInScene('rainbow', key)).toBe(MOODS[key].dark ? 'clear' : 'rainbow');
    }
  });

  it('晴天在每個場景都是晴天', () => {
    for (const key of scenes) expect(weatherInScene('clear', key)).toBe('clear');
  });
});

describe('網址與文字', () => {
  it('讀網址的 ?weather=', () => {
    for (const w of WEATHERS) expect(weatherFromSearch(`?fast=1&weather=${w}`)).toBe(w);
    expect(weatherFromSearch('')).toBeNull();
    expect(weatherFromSearch('?weather=storm')).toBeNull();
  });

  it('主頁那一行字', () => {
    expect(weatherLabel('winter', 'snow')).toBe('冬・下雪');
    expect(weatherLabel('spring', 'clear')).toBe('春・晴');
  });
});

describe('天氣的光線', () => {
  it('色調一個色版一個色版相乘', () => {
    expect(multiplyTint(0xffffff, 0x9cabc8)).toBe(0x9cabc8);
    expect(multiplyTint(0x808080, 0xff8000)).toBe(0x804000);
    expect(multiplyTint(0x000000, 0xffffff)).toBe(0);
  });

  it('晴天和原本一樣', () => {
    expect(WEATHER_LOOK.clear).toEqual({ tint: 0xffffff, rays: 1, haze: 0, vignette: 0 });
    const m = moodAt('slope', 'day');
    expect(m.tint).toBe(0xffffff);
    expect(m.rayAlpha).toBe(MOODS.slope.rayAlpha);
    expect(m.hazeAlpha).toBe(MOODS.slope.hazeAlpha);
    expect(m.bloom).toBe(1);
  });

  it('下雨沒有光束、色調變冷；起霧的霧比較濃', () => {
    const rain = moodAt('slope', 'day', 'rain');
    expect(rain.rayAlpha).toBe(0);
    expect(rain.bloom).toBe(0);
    expect(rain.tint).toBe(WEATHER_LOOK.rain.tint);
    expect(moodAt('slope', 'day', 'fog').hazeAlpha).toBeGreaterThan(MOODS.slope.hazeAlpha);
  });

  it('時段和天氣的色調會疊在一起', () => {
    const dusk = moodAt('slope', 'dusk');
    const duskRain = moodAt('slope', 'dusk', 'rain');
    expect(duskRain.tint).toBe(multiplyTint(dusk.tint, WEATHER_LOOK.rain.tint));
    const all: Weather[] = [...WEATHERS];
    for (const w of all) expect(moodAt('palace', 'night', w).vignette).toBeLessThanOrEqual(0.7);
  });
});

describe('T055 天氣延伸', () => {
  it('天氣關掉一律晴天，開著不變', () => {
    for (const w of WEATHERS) {
      expect(effectiveWeather(false, w)).toBe('clear');
      expect(effectiveWeather(true, w)).toBe(w);
    }
  });

  it('小牌子的字：開著寫天氣，關掉寫「天氣關」', () => {
    expect(weatherChipText(true, 'winter', 'snow')).toBe('冬・下雪');
    expect(weatherChipText(false, 'winter', 'clear')).toBe('冬・天氣關');
    expect(weatherToggleText(true)).not.toBe(weatherToggleText(false));
  });

  it('下雨撐葉子傘、下雪撐油紙傘，其他不撐傘', () => {
    expect(umbrellaFor('rain')).toBe('leaf');
    expect(umbrellaFor('snow')).toBe('paper');
    for (const w of ['clear', 'fog', 'rainbow'] as const) expect(umbrellaFor(w)).toBeNull();
  });

  it('只有下雨有雨聲', () => {
    expect(ambienceFor('rain')).toBe('rain');
    for (const w of WEATHERS) if (w !== 'rain') expect(ambienceFor(w)).toBeNull();
  });

  it('雨聲的配方：每一層音量合理，起伏不會讓音量變成負的', () => {
    const layers = AMBIENCE_LAYERS.rain;
    expect(layers.length).toBeGreaterThanOrEqual(2);
    for (const l of layers) {
      expect(l.gain).toBeGreaterThan(0);
      expect(l.gain).toBeLessThanOrEqual(0.5);
      expect(l.freq).toBeGreaterThan(40);
      expect(l.freq).toBeLessThan(12000);
      expect(l.swell).toBeGreaterThanOrEqual(0);
      expect(l.swell).toBeLessThan(1);
    }
  });

  it('雨聲跟著音效的開關與音量，而且比音效小聲', () => {
    expect(ambienceLevel(false, 1)).toBe(0);
    expect(ambienceLevel(true, 1)).toBe(AMBIENCE_VOLUME);
    expect(ambienceLevel(true, 0.4)).toBeLessThan(ambienceLevel(true, 1));
    expect(ambienceLevel(true, 1.6)).toBeGreaterThan(ambienceLevel(true, 1));
    expect(AMBIENCE_VOLUME).toBeLessThan(0.5);
  });
});

describe('T056「我的家」庭院天氣', () => {
  it('風格的限制：沙漠不下雨雪也不起霧、雪地的雨變成雪、晚上沒有彩虹', () => {
    for (const w of ['rain', 'snow', 'fog'] as const) {
      expect(weatherAtHome(w, { id: 'desert' })).toBe('clear');
    }
    expect(weatherAtHome('rainbow', { id: 'desert' })).toBe('rainbow');
    expect(weatherAtHome('rain', { id: 'snow', drift: 'snow' })).toBe('snow');
    expect(weatherAtHome('rainbow', { id: 'night', night: true, drift: 'firefly' })).toBe('clear');
    expect(weatherAtHome('rain', { id: 'night', night: true })).toBe('rain');
    for (const w of WEATHERS) expect(weatherAtHome(w, { id: 'meadow' })).toBe(w);
  });

  it('下雨下雪時風格原本飄的東西收起來，其他天氣照舊', () => {
    expect(homeDriftIn('rain', 'petal')).toBeUndefined();
    expect(homeDriftIn('snow', 'firefly')).toBeUndefined();
    expect(homeDriftIn('clear', 'petal')).toBe('petal');
    expect(homeDriftIn('fog', 'leaf')).toBe('leaf');
    expect(homeDriftIn('rainbow', undefined)).toBeUndefined();
  });

  it('低畫質沒有雨絲雪花，畫質越高越多，而且比主頁少', () => {
    for (const t of [HOME_RAIN_BY_QUALITY, HOME_SNOW_BY_QUALITY]) {
      expect(t.low).toBe(0);
      expect(t.medium).toBeGreaterThan(0);
      expect(t.high).toBeGreaterThan(t.medium);
    }
  });

  it('屋內的雨聲比庭院小', () => {
    expect(homeAmbienceScale('yard')).toBe(1);
    expect(homeAmbienceScale('indoor')).toBe(INDOOR_AMBIENCE_SCALE);
    expect(INDOOR_AMBIENCE_SCALE).toBeGreaterThan(0);
    expect(INDOOR_AMBIENCE_SCALE).toBeLessThan(1);
    expect(ambienceLevel(true, 1, INDOOR_AMBIENCE_SCALE)).toBeCloseTo(
      AMBIENCE_VOLUME * INDOOR_AMBIENCE_SCALE,
    );
    expect(ambienceLevel(false, 1, INDOOR_AMBIENCE_SCALE)).toBe(0);
  });

  it('下雨撐葉子傘、下雪撐油紙傘，用家具的時候收起來', () => {
    expect(homeUmbrella('rain', false)).toBe('leaf');
    expect(homeUmbrella('snow', false)).toBe('paper');
    expect(homeUmbrella('rain', true)).toBeNull();
    expect(homeUmbrella('clear', false)).toBeNull();
    expect(homeUmbrella('fog', false)).toBeNull();
  });

  it('標題：晴天不加字，其他加上天氣', () => {
    expect(homeWeatherSuffix('clear')).toBe('');
    expect(homeWeatherSuffix('rain')).toBe('・下雨');
    expect(homeWeatherSuffix('rainbow')).toBe('・彩虹');
  });
});

describe('T057 出征路上的天氣', () => {
  it('主頁、我的家與出征路上的畫面自己管雨聲，其他畫面不管', () => {
    for (const key of ['LobbyScene', 'HomeScene', ...FIELD_SCENES]) {
      expect(keepsAmbience(key)).toBe(true);
    }
    for (const key of ['TrainingScene', 'RecruitScene', 'StoryScene', 'GearScene', '']) {
      expect(keepsAmbience(key)).toBe(false);
    }
    expect(FIELD_SCENES).toContain('BattleScene');
    expect(FIELD_SCENES).toContain('ExpeditionScene');
  });

  it('出征路上的雨聲比主頁小、比屋內大', () => {
    expect(FIELD_AMBIENCE_SCALE).toBeLessThan(1);
    expect(FIELD_AMBIENCE_SCALE).toBeGreaterThan(INDOOR_AMBIENCE_SCALE);
    expect(ambienceLevel(true, 1, FIELD_AMBIENCE_SCALE)).toBeCloseTo(
      AMBIENCE_VOLUME * FIELD_AMBIENCE_SCALE,
    );
    expect(ambienceLevel(false, 1, FIELD_AMBIENCE_SCALE)).toBe(0);
  });

  it('標題後面的字：晴天不加', () => {
    expect(fieldWeatherSuffix('clear')).toBe('');
    expect(fieldWeatherSuffix('snow')).toBe('・下雪');
    expect(fieldWeatherSuffix('fog')).toBe('・起霧');
  });

  it('戰鬥背景壓暗：晴天照原本的 0.12，其他天氣不會壓得更暗', () => {
    expect(battleShade('clear')).toBe(0.12);
    for (const w of WEATHERS) {
      expect(battleShade(w)).toBeGreaterThanOrEqual(0);
      expect(battleShade(w)).toBeLessThanOrEqual(0.12);
    }
    expect(battleShade('rain')).toBeLessThan(battleShade('snow'));
  });

  it('戰場的限制和主頁同一套：黃沙道不下雨、赤焰嶺不下雪、雪嶺的雨變成雪', () => {
    expect(weatherInScene('rain', 'desert')).toBe('clear');
    expect(weatherInScene('snow', 'volcano')).toBe('clear');
    expect(weatherInScene('rain', 'snow')).toBe('snow');
  });
});
