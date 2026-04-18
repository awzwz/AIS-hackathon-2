import json
import os
import re
from datetime import date
from pathlib import Path
from typing import Optional
from contextlib import asynccontextmanager

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from openai import AsyncOpenAI

from prompts.classifier import CLASSIFIER_SYSTEM, CLASSIFIER_USER
from prompts.extractors import (
    ATTENDANCE_SYSTEM, ATTENDANCE_USER,
    CORRECTION_SYSTEM, CORRECTION_USER,
    INCIDENT_SYSTEM, INCIDENT_USER,
    TEACHER_ABSENCE_SYSTEM, TEACHER_ABSENCE_USER,
    VOICE_TASK_SYSTEM, VOICE_TASK_USER,
)

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
client = AsyncOpenAI(api_key=OPENAI_API_KEY)

# RAG components
rag_chain = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global rag_chain
    rag_chain = await _init_rag()
    yield


app = FastAPI(title="Aqbobek NLP Service", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


def _enrich_attendance_from_plain_text(message: str, data: dict) -> dict:
    """Если модель вернула class_name, но потеряла число присутствующих — вытащить из текста."""
    if not isinstance(data, dict) or not data.get("class_name"):
        return data
    if data.get("present") is not None:
        return data
    absent = data.get("absent")
    if absent not in (None, 0):
        return data
    text = message or ""
    patterns = [
        r"(?:было|есть|сегодня)\s+(\d{1,3})\s*(?:ученик|учеников|детей|дети|оқушы|балалар|бала|человек)",
        r"(\d{1,3})\s*(?:ученик|учеников|детей|дети|оқушы|балалар|бала|человек)\s+(?:присутств|на\s+месте|здесь|келді|бар)",
        r"(?:присутств(?:ует|уют)|на\s+месте)[^\d]{0,12}(\d{1,3})\s*(?:ученик|дет|оқушы|бала|чел)",
    ]
    for pat in patterns:
        m = re.search(pat, text, re.IGNORECASE)
        if not m:
            continue
        n = int(m.group(1))
        if 1 <= n <= 50:
            out = {**data, "present": n, "absent": 0 if absent in (None, 0) else absent}
            if out.get("total") in (None, 0):
                out["total"] = n
            return out
    return data


async def _gpt(system: str, user: str, json_mode: bool = True) -> dict | str:
    kwargs = {"response_format": {"type": "json_object"}} if json_mode else {}
    resp = await client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[{"role": "system", "content": system}, {"role": "user", "content": user}],
        temperature=0,
        **kwargs,
    )
    content = resp.choices[0].message.content
    if json_mode:
        return json.loads(content)
    return content


# ─── CLASSIFY ────────────────────────────────────────────────────────────────

class ClassifyRequest(BaseModel):
    message: str
    sender_name: Optional[str] = None
    sender_phone: Optional[str] = None


@app.post("/classify")
async def classify_message(req: ClassifyRequest):
    result = await _gpt(CLASSIFIER_SYSTEM, CLASSIFIER_USER.format(message=req.message))
    return result


# ─── EXTRACT ─────────────────────────────────────────────────────────────────

class ExtractRequest(BaseModel):
    message: str
    category: str


@app.post("/extract")
async def extract_data(req: ExtractRequest):
    category = req.category.upper()
    if category == "ATTENDANCE":
        result = await _gpt(ATTENDANCE_SYSTEM, ATTENDANCE_USER.format(message=req.message))
        result = _enrich_attendance_from_plain_text(req.message, result)
    elif category == "CORRECTION":
        result = await _gpt(CORRECTION_SYSTEM, CORRECTION_USER.format(message=req.message))
        result["is_correction"] = True
    elif category == "INCIDENT":
        result = await _gpt(INCIDENT_SYSTEM, INCIDENT_USER.format(message=req.message))
    elif category == "TEACHER_ABSENCE":
        result = await _gpt(TEACHER_ABSENCE_SYSTEM, TEACHER_ABSENCE_USER.format(message=req.message))
    else:
        return {"error": f"Unknown category: {category}"}
    return result


@app.post("/extract/teacher-absence")
async def extract_teacher_absence(body: dict):
    text = body.get("text", "")
    result = await _gpt(TEACHER_ABSENCE_SYSTEM, TEACHER_ABSENCE_USER.format(message=text))
    return result


# ─── VOICE ───────────────────────────────────────────────────────────────────

@app.post("/voice/transcribe")
async def transcribe_voice(audio: UploadFile = File(...)):
    """Whisper-only transcription — returns transcript without task extraction."""
    audio_bytes = await audio.read()
    transcript_resp = await client.audio.transcriptions.create(
        model="whisper-1",
        file=(audio.filename or "audio.ogg", audio_bytes, audio.content_type or "audio/ogg"),
        language="ru",
    )
    return {"transcript": transcript_resp.text}


