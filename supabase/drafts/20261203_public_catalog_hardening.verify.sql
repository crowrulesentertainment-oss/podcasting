-- READ-ONLY verification for the public catalog hardening draft.
-- Run only after a reviewed migration has been applied to a non-production test project
-- or after explicit approval to verify the production change.

select
  has_table_privilege('anon','public.podcasts','SELECT') as anon_table_select_podcasts_expected_false,
  has_column_privilege('anon','public.podcasts','title','SELECT') as anon_can_read_public_podcast_title_expected_true,
  has_column_privilege('anon','public.podcasts','author_email','SELECT') as anon_can_read_author_email_expected_false,
  has_table_privilege('anon','public.podcast_episodes','SELECT') as anon_table_select_episodes_expected_false,
  has_column_privilege('anon','public.podcast_episodes','title','SELECT') as anon_can_read_public_episode_title_expected_true,
  has_column_privilege('anon','public.podcast_episodes','audio_url','SELECT') as anon_can_read_audio_url_expected_false,
  has_column_privilege('anon','public.podcast_episodes','media_asset_id','SELECT') as anon_can_read_media_asset_id_expected_false,
  has_column_privilege('anon','public.podcast_episodes','production_stage','SELECT') as anon_can_read_production_stage_expected_false,
  has_column_privilege('anon','public.podcast_episodes','youtube_processing_status','SELECT') as anon_can_read_youtube_status_expected_false,
  has_table_privilege('anon','public.podcasting_profiles','INSERT') as anon_can_insert_profile_expected_false,
  has_table_privilege('anon','public.podcasting_profiles','UPDATE') as anon_can_update_profile_expected_false,
  has_table_privilege('anon','public.podcasting_profiles','DELETE') as anon_can_delete_profile_expected_false;

select policyname,roles,cmd,qual
from pg_policies
where schemaname='public'
  and tablename='podcast_episodes'
  and policyname='podcast_episode_public_read';

-- Expected policy predicate includes status='published', is_published=true,
-- is_active=true, access_level='free', and a published parent podcast.
