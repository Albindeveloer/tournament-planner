# Auction Service — Manual Testing Guide

---

## Part 1 — Automated Tests

### Step 1 — Apply migrations to the test database

Run this once. Without it the tests will fail with a "table does not exist" error.

```powershell
$env:NODE_ENV = "test"
npm run migrate --workspace=@tournament-planner/auction-service
$env:NODE_ENV = "development"
```

You should see:
```
Applying migration: 001_create_auction_tables.sql
Migration applied: 001_create_auction_tables.sql
Database migrations completed successfully.
```

### Step 2 — Run the tests

```powershell
npm test --workspace=@tournament-planner/auction-service
```

Expected output:
```
Test Files  9 passed (9)
      Tests  135 passed (135)
```

---

## Part 2 — Manual Testing in Postman

### Step 1 — Apply migrations to the dev database

Run this once before starting the services:

```powershell
npm run migrate --workspace=@tournament-planner/auction-service
```

You should see:
```
Applying migration: 001_create_auction_tables.sql
Migration applied: 001_create_auction_tables.sql
Database migrations completed successfully.
```

---

### Step 2 — Start all required services

Open **four separate terminals** in the project root and run one command in each:

**Terminal 1:**
```powershell
npm run dev --workspace=@tournament-planner/auth-service
```

**Terminal 2:**
```powershell
npm run dev --workspace=@tournament-planner/tournament-service
```

**Terminal 3:**
```powershell
npm run dev --workspace=@tournament-planner/auction-service
```

**Terminal 4:**
```powershell
npm run dev --workspace=@tournament-planner/api-gateway
```

Wait until all four show a "listening on port" message before opening Postman.

| Service | Port |
|---|---|
| API Gateway | 3000 |
| Auth Service | 3001 |
| Tournament Service | 3002 |
| Auction Service | 3003 |

---

### Step 3 — Postman environment setup

You already have the **Api Gateway Local** environment with `gateway_url = http://localhost:3000`.

**For auction testing, use the `Api Gateway Local` environment.**

All auction requests go through the gateway. Do not call the auction service directly on port 3003 during manual testing.

#### Add the auction variables

1. In Postman, click **Environments** in the left sidebar.
2. Open **Api Gateway Local**.
3. Click **Add a new variable** at the bottom of the variable list and add these rows:

| Variable | Initial Value | Current Value |
|---|---|---|
| `auction_id` | *(leave empty)* | *(leave empty)* |
| `round_id` | *(leave empty)* | *(leave empty)* |
| `lot_id` | *(leave empty)* | *(leave empty)* |

4. Click **Save**.

Your `Api Gateway Local` environment now includes:

| Variable | Purpose |
|---|---|
| `gateway_url` | `http://localhost:3000` |
| `access_token` | Filled automatically by the Login request |
| `auction_id` | Filled automatically after Create Auction (see Request 1) |
| `round_id` | Filled automatically after Create Round (see Request 39) |
| `lot_id` | Filled automatically after Create Lot (see Request 48) |

> **Tip:** Every test in Part 2 assumes you run **Request 1 — Create Auction** first so that `auction_id` is populated. If you restart Postman or clear the environment, run Request 1 again before the GET/PATCH requests.

---

### Step 4 — Add an Auction Service folder to the collection

1. In Postman, click **Collections** in the left sidebar.
2. Open the **turnament-planner** collection.
3. Open the **API Gateway** folder inside it.
4. Right-click **API Gateway** → **Add Folder**. Name it **Auction Service**.

Your collection structure should now look like:

```
turnament-planner/
├── Auth Service/
├── API Gateway/
│   ├── Public Routes — No Token Required/
│   ├── Authentication Middleware/
│   ├── Tournament Service/
│   └── Auction Service/          ← newly added
```

---

### Step 5 — Get a valid access token

Select the **Api Gateway Local** environment from the environment dropdown (top-right corner of Postman).

In the collection, go to **API Gateway → Public Routes — No Token Required → Login** and send it.

If the request succeeds, `access_token` and `refresh_token` are saved to your `Api Gateway Local` environment automatically.

> If Login returns `401 INVALID_CREDENTIALS`, update the password in the Login body to match what is in the database, or re-register.

---

### Step 6 — Add the auction requests

Add each request below to the **API Gateway → Auction Service** folder.

For every request in this folder:
- Select environment: **Api Gateway Local**
- Authorization tab → Type: **Bearer Token** → Token: `{{access_token}}`

---

## Auction Creation

#### Request 1 — Create Auction (Minimal)

| Field | Value |
|---|---|
| Name | `Create Auction` |
| Method | `POST` |
| URL | `{{gateway_url}}/api/v1/auctions` |

Authorization: Bearer Token → `{{access_token}}`.

Body → raw → JSON:
```json
{
  "tournament_id": "00000000-0000-0000-0000-000000000002"
}
```

> This UUID represents a tournament. It does not need to exist in `tournament_db` — the auction service stores it as a cross-service reference with no FK constraint.

Scripts → Post-response:
```javascript
const body = pm.response.json();
if (body.data && body.data.auction) {
  pm.environment.set("auction_id", body.data.auction.id);
}
```

Expected response — **201 Created**:
```json
{
  "data": {
    "auction": {
      "id": "<uuid>",
      "tournament_id": "00000000-0000-0000-0000-000000000002",
      "status": "DRAFT",
      "bid_increment": 1,
      "created_at": "<timestamp>",
      "updated_at": "<timestamp>"
    }
  }
}
```

**What to verify:**
- `status` is `DRAFT` — always, regardless of input
- `bid_increment` is `1` — the default when not provided
- `auction_id` is now saved — open the `Api Gateway Local` environment and confirm the Current Value column shows a UUID

---

#### Request 2 — Create Auction (With bid_increment)

Duplicate Request 1. Name it `Create Auction (Custom Increment)`.

Use a **different** `tournament_id` (since only one auction is allowed per tournament):

Body → raw → JSON:
```json
{
  "tournament_id": "00000000-0000-0000-0000-000000000003",
  "bid_increment": 5.50
}
```

Expected response — **201 Created**:
```json
{
  "data": {
    "auction": {
      "tournament_id": "00000000-0000-0000-0000-000000000003",
      "status": "DRAFT",
      "bid_increment": 5.5,
      ...
    }
  }
}
```

**What to verify:**
- `bid_increment` is `5.5` (not `5.50` — trailing zeros are stripped when parsed to float)
- `status` is `DRAFT`

---

#### Request 3 — No Token → 401

Duplicate Request 1. Name it `Create Auction — No Token`.

Authorization tab → Type: **No Auth**.

Expected: **401 Unauthorized**
```json
{
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Authentication required",
    "details": null
  }
}
```

---

#### Request 4 — Missing tournament_id → 400

Duplicate Request 1. Name it `Create Auction — Missing tournament_id`.

Body → raw → JSON:
```json
{
  "bid_increment": 5
}
```

Expected: **400 Bad Request**
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [...]
  }
}
```

---

#### Request 5 — Invalid tournament_id (not UUID) → 400

Duplicate Request 1. Name it `Create Auction — Invalid tournament_id`.

Body → raw → JSON:
```json
{
  "tournament_id": "not-a-valid-uuid"
}
```

Expected: **400 Bad Request** with `VALIDATION_ERROR`.

> `tournament_id` must be a UUID format (`xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`). The route schema enforces `format: "uuid"`.

---

#### Request 6 — bid_increment Zero → 400

Duplicate Request 1. Name it `Create Auction — bid_increment Zero`.

Body → raw → JSON:
```json
{
  "tournament_id": "00000000-0000-0000-0000-000000000004",
  "bid_increment": 0
}
```

Expected: **400 Bad Request** with `VALIDATION_ERROR`.

> `bid_increment` must be `>= 0.01`. Zero and negative values are rejected at the route schema level before they reach the database.

---

#### Request 7 — Negative bid_increment → 400

Duplicate Request 6. Name it `Create Auction — Negative bid_increment`.

Body → raw → JSON:
```json
{
  "tournament_id": "00000000-0000-0000-0000-000000000004",
  "bid_increment": -10
}
```

Expected: **400 Bad Request** with `VALIDATION_ERROR`.

---

#### Request 8 — Unknown Field → 400

Duplicate Request 1. Name it `Create Auction — Extra Field`.

Body → raw → JSON:
```json
{
  "tournament_id": "00000000-0000-0000-0000-000000000005",
  "status": "IN_PROGRESS"
}
```

Expected: **400 Bad Request** with `VALIDATION_ERROR`.

> `additionalProperties: false` is enforced. You cannot inject `status` or any field not explicitly in the schema. Auction status is controlled only through lifecycle endpoints.

---

#### Request 9 — Duplicate tournament_id → 409

> **Pre-condition:** Request 1 must have been sent so an auction already exists for tournament `00000000-0000-0000-0000-000000000002`.

Duplicate Request 1. Name it `Create Auction — Duplicate`.

Send it again **without changing the tournament_id**.

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "AUCTION_ALREADY_EXISTS",
    "message": "An auction already exists for this tournament",
    "details": null
  }
}
```

