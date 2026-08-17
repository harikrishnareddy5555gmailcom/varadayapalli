import React from 'react';
import { Tv, RefreshCw, Sun, Cloud, CloudRain, Wind, Droplets, Maximize2, Minimize2, Radio, MapPin } from 'lucide-react';
import { useWeather } from '../../../hooks/useWeather';
import { CricketPlayerStatsRow, CricketTeamScoreSummary, GameRow, MemberRow, TeamRow } from './types';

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
  striker: MemberRow | null;
  nonStriker: MemberRow | null;
  strikerStats: CricketPlayerStatsRow | null;
  nonStrikerStats: CricketPlayerStatsRow | null;
  currentBowler: MemberRow | null;
  bowlerStats: CricketPlayerStatsRow | null;
  teamSummaries: CricketTeamScoreSummary[];
  tieStatus: string | null;
};

export function CricketScoreboard({
  game,
  teams,
  battingTeam,
  bowlingTeam,
  inningsRuns,
  inningsWickets,
  inningsOvers,
  runRate,
  timerLabel,
  striker,
  nonStriker,
  strikerStats,
  nonStrikerStats,
  currentBowler,
  bowlerStats,
  teamSummaries,
  tieStatus,
}: Props) {
  const [tvMode, setTvMode] = React.useState(false);
  const [customPitch, setCustomPitch] = React.useState(() => {
    return localStorage.getItem(`pitch_cricket_${game.id}`) || 'Dry Grass (Hard)';
  });
  const [isEditingPitch, setIsEditingPitch] = React.useState(false);

  // Parse location
  const venueParts = (game.venue ?? '').split('|');
  const venueName = venueParts[0]?.trim() || 'Village Ground';
  const locationCity = venueParts[1]?.trim() || '';

  const { weather, loading: weatherLoading, refresh: refreshWeather } = useWeather(game.venue ?? '');

  const savePitch = (val: string) => {
    setCustomPitch(val);
    localStorage.setItem(`pitch_cricket_${game.id}`, val);
    setIsEditingPitch(false);
  };

  const getWeatherIcon = (cond: string) => {
    const c = cond.toLowerCase();
    if (c.includes('rain') || c.includes('drizzle') || c.includes('shower')) return <CloudRain size={16} className="text-blue-400 animate-pulse" />;
    if (c.includes('cloud') || c.includes('overcast')) return <Cloud size={16} className="text-slate-400" />;
    return <Sun size={16} className="text-amber-400 animate-spin" style={{ animationDuration: '8s' }} />;
  };

  const targetRuns = game.target_score ?? 0;
  const needRuns = targetRuns > 0 ? Math.max(0, targetRuns - inningsRuns) : 0;
  
  // Calculate remaining balls
  let ballsRemaining = 0;
  if (game.overs_limit && battingTeam) {
    const parts = inningsOvers.split('.');
    const overs = Number(parts[0]) || 0;
    const balls = Number(parts[1]) || 0;
    const ballsBowled = overs * 6 + balls;
    ballsRemaining = Math.max(0, game.overs_limit * 6 - ballsBowled);
  }

  // Ticker message
  const getTickerMessage = () => {
    if (game.status === 'completed') {
      return tieStatus ? `🏆 MATCH ENDED: ${tieStatus}` : `🏆 MATCH COMPLETED`;
    }
    if (targetRuns > 0 && battingTeam) {
      if (needRuns > 0 && ballsRemaining > 0) {
        return `🎯 TARGET: ${targetRuns} | ${battingTeam.name} needs ${needRuns} runs in ${ballsRemaining} balls (RRR: ${((needRuns * 6) / ballsRemaining).toFixed(2)})`;
      }
      if (needRuns === 0) return `🎉 BATTING TEAM MET TARGET SCORE`;
      return `🏁 INNINGS ENDED / TARGET CHASE COMPLETE`;
    }
    return `🏏 LIVE MATCH IN PROGRESS · CRR: ${runRate} · FORMAT: ${game.overs_limit ? `${game.overs_limit} Overs` : 'Open'}`;
  };

  const activeHeaderColor = game.status === 'ongoing' ? '#ef4444' : '#6b7280';

  return (
    <>
      {/* Dynamic Weather & Ground Info Header Card */}
      <div 
        className="glass-premium"
        style={{
          padding: '12px 16px',
          borderRadius: 16,
          background: 'hsl(var(--card))',
          border: '1.5px solid hsl(var(--border))',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          boxShadow: 'hsl(var(--shadow-sm))'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, color: 'hsl(var(--muted-foreground))' }}>
          <MapPin size={16} className="text-primary animate-bounce" />
          <div>
            <span style={{ color: 'hsl(var(--foreground))' }}>{venueName}</span>
            {locationCity && <span style={{ opacity: 0.8 }}> · {locationCity}</span>}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          {/* Weather Widget */}
          {cleanLocationCity(locationCity) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'hsl(var(--muted))', padding: '6px 12px', borderRadius: 20, border: '1px solid hsl(var(--border))' }}>
              {weatherLoading ? (
                <RefreshCw size={14} className="animate-spin text-muted-foreground" />
              ) : weather ? (
                <>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 800, color: 'hsl(var(--foreground))' }}>
                    {getWeatherIcon(weather.condition)}
                    {weather.temp}°C
                  </span>
                  <span style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Wind size={12} /> {weather.windSpeed} km/h
                  </span>
                  <span style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Droplets size={12} /> {weather.humidity}%
                  </span>
                </>
              ) : (
                <span style={{ fontSize: 11, color: 'hsl(var(--muted-foreground))' }}>Offline</span>
              )}
              <button 
                onClick={refreshWeather}
                title="Refresh Weather"
                className="active:scale-90 transition-transform duration-100 p-1 rounded-full hover:bg-black/10 cursor-pointer"
                style={{ background: 'none', border: 'none', display: 'flex' }}
              >
                <RefreshCw size={12} className={weatherLoading ? 'animate-spin' : 'opacity-60'} />
              </button>
            </div>
          )}

          {/* Pitch Override */}
          <div style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
            <span style={{ color: 'hsl(var(--muted-foreground))' }}>Pitch:</span>
            {isEditingPitch ? (
              <input
                defaultValue={customPitch}
                onBlur={(e) => savePitch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && savePitch(e.currentTarget.value)}
                autoFocus
                style={{
                  padding: '2px 6px',
                  borderRadius: 4,
                  border: '1.5px solid hsl(var(--primary))',
                  background: 'hsl(var(--background))',
                  color: 'hsl(var(--foreground))',
                  fontSize: 12,
                  width: 120
                }}
              />
            ) : (
              <span 
                onClick={() => setIsEditingPitch(true)} 
                title="Click to edit Pitch condition"
                style={{ 
                  fontWeight: 800, 
                  color: 'hsl(var(--foreground))', 
                  cursor: 'pointer', 
                  borderBottom: '1px dashed hsl(var(--muted-foreground))',
                  paddingBottom: 1
                }}
              >
                {customPitch}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Main Scoreboard Display */}
      <div 
        className="glass-premium"
        style={{
          padding: '24px 20px',
          color: '#f8fafc',
          borderRadius: 24,
          background: 'linear-gradient(145deg, #090f1d 0%, #0d1b2e 50%, #070d17 100%)',
          border: '1.5px solid #1e293b',
          position: 'relative',
          overflow: 'hidden',
          boxShadow: '0 10px 30px -10px rgba(0, 0, 0, 0.7)'
        }}
      >
        {/* Glow Effects */}
        <div style={{ position: 'absolute', top: -40, right: -40, width: 150, height: 150, borderRadius: '50%', background: 'radial-gradient(circle, rgba(59, 130, 246, 0.2) 0%, transparent 70%)', pointerEvents: 'none' }} />
        <div style={{ position: 'absolute', bottom: -50, left: -50, width: 180, height: 180, borderRadius: '50%', background: 'radial-gradient(circle, rgba(139, 92, 246, 0.15) 0%, transparent 70%)', pointerEvents: 'none' }} />

        {/* Header Block */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', borderBottom: '1.5px solid rgba(255,255,255,0.06)', paddingBottom: 16, marginBottom: 20 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span style={{ display: 'inline-flex', width: 8, height: 8, borderRadius: '50%', background: activeHeaderColor, animation: game.status === 'ongoing' ? 'pulse 1.5s infinite' : undefined }} />
              <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: '0.15em', textTransform: 'uppercase', color: '#60a5fa' }}>
                {game.status === 'ongoing' ? 'LIVE BROADCAST' : 'MATCH ARCHIVE'}
              </div>
            </div>
            <h3 style={{ margin: 0, fontSize: 24, fontWeight: 950, letterSpacing: '-0.02em', textShadow: '0 2px 4px rgba(0,0,0,0.5)' }}>{game.title}</h3>
            {teams.length >= 2 && (
              <div style={{ fontSize: 13, color: '#94a3b8', fontWeight: 700, marginTop: 4 }}>
                🛡️ {teams[0].name} <span style={{ color: '#475569' }}>VS</span> 🛡️ {teams[1].name}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {timerLabel && (
              <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: '6px 12px', fontSize: 16, fontWeight: 900, fontVariantNumeric: 'tabular-nums', letterSpacing: '0.05em' }}>
                ⏱️ {timerLabel}
              </div>
            )}
            <button
              onClick={() => setTvMode(true)}
              className="active:scale-95 transition-transform duration-100 p-2.5 rounded-12 bg-primary text-primary-foreground font-bold hover:opacity-95 cursor-pointer display-flex items-center gap-6"
              style={{ border: 'none', borderRadius: 12, padding: '8px 12px', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Tv size={14} /> TV OVERLAY
            </button>
          </div>
        </div>

        {/* Live Scoreboard Columns */}
        {!battingTeam || !bowlingTeam ? (
          <div style={{ textAlign: 'center', padding: '36px 12px', color: '#64748b', fontSize: 14, fontWeight: 600 }}>
            ⚡ Waiting for batting team & bowling team selection to display live scorecard...
          </div>
        ) : (
          <>
            {/* Core Score Overlay */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 20, alignItems: 'center' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: battingTeam.color_tag ?? '#60a5fa' }} />
                  <span style={{ fontSize: 13, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.08em', color: battingTeam.color_tag ?? '#93c5fd' }}>
                    {battingTeam.name}
                  </span>
                  <span style={{ fontSize: 10, fontWeight: 900, background: '#1e3a8a', color: '#93c5fd', padding: '2px 8px', borderRadius: 6, letterSpacing: '0.05em' }}>BATTING</span>
                </div>
                <div style={{ marginTop: 8, display: 'flex', alignItems: 'baseline', gap: 6 }}>
                  <span style={{ fontSize: 62, fontWeight: 950, fontVariantNumeric: 'tabular-nums', lineHeight: 1, letterSpacing: '-0.04em' }}>{inningsRuns}</span>
                  <span style={{ fontSize: 36, color: '#475569', fontWeight: 900 }}>/</span>
                  <span style={{ fontSize: 38, color: '#ef4444', fontWeight: 950, fontVariantNumeric: 'tabular-nums' }}>{inningsWickets}</span>
                </div>
              </div>

              {/* Quick Metrics Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 16, padding: '14px 16px' }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b', fontWeight: 800 }}>Overs</div>
                  <div style={{ marginTop: 4, fontSize: 18, fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>{inningsOvers}</div>
                </div>
                <div style={{ textAlign: 'center', borderLeft: '1.5px solid rgba(255,255,255,0.06)', borderRight: '1.5px solid rgba(255,255,255,0.06)' }}>
                  <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b', fontWeight: 800 }}>Run Rate</div>
                  <div style={{ marginTop: 4, fontSize: 18, fontWeight: 900, fontVariantNumeric: 'tabular-nums', color: '#60a5fa' }}>{runRate}</div>
                </div>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b', fontWeight: 800 }}>Target</div>
                  <div style={{ marginTop: 4, fontSize: 18, fontWeight: 900, fontVariantNumeric: 'tabular-nums', color: '#eab308' }}>{targetRuns > 0 ? targetRuns : '—'}</div>
                </div>
              </div>
            </div>

            {/* Active Players Panel */}
            <div style={{ marginTop: 22, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              <PlayerCard label="Striker" player={striker} stats={strikerStats} active />
              <PlayerCard label="Non-Striker" player={nonStriker} stats={nonStrikerStats} />
              <BowlerCard bowler={currentBowler} stats={bowlerStats} />
            </div>

            {/* In-game ticker message */}
            <div 
              style={{
                marginTop: 18,
                background: targetRuns > 0 && needRuns > 0 ? 'rgba(234, 179, 8, 0.1)' : 'rgba(255,255,255,0.03)',
                border: `1px solid ${targetRuns > 0 && needRuns > 0 ? 'rgba(234, 179, 8, 0.25)' : 'rgba(255,255,255,0.05)'}`,
                borderRadius: 12,
                padding: '10px 14px',
                fontSize: 13,
                fontWeight: 800,
                color: targetRuns > 0 && needRuns > 0 ? '#fef08a' : '#cbd5e1',
                display: 'flex',
                alignItems: 'center',
                gap: 8
              }}
            >
              <span style={{ display: 'inline-flex', width: 6, height: 6, borderRadius: '50%', background: targetRuns > 0 && needRuns > 0 ? '#eab308' : '#60a5fa' }} />
              {getTickerMessage()}
            </div>

            {/* Team innings Summaries */}
            {teamSummaries.length > 0 && (
              <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1.5px solid rgba(255,255,255,0.06)', paddingTop: 16 }}>
                <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: '0.12em', color: '#64748b', textTransform: 'uppercase' }}>Innings Board</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                  {teamSummaries.map(summary => (
                    <div key={summary.teamId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderRadius: 12, background: summary.isBatting ? 'rgba(59, 130, 246, 0.08)' : '#0d131f', border: summary.isBatting ? '1px solid rgba(96, 165, 250, 0.3)' : '1px solid rgba(255,255,255,0.04)' }}>
                      <span style={{ fontSize: 13, fontWeight: 800, color: summary.isBatting ? '#93c5fd' : '#94a3b8' }}>
                        {summary.teamName}{summary.isBatting ? ' 🏏' : ''}
                      </span>
                      <span style={{ fontSize: 16, fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>
                        {summary.runs}/{summary.wickets} <span style={{ fontSize: 11, color: '#475569', fontWeight: 700 }}>({summary.overs} ov)</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Toggleable Widescreen Full Overlay View (Widescreen Cast Mode) */}
      {tvMode && (
        <div 
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(2, 6, 17, 0.96)',
            zIndex: 9999,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            padding: 24,
            backdropFilter: 'blur(16px)'
          }}
        >
          {/* Top Bar controls */}
          <div style={{ width: '100%', maxWidth: 1100, display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 30 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Radio size={20} className="text-red-500 animate-pulse" />
              <span style={{ fontWeight: 900, letterSpacing: '0.12em', color: '#fff', fontSize: 16 }}>VILLAGE BROADCAST CONSOLE</span>
            </div>
            <button 
              onClick={() => setTvMode(false)}
              className="active:scale-95 transition-transform duration-100 bg-slate-800 text-white rounded-10 font-bold p-2 hover:bg-slate-700 cursor-pointer display-flex items-center gap-6"
              style={{ border: 'none', borderRadius: 10, padding: '8px 16px', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Minimize2 size={16} /> CLOSE OVERLAY
            </button>
          </div>

          {/* Main TV Graphic Panel Container */}
          <div 
            style={{
              width: '100%',
              maxWidth: 1100,
              aspectRatio: '16/9',
              background: '#020617',
              borderRadius: 24,
              border: '4px solid #1e293b',
              boxShadow: '0 25px 60px -15px rgba(0,0,0,0.9)',
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'flex-end',
              padding: 40,
              backgroundImage: 'radial-gradient(circle at 50% 30%, #0d1b3e 0%, #020617 80%)',
              overflow: 'hidden'
            }}
          >
            {/* Ambient scanlines/grid */}
            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, background: 'linear-gradient(rgba(18, 16, 16, 0) 50%, rgba(0, 0, 0, 0.25) 50%)', backgroundSize: '100% 4px', zIndex: 1, pointerEvents: 'none' }} />

            {/* Big Center Display when no teams / stats */}
            {!battingTeam || !bowlingTeam ? (
              <div style={{ position: 'absolute', inset: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', color: '#475569', fontSize: 20, zIndex: 2, fontWeight: 700 }}>
                NO LIVE GAME STATE DEFINED
              </div>
            ) : (
              <div style={{ zIndex: 2, display: 'flex', flexDirection: 'column', height: '100%', justifyContent: 'space-between' }}>
                {/* Upper row: Match info, date, live badge */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <span style={{ background: '#ef4444', color: '#fff', fontSize: 11, fontWeight: 950, padding: '4px 10px', borderRadius: 6, letterSpacing: '0.12em', display: 'inline-flex', alignItems: 'center', gap: 4, textTransform: 'uppercase', boxShadow: '0 0 12px rgba(239, 68, 68, 0.4)' }}>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#fff', animation: 'pulse 1s infinite' }} /> LIVE
                    </span>
                    <h1 style={{ margin: '12px 0 4px', fontSize: 38, fontWeight: 950, letterSpacing: '-0.03em', color: '#fff', textShadow: '0 4px 8px rgba(0,0,0,0.6)' }}>{game.title}</h1>
                    <div style={{ fontSize: 16, color: '#60a5fa', fontWeight: 800 }}>📍 {venueName} {locationCity ? `· ${locationCity}` : ''}</div>
                  </div>

                  <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                    <div style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(96,165,250,0.3)', padding: '6px 14px', borderRadius: 12, fontSize: 13, color: '#fef08a', fontWeight: 900, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      ⏱️ MATCH TIME: <span style={{ fontSize: 18, fontVariantNumeric: 'tabular-nums', color: '#fff' }}>{timerLabel ?? '--:--'}</span>
                    </div>
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      <span style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', padding: '4px 10px', borderRadius: 8, fontSize: 12, fontWeight: 800, color: '#94a3b8' }}>
                        {game.overs_limit ? `${game.overs_limit} Ov limit` : 'Open Format'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* TV Scoreboard overlay panel at bottom */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  
                  {/* Ticker bar */}
                  <div style={{ display: 'flex', background: 'linear-gradient(90deg, #1e3a8a, #0b1329)', borderLeft: '5px solid #60a5fa', padding: '12px 20px', borderRadius: 12, justifyContent: 'space-between', alignItems: 'center', boxShadow: '0 4px 15px rgba(0,0,0,0.4)' }}>
                    <span style={{ fontSize: 15, fontWeight: 900, color: '#fef08a', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      {getTickerMessage()}
                    </span>
                    <span style={{ fontSize: 14, fontWeight: 900, color: '#60a5fa', letterSpacing: '0.05em' }}>
                      CRR: {runRate}
                    </span>
                  </div>

                  {/* Graphic Dashboard */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 1.2fr) minmax(280px, 1.4fr) minmax(240px, 1.1fr)', gap: 16, background: 'rgba(15, 23, 42, 0.95)', border: '2px solid rgba(255,255,255,0.08)', borderRadius: 20, padding: 24, boxShadow: '0 20px 40px rgba(0,0,0,0.8)' }}>
                    
                    {/* Score column */}
                    <div style={{ borderRight: '1.5px solid rgba(255,255,255,0.06)', paddingRight: 16 }}>
                      <div style={{ fontSize: 13, fontWeight: 950, color: battingTeam.color_tag ?? '#60a5fa', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{battingTeam.name}</div>
                      <div style={{ marginTop: 8, display: 'flex', alignItems: 'baseline', gap: 4 }}>
                        <span style={{ fontSize: 56, fontWeight: 950, fontVariantNumeric: 'tabular-nums' }}>{inningsRuns}</span>
                        <span style={{ fontSize: 32, color: '#475569', fontWeight: 900 }}>/</span>
                        <span style={{ fontSize: 38, color: '#ef4444', fontWeight: 950 }}>{inningsWickets}</span>
                      </div>
                      <div style={{ marginTop: 6, fontSize: 15, color: '#94a3b8', fontWeight: 800 }}>
                        Overs: <strong style={{ color: '#fff', fontSize: 16 }}>{inningsOvers}</strong>
                      </div>
                    </div>

                    {/* Batsmen column */}
                    <div style={{ borderRight: '1.5px solid rgba(255,255,255,0.06)', paddingRight: 16, display: 'flex', flexDirection: 'column', gap: 12, justifyContent: 'center' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ minWidth: 0 }}>
                          <span style={{ color: '#22c55e', fontSize: 14, marginRight: 6 }}>★</span>
                          <strong style={{ fontSize: 16, color: '#fff' }}>{striker?.member_name ?? 'Striker'}</strong>
                        </div>
                        <span style={{ fontSize: 18, fontWeight: 950, fontVariantNumeric: 'tabular-nums' }}>
                          {strikerStats?.runs_scored ?? 0}<span style={{ fontSize: 13, color: '#64748b', fontWeight: 700 }}>({strikerStats?.balls_faced ?? 0})</span>
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ minWidth: 0 }}>
                          <span style={{ color: 'transparent', fontSize: 14, marginRight: 6 }}>★</span>
                          <strong style={{ fontSize: 16, color: '#94a3b8' }}>{nonStriker?.member_name ?? 'Non-Striker'}</strong>
                        </div>
                        <span style={{ fontSize: 18, fontWeight: 950, color: '#94a3b8', fontVariantNumeric: 'tabular-nums' }}>
                          {nonStrikerStats?.runs_scored ?? 0}<span style={{ fontSize: 13, color: '#475569', fontWeight: 700 }}>({nonStrikerStats?.balls_faced ?? 0})</span>
                        </span>
                      </div>
                    </div>

                    {/* Bowler column */}
                    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 6 }}>
                      <div style={{ fontSize: 11, color: '#94a3b8', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.08em' }}>ACTIVE BOWLER</div>
                      <strong style={{ fontSize: 18, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {currentBowler?.member_name ?? 'Select Bowler'}
                      </strong>
                      <div style={{ marginTop: 6, display: 'flex', justifyContent: 'space-between', fontSize: 15, fontWeight: 900, background: 'rgba(255,255,255,0.04)', padding: '6px 12px', borderRadius: 8 }}>
                        <span>{formatOversFromBalls(bowlerStats?.overs_bowled_balls ?? 0)} ov</span>
                        <span>{bowlerStats?.runs_conceded ?? 0} runs</span>
                        <span style={{ color: '#ef4444' }}>{bowlerStats?.wickets_taken ?? 0} wkts</span>
                      </div>
                    </div>

                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function cleanLocationCity(location: string): string {
  if (!location) return '';
  return location.split('|').pop()?.trim() || '';
}

function formatOversFromBalls(balls: number): string {
  return `${Math.floor(balls / 6)}.${balls % 6}`;
}


function PlayerCard({
  label,
  player,
  stats,
  active = false,
}: {
  label: string;
  player: MemberRow | null;
  stats: CricketPlayerStatsRow | null;
  active?: boolean;
}) {
  const runs = stats?.runs_scored ?? 0;
  const balls = stats?.balls_faced ?? 0;
  const fours = stats?.fours ?? 0;
  const sixes = stats?.sixes ?? 0;

  return (
    <div 
      style={{ 
        padding: '14px 16px', 
        borderRadius: 16, 
        background: active ? 'rgba(59, 130, 246, 0.1)' : 'rgba(255,255,255,0.02)', 
        border: active ? '1.5px solid rgba(96, 165, 250, 0.4)' : '1px solid rgba(255,255,255,0.05)',
        transition: 'all .2s'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.1em', color: active ? '#60a5fa' : '#64748b', fontWeight: 900, display: 'flex', alignItems: 'center', gap: 4 }}>
            {active && <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#22c55e' }} />}
            {label}
          </div>
          <div style={{ marginTop: 6, fontSize: 16, fontWeight: 900, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: active ? '#fff' : '#cbd5e1' }}>
            {player?.member_name ?? 'Select batter'}
          </div>
        </div>
        <div style={{ fontSize: 26, fontWeight: 950, fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'baseline', gap: 2 }}>
          {runs}
          <span style={{ fontSize: 13, color: active ? '#93c5fd' : '#64748b', fontWeight: 700 }}>({balls})</span>
        </div>
      </div>
      <div style={{ marginTop: 10, display: 'flex', gap: 12, fontSize: 11, color: '#94a3b8', fontWeight: 800 }}>
        <span>4s: <strong style={{ color: '#fff' }}>{fours}</strong></span>
        <span>6s: <strong style={{ color: '#fff' }}>{sixes}</strong></span>
        {balls > 0 && (
          <span style={{ marginLeft: 'auto', color: '#60a5fa' }}>SR: {((runs / balls) * 100).toFixed(1)}</span>
        )}
      </div>
    </div>
  );
}

function BowlerCard({ bowler, stats }: { bowler: MemberRow | null; stats: CricketPlayerStatsRow | null }) {
  const overs = formatOversFromBalls(stats?.overs_bowled_balls ?? 0);
  const runs = stats?.runs_conceded ?? 0;
  const wickets = stats?.wickets_taken ?? 0;
  const econ = stats?.overs_bowled_balls && stats.overs_bowled_balls > 0 
    ? ((runs * 6) / stats.overs_bowled_balls).toFixed(2)
    : '0.00';

  return (
    <div style={{ padding: '14px 16px', borderRadius: 16, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)' }}>
      <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#64748b', fontWeight: 900 }}>Bowler</div>
      <div style={{ marginTop: 6, fontSize: 16, fontWeight: 900, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#cbd5e1' }}>
        {bowler?.member_name ?? 'Select bowler'}
      </div>
      <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, color: '#e2e8f0', fontWeight: 850 }}>
        <span>{overs} ov</span>
        <span>{runs} r</span>
        <span style={{ color: '#ef4444' }}>{wickets} w</span>
        <span style={{ color: '#60a5fa' }}>Econ {econ}</span>
      </div>
    </div>
  );
}
