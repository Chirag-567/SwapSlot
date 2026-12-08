import { DatabaseSync } from "node:sqlite";
import { studentIds } from "./fixtures.js";

export function openStore(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      scenario TEXT NOT NULL,
      proposal_id TEXT NOT NULL,
      FOREIGN KEY (id, proposal_id) REFERENCES proposals(workspace_id, id)
        DEFERRABLE INITIALLY DEFERRED
    ) STRICT;

    CREATE TABLE IF NOT EXISTS proposals (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id),
      original_sections TEXT NOT NULL,
      incoming_sections TEXT NOT NULL,
      result TEXT,
      UNIQUE (workspace_id, id)
    ) STRICT;

    CREATE TABLE IF NOT EXISTS approvals (
      proposal_id TEXT NOT NULL REFERENCES proposals(id),
      student_id TEXT NOT NULL,
      PRIMARY KEY (proposal_id, student_id)
    ) STRICT;

    CREATE TABLE IF NOT EXISTS enrollments (
      workspace_id TEXT NOT NULL REFERENCES workspaces(id),
      student_id TEXT NOT NULL,
      section_id TEXT NOT NULL,
      PRIMARY KEY (workspace_id, student_id)
    ) STRICT;

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id),
      student_id TEXT NOT NULL
    ) STRICT;
  `);

  const getWorkspace = db.prepare("SELECT 1 FROM workspaces WHERE id = ?");
  const insertWorkspace = db.prepare("INSERT INTO workspaces (id, scenario, proposal_id) VALUES (?, ?, ?)");
  const updateWorkspace = db.prepare("UPDATE workspaces SET scenario = ?, proposal_id = ? WHERE id = ?");
  const getProposal = db.prepare(`
    SELECT w.scenario, p.id, p.original_sections, p.incoming_sections, p.result
      FROM workspaces w JOIN proposals p ON p.id = w.proposal_id WHERE w.id = ?
  `);
  const insertProposal = db.prepare(`
    INSERT INTO proposals (id, workspace_id, original_sections, incoming_sections) VALUES (?, ?, ?, ?)
  `);
  const updateResult = db.prepare("UPDATE proposals SET result = ? WHERE id = ?");
  const getApprovals = db.prepare("SELECT student_id FROM approvals WHERE proposal_id = ?");
  const insertApproval = db.prepare("INSERT INTO approvals VALUES (?, ?) ON CONFLICT DO NOTHING");
  const deleteApproval = db.prepare("DELETE FROM approvals WHERE proposal_id = ? AND student_id = ?");
  const getEnrollments = db.prepare("SELECT student_id, section_id FROM enrollments WHERE workspace_id = ?");
  const clearEnrollments = db.prepare("DELETE FROM enrollments WHERE workspace_id = ?");
  const insertEnrollment = db.prepare("INSERT INTO enrollments VALUES (?, ?, ?)");
  const updateEnrollment = db.prepare("UPDATE enrollments SET section_id = ? WHERE workspace_id = ? AND student_id = ?");
  const getSession = db.prepare("SELECT workspace_id AS workspace, student_id AS studentId FROM sessions WHERE token = ?");
  const insertSession = db.prepare("INSERT INTO sessions VALUES (?, ?, ?)");
  const deleteSession = db.prepare("DELETE FROM sessions WHERE token = ?");

  function saveProposal(workspace, { scenario, proposal }) {
    insertProposal.run(proposal.id, workspace, JSON.stringify(proposal.from), JSON.stringify(proposal.targets));
    updateWorkspace.run(scenario, proposal.id, workspace);
  }

  function resetWorkspace(workspace, state) {
    saveProposal(workspace, state);
    clearEnrollments.run(workspace);
    for (const id of studentIds) insertEnrollment.run(workspace, id, state.enrollments[id]);
  }

  return {
    close: () => db.close(),
    transaction(run, write = false) {
      db.exec(write ? "BEGIN IMMEDIATE" : "BEGIN");
      try {
        const value = run();
        db.exec("COMMIT");
        return value;
      } catch (error) {
        if (db.isTransaction) db.exec("ROLLBACK");
        throw error;
      }
    },
    hasWorkspace: (id) => Boolean(getWorkspace.get(id)),
    createWorkspace(workspace, state) {
      insertWorkspace.run(workspace, state.scenario, state.proposal.id);
      resetWorkspace(workspace, state);
    },
    resetWorkspace,
    saveProposal,
    load(workspace) {
      const row = getProposal.get(workspace);
      return {
        scenario: row.scenario,
        enrollments: Object.fromEntries(getEnrollments.all(workspace).map(({ student_id, section_id }) => [student_id, section_id])),
        proposal: {
          id: row.id,
          from: JSON.parse(row.original_sections),
          targets: JSON.parse(row.incoming_sections),
          approvals: Object.fromEntries(getApprovals.all(row.id).map(({ student_id }) => [student_id, row.id])),
        },
        result: JSON.parse(row.result),
      };
    },
    getSession: (token) => getSession.get(token),
    saveSession: (token, workspace, studentId) => insertSession.run(token, workspace, studentId),
    deleteSession: (token) => deleteSession.run(token),
    saveApproval(proposalId, studentId, approved) {
      (approved ? insertApproval : deleteApproval).run(proposalId, studentId);
    },
    saveResult(workspace, state) {
      if (state.result.status === "completed") {
        for (const id of studentIds) updateEnrollment.run(state.enrollments[id], workspace, id);
      }
      updateResult.run(JSON.stringify(state.result), state.proposal.id);
    },
  };
}
