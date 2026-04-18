"""
Aqbobek Bot Service — полный охват всех Use Cases (UC-01 … UC-80).

UC группы:
  A  (01–09)  Attendance
  B  (10–17)  Incidents
  C  (18–21)  Teacher Absence
  D  (22–25)  Other teacher messages
  F  (51–58)  Telegram notifications
  G  (64–72)  System UCs
"""
import os
import asyncio
import logging
from contextlib import asynccontextmanager
from datetime import date, timedelta

import httpx
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from telegram import Bot
from telegram.constants import ParseMode

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# ─── ENV ──────────────────────────────────────────────────────────────────────

GREEN_API_INSTANCE   = os.getenv("GREEN_API_INSTANCE", "")
GREEN_API_TOKEN      = os.getenv("GREEN_API_TOKEN", "")
GREEN_API_URL        = os.getenv("GREEN_API_URL", "https://api.green-api.com")
WHATSAPP_GROUP_ID    = os.getenv("WHATSAPP_GROUP_ID", "")
TELEGRAM_BOT_TOKEN   = os.getenv("TELEGRAM_BOT_TOKEN", "")
DIRECTOR_TELEGRAM_ID = os.getenv("DIRECTOR_TELEGRAM_ID", "")
STOLOVAYA_TELEGRAM_ID = os.getenv("STOLOVAYA_TELEGRAM_ID", "")   # UC-09
BACKEND_URL          = os.getenv("BACKEND_URL", "http://backend:8000")
NLP_URL              = os.getenv("NLP_SERVICE_URL", "http://nlp-service:8002")

# Classification confidence thresholds
CONFIDENCE_MIN  = 0.50   # below → needs_review (UC-72)
CONFIDENCE_GOOD = 0.70   # above → auto-process without extra review

telegram_bot: Bot = None
scheduler = AsyncIOScheduler()


@asynccontextmanager
async def lifespan(app: FastAPI):
    global telegram_bot
    if TELEGRAM_BOT_TOKEN:
        telegram_bot = Bot(token=TELEGRAM_BOT_TOKEN)

    # UC-09: Daily cafeteria summary at 09:00
    scheduler.add_job(send_cafeteria_report, "cron", hour=9, minute=0, id="cafeteria_report")
    # Polling fallback: fetch missed webhooks every 30 seconds
    if GREEN_API_INSTANCE and GREEN_API_TOKEN:
        scheduler.add_job(poll_green_api, "interval", seconds=30, id="green_api_poll")
    scheduler.start()
    logger.info("Bot service started")
    yield
    scheduler.shutdown()


