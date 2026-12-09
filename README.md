# SlotSwap

SlotSwap is a two-student FFCS (Fully Flexible Credit System) course-section exchange simulator for VIT Chennai. The accounts, course codes, faculty, timetables, eligibility rules, credit limits, and seat counts are deterministic mock fixtures. Its primary local application runs on a single zero-dependency Node.js process (`node:http` + `node:sqlite`) paired with vanilla browser JavaScript; a standalone Streamlit entry point (`streamlit_app.py`) is also included for hosted deployment.

---

## Demonstrative Walkthrough

![SlotSwap interactive walkthrough](docs/demo.gif)

> **Full-resolution video:** [`docs/demo.mp4`](docs/demo.mp4) (`1280×840`, H.264 MP4, ~21.6 s) — walks through signing in as Aanya Sharma, searching eligible sections, detecting tutorial and lab timetable clashes, collecting dual approvals, simulating a competing seat claim with atomic rollback, toggling dark mode, and committing both enrollments together.

---

## Architecture Overview

SlotSwap runs in two independent modes: a persistent **Node.js + SQLite + Browser SPA** stack for local multi-tab simulation, and a self-contained **Streamlit** app for single-click cloud demos.

```mermaid
flowchart TB
  subgraph Browser["Browser Client (public/)"]
    UI["index.html + style.css + app.js"]
    Storage["sessionStorage (token) & localStorage (workspaceId, theme)"]
    BC["BroadcastChannel ('slotswap')"]
    UI <--> Storage
    UI <--> BC
  end

  subgraph NodeServer["Node.js Server (server.js)"]
    HTTP["createHttpServer (4096 B body limit)"]
    Router["createApp (CSP headers, Bearer auth, API router)"]
    HTTP --> Router
  end

  subgraph Domain["Core Engine & Data"]
    Exchange["exchange.js (validate, changeTarget, setApproval, complete)"]
    Search["search.js (parsePreferences, interpretWithModel, matchSections)"]
    Fixtures["fixtures.js (students, sections, scenarios)"]
    DB["database.js (openStore via node:sqlite)"]
    SQLite[(".slotswap.sqlite (STRICT tables, BEGIN IMMEDIATE)")]
    Groq["Groq Chat Completions API (optional JSON mode)"]

    Exchange --> Fixtures
    Search --> Fixtures
    Search --> Exchange
    Search -. "GROQ_API_KEY set" .-> Groq
    DB --> SQLite
  end

  subgraph Streamlit["Hosted Demo Alternative"]
    PyApp["streamlit_app.py (st.session_state + built-in fixtures & rules)"]
  end

  UI -- "HTTP /api/* & static assets" --> HTTP
  Router --> Exchange
  Router --> Search
  Router --> DB
```

### Repository Structure

| File | Purpose |
| --- | --- |
| [`server.js`](server.js) | `node:http` server (`createHttpServer`), static asset serving with strict CSP headers, Bearer session auth, and JSON API routing (`createApp`). |
| [`exchange.js`](exchange.js) | Core swap domain logic: proposal creation, multi-rule timetable/eligibility/seat validation (`validate`), approval binding (`setApproval`), and atomic staging/rollback (`complete`). |
| [`database.js`](database.js) | `node:sqlite` (`DatabaseSync`) persistence layer with `STRICT` tables, `PRAGMA foreign_keys = ON`, deferred workspace-proposal FK, and `BEGIN IMMEDIATE` write transactions. |
| [`search.js`](search.js) | Natural-language section search combining optional Groq JSON preference extraction with deterministic `parsePreferences` fallback and `matchSections` validation. |
| [`fixtures.js`](fixtures.js) | Mock catalog (`9` BAHUM sections), `2` demo students (`aanya`, `rohan`), and `7` built-in test/demo scenarios. |
| [`public/index.html`](public/index.html) | Minimal SPA shell loading the workspace module and stylesheet. |
| [`public/app.js`](public/app.js) | Client-side router (`#exchange`, `#timetable`, `#search`, `#scenarios`), theme switcher, optimistic/error notices, and `BroadcastChannel` multi-tab state sync. |
| [`public/style.css`](public/style.css) | Responsive light and dark theme design system using CSS custom properties. |
| [`streamlit_app.py`](streamlit_app.py) | Self-contained Streamlit version mirroring the mock fixtures, validation, atomic swap draft/rollback, and keyword search for cloud hosting. |
| [`test/slotswap.test.js`](test/slotswap.test.js) | 14 `node:test` integration and unit tests covering swaps, clashes, approvals, contention rollbacks, DB reopen, triggers, search fallback, and HTTP serving. |

---

## SQLite Persistence Schema

