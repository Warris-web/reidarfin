# REIDAR — Music Financial Infrastructure

REIDAR is an API-first music royalty accounting and rights-management workspace. It brings catalogue ownership, contributor splits, royalty calculations, obligations, ledger visibility and payment operations into one interface.

## Product capabilities

- Distributor workspace with catalogue, royalty operations, statements, ledger, analytics and developer portal.
- Rights & Splits editor with contributor names, roles, editable percentages, effective dates, validation, and allocation calculations.
- Payment batch workflow that collects one amount through a single Stripe account and calculates each contributor's entitlement from the approved split.
- Stripe Checkout session creation and webhook signature verification.
- Payment confirmation page that retrieves the Stripe Checkout Session and displays the calculated contributor allocations.
- Finance approval queue with approve / hold / reopen decisions.
- Contributor settlement tracking with external bank references and individual statuses.
- Reconciliation workspace comparing expected and received amounts, with variance flags and CSV export.
- Activity & audit trail for rights validation, payment approvals, settlements and reconciliation changes, with CSV export.
- Contributor statement export and webhook event history in the developer portal.
- AI intelligence workspace with anomaly explanations and human-review guardrails.

## Stripe collection and contributor allocations

The collection flow does not require every artist, producer or songwriter to open a Stripe account. REIDAR creates one Stripe Checkout Session for the full royalty collection. The approved contributor names, roles and percentages are attached to the Checkout Session metadata. After Stripe confirms payment, the confirmation page retrieves the session and calculates each contributor's share, including cent-level rounding.

**Important payment distinction:** this integration collects funds into the single Stripe account connected to REIDAR. It calculates and displays the individual entitlements, but it does not automatically transfer money from that account to each contributor's bank account. Automated split transfers to separate recipients require a payout product such as Stripe Connect with connected accounts, or another supported payout provider. The current workflow is designed to track the allocation and subsequent settlement separately without requiring individual Stripe accounts for the collection step.

The payment confirmation page is based on the Stripe Checkout Session. For this submission, rights splits, approval decisions, reconciliation updates, settlement references and the activity trail persist in the browser using local storage. They are not yet stored in a shared server database and do not synchronize between users or devices. For a production financial workflow, persist Stripe event IDs and session IDs idempotently, retain immutable approved split versions, create double-entry ledger entries, and reconcile each external bank settlement against its payee obligation.

## Run locally

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`.

## Stripe configuration

1. Create or open your Stripe account.
2. Add your Stripe secret key to `STRIPE_SECRET_KEY` in `.env.local`. Use a test key while validating the integration.
3. Set `NEXT_PUBLIC_APP_URL` to the URL where the application is running.
4. Configure a Stripe webhook endpoint at `/api/stripe/webhook` and subscribe to `checkout.session.completed`, `checkout.session.async_payment_failed`, and `checkout.session.expired`.
5. Add the endpoint signing secret to `STRIPE_WEBHOOK_SECRET`.
6. Complete a Checkout payment using Stripe's published test card details while using test keys.

Never expose the Stripe secret key in client-side code or commit `.env.local`.

## Production requirements

1. Add authentication, organization isolation and server-enforced role-based permissions.
2. Move browser-persisted records into PostgreSQL with immutable, effective-dated split versions and approval records.
3. Persist imported source statements and deterministic calculation runs with idempotency keys.
4. Create immutable double-entry ledger entries and contributor obligations from approved split versions.
5. Persist Stripe webhook events idempotently and reconcile provider confirmations before releasing obligations.
6. Add a payout provider integration for automated transfers, or keep verified external settlement recording.
7. Add monitoring, rate limits, signed webhook delivery and retention policies.

AI recommendations must remain advisory. Rights ownership, split changes, ledger postings and payout releases require authorized human approval.

## Accounts, organisations and role-based dashboards

REIDAR now uses Supabase for identity and its multi-tenant PostgreSQL foundation.

### Roles supported

- `org_owner` / `org_admin`: organisation overview, team access and workspace administration.
- `finance_manager` / `accountant`: royalty operations, ledger, statements, reconciliation and payment workflows.
- `rights_manager` / `reviewer`: catalogue rights, split review and approval workflows.
- `artist` / `producer` / `songwriter` / `contributor`: personal contributor workspace, linked works, rights and statements.
- `developer`: developer portal and workspace settings.

A single user can be a member of more than one organisation. Membership and role are stored separately from the user's login identity. The current dashboard opens the first active organisation membership; an organisation switcher is a follow-on UI task.

### Connect Supabase

1. Create a Supabase project at https://supabase.com/.
2. Open **Project Settings → API** and copy the project URL, publishable/anon key, and service-role key.
3. Copy `.env.example` to `.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (server only; never expose this as a `NEXT_PUBLIC_` variable)
   - `NEXT_PUBLIC_APP_URL`
