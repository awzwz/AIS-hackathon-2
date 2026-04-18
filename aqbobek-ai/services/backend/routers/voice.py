import httpx
from fastapi import APIRouter, Depends, UploadFile, File, Form
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from db.database import get_db
from db.models import Employee, Task
from config import settings

router = APIRouter()


@router.post("/transcribe")
async def transcribe_and_process(
    audio: UploadFile = File(...),
    db: AsyncSession = Depends(get_db)
):
    # 1. Send to NLP service for Whisper transcription + task extraction
    audio_bytes = await audio.read()

    async with httpx.AsyncClient(timeout=60) as client:
        resp = await client.post(
            f"{settings.NLP_SERVICE_URL}/voice/process",
            files={"audio": (audio.filename, audio_bytes, audio.content_type)},
        )

    if resp.status_code != 200:
        return {"error": "NLP service failed", "detail": resp.text}

    nlp_result = resp.json()
    transcript = nlp_result.get("transcript", "")
    extracted_tasks = nlp_result.get("tasks", [])

    # 2. Resolve assignees by fuzzy name matching
    result = await db.execute(select(Employee).where(Employee.is_active == True))
    all_employees = result.scalars().all()

    created_tasks = []
    for t in extracted_tasks:
        assignee_id = None
        assignee_name = t.get("assignee_name")

        if assignee_name and all_employees:
            from rapidfuzz import process, fuzz
            names = [e.full_name for e in all_employees]
            match = process.extractOne(assignee_name, names, scorer=fuzz.partial_ratio, score_cutoff=55)
            if match:
                idx = names.index(match[0])
                assignee_id = all_employees[idx].id
                assignee_name = all_employees[idx].full_name

        task = Task(
            title=t.get("task_description", "Задача от директора"),
            description=t.get("task_description"),
            assignee_id=assignee_id,
            assignee_name=assignee_name,
            priority=t.get("priority", "normal"),
            source="voice",
            deadline=_parse_deadline(t.get("deadline_date")),
        )
        db.add(task)
        await db.flush()
        created_tasks.append({
            "id": task.id,
            "title": task.title,
            "description": task.description,
            "assignee_id": assignee_id,
            "assignee_name": task.assignee_name,
            "priority": task.priority,
        })

    await db.commit()

    # 3. Notify assignees via bot service
    if created_tasks:
        try:
            async with httpx.AsyncClient(timeout=5) as client:
                await client.post(
                    f"{settings.BOT_SERVICE_URL.rstrip('/')}/notify/tasks",
                    json={"tasks": created_tasks},
                )
        except Exception:
            pass

    return {
        "transcript": transcript,
        "tasks_created": len(created_tasks),
        "tasks": created_tasks,
    }


@router.post("/text")
async def process_text_command(text: str = Form(...), db: AsyncSession = Depends(get_db)):
    """Process text command from director (same as voice but with text input)"""
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.post(
            f"{settings.NLP_SERVICE_URL}/voice/from-text",
            json={"text": text},
        )
    if resp.status_code != 200:
        return {"error": "NLP failed"}

    nlp_result = resp.json()
    extracted_tasks = nlp_result.get("tasks", [])

    result = await db.execute(select(Employee).where(Employee.is_active == True))
    all_employees = result.scalars().all()

    created_tasks = []
    for t in extracted_tasks:
        assignee_id = None
        assignee_name = t.get("assignee_name")
        if assignee_name and all_employees:
            from rapidfuzz import process, fuzz
            names = [e.full_name for e in all_employees]
            match = process.extractOne(assignee_name, names, scorer=fuzz.partial_ratio, score_cutoff=55)
            if match:
                idx = names.index(match[0])
                assignee_id = all_employees[idx].id
                assignee_name = all_employees[idx].full_name

        pr = t.get("priority", "normal")
        td = t.get("task_description") or text[:500]
        task = Task(
            title=t.get("task_description", text[:100])[:500],
            description=td,
            assignee_id=assignee_id, assignee_name=assignee_name,
            priority=pr, source="voice",
            deadline=_parse_deadline(t.get("deadline_date")),
        )
        db.add(task)
        await db.flush()
        created_tasks.append({
            "id": task.id,
            "title": task.title,
            "description": task.description,
            "assignee_id": assignee_id,
            "assignee_name": assignee_name,
            "priority": pr,
        })

    await db.commit()

    if created_tasks:
        try:
            async with httpx.AsyncClient(timeout=5) as client:
                await client.post(
                    f"{settings.BOT_SERVICE_URL.rstrip('/')}/notify/tasks",
                    json={"tasks": created_tasks},
                )
        except Exception:
            pass

    return {"tasks_created": len(created_tasks), "tasks": created_tasks}


def _parse_deadline(deadline_str):
    if not deadline_str:
        return None
    try:
        from datetime import date
        return date.fromisoformat(deadline_str)
    except Exception:
        return None
