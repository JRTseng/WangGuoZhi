import type * as THREE_NS from 'three';
import {
  DRILL_CAMERA,
  DRILL_FENCE_Z,
  DRILL_FIELD,
  DRILL_PROPS,
  drillFieldHalf,
  onDrillField,
  type DrillProp,
  type DrillView,
} from '../../logic/drillLook';
import { mixHex, type LobbyLook } from '../../logic/lobbyLook';
import { woodMaps } from './plaza3dKit';
import type { Stage3DCamera, Stage3DOptions, V3 } from './stage3d';
import { Stage3D } from './stage3d';
import { Battle3D } from './battle3d';

/**
 * 訓練場的 3D 背景（T083）：一座練武場。中間一大片踩平的沙地，後面是木柵與營門，
 * 沙地後面一排木人樁與箭靶，兩旁是跳欄、梅花樁、兵器架、戰鼓，木柵後面有營帳與瞭望台。
 * 木柵、營帳、兵器架這些零件和戰場（T080）是同一套；木人樁、箭靶、跳欄、梅花樁是這裡新做的。
 * 同一座練武場有兩個鏡頭（站在場邊看、從高處往下看），擺什麼、擺哪裡在 src/logic/drillLook.ts。
 * 背景不會動，蓋好只畫一張圖（見 drillBackdrop.ts）。
 */

function cameraOf(view: DrillView): Stage3DCamera {
  const c = DRILL_CAMERA[view];
  return {
    radius: c.radius,
    target: [...c.target],
    fov: c.fov,
    maxYaw: 0,
    pitch: { min: c.pitch, base: c.pitch, max: c.pitch },
  };
}

export class Drill3D extends Battle3D {
  protected override readonly cam: Stage3DCamera = cameraOf('yard');
  protected seed = 6113;

  static async make(
    w: number,
    h: number,
    look: LobbyLook,
    o: Stage3DOptions,
    view: DrillView,
  ): Promise<Drill3D> {
    const T = await import('three');
    const stage =
      view === 'pit' ? new DrillPit3D(T, w, h, o.pixelRatio) : new Drill3D(T, w, h, o.pixelRatio);
    // 兩個鏡頭看的是同一座練武場，角落的陰影只算一次
    stage.adopt(look, 'drill');
    return Stage3D.boot(stage, o);
  }

  protected rnd(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return (this.seed - 1) / 2147483646;
  }

  protected override build(): void {
    const T = this.T;
    const look = this.look;
    this.woodTex = woodMaps(T);
    this.skyAndLight();
    this.scene.fog = new T.Fog(look.sky[1], 80, 300);
    this.ground();
    this.backdrop();
    if (look.backdrop === 'city') this.cityWall();
    this.sand();
    this.palisade();
    for (const p of DRILL_PROPS) this.prop(p);
    // 樹都種在沙地外面：兩旁、木柵後面，再遠幾棵接到遠景。
    // 樹離鏡頭遠，枝幹角落的陰影看不出來，不算進去，蓋起來快很多
    const solid = this.solid.length;
    this.tree(-47, -22, 2.1, 2, look.crown);
    this.tree(48, -23, 2.2, 5, look.crown);
    this.tree(-52, -44, 2.4, 3, look.crown);
    this.tree(53, -45, 2.3, 7, look.crown);
    this.tree(-8, -62, 2.0, 11, look.crown);
    this.tree(9, -64, 2.1, 12, look.crown);
    this.tree(-22, -74, 2.3, 4, look.crown);
    this.tree(8, -78, 2.2, 6, look.crown);
    this.tree(46, -72, 2.5, 8, look.crown);
    this.tree(-52, -70, 2.5, 9, look.crown);
    this.solid.length = solid;
    this.shrubClumps([
      [-36, -8, 7, 6, 0.9],
      [37, -9, 7, 6, 0.9],
      [-46, -33, 8, 7, 1.0],
      [47, -34, 8, 7, 1.0],
      [-17, DRILL_FENCE_Z + 1.2, 9, 7, 0.7],
      [18, DRILL_FENCE_Z + 1.2, 9, 7, 0.7],
      [-34, DRILL_FENCE_Z + 1.5, 8, 6, 0.8],
      [35, DRILL_FENCE_Z + 1.5, 8, 6, 0.8],
      [-6, -72, 14, 7, 1.3],
      [30, -70, 14, 7, 1.3],
    ]);
    this.pebbles();
  }

