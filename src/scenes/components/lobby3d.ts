import type * as THREE_NS from 'three';
import { mixHex, type LobbyLook } from '../../logic/lobbyLook';
import { rectRoof, stuccoMaps, turfMaps, woodMaps } from './plaza3dKit';
import type { Stage3DCamera, Stage3DOptions, V3 } from './stage3d';
import { Stage3D } from './stage3d';
import { Yard3D } from './yard3d';

/**
 * 主頁的 3D 背景（T079）：城外的小廣場。主頁角色站在石板圓台上，後面一條石板路通到牌樓，
 * 左後方一座涼亭，幾棵樹、石燈、旗子、矮樹叢，再後面是每張背景自己的遠景。
 * 手法和廣場、我的家一樣（分件的細節、程式貼圖、預先算光影、後製），零件大多沿用庭院的。
 *
 * 十二張背景共用同一座廣場，照背景換：天空、地面、木頭與屋瓦、樹的花葉、遠景、白天或晚上
 *（規則在 src/logic/lobbyLook.ts）。會算角落陰影的零件每張都一樣，所以光影只要算一次。
 */

/** 主頁角色站的圓台中心（世界座標） */
const DAIS: V3 = [-1.7, 0, -11.5];
/** 牌樓、涼亭的位置 */
const GATE: V3 = [4.2, 0, -44];
const PAVILION: V3 = [-15, 0, -45];

export class Lobby3D extends Yard3D {
  // 鏡頭在角色眼睛的高度、微微往上看：地平線落在畫面往下六成的地方，和原本畫的背景一樣
  protected override readonly cam: Stage3DCamera = {
    radius: 24,
    target: [0, 3.66, -18],
    fov: 30,
    maxYaw: 0,
    pitch: { min: -3, base: -3, max: -3 },
  };
  protected look!: LobbyLook;

  static override async create(
    w: number,
    h: number,
    look: LobbyLook,
    o: Stage3DOptions,
  ): Promise<Lobby3D> {
    const T = await import('three');
    const stage = new Lobby3D(T, w, h, o.pixelRatio);
    stage.adopt(look, 'lobby');
    return Stage3D.boot(stage, o);
  }

  /** 照這張背景的樣子設定：遠景、太陽、光影快取的名字（戰場 T080 也用這一套） */
  protected adopt(look: LobbyLook, bake: string): void {
    this.look = look;
    // 城牆自己蓋（見 cityWall），後面再接庭院那套的遠山
    const city = look.backdrop === 'city';
    this.style = city ? { ...look, backdrop: 'hills' } : look;
    // 會算角落陰影的零件：有城牆的和沒有的各算一次
    this.bakeKey = city ? `${bake}-city` : bake;
    this.farShift = look.backdrop === 'clouds' ? -58 : -34;
    this.sunAt = look.night ? [-50, 58, -260] : [-26, 27, -150];
    this.vignette = 0.28;
  }

  protected override build(): void {
    const T = this.T;
    const look = this.look;
    this.woodTex = woodMaps(T);
    this.skyAndLight();
    // 場景比庭院深，霧要退得更遠，遠景才看得到
    this.scene.fog = new T.Fog(look.sky[1], 70, 290);
    this.ground();
    this.backdrop();
    if (look.backdrop === 'city') this.cityWall();
    this.dais();
    this.path();
    this.gate(GATE[0], GATE[2], 2.1);
    this.pavilion(PAVILION[0], PAVILION[2], 1.35);
    // 樹：兩邊近的框住畫面，中間遠的從主頁角色頭上探出來，再遠幾棵接到遠景
    this.tree(-15, -25, 1.5, 2, look.crown);
    this.tree(14.5, -27, 1.6, 5, look.crown);
    this.tree(-4.6, -54, 2.2, 3, look.crown);
    this.tree(17, -52, 1.9, 7, look.crown);
    this.tree(-29, -50, 2.0, 4, look.crown);
    this.tree(31, -60, 2.1, 6, look.crown);
    this.tree(-41, -64, 2.2, 8, look.crown);
    this.tree(8, -70, 2.0, 9, look.crown);
    this.lamp(-6.4, -15.6);
    this.lamp(3.2, -16.2);
    this.banner(GATE[0] - 6.5, GATE[2] + 4);
    this.banner(GATE[0] + 5.2, GATE[2] + 4);
    this.shrubs();
    this.lanterns();
  }

