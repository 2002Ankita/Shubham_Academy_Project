"""
Canonical Firm Configuration for Shubham Academy Financial Management.

Four distinct legal/financial firms operate across two campuses:
A. Mangalwar Peth Branch:
   1. Shubham Tutorial (Morning Batch)       - 11th & 12th | PCM, PCB, PCMB
   2. Shubham Academy (Afternoon Batch)      - 11th & 12th | PCM, PCB, PCMB
B. Tarabai Park Branch:
   3. Shubham Coaching Classes               - 11th        | PCM, PCB, PCMB
   4. Shubham Academy                        - 12th        | PCM, PCB, PCMB
"""

from datetime import datetime, timezone, timedelta
from decimal import Decimal, ROUND_HALF_UP
from typing import Optional, Dict, Any, List, Tuple
import calendar

IST_TZ = timezone(timedelta(hours=5, minutes=30))


def to_ist_naive(dt: Optional[datetime]) -> Optional[datetime]:
    """Convert a UTC-stored or timezone-aware datetime to naive Asia/Kolkata (IST)."""
    if not dt or not isinstance(dt, datetime):
        return None
    if dt.tzinfo is not None:
        return dt.astimezone(IST_TZ).replace(tzinfo=None)
    # MongoDB / datetime.utcnow() stores naive UTC datetimes
    return dt.replace(tzinfo=timezone.utc).astimezone(IST_TZ).replace(tzinfo=None)