> The `UNIQUE(tournament_id)` constraint on the `auctions` table enforces one auction per tournament. The PostgreSQL error code `23505` (unique violation) is caught at the service layer and translated into this application error.

---

## Get Auction

#### Request 10 — Get Auction

| Field | Value |
|---|---|
| Name | `Get Auction` |
| Method | `GET` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}` |

No body. Authorization: Bearer Token → `{{access_token}}`.

Expected response — **200 OK**:
```json
{
  "data": {
    "auction": {
      "id": "{{auction_id}}",
      "tournament_id": "00000000-0000-0000-0000-000000000002",
      "status": "DRAFT",
      "bid_increment": 1,
      "created_at": "<timestamp>",
      "updated_at": "<timestamp>"
    }
  }
}
```

**What to verify:**
- `id` matches `auction_id` in your environment
- All fields are present
- `bid_increment` is a number, not a string

> **Why bid_increment is a number:** The database stores `bid_increment` as `NUMERIC(10, 2)`. PostgreSQL's `pg` driver returns NUMERIC columns as strings by default. The auction repository explicitly parses it to a JavaScript float before returning the row.

---

#### Request 11 — Get Auction — Not Found → 404

Duplicate Request 10. Name it `Get Auction — Not Found`.

Change the URL to:
```
{{gateway_url}}/api/v1/auctions/00000000-0000-0000-0000-000000000099
```

Expected: **404 Not Found**
```json
{
  "error": {
    "code": "AUCTION_NOT_FOUND",
    "message": "Auction not found",
    "details": null
  }
}
```

---

#### Request 12 — Get Auction — No Token → 401

Duplicate Request 10. Name it `Get Auction — No Token`.

Authorization tab → Type: **No Auth**.

Expected: **401 Unauthorized** with `UNAUTHORIZED`.

---

#### Request 13 — Get Auction — Invalid UUID in Path → 400

Duplicate Request 10. Name it `Get Auction — Invalid UUID`.

Change the URL to:
```
{{gateway_url}}/api/v1/auctions/not-a-uuid
```

Expected: **400 Bad Request** with `VALIDATION_ERROR`.

> The `:id` path parameter is validated as `format: "uuid"`. An invalid UUID is rejected before the request reaches the service layer.

---

## Update Auction

#### Request 14 — Update bid_increment (DRAFT)

| Field | Value |
|---|---|
| Name | `Update Auction` |
| Method | `PATCH` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}` |

Authorization: Bearer Token → `{{access_token}}`.

Body → raw → JSON:
```json
{
  "bid_increment": 10
}
```

Expected response — **200 OK**:
```json
{
  "data": {
    "auction": {
      "id": "{{auction_id}}",
      "tournament_id": "00000000-0000-0000-0000-000000000002",
      "status": "DRAFT",
      "bid_increment": 10,
      "created_at": "<timestamp>",
      "updated_at": "<timestamp>"
    }
  }
}
```

**What to verify:**
- `bid_increment` changed to `10`
- `status` is still `DRAFT` — PATCH cannot change auction status
- `updated_at` is newer than before

---

#### Request 15 — Update bid_increment to Decimal

Duplicate Request 14. Name it `Update Auction — Decimal Increment`.

Body → raw → JSON:
```json
{
  "bid_increment": 2.50
}
```

Expected: **200 OK** — `bid_increment` is `2.5` in the response.

---

#### Request 16 — Update Auction — Unknown Field → 400

Duplicate Request 14. Name it `Update Auction — Extra Field`.

Body → raw → JSON:
```json
{
  "status": "READY"
}
```

Expected: **400 Bad Request** with `VALIDATION_ERROR`.

> `status` is not in the allowed PATCH body. `additionalProperties: false` enforces this. Auction status transitions happen through dedicated lifecycle endpoints.

---

#### Request 17 — Update Auction — bid_increment Zero → 400

Duplicate Request 14. Name it `Update Auction — bid_increment Zero`.

Body → raw → JSON:
```json
{
  "bid_increment": 0
}
```

Expected: **400 Bad Request** with `VALIDATION_ERROR`.

---

#### Request 18 — Update Auction — Not Found → 404

Duplicate Request 14. Name it `Update Auction — Not Found`.

Change the URL to:
```
{{gateway_url}}/api/v1/auctions/00000000-0000-0000-0000-000000000099
```

Body → raw → JSON:
```json
{
  "bid_increment": 5
}
```

Expected: **404 Not Found** with `AUCTION_NOT_FOUND`.

---

#### Request 19 — Update Auction — Not DRAFT → 409

This test requires manually advancing the auction status in the database.

> **Pre-condition:** Run this SQL in your database client (pgAdmin or psql) against `auction_db`:
> ```sql
> UPDATE auctions SET status = 'READY' WHERE id = '<paste your auction_id here>';
> ```

Then send:

| Field | Value |
|---|---|
| Name | `Update Auction — Not DRAFT` |
| Method | `PATCH` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}` |

Body → raw → JSON:
```json
{
  "bid_increment": 20
}
```

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "AUCTION_NOT_MODIFIABLE",
    "message": "Auction can only be modified while in DRAFT status",
    "details": null
  }
}
```

> **After this test:** Reset the status back to `DRAFT` so subsequent requests work normally:
> ```sql
> UPDATE auctions SET status = 'DRAFT' WHERE id = '<your auction_id>';
> ```

---

#### Request 20 — Update Auction — No Token → 401

Duplicate Request 14. Name it `Update Auction — No Token`.

Authorization tab → Type: **No Auth**.

Expected: **401 Unauthorized** with `UNAUTHORIZED`.

---

## Auction Bidders

Bidders represent teams that will participate in the auction and place bids. Each bidder is identified by a `team_id` and a `captain_id` — the captain's user ID is what the service uses to identify who is placing a bid. Bidders can only be registered while the auction is in `DRAFT` status.

#### Request 21 — Add Bidder

| Field | Value |
|---|---|
| Name | `Add Bidder` |
| Method | `POST` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}/bidders` |

Authorization: Bearer Token → `{{access_token}}`.

Body → raw → JSON:
```json
{
  "team_id": "00000000-0000-0000-0000-000000000011",
  "captain_id": "00000000-0000-0000-0000-000000000021",
  "budget": 100
}
```

> These UUIDs represent a team and its captain. They do not need to exist in another service's database — the auction service stores them as cross-service references.

Expected response — **201 Created**:
```json
{
  "data": {
    "bidder": {
      "id": "<uuid>",
      "auction_id": "{{auction_id}}",
      "team_id": "00000000-0000-0000-0000-000000000011",
      "captain_id": "00000000-0000-0000-0000-000000000021",
      "budget": 100,
      "budget_remaining": 100,
      "created_at": "<timestamp>",
      "updated_at": "<timestamp>"
    }
  }
}
```

**What to verify:**
- `budget_remaining` equals `budget` on creation — no spending has occurred
- `budget` and `budget_remaining` are numbers, not strings (NUMERIC columns parsed to float at repository boundary)

---

#### Request 22 — Add Second Bidder

Duplicate Request 21. Name it `Add Bidder (Second Team)`.

Use a **different** `team_id` and `captain_id`:

Body → raw → JSON:
```json
{
  "team_id": "00000000-0000-0000-0000-000000000012",
  "captain_id": "00000000-0000-0000-0000-000000000022",
  "budget": 150
}
```

Expected: **201 Created** — a second bidder registered for the same auction.

> Two teams can be in the same auction. Only one auction per `team_id` per auction (`UNIQUE(auction_id, team_id)` enforces this).

---

#### Request 23 — Add Bidder — Duplicate Team → 409

Duplicate Request 21. Name it `Add Bidder — Duplicate Team`.

Send it again **without changing the body** (same `team_id` as Request 21).

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "BIDDER_ALREADY_EXISTS",
    "message": "This team is already registered as a bidder in this auction",
    "details": null
  }
}
```

