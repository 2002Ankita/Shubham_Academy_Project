from pymongo import AsyncMongoClient
from beanie import init_beanie
from app.core.config import settings

_mongo_client = None


async def init_db():
    global _mongo_client
    client_kwargs = {"serverSelectionTimeoutMS": 10000}
    if settings.MONGODB_URL.startswith("mongodb+srv://"):
        try:
            import certifi
            client_kwargs["tlsCAFile"] = certifi.where()
        except ImportError:
            pass
    _mongo_client = AsyncMongoClient(settings.MONGODB_URL, **client_kwargs)
    database = _mongo_client[settings.DATABASE_NAME]
    
    from app.models.user import User
    from app.models.student import Student
    from app.models.teacher import Teacher
    from app.models.attendance import Attendance
    from app.models.fees import FeeStructure, FeePayment, BranchUpiScanner, OfflineFeeRequest, BooksFeePayment
    from app.models.marks import Exam, Mark
    from app.models.notices import Notice
    from app.models.salary import SalaryPayment
    from app.models.material import Material
    from app.models.leave_request import LeaveRequest
    from app.models.inventory import InventoryItem, InventoryDelivery
    from app.models.batch import Batch
    from app.models.reminders import ReminderSettings, ReminderHistory
    from app.models.discount import DiscountApproval
    from app.models.audit_log import NotificationAuditLog
    from app.models.daily_activity import DailyActivity, LectureSchedule
    from app.models.topic_duration import TopicDuration
    
    from app.models.admission import Admission
    from app.models.branch_account import BranchAccount
    from app.models.passout_student import PassoutStudent
    from app.models.staff import StaffMember, StaffSalaryPayment
    
    # We will add our models to the document_models list later as we create them
    await init_beanie(
        database=database, 
        document_models=[
            User, Student, Admission, PassoutStudent, Teacher, Attendance, FeeStructure, FeePayment, BooksFeePayment, BranchUpiScanner, OfflineFeeRequest, Exam, Mark, Notice, SalaryPayment, Material, LeaveRequest, InventoryItem, InventoryDelivery, Batch, ReminderSettings, ReminderHistory, DiscountApproval, NotificationAuditLog, DailyActivity, LectureSchedule, TopicDuration, BranchAccount, StaffMember, StaffSalaryPayment
        ]
    )


async def ping_db() -> str:
    """Return non-sensitive MongoDB connectivity state for /health checks."""
    if _mongo_client is None:
        return "disconnected"
    try:
        await _mongo_client.admin.command("ping")
        return "connected"
    except Exception:
        return "disconnected"


def get_gridfs_bucket(bucket_name: str = "study_materials"):
    """Return an AsyncGridFSBucket backed by the active MongoDB connection."""
    from gridfs.asynchronous import AsyncGridFSBucket
    if _mongo_client is None:
        raise RuntimeError("MongoDB client is not initialized.")
    return AsyncGridFSBucket(_mongo_client[settings.DATABASE_NAME], bucket_name=bucket_name)


def get_database():
    """Return the active async MongoDB database handle."""
    if _mongo_client is None:
        raise RuntimeError("MongoDB client is not initialized.")
    return _mongo_client[settings.DATABASE_NAME]
