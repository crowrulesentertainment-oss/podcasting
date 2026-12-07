# Phase 2.5 — Creator Publishing Workflow & Team Review

## Implemented
- Creator Studio now displays an Editorial Review workflow section.
- Each episode card shows its latest editorial review status, submission timestamp, assigned-reviewer presence, and reviewer feedback when available.
- Authorized podcast managers can submit a review request for an episode.
- Requests are inserted into the existing `podcast_episode_editorial_reviews` table with status `pending`; the database default supplies `submitted_by = auth.uid()`.
- A revised submission can be sent after the latest review status becomes `revision_requested`. The submitted version counter increments from the prior review records.
- The interface prevents another request while the latest status is pending, in review, approved, or rejected.
- Review status values supported by the existing table are `pending`, `in_review`, `approved`, `revision_requested`, and `rejected`.

## Existing database authorization used
- The existing INSERT policy requires the submitter to match `auth.uid()`, status to be `pending`, and the episode to belong to a podcast the caller can manage.
- Existing SELECT policy allows the submitter, an authorized manager of the episode's podcast, or a CrowRules administrator to read review rows.
- Existing UPDATE/ALL policy is restricted to CrowRules administrators. The client does not attempt to update review decisions, assign reviewers, or change feedback.
- Existing admin audit trigger remains in place.
- No new tables, policies, grants, RPCs, triggers, or functions were created.

## Important limitations
- This phase provides creator submission and status/feedback tracking, not a full reviewer workbench.
- Reviewer assignment and review decisions must be performed through an already-authorized editorial administration process. The current table's RLS does not authorize ordinary assigned reviewers to update review rows.
- Feedback is displayed as recorded by an authorized reviewer/admin; creators cannot write or overwrite it.
- Approval is not a publish command. No publishing or scheduling is initiated by an approved review.
- The workflow is limited to the latest 100 episodes already loaded in Creator Studio.
- A client-side duplicate-request guard is not a database uniqueness constraint; concurrent submissions from separate sessions may still create more than one request.
- Browser E2E, authenticated creator submission, admin review, and mobile layout tests remain pending.

## Production safeguards
- No episode status, production stage, scheduled date, publication state, RSS feed, or media asset was changed.
- No schema, rows, grants, RLS, Storage objects, Edge Functions, deployment settings, or live publishing behavior were changed.
- Root countdown `index.html` remains unchanged.
