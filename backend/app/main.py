from fastapi import FastAPI
from contextlib import asynccontextmanager
from app.core.config import settings
from app.core.database import init_db, ping_db

@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    try:
        from app.services.auth_service import ensure_default_users
        await ensure_default_users()
    except Exception:
        pass
    try:
        from app.services.inventory_service import ensure_default_books
        await ensure_default_books()
    except Exception:
        pass
    try:
        from app.services.student_service import normalize_all_students
        await normalize_all_students()
    except Exception:
        pass
    try:
        from app.routers.leave_requests import ensure_default_leave_requests
        await ensure_default_leave_requests()
    except Exception:
        pass
    from app.core.scheduler import start_scheduler, shutdown_scheduler
    start_scheduler()
    yield
    shutdown_scheduler()

app = FastAPI(
    title=settings.PROJECT_NAME,
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    lifespan=lifespan
)

from fastapi.middleware.cors import CORSMiddleware

origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5174",
    "http://127.0.0.1:5174",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
]
if settings.ALLOWED_ORIGINS:
    for origin in settings.ALLOWED_ORIGINS.split(","):
        cleaned = origin.strip().rstrip("/")
        if cleaned and cleaned not in origins:
            origins.append(cleaned)

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=settings.ALLOWED_ORIGIN_REGEX or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],
)

import logging
from fastapi import Request
from fastapi.responses import JSONResponse

_logger = logging.getLogger(__name__)

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    _logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal server error occurred. Please try again later."}
    )

from app.routers import (
    auth, students, teachers, attendance, marks, exams, fees, salary, notices,
    reports, materials, leave_requests, inventory, batches, reminders,
    daily_activities, topic_durations, accounts, passout_students, staff
)
app.include_router(auth.router, prefix=settings.API_V1_STR)
app.include_router(students.router, prefix=settings.API_V1_STR)
app.include_router(teachers.router, prefix=settings.API_V1_STR)
app.include_router(attendance.router, prefix=settings.API_V1_STR)
app.include_router(marks.router, prefix=settings.API_V1_STR)
app.include_router(exams.router, prefix=settings.API_V1_STR)
app.include_router(fees.router, prefix=settings.API_V1_STR)
app.include_router(salary.router, prefix=settings.API_V1_STR)
app.include_router(staff.router, prefix=settings.API_V1_STR)
app.include_router(accounts.router, prefix=settings.API_V1_STR)
app.include_router(notices.router, prefix=settings.API_V1_STR)
app.include_router(reports.router, prefix=settings.API_V1_STR)
app.include_router(materials.router, prefix=settings.API_V1_STR)
app.include_router(leave_requests.router, prefix=settings.API_V1_STR)
app.include_router(inventory.router, prefix=settings.API_V1_STR)
app.include_router(batches.router, prefix=settings.API_V1_STR)
app.include_router(reminders.router, prefix=settings.API_V1_STR)
app.include_router(daily_activities.router, prefix=settings.API_V1_STR)
app.include_router(topic_durations.router, prefix=settings.API_V1_STR)
app.include_router(passout_students.router, prefix=settings.API_V1_STR)
@app.get("/")
async def root():
    return {"message": "Welcome to Shubham Academy Management System API"}


@app.get("/health")
@app.get(f"{settings.API_V1_STR}/health")
async def health_check():
    db_status = await ping_db()
    return {
        "status": "ok",
        "service": settings.PROJECT_NAME,
        "database": db_status,
    }
