from fastapi import APIRouter, Depends, HTTPException, Query
from typing import List, Optional, Tuple, Dict, Any
from datetime import datetime, timezone, timedelta
import re
from bson import ObjectId
from app.models.daily_activity import DailyActivity, LectureSchedule, LectureSlot
from app.models.topic_duration import TopicDuration
from app.schemas.daily_activity import (
    DailyActivityCreate,
    DailyActivityUpdate,
    DailyActivityResponse,
    LectureScheduleCreate,
    LectureScheduleUpdate,
    LectureScheduleResponse,
    DateOverrideRequest,
)
from app.core.branch_config import normalize_branch, normalize_session, BRANCH_MANGALWAR, SESSIONS
from fastapi.security import OAuth2PasswordBearer
from app.services.auth_service import get_current_user

oauth2_scheme_optional = OAuth2PasswordBearer(tokenUrl="api/auth/token", auto_error=False)

router = APIRouter(prefix="/daily-activities", tags=["Daily Activities"])

@router.get("", response_model=List[DailyActivityResponse])
async def list_daily_activities(
    teacher_name: Optional[str] = None,
    teacher_id: Optional[str] = None,
    subject: Optional[str] = None,
    batch: Optional[str] = None,
    standard: Optional[str] = None,
    branch: Optional[str] = None,
    status: Optional[str] = None,
    date: Optional[str] = None,
    token: Optional[str] = Depends(oauth2_scheme_optional)
):
    """Retrieve daily teacher activity records with flexible filtering"""
    current_user = None
    if token:
        try:
            current_user = await get_current_user(token)
        except Exception:
            pass

    user_role = getattr(current_user, "role", "").upper().replace("-", "_") if current_user else ""
    user_branch = getattr(current_user, "branch", None) if current_user else None
    effective_branch = user_branch if (user_role == "ADMIN" and user_branch) else branch

    query = {}
    if effective_branch and effective_branch != "All":
        target = effective_branch.lower().strip()
        if "tarabai" in target:
            query["$or"] = [
                {"branch": {"$regex": "tarabai", "$options": "i"}},
                {"batch": {"$regex": "tarabai", "$options": "i"}}
            ]
        elif "mangal" in target or "manglavar" in target:
            query["$or"] = [
                {"branch": {"$regex": "mangal", "$options": "i"}},
                {"batch": {"$regex": "mangal", "$options": "i"}},
                {"branch": {"$regex": "manglavar", "$options": "i"}},
                {"batch": {"$regex": "manglavar", "$options": "i"}}
            ]

    if teacher_id:
        query["teacher_id"] = teacher_id
    elif teacher_name:
        query["teacher_name"] = {"$regex": teacher_name, "$options": "i"}

    if subject and subject != "All":
        query["subject"] = {"$regex": subject, "$options": "i"}
    if batch and batch != "All":
        query["batch"] = {"$regex": batch, "$options": "i"}
    if standard and standard != "All":
        query["standard"] = {"$regex": standard, "$options": "i"}
    if status and status != "All":
        query["status"] = status
    if date:
        date_cond = [{"activity_date": date}, {"target_date": date}]
        if "$or" in query:
            query["$and"] = [{"$or": query.pop("$or")}, {"$or": date_cond}]
        else:
            query["$or"] = date_cond

    activities = await DailyActivity.find(query).sort("-created_at").to_list()

    result = []
    for act in activities:
        d = act.dict(exclude={"id", "_id"})
        d["id"] = str(act.id)
        result.append(DailyActivityResponse(**d))
    return result

