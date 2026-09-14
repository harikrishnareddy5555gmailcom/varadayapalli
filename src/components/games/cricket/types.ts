import React from 'react';

export type GameRow = {
  id: string;
  title: string;
  venue: string | null;
  game_type: string;
  target_score: number | null;
  overs_limit: number | null;
  status: 'planned' | 'ongoing' | 'completed';
  winner_team_id: string | null;
  rules_summary?: string | null;
  max_players_per_team?: number | null;
};

export type TeamRow = {
  id: string;
  name: string;
  color_tag: string | null;
  score_adjustment?: number;
  wickets?: number;
};

export type MemberRow = {
  id: string;
  team_id: string;
  member_name: string;
  jersey_number: string | null;
};

export type CommentaryRow = {
  id: string;
  over_marker: string | null;
  commentary: string;
  created_by: string;
};

export type VillageMember = {
  user_id: string;
  full_name: string | null;
};

export type CricketPlayerStatsRow = {
  member_id?: string;
  team_id?: string;
  runs_scored: number;
  balls_faced: number;
  fours?: number;
  sixes?: number;
  is_out?: boolean;
  overs_bowled_balls: number;
  maidens?: number;
  runs_conceded: number;
  wickets_taken: number;
  wides?: number;
  no_balls?: number;
};

export type CricketSetupState = {
  batting_team_id: string;
  bowling_team_id: string;
  striker_member_id: string;
  non_striker_member_id: string;
  bowler_member_id: string;
};

export type CricketBallView = {
  id: string;
  overMarker: string;
  code: string;
  description: string;
  scoreType: string;
  points?: number;
};

export type CricketOverHistoryRow = {
  over: string;
  balls: string[];
  bowlerName: string | null;
};

export type CricketScoreAction = {
  label: string;
  points: number;
  type: string;
  color: string;
  pendingKey?: string;
};

export type CricketTeamScoreSummary = {
  teamId: string;
  teamName: string;
  runs: number;
  wickets: number;
  overs: string;
  isBatting: boolean;
};

export type MutationState = {
  isPending: boolean;
};

export type SetCricketSetup = React.Dispatch<React.SetStateAction<CricketSetupState>>;

export type CricketBallEditDraft = {
  id: string;
  overMarker: string;
  type: string;
  points: number;
  description: string;
};