app = FastAPI(title="Aqbobek Bot Service", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


# ─── GREEN API WEBHOOK ────────────────────────────────────────────────────────

@app.post("/webhook/whatsapp")
async def whatsapp_webhook(request: Request):
    """UC-64: Receive events from Green API."""
    try:
        body = await request.json()
    except Exception:
        return {"status": "ignored"}

    if body.get("typeWebhook") != "incomingMessageReceived":
        return {"status": "ignored"}

    msg_data    = body.get("messageData", {})
    sender_data = body.get("senderData", {})
    chat_id     = sender_data.get("chatId", "")
    message_id  = body.get("idMessage", "")

    # Only process target group (or all direct messages if no group set)
    if WHATSAPP_GROUP_ID and chat_id != WHATSAPP_GROUP_ID:
        return {"status": "not_target_group"}

    media_type   = _get_media_type(msg_data)
    text_data    = msg_data.get("textMessageData", {})
    message_text = text_data.get("textMessage", "").strip()
    sender_name  = sender_data.get("senderName", "")
    sender_phone = sender_data.get("sender", "").replace("@c.us", "")

    # Voice/audio message → transcribe then process
    if media_type == "audio":
        audio_data = msg_data.get("voiceMessageData") or msg_data.get("audioMessageData") or {}
        download_url = audio_data.get("downloadUrl", "")
        asyncio.create_task(_process_voice_message(
            message_id=message_id, download_url=download_url,
            sender_name=sender_name, sender_phone=sender_phone,
        ))
        return {"status": "processing_voice"}

    # UC-25: Media/sticker without text → mark as media, skip NLP
    if not message_text:
        asyncio.create_task(_save_message(
            message_id=message_id, sender_phone=sender_phone, sender_name=sender_name,
            content="[media]", media_type=media_type, category="IRRELEVANT", status="media",
        ))
        return {"status": "media_ignored"}

    logger.info(f"WA msg from {sender_name} ({sender_phone}): {message_text[:80]}")

    asyncio.create_task(_process_message(
        message_id=message_id, message_text=message_text,
        sender_name=sender_name, sender_phone=sender_phone, media_type=media_type,
    ))
    return {"status": "processing"}


def _get_media_type(msg_data: dict) -> str:
    for key, mtype in [
        ("textMessageData",  "text"),
        ("imageMessageData", "image"),
        ("audioMessageData", "audio"),
        ("voiceMessageData", "audio"),
        ("stickerMessageData", "sticker"),
        ("videoMessageData", "video"),
        ("documentMessageData", "document"),
    ]:
        if msg_data.get(key):
            return mtype
    return "unknown"


# ─── MAIN PROCESSING PIPELINE ────────────────────────────────────────────────

async def _process_message(
    message_id: str,
    message_text: str,
    sender_name: str,
    sender_phone: str,
    media_type: str = "text",
):
    """UC-64..72: Full pipeline: dedup → classify → extract → dispatch."""
    async with httpx.AsyncClient(timeout=30) as client:

        # UC-65: Deduplication check
        try:
            dup = await client.get(f"{BACKEND_URL}/api/messages/check/{message_id}", timeout=5)
            if dup.status_code == 200 and dup.json().get("exists"):
                logger.info(f"Duplicate {message_id}, skipping")
                return
        except Exception:
            pass  # if check fails, proceed — safe to store duplicate once

        # UC-76: Resolve sender phone → employee
        sender_employee = await _resolve_sender(client, sender_phone)

        # ── Stage 1: Classify ─────────────────────────────────────────────────
        try:
            clf = await client.post(
                f"{NLP_URL}/classify",
                json={"message": message_text, "sender_name": sender_name, "sender_phone": sender_phone},
            )
            result = clf.json()
        except Exception as e:
            logger.error(f"Classification failed: {e}")
            await _save_message(
                message_id=message_id, sender_phone=sender_phone, sender_name=sender_name,
                content=message_text, media_type=media_type, category="UNKNOWN",
                status="error", review_note=f"Ошибка классификации: {e}",
            )
            return

        category   = result.get("category", "IRRELEVANT")
        secondary  = result.get("secondary")  # mixed messages support
        confidence = float(result.get("confidence", 0.0))
        lang       = result.get("lang", "ru")
        logger.info(f"  → {category} (secondary={secondary}) ({confidence:.2f}) [{lang}]")

        # UC-24: Irrelevant → save and stop
        if category == "IRRELEVANT":
            await _save_message(
                message_id=message_id, sender_phone=sender_phone, sender_name=sender_name,
                content=message_text, media_type=media_type,
                category=category, confidence=confidence, lang=lang, status="irrelevant",
            )
            return

        # UC-72/80: Very low confidence → needs_review
        if confidence < CONFIDENCE_MIN:
            await _save_message(
                message_id=message_id, sender_phone=sender_phone, sender_name=sender_name,
                content=message_text, media_type=media_type,
                category=category, confidence=confidence, lang=lang,
                status="needs_review",
                review_note=f"Низкая уверенность ({confidence:.0%}). Проверьте вручную.",
            )
            await _notify_director(
                f"⚠️ Требует проверки\n"
                f"👤 {sender_name}: «{message_text[:150]}»\n"
                f"🤖 {category} · уверенность {confidence:.0%}"
            )
            return

        # ── Stage 2: Extract ──────────────────────────────────────────────────
        extracted = {}
        try:
            ext = await client.post(
                f"{NLP_URL}/extract",
                json={"message": message_text, "category": category},
            )
            extracted = ext.json()
        except Exception as e:
            logger.error(f"Extraction failed: {e}")

        # UC-08: Attendance/Correction without class → ambiguous
        if category in ("ATTENDANCE", "CORRECTION") and not extracted.get("class_name"):
            hint = ""
            if sender_employee:
                # Try to infer class from teacher's schedule
                hint = f"Учитель: {sender_employee.get('full_name','?')}"
            await _save_message(
                message_id=message_id, sender_phone=sender_phone, sender_name=sender_name,
                content=message_text, media_type=media_type,
                category=category, confidence=confidence, lang=lang,
                status="ambiguous", extracted_data=extracted,
                review_note=f"Класс не распознан. {hint}",
            )
            await _notify_director(
                f"❓ Посещаемость без класса\n"
                f"👤 {sender_name}: «{message_text}»\n"
                f"{hint}\nУточните класс в Dashboard."
            )
            return

        # UC-76: Unknown sender + sensitive data → soft flag
        review_note = None
        if sender_employee is None and category in ("ATTENDANCE", "CORRECTION", "TEACHER_ABSENCE"):
            review_note = f"Отправитель не найден в базе: {sender_phone}"

        status = "needs_review" if (review_note and confidence < CONFIDENCE_GOOD) else "processed"

        # Persist message log
        await _save_message(
            message_id=message_id, sender_phone=sender_phone, sender_name=sender_name,
            content=message_text, media_type=media_type,
            category=category, confidence=confidence, lang=lang,
            status=status, extracted_data=extracted, review_note=review_note,
        )

        # ── Dispatch primary + secondary (mixed messages) ────────────────────
        categories_to_dispatch = [category]
        if secondary and secondary != category and secondary != "IRRELEVANT":
            categories_to_dispatch.append(secondary)

        for cat in categories_to_dispatch:
            ext = extracted if cat == category else await _extract_for_category(client, message_text, cat)
            await _dispatch(client, cat, ext, message_text, sender_name)


# ─── DISPATCH HELPERS ────────────────────────────────────────────────────────

async def _extract_for_category(client: httpx.AsyncClient, message_text: str, category: str) -> dict:
    """Run stage-2 extraction for a given category (used for secondary/mixed)."""
    try:
        resp = await client.post(f"{NLP_URL}/extract", json={"message": message_text, "category": category})
        return resp.json()
    except Exception:
        return {}


async def _dispatch(client: httpx.AsyncClient, category: str, extracted: dict, message_text: str, sender_name: str):
    """Route to the correct handler by category."""
    if category == "ATTENDANCE":
        await _handle_attendance(client, extracted, message_text, sender_name)
    elif category == "CORRECTION":
        await _handle_correction(client, extracted, message_text, sender_name)
    elif category == "INCIDENT":
        await _handle_incident(client, extracted, sender_name, message_text)
    elif category == "TEACHER_ABSENCE":
        await _handle_teacher_absence(client, extracted, sender_name, message_text)
    elif category == "TASK_DONE":
        await _notify_director(f"✅ Задача выполнена!\n👤 {sender_name}:\n«{message_text}»")
    elif category == "REQUEST":
        await _notify_director(f"❓ Запрос от {sender_name}:\n«{message_text}»")


# ─── VOICE MESSAGE HANDLER ───────────────────────────────────────────────────

async def _process_voice_message(message_id: str, download_url: str, sender_name: str, sender_phone: str):
    """Download voice from Green API → Whisper → normal pipeline."""
    async with httpx.AsyncClient(timeout=60) as client:
        # UC-65: Dedup check
        try:
            dup = await client.get(f"{BACKEND_URL}/api/messages/check/{message_id}", timeout=5)
            if dup.status_code == 200 and dup.json().get("exists"):
                return
        except Exception:
            pass

        if not download_url:
            logger.warning(f"Voice message {message_id} has no downloadUrl")
            await _save_message(
                message_id=message_id, sender_phone=sender_phone, sender_name=sender_name,
                content="[voice:no_url]", media_type="audio", category="UNKNOWN", status="error",
                review_note="Голосовое сообщение без ссылки на файл",
            )
            return

        # Download audio
        try:
            audio_resp = await client.get(download_url, timeout=30)
            audio_bytes = audio_resp.content
            content_type = audio_resp.headers.get("content-type", "audio/ogg")
        except Exception as e:
            logger.error(f"Failed to download voice {message_id}: {e}")
            await _save_message(
                message_id=message_id, sender_phone=sender_phone, sender_name=sender_name,
                content="[voice:download_failed]", media_type="audio", category="UNKNOWN", status="error",
                review_note=f"Ошибка загрузки аудио: {e}",
            )
            return

        # Transcribe via NLP service
        try:
            files = {"audio": ("voice.ogg", audio_bytes, content_type)}
            nlp_resp = await client.post(f"{NLP_URL}/voice/transcribe", files=files, timeout=30)
            transcript = nlp_resp.json().get("transcript", "").strip()
        except Exception as e:
            logger.error(f"Transcription failed for {message_id}: {e}")
            await _save_message(
                message_id=message_id, sender_phone=sender_phone, sender_name=sender_name,
                content="[voice:transcription_failed]", media_type="audio", category="UNKNOWN", status="error",
                review_note=f"Ошибка транскрипции: {e}",
            )
            return

        if not transcript:
            await _save_message(
                message_id=message_id, sender_phone=sender_phone, sender_name=sender_name,
                content="[voice:empty_transcript]", media_type="audio", category="IRRELEVANT", status="media",
            )
            return

        logger.info(f"Voice from {sender_name}: {transcript[:80]}")

    # Feed transcript through the normal pipeline
    await _process_message(
        message_id=message_id, message_text=transcript,
        sender_name=sender_name, sender_phone=sender_phone, media_type="audio",
    )


# ─── GREEN API POLLING FALLBACK ───────────────────────────────────────────────

async def poll_green_api():
    """Polling fallback — fetch one notification, process it, then delete it."""
    receive_url = (
        f"{GREEN_API_URL}/waInstance{GREEN_API_INSTANCE}"
        f"/receiveNotification/{GREEN_API_TOKEN}"
    )
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.get(receive_url)
            if resp.status_code != 200:
                return
            payload = resp.json()
            if not payload:
                return  # queue empty

            receipt_id = payload.get("receiptId")
            body = payload.get("body", {})

            # Only process incoming messages (same as webhook)
            if body.get("typeWebhook") == "incomingMessageReceived":
                msg_data    = body.get("messageData", {})
                sender_data = body.get("senderData", {})
                chat_id     = sender_data.get("chatId", "")
                message_id  = body.get("idMessage", "")

                if not WHATSAPP_GROUP_ID or chat_id == WHATSAPP_GROUP_ID:
                    media_type   = _get_media_type(msg_data)
                    text_data    = msg_data.get("textMessageData", {})
                    message_text = text_data.get("textMessage", "").strip()
                    sender_name  = sender_data.get("senderName", "")
                    sender_phone = sender_data.get("sender", "").replace("@c.us", "")

                    if media_type == "audio":
                        audio_data   = msg_data.get("voiceMessageData") or msg_data.get("audioMessageData") or {}
                        download_url = audio_data.get("downloadUrl", "")
                        asyncio.create_task(_process_voice_message(
                            message_id=message_id, download_url=download_url,
                            sender_name=sender_name, sender_phone=sender_phone,
                        ))
                    elif message_text:
                        asyncio.create_task(_process_message(
                            message_id=message_id, message_text=message_text,
                            sender_name=sender_name, sender_phone=sender_phone, media_type=media_type,
                        ))

            # Always delete processed notification from queue
            if receipt_id:
                delete_url = (
                    f"{GREEN_API_URL}/waInstance{GREEN_API_INSTANCE}"
                    f"/deleteNotification/{GREEN_API_TOKEN}/{receipt_id}"
                )
                await client.delete(delete_url)

    except Exception as e:
        logger.error(f"Green API poll error: {e}")


# ─── ATTENDANCE HANDLERS ──────────────────────────────────────────────────────

async def _handle_attendance(client: httpx.AsyncClient, data: dict, raw: str, sender_name: str):
    """UC-01..06: Save attendance."""
    if not data.get("class_name"):
        return
    try:
        await client.post(f"{BACKEND_URL}/api/attendance/", json={
            "class_name":    data["class_name"],
            "present":       data.get("present"),
            "absent":        data.get("absent"),
            "total":         data.get("total"),
            "absent_names":  data.get("absent_names", []),
            "note":          data.get("note", ""),
            "raw_message":   raw,
            "is_correction": False,
        })
        logger.info(f"Attendance saved: {data['class_name']}")
    except Exception as e:
        logger.error(f"Failed to save attendance: {e}")


async def _handle_correction(client: httpx.AsyncClient, data: dict, raw: str, sender_name: str):
    """UC-07: Teacher corrects previously submitted attendance."""
    if not data.get("class_name"):
        await _notify_director(
            f"📝 Исправление от {sender_name}, но класс не указан:\n«{raw}»"
        )
        return
    try:
        await client.post(f"{BACKEND_URL}/api/attendance/", json={
            "class_name":    data["class_name"],
            "present":       data.get("present"),
            "absent":        data.get("absent"),
            "total":         data.get("total"),
            "absent_names":  data.get("absent_names", []),
            "note":          data.get("note", ""),
            "raw_message":   raw,
            "is_correction": True,
        })
        logger.info(f"Attendance corrected: {data['class_name']}")
        await _notify_director(
            f"📝 Исправление посещаемости\n"
            f"👤 {sender_name} · Класс {data['class_name']}\n«{raw}»"
        )
    except Exception as e:
        logger.error(f"Failed to save correction: {e}")


# ─── INCIDENT HANDLER ────────────────────────────────────────────────────────

async def _handle_incident(client: httpx.AsyncClient, data: dict, sender_name: str, raw: str):
    """UC-10..17: Save incident and alert appropriately."""
    urgency       = data.get("urgency", "normal")
    incident_type = data.get("incident_type", "OTHER")
    summary       = data.get("summary") or raw[:200]
    location      = data.get("location", "—")
    assignee_role = data.get("assignee_role", "администрация")

    try:
        await client.post(f"{BACKEND_URL}/api/tasks/", json={
            "title":         summary,
            "description":   f"Сообщил: {sender_name}\nМесто: {location}\n\n{raw}",
            "assignee_name": assignee_role,
            "priority":      "urgent" if urgency == "urgent" else "normal",
            "source":        "whatsapp",
            "incident_type": incident_type,
        })
    except Exception as e:
        logger.error(f"Failed to save incident task: {e}")

    # UC-13/14/15: Urgent alerts with type-specific headers
    if urgency == "urgent":
        headers = {
            "MEDICAL":    "🚨 МЕДИЦИНСКИЙ ИНЦИДЕНТ",
            "SAFETY":     "🔥 УГРОЗА БЕЗОПАСНОСТИ",
            "DISCIPLINE": "⚔️ НАРУШЕНИЕ ДИСЦИПЛИНЫ",
        }
        header = headers.get(incident_type, "🚨 СРОЧНЫЙ ИНЦИДЕНТ")
        await _notify_director(
            f"{header}\n"
            f"📍 {location}\n"
            f"👤 {sender_name}\n"
            f"📝 {summary}\n"
            f"➡️ Ответственный: {assignee_role}"
        )
    else:
        # UC-10..12/16: Normal incident
        await _notify_director(
            f"🔧 Инцидент [{incident_type}]\n"
            f"📍 {location} · {assignee_role}\n"
            f"👤 {sender_name}: {summary}"
        )


# ─── TEACHER ABSENCE HANDLER ──────────────────────────────────────────────────

async def _handle_teacher_absence(client: httpx.AsyncClient, data: dict, sender_name: str, raw: str):
    """UC-18..21: Teacher absence → notify director → trigger auto-substitution."""
    teacher_name = data.get("teacher_name") or sender_name
    absence_date = data.get("absence_date", "today")
    reason       = data.get("reason", "не указано")
    partial      = data.get("partial", False)
    partial_note = data.get("partial_note", "")

    # Resolve date string to ISO
    if absence_date == "today":
        resolved_date = str(date.today())
    elif absence_date == "tomorrow":
        resolved_date = str(date.today() + timedelta(days=1))
    else:
        resolved_date = absence_date  # already YYYY-MM-DD

    kind = "Частичное отсутствие" if partial else "Отсутствие"
    await _notify_director(
        f"⚠️ {kind} учителя!\n"
        f"👤 {teacher_name}\n"
        f"📅 {resolved_date}\n"
        f"📝 Причина: {reason}\n"
        + (f"⏰ {partial_note}\n" if partial_note else "")
        + f"🔄 Запрос на подбор замены отправлен."
    )

    # UC-19: Auto-trigger substitution
    try:
        await client.post(f"{BACKEND_URL}/api/substitution/", json={
            "teacher_name": teacher_name,
            "absence_date": resolved_date,
        }, timeout=15)
    except Exception as e:
        logger.warning(f"Auto-substitution failed for {teacher_name}: {e}")


# ─── HELPERS ─────────────────────────────────────────────────────────────────

async def _resolve_sender(client: httpx.AsyncClient, phone: str):
    """UC-76: Resolve phone number → employee record."""
    if not phone:
        return None
    try:
        resp = await client.get(f"{BACKEND_URL}/api/employees/by-phone/{phone}", timeout=5)
        if resp.status_code == 200:
            return resp.json()  # may be null JSON
    except Exception:
        pass
    return None


async def _save_message(**kwargs):
    """UC-69: Persist every message to backend DB (fire-and-forget)."""
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            await client.post(f"{BACKEND_URL}/api/messages/", json=kwargs)
    except Exception as e:
        logger.warning(f"Failed to persist message: {e}")


async def _notify_director(message: str):
    """UC-52: Telegram notification to director."""
    if not telegram_bot or not DIRECTOR_TELEGRAM_ID:
        logger.info(f"[TELEGRAM MOCK] Director: {message[:120]}")
        return
    try:
        await telegram_bot.send_message(
            chat_id=DIRECTOR_TELEGRAM_ID, text=message, parse_mode=ParseMode.HTML,
        )
    except Exception as e:
        logger.error(f"Telegram notify failed: {e}")


# ─── TELEGRAM ENDPOINTS ───────────────────────────────────────────────────────

@app.post("/notify/substitution")
async def notify_substitution(body: dict):
    """UC-48/54/55: Notify substitute teachers + director about failures."""
    results     = body.get("results", [])
    target_date = body.get("date", str(date.today()))

    for r in results:
        if r.get("status") != "assigned" or not r.get("substitute_id"):
            continue
        msg = (
            f"📋 <b>Замена урока</b>\n"
            f"📅 {target_date}\n"
            f"🏫 {r['class_name']} · {r.get('subject', '—')}\n"
            f"⏰ Урок №{r['lesson_number']} ({r.get('start_time','')}–{r.get('end_time','')})\n"
            f"🚪 Кабинет: {r.get('room', '—')}\n"
            f"👤 Вместо: {r.get('original_teacher', '—')}"
        )
        await _notify_teacher_by_id(r["substitute_id"], msg)

    # UC-55: Notify director about cancelled lessons
    cancelled = [r for r in results if r.get("status") == "cancelled"]
    if cancelled:
        lines = "\n".join(
            f"  • Урок {r['lesson_number']} · {r['class_name']} · {r.get('subject','—')}"
            for r in cancelled
        )
        await _notify_director(
            f"❌ Замена не найдена ({len(cancelled)} уроков):\n{lines}\nУроки отменены."
        )

    return {"status": "notified"}


@app.post("/notify/tasks")
async def notify_tasks(body: dict):
    """UC-51: Notify task assignees."""
    for t in body.get("tasks", []):
        if not t.get("assignee_id"):
            continue
        msg = (
            f"📌 <b>Задача от директора</b>\n"
            f"📝 {t['title']}\n"
            f"⚡ Приоритет: {t.get('priority', 'normal')}"
        )
        await _notify_teacher_by_id(t["assignee_id"], msg)
    return {"status": "notified"}


async def _notify_teacher_by_id(employee_id: int, message: str):
    """Send Telegram to a specific employee by DB id."""
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            resp = await client.get(f"{BACKEND_URL}/api/employees/")
            emp = next((e for e in resp.json() if e["id"] == employee_id), None)
            if emp and emp.get("telegram_id") and telegram_bot:
                await telegram_bot.send_message(
                    chat_id=emp["telegram_id"], text=message, parse_mode=ParseMode.HTML,
                )
            else:
                logger.info(f"[MOCK] Notify emp {employee_id}: {message[:80]}")
    except Exception as e:
        logger.error(f"Failed to notify teacher {employee_id}: {e}")


# ─── UC-09: CAFETERIA SCHEDULED REPORT ───────────────────────────────────────

async def send_cafeteria_report():
    """UC-09: Daily 09:00 cafeteria summary → director + stolovaya."""
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.get(f"{BACKEND_URL}/api/attendance/summary/cafeteria")
            data = resp.json()

        total    = data.get("total_portions", 0)
        absent   = data.get("total_absent", 0)
        reported = data.get("classes_reported", 0)
        expected = data.get("classes_expected", 0)
        missing  = data.get("missing_reports", [])

        breakdown = "\n".join(
            f"  • {b['class_name']}: {b['portions']} порций"
            for b in data.get("breakdown", [])[:15]
        )
        missing_str = f"\n⏳ Не отчитались: {', '.join(missing[:10])}" if missing else ""

        msg = (
            f"🍽 <b>Сводка для столовой — {date.today()}</b>\n\n"
            f"✅ Порций заказать: <b>{total}</b>\n"
            f"❌ Отсутствует: <b>{absent}</b>\n"
            f"📊 Отчиталось: {reported}/{expected} классов"
            f"{missing_str}\n\n{breakdown}"
        )
        await _notify_director(msg)

        if STOLOVAYA_TELEGRAM_ID and telegram_bot:
            try:
                await telegram_bot.send_message(
                    chat_id=STOLOVAYA_TELEGRAM_ID,
                    text=f"🍽 <b>Порции на {date.today()}</b>\nВсего: <b>{total}</b>\n\n{breakdown}",
                    parse_mode=ParseMode.HTML,
                )
            except Exception as e:
                logger.error(f"Stolovaya notify failed: {e}")

    except Exception as e:
        logger.error(f"Cafeteria report failed: {e}")


# ─── SEND WHATSAPP ────────────────────────────────────────────────────────────

async def send_whatsapp_message(chat_id: str, message: str):
    if not GREEN_API_INSTANCE or not GREEN_API_TOKEN:
        logger.info(f"[WA MOCK] To {chat_id}: {message[:80]}")
        return
    url = f"{GREEN_API_URL}/waInstance{GREEN_API_INSTANCE}/sendMessage/{GREEN_API_TOKEN}"
    async with httpx.AsyncClient() as client:
        await client.post(url, json={"chatId": chat_id, "message": message})


@app.get("/health")
async def health():
    return {"status": "ok", "service": "bot-service"}
