const lecture = (slot, day, start, end) => ({ slot, day, start, end, kind: "Lecture" });
const tutorial = (slot, day, start, end) => ({ slot, day, start, end, kind: "Tutorial" });
const lab = (slot, day, start, end) => ({ slot, day, start, end, kind: "Lab" });

function course(code, name, credits, blocks) {
  return { code, name, credits, blocks };
}

function section(id, code, name, faculty, blocks, { credits = 3, background = 0, capacity = 2, programs = ["CSE", "ECE"] } = {}) {
  return { ...course(code, name, credits, blocks), id, faculty, group: "BAHUM", capacity, background, programs };
}

const psychology = (id, faculty, blocks, seats) =>
  section(id, "BAHUM102", "Introduction to Psychology", faculty, blocks, seats);

const meera = "Dr. Meera Iyer";
const kavya = "Dr. Kavya Rao";
const sociology = (id, blocks, seats) =>
  section(id, "BAHUM115", "Sociology of Everyday Life", meera, blocks, seats);

export const sections = {
  "psy-a": psychology("psy-a", meera, [
    lecture("A1", "Mon", "08:00", "08:50"),
    lecture("A1", "Wed", "09:00", "09:50"),
    tutorial("TA1", "Fri", "10:00", "10:50"),
  ], { background: 1 }),
  "psy-b": psychology("psy-b", kavya, [
    lecture("D2", "Tue", "14:00", "14:50"),
    lecture("D2", "Thu", "15:00", "15:50"),
    tutorial("TD2", "Fri", "16:00", "16:50"),
  ], { background: 1 }),
  "psy-alt": psychology("psy-alt", kavya, [
    lecture("E2", "Tue", "15:00", "15:50"),
    tutorial("TE2", "Thu", "17:00", "17:50"),
    lab("L31", "Wed", "14:00", "14:50"),
    lab("L32", "Wed", "14:50", "15:40"),
  ], { background: 1 }),
  "psy-clash": psychology("psy-clash", kavya, [
    lecture("G2", "Mon", "16:00", "16:50"),
    tutorial("TG2", "Tue", "11:00", "11:50"),
    lab("L35", "Wed", "16:00", "16:50"),
    lab("L36", "Wed", "16:50", "17:40"),
  ]),
  "psy-full": psychology("psy-full", kavya, [
    lecture("B2", "Mon", "14:00", "14:50"),
    tutorial("TB2", "Thu", "14:00", "14:50"),
  ], { background: 2 }),
  "psy-meera-alt": psychology("psy-meera-alt", meera, [
    lecture("F1", "Tue", "08:00", "08:50"),
    tutorial("TF1", "Thu", "10:00", "10:50"),
  ]),
  "soc-a": sociology("soc-a", [
    lecture("C1", "Mon", "10:00", "10:50"),
    tutorial("TC1", "Thu", "08:00", "08:50"),
  ], { background: 1 }),
  "soc-alt": sociology("soc-alt", [
    lecture("D1", "Tue", "10:00", "10:50"),
    tutorial("TD1", "Fri", "08:00", "08:50"),
  ]),
  "culture-a": section("culture-a", "BAHUM141", "Visual Culture Studio", meera, [
    lecture("B1", "Mon", "11:00", "11:50"),
    lab("L13", "Tue", "09:00", "09:50"),
    lab("L14", "Tue", "09:50", "10:40"),
  ], { credits: 4, programs: ["CSE"], background: 1 }),
};

export const students = {
  aanya: {
    name: "Aanya Sharma", initials: "AS", register: "DEMO-01", program: "CSE", min: 16, max: 24,
    timetable: [
      course("BCSE302", "Database Management Systems", 4, [
        lecture("C2", "Mon", "09:00", "09:50"), tutorial("TC2", "Tue", "11:00", "11:50"),
      ]),
      course("BCSE304", "Computer Networks", 4, [
        lecture("B1", "Tue", "12:00", "12:50"), lab("L37", "Wed", "16:30", "17:20"), lab("L38", "Wed", "17:20", "18:10"),
      ]),
      course("BMAT201", "Discrete Mathematics", 3, [lecture("F1", "Thu", "11:00", "11:50")]),
      course("BCSE305", "Operating Systems", 4, [lecture("G1", "Fri", "11:00", "11:50"), lab("L07", "Fri", "12:00", "12:50")]),
      course("BSTS101", "Quantitative Skills", 2, [lecture("S1", "Mon", "12:00", "12:50")]),
    ],
  },
  rohan: {
    name: "Rohan Menon", initials: "RM", register: "DEMO-02", program: "ECE", min: 16, max: 22,
    timetable: [
      course("BECE203", "Digital Signal Processing", 4, [
        lecture("B2", "Mon", "14:00", "14:50"), lab("L23", "Wed", "12:00", "12:50"), lab("L24", "Wed", "12:50", "13:40"),
      ]),
      course("BECE205", "Microcontrollers", 4, [lecture("C2", "Tue", "16:00", "16:50"), lab("L47", "Thu", "16:00", "16:50")]),
      course("BMAT203", "Probability and Statistics", 4, [lecture("E1", "Thu", "09:00", "09:50")]),
      course("BECE206", "Analog Circuits", 4, [lecture("G1", "Fri", "11:00", "11:50")]),
      course("BSTS101", "Quantitative Skills", 3, [lecture("S2", "Fri", "12:00", "12:50")]),
    ],
  },
};

export const studentIds = Object.keys(students);
export const partnerOf = (id) => studentIds.find((studentId) => studentId !== id);
export const slots = (item) => [...new Set(item.blocks.map((block) => block.slot))].join("+");

const sameEnrollments = { aanya: "psy-a", rohan: "psy-b" };
const sameTargets = { aanya: "psy-b", rohan: "psy-a" };

export const scenarios = {
  same: { name: "Same-course swap", detail: "Exchange two Psychology sections taught by different faculty.", enrollments: sameEnrollments, targets: sameTargets },
  cross: { name: "Cross-code BAHUM", detail: "Exchange Psychology for Sociology across two elective codes.", enrollments: { aanya: "soc-a", rohan: "psy-b" }, targets: { aanya: "psy-b", rohan: "soc-a" } },
  alternate: { name: "Alternate section", detail: "Use a free Psychology section with the same faculty, including its lab blocks.", enrollments: sameEnrollments, targets: { ...sameTargets, aanya: "psy-alt" } },
  clash: { name: "Timetable clash", detail: "Find the tutorial and lab overlaps in Aanya’s proposed timetable.", enrollments: sameEnrollments, targets: { ...sameTargets, aanya: "psy-clash" } },
  consent: { name: "Missing consent", detail: "Approve as one student and try to complete without the other approval.", enrollments: sameEnrollments, targets: sameTargets },
  contention: { name: "Seat contention", detail: "Approve as both students, then simulate a third student taking a released seat.", enrollments: sameEnrollments, targets: sameTargets },
  eligibility: { name: "Eligibility and credits", detail: "Review a programme restriction and an exceeded credit limit.", enrollments: { aanya: "culture-a", rohan: "psy-b" }, targets: { aanya: "psy-b", rohan: "culture-a" } },
};
