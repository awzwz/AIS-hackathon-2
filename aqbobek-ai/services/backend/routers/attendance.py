from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, distinct
from pydantic import BaseModel

from db.database import get_db
from db.models import Attendance, ScheduleSlot

router = APIRouter()


def _portions_for_record(r: Attendance) -> int:
    """Порции на столовую: приоритет present, иначе total − absent."""
    if r.present is not None:
        return max(0, int(r.present))
    if r.total is not None and r.absent is not None:
        return max(0, int(r.total) - int(r.absent))
    if r.total is not None:
        return max(0, int(r.total))
    return 0


def _absent_for_record(r: Attendance) -> int:
    if r.absent is not None:
        return max(0, int(r.absent))
    if r.total is not None and r.present is not None:
        return max(0, int(r.total) - int(r.present))
    return 0


class AttendanceCreate(BaseModel):
    class_name: str
    present: Optional[int] = None
    absent: Optional[int] = None
    total: Optional[int] = None
    absent_names: list[str] = []
    note: Optional[str] = None
    raw_message: Optional[str] = None
    date: Optional[date] = None
    is_correction: bool = False


@router.get("/")
async def get_attendance(target_date: Optional[date] = None, db: AsyncSession = Depends(get_db)):
    target = target_date or date.today()
    result = await db.execute(select(Attendance).where(Attendance.date == target))
    records = result.scalars().all()
    total_present = sum(r.present or 0 for r in records)
    total_absent = sum(_absent_for_record(r) for r in records)
    return {
        "date": str(target),
        "records": [
            {
                "id": r.id,
                "class_name": r.class_name,
                "present": r.present,
                "absent": r.absent,
                "total": r.total,
                "absent_names": r.absent_names or [],
                "note": r.note,
                "is_correction": r.is_correction,
                "reported_at": r.reported_at.isoformat() if r.reported_at else None,
            }
            for r in records
        ],
        "summary": {
            "total_present": total_present,
            "total_absent": total_absent,
            "total_portions_cafeteria": sum(_portions_for_record(r) for r in records),
            "classes_reported": len(records),
        }
    }


@router.post("/")
async def upsert_attendance(data: AttendanceCreate, db: AsyncSession = Depends(get_db)):
    target = data.date or date.today()
    total = data.total
    if data.present is not None and (data.absent or 0) == 0 and total is None:
        total = data.present
    # Upsert: update if exists, insert if not
    result = await db.execute(
        select(Attendance).where(
            Attendance.class_name == data.class_name,
            Attendance.date == target
        )
    )
    record = result.scalar_one_or_none()

    if record:
        if data.present is not None:
            record.present = data.present
        if data.absent is not None:
            record.absent = data.absent
        if total is not None:
            record.total = total
        if data.absent_names:
            record.absent_names = data.absent_names
        if data.note:
            record.note = data.note
        if data.raw_message:
            record.raw_message = data.raw_message
        if data.is_correction:
            record.is_correction = True
    else:
        record = Attendance(
            class_name=data.class_name,
            date=target,
            present=data.present,
            absent=data.absent,
            total=total,
            absent_names=data.absent_names,
            note=data.note,
            raw_message=data.raw_message,
        )
        db.add(record)

    await db.commit()
    return {"status": "ok", "class_name": data.class_name, "date": str(target)}


@router.get("/summary/cafeteria")
async def cafeteria_summary(target_date: Optional[date] = None, db: AsyncSession = Depends(get_db)):
    target = target_date or date.today()
    result = await db.execute(select(Attendance).where(Attendance.date == target))
    records = result.scalars().all()

    classes_q = await db.execute(
        select(distinct(ScheduleSlot.class_name)).where(ScheduleSlot.substitution_date == None)
    )
    expected_classes = sorted({row[0] for row in classes_q.all() if row[0]})
    reported = {r.class_name for r in records}
    missing_reports = [c for c in expected_classes if c not in reported]

    total_portions = sum(_portions_for_record(r) for r in records)
    total_absent = sum(_absent_for_record(r) for r in records)

    return {
        "date": str(target),
        "total_portions": total_portions,
        "total_absent": total_absent,
        "classes_reported": len(records),
        "classes_expected": len(expected_classes),
        "missing_reports": missing_reports,
        "breakdown": [
            {
                "class_name": r.class_name,
                "portions": _portions_for_record(r),
                "absent": _absent_for_record(r),
                "present": r.present,
                "total": r.total,
            }
            for r in sorted(records, key=lambda x: x.class_name)
        ],
    }
