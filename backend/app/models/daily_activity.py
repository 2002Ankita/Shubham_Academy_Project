from beanie import Document
from pydantic import BaseModel, Field
from typing import Optional, List, Dict
from datetime import datetime


class DailyActivity(Document):
    activity: Optional[str] = "Classroom Lecture & Theory"
    subject: Optional[str] = None
    batch: Optional[str] = None
    branch: Optional[str] = None
    chapter: Optional[str] = None
    target_date: Optional[str] = None
    standard: Optional[str] = None
    topic_taught: Optional[str] = None
    time_slot: Optional[str] = None
    hours: float = 1.0
    periods: int = 1
    total_planned_periods: Optional[int] = None
    status: Optional[str] = "Completed"
    frequency: Optional[str] = "Daily"
    remarks: Optional[str] = None
    teacher_name: Optional[str] = None
    teacher_id: Optional[str] = None
    activity_date: Optional[str] = None
    created_at: datetime = datetime.utcnow()
    updated_at: datetime = datetime.utcnow()

    class Settings:
        name = "daily_activities"


class LectureSlot(BaseModel):
    lecture_number: int
    start_time: str
    end_time: str
    lecturer_name: str
    lecturer_id: Optional[str] = None
    subject: Optional[str] = None
    topic: Optional[str] = None


class LectureSchedule(Document):
    title: Optional[str] = None
    branch: str
    shift: Optional[str] = None  # "Morning" or "Afternoon" for Mangalvar Peth; None otherwise
    standard: Optional[str] = None
    batch: Optional[str] = None
    from_date: str  # YYYY-MM-DD
    to_date: str    # YYYY-MM-DD
    days: Optional[List[str]] = Field(default_factory=list)  # e.g. ["Monday", "Wednesday", "Friday"]
    lectures: List[LectureSlot] = Field(default_factory=list)
    date_overrides: Dict[str, List[LectureSlot]] = Field(default_factory=dict)  # { "YYYY-MM-DD": [LectureSlot, ...] }
    status: Optional[str] = "Active"
    remarks: Optional[str] = None
    created_by: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "lecture_schedules"

