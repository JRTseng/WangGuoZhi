import type * as THREE_NS from 'three';
import { mixHex, type LobbyLook } from '../../logic/lobbyLook';
import {
  MAP_CAMERA,
  groundUnder,
  hidesBehind,
  mapStopKinds,
  type MapStopKind,
  type Point,
} from '../../logic/mapLook';
import { turfMaps, woodMaps } from './plaza3dKit';
import type { Stage3DCamera, Stage3DOptions, V3 } from './stage3d';
import { Stage3D } from './stage3d';
import { Battle3D } from './battle3d';

/**
 * 出征地圖的 3D 背景（T082）：從高處往下看的行軍路線。一條土路彎過原野，
 * 每一關的圓點底下是一塊踩平的空地，後面是一處營地（營帳、火盆與兵器架、瞭望台、戰鼓輪流），
 * 最後一關是頭目的山寨（半圈木柵、大營帳、旗子、火盆、瞭望台）。路的兩旁是樹、矮樹叢、石頭與小土丘。
 * 營帳、瞭望台這些零件和戰場（T080）是同一套；配色照那一章（src/logic/lobbyLook.ts）。
 * 背景不會動，蓋好只畫一張圖（見 mapBackdrop.ts）。
 */

interface Spot {
  x: number;
  z: number;
}

/** 營地的東西照戰場的大小做的，從高處看太小，放大一點 */
const PROP = 1.5;

export class Map3D extends Battle3D {
  protected override readonly cam: Stage3DCamera = {
    radius: MAP_CAMERA.radius,
    target: [...MAP_CAMERA.target],
    fov: MAP_CAMERA.fov,
    maxYaw: 0,
    pitch: { min: MAP_CAMERA.pitch, base: MAP_CAMERA.pitch, max: MAP_CAMERA.pitch },
  };
  /** 每一關在地面上的位置 */
  private stops: Spot[] = [];
  /** 路中線上的點（種樹、放石頭時要避開） */
  private lane: Spot[] = [];
  private seed = 4721;

  /** points 是每一關的圓點在畫面上的位置（畫面座標） */
  static async make(
    w: number,
    h: number,
    look: LobbyLook,
    o: Stage3DOptions,
    points: readonly Point[],
  ): Promise<Map3D> {
    const T = await import('three');
    const stage = new Map3D(T, w, h, o.pixelRatio);
    const at = points.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(';');
    stage.adopt(look, `map|${w}x${h}|${at}`);
    // 遠景（海、湖、遠山）推到原野的盡頭
    stage.farShift = -150;
    stage.stops = points
      .map((p) => groundUnder(p.x, p.y, w, h))
      .filter((s): s is Spot => s !== null);
    return Stage3D.boot(stage, o);
  }

  private rnd(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return (this.seed - 1) / 2147483646;
  }

  protected override build(): void {
    const T = this.T;
    const look = this.look;
    this.woodTex = woodMaps(T);
    this.skyAndLight();
    this.scene.fog = new T.Fog(look.sky[1], 125, 370);
    this.ground();
    this.backdrop();
    this.trail();
    const kinds = mapStopKinds(this.stops.length);
    this.stops.forEach((s, i) => this.stop(s, kinds[i]));
    this.knolls();
    this.woods();
    this.bushes();
    this.rocks();
  }

  /** 場景很大，太陽從左前方高處照過來，影子的範圍要罩住整片原野 */
  protected override shadowOf(light: THREE_NS.DirectionalLight): void {
    super.shadowOf(light);
    light.shadow.mapSize.set(4096, 4096);
    light.position.set(-52, 92, -30);
    light.target.position.set(0, 0, -88);
    this.scene.add(light.target);
    const cam = light.shadow.camera;
    cam.left = -125;
    cam.right = 125;
    cam.top = 100;
    cam.bottom = -100;
    cam.far = 320;
  }

  // ---- 地面 ----

  protected override ground(): void {
    const T = this.T;
    const look = this.look;
    const geo = new T.PlaneGeometry(420, 300, 105, 75);
    geo.rotateX(-Math.PI / 2);
    this.worldUV(geo, 7);
    this.put(
      geo,
      this.custom('turf', turfMaps(T), 0.95, 0.9, look.ground[0]),
      [0, 0, -130],
      this.scene,
      { cast: false },
    );
    const far = new T.Mesh(
      new T.CircleGeometry(420, 48),
      new T.MeshStandardMaterial({ color: look.ground[1], roughness: 1 }),
    );
    far.rotation.x = -Math.PI / 2;
    far.position.y = -0.05;
    far.receiveShadow = true;
    this.scene.add(far);
    // 地上深一點的斑塊，整片原野才不會是同一個顏色
    const spots: { p: V3; s: V3; ry: number }[] = [];
    for (let i = 0; i < 120; i++) {
      const s = 2.5 + this.rnd() * 5;
      spots.push({
        p: [(this.rnd() - 0.5) * 300, 0.012, -18 - this.rnd() * 190],
        s: [s * 1.9, 0.003, s * 0.9],
        ry: this.rnd() * 0.8 - 0.4,
      });
    }
    this.many(
      new T.SphereGeometry(1, 14, 6),
      new T.MeshStandardMaterial({
        color: look.ground[1],
        roughness: 1,
        transparent: true,
        opacity: 0.32,
      }),
      spots,
      this.scene,
      false,
    );
  }

