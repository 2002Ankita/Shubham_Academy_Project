from datetime import datetime
from app.models.marks import Exam, Mark
from app.models.student import Student
from app.models.teacher import Teacher
from app.schemas.marks import BulkMarkCreate, ExamCreate, MarkCreate
from fastapi import HTTPException
from bson import ObjectId

def _calculate_duration(start_time: datetime, end_time: datetime) -> str:
    diff_seconds = (end_time - start_time).total_seconds()
    if diff_seconds <= 0:
        return "1 Hour"
    hours = int(diff_seconds // 3600)
    mins = int((diff_seconds % 3600) // 60)
    if mins == 0:
        return f"{hours} {'Hour' if hours == 1 else 'Hours'}"
    elif hours == 0:
        return f"{mins} Mins"
    else:
        return f"{hours}h {mins}m"

async def _check_room_conflict(room_no: str, exam_date: datetime, start_time: datetime, end_time: datetime, current_exam_id: str = None, branch: str = None):
    room_clean = (room_no or "").strip()
    if not room_clean:
        return
    all_exams = await Exam.find_all().to_list()
    target_date = exam_date.date() if isinstance(exam_date, datetime) else None
    target_start = start_time.time() if isinstance(start_time, datetime) else None
    target_end = end_time.time() if isinstance(end_time, datetime) else None
    now = datetime.now()

    for ex in all_exams:
        if current_exam_id and str(ex.id) == current_exam_id:
            continue
        if getattr(ex, "status", "") in ["Cancelled", "Completed"]:
            continue
        ex_room = (getattr(ex, "room_no", "") or "").strip()
        if ex_room.lower() != room_clean.lower():
            continue

        # Check branch isolation: different campuses do not share physical rooms
        if branch and getattr(ex, "branch", None):
            b1 = str(branch).lower()
            b2 = str(ex.branch).lower()
            if ("tarabai" in b1 and "mangal" in b2) or ("mangal" in b1 and "tarabai" in b2):
                continue

        raw_ex_date = _parse_dt(ex.exam_date)
        raw_ex_start = _parse_dt(ex.start_time)
        raw_ex_end = _parse_dt(ex.end_time)

        # Ignore exams whose end time has already completely elapsed in the past
        if raw_ex_end and raw_ex_end < now:
            continue

        ex_date = raw_ex_date.date() if isinstance(raw_ex_date, datetime) else None
        if ex_date != target_date:
            continue

        ex_start = raw_ex_start.time() if isinstance(raw_ex_start, datetime) else None
        ex_end = raw_ex_end.time() if isinstance(raw_ex_end, datetime) else None

        # Ignore invalid/zero-duration dummy records
        if ex_start and ex_end and ex_start == ex_end:
            continue

        if ex_start and ex_end and target_start and target_end:
            if target_start < ex_end and target_end > ex_start:
                raise HTTPException(
                    status_code=400,
                    detail=f"{room_clean} is already booked on this date ({ex_start.strftime('%I:%M %p')} - {ex_end.strftime('%I:%M %p')}) for '{getattr(ex, 'exam_name', 'another test')}'. Please choose another hall or timing."
                )

def _parse_dt(val):
    if isinstance(val, datetime):
        return val
    if isinstance(val, str) and val:
        clean_val = val.replace("Z", "+00:00")
        try:
            return datetime.fromisoformat(clean_val)
        except Exception:
            pass
    return None

async def _format_exam(exam: Exam) -> dict:
    teacher_obj = None
    if isinstance(exam.teacher, Teacher):
        teacher_obj = exam.teacher
    elif getattr(exam, 'teacher', None):
        teacher_obj = await Teacher.get(exam.teacher.ref.id)
        exam.teacher = teacher_obj
        
    teacher_name = ""
    if teacher_obj and getattr(teacher_obj, "user", None):
        try:
            from app.models.user import User
            user_t = teacher_obj.user if isinstance(teacher_obj.user, User) else await User.get(teacher_obj.user.ref.id) if getattr(teacher_obj.user, "ref", None) else None
            if user_t and getattr(user_t, "full_name", None):
                teacher_name = user_t.full_name
        except Exception:
            pass

    raw_status = getattr(exam, "status", "Scheduled")
    computed_status = raw_status
    if raw_status != "Cancelled" and exam.start_time and exam.end_time:
        if exam.end_time.tzinfo is not None:
            from datetime import timezone
            now = datetime.now(timezone.utc)
        else:
            now = datetime.now()
        if now > exam.end_time:
            computed_status = "Completed"
        elif now >= exam.start_time and now <= exam.end_time:
            computed_status = "Ongoing"
        else:
            computed_status = "Scheduled"

    return {
        "id": str(exam.id),
        "exam_name": exam.exam_name,
        "exam_type": getattr(exam, "exam_type", "Regular"),
        "standard": exam.standard,
        "section": getattr(exam, "section", ""),
        "batch": exam.batch,
        "branch": exam.branch,
        "subject": exam.subject,
        "topic_id": getattr(exam, "topic_id", "") or "",
        "topic_name": getattr(exam, "topic_name", "") or "",
        "exam_date": exam.exam_date,
        "start_time": exam.start_time,
        "end_time": exam.end_time,
        "duration": getattr(exam, "duration", "2 Hours"),
        "room_no": getattr(exam, "room_no", "Room 101"),
        "max_marks": exam.max_marks,
        "passing_marks": exam.passing_marks,
        "teacher_id": str(exam.teacher.id) if exam.teacher else "",
        "teacher_name": getattr(exam, "teacher_name", "") or teacher_name,
        "target_student_id": getattr(exam, "target_student_id", "") or "",
        "target_student_name": getattr(exam, "target_student_name", "") or "",
        "whatsapp_status": getattr(exam, "whatsapp_status", "Pending") or "Pending",
        "whatsapp_sent_count": int(getattr(exam, "whatsapp_sent_count", 0) or 0),
        "whatsapp_attempted_count": int(getattr(exam, "whatsapp_attempted_count", 0) or 0),
        "whatsapp_last_error": getattr(exam, "whatsapp_last_error", None),
        "sms_status": getattr(exam, "sms_status", "Pending") or "Pending",
        "status": computed_status
    }

async def _format_mark(mark: Mark) -> dict:
    exam_obj = None
    if isinstance(getattr(mark, 'exam', None), Exam):
        exam_obj = mark.exam
    elif getattr(mark, 'exam', None):
        try:
            ex_id = getattr(mark.exam, 'ref', None).id if getattr(mark.exam, 'ref', None) else getattr(mark.exam, 'id', None)
            if ex_id:
                exam_obj = await Exam.get(ex_id)
                mark.exam = exam_obj
        except Exception:
            exam_obj = None

    student_obj = None
    if isinstance(getattr(mark, 'student', None), Student):
        student_obj = mark.student
    elif getattr(mark, 'student', None):
        try:
            st_id = getattr(mark.student, 'ref', None).id if getattr(mark.student, 'ref', None) else getattr(mark.student, 'id', None)
            if st_id:
                student_obj = await Student.get(st_id)
                mark.student = student_obj
        except Exception:
            student_obj = None

    if not student_obj or not exam_obj:
        return None

    pass_status = False
    grade = "F"
    if exam_obj:
        pass_status = mark.marks_obtained >= exam_obj.passing_marks
        pct = (mark.marks_obtained / exam_obj.max_marks) * 100 if exam_obj.max_marks > 0 else 0
        if pct >= 90: grade = "A+"
        elif pct >= 80: grade = "A"
        elif pct >= 70: grade = "B"
        elif pct >= 60: grade = "C"
        elif pct >= 50: grade = "D"
        else: grade = "F"
        
    student_name = ""
    roll_number = ""
    if student_obj:
        roll_number = student_obj.student_id
        if getattr(student_obj, "user", None):
            from app.models.user import User
            user_obj = student_obj.user if isinstance(student_obj.user, User) else await User.get(student_obj.user.ref.id)
            if user_obj:
                student_name = user_obj.full_name

    exam_date_str = ""
    teacher_name = ""
    if exam_obj:
        if getattr(exam_obj, 'exam_date', None):
            try:
                exam_date_str = exam_obj.exam_date.strftime("%Y-%m-%d")
            except Exception:
                exam_date_str = str(exam_obj.exam_date).split("T")[0]
        if getattr(exam_obj, 'teacher', None):
            try:
                teacher_obj = None
                if isinstance(exam_obj.teacher, Teacher):
                    teacher_obj = exam_obj.teacher
                elif getattr(exam_obj.teacher, 'ref', None):
                    teacher_obj = await Teacher.get(exam_obj.teacher.ref.id)
                elif getattr(exam_obj.teacher, 'id', None):
                    teacher_obj = await Teacher.get(exam_obj.teacher.id)

                if teacher_obj and getattr(teacher_obj, 'user', None):
                    from app.models.user import User
                    user_t = teacher_obj.user if isinstance(teacher_obj.user, User) else await User.get(teacher_obj.user.ref.id) if getattr(teacher_obj.user, 'ref', None) else None
                    if user_t and user_t.full_name:
                        teacher_name = user_t.full_name
            except Exception:
                pass

    student_id_val = ""
    if student_obj:
        student_id_val = str(student_obj.id)
    elif getattr(getattr(mark, 'student', None), 'ref', None):
        student_id_val = str(mark.student.ref.id)
    elif getattr(mark, 'student', None) and hasattr(mark.student, 'id'):
        student_id_val = str(mark.student.id)

    exam_id_val = ""
    if exam_obj:
        exam_id_val = str(exam_obj.id)
    elif getattr(getattr(mark, 'exam', None), 'ref', None):
        exam_id_val = str(mark.exam.ref.id)
    elif getattr(mark, 'exam', None) and hasattr(mark.exam, 'id'):
        exam_id_val = str(mark.exam.id)

    return {
        "id": str(mark.id),
        "student_id": student_id_val,
        "student_name": student_name,
        "roll_number": roll_number,
        "exam_id": exam_id_val,
        "exam_name": exam_obj.exam_name if exam_obj else "",
        "subject": exam_obj.subject if exam_obj else "",
        "max_marks": exam_obj.max_marks if exam_obj else 100,
        "marks_obtained": mark.marks_obtained,
        "remarks": mark.remarks,
        "status": getattr(mark, "status", "Published") or "Published",
        "grade": grade,
        "pass_status": pass_status,
        "exam_date": exam_date_str,
        "teacher": teacher_name or "Faculty",
        "branch": getattr(exam_obj, "branch", None) or getattr(student_obj, "branch", None) or "",
        "batch": getattr(exam_obj, "batch", None) or getattr(student_obj, "batch", None) or getattr(student_obj, "standard", None) or "",
        "standard": getattr(exam_obj, "standard", None) or getattr(student_obj, "standard", None) or ""
    }

async def _sync_topic_test_link(exam: Exam, clear: bool = False):
    """Synchronize TopicDuration test completion status when an exam is linked to a syllabus topic."""
    try:
        from app.models.topic_duration import TopicDuration
        from bson import ObjectId

        exam_id_str = str(exam.id)
        topic_id = (getattr(exam, "topic_id", "") or "").strip()
        topic_name = (getattr(exam, "topic_name", "") or "").strip()
        date_str = exam.exam_date.strftime("%Y-%m-%d") if hasattr(exam.exam_date, "strftime") else str(exam.exam_date or "").split("T")[0]

        if clear:
            linked_docs = await TopicDuration.find({"linked_exam_id": exam_id_str}).to_list()
            for doc in linked_docs:
                doc.has_test = False
                doc.test_status = "Pending"
                doc.linked_exam_id = ""
                doc.linked_exam_name = ""
                doc.linked_exam_date = ""
                doc.updated_at = datetime.utcnow()
                await doc.save()
            return

        if not topic_id and not topic_name:
            return

        # Clear stale links pointing to this exam if the topic changed
        stale_docs = await TopicDuration.find({"linked_exam_id": exam_id_str}).to_list()
        for doc in stale_docs:
            doc_tid = getattr(doc, "topic_id", "") or str(doc.id)
            doc_title = (getattr(doc, "title", None) or getattr(doc, "topic_name", None) or "").strip().lower()
            if doc_tid != topic_id and str(doc.id) != topic_id and doc_title != topic_name.lower():
                doc.has_test = False
                doc.test_status = "Pending"
                doc.linked_exam_id = ""
                doc.linked_exam_name = ""
                doc.linked_exam_date = ""
                doc.updated_at = datetime.utcnow()
                await doc.save()

        # Find matching TopicDuration documents
        matched_docs = []
        if topic_id:
            if ObjectId.is_valid(topic_id):
                by_obj = await TopicDuration.get(ObjectId(topic_id))
                if by_obj:
                    matched_docs.append(by_obj)
            by_tid = await TopicDuration.find({"topic_id": topic_id}).to_list()
            for d in by_tid:
                if str(d.id) not in {str(x.id) for x in matched_docs}:
                    matched_docs.append(d)

        if not matched_docs and topic_name:
            all_syllabus = await TopicDuration.find({"branch_scope": "mp/tp"}).to_list()
            e_std = (getattr(exam, "standard", "") or "").lower()
            e_sub = (getattr(exam, "subject", "") or "").lower()
            for d in all_syllabus:
                d_title = (getattr(d, "title", None) or getattr(d, "topic_name", None) or "").strip().lower()
                if d_title != topic_name.lower():
                    continue
                d_std = (getattr(d, "standard", "") or "").lower()
                std_ok = (not e_std or not d_std or ("11" in e_std and "11" in d_std) or ("12" in e_std and "12" in d_std))
                d_sub = (getattr(d, "subject", "") or "").lower()
                sub_ok = (not e_sub or not d_sub or e_sub[:4] == d_sub[:4])
                if std_ok and sub_ok:
                    matched_docs.append(d)

        is_cancelled = getattr(exam, "status", "") == "Cancelled"
        for doc in matched_docs:
            if is_cancelled:
                doc.has_test = False
                doc.test_status = "Pending"
                doc.linked_exam_id = ""
                doc.linked_exam_name = ""
                doc.linked_exam_date = ""
            else:
                doc.has_test = True
                doc.test_status = "Completed"
                doc.linked_exam_id = exam_id_str
                doc.linked_exam_name = exam.exam_name
                doc.linked_exam_date = date_str
            doc.updated_at = datetime.utcnow()
            await doc.save()
    except Exception as e:
        print(f"Topic test sync warning: {e}")

async def create_exam(exam_in: ExamCreate, user=None) -> dict:
    from app.services.teacher_service import resolve_teacher
    teacher = None
    explicit_teacher_id = getattr(exam_in, "notify_teacher_id", None) or exam_in.teacher_id
    explicit_teacher_name = getattr(exam_in, "notify_teacher_name", None) or getattr(exam_in, "teacher_name", None)
    has_explicit_teacher = bool(explicit_teacher_id or explicit_teacher_name)
    if explicit_teacher_id:
        teacher = await resolve_teacher(explicit_teacher_id)
    if not teacher and explicit_teacher_name:
        teacher = await resolve_teacher(explicit_teacher_name)
    if not teacher and user:
        teacher = await resolve_teacher(str(user.id))
    if not teacher:
        teachers = await Teacher.find_all().to_list()
        teacher = teachers[0] if teachers else None
    if not teacher:
        raise HTTPException(status_code=404, detail="Teacher not found")

    if exam_in.start_time >= exam_in.end_time:
        from datetime import timedelta
        import re
        diff_hours = 2.0
        if exam_in.duration:
            m = re.search(r"(\d+(?:\.\d+)?)", exam_in.duration)
            if m:
                diff_hours = float(m.group(1))
        computed_end = exam_in.start_time + timedelta(hours=diff_hours)
        if computed_end > exam_in.start_time:
            exam_in.end_time = computed_end
        else:
            raise HTTPException(status_code=400, detail="End time must be later than start time.")

    room = (exam_in.room_no or "Room 101").strip()
    await _check_room_conflict(room, exam_in.exam_date, exam_in.start_time, exam_in.end_time, branch=exam_in.branch)

    duration = exam_in.duration or _calculate_duration(exam_in.start_time, exam_in.end_time)

    exam = Exam(
        exam_name=exam_in.exam_name,
        exam_type=exam_in.exam_type or "Regular",
        standard=exam_in.standard,
        section=exam_in.section or "",
        batch=exam_in.batch or exam_in.section or "General",
        branch=exam_in.branch or "Tarabai Park",
        subject=exam_in.subject,
        topic_id=getattr(exam_in, "topic_id", "") or "",
        topic_name=getattr(exam_in, "topic_name", "") or "",
        exam_date=exam_in.exam_date,
        start_time=exam_in.start_time,
        end_time=exam_in.end_time,
        duration=duration,
        room_no=room,
        max_marks=exam_in.max_marks,
        passing_marks=exam_in.passing_marks or 35.0,
        teacher=teacher,
        teacher_name=getattr(exam_in, "teacher_name", "") or "",
        target_student_id=getattr(exam_in, "target_student_id", "") or "",
        target_student_name=getattr(exam_in, "target_student_name", "") or "",
        status="Scheduled"
    )
    await exam.insert()
    await _sync_topic_test_link(exam)

    # Automatically notify teachers and students about the newly scheduled examination
    try:
        from app.models.notices import Notice
        admin_user = teacher.user if getattr(teacher, "user", None) else None
        if admin_user and getattr(admin_user, "ref", None):
            from app.models.user import User
            admin_user = await User.get(admin_user.ref.id)

        date_str = exam.exam_date.strftime("%d %b %Y") if hasattr(exam.exam_date, "strftime") else str(exam.exam_date).split("T")[0]
        target_sid = getattr(exam, "target_student_id", "") or ""
        target_sname = getattr(exam, "target_student_name", "") or ""
        manual_tname = getattr(exam, "teacher_name", "") or ""
        explicit_tname = (getattr(exam_in, "notify_teacher_name", None) or "").strip()
        resolved_tname = ""
        if has_explicit_teacher and teacher and getattr(teacher, "user", None):
            try:
                from app.models.user import User
                t_u = teacher.user if isinstance(teacher.user, User) else await User.get(teacher.user.ref.id)
                resolved_tname = (getattr(t_u, "full_name", "") or "").strip()
            except Exception:
                resolved_tname = ""
        final_target_teacher = explicit_tname or resolved_tname or (manual_tname if has_explicit_teacher else "")
        topic_suffix = f" (Topic: {exam.topic_name})" if getattr(exam, "topic_name", None) else ""
        target_desc = f" for student {target_sname}" if target_sname else f" for batch {exam.batch}"

        notice = Notice(
            title=f"Scheduled Examination: {exam.exam_name}",
            content=f"An examination '{exam.exam_name}'{topic_suffix} for {exam.subject} ({exam.standard}) has been scheduled on {date_str}{target_desc} at {exam.branch}.",
            target_audiences=["TEACHER", "STUDENT"],
            target_batches=[exam.batch] if exam.batch else [],
            branch=exam.branch,
            batch=exam.batch,
            standard=exam.standard,
            target_student_id=target_sid or None,
            target_student_name=target_sname or None,
            target_teacher_name=final_target_teacher or None,
            category="Examinations",
            priority="High",
            created_by=admin_user or teacher.user
        )
        await notice.insert()

        # Dispatch SMS alert to assigned Teacher
        if teacher and getattr(teacher, "mobile_number", None):
            try:
                from app.services.notification_service import notification_service
                t_name = ""
                if getattr(teacher, "user", None):
                    from app.models.user import User
                    t_user = teacher.user if isinstance(teacher.user, User) else await User.get(teacher.user.ref.id)
                    t_name = getattr(t_user, "full_name", "") if t_user else ""
                sms_text = notification_service.build_teacher_exam_schedule_alert(
                    teacher_name=t_name or "Faculty",
                    exam_name=exam.exam_name,
                    subject=exam.subject,
                    standard=exam.standard,
                    date_str=date_str
                )
                await notification_service.send_sms(teacher.mobile_number, sms_text)
            except Exception as e:
                print(f"Teacher exam SMS alert skipped: {e}")

        # Dispatch Fast2SMS WhatsApp Template 55802 (test_schedule) to Parents
        whatsapp_sent_count = 0
        whatsapp_attempted_count = 0
        whatsapp_status = "Pending"
        whatsapp_last_error = None
        should_send_wa = (getattr(exam_in, "notify_parents", True) is not False) and (getattr(exam_in, "notify_whatsapp", True) is not False)
        if not should_send_wa:
            whatsapp_status = "Disabled"
        else:
            try:
                import asyncio
                from app.services.notification_service import notification_service
                from app.core.branch_config import (
                    student_matches_filters,
                    parse_student_branch_batch,
                    normalize_academic_batch,
                    normalize_session,
                )

                if not notification_service.fast2sms_api_key:
                    whatsapp_status = "Pending"
                    whatsapp_last_error = "Fast2SMS API key not configured"
                else:
                    all_students = await Student.find_all().to_list()
                    target_students = []
                    if target_sid:
                        for st in all_students:
                            if str(st.id) == str(target_sid) or str(getattr(st, "student_id", "") or "") == str(target_sid):
                                target_students.append(st)
                    else:
                        ex_branch = getattr(exam, "branch", None)
                        ex_batch = getattr(exam, "batch", None) or ""
                        ex_acad_raw = (getattr(exam_in, "academic_batch", None) or "").strip() or ex_batch
                        ex_acad_norm = normalize_academic_batch(ex_acad_raw) if any(k in ex_acad_raw.lower() for k in ("pcm", "pcb", "pcmb", "11", "12")) else None
                        ex_sess_raw = (getattr(exam_in, "session", None) or "").strip() or ex_batch
                        ex_sess_norm = normalize_session(ex_sess_raw)
                        for st in all_students:
                            if student_matches_filters(
                                st,
                                branch_filter=ex_branch,
                                academic_batch_filter=ex_acad_norm,
                                session_filter=ex_sess_norm,
                            ):
                                target_students.append(st)

                    st_t_str = exam.start_time.strftime("%I:%M %p") if hasattr(exam.start_time, "strftime") else "10:00 AM"
                    en_t_str = exam.end_time.strftime("%I:%M %p") if hasattr(exam.end_time, "strftime") else "12:00 PM"
                    test_time_str = f"{st_t_str} - {en_t_str}"
                    dur_str = exam.duration or _calculate_duration(exam.start_time, exam.end_time)

                    tasks = []
                    for st in target_students:
                        parent_nums = notification_service.collect_student_parent_numbers(st)
                        if not parent_nums:
                            continue
                        st_name = getattr(st, "full_name", None) or getattr(st, "name", None) or st.student_id or "Student"
                        st_br, st_acad, _, st_std = parse_student_branch_batch(
                            getattr(st, "branch", None),
                            getattr(st, "batch", None),
                            getattr(st, "academic_batch", None),
                            getattr(st, "session", None),
                        )
                        tasks.append(
                            notification_service.send_test_schedule_whatsapp(
                                numbers=parent_nums,
                                student_name=st_name,
                                branch=exam.branch or st_br or "Tarabai Park",
                                standard=exam.standard or st_std or "11th Science",
                                batch=exam.batch or st_acad or "General",
                                subject=exam.subject or exam.exam_name or "Test",
                                test_date=date_str,
                                test_time=test_time_str,
                                test_duration=dur_str,
                            )
                        )
                    if not tasks:
                        whatsapp_status = "Pending"
                        whatsapp_last_error = "No enrolled student parent numbers found for this batch"
                    else:
                        whatsapp_attempted_count = len(tasks)
                        wa_results = await asyncio.gather(*tasks, return_exceptions=True)
                        whatsapp_sent_count = sum(1 for r in wa_results if isinstance(r, dict) and r.get("success"))
                        first_err = next(
                            (r.get("message") for r in wa_results if isinstance(r, dict) and not r.get("success") and r.get("message")),
                            None
                        )
                        if whatsapp_sent_count == whatsapp_attempted_count:
                            whatsapp_status = "Delivered"
                        elif whatsapp_sent_count > 0:
                            whatsapp_status = "Partial"
                            whatsapp_last_error = first_err
                        else:
                            whatsapp_status = "Pending"
                            whatsapp_last_error = first_err or "Delivery failed or pending confirmation"
            except Exception as wa_err:
                whatsapp_status = "Pending"
                whatsapp_last_error = str(wa_err)
                print(f"Parent WhatsApp test schedule dispatch skipped: {wa_err}")

        try:
            exam.whatsapp_status = whatsapp_status
            exam.whatsapp_sent_count = whatsapp_sent_count
            exam.whatsapp_attempted_count = whatsapp_attempted_count
            exam.whatsapp_last_error = whatsapp_last_error
            await exam.save()
        except Exception as save_err:
            print(f"Could not persist exam whatsapp status: {save_err}")
    except Exception as e:
        print(f"Notice creation for scheduled exam skipped: {e}")

    return await _format_exam(exam)

async def get_all_exams() -> list[dict]:
    exams = await Exam.find_all().sort("-_id").to_list()
    return [await _format_exam(e) for e in exams]

async def enter_marks(mark_in: MarkCreate) -> dict:
    from app.services.student_service import resolve_student
    student = await resolve_student(mark_in.student_id)
    try:
        exam = await Exam.get(ObjectId(mark_in.exam_id))
    except Exception:
        exam = None
    
    if not student or not exam:
        raise HTTPException(status_code=404, detail="Student or Exam not found")
        
    if mark_in.marks_obtained < 0:
        raise HTTPException(status_code=400, detail="Marks cannot be negative")
    if mark_in.marks_obtained > exam.max_marks:
        raise HTTPException(status_code=400, detail=f"Marks cannot exceed maximum marks of {exam.max_marks}")
        
    status_val = getattr(mark_in, "status", "Published") or "Published"

    # Check for existing mark to prevent duplicate records and support editing drafts
    existing_mark = await Mark.find_one(
        Mark.student.id == student.id,
        Mark.exam.id == exam.id
    )
    if existing_mark:
        existing_mark.marks_obtained = mark_in.marks_obtained
        existing_mark.remarks = mark_in.remarks or ""
        existing_mark.status = status_val
        await existing_mark.save()
        return await _format_mark(existing_mark)

    mark = Mark(
        student=student,
        exam=exam,
        marks_obtained=mark_in.marks_obtained,
        remarks=mark_in.remarks or "",
        status=status_val
    )
    await mark.insert()
    return await _format_mark(mark)

async def enter_bulk_marks(marks_in: BulkMarkCreate) -> list[dict]:
    from app.services.student_service import resolve_student

    student_ids = [entry.student_id for entry in marks_in.entries]
    if len(student_ids) != len(set(student_ids)):
        raise HTTPException(status_code=400, detail="A student can only be included once per exam")

    try:
        exam = await Exam.get(ObjectId(marks_in.exam_id))
    except Exception:
        exam = None
    if not exam:
        raise HTTPException(status_code=404, detail="Exam not found")

    students_and_entries = []
    resolved_student_ids = set()
    for entry in marks_in.entries:
        student = await resolve_student(entry.student_id)
        if not student:
            raise HTTPException(status_code=404, detail=f"Student not found: {entry.student_id}")
        if student.id in resolved_student_ids:
            raise HTTPException(status_code=400, detail="A student can only be included once per exam")
        resolved_student_ids.add(student.id)
        if entry.marks_obtained < 0:
            raise HTTPException(
                status_code=400,
                detail=f"Marks for student {entry.student_id} cannot be negative",
            )
        if entry.marks_obtained > exam.max_marks:
            raise HTTPException(
                status_code=400,
                detail=f"Marks for student {entry.student_id} cannot exceed {exam.max_marks}",
            )
        students_and_entries.append((student, entry))

    status_to_set = getattr(marks_in, "status", "Published") or "Published"
    saved_marks = []
    for student, entry in students_and_entries:
        existing_marks = await Mark.find(
            Mark.student.id == student.id,
            Mark.exam.id == exam.id,
        ).to_list()
        entry_status = getattr(entry, "status", None) or status_to_set
        if existing_marks:
            mark = existing_marks[0]
            mark.marks_obtained = entry.marks_obtained
            mark.remarks = entry.remarks or ""
            mark.status = entry_status
            await mark.save()
        else:
            mark = Mark(
                student=student,
                exam=exam,
                marks_obtained=entry.marks_obtained,
                remarks=entry.remarks or "",
                status=entry_status
            )
            await mark.insert()
        saved_marks.append(await _format_mark(mark))

    return saved_marks

async def get_student_results(student_id: str) -> list[dict]:
    from app.services.student_service import resolve_student
    student = await resolve_student(student_id)
        
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
        
    marks = await Mark.find(Mark.student.id == student.id).sort("-_id").to_list()
    # Student portal should only view Published marks, not drafts
    res = []
    for m in marks:
        if getattr(m, "status", "Published") != "Draft":
            fmt = await _format_mark(m)
            if fmt is not None:
                res.append(fmt)
    return res

async def get_all_marks() -> list[dict]:
    marks = await Mark.find_all().sort("-_id").to_list()
    res = []
    for m in marks:
        fmt = await _format_mark(m)
        if fmt is not None:
            res.append(fmt)
    return res

async def delete_exam(id: str):
    from bson.errors import InvalidId
    from bson import ObjectId
    try:
        exam = await Exam.get(ObjectId(id))
        if exam:
            await _sync_topic_test_link(exam, clear=True)
            await exam.delete()
            return
    except InvalidId:
        pass
    raise HTTPException(status_code=404, detail="Exam not found")

async def update_exam(id: str, exam_in: dict, user=None) -> dict:
    from bson.errors import InvalidId
    from bson import ObjectId
    try:
        exam = await Exam.get(ObjectId(id))
    except (InvalidId, Exception):
        exam = None
    if not exam:
        raise HTTPException(status_code=404, detail="Exam not found")

    new_exam_date = _parse_dt(exam_in.get("exam_date")) if "exam_date" in exam_in else exam.exam_date
    new_start_time = _parse_dt(exam_in.get("start_time")) if "start_time" in exam_in else exam.start_time
    new_end_time = _parse_dt(exam_in.get("end_time")) if "end_time" in exam_in else exam.end_time
    new_room = exam_in.get("room_no") if "room_no" in exam_in else getattr(exam, "room_no", "Room 101")

    if new_start_time and new_end_time:
        if new_start_time >= new_end_time:
            raise HTTPException(status_code=400, detail="End time must be later than start time.")

    if new_room and new_exam_date and new_start_time and new_end_time:
        branch_to_check = exam_in.get("branch") or exam.branch
        await _check_room_conflict(new_room, new_exam_date, new_start_time, new_end_time, current_exam_id=str(exam.id), branch=branch_to_check)

    if "exam_name" in exam_in: exam.exam_name = exam_in["exam_name"]
    if "exam_type" in exam_in: exam.exam_type = exam_in["exam_type"]
    if "standard" in exam_in: exam.standard = exam_in["standard"]
    if "section" in exam_in: exam.section = exam_in["section"]
    if "batch" in exam_in: exam.batch = exam_in["batch"]
    if "branch" in exam_in: exam.branch = exam_in["branch"]
    if "subject" in exam_in: exam.subject = exam_in["subject"]
    if "topic_id" in exam_in: exam.topic_id = exam_in["topic_id"] or ""
    if "topic_name" in exam_in: exam.topic_name = exam_in["topic_name"] or ""
    if "teacher_name" in exam_in: exam.teacher_name = exam_in["teacher_name"] or ""
    if exam_in.get("notify_teacher_id") or exam_in.get("teacher_id"):
        from app.services.teacher_service import resolve_teacher
        new_t = await resolve_teacher(exam_in.get("notify_teacher_id") or exam_in.get("teacher_id"))
        if new_t:
            exam.teacher = new_t
    if "target_student_id" in exam_in: exam.target_student_id = exam_in["target_student_id"] or ""
    if "target_student_name" in exam_in: exam.target_student_name = exam_in["target_student_name"] or ""
    if new_exam_date: exam.exam_date = new_exam_date
    if new_start_time: exam.start_time = new_start_time
    if new_end_time: exam.end_time = new_end_time
    if "duration" in exam_in:
        exam.duration = exam_in["duration"]
    elif new_start_time and new_end_time:
        exam.duration = _calculate_duration(new_start_time, new_end_time)
    if new_room: exam.room_no = new_room
    if "max_marks" in exam_in: exam.max_marks = float(exam_in["max_marks"])
    if "passing_marks" in exam_in: exam.passing_marks = float(exam_in["passing_marks"])
    if "status" in exam_in: exam.status = exam_in["status"]

    await exam.save()
    await _sync_topic_test_link(exam)
    return await _format_exam(exam)

async def send_marks_notifications(user, req) -> dict:
    from app.services.notification_service import notification_service
    from app.models.audit_log import NotificationAuditLog
    from app.models.user import User
    from app.models.student import Student
    from bson import ObjectId

    try:
        exam = await Exam.get(ObjectId(req.exam_id))
    except Exception:
        exam = None
    if not exam:
        raise HTTPException(status_code=404, detail="Exam not found")

    all_marks = await Mark.find_all().to_list()
    exam_marks = [
        m for m in all_marks
        if (
            (
                (getattr(m.exam, "id", None) == exam.id) or
                (getattr(getattr(m.exam, "ref", None), "id", None) == exam.id)
            )
            and getattr(m, "status", "Published") != "Draft"
        )
    ]

    if not exam_marks:
        raise HTTPException(status_code=400, detail="No published marks recorded for this examination yet")

    results = []
    summary = {
        "total": 0,
        "sent": 0,
        "failed": 0,
        "unconfigured": 0,
        "missing_phone": 0
    }

    selected_student_ids = set(req.student_ids) if req.student_ids else None

    for mark in exam_marks:
        student_obj = None
        if isinstance(mark.student, Student):
            student_obj = mark.student
        elif getattr(mark, 'student', None) and getattr(mark.student, 'ref', None):
            student_obj = await Student.get(mark.student.ref.id)
        elif getattr(mark, 'student', None) and getattr(mark.student, 'id', None):
            student_obj = await Student.get(mark.student.id)

        if not student_obj:
            continue

        stu_id_str = str(student_obj.id)
        if selected_student_ids and (stu_id_str not in selected_student_ids and getattr(student_obj, "student_id", "") not in selected_student_ids):
            continue

        summary["total"] += 1

        student_name = ""
        if getattr(student_obj, "user", None):
            user_obj = student_obj.user if isinstance(student_obj.user, User) else await User.get(student_obj.user.ref.id)
            if user_obj:
                student_name = user_obj.full_name
        if not student_name:
            student_name = getattr(student_obj, "student_id", "Student")

        parent_name = getattr(student_obj, "parent_name", "") or "Parent"
        parent_mobile = getattr(student_obj, "parent_mobile", "") or getattr(student_obj, "mobile_number", "") or ""
        masked_mobile = notification_service.mask_phone(parent_mobile)

        max_marks = exam.max_marks if exam.max_marks > 0 else 100
        percentage = (mark.marks_obtained / max_marks) * 100

        grade = "F"
        if percentage >= 90: grade = "A+"
        elif percentage >= 80: grade = "A"
        elif percentage >= 70: grade = "B"
        elif percentage >= 60: grade = "C"
        elif percentage >= 50: grade = "D"
        else: grade = "F"

        roll_number = getattr(student_obj, "student_id", "") or ""
        remarks_val = getattr(mark, "remarks", "") or ""

        msg = notification_service.build_marks_message(
            student_name=student_name,
            marks_obtained=mark.marks_obtained,
            max_marks=max_marks,
            subject=req.subject or exam.subject,
            exam_name=exam.exam_name,
            percentage=percentage,
            roll_number=roll_number,
            grade=grade,
            remarks=remarks_val
        )

        if req.channel == "whatsapp":
            if notification_service.fast2sms_api_key:
                raw_exam_dt = getattr(exam, "date", None) or getattr(exam, "exam_date", None)
                exam_date_str = (
                    raw_exam_dt.strftime("%d %B %Y")
                    if hasattr(raw_exam_dt, "strftime")
                    else str(raw_exam_dt or "")
                ) or datetime.now().strftime("%d %B %Y")
                std_val = getattr(exam, "standard", None) or getattr(student_obj, "standard", None) or "Science"
                topic_val = getattr(exam, "topic", None) or getattr(exam, "exam_name", None) or (req.subject or exam.subject)
                target_nums = notification_service.collect_student_parent_numbers(student_obj) or ([parent_mobile] if parent_mobile else [])
                dispatch_result = await notification_service.send_test_marks_whatsapp(
                    numbers=target_nums,
                    standard=std_val,
                    student_name=student_name,
                    subject=req.subject or exam.subject,
                    topic_name=topic_val,
                    date_str=exam_date_str,
                    marks_obtained=mark.marks_obtained,
                    max_marks=max_marks,
                    branch=getattr(student_obj, "branch", None) or getattr(exam, "branch", None) or "",
                )
            else:
                dispatch_result = await notification_service.send_whatsapp(parent_mobile, msg)
        else:
            dispatch_result = await notification_service.send_sms(parent_mobile, msg)

        status_key = dispatch_result.get("status", "failed")
        if status_key in summary:
            summary[status_key] += 1
        else:
            summary["failed"] += 1

        audit_entry = NotificationAuditLog(
            teacher_id=str(user.id),
            teacher_name=getattr(user, "full_name", "") or getattr(user, "name", "Faculty"),
            student_id=stu_id_str,
            student_name=student_name,
            parent_name=parent_name,
            parent_mobile=parent_mobile,
            masked_mobile=masked_mobile,
            batch_name=req.batch or exam.batch,
            subject_name=req.subject or exam.subject,
            exam_id=str(exam.id),
            exam_name=exam.exam_name,
            marks_obtained=mark.marks_obtained,
            max_marks=max_marks,
            percentage=percentage,
            channel=req.channel,
            status=status_key,
            details=dispatch_result.get("message", "")
        )
        await audit_entry.insert()

        results.append({
            "student_id": stu_id_str,
            "student_name": student_name,
            "parent_name": parent_name,
            "parent_mobile": parent_mobile,
            "masked_mobile": masked_mobile,
            "marks_obtained": mark.marks_obtained,
            "max_marks": max_marks,
            "percentage": percentage,
            "status": status_key,
            "message": dispatch_result.get("message", "")
        })

    # Dispatch SMS alert and notification to the Teacher
    teacher_notification_info = None
    try:
        from app.models.teacher import Teacher
        teacher_obj = None
        if getattr(exam, 'teacher', None):
            if isinstance(exam.teacher, Teacher):
                teacher_obj = exam.teacher
            elif getattr(exam.teacher, 'ref', None):
                teacher_obj = await Teacher.get(exam.teacher.ref.id)
            elif getattr(exam.teacher, 'id', None):
                teacher_obj = await Teacher.get(exam.teacher.id)

        if not teacher_obj and user:
            teacher_obj = await Teacher.find_one({"user.id": user.id})
            if not teacher_obj and getattr(user, "id", None):
                teacher_obj = await Teacher.find_one({"user.$id": user.id})

        teacher_mobile = getattr(teacher_obj, "mobile_number", "") if teacher_obj else ""
        teacher_name = getattr(user, "full_name", "") or getattr(user, "name", "Faculty")
        if teacher_obj and getattr(teacher_obj, "user", None):
            try:
                t_user = teacher_obj.user if isinstance(teacher_obj.user, User) else await User.get(teacher_obj.user.ref.id)
                if t_user and t_user.full_name:
                    teacher_name = t_user.full_name
            except Exception:
                pass

        teacher_alert_msg = notification_service.build_teacher_marks_alert(
            teacher_name=teacher_name,
            exam_name=exam.exam_name,
            subject=req.subject or exam.subject,
            total_students=summary["total"],
            channel=req.channel
        )

        teacher_dispatch_result = None
        if teacher_mobile:
            teacher_dispatch_result = await notification_service.send_sms(teacher_mobile, teacher_alert_msg)
        else:
            teacher_dispatch_result = {
                "success": False,
                "status": "missing_phone",
                "message": "Teacher mobile number not registered"
            }

        masked_teacher_phone = notification_service.mask_phone(teacher_mobile)
        teacher_notification_info = {
            "teacher_name": teacher_name,
            "masked_mobile": masked_teacher_phone,
            "status": teacher_dispatch_result.get("status", "failed"),
            "message": teacher_dispatch_result.get("message", "")
        }

        # Log teacher SMS alert in audit logs
        audit_teacher = NotificationAuditLog(
            teacher_id=str(user.id),
            teacher_name=teacher_name,
            student_id="",
            student_name=f"[Teacher Alert: {teacher_name}]",
            parent_name="Faculty Notification",
            parent_mobile=teacher_mobile,
            masked_mobile=masked_teacher_phone,
            batch_name=req.batch or exam.batch,
            subject_name=req.subject or exam.subject,
            exam_id=str(exam.id),
            exam_name=exam.exam_name,
            marks_obtained=0.0,
            max_marks=0.0,
            percentage=0.0,
            channel="sms",
            status=teacher_dispatch_result.get("status", "failed"),
            details=f"Teacher copy: {teacher_dispatch_result.get('message', '')}"
        )
        await audit_teacher.insert()

        # In-app notice for TEACHER
        from app.models.notices import Notice
        teacher_notice = Notice(
            title=f"SMS Alert: Marks Dispatched for {exam.exam_name}",
            content=f"Marks notifications for {exam.exam_name} ({req.subject or exam.subject}) have been dispatched via {req.channel.upper()} to parents of {summary['total']} students. SMS confirmation sent to teacher mobile {masked_teacher_phone}.",
            target_audiences=["TEACHER", "ALL"],
            target_batches=[exam.batch] if exam.batch else [],
            category="Examinations & SMS Alerts",
            priority="High",
            created_by=user
        )
        await teacher_notice.insert()
    except Exception as e:
        print(f"Teacher alert dispatch skipped: {e}")

    return {
        "summary": summary,
        "channel": req.channel,
        "results": results,
        "teacher_notification": teacher_notification_info
    }

async def get_notification_logs(limit: int = 50) -> list[dict]:
    from app.models.audit_log import NotificationAuditLog
    logs = await NotificationAuditLog.find_all().sort("-created_at").limit(limit).to_list()
    return [
        {
            "id": str(log.id),
            "teacher_name": log.teacher_name,
            "student_name": log.student_name,
            "masked_mobile": log.masked_mobile,
            "exam_name": log.exam_name,
            "channel": log.channel,
            "status": log.status,
            "details": log.details,
            "created_at": log.created_at.strftime("%Y-%m-%d %H:%M") if log.created_at else ""
        }
        for log in logs
    ]

