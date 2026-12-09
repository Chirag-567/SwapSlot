# SlotSwap

SlotSwap is a two-student FFCS exchange simulator for VIT Chennai. The accounts, course codes, faculty, timetables, eligibility rules, credit limits and seat counts are mock fixtures. Its original local browser app uses one Node.js process and browser JavaScript, with no package dependencies. A Streamlit entry point is included for hosted deployment.

## Run locally

Use Node.js 22.16+ on the 22.x line, or Node.js 24 or later. Open Terminal in this folder and run:

```sh
npm start
```

Keep the Terminal window open and visit the URL it prints, usually http://127.0.0.1:4173. Set `PORT` to use a different port. The server binds to loopback. Both accounts share one workspace in the same browser profile. Switch accounts in one tab or sign in to each account in a separate tab. Separate browser profiles start independent workspaces.

SQLite saves each workspace’s proposals, approvals and enrollments in `.slotswap.sqlite` in the project folder. The file is created on startup and the workspace survives server restarts. Set `SLOTSWAP_DB_PATH` to use another file. Use **Scenario lab** to reset the current workspace for both accounts.

## Deploy the Streamlit app

This repository also includes a Streamlit version of the demo. On Streamlit Community Cloud, choose this repository and set **Main file path** to `streamlit_app.py` (the file is in the repository root). Streamlit installs the dependency from `requirements.txt`; no secrets are needed for the mock demo. The existing Node.js app can still be run locally with `npm start`.

## Try an exchange

1. Select **Aanya Sharma** or **Rohan Menon** under **Demo accounts**. Each sign-in gets its own demo session.
2. Use **Scenario lab** to load a sample. Each student can select their incoming section in **Exchange planner**. The choices include the partner’s section and sections of the same course taught by the partner’s faculty.
3. Review each student’s full slot combination, incoming time blocks and remaining timetable. Use **Recheck swap** to fetch fresh checks from the server. A full partner section is listed as **Seat after release** if the proposal releases the seat it needs.
4. Approve from each account. Each approval is bound to the proposal ID and its original and incoming sections. A change to either incoming section creates a new proposal and clears both approvals.
5. Select **Complete exchange**. For the **Seat contention** scenario, the competing-claim option starts checked. The app tentatively releases both seats, stages one enrollment and simulates a third student taking the other seat. It then discards the entire draft, including the claim, and reports that both original enrollments were preserved. Uncheck **Simulate a competing claim** and retry the same approved proposal to commit both enrollments. Repeating a successful request returns the saved result.

Open **Section search** and try `Find psychology in D2+TD2`. The built-in parser supports course titles, course codes, faculty names and slot combinations.

## Swap endpoints

Sign in with `POST /api/signin` and pass the returned token in the `Authorization: Bearer <token>` header. Include the active `proposalId` from `GET /api/state` in each JSON request.

| Endpoint             | Request                                   | Behavior                                                                                                                                                                 |
| -------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/check`    | `{ "proposalId": "…" }`                   | Runs the schedule, eligibility and seat checks for both students.                                                                                                        |
| `POST /api/approval` | `{ "proposalId": "…", "approved": true }` | Records the signed-in student’s approval. Use `false` to withdraw it.                                                                                                    |
| `POST /api/complete` | `{ "proposalId": "…" }`                   | Rechecks and commits both enrollments in one SQLite transaction. The same active proposal ID can be retried safely. Add `"contend": true` to simulate a competing claim. |

## Groq AI search

For local development, create a `.env` file from `.env.example` and fill in `GROQ_API_KEY`. Git ignores `.env`, and `npm start` loads it when present. For a hosted app, set `GROQ_API_KEY` in the host’s secret settings. An environment variable already set by the shell or host takes precedence over the file.

The backend uses Groq’s Chat Completions API at `https://api.groq.com/openai/v1` and defaults to `openai/gpt-oss-20b`. Set `SLOTSWAP_SEARCH_MODEL` to use another Groq model that supports JSON mode. Search falls back to the built-in keyword parser when the key is absent, the request fails or times out, or the response is invalid.

The model receives only the search text and mock catalog metadata and returns search preferences. The server applies the timetable, eligibility, credit, inventory, consent and commit rules deterministically. Keep model credentials in the server environment.

## Tests

```sh
npm test
```

The tests cover same-course and cross-code exchanges, alternate slots, tutorial and lab clashes, missing and stale approvals, competing seat claims, SQLite rollback, duplicate execution requests, database reopen, eligibility and credit limits, search and model fallback, session isolation, and HTTP asset serving.

## Future VIT-approved integration

- Obtain written authorization from VIT Chennai and agreement on the eligible programmes, elective groups, prerequisites, credit rules and exchange windows. Populate the validator from the university’s authoritative catalog, section schedules and enrollment rules.
- Use a VIT-approved authentication and consent flow, with minimal permissions and student-specific access. Define retention, audit, incident response and dispute handling with the university. The demo contains no VTOP credentials or portal automation.
- Use a VIT-supported enrollment interface that provides current inventory and can commit both enrollment changes atomically. The interface would need to revalidate approvals, holdings and seat counts at commit time and handle retries idempotently.
- Verify the workflow with the university in a test environment, including competing claims, duplicate requests, changed schedules and failures between seat release and enrollment.
