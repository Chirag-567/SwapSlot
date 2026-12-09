"""Streamlit entry point for the SlotSwap demo."""

from __future__ import annotations

import re
import uuid

import streamlit as st


def block(slot, day, start, end, kind="Lecture"):
    return {"slot": slot, "day": day, "start": start, "end": end, "kind": kind}


def course(code, name, credits, blocks):
    return {"code": code, "name": name, "credits": credits, "blocks": blocks}


def section(section_id, code, name, faculty, blocks, *, credits=3, background=0, capacity=2, programs=None):
    return {
        **course(code, name, credits, blocks),
        "id": section_id,
        "faculty": faculty,
        "group": "BAHUM",
        "capacity": capacity,
        "background": background,
        "programs": programs or ["CSE", "ECE"],
    }


MEERA = "Dr. Meera Iyer"
KAVYA = "Dr. Kavya Rao"


def psychology(section_id, faculty, blocks, **kwargs):
    return section(section_id, "BAHUM102", "Introduction to Psychology", faculty, blocks, **kwargs)


def sociology(section_id, blocks, **kwargs):
    return section(section_id, "BAHUM115", "Sociology of Everyday Life", MEERA, blocks, **kwargs)


SECTIONS = {
    "psy-a": psychology("psy-a", MEERA, [
        block("A1", "Mon", "08:00", "08:50"), block("A1", "Wed", "09:00", "09:50"),
        block("TA1", "Fri", "10:00", "10:50", "Tutorial"),
    ], background=1),
    "psy-b": psychology("psy-b", KAVYA, [
        block("D2", "Tue", "14:00", "14:50"), block("D2", "Thu", "15:00", "15:50"),
        block("TD2", "Fri", "16:00", "16:50", "Tutorial"),
    ], background=1),
    "psy-alt": psychology("psy-alt", KAVYA, [
        block("E2", "Tue", "15:00", "15:50"), block("TE2", "Thu", "17:00", "17:50", "Tutorial"),
        block("L31", "Wed", "14:00", "14:50", "Lab"), block("L32", "Wed", "14:50", "15:40", "Lab"),
    ], background=1),
    "psy-clash": psychology("psy-clash", KAVYA, [
        block("G2", "Mon", "16:00", "16:50"), block("TG2", "Tue", "11:00", "11:50", "Tutorial"),
        block("L35", "Wed", "16:00", "16:50", "Lab"), block("L36", "Wed", "16:50", "17:40", "Lab"),
    ]),
    "psy-full": psychology("psy-full", KAVYA, [
        block("B2", "Mon", "14:00", "14:50"), block("TB2", "Thu", "14:00", "14:50", "Tutorial"),
    ], background=2),
    "psy-meera-alt": psychology("psy-meera-alt", MEERA, [
        block("F1", "Tue", "08:00", "08:50"), block("TF1", "Thu", "10:00", "10:50", "Tutorial"),
    ]),
    "soc-a": sociology("soc-a", [
        block("C1", "Mon", "10:00", "10:50"), block("TC1", "Thu", "08:00", "08:50", "Tutorial"),
    ], background=1),
    "soc-alt": sociology("soc-alt", [
        block("D1", "Tue", "10:00", "10:50"), block("TD1", "Fri", "08:00", "08:50", "Tutorial"),
    ]),
    "culture-a": section("culture-a", "BAHUM141", "Visual Culture Studio", MEERA, [
        block("B1", "Mon", "11:00", "11:50"), block("L13", "Tue", "09:00", "09:50", "Lab"),
        block("L14", "Tue", "09:50", "10:40", "Lab"),
    ], credits=4, programs=["CSE"], background=1),
}


