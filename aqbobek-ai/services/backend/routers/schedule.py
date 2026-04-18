from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from db.database import get_db
from db.models import ScheduleSlot, Room, Employee

router = APIRouter()

DAY_NAMES = {1: "Понедельник", 2: "Вторник", 3: "Среда", 4: "Четверг", 5: "Пятница"}


@router.get("/")
async def get_schedule(day_of_week: Optional[int] = None, class_name: Optional[str] = None, db: AsyncSession = Depends(get_db)):
    query = select(ScheduleSlot).where(ScheduleSlot.substitution_date == None)
    if day_of_week:
        query = query.where(ScheduleSlot.day_of_week == day_of_week)
    if class_name:
        query = query.where(ScheduleSlot.class_name == class_name)
    query = query.order_by(ScheduleSlot.day_of_week, ScheduleSlot.lesson_number)
    result = await db.execute(query)
    slots = result.scalars().all()
    return [_slot_to_dict(s) for s in slots]


@router.get("/today")
async def get_today_schedule(db: AsyncSession = Depends(get_db)):
    today = date.today()
    dow = today.isoweekday()  # 1=Mon, 7=Sun
    if dow > 5:
        dow = 1  # Weekend → show Monday

    # Get regular schedule for today
    query = select(ScheduleSlot).where(
        ScheduleSlot.day_of_week == dow,
        ScheduleSlot.substitution_date == None
    )
    result = await db.execute(query)
    regular = result.scalars().all()

    # Get substitutions for today
    query_subs = select(ScheduleSlot).where(ScheduleSlot.substitution_date == today)
    result_subs = await db.execute(query_subs)
    substitutions = result_subs.scalars().all()

    # Build effective schedule: substitutions override regular
    sub_keys = {(s.class_name, s.lesson_number) for s in substitutions}
    effective = [s for s in regular if (s.class_name, s.lesson_number) not in sub_keys]
    effective.extend(substitutions)
    effective.sort(key=lambda x: (x.lesson_number, x.class_name))

    return {
        "date": str(today),
        "day_name": DAY_NAMES.get(dow, ""),
        "slots": [_slot_to_dict(s) for s in effective],
        "substitutions_count": len(substitutions),
    }


@router.get("/rooms")
async def get_rooms(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Room).order_by(Room.room))
    rooms = result.scalars().all()
    return [
        {"room": r.room, "floor": r.floor, "capacity": r.capacity,
         "subject": r.subject, "homeroom_class": r.homeroom_class, "teacher_name": r.teacher_name}
        for r in rooms
    ]


@router.get("/classes")
async def get_classes(db: AsyncSession = Depends(get_db)):
    from sqlalchemy import distinct
    result = await db.execute(select(distinct(ScheduleSlot.class_name)).order_by(ScheduleSlot.class_name))
    return [r[0] for r in result.all()]


def _slot_to_dict(s: ScheduleSlot):
    return {
        "id": s.id, "class_name": s.class_name, "subject": s.subject,
        "teacher_id": s.teacher_id, "teacher_name": s.teacher_name,
        "room": s.room, "day_of_week": s.day_of_week,
        "lesson_number": s.lesson_number,
        "start_time": s.start_time, "end_time": s.end_time,
        "substitute_id": s.substitute_id,
        "is_cancelled": s.is_cancelled,
        "substitution_date": str(s.substitution_date) if s.substitution_date else None,
        "day_name": DAY_NAMES.get(s.day_of_week, ""),
    }
