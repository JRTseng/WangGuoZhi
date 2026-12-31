import { mixHex, type LobbyLook } from '../../logic/lobbyLook';
import {
  STORY_CAMERA,
  STORY_FENCE_Z,
  STORY_FIRE,
  STORY_PROPS,
  onStorySpot,
  type StoryProp,
} from '../../logic/storyLook';
import { woodMaps } from './plaza3dKit';
import type { Stage3DCamera, Stage3DOptions, V3 } from './stage3d';
import { Stage3D } from './stage3d';
import { Battle3D } from './battle3d';

/**
 * 劇情畫面的 3D 背景（T084）：營地裡的營火旁。傍晚，中間偏右一堆營火（石頭圍一圈、架著一只鍋子），
 * 旁邊幾段當椅子的圓木、放茶壺的樹樁、木箱木桶、兩盞燈，後面是營帳、旗子與木柵營門。
 * 說話的角色站在畫面左邊，那一塊地留空。
 * 木柵、營帳、旗子、兵器架和戰場（T080）是同一套；營火、圓木、樹樁、木箱、木桶是這裡新做的。
 * 擺什麼、擺哪裡在 src/logic/storyLook.ts。背景不會動，蓋好只畫一張圖（見 storyBackdrop.ts）。
 */
export class Story3D extends Battle3D {
  protected override readonly cam: Stage3DCamera = {
    radius: STORY_CAMERA.radius,
    target: [...STORY_CAMERA.target],
    fov: STORY_CAMERA.fov,
    maxYaw: 0,
    pitch: { min: STORY_CAMERA.pitch, base: STORY_CAMERA.pitch, max: STORY_CAMERA.pitch },
  };
  private seed = 8419;

  static async make(w: number, h: number, look: LobbyLook, o: Stage3DOptions): Promise<Story3D> {
    const T = await import('three');
    const stage = new Story3D(T, w, h, o.pixelRatio);
    stage.adopt(look, 'story');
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
    this.scene.fog = new T.Fog(look.sky[1], 70, 290);
    this.ground();
    this.backdrop();
    if (look.backdrop === 'city') this.cityWall();
    // 從營門彎進來、繞過營火的土路
    this.dirtRoad([
      [-4, 6, 6],
      [-6.5, -12, 5.6],
      [-4.5, -30, 5],
      [-0.6, -42, 4.4],
      [0, STORY_FENCE_Z, 4],
      [1.6, STORY_FENCE_Z - 26, 3.6],
    ]);
    this.firePatch();
    this.palisade();
    for (const p of STORY_PROPS) this.prop(p);
    // 樹離鏡頭遠，枝幹角落的陰影看不出來，不算進去，蓋起來快很多
    const solid = this.solid.length;
    this.tree(-33, -31, 2.2, 2, look.crown);
    this.tree(33, -30, 2.3, 5, look.crown);
    this.tree(-44, -45, 2.4, 3, look.crown);
    this.tree(43, -46, 2.3, 7, look.crown);
    this.tree(-9, -62, 2.0, 11, look.crown);
    this.tree(9, -66, 2.1, 12, look.crown);
    this.tree(-22, -76, 2.3, 4, look.crown);
    this.tree(46, -72, 2.5, 8, look.crown);
    this.tree(-52, -70, 2.5, 9, look.crown);
    this.solid.length = solid;
    this.shrubClumps([
      [-30, -24, 7, 6, 0.9],
      [30, -24, 7, 6, 0.9],
      [-15, STORY_FENCE_Z + 1.2, 9, 7, 0.7],
      [17, STORY_FENCE_Z + 1.2, 9, 7, 0.7],
      [-36, STORY_FENCE_Z + 1.5, 8, 6, 0.8],
      [36, STORY_FENCE_Z + 1.5, 8, 6, 0.8],
      [-6, -72, 14, 7, 1.3],
      [30, -70, 14, 7, 1.3],
    ]);
    this.pebbles();
  }

  // ---- 地面 ----

