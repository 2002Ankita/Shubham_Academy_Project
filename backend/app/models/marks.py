from beanie import Document, Link
from datetime import datetime
from typing import Optional
from app.models.teacher import Teacher
from app.models.student import Student

class Exam(Document):
    exam_name: str
    exam_type: str = "Regular"
    standard: str = "12th Science"
    section: str = ""
    batch: str = "11th pcm tarabai park"
    branch: str = "Tarabai Park"
    subject: str
    topic_id: Optional[str] = ""
    topic_name: Optional[str] = ""
    exam_date: datetime
    start_time: datetime
    end_time: datetime
    duration: str = "2 Hours"
    room_no: str = "Room 101"
    max_marks: float = 100.0
    passing_marks: float = 35.0
    teacher: Link[Teacher]
    teacher_name: Optional[str] = ""
    target_student_id: Optional[str] = ""
    target_student_name: Optional[str] = ""
    whatsapp_status: Optional[str] = "Pending"
    whatsapp_sent_count: int = 0
    whatsapp_attempted_count: int = 0
    whatsapp_last_error: Optional[str] = None
    sms_status: Optional[str] = "Pending"
    status: str = "Scheduled"
    created_at: datetime = datetime.utcnow()

    class Settings:
        name = "exams"

class Mark(Document):
    student: Link[Student]
    exam: Link[Exam]
    marks_obtained: float
    remarks: str = ""
    status: str = "Published"
    created_at: datetime = datetime.utcnow()

    class Settings:
        name = "marks"
