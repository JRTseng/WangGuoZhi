import { describe, expect, it } from 'vitest';
import { REGIONS } from '../data/regions';
import { createInitialState, type GameState } from '../state/gameState';
import { GUIDE_STEPS } from './guide';
import { MALL_SLOTS } from './mall';
import { MINIGAMES } from './minigames';
import { DAILY_BONUS } from './quests';
import { RAT_RAID, ratVisible } from './ratRaid';
import { deserialize, serialize } from './save';
import { dayKey, type TimeOptions } from './stamina';
import {
  TODAY_REWARD,
  TODAY_ROWS_PER_COL,
  claimToday,
  sanitizeToday,
  todayAction,
  todayClaimText,
  todayClaimed,
  todayLabel,
  todayPanelLayout,
  todayRows,
  todayView,
  todayVisible,
} from './today';

const O: TimeOptions = { tzOffsetMin: -480 };
/** 台北 2026-12-06 12:00 */
const NOW = Date.UTC(2026, 11, 6, 4, 0, 0);
const DAY = dayKey(NOW, O);
const HOUR = 3_600_000;

const fresh = () => createInitialState(NOW);
const guideDone = { claimed: GUIDE_STEPS.map((s) => s.id) };
const row = (st: GameState, id: string, now = NOW) =>
  todayRows(st, now, O).find((r) => r.id === id)!;

/** 今天每一件都做完的存檔（不含老鼠幫） */
function allDone(): GameState {
  const st = fresh();
  return {
    ...st,
    guide: guideDone,
    signin: { ...st.signin, day: DAY },
    bond: { ...st.bond, day: DAY, petted: [st.owned[0]] },
    mall: { day: DAY, bought: MALL_SLOTS.map((k) => (k === 'gift' ? 1 : 0)) },
    frisbee: { ...st.frisbee, day: DAY },
    dig: { ...st.dig, day: DAY },
    match: { ...st.match, day: DAY },
    daily: { ...st.daily, day: DAY },
    quests: { ...st.quests, daily: { ...st.quests.daily, claimed: [DAILY_BONUS.id] } },
  };
}

describe('今日行程：清單', () => {
  it('新的一天：七件事都還沒做，照順序排', () => {
    const rows = todayRows(fresh(), NOW, O);
    expect(rows.map((r) => r.id)).toEqual([
      'signin',
      'pet',
      'gift',
      ...MINIGAMES.map((m) => m.id),
      'quest',
    ]);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
    for (const r of rows) {
      expect(r.done, r.id).toBe(false);
      // 橫幅放得下
      expect(r.title.length, r.id).toBeLessThanOrEqual(14);
    }
  });

  it('每一件各看各的進度', () => {
    const st = fresh();
    const done = allDone();
    expect(row({ ...st, signin: done.signin }, 'signin').done).toBe(true);
    expect(row({ ...st, bond: done.bond }, 'pet').done).toBe(true);
    expect(row({ ...st, mall: done.mall }, 'gift').done).toBe(true);
    for (const m of MINIGAMES) {
      expect(row({ ...st, [m.id]: done[m.id] }, m.id).done, m.id).toBe(true);
      expect(row(st, m.id).target).toBe(m.id);
    }
    expect(row({ ...st, daily: done.daily, quests: done.quests }, 'quest').done).toBe(true);
    // 只做一件，其他還是沒做
    expect(todayView({ ...st, signin: done.signin }, NOW, O).done).toBe(1);
  });

  it('昨天做的不算今天的', () => {
    const st = allDone();
    const tomorrow = NOW + 24 * HOUR;
    const v = todayView(st, tomorrow, O);
    expect(v.done).toBe(0);
    expect(v.complete).toBe(false);
  });

  it('05:00 才換日：凌晨 4 點還算前一天', () => {
    const st = allDone();
    // 台北 12-07 04:00
    expect(todayView(st, NOW + 16 * HOUR, O).complete).toBe(true);
    // 台北 12-07 05:00
    expect(todayView(st, NOW + 17 * HOUR, O).complete).toBe(false);
  });

  it('摸摸：夥伴好感度全滿、沒得摸也算做完', () => {
    const st = fresh();
    const points = Object.fromEntries(st.owned.map((id) => [id, 999_999]));
    expect(row({ ...st, bond: { ...st.bond, points } }, 'pet').done).toBe(true);
  });

  it('老鼠幫：解鎖了才列出來，打滿今天的波數才算做完', () => {
    const st = fresh();
    expect(ratVisible(st, NOW, O)).toBe(false);
    expect(todayRows(st, NOW, O).some((r) => r.id === 'rats')).toBe(false);
    // 找一份看得到老鼠幫的存檔：把主線全部打通
    const open: GameState = { ...st, cleared: REGIONS.flatMap((x) => x.stages.map((s) => s.id)) };
    expect(ratVisible(open, NOW, O)).toBe(true);
    const r = row(open, 'rats');
    expect(r.done).toBe(false);
    expect(r.title).toContain(`0／${RAT_RAID.dailyWins}`);
    expect(todayRows(open, NOW, O)).toHaveLength(8);
    const won: GameState = { ...open, rats: { ...open.rats, day: DAY, wins: RAT_RAID.dailyWins } };
    expect(row(won, 'rats').done).toBe(true);
  });
});

