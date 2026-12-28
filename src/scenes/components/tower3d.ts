import type * as THREE_NS from 'three';
import { mixHex, type LobbyLook } from '../../logic/lobbyLook';
import { TOWER_TIERS } from '../../logic/towerLook';
import { polyRoof, turfMaps, woodMaps } from './plaza3dKit';
import type { Stage3DCamera, Stage3DOptions, V3 } from './stage3d';
import { Stage3D } from './stage3d';
import { Lobby3D } from './lobby3d';

/**
 * 登天塔畫面的 3D 背景（T081）：雲海上的山頂立著一座十層的八角寶塔。
 * 石台、石階、石燈、旗子、幾棵樹，山頂四周是一圈石頭，下面一片雲海，遠處幾座山尖從雲裡冒出來。
 * 塔的每一層：粉牆、紅柱、亮著的窗、青綠的斗拱帶、翹角的瓦頂、簷角掛小燈籠；塔頂一支金色塔剎。
 * 手法和主頁、戰場一樣；天空、屋瓦、樹的花葉、白天或晚上照那一章的配色（src/logic/lobbyLook.ts）。
 * 背景不會動，蓋好只畫一張圖（見 towerBackdrop.ts）。
 */

/** 塔立在哪裡（世界座標的 z） */
const TZ = -20;
/** 石台的高度、每一層的高度、每一層牆身的高度 */
const BASE = 1.0;
const TIER_H = 1.8;
const BODY = 1.2;
/** 最上面那一層的屋頂比較尖 */
const TOP_RISE = 2.0;
/** 山頂平台的半徑 */
const SUMMIT = 25;
const OCT = Math.PI / 8;

/** 第 i 層（0 是最下面）牆身的半徑（八角形的角到中心） */
const radiusOf = (i: number): number => 5.3 - i * 0.3;
/** 屋簷比牆身多伸出去多少 */
const EAVE = 1.7;

export interface TowerPoint {
  /** 這一格正面中間在畫面上的位置 */
  x: number;
  y: number;
}

export class Tower3D extends Lobby3D {
  // 鏡頭在塔的半腰、幾乎平視，整座塔從石台到塔剎剛好放進畫面左邊那一條
  protected override readonly cam: Stage3DCamera = {
    radius: 64,
    target: [0, 11.2, TZ],
    fov: 30,
    maxYaw: 0,
    pitch: { min: -1, base: -1, max: -1 },
  };

  /**
   * focus 是塔的正中間要落在畫面上的哪一點（畫面座標）。
   * 鏡頭正對著塔，再把整張畫面平移過去，塔才不會因為在畫面邊上而歪掉。
   */
  static async make(
    w: number,
    h: number,
    look: LobbyLook,
    o: Stage3DOptions,
    focus: { x: number; y: number },
  ): Promise<Tower3D> {
    const T = await import('three');
    const stage = new Tower3D(T, w, h, o.pixelRatio);
    stage.adopt(look, 'tower');
    stage.camera.setViewOffset(w, h, w / 2 - focus.x, h / 2 - focus.y, w, h);
    return Stage3D.boot(stage, o);
  }

  /** 十格各自正面中間在畫面上的位置（由下往上） */
  tierPoints(): TowerPoint[] {
    return Array.from({ length: TOWER_TIERS }, (_, i) =>
      this.projectPoint(0, BASE + i * TIER_H + BODY * 0.5, TZ + radiusOf(i) * Math.cos(OCT)),
    );
  }

  protected override build(): void {
    const T = this.T;
    const look = this.look;
    this.woodTex = woodMaps(T);
    this.skyAndLight();
    this.scene.fog = new T.Fog(look.sky[1], 95, 330);
    this.summit();
    this.cloudSea();
    this.peaks();
    this.terrace();
    this.pagoda();
    this.lamp(-2.7, TZ + 13);
    this.lamp(2.7, TZ + 13);
    // 旗子是照主頁的大小做的，在塔旁邊要縮小才襯得出塔高
    this.small(-10.2, TZ + 8.5, 0.62, () => this.banner(-10.2, TZ + 8.5));
    this.small(9.4, TZ + 8.5, 0.62, () => this.banner(9.4, TZ + 8.5));
    this.tree(-11.2, TZ + 3.5, 0.7, 2, look.crown);
    this.tree(11.4, TZ + 2.5, 0.75, 5, look.crown);
    this.tree(-16, TZ - 8, 0.95, 3, look.crown);
    this.tree(15.5, TZ - 10, 1.0, 7, look.crown);
    this.tree(19, TZ + 8, 0.8, 4, look.crown);
    this.tree(-19.5, TZ + 9, 0.8, 6, look.crown);
    this.shrubClumps([
      [-7.2, TZ + 13.5, 5, 6, 0.7],
      [7.6, TZ + 13.5, 5, 6, 0.7],
      [-13.5, TZ + 6, 6, 7, 0.8],
      [13.5, TZ + 5, 6, 7, 0.8],
      [-9, TZ - 13, 8, 7, 1],
      [9, TZ - 14, 8, 7, 1],
    ]);
  }

