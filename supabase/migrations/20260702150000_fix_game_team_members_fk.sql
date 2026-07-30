-- Migration: Fix game_team_members created_by foreign key to reference auth.users instead of public.profiles
-- This prevents constraint failures if a manager's profile is not populated in the public schema.

ALTER TABLE public.game_team_members
  DROP CONSTRAINT IF EXISTS game_team_members_created_by_fkey;

ALTER TABLE public.game_team_members
  ADD CONSTRAINT game_team_members_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE CASCADE;
