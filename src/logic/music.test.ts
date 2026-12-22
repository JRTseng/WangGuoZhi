import { describe, expect, it } from 'vitest';
import {
  TRACKS,
  eventsBetween,
  musicForScene,
  noteFreq,
  parseScore,
  scoreBeats,
  trackEvents,
  trackSeconds,
  type NoteEvent,
} from './music';

describe('noteFreq', () => {
  it('A4 是 440Hz，高八度加倍', () => {
    expect(noteFreq('A4')).toBeCloseTo(440);
    expect(noteFreq('A5')).toBeCloseTo(880);
    expect(noteFreq('C4')).toBeCloseTo(261.63, 1);
  });

  it('升降記號', () => {
    expect(noteFreq('F#4')).toBeCloseTo(369.99, 1);
    expect(noteFreq('Bb3')).toBeCloseTo(noteFreq('A#3')!);
  });

  it('看不懂的音名回傳 null', () => {
    expect(noteFreq('H4')).toBeNull();
    expect(noteFreq('A')).toBeNull();
  });
});

describe('parseScore', () => {
  it('音、休止符、打擊樂、和弦與小節線', () => {
    const notes = parseScore('D4 | -:0.5 x:0.5 D3+A3:2');
    expect(notes.map((n) => [n.beat, n.beats, n.freqs.length])).toEqual([
      [0, 1, 1],
      [1, 0.5, 0],
      [1.5, 0.5, 1],
      [2, 2, 2],
    ]);
    expect(notes[2].freqs).toEqual([0]);
    expect(scoreBeats('D4 | -:0.5 x:0.5 D3+A3:2')).toBe(4);
  });

  it('寫錯就丟錯誤', () => {
    expect(() => parseScore('Z9')).toThrow();
    expect(() => parseScore('D4:0')).toThrow();
  });
});

describe('六首曲子', () => {
  for (const track of Object.values(TRACKS)) {
    it(`〈${track.name}〉每個聲部都剛好 ${track.beats} 拍`, () => {
      for (const part of track.parts) {
        expect(scoreBeats(part.score), part.voice).toBeCloseTo(track.beats);
      }
    });

    it(`〈${track.name}〉攤開後照時間排好，都落在一輪之內`, () => {
      const events = trackEvents(track);
      const loop = trackSeconds(track);
      expect(events.length).toBeGreaterThan(50);
      events.forEach((e, i) => {
        expect(e.t).toBeGreaterThanOrEqual(0);
        expect(e.t).toBeLessThan(loop);
        expect(e.gain).toBeGreaterThan(0);
        expect(e.gain).toBeLessThanOrEqual(1);
        if (i > 0) expect(e.t).toBeGreaterThanOrEqual(events[i - 1].t);
      });
    });
  }

  it('循環長度：短到不佔記憶體，長到不會一直聽到重複', () => {
    expect(trackSeconds(TRACKS.lobby)).toBeCloseTo(45.71, 1);
    expect(trackSeconds(TRACKS.battle)).toBeCloseTo(25.6, 1);
    expect(trackSeconds(TRACKS.boss)).toBeCloseTo(29.09, 1);
    expect(trackSeconds(TRACKS.home)).toBeCloseTo(30, 1);
    expect(trackSeconds(TRACKS.play)).toBeCloseTo(30.48, 1);
    expect(trackSeconds(TRACKS.tower)).toBeCloseTo(35.56, 1);
  });

  it('和弦的音各自小聲一點', () => {
    const pad = trackEvents(TRACKS.lobby).filter((e) => e.voice === 'pad');
    const part = TRACKS.lobby.parts.find((p) => p.voice === 'pad')!;
    expect(pad[0].gain).toBeCloseTo(part.gain / Math.sqrt(3));
  });
});