---

#### Request 24 — Add Bidder — Budget Zero → 400

Duplicate Request 21. Name it `Add Bidder — Budget Zero`.

Body → raw → JSON:
```json
{
  "team_id": "00000000-0000-0000-0000-000000000013",
  "captain_id": "00000000-0000-0000-0000-000000000023",
  "budget": 0
}
```

Expected: **400 Bad Request** with `VALIDATION_ERROR`.

> `budget` must be `> 0` (`exclusiveMinimum: 0`). A team with zero budget cannot participate meaningfully in bidding.

---

#### Request 25 — Add Bidder — Missing Fields → 400

Duplicate Request 21. Name it `Add Bidder — Missing Fields`.

Body → raw → JSON:
```json
{
  "team_id": "00000000-0000-0000-0000-000000000013"
}
```

Expected: **400 Bad Request** with `VALIDATION_ERROR`.

> `team_id`, `captain_id`, and `budget` are all required. The route schema rejects the request if any are missing.

---

#### Request 26 — Add Bidder — Auction Not DRAFT → 409

This test requires an auction that is not in DRAFT status.

> **Pre-condition:** Run this SQL against `auction_db` to create a temporary non-DRAFT auction:
> ```sql
> INSERT INTO auctions (tournament_id, status, bid_increment)
> VALUES ('00000000-0000-0000-0000-000000000090', 'READY', 1)
> RETURNING id;
> ```
> Copy the returned `id` and use it as the `:id` in the URL for this request only.

Duplicate Request 21. Name it `Add Bidder — Auction Not DRAFT`.

Change the URL to:
```
{{gateway_url}}/api/v1/auctions/<the-ready-auction-id>/bidders
```

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "INVALID_AUCTION_STATUS",
    "message": "Bidders can only be registered while the auction is in DRAFT status",
    "details": null
  }
}
```

> Once the auction moves past DRAFT, the participant list is locked. Bidders and their budgets must be set before the auction is marked ready.

---

#### Request 27 — Add Bidder — Not Found → 404

Duplicate Request 21. Name it `Add Bidder — Not Found`.

Change the URL to:
```
{{gateway_url}}/api/v1/auctions/00000000-0000-0000-0000-000000000099/bidders
```

Expected: **404 Not Found** with `AUCTION_NOT_FOUND`.

---

#### Request 28 — Add Bidder — No Token → 401

Duplicate Request 21. Name it `Add Bidder — No Token`.

Authorization tab → Type: **No Auth**.

Expected: **401 Unauthorized** with `UNAUTHORIZED`.

---

#### Request 29 — List Bidders

| Field | Value |
|---|---|
| Name | `List Bidders` |
| Method | `GET` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}/bidders` |

No body. Authorization: Bearer Token → `{{access_token}}`.

Expected response — **200 OK**:
```json
{
  "data": {
    "bidders": [
      {
        "id": "<uuid>",
        "auction_id": "{{auction_id}}",
        "team_id": "00000000-0000-0000-0000-000000000011",
        "captain_id": "00000000-0000-0000-0000-000000000021",
        "budget": 100,
        "budget_remaining": 100,
        ...
      },
      {
        "team_id": "00000000-0000-0000-0000-000000000012",
        ...
      }
    ]
  }
}
```

**What to verify:**
- Both bidders from Requests 21 and 22 appear
- Results are ordered by `created_at ASC`

---

#### Request 30 — List Bidders — Not Found → 404

Duplicate Request 29. Name it `List Bidders — Not Found`.

Change the URL to:
```
{{gateway_url}}/api/v1/auctions/00000000-0000-0000-0000-000000000099/bidders
```

Expected: **404 Not Found** with `AUCTION_NOT_FOUND`.

---

## Auction Ready State

Marking an auction ready (`DRAFT → READY`) locks its configuration and signals that it is ready to begin. The service validates:
1. At least one bidder is registered
2. The linked tournament is in `TEAMS_FINALIZED` status
3. The linked tournament uses `AUCTION` formation mode

> **Testing the success path:** This endpoint makes a service call to the Tournament Service. To test it end-to-end:
> 1. Ensure all four services are running.
> 2. Create a tournament with `team_formation_mode: "AUCTION"` via the Tournament Service.
> 3. Advance it to `TEAMS_FINALIZED` status (using the tournament finalize-teams endpoint or directly via SQL against `tournament_db`).
> 4. Create a new auction linked to that tournament's id.
> 5. Add at least one bidder to that auction.
> 6. Send Request 31.
>
> **Quick approach (bypass for downstream testing):** If you want to test the lifecycle endpoints that come after READY without going through the full tournament setup, advance the auction directly:
> ```sql
> UPDATE auctions SET status = 'READY' WHERE id = '<your auction_id>';
> ```
> This is the same SQL shortcut used by Request 19.

---

#### Request 31 — Mark Auction Ready

| Field | Value |
|---|---|
| Name | `Mark Auction Ready` |
| Method | `POST` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}/ready` |

No body. Authorization: Bearer Token → `{{access_token}}`.

> **Pre-condition:** See the note above. At minimum, the auction must have at least one bidder (Requests 21–22) and be linked to a TEAMS_FINALIZED AUCTION tournament.

Expected response — **200 OK**:
```json
{
  "data": {
    "auction": {
      "id": "{{auction_id}}",
      "status": "READY",
      ...
    }
  }
}
```

**What to verify:**
- `status` changed from `DRAFT` to `READY`

---

#### Request 32 — Mark Auction Ready — No Bidders → 409

> **Pre-condition:** Create a fresh auction with no bidders:
> ```sql
> INSERT INTO auctions (tournament_id, status, bid_increment)
> VALUES ('00000000-0000-0000-0000-000000000091', 'DRAFT', 1)
> RETURNING id;
> ```

Duplicate Request 31. Name it `Mark Auction Ready — No Bidders`.

Change the URL to use the new auction's id.

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "NO_BIDDERS_REGISTERED",
    "message": "At least one bidder must be registered before the auction can be marked as ready",
    "details": null
  }
}
```

---

#### Request 33 — Mark Auction Ready — Not DRAFT → 409

> **Pre-condition:** The auction must already be in `READY` status (from Request 31, or via SQL shortcut).

Duplicate Request 31. Name it `Mark Auction Ready — Not DRAFT`.

Send it again against an auction that is already `READY`.

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "INVALID_STATUS_TRANSITION",
    "message": "Cannot transition auction from READY to READY",
    "details": null
  }
}
```

---

#### Request 34 — Mark Auction Ready — Not Found → 404

Duplicate Request 31. Name it `Mark Auction Ready — Not Found`.

Change the URL to:
```
{{gateway_url}}/api/v1/auctions/00000000-0000-0000-0000-000000000099/ready
```

Expected: **404 Not Found** with `AUCTION_NOT_FOUND`.

---

#### Request 35 — Mark Auction Ready — No Token → 401

Duplicate Request 31. Name it `Mark Auction Ready — No Token`.

Authorization tab → Type: **No Auth**.

Expected: **401 Unauthorized** with `UNAUTHORIZED`.

---

## Start Auction

Starting the auction transitions it from `READY` to `IN_PROGRESS`. Once `IN_PROGRESS`, rounds and lots can be opened and bidding begins.

> **Pre-condition for all Start Auction requests:** `auction_id` must point to an auction in `READY` status. Use the SQL shortcut if you have not completed Request 31:
> ```sql
> UPDATE auctions SET status = 'READY' WHERE id = '<your auction_id>';
> ```

---

#### Request 36 — Start Auction

| Field | Value |
|---|---|
| Name | `Start Auction` |
| Method | `POST` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}/start` |

No body. Authorization: Bearer Token → `{{access_token}}`.

Expected response — **200 OK**:
```json
{
  "data": {
    "auction": {
      "id": "{{auction_id}}",
      "status": "IN_PROGRESS",
      ...
    }
  }
}
```

**What to verify:**
- `status` changed from `READY` to `IN_PROGRESS`

---

#### Request 37 — Start Auction — Not READY → 409

> **Pre-condition:** The auction must now be in `IN_PROGRESS` from Request 36.

Duplicate Request 36. Name it `Start Auction — Not READY`.

