import type * as THREE_NS from 'three';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import {
  bandGeometry,
  barkMaps,
  lacquerMaps,
  latticeMaps,
  marbleMaps,
  pavingMaps,
  plasterMaps,
  rectRoof,
  roofGeometry,
  roofPoint,
  roofTileMaps,
  type Maps,
  type RoofShape,
} from './plaza3dKit';

/**
 * 精緻 3D 場景共用的底（T075 起）：畫布與鏡頭、程式貼圖的材質、零件（方塊、旋轉體、屋頂、斗拱、
 * 柱子、樹、燈籠、石燈、花台、圍牆）、預先算光影、後製。
 *
 * 做法照 Jimmy 的「山月酒館」那一套，全部用程式產生、沒有外部模型或圖檔：
 *   1. 細節分件做
 *   2. 材質貼圖用程式算（顏色＋凹凸）
 *   3. 預先算好的光影：場景蓋好以後對每個頂點算一次「被周圍擋住多少」，角落自然變暗
 *   4. 後製：柔光、電影色調、暗角
 *
 * three.js 畫在一張看不見的畫布上，Phaser 每一格把它當成一張圖貼在最底層，
 * 所以按鈕、對話泡泡、角色、直拿轉橫、手指座標全部照舊。three.js 只有進 3D 場景時才下載。
 * 影子只算一次（場景不動），反光都很柔，不會有閃爍的亮點。
 *
 * 每個場景繼承這個類別，自己寫 build()（蓋什麼）與鏡頭設定。
 */

export type Three = typeof THREE_NS;
export type Mat = THREE_NS.MeshStandardMaterial;
export type V3 = [number, number, number];
export type MapKey =
  'roof' | 'paving' | 'marble' | 'plaster' | 'lacquer' | 'bark' | 'door' | 'window';

export interface Stage3DPoint {
  x: number;
  y: number;
  /** 這個位置 1 單位高在畫面上是幾點（越遠越小） */
  unit: number;
}

export interface Stage3DOptions {
  /** 畫布的解析度倍數 */
  pixelRatio: number;
  /** 每個頂點射幾條線算角落的陰影；0 是不算（測試） */
  aoRays: number;
  /** 要不要開後製（柔光、色調、暗角） */
  post: boolean;
  onProgress?: (text: string) => void;
}

/** 鏡頭：繞著 target 轉，離 radius 遠 */
export interface Stage3DCamera {
  radius: number;
  target: V3;
  fov: number;
  maxYaw: number;
  pitch: { min: number; base: number; max: number };
}

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** 算好的光影留著，同一次開遊戲再進同一個場景就不用重算 */
const bakedCache = new Map<string, { rays: number; values: Float32Array[] }>();

export abstract class Stage3D {
  readonly canvas: HTMLCanvasElement;
  protected readonly T: Three;
  protected readonly renderer: THREE_NS.WebGLRenderer;
  protected readonly scene: THREE_NS.Scene;
  protected readonly camera: THREE_NS.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  protected readonly moving: ((t: number) => void)[] = [];
  private readonly mats = new Map<string, Mat>();
  /** 要算角落陰影的東西（不會動、不是大量複製的） */
  protected readonly solid: THREE_NS.Mesh[] = [];
  private readonly tmp: THREE_NS.Vector3;
  private readonly tmp2: THREE_NS.Vector3;
  protected maps!: Record<MapKey, Maps>;
  private yaw = 0;
  private pitch = 0;
  /** 後製的暗角有多重 */
  protected vignette = 0.42;

  /** 這個場景蓋什麼 */
  protected abstract build(): void;
  /** 鏡頭設定 */
  protected abstract readonly cam: Stage3DCamera;
  /** 光影快取的名字：同一個名字的場景，會算陰影的零件要一模一樣 */
  protected abstract readonly bakeKey: string;

  /** three.js 要先下載、場景要蓋、光影要算；子類別的 create 先 new 再呼叫這個 */
  protected static async boot<S extends Stage3D>(stage: S, o: Stage3DOptions): Promise<S> {
    await tick();
    const T = stage.T;
    stage.camera.fov = stage.cam.fov;
    stage.camera.updateProjectionMatrix();
    stage.maps = {
      roof: roofTileMaps(T),
      paving: pavingMaps(T),
      marble: marbleMaps(T),
      plaster: plasterMaps(T),
      lacquer: lacquerMaps(T),
      bark: barkMaps(T),
      door: latticeMaps(T, true),
      window: latticeMaps(T, false),
    };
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
    stage.setView(0, stage.cam.pitch.base);
    return stage;
  }