  /** 石燈是照庭院的大小做的；主頁角色比較大，放大一點才相稱 */
  protected lamp(x: number, z: number): void {
    const before = this.scene.children.length;
    this.stoneLamp(x, z);
    this.scene.children[before]?.scale.setScalar(1.25);
  }

  // ---- 地面 ----

  protected override ground(): void {
    const T = this.T;
    const look = this.look;
    const geo = new T.PlaneGeometry(150, 84, 150, 84);
    geo.rotateX(-Math.PI / 2);
    this.worldUV(geo, 6);
    this.put(
      geo,
      this.custom('turf', turfMaps(T), 0.95, 0.9, look.ground[0]),
      [0, 0, -36],
      this.scene,
      { cast: false },
    );
    const far = new T.Mesh(
      new T.CircleGeometry(300, 48),
      new T.MeshStandardMaterial({ color: look.ground[1], roughness: 1 }),
    );
    far.rotation.x = -Math.PI / 2;
    far.position.y = -0.05;
    far.receiveShadow = true;
    this.scene.add(far);
    // 地上深一點的斑塊：草叢、落葉堆或沙紋
    let k = 4217;
    const rnd = (): number => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    const spots: { p: V3; s: V3; ry: number }[] = [];
    for (let i = 0; i < 70; i++) {
      const s = 1.2 + rnd() * 2.6;
      spots.push({
        p: [(rnd() - 0.5) * 96, 0.012, -6 - rnd() * 52],
        s: [s * 1.8, 0.003, s * 0.8],
        ry: rnd() * 0.6 - 0.3,
      });
    }
    this.many(
      new T.SphereGeometry(1, 14, 6),
      new T.MeshStandardMaterial({
        color: look.ground[1],
        roughness: 1,
        transparent: true,
        opacity: 0.4,
      }),
      spots,
      this.scene,
      false,
    );
  }

  /** 主頁角色站的石板圓台：兩層，外圈一圈石邊 */
  private dais(): void {
    const T = this.T;
    const marble = this.textured('marble', 0.8);
    const paving = this.textured('paving', 0.85, 1.2);
    const disc = (r: number, h: number): THREE_NS.BufferGeometry =>
      this.worldUV(new T.CylinderGeometry(r, r + 0.12, h, 48, 1), 3);
    this.put(disc(6.3, 0.16), marble, [DAIS[0], 0.08, DAIS[2]], this.scene, { cast: false });
    this.put(disc(5.8, 0.14), paving, [DAIS[0], 0.23, DAIS[2]], this.scene, { cast: false });
    // 圓台邊上八顆矮石墩
    const posts: { p: V3; s: V3 }[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.26;
      // 朝鏡頭與朝石板路的那幾個缺口不放
      if (Math.sin(a) > 0.55 || (Math.sin(a) < -0.7 && Math.cos(a) > -0.2)) continue;
      posts.push({
        p: [DAIS[0] + Math.cos(a) * 6.05, 0.42, DAIS[2] + Math.sin(a) * 6.05],
        s: [0.3, 0.55, 0.3],
      });
    }
    this.many(
      new T.SphereGeometry(1, 12, 10),
      this.textured('marble', 0.8, 1, false),
      posts,
      this.scene,
    );
  }

