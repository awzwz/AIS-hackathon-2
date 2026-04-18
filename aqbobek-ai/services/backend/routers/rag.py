import httpx
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from config import settings

router = APIRouter()


class RAGQuery(BaseModel):
    question: str
    simplify: bool = False  # True = convert to bullet-point checklist


@router.post("/query")
async def query_rag(body: RAGQuery):
    async with httpx.AsyncClient(timeout=60) as client:
        resp = await client.post(
            f"{settings.NLP_SERVICE_URL}/rag/query",
            json={"question": body.question, "simplify": body.simplify},
        )
    if resp.status_code != 200:
        return {"error": "RAG service unavailable", "answer": "Сервис временно недоступен"}
    return resp.json()


@router.post("/index")
async def index_documents():
    """Trigger re-indexing of order documents"""
    async with httpx.AsyncClient(timeout=120) as client:
        resp = await client.post(f"{settings.NLP_SERVICE_URL}/rag/index")
    return resp.json() if resp.status_code == 200 else {"error": "Failed"}
