# CrowRules Podcasting 2027

A cinematic multi-page podcast network built with HTML, CSS, and JavaScript. GitHub Pages is the static frontend host; the existing Supabase project remains the application backend.

## External integrations
- Fourthwall storefront: https://jonathan-riehle-shop.fourthwall.com/
- Kit newsletter: https://crowrules-entertainment.kit.com/profile
- Supabase project: cevylpnoexugwgygvtgu
- Stripe: existing connected-account subscription infrastructure

## Hosting boundary
GitHub Pages can serve the public site for free. Authentication, data, audio storage, RSS XML, subscriptions, and webhook processing require Supabase services. Stripe processing and connected-account fees still apply.

The workflow at .github/workflows/pages.yml deploys the podcasting-2027 branch and runs JavaScript syntax checks plus scripts/validate-site.mjs. The validator parses every JavaScript file and checks local JS/CSS references in HTML pages before deployment. Its first deployment attempt failed before GitHub exposed usable job-step logs. In repository Settings → Pages, confirm GitHub Actions is selected as the build/deployment source, then rerun the failed workflow. Until a successful run completes, the public Pages URL continues to show the previous coming-soon page.

## Public modules
- Cinematic home page with rotating full-width photographic banners.
- Show directory with live search, category filters, and recently-added / alphabetical sorting; plus show detail pages.
- Season archive with creator-managed season records.
- Episode directory with live search, show filtering, and title/recent sorting; plus episode detail pages.
- Rankings page with search, show/episode scope, and plays/title sorting.
- Responsive listening dock with a local saved queue, episode playback, next/previous controls, seek, and playback-speed selection. The queue is stored in the listener's browser on that device; it is not yet synced across accounts or devices.
- Awards program, nominations, one-vote-per-award voting, and admin winner selection before announcement.
- Public RSS directory.
- Community groups, memberships, feed posts, comments, and reactions.
- Fourthwall shop handoff.
- Kit newsletter handoff.

## Creator and administration
- Existing Creator Studio remains the show and episode production workspace.
- Private creator performance panel summarizes owned shows, published episodes, total show plays, and active membership counts when the signed-in creator account has permission to read subscription records.
- Shared navigation includes keyboard skip-to-content support, active-page indication, and visible keyboard focus styles.
- Creator Studio includes a season manager for creating and publishing season records.
- Admin access continues to require an active row in public.cr_admins.
- Admin overview includes show, episode, member, subscription, group, and award counts; community post/comment moderation; and award-program creation/status controls.

## RSS
Use the existing secure feed service:
https://cevylpnoexugwgygvtgu.supabase.co/functions/v1/podcast-rss-feed?show=SHOW_SLUG

The podcast-rss function is a redirect alias to that established feed service. The feed service uses server-side access and excludes subscriber-only episode media from public feeds. Published shows have been assigned canonical RSS URLs in public.podcasts.rss_url.

## Stripe subscriptions per show
The frontend reads active plans from public.creator_subscription_plans and calls the existing podcast-subscription-checkout Edge Function. It uses the established podcast_subscriptions records, Stripe Connect onboarding, and stripe-billing-webhook processing. Do not replace these with browser-side Stripe calls or expose Stripe secrets.

Three existing shows currently have an active $5/month Supporter plan: Bonded in Mystery, Back Deck Live, and Tacoma Nights. Their creators must have completed Stripe Connect onboarding (charges and payouts enabled) before live checkout can complete. The existing checkout function applies a 20% platform application fee; confirm this commercial term before opening subscriptions to the public.

## Social sign-in
The auth page presents Discord, Twitch, Microsoft/Azure, and Google OAuth buttons. The cinematic hero uses a real raven photograph by Mayukh Karmakar via Unsplash; supporting scenery images are also loaded from Unsplash. Each provider must be enabled in Supabase Auth, with the GitHub Pages callback URL allow-listed in the Supabase redirect URL settings and each provider's OAuth console.

## Database additions in this rebuild
- podcast_seasons
- podcast_groups
- podcast_group_members
- podcast_group_posts
- podcast_group_comments
- podcast_group_post_reactions
- podcast_awards
- podcast_award_nominations
- podcast_award_votes

All new public-facing tables have RLS enabled and explicit policies. Community and awards policies were checked after creation; no Supabase security-advisor findings matched the new tables.

## Remaining launch checks
1. Set GitHub Pages source to GitHub Actions and verify the workflow succeeds.
2. Enable and verify the four OAuth providers and callback URLs.
3. Test creator season creation/publishing with a real creator account.
4. Test community group creation, joining, posting, comments, and reactions with separate accounts.
5. Test award nominations, moderation, and voting with admin and listener accounts.
6. Test the listening queue across desktop/mobile browsers and confirm public audio URLs are playable; queue state is browser-local until account sync is implemented.
7. Test Stripe checkout in test mode, webhook lifecycle, cancellations, and creator payouts before live launch.
8. Test RSS feeds in external podcast clients and verify only public episodes appear.
