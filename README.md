# SlotSwap

SlotSwap is a local two-student FFCS exchange simulator for VIT Chennai. The accounts, course codes, faculty, timetables, eligibility rules, credit limits and seat counts are mock fixtures. The demo uses one Node.js process and browser JavaScript, with no package dependencies.

## Run locally

Use Node.js 22 or later. Open Terminal in this folder and run:

```sh
npm start
```

Keep the Terminal window open and visit the URL it prints, usually http://127.0.0.1:4173. Set `PORT` to use a different port. The server binds to loopback. Both accounts share one workspace in the same browser profile and can be used in one tab by switching accounts, or in two tabs. The demo resets when the server restarts. Separate browser profiles start independent workspaces.

## Try an exchange

1. Select **Aanya Sharma** or **Rohan Menon** under **Demo accounts**. Each sign-in gets its own demo session.
2. Use **Scenario lab** to load a sample. Each student can select their incoming section in **Exchange planner**. The choices include the partner’s section and sections of the same course taught by the partner’s faculty.
3. Review each student’s full slot combination, incoming time blocks and remaining timetable. A full partner section is listed as **Seat after release** if the proposal releases the seat it needs.
4. Approve from each account. Each approval is bound to the proposal ID and its original and incoming sections. A change to either incoming section creates a new proposal and clears both approvals.
5. Select **Complete exchange**. For the **Seat contention** scenario, the competing-claim option starts checked. The app tentatively releases both seats, stages one enrollment and simulates a third student taking the other seat. It then discards the entire draft, including the claim, and reports that both original enrollments were preserved. Uncheck **Simulate a competing claim** and retry the same approved proposal to commit both enrollments.

Open **Section search** and try `psychology in D2+TD2`. The built-in parser supports course titles, course codes, faculty names and slot combinations.

## Optional model for search

Configure `SLOTSWAP_SEARCH_MODEL` and `SLOTSWAP_MODEL_URL` to use a model through an OpenAI-compatible chat-completions endpoint that supports JSON object responses. Set `SLOTSWAP_MODEL_KEY` if the endpoint requires a bearer token. Supply these in the server environment. Without that configuration, or if the endpoint fails, the built-in parser handles searches.

The model receives only the search text and mock catalog metadata and returns search preferences. The server applies the timetable, eligibility, credit, inventory, consent and commit rules deterministically. Keep model credentials in the server environment.

## Tests

```sh
npm test
```

The tests cover same-course and cross-code exchanges, alternates for both students, tutorial and lab clashes, missing and stale approvals, competing requests, seat contention and rollback, eligibility and credit limits, search and model fallback, session isolation, and HTTP asset serving.

## Future VIT-approved integration

- Obtain written authorization from VIT Chennai and agreement on the eligible programmes, elective groups, prerequisites, credit rules and exchange windows. Populate the validator from the university’s authoritative catalog, section schedules and enrollment rules.
- Use a VIT-approved authentication and consent flow, with minimal permissions and student-specific access. Define retention, audit, incident response and dispute handling with the university. The demo contains no VTOP credentials or portal automation.
- Use a VIT-supported enrollment interface that provides current inventory and can commit both enrollment changes atomically. The interface would need to revalidate approvals, holdings and seat counts at commit time and handle retries idempotently.
- Verify the workflow with the university in a test environment, including competing claims, duplicate requests, changed schedules and failures between seat release and enrollment.
