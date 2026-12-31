"""
Reversible Firm-Mapping Audit & Migration Script for Shubham Academy.
Default mode is --dry-run (READ-ONLY). NEVER modifies records unless --apply is explicitly passed.
Rollback restores exact original fields from the generated backup JSON.

Usage (from backend/ directory):
    .\venv\Scripts\python.exe ../migrations/migrate_firm_mappings.py --dry-run
    .\venv\Scripts\python.exe ../migrations/migrate_firm_mappings.py --apply   (ONLY after owner approval!)
    .\venv\Scripts\python.exe ../migrations/migrate_firm_mappings.py --rollback <backup_json_path>
"""
import argparse
import asyncio
import json
import sys
from datetime import datetime
from pathlib import Path

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorClient

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import settings
from app.core.firms import derive_canonical_firm, normalize_branch_canonical

BACKUP_DIR = Path(r"C:\Users\HP\.gemini\antigravity\brain\8f72cbc6-e05b-4dc3-b361-fb5c0212519b\scratch\db_backups")
BACKUP_DIR.mkdir(parents=True, exist_ok=True)
REPORT_JSON = BACKUP_DIR / "dry_run_firm_migration_report.json"

COLLECTIONS = ["students", "admissions", "fee_payments", "books_fee_payments", "salary_payments", "staff_members"]


def json_default(obj):
    if isinstance(obj, ObjectId):
        return {"$oid": str(obj)}
    if isinstance(obj, datetime):
        return obj.isoformat()
    if hasattr(obj, "as_doc"):
        return obj.as_doc()
    return str(obj)