Send it again against the same auction (which is now `IN_PROGRESS`).

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "INVALID_STATUS_TRANSITION",
    "message": "Cannot transition auction from IN_PROGRESS to IN_PROGRESS",
    "details": null
  }
}
```

---

#### Request 38 — Start Auction — Not Found → 404

Duplicate Request 36. Name it `Start Auction — Not Found`.

Change the URL to:
```
{{gateway_url}}/api/v1/auctions/00000000-0000-0000-0000-000000000099/start
```

Expected: **404 Not Found** with `AUCTION_NOT_FOUND`.

---

#### Request 39 — Start Auction — No Token → 401

Duplicate Request 36. Name it `Start Auction — No Token`.

Authorization tab → Type: **No Auth**.

Expected: **401 Unauthorized** with `UNAUTHORIZED`.

---

## Auction Rounds

Rounds organise the auction into phases. Round 1 covers all players from the first pass; Round 2 (if needed) covers unsold players from Round 1. A maximum of **two rounds** per auction is enforced. Rounds can only be created when the auction is `READY` or `IN_PROGRESS`.

> **Pre-condition for all Round requests:** `auction_id` must point to an `IN_PROGRESS` auction (from Request 36, or via SQL: `UPDATE auctions SET status = 'IN_PROGRESS' WHERE id = '<auction_id>';`).

---

#### Request 40 — Create Round

| Field | Value |
|---|---|
| Name | `Create Round` |
| Method | `POST` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}/rounds` |

No body. Authorization: Bearer Token → `{{access_token}}`.

Scripts → Post-response:
```javascript
const body = pm.response.json();
if (body.data && body.data.round) {
  pm.environment.set("round_id", body.data.round.id);
}
```

Expected response — **201 Created**:
```json
{
  "data": {
    "round": {
      "id": "<uuid>",
      "auction_id": "{{auction_id}}",
      "round_number": 1,
      "status": "PENDING",
      "created_at": "<timestamp>",
      "updated_at": "<timestamp>"
    }
  }
}
```

**What to verify:**
- `round_number` is `1` — auto-assigned
- `status` is `PENDING`
- `round_id` is now saved in the environment

---

#### Request 41 — Create Round 2

Duplicate Request 40. Name it `Create Round 2`.

Do **not** change anything — the service automatically assigns `round_number: 2`.

Expected: **201 Created** with `round_number: 2`.

> Round 2 is for unsold players from Round 1. Creating it does not close Round 1 — rounds are independent and lots can be added to either one while they are PENDING.

---

#### Request 42 — Create Round — Maximum Rounds → 409

Duplicate Request 40. Name it `Create Round — Maximum Rounds`.

Send it a third time (Requests 40 and 41 already created 2 rounds).

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "MAXIMUM_ROUNDS_REACHED",
    "message": "An auction may have at most 2 rounds",
    "details": null
  }
}
```

---

#### Request 43 — Create Round — Wrong Auction Status → 409

> **Pre-condition:** Create a temporary DRAFT auction:
> ```sql
> INSERT INTO auctions (tournament_id, status, bid_increment)
> VALUES ('00000000-0000-0000-0000-000000000092', 'DRAFT', 1)
> RETURNING id;
> ```

Duplicate Request 40. Name it `Create Round — Wrong Status`.

Change the URL to use the DRAFT auction's id.

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "INVALID_AUCTION_STATUS",
    "message": "Rounds can only be created when the auction is READY or IN_PROGRESS",
    "details": null
  }
}
```

---

#### Request 44 — Create Round — Not Found → 404

Duplicate Request 40. Name it `Create Round — Not Found`.

Change the URL to:
```
{{gateway_url}}/api/v1/auctions/00000000-0000-0000-0000-000000000099/rounds
```

Expected: **404 Not Found** with `AUCTION_NOT_FOUND`.

---

#### Request 45 — Create Round — No Token → 401

Duplicate Request 40. Name it `Create Round — No Token`.

Authorization tab → Type: **No Auth**.

Expected: **401 Unauthorized** with `UNAUTHORIZED`.

---

#### Request 46 — List Rounds

| Field | Value |
|---|---|
| Name | `List Rounds` |
| Method | `GET` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}/rounds` |

No body. Authorization: Bearer Token → `{{access_token}}`.

Expected response — **200 OK**:
```json
{
  "data": {
    "rounds": [
      { "round_number": 1, "status": "PENDING", ... },
      { "round_number": 2, "status": "PENDING", ... }
    ]
  }
}
```

**What to verify:**
- Both rounds appear, ordered by `round_number ASC`

---

#### Request 47 — Get Round

| Field | Value |
|---|---|
| Name | `Get Round` |
| Method | `GET` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}` |

No body. Authorization: Bearer Token → `{{access_token}}`.

Expected response — **200 OK**: the round matching `round_id`.

---

#### Request 48 — Get Round — Not Found → 404

Duplicate Request 47. Name it `Get Round — Not Found`.

Change the URL to:
```
{{gateway_url}}/api/v1/auctions/{{auction_id}}/rounds/00000000-0000-0000-0000-000000000099
```

Expected: **404 Not Found** with `ROUND_NOT_FOUND`.

---

## Auction Lots

Lots are the individual player listings within a round. Each lot tracks a single participant being auctioned. Lots move through: `PENDING → LIVE → SOLD` or `PENDING → LIVE → UNSOLD`.

> **Pre-condition for all Lot requests:** `round_id` must be set (from Request 40). The auction must be `IN_PROGRESS`.

---

#### Request 49 — Create Lot

| Field | Value |
|---|---|
| Name | `Create Lot` |
| Method | `POST` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots` |

Authorization: Bearer Token → `{{access_token}}`.

Body → raw → JSON:
```json
{
  "participant_id": "00000000-0000-0000-0000-000000000031",
  "starting_price": 10
}
```

> `participant_id` is a cross-service reference to a tournament participant. It does not need to exist in another database.

Scripts → Post-response:
```javascript
const body = pm.response.json();
if (body.data && body.data.lot) {
  pm.environment.set("lot_id", body.data.lot.id);
}
```

Expected response — **201 Created**:
```json
{
  "data": {
    "lot": {
      "id": "<uuid>",
      "auction_round_id": "{{round_id}}",
      "participant_id": "00000000-0000-0000-0000-000000000031",
      "starting_price": 10,
      "current_bid": null,
      "current_bidder_id": null,
      "status": "PENDING",
      "winning_bid": null,
      "winning_bidder_id": null,
      "ends_at": null,
      "created_at": "<timestamp>",
      "updated_at": "<timestamp>"
    }
  }
}
```

**What to verify:**
- `status` is `PENDING`
- `current_bid`, `current_bidder_id`, `winning_bid`, `winning_bidder_id`, and `ends_at` are all `null` — no bidding has occurred
- `starting_price` is a number, not a string
- `lot_id` is now saved in the environment

---

#### Request 50 — Create Second Lot

Duplicate Request 49. Name it `Create Lot (Second Participant)`.

Change `participant_id` to a different UUID:

Body → raw → JSON:
```json
{
  "participant_id": "00000000-0000-0000-0000-000000000032",
  "starting_price": 5
}
```

Expected: **201 Created** — a second lot in the same round.

---

#### Request 51 — Create Lot — Duplicate Participant → 409

Duplicate Request 49. Name it `Create Lot — Duplicate Participant`.

Send it again **without changing** `participant_id` (same as Request 49).

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "PARTICIPANT_ALREADY_IN_ROUND",
    "message": "This participant already has a lot in this round",
    "details": null
  }
}
```

> `UNIQUE(auction_round_id, participant_id)` prevents the same player from appearing twice in the same round.

---

#### Request 52 — Create Lot — Starting Price Zero

Duplicate Request 49. Name it `Create Lot (Zero Starting Price)`.

Body → raw → JSON:
```json
{
  "participant_id": "00000000-0000-0000-0000-000000000033",
  "starting_price": 0
}
```

Expected: **201 Created**.

> A zero starting price is valid — the first bid just needs to be `>= 0`. This is useful when the owner wants any team to be able to claim an unsold player.

---

#### Request 53 — Create Lot — Round Not Found → 404

Duplicate Request 49. Name it `Create Lot — Round Not Found`.

Change the URL to:
```
{{gateway_url}}/api/v1/auctions/{{auction_id}}/rounds/00000000-0000-0000-0000-000000000099/lots
```

Expected: **404 Not Found** with `ROUND_NOT_FOUND`.

---

#### Request 54 — Create Lot — No Token → 401

Duplicate Request 49. Name it `Create Lot — No Token`.

Authorization tab → Type: **No Auth**.

