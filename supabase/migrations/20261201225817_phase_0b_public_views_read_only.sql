-- Phase 0B: make the nine reviewed public-facing views read-only.
-- Preserve view definitions, owners, SELECT access, and existing row filters.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
ON TABLE
  public.corporate_divisions_public,
  public.crowrules_public_profiles,
  public.podcast_public_member_profiles,
  public.podcast_rankings_period_live,
  public.recruitment_public_positions,
  public.tn_pickem_leaderboard,
  public.tn_pickem_public_weeks,
  public.tn_pickem_season_leaderboard,
  public.tn_pickem_sport_leaderboard
FROM anon, authenticated;

GRANT SELECT
ON TABLE
  public.corporate_divisions_public,
  public.crowrules_public_profiles,
  public.podcast_public_member_profiles,
  public.podcast_rankings_period_live,
  public.recruitment_public_positions,
  public.tn_pickem_leaderboard,
  public.tn_pickem_public_weeks,
  public.tn_pickem_season_leaderboard,
  public.tn_pickem_sport_leaderboard
TO anon, authenticated;
