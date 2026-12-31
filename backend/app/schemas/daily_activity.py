from pydantic import BaseModel, Field
from typing import Optional, List, Dict
from datetime import datetime


class DailyActivityBase(BaseModel):
    activity: Optional[str] = "Classroom Lecture & Theory"
    subject: Optional[str] = None
    batch: Optional[str] = None
    branch: Optional[str] = None
    chapter: Optional[str] = None
    target_date: Optional[str] = None
    standard: Optional[str] = None
    topic_taught: Optional[str] = None
    time_slot: Optional[str] = None
    hours: Optional[float] = 1.0
    periods: Optional[int] = 1
    total_planned_periods: Optional[int] = None
    status: Optional[str] = "Completed"
    frequency: Optional[str] = "Daily"
    remarks: Optional[str] = None
    teacher_name: Optional[str] = None
    teacher_id: Optional[str] = None
    activity_date: Optional[str] = None


class DailyActivityCreate(DailyActivityBase):
    pass


class DailyActivityUpdate(BaseModel):
    activity: Optional[str] = None
    subject: Optional[str] = None
    batch: Optional[str] = None
    branch: Optional[str] = None
    chapter: Optional[str] = None
    target_date: Optional[str] = None
    standard: Optional[str] = None
    topic_taught: Optional[str] = None
    time_slot: Optional[str] = None
    hours: Optional[float] = None
    periods: Optional[int] = None
    total_planned_periods: Optional[int] = None
    status: Optional[str] = None
    frequency: Optional[str] = None
    remarks: Optional[str] = None
    teacher_name: Optional[str] = None
    teacher_id: Optional[str] = None
    activity_date: Optional[str] = None


class DailyActivityResponse(DailyActivityBase):
    id: str


class LectureSlotSchema(BaseModel):
    lecture_number: int = Field(..., ge=1)
    start_time: str
    end_time: str
    lecturer_name: str
    lecturer_id: Optional[str] = None
    subject: Optional[str] = None
    topic: Optional[str] = None


class LectureScheduleCreate(BaseModel):
    title: Optional[str] = None
    branch: str
    shift: Optional[str] = None
    standard: Optional[str] = None
    batch: Optional[str] = None
    from_date: str
    to_date: str
    days: Optional[List[str]] = None
    lectures: List[LectureSlotSchema] = Field(..., min_length=1)
    date_overrides: Optional[Dict[str, List[LectureSlotSchema]]] = None
    status: Optional[str] = "Active"
    remarks: Optional[str] = None


class LectureScheduleUpdate(BaseModel):
    title: Optional[str] = None
    branch: Optional[str] = None
    shift: Optional[str] = None
    standard: Optional[str] = None
    batch: Optional[str] = None
    from_date: Optional[str] = None
    to_date: Optional[str] = None
    days: Optional[List[str]] = None
    lectures: Optional[List[LectureSlotSchema]] = None
    date_overrides: Optional[Dict[str, List[LectureSlotSchema]]] = None
    status: Optional[str] = None
    remarks: Optional[str] = None


class DateOverrideRequest(BaseModel):
    date: str  # YYYY-MM-DD
    lectures: List[LectureSlotSchema] = Field(..., min_length=1)
    remarks: Optional[str] = None


class LectureScheduleResponse(BaseModel):
    id: str
    title: Optional[str] = None
    branch: str
    shift: Optional[str] = None
    standard: Optional[str] = None
    batch: Optional[str] = None
    from_date: str
    to_date: str
    days: Optional[List[str]] = Field(default_factory=list)
    lectures: List[LectureSlotSchema] = []
    date_overrides: Dict[str, List[LectureSlotSchema]] = Field(default_factory=dict)
    status: Optional[str] = "Active"
    remarks: Optional[str] = None
    created_by: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

