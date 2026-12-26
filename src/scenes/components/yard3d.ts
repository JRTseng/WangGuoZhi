import type * as THREE_NS from 'three';
import type { HomeStyle } from '../../logic/home';
import {
  polyRoof,
  rectRoof,
  rgbOf,
  roofTileMaps,
  turfMaps,
  woodMaps,
  type RGB,
} from './plaza3dKit';
import { Stage3D, type Mat, type Stage3DCamera, type Stage3DOptions, type V3 } from './stage3d';

/**
 * 「我的家」庭院的 3D 場景（T076）：木圍籬、有屋頂的院門、涼亭、樹、石燈、花圃與遠景。
 * 只當背景：角色與家具還是畫在上面，位置和以前一樣。
 *
 * 十五種風格共用同一座庭院，照風格換：天空、地面、圍籬、屋瓦與木頭的顏色、樹的花色、遠景
 *（山、海、湖、雲海、城市、火山、竹林、森林、沙丘）、白天或晚上。
 * 會算角落陰影的零件每種風格都一樣，所以光影只要算一次。
 */

/**
 * 蓋庭院要看的那幾樣：HomeStyle 本來就有；主頁的 3D 背景（T079）也照這個給，還可以直接指定樹的花葉顏色。
 */
export type YardLook = Pick<
  HomeStyle,
  'id' | 'sky' | 'ground' | 'backdrop' | 'far' | 'fence' | 'trim' | 'night' | 'drift'
> & { crown?: readonly number[] };

/** 樹上花葉的顏色 */
export function crownOf(style: YardLook): readonly number[] {
  if (style.crown) return style.crown;
  if (style.id === 'maple') return [0xe8662e, 0xf08a3a, 0xd9482a, 0xf5b04a];
  if (style.id === 'candy') return [0xffa8d0, 0xa8e0ff, 0xfff0a0, 0xc8a8ff];
  if (style.drift === 'petal') return [0xf7a3c2, 0xffc9dc, 0xf08fb4, 0xffe3ec];
  if (style.drift === 'snow') return [0xf4f8fc, 0xe3ecf5, 0xffffff, 0xd5e2ee];
  if (style.backdrop === 'dunes') return [0x8fae5a, 0xa3bd68, 0x7b9a4c, 0xb5c97a];
  return [0x5fa85a, 0x74bb66, 0x4a8f4e, 0x8ccb74];
}