describe('〈小窩搖籃〉（T067）', () => {
  const home = TRACKS.home;

  it('三拍子、十六個小節，沒有鼓和梆子，比主頁那首安靜', () => {
    expect(home.beats).toBe(48);
    const voices = home.parts.map((p) => p.voice);
    expect(voices).toContain('bell');
    expect(voices).not.toContain('drum');
    expect(voices).not.toContain('clack');
  });

  it('低音每個小節第一拍落一次，後兩拍輕輕撥', () => {
    const beat = 60 / home.bpm;
    const events = trackEvents(home);
    const bass = events.filter((e) => e.voice === 'bass');
    expect(bass).toHaveLength(16);
    bass.forEach((e, i) => expect(e.t).toBeCloseTo(i * 3 * beat));
    const pluck = events.filter((e) => e.voice === 'pluck');
    expect(pluck).toHaveLength(16 * 2 * 2);
    for (const e of pluck) expect((e.t / beat) % 3).toBeGreaterThan(0.5);
  });

  it('主旋律只用 G 宮五聲（G A B D E），最後回到 G', () => {
    const part = home.parts.find((p) => p.voice === 'bell')!;
    const names = part.score.split(/\s+/).filter((t) => t && t !== '|');
    for (const n of names) expect(n).toMatch(/^[GABDE]\d(:[\d.]+)?$/);
    expect(names[names.length - 1]).toBe('G4:3');
  });
});

describe('〈草地追追〉（T068）', () => {
  const play = TRACKS.play;

  it('四拍子、十六個小節，比戰鬥慢、比主頁快，沒有大鼓', () => {
    expect(play.beats).toBe(64);
    expect(play.bpm).toBeGreaterThan(TRACKS.lobby.bpm);
    expect(play.bpm).toBeLessThan(TRACKS.boss.bpm);
    const voices = play.parts.map((p) => p.voice);
    expect(voices).toContain('clack');
    expect(voices).not.toContain('drum');
  });

  it('低音每個小節第一拍都踩一下，伴奏撥在第二、四拍', () => {
    const beat = 60 / play.bpm;
    const events = trackEvents(play);
    const bass = events.filter((e) => e.voice === 'bass');
    expect(bass).toHaveLength(16 * 3);
    for (let bar = 0; bar < 16; bar++) {
      expect(bass.some((e) => Math.abs(e.t - bar * 4 * beat) < 1e-6)).toBe(true);
    }
    const comp = play.parts.filter((p) => p.voice === 'pluck')[1];
    for (const n of parseScore(comp.score).filter((x) => x.freqs.length > 0)) {
      expect(n.beat % 2).toBe(1);
    }
  });

  it('主旋律只用 C 宮五聲（C D E G A），最後回到 C', () => {
    const part = play.parts.find((p) => p.voice === 'pluck')!;
    const names = part.score.split(/\s+/).filter((t) => t && t !== '|' && !t.startsWith('-'));
    for (const n of names) expect(n).toMatch(/^[CDEGA]\d(:[\d.]+)?$/);
    expect(names[names.length - 1]).toBe('C5');
  });
});

describe('〈登天謠〉（T069）', () => {
  const tower = TRACKS.tower;

  it('四拍子、十六個小節，比主頁快、比小遊戲慢，沒有大鼓', () => {
    expect(tower.beats).toBe(64);
    expect(tower.bpm).toBeGreaterThan(TRACKS.lobby.bpm);
    expect(tower.bpm).toBeLessThan(TRACKS.play.bpm);
    const voices = tower.parts.map((p) => p.voice);
    expect(voices).toContain('flute');
    expect(voices).not.toContain('drum');
  });

  it('每小節後兩拍撥弦由低往高爬四個音，低音每小節第一拍都踩', () => {
    const beat = 60 / tower.bpm;
    const events = trackEvents(tower);
    const climb = events.filter((e) => e.voice === 'pluck');
    expect(climb).toHaveLength(16 * 4);
    for (let bar = 0; bar < 16; bar++) {
      const four = climb.slice(bar * 4, bar * 4 + 4);
      expect(four[0].t).toBeCloseTo((bar * 4 + 2) * beat);
      for (let i = 1; i < 4; i++) expect(four[i].freq).toBeGreaterThan(four[i - 1].freq);
    }
    const bass = events.filter((e) => e.voice === 'bass');
    for (let bar = 0; bar < 16; bar++) {
      expect(bass.some((e) => Math.abs(e.t - bar * 4 * beat) < 1e-6)).toBe(true);
    }
  });

  it('主旋律只用 D 羽五聲（D F G A C），最後停在 D，後半段比前半段高', () => {
    const part = tower.parts.find((p) => p.voice === 'flute')!;
    const names = part.score.split(/\s+/).filter((t) => t && t !== '|' && !t.startsWith('-'));
    for (const n of names) expect(n).toMatch(/^[DFGAC]\d(:[\d.]+)?$/);
    expect(names[names.length - 1]).toBe('D5:4');
    const notes = parseScore(part.score).filter((n) => n.freqs.length > 0);
    const top = (from: number, to: number) =>
      Math.max(...notes.filter((n) => n.beat >= from && n.beat < to).map((n) => n.freqs[0]));
    expect(top(32, 64)).toBeGreaterThan(top(0, 32));
  });
});

