import asyncio
import json
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from db.database import engine, Base
from routers import attendance, tasks, schedule, substitution, voice, rag, employees, messages, planned_assessments


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Create tables
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    # Seed data if empty
    await seed_if_empty()
    yield


async def seed_if_empty():
    from sqlalchemy import text
    from db.database import AsyncSessionLocal
    from db.models import Employee, ScheduleSlot, Room

    async with AsyncSessionLocal() as db:
        result = await db.execute(text("SELECT COUNT(*) FROM employees"))
        count = result.scalar()
        if count == 0:
            await _seed_data(db)
            await db.commit()
        await _seed_planned_assessments_if_empty(db)
        await db.commit()


async def _read_json_file(path: Path):
    """Чтение JSON в thread pool — на macOS Docker bind-mount иногда даёт Errno 35 из pathlib.read_text."""

    def _load():
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)

    return await asyncio.to_thread(_load)


async def _seed_planned_assessments_if_empty(db):
    from sqlalchemy import text
    from db.models import PlannedAssessment

    r = await db.execute(text("SELECT COUNT(*) FROM planned_assessments"))
    if r.scalar() > 0:
        return
    path = Path("/app/data/seed/planned_assessments.json")
    if not path.exists():
        return
    data = await _read_json_file(path)
    for p in data.get("planned_assessments", []):
        from datetime import date as date_cls

        d = p["assessment_date"]
        if isinstance(d, str):
            y, m, dd = map(int, d.split("-", 2))
            ad = date_cls(y, m, dd)
        else:
            continue
        db.add(
            PlannedAssessment(
                id=p["id"],
                grade_label=p["grade_label"],
                subject=p["subject"],
                kind=p["kind"],
                assessment_date=ad,
                source_sheet=p.get("source_sheet", "БЖБ кестесі"),
            )
        )
    planned = data.get("planned_assessments", [])
    if planned:
        await db.flush()
        await db.execute(
            text(
                "SELECT setval(pg_get_serial_sequence('planned_assessments', 'id'), "
                "COALESCE((SELECT MAX(id) FROM planned_assessments), 1), true)"
            )
        )


async def _seed_data(db):
    from db.models import Employee, ScheduleSlot, Room
    data_path = Path("/app/data/seed")

    # Seed employees
    emp_file = data_path / "employees.json"
    if emp_file.exists():
        employees = await _read_json_file(emp_file)
        for e in employees:
            db.add(Employee(
                id=e["id"], full_name=e["full_name"], role=e["role"],
                subjects=e.get("subjects", []), weekly_hours=e.get("weekly_hours", 0),
                room_number=e.get("room_number"), telegram_id=e.get("telegram_id"),
                whatsapp_phone=e.get("whatsapp_phone"), is_active=e.get("is_active", True)
            ))

    # Seed schedule
    sched_file = data_path / "schedule.json"
    if sched_file.exists():
        data = await _read_json_file(sched_file)
        for r in data.get("rooms", []):
            db.add(Room(
                room=r["room"], floor=r.get("floor"), capacity=r.get("capacity"),
                subject=r.get("subject"), homeroom_class=r.get("homeroom_class"),
                teacher_name=r.get("teacher_name")
            ))
        for s in data.get("schedule_slots", []):
            db.add(ScheduleSlot(
                id=s["id"], class_name=s["class_name"], subject=s.get("subject"),
                teacher_id=s.get("teacher_id"), teacher_name=s.get("teacher_name"),
                room=s.get("room"), day_of_week=s.get("day_of_week"),
                lesson_number=s.get("lesson_number"),
                start_time=s.get("start_time"), end_time=s.get("end_time")
            ))


app = FastAPI(title="Aqbobek AI-Завуч", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(attendance.router, prefix="/api/attendance", tags=["attendance"])
app.include_router(tasks.router, prefix="/api/tasks", tags=["tasks"])
app.include_router(schedule.router, prefix="/api/schedule", tags=["schedule"])
app.include_router(substitution.router, prefix="/api/substitution", tags=["substitution"])
app.include_router(voice.router, prefix="/api/voice", tags=["voice"])
app.include_router(rag.router, prefix="/api/rag", tags=["rag"])
app.include_router(employees.router, prefix="/api/employees", tags=["employees"])
app.include_router(messages.router, prefix="/api/messages", tags=["messages"])
app.include_router(planned_assessments.router, prefix="/api/planned-assessments", tags=["planned-assessments"])


@app.get("/api/health")
async def health():
    return {"status": "ok", "service": "backend"}
