const app = document.querySelector("#app");
const THEME_KEY = "slotswap-theme";
const themeQuery = window.matchMedia?.("(prefers-color-scheme: dark)");
const themeMeta = document.querySelector('meta[name="theme-color"]');
const studentIds = ["aanya", "rohan"];
const pages = {
  exchange: { title: "Exchange planner", symbol: "⇄" },
  timetable: { title: "Timetables", symbol: "▦" },
  search: { title: "Section search", symbol: "⌕" },
  scenarios: { title: "Scenario lab", symbol: "◇" },
};

let state;
let page = Object.hasOwn(pages, location.hash.slice(1)) ? location.hash.slice(1) : "exchange";
let token = sessionStorage.getItem("slotswap-session");
let workspace = localStorage.getItem("slotswap-workspace");
let query = "";
let searchResult = null;
let notice = "";
let noticeIsError = false;
let contend = sessionStorage.getItem("slotswap-contention") === "on";
let busy = false;
let theme = resolveTheme();
const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("slotswap") : null;

function storedTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  return saved === "dark" || saved === "light" ? saved : null;
}

function resolveTheme() {
  return storedTheme() ?? (themeQuery?.matches ? "dark" : "light");
}

function syncThemeControl() {
  const toggle = document.getElementById("theme-toggle");
  if (!toggle) return;
  const isDark = theme === "dark";
  const title = isDark ? "Switch to light mode" : "Switch to dark mode";
  toggle.setAttribute("aria-checked", String(isDark));
  toggle.title = title;
}

function applyTheme(next, persist = false) {
  theme = next;
  document.documentElement.dataset.theme = next;
  if (themeMeta) themeMeta.content = next === "dark" ? "#122b25" : "#183d35";
  if (persist) localStorage.setItem(THEME_KEY, next);
  syncThemeControl();
}

applyTheme(theme);

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);
const chip = (text, tone = "quiet") => `<span class="chip ${tone}">${esc(text)}</span>`;
const slot = (section) => `<span class="slot">${esc(section.slots.replaceAll("+", " + "))}</span>`;
const avatar = (id) => `<span class="avatar ${id}">${state.students[id].initials}</span>`;
const approved = (id) => state.proposal.approvals[id] === state.proposal.id;
const finished = () => state.result?.status === "completed";
const firstName = (id) => state.students[id].name.split(" ")[0];

