-- ============================================================
-- Competition Service Database
-- Database: competition_db
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;


-- ============================================================
-- 1. COMPETITIONS
-- ============================================================

-- One competition per tournament.
-- tournament_id is a cross-service reference — no FK constraint.

CREATE TABLE competitions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Cross-service reference to tournament_db.tournaments — no FK constraint
    tournament_id UUID NOT NULL,

    format VARCHAR(10) NOT NULL DEFAULT 'KNOCKOUT'
        CHECK (format IN ('KNOCKOUT')),

    status VARCHAR(20) NOT NULL DEFAULT 'NOT_CREATED'
        CHECK (
            status IN (
                'NOT_CREATED',
                'BRACKET_GENERATED',
                'SCHEDULING',
                'SCHEDULED',
                'IN_PROGRESS',
                'COMPLETED',
                'CANCELLED'
            )
        ),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- One competition per tournament
    UNIQUE (tournament_id)
);


-- ============================================================
-- COMPETITION INDEXES
-- ============================================================

CREATE INDEX idx_competitions_status
ON competitions(status);


-- ============================================================
-- 2. ROUNDS
-- ============================================================

-- Knockout bracket rounds within a competition.
-- Round completion is derived from fixture statuses rather than a
-- separate round status field.

CREATE TABLE rounds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    competition_id UUID NOT NULL
        REFERENCES competitions(id)
        ON DELETE CASCADE,

    round_number INTEGER NOT NULL
        CHECK (round_number >= 1),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- One record per round number per competition
    UNIQUE (competition_id, round_number)
);


-- ============================================================
-- ROUND INDEXES
-- ============================================================

CREATE INDEX idx_rounds_competition_id
ON rounds(competition_id);


-- ============================================================
-- 3. FIXTURES
-- ============================================================

-- One bracket slot per pair of teams in a round.
-- team_a_id / team_b_id are nullable — later-round slots are empty
-- until the preceding fixture's winner advances.
-- next_fixture_id is a self-reference used for bracket progression:
-- the winning team is written into the next fixture's team_a_id or
-- team_b_id when this fixture completes.
-- All team references are cross-service UUIDs — no FK constraints.

CREATE TABLE fixtures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    round_id UUID NOT NULL
        REFERENCES rounds(id)
        ON DELETE CASCADE,

    -- Cross-service references to tournament_db.teams — no FK constraints
    -- Nullable for pending bracket slots (populated as winners advance)
    team_a_id UUID,
    team_b_id UUID,

    -- Null until a confirmed result or forfeit decides the winner
    winner_team_id UUID,

    status VARCHAR(10) NOT NULL DEFAULT 'PENDING'
        CHECK (
            status IN (
                'PENDING',
                'READY',
                'COMPLETED',
                'FORFEITED',
                'CANCELLED'
            )
        ),

    -- Self-reference: the fixture this fixture's winner advances to.
    -- NULL for the grand final.
    next_fixture_id UUID
        REFERENCES fixtures(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- FIXTURE INDEXES
-- ============================================================

CREATE INDEX idx_fixtures_round_id
ON fixtures(round_id);

CREATE INDEX idx_fixtures_next_fixture_id
ON fixtures(next_fixture_id);

CREATE INDEX idx_fixtures_status
ON fixtures(round_id, status);


-- ============================================================
-- 4. MATCHES
-- ============================================================

-- One match per fixture in MVP.
-- match_number is kept for future best-of-N support.
-- scheduled_at is nullable — set when the owner schedules the match.
-- All team references are cross-service — no FK constraints.

CREATE TABLE matches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    fixture_id UUID NOT NULL
        REFERENCES fixtures(id)
        ON DELETE CASCADE,

    match_number INTEGER NOT NULL DEFAULT 1
        CHECK (match_number >= 1),

    scheduled_at TIMESTAMPTZ,

    status VARCHAR(20) NOT NULL DEFAULT 'SCHEDULED'
        CHECK (
            status IN (
                'SCHEDULED',
                'LINEUP_PENDING',
                'LINEUP_CONFIRMED',
                'IN_PROGRESS',
                'RESULT_PENDING',
                'CONFIRMED',
                'DISPUTED',
                'FORFEIT',
                'CANCELLED'
            )
        ),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Supports future best-of-N; MVP always has match_number = 1
    UNIQUE (fixture_id, match_number)
);


-- ============================================================
-- MATCH INDEXES
-- ============================================================

CREATE INDEX idx_matches_fixture_id
ON matches(fixture_id);

CREATE INDEX idx_matches_status
ON matches(status);

-- Fast lookup of matches that need scheduling or are in progress
CREATE INDEX idx_matches_scheduled_at
ON matches(scheduled_at)
WHERE scheduled_at IS NOT NULL;