STUDENTS = {
    "aanya": {
        "name": "Aanya Sharma", "initials": "AS", "register": "DEMO-01", "program": "CSE", "min": 16, "max": 24,
        "timetable": [
            course("BCSE302", "Database Management Systems", 4, [block("C2", "Mon", "09:00", "09:50"), block("TC2", "Tue", "11:00", "11:50", "Tutorial")]),
            course("BCSE304", "Computer Networks", 4, [block("B1", "Tue", "12:00", "12:50"), block("L37", "Wed", "16:30", "17:20", "Lab"), block("L38", "Wed", "17:20", "18:10", "Lab")]),
            course("BMAT201", "Discrete Mathematics", 3, [block("F1", "Thu", "11:00", "11:50")]),
            course("BCSE305", "Operating Systems", 4, [block("G1", "Fri", "11:00", "11:50"), block("L07", "Fri", "12:00", "12:50", "Lab")]),
            course("BSTS101", "Quantitative Skills", 2, [block("S1", "Mon", "12:00", "12:50")]),
        ],
    },
    "rohan": {
        "name": "Rohan Menon", "initials": "RM", "register": "DEMO-02", "program": "ECE", "min": 16, "max": 22,
        "timetable": [
            course("BECE203", "Digital Signal Processing", 4, [block("B2", "Mon", "14:00", "14:50"), block("L23", "Wed", "12:00", "12:50", "Lab"), block("L24", "Wed", "12:50", "13:40", "Lab")]),
            course("BECE205", "Microcontrollers", 4, [block("C2", "Tue", "16:00", "16:50"), block("L47", "Thu", "16:00", "16:50", "Lab")]),
            course("BMAT203", "Probability and Statistics", 4, [block("E1", "Thu", "09:00", "09:50")]),
            course("BECE206", "Analog Circuits", 4, [block("G1", "Fri", "11:00", "11:50")]),
            course("BSTS101", "Quantitative Skills", 3, [block("S2", "Fri", "12:00", "12:50")]),
        ],
    },
}


SCENARIOS = {
    "same": {"name": "Same-course swap", "detail": "Exchange two Psychology sections taught by different faculty.", "enrollments": {"aanya": "psy-a", "rohan": "psy-b"}, "targets": {"aanya": "psy-b", "rohan": "psy-a"}},
    "cross": {"name": "Cross-code BAHUM", "detail": "Exchange Psychology for Sociology across two elective codes.", "enrollments": {"aanya": "soc-a", "rohan": "psy-b"}, "targets": {"aanya": "psy-b", "rohan": "soc-a"}},
    "alternate": {"name": "Alternate section", "detail": "Use a free Psychology section with the same faculty, including its lab blocks.", "enrollments": {"aanya": "psy-a", "rohan": "psy-b"}, "targets": {"aanya": "psy-alt", "rohan": "psy-a"}},
    "clash": {"name": "Timetable clash", "detail": "Find the tutorial and lab overlaps in Aanya’s proposed timetable.", "enrollments": {"aanya": "psy-a", "rohan": "psy-b"}, "targets": {"aanya": "psy-clash", "rohan": "psy-a"}},
    "consent": {"name": "Missing consent", "detail": "Approve as one student and try to complete without the other approval.", "enrollments": {"aanya": "psy-a", "rohan": "psy-b"}, "targets": {"aanya": "psy-b", "rohan": "psy-a"}},
    "contention": {"name": "Seat contention", "detail": "Approve as both students, then simulate a third student taking a released seat.", "enrollments": {"aanya": "psy-a", "rohan": "psy-b"}, "targets": {"aanya": "psy-b", "rohan": "psy-a"}},
    "eligibility": {"name": "Eligibility and credits", "detail": "Review a programme restriction and an exceeded credit limit.", "enrollments": {"aanya": "culture-a", "rohan": "psy-b"}, "targets": {"aanya": "psy-b", "rohan": "culture-a"}},
}

STUDENT_IDS = ["aanya", "rohan"]


def partner(student_id):
    return next(item for item in STUDENT_IDS if item != student_id)


def slots(item):
    return "+".join(dict.fromkeys(item["slot"] for item in item["blocks"]))


def new_proposal(enrollments, targets):
    return {"id": str(uuid.uuid4()), "from": dict(enrollments), "targets": dict(targets), "approvals": {}}


def create_exchange(scenario_id="same"):
    config = SCENARIOS[scenario_id]
    enrollments = dict(config["enrollments"])
    return {"scenario": scenario_id, "enrollments": enrollments, "proposal": new_proposal(enrollments, config["targets"]), "result": None}