  /** 營火四周踩平的一圈泥地，邊上再鋪一圈半透明的 */
  private firePatch(): void {
    const T = this.T;
    const dirt = this.dirt();
    const ring = (r: number, y: number, opacity: number): void => {
      const geo = new T.CircleGeometry(r, 40);
      geo.rotateX(-Math.PI / 2);
      const m = new T.Mesh(
        geo,
        new T.MeshStandardMaterial({
          color: dirt,
          roughness: 1,
          transparent: opacity < 1,
          opacity,
        }),
      );
      m.position.set(STORY_FIRE.x, y, STORY_FIRE.z - 0.6);
      m.scale.set(1.25, 1, 1);
      m.receiveShadow = true;
      this.scene.add(m);
    };
    ring(8.4, 0.026, 0.4);
    ring(7.2, 0.03, 1);
  }

  /** 草地上零星的石頭（不放在角色站的地方與營火旁） */
  private pebbles(): void {
    const T = this.T;
    const spots: { p: V3; s: V3; ry: number }[] = [];
    for (let i = 0; i < 600 && spots.length < 30; i++) {
      const x = (this.rnd() - 0.5) * 90;
      const z = -14 - this.rnd() * 34;
      if (onStorySpot(x, z, 2)) continue;
      if (Math.hypot(x - STORY_FIRE.x, z - STORY_FIRE.z) < 11) continue;
      const s = 0.22 + this.rnd() * 0.42;
      spots.push({ p: [x, s * 0.35, z], s: [s * 1.3, s * 0.75, s], ry: this.rnd() * 3 });
    }
    this.many(
      new T.IcosahedronGeometry(1, 1),
      this.textured('marble', 0.9, 1, false),
      spots,
      this.scene,
    );
  }

  // ---- 營火旁的東西 ----

  private prop(p: StoryProp): void {
    switch (p.kind) {
      case 'campfire':
        this.campfire(p.x, p.z);
        break;
      case 'log':
        this.logSeat(p.x, p.z, p.turn ?? 0);
        break;
      case 'stump':
        this.stump(p.x, p.z);
        break;
      case 'crates':
        this.crates(p.x, p.z, p.turn ?? 0);
        break;
      case 'barrel':
        this.barrel(p.x, p.z);
        break;
      case 'lantern':
        this.lanternPost(p.x, p.z);
        break;
      case 'banner':
        this.banner(p.x, p.z);
        break;
      case 'rack':
        this.rack(p.x, p.z);
        break;
      case 'tent':
        this.tent(p.x, p.z, p.scale ?? 1.4, p.turn ?? 0);
        break;
      case 'watch':
        this.watchtower(p.x, p.z);
        break;
    }
  }

