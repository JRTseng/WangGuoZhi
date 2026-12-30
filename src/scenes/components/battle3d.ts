import type * as THREE_NS from 'three';
import { mixHex, type LobbyLook } from '../../logic/lobbyLook';
import { turfMaps, woodMaps } from './plaza3dKit';
import type { Stage3DCamera, Stage3DOptions, V3 } from './stage3d';
import { Stage3D } from './stage3d';
import { Lobby3D } from './lobby3d';

/**
 * 戰鬥畫面的 3D 背景（T080）：野外的戰場。前面一大片空地給雙方站，中間一條踩出來的土路通到
 * 後面的木柵營門；營門兩邊是旗子、火盆、戰鼓與兵器架，左邊幾頂營帳、右邊一座瞭望台，
 * 兩旁的樹把畫面框起來，再後面是每一章自己的遠景。
 * 手法和主頁、廣場一樣；配色與遠景直接用主頁那十二張的設定（src/logic/lobbyLook.ts）。
 * 戰鬥中背景不會動，所以蓋好只畫一張圖（見 battleBackdrop.ts）。
 */

/** 木柵那一排的位置 */
const FENCE_Z = -50;
/** 營門開口的半寬 */
const GAP = 5.2;

export class Battle3D extends Lobby3D {
  // 鏡頭比主頁高一點、微微往下看：地平線落在畫面往下四成五的地方，下面一大片地給雙方站
  protected override readonly cam: Stage3DCamera = {
    radius: 30,
    target: [0, 2.55, -20],
    fov: 30,
    maxYaw: 0,
    pitch: { min: 1.6, base: 1.6, max: 1.6 },
  };

  static override async create(
    w: number,
    h: number,
    look: LobbyLook,
    o: Stage3DOptions,
  ): Promise<Battle3D> {
    const T = await import('three');
    const stage = new Battle3D(T, w, h, o.pixelRatio);
    stage.adopt(look, 'battle');
    return Stage3D.boot(stage, o);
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
    this.road();
    this.palisade();
    this.banner(-GAP - 1.4, FENCE_Z + 1.5);
    this.banner(GAP + 0.2, FENCE_Z + 1.5);
    this.brazier(-GAP - 4.2, FENCE_Z + 4);
    this.brazier(GAP + 4.2, FENCE_Z + 4);
    this.drum(-12.5, FENCE_Z + 5);
    this.rack(12, FENCE_Z + 4.5);
    this.tent(-19, FENCE_Z - 9, 1.5, 0.3);
    this.tent(-30, FENCE_Z - 14, 1.8, -0.2);
    this.tent(-9.5, FENCE_Z - 15, 1.35, 0.1);
    this.watchtower(21, FENCE_Z - 9);
    this.tent(32, FENCE_Z - 15, 1.6, -0.35);
    // 樹：兩邊近的框住畫面，遠的接到遠景；中間留空，角色才清楚
    this.tree(-27, -30, 2.2, 2, look.crown);
    this.tree(28, -32, 2.3, 5, look.crown);
    this.tree(-40, -44, 2.4, 3, look.crown);
    this.tree(41, -46, 2.3, 7, look.crown);
    this.tree(-22, -72, 2.3, 4, look.crown);
    this.tree(8, -74, 2.2, 6, look.crown);
    this.tree(46, -70, 2.5, 8, look.crown);
    this.tree(-52, -68, 2.5, 9, look.crown);
    this.shrubClumps([
      [-31, -27, 8, 7, 0.9],
      [32, -29, 8, 7, 0.9],
      [-17, FENCE_Z + 1.5, 9, 7, 0.8],
      [18, FENCE_Z + 1.5, 9, 7, 0.8],
      [-44, -40, 10, 8, 1.2],
      [46, -42, 10, 8, 1.2],
      [-6, -70, 14, 7, 1.3],
      [30, -68, 14, 7, 1.3],
    ]);
    this.stones();
  }

  // ---- 地面 ----