async def audit_and_migrate(mode: str, rollback_path: str = None):
    client = AsyncIOMotorClient(settings.MONGODB_URL)
    db = client[settings.DATABASE_NAME]

    if mode == "rollback":
        if not rollback_path or not Path(rollback_path).exists():
            print(f"ERROR: Backup file not found: {rollback_path}")
            return
        backup = json.loads(Path(rollback_path).read_text(encoding="utf-8"))
        restored = 0
        for item in backup.get("planned_changes", []):
            col = db[item["collection"]]
            oid = ObjectId(item["record_id"])
            await col.update_one({"_id": oid}, {"$set": item["before"]})
            restored += 1
        print(f"ROLLBACK COMPLETE: Restored {restored} documents from {rollback_path}")
        return

    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    snapshot = {}
    for cname in COLLECTIONS:
        docs = await db[cname].find({}).to_list(5000)
        snapshot[cname] = docs

    # Build quick lookup maps
    stu_by_oid = {str(s["_id"]): s for s in snapshot["students"]}
    payments_by_stu = {}
    for p in snapshot["fee_payments"]:
        ref = p.get("student")
        sid = None
        if hasattr(ref, "id"):
            sid = str(ref.id)
        elif isinstance(ref, dict):
            sid = str(ref.get("$id") or ref.get("id") or "")
        if sid:
            payments_by_stu.setdefault(sid, []).append(p)

    planned_changes = []
    discrepancies = []

    # 1. Audit Students
    for s in snapshot["students"]:
        sid_str = str(s["_id"])
        stu_code = s.get("student_id") or sid_str
        br = s.get("branch")
        std = s.get("standard")
        sess = s.get("session")
        batch = s.get("academic_batch") or s.get("batch")
        canon = derive_canonical_firm(br, std, sess)

        curr_inst = s.get("institution_name")
        curr_sub = s.get("sub_branch")
        curr_ct = s.get("center_type")

        if canon and (
            curr_inst != canon["firm_name"]
            or curr_sub != canon["firm_name"]
            or curr_ct != canon["firm_name"]
        ):
            before = {
                "institution_name": curr_inst,
                "sub_branch": curr_sub,
                "center_type": curr_ct,
            }
            after = {
                "institution_name": canon["firm_name"],
                "sub_branch": canon["firm_name"],
                "center_type": canon["firm_name"],
            }
            planned_changes.append({
                "collection": "students",
                "record_id": sid_str,
                "business_id": stu_code,
                "name": s.get("full_name"),
                "existing_branch": br,
                "existing_batch": f"{std or ''} | {batch or ''} | {sess or ''}",
                "existing_firm": f"inst={curr_inst}, sub={curr_sub}, ct={curr_ct}",
                "expected_firm": f"{canon['firm_name']} ({canon['firm_code']})",
                "financial_values": {
                    "total_fees": s.get("total_fees", 0),
                    "paid_fees": s.get("paid_fees", 0),
                    "remaining_fees": s.get("remaining_fees", 0),
                },
                "affected_reports": ["Student-Wise Fees", "Consolidated Financial", "Students By Firm"],
                "reason": f"Branch '{br}' + Standard '{std}' + Session '{sess}' maps canonically to {canon['firm_code']}",
                "before": before,
                "after": after,
            })

        # Check paid_fees vs sum of actual FeePayment transactions
        stu_pays = payments_by_stu.get(sid_str, [])
        actual_paid_sum = sum(float(p.get("amount_paid", 0) or 0) for p in stu_pays)
        doc_paid = float(s.get("paid_fees", 0) or 0)
        if abs(actual_paid_sum - doc_paid) > 0.01:
            discrepancies.append({
                "type": "PAID_FEES_WITHOUT_TRANSACTION",
                "collection": "students",
                "record_id": sid_str,
                "business_id": stu_code,
                "name": s.get("full_name"),
                "branch": br,
                "batch": f"{std} / {batch} / {sess}",
                "student_paid_fees_field": doc_paid,
                "sum_of_fee_payment_docs": actual_paid_sum,
                "difference": doc_paid - actual_paid_sum,
                "payment_docs_count": len(stu_pays),
                "action": "MANUAL RECONCILIATION REQUIRED — DO NOT auto-create synthetic FeePayment records. Verify bank/cash receipt before adjusting.",
            })

    # 2. Audit Fee Payments
    for p in snapshot["fee_payments"]:
        pid_str = str(p["_id"])
        rec = p.get("receipt_number") or p.get("transaction_reference") or pid_str
        ref = p.get("student")
        stu_oid = str(ref.id) if hasattr(ref, "id") else (str(ref.get("$id")) if isinstance(ref, dict) else "")
        stu = stu_by_oid.get(stu_oid)
        br = p.get("branch") or (stu.get("branch") if stu else None)
        std = p.get("standard") or (stu.get("standard") if stu else None)
        sess = (stu.get("session") if stu else None)
        canon = derive_canonical_firm(br, std, sess)

        curr_fc = p.get("firm_code")
        curr_fn = p.get("firm_name")
        if canon and (curr_fc != canon["firm_code"] or curr_fn != canon["display_name"]):
            before = {"firm_code": curr_fc, "firm_name": curr_fn}
            after = {"firm_code": canon["firm_code"], "firm_name": canon["display_name"]}
            planned_changes.append({
                "collection": "fee_payments",
                "record_id": pid_str,
                "business_id": rec,
                "name": stu.get("full_name") if stu else "Unknown",
                "existing_branch": br,
                "existing_batch": f"{std or ''} | {p.get('batch') or ''} | {sess or ''}",
                "existing_firm": f"{curr_fn} ({curr_fc})",
                "expected_firm": f"{canon['display_name']} ({canon['firm_code']})",
                "financial_values": {"amount_paid": p.get("amount_paid", 0), "mode": p.get("payment_method")},
                "affected_reports": ["Fee Transactions", "Consolidated Financial", "Firm Summary"],
                "reason": f"Payment branch '{br}' + std '{std}' + session '{sess}' maps canonically to {canon['firm_code']}",
                "before": before,
                "after": after,
            })

    # 3. Audit Salary Payments & Staff Members
    for sal in snapshot["salary_payments"]:
        if not sal.get("firm_code"):
            discrepancies.append({
                "type": "MISSING_SALARY_FIRM_CODE",
                "collection": "salary_payments",
                "record_id": str(sal["_id"]),
                "business_id": sal.get("month_name"),
                "name": sal.get("teacher_name") or "Faculty",
                "branch": sal.get("branch"),
                "amount_paid": sal.get("amount_paid", 0),
                "action": "REVIEW — Assign paying firm_code explicitly",
            })

    # Save full backup snapshot + dry-run plan (outside git repo)
    backup_file = BACKUP_DIR / f"academy_management_backup_{ts}.json"
    backup_payload = {
        "created_at": datetime.now().isoformat(),
        "database": settings.DATABASE_NAME,
        "mode": mode,
        "collections_counts": {k: len(v) for k, v in snapshot.items()},
        "planned_changes": planned_changes,
        "manual_discrepancies": discrepancies,
        "snapshot": snapshot,
    }
    backup_file.write_text(json.dumps(backup_payload, indent=2, default=json_default), encoding="utf-8")

    summary_payload = {
        "created_at": datetime.now().isoformat(),
        "backup_file": str(backup_file),
        "collections_counts": backup_payload["collections_counts"],
        "planned_changes_count": len(planned_changes),
        "manual_discrepancies_count": len(discrepancies),
        "planned_changes": planned_changes,
        "manual_discrepancies": discrepancies,
    }
    REPORT_JSON.write_text(json.dumps(summary_payload, indent=2, default=json_default), encoding="utf-8")

    print(f"BACKUP SAVED: {backup_file}")
    print(f"COUNTS: {backup_payload['collections_counts']}")
    print(f"PLANNED FIRM CORRECTIONS: {len(planned_changes)}")
    for ch in planned_changes:
        print(f"  [{ch['collection']}] {ch['business_id']} ({ch['name']}): {ch['existing_firm']}  ==>  {ch['expected_firm']}")
    print(f"MANUAL RECONCILIATION ITEMS: {len(discrepancies)}")
    for disc in discrepancies:
        print(f"  [{disc['type']}] {disc['business_id']} ({disc['name']}): {disc}")

    if mode == "apply":
        for ch in planned_changes:
            await db[ch["collection"]].update_one({"_id": ObjectId(ch["record_id"])}, {"$set": ch["after"]})
        print(f"APPLIED {len(planned_changes)} firm-mapping corrections. Rollback with: --rollback {backup_file}")
    else:
        print("DRY-RUN COMPLETE — ZERO database records were modified.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true", help="Audit & backup only (default)")
    parser.add_argument("--apply", action="store_true", help="Apply firm-mapping corrections (requires approval)")
    parser.add_argument("--rollback", type=str, default=None, help="Restore original values from backup JSON")
    args = parser.parse_args()
    m = "rollback" if args.rollback else ("apply" if args.apply else "dry-run")
    asyncio.run(audit_and_migrate(m, args.rollback))