const mixHex = (a: number, b: number, t: number): number => {
  const ch = (s: number): number =>
    Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

export class Yard3D extends Stage3D {
  // 鏡頭壓低，地平線落在畫面上方三分之一，圍籬剛好在角色活動範圍的上緣
  protected readonly cam: Stage3DCamera = {
    radius: 24.2,
    target: [0, 0.2, -7],
    fov: 30,
    maxYaw: 0,
    pitch: { min: 6.7, base: 6.7, max: 6.7 },
  };
  protected bakeKey: string = 'yard';
  protected style!: YardLook;
  /** 遠景整個往後推多少（主頁的場景比較深） */
  protected farShift = 0;
  /** 太陽或月亮掛在哪裡 */
  protected sunAt: V3 = [62, 52, -150];

  static async create(w: number, h: number, style: YardLook, o: Stage3DOptions): Promise<Yard3D> {
    const T = await import('three');
    const stage = new Yard3D(T, w, h, o.pixelRatio);
    stage.style = style;
    stage.vignette = 0.3;
    return Stage3D.boot(stage, o);
  }

  protected wood(color: number, baked = true): Mat {
    return this.custom(`wood${color}`, this.woodTex, 0.72, 1.2, color, baked);
  }

  protected woodTex!: ReturnType<typeof woodMaps>;

  protected build(): void {
    const T = this.T;
    const st = this.style;
    this.woodTex = woodMaps(T);
    this.skyAndLight();
    this.ground();
    this.backdrop();
    this.fence();
    this.gate();
    this.pavilion(-11.5, -12.5);
    const crown = crownOf(st);
    this.tree(11, -11.5, 0.9, 2, crown);
    this.tree(18, -9.6, 0.7, 5, crown);
    this.tree(-20, -10.5, 0.8, 3, crown);
    this.stoneLamp(-3.4, -6.1);
    this.stoneLamp(3.4, -6.1);
    this.beds();
    this.steps();
  }

  // ---- 天空與光 ----

  protected skyAndLight(): void {
    const T = this.T;
    const st = this.style;
    const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
    const cv = document.createElement('canvas');
    cv.width = 8;
    cv.height = 256;
    const c = cv.getContext('2d')!;
    const grad = c.createLinearGradient(0, 0, 0, 256);
    // 畫面上半是天空：上面深、接近地平線淺
    grad.addColorStop(0, hex(mixHex(st.sky[0], 0x000000, st.night ? 0.25 : 0.08)));
    grad.addColorStop(0.3, hex(st.sky[0]));
    grad.addColorStop(0.52, hex(st.sky[1]));
    grad.addColorStop(1, hex(st.sky[1]));
    c.fillStyle = grad;
    c.fillRect(0, 0, 8, 256);
    const tex = new T.CanvasTexture(cv);
    tex.colorSpace = T.SRGBColorSpace;
    this.scene.background = tex;
    this.scene.fog = new T.Fog(st.sky[1], 45, 190);

    if (st.night) {
      this.scene.add(new T.HemisphereLight(0x8f9fe0, 0x3a4260, 1.8));
      const moon = new T.DirectionalLight(0xbfd0ff, 1.5);
      moon.position.set(14, 26, 12);
      this.shadowOf(moon);
      this.scene.add(moon);
      // 星星：固定不閃
      let k = 77;
      const rnd = (): number => {
        k = (k * 16807) % 2147483647;
        return (k - 1) / 2147483646;
      };
      const pts: number[] = [];
      for (let i = 0; i < 160; i++) {
        pts.push((rnd() - 0.5) * 300, 28 + rnd() * 70, -150 - rnd() * 20);
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
      this.scene.add(
        new T.Points(
          geo,
          new T.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, fog: false }),
        ),
      );
    } else {
      this.scene.add(
        new T.HemisphereLight(
          mixHex(st.sky[0], 0xffffff, 0.55),
          mixHex(st.ground[0], 0xffffff, 0.35),
          1.5,
        ),
      );
      const sun = new T.DirectionalLight(0xfff0d6, 3.1);
      sun.position.set(-15, 28, 16);
      this.shadowOf(sun);
      this.scene.add(sun);
    }
    // 太陽或月亮：柔邊的圓，掛在右上
    const disc = document.createElement('canvas');
    disc.width = disc.height = 128;
    const d = disc.getContext('2d')!;
    const g = d.createRadialGradient(64, 64, 0, 64, 64, 64);
    const core = st.night ? '240,244,255' : '255,246,214';
    g.addColorStop(0, `rgba(${core},1)`);
    g.addColorStop(0.32, `rgba(${core},0.95)`);
    g.addColorStop(0.42, `rgba(${core},0.3)`);
    g.addColorStop(1, `rgba(${core},0)`);
    d.fillStyle = g;
    d.fillRect(0, 0, 128, 128);
    const dt = new T.CanvasTexture(disc);
    dt.colorSpace = T.SRGBColorSpace;
    const sp = new T.Sprite(new T.SpriteMaterial({ map: dt, fog: false, depthWrite: false }));
    sp.scale.set(30, 30, 1);
    sp.position.set(...this.sunAt);
    this.scene.add(sp);
  }

  protected shadowOf(light: THREE_NS.DirectionalLight): void {
    light.castShadow = true;
    light.shadow.mapSize.set(2048, 2048);
    const cam = light.shadow.camera;
    cam.left = -28;
    cam.right = 28;
    cam.top = 26;
    cam.bottom = -26;
    cam.near = 1;
    cam.far = 100;
    light.shadow.bias = -0.0005;
    light.shadow.normalBias = 0.05;
    light.shadow.radius = 4;
  }

  // ---- 地面 ----

  protected ground(): void {
    const T = this.T;
    const st = this.style;
    const turf = turfMaps(T);
    const geo = new T.PlaneGeometry(76, 48, 108, 68);
    geo.rotateX(-Math.PI / 2);
    this.worldUV(geo, 5);
    this.put(geo, this.custom('turf', turf, 0.95, 0.9, st.ground[0]), [0, 0, -8], this.scene, {
      cast: false,
    });
    // 更遠的地面：一大片同色，接到遠景
    const far = new T.Mesh(
      new T.CircleGeometry(240, 48),
      new T.MeshStandardMaterial({ color: st.ground[1], roughness: 1 }),
    );
    far.rotation.x = -Math.PI / 2;
    far.position.y = -0.05;
    far.receiveShadow = true;
    this.scene.add(far);
    // 地上深一點的斑塊：草叢或沙紋，只是顏色，不擋路
    let k = st.ground[0] % 2147483646 || 7;
    const rnd = (): number => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    const spots: { p: V3; s: V3; ry: number }[] = [];
    for (let i = 0; i < 34; i++) {
      const s = 0.8 + rnd() * 1.6;
      spots.push({
        p: [(rnd() - 0.5) * 44, 0.012, -5.5 + rnd() * 16],
        s: [s * 1.7, 0.003, s * 0.7],
        ry: rnd() * 0.6 - 0.3,
      });
    }
    this.many(
      new T.SphereGeometry(1, 14, 6),
      new T.MeshStandardMaterial({
        color: st.ground[1],
        roughness: 1,
        transparent: true,
        opacity: 0.35,
      }),
      spots,
      this.scene,
      false,
    );
  }

  /** 院門到院子裡的踏腳石 */
  protected steps(): void {
    const T = this.T;
    const marble = this.textured('marble', 0.8);
    const at: [number, number, number][] = [
      [0, -5.2, 0.9],
      [0.5, -3.4, 0.8],
      [-0.2, -1.6, 0.85],
      [0.45, -0.2, 0.8],
      [-0.25, 1.3, 0.9],
    ];
    for (const [x, z, r] of at) {
      const stone = this.put(
        new T.CylinderGeometry(r, r * 1.04, 0.09, 9),
        marble,
        [x, 0.045, z],
        this.scene,
        {
          cast: false,
        },
      );
      stone.scale.z = 0.72;
      stone.rotation.y = x * 2 + z;
    }
  }

  // ---- 圍籬與院門 ----

  protected fence(): void {
    const T = this.T;
    const st = this.style;
    const z = -7;
    const pickets: { p: V3; s: V3 }[] = [];
    const tips: { p: V3; s: V3 }[] = [];
    const posts: { p: V3; s: V3 }[] = [];
    const balls: { p: V3 }[] = [];
    for (const side of [-1, 1]) {
      const x0 = side * 2.1;
      const x1 = side * 30;
      const n = Math.round(Math.abs(x1 - x0) / 0.42);
      for (let i = 1; i < n; i++) {
        const x = x0 + ((x1 - x0) * i) / n;
        if (i % 7 === 0) {
          posts.push({ p: [x, 0.85, z], s: [0.3, 1.7, 0.3] });
          balls.push({ p: [x, 1.82, z] });
        } else {
          const h = 1.25 + (i % 2) * 0.08;
          pickets.push({ p: [x, h / 2 + 0.08, z + 0.06], s: [0.3, h, 0.07] });
          tips.push({ p: [x, h + 0.08, z + 0.06], s: [0.212, 0.212, 0.07] });
        }
      }
      // 上下兩條橫桿
      const len = Math.abs(x1 - x0);
      for (const y of [0.42, 1.05]) {
        this.box(
          [len, 0.13, 0.09],
          this.wood(st.fence),
          [(x0 + x1) / 2, y, z - 0.03],
          this.scene,
          1.6,
        );
      }
    }
    const mat = this.wood(st.fence, false);
    this.many(new T.BoxGeometry(1, 1, 1), mat, pickets, this.scene);
    // 木板的尖頭：轉 45 度的小方塊
    const tip = new T.BoxGeometry(1, 1, 1);
    tip.rotateZ(Math.PI / 4);
    this.many(tip, mat, tips, this.scene);
    this.many(new T.BoxGeometry(1, 1, 1), mat, posts, this.scene);
    this.many(new T.SphereGeometry(0.2, 12, 10), mat, balls, this.scene);
  }

  /** 照風格上色的屋瓦 */
  protected tiles(): { mat: Mat; ridge: number } {
    const st = this.style;
    const ridge = mixHex(st.trim, 0x000000, 0.35);
    if (!this.tileMat) {
      const base = rgbOf(mixHex(st.trim, 0x000000, 0.3)) as RGB;
      const lite = rgbOf(mixHex(st.trim, 0xffffff, 0.12)) as RGB;
      this.tileMat = this.custom('tiles', roofTileMaps(this.T, base, lite), 0.45, 1.6);
    }
    return { mat: this.tileMat, ridge };
  }

  private tileMat: Mat | null = null;

  protected gate(x = 0, z = -7, scale = 0.78): void {
    const T = this.T;
    const st = this.style;
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(scale);
    this.scene.add(g);
    const wood = this.wood(st.trim);
    const marble = this.textured('marble', 0.75);
    for (const sx of [-1, 1]) {
      this.box([0.7, 0.4, 0.7], marble, [sx * 1.75, 0.2, 0], g);
      this.put(
        this.worldUV(new T.CylinderGeometry(0.2, 0.22, 3.3, 14, 4), 1.2),
        wood,
        [sx * 1.75, 2.05, 0],
        g,
      );
      // 斜撐
      const brace = this.box([0.1, 0.9, 0.1], wood, [sx * 1.38, 3.25, 0], g);
      brace.rotation.z = sx * 0.8;
    }
    this.box([4.5, 0.26, 0.3], wood, [0, 3.72, 0], g, 1.2);
    this.box([3.9, 0.16, 0.2], wood, [0, 3.2, 0], g, 1.2);
    const { mat, ridge } = this.tiles();
    this.roof(g, rectRoof(2.9, 1.15, 0.85, 0.3), 3.9, 8, mat, ridge);
    // 門楣上的肉球木牌
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 128;
    const c = cv.getContext('2d')!;
    c.fillStyle = '#f3e2bd';
    c.fillRect(0, 0, 256, 128);
    c.strokeStyle = '#8a5a2c';
    c.lineWidth = 10;
    c.strokeRect(5, 5, 246, 118);
    c.fillStyle = '#8a5a2c';
    c.beginPath();
    c.ellipse(128, 80, 30, 24, 0, 0, Math.PI * 2);
    c.fill();
    for (const [dx, dy] of [
      [-36, -18],
      [-13, -40],
      [13, -40],
      [36, -18],
    ]) {
      c.beginPath();
      c.ellipse(128 + dx, 72 + dy, 10, 13, 0, 0, Math.PI * 2);
      c.fill();
    }
    const tex = new T.CanvasTexture(cv);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 8;
    const sign = new T.Mesh(
      new T.PlaneGeometry(1.2, 0.6),
      new T.MeshStandardMaterial({ map: tex, roughness: 0.7 }),
    );
    sign.position.set(0, 3.2, 0.13);
    g.add(sign);
    // 門柱上各掛一盞燈籠：晚上比較亮
    const paper = new T.MeshStandardMaterial({
      color: 0xf2b04a,
      roughness: 0.7,
      emissive: 0xffa040,
      emissiveIntensity: st.night ? 1.6 : 0.45,
    });
    for (const sx of [-1, 1]) {
      const body = new T.Mesh(new T.SphereGeometry(0.3, 16, 12), paper);
      body.scale.y = 1.15;
      body.position.set(sx * 1.75, 2.55, 0.42);
      body.castShadow = true;
      g.add(body);
      this.put(
        new T.CylinderGeometry(0.12, 0.12, 0.07, 10),
        this.flat(0x4a2c1c, 0.8),
        [sx * 1.75, 2.9, 0.42],
        g,
      );
      this.put(
        new T.CylinderGeometry(0.12, 0.12, 0.07, 10),
        this.flat(0x4a2c1c, 0.8),
        [sx * 1.75, 2.2, 0.42],
        g,
      );
      if (st.night) {
        const glow = new T.PointLight(0xffa84a, 14, 9, 2);
        glow.position.set(sx * 1.75, 2.5, 1.0);
        g.add(glow);
      }
    }
  }

  // ---- 涼亭 ----

  protected pavilion(x: number, z: number, scale = 0.72): void {
    const T = this.T;
    const st = this.style;
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(scale);
    this.scene.add(g);
    const marble = this.textured('marble', 0.75);
    const wood = this.wood(st.trim);
    const sides = 6;
    const r = 2.5;
    const hex = (rad: number, hgt: number): THREE_NS.BufferGeometry =>
      this.worldUV(new T.CylinderGeometry(rad, rad, hgt, sides, 1), 2);
    this.put(hex(3.3, 0.3), marble, [0, 0.15, 0], g);
    this.put(hex(3.0, 0.3), marble, [0, 0.45, 0], g);
    const top = 0.6;
    const colH = 3.1;
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const b = ((i + 1) / sides) * Math.PI * 2;
      const p: V3 = [Math.cos(a) * r, top, Math.sin(a) * r];
      const q: V3 = [Math.cos(b) * r, top, Math.sin(b) * r];
      this.put(
        this.worldUV(new T.CylinderGeometry(0.17, 0.19, colH, 12, 4), 1.2),
        wood,
        [p[0], top + colH / 2, p[2]],
        g,
      );
      // 柱子之間：上面一條橫樑，下面一段矮欄杆（朝院子那一面留空）
      const mid: V3 = [(p[0] + q[0]) / 2, 0, (p[2] + q[2]) / 2];
      const len = Math.hypot(q[0] - p[0], q[2] - p[2]);
      const ry = -Math.atan2(q[2] - p[2], q[0] - p[0]);
      const beam = this.box([len, 0.3, 0.2], wood, [mid[0], top + colH - 0.2, mid[2]], g, 1.2);
      beam.rotation.y = ry;
      if (mid[2] < 1.5) {
        const rail = this.box([len - 0.3, 0.1, 0.12], wood, [mid[0], top + 0.75, mid[2]], g, 1.2);
        rail.rotation.y = ry;
        const panel = this.box([len - 0.4, 0.5, 0.06], wood, [mid[0], top + 0.4, mid[2]], g, 1.2);
        panel.rotation.y = ry;
      }
    }
    this.brackets(
      g,
      Array.from({ length: sides }, (_, i) => {
        const a = (i / sides) * Math.PI * 2;
        return [Math.cos(a) * r, top + colH - 0.1, Math.sin(a) * r] as V3;
      }),
    );
    const { mat, ridge } = this.tiles();
    this.roof(g, polyRoof(4.2, sides, 1.9, 0.75), top + colH + 0.5, 7, mat, ridge);
    // 亭子裡一張石桌兩張石凳
    this.lathe(
      [
        [0, 0.95],
        [0.75, 0.95],
        [0.78, 0.82],
        [0.3, 0.72],
        [0.26, 0.1],
        [0.5, 0],
      ],
      marble,
      [0, top, 0],
      g,
      20,
    );
    for (const sx of [-1, 1]) {
      this.lathe(
        [
          [0, 0.5],
          [0.3, 0.5],
          [0.36, 0.3],
          [0.3, 0],
        ],
        marble,
        [sx * 1.25, top, 0.2],
        g,
        14,
      );
    }
  }

  // ---- 花圃：沿著圍籬一排矮樹叢與花 ----

  protected beds(): void {
    const T = this.T;
    const st = this.style;
    let k = 31337;
    const rnd = (): number => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    const snowy = st.drift === 'snow';
    const greens = snowy
      ? [0xe8f0f6, 0xf6fafd, 0xd3e0ea]
      : crownOf({ ...st, drift: undefined, id: '' });
    const blooms = snowy
      ? [0xffffff, 0xd9e8f5]
      : [0xffe08a, 0xf9a8c4, 0xffffff, 0xf58aa8, 0xc9a8f0];
    const leaves: { p: V3; s: V3; color: number }[] = [];
    const flowers: { p: V3; s: number; color: number }[] = [];
    for (const side of [-1, 1]) {
      for (let i = 0; i < 46; i++) {
        const x = side * (4.6 + rnd() * 22);
        const s = 0.32 + rnd() * 0.3;
        const z = -6.35 + rnd() * 0.5;
        leaves.push({ p: [x, s * 0.75, z], s: [s * 1.3, s, s], color: greens[i % greens.length] });
        if (i % 2 === 0) {
          flowers.push({
            p: [x + (rnd() - 0.5) * 0.5, s * 1.5 + 0.04, z + 0.25],
            s: 0.07 + rnd() * 0.05,
            color: blooms[Math.floor(rnd() * blooms.length)],
          });
        }
      }
    }
    this.many(
      new T.IcosahedronGeometry(1, 1),
      this.flat(0xffffff, 0.95, {}, false),
      leaves,
      this.scene,
    );
    this.many(
      new T.SphereGeometry(1, 8, 6),
      this.flat(0xffffff, 0.8, {}, false),
      flowers,
      this.scene,
      false,
    );
  }

  // ---- 遠景 ----

  protected backdrop(): void {
    const T = this.T;
    const st = this.style;
    let k = (st.far % 2147483646) + 11;
    const rnd = (): number => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    // 遠景都放在同一個群組裡，整個可以往後推
    const root = new T.Group();
    root.position.z = this.farShift;
    this.scene.add(root);
    const plain = (
      color: number,
      extra: THREE_NS.MeshStandardMaterialParameters = {},
    ): THREE_NS.MeshStandardMaterial =>
      new T.MeshStandardMaterial({ color, roughness: 1, ...extra });
    const hills = (count: number, dist: number, tall: number, color: number): void => {
      const spots: { p: V3; s: V3 }[] = [];
      for (let i = 0; i < count; i++) {
        const x = ((i + rnd() * 0.6) / count - 0.5) * dist * 2.6;
        spots.push({
          p: [x, -2, -dist - rnd() * 12],
          s: [20 + rnd() * 16, tall * (0.6 + rnd() * 0.7), 14],
        });
      }
      this.many(new T.SphereGeometry(1, 22, 12), plain(color), spots, root, false);
    };
    const water = (z0: number): void => {
      const sea = new T.Mesh(
        new T.PlaneGeometry(520, 220),
        plain(st.far, { roughness: 0.25, metalness: 0.1 }),
      );
      sea.rotation.x = -Math.PI / 2;
      sea.position.set(0, 0.03, z0 - 110);
      root.add(sea);
    };
    const soft = mixHex(st.far, st.sky[1], 0.45);
    switch (st.backdrop) {
      case 'sea':
        water(-13);
        hills(3, 150, 7, soft);
        break;
      case 'lake':
        water(-13);
        hills(8, 95, 15, st.far === 0 ? soft : mixHex(st.far, 0x4f8a5a, 0.6));
        hills(7, 135, 22, soft);
        break;
      case 'clouds': {
        // 雲海：一大片白色雲團鋪到天邊
        const spots: { p: V3; s: V3 }[] = [];
        for (let i = 0; i < 90; i++) {
          const s = 6 + rnd() * 9;
          spots.push({
            p: [(rnd() - 0.5) * 240, -1.5 + rnd() * 1.5, -22 - rnd() * 110],
            s: [s * 1.6, s * 0.55, s],
          });
        }
        this.many(new T.SphereGeometry(1, 16, 10), plain(0xffffff), spots, root, false);
        hills(4, 150, 26, st.far);
        break;
      }
      case 'city': {
        const spots: { p: V3; s: V3; color: number }[] = [];
        for (let i = 0; i < 46; i++) {
          const hgt = 9 + rnd() * 26;
          const far = i % 2;
          spots.push({
            p: [(i / 46 - 0.5) * 230 + rnd() * 3, hgt / 2 - 1, -55 - far * 28 - rnd() * 6],
            s: [5 + rnd() * 5, hgt, 6],
            color: far ? soft : st.far,
          });
        }
        this.many(new T.BoxGeometry(1, 1, 1), plain(0xffffff), spots, root, false);
        break;
      }
      case 'volcano': {
        const cone = new T.Mesh(new T.ConeGeometry(46, 46, 24, 1, true), plain(st.far));
        cone.position.set(26, 20, -130);
        root.add(cone);
        const lava = new T.Mesh(
          new T.SphereGeometry(7, 16, 10),
          new T.MeshStandardMaterial({
            color: 0xff7a3a,
            emissive: 0xff5a1a,
            emissiveIntensity: 1.2,
            fog: false,
          }),
        );
        lava.scale.y = 0.4;
        lava.position.set(26, 42.5, -130);
        root.add(lava);
        hills(8, 110, 12, soft);
        break;
      }
      case 'bamboo': {
        hills(8, 120, 16, soft);
        // 竹林：圍籬後面一排排細長的竹子
        const stalks: { p: V3; s: V3 }[] = [];
        const tufts: { p: V3; s: V3 }[] = [];
        for (let i = 0; i < 90; i++) {
          const x = (rnd() - 0.5) * 80;
          const z = -15 - rnd() * 22;
          const hgt = 8 + rnd() * 6;
          stalks.push({ p: [x, hgt / 2, z], s: [0.16, hgt, 0.16] });
          tufts.push({ p: [x + rnd() - 0.5, hgt * 0.9, z], s: [1.6, 2.6, 1.4] });
        }
        this.many(
          new T.CylinderGeometry(1, 1, 1, 6),
          plain(mixHex(st.far, 0xd8e8a0, 0.35)),
          stalks,
          root,
          false,
        );
        this.many(new T.IcosahedronGeometry(1, 1), plain(st.far), tufts, root, false);
        break;
      }
      case 'forest': {
        hills(8, 125, 18, soft);
        // 樹林：圍籬後面高高低低的樹
        const crown = crownOf(st);
        const trunks: { p: V3; s: V3 }[] = [];
        const tops: { p: V3; s: V3; color: number }[] = [];
        for (let i = 0; i < 70; i++) {
          const x = (rnd() - 0.5) * 110;
          const z = -20 - rnd() * 30;
          const hgt = 5 + rnd() * 5;
          trunks.push({ p: [x, hgt / 2, z], s: [0.5, hgt, 0.5] });
          const s = 2.6 + rnd() * 2;
          tops.push({
            p: [x, hgt + s * 0.5, z],
            s: [s, s * 1.1, s],
            color: mixHex(crown[i % crown.length], st.sky[1], 0.2),
          });
        }
        this.many(new T.CylinderGeometry(1, 1.2, 1, 7), plain(0x5a4030), trunks, root, false);
        this.many(new T.IcosahedronGeometry(1, 1), plain(0xffffff), tops, root, false);
        break;
      }
      case 'dunes':
        hills(9, 80, 7, st.far);
        hills(8, 130, 11, soft);
        break;
      case 'snow':
        hills(7, 95, 20, st.far);
        hills(7, 140, 30, mixHex(st.far, 0xffffff, 0.5));
        break;
      default:
        hills(9, 95, 14, st.far);
        hills(8, 140, 22, soft);
    }
  }
}
