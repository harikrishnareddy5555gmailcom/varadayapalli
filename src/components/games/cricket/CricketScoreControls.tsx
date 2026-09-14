import React from 'react';
import { ChevronDown, Loader2, SlidersHorizontal } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { CricketScoreAction, CricketSetupState, GameRow, MemberRow, MutationState, SetCricketSetup, TeamRow } from './types';
import { parseVillageRules } from '@/types/villageGamesRules';

type Props = {
  game?: GameRow;
  canScores: boolean;
  isOngoing: boolean;
  scoreboardReady: boolean;
  waitingForBowlerChange: boolean;
  scoreActions: CricketScoreAction[];
  onAction: (action: CricketScoreAction) => void;
  onWicket: () => void;
  addScorePending: boolean;
  pendingScoreActionKey: string | null;
  cricketSetup: CricketSetupState;
  setCricketSetup: SetCricketSetup;
  teams: TeamRow[];
  getPlayingMembers: (teamId: string) => MemberRow[];
  getBowlingMembers: (teamId: string) => MemberRow[];
  saveCricketSetup: MutationState;
  swapBatters: MutationState;
  endInnings: MutationState;
  saveTarget: MutationState;
  onSaveSetup: () => void;
  onSwapBatters: () => void;
  onEndInnings: () => void;
  onSaveTarget: () => void;
  canEndInnings: boolean;
  inningsSwitchLabel: string;
  inningsSwitchHint: string;
  targetScoreInput: string;
  setTargetScoreInput: (value: string) => void;
  wicketDialog: boolean;
  setWicketDialog: (open: boolean) => void;
  wicketType: string;
  setWicketType: (value: string) => void;
  outPlayerId: string;
  setOutPlayerId: (value: string) => void;
  nextBatsmanId: string;
  setNextBatsmanId: (value: string) => void;
  confirmWicket: () => void;
  wicketTypes: string[];
  battingCandidates: MemberRow[];
  nextBatsmanCandidates: MemberRow[];
};

const selectStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 10,
  border: '1.5px solid hsl(var(--border))',
  background: 'hsl(var(--card))',
  color: 'hsl(var(--foreground))',
  fontSize: 14,
};

const MANUAL_EVENT_TYPES = [
  { value: 'run', label: 'Runs' },
  { value: 'four', label: 'Four' },
  { value: 'six', label: 'Six' },
  { value: 'wide', label: 'Wide' },
  { value: 'no_ball', label: 'No Ball' },
  { value: 'bye', label: 'Bye' },
  { value: 'leg_bye', label: 'Leg Bye' },
];