@router.post("", response_model=DailyActivityResponse)
async def create_daily_activity(
    activity_in: DailyActivityCreate,
    token: Optional[str] = Depends(oauth2_scheme_optional)
):
    """Log a new daily teacher classroom activity and automatically sync to Topic Duration Matrix (In Progress)"""
    current_teacher = None
    current_teacher_id = None
    if token:
        try:
            user = await get_current_user(token)
            if user and str(getattr(user, "role", "")).upper() in ["TEACHER", "FACULTY"]:
                current_teacher = getattr(user, "full_name", None)
                current_teacher_id = str(user.id)
        except Exception:
            pass

    data = activity_in.dict()
    if not data.get("teacher_name") and current_teacher:
        data["teacher_name"] = current_teacher
    if not data.get("teacher_id") and current_teacher_id:
        data["teacher_id"] = current_teacher_id

    # Fallback: if teacher_id is missing but teacher_name is present, resolve teacher_id
    if not data.get("teacher_id") and data.get("teacher_name"):
        try:
            from app.models.user import User
            import re
            u = await User.find_one({"full_name": {"$regex": f"^{re.escape(data['teacher_name'].strip())}$", "$options": "i"}})
            if u:
                data["teacher_id"] = str(u.id)
        except Exception:
            pass

    if not data.get("activity_date"):
        data["activity_date"] = data.get("target_date") or datetime.utcnow().strftime("%Y-%m-%d")
    if not data.get("target_date"):
        data["target_date"] = data.get("activity_date")

    if not data.get("branch"):
        batch_str = (data.get("batch") or "").lower()
        if "tarabai" in batch_str or "tp" in batch_str:
            data["branch"] = "Tarabai Park"
        else:
            data["branch"] = "Mangalwar Peth"

    try:
        data["hours"] = float(data.get("hours") or 1.0)
    except (ValueError, TypeError):
        data["hours"] = 1.0

    activity = DailyActivity(**data)
    await activity.insert()

    # Automatically synchronize with Topic Duration Matrix (In Progress)
    try:
        topic_title = data.get("topic_taught", "").strip()
        raw_subj = data.get("subject", "").strip()
        batch_name = data.get("batch", "").strip()
        periods_logged = int(data.get("periods") or 1)

        # 1. Standardize subject name to match curriculum categories
        lower_subj = raw_subj.lower()
        if "physic" in lower_subj:
            standard_subj = "Physics"
        elif "chem" in lower_subj:
            standard_subj = "Chemistry"
        elif "math" in lower_subj:
            standard_subj = "Mathematics"
        elif "bio" in lower_subj:
            standard_subj = "Biology"
        else:
            standard_subj = raw_subj

        # 2. Standardize faculty name
        faculty_name = current_teacher or data.get("teacher_name") or ""

        if topic_title and standard_subj:
            import re
            existing_topic = await TopicDuration.find_one({
                "$or": [
                    {"subject": {"$regex": f"^{re.escape(standard_subj)}$", "$options": "i"}},
                    {"subject": {"$regex": f"^{re.escape(raw_subj)}$", "$options": "i"}}
                ],
                "batch": {"$regex": f"^{re.escape(batch_name)}$", "$options": "i"},
                "topic_name": {"$regex": f"^{re.escape(topic_title)}$", "$options": "i"}
            })

            if existing_topic:
                existing_topic.completed_periods = (existing_topic.completed_periods or 0) + periods_logged
                if existing_topic.status == "Upcoming":
                    existing_topic.status = "In Progress"
                if not existing_topic.start_date:
                    existing_topic.start_date = data["activity_date"]
                if existing_topic.completed_periods >= existing_topic.required_periods:
                    existing_topic.status = "Completed"
                    if not existing_topic.end_date:
                        existing_topic.end_date = data["activity_date"]
                existing_topic.updated_at = datetime.utcnow()
                await existing_topic.save()
            else:
                chapter_name = "Curriculum Chapter"
                if "-" in topic_title:
                    chapter_name = topic_title.split("-")[0].strip()
                elif ":" in topic_title:
                    chapter_name = topic_title.split(":")[0].strip()

                std = data.get("standard")
                if not std:
                    std = "Class 11th" if "11th" in batch_name else "Class 12th"

                req_periods = max(int(data.get("total_planned_periods") or 3), periods_logged)

                new_topic_plan = TopicDuration(
                    topic_id=f"TOP-{int(datetime.utcnow().timestamp())}",
                    standard=std,
                    branch=data.get("branch") or "Tarabai Park",
                    batch=batch_name,
                    subject=standard_subj,
                    teacher_name=faculty_name,
                    chapter=chapter_name,
                    topic_name=topic_title,
                    start_date=data["activity_date"],
                    end_date=data.get("target_date"),
                    target_date=data.get("target_date"),
                    required_periods=req_periods,
                    period_duration_mins=45,
                    completed_periods=periods_logged,
                    status="In Progress",
                    academic_year="2026-2027",
                    month=datetime.utcnow().strftime("%B %Y"),
                    remarks=data.get("remarks") or "Initiated from Teacher Daily Activity Log."
                )
                await new_topic_plan.insert()
    except Exception as e:
        print(f"Error syncing daily activity to topic duration matrix: {e}")

    res_data = activity.dict(exclude={"id", "_id"})
    res_data["id"] = str(activity.id)
    return DailyActivityResponse(**res_data)

@router.post("/bulk", response_model=List[DailyActivityResponse])
async def create_bulk_daily_activities(
    activities_in: List[DailyActivityCreate],
    token: Optional[str] = Depends(oauth2_scheme_optional)
):
    """Bulk create daily classroom activities from Excel import and route to respective faculty"""
    created_results = []
    for activity_in in activities_in:
        data = activity_in.dict()
        # Only assign teacher_name if explicitly provided in the uploaded Excel data
        raw_teacher = (data.get("teacher_name") or "").strip()
        data["teacher_name"] = raw_teacher if raw_teacher and raw_teacher.lower() not in ["unassigned", "assigned faculty", "none", "null", "—", "-"] else None

        # Resolve teacher_id if missing and teacher_name is provided
        if not data.get("teacher_id") and data.get("teacher_name"):
            try:
                from app.models.user import User
                import re
                u = await User.find_one({"full_name": {"$regex": f"^{re.escape(data['teacher_name'].strip())}$", "$options": "i"}})
                if u:
                    data["teacher_id"] = str(u.id)
            except Exception:
                pass

        if not data.get("activity_date"):
            data["activity_date"] = data.get("target_date") or datetime.utcnow().strftime("%Y-%m-%d")

        try:
            data["hours"] = float(data.get("hours") or 1.0)
        except (ValueError, TypeError):
            data["hours"] = 1.0

        activity = DailyActivity(**data)
        await activity.insert()

        res_dict = activity.dict(exclude={"id", "_id"})
        res_dict["id"] = str(activity.id)
        created_results.append(DailyActivityResponse(**res_dict))

    return created_results


# ---------------------------------------------------------------------------
# LECTURE SCHEDULES (DATE RANGE + MULTIPLE LECTURES + MANGALVAR PETH SHIFTS)
# ---------------------------------------------------------------------------

def _parse_time_to_minutes(time_str: str) -> int:
    if not time_str or not str(time_str).strip():
        raise HTTPException(status_code=400, detail="Lecture start_time and end_time are required.")
    s = str(time_str).strip()
    m = re.match(r"^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$", s, re.IGNORECASE)
    if not m:
        raise HTTPException(status_code=400, detail=f"Invalid time format '{time_str}'. Use HH:MM or HH:MM AM/PM.")
    hours = int(m.group(1))
    minutes = int(m.group(2))
    meridiem = (m.group(3) or "").upper()
    if minutes < 0 or minutes > 59:
        raise HTTPException(status_code=400, detail=f"Invalid minutes in time '{time_str}'.")
    if meridiem:
        if hours < 1 or hours > 12:
            raise HTTPException(status_code=400, detail=f"Invalid 12-hour time '{time_str}'.")
        if meridiem == "PM" and hours < 12:
            hours += 12
        elif meridiem == "AM" and hours == 12:
            hours = 0
    else:
        if hours < 0 or hours > 23:
            raise HTTPException(status_code=400, detail=f"Invalid 24-hour time '{time_str}'.")
    return hours * 60 + minutes


