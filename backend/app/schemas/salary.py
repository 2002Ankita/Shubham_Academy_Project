from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime

class InstallmentResponse(BaseModel):
    amount: float
    date: str
    transactionRef: str
    paymentMode: Optional[str] = "Online"
    cashPaidBy: Optional[str] = None
    cashReceivedBy: Optional[str] = None
    firmCode: Optional[str] = None
    firmName: Optional[str] = None
    branch: Optional[str] = None
    standard: Optional[str] = None
    batch: Optional[str] = None
    remarks: Optional[str] = ""

class SalaryPaymentResponse(BaseModel):
    id: str
    teacherId: str
    employeeId: str = ""
    teacherName: str
    subject: str
    branch: str = ""
    firmCode: str = ""
    firmName: str = ""
    standard: str = ""
    batch: str = ""
    remarks: str = ""
    month: str
    baseSalary: float
    workingHours: float
    hourlyRate: float = 500.0
    calculatedSalary: float = 0.0
    allowances: float
    deductions: float
    recovery: float = 0.0
    yearlySalary: float = 0.0
    accountType: str = "Academy"
    paymentMode: str = "NEFT"
    cashPaidBy: Optional[str] = None
    cashReceivedBy: Optional[str] = None
    netPayable: float
    amountPaid: float
    amountPending: float
    status: str
    disbursedDate: str
    transactionRef: str
    installments: List[InstallmentResponse] = []

class SalaryUpdateRequest(BaseModel):
    baseSalary: float
    allowances: float
    deductions: float
    netPayable: float
    hourlyRate: Optional[float] = None
    recovery: Optional[float] = None
    yearlySalary: Optional[float] = None
    accountType: Optional[str] = None
    paymentMode: Optional[str] = None
    workingHours: Optional[float] = None
    firmCode: Optional[str] = None
    firmName: Optional[str] = None
    branch: Optional[str] = None
    standard: Optional[str] = None
    batch: Optional[str] = None
    remarks: Optional[str] = None

class SalaryDisburseRequest(BaseModel):
    amount: Optional[float] = None
    paymentMode: Optional[str] = "Online"
    cashPaidBy: Optional[str] = None
    cashReceivedBy: Optional[str] = None
    accountType: Optional[str] = None
    firmCode: Optional[str] = None
    firmName: Optional[str] = None
    branch: Optional[str] = None
    standard: Optional[str] = None
    batch: Optional[str] = None
    paymentDate: Optional[datetime] = None
    transactionRef: Optional[str] = None
    remarks: Optional[str] = ""

class FirmTeacherSalaryCreate(BaseModel):
    teacherId: str
    firmCode: str
    branch: Optional[str] = None
    standard: Optional[str] = ""
    batch: Optional[str] = ""
    salaryMonth: str
    salaryAmount: float
    paymentDate: Optional[datetime] = None
    paymentMode: str = "Cash"
    cashPaidBy: Optional[str] = None
    cashReceivedBy: Optional[str] = None
    transactionRef: Optional[str] = ""
    remarks: Optional[str] = ""