In the Node.js app, every browser profile receives a `workspaceId` stored in `localStorage`. All proposals, approvals, current enrollments, and bearer sessions are persisted in `.slotswap.sqlite` (configurable via `SLOTSWAP_DB_PATH`).

```mermaid
erDiagram
  workspaces {
    TEXT id PK
    TEXT scenario
    TEXT proposal_id FK
  }
  proposals {
    TEXT id PK
    TEXT workspace_id FK
    TEXT original_sections
    TEXT incoming_sections
    TEXT result
  }
  approvals {
    TEXT proposal_id PK,FK
    TEXT student_id PK
  }
  enrollments {
    TEXT workspace_id PK,FK
    TEXT student_id PK
    TEXT section_id
  }
  sessions {
    TEXT token PK
    TEXT workspace_id FK
    TEXT student_id
  }

  workspaces ||--o{ proposals : "owns"
  workspaces ||--o{ enrollments : "tracks current section_id"
  workspaces ||--o{ sessions : "authenticates"
  proposals ||--o{ approvals : "records student consent"
  proposals ||--|| workspaces : "active proposal (deferred FK)"
```

---

## Core Workflows & Flowcharts

### 1. Exchange Validation & Atomic Commit Flow

Every proposal change mints a new UUID (`proposal.id`), clears prior approvals, and re-runs deterministic checks in `validate()`. Committing an exchange executes inside a `BEGIN IMMEDIATE` SQLite write transaction (`complete()`), releasing both original seats into a draft and rolling back everything if either seat cannot be claimed.

```mermaid
flowchart TD
  Start["Proposal Active (proposal.id, from, targets)"] --> TargetChange{"Incoming section changed?"}
  TargetChange -- "Yes (POST /api/proposal)" --> NewProp["Mint new proposal.id & clear both approvals"]
  NewProp --> Validate
  TargetChange -- "No" --> Validate["Run validate(state) for Aanya & Rohan"]

  Validate --> Checks{"All deterministic checks pass?"}
  Checks -- "No (clash / credit / program / full)" --> Blocked["Approval & Complete disabled (reasons listed)"]

  Checks -- "Yes (seat: open or release)" --> Consent{"Both students approved this proposal.id?"}
  Consent -- "No" --> WaitApprove["POST /api/approval records individual consent"]
  WaitApprove --> Consent

  Consent -- "Yes" --> Complete["POST /api/complete inside BEGIN IMMEDIATE transaction"]
  Complete --> AlreadyDone{"Already completed?"}
  AlreadyDone -- "Yes" --> Idempotent["Return saved completed result (HTTP 200)"]

  AlreadyDone -- "No" --> Recheck["Re-verify original enrollments, validate(), & approvals"]
  Recheck -- "Failed" --> Fail409["Save failed result & return HTTP 409"]
  Recheck -- "Passed" --> Draft["Draft: release both original seats"]

  Draft --> Stage["Stage incoming enrollments (with optional competing claim if contend=true)"]
  Stage --> SeatOK{"freeSeats(draft, target) - claim >= 1 for both?"}
  SeatOK -- "No (seat claimed / DB trigger error)" --> Rollback["Rollback draft & SQLite txn; preserve original enrollments (409 / 500)"]
  SeatOK -- "Yes" --> Commit["Update enrollments & save completed result (HTTP 200)"]
```

### 2. Multi-Tab Collaboration & Sync Sequence

Because `workspaceId` lives in `localStorage` and each tab keeps its own Bearer `token` in `sessionStorage`, you can sign in as Aanya in Tab 1 and Rohan in Tab 2 within the same browser profile.

```mermaid
sequenceDiagram
  actor Aanya as Tab 1 - Aanya
  actor Rohan as Tab 2 - Rohan
  participant App as server.js + exchange.js
  participant DB as SQLite - database.js

  Aanya->>App: POST /api/signin { studentId: "aanya" }
  App->>DB: Create workspace + session tokenA
  App-->>Aanya: { tokenA, workspaceId, state }

  Rohan->>App: POST /api/signin { studentId: "rohan", workspaceId }
  App->>DB: Load workspace + create session tokenR
  App-->>Rohan: { tokenR, workspaceId, state }

  Aanya->>App: POST /api/proposal { sectionId: "psy-alt", proposalId }
  App->>DB: Save new proposalId (approvals cleared)
  App-->>Aanya: Updated state (new proposalId)
  Aanya-->>Rohan: BroadcastChannel ("slotswap") workspaceId
  Rohan->>App: GET /api/state (Bearer tokenR)
  App-->>Rohan: Synced state with new proposalId

  Aanya->>App: POST /api/approval { proposalId, approved: true }
  Rohan->>App: POST /api/approval { proposalId, approved: true }
  Rohan->>App: POST /api/complete { proposalId, contend: false }
  App->>DB: BEGIN IMMEDIATE -> stage & commit both enrollments
  App-->>Rohan: Completed state + event log
  Rohan-->>Aanya: BroadcastChannel ("slotswap") workspaceId
  Aanya->>App: GET /api/state (Bearer tokenA)
  App-->>Aanya: Synced completed enrollments
```