-- ============================================================
-- 5. MATCH LINEUPS
-- ============================================================

-- One lineup per team per match.
-- team_id and submitted_by are cross-service references — no FK constraints.

CREATE TABLE match_lineups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    match_id UUID NOT NULL
        REFERENCES matches(id)
        ON DELETE CASCADE,

    -- Cross-service reference to tournament_db.teams — no FK constraint
    team_id UUID NOT NULL,

    -- Cross-service reference — the captain who submitted this lineup
    submitted_by UUID NOT NULL,

    status VARCHAR(10) NOT NULL DEFAULT 'SUBMITTED'
        CHECK (
            status IN (
                'SUBMITTED',
                'CONFIRMED',
                'OVERRIDDEN'
            )
        ),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- One lineup per team per match
    UNIQUE (match_id, team_id)
);


-- ============================================================
-- MATCH LINEUP INDEXES
-- ============================================================

CREATE INDEX idx_match_lineups_match_id
ON match_lineups(match_id);


-- ============================================================
-- 6. MATCH LINEUP PLAYERS
-- ============================================================

-- Players selected in a submitted lineup.
-- participant_id is a cross-service reference — no FK constraint.

CREATE TABLE match_lineup_players (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    lineup_id UUID NOT NULL
        REFERENCES match_lineups(id)
        ON DELETE CASCADE,

    -- Cross-service reference to tournament_db.tournament_participants
    participant_id UUID NOT NULL,

    squad_role VARCHAR(10) NOT NULL
        CHECK (squad_role IN ('MAIN', 'SUBSTITUTE')),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- A participant can appear only once per lineup
    UNIQUE (lineup_id, participant_id)
);


-- ============================================================
-- MATCH LINEUP PLAYER INDEXES
-- ============================================================

CREATE INDEX idx_match_lineup_players_lineup_id
ON match_lineup_players(lineup_id);


-- ============================================================
-- 7. MATCH RESULTS
-- ============================================================

-- Stores submitted match results.
-- submission_number preserves history when a result is re-submitted
-- after a dispute (each new submission increments it).
-- winner_team_id is server-derived, not client-supplied.
-- submitted_by is a cross-service reference — no FK constraint.

CREATE TABLE match_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    match_id UUID NOT NULL
        REFERENCES matches(id)
        ON DELETE CASCADE,

    submission_number INTEGER NOT NULL
        CHECK (submission_number >= 1),

    -- Cross-service reference — the captain who submitted the result
    submitted_by UUID NOT NULL,

    home_score INTEGER NOT NULL
        CHECK (home_score >= 0),

    away_score INTEGER NOT NULL
        CHECK (away_score >= 0),

    -- Server-derived; cross-service reference to tournament_db.teams
    winner_team_id UUID NOT NULL,

    status VARCHAR(10) NOT NULL DEFAULT 'PENDING'
        CHECK (
            status IN (
                'PENDING',
                'CONFIRMED',
                'DISPUTED',
                'REJECTED'
            )
        ),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Preserves full submission history within a match
    UNIQUE (match_id, submission_number)
);


-- ============================================================
-- MATCH RESULT INDEXES
-- ============================================================

CREATE INDEX idx_match_results_match_id
ON match_results(match_id);

-- Fast lookup of the current active (PENDING or CONFIRMED) result
CREATE INDEX idx_match_results_active
ON match_results(match_id)
WHERE status IN ('PENDING', 'CONFIRMED');


-- ============================================================
-- 8. DISPUTES
-- ============================================================

-- Tracks a disputed match result awaiting owner resolution.
-- Only the tournament owner may resolve a dispute.
-- disputed_by and resolved_by are cross-service references — no FK constraints.

CREATE TABLE disputes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    match_id UUID NOT NULL
        REFERENCES matches(id)
        ON DELETE CASCADE,

    match_result_id UUID NOT NULL
        REFERENCES match_results(id)
        ON DELETE CASCADE,

    -- Cross-service reference — the captain who raised the dispute
    disputed_by UUID NOT NULL,

    reason TEXT,

    -- Populated by the tournament owner when resolving
    resolved_by UUID,

    resolution TEXT,

    status VARCHAR(10) NOT NULL DEFAULT 'OPEN'
        CHECK (status IN ('OPEN', 'RESOLVED')),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- One active dispute per result
    UNIQUE (match_result_id)
);


-- ============================================================
-- DISPUTE INDEXES
-- ============================================================

CREATE INDEX idx_disputes_match_id
ON disputes(match_id);

CREATE INDEX idx_disputes_status
ON disputes(match_id, status);