def _format_minutes_24h(total_minutes: int) -> str:
    return f"{total_minutes // 60:02d}:{total_minutes % 60:02d}"


def _validate_date_range(from_date: str, to_date: str) -> Tuple[str, str]:
    try:
        f_dt = datetime.strptime(str(from_date).strip(), "%Y-%m-%d").date()
        t_dt = datetime.strptime(str(to_date).strip(), "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD for From Date and To Date.")
    if f_dt > t_dt:
        raise HTTPException(status_code=400, detail="From Date cannot be later than To Date.")
    return f_dt.isoformat(), t_dt.isoformat()


def _validate_and_normalize_lectures(lectures_in) -> List[LectureSlot]:
    if not lectures_in or len(lectures_in) == 0:
        raise HTTPException(status_code=400, detail="At least one lecture entry is required in the schedule.")

    seen_numbers = set()
    parsed = []
    for lec in lectures_in:
        num = int(lec.lecture_number)
        if num < 1:
            raise HTTPException(status_code=400, detail="Lecture number must be at least 1.")
        if num in seen_numbers:
            raise HTTPException(status_code=400, detail=f"Duplicate lecture number: Lecture {num}.")
        seen_numbers.add(num)

        lecturer = (lec.lecturer_name or "").strip()
        if not lecturer:
            raise HTTPException(status_code=400, detail=f"Lecturer name is required for Lecture {num}.")

        start_mins = _parse_time_to_minutes(lec.start_time)
        end_mins = _parse_time_to_minutes(lec.end_time)
        if start_mins >= end_mins:
            raise HTTPException(
                status_code=400,
                detail=f"Lecture {num}: End time must be after start time ({lec.start_time} - {lec.end_time})."
            )

        parsed.append((
            start_mins,
            end_mins,
            LectureSlot(
                lecture_number=num,
                start_time=_format_minutes_24h(start_mins),
                end_time=_format_minutes_24h(end_mins),
                lecturer_name=lecturer,
                lecturer_id=lec.lecturer_id,
                subject=(lec.subject or "").strip() or None,
                topic=(lec.topic or "").strip() or None,
            )
        ))

    # Check overlapping lecture timings within the same schedule
    by_time = sorted(parsed, key=lambda x: (x[0], x[1]))
    for i in range(1, len(by_time)):
        prev_start, prev_end, prev_slot = by_time[i - 1]
        curr_start, curr_end, curr_slot = by_time[i]
        if curr_start < prev_end:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Overlapping lecture timings: Lecture {prev_slot.lecture_number} "
                    f"({prev_slot.start_time}–{prev_slot.end_time}) overlaps with "
                    f"Lecture {curr_slot.lecture_number} ({curr_slot.start_time}–{curr_slot.end_time})."
                )
            )

    # Return sorted by lecture_number for consistent display
    return [item[2] for item in sorted(parsed, key=lambda x: x[2].lecture_number)]


def _normalize_schedule_branch_and_shift(branch_raw: str, shift_raw: Optional[str]) -> Tuple[str, Optional[str]]:
    norm_branch = normalize_branch(branch_raw)
    if not norm_branch:
        raise HTTPException(status_code=400, detail="Valid branch is required.")
    if norm_branch == BRANCH_MANGALWAR or "mangal" in norm_branch.lower():
        norm_branch = BRANCH_MANGALWAR
        norm_shift = normalize_session(shift_raw)
        if not norm_shift or norm_shift not in SESSIONS:
            raise HTTPException(
                status_code=400,
                detail="Shift ('Morning' or 'Afternoon') is required for Mangalvar Peth schedules."
            )
        return norm_branch, norm_shift
    return norm_branch, None


async def _require_admin_user(token: Optional[str]):
    if not token:
        raise HTTPException(status_code=401, detail="Authentication required.")
    try:
        user = await get_current_user(token)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired authentication token.")
    if not user:
        raise HTTPException(status_code=401, detail="Authentication required.")
    role = (getattr(user, "role", "") or "").upper().replace("-", "_")
    if role not in ["ADMIN", "SUPER_ADMIN"]:
        raise HTTPException(status_code=403, detail="Only Admin or Super Admin can modify lecture schedules.")
    return user, role


async def _check_conflicting_schedule(
    branch: str,
    shift: Optional[str],
    batch: Optional[str],
    from_date: str,
    to_date: str,
    exclude_id: Optional[str] = None
):
    query = {"branch": branch}
    if shift:
        query["shift"] = shift
    else:
        query["$or"] = [{"shift": None}, {"shift": {"$exists": False}}, {"shift": ""}]

    existing_list = await LectureSchedule.find(query).to_list()
    norm_batch = (batch or "").strip().lower()
    for ex in existing_list:
        if exclude_id and str(ex.id) == str(exclude_id):
            continue
        ex_batch = (ex.batch or "").strip().lower()
        if norm_batch != ex_batch:
            continue
        if ex.from_date <= to_date and from_date <= ex.to_date:
            shift_label = f" ({shift} shift)" if shift else ""
            batch_label = f" for batch '{batch}'" if batch else ""
            raise HTTPException(
                status_code=409,
                detail=(
                    f"Conflicting schedule already exists for {branch}{shift_label}{batch_label} "
                    f"covering {ex.from_date} to {ex.to_date}."
                )
            )