### 3. Hybrid Section Search Pipeline

`search.js` keeps AI strictly separated from rule enforcement: the optional Groq model only parses natural language into structured filter preferences, while `matchSections` evaluates eligibility, schedule clashes, and seat release rules deterministically.

```mermaid
flowchart LR
  Query["User Query (trimmed, max 240 chars)"] --> HasKey{"GROQ_API_KEY configured?"}
  HasKey -- "No" --> BuiltIn["parsePreferences(query) -> 'Built-in search'"]
  HasKey -- "Yes" --> GroqCall["POST Groq Chat Completions (JSON mode, 5s timeout)"]
  GroqCall --> ValidJSON{"Valid JSON & schema?"}
  ValidJSON -- "Yes" --> Whitelist["Filter to exact catalog codes, faculty, slots -> 'AI search'"]
  ValidJSON -- "No / Error / Timeout" --> Fallback["parsePreferences(query) -> 'Built-in search · model unavailable'"]

  BuiltIn --> Match["matchSections(preferences, state, studentId)"]
  Whitelist --> Match
  Fallback --> Match

  Match --> Filter["Filter catalog by code, faculty, slots, topic"]
  Filter --> ValidateEach["Check choicesFor() & validate() per matched section"]
  ValidateEach --> Sort["Filter by available flag & sort selectable sections first"]
```

---

## Mock Catalog & Scenarios (`fixtures.js`)

- **Demo accounts:**
  - **Aanya Sharma** (`DEMO-01`, `CSE`, credit limit `16–24`, `17` retained credits across `BCSE302`, `BCSE304`, `BMAT201`, `BCSE305`, `BSTS101`).
  - **Rohan Menon** (`DEMO-02`, `ECE`, credit limit `16–22`, `19` retained credits across `BECE203`, `BECE205`, `BMAT203`, `BECE206`, `BSTS101`).
- **Built-in scenarios (`Scenario lab`):**

| Scenario ID | Name | What It Demonstrates |
| --- | --- | --- |
| `same` | Same-course swap | Exchanges two full `BAHUM102` sections (`A1+TA1` ↔ `D2+TD2`) via **Seat after release**. |
| `cross` | Cross-code BAHUM | Swaps `BAHUM115` (Sociology) with `BAHUM102` (Psychology) within the `BAHUM` group. |
| `alternate` | Alternate section | Selects a free section taught by the partner's faculty (`E2+TE2+L31+L32`), including lab blocks. |
| `clash` | Timetable clash | Flags `Tutorial TG2` and `Lab L35`/`L36` time overlaps against Aanya's retained courses. |
| `consent` | Missing consent | Blocks completion with a student-specific error when only one student has approved. |
| `contention` | Seat contention | Simulates a third student claiming a released seat mid-draft and rolls back both enrollments. |
| `eligibility` | Eligibility and credits | Surfaces both a `CSE`-only programme restriction and an exceeded `23 / 22` credit limit for Rohan. |

---

## Run Locally (Node.js)

Use Node.js `22.16+` on the 22.x line, or Node.js `24+`. Open Terminal in this folder and run:

```sh
npm start
```

Keep the Terminal window open and visit the URL it prints, usually `http://127.0.0.1:4173`. Set `PORT` to use a different port. The server binds to loopback (`127.0.0.1`). Both accounts share one workspace in the same browser profile—switch accounts in one tab or sign in to each account in a separate tab. Separate browser profiles start independent workspaces.

SQLite saves each workspace's proposals, approvals, and enrollments in `.slotswap.sqlite` in the project folder. The file is created on startup and the workspace survives server restarts. Set `SLOTSWAP_DB_PATH` to use another file. Use **Scenario lab** to reset the current workspace for both accounts.

---

## Deploy the Streamlit App

This repository also includes a Streamlit version of the demo. On Streamlit Community Cloud, choose this repository and set **Main file path** to `streamlit_app.py` (in the repository root). Streamlit installs the dependency from `requirements.txt` (`streamlit>=1.40,<2`); no secrets are needed for the mock demo.

---

## Try an Exchange