export function CricketScoreControls(props: Props) {
  const {
    canScores,
    isOngoing,
    scoreboardReady,
    waitingForBowlerChange,
    scoreActions,
    onAction,
    onWicket,
    addScorePending,
    pendingScoreActionKey,
    cricketSetup,
    setCricketSetup,
    teams,
    getPlayingMembers,
    getBowlingMembers,
    saveCricketSetup,
    swapBatters,
    endInnings,
    saveTarget,
    onSaveSetup,
    onSwapBatters,
    onEndInnings,
    onSaveTarget,
    canEndInnings,
    inningsSwitchLabel,
    inningsSwitchHint,
    targetScoreInput,
    setTargetScoreInput,
    wicketDialog,
    setWicketDialog,
    wicketType,
    setWicketType,
    outPlayerId,
    setOutPlayerId,
    nextBatsmanId,
    setNextBatsmanId,
    confirmWicket,
    wicketTypes,
    battingCandidates,
    nextBatsmanCandidates,
  } = props;

  const [manualType, setManualType] = React.useState('run');
  const [manualPoints, setManualPoints] = React.useState('');
  const [manualDescription, setManualDescription] = React.useState('');
  const [activeGroup, setActiveGroup] = React.useState<'runs' | 'extras'>('runs');
  const [showManualEntry, setShowManualEntry] = React.useState(false);

  // Validation States
  const [setupErrors, setSetupErrors] = React.useState<Record<string, string>>({});
  const [wicketErrors, setWicketErrors] = React.useState<Record<string, string>>({});

  if (!canScores || !isOngoing) return null;

  const villageRules = React.useMemo(() => parseVillageRules(props.game?.rules_summary), [props.game?.rules_summary]);
  const allowLegByes = villageRules.cricket?.allowLegByes ?? true;

  const runActions = scoreActions.filter(action => ['run', 'four', 'six'].includes(action.type));
  const extraActions = scoreActions.filter(action => {
    if (!['wide', 'no_ball', 'bye', 'leg_bye'].includes(action.type)) return false;
    if (action.type === 'leg_bye' && !allowLegByes) return false;
    return true;
  });
  const visibleActions = activeGroup === 'runs' ? runActions : extraActions;

  const addManualBall = () => {
    const rawPoints = Number(manualPoints);
    if (!Number.isFinite(rawPoints) || manualPoints.trim() === '') return;
    const selectedType = MANUAL_EVENT_TYPES.find(option => option.value === manualType);
    const fallbackDescription = selectedType ? selectedType.label : manualType.replace('_', ' ');
    const points = manualType === 'no_ball'
      ? rawPoints + 1
      : manualType === 'wide'
        ? Math.max(1, rawPoints)
        : rawPoints;
    const defaultDescription = manualType === 'no_ball'
      ? (rawPoints > 0 ? `No Ball +${rawPoints}` : 'No Ball')
      : `${fallbackDescription}${rawPoints > 0 ? ` +${rawPoints}` : ''}`;
    onAction({
      label: manualDescription.trim() || defaultDescription,
      points,
      type: manualType,
      color: '#e2e8f0',
    });
    setManualPoints('');
    setManualDescription('');
  };

  const isSoloBatting = !!villageRules.cricket?.lastManStanding || (battingCandidates.length <= 1);

  const handleSaveSetupClick = () => {
    const errors: Record<string, string> = {};
    if (!cricketSetup.batting_team_id) errors.batting_team_id = 'Batting team is required';
    if (!cricketSetup.bowling_team_id) errors.bowling_team_id = 'Bowling team is required';
    if (!cricketSetup.striker_member_id) errors.striker_member_id = 'Striker is required';
    if (!isSoloBatting && !cricketSetup.non_striker_member_id) errors.non_striker_member_id = 'Non-striker is required';
    if (!cricketSetup.bowler_member_id) errors.bowler_member_id = 'Bowler is required';

    setSetupErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }
    onSaveSetup();
  };

  const handleConfirmWicket = (e: React.MouseEvent) => {
    const errors: Record<string, string> = {};
    if (!outPlayerId) {
      errors.outPlayer = 'Player Out is required';
    }
    if (nextBatsmanCandidates.length > 0 && !nextBatsmanId) {
      errors.nextBatsman = 'Next Batsman is required';
    }

    setWicketErrors(errors);
    if (Object.keys(errors).length > 0) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    confirmWicket();
  };

  const handleWicketCancel = () => {
    setWicketErrors({});
    setWicketDialog(false);
  };

  return (
    <>
      <div style={{ borderRadius: 16, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))' }}>
        <div style={{ padding: '16px 18px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>Score Controls</h3>
            <div style={{ fontSize: 12, color: 'hsl(var(--muted-foreground))' }}>Tap once to update the live scoreboard instantly</div>
          </div>
          {!scoreboardReady && (
            <div style={{ padding: 12, borderRadius: 12, background: '#f59e0b15', border: '1px solid #f59e0b33', marginBottom: 14, fontSize: 13 }}>
              Set batting team, bowler, and current batsmen first.
            </div>
          )}
          {waitingForBowlerChange && (
            <div style={{ padding: 12, borderRadius: 12, background: '#dbeafe', border: '1px solid #93c5fd', marginBottom: 14, fontSize: 13, color: '#1d4ed8', fontWeight: 700 }}>
              Over completed. Select a new bowler before entering the next ball.
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
            {([
              ['runs', 'Runs'],
              ['extras', 'Extras'],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                onClick={() => setActiveGroup(value)}
                className="active:scale-95 transition-transform duration-100 cursor-pointer"
                style={{
                  minHeight: 42,
                  borderRadius: 10,
                  border: activeGroup === value ? '1.5px solid #2563eb' : '1px solid hsl(var(--border))',
                  background: activeGroup === value ? '#dbeafe' : 'hsl(var(--background))',
                  color: activeGroup === value ? '#1d4ed8' : 'hsl(var(--foreground))',
                  fontWeight: 900,
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(92px, 1fr))', gap: 8 }}>
            {visibleActions.map((action) => {
              const actionKey = `${action.type}:${action.points}`;
              const isPressed = pendingScoreActionKey === actionKey;
              return (
                <button
                  key={`${action.type}-${action.points}`}
                  onClick={() => onAction(action)}
                  disabled={!scoreboardReady || waitingForBowlerChange}
                  className="active:scale-95 transition-transform duration-100 cursor-pointer"
                  style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 48, padding: '12px 8px', borderRadius: 12, border: 'none', background: action.color, color: '#0f172a', fontWeight: 900, fontSize: 14, cursor: !scoreboardReady || waitingForBowlerChange ? 'not-allowed' : 'pointer', opacity: !scoreboardReady || waitingForBowlerChange ? 0.5 : 1 }}
                >
                  {isPressed && <Loader2 size={15} className="animate-spin" />}
                  {action.label}
                </button>
              );
            })}
            <button
              onClick={onWicket}
              disabled={!scoreboardReady || waitingForBowlerChange}
              className="active:scale-95 transition-transform duration-100 cursor-pointer"
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 48, padding: '12px 8px', borderRadius: 12, border: 'none', background: '#ef4444', color: '#fff', fontWeight: 900, fontSize: 14, cursor: !scoreboardReady || waitingForBowlerChange ? 'not-allowed' : 'pointer', opacity: !scoreboardReady || waitingForBowlerChange ? 0.5 : 1 }}
            >
              {pendingScoreActionKey === 'wicket:0' && <Loader2 size={15} className="animate-spin" />}
              Wicket
            </button>
          </div>

          <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid hsl(var(--border))' }}>
            <button
              onClick={() => setShowManualEntry(prev => !prev)}
              className="active:scale-98 transition-transform duration-100 cursor-pointer"
              style={{ width: '100%', minHeight: 42, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 12px', borderRadius: 10, border: '1px solid hsl(var(--border))', background: 'hsl(var(--background))', color: 'hsl(var(--foreground))', fontWeight: 900 }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><SlidersHorizontal size={16} /> Manual Ball Entry</span>
              <ChevronDown size={16} style={{ transform: showManualEntry ? 'rotate(180deg)' : undefined, transition: 'transform .15s' }} />
            </button>
            {showManualEntry && (
              <div style={{ marginTop: 10 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 1fr) minmax(90px, 0.7fr)', gap: 10 }}>
                  <Field label="Ball Type">
                    <select style={selectStyle} value={manualType} onChange={e => setManualType(e.target.value)}>
                      {MANUAL_EVENT_TYPES.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  </Field>
                  <Field label="Runs">
                    <input
                      type="number"
                      min="0"
                      value={manualPoints}
                      onChange={e => setManualPoints(e.target.value)}
                      style={selectStyle}
                    />
                  </Field>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(140px, 1fr) auto', gap: 10, marginTop: 10 }}>
                  <input
                    value={manualDescription}
                    onChange={e => setManualDescription(e.target.value)}
                    placeholder="Description"
                    style={selectStyle}
                  />
                  <button
                    onClick={addManualBall}
                    disabled={!scoreboardReady || waitingForBowlerChange || manualPoints.trim() === ''}
                    className="active:scale-95 transition-transform duration-100 cursor-pointer"
                    style={{ padding: '10px 16px', borderRadius: 10, border: 'none', background: '#0f172a', color: '#fff', fontWeight: 800, cursor: !scoreboardReady || waitingForBowlerChange || manualPoints.trim() === '' ? 'not-allowed' : 'pointer', opacity: !scoreboardReady || waitingForBowlerChange || manualPoints.trim() === '' ? 0.55 : 1 }}
                  >
                    Add
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div style={{ borderRadius: 16, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))' }}>
        <div style={{ padding: '16px 18px' }}>
          <h3 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 800 }}>Batsman And Bowler Management</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            <Field label="Batting Team">
              <select
                style={{
                  ...selectStyle,
                  borderColor: setupErrors.batting_team_id ? 'hsl(var(--destructive))' : undefined,
                  boxShadow: setupErrors.batting_team_id ? '0 0 0 1px hsl(var(--destructive))' : undefined,
                }}
                value={cricketSetup.batting_team_id}
                onChange={e => {
                  setCricketSetup(s => ({ ...s, batting_team_id: e.target.value }));
                  if (e.target.value) setSetupErrors(prev => ({ ...prev, batting_team_id: '' }));
                }}
              >
                <option value="">Select batting team</option>
                {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              {setupErrors.batting_team_id && <span style={{ fontSize: 11, color: 'hsl(var(--destructive))', fontWeight: 600 }}>{setupErrors.batting_team_id}</span>}
            </Field>
            <Field label="Bowling Team">
              <select
                style={{
                  ...selectStyle,
                  borderColor: setupErrors.bowling_team_id ? 'hsl(var(--destructive))' : undefined,
                  boxShadow: setupErrors.bowling_team_id ? '0 0 0 1px hsl(var(--destructive))' : undefined,
                }}
                value={cricketSetup.bowling_team_id}
                onChange={e => {
                  setCricketSetup(s => ({ ...s, bowling_team_id: e.target.value }));
                  if (e.target.value) setSetupErrors(prev => ({ ...prev, bowling_team_id: '' }));
                }}
              >
                <option value="">Select bowling team</option>
                {teams.filter(t => t.id !== cricketSetup.batting_team_id).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              {setupErrors.bowling_team_id && <span style={{ fontSize: 11, color: 'hsl(var(--destructive))', fontWeight: 600 }}>{setupErrors.bowling_team_id}</span>}
            </Field>
            <Field label="Striker">
              <select
                style={{
                  ...selectStyle,
                  borderColor: setupErrors.striker_member_id ? 'hsl(var(--destructive))' : undefined,
                  boxShadow: setupErrors.striker_member_id ? '0 0 0 1px hsl(var(--destructive))' : undefined,
                }}
                value={cricketSetup.striker_member_id}
                onChange={e => {
                  setCricketSetup(s => ({ ...s, striker_member_id: e.target.value }));
                  if (e.target.value) setSetupErrors(prev => ({ ...prev, striker_member_id: '' }));
                }}
              >
                <option value="">Select striker</option>
                {getPlayingMembers(cricketSetup.batting_team_id).map(m => <option key={m.id} value={m.id}>{m.member_name}</option>)}
              </select>
              {setupErrors.striker_member_id && <span style={{ fontSize: 11, color: 'hsl(var(--destructive))', fontWeight: 600 }}>{setupErrors.striker_member_id}</span>}
            </Field>
            <Field label="Non Striker">
              <select
                style={{
                  ...selectStyle,
                  borderColor: setupErrors.non_striker_member_id ? 'hsl(var(--destructive))' : undefined,
                  boxShadow: setupErrors.non_striker_member_id ? '0 0 0 1px hsl(var(--destructive))' : undefined,
                }}
                value={cricketSetup.non_striker_member_id}
                onChange={e => {
                  setCricketSetup(s => ({ ...s, non_striker_member_id: e.target.value }));
                  if (e.target.value) setSetupErrors(prev => ({ ...prev, non_striker_member_id: '' }));
                }}
              >
                <option value="">{isSoloBatting ? 'None / Solo Batting (Last Man Standing)' : 'Select non striker'}</option>
                {getPlayingMembers(cricketSetup.batting_team_id).filter(m => m.id !== cricketSetup.striker_member_id).map(m => <option key={m.id} value={m.id}>{m.member_name}</option>)}
              </select>
              {setupErrors.non_striker_member_id && <span style={{ fontSize: 11, color: 'hsl(var(--destructive))', fontWeight: 600 }}>{setupErrors.non_striker_member_id}</span>}
            </Field>
            <Field label="Current Bowler">
              <select
                style={{
                  ...selectStyle,
                  borderColor: setupErrors.bowler_member_id ? 'hsl(var(--destructive))' : undefined,
                  boxShadow: setupErrors.bowler_member_id ? '0 0 0 1px hsl(var(--destructive))' : undefined,
                }}
                value={cricketSetup.bowler_member_id}
                onChange={e => {
                  setCricketSetup(s => ({ ...s, bowler_member_id: e.target.value }));
                  if (e.target.value) setSetupErrors(prev => ({ ...prev, bowler_member_id: '' }));
                }}
              >
                <option value="">Select bowler</option>
                {getBowlingMembers(cricketSetup.bowling_team_id).map(m => <option key={m.id} value={m.id}>{m.member_name}</option>)}
              </select>
              {setupErrors.bowler_member_id && <span style={{ fontSize: 11, color: 'hsl(var(--destructive))', fontWeight: 600 }}>{setupErrors.bowler_member_id}</span>}
            </Field>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
            <button
              onClick={handleSaveSetupClick}
              disabled={saveCricketSetup.isPending}
              className="active:scale-95 transition-transform duration-100 cursor-pointer"
              style={{ padding: '10px 16px', borderRadius: 10, background: '#2563eb', color: '#fff', border: 'none', fontWeight: 800 }}
            >
              {saveCricketSetup.isPending ? 'Saving...' : 'Save Setup'}
            </button>
            <button
              onClick={onSwapBatters}
              disabled={swapBatters.isPending || !cricketSetup.striker_member_id || !cricketSetup.non_striker_member_id}
              className="active:scale-95 transition-transform duration-100 cursor-pointer"
              style={{ padding: '10px 16px', borderRadius: 10, background: 'hsl(var(--background))', color: 'hsl(var(--foreground))', border: '1px solid hsl(var(--border))', fontWeight: 800 }}
            >
              Swap Batters
            </button>
          </div>
          <div className="mt-3.5 p-3 rounded-xl bg-cyan-50 border border-cyan-200 dark:bg-cyan-950/20 dark:border-cyan-800/60">
            <div className="text-[13px] font-extrabold text-cyan-800 dark:text-cyan-400">{inningsSwitchHint}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 1fr) auto', gap: 10, marginTop: 10 }}>
              <input
                type="number"
                min="0"
                value={targetScoreInput}
                onChange={e => setTargetScoreInput(e.target.value)}
                placeholder="Target score"
                style={selectStyle}
              />
              <button
                onClick={onSaveTarget}
                disabled={saveTarget.isPending}
                className="active:scale-95 transition-transform duration-100 cursor-pointer text-sm font-extrabold px-3.5 py-2.5 rounded-lg bg-teal-700 text-white border-none disabled:opacity-55"
              >
                {saveTarget.isPending ? 'Saving...' : 'Save Target'}
              </button>
            </div>
            <button
              onClick={onEndInnings}
              disabled={!canEndInnings || endInnings.isPending}
              className="mt-2.5 w-full active:scale-95 transition-transform duration-100 cursor-pointer text-sm font-extrabold px-4 py-2.5 rounded-lg bg-cyan-600 text-white border-none disabled:opacity-55 disabled:cursor-not-allowed"
            >
              {endInnings.isPending ? 'Switching...' : inningsSwitchLabel}
            </button>
          </div>
        </div>
      </div>

      <AlertDialog open={wicketDialog} onOpenChange={(open) => !open && handleWicketCancel()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Record Wicket</AlertDialogTitle>
            <AlertDialogDescription>Select how the batter got out. Choose the next batsman only if one is available.</AlertDialogDescription>
          </AlertDialogHeader>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '8px 0' }}>
            <Field label="Wicket Type">
              <select style={selectStyle} value={wicketType} onChange={e => setWicketType(e.target.value)}>
                {wicketTypes.map(wt => <option key={wt} value={wt}>{wt.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}</option>)}
              </select>
            </Field>
            <Field label="Player Out">
              <select
                style={{
                  ...selectStyle,
                  borderColor: wicketErrors.outPlayer ? 'hsl(var(--destructive))' : undefined,
                  boxShadow: wicketErrors.outPlayer ? '0 0 0 1px hsl(var(--destructive))' : undefined,
                }}
                value={outPlayerId}
                onChange={e => {
                  setOutPlayerId(e.target.value);
                  if (e.target.value) setWicketErrors(prev => ({ ...prev, outPlayer: '' }));
                }}
              >
                <option value="">Select player</option>
                {battingCandidates.map(m => <option key={m.id} value={m.id}>{m.member_name}</option>)}
              </select>
              {wicketErrors.outPlayer && <span style={{ fontSize: 11, color: 'hsl(var(--destructive))', fontWeight: 600 }}>{wicketErrors.outPlayer}</span>}
            </Field>
            {nextBatsmanCandidates.length > 0 ? (
              <Field label="Next Batsman">
                <select
                  style={{
                    ...selectStyle,
                    borderColor: wicketErrors.nextBatsman ? 'hsl(var(--destructive))' : undefined,
                    boxShadow: wicketErrors.nextBatsman ? '0 0 0 1px hsl(var(--destructive))' : undefined,
                  }}
                  value={nextBatsmanId}
                  onChange={e => {
                    setNextBatsmanId(e.target.value);
                    if (e.target.value) setWicketErrors(prev => ({ ...prev, nextBatsman: '' }));
                  }}
                >
                  <option value="">Select next batsman</option>
                  {nextBatsmanCandidates.map(m => <option key={m.id} value={m.id}>{m.member_name}</option>)}
                </select>
                {wicketErrors.nextBatsman && <span style={{ fontSize: 11, color: 'hsl(var(--destructive))', fontWeight: 600 }}>{wicketErrors.nextBatsman}</span>}
              </Field>
            ) : (
              <div style={{ padding: 12, borderRadius: 12, background: '#fee2e2', border: '1px solid #fecaca', color: '#991b1b', fontSize: 13, fontWeight: 700 }}>
                Last wicket. No next batsman is available, so the innings can finish here.
              </div>
            )}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={handleWicketCancel}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmWicket} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Confirm Wicket
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label style={{ fontSize: 12, fontWeight: 700, color: 'hsl(var(--muted-foreground))', textTransform: 'uppercase', letterSpacing: '0.07em' }}>{label}</label>
      {children}
    </div>
  );
}
