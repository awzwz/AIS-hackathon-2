"""
WhatsApp message feed & review queue.
UC-26, UC-64, UC-65, UC-69, UC-72, UC-76
"""
from datetime import date, datetime
from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc
from pydantic import BaseModel

from db.database import get_db
from db.models import WhatsAppMessage, Employee

router = APIRouter()


class MessageIn(BaseModel):
    message_id: str
    sender_phone: Optional[str] = None
    sender_name: Optional[str] = None
    content: Optional[str] = None
    media_type: str = "text"
    category: Optional[str] = None
    confidence: Optional[float] = None
    lang: Optional[str] = None
    status: str = "processed"
    extracted_data: Optional[dict] = None
    review_note: Optional[str] = None


class MessageReview(BaseModel):
    status: str           # processed, irrelevant, needs_review
    review_note: Optional[str] = None


@router.post("/", status_code=201)
async def save_message(data: MessageIn, db: AsyncSession = Depends(get_db)):
    """UC-64/69: Save every incoming WA message. UC-65: Return existing if duplicate."""
    # Check duplicate
    existing = await db.execute(
        select(WhatsAppMessage).where(WhatsAppMessage.message_id == data.message_id)
    )
    if existing.scalar_one_or_none():
        return {"status": "duplicate", "message_id": data.message_id}

    # Resolve sender (UC-76: link phone → employee)
    sender_id = None
    if data.sender_phone:
        emp_q = await db.execute(
            select(Employee).where(Employee.whatsapp_phone == data.sender_phone)
        )
        emp = emp_q.scalar_one_or_none()
        if emp:
            sender_id = emp.id

    msg = WhatsAppMessage(
        message_id=data.message_id,
        sender_phone=data.sender_phone,
        sender_name=data.sender_name,
        sender_id=sender_id,
        content=data.content,
        media_type=data.media_type,
        category=data.category,
        confidence=data.confidence,
        lang=data.lang,
        status=data.status,
        extracted_data=data.extracted_data,
        review_note=data.review_note,
    )
    db.add(msg)
    await db.commit()
    await db.refresh(msg)
    return {"status": "saved", "id": msg.id, "sender_known": sender_id is not None}


@router.get("/check/{message_id}")
async def check_duplicate(message_id: str, db: AsyncSession = Depends(get_db)):
    """UC-65: Fast duplicate check before processing."""
    result = await db.execute(
        select(WhatsAppMessage.id).where(WhatsAppMessage.message_id == message_id)
    )
    exists = result.scalar_one_or_none() is not None
    return {"exists": exists, "message_id": message_id}


@router.get("/")
async def list_messages(
    limit: int = Query(50, le=200),
    offset: int = 0,
    status: Optional[str] = None,
    category: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
):
    """UC-26: Live feed of recent WA messages for Dashboard."""
    q = select(WhatsAppMessage).order_by(desc(WhatsAppMessage.received_at))
    if status:
        q = q.where(WhatsAppMessage.status == status)
    if category:
        q = q.where(WhatsAppMessage.category == category)
    q = q.offset(offset).limit(limit)
    result = await db.execute(q)
    msgs = result.scalars().all()
    return [_msg_dict(m) for m in msgs]


@router.get("/needs-review")
async def needs_review(db: AsyncSession = Depends(get_db)):
    """UC-72: Messages requiring manual director review."""
    result = await db.execute(
        select(WhatsAppMessage)
        .where(WhatsAppMessage.status.in_(["needs_review", "ambiguous"]))
        .order_by(desc(WhatsAppMessage.received_at))
        .limit(50)
    )
    msgs = result.scalars().all()
    return [_msg_dict(m) for m in msgs]


@router.patch("/{msg_id}")
async def update_message_status(msg_id: int, data: MessageReview, db: AsyncSession = Depends(get_db)):
    """UC-72: Director resolves a review item."""
    msg = await db.get(WhatsAppMessage, msg_id)
    if not msg:
        from fastapi import HTTPException
        raise HTTPException(404, "Message not found")
    msg.status = data.status
    if data.review_note:
        msg.review_note = data.review_note
    await db.commit()
    return {"status": "updated", "id": msg_id}


@router.get("/stats")
async def message_stats(db: AsyncSession = Depends(get_db)):
    """Stats for dashboard widget."""
    from sqlalchemy import func
    total_q = await db.execute(select(func.count()).select_from(WhatsAppMessage))
    total = total_q.scalar()
    review_q = await db.execute(
        select(func.count()).select_from(WhatsAppMessage)
        .where(WhatsAppMessage.status.in_(["needs_review", "ambiguous"]))
    )
    needs_review_count = review_q.scalar()
    today_q = await db.execute(
        select(func.count()).select_from(WhatsAppMessage)
        .where(func.date(WhatsAppMessage.received_at) == date.today())
    )
    today_count = today_q.scalar()
    return {
        "total": total,
        "needs_review": needs_review_count,
        "today": today_count,
    }


def _msg_dict(m: WhatsAppMessage) -> dict:
    return {
        "id": m.id,
        "message_id": m.message_id,
        "sender_phone": m.sender_phone,
        "sender_name": m.sender_name,
        "sender_id": m.sender_id,
        "content": m.content,
        "media_type": m.media_type,
        "category": m.category,
        "confidence": m.confidence,
        "lang": m.lang,
        "status": m.status,
        "extracted_data": m.extracted_data,
        "review_note": m.review_note,
        "received_at": m.received_at.isoformat() if m.received_at else None,
    }
