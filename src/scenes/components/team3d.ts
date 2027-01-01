import type * as THREE_NS from 'three';
import { DRILL_FENCE_Z } from '../../logic/drillLook';
import { mixHex, type LobbyLook } from '../../logic/lobbyLook';
import {
  TEAM_CAMERA,
  TEAM_PROPS,
  TEAM_STAGE,
  teamMatPatch,
  type TeamMat,
  type TeamProp,
} from '../../logic/teamLook';
import { woodMaps } from './plaza3dKit';
import type { Stage3DCamera, Stage3DOptions, V3 } from './stage3d';
import { Stage3D } from './stage3d';
import { Drill3D } from './drill3d';

/**
 * 選隊伍畫面的 3D 背景（T085）：營地裡的點兵場，從高處往下看。
 * 左邊沙地上排著九張草蓆（陣型九宮格每一格後面一張），右邊一座點將台（木台、階梯、欄杆、令旗、
 * 放令箭的桌子），兩旁戰鼓、火盆、兵器架，後面一排旗子與木柵營門。
 * 沙地、木柵、戰鼓這些零件和練武場（T083）、戰場（T080）是同一套；草蓆與點將台是這裡新做的。
 * 擺什麼、擺哪裡在 src/logic/teamLook.ts。背景不會動，蓋好只畫一張圖（見 teamBackdrop.ts）。
 */
export class Team3D extends Drill3D {
  protected override readonly cam: Stage3DCamera = {
    radius: TEAM_CAMERA.radius,
    target: [...TEAM_CAMERA.target],
    fov: TEAM_CAMERA.fov,
    maxYaw: 0,
    pitch: { min: TEAM_CAMERA.pitch, base: TEAM_CAMERA.pitch, max: TEAM_CAMERA.pitch },
  };
  private seats: readonly TeamMat[] = [];

  static async raise(
    w: number,
    h: number,
    look: LobbyLook,
    o: Stage3DOptions,
    mats: readonly TeamMat[],
  ): Promise<Team3D> {
    const T = await import('three');
    const stage = new Team3D(T, w, h, o.pixelRatio);
    stage.seats = mats;
    stage.seed = 7561;
    // 草蓆不算角落的陰影，所以兩種九宮格共用同一份
    stage.adopt(look, 'team');
    return Stage3D.boot(stage, o);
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
    for (const p of TEAM_PROPS) this.teamProp(p);
    this.matPatch();
    this.strawMats();
    // 樹都種在沙地外面。樹離鏡頭遠，枝幹角落的陰影看不出來，不算進去，蓋起來快很多
    const solid = this.solid.length;
    this.tree(-47, -22, 2.1, 2, look.crown);
    this.tree(48, -23, 2.2, 5, look.crown);
    this.tree(-52, -44, 2.4, 3, look.crown);
    this.tree(53, -45, 2.3, 7, look.crown);
    this.tree(-8, -62, 2.0, 11, look.crown);
    this.tree(8, -66, 2.1, 12, look.crown);
    this.solid.length = solid;
    this.shrubClumps([
      [-45, -12, 8, 7, 0.9],
      [45, -12, 8, 7, 0.9],
      [-17, DRILL_FENCE_Z + 1.2, 9, 7, 0.7],
      [18, DRILL_FENCE_Z + 1.2, 9, 7, 0.7],
      [-40, DRILL_FENCE_Z + 1.5, 8, 6, 0.8],
      [40, DRILL_FENCE_Z + 1.5, 8, 6, 0.8],
    ]);
    this.pebbles();
  }

  /** 從高處看的範圍比較大，影子要罩住整座點兵場 */
  protected override shadowOf(light: THREE_NS.DirectionalLight): void {
    super.shadowOf(light);
    light.shadow.mapSize.set(4096, 4096);
  }

