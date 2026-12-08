import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { fileURLToPath, pathToFileURL } from "node:url";
import { openStore } from "./database.js";
import { changeTarget, complete, createExchange, ExchangeError, requireCurrentProposal, setApproval, view } from "./exchange.js";
import { students } from "./fixtures.js";
import { matchSections, search, searchConfig } from "./search.js";

const assets = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/style.css": ["style.css", "text/css; charset=utf-8"],
};

const json = (value, status = 200) => new Response(JSON.stringify(value), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});

async function readJson(request) {
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") {
    throw new ExchangeError("Use a JSON request body.", 415);
  }
  const text = await request.text();
  if (text.length > 4096) throw new ExchangeError("The request is too large.", 413);
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ExchangeError("The request must contain valid JSON.", 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ExchangeError("The request must contain a JSON object.", 400);
  }
  return body;
}

export function createApp(model = searchConfig(), { databasePath = ":memory:" } = {}) {
  const store = openStore(databasePath);
  const demo = createExchange();

  function authorize(token) {
    const session = token && store.getSession(token);
    if (!session) throw new ExchangeError("Choose a demo account to continue.", 401);
    return session;
  }

  async function app(request) {
    const { pathname } = new URL(request.url);
    const method = request.method;
    try {
      if (method === "GET" && Object.hasOwn(assets, pathname)) {
        const [name, type] = assets[pathname];
        const content = await readFile(new URL(`./public/${name}`, import.meta.url));
        return new Response(content, {
          headers: {
            "Content-Type": type,
            "Cache-Control": "no-cache",
            "Content-Security-Policy": "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }

      if (method === "GET" && pathname === "/api/demo") return json(view(demo));
      if (method === "POST" && pathname === "/api/signin") {
        const { studentId, workspaceId } = await readJson(request);
        if (typeof studentId !== "string" || !Object.hasOwn(students, studentId)) {
          throw new ExchangeError("Choose a mock student account.", 400);
        }
        return store.transaction(() => {
          let workspace = workspaceId;
          if (typeof workspace !== "string" || !store.hasWorkspace(workspace)) {
            workspace = randomUUID();
            store.createWorkspace(workspace, createExchange());
          }
          const token = randomUUID();
          store.saveSession(token, workspace, studentId);
          return json({ token, workspaceId: workspace, state: view(store.load(workspace), studentId) });
        }, true);
      }

      if (!pathname.startsWith("/api/")) return json({ error: "Page not found." }, 404);
      const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1];
      authorize(token);
      if (method === "GET" && pathname === "/api/state") {
        return store.transaction(() => {
          const { workspace, studentId } = authorize(token);
          return json(view(store.load(workspace), studentId));
        });
      }
      if (method !== "POST") return json({ error: "Route not found." }, 404);
      const body = await readJson(request);
      if (pathname === "/api/search") {
        const query = typeof body.query === "string" ? body.query.trim().slice(0, 240) : "";
        const interpreted = await search(query, model);
        return store.transaction(() => {
          const { workspace, studentId } = authorize(token);
          return json({ ...interpreted, results: matchSections(interpreted.preferences, store.load(workspace), studentId) });
        });
      }

      return store.transaction(() => {
        const { workspace, studentId } = authorize(token);
        const state = store.load(workspace);
        switch (pathname) {
          case "/api/signout":
            store.deleteSession(token);
            return json(view(demo));
          case "/api/scenario": {
            const next = createExchange(body.scenario);
            store.resetWorkspace(workspace, next);
            return json(view(next, studentId));
          }
          case "/api/check":
            requireCurrentProposal(state, body.proposalId);
            break;
          case "/api/proposal":
            changeTarget(state, studentId, body.sectionId, body.proposalId);
            if (state.proposal.id !== body.proposalId) store.saveProposal(workspace, state);
            break;
          case "/api/approval":
            setApproval(state, studentId, body.approved, body.proposalId);
            store.saveApproval(state.proposal.id, studentId, body.approved);
            break;
          case "/api/complete": {
            const previousResult = state.result;
            const ok = complete(state, body.proposalId, body.contend === true);
            if (state.result !== previousResult) store.saveResult(workspace, state);
            return json(view(state, studentId), ok ? 200 : 409);
          }
          default:
            return json({ error: "Route not found." }, 404);
        }
        return json(view(state, studentId));
      }, pathname !== "/api/check");
    } catch (error) {
      if (error instanceof ExchangeError) return json({ error: error.message }, error.status);
      console.error(error);
      return json({ error: "SlotSwap could not handle this request." }, 500);
    }
  }
  app.close = store.close;
  return app;
}

export function createHttpServer(app) {
  return createServer(async (incoming, outgoing) => {
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of incoming) {
        size += chunk.length;
        if (size <= 4096) chunks.push(chunk);
      }
      if (size > 4096) {
        outgoing.writeHead(413, { "Content-Type": "application/json; charset=utf-8" });
        outgoing.end(JSON.stringify({ error: "The request is too large." }));
        return;
      }
      const request = new Request(new URL(incoming.url, "http://127.0.0.1"), {
        method: incoming.method,
        headers: incoming.headers,
        body: size ? Buffer.concat(chunks) : undefined,
      });
      const response = await app(request);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      outgoing.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
      outgoing.end(JSON.stringify({ error: "Invalid HTTP request." }));
    }
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.PORT ?? 4173);
  const databasePath = process.env.SLOTSWAP_DB_PATH || fileURLToPath(new URL("./.slotswap.sqlite", import.meta.url));
  const app = createApp(undefined, { databasePath });
  const server = createHttpServer(app);
  server.on("close", app.close);
  server.on("error", (error) => {
    console.error(`SlotSwap could not listen on 127.0.0.1:${port} (${error.code ?? error.message}).`);
    process.exitCode = 1;
  });
  server.listen(port, "127.0.0.1", () => {
    console.log(`SlotSwap is running at http://127.0.0.1:${server.address().port}`);
  });
}