  /** 營火：石頭圍一圈，幾根木柴搭成尖堆，火燒著，三腳架吊一只鍋子 */
  private campfire(x: number, z: number): void {
    const T = this.T;
    const night = this.look.night;
    const g = new T.Group();
    g.position.set(x, 0, z);
    this.scene.add(g);
    // 燒黑的地
    const ash = new T.Mesh(
      new T.CircleGeometry(1.35, 24),
      new T.MeshStandardMaterial({ color: 0x2c2622, roughness: 1 }),
    );
    ash.rotation.x = -Math.PI / 2;
    ash.position.y = 0.04;
    g.add(ash);
    // 石頭
    const stones: { p: V3; s: V3; ry: number }[] = [];
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const s = 0.34 + this.rnd() * 0.16;
      stones.push({
        p: [Math.cos(a) * 1.55, s * 0.5, Math.sin(a) * 1.55],
        s: [s * 1.25, s * 0.85, s],
        ry: this.rnd() * 3,
      });
    }
    this.many(new T.IcosahedronGeometry(1, 1), this.textured('marble', 0.9), stones, g);
    // 木柴：往中間靠的尖堆
    const charred = this.wood(0x3a2a20, false);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const log = this.put(
        new T.CylinderGeometry(0.13, 0.17, 1.9, 8),
        charred,
        [Math.cos(a) * 0.5, 0.72, Math.sin(a) * 0.5],
        g,
        { solid: false },
      );
      log.rotation.set(Math.sin(a) * -0.62, 0, Math.cos(a) * 0.62);
    }
    // 火
    const fire = new T.MeshStandardMaterial({
      color: 0xffb040,
      roughness: 0.6,
      emissive: 0xff7a20,
      emissiveIntensity: night ? 1.2 : 0.9,
    });
    const core = new T.MeshStandardMaterial({
      color: 0xfff0a8,
      roughness: 0.6,
      emissive: 0xffd060,
      emissiveIntensity: night ? 1.5 : 1.1,
    });
    this.many(
      new T.SphereGeometry(1, 12, 10),
      fire,
      [
        { p: [0, 1.25, 0], s: [0.62, 1.25, 0.62] },
        { p: [0.36, 0.95, 0.16], s: [0.36, 0.75, 0.36] },
        { p: [-0.34, 0.9, -0.1], s: [0.34, 0.68, 0.34] },
        { p: [0.05, 0.85, -0.38], s: [0.3, 0.6, 0.3] },
      ],
      g,
      false,
    );
    this.many(
      new T.SphereGeometry(1, 10, 8),
      core,
      [
        { p: [0, 0.95, 0.12], s: [0.32, 0.7, 0.32] },
        // 飄起來的火星
        { p: [0.3, 2.9, 0.1], s: 0.06 },
        { p: [-0.25, 3.4, -0.1], s: 0.05 },
        { p: [0.1, 3.9, 0.2], s: 0.04 },
        { p: [-0.5, 2.5, 0.2], s: 0.05 },
      ],
      g,
      false,
    );
    // 三腳架與鍋子
    const iron = this.flat(0x3a3436, 0.6, { metalness: 0.5 });
    const pole = this.wood(0x4a3220, false);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.9;
      const leg = this.put(
        new T.CylinderGeometry(0.07, 0.09, 4.6, 8),
        pole,
        [Math.cos(a) * 1.05, 2.05, Math.sin(a) * 1.05],
        g,
      );
      leg.rotation.set(Math.sin(a) * -0.47, 0, Math.cos(a) * 0.47);
    }
    this.put(new T.CylinderGeometry(0.02, 0.02, 1.3, 6), iron, [0, 3.4, 0], g, { solid: false });
    const pot: [number, number][] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      pot.push([0.2 + Math.sin(t * Math.PI * 0.62) * 0.48, t * 0.66]);
    }
    this.lathe(pot, iron, [0, 2.2, 0], g, 18);
    this.put(new T.TorusGeometry(0.56, 0.05, 6, 18), iron, [0, 2.86, 0], g, {
      solid: false,
    }).rotation.x = Math.PI / 2;
    // 火光：傍晚也照得到旁邊的圓木與地面，晚上更亮
    const glow = new T.PointLight(0xff9a40, night ? 60 : 34, 34, 2);
    glow.position.set(x, 2.1, z + 0.6);
    this.scene.add(glow);
  }

  /** 當椅子的圓木：橫躺的一段樹幹，兩頭是比較淺的切面，上面留一小截樹枝 */
  private logSeat(x: number, z: number, turn: number): void {
    const T = this.T;
    const look = this.look;
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.rotation.y = turn;
    this.scene.add(g);
    const bark = this.wood(mixHex(look.trim, 0x6a4a2e, 0.7));
    const cut = this.flat(0xe2c48e, 0.9, {}, false);
    const body = this.put(new T.CylinderGeometry(0.62, 0.68, 4.2, 14), bark, [0, 0.62, 0], g);
    body.rotation.z = Math.PI / 2;
    for (const sx of [-1, 1]) {
      const end = this.put(
        new T.CylinderGeometry(0.56, 0.56, 0.04, 14),
        cut,
        [sx * 2.11, 0.62, 0],
        g,
        { solid: false },
      );
      end.rotation.z = Math.PI / 2;
    }
    const twig = this.put(new T.CylinderGeometry(0.1, 0.14, 0.7, 8), bark, [1.1, 1.2, -0.25], g);
    twig.rotation.x = -0.5;
    if (look.snowy) {
      const snow = this.put(
        new T.SphereGeometry(1, 12, 8),
        this.flat(0xf4f8fc, 0.9, {}, false),
        [0, 1.16, 0],
        g,
        { solid: false },
      );
      snow.scale.set(1.9, 0.12, 0.45);
    }
  }

  /** 樹樁當桌子：上面一只茶壺、兩個杯子 */
  private stump(x: number, z: number): void {
    const T = this.T;
    const look = this.look;
    const g = new T.Group();
    g.position.set(x, 0, z);
    this.scene.add(g);
    const bark = this.wood(mixHex(look.trim, 0x6a4a2e, 0.7));
    this.put(new T.CylinderGeometry(0.95, 1.15, 1.0, 16), bark, [0, 0.5, 0], g);
    this.put(
      new T.CylinderGeometry(0.9, 0.9, 0.04, 16),
      this.flat(0xe2c48e, 0.9, {}, false),
      [0, 1.02, 0],
      g,
      { solid: false },
    );
    // 茶壺
    const clay = this.flat(0x9a5a3c, 0.6);
    const body = this.put(new T.SphereGeometry(0.34, 16, 12), clay, [-0.15, 1.3, 0.05], g);
    body.scale.y = 0.82;
    this.put(new T.CylinderGeometry(0.16, 0.2, 0.06, 12), clay, [-0.15, 1.58, 0.05], g);
    this.put(new T.SphereGeometry(0.06, 8, 6), clay, [-0.15, 1.65, 0.05], g, { solid: false });
    const spout = this.put(new T.CylinderGeometry(0.04, 0.07, 0.4, 8), clay, [0.2, 1.36, 0.05], g, {
      solid: false,
    });
    spout.rotation.z = -0.9;
    const handle = this.put(new T.TorusGeometry(0.2, 0.035, 6, 14), clay, [-0.48, 1.32, 0.05], g, {
      solid: false,
    });
    handle.scale.x = 0.8;
    // 杯子
    const cup = this.flat(0xf4efe2, 0.5, {}, false);
    this.many(
      new T.CylinderGeometry(1, 0.75, 1, 12),
      cup,
      [
        { p: [0.42, 1.12, 0.42], s: [0.13, 0.17, 0.13] },
        { p: [0.5, 1.12, -0.3], s: [0.13, 0.17, 0.13] },
      ],
      g,
    );
  }

  /** 木箱：兩個疊著、旁邊再一個，上面蓋一塊布 */
  private crates(x: number, z: number, turn: number): void {
    const T = this.T;
    const look = this.look;
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.rotation.y = turn;
    this.scene.add(g);
    const plank = this.wood(0x9a7448);
    const edge = this.wood(0x5a3a22, false);
    const crate = (cx: number, cy: number, cz: number, s: number, ry: number): void => {
      const c = new T.Group();
      c.position.set(cx, cy, cz);
      c.rotation.y = ry;
      g.add(c);
      this.box([s, s, s], plank, [0, s / 2, 0], c, 2);
      const h = s / 2;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          this.box([0.14, s + 0.04, 0.14], edge, [sx * h, h, sz * h], c, 2);
        }
        this.box([0.12, 0.12, s + 0.04], edge, [sx * h, s, 0], c, 2);
        this.box([s + 0.04, 0.12, 0.12], edge, [0, s, sx * h], c, 2);
      }
    };
    crate(0, 0, 0, 1.7, 0);
    crate(0.1, 1.7, 0.05, 1.3, 0.3);
    crate(2.0, 0, 0.5, 1.4, -0.25);
    // 蓋在上面的布
    const cloth = this.put(
      new T.BoxGeometry(1.5, 0.08, 0.9),
      this.flat(look.trim, 0.95, {}, false),
      [0.1, 3.05, 0.05],
      g,
      { solid: false },
    );
    cloth.rotation.y = 0.3;
  }

  /** 木桶：中間鼓起來，上下各一道鐵箍 */
  private barrel(x: number, z: number): void {
    const T = this.T;
    const g = new T.Group();
    g.position.set(x, 0, z);
    this.scene.add(g);
    const prof: [number, number][] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      prof.push([0.68 + Math.sin(t * Math.PI) * 0.2, t * 1.9]);
    }
    this.lathe(prof, this.wood(0x8a6238), [0, 0, 0], g, 18);
    this.put(
      new T.CylinderGeometry(0.66, 0.66, 0.04, 18),
      this.flat(0x6a4a2e, 0.9, {}, false),
      [0, 1.88, 0],
      g,
      { solid: false },
    );
    const iron = this.flat(0x3a3436, 0.6, { metalness: 0.5 }, false);
    for (const [y, r] of [
      [0.42, 0.81],
      [1.48, 0.81],
    ] as const) {
      this.put(new T.TorusGeometry(r, 0.045, 6, 22), iron, [0, y, 0], g, {
        solid: false,
      }).rotation.x = Math.PI / 2;
    }
  }
}