def free_seats(enrollments, section_id):
    section_data = SECTIONS[section_id]
    enrolled = sum(value == section_id for value in enrollments.values())
    return section_data["capacity"] - section_data["background"] - enrolled


def time_overlap(first, second):
    return first["day"] == second["day"] and first["start"] < second["end"] and second["start"] < first["end"]


def schedule_clashes(target, timetable):
    reasons = []
    retained = [(item, entry) for item in timetable for entry in item["blocks"]]
    for index, item in enumerate(target["blocks"]):
        conflicts = retained + [(target, earlier) for earlier in target["blocks"][:index]]
        for other_course, other in conflicts:
            if time_overlap(item, other):
                reasons.append(
                    f"{item['kind']} {item['slot']} ({item['day']} {item['start']}–{item['end']}) overlaps "
                    f"{other_course['code']} {other['kind'].lower()} {other['slot']} ({other['start']}–{other['end']})."
                )
    return reasons


def choices_for(state, student_id):
    partner_section = SECTIONS[state["enrollments"][partner(student_id)]]
    current_id = state["enrollments"][student_id]
    return [item for item in SECTIONS.values() if item["id"] != current_id and item["code"] == partner_section["code"] and item["faculty"] == partner_section["faculty"]]


def validate(state, targets=None):
    targets = targets or state["proposal"]["targets"]
    requested = list(targets.values())
    checks = {}
    for student_id in STUDENT_IDS:
        student = STUDENTS[student_id]
        partner_id = partner(student_id)
        current = SECTIONS[state["enrollments"][student_id]]
        target = SECTIONS.get(targets.get(student_id))
        retained_credits = sum(item["credits"] for item in student["timetable"])
        reasons = []
        if current["id"] != state["proposal"]["from"][student_id]:
            reasons.append("Your original enrollment changed after this proposal was created.")
        proposed_credits = None
        seat = None
        partner_section = SECTIONS[state["enrollments"][partner_id]]

        if not target:
            reasons.append("Choose an incoming section.")
        else:
            if target["id"] == current["id"]:
                reasons.append("Choose a section other than your current enrollment.")
            if target["code"] == current["code"] and target["faculty"] == current["faculty"]:
                reasons.append("Same-course exchanges require different faculty.")
            if target["code"] != current["code"] and (target["group"] != "BAHUM" or current["group"] != "BAHUM"):
                reasons.append("Only eligible BAHUM electives can be exchanged across course codes.")
            if target["code"] != partner_section["code"] or target["faculty"] != partner_section["faculty"]:
                reasons.append(f"Choose your partner’s section or another {partner_section['code']} section taught by {partner_section['faculty']}.")
            if student["program"] not in target["programs"]:
                reasons.append(f"{target['code']} is open to {' or '.join(target['programs'])} in this demo. Your programme is {student['program']}.")
            if any(item["code"] == target["code"] for item in student["timetable"]):
                reasons.append(f"Your remaining timetable already includes {target['code']}.")
            proposed_credits = retained_credits + target["credits"]
            if proposed_credits < student["min"] or proposed_credits > student["max"]:
                reasons.append(f"{proposed_credits} credits would fall outside your {student['min']}–{student['max']} credit limit.")
            reasons.extend(schedule_clashes(target, student["timetable"]))
            demand = sum(section_id == target["id"] for section_id in requested)
            open_seats = free_seats(state["enrollments"], target["id"])
            partner_releases = target["id"] == partner_section["id"] and targets.get(partner_id) != target["id"]
            if open_seats >= demand:
                seat = "open"
            elif partner_releases and open_seats + 1 >= demand:
                seat = "release"
            else:
                seat = "full"
                reasons.append(f"{target['code']} {slots(target)} has insufficient seats after the proposed releases.")
        checks[student_id] = {
            "reasons": reasons, "seat": seat, "currentCredits": retained_credits + current["credits"],
            "proposedCredits": proposed_credits, "retainedCredits": retained_credits,
        }
    return checks