1. Select **Aanya Sharma** or **Rohan Menon** under **Demo accounts**. Each sign-in gets its own demo session.
2. Use **Scenario lab** to load a sample. Each student can select their incoming section in **Exchange planner**. The choices include the partner's section and sections of the same course taught by the partner's faculty.
3. Review each student's full slot combination, incoming time blocks, and remaining timetable. Use **Recheck swap** to fetch fresh checks from the server. A full partner section is listed as **Seat after release** if the proposal releases the seat it needs.
4. Approve from each account. Each approval is bound to the proposal ID and its original and incoming sections. A change to either incoming section creates a new proposal and clears both approvals.
5. Select **Complete exchange**. For the **Seat contention** scenario, the competing-claim option starts checked. The app tentatively releases both seats, stages one enrollment, and simulates a third student taking the other seat. It then discards the entire draft, including the claim, and reports that both original enrollments were preserved. Uncheck **Simulate a competing claim** and retry the same approved proposal to commit both enrollments. Repeating a successful request returns the saved result.

Open **Section search** and try `psychology in D2+TD2` or `free sections with Kavya Rao`. The built-in parser supports course titles, course codes, faculty names, and slot combinations.

---

## Swap Endpoints

Sign in with `POST /api/signin` (`{ "studentId": "aanya", "workspaceId": "…" }`) and pass the returned token in the `Authorization: Bearer <token>` header. Include the active `proposalId` from `GET /api/state` in proposal, check, approval, and completion requests.

| Method & Endpoint | Request Body | Behavior |
| --- | --- | --- |
| `GET /api/demo` | — | Returns the unauthenticated preview state (`viewer: null`). |
| `POST /api/signin` | `{ "studentId": "…", "workspaceId"?: "…" }` | Creates or joins a workspace and returns `{ token, workspaceId, state }`. |
| `POST /api/signout` | `{}` | Deletes the current session token and returns preview state. |
| `GET /api/state` | — | Returns the current workspace state, checks, and student views. |
| `POST /api/scenario` | `{ "scenario": "…" }` | Resets the workspace to one of the 7 scenarios in `fixtures.js`. |
| `POST /api/proposal` | `{ "proposalId": "…", "sectionId": "…" }` | Updates the signed-in student's target section; mints a new `proposalId` and clears approvals if changed. |
| `POST /api/check` | `{ "proposalId": "…" }` | Runs schedule, eligibility, credit, and seat checks for both students. |
| `POST /api/approval` | `{ "proposalId": "…", "approved": true }` | Records the signed-in student's approval (`false` to withdraw). |
| `POST /api/complete` | `{ "proposalId": "…", "contend"?: true }` | Rechecks and commits both enrollments in one `BEGIN IMMEDIATE` SQLite transaction. Retries are idempotent. |
| `POST /api/search` | `{ "query": "…" }` | Parses preferences (Groq or built-in fallback) and validates matching catalog sections. |

---

## Groq AI Search

For local development, create a `.env` file from `.env.example` and fill in `GROQ_API_KEY`. Git ignores `.env`, and `npm start` (`node --env-file-if-exists=.env server.js`) loads it when present. For a hosted app, set `GROQ_API_KEY` in the host's secret settings. An environment variable already set by the shell or host takes precedence over the file.

The backend calls Groq's Chat Completions API at `https://api.groq.com/openai/v1/chat/completions` and defaults to `openai/gpt-oss-20b`. Set `SLOTSWAP_SEARCH_MODEL` to use another Groq model that supports JSON mode (`response_format: { type: "json_object" }`). Search falls back to the built-in keyword parser when the key is absent, the request fails or times out (5 s), or the response is invalid.

The model receives only the search text and mock catalog metadata and returns search preferences. The server applies the timetable, eligibility, credit, inventory, consent, and commit rules deterministically. Keep model credentials in the server environment.

---

## Tests

```sh
npm test
```

The 14 tests in [`test/slotswap.test.js`](test/slotswap.test.js) cover same-course and cross-code exchanges, alternate slots, tutorial and lab clashes, missing and stale approvals, competing seat claims, SQLite rollback and trigger failures, duplicate execution requests, database reopen, eligibility and credit limits, search and model fallback, session isolation, and HTTP asset serving.

---

## Future VIT-Approved Integration

- Obtain written authorization from VIT Chennai and agreement on the eligible programmes, elective groups, prerequisites, credit rules, and exchange windows. Populate the validator from the university's authoritative catalog, section schedules, and enrollment rules.
- Use a VIT-approved authentication and consent flow, with minimal permissions and student-specific access. Define retention, audit, incident response, and dispute handling with the university. The demo contains no VTOP credentials or portal automation.
- Use a VIT-supported enrollment interface that provides current inventory and can commit both enrollment changes atomically. The interface would need to revalidate approvals, holdings, and seat counts at commit time and handle retries idempotently.
- Verify the workflow with the university in a test environment, including competing claims, duplicate requests, changed schedules, and failures between seat release and enrollment.