async def _check_teacher_overlaps(
    lectures: List[LectureSlot],
    branch: str,
    shift: Optional[str],
    batch: Optional[str],
    from_date: str,
    to_date: str,
    exclude_id: Optional[str] = None,
    specific_date: Optional[str] = None,
):
    """Prevent assigning the same teacher to overlapping lectures across ALL branches, shifts, and batches."""
    existing_list = await LectureSchedule.find_all().to_list()

    def _teacher_key_matches(slot_a: LectureSlot, slot_b: LectureSlot) -> bool:
        id_a = (slot_a.lecturer_id or "").strip()
        id_b = (slot_b.lecturer_id or "").strip()
        if id_a and id_b:
            return id_a == id_b
        name_a = re.sub(r"\s+", " ", (slot_a.lecturer_name or "").strip().lower())
        name_b = re.sub(r"\s+", " ", (slot_b.lecturer_name or "").strip().lower())
        return bool(name_a and name_b and name_a == name_b)

    for ex in existing_list:
        if (ex.status or "Active").lower() in ("inactive", "cancelled", "deleted"):
            continue
        if exclude_id and str(ex.id) == str(exclude_id):
            continue

        # Date window overlap check
        if specific_date:
            if not (ex.from_date <= specific_date <= ex.to_date):
                continue
            ex_overrides = getattr(ex, "date_overrides", None) or {}
            ex_slots = ex_overrides.get(specific_date, ex.lectures)
            conflict_dates = specific_date
        else:
            if not (ex.from_date <= to_date and from_date <= ex.to_date):
                continue
            ex_slots = ex.lectures
            conflict_dates = f"{max(from_date, ex.from_date)} to {min(to_date, ex.to_date)}"

        for new_lec in lectures:
            ns = _parse_time_to_minutes(new_lec.start_time)
            ne = _parse_time_to_minutes(new_lec.end_time)
            for ex_lec in (ex_slots or []):
                if not _teacher_key_matches(new_lec, ex_lec):
                    continue
                es = _parse_time_to_minutes(ex_lec.start_time)
                ee = _parse_time_to_minutes(ex_lec.end_time)
                if ns < ee and es < ne:
                    ex_shift_lbl = f" • {ex.shift} Batch" if ex.shift else ""
                    ex_batch_lbl = f" • {ex.batch}" if ex.batch else ""
                    raise HTTPException(
                        status_code=409,
                        detail=(
                            f"Teacher conflict: {new_lec.lecturer_name} is already assigned to "
                            f"{ex.branch}{ex_shift_lbl}{ex_batch_lbl} "
                            f"({ex_lec.subject or 'Lecture'} • {ex_lec.start_time}–{ex_lec.end_time}) "
                            f"overlapping with Lecture {new_lec.lecture_number} ({new_lec.start_time}–{new_lec.end_time}) "
                            f"on {conflict_dates}."
                        ),
                    )


def _schedule_to_response(sched: LectureSchedule) -> LectureScheduleResponse:
    d = sched.dict(exclude={"id", "_id"})
    d["id"] = str(sched.id)
    if d.get("date_overrides") is None:
        d["date_overrides"] = {}
    return LectureScheduleResponse(**d)


async def _publish_schedule_notice(
    sched: LectureSchedule,
    action: str = "Scheduled",
    specific_date: Optional[str] = None,
    override_lectures: Optional[List[LectureSlot]] = None,
    created_by_user=None,
):
    """Automatically push a Batch Schedule notification to Student & Teacher Dashboards (MongoDB Notice)."""
    try:
        from app.models.notices import Notice

        slots = override_lectures if override_lectures is not None else (sched.lectures or [])
        shift_label = f" • {sched.shift} Batch" if sched.shift else ""
        batch_label = f" • {sched.batch}" if sched.batch else ""
        days_label = f" • Days: {', '.join(d[:3] for d in sched.days)}" if getattr(sched, "days", None) else ""
        date_label = specific_date if specific_date else f"{sched.from_date} to {sched.to_date}{days_label}"
        def _fmt_12h(t_str: str) -> str:
            try:
                mins = _parse_time_to_minutes(t_str)
                h24, m = mins // 60, mins % 60
                mer = "PM" if h24 >= 12 else "AM"
                h12 = 12 if (h24 % 12 == 0) else (h24 % 12)
                return f"{h12:02d}:{m:02d} {mer}"
            except Exception:
                return t_str

        lecture_lines = [
            f"Lec {s.lecture_number}: {_fmt_12h(s.start_time)}–{_fmt_12h(s.end_time)} | {s.subject or 'Lecture'} ({s.lecturer_name})"
            for s in slots
        ]
        summary_text = "\n".join(lecture_lines)
        notice = Notice(
            title=f"📅 Batch Schedule {action}: {sched.branch}{shift_label}{batch_label} ({date_label})",
            content=(
                f"Batch lecture schedule has been {action.lower()} for {sched.branch}{shift_label}{batch_label} "
                f"({date_label}).\n\n{summary_text}"
            ),
            target_audiences=["STUDENT", "TEACHER", "ADMIN"],
            category="Batch Schedule",
            priority="High",
            branch=sched.branch,
            batch=f"{sched.batch} ({sched.shift} Batch)" if (sched.batch and sched.shift) else (sched.batch or (f"{sched.shift} Batch" if sched.shift else "All Batches")),
            target_batches=[sched.batch] if sched.batch else [],
            standard=sched.standard,
            created_by=created_by_user,
        )
        await notice.insert()
    except Exception as e:
        print(f"[ScheduleNotice] Could not create schedule notice: {e}")


