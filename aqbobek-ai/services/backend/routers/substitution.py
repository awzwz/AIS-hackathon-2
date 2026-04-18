from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, or_
from pydantic import BaseModel
import httpx

from db.database import get_db
from db.models import ScheduleSlot, Employee
from config import settings

router = APIRouter()

DAY_NAMES = {1: "Понедельник", 2: "Вторник", 3: "Среда", 4: "Четверг", 5: "Пятница"}
LESSON_TIMES = {
    1: ("08:00", "08:45"),
    2: ("09:05", "09:50"),
    3: ("10:10", "10:55"),
    4: ("11:00", "11:45"),
    5: ("11:50", "12:35"),
    6: ("13:05", "13:50"),
    7: ("14:20", "15:00"),
    8: ("15:05", "15:45"),
    9: ("16:00", "16:15"),
    10: ("16:15", "17:30"),
}


class SubstitutionRequest(BaseModel):
    teacher_name: Optional[str] = None  # partial name from voice/text
    teacher_id: Optional[int] = None
    absence_date: Optional[date] = None


class SubstitutionResult(BaseModel):
    slot_id: int
    class_name: str
    lesson_number: int
    subject: str
    original_teacher: str
    substitute_name: Optional[str]
    substitute_id: Optional[int]
    room: str
    status: str  # assigned, cancelled (no free teacher)


@router.post("/")
async def create_substitution(req: SubstitutionRequest, db: AsyncSession = Depends(get_db)):
    target_date = req.absence_date or date.today()
    dow = target_date.isoweekday()

    # Resolve teacher
    teacher = None
    if req.teacher_id:
        teacher = await db.get(Employee, req.teacher_id)
    elif req.teacher_name:
        teacher = await _find_teacher_by_name(db, req.teacher_name)

    if not teacher:
        # Try NLP extraction
        if req.teacher_name:
            async with httpx.AsyncClient() as client:
                try:
                    resp = await client.post(
                        f"{settings.NLP_SERVICE_URL}/extract/teacher-absence",
                        json={"text": req.teacher_name}, timeout=10
                    )
                    if resp.status_code == 200:
                        data = resp.json()
                        if data.get("teacher_name"):
                            teacher = await _find_teacher_by_name(db, data["teacher_name"])
                except Exception:
                    pass

    if not teacher:
        raise HTTPException(404, f"Teacher not found: {req.teacher_name}")

    # Get today's slots for absent teacher
    slots_result = await db.execute(
        select(ScheduleSlot).where(
            and_(
                ScheduleSlot.teacher_id == teacher.id,
                ScheduleSlot.day_of_week == dow,
                ScheduleSlot.substitution_date == None,
            )
        )
    )
    slots = slots_result.scalars().all()

    if not slots:
        return {"message": f"У {teacher.full_name} нет уроков в этот день", "results": []}

    results = []
    for slot in slots:
        if await _foreign_class_same_room_same_slot(db, slot, target_date):
            results.append(
                {
                    "slot_id": slot.id,
                    "class_name": slot.class_name,
                    "lesson_number": slot.lesson_number,
                    "subject": slot.subject or "—",
                    "original_teacher": teacher.full_name,
                    "substitute_name": None,
                    "substitute_id": None,
                    "room": slot.room or "—",
                    "status": "cancelled",
                    "cancel_reason": "room_conflict",
                    "start_time": slot.start_time or "",
                    "end_time": slot.end_time or "",
                }
            )
            continue
        result = await _assign_substitute(db, slot, teacher, target_date)
        results.append(result)

    await db.commit()

    # Send Telegram notifications
    await _notify_substitutes(results, target_date)

    return {
        "absent_teacher": teacher.full_name,
        "date": str(target_date),
        "results": results,
        "assigned": len([r for r in results if r["status"] == "assigned"]),
        "cancelled": len([r for r in results if r["status"] == "cancelled"]),
    }


async def _find_teacher_by_name(db: AsyncSession, name: str) -> Optional[Employee]:
    from rapidfuzz import process, fuzz
    result = await db.execute(select(Employee).where(Employee.role == "teacher", Employee.is_active == True))
    teachers = result.scalars().all()
    if not teachers:
        return None
    names = [t.full_name for t in teachers]
    match = process.extractOne(name, names, scorer=fuzz.partial_ratio, score_cutoff=60)
    if match:
        idx = names.index(match[0])
        return teachers[idx]
    return None


async def _foreign_class_same_room_same_slot(db: AsyncSession, slot: ScheduleSlot, target_date: date) -> bool:
    """Два разных класса в одном кабинете на один слот — ошибка сетки, замену не назначаем."""
    if not slot.room:
        return False
    dow = target_date.isoweekday()
    time_scope = or_(
        ScheduleSlot.substitution_date == target_date,
        and_(ScheduleSlot.substitution_date == None, ScheduleSlot.day_of_week == dow),
    )
    res = await db.execute(
        select(ScheduleSlot).where(
            time_scope,
            ScheduleSlot.lesson_number == slot.lesson_number,
            ScheduleSlot.room == slot.room,
            ScheduleSlot.is_cancelled == False,
            ScheduleSlot.class_name != slot.class_name,
        )
    )
    return res.scalars().first() is not None