  protected override ground(): void {
    const T = this.T;
    const look = this.look;
    const geo = new T.PlaneGeometry(190, 100, 190, 100);
    geo.rotateX(-Math.PI / 2);
    this.worldUV(geo, 6);
    this.put(
      geo,
      this.custom('turf', turfMaps(T), 0.95, 0.9, look.ground[0]),
      [0, 0, -38],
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
    // 地上深一點的斑塊；雙方站的地方淡一點、少一點，角色才不會花掉
    let k = 5179;
    const rnd = (): number => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    const spots: { p: V3; s: V3; ry: number }[] = [];
    for (let i = 0; i < 60; i++) {
      const s = 1.4 + rnd() * 2.8;
      spots.push({
        p: [(rnd() - 0.5) * 120, 0.012, 2 - rnd() * 66],
        s: [s * 1.9, 0.003, s * 0.8],
        ry: rnd() * 0.6 - 0.3,
      });
    }
    this.many(
      new T.SphereGeometry(1, 14, 6),
      new T.MeshStandardMaterial({
        color: look.ground[1],
        roughness: 1,
        transparent: true,
        opacity: 0.3,
      }),
      spots,
      this.scene,
      false,
    );
  }

  /** 泥土的顏色：照這一章的地面調，和地面要分得出來（亮的地面路深一點，暗的地面路亮一點） */
  protected dirt(): number {
    const look = this.look;
    if (look.snowy) return 0xc9d3de;
    const g = look.ground[0];
    const luma = ((g >> 16) & 255) * 0.3 + ((g >> 8) & 255) * 0.59 + (g & 255) * 0.11;
    if (luma > 185) return mixHex(g, 0xb08a5c, 0.5);
    return mixHex(g, look.night ? 0xa89274 : 0xdcc490, look.night ? 0.4 : 0.6);
  }

  /** 中間那條踩出來的土路：從鏡頭腳下彎到營門，越遠越窄一點 */
  private road(): void {
    this.dirtRoad([
      [2.6, 10, 5.6],
      [-0.8, -6, 5.2],
      [1.8, -22, 4.8],
      [-0.9, -37, 4.4],
      [0, FENCE_Z, 4],
      [1.6, FENCE_Z - 26, 3.6],
    ]);
  }

  /**
   * 沿著平滑的曲線鋪一條土路；pts 每一點是 [x, z, 路寬]。
   * 邊上再鋪一條寬一點、半透明的，邊緣才不會太硬。出征地圖（T082）也用這個。
   */
  protected dirtRoad(pts: readonly (readonly [number, number, number])[], steps = 48): void {
    const T = this.T;
    const mat = new T.MeshStandardMaterial({ color: this.dirt(), roughness: 1 });
    const edge = new T.MeshStandardMaterial({
      color: this.dirt(),
      roughness: 1,
      transparent: true,
      opacity: 0.45,
    });
    const curve = new T.CatmullRomCurve3(pts.map(([x, z]) => new T.Vector3(x, 0, z)));
    const N = steps;
    const ribbon = (extra: number, y: number, m: THREE_NS.Material): void => {
      const pos: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const c = curve.getPoint(t);
        const d = curve.getTangent(t);
        const f = t * (pts.length - 1);
        const k = Math.min(pts.length - 2, Math.floor(f));
        const half = (pts[k][2] + (pts[k + 1][2] - pts[k][2]) * (f - k) + extra) / 2;
        pos.push(c.x - d.z * half, y, c.z + d.x * half, c.x + d.z * half, y, c.z - d.x * half);
        if (i < N) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const mesh = new T.Mesh(geo, m);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    };
    ribbon(2, 0.014, edge);
    ribbon(0, 0.022, mat);
  }

  /** 地上零星的石頭（放在兩旁與遠處，不擋角色） */
  protected stones(): void {
    const T = this.T;
    let k = 3301;
    const rnd = (): number => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    const spots: { p: V3; s: V3; ry: number }[] = [];
    for (let i = 0; i < 26; i++) {
      const side = i % 2 ? 1 : -1;
      const s = 0.25 + rnd() * 0.45;
      spots.push({
        p: [side * (9 + rnd() * 36), s * 0.35, -14 - rnd() * 34],
        s: [s * 1.3, s * 0.75, s],
        ry: rnd() * 3,
      });
    }
    this.many(
      new T.IcosahedronGeometry(1, 1),
      this.textured('marble', 0.9, 1, false),
      spots,
      this.scene,
    );
  }

  // ---- 營地 ----

  /** 木柵：一根一根削尖的木樁，中間留營門，營門是兩根大柱加一根橫樑掛木牌 */
  protected palisade(): void {
    const T = this.T;
    const look = this.look;
    const wood = this.wood(mixHex(look.trim, 0x6a4a2e, 0.55), false);
    const dark = this.wood(mixHex(look.trim, 0x3a2416, 0.6));
    const stakes: { p: V3; s: V3; ry: number }[] = [];
    const tips: { p: V3; s: V3; ry: number }[] = [];
    let k = 77;
    const rnd = (): number => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    for (let x = -70; x <= 70; x += 0.62) {
      if (Math.abs(x) < GAP) continue;
      const h = 2.5 + rnd() * 0.5;
      const z = FENCE_Z + (rnd() - 0.5) * 0.12;
      stakes.push({ p: [x, h / 2, z], s: [0.27, h, 0.27], ry: rnd() * 3 });
      tips.push({ p: [x, h + 0.27, z], s: [0.27, 0.55, 0.27], ry: rnd() * 3 });
    }
    this.many(new T.CylinderGeometry(1, 1.05, 1, 8), wood, stakes, this.scene);
    this.many(new T.ConeGeometry(1, 1, 8), wood, tips, this.scene);
    // 兩道橫木把木樁綁在一起
    for (const sx of [-1, 1]) {
      for (const y of [0.9, 2.0]) {
        this.box(
          [70 - GAP, 0.16, 0.14],
          dark,
          [sx * (GAP + (70 - GAP) / 2), y, FENCE_Z + 0.3],
          this.scene,
          6,
        );
      }
    }
    // 營門
    const g = new T.Group();
    g.position.set(0, 0, FENCE_Z);
    this.scene.add(g);
    for (const sx of [-1, 1]) {
      this.put(new T.CylinderGeometry(0.42, 0.5, 6.4, 14), dark, [sx * GAP, 3.2, 0], g);
      this.put(
        new T.CylinderGeometry(0.6, 0.66, 0.5, 14),
        this.textured('marble', 0.8),
        [sx * GAP, 0.25, 0],
        g,
      );
    }
    this.box([GAP * 2 + 2.6, 0.5, 0.6], dark, [0, 5.7, 0], g, 3);
    this.box([GAP * 2 + 1.2, 0.3, 0.44], dark, [0, 4.8, 0], g, 3);
    this.box(
      [GAP * 2 + 3.4, 0.22, 0.9],
      this.wood(mixHex(look.trim, 0x000000, 0.2)),
      [0, 6.06, 0],
      g,
      3,
    );
    // 木牌：一個肉球
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 128;
    const c = cv.getContext('2d')!;
    c.fillStyle = '#f3e2b8';
    c.fillRect(0, 0, 256, 128);
    c.strokeStyle = '#8a5a2c';
    c.lineWidth = 10;
    c.strokeRect(5, 5, 246, 118);
    c.fillStyle = '#b5482e';
    c.beginPath();
    c.ellipse(128, 80, 30, 24, 0, 0, Math.PI * 2);
    c.fill();
    for (const dx of [-42, -15, 15, 42]) {
      c.beginPath();
      c.ellipse(128 + dx, 42 + Math.abs(dx) * 0.3, 10, 13, 0, 0, Math.PI * 2);
      c.fill();
    }
    const tex = new T.CanvasTexture(cv);
    tex.colorSpace = T.SRGBColorSpace;
    const sign = new T.Mesh(
      new T.BoxGeometry(2.6, 1.3, 0.14),
      new T.MeshStandardMaterial({ map: tex, roughness: 0.8 }),
    );
    sign.position.set(0, 5.25, 0.4);
    sign.castShadow = true;
    g.add(sign);
  }

  /** 火盆：三腳架上一個鐵盆，晚上會亮 */
  protected brazier(x: number, z: number): void {
    const T = this.T;
    const night = this.look.night;
    const g = new T.Group();
    g.position.set(x, 0, z);
    this.scene.add(g);
    const iron = this.flat(0x3a3436, 0.6, { metalness: 0.5 });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      const leg = this.put(
        new T.CylinderGeometry(0.07, 0.09, 2.5, 8),
        this.wood(0x4a3220, false),
        [Math.cos(a) * 0.42, 1.15, Math.sin(a) * 0.42],
        g,
      );
      leg.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3);
    }
    this.put(new T.CylinderGeometry(0.72, 0.42, 0.5, 16, 1, true), iron, [0, 2.4, 0], g);
    this.put(new T.TorusGeometry(0.72, 0.06, 8, 20), iron, [0, 2.65, 0], g).rotation.x =
      Math.PI / 2;
    const fire = new T.MeshStandardMaterial({
      color: 0xffb040,
      roughness: 0.6,
      emissive: 0xff7a20,
      emissiveIntensity: night ? 1.6 : 0.7,
    });
    const flames: { p: V3; s: V3 }[] = [
      { p: [0, 2.95, 0], s: [0.42, 0.75, 0.42] },
      { p: [0.2, 2.82, 0.1], s: [0.26, 0.5, 0.26] },
      { p: [-0.2, 2.8, -0.06], s: [0.24, 0.44, 0.24] },
    ];
    this.many(new T.SphereGeometry(1, 10, 8), fire, flames, g, false);
    if (night) {
      const glow = new T.PointLight(0xff9a40, 26, 26, 2);
      glow.position.set(x, 3.2, z + 1);
      this.scene.add(glow);
    }
  }

  /** 戰鼓：木架上橫放一面紅色的大鼓 */
  protected drum(x: number, z: number): void {
    const T = this.T;
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.rotation.y = 0.35;
    this.scene.add(g);
    const wood = this.wood(0x5a3a22);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.box([0.2, 2.2, 0.2], wood, [sx * 1.05, 1.1, sz * 0.7], g, 2).rotation.x = sz * 0.16;
      }
      this.box([0.16, 0.16, 1.7], wood, [sx * 1.05, 0.5, 0], g, 2);
    }
    this.box([2.3, 0.16, 0.16], wood, [0, 1.85, 0.56], g, 2);
    this.box([2.3, 0.16, 0.16], wood, [0, 1.85, -0.56], g, 2);
    // 鼓身中間鼓起來
    const prof: [number, number][] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      prof.push([1.02 + Math.sin(t * Math.PI) * 0.2, (t - 0.5) * 1.5]);
    }
    const body = this.lathe(prof, this.flat(0xb23a2c, 0.6), [0, 2.75, 0], g, 26);
    body.rotation.x = Math.PI / 2;
    const skin = this.flat(0xf2e3c2, 0.8);
    const stud = this.flat(0xe3b24a, 0.4, { metalness: 0.4 }, false);
    const studs: { p: V3; s: number }[] = [];
    for (const sz of [-1, 1]) {
      const face = this.put(
        new T.CylinderGeometry(1.0, 1.0, 0.06, 26),
        skin,
        [0, 2.75, sz * 0.76],
        g,
      );
      face.rotation.x = Math.PI / 2;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        studs.push({ p: [Math.cos(a) * 1.04, 2.75 + Math.sin(a) * 1.04, sz * 0.62], s: 0.06 });
      }
    }
    this.many(new T.SphereGeometry(1, 8, 6), stud, studs, g, false);
  }

  /** 兵器架：橫木上靠著幾支長槍與一面圓盾 */
  protected rack(x: number, z: number): void {
    const T = this.T;
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.rotation.y = -0.3;
    this.scene.add(g);
    const wood = this.wood(0x5a3a22);
    for (const sx of [-1, 1]) {
      this.box([0.18, 2.3, 0.18], wood, [sx * 1.7, 1.15, 0], g, 2);
      this.box([0.16, 0.16, 1.3], wood, [sx * 1.7, 0.1, 0], g, 2);
    }
    this.box([3.7, 0.16, 0.16], wood, [0, 2.1, 0], g, 2);
    this.box([3.7, 0.14, 0.14], wood, [0, 0.8, 0], g, 2);
    const shaft = this.wood(0x7a5632, false);
    const steel = this.flat(0xcfd6dc, 0.35, { metalness: 0.7 }, false);
    const tassel = this.flat(0xc8402e, 0.9, {}, false);
    for (let i = 0; i < 5; i++) {
      const sx = -1.3 + i * 0.65;
      const s = new T.Group();
      s.position.set(sx, 0, 0.3);
      s.rotation.x = -0.12;
      g.add(s);
      this.put(new T.CylinderGeometry(0.05, 0.05, 3.9, 8), shaft, [0, 1.95, 0], s);
      this.put(new T.ConeGeometry(0.11, 0.5, 8), steel, [0, 4.15, 0], s);
      this.put(new T.SphereGeometry(0.13, 8, 6), tassel, [0, 3.82, 0], s);
    }
    const shield = this.put(
      new T.CylinderGeometry(0.75, 0.75, 0.12, 24),
      this.flat(0x255fae, 0.7),
      [2.5, 0.78, 0.25],
      g,
    );
    shield.rotation.set(Math.PI / 2 - 0.25, 0, 0);
    const boss = this.put(
      new T.SphereGeometry(0.22, 12, 10),
      this.flat(0xe3b24a, 0.4, { metalness: 0.4 }),
      [2.5, 0.8, 0.36],
      g,
    );
    boss.scale.z = 0.6;
  }

  /** 營帳：圓錐頂的布帳，一圈布牆，門簾掀開，頂上一面小旗 */
  protected tent(x: number, z: number, scale: number, turn: number): void {
    const T = this.T;
    const look = this.look;
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(scale);
    g.rotation.y = turn;
    this.scene.add(g);
    const cloth = look.snowy ? 0xe6e2d8 : look.night ? 0xd8c8a8 : 0xf2e6c8;
    const canvas = this.flat(cloth, 0.95);
    const band = this.flat(look.trim, 0.9);
    this.put(new T.CylinderGeometry(3, 3.1, 2.1, 20, 1), canvas, [0, 1.05, 0], g);
    this.put(new T.CylinderGeometry(3.06, 3.06, 0.3, 20, 1), band, [0, 2.0, 0], g);
    this.put(new T.ConeGeometry(3.5, 2.6, 20, 3), canvas, [0, 3.4, 0], g);
    this.put(new T.CylinderGeometry(0.42, 0.5, 0.3, 12), band, [0, 4.7, 0], g);
    // 門：深色的開口，兩邊各一片掀開的門簾
    this.box([1.3, 1.7, 0.1], this.flat(0x2a1c18, 1), [0, 0.85, 3.02], g, 2);
    for (const sx of [-1, 1]) {
      const flap = this.box([0.5, 1.75, 0.08], band, [sx * 0.86, 0.9, 3.1], g, 2);
      flap.rotation.z = sx * -0.14;
    }
    this.put(
      new T.CylinderGeometry(0.04, 0.04, 1.6, 6),
      this.wood(0x5a3a22, false),
      [0, 5.5, 0],
      g,
    );
    const flag = new T.Mesh(
      new T.PlaneGeometry(0.9, 0.5),
      new T.MeshStandardMaterial({ color: 0xc8402e, side: T.DoubleSide, roughness: 0.9 }),
    );
    flag.position.set(0.47, 6, 0);
    g.add(flag);
    // 拉繩的木樁
    const pegs: { p: V3; s: V3 }[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      pegs.push({ p: [Math.cos(a) * 3.9, 0.15, Math.sin(a) * 3.9], s: [0.07, 0.3, 0.07] });
    }
    this.many(new T.CylinderGeometry(1, 1, 1, 6), this.wood(0x5a3a22, false), pegs, g);
  }

  /** 瞭望台：四根斜柱撐起一個有欄杆的平台，上面一個小屋頂，旁邊一把梯子 */
  protected watchtower(x: number, z: number): void {
    const T = this.T;
    const look = this.look;
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.rotation.y = -0.25;
    g.scale.setScalar(1.25);
    this.scene.add(g);
    const wood = this.wood(mixHex(look.trim, 0x6a4a2e, 0.6));
    const dark = this.wood(mixHex(look.trim, 0x3a2416, 0.6));
    const H = 6.2;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = this.box([0.3, H + 0.2, 0.3], dark, [sx * 1.75, H / 2, sz * 1.75], g, 4);
        leg.rotation.set(sz * -0.07, 0, sx * 0.07);
      }
    }
    // 交叉的斜撐
    for (const sz of [-1, 1]) {
      for (const d of [-1, 1]) {
        const brace = this.box([4.6, 0.14, 0.12], wood, [0, 2.8, sz * 1.82], g, 3);
        brace.rotation.z = d * 0.72;
      }
    }
    for (const y of [1.1, 4.4]) {
      this.box([3.9, 0.16, 0.16], wood, [0, y, 1.84], g, 3);
      this.box([3.9, 0.16, 0.16], wood, [0, y, -1.84], g, 3);
      this.box([0.16, 0.16, 3.9], wood, [1.84, y, 0], g, 3);
      this.box([0.16, 0.16, 3.9], wood, [-1.84, y, 0], g, 3);
    }
    this.box([4.5, 0.2, 4.5], wood, [0, H, 0], g, 4);
    // 欄杆
    const rails: { p: V3; s: V3 }[] = [];
    for (let i = -3; i <= 3; i++) {
      rails.push({ p: [i * 0.7, H + 0.6, 2.15], s: [0.1, 1, 0.1] });
      rails.push({ p: [i * 0.7, H + 0.6, -2.15], s: [0.1, 1, 0.1] });
      rails.push({ p: [2.15, H + 0.6, i * 0.7], s: [0.1, 1, 0.1] });
      rails.push({ p: [-2.15, H + 0.6, i * 0.7], s: [0.1, 1, 0.1] });
    }
    this.many(
      new T.BoxGeometry(1, 1, 1),
      this.wood(mixHex(look.trim, 0x6a4a2e, 0.6), false),
      rails,
      g,
    );
    for (const sz of [-1, 1]) this.box([4.5, 0.12, 0.14], dark, [0, H + 1.12, sz * 2.15], g, 3);
    for (const sx of [-1, 1]) this.box([0.14, 0.12, 4.5], dark, [sx * 2.15, H + 1.12, 0], g, 3);
    // 屋頂：四根細柱加一個四角錐
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.box([0.16, 2.5, 0.16], dark, [sx * 1.9, H + 1.3, sz * 1.9], g, 2);
      }
    }
    const top = this.put(
      new T.ConeGeometry(3.6, 1.7, 4, 2),
      this.flat(mixHex(look.trim, 0x4a3426, 0.5), 0.9),
      [0, H + 3.35, 0],
      g,
    );
    top.rotation.y = Math.PI / 4;
    // 梯子
    const ladder = new T.Group();
    ladder.position.set(-2.9, 0, 0.4);
    ladder.rotation.z = -0.16;
    g.add(ladder);
    for (const sz of [-1, 1]) this.box([0.1, H + 0.4, 0.1], wood, [0, H / 2, sz * 0.4], ladder, 3);
    const rungs: { p: V3; s: V3 }[] = [];
    for (let y = 0.5; y < H; y += 0.6) rungs.push({ p: [0, y, 0], s: [0.07, 0.07, 0.8] });
    this.many(new T.BoxGeometry(1, 1, 1), this.wood(0x7a5632, false), rungs, ladder);
  }
}
