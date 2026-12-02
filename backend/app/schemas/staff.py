from pydantic import BaseModel
from typing import Optional
from datetime import datetime


class StaffMemberCreate(BaseModel):
    staff_name: str
    employee_id: Optional[str] = None
    designation: str = "Office Staff"
    branch: str = "Tarabai Park"
    default_firm_code: Optional[str] = None
    mobile_number: Optional[str] = None
    monthly_salary: float = 15000.0
    status: Optional[str] = "Active"


class StaffMemberUpdate(BaseModel):
    staff_name: Optional[str] = None
    designation: Optional[str] = None
    branch: Optional[str] = None
    default_firm_code: Optional[str] = None
    mobile_number: Optional[str] = None
    monthly_salary: Optional[float] = None
    status: Optional[str] = None


class StaffMemberResponse(BaseModel):
    id: str
    staff_name: str
    employee_id: str
    designation: str
    branch: str
    default_firm_code: Optional[str] = None
    default_firm_name: Optional[str] = None
    mobile_number: Optional[str] = None
    monthly_salary: float = 0.0
    status: str = "Active"
    joining_date: Optional[str] = None


class StaffSalaryPaymentCreate(BaseModel):
    staff_id: Optional[str] = None
    staff_name: Optional[str] = None
    employee_id: Optional[str] = None
    designation: Optional[str] = "Office Staff"
    branch: Optional[str] = None
    firm_code: str
    firm_name: Optional[str] = None
    salary_month: str
    salary_amount: float
    payment_date: Optional[datetime] = None
    payment_mode: str = "Cash"  # "Cash" or "Online"
    transaction_ref: Optional[str] = ""
    remarks: Optional[str] = ""


class StaffSalaryPaymentResponse(BaseModel):
    id: str
    staff_id: Optional[str] = None
    staff_name: str
    employee_id: str
    designation: str
    branch: str
    firm_code: str
    firm_name: str
    salary_month: str
    salary_amount: float
    payment_date: str
    payment_mode: str
    transaction_ref: str
    remarks: str
    created_by: Optional[str] = None
