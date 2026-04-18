import re
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from rapidfuzz import fuzz
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db.database import get_db
from db.models import Task, Employee

router = APIRouter()


def _normalize_task_title(title: str) -> str:
    if not title:
        return ""
    s = title.lower().replace("ё", "е")
    s = re.sub(r"[^\w\dа-яәғқңөзұүһі\s]+", " ", s, flags=re.IGNORECASE)
    return re.sub(r"\s+", " ", s).strip()


def _room_from_incident_title(title: str) -> Optional[str]:
    if not title:
        return None
    m = re.search(r"(?:кабинет(?:е|а|у|ом)?|каб\.?)\s*(\d{2,4})\b", title, re.I)
    if m:
        return m.group(1)
    m = re.search(r"\b(\d{2,4})\s*(?:кабинет|каб\.?)\b", title, re.I)
    if m:
        return m.group(1)
    return None


async def _find_duplicate_whatsapp_task(
    db: AsyncSession, title: str, incident_type: Optional[str]
) -> Optional[Task]:
    cutoff = datetime.now(timezone.utc) - timedelta(hours=72)
    result = await db.execute(
        select(Task)
        .where(
            Task.source == "whatsapp",
            Task.status.in_(("todo", "in_progress")),
            Task.created_at >= cutoff,
        )
        .order_by(Task.created_at.desc())
        .limit(80)
    )
    candidates = result.scalars().all()
    if not candidates:
        return None
    nt = _normalize_task_title(title)
    r_new = _room_from_incident_title(title)
    for t in candidates:
        if incident_type and t.incident_type and incident_type != t.incident_type:
            continue
        score = fuzz.token_set_ratio(nt, _normalize_task_title(t.title))
        if score >= 94:
            return t
        r_old = _room_from_incident_title(t.title)
        if r_new and r_old and r_new == r_old and score >= 78:
            return t
    return None


class TaskCreate(BaseModel):
    title: str
    description: Optional[str] = None
    assignee_id: Optional[int] = None
    assignee_name: Optional[str] = None
    priority: str = "normal"
    source: str = "manual"
    incident_type: Optional[str] = None
    deadline: Optional[date] = None


class TaskUpdate(BaseModel):
    status: Optional[str] = None
    priority: Optional[str] = None
    assignee_id: Optional[int] = None
    deadline: Optional[date] = None


@router.get("/")
async def get_tasks(status: Optional[str] = None, db: AsyncSession = Depends(get_db)):
    query = select(Task)
    if status:
        query = query.where(Task.status == status)
    query = query.order_by(Task.created_at.desc())
    result = await db.execute(query)
    tasks = result.scalars().all()
    return [_task_to_dict(t) for t in tasks]


@router.post("/")
async def create_task(data: TaskCreate, db: AsyncSession = Depends(get_db)):
    # If assignee_name provided but no ID, try to resolve
    assignee_name = data.assignee_name
    if data.assignee_id and not assignee_name:
        emp = await db.get(Employee, data.assignee_id)
        if emp:
            assignee_name = emp.full_name

    if data.source == "whatsapp":
        dup = await _find_duplicate_whatsapp_task(db, data.title, data.incident_type)
        if dup:
            extra = (data.description or "").strip()
            if extra and extra not in (dup.description or ""):
                sep = "\n\n── Повторное сообщение ──\n"
                dup.description = (dup.description or "").rstrip() + sep + extra
            await db.commit()
            await db.refresh(dup)
            return {**_task_to_dict(dup), "deduplicated": True}

    task = Task(
        title=data.title,
        description=data.description,
        assignee_id=data.assignee_id,
        assignee_name=assignee_name,
        priority=data.priority,
        source=data.source,
        incident_type=data.incident_type,
        deadline=data.deadline,
    )
    db.add(task)
    await db.commit()
    await db.refresh(task)
    return _task_to_dict(task)


@router.patch("/{task_id}")
async def update_task(task_id: int, data: TaskUpdate, db: AsyncSession = Depends(get_db)):
    task = await db.get(Task, task_id)
    if not task:
        from fastapi import HTTPException
        raise HTTPException(404, "Task not found")
    if data.status:
        task.status = data.status
    if data.priority:
        task.priority = data.priority
    if data.assignee_id is not None:
        task.assignee_id = data.assignee_id
        emp = await db.get(Employee, data.assignee_id)
        if emp:
            task.assignee_name = emp.full_name
    if data.deadline:
        task.deadline = data.deadline
    await db.commit()
    return _task_to_dict(task)


@router.delete("/{task_id}")
async def delete_task(task_id: int, db: AsyncSession = Depends(get_db)):
    task = await db.get(Task, task_id)
    if task:
        await db.delete(task)
        await db.commit()
    return {"status": "deleted"}


def _task_to_dict(t: Task):
    return {
        "id": t.id, "title": t.title, "description": t.description,
        "assignee_id": t.assignee_id, "assignee_name": t.assignee_name,
        "status": t.status, "priority": t.priority, "source": t.source,
        "incident_type": t.incident_type,
        "deadline": str(t.deadline) if t.deadline else None,
        "created_at": t.created_at.isoformat() if t.created_at else None,
        "updated_at": t.updated_at.isoformat() if t.updated_at else None,
    }
