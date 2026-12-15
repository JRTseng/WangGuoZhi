import type Phaser from 'phaser';
import type { FrameDef } from '../../logic/frames';

type G = Phaser.GameObjects.Graphics;
const TAU = Math.PI * 2;
const deg = (d: number): number => (d * Math.PI) / 180;

/** 圓周上的一點；角度 0 在正上方、順時針 */
function at(cx: number, cy: number, r: number, a: number): { x: number; y: number } {
  return { x: cx + Math.sin(a) * r, y: cy - Math.cos(a) * r };
}

function poly(g: G, pts: { x: number; y: number }[]): void {
  g.beginPath();
  g.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
  g.closePath();
  g.fillPath();
}

function star(g: G, x: number, y: number, r: number): void {
  const pts = [];
  for (let i = 0; i < 10; i++) pts.push(at(x, y, i % 2 === 0 ? r : r * 0.45, (i * TAU) / 10));
  poly(g, pts);
}

function heart(g: G, x: number, y: number, r: number): void {
  g.fillCircle(x - r * 0.48, y - r * 0.25, r * 0.55);
  g.fillCircle(x + r * 0.48, y - r * 0.25, r * 0.55);
  poly(g, [
    { x: x - r, y: y - r * 0.02 },
    { x: x + r, y: y - r * 0.02 },
    { x, y: y + r },
  ]);
}

/** 一片尖尖的葉子：根在 (x, y)，朝 a 的方向長 len */
function leaf(g: G, x: number, y: number, a: number, len: number, wid: number): void {
  const tip = at(x, y, len, a);
  const mid = at(x, y, len * 0.45, a);
  const side = { x: Math.cos(a) * wid, y: Math.sin(a) * wid };
  poly(g, [
    { x, y },
    { x: mid.x + side.x, y: mid.y + side.y },
    tip,
    { x: mid.x - side.x, y: mid.y - side.y },
  ]);
}

function flower(g: G, x: number, y: number, r: number, petal: number, core: number): void {
  g.fillStyle(petal, 1);
  for (let i = 0; i < 5; i++) {
    const p = at(x, y, r * 0.6, (i * TAU) / 5);
    g.fillCircle(p.x, p.y, r * 0.5);
  }
  g.fillStyle(core, 1);
  g.fillCircle(x, y, r * 0.32);
}

function cloud(g: G, x: number, y: number, r: number, color: number, shade: number): void {
  g.fillStyle(shade, 1);
  g.fillCircle(x - r * 0.7, y + r * 0.28, r * 0.6);
  g.fillCircle(x + r * 0.75, y + r * 0.28, r * 0.55);
  g.fillCircle(x, y + r * 0.08, r * 0.85);
  g.fillStyle(color, 1);
  g.fillCircle(x - r * 0.7, y + r * 0.15, r * 0.55);
  g.fillCircle(x + r * 0.75, y + r * 0.15, r * 0.5);
  g.fillCircle(x, y - r * 0.1, r * 0.8);
}

/**
 * 頭像框（T062）：畫在頭像上面的那一圈與裝飾。先畫底色與頭像，最後呼叫這個。
 * R 是頭像圓的半徑；裝飾都跟著 R 縮放，主頁帳號卡的小頭像與名片的大頭像用同一套。
 * 裝飾最多超出圓外約 0.35R。
 */
