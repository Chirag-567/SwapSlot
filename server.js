import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { changeTarget, complete, createExchange, ExchangeError, setApproval, view } from "./exchange.js";
import { students } from "./fixtures.js";
import { matchSections, search } from "./search.js";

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

export function createApp(model = {}) {
  const workspaces = new Map();
  const sessions = new Map();
  const demo = createExchange();

  return async function app(request) {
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
        const workspace = workspaces.has(workspaceId) ? workspaceId : randomUUID();
        if (!workspaces.has(workspace)) workspaces.set(workspace, createExchange());
        const token = randomUUID();
        sessions.set(token, { workspace, studentId });
        return json({ token, workspaceId: workspace, state: view(workspaces.get(workspace), studentId) });
      }

      if (!pathname.startsWith("/api/")) return json({ error: "Page not found." }, 404);
      const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1];
      const session = sessions.get(token);
      if (!session) return json({ error: "Choose a demo account to continue." }, 401);
      const { workspace, studentId } = session;
      const state = workspaces.get(workspace);

      if (method === "GET" && pathname === "/api/state") return json(view(state, studentId));
      if (method !== "POST") return json({ error: "Route not found." }, 404);
      const body = await readJson(request);
      if (!sessions.has(token)) return json({ error: "Choose a demo account to continue." }, 401);
      // Re-read after parsing the request so concurrent scenario resets cannot
      // leave this action writing to a detached exchange.
      const active = workspaces.get(workspace);
      switch (pathname) {
        case "/api/signout":
          sessions.delete(token);
          return json(view(demo));
        case "/api/scenario": {
          const next = createExchange(body.scenario);
          workspaces.set(workspace, next);
          return json(view(next, studentId));
        }
        case "/api/proposal":
          changeTarget(active, studentId, body.sectionId, body.proposalId);
          break;
        case "/api/approval":
          setApproval(active, studentId, body.approved, body.proposalId);
          break;
        case "/api/complete": {
          const ok = complete(active, body.proposalId, body.contend === true);
          return json(view(active, studentId), ok ? 200 : 409);
        }
        case "/api/search": {
          const query = typeof body.query === "string" ? body.query.trim().slice(0, 240) : "";
          const interpreted = await search(query, model);
          return json({ ...interpreted, results: matchSections(interpreted.preferences, workspaces.get(workspace), studentId) });
        }
        default:
          return json({ error: "Route not found." }, 404);
      }
      return json(view(active, studentId));
    } catch (error) {
      if (error instanceof ExchangeError) return json({ error: error.message }, error.status);
      console.error(error);
      return json({ error: "SlotSwap could not handle this request." }, 500);
    }
  };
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
  const server = createHttpServer(createApp({
    model: process.env.SLOTSWAP_SEARCH_MODEL,
    url: process.env.SLOTSWAP_MODEL_URL,
    key: process.env.SLOTSWAP_MODEL_KEY,
  }));
  server.on("error", (error) => {
    console.error(`SlotSwap could not listen on 127.0.0.1:${port} (${error.code ?? error.message}).`);
    process.exitCode = 1;
  });
  server.listen(port, "127.0.0.1", () => {
    console.log(`SlotSwap is running at http://127.0.0.1:${server.address().port}`);
  });
}
