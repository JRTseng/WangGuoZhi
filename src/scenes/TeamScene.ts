import { bondView, whisperView } from '../logic/bond';
import Phaser from 'phaser';
import { COLORS } from '../config';
import { rosterOf, type DogData } from '../data/dogs';
import { playerFaction } from '../logic/faction';
import { TEAM_SIZE } from '../logic/expedition';
import { dogStats } from '../logic/leveling';
import { autoFillTeam, placeDog, setLobbyDog, teamPower, toggleTeamMember } from '../logic/team';
import { teamLook, teamVeil } from '../logic/teamLook';
import { presetSizes, switchTeam } from '../logic/teams';
import { getState, setState } from '../state/store';
import { DogInfoPanel } from './components/DogInfoPanel';
import { headLook } from './components/headLook';
import { DogPicker } from './components/DogPicker';
import { layTeamBackdrop, thinFloor } from './components/teamBackdrop';
import { drawHeader, patchDebug, resetDebug, viewOf } from './ui';

const BAR = 56;

/**
 * 組隊編排（T015 改版）：
 * - 上方（橫式在左側）3×3 陣型九宮格：從卡片格把狗拖上去就上陣，格子之間拖曳換位置，點一下移出
 * - 篩選列（定位、狀態）與排序，預設全部、戰力高到低
 * - 下方可捲動的卡片格，列出官方已釋放的全部狗狗；沒擁有的用暗色顯示
 * - 點狗狗開資訊面板：加入／移出隊伍、設為主頁角色
 * - 一鍵「自動編隊」：換成可出征裡戰力最高的 5 隻，並照定位排好前中後排
 */
export class TeamScene extends Phaser.Scene {
  private picker!: DogPicker;
  private panel: DogInfoPanel | null = null;
  private panelDogId: string | null = null;

  constructor() {
    super('TeamScene');
  }

  create(): void {
    this.panel = null;
    this.panelDogId = null;
    resetDebug(this);
    const { w, h, landscape } = viewOf(this);
    const floor = this.add.rectangle(0, 0, w, h, COLORS.background).setOrigin(0, 0);
    const back = drawHeader(this, '組隊編排', () => this.scene.start('LobbyScene'));
    patchDebug({ backButton: back });
    this.picker = new DogPicker(this, {
      mode: 'team',
      top: BAR + 6,
      bottom: h - (landscape ? 12 : 16),
      dogs: () => rosterOf(playerFaction(getState()), getState().owned),
      selected: () => getState().team,
      title: () => {
        const st = getState();
        return `隊伍 ${st.team.length}/${TEAM_SIZE}・戰力 ${teamPower(st, st.team)}`;
      },
      teams: {
        index: () => getState().teamIndex,
        sizes: () => presetSizes(getState()),
        onSwitch: (i) => {
          setState(switchTeam(getState(), i));
          this.picker.render();
        },
      },
      onSlotTap: (id) => {
        setState(toggleTeamMember(getState(), id));
        this.picker.render();
      },
      onCellTap: (dog) => this.openPanel(dog),
      onCellHold: (dog) => this.openPanel(dog),
      onAuto: () => {
        setState(autoFillTeam(getState()));
        this.picker.render();
      },
      onPlace: (id, row, lane) => {
        const st = getState();
        const r = placeDog(st, st.team, id, row, lane);
        if (!r.error) setState({ ...r.state, team: r.team });
        return r.error;
      },
      locked: () => !!this.panel,
      onUpdate: () => this.publish(),
    });
    this.picker.render();
    // 3D 背景（T085）：點兵場鋪在最底下，原本那層米色變薄、九宮格變半透明，看得到每一格後面的草蓆
    // 直式的九宮格排法不一樣，不鋪
    if (!landscape) return;
    const theme = getState().backgroundId;
    layTeamBackdrop(this, theme, 'team', (fade) =>
      thinFloor(this, floor, teamVeil(teamLook(theme).night), fade, () =>
        this.picker.setGlass(true),
      ),
    );
  }

  private publish(): void {
    const st = getState();
    const p = this.picker.debug();
    patchDebug({
      picker: p,
      team: {
        slots: p.slots,
        dogs: p.cells.map(({ selected, ...c }) => ({ ...c, inTeam: selected })),
        owned: st.owned.length,
        panel: this.panelDogId,
        panelStats: this.panel?.stats ?? null,
        panelButtons: this.panel?.buttons ?? null,
        panelSkills: this.panel?.skills ?? null,
        lobbyDogId: st.lobbyDogId,
      },
    });
  }

  private openPanel(d: DogData): void {
    if (this.panel) return;
    const show = () => {
      this.panel?.destroy();
      const st = getState();
      this.panelDogId = d.id;
      this.panel = new DogInfoPanel(this, d, {
        stats: dogStats(st, d),
        owned: st.owned.includes(d.id),
        inTeam: st.team.includes(d.id),
        teamFull: st.team.length >= TEAM_SIZE,
        boarding: st.boarding.some((b) => b.dogId === d.id),
        isLobby: st.lobbyDogId === d.id,
        look: headLook(st, d.id),
        bond: bondView(st, d.id),
        whispers: whisperView(st, d.id),
        onToggleTeam: () => {
          setState(toggleTeamMember(getState(), d.id));
          show();
        },
        onSetLobby: () => {
          setState(setLobbyDog(getState(), d.id));
          show();
        },
        onGear: () => this.scene.start('GearScene', { dogId: d.id, back: 'TeamScene' }),
        onClose: () => this.closePanel(),
      });
      this.picker.render();
    };
    show();
  }

  private closePanel(): void {
    this.panel?.destroy();
    this.panel = null;
    this.panelDogId = null;
    this.picker.render();
  }
}