export function drawAvatarFrame(g: G, cx: number, cy: number, R: number, frame: FrameDef): void {
  const lw = Math.max(3, R * 0.09);
  g.lineStyle(lw, frame.ring, 1);
  g.strokeCircle(cx, cy, R);
  g.lineStyle(Math.max(1.5, R * 0.035), frame.edge, 1);
  g.strokeCircle(cx, cy, R + lw / 2);
  const ro = R + lw / 2;
  switch (frame.ornament) {
    case 'none':
      break;
    case 'leaf': {
      // 左右各一串往上長的竹葉
      for (const side of [-1, 1]) {
        for (const d of [118, 92, 66, 40]) {
          const p = at(cx, cy, ro, deg(d * side));
          g.fillStyle(frame.edge, 1);
          leaf(g, p.x, p.y, deg((d - 62) * side), R * 0.36, R * 0.1);
          g.fillStyle(frame.deco, 1);
          leaf(g, p.x, p.y, deg((d - 20) * side), R * 0.3, R * 0.085);
        }
      }
      break;
    }
    case 'petal': {
      // 三朵櫻花，旁邊飄幾片花瓣
      for (const [d, s] of [
        [-128, 0.24],
        [-52, 0.19],
        [118, 0.21],
      ]) {
        const p = at(cx, cy, ro, deg(d));
        flower(g, p.x, p.y, R * s, frame.deco, 0xf7c948);
      }
      g.fillStyle(frame.deco, 1);
      for (const d of [-96, -20, 76, 150]) {
        const p = at(cx, cy, ro + R * 0.04, deg(d));
        g.fillCircle(p.x, p.y, R * 0.06);
      }
      break;
    }
    case 'flag': {
      // 上面左右各插一面三角旗，圈上釘四顆銅釘
      for (const side of [-1, 1]) {
        const base = at(cx, cy, ro - lw * 0.3, deg(38 * side));
        const top = { x: base.x + side * R * 0.1, y: base.y - R * 0.46 };
        g.lineStyle(Math.max(1.5, R * 0.045), frame.edge, 1);
        g.lineBetween(base.x, base.y, top.x, top.y);
        g.fillStyle(frame.deco, 1);
        poly(g, [
          top,
          { x: top.x + side * R * 0.36, y: top.y + R * 0.1 },
          { x: top.x - side * R * 0.045, y: top.y + R * 0.22 },
        ]);
      }
      g.fillStyle(frame.deco, 1);
      for (const d of [90, 135, 225, 270]) {
        const p = at(cx, cy, R, deg(d));
        g.fillCircle(p.x, p.y, lw * 0.42);
      }
      break;
    }
    case 'cloud': {
      for (const [d, s] of [
        [-124, 0.2],
        [128, 0.23],
        [52, 0.15],
      ]) {
        const p = at(cx, cy, ro, deg(d));
        cloud(g, p.x, p.y, R * s, frame.deco, 0xcfe3f5);
      }
      break;
    }
    case 'heart': {
      [-140, -90, -40, 40, 90, 140].forEach((d, i) => {
        const p = at(cx, cy, ro, deg(d));
        const r = R * (i % 2 === 0 ? 0.15 : 0.11);
        g.fillStyle(0xffffff, 1);
        heart(g, p.x, p.y, r + Math.max(1, R * 0.03));
        g.fillStyle(frame.deco, 1);
        heart(g, p.x, p.y, r);
      });
      break;
    }
    case 'star': {
      [-150, -105, -60, -20, 20, 60, 105, 150].forEach((d, i) => {
        const p = at(cx, cy, ro, deg(d));
        const r = R * (i % 2 === 0 ? 0.17 : 0.11);
        g.fillStyle(frame.edge, 1);
        star(g, p.x, p.y, r + Math.max(1.2, R * 0.035));
        g.fillStyle(frame.deco, 1);
        star(g, p.x, p.y, r);
      });
      break;
    }
    case 'crown': {
      // 頭頂一頂小王冠，圈上左右各兩顆寶石
      const w = R * 0.62;
      // 壓在圈上一點，主頁帳號卡的頭像貼著畫面上緣，王冠不能長太高
      const baseY = cy - ro + R * 0.2;
      const topY = baseY - R * 0.36;
      const shape = (grow: number): { x: number; y: number }[] => [
        { x: cx - w / 2 - grow, y: baseY + grow },
        { x: cx - w / 2 - grow * 1.4, y: topY - grow * 1.2 },
        { x: cx - w / 4, y: baseY - R * 0.2 - grow },
        { x: cx, y: topY - R * 0.08 - grow * 1.5 },
        { x: cx + w / 4, y: baseY - R * 0.2 - grow },
        { x: cx + w / 2 + grow * 1.4, y: topY - grow * 1.2 },
        { x: cx + w / 2 + grow, y: baseY + grow },
      ];
      g.fillStyle(frame.edge, 1);
      poly(g, shape(Math.max(1.5, R * 0.04)));
      g.fillStyle(frame.ring, 1);
      poly(g, shape(0));
      g.fillStyle(frame.deco, 1);
      g.fillCircle(cx, baseY - R * 0.1, R * 0.07);
      g.fillCircle(cx - w / 2, topY, R * 0.055);
      g.fillCircle(cx + w / 2, topY, R * 0.055);
      g.fillCircle(cx, topY - R * 0.08, R * 0.06);
      for (const d of [-115, -65, 65, 115]) {
        const p = at(cx, cy, R, deg(d));
        g.fillStyle(frame.edge, 1);
        g.fillCircle(p.x, p.y, lw * 0.62);
        g.fillStyle(frame.deco, 1);
        g.fillCircle(p.x, p.y, lw * 0.42);
      }
      break;
    }
  }
}