describe('eventsBetween', () => {
  const ev = (t: number): NoteEvent => ({ t, dur: 0.1, freq: 440, voice: 'pluck', gain: 0.5 });
  const events = [ev(0), ev(1), ev(3)];

  it('只取這段時間內的音，含頭不含尾', () => {
    expect(eventsBetween(events, 4, 0, 1).map((e) => e.t)).toEqual([0]);
    expect(eventsBetween(events, 4, 1, 3).map((e) => e.t)).toEqual([1]);
  });

  it('跨過循環接縫會接上下一輪', () => {
    expect(eventsBetween(events, 4, 2.5, 5.5).map((e) => e.t)).toEqual([3, 4, 5]);
    expect(eventsBetween(events, 4, 8, 9).map((e) => e.t)).toEqual([8]);
  });

  it('一段一段接著排，每個音剛好排到一次', () => {
    const got: number[] = [];
    for (let from = 0; from < 12; from += 0.25) {
      got.push(...eventsBetween(events, 4, from, from + 0.25).map((e) => e.t));
    }
    expect(got).toEqual([0, 1, 3, 4, 5, 7, 8, 9, 11]);
  });

  it('空的區間或不合理的長度回傳空陣列', () => {
    expect(eventsBetween(events, 4, 2, 2)).toEqual([]);
    expect(eventsBetween(events, 0, 0, 5)).toEqual([]);
  });
});

describe('musicForScene', () => {
  it('對手有頭目的戰鬥播頭目曲，其他畫面不受影響', () => {
    expect(musicForScene('BattleScene', true)).toBe('boss');
    expect(musicForScene('BattleScene', false)).toBe('battle');
    expect(musicForScene('LobbyScene', true)).toBe('lobby');
    expect(musicForScene('BootScene', true)).toBeNull();
  });

  it('「我的家」播自己那首（T067）', () => {
    expect(musicForScene('HomeScene')).toBe('home');
    expect(musicForScene('HomeScene', true)).toBe('home');
  });

  it('三個小遊戲播小遊戲那首（T068），訓練場本身還是主頁那首', () => {
    expect(musicForScene('FrisbeeScene')).toBe('play');
    expect(musicForScene('DigScene')).toBe('play');
    expect(musicForScene('MatchScene', true)).toBe('play');
    expect(musicForScene('TrainingScene')).toBe('lobby');
  });

  it('登天塔與進塔前選隊伍播登天塔那首（T069），進塔打頭目換頭目曲', () => {
    expect(musicForScene('TowerScene')).toBe('tower');
    expect(musicForScene('ExpeditionScene', false, true)).toBe('tower');
    expect(musicForScene('ExpeditionScene')).toBe('lobby');
    expect(musicForScene('BattleScene', true, true)).toBe('boss');
    expect(musicForScene('LobbyScene', false, true)).toBe('lobby');
  });

  it('戰鬥畫面播戰鬥曲，其他畫面播主頁那首，開機畫面不播', () => {
    expect(musicForScene('BattleScene')).toBe('battle');
    expect(musicForScene('LobbyScene')).toBe('lobby');
    expect(musicForScene('CampaignScene')).toBe('lobby');
    expect(musicForScene('BootScene')).toBeNull();
  });
});
