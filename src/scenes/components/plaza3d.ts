import type * as THREE_NS from 'three';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import {
  bandGeometry,
  barkMaps,
  lacquerMaps,
  latticeMaps,
  marbleMaps,
  paintedBeamTexture,
  pavingMaps,
  plasterMaps,
  polyRoof,
  rectRoof,
  roofGeometry,
  roofPoint,
  roofTileMaps,
  type Maps,
  type RoofShape,
} from './plaza3dKit';

/**
 * 3D 版汪州城廣場的場景（T073 小樣 → T075 精緻版）。
 *
 * 做法照 Jimmy 的「山月酒館」那一套，全部用程式產生、沒有外部模型或圖檔：
 *   1. 細節：屋頂鋪瓦、屋角起翹、斗拱、彩繪橫樑、白石台基與欄杆、格子門窗，每樣分件做
 *   2. 材質貼圖用程式算（顏色＋凹凸）：琉璃瓦、石板、白石、粉牆、朱漆、樹皮
 *   3. 預先算好的光影：場景蓋好以後對每個頂點算一次「被周圍擋住多少」，角落自然變暗
 *   4. 後製：柔光、電影色調、暗角
 *
 * three.js 畫在一張看不見的畫布上，Phaser 每一格把它當成一張圖貼在最底層，
 * 所以按鈕、對話泡泡、狗、直拿轉橫、手指座標全部照舊。three.js 只有進 3D 廣場時才下載。
 * 影子只算一次（場景不動），反光都很柔，不會有閃爍的亮點。
 */

type Three = typeof THREE_NS;
type Mat = THREE_NS.MeshStandardMaterial;
type V3 = [number, number, number];
type MapKey = 'roof' | 'paving' | 'marble' | 'plaster' | 'lacquer' | 'bark' | 'door' | 'window';

/** 鏡頭左右最多轉幾度、上下最多幾度 */
export const PLAZA3D_MAX_YAW = 30;
export const PLAZA3D_PITCH = { min: 6, base: 12, max: 26 } as const;

export interface Plaza3DPoint {
  x: number;
  y: number;
  /** 這個位置 1 單位高在畫面上是幾點（越遠越小） */
  unit: number;
}

export interface Plaza3DOptions {
  /** 畫布的解析度倍數 */
  pixelRatio: number;
  /** 每個頂點射幾條線算角落的陰影；0 是不算（測試） */
  aoRays: number;
  /** 要不要開後製（柔光、色調、暗角） */
  post: boolean;
  onProgress?: (text: string) => void;
}

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** 算好的光影留著，同一次開遊戲再進廣場就不用重算 */
let bakedCache: { rays: number; values: Float32Array[] } | null = null;

export class Plaza3D {
  readonly canvas: HTMLCanvasElement;
  private readonly T: Three;
  private readonly renderer: THREE_NS.WebGLRenderer;
  private readonly scene: THREE_NS.Scene;
  private readonly camera: THREE_NS.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private readonly moving: ((t: number) => void)[] = [];
  private readonly mats = new Map<string, Mat>();
  /** 要算角落陰影的東西（不會動、不是大量複製的） */
  private readonly solid: THREE_NS.Mesh[] = [];
  private readonly tmp: THREE_NS.Vector3;
  private readonly tmp2: THREE_NS.Vector3;
  private maps!: Record<MapKey, Maps>;
  private yaw = 0;
  private pitch: number = PLAZA3D_PITCH.base;

  /** three.js 要先下載、場景要蓋、光影要算，所以用這個建立 */
  static async create(w: number, h: number, o: Plaza3DOptions): Promise<Plaza3D> {
    o.onProgress?.('3D 場景準備中…');
    const T = await import('three');
    const stage = new Plaza3D(T, w, h, o.pixelRatio);
    await tick();
    stage.build();
    stage.scene.updateMatrixWorld(true);
    if (o.aoRays > 0) {
      o.onProgress?.('正在算光影…');
      await tick();
      await stage.bake(o.aoRays);
    }
    if (o.post) await stage.setupPost();
    // 場景不動，影子只算一次
    stage.renderer.shadowMap.autoUpdate = false;
    stage.renderer.shadowMap.needsUpdate = true;
    stage.setView(0, PLAZA3D_PITCH.base);
    return stage;
  }

  private constructor(
    T: Three,
    private readonly w: number,
    private readonly h: number,
    private readonly pixelRatio: number,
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
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(30, w / h, 0.5, 400);
  }

  // ---- 給畫面用的 ----

  /** 鏡頭繞著廣場中心轉：yaw 左右（度），pitch 上下（度） */
  setView(yaw: number, pitch: number): void {
    const T = this.T;
    this.yaw = T.MathUtils.clamp(yaw, -PLAZA3D_MAX_YAW, PLAZA3D_MAX_YAW);
    this.pitch = T.MathUtils.clamp(pitch, PLAZA3D_PITCH.min, PLAZA3D_PITCH.max);
    const r = 37;
    const a = T.MathUtils.degToRad(this.yaw);
    const p = T.MathUtils.degToRad(this.pitch);
    const target = this.tmp.set(0, 5.0, 0);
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
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.scene.traverse((o) => {
      const mesh = o as THREE_NS.Mesh;
      mesh.geometry?.dispose?.();
      const mat = mesh.material as THREE_NS.Material | THREE_NS.Material[] | undefined;
      for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) {
        const sm = m as Mat;
        sm.map?.dispose();
        sm.normalMap?.dispose();
        m.dispose();
      }
    });
    this.composer?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  // ---- 後製 ----