  /** 從高處看的範圍比較大，影子要罩住整座練武場 */
  protected override shadowOf(light: THREE_NS.DirectionalLight): void {
    super.shadowOf(light);
    light.shadow.mapSize.set(4096, 4096);
    const cam = light.shadow.camera;
    cam.left = Math.min(cam.left, -70);
    cam.right = Math.max(cam.right, 70);
    cam.top = Math.max(cam.top, 70);
    cam.bottom = Math.min(cam.bottom, -70);
  }

  // ---- 沙地 ----

  /** 中間踩平的沙地：前窄後寬的梯形、圓角，邊上再鋪一圈半透明的，邊緣才不會太硬 */
  protected sand(): void {
    const T = this.T;
    const f = DRILL_FIELD;
    const layer = (grow: number, y: number, opacity: number, color: number): void => {
      const a = f.halfFront + grow;
      const b = f.halfBack + grow;
      const z0 = f.front + grow;
      const z1 = f.back - grow;
      const r = 5;
      // 形狀畫在 x、-z 平面上，再躺平
      const s = new T.Shape();
      s.moveTo(-a + r, -z0);
      s.lineTo(a - r, -z0);
      s.quadraticCurveTo(a, -z0, a + 0.4, -z0 + r);
      s.lineTo(b - 0.4, -z1 - r);
      s.quadraticCurveTo(b, -z1, b - r, -z1);
      s.lineTo(-b + r, -z1);
      s.quadraticCurveTo(-b, -z1, -b + 0.4, -z1 - r);
      s.lineTo(-a - 0.4, -z0 + r);
      s.quadraticCurveTo(-a, -z0, -a + r, -z0);
      const geo = new T.ShapeGeometry(s, 10);
      geo.rotateX(-Math.PI / 2);
      const m = new T.Mesh(
        geo,
        new T.MeshStandardMaterial({
          color,
          roughness: 1,
          transparent: opacity < 1,
          opacity,
        }),
      );
      m.position.y = y;
      m.receiveShadow = true;
      this.scene.add(m);
    };
    const dirt = this.dirt();
    layer(2.4, 0.014, 0.4, dirt);
    layer(1.1, 0.02, 0.55, dirt);
    layer(0, 0.026, 1, dirt);
    // 沙地上深淺不一的斑塊與幾道耙過的痕跡，才不會是一整片同一個顏色
    const spots: { p: V3; s: V3; ry: number; color: number }[] = [];
    for (let i = 0; i < 400 && spots.length < 70; i++) {
      const z = f.front - 2 - this.rnd() * (f.front - f.back - 6);
      const x = (this.rnd() * 2 - 1) * (drillFieldHalf(z) - 5);
      const s = 1.2 + this.rnd() * 2.6;
      spots.push({
        p: [x, 0.03, z],
        s: [s * 2.1, 0.003, s * 0.7],
        ry: this.rnd() * 0.5 - 0.25,
        color: spots.length % 3 === 0 ? 0xffffff : 0x000000,
      });
    }
    this.many(
      new T.SphereGeometry(1, 14, 6),
      new T.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 1,
        transparent: true,
        opacity: 0.07,
      }),
      spots,
      this.scene,
      false,
    );
  }

  /** 沙地外面草地上零星的石頭 */
  protected pebbles(): void {
    const T = this.T;
    const spots: { p: V3; s: V3; ry: number }[] = [];
    for (let i = 0; i < 600 && spots.length < 34; i++) {
      const x = (this.rnd() - 0.5) * 120;
      const z = 6 - this.rnd() * 54;
      if (onDrillField(x, z, 3)) continue;
      const s = 0.25 + this.rnd() * 0.5;
      spots.push({ p: [x, s * 0.35, z], s: [s * 1.3, s * 0.75, s], ry: this.rnd() * 3 });
    }
    this.many(
      new T.IcosahedronGeometry(1, 1),
      this.textured('marble', 0.9, 1, false),
      spots,
      this.scene,
    );
  }

  // ---- 練武的東西 ----

  private prop(p: DrillProp): void {
    switch (p.kind) {
      case 'dummy':
        this.dummy(p.x, p.z, p.turn ?? 0);
        break;
      case 'target':
        this.target(p.x, p.z, p.turn ?? 0);
        break;
      case 'hurdle':
        this.hurdle(p.x, p.z, p.turn ?? 0);
        break;
      case 'posts':
        this.posts(p.x, p.z);
        break;
      case 'rack':
        this.turned(p.turn, () => this.rack(p.x, p.z));
        break;
      case 'drum':
        this.drum(p.x, p.z);
        break;
      case 'banner':
        this.banner(p.x, p.z);
        break;
      case 'brazier':
        this.brazier(p.x, p.z);
        break;
      case 'tent':
        this.tent(p.x, p.z, p.scale ?? 1.4, p.turn ?? 0);
        break;
      case 'watch':
        this.watchtower(p.x, p.z);
        break;
    }
  }

  /** 戰場那套零件自己有固定的角度；要轉別的角度就蓋好再轉 */
  protected turned(turn: number | undefined, make: () => void): void {
    const before = this.scene.children.length;
    make();
    if (turn === undefined) return;
    const g = this.scene.children[before];
    if (g) g.rotation.y = turn;
  }

  /** 木人樁：木柱上綁一捆稻草當身體，橫一根木棍當手，頭上綁紅頭巾 */
  private dummy(x: number, z: number, turn: number): void {
    const T = this.T;
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.rotation.y = turn;
    this.scene.add(g);
    const wood = this.wood(0x6a4628);
    const straw = this.flat(0xe0bc62, 0.95);
    const rope = this.flat(0x8a6234, 0.9, {}, false);
    this.box([1.7, 0.2, 0.3], wood, [0, 0.1, 0], g, 2);
    this.box([0.3, 0.2, 1.7], wood, [0, 0.1, 0], g, 2);
    this.put(new T.CylinderGeometry(0.17, 0.2, 3.1, 10), wood, [0, 1.55, 0], g);
    // 身體：中間鼓一點的稻草捆
    const prof: [number, number][] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      prof.push([0.46 + Math.sin(t * Math.PI) * 0.16, t * 1.5]);
    }
    this.lathe(prof, straw, [0, 1.25, 0], g, 18);
    for (const y of [1.5, 2.0, 2.5]) {
      this.put(new T.TorusGeometry(0.58, 0.05, 6, 18), rope, [0, y, 0], g, {
        solid: false,
      }).rotation.x = Math.PI / 2;
    }
    // 手
    const arm = this.put(new T.CylinderGeometry(0.09, 0.09, 2.5, 8), wood, [0, 2.35, 0], g);
    arm.rotation.z = Math.PI / 2;
    for (const sx of [-1, 1]) {
      this.put(new T.SphereGeometry(0.2, 10, 8), straw, [sx * 1.25, 2.35, 0], g);
    }
    // 頭與紅頭巾
    this.put(new T.SphereGeometry(0.5, 16, 12), straw, [0, 3.3, 0], g);
    const band = this.flat(0xc8402e, 0.85, {}, false);
    this.put(new T.TorusGeometry(0.49, 0.08, 8, 20), band, [0, 3.42, 0], g, {
      solid: false,
    }).rotation.x = Math.PI / 2;
    const tail = this.box([0.14, 0.5, 0.05], band, [0.42, 3.2, -0.3], g, 2);
    tail.rotation.z = -0.5;
  }

  /** 箭靶：三腳架上一面圓靶，畫一圈一圈的顏色，上面插著兩支箭 */
  private target(x: number, z: number, turn: number): void {
    const T = this.T;
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.rotation.y = turn;
    this.scene.add(g);
    const wood = this.wood(0x6a4628);
    for (const [lx, lz, rx, rz] of [
      [-0.75, 0.25, -0.1, 0.24],
      [0.75, 0.25, -0.1, -0.24],
      [0, -1.0, 0.36, 0],
    ] as const) {
      const leg = this.put(new T.CylinderGeometry(0.08, 0.1, 3.1, 8), wood, [lx, 1.45, lz], g);
      leg.rotation.set(rx, 0, rz);
    }
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 256;
    const c = cv.getContext('2d')!;
    const rings: [number, string][] = [
      [126, '#f6efe0'],
      [100, '#2f6fb5'],
      [72, '#f6efe0'],
      [46, '#d2452f'],
      [18, '#f2c84a'],
    ];
    for (const [r, color] of rings) {
      c.fillStyle = color;
      c.beginPath();
      c.arc(128, 128, r, 0, Math.PI * 2);
      c.fill();
    }
    const tex = new T.CanvasTexture(cv);
    tex.colorSpace = T.SRGBColorSpace;
    const face = new T.Group();
    face.position.set(0, 2.25, 0.12);
    face.rotation.x = -0.2;
    g.add(face);
    // 稻草編的厚圓盤，正面貼靶紙
    const disc = this.put(
      new T.CylinderGeometry(1.25, 1.25, 0.26, 28),
      this.flat(0xd9b660, 0.95),
      [0, 0, 0],
      face,
    );
    disc.rotation.x = Math.PI / 2;
    const paper = new T.Mesh(
      new T.CircleGeometry(1.17, 28),
      new T.MeshStandardMaterial({ map: tex, roughness: 0.85 }),
    );
    paper.position.z = 0.135;
    paper.receiveShadow = true;
    face.add(paper);
    // 兩支箭
    const shaft = this.wood(0x8a6a3e, false);
    const feather = this.flat(0xf4f1ea, 0.9, {}, false);
    for (const [ax, ay, tilt] of [
      [0.16, 0.1, 0.12],
      [-0.42, -0.3, -0.16],
    ] as const) {
      const a = new T.Group();
      a.position.set(ax, ay, 0.14);
      a.rotation.set(0.1, tilt, 0);
      face.add(a);
      const s = this.put(new T.CylinderGeometry(0.03, 0.03, 1.3, 6), shaft, [0, 0, 0.65], a, {
        solid: false,
      });
      s.rotation.x = Math.PI / 2;
      this.box([0.02, 0.2, 0.3], feather, [0, 0, 1.2], a, 2);
      this.box([0.2, 0.02, 0.3], feather, [0, 0, 1.2], a, 2);
    }
  }

  /** 跳欄：兩根柱子架兩根紅白相間的橫桿 */
  private hurdle(x: number, z: number, turn: number): void {
    const T = this.T;
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.rotation.y = turn;
    this.scene.add(g);
    const wood = this.wood(0x6a4628);
    const white = this.flat(0xf6f1e6, 0.8);
    const red = this.flat(0xd2452f, 0.8, {}, false);
    for (const sx of [-1, 1]) {
      this.box([0.22, 2.1, 0.22], wood, [sx * 2.1, 1.05, 0], g, 2);
      this.box([0.22, 0.16, 1.3], wood, [sx * 2.1, 0.08, 0], g, 2);
      this.put(new T.SphereGeometry(0.2, 10, 8), red, [sx * 2.1, 2.22, 0], g, { solid: false });
    }
    for (const y of [0.85, 1.55]) {
      const bar = this.put(new T.CylinderGeometry(0.1, 0.1, 4.1, 10), white, [0, y, 0], g);
      bar.rotation.z = Math.PI / 2;
      for (let i = -2; i <= 2; i++) {
        const band = this.put(
          new T.CylinderGeometry(0.115, 0.115, 0.42, 10),
          red,
          [i * 0.8, y, 0],
          g,
          {
            solid: false,
          },
        );
        band.rotation.z = Math.PI / 2;
      }
    }
  }

  /** 梅花樁：高高低低的一叢木樁，頂上是比較淺的切面 */
  private posts(x: number, z: number): void {
    const T = this.T;
    const look = this.look;
    const wood = this.wood(mixHex(look.trim, 0x6a4a2e, 0.6), false);
    const cut = this.flat(look.snowy ? 0xf4f8fc : 0xe2c48e, 0.9, {}, false);
    const spots: [number, number, number][] = [
      [0, 0, 1.5],
      [1.5, 0.3, 1.0],
      [-1.4, 0.5, 1.9],
      [0.6, 1.5, 2.3],
      [-0.8, -1.4, 0.8],
      [1.0, -1.3, 1.6],
      [-2.4, -0.8, 1.2],
      [2.6, 1.4, 0.7],
    ];
    const body: { p: V3; s: V3 }[] = [];
    const tops: { p: V3; s: V3 }[] = [];
    for (const [dx, dz, hgt] of spots) {
      body.push({ p: [x + dx, hgt / 2, z + dz], s: [0.42, hgt, 0.42] });
      tops.push({ p: [x + dx, hgt + 0.02, z + dz], s: [0.4, 0.04, 0.4] });
    }
    this.many(new T.CylinderGeometry(1, 1.06, 1, 12), wood, body, this.scene);
    this.many(new T.CylinderGeometry(1, 1, 1, 12), cut, tops, this.scene, false);
  }
}

/** 從高處往下看的那個鏡頭（聞聞挖寶、翻牌找夥伴） */
class DrillPit3D extends Drill3D {
  protected override readonly cam: Stage3DCamera = cameraOf('pit');
}