  /** 行軍的土路：從畫面左邊外面進來，一站一站彎過去，到山寨門口 */
  private trail(): void {
    const T = this.T;
    const s = this.stops;
    if (s.length === 0) return;
    const pts: [number, number, number][] = [[s[0].x - 46, s[0].z + 9, 5]];
    if (s.length > 0) pts.push([s[0].x - 20, s[0].z + 3, 5]);
    for (const p of s) pts.push([p.x, p.z, 5]);
    this.dirtRoad(pts, 120);
    const curve = new T.CatmullRomCurve3(pts.map(([x, z]) => new T.Vector3(x, 0, z)));
    this.lane = curve.getPoints(90).map((p) => ({ x: p.x, z: p.z }));
  }

  // ---- 每一站 ----

  /** 把 make 蓋出來的東西以 (x, z) 為中心整個放大或縮小 */
  private sized(x: number, z: number, scale: number, make: () => void): void {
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

  /** 一站：圓點底下踩平的空地，後面（畫面上是圓點的上面）是營地 */
  private stop(at: Spot, kind: MapStopKind): void {
    const T = this.T;
    const { x, z } = at;
    const fort = kind === 'fort';
    const r = fort ? 11 : 7.5;
    const disc = (radius: number, y: number, opacity: number): void => {
      const m = new T.Mesh(
        new T.CircleGeometry(radius, 40),
        new T.MeshStandardMaterial({
          color: this.dirt(),
          roughness: 1,
          transparent: opacity < 1,
          opacity,
        }),
      );
      m.rotation.x = -Math.PI / 2;
      m.scale.y = 0.72;
      m.position.set(x, y, z - (fort ? 5 : 2));
      m.receiveShadow = true;
      this.scene.add(m);
    };
    disc(r + 2.2, 0.016, 0.45);
    disc(r, 0.026, 1);
    const P = PROP;
    switch (kind) {
      case 'camp':
        this.tent(x - 7.5, z - 10.5, 1.25 * P * 0.8, 0.35);
        this.sized(x + 7, z - 8.5, P * 0.8, () => this.banner(x + 7, z - 8.5));
        break;
      case 'fire':
        this.tent(x + 1.5, z - 13, 1.05 * P * 0.8, -0.1);
        this.sized(x - 7.5, z - 7, P, () => this.brazier(x - 7.5, z - 7));
        this.sized(x + 8.5, z - 7.5, P, () => this.rack(x + 8.5, z - 7.5));
        break;
      case 'watch':
        this.sized(x + 8.5, z - 10, 0.95, () => this.watchtower(x + 8.5, z - 10));
        this.sized(x + 0.5, z - 14, P, () => this.brazier(x + 0.5, z - 14));
        break;
      case 'drum':
        this.tent(x + 8, z - 11, 1.2 * P * 0.8, -0.35);
        this.sized(x - 7.5, z - 8, P, () => this.drum(x - 7.5, z - 8));
        this.sized(x - 0.5, z - 14, P * 0.8, () => this.banner(x - 0.5, z - 14));
        break;
      case 'fort':
        this.fort(x, z);
        break;
    }
  }

  /** 頭目的山寨：後面半圈削尖的木樁，裡面一頂大營帳，門口兩面旗、兩個火盆，旁邊一座瞭望台 */
  private fort(x: number, z: number): void {
    const T = this.T;
    const look = this.look;
    const cx = x;
    const cz = z - 8;
    const R = 17;
    const wood = this.wood(mixHex(look.trim, 0x6a4a2e, 0.55), false);
    const stakes: { p: V3; s: V3; ry: number }[] = [];
    const tips: { p: V3; s: V3; ry: number }[] = [];
    // 從左前繞過後面到右前，正前方留給門口
    const from = Math.PI * 0.86;
    const to = Math.PI * 2.14;
    const n = 54;
    for (let i = 0; i <= n; i++) {
      const a = from + ((to - from) * i) / n;
      const hgt = 4.2 + ((i * 7) % 5) * 0.22;
      const px = cx + Math.cos(a) * R;
      const pz = cz + Math.sin(a) * R * 0.8;
      stakes.push({ p: [px, hgt / 2, pz], s: [0.5, hgt, 0.5], ry: i * 0.7 });
      tips.push({ p: [px, hgt + 0.45, pz], s: [0.5, 0.9, 0.5], ry: i * 0.7 });
    }
    this.many(new T.CylinderGeometry(1, 1.08, 1, 8), wood, stakes, this.scene);
    this.many(new T.ConeGeometry(1, 1, 8), wood, tips, this.scene);
    this.tent(cx, cz - 4, 2.3, 0);
    this.tent(cx - 9.5, cz + 1.5, 1.25, 0.5);
    this.sized(cx + 11, cz - 2, 1.05, () => this.watchtower(cx + 11, cz - 2));
    for (const sx of [-1, 1]) {
      this.sized(cx + sx * 12.5, cz + 9, PROP * 0.85, () => this.banner(cx + sx * 12.5, cz + 9));
      this.sized(cx + sx * 7.5, cz + 10, PROP, () => this.brazier(cx + sx * 7.5, cz + 10));
    }
  }

  // ---- 原野 ----

  /** 這個位置離路與每一站夠不夠遠 */
  private clear(x: number, z: number, road: number, camp: number): boolean {
    for (const p of this.lane) if (Math.hypot(p.x - x, p.z - z) < road) return false;
    for (const s of this.stops) {
      // 營地蓋在圓點後面，所以避開的範圍往後偏
      if (Math.hypot(s.x - x, (s.z - 6 - z) * 0.8) < camp) return false;
    }
    return true;
  }

  /** 鏡頭看不看得到這個位置（留一點邊） */
  private seen(x: number, z: number, margin = 6): boolean {
    const dist = MAP_CAMERA.target[2] + MAP_CAMERA.radius - z;
    const half = Math.tan((MAP_CAMERA.fov * Math.PI) / 360) * (this.w / this.h) * dist;
    return Math.abs(x) < half + margin;
  }

  /** 小土丘：扁扁的草坡，讓原野有一點起伏 */
  private knolls(): void {
    const T = this.T;
    const look = this.look;
    const spots: { p: V3; s: V3; ry: number; color: number }[] = [];
    for (let i = 0; i < 400 && spots.length < 26; i++) {
      const x = (this.rnd() - 0.5) * 280;
      const z = -30 - this.rnd() * 170;
      const s = 7 + this.rnd() * 9;
      if (!this.seen(x, z) || !this.clear(x, z, 9 + s, 17 + s)) continue;
      spots.push({
        p: [x, -0.35, z],
        s: [s * 1.5, 1.3 + this.rnd() * 1.5, s],
        ry: this.rnd() * 3,
        color: mixHex(look.ground[0], spots.length % 2 ? look.ground[1] : 0xffffff, 0.14),
      });
    }
    this.many(
      new T.SphereGeometry(1, 20, 10),
      new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }),
      spots,
      this.scene,
      false,
    );
  }

  /** 樹：種在路的兩旁與遠處；會擋到圓點或路的位置不種 */
  private woods(): void {
    const look = this.look;
    let planted = 0;
    for (let i = 0; i < 900 && planted < 34; i++) {
      const x = (this.rnd() - 0.5) * 270;
      const z = -30 - this.rnd() * 150;
      const s = 1.5 + this.rnd() * 0.9;
      const tall = s * 5.4;
      if (!this.seen(x, z, 2) || !this.clear(x, z, 9, 19)) continue;
      if (this.stops.some((p) => hidesBehind(x, z, tall, p, 9))) continue;
      if (this.lane.some((p) => hidesBehind(x, z, tall * 0.85, p, 6.5))) continue;
      // 樹很多、離鏡頭又遠，枝幹角落的陰影看不出來，不算進去，蓋起來快很多
      const solid = this.solid.length;
      this.tree(x, z, s, 2 + planted, look.crown);
      this.solid.length = solid;
      planted++;
    }
  }

  /** 矮樹叢與小花：路邊、營地旁邊、畫面最前面都有 */
  private bushes(): void {
    const clumps: [number, number, number, number, number][] = [];
    for (let i = 0; i < 600 && clumps.length < 58; i++) {
      const x = (this.rnd() - 0.5) * 260;
      const z = -20 - this.rnd() * 150;
      if (!this.seen(x, z) || !this.clear(x, z, 6.5, 12)) continue;
      clumps.push([
        x,
        z,
        7 + this.rnd() * 6,
        5 + Math.floor(this.rnd() * 4),
        1.1 + this.rnd() * 0.6,
      ]);
    }
    this.shrubClumps(clumps);
  }

  /** 零星的石頭 */
  private rocks(): void {
    const T = this.T;
    const spots: { p: V3; s: V3; ry: number }[] = [];
    for (let i = 0; i < 500 && spots.length < 70; i++) {
      const x = (this.rnd() - 0.5) * 260;
      const z = -20 - this.rnd() * 150;
      if (!this.seen(x, z) || !this.clear(x, z, 4.5, 9)) continue;
      const s = 0.5 + this.rnd() * 1.0;
      spots.push({ p: [x, s * 0.3, z], s: [s * 1.3, s * 0.75, s], ry: this.rnd() * 3 });
    }
    this.many(
      new T.IcosahedronGeometry(1, 1),
      this.textured('marble', 0.9, 1, false),
      spots,
      this.scene,
    );
  }
}
