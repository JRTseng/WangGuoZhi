import type * as THREE_NS from 'three';
import { paintedBeamTexture, polyRoof, rectRoof } from './plaza3dKit';
import {
  Stage3D,
  type Stage3DCamera,
  type Stage3DOptions,
  type Stage3DPoint,
  type V3,
} from './stage3d';

/**
 * 3D 版汪州城廣場的場景（T073 小樣 → T075 精緻版）：大殿、兩座高塔、噴泉、桃花樹、圍牆與石板地。
 * 畫布、材質、零件、光影與後製都在 stage3d.ts。
 */

/** 鏡頭左右最多轉幾度、上下最多幾度 */
export const PLAZA3D_MAX_YAW = 30;
export const PLAZA3D_PITCH = { min: 6, base: 12, max: 26 } as const;

export type Plaza3DPoint = Stage3DPoint;
export type Plaza3DOptions = Stage3DOptions;

export class Plaza3D extends Stage3D {
  protected readonly cam: Stage3DCamera = {
    radius: 37,
    target: [0, 5, 0],
    fov: 30,
    maxYaw: PLAZA3D_MAX_YAW,
    pitch: PLAZA3D_PITCH,
  };
  protected readonly bakeKey = 'plaza';

  static async create(w: number, h: number, o: Plaza3DOptions): Promise<Plaza3D> {
    o.onProgress?.('3D 場景準備中…');
    const T = await import('three');
    return Stage3D.boot(new Plaza3D(T, w, h, o.pixelRatio), o);
  }

  // ---- 大殿 ----