def change_target(state, student_id, section_id):
    if not any(item["id"] == section_id for item in choices_for(state, student_id)):
        raise ValueError("Choose your partner’s section or an alternate listed for that course and faculty.")
    if section_id != state["proposal"]["targets"][student_id]:
        targets = {**state["proposal"]["targets"], student_id: section_id}
        state["proposal"] = new_proposal(state["enrollments"], targets)
        state["result"] = None


def complete_exchange(state, contend=False):
    plan = state["proposal"]
    if state["result"] and state["result"].get("status") == "completed":
        return True
    if any(state["enrollments"][student_id] != plan["from"][student_id] for student_id in STUDENT_IDS):
        state["result"] = {"status": "failed", "reason": "An original enrollment changed after this proposal was created.", "events": []}
        return False
    checks = validate(state)
    if any(check["reasons"] for check in checks.values()):
        state["result"] = {"status": "failed", "reason": "Schedule or seat checks blocked the exchange.", "events": []}
        return False
    missing = [student_id for student_id in STUDENT_IDS if plan["approvals"].get(student_id) != plan["id"]]
    if missing:
        names = " and ".join(STUDENTS[item]["name"] for item in missing)
        state["result"] = {"status": "failed", "reason": f"Approval required from {names}.", "events": []}
        return False
    contested = next((student_id for student_id in reversed(STUDENT_IDS) if checks[student_id]["seat"] == "release"), None) if contend else None
    if contend and not contested:
        state["result"] = {"status": "failed", "reason": "Choose a proposal that depends on a partner releasing a full section.", "events": []}
        return False
    draft = dict(state["enrollments"])
    for student_id in STUDENT_IDS:
        draft.pop(student_id, None)
    events = ["Both original seats were released in the transaction draft."]
    order = [partner(contested), contested] if contested else STUDENT_IDS
    for student_id in order:
        target = SECTIONS[plan["targets"][student_id]]
        competing_claim = 1 if student_id == contested else 0
        if competing_claim:
            events.append(f"A third student claimed the released seat in {target['code']} · {slots(target)}.")
        if free_seats(draft, target["id"]) - competing_claim < 1:
            events.append("Rolled back every tentative release, claim and enrollment. Both original enrollments were preserved.")
            state["result"] = {"status": "failed", "reason": f"{STUDENTS[student_id]['name']} could not take {target['code']} · {slots(target)} because the last seat was claimed.", "events": events}
            return False
        draft[student_id] = target["id"]
        events.append(f"Staged {STUDENTS[student_id]['name']}’s enrollment in {target['code']} · {slots(target)}.")
    state["enrollments"] = draft
    state["result"] = {"status": "completed", "reason": None, "events": events + ["Committed both enrollments together."]}
    return True


def render_blocks(blocks):
    rows = [{"Slot": item["slot"], "Type": item["kind"], "Day": item["day"], "Time": f"{item['start']}–{item['end']}"} for item in blocks]
    st.dataframe(rows, hide_index=True, use_container_width=True)


def render_course_summary(item, label):
    st.markdown(f"**{label}** · `{item['code']}` · {item['credits']} credits")
    st.write(f"{item['name']}  \n{item.get('faculty', '')}  \nSlots: **{slots(item)}**")


