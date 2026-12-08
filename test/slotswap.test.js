import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { Duplex } from "node:stream";
import test from "node:test";
import { createApp, createHttpServer } from "../server.js";

function client(app, initialToken = null) {
  let token = initialToken;
  return {
    async send(path, body) {
      const headers = {};
      if (body !== undefined) headers["Content-Type"] = "application/json";
      if (token) headers.Authorization = `Bearer ${token}`;
      const response = await app(new Request(`http://localhost/${path}`, {
        method: body === undefined ? "GET" : "POST",
        body: body === undefined ? undefined : JSON.stringify(body),
        headers,
      }));
      const data = response.headers.get("Content-Type").includes("json") ? await response.json() : await response.text();
      if (data.token) token = data.token;
      return { status: response.status, data };
    },
  };
}

async function demo(scenario = "same", model) {
  const app = createApp(model);
  const aanya = client(app);
  const rohan = client(app);
  const { data: aanyaLogin } = await aanya.send("api/signin", { studentId: "aanya" });
  const { data: rohanLogin } = await rohan.send("api/signin", { studentId: "rohan", workspaceId: aanyaLogin.workspaceId });
  assert.equal(aanyaLogin.state.viewer, "aanya");
  assert.equal(rohanLogin.state.viewer, "rohan");
  const { data: state } = await aanya.send("api/scenario", { scenario });
  return { app, aanya, rohan, state, proposalId: state.proposal.id };
}

async function approveBoth({ aanya, rohan, proposalId }) {
  const responses = await Promise.all([aanya, rohan].map((student) =>
    student.send("api/approval", { approved: true, proposalId })));
  assert.deepEqual(responses.map((reply) => reply.status), [200, 200]);
}

const enrollments = (state) => Object.fromEntries(Object.entries(state.students).map(([id, student]) => [id, student.current]));

test("same-course swap exchanges two full faculty sections and commits both enrollments", async () => {
  const workspace = await demo();
  const { aanya, rohan, state, proposalId } = workspace;
  assert.deepEqual(Object.values(state.checks).map(({ seat }) => seat), ["release", "release"]);
  assert.equal(state.sections["psy-b"].seats, 0);
  const original = enrollments(state);
  await approveBoth(workspace);
  const [first, retry] = await Promise.all([
    aanya.send("api/complete", { proposalId }),
    rohan.send("api/complete", { proposalId }),
  ]);
  const success = [first, retry].find(({ status }) => status === 200);
  assert.ok(success);
  assert.equal([first, retry].filter(({ status }) => status === 409).length, 1);
  assert.equal(success.data.result.status, "completed");
  assert.deepEqual(enrollments(success.data), { aanya: original.rohan, rohan: original.aanya });
  assert.equal(success.data.sections["psy-b"].seats, 0);
  assert.deepEqual(enrollments((await rohan.send("api/state")).data), enrollments(success.data));
});

test("cross-code BAHUM swap changes course codes and names", async () => {
  const workspace = await demo("cross");
  const { aanya, state, proposalId } = workspace;
  const current = state.sections[state.students.aanya.current];
  const incoming = state.sections[state.proposal.targets.aanya];
  assert.notEqual(current.code, incoming.code);
  assert.notEqual(current.name, incoming.name);
  await approveBoth(workspace);
  const { status, data } = await aanya.send("api/complete", { proposalId });
  assert.equal(status, 200);
  assert.deepEqual(enrollments(data), { aanya: "psy-b", rohan: "soc-a" });
});