  protected hall(): void {
    const T = this.T;
    const g = new T.Group();
    g.position.set(0, 0, -11.5);
    this.scene.add(g);
    const marble = this.textured('marble', 0.7);
    const plaster = this.textured('plaster', 0.92);
    const red = this.textured('lacquer', 0.5, 0.7);

    // 白石台基：下寬、束腰、上寬
    this.box([21.4, 0.4, 11.4], marble, [0, 0.2, 0], g);
    this.box([20.6, 0.75, 10.6], marble, [0, 0.77, 0], g);
    this.box([21.2, 0.3, 11.2], marble, [0, 1.3, 0], g);
    const top = 1.45;
    // 台階與兩邊的垂帶
    const stairW = 6.4;
    for (let i = 0; i < 7; i++) {
      this.box([stairW, 0.21, 0.5], marble, [0, top - 0.1 - i * 0.2, 5.85 + i * 0.46], g);
    }
    for (const sx of [-1, 1]) {
      const cheek = this.box([0.5, 0.5, 3.7], marble, [sx * (stairW / 2 + 0.25), 0.82, 7.3], g);
      cheek.rotation.x = 0.41;
      this.box([0.6, 1.0, 0.6], marble, [sx * (stairW / 2 + 0.25), 0.5, 9.05], g);
    }
    // 欄杆：望柱、扶手、欄板（前面留台階的缺口）
    const posts: { p: V3; s: V3 }[] = [];
    const caps: { p: V3 }[] = [];
    const rail = (x0: number, z0: number, x1: number, z1: number): void => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.round(len / 1.5));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const p: V3 = [x0 + (x1 - x0) * t, top + 0.55, z0 + (z1 - z0) * t];
        posts.push({ p, s: [0.24, 1.1, 0.24] });
        caps.push({ p: [p[0], top + 1.2, p[2]] });
      }
      const along = Math.abs(x1 - x0) > Math.abs(z1 - z0);
      const mid: V3 = [(x0 + x1) / 2, top + 0.92, (z0 + z1) / 2];
      this.box(along ? [len, 0.14, 0.2] : [0.2, 0.14, len], marble, mid, g);
      this.box(
        along ? [len, 0.55, 0.1] : [0.1, 0.55, len],
        marble,
        [mid[0], top + 0.42, mid[2]],
        g,
      );
    };
    rail(-10.3, 5.3, -stairW / 2 - 0.25, 5.3);
    rail(stairW / 2 + 0.25, 5.3, 10.3, 5.3);
    rail(-10.3, -5.3, -10.3, 5.3);
    rail(10.3, -5.3, 10.3, 5.3);
    this.many(new T.BoxGeometry(1, 1, 1), this.textured('marble', 0.7, 1, false), posts, g);
    this.many(new T.SphereGeometry(0.17, 10, 8), this.textured('marble', 0.7, 1, false), caps, g);

    // 下層：殿身、門窗、柱、橫樑、斗拱、屋頂
    const colX = [-7.6, -4.56, -1.52, 1.52, 4.56, 7.6];
    const colH = 3.7;
    this.box([15.2, colH, 6.2], plaster, [0, top + colH / 2, -0.3], g);
    const tops = this.columns(g, colX, 3.4, top, colH, 0.27);
    this.columns(g, [-7.6, 7.6], 0.4, top, colH, 0.27);
    this.columns(g, [-7.6, 7.6], -2.9, top, colH, 0.27);
    const door = this.textured('door', 0.6, 1.2);
    const win = this.textured('window', 0.6, 1.2);
    for (let i = 0; i < 5; i++) {
      const x = (colX[i] + colX[i + 1]) / 2;
      const w = 3.04 - 0.6;
      if (i === 2) {
        // 中間是兩扇大門
        for (const sx of [-1, 1]) {
          this.put(new T.PlaneGeometry(w / 2, 3.1), door, [x + (sx * w) / 4, top + 1.55, 2.83], g, {
            cast: false,
          });
        }
      } else {
        this.box([w, 1.0, 0.12], red, [x, top + 0.5, 2.83], g);
        this.put(new T.PlaneGeometry(w, 2.1), win, [x, top + 2.05, 2.84], g, { cast: false });
      }
    }
    const beamTex = paintedBeamTexture(T);
    const beam = (len: number, y: number, z: number, depth = 0.34): void => {
      const tex = beamTex.clone();
      tex.repeat.set(Math.max(1, Math.round(len / 2.2)), 1);
      tex.needsUpdate = true;
      const front = new T.Mesh(
        new T.PlaneGeometry(len, 0.56),
        new T.MeshStandardMaterial({ map: tex, roughness: 0.75 }),
      );
      front.position.set(0, y, z + depth / 2 + 0.005);
      front.receiveShadow = true;
      g.add(front);
      this.box([len, 0.56, depth], this.flat(0x1c5f8f, 0.8), [0, y, z], g);
    };
    beam(16.2, top + colH + 0.02, 3.4);
    this.brackets(g, [
      ...tops.map((p) => [p[0], p[1] + 0.3, p[2]] as V3),
      ...tops.slice(0, 5).map((p) => [p[0] + 1.52, p[1] + 0.3, p[2]] as V3),
    ]);
    const lowY = top + colH + 0.95;
    this.roof(g, rectRoof(11.2, 7.0, 2.9, 1.25), lowY, 14);

    // 上層
    const upY = lowY + 1.7;
    this.box([9.6, 2.4, 4.0], plaster, [0, upY + 1.2, -0.3], g);
    const upX = [-4.5, -1.5, 1.5, 4.5];
    const upTops = this.columns(g, upX, 1.95, upY, 2.4, 0.22);
    for (let i = 0; i < 3; i++) {
      const x = (upX[i] + upX[i + 1]) / 2;
      this.put(new T.PlaneGeometry(2.3, 1.5), win, [x, upY + 1.25, 1.72], g, { cast: false });
    }
    beam(9.9, upY + 2.42, 1.95, 0.3);
    this.brackets(
      g,
      upTops.map((p) => [p[0], p[1] + 0.3, p[2]] as V3),
    );
    this.roof(g, rectRoof(7.4, 4.6, 2.3, 1.0), upY + 3.3, 12);

    // 匾額：字用程式寫
    const plate = document.createElement('canvas');
    plate.width = 512;
    plate.height = 176;
    const ctx = plate.getContext('2d')!;
    ctx.fillStyle = '#17325c';
    ctx.fillRect(0, 0, 512, 176);
    ctx.strokeStyle = '#e3b24a';
    ctx.lineWidth = 16;
    ctx.strokeRect(8, 8, 496, 160);
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, 464, 128);
    ctx.fillStyle = '#f7d774';
    ctx.font = 'bold 104px "Noto Serif TC", "Songti TC", "PMingLiU", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('汪國志', 256, 94);
    const tex = new T.CanvasTexture(plate);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 8;
    const sign = new T.Mesh(
      new T.PlaneGeometry(2.7, 0.93),
      new T.MeshStandardMaterial({ map: tex, roughness: 0.6 }),
    );
    sign.position.set(0, upY + 2.55, 2.52);
    sign.rotation.x = 0.2;
    g.add(sign);
    this.box([2.9, 1.05, 0.12], this.flat(0x8a5a1c, 0.7), [0, upY + 2.55, 2.42], g).rotation.x =
      0.2;
  }

  // ---- 高塔 ----

  protected pagoda(x: number, z: number): void {
    const T = this.T;
    const g = new T.Group();
    g.position.set(x, 0, z);
    this.scene.add(g);
    const marble = this.textured('marble', 0.7);
    const plaster = this.textured('plaster', 0.92);
    const red = this.textured('lacquer', 0.5, 0.7);
    const win = this.textured('window', 0.6, 1.2);
    this.put(
      this.worldUV(new T.CylinderGeometry(3.0, 3.2, 0.9, 8, 2), 2),
      marble,
      [0, 0.45, 0],
      g,
    ).rotation.y = Math.PI / 8;
    let y = 0.9;
    for (let tier = 0; tier < 5; tier++) {
      const r = 2.15 - tier * 0.27;
      const hgt = 2.3 - tier * 0.16;
      const body = this.put(
        this.worldUV(new T.CylinderGeometry(r, r, hgt, 8, 3), 2),
        plaster,
        [0, y + hgt / 2, 0],
        g,
      );
      body.rotation.y = Math.PI / 8;
      const flatR = r * Math.cos(Math.PI / 8);
      for (let k = 0; k < 8; k++) {
        // 八個角各一根紅柱
        const a = (k / 8) * Math.PI * 2;
        this.put(
          new T.CylinderGeometry(0.11, 0.11, hgt, 8),
          red,
          [Math.cos(a) * r, y + hgt / 2, Math.sin(a) * r],
          g,
        );
        // 每一面一扇小窗
        const b = a + Math.PI / 8;
        const w = this.put(
          new T.PlaneGeometry(r * 0.42, hgt * 0.5),
          win,
          [Math.cos(b) * (flatR + 0.015), y + hgt * 0.5, Math.sin(b) * (flatR + 0.015)],
          g,
          { cast: false, solid: false },
        );
        w.rotation.y = Math.PI / 2 - b;
      }
      const ring = this.put(
        new T.CylinderGeometry(r + 0.18, r + 0.18, 0.3, 8),
        this.flat(0x1c5f8f, 0.8),
        [0, y + hgt + 0.05, 0],
        g,
      );
      ring.rotation.y = Math.PI / 8;
      this.roof(g, polyRoof(r + 1.25, 8, 1.15, 0.5), y + hgt + 0.25, 5);
      y += hgt + 0.95;
    }
  }

  // ---- 噴泉 ----

  protected fountain(): void {
    const T = this.T;
    const g = new T.Group();
    this.scene.add(g);
    const marble = this.textured('marble', 0.6);
    // 水池：有線腳的邊
    this.lathe(
      [
        [2.36, 0.3],
        [2.4, 0.7],
        [2.72, 0.7],
        [2.72, 0.56],
        [2.55, 0.48],
        [2.55, 0.22],
        [2.75, 0.14],
        [2.7, 0],
      ],
      marble,
      [0, 0, 0],
      g,
      48,
    );
    const waterMat = new T.MeshStandardMaterial({
      color: 0x55b7d6,
      roughness: 0.22,
      metalness: 0.1,
    });
    const water = new T.Mesh(new T.CircleGeometry(2.38, 48), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.58;
    water.receiveShadow = true;
    g.add(water);
    // 中柱與上面的水盤
    this.lathe(
      [
        [0, 2.02],
        [1.05, 2.06],
        [1.12, 2.16],
        [1.3, 2.16],
        [1.25, 2.02],
        [0.5, 1.8],
        [0.36, 1.66],
        [0.42, 1.56],
        [0.33, 1.4],
        [0.4, 0.66],
        [0.66, 0.5],
        [0.62, 0.3],
      ],
      marble,
      [0, 0, 0],
      g,
      32,
    );
    const bowl = new T.Mesh(new T.CircleGeometry(1.08, 32), waterMat);
    bowl.rotation.x = -Math.PI / 2;
    bowl.position.y = 2.12;
    g.add(bowl);
    // 金色神犬像：坐姿，材質是啞光的金，亮面固定
    const gold = this.flat(0xe0aa3a, 0.42, { metalness: 0.55 });
    this.lathe(
      [
        [0.3, 0.16],
        [0.52, 0.12],
        [0.5, 0.02],
        [0, 0],
      ],
      gold,
      [0, 2.1, 0],
      g,
      20,
    );
    const body = this.put(new T.SphereGeometry(0.46, 20, 14), gold, [0, 2.72, -0.05], g);
    body.scale.set(0.95, 1.2, 0.9);
    this.put(new T.SphereGeometry(0.2, 12, 10), gold, [0, 2.55, 0.34], g).scale.set(1.5, 0.9, 1);
    this.put(new T.SphereGeometry(0.37, 20, 14), gold, [0, 3.42, 0.1], g);
    this.put(new T.SphereGeometry(0.18, 12, 10), gold, [0, 3.33, 0.42], g).scale.set(1, 0.8, 1.1);
    for (const sx of [-1, 1]) {
      const ear = this.put(new T.ConeGeometry(0.15, 0.34, 5), gold, [sx * 0.23, 3.8, 0.05], g);
      ear.rotation.z = -sx * 0.25;
      this.put(
        new T.SphereGeometry(0.04, 8, 6),
        this.flat(0x4a3210, 0.5),
        [sx * 0.14, 3.5, 0.43],
        g,
        {
          solid: false,
        },
      );
      this.put(new T.SphereGeometry(0.13, 10, 8), gold, [sx * 0.2, 2.3, 0.36], g);
    }
    const tail = this.put(
      new T.TorusGeometry(0.2, 0.07, 8, 14, Math.PI * 1.4),
      gold,
      [0, 2.75, -0.5],
      g,
    );
    tail.rotation.y = Math.PI / 2;
    // 水流：從水盤邊落下的八道水，慢慢變粗變細
    const streams: THREE_NS.Mesh[] = [];
    const streamMat = new T.MeshBasicMaterial({ color: 0xe6f8fc, transparent: true, opacity: 0.7 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const s = new T.Mesh(new T.CylinderGeometry(0.035, 0.07, 1.5, 6), streamMat);
      s.position.set(Math.cos(a) * 1.2, 1.34, Math.sin(a) * 1.2);
      g.add(s);
      streams.push(s);
    }
    this.moving.push((t) => {
      streams.forEach((s, i) =>
        s.scale.set(1 + Math.sin(t * 6 + i * 2.1) * 0.25, 1, 1 + Math.cos(t * 5 + i) * 0.25),
      );
    });
  }

  /** 地上的落花與空中飄的花瓣 */
  protected petals(): void {
    const T = this.T;
    let k = 4242;
    const rnd = (): number => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    const centers: [number, number][] = [
      [-11, -4.5],
      [11, -4.5],
      [-16.5, 2.5],
      [16.5, 2.5],
    ];
    const pinks = [0xf7a3c2, 0xffc9dc, 0xf08fb4];
    const fallen: { p: V3; s: V3; ry: number; color: number }[] = [];
    for (let i = 0; i < 260; i++) {
      const c = centers[i % 4];
      const a = rnd() * Math.PI * 2;
      const r = Math.pow(rnd(), 0.7) * 4.6;
      fallen.push({
        p: [c[0] + Math.cos(a) * r, 0.012 + rnd() * 0.004, c[1] + Math.sin(a) * r],
        s: [0.11, 0.004, 0.07],
        ry: rnd() * 6.28,
        color: pinks[i % 3],
      });
    }
    this.many(
      new T.SphereGeometry(1, 6, 4),
      this.flat(0xffffff, 0.9, {}, false),
      fallen,
      this.scene,
      false,
    );
    // 空中飄的花瓣：一直從上面掉下來，掉到地上就回到上面
    const n = 70;
    const seeds = Array.from({ length: n }, () => ({
      x: (rnd() - 0.5) * 34,
      z: -6 + rnd() * 14,
      y: rnd() * 9,
      v: 0.35 + rnd() * 0.35,
      ph: rnd() * 6.28,
    }));
    const im = new T.InstancedMesh(
      new T.PlaneGeometry(0.13, 0.085),
      new T.MeshBasicMaterial({ color: 0xffc3d8, side: T.DoubleSide }),
      n,
    );
    const d = new T.Object3D();
    const place = (t: number): void => {
      seeds.forEach((s, i) => {
        const y = 9 - ((s.y + t * s.v) % 9);
        d.position.set(s.x + Math.sin(t * 0.6 + s.ph) * 0.6 - (9 - y) * 0.12, y, s.z);
        d.rotation.set(t * 1.3 + s.ph, s.ph + t * 0.7, s.ph * 2);
        d.updateMatrix();
        im.setMatrixAt(i, d.matrix);
      });
      im.instanceMatrix.needsUpdate = true;
    };
    place(0);
    this.scene.add(im);
    this.moving.push((t) => {
      if (t > 0) place(t);
    });
  }

  protected groundAndSky(): void {
    const T = this.T;
    // 石板地：切細一點，建築和樹下的陰影才有漸層
    const geo = new T.PlaneGeometry(52, 40, 104, 80);
    geo.rotateX(-Math.PI / 2);
    this.worldUV(geo, 4.2);
    this.put(geo, this.textured('paving', 0.78, 1.1), [0, 0, -2], this.scene, { cast: false });
    // 中央的肉球圖案：嵌在地上的金色石材
    const cv = document.createElement('canvas');
    cv.width = cv.height = 512;
    const c = cv.getContext('2d')!;
    c.strokeStyle = 'rgba(196, 150, 60, 0.95)';
    c.lineWidth = 16;
    c.beginPath();
    c.arc(256, 256, 236, 0, Math.PI * 2);
    c.stroke();
    c.lineWidth = 5;
    c.beginPath();
    c.arc(256, 256, 212, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = 'rgba(196, 150, 60, 0.92)';
    c.beginPath();
    c.ellipse(256, 300, 86, 70, 0, 0, Math.PI * 2);
    c.fill();
    for (const [dx, dy] of [
      [-104, -34],
      [-38, -98],
      [38, -98],
      [104, -34],
    ]) {
      c.beginPath();
      c.ellipse(256 + dx, 256 + dy, 34, 42, 0, 0, Math.PI * 2);
      c.fill();
    }
    const pawTex = new T.CanvasTexture(cv);
    pawTex.colorSpace = T.SRGBColorSpace;
    pawTex.anisotropy = 8;
    const paw = new T.Mesh(
      new T.PlaneGeometry(6.4, 6.4),
      new T.MeshStandardMaterial({
        map: pawTex,
        transparent: true,
        roughness: 0.6,
        metalness: 0.2,
      }),
    );
    paw.rotation.x = -Math.PI / 2;
    paw.position.set(0, 0.012, 6.2);
    paw.receiveShadow = true;
    this.scene.add(paw);
    // 外圍的草地
    const grass = new T.Mesh(
      new T.CircleGeometry(260, 48),
      new T.MeshStandardMaterial({ color: 0x7fb878, roughness: 1 }),
    );
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.06;
    grass.receiveShadow = true;
    this.scene.add(grass);

    // 天空：上藍下淺的漸層，地平線有一點暖色
    const sky = document.createElement('canvas');
    sky.width = 8;
    sky.height = 256;
    const s = sky.getContext('2d')!;
    const grad = s.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#2f86e0');
    grad.addColorStop(0.5, '#8fcdf5');
    grad.addColorStop(0.66, '#dff1fb');
    grad.addColorStop(1, '#f6ead2');
    s.fillStyle = grad;
    s.fillRect(0, 0, 8, 256);
    const skyTex = new T.CanvasTexture(sky);
    skyTex.colorSpace = T.SRGBColorSpace;
    this.scene.background = skyTex;
    this.scene.fog = new T.Fog(0xd5ecf7, 70, 260);

    // 遠山：兩層圓圓的山丘，越遠越淡
    let k = 99;
    const rnd = (): number => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    for (let i = 0; i < 22; i++) {
      const far = i % 2;
      const a = -Math.PI / 2 + ((i - 10.5) / 22) * Math.PI * 1.5;
      const r = 120 + far * 55 + rnd() * 14;
      const hill = new T.Mesh(
        new T.SphereGeometry(1, 20, 12),
        new T.MeshStandardMaterial({ color: far ? 0x9fc8cf : 0x76ad84, roughness: 1 }),
      );
      hill.scale.set(36 + rnd() * 22, 14 + rnd() * 14 + far * 10, 30);
      hill.position.set(Math.cos(a) * r, -3, Math.sin(a) * r);
      this.scene.add(hill);
    }
    // 雲：柔邊的白色雲團，慢慢飄
    const puff = document.createElement('canvas');
    puff.width = 256;
    puff.height = 128;
    const pc = puff.getContext('2d')!;
    for (const [px, py, pr] of [
      [128, 78, 54],
      [78, 86, 38],
      [182, 88, 42],
      [112, 56, 36],
      [156, 60, 30],
      [42, 96, 24],
      [220, 98, 22],
    ]) {
      const gr = pc.createRadialGradient(px, py, 0, px, py, pr);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)');
      gr.addColorStop(0.6, 'rgba(255,255,255,0.75)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      pc.fillStyle = gr;
      pc.fillRect(px - pr, py - pr, pr * 2, pr * 2);
    }
    const puffTex = new T.CanvasTexture(puff);
    puffTex.colorSpace = T.SRGBColorSpace;
    const clouds: THREE_NS.Sprite[] = [];
    for (let i = 0; i < 7; i++) {
      const sp = new T.Sprite(
        new T.SpriteMaterial({ map: puffTex, fog: false, depthWrite: false }),
      );
      const sc = 38 + (i % 3) * 16;
      sp.scale.set(sc, sc / 2, 1);
      sp.position.set(-95 + i * 32, 42 + (i % 3) * 9, -120 - (i % 2) * 20);
      this.scene.add(sp);
      clouds.push(sp);
    }
    this.moving.push((t) => {
      clouds.forEach((sp, i) => {
        sp.position.x = -95 + i * 32 + Math.sin(t * 0.04 + i) * 8;
      });
    });
  }

  protected lights(): void {
    const T = this.T;
    // 天光：上面是藍天、下面是地面反上來的暖色
    this.scene.add(new T.HemisphereLight(0xcfe6ff, 0xe9d2a6, 1.5));
    // 太陽：暖白色，從左前上方來；影子只算一次
    const sun = new T.DirectionalLight(0xfff0d6, 3.3);
    sun.position.set(-17, 30, 19);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const cam = sun.shadow.camera;
    cam.left = -30;
    cam.right = 30;
    cam.top = 30;
    cam.bottom = -30;
    cam.near = 1;
    cam.far = 110;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.05;
    sun.shadow.radius = 4;
    this.scene.add(sun);
  }

  protected build(): void {
    this.groundAndSky();
    this.lights();
    this.hall();
    this.pagoda(-17, -9.5);
    this.pagoda(17, -9.5);
    this.wall(-26, -18.5, 26, -18.5);
    this.wall(-26, -18.5, -26, 6);
    this.wall(26, -18.5, 26, 6);
    this.fountain();
    this.tree(-11, -4.5, 1.0, 1);
    this.tree(11, -4.5, 1.0, 2);
    this.tree(-16.5, 2.5, 1.2, 3);
    this.tree(16.5, 2.5, 1.2, 4);
    this.petals();
    this.lanternPost(-6.2, -1.2);
    this.lanternPost(6.2, -1.2);
    this.stoneLamp(-4.6, -1.7);
    this.stoneLamp(4.6, -1.7);
    this.banner(-12.3, -0.8);
    this.banner(11, -0.8);
    this.flowerBed(-12.2, 4.4, 1);
    this.flowerBed(12.2, 4.4, 2);
  }
}