  private teamProp(p: TeamProp): void {
    switch (p.kind) {
      case 'stage':
        this.commandStage(p.x, p.z);
        break;
      case 'drum':
        this.drum(p.x, p.z);
        break;
      case 'rack':
        this.turned(p.turn, () => this.rack(p.x, p.z));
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

  // ---- 草蓆 ----

  /** 草蓆底下一塊踩平的泥地（圓角），邊上再鋪一圈半透明的；寬螢幕的草蓆會排到沙地外面，有這塊才不會直接放在草上 */
  private matPatch(): void {
    const T = this.T;
    if (this.seats.length === 0) return;
    const b = teamMatPatch(this.seats);
    const dirt = mixHex(this.dirt(), 0x000000, 0.06);
    const layer = (grow: number, y: number, opacity: number): void => {
      const x0 = b.x0 - grow;
      const x1 = b.x1 + grow;
      // 形狀畫在 x、-z 平面上，再躺平
      const y0 = -(b.z1 + grow);
      const y1 = -(b.z0 - grow);
      const r = 2.4;
      const s = new T.Shape();
      s.moveTo(x0 + r, y0);
      s.lineTo(x1 - r, y0);
      s.quadraticCurveTo(x1, y0, x1, y0 + r);
      s.lineTo(x1, y1 - r);
      s.quadraticCurveTo(x1, y1, x1 - r, y1);
      s.lineTo(x0 + r, y1);
      s.quadraticCurveTo(x0, y1, x0, y1 - r);
      s.lineTo(x0, y0 + r);
      s.quadraticCurveTo(x0, y0, x0 + r, y0);
      const geo = new T.ShapeGeometry(s, 8);
      geo.rotateX(-Math.PI / 2);
      const m = new T.Mesh(
        geo,
        new T.MeshStandardMaterial({ color: dirt, roughness: 1, transparent: true, opacity }),
      );
      m.position.y = y;
      m.receiveShadow = true;
      this.scene.add(m);
    };
    layer(1.2, 0.034, 0.3);
    layer(0, 0.04, 0.55);
  }

  /** 九張圓草蓆：編成一圈一圈的，邊上一道深色的滾邊；下雪的背景上面積一點雪 */
  private strawMats(): void {
    const T = this.T;
    const look = this.look;
    if (this.seats.length === 0) return;
    const straw = mixHex(0xcf9f4c, look.ground[1], 0.1);
    const disc: { p: V3; s: V3; ry: number; color: number }[] = [];
    const rings: { p: V3; s: V3 }[] = [];
    const rims: { p: V3; s: V3 }[] = [];
    this.seats.forEach((m, i) => {
      disc.push({
        p: [m.x, 0.09, m.z],
        s: [m.r, 0.1, m.r],
        ry: this.rnd() * 3,
        // 每一張深淺差一點，才不會像印出來的
        color: mixHex(straw, i % 2 === 0 ? 0xffffff : 0x8a6a30, 0.08 + this.rnd() * 0.06),
      });
      for (const k of [0.28, 0.5, 0.72]) {
        rings.push({ p: [m.x, 0.15, m.z], s: [m.r * k, m.r * k, 1] });
      }
      rims.push({ p: [m.x, 0.13, m.z], s: [m.r * 0.96, m.r * 0.96, 1.2] });
    });
    this.many(
      new T.CylinderGeometry(1, 1, 1, 36),
      new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }),
      disc,
      this.scene,
    ).receiveShadow = true;
    // 躺平的圓圈
    const ring = (tube: number): THREE_NS.TorusGeometry => {
      const g = new T.TorusGeometry(1, tube, 6, 40);
      g.rotateX(Math.PI / 2);
      return g;
    };
    const flatten = (list: { p: V3; s: V3 }[]): { p: V3; s: V3 }[] =>
      list.map((r) => ({ p: r.p, s: [r.s[0], r.s[2], r.s[1]] }));
    this.many(
      ring(0.045),
      this.flat(mixHex(straw, 0x7a5a28, 0.45), 1, {}, false),
      flatten(rings),
      this.scene,
      false,
    );
    this.many(
      ring(0.1),
      this.flat(mixHex(look.trim, 0x8a3a2a, 0.6), 0.95, {}, false),
      flatten(rims),
      this.scene,
      false,
    );
  }

  // ---- 點將台 ----

