from beanie import Document, Indexed
from typing import Optional, Annotated
from datetime import datetime
from pydantic import Field


class StaffMember(Document):
    """Non-teaching staff member directory."""
    staff_name: str
    employee_id: Annotated[str, Indexed(unique=True)]
    designation: str = "Office Staff"
    branch: str = "Tarabai Park"
    default_firm_code: Optional[str] = None
    default_firm_name: Optional[str] = None
    mobile_number: Optional[str] = None
    monthly_salary: float = 15000.0
    status: str = "Active"
    joining_date: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "staff_members"


class StaffSalaryPayment(Document):
    """Individual firm-wise salary disbursement transaction for non-teaching staff."""
    staff_id: Optional[str] = None
    staff_name: str
    employee_id: str
    designation: str = "Office Staff"
    branch: str
    firm_code: str
    firm_name: str
    salary_month: str
    salary_amount: float
    payment_date: datetime = Field(default_factory=datetime.utcnow)
    payment_mode: str = "Cash"  # "Cash" or "Online"
    payment_status: str = "SUCCESS"  # "SUCCESS", "REVERSED", "CANCELLED"
    transaction_type: str = "STAFF_SALARY"  # "STAFF_SALARY", "REVERSAL"
    transaction_ref: str = "--"
    remarks: str = ""
    created_by: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "staff_salary_payments"
