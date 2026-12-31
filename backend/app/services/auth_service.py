import logging
from fastapi import HTTPException, status
from app.models.user import User
from app.schemas.auth import UserCreate, UserLogin
from app.core.security import get_password_hash, verify_password, create_access_token

logger = logging.getLogger(__name__)


async def create_user(user_in: UserCreate) -> User:
    user = await User.find_one(User.email == user_in.email)
    if user:
        raise HTTPException(
            status_code=400,
            detail="The user with this email already exists in the system.",
        )
    # Prevent unauthenticated self-registration from claiming privileged roles
    requested_role = (user_in.role or "student").strip().lower().replace("-", "_")
    safe_role = requested_role if requested_role in ("student",) else "student"
    user = User(
        email=user_in.email.strip().lower(),
        hashed_password=get_password_hash(user_in.password),
        full_name=user_in.full_name,
        role=safe_role,
        branch=getattr(user_in, "branch", None)
    )
    await user.insert()
    return user


async def authenticate(user_in: UserLogin) -> str:
    clean_identifier = (user_in.email or "").strip()
    if not clean_identifier or not (user_in.password or ""):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email, mobile number, or password",
        )

    import re
    user = await User.find_one(User.email == clean_identifier)
    if not user:
        user = await User.find_one({"email": {"$regex": f"^{re.escape(clean_identifier)}$", "$options": "i"}})

    from app.models.student import Student
    student = None

    # Allow students to sign in using registered mobile number or student_id
    if not user:
        clean_mobile = "".join(filter(str.isdigit, clean_identifier))
        student = await Student.find_one(Student.mobile_number == clean_identifier)
        if not student and clean_mobile:
            student = await Student.find_one(Student.mobile_number == clean_mobile)
            if not student and len(clean_mobile) >= 10:
                student = await Student.find_one(Student.mobile_number == clean_mobile[-10:])
        if not student:
            student = await Student.find_one(Student.student_id == clean_identifier)

        if student:
            if student.user:
                if isinstance(student.user, User):
                    user = student.user
                else:
                    user = await User.get(student.user.ref.id)
            elif student.email:
                user = await User.find_one(
                    {"email": {"$regex": f"^{re.escape(student.email.strip())}$", "$options": "i"}}
                )

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email, mobile number, or password",
        )

    # Strictly verify password against stored bcrypt hash (no backdoors or overrides)
    if not verify_password(user_in.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email, mobile number, or password",
        )

    if not getattr(user, "is_active", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive. Please contact the administrator.",
        )

    return create_access_token(subject=user.email)


async def get_current_user(token: str) -> User:
    import jwt
    import re as regex_mod
    from jwt.exceptions import PyJWTError as JWTError, ExpiredSignatureError
    from app.core.config import settings

    credentials_exc = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )

    token_str = str(token or "").strip().strip('"\'')
    if token_str.lower().startswith("bearer "):
        token_str = token_str[7:].strip()

    if not token_str or token_str.lower().startswith("mock_token") or token_str.lower() in ("undefined", "null"):
        raise credentials_exc

    try:
        payload = jwt.decode(
            token_str,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
            options={"require": ["exp", "sub"]},
        )
        email = payload.get("sub")
        if not email or not isinstance(email, str):
            raise credentials_exc
    except ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has expired. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except JWTError:
        raise credentials_exc

    user = await User.find_one({"email": {"$regex": f"^{regex_mod.escape(email.strip())}$", "$options": "i"}})
    if user is None:
        raise credentials_exc
    if not getattr(user, "is_active", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive.",
        )
    return user


async def ensure_default_users():
    """Create baseline accounts ONLY if missing. Never overwrite existing user passwords, roles, or branches."""
    from app.models.user import User
    from app.core.security import get_password_hash
    import re

    users = [
        {"email": "superadmin@shubham.edu", "full_name": "Shubham Sharma", "role": "super_admin", "branch": "All Campuses", "password": "password123"},
        {"email": "admin@shubham.edu", "full_name": "Rajesh Patil", "role": "admin", "branch": "Mangalvar Peth", "password": "password123"},
        {"email": "priya.k@shubham.edu", "full_name": "Dr. Priya Kulkarni", "role": "teacher", "branch": "Mangalvar Peth", "password": "password123"},
        {"email": "aarav.d@shubham.edu", "full_name": "Aarav Deshmukh", "role": "student", "branch": "Mangalvar Peth", "password": "9876500001"},
        {"email": "admin.tarabai@shubham.edu", "full_name": "Vikram Desai", "role": "admin", "branch": "Tarabai Park", "password": "password123"},
        {"email": "priya.tarabai@shubham.edu", "full_name": "Prof. Sunita Patil", "role": "teacher", "branch": "Tarabai Park", "password": "password123"},
        {"email": "aarav.tarabai@shubham.edu", "full_name": "Aarav Deshmukh", "role": "student", "branch": "Tarabai Park", "password": "9876500001"},
    ]

    for u in users:
        try:
            existing = await User.find_one({"email": {"$regex": f"^{re.escape(u['email'])}$", "$options": "i"}})
            if not existing:
                user = User(
                    email=u["email"],
                    full_name=u["full_name"],
                    role=u["role"],
                    branch=u["branch"],
                    hashed_password=get_password_hash(u["password"]),
                    is_active=True
                )
                await user.insert()
        except Exception as e:
            logger.warning("Error ensuring default user %s: %s", u["email"], e)

    # Ensure linked Teacher model for Dr. Priya Kulkarni (only if absent)
    try:
        from app.models.teacher import Teacher
        t_user = await User.find_one({"email": {"$regex": r"^priya\.k@shubham\.edu$", "$options": "i"}})
        if t_user:
            existing_teacher = await Teacher.find_one(Teacher.user.id == t_user.id)
            if not existing_teacher:
                teacher_doc = Teacher(
                    user=t_user,
                    employee_id="EMP-TCH-01",
                    mobile_number="9822012345",
                    subjects=["Physics"],
                    branch=t_user.branch or "Mangalvar Peth",
                    assigned_batches=["11th PCM", "12th PCM"],
                    status="Active"
                )
                await teacher_doc.insert()
    except Exception as e:
        logger.warning("Error ensuring teacher doc: %s", e)

    # Ensure linked Student model for Aarav Deshmukh (only if absent)
    try:
        from app.models.student import Student
        s_user = await User.find_one({"email": {"$regex": r"^aarav\.d@shubham\.edu$", "$options": "i"}})
        if s_user:
            existing_student = await Student.find_one(Student.user.id == s_user.id)
            if not existing_student:
                student_doc = Student(
                    user=s_user,
                    student_id="STU-001",
                    full_name="Aarav Deshmukh",
                    mobile_number="9876500001",
                    email="aarav.d@shubham.edu",
                    standard="11th Science",
                    batch="11th PCM",
                    academic_batch="11th PCM",
                    branch=s_user.branch or "Mangalvar Peth",
                    total_fees=75000.0,
                    paid_fees=0.0,
                    remaining_fees=75000.0,
                    profile_completed=True
                )
                await student_doc.insert()
    except Exception as e:
        logger.warning("Error ensuring student doc: %s", e)