  /** 點將台：木台、朝左邊（草蓆那邊）的階梯、三面欄杆、令旗、放令箭筒的桌子 */
  private commandStage(x: number, z: number): void {
    const T = this.T;
    const look = this.look;
    const S = TEAM_STAGE;
    const g = new T.Group();
    g.position.set(x, 0, z);
    this.scene.add(g);
    const plank = this.wood(0xa07a4c);
    const dark = this.wood(mixHex(look.trim, 0x5a3a22, 0.7));
    const red = this.flat(0xb8332a, 0.8);
    const gold = this.flat(0xe3b24a, 0.5, { metalness: 0.4 }, false);
    const hw = S.width / 2;
    const hd = S.depth / 2;
    const top = S.height;
    // 台面與底下的柱子、橫木
    this.box([S.width, 0.3, S.depth], plank, [0, top - 0.15, 0], g, 3);
    for (const sx of [-1, 0, 1]) {
      for (const sz of [-1, 1]) {
        this.box(
          [0.5, top - 0.3, 0.5],
          dark,
          [sx * (hw - 0.4), (top - 0.3) / 2, sz * (hd - 0.4)],
          g,
        );
      }
    }
    for (const sz of [-1, 1]) {
      this.box([S.width - 0.2, 0.36, 0.2], dark, [0, top - 0.5, sz * (hd - 0.1)], g, 3);
    }
    this.box([0.2, 0.36, S.depth - 0.2], dark, [hw - 0.1, top - 0.5, 0], g, 3);
    // 台子正面（朝鏡頭那一面）掛一塊紅布
    this.box([S.width - 1.4, top - 0.55, 0.08], red, [0, (top - 0.55) / 2 + 0.05, hd - 0.02], g);
    this.box([S.width - 1.4, 0.12, 0.1], gold, [0, top - 0.6, hd], g);
    // 階梯：朝左邊
    const steps = 3;
    for (let i = 0; i < steps; i++) {
      const hgt = (top / (steps + 1)) * (steps - i);
      this.box([0.9, hgt, 3.4], plank, [-hw - 0.45 - i * 0.9, hgt / 2, 0], g, 2);
    }
    // 欄杆：後面、右邊、前面（左邊留給階梯）
    const rail = (ax: number, az: number, bx: number, bz: number): void => {
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(2, Math.round(len / 1.8));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        this.box([0.22, 1.1, 0.22], dark, [ax + (bx - ax) * t, top + 0.55, az + (bz - az) * t], g);
      }
      const along = Math.abs(bx - ax) > Math.abs(bz - az);
      for (const y of [top + 1.05, top + 0.55]) {
        this.box(
          along ? [len, 0.14, 0.14] : [0.14, 0.14, len],
          red,
          [(ax + bx) / 2, y, (az + bz) / 2],
          g,
          3,
        );
      }
    };
    rail(-hw + 0.2, -hd + 0.2, hw - 0.2, -hd + 0.2);
    rail(hw - 0.2, -hd + 0.2, hw - 0.2, hd - 0.2);
    rail(-hw + 0.2, hd - 0.2, hw - 0.2, hd - 0.2);
    // 桌子與令箭筒
    const table = new T.Group();
    table.position.set(1.2, top, -0.4);
    g.add(table);
    this.box([2.6, 0.16, 1.5], dark, [0, 1.0, 0], table, 2);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.box([0.16, 0.92, 0.16], dark, [sx * 1.1, 0.46, sz * 0.55], table);
      }
    }
    this.put(new T.CylinderGeometry(0.24, 0.2, 0.6, 12), red, [0.6, 1.38, 0], table);
    const arrows: { p: V3; s: V3 }[] = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      arrows.push({
        p: [0.6 + Math.cos(a) * 0.1, 1.85, Math.sin(a) * 0.1],
        s: [0.035, 0.7, 0.035],
      });
    }
    this.many(new T.CylinderGeometry(1, 1, 1, 6), gold, arrows, table, false);
    // 攤開的地圖
    this.put(
      new T.BoxGeometry(1.1, 0.03, 0.8),
      this.flat(0xf0e4c4, 0.9, {}, false),
      [-0.5, 1.1, 0.05],
      table,
      { solid: false },
    ).rotation.y = 0.2;
    // 令旗：台子右後角一根高桿子，三角旗朝左飄
    const pole = this.put(
      new T.CylinderGeometry(0.1, 0.13, 8.2, 10),
      dark,
      [hw - 1.1, top + 4.1, -hd + 1.1],
      g,
    );
    pole.castShadow = true;
    this.put(new T.SphereGeometry(0.2, 12, 10), gold, [hw - 1.1, top + 8.3, -hd + 1.1], g, {
      solid: false,
    });
    const shape = new T.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(-4.4, -0.5);
    shape.quadraticCurveTo(-2.6, -1.2, -3.6, -1.6);
    shape.lineTo(0, -2.6);
    shape.closePath();
    const flag = new T.Mesh(
      new T.ShapeGeometry(shape),
      new T.MeshStandardMaterial({ color: 0xc8392e, roughness: 0.9, side: T.DoubleSide }),
    );
    flag.position.set(hw - 1.2, top + 8, -hd + 1.1);
    // 往鏡頭這邊斜一點，從高處看才看得到旗面
    flag.rotation.set(-0.5, 0.25, 0);
    flag.castShadow = true;
    g.add(flag);
    const trim = new T.Mesh(
      new T.BoxGeometry(0.1, 2.6, 0.06),
      new T.MeshStandardMaterial({ color: 0xe3b24a, roughness: 0.6 }),
    );
    trim.position.set(hw - 1.24, top + 6.75, -hd + 1.75);
    trim.rotation.x = -0.5;
    g.add(trim);
  }
}
