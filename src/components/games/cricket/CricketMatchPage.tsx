import React from 'react';
import { Share2, Sun, Award, Calculator, Cloud, CloudRain, Wind, Droplets, RefreshCw } from 'lucide-react';
import { useWeather } from '../../../hooks/useWeather';
import { toast } from 'sonner';
import { CricketBattingPanel } from './CricketBattingPanel';
import { CricketBallEditor } from './CricketBallEditor';
import { CricketBowlingPanel } from './CricketBowlingPanel';
import { CricketCommentary } from './CricketCommentary';
import { CricketMatchResult } from './CricketMatchResult';
import { CricketOverHistory } from './CricketOverHistory';
import { CricketScoreboard } from './CricketScoreboard';
import { CricketScoreControls } from './CricketScoreControls';
import {
  CommentaryRow,
  CricketBallView,
  CricketBallEditDraft,
  CricketOverHistoryRow,
  CricketPlayerStatsRow,
  CricketScoreAction,
  CricketSetupState,
  CricketTeamScoreSummary,
  GameRow,
  MemberRow,
  MutationState,
  SetCricketSetup,
  TeamRow,
  VillageMember,
} from './types';

type Props = {
  game: GameRow;
  teams: TeamRow[];
  battingTeam: TeamRow | null;
  bowlingTeam: TeamRow | null;
  inningsRuns: number;
  inningsWickets: number;
  inningsOvers: string;
  runRate: string;
  timerLabel: string | null;
  teamSummaries: CricketTeamScoreSummary[];
  tieStatus: string | null;
  striker: MemberRow | null;
  nonStriker: MemberRow | null;
  strikerStats: CricketPlayerStatsRow | null;
  nonStrikerStats: CricketPlayerStatsRow | null;
  currentBowler: MemberRow | null;
  bowlerStats: CricketPlayerStatsRow | null;
  members: MemberRow[];
  playerStats: CricketPlayerStatsRow[];
  bowlerHistoryRows: Array<{ over: string; bowlerName: string }>;
  formatOversFromBalls: (balls: number) => string;
  overProgressView: CricketBallView[];
  recentBallViews: CricketBallView[];
  overHistoryRows: CricketOverHistoryRow[];
  canEditBalls: boolean;
  onBallClick: (ball: CricketBallView) => void;
  ballEditorOpen: boolean;
  onBallEditorOpenChange: (open: boolean) => void;
  ballEditDraft: CricketBallEditDraft | null;
  onBallEditDraftChange: (draft: CricketBallEditDraft) => void;
  onSaveBallEdit: () => void;
  saveBallEditPending: boolean;
  canScores: boolean;
  canCommentary: boolean;
  scoreboardReady: boolean;
  waitingForBowlerChange: boolean;
  scoreActionsCricket: CricketScoreAction[];
  onAction: (action: CricketScoreAction) => void;
  onWicket: () => void;
  addScorePending: boolean;
  pendingScoreActionKey: string | null;
  cricketSetup: CricketSetupState;
  setCricketSetup: SetCricketSetup;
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
  commentaryText: string;
  setCommentaryText: (value: string) => void;
  postCommentaryPending: boolean;
  onPostCommentary: () => void;
  commentary: CommentaryRow[];
  villageMembers: VillageMember[];
  resultWinner: TeamRow | null;
  winnerScore: number;
  winnerWickets: number;
  lastWicketLabel: string | null;
};