4. In Supabase **SQL Editor**, run `supabase/migrations/202612100001_initial_reidar_schema.sql` in full.
5. In Supabase **Authentication → URL Configuration**, set the Site URL to your app URL and add `${NEXT_PUBLIC_APP_URL}/auth/callback` and `${NEXT_PUBLIC_APP_URL}/auth/accept-invite` to the allowed redirect URLs.
6. Configure Supabase email/SMTP delivery. The built-in email service may be rate-limited; production invitations should use a verified SMTP sender and your REIDAR domain.
7. Run `npm install` and `npm run dev`.

### Account and invitation flow

- The first person registering creates an organisation and becomes its `org_owner`.
- Owners and admins can open **Team & access** and invite a person with a role.
- New users receive a Supabase invitation email. Existing REIDAR users can accept a secure, expiring invitation link shared by an organisation admin.
- Invitation acceptance creates an organisation membership and links a matching contributor record by email.
- Login sessions are refreshed by Next.js middleware. Server-side pages use `auth.getUser()` and protected routes redirect unauthenticated visitors to `/login`.
- Database Row Level Security is enabled for organisation-owned tables. The service-role key is used only in server-side invitation handlers and must never be shipped to the browser.

### Important implementation boundaries

The Supabase schema, authentication, organisation creation, membership roles, invitations and initial RLS policies are implemented. The existing royalty, ledger, split, payment and analytics screens still contain pre-existing prototype records and local component state; they have not all been migrated to live database queries in this change. Do not treat those figures as real financial records. The contributor dashboard intentionally does not display another person's sample earnings or statements. The next integration step is to move split versions, calculation runs, ledger postings and payment allocations into the new tables and read each dashboard from the authenticated organisation/contributor records.

Stripe remains a collection integration. A successful Checkout payment is not, by itself, proof that each contributor has received a payout. Keep settlement statuses tied to verified payout or bank records.


## Secure demo access

The login page includes six role-based demo entry points: Platform Admin, Record Label, Artist, Producer, Songwriter and Accountant. Demo identities are signed server-side with an HMAC-SHA256 token stored in an HTTP-only, SameSite=Lax cookie. Demo sessions expire after eight hours. They are not Supabase users and do not query or write Supabase business records. The demo dashboard uses the application's preloaded sample content.

Set `DEMO_SESSION_SECRET` to a unique random value of at least 32 characters before using demo login. Generate one with:

```bash
openssl rand -base64 48
```

Add the result to `.env.local` and your production hosting environment. Do not commit the secret. Demo sessions cannot create Stripe Checkout sessions, retrieve Stripe session details, or send team invitations. The payment distribution panel is read-only in demo mode.
# reidar
# reidar

## Submission feature additions (12 December 2026)

The current submission build adds the following user-facing workspaces:

- **Royalty workflow:** a seven-step walkthrough from catalogue registration and contributor linking through royalty calculation, payment-batch preparation and individual statement previews. The calculation uses cent-safe percentage allocation and displays the same total as the source report.
- **Master and Publishing Rights:** separate tabs, independent 100% validation, territory/effective-date/agreement fields, approval status and version-history presentation. Existing legacy split rows are not silently assigned to either rights category.
- **AI Credit Intelligence:** preliminary assessment presentation with score and data confidence separated, verified royalty income distinguished from obligations, insufficient-data handling, evidence-oriented explanations and assessment history.
- **Music Integrations:** Spotify, Apple Music, Deezer and Boomplay readiness, external-ID mapping and explicit connection status. No live platform connector is claimed in this build.
- **Activity & Audit:** sample event history illustrating actor, action, evidence reference and reconciliation status.

### Database migration

Apply `supabase/migrations/202612120001_submission_features.sql` after the initial schema migration. It adds rights agreements and version history, royalty import lines and calculation runs, calculation allocations, platform connection and external mapping records, preliminary artist assessment records and RLS policies. Existing rights splits default to `unclassified` and require a human review/migration decision; do not infer whether a legacy split represents master or publishing ownership.

### Important implementation boundary

The new walkthroughs and assessment screens currently use clearly labelled illustrative/sample records in the frontend. The migration prepares tenant-scoped persistence, but the new screens are not yet wired to production Supabase queries, a royalty-report parser, a server-side assessment model, or live Spotify/Apple Music/Deezer/Boomplay APIs. The sample payment batch does not move money. Stripe Checkout collection and contributor payout execution remain separate; actual contributor transfers require a supported payout rail and reconciliation.

Do not present sample metrics, sample audit events, sample assessments or sample integration mappings as live organisation data. Before production use, connect each screen to server-side actions and enforce role permissions at the API/database layer.

