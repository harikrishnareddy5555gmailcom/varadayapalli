import React from 'react';
import { Loader2 } from 'lucide-react';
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
import { CricketScoreAction, CricketSetupState, MemberRow, MutationState, SetCricketSetup, TeamRow } from './types';

type Props = {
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
  border: '1.5px solid var(--border)',
  background: 'var(--background)',
  fontSize: 14,
};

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

  if (!canScores || !isOngoing) return null;

  return (
    <>
      <div style={{ borderRadius: 16, border: '1px solid var(--border)', background: 'var(--card)' }}>
        <div style={{ padding: '16px 18px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>Score Controls</h3>
            <div style={{ fontSize: 12, color: 'var(--muted-foreground)' }}>Tap once to update the live scoreboard instantly</div>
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
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 10 }}>
            {scoreActions.map((action) => {
              const actionKey = `${action.type}:${action.points}`;
              const isPressed = pendingScoreActionKey === actionKey;
              return (
                <button
                  key={`${action.type}-${action.points}`}
                  onClick={() => onAction(action)}
                  disabled={addScorePending || !scoreboardReady || waitingForBowlerChange}
                  style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 50, padding: '14px 8px', borderRadius: 14, border: 'none', background: action.color, color: '#0f172a', fontWeight: 800, fontSize: 14, cursor: addScorePending ? 'wait' : 'pointer', opacity: !scoreboardReady || waitingForBowlerChange ? 0.5 : 1, transform: isPressed ? 'scale(0.98)' : undefined }}
                >
                  {isPressed && <Loader2 size={15} className="animate-spin" />}
                  {action.label}
                </button>
              );
            })}
            <button
              onClick={onWicket}
              disabled={addScorePending || !scoreboardReady || waitingForBowlerChange}
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 50, padding: '14px 8px', borderRadius: 14, border: 'none', background: '#ef4444', color: '#fff', fontWeight: 800, fontSize: 14, cursor: addScorePending ? 'wait' : 'pointer', opacity: !scoreboardReady || waitingForBowlerChange ? 0.5 : 1 }}
            >
              {pendingScoreActionKey === 'wicket:0' && <Loader2 size={15} className="animate-spin" />}
              Wicket
            </button>
          </div>
        </div>
      </div>

      <div style={{ borderRadius: 16, border: '1px solid var(--border)', background: 'var(--card)' }}>
        <div style={{ padding: '16px 18px' }}>
          <h3 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 800 }}>Batsman And Bowler Management</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
            <Field label="Batting Team">
              <select style={selectStyle} value={cricketSetup.batting_team_id} onChange={e => setCricketSetup(s => ({ ...s, batting_team_id: e.target.value }))}>
                <option value="">Select batting team</option>
                {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
            <Field label="Bowling Team">
              <select style={selectStyle} value={cricketSetup.bowling_team_id} onChange={e => setCricketSetup(s => ({ ...s, bowling_team_id: e.target.value }))}>
                <option value="">Select bowling team</option>
                {teams.filter(t => t.id !== cricketSetup.batting_team_id).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
            <Field label="Striker">
              <select style={selectStyle} value={cricketSetup.striker_member_id} onChange={e => setCricketSetup(s => ({ ...s, striker_member_id: e.target.value }))}>
                <option value="">Select striker</option>
                {getPlayingMembers(cricketSetup.batting_team_id).map(m => <option key={m.id} value={m.id}>{m.member_name}</option>)}
              </select>
            </Field>
            <Field label="Non Striker">
              <select style={selectStyle} value={cricketSetup.non_striker_member_id} onChange={e => setCricketSetup(s => ({ ...s, non_striker_member_id: e.target.value }))}>
                <option value="">Select non striker</option>
                {getPlayingMembers(cricketSetup.batting_team_id).filter(m => m.id !== cricketSetup.striker_member_id).map(m => <option key={m.id} value={m.id}>{m.member_name}</option>)}
              </select>
            </Field>
            <Field label="Current Bowler">
              <select style={selectStyle} value={cricketSetup.bowler_member_id} onChange={e => setCricketSetup(s => ({ ...s, bowler_member_id: e.target.value }))}>
                <option value="">Select bowler</option>
                {getBowlingMembers(cricketSetup.bowling_team_id).map(m => <option key={m.id} value={m.id}>{m.member_name}</option>)}
              </select>
            </Field>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
            <button onClick={onSaveSetup} disabled={saveCricketSetup.isPending} style={{ padding: '10px 16px', borderRadius: 10, background: '#2563eb', color: '#fff', border: 'none', fontWeight: 800, cursor: 'pointer' }}>
              {saveCricketSetup.isPending ? 'Saving...' : 'Save Setup'}
            </button>
            <button onClick={onSwapBatters} disabled={swapBatters.isPending || !cricketSetup.striker_member_id || !cricketSetup.non_striker_member_id} style={{ padding: '10px 16px', borderRadius: 10, background: 'var(--background)', color: 'var(--foreground)', border: '1px solid var(--border)', fontWeight: 800, cursor: 'pointer' }}>
              Swap Batters
            </button>
          </div>
          <div style={{ marginTop: 14, padding: 12, borderRadius: 12, background: '#ecfeff', border: '1px solid #67e8f9' }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: '#155e75' }}>{inningsSwitchHint}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 1fr) auto', gap: 10, marginTop: 10 }}>
              <input
                type="number"
                min="0"
                value={targetScoreInput}
                onChange={e => setTargetScoreInput(e.target.value)}
                placeholder="Target score"
                style={{ ...selectStyle, background: '#fff' }}
              />
              <button
                onClick={onSaveTarget}
                disabled={saveTarget.isPending}
                style={{ padding: '10px 14px', borderRadius: 10, background: '#0f766e', color: '#fff', border: 'none', fontWeight: 800, cursor: 'pointer', opacity: saveTarget.isPending ? 0.55 : 1 }}
              >
                {saveTarget.isPending ? 'Saving...' : 'Save Target'}
              </button>
            </div>
            <button
              onClick={onEndInnings}
              disabled={!canEndInnings || endInnings.isPending}
              style={{ marginTop: 10, padding: '10px 16px', borderRadius: 10, background: '#0891b2', color: '#fff', border: 'none', fontWeight: 800, cursor: 'pointer', opacity: !canEndInnings || endInnings.isPending ? 0.55 : 1 }}
            >
              {endInnings.isPending ? 'Switching...' : inningsSwitchLabel}
            </button>
          </div>
        </div>
      </div>

      <AlertDialog open={wicketDialog} onOpenChange={(open) => !open && setWicketDialog(false)}>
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
              <select style={selectStyle} value={outPlayerId} onChange={e => setOutPlayerId(e.target.value)}>
                <option value="">Select player</option>
                {battingCandidates.map(m => <option key={m.id} value={m.id}>{m.member_name}</option>)}
              </select>
            </Field>
            {nextBatsmanCandidates.length > 0 ? (
              <Field label="Next Batsman">
                <select style={selectStyle} value={nextBatsmanId} onChange={e => setNextBatsmanId(e.target.value)}>
                  <option value="">Select next batsman</option>
                  {nextBatsmanCandidates.map(m => <option key={m.id} value={m.id}>{m.member_name}</option>)}
                </select>
              </Field>
            ) : (
              <div style={{ padding: 12, borderRadius: 12, background: '#fee2e2', border: '1px solid #fecaca', color: '#991b1b', fontSize: 13, fontWeight: 700 }}>
                Last wicket. No next batsman is available, so the innings can finish here.
              </div>
            )}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmWicket} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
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
      <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted-foreground)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>{label}</label>
      {children}
    </div>
  );
}
