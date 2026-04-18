from typing import Optional

from fastapi import APIRouter, Depends
from sqlalchemy import select, and_, extract
from sqlalchemy.ext.asyncio import AsyncSession

from db.database import get_db
from db.models import PlannedAssessment

router = APIRouter()

KIND_TITLES = {
    "TJB": "ТЖБ (тоқсандық жиынтық бағалау)",
    "BJB_1": "БЖБ 1 (бөлім бойынша, 1)",
    "BJB_2": "БЖБ 2",
    "BJB_3": "БЖБ 3",
}


def _class_to_grade(class_name: Optional[str]) -> Optional[str]:
    if not class_name:
        return None
    s = str(class_name).strip()
    if not s:
        return None
    if s[0].isdigit():
        i = 0
        while i < len(s) and s[i].isdigit():
            i += 1
        return s[:i] if i else None
    return None


def _row_to_dict(r: PlannedAssessment) -> dict:
    return {
        "id": r.id,
        "grade_label": r.grade_label,
        "subject": r.subject,
        "kind": r.kind,
        "kind_title": KIND_TITLES.get(r.kind, r.kind),
        "assessment_date": str(r.assessment_date),
        "source_sheet": r.source_sheet,
    }


@router.get("/")
async def list_planned(
    grade_label: Optional[str] = None,
    class_name: Optional[str] = None,
    month: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
):
    """Список запланированных ТЖБ/БЖБ. month: YYYY-MM."""
    g = grade_label or _class_to_grade(class_name)
    q = select(PlannedAssessment).order_by(PlannedAssessment.assessment_date, PlannedAssessment.grade_label, PlannedAssessment.subject)
    conds = []
    if g:
        conds.append(PlannedAssessment.grade_label == g)
    if month:
        try:
            y, m = map(int, month.split("-", 1))
            conds.append(
                and_(
                    extract("year", PlannedAssessment.assessment_date) == y,
                    extract("month", PlannedAssessment.assessment_date) == m,
                )
            )
        except ValueError:
            pass
    if conds:
        q = q.where(and_(*conds))
    result = await db.execute(q)
    rows = result.scalars().all()
    return [_row_to_dict(r) for r in rows]