@router.get("/schedules/subjects", response_model=List[str])
async def list_schedule_subjects(token: Optional[str] = Depends(oauth2_scheme_optional)):
    """Dynamically fetch unique subject names from existing MongoDB records (no hardcoded list)."""
    if token:
        try:
            await get_current_user(token)
        except Exception:
            pass

    subjects_map: Dict[str, str] = {}

    def _add_subj(raw: Optional[str]):
        if not raw:
            return
        for part in re.split(r"[,/&]+", str(raw)):
            clean = re.sub(r"\s+", " ", part).strip()
            if not clean or len(clean) < 2 or clean.lower() in ("all", "general", "none", "n/a", "tbd"):
                continue
            key = clean.lower()
            if key not in subjects_map:
                subjects_map[key] = clean

    try:
        tds = await TopicDuration.find_all().to_list()
        for td in tds:
            _add_subj(getattr(td, "subject", None))
    except Exception:
        pass

    try:
        from app.models.batch import Batch
        for b in await Batch.find_all().to_list():
            _add_subj(getattr(b, "subject", None))
    except Exception:
        pass

    try:
        from app.models.teacher import Teacher
        for t in await Teacher.find_all().to_list():
            _add_subj(getattr(t, "subject", None))
    except Exception:
        pass

    try:
        from app.models.marks import Exam
        for ex in await Exam.find_all().to_list():
            _add_subj(getattr(ex, "subject", None))
    except Exception:
        pass

    try:
        from app.models.material import Material
        for m in await Material.find_all().to_list():
            _add_subj(getattr(m, "subject", None))
    except Exception:
        pass

    try:
        for da in await DailyActivity.find_all().to_list():
            _add_subj(getattr(da, "subject", None))
    except Exception:
        pass

    try:
        for ls in await LectureSchedule.find_all().to_list():
            for lec in (ls.lectures or []):
                _add_subj(getattr(lec, "subject", None))
    except Exception:
        pass

    return sorted(subjects_map.values(), key=lambda x: x.lower())


@router.get("/schedules/teachers")
async def list_schedule_teachers(
    branch: Optional[str] = None,
    token: Optional[str] = Depends(oauth2_scheme_optional),
):
    """Dynamically fetch registered teachers directly from MongoDB."""
    if token:
        try:
            await get_current_user(token)
        except Exception:
            pass

    from app.models.teacher import Teacher
    from app.models.user import User

    teachers = await Teacher.find_all().to_list()
    results = []
    for t in teachers:
        full_name = None
        email = None
        if getattr(t, "user", None):
            try:
                if hasattr(t.user, "full_name") and t.user.full_name:
                    full_name = t.user.full_name
                    email = getattr(t.user, "email", None)
                else:
                    uid = t.user.ref.id if hasattr(t.user, "ref") and t.user.ref else getattr(t.user, "id", None)
                    if uid:
                        u_doc = await User.get(uid)
                        if u_doc:
                            full_name = u_doc.full_name
                            email = u_doc.email
            except Exception:
                pass
        if not full_name:
            full_name = getattr(t, "full_name", None) or getattr(t, "name", None) or getattr(t, "teacher_id", None)
        if not full_name:
            continue

        t_branch = getattr(t, "branch", None) or ""
        if branch and branch not in ("All", "ALL"):
            norm_req = normalize_branch(branch)
            norm_t = normalize_branch(t_branch)
            if norm_t and norm_req and norm_t != norm_req:
                # Still include teachers explicitly flagged cross-branch or without branch restriction
                pass

        results.append({
            "id": str(t.id),
            "teacher_id": getattr(t, "teacher_id", None) or "",
            "name": full_name,
            "subject": getattr(t, "subject", None) or "",
            "branch": t_branch,
            "email": email or "",
        })

    results.sort(key=lambda x: x["name"].lower())
    return results