test("either student can choose an alternate with the partner's faculty", async () => {
  const { aanya, rohan, state, proposalId } = await demo("alternate");
  assert.equal(state.checks.aanya.seat, "open");
  assert.deepEqual(state.checks.aanya.reasons, []);
  const target = state.sections[state.proposal.targets.aanya];
  assert.equal(target.faculty, state.sections[state.students.rohan.current].faculty);
  assert.equal(target.slots, "E2+TE2+L31+L32");
  assert.equal(target.blocks.filter(({ kind }) => kind === "Lab").length, 2);
  const update = await rohan.send("api/proposal", { sectionId: "psy-meera-alt", proposalId });
  assert.equal(update.status, 200);
  assert.equal(update.data.proposal.targets.rohan, "psy-meera-alt");
  const nextId = update.data.proposal.id;
  await approveBoth({ aanya, rohan, proposalId: nextId });
  const result = await aanya.send("api/complete", { proposalId: nextId });
  assert.equal(result.status, 200);
  assert.deepEqual(enrollments(result.data), { aanya: "psy-alt", rohan: "psy-meera-alt" });
  assert.equal(result.data.sections["psy-b"].seats, 1);
});

test("validation names the tutorial and both lab conflicts for the affected student", async () => {
  const { aanya, state, proposalId } = await demo("clash");
  assert.equal(state.checks.aanya.reasons.length, 4);
  assert.match(state.checks.aanya.reasons.join("\n"), /Tutorial TG2.*BCSE302/);
  assert.match(state.checks.aanya.reasons.join("\n"), /Lab L35.*BCSE304/);
  assert.match(state.checks.aanya.reasons.join("\n"), /Lab L36.*BCSE304/);
  assert.deepEqual(state.checks.rohan.reasons, []);
  const result = await aanya.send("api/complete", { proposalId });
  assert.equal(result.status, 409);
  assert.deepEqual(enrollments(result.data), enrollments(state));
});

test("missing approval has a student-specific error and makes no enrollment changes", async () => {
  const { aanya, state, proposalId } = await demo("consent");
  await aanya.send("api/approval", { approved: true, proposalId, studentId: "rohan" });
  const result = await aanya.send("api/complete", { proposalId });
  assert.equal(result.status, 409);
  assert.equal(result.data.result.reason, "Approval required from Rohan Menon.");
  assert.deepEqual(result.data.proposal.approvals, { aanya: proposalId });
  assert.deepEqual(enrollments(result.data), enrollments(state));
});

test("changes clear both approvals and old proposals cannot be approved or committed", async () => {
  const workspace = await demo();
  const { aanya, rohan, proposalId } = workspace;
  await approveBoth(workspace);
  const unchanged = await aanya.send("api/proposal", { sectionId: "psy-b", proposalId });
  assert.equal(unchanged.data.proposal.id, proposalId);
  assert.equal(Object.keys(unchanged.data.proposal.approvals).length, 2);
  const changed = await aanya.send("api/proposal", { sectionId: "psy-alt", proposalId, studentId: "rohan" });
  assert.notEqual(changed.data.proposal.id, proposalId);
  assert.deepEqual(changed.data.proposal.approvals, {});
  assert.equal(changed.data.proposal.targets.rohan, "psy-a");
  assert.equal((await rohan.send("api/approval", { approved: true, proposalId })).status, 409);
  assert.equal((await aanya.send("api/complete", { proposalId })).status, 409);
});

test("third student claims a released seat and rolls back both enrollments and the seat ledger", async () => {
  const workspace = await demo("contention");
  const { aanya, rohan, state, proposalId } = workspace;
  await approveBoth(workspace);
  const result = await aanya.send("api/complete", { proposalId, contend: true });
  assert.equal(result.status, 409);
  const { data } = result;
  assert.equal(data.result.status, "failed");
  assert.equal(data.result.studentId, "rohan");
  assert.match(data.result.events[1], /Staged Aanya/);
  assert.match(data.result.events[2], /third student claimed/);
  assert.match(data.result.events[3], /Rolled back/);
  assert.deepEqual(enrollments(data), enrollments(state));
  assert.deepEqual(data.sections, state.sections);
  const partnerState = await rohan.send("api/state");
  assert.deepEqual(enrollments(partnerState.data), enrollments(state));
  const retry = await rohan.send("api/complete", { proposalId });
  assert.equal(retry.status, 200);
});

