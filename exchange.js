import { randomUUID } from "node:crypto";
import { partnerOf, scenarios, sections, slots, studentIds, students } from "./fixtures.js";

export class ExchangeError extends Error {
  constructor(message, status = 409) {
    super(message);
    this.status = status;
  }
}

function proposal(enrollments, targets) {
  const from = Object.fromEntries(studentIds.map((id) => [id, enrollments[id]]));
  return { id: randomUUID(), from, targets: { ...targets }, approvals: {} };
}

export function createExchange(scenario = "same") {
  if (typeof scenario !== "string" || !Object.hasOwn(scenarios, scenario)) {
    throw new ExchangeError("Choose a demo scenario.", 400);
  }
  const { enrollments, targets } = scenarios[scenario];
  return { scenario, enrollments: { ...enrollments }, proposal: proposal(enrollments, targets), result: null };
}

export function freeSeats(enrollments, sectionId) {
  const section = sections[sectionId];
  const demoSeats = Object.values(enrollments).filter((id) => id === sectionId).length;
  return section.capacity - section.background - demoSeats;
}

function overlap(a, b) {
  return a.day === b.day && a.start < b.end && b.start < a.end;
}

function scheduleClashes(target, timetable) {
  const reasons = [];
  const retained = timetable.flatMap((course) => course.blocks.map((block) => ({ course, block })));
  for (const [index, block] of target.blocks.entries()) {
    const conflicts = [
      ...retained,
      ...target.blocks.slice(0, index).map((earlier) => ({ course: target, block: earlier })),
    ];
    for (const { course, block: other } of conflicts) {
      if (overlap(block, other)) {
        reasons.push(`${block.kind} ${block.slot} (${block.day} ${block.start}–${block.end}) overlaps ${course.code} ${other.kind.toLowerCase()} ${other.slot} (${other.start}–${other.end}).`);
      }
    }
  }
  return reasons;
}

export function choicesFor(state, studentId) {
  const partnerSection = sections[state.enrollments[partnerOf(studentId)]];
  return Object.values(sections).filter((section) =>
    section.id !== state.enrollments[studentId] && section.code === partnerSection.code && section.faculty === partnerSection.faculty);
}

export function validate(state, targets = state.proposal.targets) {
  const requested = Object.values(targets);
  return Object.fromEntries(studentIds.map((id) => {
    const student = students[id];
    const partnerId = partnerOf(id);
    const current = sections[state.enrollments[id]];
    const target = Object.hasOwn(sections, targets[id]) ? sections[targets[id]] : undefined;
    const retainedCredits = student.timetable.reduce((sum, course) => sum + course.credits, 0);
    const currentCredits = retainedCredits + current.credits;
    const reasons = [];
    if (current.id !== state.proposal.from[id]) {
      reasons.push("Your original enrollment changed after this proposal was created.");
    }
    let proposedCredits = null;
    let seat = null;
    const partnerSection = sections[state.enrollments[partnerId]];

    if (!target) {
      reasons.push("Choose an incoming section.");
    } else {
      if (target.id === current.id) reasons.push("Choose a section other than your current enrollment.");
      if (target.code === current.code && target.faculty === current.faculty) {
        reasons.push("Same-course exchanges require different faculty.");
      }
      if (target.code !== current.code && (target.group !== "BAHUM" || current.group !== "BAHUM")) {
        reasons.push("Only eligible BAHUM electives can be exchanged across course codes.");
      }
      if (target.code !== partnerSection.code || target.faculty !== partnerSection.faculty) {
        reasons.push(`Choose your partner’s section or another ${partnerSection.code} section taught by ${partnerSection.faculty}.`);
      }
      if (!target.programs.includes(student.program)) {
        reasons.push(`${target.code} is open to ${target.programs.join(" or ")} in this demo. Your programme is ${student.program}.`);
      }
      if (student.timetable.some((course) => course.code === target.code)) {
        reasons.push(`Your remaining timetable already includes ${target.code}.`);
      }
      proposedCredits = retainedCredits + target.credits;
      if (proposedCredits < student.min || proposedCredits > student.max) {
        reasons.push(`${proposedCredits} credits would fall outside your ${student.min}–${student.max} credit limit.`);
      }
      reasons.push(...scheduleClashes(target, student.timetable));

      const demand = requested.filter((sectionId) => sectionId === target.id).length;
      const open = freeSeats(state.enrollments, target.id);
      const partnerReleases = target.id === partnerSection.id && targets[partnerId] !== target.id;
      if (open >= demand) {
        seat = "open";
      } else if (partnerReleases && open + 1 >= demand) {
        seat = "release";
      } else {
        seat = "full";
        reasons.push(`${target.code} ${slots(target)} has insufficient seats after the proposed releases.`);
      }
    }
    return [id, { reasons, seat, currentCredits, proposedCredits, retainedCredits }];
  }));
}