@router.get("/schedules/effective")
async def get_effective_lecture_schedules(
    date: Optional[str] = Query(None, description="Target date YYYY-MM-DD (defaults to today IST)"),
    branch: Optional[str] = None,
    shift: Optional[str] = None,
    batch: Optional[str] = None,
    standard: Optional[str] = None,
    teacher_id: Optional[str] = None,
    teacher_name: Optional[str] = None,
    token: Optional[str] = Depends(oauth2_scheme_optional),
):
    """
    Resolve effective lecture schedules for a specific date, applying any date-specific
    override without altering the base from_date..to_date schedule.
    Powers both Student Dashboard and Teacher Dashboard.
    """
    current_user = None
    if token:
        try:
            current_user = await get_current_user(token)
        except Exception:
            pass

    if not date:
        ist_now = datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)
        target_date = ist_now.strftime("%Y-%m-%d")
    else:
        try:
            target_date = datetime.strptime(date.strip(), "%Y-%m-%d").date().isoformat()
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD.")

    query: Dict[str, Any] = {
        "from_date": {"$lte": target_date},
        "to_date": {"$gte": target_date},
    }
    if branch and branch not in ("All", "ALL"):
        norm_br = normalize_branch(branch)
        if norm_br:
            query["branch"] = norm_br
    if shift and shift not in ("All", "ALL"):
        norm_sh = normalize_session(shift)
        if norm_sh:
            query["shift"] = norm_sh

    schedules = await LectureSchedule.find(query).sort("branch", "shift", "-created_at").to_list()

    user_role = (getattr(current_user, "role", "") or "").upper().replace("-", "_") if current_user else ""
    q_batch = (batch or "").strip().lower()
    q_std = (standard or "").strip().lower()
    q_tid = (teacher_id or "").strip()
    q_tname = re.sub(r"\s+", " ", (teacher_name or "").strip().lower())
    if not q_tname and user_role == "TEACHER" and current_user:
        q_tname = re.sub(r"\s+", " ", (getattr(current_user, "full_name", "") or "").strip().lower())

    flat_lectures = []
    matched_schedules = []
    for s in schedules:
        if (s.status or "Active").lower() in ("inactive", "cancelled", "deleted"):
            continue

        # Exact batch/stream & standard match (check pcmb before pcm/pcb so PCM != PCMB!)
        def _extract_stream(txt: str) -> str:
            low = (txt or "").lower()
            if "pcmb" in low:
                return "pcmb"
            if "pcb" in low:
                return "pcb"
            if "pcm" in low:
                return "pcm"
            return ""

        if q_batch and s.batch:
            sb = s.batch.strip().lower()
            if sb not in ("all", "all batches"):
                q_str = _extract_stream(q_batch)
                s_str = _extract_stream(sb)
                if q_str and s_str:
                    if q_str != s_str:
                        continue
                elif q_batch not in sb and sb not in q_batch:
                    continue
        if q_std and s.standard:
            ss = s.standard.strip().lower()
            s_num = "12" if "12" in ss else ("11" if "11" in ss else "")
            q_num = "12" if "12" in q_std else ("11" if "11" in q_std else "")
            if s_num and q_num and s_num != q_num:
                continue

        overrides = getattr(s, "date_overrides", None) or {}
        is_override = target_date in overrides
        # Respect weekday schedule days unless a specific date override exists
        sched_days = [str(d).strip().lower() for d in (getattr(s, "days", None) or []) if str(d).strip()]
        if not is_override and sched_days:
            target_weekday = datetime.strptime(target_date, "%Y-%m-%d").strftime("%A").lower()
            target_short = target_weekday[:3]
            if not any(d == target_weekday or d[:3] == target_short for d in sched_days):
                continue
        effective_slots = overrides[target_date] if is_override else (s.lectures or [])

        # If filtering for a teacher, keep only lectures assigned to that teacher
        kept_slots = []
        for slot in effective_slots:
            if q_tid or q_tname:
                sid = (slot.lecturer_id or "").strip()
                sname = re.sub(r"\s+", " ", (slot.lecturer_name or "").strip().lower())
                id_match = bool(q_tid and sid and q_tid == sid)
                name_match = bool(q_tname and sname and (q_tname == sname or q_tname in sname or sname in q_tname))
                if not (id_match or name_match):
                    continue
            kept_slots.append(slot)
            flat_lectures.append({
                "schedule_id": str(s.id),
                "date": target_date,
                "branch": s.branch,
                "shift": s.shift,
                "standard": s.standard,
                "batch": s.batch,
                "from_date": s.from_date,
                "to_date": s.to_date,
                "is_date_override": is_override,
                "lecture_number": slot.lecture_number,
                "start_time": slot.start_time,
                "end_time": slot.end_time,
                "subject": slot.subject or "",
                "lecturer_name": slot.lecturer_name,
                "lecturer_id": slot.lecturer_id,
                "topic": slot.topic or "",
            })

        if kept_slots:
            matched_schedules.append({
                "id": str(s.id),
                "title": s.title,
                "branch": s.branch,
                "shift": s.shift,
                "standard": s.standard,
                "batch": s.batch,
                "from_date": s.from_date,
                "to_date": s.to_date,
                "is_date_override": is_override,
                "lectures": [sl.dict() for sl in kept_slots],
            })

    flat_lectures.sort(key=lambda x: (x["start_time"], x["lecture_number"]))
    return {
        "date": target_date,
        "schedules": matched_schedules,
        "lectures": flat_lectures,
    }


@router.get("/schedules", response_model=List[LectureScheduleResponse])
async def list_lecture_schedules(
    branch: Optional[str] = None,
    shift: Optional[str] = None,
    active_on: Optional[str] = None,
    token: Optional[str] = Depends(oauth2_scheme_optional)
):
    """List lecture schedules with optional branch, shift, and active date filtering."""
    current_user = None
    if token:
        try:
            current_user = await get_current_user(token)
        except Exception:
            pass

    user_role = getattr(current_user, "role", "").upper().replace("-", "_") if current_user else ""
    user_branch = getattr(current_user, "branch", None) if current_user else None
    effective_branch = user_branch if (user_role == "ADMIN" and user_branch) else branch

    query = {}
    if effective_branch and effective_branch != "All":
        norm_br = normalize_branch(effective_branch)
        if norm_br:
            query["branch"] = norm_br

    if shift and shift != "All":
        norm_sh = normalize_session(shift)
        if norm_sh:
            query["shift"] = norm_sh

    if active_on:
        query["from_date"] = {"$lte": active_on}
        query["to_date"] = {"$gte": active_on}

    schedules = await LectureSchedule.find(query).sort("-from_date", "-created_at").to_list()
    return [_schedule_to_response(s) for s in schedules]