def search_sections(query, state, viewer):
    normalized = query.lower()
    tokens = re.findall(r"[a-z0-9]+", normalized)
    matched = []
    checks_by_section = {}
    for item in SECTIONS.values():
        searchable = f"{item['code']} {item['name']} {item['faculty']} {slots(item)}".lower()
        faculty_match = any(surname in normalized for surname in ("iyer", "rao"))
        surname = "iyer" if "iyer" in item["faculty"].lower() else "rao"
        if faculty_match and surname not in normalized:
            continue
        code_match = [code.lower() for code in ("BAHUM102", "BAHUM115", "BAHUM141") if code.lower() in normalized]
        if code_match and item["code"].lower() not in code_match:
            continue
        requested_slots = [slot for slot in re.findall(r"\b(?:[A-Z]\d|T[A-Z]\d|L\d{2})\b", query.upper())]
        if requested_slots and any(slot not in slots(item).upper().split("+") for slot in requested_slots):
            continue
        topic_tokens = [word for word in tokens if word not in {"a", "an", "the", "in", "on", "with", "by", "for", "find", "show", "search", "section", "sections", "course", "courses", "free", "open", "available", "slot", "slots", "dr", "prof", "professor", "and", "of", "to", "me", "please", "want", "looking"}]
        topic_tokens = [word for word in topic_tokens if word.upper() not in requested_slots and word not in {code.lower() for code in ("BAHUM102", "BAHUM115", "BAHUM141")}]
        topic_tokens = [word for word in topic_tokens if word not in {"rao", "iyer", "kavya", "meera"}]
        if topic_tokens and not all(word in searchable for word in topic_tokens):
            continue
        targets = dict(state["proposal"]["targets"])
        targets[viewer] = item["id"]
        checks = validate(state, targets)
        check = checks[viewer]
        selectable = item["id"] in {choice["id"] for choice in choices_for(state, viewer)}
        if any(word in tokens for word in ("free", "open", "available")) and (not selectable or check["reasons"]):
            continue
        checks_by_section[item["id"]] = check
        matched.append({"section": item, "check": check, "selectable": selectable})
    matched.sort(key=lambda item: (bool(item["check"]["reasons"]), item["section"]["name"], item["section"]["id"]))
    return matched, checks_by_section


st.set_page_config(page_title="SlotSwap · FFCS Exchange Lab", page_icon="⇄", layout="wide")
st.markdown("""
<style>
  .block-container {padding-top: 2rem; padding-bottom: 3rem; max-width: 1240px;}
  [data-testid="stMetric"] {background: #f3f7f4; border: 1px solid #dce7df; padding: 14px 16px; border-radius: 14px;}
  div[data-testid="stVerticalBlockBorderWrapper"] {border-radius: 16px;}
  h1, h2, h3 {letter-spacing: -0.025em;}
</style>
""", unsafe_allow_html=True)

if "slotswap_state" not in st.session_state:
    st.session_state.slotswap_state = create_exchange()
if "slotswap_account" not in st.session_state:
    st.session_state.slotswap_account = "Preview"

state = st.session_state.slotswap_state
st.sidebar.markdown("# ⇄ SlotSwap")
st.sidebar.caption("VIT CHENNAI · FFCS EXCHANGE LAB")
page = st.sidebar.radio("Workspace", ["Exchange planner", "Timetables", "Section search", "Scenario lab"], label_visibility="collapsed")
account_options = ["Preview", "Aanya Sharma", "Rohan Menon"]
st.sidebar.selectbox("Demo account", account_options, key="slotswap_account")
viewer = {"Aanya Sharma": "aanya", "Rohan Menon": "rohan"}.get(st.session_state.slotswap_account)
st.sidebar.divider()
st.sidebar.caption("Mock courses, seats and student records · Local simulation")

scenario = SCENARIOS[state["scenario"]]
st.title("Plan your next slot swap")
st.caption("Compare two enrollments, check the full timetable and confirm one exchange together.")
if viewer:
    st.info(f"Signed in as **{STUDENTS[viewer]['name']}**. Switch demo accounts in the sidebar to record the other student’s approval.", icon="👤")
else:
    st.info("Choose a demo account in the sidebar to change sections, approve or complete an exchange.", icon="ℹ️")


