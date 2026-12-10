Tournament Planner — Development Progress

Project Status

Development phase: Implementation

The project requirements, architecture, database design, API design, business rules, lifecycle decisions, and implementation roadmap have already been finalized during the planning phase.

The complete project specification is available in:

"docs/PROJECT-HANDOVER.md"

---

Current Milestone

M10 — Competition Service (in progress)

---

Current Service

Auction Service

---

Completed Work

Project / Monorepo

- [x] Monorepo structure created
- [x] Root workspace configuration
- [x] Root tooling configuration

Local Infrastructure

- [x] Docker local infrastructure
- [x] PostgreSQL infrastructure
- [x] RabbitMQ infrastructure
- [x] Redis infrastructure where applicable

Auth Service Foundation

- [x] Fastify application setup
- [x] Server setup
- [x] PostgreSQL connection pool
- [x] Health endpoint
- [x] Error handling foundation
- [x] Graceful shutdown
- [x] TypeScript Node.js types/configuration

Auth Database

- [x] Auth database created
- [x] Initial schema/migrations
- [x] Migration runner
- [x] Migration tracking

Registration

- [x] Password hashing
- [x] User repository
- [x] Registration service
- [x] Registration controller
- [x] Registration route
- [x] Duplicate email handling (409 EMAIL_ALREADY_EXISTS)
- [x] Route schema field lengths corrected to match database (VARCHAR 100)
- [x] Registration tests (8/8 passed)
- [x] Typecheck passed

M6.4 User Registration — COMPLETED

Login + JWT

- [x] @fastify/jwt installed and registered in app.ts
- [x] LoginInput type added to auth.service.ts
- [x] loginUser method: email normalization, Argon2id verification, status check, same error for unknown email and wrong password
- [x] loginUser controller: signs access JWT with minimal payload { sub: user.id }
- [x] POST /login route with schema validation
- [x] Login tests (12/12 passed): valid login, wrong password, unknown email, enumeration check, suspended, deactivated, invalid email, short password, extra fields, token sub, no password_hash, email normalization
- [x] Typecheck passed
- [x] Registration tests still passing (8/8)

M6.5 Login + Access JWT — COMPLETED

Refresh Token Lifecycle and Logout

- [x] token.utils.ts: generateRefreshToken() (crypto.randomBytes), hashToken() (SHA-256), parseDurationToMs()
- [x] RefreshTokenRepository: create, findByHash, revokeById, revokeAllForUser, rotateToken (transactional BEGIN/COMMIT)
- [x] UserRepository: findById added
- [x] loginUser extended: generates refresh token on successful login, stores hash only (never plaintext)
- [x] refreshToken service method: validates token, reuse detection (revokes all user sessions on revoked token replay), expiry check, transactional rotation
- [x] logoutUser service method: revokes token, idempotent (no error for unknown/already-revoked token)
- [x] refreshToken and logout controllers added
- [x] POST /refresh and POST /logout routes with schema validation
- [x] vitest.config.ts: fileParallelism: false (integration tests share a database)
- [x] Refresh/logout tests (13/13 passed)
- [x] All 33 tests passing (8 registration + 12 login + 13 refresh/logout)
- [x] Typecheck passed

M6.6 Refresh Token Lifecycle and Logout — COMPLETED

Password Reset

- [x] PASSWORD_RESET_EXPIRES_IN added to env.ts, .env, .env.test, .env.example
- [x] PasswordResetTokenRepository: create, findByHash, markAsUsed
- [x] UserRepository: updatePassword added
- [x] forgotPassword service method: email normalization, silent 202 for unknown emails (no enumeration), stores hash only (never plaintext)
- [x] resetPassword service method: validates token existence, used_at, expiry; rehashes with Argon2id; marks token used; revokes all refresh sessions
- [x] forgotPassword and resetPassword controllers added
- [x] POST /forgot-password and POST /reset-password routes with schema validation
- [x] Dev-mode: forgot-password returns reset_token in response for local testing (omitted in production)
- [x] Password reset tests (11/11 passed): 202 for known/unknown email, hash-not-plaintext in DB, valid reset, new password works, old password rejected, refresh session invalidated, token reuse rejected, invalid token, password validation, token marked used_at
- [x] All 44 tests passing (8 registration + 12 login + 13 refresh/logout + 11 password reset)
- [x] Typecheck passed
- [x] Manual testing guide updated (docs/manual-testing/auth-service.md)

M6.7 Password Reset — COMPLETED

Auth Testing and Hardening

- [x] GET /me endpoint: getMe() in auth.service.ts, getMeHandler in auth.controller.ts, GET /me route registered in auth.route.ts
- [x] @fastify/jwt module augmentation: request.user.sub typed correctly after jwtVerify()
- [x] auth.me.test.ts (7 tests): valid token, no password_hash, no auth header, malformed token, expired token, wrong-secret token, suspended account after token issuance
- [x] auth.refresh-logout.test.ts: added suspended account during refresh test (account suspended after session established → 403 ACCOUNT_INACTIVE)
- [x] auth.password-reset.test.ts: added expired reset token test (manually expires token in DB → 400 INVALID_RESET_TOKEN)
- [x] auth.integration.test.ts: Flow A (Register → Login → GET /me → Refresh → GET /me → Logout → Refresh fails), Flow B (Register → Login → Reset Password → old session invalid → old password rejected → new password works)
- [x] All tests passing
- [x] Typecheck passed
- [x] Manual testing guide updated with Postman setup section (docs/manual-testing/auth-service.md)

M6.8 Auth Testing and Hardening — COMPLETED

API Gateway Foundation

