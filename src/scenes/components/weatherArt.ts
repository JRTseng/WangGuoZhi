import type Phaser from 'phaser';
import { seeded } from '../../logic/sceneryShapes';
import { RAIN_BY_QUALITY, SNOW_BY_QUALITY, type Umbrella, type Weather } from '../../logic/weather';
import type { Quality } from '../../state/gameState';
import { fog, layer, tween, type Paint } from './sceneryKit';

/** 低畫質畫幾條不會動的雨絲、幾片不會動的雪 */
const STILL_COUNT = 28;

const RAIN_COLOR = 0xeaf2ff;
/** 雨絲往左下斜：每往下 26 往左 8 */
const RAIN_DX = -8;
const RAIN_DY = 26;

/** 彩虹由外到內的七個顏色 */
const RAINBOW = [0xff6b6b, 0xffa94d, 0xffe066, 0x8ce99a, 0x66d9e8, 0x74a9ff, 0xb197fc];

/**
 * 主頁天氣（T054）：畫在場景的像素層最上面，所以雨絲、雪花也是一格一格的像素。
 * 規則與數量在 src/logic/weather.ts；色調、光束、霧的濃淡由 moodAt 處理。
 */
export function paintWeather(p: Paint, weather: Weather, quality: Quality): void {
  if (weather === 'rain') rain(p, quality);
  else if (weather === 'snow') snow(p, quality);
  else if (weather === 'fog') mist(p);
  else if (weather === 'rainbow') rainbow(p);
}

function rain(p: Paint, quality: Quality): void {
  const rnd = seeded(7103);
  if (!p.live) {
    const g = layer(p);
    g.lineStyle(2, RAIN_COLOR, 0.45);
    for (let i = 0; i < STILL_COUNT; i++) {
      const x = rnd() * (p.w + 60);
      const y = rnd() * p.h;
      g.lineBetween(x, y, x + RAIN_DX, y + RAIN_DY);
    }
    return;
  }
  const n = RAIN_BY_QUALITY[quality];
  // 落到地上的小水花
  for (let i = 0; i < Math.round(n / 4); i++) {
    const g = p.scene.add.graphics();
    g.fillStyle(RAIN_COLOR, 0.8);
    g.fillEllipse(0, 0, 12, 4);
    g.setPosition(rnd() * p.w, p.hy + 6 + rnd() * (p.h - p.hy - 10));
    p.box.add(g);
    const duration = 380 + rnd() * 240;
    tween(
      p,
      {
        targets: g,
        alpha: { from: 0.8, to: 0 },
        scaleX: { from: 0.3, to: 1.3 },
        duration,
        repeat: -1,
        repeatDelay: 300 + rnd() * 900,
      },
      rnd() * duration,
    );
  }
  for (let i = 0; i < n; i++) {
    const g = p.scene.add.graphics();
    // 遠一點的雨細一點、淡一點
    const near = i % 3 !== 0;
    g.lineStyle(near ? 3 : 2, RAIN_COLOR, near ? 0.9 : 0.55);
    const len = near ? 1 : 0.7;
    g.lineBetween(0, 0, RAIN_DX * len, RAIN_DY * len);
    p.box.add(g);
    const x = rnd() * (p.w + 140);
    const fall = p.h + 40;
    const duration = (near ? 520 : 760) + rnd() * 240;
    tween(
      p,
      {
        targets: g,
        x: { from: x, to: x + (RAIN_DX / RAIN_DY) * fall },
        y: { from: -20, to: fall - 20 },
        duration,
        repeat: -1,
      },
      rnd() * duration,
    );
  }
}

function snow(p: Paint, quality: Quality): void {
  const rnd = seeded(3301);
  if (!p.live) {
    const g = layer(p);
    g.fillStyle(0xffffff, 0.9);
    for (let i = 0; i < STILL_COUNT; i++) g.fillCircle(rnd() * p.w, rnd() * p.h, 2 + (i % 3));
    return;
  }
  for (let i = 0; i < SNOW_BY_QUALITY[quality]; i++) {
    const g = p.scene.add.graphics();
    g.fillStyle(0xffffff, 0.95);
    g.fillCircle(0, 0, 3 + (i % 3));
    p.box.add(g);
    const x = rnd() * p.w;
    const sway = (rnd() - 0.5) * 90;
    const duration = 5200 + rnd() * 4200;
    tween(
      p,
      {
        targets: g,
        x: { from: x, to: x + sway },
        y: { from: -10, to: p.h + 10 },
        duration,
        repeat: -1,
      },
      rnd() * duration,
    );
  }
}

function mist(p: Paint): void {
  const { hy, h } = p;
  fog(p, 541, [hy - 34, hy - 8, hy + 20, hy + (h - hy) * 0.5, h - 26], 0xffffff, 0.3);
  fog(p, 977, [hy - 60, hy + 6, hy + (h - hy) * 0.75], 0xeef4f6, 0.22);
}

function rainbow(p: Paint): void {
  const g = layer(p);
  const band = 6;
  const cx = p.w * 0.44;
  const cy = p.hy + 12;
  const outer = Math.min(p.w * 0.34, p.hy * 0.92);
  drawRainbow(g, cx, cy, outer, band);
}

/** 一道彩虹（半圓，由外到內七個顏色）；「我的家」庭院也用（T056） */
export function drawRainbow(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  outer: number,
  band = 6,
): void {
  RAINBOW.forEach((color, i) => {
    g.lineStyle(band, color, 0.42);
    g.beginPath();
    g.arc(cx, cy, outer - i * band, Math.PI, Math.PI * 2);
    g.strokePath();
  });
}