## Persisted royalty processing (December 2026)

Apply migrations in timestamp order in the Supabase SQL Editor:

1. `supabase/migrations/202612100001_initial_reidar_schema.sql`
2. `supabase/migrations/202612120001_submission_features.sql`
3. `supabase/migrations/202612120002_persist_royalty_workflow.sql`

The server action `processRoyaltyLine` in `app/royalty/actions.ts` calls the database function `process_reidar_royalty_line`. It verifies the signed-in user and delegates organisation-role enforcement to the database. A successful calculation writes a royalty report, an import line, a calculation run, contributor allocations and an append-only audit event in one database transaction. The function uses only an approved, clear rights schedule for the selected rights category and reporting period. If a matching schedule is missing, disputed, incomplete or does not total 100%, the source amount is held for review and no contributor allocations are created.

This is the first persistence slice, not the entire royalty settlement lifecycle. It does not yet create payment batches, mark allocations as paid, generate PDF statements, parse uploaded CSV/PDF files, or reconcile Stripe payouts. Those steps must be implemented separately and must distinguish platform collection from contributor payout execution. Use an authenticated finance-role session to call the action; demo-cookie sessions do not have Supabase persistence.

## Live music catalogue connectors (12 December 2026)

The first live connector milestone adds server-side public catalogue search for Spotify and Apple Music. It does not request access to a listener's private library or artist analytics, and it does not import royalty statements or streaming earnings.

### Configure Spotify
1. Create an app in the Spotify Developer Dashboard.
2. Add `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` to `.env.local` and your hosting provider's server-side environment variables.
3. The integration uses Spotify's Client Credentials flow, which is intended for public catalogue search and metadata. It does not grant access to user-specific Spotify data.

### Configure Apple Music
1. In the Apple Developer account, create a MusicKit identifier and a MusicKit private key.
2. Add `APPLE_MUSIC_TEAM_ID`, `APPLE_MUSIC_KEY_ID`, and `APPLE_MUSIC_PRIVATE_KEY` to `.env.local` and your hosting provider's server-side environment variables. For the private key, paste the full PEM value; escaped `\\n` line breaks are also supported.
3. The server signs a short-lived ES256 developer token and uses it for public catalogue search. A Music User Token is not requested for this catalogue-only workflow.

### Apply the integration migration
After the initial REIDAR schema, submission features and royalty persistence migrations, run `supabase/migrations/202612120003_music_catalogue_connectors.sql`.

### Use the integration
1. Sign in with a real Supabase workspace account. Demo-cookie sessions cannot access live connectors.
2. Open **Integrations**. Users with `org_owner`, `org_admin`, or `rights_manager` roles can search catalogues and manage mappings.
3. Search Spotify or Apple Music, select an existing REIDAR catalogue asset and choose **Propose match**.
4. Review the proposed match and explicitly confirm it. Proposed and confirmed mappings are written to `external_catalogue_mappings`; material actions are appended to `audit_logs`.

The first milestone is live catalogue lookup and reviewed external track-ID mapping. It is not yet a scheduled full-catalogue sync, artist-account OAuth linking, streaming-performance analytics, Deezer/Boomplay integration, or royalty reporting integration. Those require separate access and connector work. Do not interpret a successful catalogue API response as a financial or streaming analytics connection.

Required server environment variables:

```env
SPOTIFY_CLIENT_ID=
SPOTIFY_CLIENT_SECRET=
APPLE_MUSIC_TEAM_ID=
APPLE_MUSIC_KEY_ID=
APPLE_MUSIC_PRIVATE_KEY=
```


## Artist profile linking and catalogue synchronisation

Apply `supabase/migrations/202612120004_artist_profile_sync.sql` after the earlier REIDAR migrations. The Integrations workspace can then search Spotify or Apple Music artist profiles, optionally associate a platform profile with an existing REIDAR artist contributor, and synchronise the artist's public albums and tracks. Imported items are stored separately in `imported_catalogue_items`; they do not overwrite the canonical `assets`, rights agreements, ownership splits or royalty records. Each run is recorded in `catalogue_sync_runs` and audited.

Spotify requires server-side `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET`. Apple Music requires `APPLE_MUSIC_TEAM_ID`, `APPLE_MUSIC_KEY_ID` and `APPLE_MUSIC_PRIVATE_KEY`. Do not expose these values in client-side code. Spotify development-mode eligibility and commercial Business access are controlled by Spotify; a working personal development app is not production approval. Apple catalogue access requires Apple Developer Program membership.

The current sync is on-demand and bounded: up to 20 Spotify artist albums (up to 50 tracks per album) or up to 25 Apple Music albums (up to 100 tracks per album). It imports catalogue metadata only, not streaming analytics, royalty statements, earnings or payouts.
# reidarfin
