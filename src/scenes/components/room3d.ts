import type * as THREE_NS from 'three';
import type { HomeStyle } from '../../logic/home';
import { stuccoMaps, woodMaps } from './plaza3dKit';
import { Stage3D, type Mat, type Stage3DCamera, type Stage3DOptions, type V3 } from './stage3d';

/**
 * 「我的家」屋內的 3D 場景（T077）：木地板、粉牆與木腰板、柱子與橫樑、兩扇看得到外面的格子窗、
 * 掛著布簾的門、紙燈籠與掛軸。氣氛照 Jimmy 的「山月酒館」：暖色木造、有燈光。
 * 只當背景：角色與家具還是畫在上面，位置和以前一樣。
 *
 * 十五種風格共用同一間屋子，照風格換：牆、木頭、地板的顏色，窗外的天空與遠景，白天或晚上。
 */

const mixHex = (a: number, b: number, t: number): number => {
  const ch = (s: number): number =>
    Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

/** 牆在多遠、可以看到多高（再上去被標題列蓋住） */
const WALL_Z = -7;
const WALL_H = 6.4;

export class Room3D extends Stage3D {
  // 和庭院同一個鏡頭：牆腳剛好在角色活動範圍的上緣
  protected readonly cam: Stage3DCamera = {
    radius: 24.2,
    target: [0, 0.2, -7],
    fov: 30,
    maxYaw: 0,
    pitch: { min: 6.7, base: 6.7, max: 6.7 },
  };
  protected readonly bakeKey = 'room';
  private style!: HomeStyle;
  private woodTex!: ReturnType<typeof woodMaps>;

  static async create(w: number, h: number, style: HomeStyle, o: Stage3DOptions): Promise<Room3D> {
    const T = await import('three');
    const stage = new Room3D(T, w, h, o.pixelRatio);
    stage.style = style;
    stage.vignette = 0.5;
    return Stage3D.boot(stage, o);
  }

  private wood(color: number, baked = true): Mat {
    return this.custom(`wood${color}`, this.woodTex, 0.6, 1.2, color, baked);
  }

  protected build(): void {
    this.woodTex = woodMaps(this.T);
    this.lights();
    this.shell();
    this.frame();
    this.window(-6.7);
    this.window(6.7);
    this.door();
    this.lantern(-2.9);
    this.lantern(2.9);
    this.lantern(-12.2);
    this.lantern(12.2);
    this.scroll(-11.4, 0);
    this.scroll(11.4, 1);
  }

  // ---- 光 ----

  private lights(): void {
    const T = this.T;
    const st = this.style;
    this.scene.background = new T.Color(mixHex(st.wall, 0x2a1a10, 0.75));
    // 屋裡的光偏暖；晚上的風格整體暗一點，靠燈籠
    this.scene.add(
      new T.HemisphereLight(0xfff0dc, mixHex(st.floor, 0x402a18, 0.4), st.night ? 0.85 : 1.35),
    );
    const key = new T.DirectionalLight(st.night ? 0xffd2a0 : 0xfff2dc, st.night ? 1.3 : 2.3);
    key.position.set(-12, 22, 20);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const cam = key.shadow.camera;
    cam.left = -26;
    cam.right = 26;
    cam.top = 22;
    cam.bottom = -22;
    cam.near = 1;
    cam.far = 90;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.05;
    key.shadow.radius = 5;
    this.scene.add(key);
  }

  // ---- 地板與牆 ----

  private shell(): void {
    const T = this.T;
    const st = this.style;
    // 木地板：一片一片的長木板
    const floor = new T.PlaneGeometry(64, 34, 64, 34);
    floor.rotateX(-Math.PI / 2);
    this.worldUV(floor, 2.3);
    this.put(floor, this.custom('floor', this.woodTex, 0.5, 1.4, st.floor), [0, 0, 6], this.scene, {
      cast: false,
    });
    const stucco = this.custom('wall', stuccoMaps(T), 0.95, 0.8, st.wall);
    const trim = this.wood(st.trim);
    const dark = this.wood(mixHex(st.trim, 0x000000, 0.3));
    const wallRun = (len: number, at: V3, ry: number): void => {
      const g = new T.Group();
      g.position.set(at[0], at[1], at[2]);
      g.rotation.y = ry;
      this.scene.add(g);
      this.box([len, WALL_H, 0.4], stucco, [0, WALL_H / 2, -0.2], g, 3);
      // 腰板：下面一段木板牆，上緣一條壓條，最下面是牆腳板
      this.box([len, 1.25, 0.1], trim, [0, 0.75, 0.05], g, 1.5);
      this.box([len, 0.14, 0.2], dark, [0, 1.42, 0.08], g, 1.5);
      this.box([len, 0.28, 0.16], dark, [0, 0.14, 0.1], g, 1.5);
      const stiles: { p: V3; s: V3 }[] = [];
      for (let x = -len / 2 + 0.75; x < len / 2; x += 1.5) {
        stiles.push({ p: [x, 0.8, 0.12], s: [0.12, 1.1, 0.06] });
      }
      this.many(
        new T.BoxGeometry(1, 1, 1),
        this.wood(mixHex(st.trim, 0x000000, 0.3), false),
        stiles,
        g,
      );
    };
    wallRun(64, [0, 0, WALL_Z], 0);
    wallRun(30, [-21.5, 0, WALL_Z + 15], Math.PI / 2);
    wallRun(30, [21.5, 0, WALL_Z + 15], -Math.PI / 2);
  }

  /** 柱子與橫樑：把牆面分成幾間 */
  private frame(): void {
    const T = this.T;
    const st = this.style;
    const dark = this.wood(mixHex(st.trim, 0x000000, 0.35));
    const marble = this.textured('marble', 0.75);
    const xs = [-14.6, -9.6, -3.8, 3.8, 9.6, 14.6];
    for (const x of xs) {
      this.put(
        this.worldUV(new T.CylinderGeometry(0.24, 0.26, WALL_H, 14, 6), 1.2),
        dark,
        [x, WALL_H / 2, WALL_Z + 0.3],
        this.scene,
      );
      this.lathe(
        [
          [0.3, 0.3],
          [0.4, 0.2],
          [0.42, 0],
        ],
        marble,
        [x, 0, WALL_Z + 0.3],
        this.scene,
        14,
      );
    }
    // 橫樑與柱頭的斗拱
    this.box([64, 0.4, 0.34], dark, [0, 4.75, WALL_Z + 0.3], this.scene, 1.5);
    this.box([64, 0.16, 0.24], dark, [0, 4.2, WALL_Z + 0.26], this.scene, 1.5);
    this.brackets(
      this.scene,
      xs.map((x) => [x, 4.95, WALL_Z + 0.5] as V3),
    );
  }

  // ---- 窗 ----

  /** 窗外的景色：這個風格的天空、遠山與地面 */
  private outside(): THREE_NS.CanvasTexture {
    const T = this.T;
    const st = this.style;
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 160;
    const c = cv.getContext('2d')!;
    const sky = c.createLinearGradient(0, 0, 0, 160);
    sky.addColorStop(0, css(st.sky[0]));
    sky.addColorStop(1, css(st.sky[1]));
    c.fillStyle = sky;
    c.fillRect(0, 0, 256, 160);
    if (st.night) {
      c.fillStyle = '#ffffff';
      for (const [x, y] of [
        [40, 30],
        [120, 52],
        [200, 24],
        [160, 78],
        [70, 70],
        [230, 60],
      ]) {
        c.fillRect(x, y, 3, 3);
      }
    }
    c.fillStyle = css(mixHex(st.far, st.sky[1], 0.35));
    c.beginPath();
    c.ellipse(190, 150, 130, 54, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = css(st.far);
    c.beginPath();
    c.ellipse(70, 156, 120, 50, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = css(st.ground[0]);
    c.fillRect(0, 136, 256, 24);
    const tex = new T.CanvasTexture(cv);
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  private outsideTex: THREE_NS.CanvasTexture | null = null;

  private window(x: number): void {
    const T = this.T;
    const st = this.style;
    const g = new T.Group();
    g.position.set(x, 2.95, WALL_Z);
    this.scene.add(g);
    const w = 4.4;
    const h = 2.6;
    const frame = this.wood(mixHex(st.trim, 0x000000, 0.2));
    this.outsideTex ??= this.outside();
    // 窗外：自己發亮的一張圖，不受屋裡的光影響
    const view = new T.Mesh(
      new T.PlaneGeometry(w, h),
      // 稍微壓暗一點，雪地這種很亮的窗外才不會糊成一片白
      new T.MeshBasicMaterial({ map: this.outsideTex, color: 0xd6d6d6, toneMapped: false }),
    );
    view.position.z = 0.03;
    g.add(view);
    // 窗框
    this.box([w + 0.5, 0.25, 0.3], frame, [0, h / 2 + 0.12, 0.12], g, 1.2);
    this.box([w + 0.7, 0.3, 0.4], frame, [0, -h / 2 - 0.15, 0.16], g, 1.2);
    for (const sx of [-1, 1]) {
      this.box([0.25, h + 0.2, 0.3], frame, [sx * (w / 2 + 0.12), 0, 0.12], g, 1.2);
    }
    // 格子：直三橫二的細木條
    const bars: { p: V3; s: V3 }[] = [];
    for (const fx of [-0.25, 0, 0.25]) bars.push({ p: [fx * w, 0, 0.1], s: [0.07, h, 0.06] });
    for (const fy of [-1 / 6, 1 / 6]) bars.push({ p: [0, fy * h, 0.1], s: [w, 0.07, 0.06] });
    this.many(
      new T.BoxGeometry(1, 1, 1),
      this.wood(mixHex(st.trim, 0x000000, 0.2), false),
      bars,
      g,
    );
    // 窗簾：兩邊各一束，中間綁起來
    const cloth = this.flat(mixHex(st.trim, 0xffffff, 0.45), 0.95);
    for (const sx of [-1, 1]) {
      this.lathe(
        [
          [0.3, h / 2 + 0.3],
          [0.36, 0.6],
          [0.16, -0.15],
          [0.34, -h / 2 - 0.1],
          [0.38, -h / 2 - 0.35],
        ],
        cloth,
        [sx * (w / 2 + 0.2), 0, 0.42],
        g,
        12,
      );
      this.put(
        new T.TorusGeometry(0.18, 0.05, 8, 14),
        this.flat(0xe3b24a, 0.5, { metalness: 0.3 }),
        [sx * (w / 2 + 0.2), -0.15, 0.42],
        g,
      ).rotation.x = Math.PI / 2;
    }
    // 窗簾桿
    this.put(
      new T.CylinderGeometry(0.06, 0.06, w + 1.5, 8),
      frame,
      [0, h / 2 + 0.42, 0.42],
      g,
    ).rotation.z = Math.PI / 2;
    // 窗台上一盆小植物
    this.lathe(
      [
        [0.2, 0.34],
        [0.24, 0.3],
        [0.17, 0],
      ],
      this.flat(0xc9703a, 0.8),
      [w * 0.3, -h / 2, 0.22],
      g,
      12,
    );
    const leaves: { p: V3; s: number; color: number }[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      leaves.push({
        p: [w * 0.3 + Math.cos(a) * 0.13, -h / 2 + 0.5 + (i % 2) * 0.12, 0.22 + Math.sin(a) * 0.1],
        s: 0.16,
        color: i % 2 ? 0x5fa85a : 0x74bb66,
      });
    }
    this.many(new T.IcosahedronGeometry(1, 1), this.flat(0xffffff, 0.95, {}, false), leaves, g);
  }

  // ---- 門：掛著肉球布簾 ----

  private door(): void {
    const T = this.T;
    const st = this.style;
    const g = new T.Group();
    g.position.set(0, 0, WALL_Z);
    this.scene.add(g);
    const frame = this.wood(mixHex(st.trim, 0x000000, 0.25));
    const w = 3.6;
    const h = 3.9;
    // 門洞裡面是暗的
    const hole = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ color: mixHex(st.wall, 0x1a0f08, 0.82) }),
    );
    hole.position.set(0, h / 2, 0.03);
    g.add(hole);
    for (const sx of [-1, 1])
      this.box([0.3, h + 0.2, 0.36], frame, [sx * (w / 2 + 0.15), h / 2, 0.14], g, 1.2);
    this.box([w + 1.1, 0.34, 0.44], frame, [0, h + 0.17, 0.16], g, 1.2);
    this.box([w + 0.4, 0.16, 0.5], frame, [0, 0.08, 0.2], g, 1.2);
    // 布簾：三片，上面印一個肉球
    const cv = document.createElement('canvas');
    cv.width = 384;
    cv.height = 256;
    const c = cv.getContext('2d')!;
    const base = mixHex(st.trim, 0x24406a, 0.55);
    c.fillStyle = css(base);
    c.fillRect(0, 0, 384, 256);
    c.fillStyle = css(mixHex(base, 0x000000, 0.25));
    c.fillRect(0, 0, 384, 18);
    c.fillStyle = '#f6ecd6';
    c.beginPath();
    c.ellipse(192, 158, 44, 36, 0, 0, Math.PI * 2);
    c.fill();
    for (const [dx, dy] of [
      [-52, -28],
      [-19, -60],
      [19, -60],
      [52, -28],
    ]) {
      c.beginPath();
      c.ellipse(192 + dx, 148 + dy, 15, 19, 0, 0, Math.PI * 2);
      c.fill();
    }
    const tex = new T.CanvasTexture(cv);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 8;
    const clothMat = new T.MeshStandardMaterial({ map: tex, roughness: 0.95, side: T.DoubleSide });
    const pw = w / 3;
    for (let i = 0; i < 3; i++) {
      const geo = new T.PlaneGeometry(pw - 0.05, 1.9, 6, 8);
      // 每一片只取布簾圖的三分之一
      const uv = geo.getAttribute('uv');
      for (let k = 0; k < uv.count; k++) uv.setX(k, (uv.getX(k) + i) / 3);
      const base0 = (geo.getAttribute('position') as THREE_NS.BufferAttribute).clone();
      const panel = new T.Mesh(geo, clothMat);
      panel.position.set((i - 1) * pw, h - 0.95, 0.3);
      panel.castShadow = true;
      g.add(panel);
      const wave = (t: number): void => {
        const pos = geo.getAttribute('position');
        for (let k = 0; k < pos.count; k++) {
          const loose = (0.95 - base0.getY(k)) / 1.9;
          pos.setZ(k, Math.sin(base0.getX(k) * 5 + t * 1.4 + i * 1.7) * 0.06 * loose);
        }
        pos.needsUpdate = true;
        geo.computeVertexNormals();
      };
      wave(0);
      this.moving.push((t) => {
        if (t > 0) wave(t);
      });
    }
    this.put(
      new T.CylinderGeometry(0.05, 0.05, w + 0.3, 8),
      frame,
      [0, h - 0.02, 0.3],
      g,
    ).rotation.z = Math.PI / 2;
  }

  // ---- 紙燈籠 ----

  private lantern(x: number): void {
    const T = this.T;
    const st = this.style;
    const g = new T.Group();
    g.position.set(x, 3.55, WALL_Z + 1.3);
    this.scene.add(g);
    const wood = this.flat(0x3a2418, 0.8);
    // 從橫樑伸出來的掛勾
    this.box([0.08, 0.08, 1.1], wood, [0, 1.15, -0.5], g);
    this.put(new T.CylinderGeometry(0.012, 0.012, 0.6, 5), wood, [0, 0.85, 0], g, { solid: false });
    const paper = new T.MeshStandardMaterial({
      color: 0xf7c46a,
      roughness: 0.75,
      emissive: 0xffa646,
      emissiveIntensity: st.night ? 1.5 : 0.8,
    });
    const body = new T.Mesh(
      new T.LatheGeometry(
        [
          [0.15, 0.6],
          [0.32, 0.48],
          [0.38, 0.3],
          [0.32, 0.12],
          [0.15, 0],
        ].map(([r, y]) => new T.Vector2(r, y)),
        18,
      ),
      paper,
    );
    body.castShadow = true;
    g.add(body);
    this.put(new T.CylinderGeometry(0.16, 0.16, 0.07, 12), wood, [0, 0.6, 0], g);
    this.put(new T.CylinderGeometry(0.16, 0.16, 0.07, 12), wood, [0, 0, 0], g);
    this.put(new T.ConeGeometry(0.05, 0.34, 6), this.flat(0xd43a2a, 0.9), [0, -0.22, 0], g, {
      solid: false,
    }).rotation.x = Math.PI;
    // 燈光：暖暖地照在牆和地板上
    const glow = new T.PointLight(0xffb060, st.night ? 26 : 12, 11, 2);
    glow.position.set(0, 0.2, 0.5);
    g.add(glow);
  }

  // ---- 掛軸 ----

  private scroll(x: number, kind: number): void {
    const T = this.T;
    const st = this.style;
    const cv = document.createElement('canvas');
    cv.width = 160;
    cv.height = 320;
    const c = cv.getContext('2d')!;
    c.fillStyle = css(mixHex(st.trim, 0x7a2a1c, 0.5));
    c.fillRect(0, 0, 160, 320);
    c.fillStyle = '#f6ecd6';
    c.fillRect(16, 30, 128, 260);
    c.fillStyle = css(mixHex(st.trim, 0x000000, 0.35));
    if (kind === 0) {
      // 骨頭
      c.fillRect(66, 110, 28, 100);
      for (const [dx, dy] of [
        [-12, 108],
        [12, 108],
        [-12, 212],
        [12, 212],
      ]) {
        c.beginPath();
        c.arc(80 + dx, dy, 17, 0, Math.PI * 2);
        c.fill();
      }
    } else {
      // 小魚
      c.beginPath();
      c.ellipse(80, 150, 30, 48, 0, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.moveTo(80, 190);
      c.lineTo(52, 236);
      c.lineTo(108, 236);
      c.closePath();
      c.fill();
      c.fillStyle = '#f6ecd6';
      c.beginPath();
      c.arc(90, 128, 6, 0, Math.PI * 2);
      c.fill();
    }
    const tex = new T.CanvasTexture(cv);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 8;
    const paper = new T.Mesh(
      new T.PlaneGeometry(1.15, 2.3),
      new T.MeshStandardMaterial({ map: tex, roughness: 0.9 }),
    );
    paper.position.set(x, 2.95, WALL_Z + 0.06);
    paper.receiveShadow = true;
    this.scene.add(paper);
    const rod = this.flat(0x3a2418, 0.7);
    for (const y of [4.12, 1.78]) {
      this.put(
        new T.CylinderGeometry(0.06, 0.06, 1.4, 8),
        rod,
        [x, y, WALL_Z + 0.1],
        this.scene,
      ).rotation.z = Math.PI / 2;
    }
  }
}