describe('今日行程：橫幅', () => {
  it('新手指引還沒帶完就不出現', () => {
    expect(todayVisible(fresh(), NOW, O)).toBe(false);
    expect(todayVisible({ ...fresh(), guide: guideDone }, NOW, O)).toBe(true);
  });

  it('橫幅寫下一件還沒做的', () => {
    const st = { ...fresh(), guide: guideDone };
    let v = todayView(st, NOW, O);
    expect(v.total).toBe(7);
    expect(todayLabel(v)).toBe('今日 0／7　到「獎勵」簽到');
    expect(todayAction(v)).toBe('前往 ›');
    v = todayView({ ...st, signin: allDone().signin }, NOW, O);
    expect(v.next!.id).toBe('pet');
    expect(todayLabel(v)).toBe('今日 1／7　摸摸主頁的夥伴');
    expect(todayAction(v)).toBe('怎麼做');
  });

  it('全部做完：橫幅變成領取', () => {
    const v = todayView(allDone(), NOW, O);
    expect(v.complete).toBe(true);
    expect(v.next).toBeNull();
    expect(v.claimed).toBe(false);
    expect(todayLabel(v)).toBe('今日行程完成！糧草 300・骨頭幣 20');
    expect(todayAction(v)).toBe('領取');
  });
});

describe('今日行程：領禮物', () => {
  it('還沒全部做完不能領', () => {
    const st = { ...allDone(), signin: fresh().signin };
    const r = claimToday(st, NOW, O);
    expect(r.ok).toBe(false);
    expect(r.state).toBe(st);
  });

  it('全部做完領一次，橫幅收起來，隔天再出現', () => {
    const st = allDone();
    const r = claimToday(st, NOW, O);
    expect(r.ok).toBe(true);
    expect(r.reward).toEqual(TODAY_REWARD);
    expect(r.state.resources.food).toBe(st.resources.food + TODAY_REWARD.food);
    expect(r.state.resources.bones).toBe(st.resources.bones + TODAY_REWARD.bones);
    expect(r.state.today.claimed).toBe(DAY);
    expect(todayClaimed(r.state, NOW, O)).toBe(true);
    expect(todayVisible(r.state, NOW, O)).toBe(false);
    // 再領一次沒有東西
    const again = claimToday(r.state, NOW, O);
    expect(again.ok).toBe(false);
    expect(again.state).toBe(r.state);
    // 隔天又出現，而且要重新做
    expect(todayVisible(r.state, NOW + 24 * HOUR, O)).toBe(true);
    expect(todayClaimed(r.state, NOW + 24 * HOUR, O)).toBe(false);
  });

  it('把手機時間調回昨天也不能再領一次', () => {
    const r = claimToday(allDone(), NOW, O);
    expect(todayClaimed(r.state, NOW - 24 * HOUR, O)).toBe(true);
  });

  it('領完的字', () => {
    expect(todayClaimText(TODAY_REWARD)).toContain('糧草 300・骨頭幣 20');
  });
});

describe('今日行程：存檔', () => {
  it('壞掉的欄位當成還沒領過', () => {
    expect(sanitizeToday(undefined)).toEqual({ claimed: '' });
    expect(sanitizeToday({ claimed: 5 })).toEqual({ claimed: '' });
    expect(sanitizeToday({ claimed: 'abc' })).toEqual({ claimed: '' });
    expect(sanitizeToday({ claimed: '2026-12-06' })).toEqual({ claimed: '2026-12-06' });
  });

  it('存了再讀回來還在；舊存檔沒有這個欄位照樣讀得進來', () => {
    const st = claimToday(allDone(), NOW, O).state;
    const back = deserialize(serialize(st, NOW), NOW);
    expect(back.state.today).toEqual({ claimed: DAY });
    const file = JSON.parse(serialize(fresh(), NOW));
    delete file.state.today;
    const old = deserialize(JSON.stringify(file), NOW);
    expect(old.status).toBe('ok');
    expect(old.state.today).toEqual({ claimed: '' });
  });
});

describe('今日行程：清單視窗的版面', () => {
  it.each([7, 8])('%i 列排成兩欄，不重疊、不超出視窗', (n) => {
    const L = todayPanelLayout(n);
    expect(L.rows).toHaveLength(n);
    expect(L.size.width).toBeLessThanOrEqual(844 - 40);
    expect(L.size.height).toBeLessThanOrEqual(390 - 20);
    L.rows.forEach((a, i) => {
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.x + a.width).toBeLessThanOrEqual(L.size.width);
      expect(a.y + a.height).toBeLessThanOrEqual(L.footY);
      // 「前往」在自己那一列裡面
      const g = L.go[i];
      expect(g.x).toBeGreaterThanOrEqual(a.x);
      expect(g.x + g.width).toBeLessThanOrEqual(a.x + a.width);
      L.rows.slice(i + 1).forEach((b) => {
        const apart =
          a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y;
        expect(apart).toBe(true);
      });
    });
    expect(Math.ceil(n / 2)).toBeLessThanOrEqual(TODAY_ROWS_PER_COL);
  });

  it('四列以內只排一欄', () => {
    const L = todayPanelLayout(3);
    expect(new Set(L.rows.map((r) => r.x)).size).toBe(1);
  });
});
