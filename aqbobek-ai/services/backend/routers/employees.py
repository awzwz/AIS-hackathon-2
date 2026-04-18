from typing import Optional
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel

from db.database import get_db
from db.models import Employee

router = APIRouter()


class EmployeeUpdate(BaseModel):
    telegram_id: Optional[int] = None
    whatsapp_phone: Optional[str] = None
    is_active: Optional[bool] = None


@router.get("/")
async def get_employees(role: Optional[str] = None, db: AsyncSession = Depends(get_db)):
    query = select(Employee)
    if role:
        query = query.where(Employee.role == role)
    query = query.order_by(Employee.full_name)
    result = await db.execute(query)
    employees = result.scalars().all()
    return [_emp_to_dict(e) for e in employees]


@router.get("/teachers")
async def get_teachers(db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(Employee).where(Employee.role == "teacher", Employee.is_active == True)
        .order_by(Employee.full_name)
    )
    return [_emp_to_dict(e) for e in result.scalars().all()]


@router.get("/by-phone/{phone}")
async def get_by_phone(phone: str, db: AsyncSession = Depends(get_db)):
    """UC-76: Resolve WhatsApp phone number to employee."""
    result = await db.execute(
        select(Employee).where(Employee.whatsapp_phone == phone)
    )
    emp = result.scalar_one_or_none()
    if not emp:
        return None
    return _emp_to_dict(emp)


@router.patch("/{employee_id}")
async def update_employee(employee_id: int, data: EmployeeUpdate, db: AsyncSession = Depends(get_db)):
    emp = await db.get(Employee, employee_id)
    if not emp:
        from fastapi import HTTPException
        raise HTTPException(404, "Employee not found")
    if data.telegram_id is not None:
        emp.telegram_id = data.telegram_id
    if data.whatsapp_phone is not None:
        emp.whatsapp_phone = data.whatsapp_phone
    if data.is_active is not None:
        emp.is_active = data.is_active
    await db.commit()
    return _emp_to_dict(emp)


def _emp_to_dict(e: Employee):
    return {
        "id": e.id, "full_name": e.full_name, "role": e.role,
        "subjects": e.subjects or [], "weekly_hours": e.weekly_hours,
        "room_number": e.room_number, "telegram_id": e.telegram_id,
        "whatsapp_phone": e.whatsapp_phone, "is_active": e.is_active,
    }