def money_dec(val: Any) -> Decimal:
    """Convert numeric input to exact 2-decimal Decimal to avoid floating-point errors."""
    if val is None or val == "":
        return Decimal("0.00")
    try:
        return Decimal(str(val)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    except Exception:
        return Decimal("0.00")


def money_float(val: Any) -> float:
    return float(money_dec(val))

FIRMS: List[Dict[str, Any]] = [
    {
        "firm_code": "SHUBHAM_TUTORIAL_MP",
        "firm_name": "Shubham Tutorial",
        "display_name": "Shubham Tutorial (Mangalwar Peth)",
        "branch": "Mangalvar Peth",
        "branch_aliases": ["mangalvar peth", "mangalwar peth", "mp"],
        "timing": "Morning Batch",
        "standards": ["11th", "12th"],
        "batches": ["PCM", "PCB", "PCMB"],
        "sheet_name": "Shubham Tutorial",
        "column_header": "Shubham Tutorial",
        "full_title": "Shubham Tutorial – Mangalwar Peth Branch",
    },
    {
        "firm_code": "SHUBHAM_ACADEMY_MP",
        "firm_name": "Shubham Academy",
        "display_name": "Shubham Academy (Mangalwar Peth)",
        "branch": "Mangalvar Peth",
        "branch_aliases": ["mangalvar peth", "mangalwar peth", "mp"],
        "timing": "Afternoon Batch",
        "standards": ["11th", "12th"],
        "batches": ["PCM", "PCB", "PCMB"],
        "sheet_name": "Shubham Academy (Mangalwar)",
        "column_header": "Shubham Academy (Mangalwar Peth)",
        "full_title": "Shubham Academy – Mangalwar Peth Branch",
    },
    {
        "firm_code": "SHUBHAM_COACHING_TP",
        "firm_name": "Shubham Coaching Classes",
        "display_name": "Shubham Coaching Classes (Tarabai Park)",
        "branch": "Tarabai Park",
        "branch_aliases": ["tarabai park", "tp"],
        "timing": "Regular",
        "standards": ["11th"],
        "batches": ["PCM", "PCB", "PCMB"],
        "sheet_name": "Shubham Coaching Classes",
        "column_header": "Shubham Coaching Classes",
        "full_title": "Shubham Coaching Classes – Tarabai Park Branch",
    },
    {
        "firm_code": "SHUBHAM_ACADEMY_TP",
        "firm_name": "Shubham Academy",
        "display_name": "Shubham Academy (Tarabai Park)",
        "branch": "Tarabai Park",
        "branch_aliases": ["tarabai park", "tp"],
        "timing": "Regular",
        "standards": ["12th"],
        "batches": ["PCM", "PCB", "PCMB"],
        "sheet_name": "Shubham Academy (Tarabai)",
        "column_header": "Shubham Academy (Tarabai Park)",
        "full_title": "Shubham Academy – Tarabai Park Branch",
    },
]

FIRM_BY_CODE: Dict[str, Dict[str, Any]] = {f["firm_code"]: f for f in FIRMS}
VALID_FIRM_CODES = set(FIRM_BY_CODE.keys())


def normalize_branch_canonical(raw_branch: Optional[str]) -> Optional[str]:
    if not raw_branch:
        return None
    b = str(raw_branch).strip().lower()
    if "mangal" in b or b == "mp":
        return "Mangalvar Peth"
    if "tarabai" in b or b == "tp":
        return "Tarabai Park"
    return raw_branch.strip()


def normalize_standard_short(raw_std: Optional[str], fallback_batch: str = "") -> str:
    rs = str(raw_std or "").lower()
    if "11" in rs and "12" not in rs:
        return "11th"
    if "12" in rs and "11" not in rs:
        return "12th"
    combined = f"{rs} {str(fallback_batch or '').lower()}"
    if "12" in combined:
        return "12th"
    if "11" in combined:
        return "11th"
    return (raw_std or "").strip()


def normalize_stream_batch(raw_batch: Optional[str]) -> str:
    b = str(raw_batch or "").lower()
    if "pcmb" in b or ("math" in b and "bio" in b):
        return "PCMB"
    if "pcb" in b or "bio" in b:
        return "PCB"
    if "pcm" in b or "math" in b:
        return "PCM"
    return (raw_batch or "General").strip()


def normalize_payment_category(raw_mode: Optional[str], strict: bool = False) -> str:
    """Distinguish cleanly between Cash, Online, and Unknown payment modes."""
    if raw_mode is None or str(raw_mode).strip() == "":
        return "Unknown" if strict else "Cash"
    m = str(raw_mode).strip().lower()
    if any(k in m for k in ("cash", "counter", "hand")):
        return "Cash"
    if any(k in m for k in ("upi", "neft", "rtgs", "imps", "bank", "online", "card", "debit", "credit", "gpay", "phonepe", "paytm", "razorpay", "netbanking", "net banking", "cheque", "check", "dd")):
        return "Online"
    return "Unknown" if strict else "Online"


def classify_tx_status(raw_status: Optional[str]) -> str:
    """Classify transaction status: 'SUCCESS', 'REFUND', 'REVERSED', 'CANCELLED', or 'PENDING'."""
    s = str(raw_status or "SUCCESS").strip().upper()
    if s in ("REFUND", "REFUNDED"):
        return "REFUND"
    if s in ("REVERSED", "REVERSAL"):
        return "REVERSED"
    if s in ("CANCELLED", "CANCELED", "VOID", "FAILED", "REJECTED"):
        return "CANCELLED"
    if s in ("PENDING", "PROCESSING", "DRAFT"):
        return "PENDING"
    return "SUCCESS"


def get_firm(firm_code: Optional[str]) -> Optional[Dict[str, Any]]:
    if not firm_code:
        return None
    return FIRM_BY_CODE.get(str(firm_code).strip().upper())


def derive_canonical_firm(
    branch: Optional[str],
    standard: Optional[str] = None,
    session: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """
    Derive the strict canonical firm from Branch + Standard/Session:
      - Mangalwar Peth Morning   -> SHUBHAM_TUTORIAL_MP
      - Mangalwar Peth Afternoon -> SHUBHAM_ACADEMY_MP
      - Tarabai Park 11th        -> SHUBHAM_COACHING_TP
      - Tarabai Park 12th        -> SHUBHAM_ACADEMY_TP
    """
    br = normalize_branch_canonical(branch)
    std_short = normalize_standard_short(standard)
    sess_low = str(session or "").strip().lower()
    if br == "Mangalvar Peth":
        if "after" in sess_low or "evening" in sess_low or "pm" in sess_low:
            return FIRM_BY_CODE["SHUBHAM_ACADEMY_MP"]
        return FIRM_BY_CODE["SHUBHAM_TUTORIAL_MP"]
    if br == "Tarabai Park":
        if std_short == "11th":
            return FIRM_BY_CODE["SHUBHAM_COACHING_TP"]
        if std_short == "12th":
            return FIRM_BY_CODE["SHUBHAM_ACADEMY_TP"]
        return FIRM_BY_CODE["SHUBHAM_COACHING_TP"]
    return None


def resolve_firm(
    firm_code: Optional[str] = None,
    firm_name: Optional[str] = None,
    branch: Optional[str] = None,
    standard: Optional[str] = None,
    session: Optional[str] = None,
    account_type: Optional[str] = None,
    allow_fallback: bool = False,
) -> Optional[Dict[str, Any]]:
    """
    Resolve one of the 4 canonical firms cleanly.
    - Exact firm_code lookup takes top priority.
    - Otherwise matches firm_name + branch strictly so Shubham Academy (MP)
      and Shubham Academy (TP) NEVER collide.
    - If allow_fallback=True (for legacy historical records lacking firm_code),
      infers firm using branch + standard/session/account_type.
    """
    if firm_code:
        found = get_firm(firm_code)
        if found:
            return found

    fn_low = str(firm_name or "").strip().lower()
    br_canon = normalize_branch_canonical(branch)
    std_short = normalize_standard_short(standard)
    sess_low = str(session or "").strip().lower()
    acc_low = str(account_type or "").strip().lower()

    if fn_low:
        # Check if display_name or combined string already embeds branch
        if "tutorial" in fn_low:
            return FIRM_BY_CODE["SHUBHAM_TUTORIAL_MP"]
        if "coaching" in fn_low:
            return FIRM_BY_CODE["SHUBHAM_COACHING_TP"]
        if "academy" in fn_low:
            if "mangal" in fn_low or br_canon == "Mangalvar Peth":
                return FIRM_BY_CODE["SHUBHAM_ACADEMY_MP"]
            if "tarabai" in fn_low or br_canon == "Tarabai Park":
                return FIRM_BY_CODE["SHUBHAM_ACADEMY_TP"]

    if not allow_fallback:
        return None

    # Legacy fallback for historical records without firm_code
    if br_canon == "Mangalvar Peth":
        if "tutorial" in acc_low or "morning" in sess_low:
            return FIRM_BY_CODE["SHUBHAM_TUTORIAL_MP"]
        if "academy" in acc_low or "afternoon" in sess_low:
            return FIRM_BY_CODE["SHUBHAM_ACADEMY_MP"]
        return FIRM_BY_CODE["SHUBHAM_TUTORIAL_MP"]

    if br_canon == "Tarabai Park":
        if "coaching" in acc_low or std_short == "11th":
            return FIRM_BY_CODE["SHUBHAM_COACHING_TP"]
        return FIRM_BY_CODE["SHUBHAM_ACADEMY_TP"]

    if "tutorial" in acc_low:
        return FIRM_BY_CODE["SHUBHAM_TUTORIAL_MP"]
    if "coaching" in acc_low:
        return FIRM_BY_CODE["SHUBHAM_COACHING_TP"]
    if std_short == "11th":
        return FIRM_BY_CODE["SHUBHAM_COACHING_TP"]
    return FIRM_BY_CODE["SHUBHAM_ACADEMY_TP"]


def parse_period_bounds(
    report_period: str = "monthly",
    month: Optional[str] = None,
    year: Optional[int] = None,
    year_mode: str = "calendar",
    financial_year: Optional[str] = None,
) -> Tuple[Optional[datetime], Optional[datetime], str]:
    """
    Compute (start_dt, end_dt, period_label) for Monthly or Yearly (Calendar/Financial) queries.
    """
    now = datetime.now()
    period_clean = (report_period or "monthly").strip().lower()

    if period_clean == "yearly":
        ym = (year_mode or "calendar").strip().lower()
        if ym == "financial" or (financial_year and "-" in str(financial_year)):
            fy_str = str(financial_year or "").strip()
            start_yr = None
            if fy_str and "-" in fy_str:
                try:
                    start_yr = int(fy_str.split("-")[0].strip())
                except Exception:
                    start_yr = None
            if not start_yr:
                y = int(year or now.year)
                start_yr = y if now.month >= 4 or year else (y - 1)
            start_dt = datetime(start_yr, 4, 1, 0, 0, 0)
            end_dt = datetime(start_yr + 1, 3, 31, 23, 59, 59, 999999)
            label = f"Financial Year {start_yr}-{str(start_yr + 1)[-2:]}"
            return start_dt, end_dt, label

        cal_yr = int(year or now.year)
        start_dt = datetime(cal_yr, 1, 1, 0, 0, 0)
        end_dt = datetime(cal_yr, 12, 31, 23, 59, 59, 999999)
        return start_dt, end_dt, f"Calendar Year {cal_yr}"

    # Monthly period
    target_yr = int(year or now.year)
    target_mo = now.month
    if month is not None and str(month).strip() != "":
        m_str = str(month).strip()
        if m_str.isdigit():
            val = int(m_str)
            if 1 <= val <= 12:
                target_mo = val
        else:
            # Handle "December" or "December 2026"
            parts = m_str.split()
            for fmt in ("%B", "%b"):
                try:
                    target_mo = datetime.strptime(parts[0], fmt).month
                    break
                except Exception:
                    pass
            if len(parts) > 1 and parts[1].isdigit() and not year:
                target_yr = int(parts[1])

    last_day = calendar.monthrange(target_yr, target_mo)[1]
    start_dt = datetime(target_yr, target_mo, 1, 0, 0, 0)
    end_dt = datetime(target_yr, target_mo, last_day, 23, 59, 59, 999999)
    month_label = datetime(target_yr, target_mo, 1).strftime("%B %Y")
    return start_dt, end_dt, month_label


def parse_salary_month_str(month_str: Optional[str]) -> Optional[datetime]:
    """Parse 'December 2026' or 'Dec 2026' into first day of month."""
    if not month_str:
        return None
    s = str(month_str).strip()
    for fmt in ("%B %Y", "%b %Y", "%Y-%m"):
        try:
            return datetime.strptime(s, fmt)
        except Exception:
            pass
    return None