@app.post("/voice/process")
async def process_voice(audio: UploadFile = File(...)):
    audio_bytes = await audio.read()
    transcript_resp = await client.audio.transcriptions.create(
        model="whisper-1",
        file=(audio.filename or "audio.webm", audio_bytes, audio.content_type or "audio/webm"),
        language="ru",
    )
    transcript = transcript_resp.text

    # Extract tasks
    tasks = await _extract_tasks(transcript)
    return {"transcript": transcript, "tasks": tasks}


@app.post("/voice/from-text")
async def process_text_as_voice(body: dict):
    text = body.get("text", "")
    tasks = await _extract_tasks(text)
    return {"transcript": text, "tasks": tasks}


async def _extract_tasks(text: str) -> list:
    today_str = str(date.today())
    result = await _gpt(
        VOICE_TASK_SYSTEM.format(today=today_str),
        VOICE_TASK_USER.format(text=text)
    )
    if isinstance(result, list):
        return result
    if isinstance(result, dict) and "tasks" in result:
        return result["tasks"]
    return []


# ─── RAG ─────────────────────────────────────────────────────────────────────

class RAGQuery(BaseModel):
    question: str
    simplify: bool = False


@app.post("/rag/query")
async def query_rag(body: RAGQuery):
    global rag_chain
    if not rag_chain:
        return {"answer": "База знаний ещё не проиндексирована. Подождите немного.", "sources": []}

    try:
        docs = rag_chain["retriever"].invoke(body.question)
        context = "\n\n---\n\n".join([d.page_content for d in docs[:4]])

        if body.simplify:
            system = """Ты помощник директора школы. На основе предоставленного фрагмента нормативного документа
переведи сложный чиновничий язык в понятный чек-лист на русском языке.
Формат: маркированный список с конкретными пунктами для учителей.
Начни сразу с чек-листа, без вступления."""
            user = f"Документ:\n{context}\n\nВопрос/тема: {body.question}\n\nСделай чек-лист:"
        else:
            system = """Ты юридический ассистент директора казахстанской школы.
Отвечай на вопросы строго на основе предоставленных фрагментов нормативных документов.
Если ответа нет в документах — так и скажи. Отвечай на русском языке, кратко и по делу."""
            user = f"Фрагменты документов:\n{context}\n\nВопрос: {body.question}"

        answer = await _gpt(system, user, json_mode=False)
        sources = list(set([d.metadata.get("source", "") for d in docs if d.metadata.get("source")]))
        return {"answer": answer, "sources": sources, "context_used": len(docs)}
    except Exception as e:
        return {"answer": f"Ошибка при поиске: {str(e)}", "sources": []}


@app.post("/rag/index")
async def index_documents():
    global rag_chain
    rag_chain = await _init_rag(force=True)
    return {"status": "indexed", "success": rag_chain is not None}


async def _init_rag(force: bool = False):
    try:
        from langchain_openai import OpenAIEmbeddings, ChatOpenAI
        from langchain_chroma import Chroma
        from langchain_community.document_loaders import PyPDFLoader
        from langchain.text_splitter import RecursiveCharacterTextSplitter

        chromadb_host = os.getenv("CHROMADB_HOST", "chromadb")
        chromadb_port = int(os.getenv("CHROMADB_PORT", "8000"))

        embeddings = OpenAIEmbeddings(
            model="text-embedding-3-small",
            api_key=OPENAI_API_KEY
        )

        import chromadb as cdb
        chroma_client = cdb.HttpClient(host=chromadb_host, port=chromadb_port)

        vectorstore = Chroma(
            client=chroma_client,
            collection_name="aqbobek_orders",
            embedding_function=embeddings,
        )

        # Check if already indexed
        existing = vectorstore._collection.count()
        if existing > 0 and not force:
            retriever = vectorstore.as_retriever(search_kwargs={"k": 4})
            return {"retriever": retriever, "vectorstore": vectorstore}

        # Index PDF documents
        orders_path = Path("/app/data/orders")
        if not orders_path.exists():
            return None

        splitter = RecursiveCharacterTextSplitter(chunk_size=800, chunk_overlap=100)
        all_docs = []

        for pdf_file in orders_path.glob("*.pdf"):
            try:
                loader = PyPDFLoader(str(pdf_file))
                docs = loader.load()
                chunks = splitter.split_documents(docs)
                for chunk in chunks:
                    chunk.metadata["source"] = pdf_file.stem
                all_docs.extend(chunks)
            except Exception as e:
                print(f"Failed to load {pdf_file}: {e}")

        if all_docs:
            vectorstore.add_documents(all_docs)

        retriever = vectorstore.as_retriever(search_kwargs={"k": 4})
        return {"retriever": retriever, "vectorstore": vectorstore}

    except Exception as e:
        print(f"RAG init failed: {e}")
        return None


# ─── HEALTH ──────────────────────────────────────────────────────────────────

@app.get("/health")
async def health():
    return {"status": "ok", "service": "nlp-service", "rag_ready": rag_chain is not None}
