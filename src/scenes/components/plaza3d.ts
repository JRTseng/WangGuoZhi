import type * as THREE_NS from 'three';

/**
 * 3D 版汪州城廣場的場景（T073 小樣）：用 three.js 蓋大殿、高塔、噴泉、桃花樹與石板地。
 *
 * 做法：three.js 畫在一張看不見的畫布上，Phaser 每一格把它當成一張圖貼在最底層，
 * 所以按鈕、對話泡泡、狗、直拿轉橫、手指座標全部照舊，不用另外處理。
 * three.js 只有進 3D 廣場時才下載（動態 import），不拖慢遊戲開機。
 *
 * 模型都是用基本形狀拼的（沒有外部模型檔）。材質一律不反光（Lambert），影子是固定的，
 * 不會有閃爍的亮點。
 */

type Three = typeof THREE_NS;

const C = {
  roof: 0x2f9d94,
  gold: 0xf2c14e,
  pillar: 0xc8402f,
  wall: 0xf7ead3,
  stone: 0xf3efe6,
  stoneShade: 0xd9d0bf,
  trunk: 0x7a4e32,
  blossom: [0xf9a8c4, 0xffd3e2, 0xe77aa6],
  leaf: 0x5aa860,
  banner: 0x2f6fc2,
  water: 0x8fd6ee,
  door: 0x5a2f22,
} as const;

/** 鏡頭左右最多轉幾度、上下最多幾度 */
export const PLAZA3D_MAX_YAW = 30;
export const PLAZA3D_PITCH = { min: 6, base: 13, max: 26 } as const;

export interface Plaza3DPoint {
  x: number;
  y: number;
  /** 這個位置 1 單位高在畫面上是幾點（越遠越小） */
  unit: number;
}

export class Plaza3D {
  readonly canvas: HTMLCanvasElement;
  private readonly T: Three;
  private readonly renderer: THREE_NS.WebGLRenderer;
  private readonly scene: THREE_NS.Scene;
  private readonly camera: THREE_NS.PerspectiveCamera;
  private readonly moving: ((t: number) => void)[] = [];
  private readonly tmp: THREE_NS.Vector3;
  private readonly tmp2: THREE_NS.Vector3;
  private yaw = 0;
  private pitch: number = PLAZA3D_PITCH.base;

  /** three.js 要先下載，所以用這個建立 */
  static async create(w: number, h: number, pixelRatio: number): Promise<Plaza3D> {
    const T = await import('three');
    return new Plaza3D(T, w, h, pixelRatio);
  }