  /** 把 make 蓋出來的東西以 (x, z) 為中心整個縮小 */
  private small(x: number, z: number, scale: number, make: () => void): void {
    const before = this.scene.children.length;
    make();
    const g = new this.T.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(scale);
    for (const o of this.scene.children.slice(before)) {
      o.position.x -= x;
      o.position.z -= z;
      g.add(o);
    }
    this.scene.add(g);
  }

  /** 塔很高，太陽從左前方高處照過來，影子的範圍也要放大才罩得住整座塔 */
  protected override shadowOf(light: THREE_NS.DirectionalLight): void {
    super.shadowOf(light);
    light.position.set(-24, 44, TZ + 36);
    light.target.position.set(0, 9, TZ);
    this.scene.add(light.target);
    const cam = light.shadow.camera;
    cam.left = -36;
    cam.right = 36;
    cam.top = 34;
    cam.bottom = -34;
    cam.far = 150;
  }

  // ---- 山頂 ----

  /** 山頂：一塊平的草地，邊上往下是岩壁，沿著邊一圈石頭 */
  private summit(): void {
    const T = this.T;
    const look = this.look;
    const top = new T.CircleGeometry(SUMMIT, 72, 0, Math.PI * 2);
    top.rotateX(-Math.PI / 2);
    this.worldUV(top, 6);
    this.put(
      top,
      this.custom('turf', turfMaps(T), 0.95, 0.9, look.ground[0]),
      [0, 0, TZ],
      this.scene,
      { cast: false },
    );
    const rock = mixHex(look.ground[1], look.snowy ? 0xcfd8e2 : 0x77695c, 0.6);
    const cliff = new T.Mesh(
      new T.CylinderGeometry(SUMMIT, SUMMIT - 7, 22, 40, 4, true),
      new T.MeshStandardMaterial({ color: rock, roughness: 1 }),
    );
    cliff.position.set(0, -11, TZ);
    cliff.receiveShadow = true;
    this.scene.add(cliff);
    let k = 4127;
    const rnd = (): number => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    const stones: { p: V3; s: V3; ry: number }[] = [];
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2 + rnd() * 0.08;
      const s = 0.5 + rnd() * 0.9;
      const r = SUMMIT - 0.4 - rnd() * 1.2;
      stones.push({
        p: [Math.cos(a) * r, s * 0.3, TZ + Math.sin(a) * r],
        s: [s * 1.4, s * 0.8, s],
        ry: rnd() * 3,
      });
    }
    this.many(
      new T.IcosahedronGeometry(1, 1),
      this.textured('marble', 0.9, 1, false),
      stones,
      this.scene,
    );
  }

  /** 雲海：山頂下面鋪到天邊的雲團，塔後面再飄幾朵高一點的 */
  private cloudSea(): void {
    const T = this.T;
    const look = this.look;
    const white = look.night ? 0xc9d2ee : 0xffffff;
    const floor = new T.Mesh(
      new T.CircleGeometry(420, 40),
      new T.MeshStandardMaterial({ color: mixHex(white, look.sky[1], 0.35), roughness: 1 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -9, TZ);
    this.scene.add(floor);
    let k = 6007;
    const rnd = (): number => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    const puffs: { p: V3; s: V3 }[] = [];
    for (let i = 0; i < 210; i++) {
      const a = rnd() * Math.PI * 2;
      const r = SUMMIT + 3 + Math.pow(rnd(), 1.6) * 190;
      const s = 6 + rnd() * 9 + r * 0.03;
      puffs.push({
        p: [Math.cos(a) * r, -8.5 + rnd() * 3.5, TZ + Math.sin(a) * r],
        s: [s * 1.7, s * 0.5, s * 1.2],
      });
    }
    // 塔後面半空中的幾朵
    const high: [number, number, number, number][] = [
      [-26, 13, -70, 6],
      [-9, 19, -90, 5],
      [24, 9, -64, 7],
      [46, 16, -96, 8],
      [70, 7, -72, 7],
      [-52, 6, -84, 8],
    ];
    for (const [x, y, z, s] of high) {
      for (let i = 0; i < 6; i++) {
        const q = s * (0.55 + rnd() * 0.5);
        puffs.push({
          p: [x + (i - 2.5) * s * 0.62, y + (rnd() - 0.5) * s * 0.22, TZ + z + rnd() * 3],
          s: [q * 1.25, q * 0.62, q],
        });
      }
    }
    this.many(
      new T.SphereGeometry(1, 18, 12),
      new T.MeshStandardMaterial({ color: white, roughness: 1 }),
      puffs,
      this.scene,
      false,
    );
  }

  /** 遠處從雲海冒出來的山尖 */
  private peaks(): void {
    const T = this.T;
    const look = this.look;
    let k = (look.far % 2147483646) + 23;
    const rnd = (): number => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    const near: { p: V3; s: V3; ry: number }[] = [];
    const far: { p: V3; s: V3; ry: number }[] = [];
    for (let i = 0; i < 9; i++) {
      const x = ((i + rnd() * 0.7) / 9 - 0.5) * 330;
      const hgt = 22 + rnd() * 22;
      (i % 2 ? near : far).push({
        p: [x, hgt / 2 - 12, TZ - 120 - (i % 2 ? 0 : 55) - rnd() * 20],
        s: [20 + rnd() * 14, hgt, 18],
        ry: rnd() * 3,
      });
    }
    const plain = (color: number): THREE_NS.MeshStandardMaterial =>
      new T.MeshStandardMaterial({ color, roughness: 1, flatShading: true });
    const geo = new T.ConeGeometry(1, 1, 7, 3);
    this.many(
      geo,
      plain(look.snowy ? mixHex(look.far, 0xffffff, 0.4) : look.far),
      near,
      this.scene,
      false,
    );
    this.many(geo, plain(mixHex(look.far, look.sky[1], 0.5)), far, this.scene, false);
  }

  // ---- 石台 ----

  /** 兩層八角石台、正面的石階、通到山頂邊上的石板路 */
  private terrace(): void {
    const T = this.T;
    const marble = this.textured('marble', 0.75);
    const oct = (r: number, hgt: number, y: number): void => {
      const m = this.put(
        this.worldUV(new T.CylinderGeometry(r, r + 0.12, hgt, 8, 1), 2),
        marble,
        [0, y, TZ],
        this.scene,
      );
      m.rotation.y = OCT;
    };
    oct(9.4, 0.5, 0.25);
    oct(8.3, 0.5, 0.75);
    // 石階：四階，從草地走上石台
    for (let i = 0; i < 4; i++) {
      this.box([3.4, 0.25, 0.55], marble, [0, 0.125 + i * 0.25, TZ + 9.5 - i * 0.5], this.scene);
    }
    for (const sx of [-1, 1]) {
      this.box([0.32, 0.9, 2.3], marble, [sx * 1.9, 0.45, TZ + 8.85], this.scene);
      this.put(new T.SphereGeometry(0.3, 12, 10), marble, [sx * 1.9, 1.1, TZ + 9.85], this.scene);
    }
    // 石台邊上一圈矮柱
    const posts: { p: V3; s: V3 }[] = [];
    for (let i = 0; i < 8; i++) {
      const a = OCT + (i / 8) * Math.PI * 2;
      posts.push({ p: [Math.cos(a) * 8.0, 1.35, TZ + Math.sin(a) * 8.0], s: [0.16, 0.7, 0.16] });
    }
    this.many(new T.CylinderGeometry(1, 1.15, 1, 10), marble, posts, this.scene);
    // 石板路
    const path = new T.PlaneGeometry(3.2, 14.5, 4, 16);
    path.rotateX(-Math.PI / 2);
    this.worldUV(path, 3);
    this.put(path, this.textured('paving', 0.85), [0, 0.02, TZ + 16.9], this.scene, {
      cast: false,
    });
  }

  // ---- 塔 ----

  private pagoda(): void {
    const T = this.T;
    const look = this.look;
    const g = new T.Group();
    g.position.set(0, 0, TZ);
    this.scene.add(g);
    const wall = this.textured('plaster', 0.9);
    const sill = this.wood(mixHex(look.trim, 0x3a2416, 0.55));
    const band = this.flat(0x1f8a6b, 0.7);
    const gold = this.flat(0xe3b24a, 0.45, { metalness: 0.35 });
    const { mat, ridge } = this.tiles();
    const cols: { p: V3; s: V3 }[] = [];
    const frames: { p: V3; s: V3; ry: number }[] = [];
    const panes: { p: V3; s: V3; ry: number }[] = [];
    const bells: { p: V3; s: number }[] = [];
    for (let i = 0; i < TOWER_TIERS; i++) {
      const y0 = BASE + i * TIER_H;
      const r = radiusOf(i);
      // 牆身往下多伸一點，接進下面那一層的屋頂裡
      const low = i === 0 ? 0 : 0.6;
      const body = this.put(
        this.worldUV(new T.CylinderGeometry(r, r, BODY + low, 8, 2), 2),
        wall,
        [0, y0 + (BODY - low) / 2, 0],
        g,
      );
      body.rotation.y = OCT;
      const ring = (rad: number, hgt: number, y: number, m: THREE_NS.Material): void => {
        this.put(new T.CylinderGeometry(rad, rad, hgt, 8, 1), m, [0, y, 0], g).rotation.y = OCT;
      };
      ring(r + 0.16, 0.16, y0 + 0.1, sill);
      ring(r + 0.1, 0.22, y0 + BODY - 0.13, band);
      ring(r + 0.13, 0.05, y0 + BODY - 0.27, gold);
      for (let c = 0; c < 8; c++) {
        const a = OCT + (c / 8) * Math.PI * 2;
        cols.push({
          p: [Math.cos(a) * r, y0 + BODY / 2, Math.sin(a) * r],
          s: [0.13, BODY, 0.13],
        });
        // 每一面一扇窗（最下面正面是門）
        const f = (c / 8) * Math.PI * 2;
        const ap = r * Math.cos(OCT);
        const door = i === 0 && c === 2;
        const fw = 2 * r * Math.sin(OCT) * (door ? 0.5 : 0.42);
        const fh = door ? 0.95 : 0.66;
        const fy = y0 + (door ? 0.5 : 0.56);
        const ry = Math.PI / 2 - f;
        frames.push({
          p: [Math.cos(f) * (ap + 0.01), fy, Math.sin(f) * (ap + 0.01)],
          s: [fw, fh, 0.08],
          ry,
        });
        panes.push({
          p: [Math.cos(f) * (ap + 0.03), fy, Math.sin(f) * (ap + 0.03)],
          s: [fw - 0.2, fh - 0.16, 0.08],
          ry,
        });
        // 簷角的小燈籠
        const er = (r + EAVE) * 1.05;
        bells.push({
          p: [Math.cos(a) * er, y0 + BODY + 0.1, Math.sin(a) * er],
          s: 0.17,
        });
      }
      const top = i === TOWER_TIERS - 1;
      this.roof(g, polyRoof(r + EAVE, 8, top ? TOP_RISE : 0.85, 0.42), y0 + BODY, 5, mat, ridge);
    }
    this.many(
      new T.CylinderGeometry(1, 1, 1, 10),
      this.textured('lacquer', 0.5, 0.7, false),
      cols,
      g,
    );
    this.many(new T.BoxGeometry(1, 1, 1), this.flat(0x5a2418, 0.8, {}, false), frames, g, false);
    const night = look.night;
    this.many(
      new T.BoxGeometry(1, 1, 1),
      new T.MeshStandardMaterial({
        color: 0xffdf9a,
        roughness: 0.6,
        emissive: 0xffb648,
        emissiveIntensity: night ? 1.3 : 0.35,
      }),
      panes,
      g,
      false,
    );
    this.many(
      new T.SphereGeometry(1, 10, 8),
      new T.MeshStandardMaterial({
        color: 0xe6452a,
        roughness: 0.7,
        emissive: 0xff5a2a,
        emissiveIntensity: night ? 1.2 : 0.4,
      }),
      bells,
      g,
      false,
    );
    // 塔剎：屋頂尖上一根金桿，串著一圈比一圈小的相輪，頂上一顆寶珠
    const tip = BASE + (TOWER_TIERS - 1) * TIER_H + BODY + TOP_RISE;
    this.put(new T.CylinderGeometry(0.06, 0.1, 2.6, 8), gold, [0, tip + 1.9, 0], g);
    for (let i = 0; i < 5; i++) {
      const rr = 0.5 - i * 0.07;
      this.put(new T.CylinderGeometry(rr, rr, 0.09, 14), gold, [0, tip + 1.5 + i * 0.3, 0], g);
    }
    this.put(new T.SphereGeometry(0.2, 12, 10), gold, [0, tip + 3.25, 0], g);
    if (night) {
      const glow = new T.PointLight(0xffb060, 40, 34, 2);
      glow.position.set(0, 3, TZ + 9);
      this.scene.add(glow);
    }
  }
}