async function api(path, body, auth = true) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth && token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`/api/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  if (data.error) throw Object.assign(new Error(data.error), { status: response.status });
  return data;
}

function setToken(value) {
  token = value;
  if (value) sessionStorage.setItem("slotswap-session", value);
  else sessionStorage.removeItem("slotswap-session");
}

function setContention(value) {
  contend = value;
  sessionStorage.setItem("slotswap-contention", value ? "on" : "off");
}

function updateState(next) {
  if (state?.proposal.id !== next.proposal.id || state.viewer !== next.viewer || state.result !== next.result) {
    searchResult = null;
  }
  state = next;
}

async function refresh() {
  if (token) {
    try {
      updateState(await api("state"));
      return;
    } catch (error) {
      if (error.status !== 401) throw error;
      setToken(null);
    }
  }
  updateState(await api("demo"));
}

function publicSeat(section, check) {
  if (check?.seat === "release") return chip("Seat after release", "warning");
  if (check?.seat === "full" || !section.seats) return chip("Full", "warning");
  return chip(`${section.seats} ${section.seats === 1 ? "seat" : "seats"} open`, "success");
}

function account(id) {
  const person = state.students[id];
  const active = state.viewer === id;
  return `<button id="account-${id}" class="account ${active ? "selected" : ""}" data-action="signin" data-id="${id}" aria-label="${active ? "Signed in as" : "Sign in as"} ${esc(person.name)}" ${active ? 'aria-current="true" disabled' : ""}>
    ${avatar(id)}<span class="person"><strong>${esc(person.name)}</strong><small>${person.register} · ${person.program}</small></span>
    <span class="account-state" aria-hidden="true">${active ? "●" : "›"}</span>
  </button>`;
}

function themeButton() {
  const isDark = theme === "dark";
  const title = isDark ? "Switch to light mode" : "Switch to dark mode";
  return `<div class="theme-control">
    <label class="theme-label" for="theme-toggle">Dark mode</label>
    <button id="theme-toggle" class="theme-toggle" type="button" role="switch" data-action="theme" aria-checked="${isDark}" aria-label="Dark mode" title="${title}">
      <span class="lever-knob" aria-hidden="true"></span>
    </button>
  </div>`;
}

function shell(content) {
  const viewer = state.viewer;
  return `<aside class="sidebar">
    <a class="brand" href="#exchange"><span class="brand-icon" aria-hidden="true">⇄</span><span><strong>SlotSwap</strong><small>VIT CHENNAI · FFCS</small></span></a>
    <nav aria-label="Workspace" class="nav"><p class="sidebar-label">Workspace</p>
      ${Object.entries(pages).map(([id, { title, symbol }]) =>
        `<a href="#${id}" ${page === id ? 'aria-current="page"' : ""}><span class="nav-symbol" aria-hidden="true">${symbol}</span>${title}</a>`).join("")}
    </nav>
    <section class="accounts" aria-labelledby="accounts-title">
      <h2 class="sidebar-label" id="accounts-title">Demo accounts</h2>${studentIds.map(account).join("")}
      ${viewer ? '<button class="text-button signout" id="signout" data-action="signout">Sign out</button>' : '<p class="account-note">Choose an account to sign in.</p>'}
    </section>
    <div class="sidebar-footer"><span class="dot"></span><span>Local simulation</span></div>
  </aside>
  <div class="workspace">
    <header class="topbar">
      <div class="breadcrumb"><span>Workspace</span><span aria-hidden="true">/</span><strong>${pages[page].title}</strong></div>
      <div class="topbar-actions">
        ${themeButton()}
        <div class="top-profile">
          ${viewer ? `${avatar(viewer)}<span>Signed in as <strong>${firstName(viewer)}</strong></span>` : '<span class="dot"></span><span>Demo preview</span>'}
        </div>
      </div>
    </header>
    <main id="main" tabindex="-1" class="main">
      <div class="notice${noticeIsError ? " notice-error" : ""}" role="status" ${notice ? "" : "hidden"}>${esc(notice)}</div>
      ${content}
    </main>
  </div>`;
}

function hero() {
  return `<section class="hero">
    <div class="hero-content"><div class="hero-label"><span></span> FFCS exchange lab</div>
      <h1>Plan your next slot swap.</h1>
      <p>Compare two enrollments, check the full timetable and confirm one exchange together.</p>
      <a class="button secondary" href="#scenarios">Explore scenarios</a>
    </div>
    <div class="hero-art" aria-hidden="true">
      <div class="hero-grid"></div><span class="orb orb-one"></span><span class="orb orb-two"></span>
      <div class="art-ticket ticket-one">
        <div class="ticket-title"><span></span> SECTION A</div><strong>A1 + TA1</strong><small>Lecture + tutorial</small>
      </div>
      <div class="art-swap">⇄</div>
      <div class="art-ticket ticket-two">
        <div class="ticket-title"><span></span> SECTION B</div><strong>D2 + TD2</strong><small>Lecture + tutorial</small>
      </div>
    </div>
  </section>`;
}

function sectionSummary(section, label, check) {
  return `<div class="section-summary">
    <div class="section-meta">${chip(label)}<span>${esc(section.code)} · ${section.credits} cr</span></div>
    <h3>${esc(section.name)}</h3><p>${esc(section.faculty)}</p>
    <div class="section-facts">${slot(section)}${check ? publicSeat(section, check) : ""}</div>
  </div>`;
}

function blockTable(blocks) {
  return `<ul class="block-list">${blocks.map(({ day, start, end, slot: code, kind }) =>
    `<li><strong class="block-code" data-kind="${esc(kind)}">${esc(code)}</strong><span>${esc(kind)}</span><span>${esc(day)} · ${esc(start)}–${esc(end)}</span></li>`).join("")}</ul>`;
}

function studentCard(id) {
  const student = state.students[id];
  const current = state.sections[student.current];
  const target = state.sections[state.proposal.targets[id]];
  const check = state.checks?.[id];
  const viewer = state.viewer === id;
  const partner = studentIds.find((item) => item !== id);
  const original = state.sections[state.proposal.from[id]];
  const hasConflict = Boolean(check?.reasons.length);
  const verify = hasConflict
    ? `<ul class="reason-list" id="conflicts-${id}">${check.reasons.map((reason) => `<li>${esc(reason)}</li>`).join("")}</ul>`
    : "";
  return `<article class="panel student-card">
    <div class="student-header">${avatar(id)}<div><h3>${esc(student.name)}</h3><p>${student.program} · ${student.register}</p></div>
      ${viewer ? chip("Your account", "accent") : ""}
    </div>
    <div class="current">${sectionSummary(finished() ? original : current, finished() ? "Previous enrollment" : "Current enrollment")}</div>
    <div class="incoming">
      ${sectionSummary(target, finished() ? "New enrollment" : "Proposed enrollment", check)}
      ${finished() ? "" : `<label class="field-label" for="target-${id}">Incoming section</label>
      <select id="target-${id}" data-target="${id}" ${viewer ? "" : "disabled"} ${hasConflict ? `aria-invalid="true" aria-describedby="conflicts-${id}"` : ""}>
        ${student.choices.map((choice) => {
          const section = state.sections[choice];
          const source = choice === state.students[partner].current ? "Partner" : "Alternate";
          return `<option value="${choice}" ${choice === target.id ? "selected" : ""}>${source} · ${esc(section.slots)}</option>`;
        }).join("")}
      </select>`}
      <details class="blocks"><summary>View incoming time blocks</summary>${blockTable(target.blocks)}</details>
      ${verify}
    </div>
    <footer class="student-footer"><a href="#timetable" data-timetable="${id}">Remaining timetable</a><span>${finished() ? student.currentCredits : check.proposedCredits} credits · limit ${student.min}–${student.max}</span></footer>
  </article>`;
}

function transactionResult() {
  if (!state.result) return "";
  const { status, reason, events } = state.result;
  const success = status === "completed";
  return `<section class="panel transaction ${success ? "transaction-ok" : "transaction-failed"}" aria-label="Transaction result">
    <h2>${success ? "Exchange committed" : events.length ? "Exchange rolled back" : "Exchange blocked"}</h2>
    ${reason ? `<p>${esc(reason)}</p>` : ""}
    ${events.length ? `<ol>${events.map((event) => `<li>${esc(event)}</li>`).join("")}</ol>` : ""}
  </section>`;
}

function reviewPanel() {
  const viewer = state.viewer;
  const checks = state.checks ?? {};
  const valid = Object.values(checks).every(({ reasons }) => !reasons.length);
  const count = studentIds.filter(approved).length;
  return `<aside class="review">
    <section class="panel review-panel">
      <div class="review-heading"><span class="review-icon" aria-hidden="true">✓</span><div><h2>Exchange review</h2><p>Checks and student approvals</p></div></div>
      <div class="check-list">
        ${studentIds.map((id) => {
          const check = checks[id];
          const stateLabel = !check ? "Committed" : check.reasons.length ? "Blocked" : check.seat === "release" ? "Seat after release" : "Eligible · seat open";
          const tone = check?.reasons.length ? "danger" : check?.seat === "release" ? "warning" : "success";
          return `<div class="review-row"><span>${firstName(id)}’s schedule</span>${chip(stateLabel, tone)}</div>`;
        }).join("")}
      </div>
      <div class="consent">
        <div class="review-row"><h3>Approvals</h3>${chip(`${count} of 2`, count === 2 ? "success" : "quiet")}</div>
        ${studentIds.map((id) => `<div class="consent-person">${avatar(id)}<span>${firstName(id)}</span><strong class="${approved(id) ? "approved" : "pending"}">${approved(id) ? "Approved" : "Pending"}</strong></div>`).join("")}
      </div>
      ${finished() ? '<a href="#scenarios" class="button primary full">Load a scenario</a>' : viewer ? `
        <button id="check" class="text-button" data-action="check">Recheck swap</button>
        <button id="approval" class="button secondary full" data-action="approval" ${valid || approved(viewer) ? "" : "disabled"}>${approved(viewer) ? "Withdraw your approval" : "Approve as " + firstName(viewer)}</button>
        <div class="contention-control"><label><input id="contention" type="checkbox" ${contend && state.canSimulate ? "checked" : ""} ${state.canSimulate ? "" : "disabled"}> Simulate a competing claim</label></div>
        <button id="complete" class="button primary full" data-action="complete" ${valid ? "" : "disabled"}>Complete exchange</button>
        <p class="review-note">Both approvals are required. Changing either section clears them.</p>` :
        `<button id="review-signin" class="button primary full" data-action="signin" data-id="aanya">Sign in as Aanya</button><p class="review-note">Use either demo account to approve or change its section.</p>`}
    </section>
    ${transactionResult()}
  </aside>`;
}

function exchangePage() {
  const scenario = state.scenarios[state.scenario];
  return `${hero()}
    <section class="exchange-area" aria-labelledby="proposal-heading">
      <div class="section-heading"><div><h2 id="proposal-heading">Exchange workspace</h2><p>${esc(scenario.name)} · ${esc(scenario.detail)}</p></div>
        <a href="#scenarios" class="button secondary scenario-link">Change scenario</a></div>
      <div class="exchange-layout"><div class="student-grid">${studentIds.map(studentCard).join("")}</div>${reviewPanel()}</div>
    </section>`;
}

function pageTitle(title, detail) {
  return `<div class="page-title"><h1>${title}</h1><p>${detail}</p></div>`;
}

function timetablePage() {
  return `${pageTitle("Student timetables", "Review the current enrollment and every retained lecture, tutorial and lab block.")}
    <div class="table-grid">${studentIds.map((id) => {
      const student = state.students[id];
      const target = state.sections[state.proposal.targets[id]];
      return `<section class="panel timetable" id="timetable-${id}" aria-label="${esc(student.name)}’s timetable">
        <div class="student-header">${avatar(id)}<div><h2>${esc(student.name)}</h2><p>${student.currentCredits} credits · limit ${student.min}–${student.max}</p></div></div>
        <div class="current">${sectionSummary(state.sections[student.current], "Current enrollment")}${blockTable(state.sections[student.current].blocks)}</div>
        <div class="timetable-body"><h3>Remaining timetable</h3>
        ${student.timetable.map((course) => `<div class="timetable-course"><h4>${esc(course.name)}</h4><p>${esc(course.code)} · ${course.credits} credits</p>${blockTable(course.blocks)}</div>`).join("")}
        ${finished() ? "" : `<div class="timetable-course"><h3>Proposed incoming blocks</h3><p>${esc(target.code)} · ${esc(target.name)}</p>${blockTable(target.blocks)}</div>`}</div>
      </section>`;
    }).join("")}</div>`;
}

function searchPage() {
  const results = searchResult?.results ?? [];
  return `${pageTitle("Find a section", "Search by course, faculty or full slot combination. Results are checked against the current exchange.")}
    <section class="panel search-panel">
      <form id="search-form"><label class="field-label" for="query">Describe the section you want</label>
        <div class="search-fields"><input id="query" name="query" type="search" value="${esc(query)}" maxlength="240" placeholder="psychology in D2+TD2"><button type="submit" class="button primary" id="run-search" ${state.viewer ? "" : "disabled"}>Search</button></div>
      </form>
      ${state.viewer ? `<div class="search-examples"><button class="text-button" data-action="example" data-id="psychology in D2+TD2">Psychology in D2+TD2</button><button class="text-button" data-action="example" data-id="free sections with Kavya Rao">Free sections with Kavya Rao</button></div>` : '<p>Choose a demo account to search for its exchange.</p>'}
    </section>
    ${searchResult ? `<section class="search-results" aria-labelledby="results-heading">
      <div class="section-heading"><h2 id="results-heading">${results.length} ${results.length === 1 ? "section" : "sections"} found</h2>${chip(searchResult.interpretedBy)}</div>
      ${results.length ? results.map(({ id, selectable, seat, reasons }) => {
        const section = state.sections[id];
        const selected = state.proposal.targets[state.viewer] === id && !finished();
        return `<article class="panel search-result">
          <div><h3>${esc(section.name)}</h3><p>${esc(section.code)} · ${esc(section.faculty)}</p>
          <div class="section-facts">${slot(section)}${publicSeat(section, { seat })}</div>
          ${reasons.length ? `<ul class="reason-list">${reasons.map((reason) => `<li>${esc(reason)}</li>`).join("")}</ul>` : ""}</div>
          ${selectable ? `<button class="button secondary" data-action="use-result" data-id="${id}" ${selected ? "disabled" : ""}>${selected ? "In your proposal" : "Use in proposal"}</button>` : ""}
        </article>`;
      }).join("") : '<p>Try a course title, a faculty surname or a slot code from the demo catalog.</p>'}
    </section>` : ""}`;
}

function scenariosPage() {
  return `${pageTitle("Scenario lab", "Load a mock schedule and proposal to try a specific exchange. Loading a scenario resets the workspace for both accounts.")}
    ${state.viewer ? "" : '<p class="panel sign-in-note">Choose a demo account to load a scenario.</p>'}
    <div class="scenario-grid">${Object.entries(state.scenarios).map(([id, { name, detail }]) => `<article class="panel scenario">
      <div><h2>${esc(name)}</h2><p>${esc(detail)}</p></div>
      <button class="button secondary" data-action="scenario" data-id="${id}" ${state.viewer ? "" : "disabled"}>${id === state.scenario ? "Reset scenario" : "Load scenario"}</button>
    </article>`).join("")}</div>`;
}

const templates = { exchange: exchangePage, timetable: timetablePage, search: searchPage, scenarios: scenariosPage };

function render() {
  const focusId = document.activeElement?.id;
  app.innerHTML = shell(templates[page]());
  if (focusId && focusId !== "main") document.getElementById(focusId)?.focus({ preventScroll: true });
  if (busy) app.setAttribute("aria-busy", "true");
  else app.removeAttribute("aria-busy");
}

function setPage(next) {
  if (page === next) return;
  page = next;
  location.hash = next;
  render();
  window.scrollTo(0, 0);
  document.querySelector("#main").focus({ preventScroll: true });
}

async function perform(action, id) {
  if (busy) return;
  busy = true;
  notice = "";
  noticeIsError = false;
  const proposalId = state.proposal.id;
  app.setAttribute("aria-busy", "true");
  try {
    switch (action) {
      case "signin": {
        if (state.viewer === id) break;
        workspace = localStorage.getItem("slotswap-workspace");
        const reply = await api("signin", { studentId: id, workspaceId: workspace }, false);
        setToken(reply.token);
        workspace = reply.workspaceId;
        localStorage.setItem("slotswap-workspace", workspace);
        updateState(reply.state);
        notice = `Signed in as ${state.students[id].name}.`;
        break;
      }
      case "signout":
        updateState(await api("signout", {}));
        setToken(null);
        notice = "Signed out of the demo account.";
        break;
      case "scenario":
        updateState(await api("scenario", { scenario: id }));
        setContention(id === "contention");
        notice = `${state.scenarios[id].name} loaded.`;
        setPage("exchange");
        channel?.postMessage(workspace);
        break;
      case "use-result":
      case "target": {
        const before = state.proposal.id;
        updateState(await api("proposal", { sectionId: id, proposalId }));
        notice = state.proposal.id === before ? "That section is already selected." : "Proposal updated. Both approvals have been cleared.";
        if (action === "use-result") setPage("exchange");
        channel?.postMessage(workspace);
        break;
      }
      case "check":
        updateState(await api("check", { proposalId }));
        notice = "Swap checks refreshed.";
        break;
      case "approval": {
        const approve = !approved(state.viewer);
        updateState(await api("approval", { approved: approve, proposalId }));
        notice = approve ? `Approval recorded for ${firstName(state.viewer)}.` : "Your approval was withdrawn.";
        channel?.postMessage(workspace);
        break;
      }
      case "complete":
        updateState(await api("complete", { contend: contend && state.canSimulate, proposalId }));
        channel?.postMessage(workspace);
        break;
      case "example":
      case "search":
        query = id;
        searchResult = await api("search", { query });
        break;
    }
  } catch (error) {
    notice = error.message;
    noticeIsError = true;
    if (error.status === 401 || error.status === 409) await refresh().catch(() => {});
  } finally {
    busy = false;
    render();
  }
}

app.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (button) {
    if (button.dataset.action === "theme") {
      applyTheme(theme === "dark" ? "light" : "dark", true);
      return;
    }
    perform(button.dataset.action, button.dataset.id);
  }
  const link = event.target.closest("[data-timetable]");
  if (link) {
    event.preventDefault();
    setPage("timetable");
    document.getElementById(`timetable-${link.dataset.timetable}`).scrollIntoView({ block: "start" });
  }
});

app.addEventListener("change", (event) => {
  if (event.target.matches("[data-target]")) perform("target", event.target.value);
  if (event.target.id === "contention") setContention(event.target.checked);
});

app.addEventListener("input", (event) => {
  if (event.target.id === "query") query = event.target.value;
});

app.addEventListener("submit", (event) => {
  if (event.target.id !== "search-form") return;
  event.preventDefault();
  if (state.viewer) perform("search", new FormData(event.target).get("query"));
});

window.addEventListener("hashchange", () => {
  const requested = location.hash.slice(1);
  if (state && Object.hasOwn(pages, requested)) setPage(requested);
});

async function refreshShared() {
  if (busy || !token) return;
  try {
    const next = await api("state");
    if (busy || !token) return;
    if (JSON.stringify(next) !== JSON.stringify(state)) {
      updateState(next);
      render();
    }
  } catch (error) {
    if (error.status === 401) {
      await refresh();
      render();
    }
  }
}

if (channel) channel.onmessage = (event) => { if (event.data === workspace) refreshShared(); };
window.addEventListener("focus", refreshShared);
window.addEventListener("storage", (event) => {
  if (event.key === THEME_KEY) applyTheme(resolveTheme());
});
themeQuery?.addEventListener("change", () => {
  if (!storedTheme()) applyTheme(resolveTheme());
});

try {
  await refresh();
  render();
} catch {
  app.innerHTML = '<main id="main" class="startup">SlotSwap could not load. Start the local server and reload this page.</main>';
}