export function CricketMatchPage(props: Props) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <CricketScoreboard
        game={props.game}
        teams={props.teams}
        battingTeam={props.battingTeam}
        bowlingTeam={props.bowlingTeam}
        inningsRuns={props.inningsRuns}
        inningsWickets={props.inningsWickets}
        inningsOvers={props.inningsOvers}
        runRate={props.runRate}
        timerLabel={props.timerLabel}
        striker={props.striker}
        nonStriker={props.nonStriker}
        strikerStats={props.strikerStats}
        nonStrikerStats={props.nonStrikerStats}
        currentBowler={props.currentBowler}
        bowlerStats={props.bowlerStats}
        teamSummaries={props.teamSummaries}
        tieStatus={props.tieStatus}
      />

      <CricketScoreControls
        game={props.game}
        canScores={props.canScores}
        isOngoing={props.game.status === 'ongoing'}
        scoreboardReady={props.scoreboardReady}
        waitingForBowlerChange={props.waitingForBowlerChange}
        scoreActions={props.scoreActionsCricket}
        onAction={props.onAction}
        onWicket={props.onWicket}
        addScorePending={props.addScorePending}
        pendingScoreActionKey={props.pendingScoreActionKey}
        cricketSetup={props.cricketSetup}
        setCricketSetup={props.setCricketSetup}
        teams={props.teams}
        getPlayingMembers={props.getPlayingMembers}
        getBowlingMembers={props.getBowlingMembers}
        saveCricketSetup={props.saveCricketSetup}
        swapBatters={props.swapBatters}
        endInnings={props.endInnings}
        saveTarget={props.saveTarget}
        onSaveSetup={props.onSaveSetup}
        onSwapBatters={props.onSwapBatters}
        onEndInnings={props.onEndInnings}
        onSaveTarget={props.onSaveTarget}
        canEndInnings={props.canEndInnings}
        inningsSwitchLabel={props.inningsSwitchLabel}
        inningsSwitchHint={props.inningsSwitchHint}
        targetScoreInput={props.targetScoreInput}
        setTargetScoreInput={props.setTargetScoreInput}
        wicketDialog={props.wicketDialog}
        setWicketDialog={props.setWicketDialog}
        wicketType={props.wicketType}
        setWicketType={props.setWicketType}
        outPlayerId={props.outPlayerId}
        setOutPlayerId={props.setOutPlayerId}
        nextBatsmanId={props.nextBatsmanId}
        setNextBatsmanId={props.setNextBatsmanId}
        confirmWicket={props.confirmWicket}
        wicketTypes={props.wicketTypes}
        battingCandidates={props.battingCandidates}
        nextBatsmanCandidates={props.nextBatsmanCandidates}
      />

      <CricketMatchUtilities
        game={props.game}
        teams={props.teams}
        battingTeam={props.battingTeam}
        inningsRuns={props.inningsRuns}
        inningsOvers={props.inningsOvers}
        runRate={props.runRate}
        teamSummaries={props.teamSummaries}
        resultWinner={props.resultWinner}
        playerStats={props.playerStats}
        members={props.members}
        recentBallViews={props.recentBallViews}
        formatOversFromBalls={props.formatOversFromBalls}
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
        <CricketBattingPanel
          striker={props.striker}
          nonStriker={props.nonStriker}
          strikerStats={props.strikerStats}
          nonStrikerStats={props.nonStrikerStats}
        />
        <CricketBowlingPanel
          currentBowler={props.currentBowler}
          bowlerStats={props.bowlerStats}
          bowlerHistoryRows={props.bowlerHistoryRows}
          formatOversFromBalls={props.formatOversFromBalls}
        />
      </div>

      <CricketFullScoreDetails
        teams={props.teams}
        members={props.members}
        playerStats={props.playerStats}
        formatOversFromBalls={props.formatOversFromBalls}
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
        <CricketOverHistory
          overProgress={props.overProgressView}
          recentBallViews={props.recentBallViews}
          overHistoryRows={props.overHistoryRows}
          canEditBalls={props.canEditBalls}
          onBallClick={props.onBallClick}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
        <CricketCommentary
          canCommentary={props.canCommentary}
          commentaryText={props.commentaryText}
          setCommentaryText={props.setCommentaryText}
          postPending={props.postCommentaryPending}
          onPost={props.onPostCommentary}
          commentary={props.commentary}
          villageMembers={props.villageMembers}
        />
        <CricketMatchResult
          status={props.game.status}
          resultWinner={props.resultWinner}
          winnerScore={props.winnerScore}
          winnerWickets={props.winnerWickets}
          lastWicketLabel={props.lastWicketLabel}
        />
      </div>

      <CricketBallEditor
        open={props.ballEditorOpen}
        onOpenChange={props.onBallEditorOpenChange}
        draft={props.ballEditDraft}
        onDraftChange={props.onBallEditDraftChange}
        onSave={props.onSaveBallEdit}
        isSaving={props.saveBallEditPending}
      />
    </div>
  );
}