def show_exchange():
    st.subheader("Exchange workspace")
    st.write(f"**{scenario['name']}** · {scenario['detail']}")
    columns = st.columns(2, gap="large")
    checks = validate(state)
    completed = bool(state["result"] and state["result"].get("status") == "completed")
    for index, student_id in enumerate(STUDENT_IDS):
        student = STUDENTS[student_id]
        current_id = state["enrollments"][student_id]
        current = SECTIONS[current_id]
        target_id = state["proposal"]["targets"][student_id]
        target = SECTIONS[target_id]
        check = checks[student_id]
        with columns[index]:
            st.subheader(student["name"])
            st.caption(f"{student['program']} · {student['register']} · {student['min']}–{student['max']} credit limit")
            render_course_summary(SECTIONS[state["proposal"]["from"][student_id]] if completed else current, "Previous enrollment" if completed else "Current enrollment")
            st.divider()
            render_course_summary(target, "New enrollment" if completed else "Proposed enrollment")
            if not completed:
                choices = choices_for(state, student_id)
                if choices:
                    choice_ids = [item["id"] for item in choices]
                    selected_index = choice_ids.index(target_id) if target_id in choice_ids else 0
                    selected = st.selectbox(
                        "Incoming section", choice_ids, index=selected_index,
                        format_func=lambda item_id: f"{'Partner' if item_id == state['enrollments'][partner(student_id)] else 'Alternate'} · {slots(SECTIONS[item_id])} · {SECTIONS[item_id]['faculty']}",
                        key=f"target-{student_id}-{state['proposal']['id']}",
                        disabled=viewer != student_id,
                    )
                    if viewer == student_id and selected != target_id:
                        change_target(state, student_id, selected)
                        st.rerun()
            st.markdown("**Incoming time blocks**")
            render_blocks(target["blocks"])
            if not completed and check["reasons"]:
                st.error("This proposal needs attention")
                for reason in check["reasons"]:
                    st.markdown(f"- {reason}")
            else:
                st.success("Schedule and eligibility checks pass" if not completed else "Exchange committed")
            st.metric("Credits after exchange" if not completed else "Current credits", check["proposedCredits"] if not completed else check["currentCredits"])

    st.divider()
    review, transaction = st.columns([1, 1], gap="large")
    with review:
        st.subheader("Exchange review")
        for student_id in STUDENT_IDS:
            check = checks[student_id]
            label = "Committed" if completed else ("Blocked" if check["reasons"] else ("Seat after release" if check["seat"] == "release" else "Eligible · seat open"))
            st.write(f"**{STUDENTS[student_id]['name'].split()[0]}** — {label}")
        st.markdown("**Approvals**")
        approved = [student_id for student_id in STUDENT_IDS if state["proposal"]["approvals"].get(student_id) == state["proposal"]["id"]]
        st.write(f"{len(approved)} of 2 approved")
        for student_id in STUDENT_IDS:
            status = "Approved" if student_id in approved else "Pending"
            st.write(f"{STUDENTS[student_id]['name']}: **{status}**")
        can_simulate = any(check["seat"] == "release" for check in checks.values())
        if not completed:
            if viewer:
                if st.button("Recheck swap", use_container_width=True):
                    st.success("Swap checks refreshed.")
                is_approved = state["proposal"]["approvals"].get(viewer) == state["proposal"]["id"]
                if st.button("Withdraw your approval" if is_approved else f"Approve as {STUDENTS[viewer]['name'].split()[0]}", disabled=not is_approved and any(check["reasons"] for check in checks.values()), use_container_width=True):
                    if is_approved:
                        state["proposal"]["approvals"].pop(viewer, None)
                    else:
                        state["proposal"]["approvals"][viewer] = state["proposal"]["id"]
                    st.rerun()
                contend = st.checkbox("Simulate a competing claim", disabled=not can_simulate, key="contention")
                if st.button("Complete exchange", use_container_width=True):
                    complete_exchange(state, contend)
                    st.rerun()
                st.caption("Both approvals are required. Changing either section clears them.")
            else:
                st.caption("Sign in as either demo student to approve or change that student’s section.")
    with transaction:
        if state["result"]:
            result = state["result"]
            if result["status"] == "completed":
                st.success("Exchange committed")
            elif result.get("events"):
                st.warning("Exchange rolled back")
            else:
                st.error("Exchange blocked")
            if result.get("reason"):
                st.write(result["reason"])
            for event in result.get("events", []):
                st.markdown(f"- {event}")
        elif completed:
            st.success("Both enrollments were committed together.")