export function changeTarget(state, studentId, sectionId, proposalId) {
  requireOpenProposal(state, proposalId);
  if (!choicesFor(state, studentId).some(({ id }) => id === sectionId)) {
    throw new ExchangeError("Choose your partner’s section or an alternate listed for that course and faculty.", 400);
  }
  if (sectionId !== state.proposal.targets[studentId]) {
    state.proposal = proposal(state.enrollments, { ...state.proposal.targets, [studentId]: sectionId });
    state.result = null;
  }
}

function requireOpenProposal(state, proposalId) {
  requireCurrentProposal(state, proposalId);
  if (state.result?.status === "completed") throw new ExchangeError("This exchange has already completed. Load a scenario to start again.");
}

export function requireCurrentProposal(state, proposalId) {
  if (proposalId !== state.proposal.id) throw new ExchangeError("The proposal changed. Review the current sections before continuing.");
}

export function setApproval(state, studentId, approved, proposalId) {
  requireOpenProposal(state, proposalId);
  if (typeof approved !== "boolean") throw new ExchangeError("Provide an approval decision.", 400);
  if (!approved) {
    delete state.proposal.approvals[studentId];
    return;
  }
  const checks = validate(state);
  if (Object.values(checks).some(({ reasons }) => reasons.length)) {
    throw new ExchangeError("Resolve the validation issues before approving.");
  }
  state.proposal.approvals[studentId] = state.proposal.id;
}

export function simulationTarget(checks) {
  return studentIds.findLast((id) => checks[id].seat === "release");
}

function failed(state, reason, events, studentId = null) {
  state.result = { status: "failed", reason, events, studentId };
  return false;
}

export function complete(state, proposalId, contend = false) {
  requireCurrentProposal(state, proposalId);
  if (state.result?.status === "completed") return true;
  const plan = state.proposal;
  if (studentIds.some((id) => state.enrollments[id] !== plan.from[id])) {
    return failed(state, "An original enrollment changed after this proposal was created.", []);
  }
  const checks = validate(state);
  if (Object.values(checks).some(({ reasons }) => reasons.length)) {
    return failed(state, "Schedule or seat checks blocked the exchange.", []);
  }
  const unapproved = studentIds.filter((id) => plan.approvals[id] !== plan.id);
  if (unapproved.length) {
    return failed(state, `Approval required from ${unapproved.map((id) => students[id].name).join(" and ")}.`, []);
  }
  const contestedStudent = contend ? simulationTarget(checks) : null;
  if (contend && !contestedStudent) {
    return failed(state, "Choose a proposal that depends on a partner releasing a full section.", []);
  }

  // Stage the releases and incoming seats before the caller writes the new enrollments.
  const draft = { ...state.enrollments };
  for (const id of studentIds) delete draft[id];
  const events = ["Both original seats were released in the transaction draft."];
  const order = contestedStudent ? [partnerOf(contestedStudent), contestedStudent] : studentIds;
  for (const id of order) {
    const target = sections[plan.targets[id]];
    const competingClaim = id === contestedStudent ? 1 : 0;
    if (competingClaim) {
      events.push(`A third student claimed the released seat in ${target.code} · ${slots(target)}.`);
    }
    if (freeSeats(draft, target.id) - competingClaim < 1) {
      events.push("Rolled back every tentative release, claim and enrollment. Both original enrollments were preserved.");
      return failed(state, `${students[id].name} could not take ${target.code} · ${slots(target)} because the last seat was claimed.`, events, id);
    }
    draft[id] = target.id;
    events.push(`Staged ${students[id].name}’s enrollment in ${target.code} · ${slots(target)}.`);
  }
  state.enrollments = draft;
  state.result = { status: "completed", events: [...events, "Committed both enrollments together."] };
  return true;
}

export function view(state, viewer = null) {
  const finished = state.result?.status === "completed";
  const checks = finished ? null : validate(state);
  return {
    viewer,
    scenario: state.scenario,
    scenarios: Object.fromEntries(Object.entries(scenarios).map(([id, { name, detail }]) => [id, { name, detail }])),
    proposal: state.proposal,
    result: state.result,
    checks,
    canSimulate: !finished && Boolean(simulationTarget(checks)),
    students: Object.fromEntries(studentIds.map((id) => {
      const current = sections[state.enrollments[id]];
      const retainedCredits = students[id].timetable.reduce((sum, course) => sum + course.credits, 0);
      return [id, {
        ...students[id],
        current: current.id,
        currentCredits: retainedCredits + current.credits,
        choices: finished ? [] : choicesFor(state, id).map(({ id: sectionId }) => sectionId),
      }];
    })),
    sections: Object.fromEntries(Object.values(sections).map((section) => [section.id, {
      ...section, slots: slots(section), seats: freeSeats(state.enrollments, section.id),
    }])),
  };
}