Expected: **401 Unauthorized** with `UNAUTHORIZED`.

---

#### Request 55 — List Lots

| Field | Value |
|---|---|
| Name | `List Lots` |
| Method | `GET` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots` |

No body. Authorization: Bearer Token → `{{access_token}}`.

Expected response — **200 OK**:
```json
{
  "data": {
    "lots": [
      { "participant_id": "00000000-0000-0000-0000-000000000031", "status": "PENDING", ... },
      { "participant_id": "00000000-0000-0000-0000-000000000032", "status": "PENDING", ... },
      { "participant_id": "00000000-0000-0000-0000-000000000033", "status": "PENDING", ... }
    ]
  }
}
```

**What to verify:**
- All three lots appear, ordered by `created_at ASC`

---

#### Request 56 — Get Lot

| Field | Value |
|---|---|
| Name | `Get Lot` |
| Method | `GET` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots/{{lot_id}}` |

No body. Authorization: Bearer Token → `{{access_token}}`.

Expected response — **200 OK**: the lot matching `lot_id` with all fields.

---

#### Request 57 — Get Lot — Not Found → 404

Duplicate Request 56. Name it `Get Lot — Not Found`.

Change the URL to replace `{{lot_id}}` with:
```
00000000-0000-0000-0000-000000000099
```

Expected: **404 Not Found** with `LOT_NOT_FOUND`.

---

## Open Lot

Opening a lot transitions it from `PENDING` to `LIVE` and sets `ends_at` based on the configured lot duration. Only one lot can be LIVE at a time per auction.

---

#### Request 58 — Open Lot

| Field | Value |
|---|---|
| Name | `Open Lot` |
| Method | `POST` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots/{{lot_id}}/open` |

No body. Authorization: Bearer Token → `{{access_token}}`.

Expected response — **200 OK**:
```json
{
  "data": {
    "lot": {
      "id": "{{lot_id}}",
      "status": "LIVE",
      "ends_at": "<timestamp>",
      ...
    }
  }
}
```

**What to verify:**
- `status` is `LIVE`
- `ends_at` is set to a future timestamp

---

#### Request 59 — Open Lot — Another Lot Already Live → 409

> **Pre-condition:** The lot from Request 58 must still be `LIVE`. Do not close it yet.

Duplicate Request 58. Name it `Open Lot — Already Live`.

Change `{{lot_id}}` in the URL to the second lot's id (from Request 50). To find it, send Request 55 (List Lots) and copy the `id` of the second lot.

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "LOT_ALREADY_LIVE",
    "message": "Another lot is already LIVE in this auction",
    "details": null
  }
}
```

> Only one lot can be LIVE at a time across the entire auction (not just the round). This prevents simultaneous bidding on two players.

---

#### Request 60 — Open Lot — Not PENDING → 409

The lot from Request 58 is currently `LIVE`. Try to open it again.

Duplicate Request 58. Name it `Open Lot — Not PENDING`.

Send it against `{{lot_id}}` (which is now `LIVE`).

> You must first close the LIVE lot (Request 61) before this test makes sense. Alternatively, run this request now — the `LOT_ALREADY_LIVE` check fires first, so you will get that error. To get `INVALID_LOT_STATUS` specifically, close the lot first (making it `UNSOLD`), then try to open it again.

After closing (Request 61 or 62), send this request:

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "INVALID_LOT_STATUS",
    "message": "Only a PENDING lot can be opened",
    "details": null
  }
}
```

---

## Close Lot

Closing a lot resolves its outcome:
- **No bids placed:** lot becomes `UNSOLD`
- **Bids placed:** lot becomes `SOLD`, budget is deducted, allocation is created

---

#### Request 61 — Close Lot — UNSOLD (No Bids)

> **Pre-condition:** `{{lot_id}}` must be `LIVE` (from Request 58) and no bids must have been placed on it. If you have already placed a bid (Request 66+), skip to Request 62 instead.

| Field | Value |
|---|---|
| Name | `Close Lot — UNSOLD` |
| Method | `POST` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots/{{lot_id}}/close` |

No body. Authorization: Bearer Token → `{{access_token}}`.

Expected response — **200 OK**:
```json
{
  "data": {
    "lot": {
      "id": "{{lot_id}}",
      "status": "UNSOLD",
      "current_bid": null,
      "current_bidder_id": null,
      "winning_bid": null,
      "winning_bidder_id": null,
      ...
    }
  }
}
```

**What to verify:**
- `status` is `UNSOLD`
- All bid fields remain `null` — no allocation was created for an unsold lot
- No `PlayerAllocated` event is published (verify via RabbitMQ management console if available)

---

#### Request 62 — Close Lot — SOLD (After Bid)

> **Pre-condition:** You must place a bid on the lot first. Follow the **Place Bid** section (Requests 66–68), then return here.
>
> The lot must be `LIVE` with at least one bid placed (`current_bidder_id` is not `null`).

| Field | Value |
|---|---|
| Name | `Close Lot — SOLD` |
| Method | `POST` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots/{{lot_id}}/close` |

No body. Authorization: Bearer Token → `{{access_token}}`.

Expected response — **200 OK**:
```json
{
  "data": {
    "lot": {
      "id": "{{lot_id}}",
      "status": "SOLD",
      "current_bid": <bid amount>,
      "current_bidder_id": "<bidder uuid>",
      "winning_bid": <bid amount>,
      "winning_bidder_id": "<bidder uuid>",
      ...
    }
  }
}
```

**What to verify:**
- `status` is `SOLD`
- `winning_bid` and `winning_bidder_id` are populated and match `current_bid` / `current_bidder_id`
- After this request: check the winning bidder's `budget_remaining` via List Bidders (Request 29) — it should have decreased by `winning_bid`
- An allocation record was created — verify via List Allocations (Request 73)

---

#### Request 63 — Close Lot — Not LIVE → 409

> **Pre-condition:** The lot must be in a non-LIVE status (e.g., `UNSOLD` from Request 61 or `SOLD` from Request 62).

Duplicate Request 61. Name it `Close Lot — Not LIVE`.

Send it against the already-closed `{{lot_id}}`.

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "INVALID_LOT_STATUS",
    "message": "Only a LIVE lot can be closed",
    "details": null
  }
}
```

---

#### Request 64 — Close Lot — Not Found → 404

Duplicate Request 61. Name it `Close Lot — Not Found`.

Change `{{lot_id}}` in the URL to:
```
00000000-0000-0000-0000-000000000099
```

Expected: **404 Not Found** with `LOT_NOT_FOUND`.

---

## Place Bid

Bidders place bids on LIVE lots. The bidder is identified by the `x-user-id` header (the captain's user ID) — the system looks up which team they represent. Bids are validated against the minimum amount and the bidder's remaining budget.

> **Pre-condition for all Bid requests:** A lot must be LIVE. Open a fresh lot (Request 58 on a PENDING lot from your round). The bidder must be registered (Request 21 or 22).
>
> The URL structure for bids is different: it goes directly to `auctions/:id/lots/:lotId/bids` — the round is **not** in the path.

---

#### Request 65 — Place Bid (First Bid)

| Field | Value |
|---|---|
| Name | `Place Bid` |
| Method | `POST` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}/lots/{{lot_id}}/bids` |

Authorization: Bearer Token → `{{access_token}}`.

> **Important:** The token used here must belong to a user whose ID matches the `captain_id` of one of the registered bidders (Requests 21–22). By default, `access_token` belongs to the user you logged in as. If that user's ID matches `00000000-0000-0000-0000-000000000021` or `00000000-0000-0000-0000-000000000022`, this test works as-is. If not, see the note below.

> **Note on captain identity:** In production, the captain UUIDs in Request 21 and 22 would be real user IDs from the auth service. For local testing, register a user and add their actual user ID as the `captain_id` when creating bidders, so that your login token's `x-user-id` matches a registered bidder.

Body → raw → JSON:
```json
{
  "amount": 10
}
```

Expected response — **201 Created**:
```json
{
  "data": {
    "bid": {
      "id": "<uuid>",
      "auction_lot_id": "{{lot_id}}",
      "bidder_id": "<bidder uuid>",
      "amount": 10,
      "created_at": "<timestamp>"
    }
  }
}
```

**What to verify:**
- `amount` is a number, not a string
- After this request, send Request 56 (Get Lot) and verify `current_bid` is now `10` and `current_bidder_id` is set

---

#### Request 66 — Place Bid — Subsequent Bid (Raise)

Duplicate Request 65. Name it `Place Bid — Raise`.

Raise the bid. With `bid_increment = 10` (from Request 14), the minimum next bid is `current_bid + 10 = 20`:

Body → raw → JSON:
```json
{
  "amount": 20
}
```

Expected: **201 Created** — the lot's `current_bid` is now `20`.

---

#### Request 67 — Place Bid — Lot Not LIVE → 409

> **Pre-condition:** Close the current lot first (Request 61 or 62), making it `UNSOLD` or `SOLD`.

Duplicate Request 65. Name it `Place Bid — Lot Not LIVE`.

Send a bid against the now-closed `{{lot_id}}`.

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "LOT_NOT_LIVE",
    "message": "Bids can only be placed on a LIVE lot",
    "details": null
  }
}
```