test("eligibility, credit limit and an unrelated full section each have specific reasons", async () => {
  const eligibility = await demo("eligibility");
  const details = eligibility.state.checks.rohan.reasons.join("\n");
  assert.match(details, /open to CSE.*programme is ECE/);
  assert.match(details, /23 credits.*16–22/);
  assert.deepEqual(eligibility.state.checks.aanya.reasons, []);
  const { aanya, proposalId } = await demo();
  const denied = await aanya.send("api/proposal", { sectionId: "soc-a", proposalId });
  assert.equal(denied.status, 400);
  const { data } = await aanya.send("api/proposal", { sectionId: "psy-full", proposalId });
  assert.equal(data.checks.aanya.seat, "full");
  assert.match(data.checks.aanya.reasons[0], /insufficient seats/);
});

test("plain-language search resolves a course topic and the full requested slot", async () => {
  const { aanya } = await demo();
  const { status, data } = await aanya.send("api/search", { query: "psychology in D2+TD2" });
  assert.equal(status, 200);
  assert.equal(data.interpretedBy, "Built-in search");
  assert.deepEqual(data.results, [{ id: "psy-b", selectable: true, seat: "release", reasons: [] }]);
  const free = await aanya.send("api/search", { query: "free sections with Kavya Rao" });
  assert.deepEqual(free.data.results.map(({ id }) => id), ["psy-b", "psy-alt"]);
});

test("configured AI extracts preferences only, and failures fall back to built-in search", async () => {
  let calls = 0;
  const model = {
    model: "mock-model",
    url: "http://model.test/chat/completions",
    fetch: async (_url, request) => {
      calls++;
      assert.match(request.body, /never propose or validate an exchange/i);
      if (calls > 1) return new Response(null, { status: 503 });
      return Response.json({ choices: [{ message: { content: JSON.stringify({
        codes: ["BAHUM102", "FAKE"], faculty: ["Dr. Kavya Rao"], slots: ["G2", "TG2"], topic: "", available: false,
      }) } }] });
    },
  };
  const workspace = await demo("clash", model);
  assert.equal(calls, 0);
  const { data } = await workspace.aanya.send("api/search", { query: "a made-up phrasing" });
  assert.equal(data.interpretedBy, "AI search");
  assert.deepEqual(data.preferences.codes, ["BAHUM102"]);
  assert.equal(data.results[0].id, "psy-clash");
  assert.ok(data.results[0].reasons.length > 0);
  const fallback = await workspace.aanya.send("api/search", { query: "psychology in D2+TD2" });
  assert.equal(fallback.data.interpretedBy, "Built-in search · model unavailable");
  assert.equal(fallback.data.results[0].id, "psy-b");
});

test("preview and assets load, while unsigned mutations and separate workspaces are isolated", async () => {
  const workspace = await demo();
  const guest = client(workspace.app);
  assert.match((await guest.send("")).data, /SlotSwap/);
  assert.match((await guest.send("app.js")).data, /function reviewPanel/);
  assert.match((await guest.send("style.css")).data, /\.hero/);
  assert.equal((await guest.send("api/demo")).data.viewer, null);
  assert.equal((await guest.send("api/scenario", { scenario: "clash" })).status, 401);
  await workspace.aanya.send("api/scenario", { scenario: "alternate" });
  const isolated = client(workspace.app);
  const { data } = await isolated.send("api/signin", { studentId: "aanya" });
  assert.equal(data.state.scenario, "same");
  await isolated.send("api/signout", {});
  assert.equal((await isolated.send("api/state")).status, 401);
});

test("the Node HTTP adapter serves the application over an in-process HTTP connection", async () => {
  const server = createHttpServer(createApp());
  const events = new EventEmitter();
  let reply = "";
  const socket = new Duplex({
    read() {},
    write(chunk, _encoding, callback) {
      reply += chunk.toString();
      callback();
    },
    final(callback) {
      events.emit("reply");
      callback();
    },
  });
  const response = once(events, "reply");
  server.emit("connection", socket);
  socket.push("GET / HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n");
  await response;
  socket.destroy();
  assert.match(reply, /^HTTP\/1\.1 200 OK/);
  assert.match(reply, /<title>SlotSwap · FFCS Exchange Lab<\/title>/);
});
