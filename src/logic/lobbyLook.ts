import type { ThemeId } from '../data/regions';
import type { DayTime } from './atmosphere';
import type { HomeBackdrop } from './home';

/**
 * 主頁 3D 背景（T079）每一張背景的樣子：十二張共用同一座「城外小廣場」
 *（石板圓台、牌樓、涼亭、樹、石燈、旗子），照背景換天空、地面、木頭與屋瓦的顏色、樹的花葉、
 * 遠景，還有白天或晚上。這裡只有資料與規則，蓋場景在 src/scenes/components/lobby3d.ts。
 */
export interface LobbyLook {
  id: ThemeId;
  /** 天空上下兩色 */
  sky: readonly [number, number];
  /** 地面兩色（近的、遠的與斑塊） */
  ground: readonly [number, number];
  /** 遠景種類與顏色 */
  backdrop: HomeBackdrop;
  far: number;
  /** 矮樹叢與花圃圍邊的顏色 */
  fence: number;
  /** 木頭與屋瓦的顏色 */
  trim: number;
  /** 樹上花葉的顏色 */
  crown: readonly number[];
  /** 晚上：天上有星星，燈籠會亮 */
  night: boolean;
  /** 地上、樹上積雪 */
  snowy: boolean;
  /** 燈籠多掛幾串（燈會、夜宴） */
  festive: boolean;
}

type Base = Omit<LobbyLook, 'id' | 'night' | 'snowy' | 'festive'> & {
  night?: boolean;
  snowy?: boolean;
  festive?: boolean;
};

const GREEN = [0x5fa85a, 0x74bb66, 0x4a8f4e, 0x8ccb74] as const;

/** 十二張背景各自的白天（或本來就是晚上的）樣子 */
const LOOKS: Record<ThemeId, Base> = {
  slope: {
    sky: [0x86c3e6, 0xf7e3c0],
    ground: [0xd9b45e, 0xc79a48],
    backdrop: 'hills',
    far: 0xc9824a,
    fence: 0x8f9a48,
    trim: 0x9a5a34,
    crown: [0xe8662e, 0xf08a3a, 0xd9482a, 0xf5b04a],
  },
  bamboo: {
    sky: [0x9ad2c4, 0xe6f4e2],
    ground: [0x8cc46a, 0x6fae58],
    backdrop: 'bamboo',
    far: 0x4f9a5e,
    fence: 0x5f9a58,
    trim: 0x6a8a52,
    crown: [0x6fb85e, 0x8ccb74, 0x55a052, 0xa6d88a],
  },
  snow: {
    sky: [0x1c2850, 0x4a5c94],
    ground: [0xe9f1f8, 0xcfdcea],
    backdrop: 'snow',
    far: 0x8fa6c8,
    fence: 0xdfe8f2,
    trim: 0x6a5a66,
    crown: [0xf4f8fc, 0xe3ecf5, 0xffffff, 0xd5e2ee],
    night: true,
    snowy: true,
  },
  peach: {
    sky: [0x9fd0ee, 0xffe6ee],
    ground: [0x9ad27a, 0x7fbf66],
    backdrop: 'hills',
    far: 0xe59ab8,
    fence: 0x8cc46a,
    trim: 0xb0705a,
    crown: [0xf7a3c2, 0xffc9dc, 0xf08fb4, 0xffe3ec],
  },
  desert: {
    sky: [0xf0a05a, 0xffdba0],
    ground: [0xe8c27a, 0xd6a85c],
    backdrop: 'dunes',
    far: 0xd69a52,
    fence: 0xa8b060,
    trim: 0xa0683a,
    crown: [0x8fae5a, 0xa3bd68, 0x7b9a4c, 0xb5c97a],
  },
  marsh: {
    sky: [0x1a3038, 0x3e6660],
    ground: [0x4f7a58, 0x3d6248],
    backdrop: 'lake',
    far: 0x2f6a6a,
    fence: 0x3f7050,
    trim: 0x5a4a3a,
    crown: [0x3f7a50, 0x4f8f5c, 0x2f6444, 0x6aa870],
    night: true,
  },
  volcano: {
    sky: [0x24101a, 0x8a3a2a],
    ground: [0x5a4038, 0x48302a],
    backdrop: 'volcano',
    far: 0x3a2222,
    fence: 0x6a4a3a,
    trim: 0x6a3428,
    crown: [0x8a4a34, 0xa85a38, 0x703828, 0xc47a44],
    night: true,
  },
  coast: {
    sky: [0x58b8ee, 0xc8eefa],
    ground: [0xf1dba0, 0xe3c684],
    backdrop: 'sea',
    far: 0x3d9ed0,
    fence: 0x7fbf66,
    trim: 0x4f8ab0,
    crown: GREEN,
  },
  cloud: {
    sky: [0x7fb4ea, 0xffe2b8],
    ground: [0xa8c48a, 0x8fae74],
    backdrop: 'clouds',
    far: 0x8a9ac4,
    fence: 0x8fae74,
    trim: 0x8a6a5a,
    crown: GREEN,
  },
  palace: {
    sky: [0x161a3c, 0x4a3a66],
    ground: [0x8a8076, 0x746a62],
    backdrop: 'city',
    far: 0x3a3050,
    fence: 0x5a7a52,
    trim: 0xa83a2c,
    crown: [0x4f8a5a, 0x62a068, 0x3f744c, 0x7ab87a],
    night: true,
    festive: true,
  },
  city: {
    sky: [0x7ec4f0, 0xfff0d2],
    ground: [0x9cc874, 0x84b460],
    backdrop: 'city',
    far: 0xc8a888,
    fence: 0x84b460,
    trim: 0xb04a34,
    crown: GREEN,
  },
  lantern: {
    sky: [0x1a1436, 0x5a3050],
    ground: [0x7a6a5a, 0x66584a],
    backdrop: 'forest',
    far: 0x3a2a44,
    fence: 0x5a6a48,
    trim: 0x9a3a30,
    crown: [0xd9662e, 0xe88a3a, 0xc4482a, 0xf0a84a],
    night: true,
    festive: true,
  },
};