---

#### Request 68 — Place Bid — Bid Too Low → 409

> **Pre-condition:** A lot must be LIVE. Open a fresh lot.

Duplicate Request 65. Name it `Place Bid — Too Low`.

Send a bid amount below the starting price (e.g., `starting_price` is 10, send 5):

Body → raw → JSON:
```json
{
  "amount": 5
}
```

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "BID_TOO_LOW",
    "message": "Bid must be at least 10",
    "details": null
  }
}
```

> On the first bid, minimum is `starting_price`. On subsequent bids, minimum is `current_bid + bid_increment`.

---

#### Request 69 — Place Bid — Insufficient Budget → 409

Duplicate Request 65. Name it `Place Bid — Insufficient Budget`.

Send an amount greater than the bidder's `budget_remaining` (e.g., `9999`):

Body → raw → JSON:
```json
{
  "amount": 9999
}
```

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "INSUFFICIENT_BUDGET",
    "message": "Insufficient budget: remaining <n>, bid 9999",
    "details": null
  }
}
```

---

#### Request 70 — Place Bid — Not a Registered Bidder → 403

> **Pre-condition:** Log in as a user whose ID does **not** match any registered bidder's `captain_id`. Use their token for this request.

Duplicate Request 65. Name it `Place Bid — Not Registered`.

Expected: **403 Forbidden**
```json
{
  "error": {
    "code": "BIDDER_NOT_REGISTERED",
    "message": "You are not a registered bidder in this auction",
    "details": null
  }
}
```

> This is a **403**, not 401. The user is authenticated but not authorised to bid in this specific auction.

---

#### Request 71 — Place Bid — Lot Not Found → 404

Duplicate Request 65. Name it `Place Bid — Not Found`.

Change `{{lot_id}}` in the URL to:
```
00000000-0000-0000-0000-000000000099
```

Expected: **404 Not Found** with `LOT_NOT_FOUND`.

---

#### Request 72 — Place Bid — No Token → 401

Duplicate Request 65. Name it `Place Bid — No Token`.

Authorization tab → Type: **No Auth**.

Expected: **401 Unauthorized** with `UNAUTHORIZED`.

---

## Allocations

Allocations record which team won each participant. They are created automatically when a lot is closed as SOLD (via `closeLot`) or when unsold players are distributed via auto-allocate. Each allocation has a type: `AUCTION` (sold in a bidding round) or `AUTO_ALLOCATION` (distributed without bidding).

---

#### Request 73 — List Allocations

| Field | Value |
|---|---|
| Name | `List Allocations` |
| Method | `GET` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}/allocations` |

No body. Authorization: Bearer Token → `{{access_token}}`.

Expected response — **200 OK**:
```json
{
  "data": {
    "allocations": [
      {
        "id": "<uuid>",
        "auction_id": "{{auction_id}}",
        "auction_lot_id": "<lot uuid>",
        "participant_id": "<participant uuid>",
        "bidder_id": "<bidder uuid>",
        "allocation_type": "AUCTION",
        "created_at": "<timestamp>"
      }
    ]
  }
}
```

**What to verify:**
- An entry exists for each SOLD lot
- `allocation_type` is `AUCTION`
- Ordered by `created_at ASC`

> **If no lots have been sold yet**, this returns `{ "data": { "allocations": [] } }`. That is correct — an empty array, not 404.

---

#### Request 74 — List Allocations — Not Found → 404

Duplicate Request 73. Name it `List Allocations — Not Found`.

Change the URL to:
```
{{gateway_url}}/api/v1/auctions/00000000-0000-0000-0000-000000000099/allocations
```

Expected: **404 Not Found** with `AUCTION_NOT_FOUND`.

---

## Auto-Allocate

Auto-allocate distributes all unsold, unallocated players to bidders. It runs a round-robin distribution sorted by `budget_remaining DESC` (teams with more remaining budget get players first). It can only run while the auction is `IN_PROGRESS`.

---

#### Request 75 — Auto Allocate

> **Pre-condition:** At least one lot must be `UNSOLD` and unallocated (a lot that was closed without any bids). Ensure you have an UNSOLD lot from earlier testing.

| Field | Value |
|---|---|
| Name | `Auto Allocate` |
| Method | `POST` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}/auto-allocate` |

No body. Authorization: Bearer Token → `{{access_token}}`.

Expected response — **200 OK**:
```json
{
  "data": {
    "allocations": [
      {
        "id": "<uuid>",
        "auction_id": "{{auction_id}}",
        "participant_id": "<participant uuid>",
        "bidder_id": "<bidder uuid>",
        "allocation_type": "AUTO_ALLOCATION",
        "created_at": "<timestamp>"
      }
    ]
  }
}
```

**What to verify:**
- `allocation_type` is `AUTO_ALLOCATION`
- One allocation per unsold player
- After this request, `List Allocations` (Request 73) should include both AUCTION and AUTO_ALLOCATION records

---

#### Request 76 — Auto Allocate — No Unsold Lots → 200 (Empty)

> **Pre-condition:** Run Request 75 first so all unsold lots are allocated. Then run again.

Duplicate Request 75. Name it `Auto Allocate — No Unsold Lots`.

Expected: **200 OK**
```json
{
  "data": {
    "allocations": []
  }
}
```

> Auto-allocate is **idempotent** — when no unsold unallocated lots remain, it returns an empty list rather than an error. Safe to call multiple times.

---

#### Request 77 — Auto Allocate — Not IN_PROGRESS → 409

> **Pre-condition:** Create a temporary auction in DRAFT status:
> ```sql
> INSERT INTO auctions (tournament_id, status, bid_increment)
> VALUES ('00000000-0000-0000-0000-000000000093', 'DRAFT', 1)
> RETURNING id;
> ```

Duplicate Request 75. Name it `Auto Allocate — Not IN_PROGRESS`.

Change the URL to use the DRAFT auction's id.

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "INVALID_STATUS_TRANSITION",
    "message": "Cannot auto-allocate when auction status is DRAFT",
    "details": null
  }
}
```

---

#### Request 78 — Auto Allocate — Not Found → 404

Duplicate Request 75. Name it `Auto Allocate — Not Found`.

Change the URL to:
```
{{gateway_url}}/api/v1/auctions/00000000-0000-0000-0000-000000000099/auto-allocate
```

Expected: **404 Not Found** with `AUCTION_NOT_FOUND`.

---

## Complete Auction

Completing an auction transitions it to `COMPLETED`. All lots must be in a terminal status (`SOLD` or `UNSOLD`) — no `PENDING` or `LIVE` lots may remain. A `AuctionCompleted` event is published to RabbitMQ on success.

---

#### Request 79 — Complete Auction

> **Pre-condition:** All lots in the auction must be closed (no `PENDING` or `LIVE` lots). Ensure all lots from earlier testing have been opened and closed.

| Field | Value |
|---|---|
| Name | `Complete Auction` |
| Method | `POST` |
| URL | `{{gateway_url}}/api/v1/auctions/{{auction_id}}/complete` |

No body. Authorization: Bearer Token → `{{access_token}}`.

Expected response — **200 OK**:
```json
{
  "data": {
    "auction": {
      "id": "{{auction_id}}",
      "status": "COMPLETED",
      ...
    }
  }
}
```

**What to verify:**
- `status` is `COMPLETED`

---

#### Request 80 — Complete Auction — Active Lots Remain → 409

> **Pre-condition:** At least one lot must still be `PENDING` or `LIVE` in the auction.

Duplicate Request 79. Name it `Complete Auction — Active Lots`.

Create a fresh scenario: create a new auction, start it, create a round, create a lot but do **not** close it, then try to complete.

> Alternatively, open a lot (Request 58) on a fresh lot and then immediately try to complete — the LIVE lot will block it.

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "ACTIVE_LOTS_REMAINING",
    "message": "Auction cannot be completed while PENDING or LIVE lots remain",
    "details": null
  }
}
```