function CricketMatchUtilities({
  game,
  teams,
  battingTeam,
  inningsRuns,
  inningsOvers,
  runRate,
  teamSummaries,
  resultWinner,
  playerStats,
  members,
  recentBallViews,
  formatOversFromBalls,
}: {
  game: GameRow;
  teams: TeamRow[];
  battingTeam: TeamRow | null;
  inningsRuns: number;
  inningsOvers: string;
  runRate: string;
  teamSummaries: any[];
  resultWinner: TeamRow | null;
  playerStats: CricketPlayerStatsRow[];
  members: MemberRow[];
  recentBallViews: any[];
  formatOversFromBalls: (balls: number) => string;
}) {
  const shareScore = () => {
    let text = `🏏 ${game.title}\n`;
    if (game.venue) text += `📍 Venue: ${game.venue}\n`;
    
    teamSummaries.forEach(t => {
      text += `${t.isBatting ? '🏏 ' : '🛡️ '}${t.teamName}: ${t.runs}/${t.wickets} (${t.overs} ov)\n`;
    });

    if (game.target_score && battingTeam) {
      const parts = inningsOvers.split('.');
      const oversBowled = Number(parts[0]) || 0;
      const ballsInOver = Number(parts[1]) || 0;
      const ballsBowled = (oversBowled * 6) + ballsInOver;
      const totalBalls = (game.overs_limit ?? 20) * 6;
      const ballsRemaining = Math.max(0, totalBalls - ballsBowled);
      const runsNeeded = Math.max(0, game.target_score - inningsRuns);
      if (runsNeeded > 0 && ballsRemaining > 0) {
        text += `👉 ${battingTeam.name} needs ${runsNeeded} runs in ${ballsRemaining} balls (RRR: ${((runsNeeded) / (ballsRemaining / 6)).toFixed(2)})\n`;
      }
    }
    
    if (game.status === 'completed') {
      text += `🏆 Match Completed!`;
      if (resultWinner) text += ` Winner: ${resultWinner.name}`;
      else text += ` Match Tied!`;
    } else {
      text += `⚡ Live on Village Connect!`;
    }

    navigator.clipboard.writeText(text);
    toast.success('Match summary copied!');
  };

  const hasTarget = !!game.target_score && game.status === 'ongoing' && battingTeam;
  let runsNeeded = 0;
  let ballsRemaining = 0;
  let rrr = '0.00';
  let projScore = '0';

  if (battingTeam) {
    const parts = inningsOvers.split('.');
    const oversBowled = Number(parts[0]) || 0;
    const ballsInOver = Number(parts[1]) || 0;
    const ballsBowled = (oversBowled * 6) + ballsInOver;
    const crrNum = Number(runRate) || 0;
    
    if (game.overs_limit) {
      const totalBalls = game.overs_limit * 6;
      ballsRemaining = Math.max(0, totalBalls - ballsBowled);
      projScore = Math.round(crrNum * game.overs_limit).toString();
    }
    
    if (game.target_score) {
      runsNeeded = Math.max(0, game.target_score - inningsRuns);
      rrr = ballsRemaining > 0 ? ((runsNeeded) / (ballsRemaining / 6)).toFixed(2) : 'N/A';
    }
  }

  // Weather Hook
  const { weather, loading: weatherLoading, refresh: refreshWeather } = useWeather(game.venue ?? '');
  const [pitchVal, setPitchVal] = React.useState(() => localStorage.getItem(`pitch_cricket_${game.id}`) || 'Dry Grass (Hard)');

  React.useEffect(() => {
    const handleStorage = () => {
      setPitchVal(localStorage.getItem(`pitch_cricket_${game.id}`) || 'Dry Grass (Hard)');
    };
    window.addEventListener('storage', handleStorage);
    const interval = setInterval(handleStorage, 2000);
    return () => {
      window.removeEventListener('storage', handleStorage);
      clearInterval(interval);
    };
  }, [game.id]);

  // Performance optimized MVP selector
  const mvps = React.useMemo(() => {
    return [...playerStats]
      .map(stat => {
        const member = members.find(m => m.id === stat.member_id);
        const team = teams.find(t => t.id === stat.team_id);
        return {
          name: member?.member_name ?? 'Unknown Player',
          teamName: team?.name ?? '',
          color: team?.color_tag ?? '#64748b',
          runs: stat.runs_scored ?? 0,
          wickets: stat.wickets_taken ?? 0,
        };
      })
      .filter(p => p.runs > 0 || p.wickets > 0)
      .sort((a, b) => (b.runs + b.wickets * 20) - (a.runs + a.wickets * 20))
      .slice(0, 3);
  }, [playerStats, members, teams]);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
      <div className="glass-premium" style={{ padding: 16, borderRadius: 16, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))' }}>
        <h4 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6, color: 'hsl(var(--foreground))' }}>
          <Calculator size={16} style={{ color: '#3b82f6' }} /> Run Rate & Projections
        </h4>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
            <span style={{ color: 'hsl(var(--muted-foreground))' }}>Current Run Rate (CRR)</span>
            <span style={{ fontWeight: 700, color: 'hsl(var(--primary))' }}>{runRate}</span>
          </div>
          {game.overs_limit && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
              <span style={{ color: 'hsl(var(--muted-foreground))' }}>Projected Score (at CRR)</span>
              <span style={{ fontWeight: 700 }}>{projScore}</span>
            </div>
          )}
          {hasTarget && (
            <>
              <div style={{ height: '1px', background: 'hsl(var(--border))', margin: '4px 0' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span style={{ color: 'hsl(var(--muted-foreground))' }}>Runs Needed</span>
                <span style={{ fontWeight: 800, color: '#e11d48' }}>{runsNeeded} runs</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span style={{ color: 'hsl(var(--muted-foreground))' }}>Balls Remaining</span>
                <span style={{ fontWeight: 700 }}>{ballsRemaining} balls</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span style={{ color: 'hsl(var(--muted-foreground))' }}>Required Run Rate (RRR)</span>
                <span style={{ fontWeight: 800, color: '#ef4444' }}>{rrr}</span>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="glass-premium" style={{ padding: 16, borderRadius: 16, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Sun size={16} style={{ color: '#eab308' }} /> Ground & Weather
            </h4>
            <button 
              onClick={refreshWeather}
              title="Refresh Weather"
              style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', color: 'hsl(var(--muted-foreground))' }}
            >
              <RefreshCw size={12} className={weatherLoading ? 'animate-spin' : ''} />
            </button>
          </div>
          {weatherLoading ? (
            <div style={{ fontSize: 12, color: 'hsl(var(--muted-foreground))', padding: '10px 0' }}>Loading weather...</div>
          ) : weather ? (
            <div style={{ gridTemplateColumns: '1fr 1fr', display: 'grid', gap: 10, fontSize: 12, color: 'hsl(var(--muted-foreground))' }}>
              <div>🌡️ Temp: <strong style={{ color: 'hsl(var(--foreground))' }}>{weather.temp}°C ({weather.condition})</strong></div>
              <div>💨 Wind: <strong style={{ color: 'hsl(var(--foreground))' }}>{weather.windSpeed} km/h</strong></div>
              <div>🏏 Pitch: <strong style={{ color: 'hsl(var(--foreground))' }}>{pitchVal}</strong></div>
              <div>💧 Humidity: <strong style={{ color: 'hsl(var(--foreground))' }}>{weather.humidity}%</strong></div>
            </div>
          ) : (
            <div style={{ fontSize: 12, color: 'hsl(var(--muted-foreground))', padding: '10px 0' }}>Weather data unavailable</div>
          )}
        </div>
        <button
          onClick={shareScore}
          className="active:scale-95 transition-transform duration-100 cursor-pointer"
          style={{
            marginTop: 14,
            padding: '10px',
            borderRadius: 10,
            background: 'hsl(var(--primary))',
            color: 'hsl(var(--primary-foreground))',
            fontWeight: 800,
            fontSize: 13,
            border: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6
          }}
        >
          <Share2 size={14} /> Quick Share Score Summary
        </button>
      </div>

      <div className="glass-premium" style={{ padding: 16, borderRadius: 16, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))' }}>
        <h4 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Award size={16} style={{ color: '#8b5cf6' }} /> Top Performers (MVP Candidates)
        </h4>
        {mvps.length === 0 ? (
          <div style={{ padding: 12, borderRadius: 8, background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', fontSize: 12, textAlign: 'center' }}>
            Top performance stats will appear once scoring starts.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {mvps.map((mvp, i) => (
              <div key={mvp.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 900, background: mvp.color, color: '#fff', width: 20, height: 20, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {i + 1}
                  </span>
                  <div>
                    <strong style={{ color: 'hsl(var(--foreground))' }}>{mvp.name}</strong>
                    <div style={{ fontSize: 10, color: 'hsl(var(--muted-foreground))' }}>{mvp.teamName}</div>
                  </div>
                </div>
                <div style={{ fontWeight: 800, color: 'hsl(var(--primary))', marginLeft: 'auto' }}>
                  {mvp.runs > 0 ? `${mvp.runs} runs ` : ''}
                  {mvp.wickets > 0 ? `· ${mvp.wickets} wkts` : ''}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function CricketFullScoreDetails({
  teams,
  members,
  playerStats,
  formatOversFromBalls,
}: {
  teams: TeamRow[];
  members: MemberRow[];
  playerStats: CricketPlayerStatsRow[];
  formatOversFromBalls: (balls: number) => string;
}) {
  const battingRows = React.useMemo(() => {
    return members
      .map(member => ({ member, stats: playerStats.find(stat => stat.member_id === member.id) }))
      .filter(row => row.stats && ((row.stats.runs_scored ?? 0) > 0 || (row.stats.balls_faced ?? 0) > 0 || row.stats.is_out));
  }, [members, playerStats]);

  const bowlingRows = React.useMemo(() => {
    return members
      .map(member => ({ member, stats: playerStats.find(stat => stat.member_id === member.id) }))
      .filter(row => row.stats && ((row.stats.overs_bowled_balls ?? 0) > 0 || (row.stats.runs_conceded ?? 0) > 0 || (row.stats.wickets_taken ?? 0) > 0));
  }, [members, playerStats]);

  return (
    <div style={{ borderRadius: 16, border: '1px solid hsl(var(--border))', background: 'hsl(var(--card))' }}>
      <div style={{ padding: '16px 18px' }}>
        <h3 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 800 }}>Full Score Details</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
          <ScoreTable
            title="Batting Scorecard"
            emptyText="Batting figures will appear after scoring starts."
            rows={battingRows.map(({ member, stats }) => ({
              key: member.id,
              name: `${member.member_name}${stats?.is_out ? ' out' : ''}`,
              team: teams.find(t => t.id === member.team_id)?.name ?? '',
              cells: [String(stats?.runs_scored ?? 0), String(stats?.balls_faced ?? 0), String(stats?.fours ?? 0), String(stats?.sixes ?? 0)],
            }))}
            headers={['R', 'B', '4s', '6s']}
          />
          <ScoreTable
            title="Bowling Figures"
            emptyText="Bowling figures will appear after the first over."
            rows={bowlingRows.map(({ member, stats }) => ({
              key: member.id,
              name: member.member_name,
              team: teams.find(t => t.id === member.team_id)?.name ?? '',
              cells: [
                formatOversFromBalls(stats?.overs_bowled_balls ?? 0),
                String(stats?.runs_conceded ?? 0),
                String(stats?.wickets_taken ?? 0),
                `${stats?.wides ?? 0}/${stats?.no_balls ?? 0}`,
              ],
            }))}
            headers={['O', 'R', 'W', 'Wd/Nb']}
          />
        </div>
      </div>
    </div>
  );
}

function ScoreTable({
  title,
  emptyText,
  headers,
  rows,
}: {
  title: string;
  emptyText: string;
  headers: string[];
  rows: Array<{ key: string; name: string; team: string; cells: string[] }>;
}) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <div style={{ marginBottom: 8, fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'hsl(var(--muted-foreground))' }}>{title}</div>
      {rows.length === 0 ? (
        <div style={{ padding: 12, borderRadius: 12, background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', fontSize: 13 }}>{emptyText}</div>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 330 }}>
          <thead>
            <tr>
              <th style={thStyle}>Player</th>
              {headers.map(header => <th key={header} style={{ ...thStyle, textAlign: 'right' }}>{header}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.key}>
                <td style={tdStyle}>
                  <div style={{ fontWeight: 800 }}>{row.name}</div>
                  <div style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))' }}>{row.team}</div>
                </td>
                {row.cells.map((cell, index) => <td key={`${row.key}-${index}`} style={{ ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{cell}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

const thStyle: React.CSSProperties = {
  padding: '8px 6px',
  borderBottom: '1px solid hsl(var(--border))',
  textAlign: 'left',
  fontSize: 11,
  color: 'hsl(var(--muted-foreground))',
};

const tdStyle: React.CSSProperties = {
  padding: '9px 6px',
  borderBottom: '1px solid hsl(var(--border))',
  fontSize: 12,
};