@router.post("/schedules", response_model=LectureScheduleResponse)
async def create_lecture_schedule(
    schedule_in: LectureScheduleCreate,
    token: Optional[str] = Depends(oauth2_scheme_optional)
):
    """Create a new Admin lecture schedule with date range, multiple lectures, and branch/shift rules."""
    user, role = await _require_admin_user(token)
    user_branch = getattr(user, "branch", None)
    target_branch_raw = user_branch if (role == "ADMIN" and user_branch) else schedule_in.branch

    norm_branch, norm_shift = _normalize_schedule_branch_and_shift(target_branch_raw, schedule_in.shift)
    from_date, to_date = _validate_date_range(schedule_in.from_date, schedule_in.to_date)
    lectures = _validate_and_normalize_lectures(schedule_in.lectures)
    batch_clean = (schedule_in.batch or "").strip() or None

    await _check_conflicting_schedule(norm_branch, norm_shift, batch_clean, from_date, to_date)
    await _check_teacher_overlaps(lectures, norm_branch, norm_shift, batch_clean, from_date, to_date)

    sched = LectureSchedule(
        title=(schedule_in.title or "").strip() or None,
        branch=norm_branch,
        shift=norm_shift,
        standard=(schedule_in.standard or "").strip() or None,
        batch=batch_clean,
        from_date=from_date,
        to_date=to_date,
        days=list(schedule_in.days) if schedule_in.days else [],
        lectures=lectures,
        date_overrides={},
        status=schedule_in.status or "Active",
        remarks=(schedule_in.remarks or "").strip() or None,
        created_by=getattr(user, "full_name", None) or getattr(user, "email", None),
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow(),
    )
    await sched.insert()
    await _publish_schedule_notice(sched, action="Scheduled", created_by_user=user)
    return _schedule_to_response(sched)


@router.get("/schedules/{schedule_id}", response_model=LectureScheduleResponse)
async def get_lecture_schedule(schedule_id: str, token: Optional[str] = Depends(oauth2_scheme_optional)):
    """Get a single lecture schedule by ID."""
    if token:
        try:
            await get_current_user(token)
        except Exception:
            pass
    sched = None
    if ObjectId.is_valid(schedule_id):
        sched = await LectureSchedule.get(ObjectId(schedule_id))
    if not sched:
        raise HTTPException(status_code=404, detail="Lecture schedule not found")
    return _schedule_to_response(sched)


@router.put("/schedules/{schedule_id}", response_model=LectureScheduleResponse)
async def update_lecture_schedule(
    schedule_id: str,
    schedule_in: LectureScheduleUpdate,
    token: Optional[str] = Depends(oauth2_scheme_optional)
):
    """Update an existing lecture schedule with full validation."""
    user, role = await _require_admin_user(token)
    if not ObjectId.is_valid(schedule_id):
        raise HTTPException(status_code=404, detail="Lecture schedule not found")
    sched = await LectureSchedule.get(ObjectId(schedule_id))
    if not sched:
        raise HTTPException(status_code=404, detail="Lecture schedule not found")

    user_branch = normalize_branch(getattr(user, "branch", None))
    if role == "ADMIN" and user_branch and normalize_branch(sched.branch) != user_branch:
        raise HTTPException(status_code=403, detail="Cannot edit a schedule belonging to another branch.")

    update_data = schedule_in.dict(exclude_unset=True)
    raw_branch = update_data.get("branch", sched.branch)
    if role == "ADMIN" and user_branch:
        raw_branch = user_branch
    raw_shift = update_data.get("shift", sched.shift)
    norm_branch, norm_shift = _normalize_schedule_branch_and_shift(raw_branch, raw_shift)

    from_date, to_date = _validate_date_range(
        update_data.get("from_date", sched.from_date),
        update_data.get("to_date", sched.to_date),
    )

    if "lectures" in update_data and update_data["lectures"] is not None:
        lectures = _validate_and_normalize_lectures(schedule_in.lectures)
    else:
        lectures = sched.lectures

    batch_clean = (
        (update_data["batch"] or "").strip() or None
        if "batch" in update_data
        else sched.batch
    )

    await _check_conflicting_schedule(
        norm_branch, norm_shift, batch_clean, from_date, to_date, exclude_id=str(sched.id)
    )
    await _check_teacher_overlaps(
        lectures, norm_branch, norm_shift, batch_clean, from_date, to_date, exclude_id=str(sched.id)
    )

    sched.branch = norm_branch
    sched.shift = norm_shift
    sched.from_date = from_date
    sched.to_date = to_date
    sched.lectures = lectures
    sched.batch = batch_clean
    if "title" in update_data:
        sched.title = (update_data["title"] or "").strip() or None
    if "standard" in update_data:
        sched.standard = (update_data["standard"] or "").strip() or None
    if "days" in update_data and update_data["days"] is not None:
        sched.days = list(update_data["days"])
    if "status" in update_data and update_data["status"]:
        sched.status = update_data["status"]
    if "remarks" in update_data:
        sched.remarks = (update_data["remarks"] or "").strip() or None
    sched.updated_at = datetime.utcnow()

    await sched.save()
    await _publish_schedule_notice(sched, action="Updated", created_by_user=user)
    return _schedule_to_response(sched)


@router.put("/schedules/{schedule_id}/date-override", response_model=LectureScheduleResponse)
async def set_schedule_date_override(
    schedule_id: str,
    override_in: DateOverrideRequest,
    token: Optional[str] = Depends(oauth2_scheme_optional),
):
    """Override lectures for a single specific date without modifying the full date-range schedule."""
    user, role = await _require_admin_user(token)
    if not ObjectId.is_valid(schedule_id):
        raise HTTPException(status_code=404, detail="Lecture schedule not found")
    sched = await LectureSchedule.get(ObjectId(schedule_id))
    if not sched:
        raise HTTPException(status_code=404, detail="Lecture schedule not found")

    user_branch = normalize_branch(getattr(user, "branch", None))
    if role == "ADMIN" and user_branch and normalize_branch(sched.branch) != user_branch:
        raise HTTPException(status_code=403, detail="Cannot edit a schedule belonging to another branch.")

    try:
        target_date = datetime.strptime(override_in.date.strip(), "%Y-%m-%d").date().isoformat()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD.")

    if not (sched.from_date <= target_date <= sched.to_date):
        raise HTTPException(
            status_code=400,
            detail=f"Override date ({target_date}) must fall within schedule range ({sched.from_date} to {sched.to_date}).",
        )

    lectures = _validate_and_normalize_lectures(override_in.lectures)
    await _check_teacher_overlaps(
        lectures,
        sched.branch,
        sched.shift,
        sched.batch,
        target_date,
        target_date,
        exclude_id=str(sched.id),
        specific_date=target_date,
    )

    overrides = dict(getattr(sched, "date_overrides", None) or {})
    overrides[target_date] = lectures
    sched.date_overrides = overrides
    sched.updated_at = datetime.utcnow()
    await sched.save()
    await _publish_schedule_notice(
        sched,
        action=f"Date Update ({target_date})",
        specific_date=target_date,
        override_lectures=lectures,
        created_by_user=user,
    )
    return _schedule_to_response(sched)