---

#### Request 81 — Complete Auction — Not IN_PROGRESS → 409

> **Pre-condition:** The auction must now be `COMPLETED` from Request 79.

Duplicate Request 79. Name it `Complete Auction — Not IN_PROGRESS`.

Send it again against the already-completed auction.

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "INVALID_STATUS_TRANSITION",
    "message": "Cannot complete auction from COMPLETED",
    "details": null
  }
}
```

---

#### Request 82 — Complete Auction — Not Found → 404

Duplicate Request 79. Name it `Complete Auction — Not Found`.

Change the URL to:
```
{{gateway_url}}/api/v1/auctions/00000000-0000-0000-0000-000000000099/complete
```

Expected: **404 Not Found** with `AUCTION_NOT_FOUND`.

---

#### Request 83 — Complete Auction — No Token → 401

Duplicate Request 79. Name it `Complete Auction — No Token`.

Authorization tab → Type: **No Auth**.

Expected: **401 Unauthorized** with `UNAUTHORIZED`.

---

## Cancel Auction

Cancellation is allowed from any non-terminal status: `DRAFT`, `READY`, or `IN_PROGRESS`. It is blocked once the auction has reached `COMPLETED` or `CANCELLED`.

---

#### Request 84 — Cancel Auction — From DRAFT

> **Pre-condition:** Create a fresh DRAFT auction:
> ```sql
> INSERT INTO auctions (tournament_id, status, bid_increment)
> VALUES ('00000000-0000-0000-0000-000000000094', 'DRAFT', 1)
> RETURNING id;
> ```
> Copy the returned id for the URL.

| Field | Value |
|---|---|
| Name | `Cancel Auction — From DRAFT` |
| Method | `POST` |
| URL | `{{gateway_url}}/api/v1/auctions/<draft-auction-id>/cancel` |

No body. Authorization: Bearer Token → `{{access_token}}`.

Expected response — **200 OK**:
```json
{
  "data": {
    "auction": {
      "status": "CANCELLED",
      ...
    }
  }
}
```

---

#### Request 85 — Cancel Auction — From READY

> **Pre-condition:** Create a fresh READY auction:
> ```sql
> INSERT INTO auctions (tournament_id, status, bid_increment)
> VALUES ('00000000-0000-0000-0000-000000000095', 'READY', 1)
> RETURNING id;
> ```

Duplicate Request 84. Name it `Cancel Auction — From READY`.

Change the URL to use the new auction's id.

Expected: **200 OK** with `status: "CANCELLED"`.

---

#### Request 86 — Cancel Auction — From IN_PROGRESS

> **Pre-condition:** Create a fresh IN_PROGRESS auction:
> ```sql
> INSERT INTO auctions (tournament_id, status, bid_increment)
> VALUES ('00000000-0000-0000-0000-000000000096', 'IN_PROGRESS', 1)
> RETURNING id;
> ```

Duplicate Request 84. Name it `Cancel Auction — From IN_PROGRESS`.

Change the URL to use the new auction's id.

Expected: **200 OK** with `status: "CANCELLED"`.

---

#### Request 87 — Cancel Auction — From COMPLETED → 409

> **Pre-condition:** The auction from Request 79 is in `COMPLETED` status.

Duplicate Request 84. Name it `Cancel Auction — From COMPLETED`.

Change the URL to use the completed `auction_id`.

Expected: **409 Conflict**
```json
{
  "error": {
    "code": "INVALID_STATUS_TRANSITION",
    "message": "Cannot cancel auction from COMPLETED",
    "details": null
  }
}
```

---

#### Request 88 — Cancel Auction — Already Cancelled → 409

> **Pre-condition:** Use the CANCELLED auction from Request 84.

Duplicate Request 84. Name it `Cancel Auction — Already CANCELLED`.

Send it again against the already-cancelled auction.

Expected: **409 Conflict** with `INVALID_STATUS_TRANSITION`.

---

#### Request 89 — Cancel Auction — Not Found → 404

Duplicate Request 84. Name it `Cancel Auction — Not Found`.

Change the URL to:
```
{{gateway_url}}/api/v1/auctions/00000000-0000-0000-0000-000000000099/cancel
```

Expected: **404 Not Found** with `AUCTION_NOT_FOUND`.

---

#### Request 90 — Cancel Auction — No Token → 401

Duplicate Request 84. Name it `Cancel Auction — No Token`.

Authorization tab → Type: **No Auth**.

Expected: **401 Unauthorized** with `UNAUTHORIZED`.

---

## Architecture Note — Cross-Service Ownership

The auction service does not verify that the caller is the tournament owner. The `auctions` table stores only `tournament_id` as a cross-service reference — there is no `owner_id` column. Verifying tournament ownership would require a synchronous REST call to the Tournament Service, which is wired up only for the mark-ready endpoint (to verify `TEAMS_FINALIZED` status and `AUCTION` formation mode).

This means:
- Any authenticated user can create an auction for any `tournament_id` UUID.
- Any authenticated user can register bidders, start, cancel, or complete an auction.
- Authorization is intentionally deferred until cross-service ownership enforcement is implemented.
- The automated tests confirm all other business rules (validation, uniqueness, status guards, budget enforcement, locking) work correctly.

This is a known, deliberate limitation at this stage of the implementation.

---

## End-to-End Lifecycle Summary

The recommended sequence for a full manual walkthrough:

1. **Create Auction** (Request 1) — DRAFT
2. **Add Bidders** (Requests 21–22) — register two teams
3. **Advance to READY** — via mark-ready endpoint (Request 31) or SQL shortcut
4. **Start Auction** (Request 36) — IN_PROGRESS
5. **Create Round** (Request 40) — PENDING
6. **Create Lots** (Requests 49–50) — one per player
7. **Open Lot** (Request 58) — LIVE
8. **Place Bid** (Request 65) — bid placed
9. **Close Lot as SOLD** (Request 62) — allocation created
10. **Open Next Lot** (Request 58 on second lot) — LIVE
11. **Close Lot as UNSOLD** (Request 61) — no bids placed
12. **Auto-Allocate** (Request 75) — unsold player distributed
13. **Complete Auction** (Request 79) — COMPLETED

---

## Summary Table

| # | Name | Method | URL | Expected |
|---|---|---|---|---|
| 1 | Create Auction | POST | `/api/v1/auctions` | 201 |
| 2 | Create Auction (Custom Increment) | POST | `/api/v1/auctions` | 201 |
| 3 | Create Auction — No Token | POST | `/api/v1/auctions` | 401 |
| 4 | Create Auction — Missing tournament_id | POST | `/api/v1/auctions` | 400 |
| 5 | Create Auction — Invalid tournament_id | POST | `/api/v1/auctions` | 400 |
| 6 | Create Auction — bid_increment Zero | POST | `/api/v1/auctions` | 400 |
| 7 | Create Auction — Negative bid_increment | POST | `/api/v1/auctions` | 400 |
| 8 | Create Auction — Extra Field | POST | `/api/v1/auctions` | 400 |
| 9 | Create Auction — Duplicate | POST | `/api/v1/auctions` | 409 |
| 10 | Get Auction | GET | `/api/v1/auctions/{{auction_id}}` | 200 |
| 11 | Get Auction — Not Found | GET | `/api/v1/auctions/<uuid>` | 404 |
| 12 | Get Auction — No Token | GET | `/api/v1/auctions/{{auction_id}}` | 401 |
| 13 | Get Auction — Invalid UUID | GET | `/api/v1/auctions/not-a-uuid` | 400 |
| 14 | Update Auction | PATCH | `/api/v1/auctions/{{auction_id}}` | 200 |
| 15 | Update Auction — Decimal Increment | PATCH | `/api/v1/auctions/{{auction_id}}` | 200 |
| 16 | Update Auction — Extra Field | PATCH | `/api/v1/auctions/{{auction_id}}` | 400 |
| 17 | Update Auction — bid_increment Zero | PATCH | `/api/v1/auctions/{{auction_id}}` | 400 |
| 18 | Update Auction — Not Found | PATCH | `/api/v1/auctions/<uuid>` | 404 |
| 19 | Update Auction — Not DRAFT | PATCH | `/api/v1/auctions/{{auction_id}}` | 409 |
| 20 | Update Auction — No Token | PATCH | `/api/v1/auctions/{{auction_id}}` | 401 |
| 21 | Add Bidder | POST | `/api/v1/auctions/{{auction_id}}/bidders` | 201 |
| 22 | Add Bidder (Second Team) | POST | `/api/v1/auctions/{{auction_id}}/bidders` | 201 |
| 23 | Add Bidder — Duplicate Team | POST | `/api/v1/auctions/{{auction_id}}/bidders` | 409 |
| 24 | Add Bidder — Budget Zero | POST | `/api/v1/auctions/{{auction_id}}/bidders` | 400 |
| 25 | Add Bidder — Missing Fields | POST | `/api/v1/auctions/{{auction_id}}/bidders` | 400 |
| 26 | Add Bidder — Auction Not DRAFT | POST | `/api/v1/auctions/<uuid>/bidders` | 409 |
| 27 | Add Bidder — Not Found | POST | `/api/v1/auctions/<uuid>/bidders` | 404 |
| 28 | Add Bidder — No Token | POST | `/api/v1/auctions/{{auction_id}}/bidders` | 401 |
| 29 | List Bidders | GET | `/api/v1/auctions/{{auction_id}}/bidders` | 200 |
| 30 | List Bidders — Not Found | GET | `/api/v1/auctions/<uuid>/bidders` | 404 |
| 31 | Mark Auction Ready | POST | `/api/v1/auctions/{{auction_id}}/ready` | 200 |
| 32 | Mark Auction Ready — No Bidders | POST | `/api/v1/auctions/<uuid>/ready` | 409 |
| 33 | Mark Auction Ready — Not DRAFT | POST | `/api/v1/auctions/{{auction_id}}/ready` | 409 |
| 34 | Mark Auction Ready — Not Found | POST | `/api/v1/auctions/<uuid>/ready` | 404 |
| 35 | Mark Auction Ready — No Token | POST | `/api/v1/auctions/{{auction_id}}/ready` | 401 |
| 36 | Start Auction | POST | `/api/v1/auctions/{{auction_id}}/start` | 200 |
| 37 | Start Auction — Not READY | POST | `/api/v1/auctions/{{auction_id}}/start` | 409 |
| 38 | Start Auction — Not Found | POST | `/api/v1/auctions/<uuid>/start` | 404 |
| 39 | Start Auction — No Token | POST | `/api/v1/auctions/{{auction_id}}/start` | 401 |
| 40 | Create Round | POST | `/api/v1/auctions/{{auction_id}}/rounds` | 201 |
| 41 | Create Round 2 | POST | `/api/v1/auctions/{{auction_id}}/rounds` | 201 |
| 42 | Create Round — Maximum Rounds | POST | `/api/v1/auctions/{{auction_id}}/rounds` | 409 |
| 43 | Create Round — Wrong Status | POST | `/api/v1/auctions/<uuid>/rounds` | 409 |
| 44 | Create Round — Not Found | POST | `/api/v1/auctions/<uuid>/rounds` | 404 |
| 45 | Create Round — No Token | POST | `/api/v1/auctions/{{auction_id}}/rounds` | 401 |
| 46 | List Rounds | GET | `/api/v1/auctions/{{auction_id}}/rounds` | 200 |
| 47 | Get Round | GET | `/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}` | 200 |
| 48 | Get Round — Not Found | GET | `/api/v1/auctions/{{auction_id}}/rounds/<uuid>` | 404 |
| 49 | Create Lot | POST | `/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots` | 201 |
| 50 | Create Lot (Second Participant) | POST | `/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots` | 201 |
| 51 | Create Lot — Duplicate Participant | POST | `/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots` | 409 |
| 52 | Create Lot (Zero Starting Price) | POST | `/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots` | 201 |
| 53 | Create Lot — Round Not Found | POST | `/api/v1/auctions/{{auction_id}}/rounds/<uuid>/lots` | 404 |
| 54 | Create Lot — No Token | POST | `/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots` | 401 |
| 55 | List Lots | GET | `/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots` | 200 |
| 56 | Get Lot | GET | `/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots/{{lot_id}}` | 200 |
| 57 | Get Lot — Not Found | GET | `/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots/<uuid>` | 404 |
| 58 | Open Lot | POST | `/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots/{{lot_id}}/open` | 200 |
| 59 | Open Lot — Another Lot Live | POST | `/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots/<uuid>/open` | 409 |
| 60 | Open Lot — Not PENDING | POST | `/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots/{{lot_id}}/open` | 409 |
| 61 | Close Lot — UNSOLD | POST | `/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots/{{lot_id}}/close` | 200 |
| 62 | Close Lot — SOLD | POST | `/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots/{{lot_id}}/close` | 200 |
| 63 | Close Lot — Not LIVE | POST | `/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots/{{lot_id}}/close` | 409 |
| 64 | Close Lot — Not Found | POST | `/api/v1/auctions/{{auction_id}}/rounds/{{round_id}}/lots/<uuid>/close` | 404 |
| 65 | Place Bid | POST | `/api/v1/auctions/{{auction_id}}/lots/{{lot_id}}/bids` | 201 |
| 66 | Place Bid — Raise | POST | `/api/v1/auctions/{{auction_id}}/lots/{{lot_id}}/bids` | 201 |
| 67 | Place Bid — Lot Not LIVE | POST | `/api/v1/auctions/{{auction_id}}/lots/{{lot_id}}/bids` | 409 |
| 68 | Place Bid — Too Low | POST | `/api/v1/auctions/{{auction_id}}/lots/{{lot_id}}/bids` | 409 |
| 69 | Place Bid — Insufficient Budget | POST | `/api/v1/auctions/{{auction_id}}/lots/{{lot_id}}/bids` | 409 |
| 70 | Place Bid — Not Registered | POST | `/api/v1/auctions/{{auction_id}}/lots/{{lot_id}}/bids` | 403 |
| 71 | Place Bid — Not Found | POST | `/api/v1/auctions/{{auction_id}}/lots/<uuid>/bids` | 404 |
| 72 | Place Bid — No Token | POST | `/api/v1/auctions/{{auction_id}}/lots/{{lot_id}}/bids` | 401 |
| 73 | List Allocations | GET | `/api/v1/auctions/{{auction_id}}/allocations` | 200 |
| 74 | List Allocations — Not Found | GET | `/api/v1/auctions/<uuid>/allocations` | 404 |
| 75 | Auto Allocate | POST | `/api/v1/auctions/{{auction_id}}/auto-allocate` | 200 |
| 76 | Auto Allocate — No Unsold Lots | POST | `/api/v1/auctions/{{auction_id}}/auto-allocate` | 200 |
| 77 | Auto Allocate — Not IN_PROGRESS | POST | `/api/v1/auctions/<uuid>/auto-allocate` | 409 |
| 78 | Auto Allocate — Not Found | POST | `/api/v1/auctions/<uuid>/auto-allocate` | 404 |
| 79 | Complete Auction | POST | `/api/v1/auctions/{{auction_id}}/complete` | 200 |
| 80 | Complete Auction — Active Lots | POST | `/api/v1/auctions/{{auction_id}}/complete` | 409 |
| 81 | Complete Auction — Not IN_PROGRESS | POST | `/api/v1/auctions/{{auction_id}}/complete` | 409 |
| 82 | Complete Auction — Not Found | POST | `/api/v1/auctions/<uuid>/complete` | 404 |
| 83 | Complete Auction — No Token | POST | `/api/v1/auctions/{{auction_id}}/complete` | 401 |
| 84 | Cancel Auction — From DRAFT | POST | `/api/v1/auctions/<uuid>/cancel` | 200 |
| 85 | Cancel Auction — From READY | POST | `/api/v1/auctions/<uuid>/cancel` | 200 |
| 86 | Cancel Auction — From IN_PROGRESS | POST | `/api/v1/auctions/<uuid>/cancel` | 200 |
| 87 | Cancel Auction — From COMPLETED | POST | `/api/v1/auctions/{{auction_id}}/cancel` | 409 |
| 88 | Cancel Auction — Already CANCELLED | POST | `/api/v1/auctions/<uuid>/cancel` | 409 |
| 89 | Cancel Auction — Not Found | POST | `/api/v1/auctions/<uuid>/cancel` | 404 |
| 90 | Cancel Auction — No Token | POST | `/api/v1/auctions/<uuid>/cancel` | 401 |