  private async setupPost(): Promise<void> {
    const T = this.T;
    const [
      { EffectComposer: Composer },
      { RenderPass },
      { UnrealBloomPass },
      { ShaderPass },
      { OutputPass },
    ] = await Promise.all([
      import('three/examples/jsm/postprocessing/EffectComposer.js'),
      import('three/examples/jsm/postprocessing/RenderPass.js'),
      import('three/examples/jsm/postprocessing/UnrealBloomPass.js'),
      import('three/examples/jsm/postprocessing/ShaderPass.js'),
      import('three/examples/jsm/postprocessing/OutputPass.js'),
    ]);
    const target = new T.WebGLRenderTarget(this.w * this.pixelRatio, this.h * this.pixelRatio, {
      type: T.HalfFloatType,
      samples: 4,
    });
    const composer = new Composer(this.renderer, target);
    composer.addPass(new RenderPass(this.scene, this.camera));
    // 柔光：只有很亮的地方（燈籠、水面、受光的白石）會暈開一點
    composer.addPass(new UnrealBloomPass(new T.Vector2(this.w, this.h), 0.22, 0.7, 0.92));
    // 色調：暗角、暖一點、顏色飽一點
    composer.addPass(
      new ShaderPass({
        uniforms: { tDiffuse: { value: null }, aspect: { value: this.w / this.h } },
        vertexShader:
          'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `uniform sampler2D tDiffuse;uniform float aspect;varying vec2 vUv;
void main(){vec4 c=texture2D(tDiffuse,vUv);vec2 q=(vUv-.5)*vec2(min(aspect,1.6),1.);
c.rgb*=1.-.42*dot(q,q);c.rgb*=vec3(1.03,1.,.96);float l=dot(c.rgb,vec3(.3,.59,.11));c.rgb=mix(vec3(l),c.rgb,1.08);gl_FragColor=c;}`,
      }),
    );
    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  // ---- 預先算光影（角落變暗） ----

  /**
   * 對每個頂點往外射幾條線，看被周圍擋住多少，存成頂點的明暗。
   * 只在蓋好場景時算一次，之後畫面完全不用多花力氣。
   */
  private async bake(rays: number): Promise<void> {
    const T = this.T;
    if (bakedCache && bakedCache.rays === rays && bakedCache.values.length === this.solid.length) {
      this.solid.forEach((mesh, i) => {
        const col = mesh.geometry.getAttribute('color') as THREE_NS.BufferAttribute;
        (col.array as Float32Array).set(bakedCache!.values[i]);
        col.needsUpdate = true;
      });
      return;
    }
    const { MeshBVH, StaticGeometryGenerator } = await import('three-mesh-bvh');
    const gen = new StaticGeometryGenerator(this.solid);
    gen.attributes = ['position'];
    const merged = gen.generate();
    const bvh = new MeshBVH(merged);
    const ray = new T.Ray();
    const p = new T.Vector3();
    const n = new T.Vector3();
    const tx = new T.Vector3();
    const ty = new T.Vector3();
    const nm = new T.Matrix3();
    const FAR = 6;
    let done = 0;
    for (const mesh of this.solid) {
      const geo = mesh.geometry;
      const pos = geo.getAttribute('position');
      const nor = geo.getAttribute('normal');
      const col = geo.getAttribute('color') as THREE_NS.BufferAttribute;
      nm.getNormalMatrix(mesh.matrixWorld);
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
        // 以法線為軸的兩個垂直方向
        if (Math.abs(n.y) < 0.9) tx.set(0, 1, 0);
        else tx.set(1, 0, 0);
        tx.cross(n).normalize();
        ty.crossVectors(n, tx);
        let blocked = 0;
        for (let k = 0; k < rays; k++) {
          // 半球上平均分布（越接近法線方向越多）
          const u = (k + 0.5) / rays;
          const phi = k * 2.399963 + i * 0.618;
          const r = Math.sqrt(u);
          const up = Math.sqrt(1 - u);
          ray.direction
            .copy(n)
            .multiplyScalar(up)
            .addScaledVector(tx, Math.cos(phi) * r)
            .addScaledVector(ty, Math.sin(phi) * r);
          ray.origin.copy(p).addScaledVector(n, 0.04);
          const hit = bvh.raycastFirst(ray, T.DoubleSide, 0, FAR);
          if (hit) blocked += 1 - hit.distance / FAR;
        }
        const open = 1 - blocked / rays;
        const v = 0.3 + 0.7 * Math.pow(open, 1.3);
        col.setXYZ(i, v, v, v);
        if (++done % 6000 === 0) await tick();
      }
      col.needsUpdate = true;
    }
    bakedCache = {
      rays,
      values: this.solid.map((m) =>
        (m.geometry.getAttribute('color').array as Float32Array).slice(),
      ),
    };
  }

  // ---- 材質與零件 ----

  private mat(
    key: string,
    make: () => THREE_NS.MeshStandardMaterialParameters,
    vertexColors = true,
  ): Mat {
    const k = `${key}|${vertexColors}`;
    let m = this.mats.get(k);
    if (!m) {
      m = new this.T.MeshStandardMaterial({
        roughness: 0.85,
        metalness: 0,
        ...make(),
        vertexColors,
      });
      this.mats.set(k, m);
    }
    return m;
  }

  private textured(key: MapKey, rough: number, bump = 1, baked = true): Mat {
    const T = this.T;
    return this.mat(
      key,
      () => ({
        map: this.maps[key].map,
        normalMap: this.maps[key].normalMap,
        normalScale: new T.Vector2(bump, bump),
        roughness: rough,
      }),
      baked,
    );
  }

  private flat(
    color: number,
    rough = 0.85,
    extra: THREE_NS.MeshStandardMaterialParameters = {},
    baked = true,
  ): Mat {
    return this.mat(
      `c${color}|${rough}|${JSON.stringify(extra)}`,
      () => ({ color, roughness: rough, ...extra }),
      baked,
    );
  }

  /** 把貼圖座標換成「照實際大小」：每 scale 公尺重複一次，不同大小的東西花紋一樣大 */
  private worldUV(geo: THREE_NS.BufferGeometry, scale: number): THREE_NS.BufferGeometry {
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const ax = Math.abs(nor.getX(i));
      const ay = Math.abs(nor.getY(i));
      const az = Math.abs(nor.getZ(i));
      let u: number;
      let v: number;
      if (ay >= ax && ay >= az) [u, v] = [pos.getX(i), pos.getZ(i)];
      else if (ax >= az) [u, v] = [pos.getZ(i), pos.getY(i)];
      else [u, v] = [pos.getX(i), pos.getY(i)];
      uv[i * 2] = u / scale;
      uv[i * 2 + 1] = v / scale;
    }
    geo.setAttribute('uv', new this.T.BufferAttribute(uv, 2));
    return geo;
  }

  /** 放一個不會動的零件；會算進角落陰影 */
  private put(
    geo: THREE_NS.BufferGeometry,
    material: THREE_NS.Material,
    at: V3,
    parent: THREE_NS.Object3D,
    opts: { cast?: boolean; receive?: boolean; solid?: boolean } = {},
  ): THREE_NS.Mesh {
    const T = this.T;
    const m = new T.Mesh(geo, material);
    m.position.set(at[0], at[1], at[2]);
    m.castShadow = opts.cast ?? true;
    m.receiveShadow = opts.receive ?? true;
    parent.add(m);
    const n = geo.getAttribute('position').count;
    geo.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    if (opts.solid ?? true) this.solid.push(m);
    return m;
  }

  /** 方塊；大面會切細一點，角落的陰影才有漸層 */
  private box(
    size: V3,
    material: THREE_NS.Material,
    at: V3,
    parent: THREE_NS.Object3D,
    uvScale = 2,
  ): THREE_NS.Mesh {
    const seg = (v: number): number => Math.max(1, Math.min(12, Math.round(v / 1.1)));
    const geo = new this.T.BoxGeometry(
      size[0],
      size[1],
      size[2],
      seg(size[0]),
      seg(size[1]),
      seg(size[2]),
    );
    return this.put(this.worldUV(geo, uvScale), material, at, parent);
  }

  /** 旋轉體：profile 是 [半徑, 高度] 由下往上 */
  private lathe(
    profile: [number, number][],
    material: THREE_NS.Material,
    at: V3,
    parent: THREE_NS.Object3D,
    segments = 28,
  ): THREE_NS.Mesh {
    const T = this.T;
    const geo = new T.LatheGeometry(
      profile.map(([r, y]) => new T.Vector2(r, y)),
      segments,
    );
    return this.put(geo, material, at, parent);
  }

  /** 很多個一樣的小東西（欄杆柱、瓦當、花）：一次畫完，比較省 */
  private many(
    geo: THREE_NS.BufferGeometry,
    material: THREE_NS.Material,
    spots: { p: V3; s?: V3 | number; ry?: number; color?: number }[],
    parent: THREE_NS.Object3D,
    cast = true,
  ): THREE_NS.InstancedMesh {
    const T = this.T;
    const im = new T.InstancedMesh(geo, material, spots.length);
    const d = new T.Object3D();
    const c = new T.Color();
    spots.forEach((s, i) => {
      d.position.set(s.p[0], s.p[1], s.p[2]);
      d.rotation.set(0, s.ry ?? 0, 0);
      if (typeof s.s === 'number') d.scale.setScalar(s.s);
      else if (s.s) d.scale.set(s.s[0], s.s[1], s.s[2]);
      else d.scale.setScalar(1);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
      if (s.color !== undefined) im.setColorAt(i, c.setHex(s.color));
    });
    im.castShadow = cast;
    im.receiveShadow = true;
    parent.add(im);
    return im;
  }

  // ---- 屋頂 ----

  /** 一層曲面屋頂：瓦面、封簷板、簷下、瓦當、垂脊、正脊或寶頂 */
  private roof(parent: THREE_NS.Object3D, shape: RoofShape, y: number, perSide: number): void {
    const T = this.T;
    const g = new T.Group();
    g.position.y = y;
    parent.add(g);
    const { geo, eave } = roofGeometry(T, shape, perSide, 10, 1.7);
    const tile = this.textured('roof', 0.42, 1.6);
    tile.side = T.DoubleSide;
    this.put(geo, tile, [0, 0, 0], g);
    // 封簷板與簷下
    const trim = this.flat(0xc9962e, 0.6, { side: T.DoubleSide });
    this.put(bandGeometry(T, eave, 0.2), trim, [0, 0, 0], g);
    const under = this.flat(0x7a2a1c, 0.9, { side: T.DoubleSide });
    this.put(
      bandGeometry(
        T,
        eave.map((p) => [p[0], p[1] - 0.2, p[2]] as V3),
        0.25,
        0.42,
      ),
      under,
      [0, 0, 0],
      g,
      { cast: false },
    );
    // 瓦當：沿著屋簷一顆一顆
    const caps: { p: V3 }[] = [];
    for (let i = 0; i < eave.length - 1; i++) {
      const a = eave[i];
      const b = eave[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const n = Math.max(1, Math.round(len / 0.425));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        caps.push({
          p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + 0.04, a[2] + (b[2] - a[2]) * t],
        });
      }
    }
    this.many(
      new T.SphereGeometry(0.13, 8, 6),
      this.flat(0x1c6f66, 0.5, {}, false),
      caps,
      g,
      false,
    );
    // 垂脊：每個角一條，尾端翹起來
    const ridge = this.flat(0x1a5e57, 0.55);
    const gold = this.flat(0xe3b24a, 0.45, { metalness: 0.35 });
    const n = shape.outer.length;
    for (let k = 0; k < n; k++) {
      const o = { x: shape.outer[k][0], z: shape.outer[k][1], corner: 1 };
      const i = { x: shape.inner[k][0], z: shape.inner[k][1] };
      const pts: THREE_NS.Vector3[] = [];
      for (let s = 0; s <= 10; s++) {
        const q = roofPoint(shape, o, i, s / 10);
        pts.push(new T.Vector3(q[0], q[1] + 0.08, q[2]));
      }
      const tip = pts[pts.length - 1];
      const prev = pts[pts.length - 2];
      pts.push(
        new T.Vector3(
          tip.x + (tip.x - prev.x) * 0.35,
          tip.y + 0.32,
          tip.z + (tip.z - prev.z) * 0.35,
        ),
      );
      const curve = new T.CatmullRomCurve3(pts);
      this.put(new T.TubeGeometry(curve, 20, 0.13, 7), ridge, [0, 0, 0], g);
      const end = pts[pts.length - 1];
      this.put(new T.SphereGeometry(0.15, 10, 8), gold, [end.x, end.y, end.z], g);
    }
    if (n === 4 && shape.inner[0][0] > 0.3) {
      // 正脊：一條橫的，兩頭有往上彎的金角
      const half = shape.inner[0][0];
      const bar = this.put(
        new T.CylinderGeometry(0.2, 0.24, half * 2 + 0.5, 10),
        ridge,
        [0, shape.rise + 0.1, 0],
        g,
      );
      bar.rotation.z = Math.PI / 2;
      for (const sx of [-1, 1]) {
        const horn = this.put(
          new T.ConeGeometry(0.26, 0.95, 8),
          gold,
          [sx * (half + 0.2), shape.rise + 0.55, 0],
          g,
        );
        horn.rotation.z = sx * 0.5;
        this.put(
          new T.SphereGeometry(0.24, 10, 8),
          gold,
          [sx * (half + 0.12), shape.rise + 0.12, 0],
          g,
        );
      }
      this.put(new T.SphereGeometry(0.2, 10, 8), gold, [0, shape.rise + 0.42, 0], g);
    } else if (n !== 4) {
      // 寶頂：葫蘆形
      this.lathe(
        [
          [0.02, 0],
          [0.3, 0.05],
          [0.34, 0.3],
          [0.14, 0.52],
          [0.22, 0.72],
          [0.1, 0.92],
          [0.04, 1.25],
          [0, 1.5],
        ],
        gold,
        [0, shape.rise - 0.05, 0],
        g,
        14,
      );
    }
  }

  /** 柱子上面的斗拱：一層比一層寬的小木塊 */
  private brackets(parent: THREE_NS.Object3D, spots: V3[]): void {
    const T = this.T;
    const all: { p: V3; s: V3; color: number }[] = [];
    for (const [x, y, z] of spots) {
      all.push({ p: [x, y + 0.1, z], s: [0.42, 0.2, 0.42], color: 0x1f8a6b });
      all.push({ p: [x, y + 0.31, z], s: [0.74, 0.2, 0.5], color: 0x1c5f8f });
      all.push({ p: [x, y + 0.52, z], s: [1.06, 0.2, 0.6], color: 0x1f8a6b });
    }
    this.many(new T.BoxGeometry(1, 1, 1), this.flat(0xffffff, 0.8, {}, false), all, parent);
  }

  /** 一排紅柱（石鼓柱礎），回傳柱頂的位置 */
  private columns(
    parent: THREE_NS.Object3D,
    xs: number[],
    z: number,
    y0: number,
    hgt: number,
    r: number,
  ): V3[] {
    const T = this.T;
    const red = this.textured('lacquer', 0.5, 0.7);
    const stone = this.textured('marble', 0.7);
    for (const x of xs) {
      const geo = new T.CylinderGeometry(r * 0.92, r, hgt, 18, 6);
      this.put(this.worldUV(geo, 1.2), red, [x, y0 + hgt / 2, z], parent);
      this.lathe(
        [
          [r * 1.5, 0],
          [r * 1.55, 0.1],
          [r * 1.25, 0.2],
          [r * 1.05, 0.28],
        ],
        stone,
        [x, y0, z],
        parent,
        16,
      );
    }
    return xs.map((x) => [x, y0 + hgt, z] as V3);
  }

  // ---- 大殿 ----

  private hall(): void {
    const T = this.T;
    const g = new T.Group();
    g.position.set(0, 0, -11.5);
    this.scene.add(g);
    const marble = this.textured('marble', 0.7);
    const plaster = this.textured('plaster', 0.92);
    const red = this.textured('lacquer', 0.5, 0.7);

    // 白石台基：下寬、束腰、上寬
    this.box([21.4, 0.4, 11.4], marble, [0, 0.2, 0], g);
    this.box([20.6, 0.75, 10.6], marble, [0, 0.77, 0], g);
    this.box([21.2, 0.3, 11.2], marble, [0, 1.3, 0], g);
    const top = 1.45;
    // 台階與兩邊的垂帶
    const stairW = 6.4;
    for (let i = 0; i < 7; i++) {
      this.box([stairW, 0.21, 0.5], marble, [0, top - 0.1 - i * 0.2, 5.85 + i * 0.46], g);
    }
    for (const sx of [-1, 1]) {
      const cheek = this.box([0.5, 0.5, 3.7], marble, [sx * (stairW / 2 + 0.25), 0.82, 7.3], g);
      cheek.rotation.x = 0.41;
      this.box([0.6, 1.0, 0.6], marble, [sx * (stairW / 2 + 0.25), 0.5, 9.05], g);
    }
    // 欄杆：望柱、扶手、欄板（前面留台階的缺口）
    const posts: { p: V3; s: V3 }[] = [];
    const caps: { p: V3 }[] = [];
    const rail = (x0: number, z0: number, x1: number, z1: number): void => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.round(len / 1.5));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const p: V3 = [x0 + (x1 - x0) * t, top + 0.55, z0 + (z1 - z0) * t];
        posts.push({ p, s: [0.24, 1.1, 0.24] });
        caps.push({ p: [p[0], top + 1.2, p[2]] });
      }
      const along = Math.abs(x1 - x0) > Math.abs(z1 - z0);
      const mid: V3 = [(x0 + x1) / 2, top + 0.92, (z0 + z1) / 2];
      this.box(along ? [len, 0.14, 0.2] : [0.2, 0.14, len], marble, mid, g);
      this.box(
        along ? [len, 0.55, 0.1] : [0.1, 0.55, len],
        marble,
        [mid[0], top + 0.42, mid[2]],
        g,
      );
    };
    rail(-10.3, 5.3, -stairW / 2 - 0.25, 5.3);
    rail(stairW / 2 + 0.25, 5.3, 10.3, 5.3);
    rail(-10.3, -5.3, -10.3, 5.3);
    rail(10.3, -5.3, 10.3, 5.3);
    this.many(new T.BoxGeometry(1, 1, 1), this.textured('marble', 0.7, 1, false), posts, g);
    this.many(new T.SphereGeometry(0.17, 10, 8), this.textured('marble', 0.7, 1, false), caps, g);

    // 下層：殿身、門窗、柱、橫樑、斗拱、屋頂
    const colX = [-7.6, -4.56, -1.52, 1.52, 4.56, 7.6];
    const colH = 3.7;
    this.box([15.2, colH, 6.2], plaster, [0, top + colH / 2, -0.3], g);
    const tops = this.columns(g, colX, 3.4, top, colH, 0.27);
    this.columns(g, [-7.6, 7.6], 0.4, top, colH, 0.27);
    this.columns(g, [-7.6, 7.6], -2.9, top, colH, 0.27);
    const door = this.textured('door', 0.6, 1.2);
    const win = this.textured('window', 0.6, 1.2);
    for (let i = 0; i < 5; i++) {
      const x = (colX[i] + colX[i + 1]) / 2;
      const w = 3.04 - 0.6;
      if (i === 2) {
        // 中間是兩扇大門
        for (const sx of [-1, 1]) {
          this.put(new T.PlaneGeometry(w / 2, 3.1), door, [x + (sx * w) / 4, top + 1.55, 2.83], g, {
            cast: false,
          });
        }
      } else {
        this.box([w, 1.0, 0.12], red, [x, top + 0.5, 2.83], g);
        this.put(new T.PlaneGeometry(w, 2.1), win, [x, top + 2.05, 2.84], g, { cast: false });
      }
    }
    const beamTex = paintedBeamTexture(T);
    const beam = (len: number, y: number, z: number, depth = 0.34): void => {
      const tex = beamTex.clone();
      tex.repeat.set(Math.max(1, Math.round(len / 2.2)), 1);
      tex.needsUpdate = true;
      const front = new T.Mesh(
        new T.PlaneGeometry(len, 0.56),
        new T.MeshStandardMaterial({ map: tex, roughness: 0.75 }),
      );
      front.position.set(0, y, z + depth / 2 + 0.005);
      front.receiveShadow = true;
      g.add(front);
      this.box([len, 0.56, depth], this.flat(0x1c5f8f, 0.8), [0, y, z], g);
    };
    beam(16.2, top + colH + 0.02, 3.4);
    this.brackets(g, [
      ...tops.map((p) => [p[0], p[1] + 0.3, p[2]] as V3),
      ...tops.slice(0, 5).map((p) => [p[0] + 1.52, p[1] + 0.3, p[2]] as V3),
    ]);
    const lowY = top + colH + 0.95;
    this.roof(g, rectRoof(11.2, 7.0, 2.9, 1.25), lowY, 14);

    // 上層
    const upY = lowY + 1.7;
    this.box([9.6, 2.4, 4.0], plaster, [0, upY + 1.2, -0.3], g);
    const upX = [-4.5, -1.5, 1.5, 4.5];
    const upTops = this.columns(g, upX, 1.95, upY, 2.4, 0.22);
    for (let i = 0; i < 3; i++) {
      const x = (upX[i] + upX[i + 1]) / 2;
      this.put(new T.PlaneGeometry(2.3, 1.5), win, [x, upY + 1.25, 1.72], g, { cast: false });
    }
    beam(9.9, upY + 2.42, 1.95, 0.3);
    this.brackets(
      g,
      upTops.map((p) => [p[0], p[1] + 0.3, p[2]] as V3),
    );
    this.roof(g, rectRoof(7.4, 4.6, 2.3, 1.0), upY + 3.3, 12);

    // 匾額：字用程式寫
    const plate = document.createElement('canvas');
    plate.width = 512;
    plate.height = 176;
    const ctx = plate.getContext('2d')!;
    ctx.fillStyle = '#17325c';
    ctx.fillRect(0, 0, 512, 176);
    ctx.strokeStyle = '#e3b24a';
    ctx.lineWidth = 16;
    ctx.strokeRect(8, 8, 496, 160);
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, 464, 128);
    ctx.fillStyle = '#f7d774';
    ctx.font = 'bold 104px "Noto Serif TC", "Songti TC", "PMingLiU", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('汪國志', 256, 94);
    const tex = new T.CanvasTexture(plate);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 8;
    const sign = new T.Mesh(
      new T.PlaneGeometry(2.7, 0.93),
      new T.MeshStandardMaterial({ map: tex, roughness: 0.6 }),
    );
    sign.position.set(0, upY + 2.55, 2.52);
    sign.rotation.x = 0.2;
    g.add(sign);
    this.box([2.9, 1.05, 0.12], this.flat(0x8a5a1c, 0.7), [0, upY + 2.55, 2.42], g).rotation.x =
      0.2;
  }

  // ---- 高塔 ----

  private pagoda(x: number, z: number): void {
    const T = this.T;
    const g = new T.Group();
    g.position.set(x, 0, z);
    this.scene.add(g);
    const marble = this.textured('marble', 0.7);
    const plaster = this.textured('plaster', 0.92);
    const red = this.textured('lacquer', 0.5, 0.7);
    const win = this.textured('window', 0.6, 1.2);
    this.put(
      this.worldUV(new T.CylinderGeometry(3.0, 3.2, 0.9, 8, 2), 2),
      marble,
      [0, 0.45, 0],
      g,
    ).rotation.y = Math.PI / 8;
    let y = 0.9;
    for (let tier = 0; tier < 5; tier++) {
      const r = 2.15 - tier * 0.27;
      const hgt = 2.3 - tier * 0.16;
      const body = this.put(
        this.worldUV(new T.CylinderGeometry(r, r, hgt, 8, 3), 2),
        plaster,
        [0, y + hgt / 2, 0],
        g,
      );
      body.rotation.y = Math.PI / 8;
      const flatR = r * Math.cos(Math.PI / 8);
      for (let k = 0; k < 8; k++) {
        // 八個角各一根紅柱
        const a = (k / 8) * Math.PI * 2;
        this.put(
          new T.CylinderGeometry(0.11, 0.11, hgt, 8),
          red,
          [Math.cos(a) * r, y + hgt / 2, Math.sin(a) * r],
          g,
        );
        // 每一面一扇小窗
        const b = a + Math.PI / 8;
        const w = this.put(
          new T.PlaneGeometry(r * 0.42, hgt * 0.5),
          win,
          [Math.cos(b) * (flatR + 0.015), y + hgt * 0.5, Math.sin(b) * (flatR + 0.015)],
          g,
          { cast: false, solid: false },
        );
        w.rotation.y = Math.PI / 2 - b;
      }
      const ring = this.put(
        new T.CylinderGeometry(r + 0.18, r + 0.18, 0.3, 8),
        this.flat(0x1c5f8f, 0.8),
        [0, y + hgt + 0.05, 0],
        g,
      );
      ring.rotation.y = Math.PI / 8;
      this.roof(g, polyRoof(r + 1.25, 8, 1.15, 0.5), y + hgt + 0.25, 5);
      y += hgt + 0.95;
    }
  }

  // ---- 噴泉 ----

  private fountain(): void {
    const T = this.T;
    const g = new T.Group();
    this.scene.add(g);
    const marble = this.textured('marble', 0.6);
    // 水池：有線腳的邊
    this.lathe(
      [
        [2.36, 0.3],
        [2.4, 0.7],
        [2.72, 0.7],
        [2.72, 0.56],
        [2.55, 0.48],
        [2.55, 0.22],
        [2.75, 0.14],
        [2.7, 0],
      ],
      marble,
      [0, 0, 0],
      g,
      48,
    );
    const waterMat = new T.MeshStandardMaterial({
      color: 0x55b7d6,
      roughness: 0.22,
      metalness: 0.1,
    });
    const water = new T.Mesh(new T.CircleGeometry(2.38, 48), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.58;
    water.receiveShadow = true;
    g.add(water);
    // 中柱與上面的水盤
    this.lathe(
      [
        [0, 2.02],
        [1.05, 2.06],
        [1.12, 2.16],
        [1.3, 2.16],
        [1.25, 2.02],
        [0.5, 1.8],
        [0.36, 1.66],
        [0.42, 1.56],
        [0.33, 1.4],
        [0.4, 0.66],
        [0.66, 0.5],
        [0.62, 0.3],
      ],
      marble,
      [0, 0, 0],
      g,
      32,
    );
    const bowl = new T.Mesh(new T.CircleGeometry(1.08, 32), waterMat);
    bowl.rotation.x = -Math.PI / 2;
    bowl.position.y = 2.12;
    g.add(bowl);
    // 金色神犬像：坐姿，材質是啞光的金，亮面固定
    const gold = this.flat(0xe0aa3a, 0.42, { metalness: 0.55 });
    this.lathe(
      [
        [0.3, 0.16],
        [0.52, 0.12],
        [0.5, 0.02],
        [0, 0],
      ],
      gold,
      [0, 2.1, 0],
      g,
      20,
    );
    const body = this.put(new T.SphereGeometry(0.46, 20, 14), gold, [0, 2.72, -0.05], g);
    body.scale.set(0.95, 1.2, 0.9);
    this.put(new T.SphereGeometry(0.2, 12, 10), gold, [0, 2.55, 0.34], g).scale.set(1.5, 0.9, 1);
    this.put(new T.SphereGeometry(0.37, 20, 14), gold, [0, 3.42, 0.1], g);
    this.put(new T.SphereGeometry(0.18, 12, 10), gold, [0, 3.33, 0.42], g).scale.set(1, 0.8, 1.1);
    for (const sx of [-1, 1]) {
      const ear = this.put(new T.ConeGeometry(0.15, 0.34, 5), gold, [sx * 0.23, 3.8, 0.05], g);
      ear.rotation.z = -sx * 0.25;
      this.put(
        new T.SphereGeometry(0.04, 8, 6),
        this.flat(0x4a3210, 0.5),
        [sx * 0.14, 3.5, 0.43],
        g,
        {
          solid: false,
        },
      );
      this.put(new T.SphereGeometry(0.13, 10, 8), gold, [sx * 0.2, 2.3, 0.36], g);
    }
    const tail = this.put(
      new T.TorusGeometry(0.2, 0.07, 8, 14, Math.PI * 1.4),
      gold,
      [0, 2.75, -0.5],
      g,
    );
    tail.rotation.y = Math.PI / 2;
    // 水流：從水盤邊落下的八道水，慢慢變粗變細
    const streams: THREE_NS.Mesh[] = [];
    const streamMat = new T.MeshBasicMaterial({ color: 0xe6f8fc, transparent: true, opacity: 0.7 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const s = new T.Mesh(new T.CylinderGeometry(0.035, 0.07, 1.5, 6), streamMat);
      s.position.set(Math.cos(a) * 1.2, 1.34, Math.sin(a) * 1.2);
      g.add(s);
      streams.push(s);
    }
    this.moving.push((t) => {
      streams.forEach((s, i) =>
        s.scale.set(1 + Math.sin(t * 6 + i * 2.1) * 0.25, 1, 1 + Math.cos(t * 5 + i) * 0.25),
      );
    });
  }

  // ---- 桃花樹 ----

  private tree(x: number, z: number, s: number, seed: number): void {
    const T = this.T;
    const g = new T.Group();
    g.position.set(x, 0, z);
    g.scale.setScalar(s);
    g.rotation.y = seed * 1.7;
    this.scene.add(g);
    let k = seed * 9973 + 7;
    const rnd = (): number => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    const bark = this.textured('bark', 0.95, 1.5);
    const limb = (pts: V3[], r: number): void => {
      const curve = new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(p[0], p[1], p[2])));
      const geo = new T.TubeGeometry(curve, 14, r, 8);
      // 往末端變細
      const pos = geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const ring = Math.floor(i / 9) / 14;
        const c = curve.getPointAt(Math.min(1, ring));
        const f = 1 - ring * 0.55;
        pos.setXYZ(
          i,
          c.x + (pos.getX(i) - c.x) * f,
          c.y + (pos.getY(i) - c.y) * f,
          c.z + (pos.getZ(i) - c.z) * f,
        );
      }
      geo.computeVertexNormals();
      this.put(geo, bark, [0, 0, 0], g);
    };
    limb(
      [
        [0, 0, 0],
        [0.12, 1.1, 0.05],
        [-0.1, 2.2, 0],
        [0.05, 3.1, 0.1],
      ],
      0.36,
    );
    const tips: V3[] = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + rnd();
      const r = 1.3 + rnd() * 0.7;
      const tip: V3 = [Math.cos(a) * r, 3.7 + rnd() * 0.9, Math.sin(a) * r];
      limb([[0, 2.1 + rnd() * 0.5, 0], [tip[0] * 0.5, 2.9 + rnd() * 0.3, tip[2] * 0.5], tip], 0.16);
      tips.push(tip);
    }
    tips.push([0, 4.3, 0]);
    // 花團：很多小球聚成一朵一朵，幾種粉紅
    const pinks = [0xf7a3c2, 0xffc9dc, 0xf08fb4, 0xffe3ec];
    const puffs: { p: V3; s: number; color: number }[] = [];
    for (const tip of tips) {
      for (let i = 0; i < 9; i++) {
        const a = rnd() * Math.PI * 2;
        const e = (rnd() - 0.35) * 1.5;
        const r = 0.35 + rnd() * 0.75;
        puffs.push({
          p: [tip[0] + Math.cos(a) * r, tip[1] + e * 0.55 + 0.25, tip[2] + Math.sin(a) * r],
          s: 0.5 + rnd() * 0.5,
          color: pinks[Math.floor(rnd() * pinks.length)],
        });
      }
    }
    const crown = new T.Group();
    g.add(crown);
    this.many(new T.IcosahedronGeometry(1, 2), this.flat(0xffffff, 0.95, {}, false), puffs, crown);
    this.moving.push((t) => {
      crown.rotation.z = Math.sin(t * 0.8 + seed) * 0.012;
    });
  }

  /** 地上的落花與空中飄的花瓣 */
  private petals(): void {
    const T = this.T;
    let k = 4242;
    const rnd = (): number => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    const centers: [number, number][] = [
      [-11, -4.5],
      [11, -4.5],
      [-16.5, 2.5],
      [16.5, 2.5],
    ];
    const pinks = [0xf7a3c2, 0xffc9dc, 0xf08fb4];
    const fallen: { p: V3; s: V3; ry: number; color: number }[] = [];
    for (let i = 0; i < 260; i++) {
      const c = centers[i % 4];
      const a = rnd() * Math.PI * 2;
      const r = Math.pow(rnd(), 0.7) * 4.6;
      fallen.push({
        p: [c[0] + Math.cos(a) * r, 0.012 + rnd() * 0.004, c[1] + Math.sin(a) * r],
        s: [0.11, 0.004, 0.07],
        ry: rnd() * 6.28,
        color: pinks[i % 3],
      });
    }
    this.many(
      new T.SphereGeometry(1, 6, 4),
      this.flat(0xffffff, 0.9, {}, false),
      fallen,
      this.scene,
      false,
    );
    // 空中飄的花瓣：一直從上面掉下來，掉到地上就回到上面
    const n = 70;
    const seeds = Array.from({ length: n }, () => ({
      x: (rnd() - 0.5) * 34,
      z: -6 + rnd() * 14,
      y: rnd() * 9,
      v: 0.35 + rnd() * 0.35,
      ph: rnd() * 6.28,
    }));
    const im = new T.InstancedMesh(
      new T.PlaneGeometry(0.13, 0.085),
      new T.MeshBasicMaterial({ color: 0xffc3d8, side: T.DoubleSide }),
      n,
    );
    const d = new T.Object3D();
    const place = (t: number): void => {
      seeds.forEach((s, i) => {
        const y = 9 - ((s.y + t * s.v) % 9);
        d.position.set(s.x + Math.sin(t * 0.6 + s.ph) * 0.6 - (9 - y) * 0.12, y, s.z);
        d.rotation.set(t * 1.3 + s.ph, s.ph + t * 0.7, s.ph * 2);
        d.updateMatrix();
        im.setMatrixAt(i, d.matrix);
      });
      im.instanceMatrix.needsUpdate = true;
    };
    place(0);
    this.scene.add(im);
    this.moving.push((t) => {
      if (t > 0) place(t);
    });
  }

  // ---- 小東西 ----

  private lanternPost(x: number, z: number): void {
    const T = this.T;
    const g = new T.Group();
    g.position.set(x, 0, z);
    this.scene.add(g);
    const wood = this.flat(0x4a2c1c, 0.8);
    const marble = this.textured('marble', 0.7);
    const gold = this.flat(0xe3b24a, 0.45, { metalness: 0.35 });
    this.lathe(
      [
        [0.12, 0.42],
        [0.2, 0.3],
        [0.36, 0.16],
        [0.34, 0],
      ],
      marble,
      [0, 0, 0],
      g,
      12,
    );
    this.put(new T.CylinderGeometry(0.08, 0.1, 3.5, 10), wood, [0, 2.05, 0], g);
    this.box([1.7, 0.12, 0.12], wood, [0, 3.7, 0], g);
    this.put(new T.SphereGeometry(0.11, 10, 8), gold, [0, 3.9, 0], g);
    const paper = new T.MeshStandardMaterial({
      color: 0xe6452a,
      roughness: 0.7,
      emissive: 0xff5a2a,
      emissiveIntensity: 0.55,
    });
    for (const sx of [-1, 1]) {
      const body = new T.Mesh(
        new T.LatheGeometry(
          [
            [0.12, 0.56],
            [0.27, 0.46],
            [0.33, 0.28],
            [0.27, 0.1],
            [0.12, 0],
          ].map(([r, y]) => new T.Vector2(r, y)),
          16,
        ),
        paper,
      );
      body.position.set(sx * 0.7, 2.88, 0);
      body.castShadow = true;
      g.add(body);
      this.put(new T.CylinderGeometry(0.13, 0.13, 0.07, 12), gold, [sx * 0.7, 3.47, 0], g);
      this.put(new T.CylinderGeometry(0.13, 0.13, 0.07, 12), gold, [sx * 0.7, 2.86, 0], g);
      this.put(new T.CylinderGeometry(0.012, 0.012, 0.2, 5), wood, [sx * 0.7, 3.6, 0], g, {
        solid: false,
      });
      this.put(
        new T.ConeGeometry(0.05, 0.36, 6),
        this.flat(0xd43a2a, 0.9),
        [sx * 0.7, 2.62, 0],
        g,
        {
          solid: false,
        },
      ).rotation.x = Math.PI;
    }
  }

  private banner(x: number, z: number): void {
    const T = this.T;
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 512;
    const c = cv.getContext('2d')!;
    c.fillStyle = '#255fae';
    c.fillRect(0, 0, 256, 512);
    c.strokeStyle = '#e3b24a';
    c.lineWidth = 16;
    c.strokeRect(10, 10, 236, 492);
    c.lineWidth = 4;
    c.strokeRect(28, 28, 200, 456);
    c.fillStyle = '#e3b24a';
    c.beginPath();
    c.ellipse(128, 292, 58, 46, 0, 0, Math.PI * 2);
    c.fill();
    for (const [dx, dy] of [
      [-66, -44],
      [-24, -86],
      [24, -86],
      [66, -44],
    ]) {
      c.beginPath();
      c.ellipse(128 + dx, 276 + dy, 20, 26, 0, 0, Math.PI * 2);
      c.fill();
    }
    const tex = new T.CanvasTexture(cv);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 8;
    const wood = this.flat(0x5a3a22, 0.8);
    this.put(new T.CylinderGeometry(0.08, 0.1, 5.6, 10), wood, [x, 2.8, z], this.scene);
    this.put(
      new T.SphereGeometry(0.16, 12, 10),
      this.flat(0xe3b24a, 0.45, { metalness: 0.35 }),
      [x, 5.7, z],
      this.scene,
    );
    this.box([1.5, 0.08, 0.08], wood, [x + 0.7, 5.3, z], this.scene);
    // 旗面切成細格，每一格照波浪擺動
    const geo = new T.PlaneGeometry(1.3, 2.7, 8, 14);
    const base = (geo.getAttribute('position') as THREE_NS.BufferAttribute).clone();
    const cloth = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({ map: tex, side: T.DoubleSide, roughness: 0.9 }),
    );
    cloth.position.set(x + 0.75, 3.9, z);
    cloth.castShadow = true;
    this.scene.add(cloth);
    const wave = (t: number): void => {
      const pos = geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const py = base.getY(i);
        const px = base.getX(i);
        // 上緣綁在橫桿上，越往下擺越多
        const loose = (1.35 - py) / 2.7;
        pos.setZ(i, Math.sin(px * 3 + py * 2.2 + t * 2.2 + x) * 0.11 * loose);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    };
    wave(0);
    this.moving.push((t) => {
      if (t > 0) wave(t);
    });
  }

  private flowerBed(x: number, z: number, seed: number): void {
    const T = this.T;
    const g = new T.Group();
    g.position.set(x, 0, z);
    this.scene.add(g);
    const marble = this.textured('marble', 0.7);
    this.box([5.0, 0.18, 1.9], marble, [0, 0.09, 0], g);
    this.box([4.7, 0.42, 1.6], marble, [0, 0.39, 0], g);
    this.box([4.9, 0.14, 1.8], marble, [0, 0.66, 0], g);
    let k = seed * 131 + 5;
    const rnd = (): number => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    const greens = [0x4f9a55, 0x62ad5e, 0x3f8448];
    const leaves: { p: V3; s: V3; color: number }[] = [];
    for (let i = 0; i < 26; i++) {
      const s = 0.3 + rnd() * 0.22;
      leaves.push({
        p: [-2.05 + rnd() * 4.1, 0.78 + rnd() * 0.16, -0.5 + rnd() * 1.0],
        s: [s * 1.25, s, s * 1.1],
        color: greens[i % 3],
      });
    }
    this.many(new T.IcosahedronGeometry(1, 1), this.flat(0xffffff, 0.95, {}, false), leaves, g);
    const colors = [0xffe08a, 0xf9a8c4, 0xffffff, 0xf58aa8];
    const blooms: { p: V3; s: number; color: number }[] = [];
    for (let i = 0; i < 46; i++) {
      blooms.push({
        p: [-2.1 + rnd() * 4.2, 1.02 + rnd() * 0.2, -0.55 + rnd() * 1.1],
        s: 0.07 + rnd() * 0.05,
        color: colors[Math.floor(rnd() * 4)],
      });
    }
    this.many(new T.SphereGeometry(1, 8, 6), this.flat(0xffffff, 0.8, {}, false), blooms, g, false);
  }

  /** 石燈：台階兩邊各一座 */
  private stoneLamp(x: number, z: number): void {
    const T = this.T;
    const g = new T.Group();
    g.position.set(x, 0, z);
    this.scene.add(g);
    const marble = this.textured('marble', 0.75);
    this.lathe(
      [
        [0.52, 1.6],
        [0.5, 1.48],
        [0.2, 1.3],
        [0.2, 0.5],
        [0.3, 0.32],
        [0.58, 0.18],
        [0.55, 0],
      ],
      marble,
      [0, 0, 0],
      g,
      6,
    );
    const glow = new T.Mesh(
      new T.BoxGeometry(0.56, 0.5, 0.56),
      new T.MeshStandardMaterial({
        color: 0xffd9a0,
        emissive: 0xffb45a,
        emissiveIntensity: 0.5,
        roughness: 0.8,
      }),
    );
    glow.position.y = 1.86;
    g.add(glow);
    for (const [dx, dz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      this.box([0.1, 0.56, 0.1], marble, [dx * 0.3, 1.88, dz * 0.3], g);
    }
    const cap = this.put(new T.ConeGeometry(0.72, 0.5, 4), marble, [0, 2.4, 0], g);
    cap.rotation.y = Math.PI / 4;
    this.put(new T.SphereGeometry(0.12, 10, 8), marble, [0, 2.72, 0], g);
  }

  /** 圍牆：紅牆、石基、瓦頂，把廣場後面和兩邊圍起來 */
  private wall(x0: number, z0: number, x1: number, z1: number): void {
    const T = this.T;
    const len = Math.hypot(x1 - x0, z1 - z0);
    const g = new T.Group();
    g.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
    g.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    this.scene.add(g);
    this.box([len, 0.7, 0.9], this.textured('marble', 0.75), [0, 0.35, 0], g);
    this.box([len, 2.5, 0.7], this.flat(0xb5382a, 0.92), [0, 1.95, 0], g);
    this.box([len, 0.22, 0.86], this.flat(0x1c5f8f, 0.8), [0, 3.3, 0], g);
    // 牆頂的瓦：一條很長的小屋頂
    const shape = rectRoof(len / 2 + 0.1, 0.75, 0.55, 0);
    const { geo } = roofGeometry(T, shape, Math.max(4, Math.round(len / 2)), 4, 1.7);
    this.put(geo, this.textured('roof', 0.42, 1.6), [0, 3.42, 0], g);
  }

  private groundAndSky(): void {
    const T = this.T;
    // 石板地：切細一點，建築和樹下的陰影才有漸層
    const geo = new T.PlaneGeometry(52, 40, 104, 80);
    geo.rotateX(-Math.PI / 2);
    this.worldUV(geo, 4.2);
    this.put(geo, this.textured('paving', 0.78, 1.1), [0, 0, -2], this.scene, { cast: false });
    // 中央的肉球圖案：嵌在地上的金色石材
    const cv = document.createElement('canvas');
    cv.width = cv.height = 512;
    const c = cv.getContext('2d')!;
    c.strokeStyle = 'rgba(196, 150, 60, 0.95)';
    c.lineWidth = 16;
    c.beginPath();
    c.arc(256, 256, 236, 0, Math.PI * 2);
    c.stroke();
    c.lineWidth = 5;
    c.beginPath();
    c.arc(256, 256, 212, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = 'rgba(196, 150, 60, 0.92)';
    c.beginPath();
    c.ellipse(256, 300, 86, 70, 0, 0, Math.PI * 2);
    c.fill();
    for (const [dx, dy] of [
      [-104, -34],
      [-38, -98],
      [38, -98],
      [104, -34],
    ]) {
      c.beginPath();
      c.ellipse(256 + dx, 256 + dy, 34, 42, 0, 0, Math.PI * 2);
      c.fill();
    }
    const pawTex = new T.CanvasTexture(cv);
    pawTex.colorSpace = T.SRGBColorSpace;
    pawTex.anisotropy = 8;
    const paw = new T.Mesh(
      new T.PlaneGeometry(6.4, 6.4),
      new T.MeshStandardMaterial({
        map: pawTex,
        transparent: true,
        roughness: 0.6,
        metalness: 0.2,
      }),
    );
    paw.rotation.x = -Math.PI / 2;
    paw.position.set(0, 0.012, 6.2);
    paw.receiveShadow = true;
    this.scene.add(paw);
    // 外圍的草地
    const grass = new T.Mesh(
      new T.CircleGeometry(260, 48),
      new T.MeshStandardMaterial({ color: 0x7fb878, roughness: 1 }),
    );
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.06;
    grass.receiveShadow = true;
    this.scene.add(grass);

    // 天空：上藍下淺的漸層，地平線有一點暖色
    const sky = document.createElement('canvas');
    sky.width = 8;
    sky.height = 256;
    const s = sky.getContext('2d')!;
    const grad = s.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#2f86e0');
    grad.addColorStop(0.5, '#8fcdf5');
    grad.addColorStop(0.66, '#dff1fb');
    grad.addColorStop(1, '#f6ead2');
    s.fillStyle = grad;
    s.fillRect(0, 0, 8, 256);
    const skyTex = new T.CanvasTexture(sky);
    skyTex.colorSpace = T.SRGBColorSpace;
    this.scene.background = skyTex;
    this.scene.fog = new T.Fog(0xd5ecf7, 70, 260);

    // 遠山：兩層圓圓的山丘，越遠越淡
    let k = 99;
    const rnd = (): number => {
      k = (k * 16807) % 2147483647;
      return (k - 1) / 2147483646;
    };
    for (let i = 0; i < 22; i++) {
      const far = i % 2;
      const a = -Math.PI / 2 + ((i - 10.5) / 22) * Math.PI * 1.5;
      const r = 120 + far * 55 + rnd() * 14;
      const hill = new T.Mesh(
        new T.SphereGeometry(1, 20, 12),
        new T.MeshStandardMaterial({ color: far ? 0x9fc8cf : 0x76ad84, roughness: 1 }),
      );
      hill.scale.set(36 + rnd() * 22, 14 + rnd() * 14 + far * 10, 30);
      hill.position.set(Math.cos(a) * r, -3, Math.sin(a) * r);
      this.scene.add(hill);
    }
    // 雲：柔邊的白色雲團，慢慢飄
    const puff = document.createElement('canvas');
    puff.width = 256;
    puff.height = 128;
    const pc = puff.getContext('2d')!;
    for (const [px, py, pr] of [
      [128, 78, 54],
      [78, 86, 38],
      [182, 88, 42],
      [112, 56, 36],
      [156, 60, 30],
      [42, 96, 24],
      [220, 98, 22],
    ]) {
      const gr = pc.createRadialGradient(px, py, 0, px, py, pr);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)');
      gr.addColorStop(0.6, 'rgba(255,255,255,0.75)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      pc.fillStyle = gr;
      pc.fillRect(px - pr, py - pr, pr * 2, pr * 2);
    }
    const puffTex = new T.CanvasTexture(puff);
    puffTex.colorSpace = T.SRGBColorSpace;
    const clouds: THREE_NS.Sprite[] = [];
    for (let i = 0; i < 7; i++) {
      const sp = new T.Sprite(
        new T.SpriteMaterial({ map: puffTex, fog: false, depthWrite: false }),
      );
      const sc = 38 + (i % 3) * 16;
      sp.scale.set(sc, sc / 2, 1);
      sp.position.set(-95 + i * 32, 42 + (i % 3) * 9, -120 - (i % 2) * 20);
      this.scene.add(sp);
      clouds.push(sp);
    }
    this.moving.push((t) => {
      clouds.forEach((sp, i) => {
        sp.position.x = -95 + i * 32 + Math.sin(t * 0.04 + i) * 8;
      });
    });
  }

  private lights(): void {
    const T = this.T;
    // 天光：上面是藍天、下面是地面反上來的暖色
    this.scene.add(new T.HemisphereLight(0xcfe6ff, 0xe9d2a6, 1.5));
    // 太陽：暖白色，從左前上方來；影子只算一次
    const sun = new T.DirectionalLight(0xfff0d6, 3.3);
    sun.position.set(-17, 30, 19);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const cam = sun.shadow.camera;
    cam.left = -30;
    cam.right = 30;
    cam.top = 30;
    cam.bottom = -30;
    cam.near = 1;
    cam.far = 110;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.05;
    sun.shadow.radius = 4;
    this.scene.add(sun);
  }

  private build(): void {
    const T = this.T;
    this.maps = {
      roof: roofTileMaps(T),
      paving: pavingMaps(T),
      marble: marbleMaps(T),
      plaster: plasterMaps(T),
      lacquer: lacquerMaps(T),
      bark: barkMaps(T),
      door: latticeMaps(T, true),
      window: latticeMaps(T, false),
    };
    this.groundAndSky();
    this.lights();
    this.hall();
    this.pagoda(-17, -9.5);
    this.pagoda(17, -9.5);
    this.wall(-26, -18.5, 26, -18.5);
    this.wall(-26, -18.5, -26, 6);
    this.wall(26, -18.5, 26, 6);
    this.fountain();
    this.tree(-11, -4.5, 1.0, 1);
    this.tree(11, -4.5, 1.0, 2);
    this.tree(-16.5, 2.5, 1.2, 3);
    this.tree(16.5, 2.5, 1.2, 4);
    this.petals();
    this.lanternPost(-6.2, -1.2);
    this.lanternPost(6.2, -1.2);
    this.stoneLamp(-4.6, -1.7);
    this.stoneLamp(4.6, -1.7);
    this.banner(-12.3, -0.8);
    this.banner(11, -0.8);
    this.flowerBed(-12.2, 4.4, 1);
    this.flowerBed(12.2, 4.4, 2);
  }
}
