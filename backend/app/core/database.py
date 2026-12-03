from motor.motor_asyncio import AsyncIOMotorClient
from beanie import init_beanie
from app.core.config import settings

async def init_db():
    client = AsyncIOMotorClient(settings.MONGODB_URL)
    database = client[settings.DATABASE_NAME]
    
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
