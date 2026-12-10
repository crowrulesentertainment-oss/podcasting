# CrowRules Podcasting 2027

Cinematic static-site layer for CrowRules Podcasting. GitHub Pages provides free static hosting; Supabase provides Auth, Postgres, Storage, and Edge Functions.

## External integrations
- Fourthwall: https://jonathan-riehle-shop.fourthwall.com/
- Kit: https://crowrules-entertainment.kit.com/profile
- Supabase project: cevylpnoexugwgygvtgu
- Stripe must be used server-side through Supabase Edge Functions. Never expose Stripe secrets in browser JavaScript.

## Important boundary
GitHub Pages cannot securely create Stripe Checkout Sessions, verify webhooks, or dynamically emit RSS XML. Those features require Supabase Edge Functions. Free static hosting does not eliminate Stripe processing fees.

## Planned modules
Public: home, shows, seasons, episodes, rankings, awards, RSS, community, shop, newsletter.
Creator: show management, season management, episode production, publishing, analytics, subscriptions.
Admin: active public.cr_admins authorization, editorial workflow, moderation, featured placements, awards, subscription oversight.
Community: groups, memberships, posts, comments, reactions, notifications.

## RSS
Endpoint pattern: https://cevylpnoexugwgygvtgu.supabase.co/functions/v1/podcast-rss?show=SHOW_SLUG. Deploy the Edge Function before distributing feed URLs.

## Stripe
Use Checkout in subscription mode, server-side Price IDs per show, raw-body signature verification, and verified webhook updates. Never trust client-supplied price, owner, or subscription status. Required project secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, SITE_URL.

## Launch checklist
1. Deploy RSS Edge Function.
2. Add show-specific Stripe price fields and subscription records through a reviewed additive migration.
3. Configure Stripe secrets and create recurring Prices.
4. Deploy checkout and webhook functions.
5. Enable community tables and RLS policies.
6. Test listener, creator, and administrator access separately.