  private constructor(
    T: Three,
    private readonly w: number,
    private readonly h: number,
    pixelRatio: number,
  ) {
    this.T = T;
    this.tmp = new T.Vector3();
    this.tmp2 = new T.Vector3();
    this.canvas = document.createElement('canvas');
    this.renderer = new T.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      // Phaser 要在畫完以後把這張畫布讀成貼圖
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(w, h, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(30, w / h, 0.5, 200);
    this.build();
    this.setView(0, PLAZA3D_PITCH.base);
  }

  // ---- 給畫面用的 ----

  /** 鏡頭繞著廣場中心轉：yaw 左右（度），pitch 上下（度） */
  setView(yaw: number, pitch: number): void {
    const T = this.T;
    this.yaw = T.MathUtils.clamp(yaw, -PLAZA3D_MAX_YAW, PLAZA3D_MAX_YAW);
    this.pitch = T.MathUtils.clamp(pitch, PLAZA3D_PITCH.min, PLAZA3D_PITCH.max);
    const r = 31;
    const a = T.MathUtils.degToRad(this.yaw);
    const p = T.MathUtils.degToRad(this.pitch);
    const target = this.tmp.set(0, 3.5, 0);
    this.camera.position.set(
      target.x + Math.sin(a) * Math.cos(p) * r,
      target.y + Math.sin(p) * r,
      target.z + Math.cos(a) * Math.cos(p) * r,
    );
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld();
  }

  get view(): { yaw: number; pitch: number } {
    return { yaw: this.yaw, pitch: this.pitch };
  }

  /** 地面上的一點（世界座標 x、z）在畫面上的位置 */
  project(x: number, z: number): Plaza3DPoint {
    const foot = this.tmp.set(x, 0, z).project(this.camera);
    const head = this.tmp2.set(x, 1, z).project(this.camera);
    const sx = ((foot.x + 1) / 2) * this.w;
    const sy = ((1 - foot.y) / 2) * this.h;
    const hy = ((1 - head.y) / 2) * this.h;
    return { x: sx, y: sy, unit: Math.max(1, sy - hy) };
  }

  /** 畫一格；t 是秒，動態關掉時傳 0 就不會動 */
  render(t: number): void {
    for (const m of this.moving) m(t);
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.scene.traverse((o) => {
      const mesh = o as THREE_NS.Mesh;
      mesh.geometry?.dispose?.();
      const mat = mesh.material as THREE_NS.Material | THREE_NS.Material[] | undefined;
      for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) {
        (m as THREE_NS.MeshLambertMaterial).map?.dispose();
        m.dispose();
      }
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  // ---- 蓋場景 ----

  private mat(color: number): THREE_NS.MeshLambertMaterial {
    return new this.T.MeshLambertMaterial({ color });
  }

  private mesh(
    geo: THREE_NS.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
    parent: THREE_NS.Object3D = this.scene,
  ): THREE_NS.Mesh {
    const m = new this.T.Mesh(geo, this.mat(color));
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  /** 曲面屋頂：屋脊陡、屋簷平，最外面往上翹；sides 4 是四角屋頂、8 是塔的八角屋頂 */
  private roof(
    parent: THREE_NS.Object3D,
    halfW: number,
    halfD: number,
    rise: number,
    y: number,
    sides = 4,
  ): void {
    const T = this.T;
    const profile = [
      [0.02, 1],
      [0.14, 0.7],
      [0.32, 0.42],
      [0.55, 0.22],
      [0.8, 0.08],
      [0.95, 0.06],
      [1.06, 0.16],
    ].map(([r, h]) => new T.Vector2(r, h));
    const geo = new T.LatheGeometry(profile, sides);
    geo.rotateY(Math.PI / sides);
    // 四角時角落在對角線上，邊長是半徑除以根號 2
    const k = sides === 4 ? Math.SQRT2 : 1;
    geo.scale(halfW * k, rise, halfD * k);
    geo.computeVertexNormals();
    const mat = new T.MeshLambertMaterial({ color: C.roof, side: T.DoubleSide, flatShading: true });
    const roof = new T.Mesh(geo, mat);
    roof.position.y = y;
    roof.castShadow = true;
    roof.receiveShadow = true;
    parent.add(roof);
    // 屋頂尖的金球、屋簷下的金邊
    this.mesh(
      new T.SphereGeometry(Math.min(halfW, halfD) * 0.07 + 0.08, 12, 8),
      C.gold,
      0,
      y + rise,
      0,
      parent,
    );
    const rim = this.mesh(
      new T.BoxGeometry(halfW * 1.84, 0.12, halfD * 1.84),
      C.gold,
      0,
      y + rise * 0.04,
      0,
      parent,
    );
    rim.castShadow = false;
  }

  private hall(): void {
    const T = this.T;
    const g = new T.Group();
    g.position.set(0, 0, -11);
    this.scene.add(g);
    // 白石台基與階梯
    this.mesh(new T.BoxGeometry(17, 1.2, 9), C.stone, 0, 0.6, 0, g);
    for (let i = 0; i < 6; i++) {
      this.mesh(
        new T.BoxGeometry(6 + i * 0.25, 0.2, 0.5),
        i % 2 ? C.stoneShade : C.stone,
        0,
        1.1 - i * 0.2,
        4.7 + i * 0.45,
        g,
      );
    }
    // 下層：牆、門、紅柱
    this.mesh(new T.BoxGeometry(12.5, 3.2, 5.6), C.wall, 0, 2.8, 0, g);
    this.mesh(new T.BoxGeometry(2.2, 2.5, 0.2), C.door, 0, 2.45, 2.85, g);
    for (let i = 0; i < 6; i++) {
      const x = -6.6 + (13.2 / 5) * i;
      this.mesh(new T.CylinderGeometry(0.24, 0.24, 3.2, 14), C.pillar, x, 2.8, 3.3, g);
      this.mesh(new T.BoxGeometry(0.62, 0.16, 0.62), C.gold, x, 4.35, 3.3, g);
    }
    this.roof(g, 8.6, 5.2, 2.2, 4.4);
    // 上層
    this.mesh(new T.BoxGeometry(7.4, 1.7, 3.2), C.wall, 0, 6.6, 0, g);
    for (let i = 0; i < 4; i++) {
      this.mesh(new T.CylinderGeometry(0.2, 0.2, 1.7, 12), C.pillar, -3.9 + 2.6 * i, 6.6, 1.9, g);
    }
    this.roof(g, 5.6, 3.4, 2.1, 7.4);
    // 匾額：字用程式寫
    const plate = document.createElement('canvas');
    plate.width = 512;
    plate.height = 160;
    const ctx = plate.getContext('2d')!;
    ctx.fillStyle = '#24406e';
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = '#f2c14e';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, 498, 146);
    ctx.fillStyle = '#f7d774';
    ctx.font = 'bold 104px "Noto Serif TC", "Songti TC", "PMingLiU", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('汪國志', 256, 86);
    const tex = new T.CanvasTexture(plate);
    tex.colorSpace = T.SRGBColorSpace;
    const sign = new T.Mesh(new T.PlaneGeometry(2.6, 0.82), new T.MeshBasicMaterial({ map: tex }));
    sign.position.set(0, 6.6, 2.05);
    g.add(sign);
  }

  private pagoda(x: number, z: number): void {
    const T = this.T;
    const g = new T.Group();
    g.position.set(x, 0, z);
    this.scene.add(g);
    let y = 0;
    for (let tier = 0; tier < 4; tier++) {
      const r = 1.5 - tier * 0.24;
      const hgt = 1.7 - tier * 0.15;
      this.mesh(new T.CylinderGeometry(r * 0.72, r * 0.78, hgt, 8), C.wall, 0, y + hgt / 2, 0, g);
      this.roof(g, r * 1.3, r * 1.3, 0.85, y + hgt, 8);
      y += hgt + 0.55;
    }
    this.mesh(new T.CylinderGeometry(0.06, 0.06, 1.2, 8), C.gold, 0, y + 0.7, 0, g);
  }

  private fountain(): void {
    const T = this.T;
    const g = new T.Group();
    this.scene.add(g);
    this.mesh(new T.CylinderGeometry(2.25, 2.4, 0.55, 40), C.stone, 0, 0.275, 0, g);
    const water = new T.Mesh(
      new T.CircleGeometry(2.02, 40),
      new T.MeshLambertMaterial({ color: C.water }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.57;
    g.add(water);
    this.mesh(new T.CylinderGeometry(0.34, 0.42, 1.5, 16), C.stone, 0, 1.0, 0, g);
    this.mesh(new T.CylinderGeometry(0.95, 0.5, 0.28, 24), C.stone, 0, 1.85, 0, g);
    // 金色神犬像：坐姿
    const gold = C.gold;
    const body = this.mesh(new T.SphereGeometry(0.42, 16, 12), gold, 0, 2.38, 0, g);
    body.scale.set(1, 1.15, 0.95);
    this.mesh(new T.SphereGeometry(0.34, 16, 12), gold, 0, 3.02, 0.1, g);
    const nose = this.mesh(new T.SphereGeometry(0.16, 12, 8), gold, 0, 2.94, 0.4, g);
    nose.scale.set(1, 0.8, 1.1);
    for (const sx of [-1, 1]) {
      const ear = this.mesh(new T.ConeGeometry(0.13, 0.3, 4), gold, sx * 0.21, 3.36, 0.06, g);
      ear.rotation.z = -sx * 0.25;
      this.mesh(new T.SphereGeometry(0.035, 8, 6), 0x6b4a1a, sx * 0.13, 3.08, 0.41, g);
      this.mesh(new T.SphereGeometry(0.13, 10, 8), gold, sx * 0.2, 2.05, 0.3, g);
    }
    // 水流：四道水柱落進水池，慢慢上下縮放
    const streams: THREE_NS.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const s = new T.Mesh(
        new T.CylinderGeometry(0.05, 0.08, 1.25, 8),
        new T.MeshBasicMaterial({ color: 0xd9f4fb, transparent: true, opacity: 0.85 }),
      );
      s.position.set(Math.cos(a) * 0.85, 1.2, Math.sin(a) * 0.85);
      g.add(s);
      streams.push(s);
    }
    this.moving.push((t) => {
      streams.forEach((s, i) => {
        const k = 0.94 + Math.sin(t * 5 + i * 1.7) * 0.06;
        s.scale.set(1, k, 1);
        (s.material as THREE_NS.MeshBasicMaterial).opacity = 0.7 + Math.sin(t * 4 + i) * 0.12;
      });
    });
  }

  private tree(x: number, z: number, s: number, seed: number): void {
    const T = this.T;
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(s);
    this.scene.add(g);
    this.mesh(new T.CylinderGeometry(0.22, 0.34, 2.4, 10), C.trunk, 0, 1.2, 0, g);
    const crown = new T.Group();
    crown.position.y = 2.5;
    g.add(crown);
    const blobs = [
      [0, 0.6, 0, 1.45],
      [-1.0, 0.3, 0.2, 1.0],
      [1.05, 0.35, -0.1, 1.05],
      [0.2, 0.2, 0.95, 0.95],
      [-0.2, 0.3, -0.9, 1.0],
      [0.1, 1.4, 0.1, 0.95],
    ];
    blobs.forEach(([bx, by, bz, r], i) => {
      this.mesh(new T.IcosahedronGeometry(r, 2), C.blossom[(i + seed) % 3], bx, by, bz, crown);
    });
    this.moving.push((t) => {
      crown.rotation.z = Math.sin(t * 0.9 + seed) * 0.025;
    });
  }

  private lanternPost(x: number, z: number): void {
    const T = this.T;
    const g = new T.Group();
    g.position.set(x, 0, z);
    this.scene.add(g);
    this.mesh(new T.CylinderGeometry(0.07, 0.09, 3.2, 8), 0x5a3a28, 0, 1.6, 0, g);
    this.mesh(new T.BoxGeometry(1.3, 0.1, 0.1), 0x5a3a28, 0, 3.15, 0, g);
    for (const sx of [-1, 1]) {
      const l = this.mesh(new T.SphereGeometry(0.28, 14, 10), 0xe0452b, sx * 0.55, 2.62, 0, g);
      l.scale.set(1, 1.2, 1);
      this.mesh(new T.CylinderGeometry(0.13, 0.13, 0.08, 10), C.gold, sx * 0.55, 2.97, 0, g);
      this.mesh(new T.CylinderGeometry(0.13, 0.13, 0.08, 10), C.gold, sx * 0.55, 2.27, 0, g);
    }
  }

  private banner(x: number, z: number): void {
    const T = this.T;
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 256;
    const c = cv.getContext('2d')!;
    c.fillStyle = '#2f6fc2';
    c.fillRect(0, 0, 128, 256);
    c.strokeStyle = '#f2c14e';
    c.lineWidth = 10;
    c.strokeRect(5, 5, 118, 246);
    c.fillStyle = '#f2c14e';
    c.beginPath();
    c.ellipse(64, 148, 30, 24, 0, 0, Math.PI * 2);
    c.fill();
    for (const [dx, dy] of [
      [-34, -22],
      [-12, -44],
      [12, -44],
      [34, -22],
    ]) {
      c.beginPath();
      c.ellipse(64 + dx, 140 + dy, 10, 13, 0, 0, Math.PI * 2);
      c.fill();
    }
    const tex = new T.CanvasTexture(cv);
    tex.colorSpace = T.SRGBColorSpace;
    this.mesh(new T.CylinderGeometry(0.07, 0.07, 4.6, 8), 0x6b4a2e, x, 2.3, z);
    this.mesh(new T.SphereGeometry(0.14, 10, 8), C.gold, x, 4.68, z);
    const cloth = new T.Mesh(
      new T.PlaneGeometry(1.1, 2.2),
      new T.MeshLambertMaterial({ map: tex, side: T.DoubleSide }),
    );
    cloth.position.set(x + 0.62, 3.35, z);
    cloth.castShadow = true;
    this.scene.add(cloth);
    this.moving.push((t) => {
      cloth.rotation.y = Math.sin(t * 1.3 + x) * 0.22;
    });
  }

  private flowerBed(x: number, z: number): void {
    const T = this.T;
    const g = new T.Group();
    g.position.set(x, 0, z);
    this.scene.add(g);
    this.mesh(new T.BoxGeometry(4.2, 0.45, 1.3), C.stone, 0, 0.225, 0, g);
    const bush = this.mesh(new T.SphereGeometry(1, 16, 10), C.leaf, 0, 0.45, 0, g);
    bush.scale.set(1.95, 0.42, 0.55);
    const colors = [0xffe08a, 0xf9a8c4, 0xffffff];
    for (let i = 0; i < 9; i++) {
      this.mesh(
        new T.SphereGeometry(0.13, 8, 6),
        colors[i % 3],
        -1.6 + i * 0.4,
        0.82 + (i % 2) * 0.06,
        0.25 * Math.sin(i * 2.1),
        g,
      );
    }
  }

  private groundAndSky(): void {
    const T = this.T;
    // 石板地：貼圖用程式畫，中央有肉球圖案
    const cv = document.createElement('canvas');
    cv.width = cv.height = 1024;
    const c = cv.getContext('2d')!;
    c.fillStyle = '#efe6d3';
    c.fillRect(0, 0, 1024, 1024);
    const n = 16;
    const cell = 1024 / n;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const v = ((i * 7 + j * 13) % 5) - 2;
        c.fillStyle = `rgb(${239 + v * 3}, ${230 + v * 3}, ${211 + v * 3})`;
        c.fillRect(i * cell + 1.5, j * cell + 1.5, cell - 3, cell - 3);
      }
    }
    c.strokeStyle = 'rgba(160, 146, 122, 0.55)';
    c.lineWidth = 2;
    for (let i = 0; i <= n; i++) {
      c.beginPath();
      c.moveTo(i * cell, 0);
      c.lineTo(i * cell, 1024);
      c.moveTo(0, i * cell);
      c.lineTo(1024, i * cell);
      c.stroke();
    }
    // 地面 44 x 44 單位，中心在 (0, 0)；肉球畫在噴泉前面（z = 5.2）
    const px = (v: number): number => (v / 44 + 0.5) * 1024;
    const paw = (x: number, z: number, rx: number, rz: number): void => {
      c.beginPath();
      c.ellipse(px(x), px(z), (rx / 44) * 1024, (rz / 44) * 1024, 0, 0, Math.PI * 2);
      c.fill();
    };
    c.fillStyle = 'rgba(217, 181, 106, 0.75)';
    paw(0, 5.4, 2.9, 2.9);
    c.fillStyle = '#f6efe0';
    paw(0, 5.4, 2.6, 2.6);
    c.fillStyle = 'rgba(217, 181, 106, 0.85)';
    paw(0, 5.9, 1.0, 0.8);
    paw(-1.15, 4.9, 0.4, 0.5);
    paw(-0.42, 4.35, 0.4, 0.5);
    paw(0.42, 4.35, 0.4, 0.5);
    paw(1.15, 4.9, 0.4, 0.5);
    const tex = new T.CanvasTexture(cv);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const ground = new T.Mesh(new T.PlaneGeometry(44, 44), new T.MeshLambertMaterial({ map: tex }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);
    // 外圍的草地
    const grass = new T.Mesh(new T.CircleGeometry(200, 48), this.mat(0x8fc98a));
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.05;
    this.scene.add(grass);

    // 天空：上藍下淺的漸層
    const sky = document.createElement('canvas');
    sky.width = 8;
    sky.height = 256;
    const s = sky.getContext('2d')!;
    const grad = s.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#3f97e8');
    grad.addColorStop(0.62, '#bfe6fb');
    grad.addColorStop(1, '#dff3fc');
    s.fillStyle = grad;
    s.fillRect(0, 0, 8, 256);
    const skyTex = new T.CanvasTexture(sky);
    skyTex.colorSpace = T.SRGBColorSpace;
    this.scene.background = skyTex;
    this.scene.fog = new T.Fog(0xcfeaf8, 70, 220);

    // 遠山
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI / 2 + ((i - 7.5) / 16) * Math.PI * 1.25;
      const r = 120 + (i % 3) * 12;
      const hgt = 11 + ((i * 37) % 8);
      const m = new T.Mesh(
        new T.ConeGeometry(34 + (i % 4) * 7, hgt, 14),
        new T.MeshBasicMaterial({ color: i % 2 ? 0x8cc7a0 : 0xa9d6df }),
      );
      m.position.set(Math.cos(a) * r, hgt / 2 - 1, Math.sin(a) * r);
      this.scene.add(m);
    }
    // 雲：幾團白球，慢慢飄
    const clouds: THREE_NS.Group[] = [];
    const cloudMat = new T.MeshBasicMaterial({ color: 0xffffff, fog: false });
    for (let i = 0; i < 6; i++) {
      const g = new T.Group();
      for (const [bx, by, r] of [
        [0, 0, 3],
        [-3, -0.4, 2.1],
        [3.2, -0.5, 2.3],
        [0.8, 1.2, 2],
      ]) {
        const b = new T.Mesh(new T.SphereGeometry(r, 12, 8), cloudMat);
        b.position.set(bx, by, 0);
        b.scale.set(1.3, 0.62, 0.8);
        g.add(b);
      }
      g.position.set(-62 + i * 25, 30 + (i % 3) * 5, -70 - (i % 2) * 14);
      g.scale.setScalar(1 + (i % 3) * 0.35);
      this.scene.add(g);
      clouds.push(g);
    }
    this.moving.push((t) => {
      clouds.forEach((g, i) => {
        g.position.x = -62 + i * 25 + Math.sin(t * 0.05 + i) * 5;
      });
    });
  }

  private lights(): void {
    const T = this.T;
    this.scene.add(new T.HemisphereLight(0xffffff, 0xf3e8d2, 2.0));
    // 光從左上前方來，影子固定
    const sun = new T.DirectionalLight(0xfff3dc, 2.1);
    sun.position.set(-14, 26, 16);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const cam = sun.shadow.camera;
    cam.left = -26;
    cam.right = 26;
    cam.top = 26;
    cam.bottom = -26;
    cam.near = 1;
    cam.far = 90;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.04;
    this.scene.add(sun);
  }

  private build(): void {
    this.groundAndSky();
    this.lights();
    this.hall();
    this.pagoda(-14.5, -9);
    this.pagoda(14.5, -9);
    this.fountain();
    this.tree(-9.5, -3.5, 1.25, 0);
    this.tree(9.5, -3.5, 1.25, 1);
    this.tree(-13.5, 1.5, 1.5, 2);
    this.tree(13.5, 1.5, 1.5, 0);
    this.lanternPost(-6, -1.5);
    this.lanternPost(6, -1.5);
    this.banner(-11.5, -1);
    this.banner(10.4, -1);
    this.flowerBed(-11.5, 3.6);
    this.flowerBed(11.5, 3.6);
  }
}
