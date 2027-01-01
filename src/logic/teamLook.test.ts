import { describe, expect, it } from 'vitest';
import { DRILL_FENCE_Z } from './drillLook';
import {
  TEAM_BACKDROP_KEEP,
  TEAM_CAMERA,
  TEAM_GLASS,
  TEAM_MAT_RADIUS,
  TEAM_PROPS,
  TEAM_STAGE,
  onTeamField,
  team3dWanted,
  teamBackdropKey,
  teamBoardCells,
  teamEye,
  teamGroundAt,
  teamLook,
  teamMatPatch,
  teamMats,
  teamVeil,
  touchTeamBackdrop,
  type TeamBoard,
} from './teamLook';

const W = 844;
const H = 390;
const ASPECT = W / H;
const BOARDS: TeamBoard[] = ['team', 'go'];
// 幾種手機橫放的大小（寬的、窄的）
const SIZES: [number, number][] = [
  [844, 390],
  [932, 430],
  [740, 360],
  [667, 375],
];

describe('選隊伍 3D 背景的規則（T085）', () => {
  it('鏡頭從高處往下看：畫面正中間看到的就是鏡頭對準的那一點', () => {
    const c = teamGroundAt(0.5, 0.5, ASPECT);
    expect(c.x).toBeCloseTo(0, 5);
    expect(c.z).toBeCloseTo(TEAM_CAMERA.target[2], 5);
    expect(teamEye().y).toBeGreaterThan(20);
  });

  it('越往畫面下面越靠近鏡頭、越往右邊 x 越大；整個畫面都是地', () => {
    const top = teamGroundAt(0.5, 0, ASPECT);
    const bottom = teamGroundAt(0.5, 1, ASPECT);
    expect(bottom.z).toBeGreaterThan(top.z);
    expect(teamGroundAt(0.8, 0.5, ASPECT).x).toBeGreaterThan(teamGroundAt(0.2, 0.5, ASPECT).x);
    expect(teamGroundAt(0.2, 0.5, ASPECT).x).toBeCloseTo(-teamGroundAt(0.8, 0.5, ASPECT).x, 5);
    for (const ny of [0, 0.25, 0.5, 0.75, 1]) {
      const g = teamGroundAt(0.5, ny, ASPECT);
      expect(Number.isFinite(g.z)).toBe(true);
      expect(g.z).toBeLessThan(teamEye().z);
    }
  });

  it('木柵在標題列後面，九宮格看不到木柵', () => {
    // 九宮格最上面那一格的上緣看到的地，比木柵靠近鏡頭
    const top = Math.min(...teamBoardCells(W, H, 'team').map((c) => c.y));
    expect(teamGroundAt(0.5, top / H, ASPECT).z).toBeGreaterThan(DRILL_FENCE_Z + 4);
  });

  it('九宮格有九格，出征選隊伍的比較矮', () => {
    const team = teamBoardCells(W, H, 'team');
    const go = teamBoardCells(W, H, 'go');
    expect(team).toHaveLength(9);
    expect(go).toHaveLength(9);
    const bottom = (list: { y: number; height: number }[]): number =>
      Math.max(...list.map((c) => c.y + c.height));
    expect(bottom(go)).toBeLessThan(bottom(team));
  });

  it('九張草蓆各在自己那一格的後面，互相不會疊到，都在木柵前面的泥地上', () => {
    for (const [w, h] of SIZES) {
      for (const board of BOARDS) {
        const cells = teamBoardCells(w, h, board);
        const mats = teamMats(w, h, board);
        expect(mats).toHaveLength(9);
        mats.forEach((m, i) => {
          const c = cells[i];
          // 草蓆中心換回畫面上，要在格子裡：用格子四個角落在地上的位置框住
          const a = teamGroundAt(c.x / w, c.y / h, w / h);
          const b = teamGroundAt((c.x + c.width) / w, (c.y + c.height) / h, w / h);
          expect(m.z).toBeGreaterThan(a.z);
          expect(m.z).toBeLessThan(b.z);
          expect(m.x).toBeLessThan(0);
          expect(m.r).toBeGreaterThanOrEqual(TEAM_MAT_RADIUS.min);
          expect(m.r).toBeLessThanOrEqual(TEAM_MAT_RADIUS.max);
          const patch = teamMatPatch(mats);
          expect(m.x - m.r).toBeGreaterThan(patch.x0);
          expect(m.x + m.r).toBeLessThan(patch.x1);
          expect(patch.z0).toBeGreaterThan(DRILL_FENCE_Z + 3);
          expect(patch.x1).toBeLessThan(1);
          mats.forEach((o, j) => {
            if (j <= i) return;
            expect(Math.hypot(m.x - o.x, m.z - o.z)).toBeGreaterThan(m.r + o.r);
          });
        });
      }
    }
  });

  it('點將台、戰鼓、兵器架不會壓到草蓆', () => {
    for (const [w, h] of SIZES) {
      for (const board of BOARDS) {
        for (const m of teamMats(w, h, board)) {
          for (const p of TEAM_PROPS) {
            const reach = p.kind === 'stage' ? TEAM_STAGE.width / 2 + 3 : 2.5;
            expect(Math.hypot(p.x - m.x, p.z - m.z)).toBeGreaterThan(m.r + reach);
          }
        }
      }
    }
  });

  it('點將台在畫面右半邊的沙地上，木柵後面只有營帳與瞭望台', () => {
    expect(TEAM_STAGE.x).toBeGreaterThan(0);
    expect(onTeamField(TEAM_STAGE.x, TEAM_STAGE.z, -TEAM_STAGE.width / 2)).toBe(true);
    expect(TEAM_PROPS.filter((p) => p.kind === 'stage')).toHaveLength(1);
    for (const p of TEAM_PROPS) {
      if (p.z < DRILL_FENCE_Z) expect(['tent', 'watch']).toContain(p.kind);
      else expect(['tent', 'watch']).not.toContain(p.kind);
    }
  });

  it('配色照主頁背景：白天的用白天、本來是晚上的照舊晚上', () => {
    expect(teamLook('slope').night).toBe(false);
    expect(teamLook('snow').night).toBe(true);
    expect(teamLook('snow').snowy).toBe(true);
  });

  it('圖的名字：背景、九宮格、大小不一樣就是不同的圖', () => {
    const k = teamBackdropKey('slope', 'team', W, H, 2);
    expect(k).toBe(teamBackdropKey('slope', 'team', W, H, 2));
    expect(k).not.toBe(teamBackdropKey('snow', 'team', W, H, 2));
    expect(k).not.toBe(teamBackdropKey('slope', 'go', W, H, 2));
    expect(k).not.toBe(teamBackdropKey('slope', 'team', W, H, 3));
    expect(k.startsWith('team3d|')).toBe(true);
  });

  it('開關：低畫質不開、自動化測試預設不開、網址可以指定', () => {
    expect(team3dWanted('', false, 'high')).toBe(true);
    expect(team3dWanted('', false, 'low')).toBe(false);
    expect(team3dWanted('', true, 'high')).toBe(false);
    expect(team3dWanted('?team3d=1', true, 'low')).toBe(true);
    expect(team3dWanted('?team3d=0', false, 'high')).toBe(false);
  });

  it('留圖：最多留幾張，最久沒用的先丟', () => {
    let list: string[] = [];
    for (const k of ['a', 'b', 'c']) list = touchTeamBackdrop(list, k).list;
    expect(list).toHaveLength(TEAM_BACKDROP_KEEP);
    const next = touchTeamBackdrop(list, 'd');
    expect(next.drop).toEqual(['a']);
    expect(touchTeamBackdrop(next.list, 'b').list.at(-1)).toBe('b');
  });

  it('米色那一層：晚上蓋厚一點，但都看得到後面；空格子比三排的底不透明一點', () => {
    expect(teamVeil(true)).toBeGreaterThan(teamVeil(false));
    expect(teamVeil(true)).toBeLessThan(0.6);
    expect(teamVeil(false)).toBeGreaterThan(0.1);
    expect(TEAM_GLASS.cell).toBeGreaterThanOrEqual(TEAM_GLASS.row);
    expect(TEAM_GLASS.cell).toBeLessThan(0.5);
  });
});
