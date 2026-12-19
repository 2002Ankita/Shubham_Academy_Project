from beanie import Document, Link
from datetime import datetime
from app.models.teacher import Teacher
from typing import Optional, List
from pydantic import BaseModel

class Installment(BaseModel):
    amount: float
    date: datetime
    transaction_ref: str
    payment_mode: Optional[str] = "Online"
    cash_paid_by: Optional[str] = None
    cash_received_by: Optional[str] = None
    firm_code: Optional[str] = None
    firm_name: Optional[str] = None
    assigned_firm_code: Optional[str] = None
    assigned_firm_name: Optional[str] = None
    branch: Optional[str] = None
    standard: Optional[str] = None
    batch: Optional[str] = None
    remarks: Optional[str] = ""

class SalaryPayment(Document):
    teacher: Link[Teacher]
    employee_id: Optional[str] = None
    month_name: str
    base_salary: float
    allowances: float = 0.0
    deductions: float = 0.0
    recovery: float = 0.0
    yearly_salary: Optional[float] = None
    account_type: str = "Academy"  # "Tutorial", "Coaching Classes", or "Academy"
    firm_code: Optional[str] = None
    firm_name: Optional[str] = None
    assigned_firm_code: Optional[str] = None
    assigned_firm_name: Optional[str] = None
    branch: Optional[str] = None
    standard: Optional[str] = None
    batch: Optional[str] = None
    payment_mode: str = "NEFT"     # "NEFT", "Online", or "Cash"
    cash_paid_by: Optional[str] = None
    cash_received_by: Optional[str] = None
    net_payable: float = 0.0
    amount_paid: float = 0.0
    amount_pending: float = 0.0
    working_hours: float = 0.0
    hourly_rate: float = 500.0
    status: str = "Processing"
    transaction_ref: str = "--"
    remarks: Optional[str] = ""
    disbursed_date: Optional[datetime] = None
    installments: List[Installment] = []

    class Settings:
        name = "salary_payments"
