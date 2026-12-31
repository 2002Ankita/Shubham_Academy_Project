# pyrefly: ignore [missing-import]
from beanie import Document, Link
from pydantic import Field
from datetime import datetime
from typing import Optional
from app.models.teacher import Teacher

class Material(Document):
    title: str
    standard: str
    subject: str
    file_type: str
    size: str
    size_bytes: Optional[int] = None
    filename: Optional[str] = None
    content_type: Optional[str] = "application/pdf"
    description: Optional[str] = None
    branch: Optional[str] = None
    storage_backend: str = "gridfs"  # "gridfs" (permanent) or legacy "local"
    file_id: Optional[str] = None    # MongoDB GridFS ObjectId (string)
    file_path: Optional[str] = None  # Legacy local disk path (optional)
    teacher: Optional[Link[Teacher]] = None
    teacher_name: Optional[str] = None
    upload_date: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "materials"