export function mixHex(a: number, b: number, t: number): number {
  const ch = (s: number): number =>
    Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/**
 * 這張背景在這個時段的樣子。本來就是晚上的背景不跟著時段變；
 * 白天的背景：清晨天邊泛粉、黃昏天邊橘紅、夜晚整個換成晚上（星星、燈籠亮）。
 */
export function lobbyLook(theme: ThemeId, time: DayTime): LobbyLook {
  const b = LOOKS[theme] ?? LOOKS.slope;
  const base: LobbyLook = {
    ...b,
    id: theme in LOOKS ? theme : 'slope',
    night: b.night ?? false,
    snowy: b.snowy ?? false,
    festive: b.festive ?? false,
  };
  if (base.night || time === 'day') return base;
  if (time === 'dawn') {
    return { ...base, sky: [mixHex(b.sky[0], 0x9fb4e0, 0.35), mixHex(b.sky[1], 0xffc8b0, 0.6)] };
  }
  if (time === 'dusk') {
    return { ...base, sky: [mixHex(b.sky[0], 0x6a5aa0, 0.55), mixHex(b.sky[1], 0xff9a5a, 0.7)] };
  }
  return {
    ...base,
    night: true,
    sky: [mixHex(b.sky[0], 0x0e1430, 0.88), mixHex(b.sky[1], 0x2c3a70, 0.8)],
    ground: [mixHex(b.ground[0], 0x1c2448, 0.3), mixHex(b.ground[1], 0x1c2448, 0.3)],
    far: mixHex(b.far, 0x1c2448, 0.55),
  };
}

/** 3D 場景要重蓋的時候才會變的名字：同一張背景、同一個時段的樣子不用重蓋 */
export function lobbyLookKey(theme: ThemeId, time: DayTime): string {
  const look = lobbyLook(theme, time);
  return `${look.id}|${look.sky[0]}|${look.sky[1]}|${look.night ? 1 : 0}`;
}

/** 3D 場景自己已經是晚上了，蓋在上面的時段色調就不要再壓暗一次 */
export function lobbyOverlayTime(time: DayTime): DayTime {
  return time === 'night' ? 'day' : time;
}

/**
 * 主頁要不要用 3D 背景：低畫質不開；網址 lobby3d=0 關掉、lobby3d=1 強制打開。
 * 自動化測試的機器沒有顯示卡，預設不開，免得每個測試都變慢。
 */
export function lobby3dWanted(search: string, webdriver: boolean, quality: string): boolean {
  const q = new URLSearchParams(search).get('lobby3d');
  if (q === '0') return false;
  if (q === '1') return true;
  return !webdriver && quality !== 'low';
}

/** 3D 背景一秒重畫幾次（只有樹與旗子在輕輕晃）：高畫質才動，其他畫一次就好，省電 */
export function lobby3dRedrawMs(quality: string): number {
  return quality === 'high' ? 90 : 0;
}