@router.delete("/schedules/{schedule_id}/date-override/{override_date}", response_model=LectureScheduleResponse)
async def delete_schedule_date_override(
    schedule_id: str,
    override_date: str,
    token: Optional[str] = Depends(oauth2_scheme_optional),
):
    """Remove a date-specific override, reverting that date back to the base schedule."""
    user, role = await _require_admin_user(token)
    if not ObjectId.is_valid(schedule_id):
        raise HTTPException(status_code=404, detail="Lecture schedule not found")
    sched = await LectureSchedule.get(ObjectId(schedule_id))
    if not sched:
        raise HTTPException(status_code=404, detail="Lecture schedule not found")

    user_branch = normalize_branch(getattr(user, "branch", None))
    if role == "ADMIN" and user_branch and normalize_branch(sched.branch) != user_branch:
        raise HTTPException(status_code=403, detail="Cannot edit a schedule belonging to another branch.")

    overrides = dict(getattr(sched, "date_overrides", None) or {})
    if override_date in overrides:
        overrides.pop(override_date)
        sched.date_overrides = overrides
        sched.updated_at = datetime.utcnow()
        await sched.save()
    return _schedule_to_response(sched)


@router.delete("/schedules/{schedule_id}")
async def delete_lecture_schedule(schedule_id: str, token: Optional[str] = Depends(oauth2_scheme_optional)):
    """Delete a lecture schedule."""
    user, role = await _require_admin_user(token)
    if not ObjectId.is_valid(schedule_id):
        raise HTTPException(status_code=404, detail="Lecture schedule not found")
    sched = await LectureSchedule.get(ObjectId(schedule_id))
    if not sched:
        raise HTTPException(status_code=404, detail="Lecture schedule not found")

    user_branch = normalize_branch(getattr(user, "branch", None))
    if role == "ADMIN" and user_branch and normalize_branch(sched.branch) != user_branch:
        raise HTTPException(status_code=403, detail="Cannot delete a schedule belonging to another branch.")

    await sched.delete()
    return {"message": "Lecture schedule deleted successfully", "id": schedule_id}


@router.get("/{id}", response_model=DailyActivityResponse)
async def get_daily_activity(id: str, token: Optional[str] = Depends(oauth2_scheme_optional)):
    """Get single daily activity by ID"""
    if token:
        try:
            await get_current_user(token)
        except Exception:
            pass

    activity = None
    try:
        if ObjectId.is_valid(id):
            activity = await DailyActivity.get(ObjectId(id))
    except Exception:
        activity = None

    if not activity:
        activity = await DailyActivity.find_one({"$or": [{"_id": id}, {"id": id}]})

    if not activity:
        raise HTTPException(status_code=404, detail="Daily activity not found")

    d = activity.dict(exclude={"id", "_id"})
    d["id"] = str(activity.id)
    return DailyActivityResponse(**d)

@router.put("/{id}", response_model=DailyActivityResponse)
async def update_daily_activity(
    id: str,
    activity_in: DailyActivityUpdate,
    token: Optional[str] = Depends(oauth2_scheme_optional)
):
    """Update an existing daily activity log"""
    if token:
        try:
            await get_current_user(token)
        except Exception:
            pass

    activity = None
    try:
        if ObjectId.is_valid(id):
            activity = await DailyActivity.get(ObjectId(id))
    except Exception:
        activity = None

    if not activity:
        activity = await DailyActivity.find_one({"$or": [{"_id": id}, {"id": id}]})

    if not activity:
        raise HTTPException(status_code=404, detail="Daily activity not found")

    update_data = activity_in.dict(exclude_unset=True)
    if "hours" in update_data and update_data["hours"] is not None:
        try:
            update_data["hours"] = float(update_data["hours"])
        except (ValueError, TypeError):
            pass

    if "target_date" in update_data and not update_data.get("activity_date"):
        update_data["activity_date"] = update_data["target_date"]
    elif "activity_date" in update_data and not update_data.get("target_date"):
        update_data["target_date"] = update_data["activity_date"]

    for key, value in update_data.items():
        if value is not None:
            setattr(activity, key, value)
    activity.updated_at = datetime.utcnow()

    await activity.save()

    d = activity.dict(exclude={"id", "_id"})
    d["id"] = str(activity.id)
    return DailyActivityResponse(**d)

@router.delete("/{id}")
async def delete_daily_activity(id: str, token: Optional[str] = Depends(oauth2_scheme_optional)):
    """Delete a daily activity log"""
    if token:
        try:
            await get_current_user(token)
        except Exception:
            pass

    activity = None
    try:
        if ObjectId.is_valid(id):
            activity = await DailyActivity.get(ObjectId(id))
    except Exception:
        activity = None

    if not activity:
        activity = await DailyActivity.find_one({"$or": [{"_id": id}, {"id": id}]})

    if not activity:
        raise HTTPException(status_code=404, detail="Daily activity not found")

    await activity.delete()
    return {"message": "Daily activity deleted successfully", "id": id}