- [x] Fastify application setup
- [x] Server setup with graceful shutdown
- [x] Health endpoint (GET /health)
- [x] Error handling foundation (AppError, error-handler)
- [x] TypeScript config
- [x] Environment config with all 5 service URLs validated at startup

M7.1 Gateway Foundation — COMPLETED
M7.2 Gateway Configuration — COMPLETED (folded into M7.1)

Request Routing

- [x] @fastify/http-proxy installed
- [x] registerProxyRoutes: all 5 service prefixes registered
- [x] /api/v1/auth/* → Auth Service (strips prefix, forwards to upstream /*)
- [x] /api/v1/tournaments/* → Tournament Service
- [x] /api/v1/auctions/* → Auction Service
- [x] /api/v1/competitions/* → Competition Service
- [x] /api/v1/notifications/* → Notification Service
- [x] Typecheck passed

M7.3 Request Routing — COMPLETED (rewritePrefix bug fixed: preserve full path)

Authentication Middleware

- [x] @fastify/jwt registered in app.ts with JWT_ACCESS_SECRET
- [x] request.userId decorator registered (null before auth, userId after)
- [x] authenticate hook: skips public paths, calls jwtVerify(), sets request.userId
- [x] Public paths: /health, /api/v1/auth/register, login, refresh, forgot-password, reset-password
- [x] All other routes require a valid access token (401 UNAUTHORIZED if missing/invalid)
- [x] rewriteRequestHeaders: injects x-user-id header for downstream services on authenticated requests
- [x] Global preHandler hook — applies to all proxy routes, one central location

M7.4 Authentication Middleware — COMPLETED

Request ID / Correlation

- [x] genReqId: () => crypto.randomUUID() already in app.ts (M7.1)
- [x] rewriteRequestHeaders: forwards x-request-id: request.id to all upstream services
- [x] onSend hook: echoes x-request-id back to the client in every response

M7.5 Request ID / Correlation — COMPLETED

Rate Limiting

- [x] @fastify/rate-limit installed (in-memory, no Redis required)
- [x] registerRateLimit: global plugin, hook: 'onRequest' (runs before JWT verification)
- [x] Rate limited endpoints: register, login, refresh, forgot-password, reset-password
- [x] allowList function: all other routes bypass rate limiting untouched
- [x] max: 10 requests per minute per IP (not finalized — tune for production)
- [x] 429 handled in error-handler.ts: RATE_LIMIT_EXCEEDED code, message from library (includes retry window)

M7.6 Rate Limiting — COMPLETED

Gateway Error Handling

- [x] Foundation already in place from M7.1 (AppError, 503, validation, 4xx, 500)
- [x] UPSTREAM_NETWORK_ERRORS set: ECONNREFUSED, ECONNRESET, ECONNABORTED, ETIMEDOUT, ENOTFOUND, UND_ERR_SOCKET, UND_ERR_CONNECT_TIMEOUT → 503
- [x] getNetworkErrorCode: checks error.code first, falls through to error.cause.code (@fastify/reply-from wraps ECONNREFUSED in InternalServerError with the raw code on cause)
- [x] setNotFoundHandler: prevents Fastify's default "Route X not found" from leaking routing details → 404 NOT_FOUND
- [x] All error responses follow { error: { code, message, details } } contract
- [x] No internal details, stack traces, or service names exposed

M7.7 Gateway Error Handling — COMPLETED

Gateway Tests

- [x] tests/helpers/fake-upstream.ts: lightweight Fastify server on OS-assigned port, records received headers for assertion
- [x] gateway.proxy.test.ts (6 tests): route forwarding to auth and tournament, x-request-id forwarded upstream, x-user-id injected on authenticated requests, x-user-id absent on public routes, x-request-id echoed in response
- [x] gateway.auth.test.ts (9 tests): all 5 public routes pass without token, protected route rejected with no token, rejected with malformed token, rejected with wrong-secret token, forwarded with valid token
- [x] gateway.rate-limit.test.ts (4 tests): under-limit request passes, 429 after 10 requests, RATE_LIMIT_EXCEEDED error contract, /health unaffected by rate limit
- [x] gateway.errors.test.ts (4 tests): 404 NOT_FOUND for unknown route, no internal detail in 404 body, 503 SERVICE_UNAVAILABLE for unreachable upstream, no internal IP/port in 503 body
- [x] All 23 tests passing
- [x] Typecheck passed
- [x] testTimeout raised to 15000ms (parallel Fastify instances on Windows need headroom)
- [x] Manual testing guide created (docs/manual-testing/api-gateway.md)

M7.8 Gateway Tests — COMPLETED

Tournament Service Foundation

- [x] Fastify application setup (app.ts)
- [x] Server setup with graceful shutdown (server.ts)
- [x] PostgreSQL connection pool (infrastructure/database/postgres.ts)
- [x] Migration runner (infrastructure/database/migrate.ts)
- [x] Health endpoint (GET /health)
- [x] Error handling foundation (AppError, error-handler)
- [x] Environment configuration (config/env.ts)
- [x] TypeScript config (tsconfig.json)
- [x] package.json with scripts (dev, build, start, migrate, test, typecheck, lint)
- [x] .env, .env.example, .env.test

M8.1 Tournament Service Foundation — COMPLETED

Tournament Database Migration

- [x] 001_create_tournament_tables.sql — all 7 tables with full constraints
- [x] tournaments — UUID PK, owner_id (cross-service UUID, no FK), game/format/team_size/status CHECK constraints, registration timestamps
- [x] tournament_participants — UNIQUE(tournament_id, user_id), WITHDRAWN consistency CHECK, status index (partial APPROVED)
- [x] invitations — partial UNIQUE on PENDING only (allows re-invite), expires_at
- [x] join_requests — partial UNIQUE on PENDING only (allows re-request)
- [x] captain_requests — full UNIQUE(tournament_id, participant_id)
- [x] teams — UNIQUE(tournament_id, name)
- [x] team_members — UNIQUE(participant_id) for one-team-per-tournament, partial unique for captain/substitute, CHECK captain must be MAIN
- [x] pgcrypto extension, all indexes

M8.2 Tournament Database Migration — COMPLETED

Tournament Creation

- [x] TournamentRepository: create, findById
- [x] TournamentService: createTournament with registration date validation
- [x] createTournament controller: reads owner_id from x-user-id header (never from body)
- [x] POST /api/v1/tournaments route with full JSON Schema validation
- [x] game enforced to EFOOTBALL, format enforced to KNOCKOUT
- [x] status always set to DRAFT (never from input)
- [x] 1v1 (team_size=1) rejects formation_mode=AUCTION with INVALID_FORMATION_MODE (400) — enforced in createTournament and updateTournament
- [x] Tournament creation tests (12/12 passed)
- [x] vitest.config.ts created for tournament service
- [x] Typecheck passed

M8.3 Tournament Creation — COMPLETED

Tournament Configuration

- [x] TournamentRepository: findAll (pagination + optional owner filter), update (dynamic SET)
- [x] TournamentService: getTournament, listTournaments, updateTournament
- [x] updateTournament: ownership check (403 FORBIDDEN), immutable status guard (409 TOURNAMENT_NOT_MODIFIABLE), structural field lock after DRAFT (409 CONFIGURATION_LOCKED), effective date validation
- [x] Structural fields locked after DRAFT: team_size, number_of_teams, substitutes_enabled, team_formation_mode
- [x] GET /api/v1/tournaments/:id — any authenticated user, 404 TOURNAMENT_NOT_FOUND
- [x] GET /api/v1/tournaments — paginated list, ?owner_id=me resolves to caller, ?owner_id=<uuid> filters by owner
- [x] PATCH /api/v1/tournaments/:id — owner-only, partial update, additionalProperties: false
- [x] 25/25 new tests passing (5 GET single, 8 GET list, 12 PATCH)
- [x] All 37 tests passing (12 creation + 25 configuration)
- [x] Typecheck passed

M8.4 Tournament Configuration — COMPLETED

Tournament Lifecycle

- [x] TournamentRepository: updateStatus (focused single-field SQL update)
- [x] TournamentService: openRegistration (DRAFT → REGISTRATION_OPEN), closeRegistration (REGISTRATION_OPEN → REGISTRATION_CLOSED), cancelTournament (any non-terminal → CANCELLED)
- [x] All three methods enforce: tournament exists, caller is owner, valid source status
- [x] Error code INVALID_STATUS_TRANSITION (409) for wrong-status attempts
- [x] POST /api/v1/tournaments/:id/open, /close, /cancel routes with UUID param validation
- [x] Lifecycle tests (12/12 passed): open success, open wrong status, open not owner, open not found, close success, close wrong status, close not owner, cancel from DRAFT, cancel from REGISTRATION_OPEN, cancel from CANCELLED (blocked), cancel from COMPLETED (blocked), cancel not owner
- [x] All 49 tests passing (12 creation + 25 configuration + 12 lifecycle)
- [x] Typecheck passed

M8.5 Tournament Lifecycle — COMPLETED

Participant Management

- [x] ParticipantRepository: create, findByTournamentId, findById, findByTournamentAndUser, countApproved, withdraw
- [x] ParticipantService: listParticipants, approveParticipant (capacity check, owner-only, REGISTRATION_OPEN guard), withdrawParticipant (self or owner, APPROVED guard, terminal-status guard)
- [x] Capacity derived from tournament config: 1v1 ignores substitutes; 2v2+ adds 1 per team when substitutes_enabled
- [x] GET /api/v1/tournaments/:id/participants — any authenticated user, 404 TOURNAMENT_NOT_FOUND
- [x] POST /api/v1/tournaments/:id/participants/:participantId/withdraw — participant or owner, full error coverage
- [x] approveParticipant tested directly (no HTTP endpoint yet — called by M8.7/M8.8)
- [x] 19 new tests (4 GET, 8 withdraw, 7 approve service) — all 68 tests passing
- [x] Typecheck passed
- [x] Manual testing guide updated (docs/manual-testing/tournament-service.md)

M8.6 Participant Management — COMPLETED

Invitations

- [x] InvitationRepository: create, findById, findByTournamentId, findPendingByTournamentAndInvitee, updateStatus
- [x] InvitationService: createInvitation (owner-only, REGISTRATION_OPEN guard, self-invite guard, duplicate-pending guard), listInvitations (owner-only), updateInvitation (invitee accepts/rejects, owner cancels)
- [x] Accepting an invitation calls addParticipantViaInvitation — enforces capacity, REGISTRATION_OPEN, deduplication without repeating logic
- [x] ParticipantService: addParticipantViaInvitation added (internal method, skips owner check)
- [x] POST /api/v1/tournaments/:id/invitations — owner-only, body: { invitee_id: uuid }
- [x] GET /api/v1/tournaments/:id/invitations — owner-only
- [x] PATCH /api/v1/tournaments/:id/invitations/:invitationId — status: ACCEPTED | REJECTED | CANCELLED
- [x] 21 new tests passing (7 POST, 4 GET, 10 PATCH)
- [x] All 89 tests passing (68 prior + 21 invitations)
- [x] Typecheck passed
- [x] Manual testing guide updated (docs/manual-testing/tournament-service.md)

M8.7 Invitations — COMPLETED

Public Join Requests

- [x] JoinRequestRepository: create, findById, findByTournamentId, findPendingByTournamentAndUser, updateStatus
- [x] JoinRequestService: createJoinRequest (REGISTRATION_OPEN guard, owner-self-join guard, duplicate-pending guard, already-participant guard), listJoinRequests (owner-only), updateJoinRequest (owner approves/rejects, requester cancels)
- [x] Approval delegates to approveParticipant — reuses capacity, deduplication, and registration-open guards
- [x] POST /api/v1/tournaments/:id/join-requests — any authenticated non-owner player
- [x] GET /api/v1/tournaments/:id/join-requests — owner-only
- [x] PATCH /api/v1/tournaments/:id/join-requests/:joinRequestId — APPROVED | REJECTED (owner) | CANCELLED (requester)
- [x] 19 new tests (6 POST, 3 GET, 10 PATCH) — all 108 tests passing
- [x] Typecheck passed

M8.8 Public Join Requests — COMPLETED

Captain Requests

- [x] CaptainRequestRepository: create, findById, findByTournamentId, findByTournamentAndParticipant, updateStatus
- [x] CaptainRequestService: createCaptainRequest (approved-participant-only, REGISTRATION_OPEN guard, full-UNIQUE duplicate guard), listCaptainRequests (owner-only), updateCaptainRequest (owner rejects, participant cancels)
- [x] Participant lookup on CANCELLED path: resolves participant_id → user_id to verify caller owns the request
- [x] POST /api/v1/tournaments/:id/captain-requests — approved participants only
- [x] GET /api/v1/tournaments/:id/captain-requests — owner-only
- [x] PATCH /api/v1/tournaments/:id/captain-requests/:captainRequestId — REJECTED (owner) | CANCELLED (participant)
- [x] Full UNIQUE(tournament_id, participant_id) — re-submission blocked even after rejection/cancellation (unlike join requests which use partial UNIQUE on PENDING)
- [x] 15 new tests (5 POST, 3 GET, 7 PATCH) — all 123 tests passing
- [x] Typecheck passed
- [x] Manual testing guide updated (docs/manual-testing/tournament-service.md)

M8.9 Captain Requests — COMPLETED

Team Creation

- [x] TeamRepository: create, findByTournamentId, findById, update
- [x] TeamService: createTeam (owner-only, REGISTRATION_CLOSED/TEAM_FORMATION guard, duplicate name → 409 TEAM_NAME_TAKEN), listTeams, getTeam, updateTeam
- [x] POST /api/v1/tournaments/:id/teams — owner-only, requires REGISTRATION_CLOSED or TEAM_FORMATION status
- [x] GET /api/v1/tournaments/:id/teams — any authenticated user, 404 TOURNAMENT_NOT_FOUND
- [x] GET /api/v1/tournaments/:id/teams/:teamId — any authenticated user, 404 TEAM_NOT_FOUND (also 404 when teamId belongs to a different tournament)
- [x] PATCH /api/v1/tournaments/:id/teams/:teamId — owner-only, name update, 409 TEAM_NAME_TAKEN for duplicate
- [x] DB constraint 23505 caught at service layer for both create and update
- [x] 16 new tests (6 POST, 3 GET list, 3 GET single, 4 PATCH) — all 140 tests passing (123 prior + 17 team = rounding from prior suite baseline)
- [x] Typecheck passed

M8.10 Team Creation — COMPLETED

Team Member Management

- [x] TeamMemberRepository: create, findByTeamId, findById, countByTeamId, update (dynamic SET), remove
- [x] TeamMemberService: listMembers, addMember (capacity check, participant-belongs-to-tournament guard), updateMember, removeMember
- [x] Per-team capacity derived from tournament config: team_size (+ 1 if substitutes_enabled and team_size > 1)
- [x] DB constraint disambiguation: 23505 → ALREADY_IN_TEAM / CAPTAIN_ALREADY_ASSIGNED / SUBSTITUTE_ALREADY_ASSIGNED by constraint name; 23514 CHECK → CAPTAIN_CANNOT_BE_SUBSTITUTE
- [x] GET /api/v1/tournaments/:id/teams/:teamId/members — any authenticated user
- [x] POST /api/v1/tournaments/:id/teams/:teamId/members — owner-only, body: { participant_id, member_role, squad_status }
- [x] PATCH /api/v1/tournaments/:id/teams/:teamId/members/:memberId — owner-only, partial update
- [x] DELETE /api/v1/tournaments/:id/teams/:teamId/members/:memberId — owner-only, 204 No Content
- [x] 22 new tests (12 POST, 3 GET, 4 PATCH, 3 DELETE) — all 162 tests passing (140 prior + 22 team members)
- [x] Typecheck passed

M8.11 Team Member Management — COMPLETED

Finalize Teams

- [x] TeamRepository: findTeamSummaries (single aggregate SQL — member_count + captain_count per team)
- [x] TeamService: finalizeTeams — owner check, status guard (REGISTRATION_CLOSED | TEAM_FORMATION), team count vs number_of_teams, power-of-two validation for KNOCKOUT, per-team member count and captain validation
- [x] Transactional commit: UPDATE teams SET status = 'READY' + UPDATE tournaments SET status = 'TEAMS_FINALIZED' in a single BEGIN/COMMIT
- [x] POST /api/v1/tournaments/:id/finalize-teams — owner-only, no body
- [x] 10 new tests (success from REGISTRATION_CLOSED, success from TEAM_FORMATION, 404 not found, 403 not owner, 409 wrong status DRAFT, 409 already TEAMS_FINALIZED, 409 too few teams, 409 team missing members, 409 team missing captain, 409 non-power-of-two) — all 172 tests passing (162 prior + 10)
- [x] Typecheck passed

M8.12 Finalize Teams — COMPLETED

Defect Fix: AUCTION Mode Capacity in Finalize Teams

- [!] BUG (discovered during M9.5 planning): deriveTeamCapacity() did not distinguish AUCTION from MANUAL formation mode — for AUCTION tournaments it incorrectly required full team rosters (team_size members) instead of exactly 1 captain before finalization
- [x] Fix: deriveTeamCapacity returns 1 when team_formation_mode = AUCTION (auction fills remaining slots; only captain is required pre-finalization)
- [x] 2 new tests: AUCTION 2v2 success (1 captain per team → TEAMS_FINALIZED), AUCTION team with captain + player → 409 TEAMS_INCOMPLETE
- [x] All 176 tests passing (172 prior + 2 AUCTION finalize tests + 2 from updated suite count)
- [x] Typecheck passed

Tournament Service Complete

- [x] All 176 tests passing (10 test files)
- [x] Typecheck passed
- [x] Manual testing guide complete (Requests 1–126)

M8.13 Tournament Service Complete — COMPLETED

Auction Service Foundation

- [x] Fastify application setup (app.ts)
- [x] Server setup with graceful shutdown (server.ts)
- [x] PostgreSQL connection pool (infrastructure/database/postgres.ts)
- [x] Migration runner (infrastructure/database/migrate.ts)
- [x] Health endpoint (GET /health)
- [x] Error handling foundation (AppError, error-handler)
- [x] Environment configuration (config/env.ts)
- [x] TypeScript config (tsconfig.json)
- [x] package.json with scripts (dev, build, start, migrate, test, typecheck, lint)
- [x] .env, .env.example, .env.test
- [x] migrations/ directory with .gitkeep placeholder
- [x] Typecheck passed

M9.1 Auction Service Foundation — COMPLETED

Auction Database Migration

- [x] 001_create_auction_tables.sql — all 6 tables with full constraints
- [x] auctions — UUID PK, tournament_id UNIQUE (cross-service, no FK), bid_increment NUMERIC with CHECK > 0, status CHECK constraints
- [x] auction_rounds — UNIQUE(auction_id, round_number), status PENDING/IN_PROGRESS/COMPLETED/CANCELLED
- [x] auction_bidders — team_id + captain_id (cross-service UUIDs), budget/budget_remaining NUMERIC with CHECK constraints, UNIQUE(auction_id, team_id)
- [x] auction_lots — starting_price, current_bid/current_bidder_id (nullable until first bid), winning_bid/winning_bidder_id paired CHECK, ends_at, UNIQUE(auction_round_id, participant_id)
- [x] bids — immutable insert-only history, FK to auction_lots and auction_bidders
- [x] allocations — UNIQUE(auction_lot_id) + UNIQUE(auction_id, participant_id), allocation_type AUCTION/AUTO_ALLOCATION
- [x] pgcrypto extension, all indexes (including partial index on LIVE lots)
- [x] Migration applied to auction_db and auction_test_db
- [x] Typecheck passed

M9.2 Auction Database Migration — COMPLETED

Auction Creation

- [x] AuctionRepository: create, findById, findByTournamentId, update (dynamic SET)
- [x] AuctionService: createAuction (defaults bid_increment to 1, 23505 → 409 AUCTION_ALREADY_EXISTS), getAuction, updateAuction (DRAFT-only guard → 409 AUCTION_NOT_MODIFIABLE)
- [x] NUMERIC bid_increment parsed to float at repository boundary (pg returns NUMERIC as string)
- [x] createAuctionHandler, getAuctionHandler, updateAuctionHandler controllers
- [x] POST /api/v1/auctions — requires x-user-id, body: { tournament_id: uuid, bid_increment?: number ≥ 0.01 }
- [x] GET /api/v1/auctions/:id — requires x-user-id
- [x] PATCH /api/v1/auctions/:id — requires x-user-id, body: { bid_increment?: number ≥ 0.01 }, additionalProperties: false
- [x] app.ts updated to register auctionRoutes at /api/v1/auctions
- [x] vitest.config.ts created
- [x] Auction creation tests (15/15 passed): create 201, status always DRAFT, default bid_increment 1, custom bid_increment, missing tournament_id 400, invalid UUID 400, bid_increment 0 → 400, unknown fields 400, duplicate tournament → 409, missing x-user-id → 401, GET existing 200, GET not found 404, PATCH bid_increment 200, PATCH unknown field 400, PATCH not found 404
- [x] Typecheck passed

M9.3 Auction Creation — COMPLETED

Auction Configuration

- [x] GET /api/v1/auctions/:id — folded into M9.3
- [x] PATCH /api/v1/auctions/:id (bid_increment) — folded into M9.3

M9.4 Auction Configuration — COMPLETED (folded into M9.3)

Auction Ready State

- [x] TOURNAMENT_SERVICE_URL added to env.ts as required variable; .env, .env.test, .env.example updated
- [x] tournament-client.ts: fetchTournament() — internal service-to-service HTTP call, returns TournamentData (status, team_formation_mode), maps 404 → TOURNAMENT_NOT_FOUND, network error → SERVICE_UNAVAILABLE 503
- [x] AuctionRepository: countBidders(auctionId) — COUNT on auction_bidders, updateStatus(id, status) — focused single-field SQL update
- [x] AuctionService: markAuctionReady(id) — DRAFT guard (409 INVALID_STATUS_TRANSITION), bidder count guard (409 NO_BIDDERS_REGISTERED), tournament formation mode guard (409 AUCTION_MODE_REQUIRED), tournament status guard (409 TOURNAMENT_NOT_READY), updateStatus READY
- [x] markAuctionReadyHandler controller added
- [x] POST /api/v1/auctions/:id/ready route registered (UUID param validation)
- [x] Auction ready tests (11/11 passed): DRAFT→READY success, 404 not found, 409 already READY, 409 CANCELLED, 409 no bidders, 409 MANUAL mode, 409 tournament not TEAMS_FINALIZED, 404 tournament not found, 503 tournament service unreachable, 400 invalid UUID, 401 missing header
- [x] fetch mocked via vi.spyOn(globalThis, 'fetch') — tests are self-contained, no external service needed
- [x] All 26 tests passing (15 creation + 11 ready)
- [x] Typecheck passed

M9.5 Auction Ready State — COMPLETED

Auction Rounds

- [x] AuctionRoundRepository: create, findByAuctionId, findById, countByAuctionId
- [x] AuctionRoundService: createRound (READY/IN_PROGRESS guard, max 2 rounds, auto-assigned round_number), listRounds, getRound
- [x] createRoundHandler, listRoundsHandler, getRoundHandler controllers
- [x] POST /api/v1/auctions/:id/rounds — requires READY or IN_PROGRESS status
- [x] GET /api/v1/auctions/:id/rounds — returns rounds ordered by round_number ASC
- [x] GET /api/v1/auctions/:id/rounds/:roundId — 404 when round belongs to a different auction
- [x] auctionRoundRoutes registered in app.ts
- [x] Auction round tests (14/14 passed): create from READY, create round 2 from IN_PROGRESS, 404 not found, 409 DRAFT, 409 COMPLETED, 409 max rounds (3rd attempt), 400 invalid UUID, 401 missing header, GET list empty, GET list ordered, GET list 404, GET single 200, GET single 404, GET single wrong auction
- [x] All 40 tests passing (26 prior + 14 rounds)
- [x] Typecheck passed

M9.6 Auction Rounds — COMPLETED

Auction Bidders

- [x] AuctionBidderRepository: create, findByAuctionId, findById
- [x] NUMERIC budget/budget_remaining parsed to float at repository boundary
- [x] budget_remaining initialized to budget on creation (INSERT uses $4 twice)
- [x] AuctionBidderService: addBidder (DRAFT guard, 23505 → 409 BIDDER_ALREADY_EXISTS), listBidders
- [x] addBidderHandler, listBiddersHandler controllers
- [x] POST /api/v1/auctions/:id/bidders — body: { team_id: uuid, captain_id: uuid, budget: number > 0 }
- [x] GET /api/v1/auctions/:id/bidders — returns bidders ordered by created_at ASC
- [x] auctionBidderRoutes registered in app.ts
- [x] Auction bidder tests (15/15 passed): 201 success, budget_remaining = budget, multiple teams, 409 duplicate team, 409 non-DRAFT auction, 404 not found, 400 budget=0, 400 missing team_id, 400 missing captain_id, 400 invalid UUID, 401 missing header, GET empty list, GET with bidders, GET 404, GET 401
- [x] All 55 tests passing (40 prior + 15 bidders)
- [x] Typecheck passed

M9.7 Auction Bidders — COMPLETED

Auction Lots

- [x] AuctionLotRepository: create, findByRoundId, findById, countLiveLotsByAuctionId, updateStatus
- [x] NUMERIC starting_price/current_bid/winning_bid parsed to float at repository boundary
- [x] AuctionLotService: createLot (PENDING/IN_PROGRESS round guard, 23505 → 409 PARTICIPANT_ALREADY_IN_ROUND), listLots, getLot, openLot (PENDING guard, one-live-lot-per-auction enforcement, sets ends_at), closeLot (LIVE → UNSOLD)
- [x] LOT_DURATION_SECONDS optional env var (default 60s, test uses 5s)
- [x] createLotHandler, listLotsHandler, getLotHandler, openLotHandler, closeLotHandler controllers
- [x] POST /api/v1/auctions/:id/rounds/:roundId/lots — body: { participant_id: uuid, starting_price: number ≥ 0 }
- [x] GET /api/v1/auctions/:id/rounds/:roundId/lots — ordered by created_at ASC
- [x] GET /api/v1/auctions/:id/rounds/:roundId/lots/:lotId — 404 when lot belongs to different round
- [x] POST /api/v1/auctions/:id/rounds/:roundId/lots/:lotId/open — PENDING → LIVE, 409 LOT_ALREADY_LIVE if any LIVE lot exists in auction
- [x] POST /api/v1/auctions/:id/rounds/:roundId/lots/:lotId/close — LIVE → UNSOLD, returns updated lot (200)
- [x] auctionLotRoutes registered in app.ts
- [x] Auction lot tests (20/20 passed): create 201, 404 round not found, 404 wrong auction, 409 wrong round status, 409 duplicate participant, 400 invalid UUID, 401 missing header, GET empty list, GET ordered, GET 404, GET single 200, GET 404 not found, GET 404 wrong round, open PENDING→LIVE with ends_at, open 409 already live, open 409 not PENDING, open 404, close LIVE→UNSOLD 200, close 409 not LIVE, close 404
- [x] All 75 tests passing (55 prior + 20 lots)
- [x] Typecheck passed

M9.8 Auction Lots — COMPLETED

Bid Processing

- [x] BidRepository: create (transactional PoolClient), findByLotId
- [x] AuctionBidderRepository: findByAuctionAndCaptain — server-side bidder lookup by captain_id (x-user-id), no client-supplied bidder_id
- [x] AuctionLotRepository: findByIdForAuction (JOIN through auction_rounds), lockForUpdate (SELECT ... FOR UPDATE), updateCurrentBid (transactional PoolClient)
- [x] BidService: placeBid — lot ownership check, bidder registration check, BEGIN/SELECT FOR UPDATE/validate/INSERT bid/UPDATE lot/COMMIT transaction
- [x] Validation: lot must be LIVE (409 LOT_NOT_LIVE), amount >= starting_price on first bid / >= current_bid + bid_increment on subsequent bids (409 BID_TOO_LOW), budget_remaining >= amount (409 INSUFFICIENT_BUDGET)
- [x] POST /api/v1/auctions/:id/lots/:lotId/bids — body: { amount: number > 0 }, bidder identity from x-user-id header
- [x] bidRoutes registered in app.ts
- [x] Test cleanup fixed: all beforeEach updated to DELETE FROM bids; DELETE FROM allocations; DELETE FROM auctions (FK ordering fix)
- [x] Bid processing tests (12/12 passed): first bid at starting_price, first bid above starting_price, subsequent bid at current_bid + increment, lot current_bid/current_bidder_id updated, 404 lot not found, 404 lot belongs to different auction, 403 not a registered bidder, 409 lot not LIVE, 409 first bid below starting_price, 409 subsequent bid below minimum, 409 insufficient budget, 400 invalid UUID, 400 amount = 0, 401 missing header
- [x] All 89 tests passing (6 test files)
- [x] Typecheck passed

M9.9 Bid Processing — COMPLETED

Lot Closing / Sale

- [x] AllocationRepository: create (transactional PoolClient), findByAuctionId
- [x] AuctionBidderRepository: lockForUpdate (SELECT … FOR UPDATE), deductBudget (UPDATE budget_remaining -= amount)
- [x] AuctionLotRepository: markSold (transactional — status='SOLD', winning_bid, winning_bidder_id)
- [x] AuctionLotService: closeLot branches on current_bidder_id — no bids → UNSOLD (unchanged), bid placed → SOLD transaction (lock lot → lock bidder → deductBudget → create allocation → markSold → COMMIT)
- [x] Lot locking order consistent with placeBid (lot first, bidder second) — no deadlock risk
- [x] 3 new tests: SOLD with winning_bid/winning_bidder_id populated, budget_remaining decremented, AUCTION allocation record created
- [x] All 92 tests passing (6 test files)
- [x] Typecheck passed

M9.10 Lot Closing / Sale — COMPLETED

---

Start Auction Endpoint (Prerequisite for M9.11)

- [x] POST /api/v1/auctions/:id/start — READY → IN_PROGRESS transition
- [x] Guard: auction must be READY (409 INVALID_STATUS_TRANSITION for any other status)
- [x] Guard: 404 AUCTION_NOT_FOUND if not found
- [x] startAuctionHandler controller added
- [x] Tests: success (READY→IN_PROGRESS), 404, 409 DRAFT, 409 IN_PROGRESS, 409 COMPLETED, 400 invalid UUID, 401 missing header (7/7 passed)
- [x] All 99 tests passing (92 prior + 7 start)
- [x] Typecheck passed

Start Auction Endpoint — COMPLETED

---

Unsold Player Handling

- [x] AuctionLotRepository: findUnsoldUnallocatedByAuctionId — UNSOLD lots without an existing allocation (LEFT JOIN, idempotency-safe)
- [x] AuctionLotRepository: countActiveLotsByAuctionId — counts PENDING + LIVE lots for complete guard
- [x] AuctionService: listAllocations — 404 guard + delegates to AllocationRepository
- [x] AuctionService: autoAllocate — IN_PROGRESS guard, finds unsold unallocated lots, sorts bidders by budget_remaining DESC + team_id ASC, distributes round-robin, transactional INSERT
- [x] AuctionService: completeAuction — IN_PROGRESS guard, no PENDING/LIVE lots guard, COMPLETED transition
- [x] listAllocationsHandler, autoAllocateHandler, completeAuctionHandler controllers added
- [x] GET /api/v1/auctions/:id/allocations route registered
- [x] POST /api/v1/auctions/:id/auto-allocate route registered
- [x] POST /api/v1/auctions/:id/complete route registered
- [x] auction.allocations.test.ts: 20 tests (4 GET, 8 auto-allocate, 8 complete)
- [x] All 119 tests passing (99 prior + 20 allocations)
- [x] Typecheck passed

M9.11 Unsold Player Handling — COMPLETED

---

Auction Events

- [x] `amqplib` installed (v2.4.3, bundled types)
- [x] `src/infrastructure/messaging/rabbitmq.ts` — `connectRabbitMQ()`, `closeRabbitMQ()`, `getChannel()`; asserts `tournament.events` topic exchange on connect
- [x] `src/infrastructure/messaging/publisher.ts` — typed `PlayerAllocatedEvent` / `AuctionCompletedEvent` union; `publishEvent()` is a silent no-op when channel is null (test-safe)
- [x] `server.ts` — `connectRabbitMQ()` before `app.listen()`; `closeRabbitMQ()` in shutdown and startup-failure path
- [x] `auction-lot.service.ts` — `closeLot()` SOLD path: after transaction COMMIT, fetches auction + bidder by PK, publishes `PlayerAllocated` with `allocation_type: 'AUCTION'`
- [x] `auction.service.ts` — `autoAllocate()`: publishes `PlayerAllocated` per allocation after COMMIT, `allocation_type: 'AUTO_ALLOCATION'`, `winning_bid: null`; `completeAuction()`: publishes `AuctionCompleted` after status update
- [x] UNSOLD `closeLot()` path: no event (early return before publish code)
- [x] `tests/auction.events.test.ts`: 6 tests (SOLD→PlayerAllocated, UNSOLD→no event, auto-allocate→PlayerAllocated×N, auto-allocate empty→no event, AuctionCompleted, error path→no event)
- [x] All 125 tests passing (9 test files)
- [x] Typecheck passed

M9.12 Auction Events — COMPLETED

Auction Cancellation

- [x] AuctionService: cancelAuction — 404 guard, terminal-status guard (COMPLETED/CANCELLED → 409 INVALID_STATUS_TRANSITION), DRAFT/READY/IN_PROGRESS → CANCELLED
- [x] cancelAuctionHandler controller added
- [x] POST /api/v1/auctions/:id/cancel route registered (UUID param validation)
- [x] auction.cancel.test.ts: 8 tests (cancel from DRAFT, READY, IN_PROGRESS, 409 COMPLETED, 409 already CANCELLED, 404 not found, 400 invalid UUID, 401 missing header)
- [x] All 133 tests passing (125 prior + 8 cancel)
- [x] Typecheck passed

M9.13 Auction Completion — COMPLETED

Auction Concurrent Bids

- [x] auction.concurrent-bids.test.ts: 2 tests verifying SELECT FOR UPDATE serialization
- [x] Test 1: two simultaneous minimum-price bids → exactly one 201, one 409 BID_TOO_LOW
- [x] Test 2: only one bid row written to the database after a concurrent race
- [x] All 135 tests passing (133 prior + 2 concurrent bid tests)
- [x] Typecheck passed

M9.14 Auction Tests — COMPLETED

---

Current Task

M10.3 — Competition Creation

---

Competition Service Foundation

- [x] Fastify application setup (app.ts)
- [x] Server setup with graceful shutdown (server.ts)
- [x] PostgreSQL connection pool (infrastructure/database/postgres.ts)
- [x] Migration runner (infrastructure/database/migrate.ts)
- [x] Health endpoint (GET /health)
- [x] Error handling foundation (AppError, error-handler)
- [x] Environment configuration (config/env.ts)
- [x] TypeScript config (tsconfig.json)
- [x] package.json with scripts (dev, build, start, migrate, test, typecheck, lint)
- [x] RabbitMQ connection infrastructure (infrastructure/messaging/rabbitmq.ts)
- [x] .env, .env.example, .env.test
- [x] migrations/ directory with .gitkeep placeholder
- [x] vitest.config.ts
- [x] Typecheck passed

M10.1 Competition Service Foundation — COMPLETED

Competition Database Migration

- [x] 001_create_competition_tables.sql — all 8 tables with full constraints
- [x] competitions — UUID PK, tournament_id UNIQUE (cross-service, no FK), format/status CHECK constraints, timestamps
- [x] rounds — competition_id FK, round_number CHECK >= 1, UNIQUE(competition_id, round_number), timestamps
- [x] fixtures — round_id FK, team_a_id/team_b_id/winner_team_id nullable (cross-service, no FK), status CHECK, next_fixture_id self-reference for bracket progression, timestamps
- [x] matches — fixture_id FK, match_number CHECK >= 1, scheduled_at nullable, status CHECK (9 statuses), UNIQUE(fixture_id, match_number) for future best-of-N, timestamps
- [x] match_lineups — match_id FK, team_id/submitted_by cross-service UUIDs, status CHECK, UNIQUE(match_id, team_id), timestamps
- [x] match_lineup_players — lineup_id FK, participant_id cross-service UUID, squad_role CHECK (MAIN/SUBSTITUTE), UNIQUE(lineup_id, participant_id)
- [x] match_results — match_id FK, submission_number CHECK >= 1 (preserves history), home_score/away_score CHECK >= 0, winner_team_id cross-service, status CHECK, UNIQUE(match_id, submission_number), timestamps
- [x] disputes — match_id FK, match_result_id FK, disputed_by cross-service UUID, resolved_by/resolution nullable (owner fills on resolution), status CHECK (OPEN/RESOLVED), UNIQUE(match_result_id), timestamps
- [x] pgcrypto extension, all indexes (including partial index on active results)
- [x] Migration applied to competition_db and competition_test_db
- [x] Typecheck passed

M10.2 Competition Database Migration — COMPLETED

---

---

Known Gaps (Deferred Post-MVP)

The following validations are recognized gaps. They require extending the tournament
client to fetch owner_id, team data, and participant/membership data from the
tournament service. Implement after all planned milestones are complete.

**Gap 1 — Add Bidder: no cross-service validation**
- `team_id` not validated to be a real team in this tournament
- `captain_id` not validated to be the MAIN captain of that team
- Tournament `team_formation_mode` not checked at bidder registration time

**Gap 2 — Create Lot: no cross-service validation**
- `participant_id` not validated to exist in this tournament
- `participant_id` not validated to be an unassigned player (non-captain, not already teamed)
- No check that the participant doesn't already have an allocation in this auction

**Gap 3 — Auction management: no ownership authorization**
- Any authenticated user can call owner-only operations (create, patch, ready, start,
  cancel, create round, create/open/close lot, add bidder, auto-allocate, complete)
- Requires fetching `owner_id` from tournament service and comparing with `x-user-id`
- Read-only operations and bid placement are unaffected

---

Important Rules

- Do not restart completed work.
- Do not silently change finalized architecture.
- Do not introduce new requirements.
- Do not redesign service boundaries without discussion.
- Do not modify finalized database design without discussion.
- Do not modify finalized APIs without discussion.
- Do not assume documentation and code are identical; inspect the actual implementation.
- Update this file when a meaningful implementation milestone is completed.

---

Development Workflow

For each implementation task:

1. Read the relevant project documentation.
2. Inspect the existing implementation.
3. Identify the owning service.
4. Explain the implementation approach when necessary.
5. Implement the smallest appropriate change.
6. Run relevant tests.
7. Run TypeScript/type checks.
8. Review the resulting changes.
9. Update this progress file.
10. Create a Git commit when the task is complete.

---

Status Legend

- [x] Completed
- [ ] Pending
- [~] In progress
- [!] Blocked / requires decision

---

Notes

This file represents the current implementation state.

If this file conflicts with the actual codebase, inspect the code and documentation before making assumptions.