async def _assign_substitute(db: AsyncSession, slot: ScheduleSlot, absent_teacher: Employee, target_date: date) -> dict:
    if not (slot.subject and str(slot.subject).strip()):
        return {
            "slot_id": slot.id,
            "class_name": slot.class_name,
            "lesson_number": slot.lesson_number,
            "subject": slot.subject or "—",
            "original_teacher": absent_teacher.full_name,
            "substitute_name": None,
            "substitute_id": None,
            "room": slot.room or "—",
            "status": "cancelled",
            "cancel_reason": "no_subject",
            "start_time": slot.start_time or "",
            "end_time": slot.end_time or "",
        }

    # Find teachers with same subject
    conds = [
        Employee.id != absent_teacher.id,
        Employee.is_active == True,
        Employee.role == "teacher",
    ]
    if slot.subject:
        conds.append(Employee.subjects.contains([slot.subject]))
    candidates_result = await db.execute(select(Employee).where(and_(*conds)))
    candidates = candidates_result.scalars().all()

    # Filter out busy teachers (already teaching at this lesson_number on target_date or in regular schedule)
    free = []
    for candidate in candidates:
        # Check substitution conflicts for today
        sub_conflict = await db.execute(
            select(ScheduleSlot).where(
                ScheduleSlot.substitute_id == candidate.id,
                ScheduleSlot.substitution_date == target_date,
                ScheduleSlot.lesson_number == slot.lesson_number,
            )
        )
        if sub_conflict.scalars().first():
            continue

        # Check regular schedule conflict
        reg_conflict = await db.execute(
            select(ScheduleSlot).where(
                ScheduleSlot.teacher_id == candidate.id,
                ScheduleSlot.day_of_week == target_date.isoweekday(),
                ScheduleSlot.lesson_number == slot.lesson_number,
                ScheduleSlot.substitution_date == None,
            )
        )
        if reg_conflict.scalars().first():
            continue

        free.append(candidate)

    if free:
        # Pick teacher with fewest substitutions today
        sub_counts = []
        for c in free:
            count_r = await db.execute(
                select(ScheduleSlot).where(
                    ScheduleSlot.substitute_id == c.id,
                    ScheduleSlot.substitution_date == target_date,
                )
            )
            sub_counts.append(len(count_r.scalars().all()))

        best_idx = sub_counts.index(min(sub_counts))
        substitute = free[best_idx]

        # Create substitution slot
        start, end = LESSON_TIMES.get(slot.lesson_number, ("", ""))
        new_slot = ScheduleSlot(
            class_name=slot.class_name,
            subject=slot.subject,
            teacher_id=absent_teacher.id,
            teacher_name=absent_teacher.full_name,
            substitute_id=substitute.id,
            room=slot.room,
            day_of_week=slot.day_of_week,
            lesson_number=slot.lesson_number,
            start_time=start, end_time=end,
            substitution_date=target_date,
        )
        db.add(new_slot)

        return {
            "slot_id": slot.id, "class_name": slot.class_name,
            "lesson_number": slot.lesson_number, "subject": slot.subject or "—",
            "original_teacher": absent_teacher.full_name,
            "substitute_name": substitute.full_name, "substitute_id": substitute.id,
            "room": slot.room or "—", "status": "assigned",
            "start_time": start, "end_time": end,
            "cancel_reason": None,
        }
    else:
        # No substitute found — mark cancelled
        cancel_slot = ScheduleSlot(
            class_name=slot.class_name, subject=slot.subject,
            teacher_id=absent_teacher.id, teacher_name=absent_teacher.full_name,
            room=slot.room, day_of_week=slot.day_of_week,
            lesson_number=slot.lesson_number,
            is_cancelled=True, substitution_date=target_date,
        )
        db.add(cancel_slot)
        return {
            "slot_id": slot.id, "class_name": slot.class_name,
            "lesson_number": slot.lesson_number, "subject": slot.subject or "—",
            "original_teacher": absent_teacher.full_name,
            "substitute_name": None, "substitute_id": None,
            "room": slot.room or "—", "status": "cancelled",
            "cancel_reason": "no_substitute",
        }


async def _notify_substitutes(results: list, target_date: date):
    assigned = [r for r in results if r["status"] == "assigned"]
    if not assigned:
        return
    try:
        async with httpx.AsyncClient() as client:
            await client.post(
                f"{settings.BOT_SERVICE_URL.rstrip('/')}/notify/substitution",
                json={"results": assigned, "date": str(target_date)},
                timeout=5
            )
    except Exception:
        pass  # Notification is best-effort


@router.get("/today")
async def get_today_substitutions(db: AsyncSession = Depends(get_db)):
    today = date.today()
    result = await db.execute(
        select(ScheduleSlot).where(ScheduleSlot.substitution_date == today)
    )
    slots = result.scalars().all()
    return [
        {
            "class_name": s.class_name, "lesson_number": s.lesson_number,
            "subject": s.subject, "original_teacher": s.teacher_name,
            "substitute_id": s.substitute_id, "is_cancelled": s.is_cancelled,
            "room": s.room, "start_time": s.start_time, "end_time": s.end_time,
        }
        for s in slots
    ]