/** 天氣小牌子上的圖示（T054）：太陽、霧、雨滴、雪花、彩虹，畫在半徑約 8 的範圍裡 */
export function drawWeatherIcon(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  weather: Weather,
): void {
  if (weather === 'clear') {
    g.fillStyle(0xffd54a, 1);
    g.fillCircle(x, y, 5);
    g.lineStyle(2, 0xffd54a, 1);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      g.lineBetween(
        x + Math.cos(a) * 7,
        y + Math.sin(a) * 7,
        x + Math.cos(a) * 9,
        y + Math.sin(a) * 9,
      );
    }
  } else if (weather === 'fog') {
    g.lineStyle(2.5, 0xe8eef2, 1);
    g.lineBetween(x - 8, y - 5, x + 5, y - 5);
    g.lineBetween(x - 5, y, x + 8, y);
    g.lineBetween(x - 8, y + 5, x + 4, y + 5);
  } else if (weather === 'rain') {
    g.fillStyle(0x7fc4ff, 1);
    g.fillCircle(x, y + 2, 5);
    g.fillTriangle(x - 4.4, y, x + 4.4, y, x, y - 8);
    g.fillStyle(0xffffff, 0.8);
    g.fillCircle(x - 1.5, y + 2, 1.5);
  } else if (weather === 'snow') {
    g.lineStyle(2, 0xffffff, 1);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3;
      g.lineBetween(
        x - Math.cos(a) * 8,
        y - Math.sin(a) * 8,
        x + Math.cos(a) * 8,
        y + Math.sin(a) * 8,
      );
    }
    g.fillStyle(0xffffff, 1);
    g.fillCircle(x, y, 2.5);
  } else {
    [0xff6b6b, 0xffe066, 0x74a9ff].forEach((color, i) => {
      g.lineStyle(2.5, color, 1);
      g.beginPath();
      g.arc(x, y + 5, 9 - i * 2.5, Math.PI, Math.PI * 2);
      g.strokePath();
    });
  }
}

const INK = 0x3b2a1a;

/** 傘面的上半圓（左到右），rx、ry 是半寬與高 */
function dome(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  steps = 18,
): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI + (Math.PI * i) / steps;
    pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry });
  }
  return pts;
}

/**
 * 主頁角色撐的傘（T055）：下雨是一片大葉子、下雪是紅色油紙傘。
 * (x, top) 是傘頂，握把從傘面往下到 (x, bottom)；width 是傘面的寬。
 */
export function drawUmbrella(
  g: Phaser.GameObjects.Graphics,
  kind: Umbrella,
  x: number,
  top: number,
  bottom: number,
  width: number,
): void {
  const rx = width / 2;
  const ry = width * 0.3;
  const rim = top + ry;
  if (kind === 'leaf') {
    // 葉柄
    g.lineStyle(7, INK, 1);
    g.lineBetween(x, rim - 4, x, bottom);
    g.lineStyle(3.5, 0x6fae4a, 1);
    g.lineBetween(x, rim - 4, x, bottom);
    // 葉面：上半圓，下緣中間凹一點，左邊尖尖垂下來
    const pts = dome(x, rim, rx, ry);
    pts.push({ x: x + rx * 0.5, y: rim + 7 }, { x, y: rim - 3 }, { x: x - rx * 0.55, y: rim + 7 });
    pts.push({ x: x - rx - 12, y: rim + 14 });
    g.fillStyle(0x5fae4e, 1);
    g.fillPoints(pts, true);
    g.lineStyle(3, INK, 1);
    g.strokePoints(pts, true);
    // 亮面與葉脈
    g.fillStyle(0x8fd06a, 0.9);
    g.fillEllipse(x + rx * 0.3, top + ry * 0.45, rx * 0.7, ry * 0.4);
    g.lineStyle(2.5, 0x3f7f3a, 1);
    for (const t of [-0.8, -0.42, 0, 0.42, 0.8]) {
      g.lineBetween(x, rim - 3, x + t * rx * 0.92, rim - ry * (0.95 - Math.abs(t) * 0.55));
    }
    // 掛在葉尖的水滴
    g.fillStyle(0xbfe6ff, 1);
    g.fillCircle(x - rx - 12, rim + 22, 3.5);
    return;
  }
  // 油紙傘：木頭握把、紅色傘面、傘骨、傘頂的小帽
  g.lineStyle(7, INK, 1);
  g.lineBetween(x, top - 2, x, bottom);
  g.lineStyle(3.5, 0xb07a45, 1);
  g.lineBetween(x, top - 2, x, bottom);
  const pts = dome(x, rim, rx, ry);
  // 下緣一瓣一瓣的
  const scallops = 5;
  for (let i = scallops - 1; i >= 0; i--) {
    const x1 = x - rx + ((i + 0.5) * width) / scallops;
    pts.push({ x: x1, y: rim - 7 });
    if (i > 0) pts.push({ x: x - rx + (i * width) / scallops, y: rim });
  }
  g.fillStyle(0xd9503f, 1);
  g.fillPoints(pts, true);
  g.lineStyle(3, INK, 1);
  g.strokePoints(pts, true);
  g.lineStyle(2, 0x9c2f26, 1);
  for (let i = 1; i < scallops; i++) {
    g.lineBetween(x, top + 2, x - rx + (i * width) / scallops, rim - 1);
  }
  // 傘上的積雪
  g.fillStyle(0xffffff, 0.95);
  g.fillEllipse(x - rx * 0.1, top + ry * 0.2, rx * 0.9, ry * 0.36);
  g.fillStyle(0xf2c94c, 1);
  g.fillCircle(x, top - 3, 4.5);
  g.lineStyle(2, INK, 1);
  g.strokeCircle(x, top - 3, 4.5);
}