def show_timetables():
    st.subheader("Student timetables")
    st.caption("Review each current enrollment and the retained lecture, tutorial and lab blocks.")
    columns = st.columns(2, gap="large")
    for index, student_id in enumerate(STUDENT_IDS):
        student = STUDENTS[student_id]
        with columns[index]:
            st.markdown(f"### {student['name']}")
            current = SECTIONS[state["enrollments"][student_id]]
            current_credits = sum(item["credits"] for item in student["timetable"]) + current["credits"]
            st.caption(f"{current_credits} credits · limit {student['min']}–{student['max']}")
            render_course_summary(current, "Current enrollment")
            render_blocks(current["blocks"])
            st.markdown("**Remaining timetable**")
            for item in student["timetable"]:
                with st.expander(f"{item['code']} · {item['name']} · {item['credits']} credits"):
                    render_blocks(item["blocks"])
            if not (state["result"] and state["result"].get("status") == "completed"):
                target = SECTIONS[state["proposal"]["targets"][student_id]]
                st.markdown(f"**Proposed incoming blocks** · {target['code']} · {target['name']}")
                render_blocks(target["blocks"])


def show_search():
    st.subheader("Find a section")
    st.caption("Search by course, faculty or full slot combination. Results are checked against this exchange.")
    with st.form("section-search"):
        query = st.text_input("Describe the section you want", placeholder="psychology in D2+TD2", max_chars=240)
        submitted = st.form_submit_button("Search", disabled=not viewer)
    if not viewer:
        st.info("Choose a demo account in the sidebar to search for sections.")
        return
    if submitted:
        st.session_state.search_query = query
        st.session_state.search_results = search_sections(query, state, viewer)[0]
    if "search_results" not in st.session_state:
        st.caption("Examples: `psychology in D2+TD2` · `free sections with Kavya Rao`")
        return
    results = st.session_state.search_results
    st.markdown(f"### {len(results)} {'section' if len(results) == 1 else 'sections'} found")
    if not results:
        st.info("Try a course title, faculty surname or slot code from the demo catalog.")
    for result in results:
        item, check = result["section"], result["check"]
        with st.container(border=True):
            left, right = st.columns([3, 1])
            with left:
                st.markdown(f"**{item['name']}** · `{item['code']}`")
                st.caption(f"{item['faculty']} · {slots(item)} · {item['credits']} credits · {check['seat'] or 'seat status unavailable'}")
                for reason in check["reasons"]:
                    st.caption(f"• {reason}")
            with right:
                selectable = result["selectable"] and not (state["result"] and state["result"].get("status") == "completed")
                current_target = state["proposal"]["targets"][viewer]
                if selectable and item["id"] != current_target:
                    if st.button("Use in proposal", key=f"search-use-{item['id']}"):
                        change_target(state, viewer, item["id"])
                        st.session_state.pop("search_results", None)
                        st.rerun()
                elif selectable:
                    st.button("In your proposal", key=f"search-selected-{item['id']}", disabled=True)


def show_scenarios():
    st.subheader("Scenario lab")
    st.caption("Load a mock schedule and proposal. Loading a scenario resets the workspace for both demo accounts.")
    scenario_ids = list(SCENARIOS)
    chosen = st.selectbox("Choose a scenario", scenario_ids, format_func=lambda key: SCENARIOS[key]["name"], index=scenario_ids.index(state["scenario"]))
    st.write(SCENARIOS[chosen]["detail"])
    if not viewer:
        st.info("Choose a demo account in the sidebar to load a scenario.")
    if st.button("Load scenario" if chosen != state["scenario"] else "Reset scenario", disabled=not viewer):
        st.session_state.slotswap_state = create_exchange(chosen)
        st.session_state.pop("search_results", None)
        st.session_state["contention"] = chosen == "contention"
        st.rerun()
    st.divider()
    for scenario_id, item in SCENARIOS.items():
        with st.container(border=True):
            st.markdown(f"**{item['name']}**")
            st.caption(item["detail"])


if page == "Exchange planner":
    show_exchange()
elif page == "Timetables":
    show_timetables()
elif page == "Section search":
    show_search()
else:
    show_scenarios()
