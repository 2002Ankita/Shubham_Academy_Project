from typing import Optional, List
from app.models.notices import Notice
from app.models.user import User
from app.schemas.notices import NoticeCreate

async def create_notice(notice_in: NoticeCreate, current_user: User) -> Notice:
    notice = Notice(
        title=notice_in.title,
        content=notice_in.content,
        target_audiences=notice_in.target_audiences,
        target_batches=notice_in.target_batches or [],
        category=notice_in.category or "General",
        priority=notice_in.priority or "Normal",
        branch=notice_in.branch,
        batch=notice_in.batch,
        standard=notice_in.standard,
        created_by=current_user
    )
    await notice.insert()
    return notice

async def get_notices(
    branch: Optional[str] = None,
    batch: Optional[str] = None,
    audience: Optional[str] = None,
    current_user: Optional[User] = None
) -> list[dict]:
    notices = await Notice.find_all().sort("-created_at").to_list()
    res = []
    
    user_role = (getattr(current_user, "role", "") or "").lower().replace("-", "_")
    is_super = user_role in ["super_admin", "superadmin"]
    user_branch = getattr(current_user, "branch", None)
    user_batch = None
    user_std = None

    if user_role == "student" and current_user:
        try:
            from app.models.student import Student
            stu = await Student.find_one(Student.user.id == current_user.id)
            if not stu and getattr(current_user, "email", None):
                stu = await Student.find_one(Student.email == current_user.email)
            if stu:
                user_branch = getattr(stu, "branch", None) or user_branch
                user_batch = getattr(stu, "academic_batch", None) or getattr(stu, "batch", None)
                user_std = getattr(stu, "standard", None)
        except Exception as e:
            print("Error resolving student details in notice_service:", e)

    for n in notices:
        n_aud_list = [str(a).lower() for a in (getattr(n, "target_audiences", []) or [])]
        n_aud_str = " ".join(n_aud_list).lower()
        n_branch = getattr(n, "branch", None)
        n_batch = getattr(n, "batch", None)
        n_std = getattr(n, "standard", None)
        n_target_batches = [str(b).lower() for b in (getattr(n, "target_batches", []) or [])]

        # For student role: exclude faculty-only notices
        if user_role == "student":
            if any("teacher" in a and "student" not in a and "all" not in a for a in n_aud_list):
                continue

        # Branch filtering
        target_branch = branch or (user_branch if not is_super else None)
        if target_branch and target_branch.upper() not in ["ALL", "ALL CAMPUSES", "BOTH"]:
            tb_low = target_branch.lower()
            if n_branch and n_branch.upper() not in ["ALL", "ALL CAMPUSES", "BOTH", "BOTH BRANCHES"]:
                nb_low = n_branch.lower()
                if "tarabai" in tb_low and "mangal" in nb_low:
                    continue
                if "mangal" in tb_low and "tarabai" in nb_low:
                    continue
            if "tarabai" in tb_low and ("mangalvar" in n_aud_str or "mangalwar" in n_aud_str) and "tarabai" not in n_aud_str and "all branches" not in n_aud_str:
                continue
            if "mangal" in tb_low and "tarabai" in n_aud_str and "mangal" not in n_aud_str and "all branches" not in n_aud_str:
                continue

        # Batch filtering for students
        target_batch = batch or (user_batch if user_role == "student" else None)
        if target_batch and target_batch.upper() not in ["ALL", "ALL BATCHES"]:
            tb_low = target_batch.lower()
            is_12th = "12" in tb_low or (user_std and "12" in str(user_std).lower())
            
            # Standard level check (11th vs 12th)
            if is_12th:
                # If notice is strictly for 11th and not universal/both
                if ("11th" in n_aud_str or (n_std and "11" in str(n_std))) and "12" not in n_aud_str and "all students" not in n_aud_str and "all branches" not in n_aud_str and "all batches" not in n_aud_str:
                    continue
            else:
                # If notice is strictly for 12th and not universal/both
                if ("12th" in n_aud_str or (n_std and "12" in str(n_std))) and "11" not in n_aud_str and "all students" not in n_aud_str and "all branches" not in n_aud_str and "all batches" not in n_aud_str:
                    continue

            # Stream batch check if notice targets a specific stream (pcm, pcb, pcmb)
            if "pcmb" in tb_low:
                # Student is PCMB, matching pcmb or general science
                pass
            elif "pcb" in tb_low:
                if "11th pcm" in n_aud_str or "12th pcm" in n_aud_str:
                    if "pcb" not in n_aud_str and "all batches" not in n_aud_str:
                        continue
            elif "pcm" in tb_low:
                if "11th pcb" in n_aud_str or "12th pcb" in n_aud_str:
                    if "pcm" not in n_aud_str and "all batches" not in n_aud_str:
                        continue

            # Direct match check if explicit target_batches provided
            if n_target_batches:
                batch_matched = any(tb in tb_low or tb_low in tb for tb in n_target_batches)
                if not batch_matched and "all" not in n_target_batches:
                    continue

        # Target audience filtering
        if audience and audience.upper() != "ALL":
            audiences = [a.upper() for a in (getattr(n, "target_audiences", []) or [])]
            if "ALL" not in audiences and audience.upper() not in audiences:
                continue

        d = n.dict()
        if n.created_by:
            try:
                user = await User.get(n.created_by.ref.id)
                d["created_by"] = {"full_name": user.full_name, "email": user.email} if user else None
            except Exception:
                d["created_by"] = None
        d["id"] = str(n.id)
        d["branch"] = getattr(n, "branch", None)
        d["batch"] = getattr(n, "batch", None)
        d["standard"] = getattr(n, "standard", None)
        res.append(d)
    return res

async def delete_notice(id: str):
    from bson.errors import InvalidId
    from bson import ObjectId
    try:
        notice = await Notice.get(ObjectId(id))
        if notice:
            await notice.delete()
    except InvalidId:
        pass