  protected constructor(
    T: Three,
    protected readonly w: number,
    protected readonly h: number,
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
    this.yaw = T.MathUtils.clamp(yaw, -this.cam.maxYaw, this.cam.maxYaw);
    this.pitch = T.MathUtils.clamp(pitch, this.cam.pitch.min, this.cam.pitch.max);
    const r = this.cam.radius;
    const a = T.MathUtils.degToRad(this.yaw);
    const p = T.MathUtils.degToRad(this.pitch);
    const target = this.tmp.set(...this.cam.target);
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
  project(x: number, z: number): Stage3DPoint {
    const foot = this.tmp.set(x, 0, z).project(this.camera);
    const head = this.tmp2.set(x, 1, z).project(this.camera);
    const sx = ((foot.x + 1) / 2) * this.w;
    const sy = ((1 - foot.y) / 2) * this.h;
    const hy = ((1 - head.y) / 2) * this.h;
    return { x: sx, y: sy, unit: Math.max(1, sy - hy) };
  }

  /** 空間裡的一點（世界座標）在畫面上的位置 */
  projectPoint(x: number, y: number, z: number): { x: number; y: number } {
    const p = this.tmp.set(x, y, z).project(this.camera);
    return { x: ((p.x + 1) / 2) * this.w, y: ((1 - p.y) / 2) * this.h };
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

  protected async setupPost(): Promise<void> {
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
c.rgb*=1.-${this.vignette.toFixed(2)}*dot(q,q);c.rgb*=vec3(1.03,1.,.96);float l=dot(c.rgb,vec3(.3,.59,.11));c.rgb=mix(vec3(l),c.rgb,1.08);gl_FragColor=c;}`,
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
  protected async bake(rays: number): Promise<void> {
    const T = this.T;
    const cached = bakedCache.get(this.bakeKey);
    if (
      cached &&
      cached.rays === rays &&
      cached.values.length === this.solid.length &&
      cached.values.every(
        (v, i) => v.length === this.solid[i].geometry.getAttribute('color').array.length,
      )
    ) {
      this.solid.forEach((mesh, i) => {
        const col = mesh.geometry.getAttribute('color') as THREE_NS.BufferAttribute;
        (col.array as Float32Array).set(cached.values[i]);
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
    bakedCache.set(this.bakeKey, {
      rays,
      values: this.solid.map((m) =>
        (m.geometry.getAttribute('color').array as Float32Array).slice(),
      ),
    });
  }

  // ---- 材質與零件 ----

  protected mat(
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

  protected textured(key: MapKey, rough: number, bump = 1, baked = true): Mat {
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

  /** 場景自己另外算的貼圖（例如照風格上色的屋瓦、草地） */
  protected custom(
    key: string,
    maps: Maps,
    rough: number,
    bump = 1,
    color = 0xffffff,
    baked = true,
  ): Mat {
    const T = this.T;
    return this.mat(
      `x${key}`,
      () => ({
        map: maps.map,
        normalMap: maps.normalMap,
        normalScale: new T.Vector2(bump, bump),
        roughness: rough,
        color,
      }),
      baked,
    );
  }

  protected flat(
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
  protected worldUV(geo: THREE_NS.BufferGeometry, scale: number): THREE_NS.BufferGeometry {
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
  protected put(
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
  protected box(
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
  protected lathe(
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
  protected many(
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
  protected roof(
    parent: THREE_NS.Object3D,
    shape: RoofShape,
    y: number,
    perSide: number,
    tileMat?: Mat,
    ridgeColor = 0x1a5e57,
  ): void {
    const T = this.T;
    const g = new T.Group();
    g.position.y = y;
    parent.add(g);
    const { geo, eave } = roofGeometry(T, shape, perSide, 10, 1.7);
    const tile = tileMat ?? this.textured('roof', 0.42, 1.6);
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
      this.flat(ridgeColor, 0.5, {}, false),
      caps,
      g,
      false,
    );
    // 垂脊：每個角一條，尾端翹起來
    const ridge = this.flat(ridgeColor, 0.55);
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
  protected brackets(parent: THREE_NS.Object3D, spots: V3[]): void {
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
  protected columns(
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

  // ---- 桃花樹 ----

  protected tree(
    x: number,
    z: number,
    s: number,
    seed: number,
    pinks: readonly number[] = [0xf7a3c2, 0xffc9dc, 0xf08fb4, 0xffe3ec],
  ): void {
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

  // ---- 小東西 ----

  protected lanternPost(x: number, z: number): void {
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

  protected banner(x: number, z: number): void {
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

  protected flowerBed(x: number, z: number, seed: number): void {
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
  protected stoneLamp(x: number, z: number): void {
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
  protected wall(x0: number, z0: number, x1: number, z1: number): void {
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
}
