-- Permit first-class event-linked threads in existing group discussion posts.
alter table public.podcast_community_circle_posts
  drop constraint if exists podcast_community_circle_posts_post_type_check;
alter table public.podcast_community_circle_posts
  add constraint podcast_community_circle_posts_post_type_check
  check (post_type = any (array['discussion','episode','question','announcement','media','event_discussion']::text[]));