  /** 圓台到牌樓的石板路：一段一段轉過去，兩邊壓一條石邊 */
  private path(): void {
    const T = this.T;
    const paving = this.textured('paving', 0.85, 1.2);
    const marble = this.textured('marble', 0.8);
    const pts: [number, number][] = [
      [DAIS[0] + 1.6, DAIS[2] - 5.2],
      [1.2, -21],
      [3.2, -29],
      [GATE[0] - 0.4, GATE[2] + 6],
      [GATE[0], GATE[2] - 4],
      [GATE[0] - 2.5, GATE[2] - 26],
    ];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i];
      const [x1, z1] = pts[i + 1];
      const len = Math.hypot(x1 - x0, z1 - z0) + 0.9;
      const g = new T.Group();
      g.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
      g.rotation.y = Math.atan2(x1 - x0, z1 - z0);
      this.scene.add(g);
      const slab = this.box([3.4, 0.1, len], paving, [0, 0.05, 0], g, 3);
      slab.castShadow = false;
      for (const sx of [-1, 1]) {
        this.box([0.28, 0.16, len], marble, [sx * 1.84, 0.08, 0], g, 2).castShadow = false;
      }
    }
  }

  /** 汪都與主城：遠遠一道城牆，三座城樓（中間那座最大、有城門） */
  protected cityWall(): void {
    const T = this.T;
    const look = this.look;
    const z = -86;
    const stone = mixHex(look.far, look.night ? 0x8a84a0 : 0xf2e6d2, 0.6);
    const wallMat = this.custom('citywall', stuccoMaps(T), 0.95, 0.8, stone);
    const marble = this.textured('marble', 0.8);
    this.box([230, 1.6, 4.4], marble, [0, 0.8, z], this.scene, 4);
    this.box([230, 8.4, 3.6], wallMat, [0, 5.8, z], this.scene, 4);
    // 城垛
    const teeth: { p: V3; s: V3 }[] = [];
    for (let x = -113; x <= 113; x += 3.6) teeth.push({ p: [x, 10.7, z + 1.3], s: [2, 1.5, 1] });
    this.many(
      new T.BoxGeometry(1, 1, 1),
      this.custom('citywall', stuccoMaps(T), 0.95, 0.8, stone, false),
      teeth,
      this.scene,
    );
    const { mat, ridge } = this.tiles();
    const red = this.flat(look.trim, 0.9);
    const plaster = this.textured('plaster', 0.9);
    const dark = this.flat(0x2a1c18, 0.9);
    const tower = (x: number, k: number, door: boolean): void => {
      const g = new T.Group();
      g.position.set(x, 0, z + 0.6);
      g.scale.setScalar(k);
      this.scene.add(g);
      this.box([13, 11, 6], wallMat, [0, 5.5, 0], g, 4);
      if (door) {
        this.box([4.2, 5.4, 0.5], dark, [0, 2.7, 3.05], g, 4);
        this.box([5, 0.5, 0.7], red, [0, 5.65, 3.05], g, 4);
      }
      // 第一層：紅柱木樓
      this.box([11, 3.4, 4.6], red, [0, 12.7, 0], g, 3);
      for (let i = -2; i <= 2; i++) {
        this.box([1.1, 1.7, 0.2], plaster, [i * 2.1, 12.9, 2.34], g, 2);
      }
      this.roof(g, rectRoof(7.6, 4.2, 2.1, 0.7), 14.4, 9, mat, ridge);
      // 第二層
      this.box([6.6, 2.6, 3.2], red, [0, 17.4, 0], g, 3);
      this.roof(g, rectRoof(5.2, 3.2, 2.2, 0.8), 18.7, 7, mat, ridge);
    };
    tower(-14, 1, true);
    tower(-58, 0.8, false);
    tower(44, 0.8, false);
  }

  /** 矮樹叢與小花：圓台後面、石板路兩邊、牌樓與涼亭腳下 */
  private shrubs(): void {
    this.shrubClumps([
      [-9.6, -18, 6, 8, 0.55],
      [6.6, -19.5, 5, 7, 0.55],
      [-3.6, -20.4, 3, 4, 0.5],
      [GATE[0] - 8, GATE[2] + 1, 7, 8, 0.9],
      [GATE[0] + 8.5, GATE[2] + 1, 8, 8, 0.9],
      [PAVILION[0] - 8, PAVILION[2] + 5, 6, 6, 0.9],
      [PAVILION[0] + 7.5, PAVILION[2] + 5.5, 5, 6, 0.9],
      [19, -30, 9, 8, 0.8],
      [-22, -30, 10, 9, 0.8],
      [-36, -42, 14, 9, 1.1],
      [36, -44, 14, 9, 1.1],
      [-10, -62, 16, 8, 1.2],
      [22, -66, 16, 8, 1.2],
    ]);
  }

  /** 一叢一叢的矮樹與小花：每一叢是 [中心 x、z、散多開、幾顆、多大] */
  protected shrubClumps(
    clumps: readonly (readonly [number, number, number, number, number])[],
  ): void {
    const T = this.T;
    const look = this.look;
    let k = 9091;
    const rnd = (): number => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    const greens = look.snowy
      ? [0xe8f0f6, 0xf6fafd, 0xd3e0ea]
      : [
          look.fence,
          mixHex(look.fence, 0xffffff, 0.14),
          mixHex(look.fence, 0x000000, 0.14),
          mixHex(look.fence, look.crown[0], 0.5),
        ];
    const blooms = look.snowy
      ? [0xffffff, 0xd9e8f5]
      : look.night
        ? [0xffe6a8, 0xf0b8d0, 0xd8c8ff]
        : [0xffe08a, 0xf9a8c4, 0xffffff, 0xf58aa8, 0xc9a8f0];
    const leaves: { p: V3; s: V3; color: number }[] = [];
    const flowers: { p: V3; s: number; color: number }[] = [];
    const clump = (cx: number, cz: number, spread: number, n: number, big: number): void => {
      for (let i = 0; i < n; i++) {
        const x = cx + (rnd() - 0.5) * spread;
        const z = cz + (rnd() - 0.5) * spread * 0.45;
        const s = big * (0.6 + rnd() * 0.6);
        leaves.push({ p: [x, s * 0.7, z], s: [s * 1.35, s, s], color: greens[i % greens.length] });
        if (i % 2 === 0) {
          flowers.push({
            p: [x + (rnd() - 0.5) * s, s * 1.45, z + s * 0.5],
            s: 0.12 + rnd() * 0.1,
            color: blooms[Math.floor(rnd() * blooms.length)],
          });
        }
      }
    };
    for (const c of clumps) clump(...c);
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

  /** 夜宴與燈會：牌樓兩邊拉幾串燈籠；晚上圓台旁多兩盞暖光 */
  private lanterns(): void {
    const T = this.T;
    const look = this.look;
    if (look.night) {
      for (const [x, z] of [
        [-6.4, -15.6],
        [3.2, -16.2],
      ]) {
        const glow = new T.PointLight(0xffb45a, 10, 16, 2);
        glow.position.set(x, 2.6, z + 1.6);
        this.scene.add(glow);
      }
    }
    if (!look.festive) return;
    const colors = [0xff6a4a, 0xffc04a, 0xff8a5a, 0xffe08a];
    const balls: { p: V3; s: V3; color: number }[] = [];
    const strings: [V3, V3][] = [
      [
        [GATE[0] - 3.7, 7.6, GATE[2]],
        [PAVILION[0] + 5, 6.2, PAVILION[2] + 3],
      ],
      [
        [GATE[0] + 3.7, 7.6, GATE[2]],
        [17, 10.5, -51],
      ],
      [
        [GATE[0] - 3.7, 7.2, GATE[2] + 0.4],
        [-4.6, 9.5, -53],
      ],
    ];
    const cord: number[] = [];
    for (const [a, b] of strings) {
      const n = 9;
      let prev: V3 | null = null;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const sag = Math.sin(t * Math.PI) * 1.5;
        const p: V3 = [
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t - sag,
          a[2] + (b[2] - a[2]) * t,
        ];
        if (prev) cord.push(...prev, ...p);
        prev = p;
        if (i > 0 && i < n) {
          balls.push({
            p: [p[0], p[1] - 0.45, p[2]],
            s: [0.34, 0.42, 0.34],
            color: colors[i % 4],
          });
        }
      }
    }
    const line = new T.BufferGeometry();
    line.setAttribute('position', new T.Float32BufferAttribute(cord, 3));
    this.scene.add(new T.LineSegments(line, new T.LineBasicMaterial({ color: 0x3a2418 })));
    this.many(
      new T.SphereGeometry(1, 12, 10),
      new T.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.7,
        emissive: 0xff8a3a,
        emissiveIntensity: 0.9,
      }),
      balls,
      this.scene,
      false,
    );
  }
}
