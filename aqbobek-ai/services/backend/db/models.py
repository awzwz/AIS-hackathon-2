from sqlalchemy import Column, Integer, String, Boolean, Date, DateTime, Text, Float, ARRAY, BigInteger, ForeignKey, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship
from db.database import Base


class Employee(Base):
    __tablename__ = "employees"
    id = Column(Integer, primary_key=True)
    full_name = Column(String(200), nullable=False)
    role = Column(String(50), default="teacher")  # teacher, admin, technical, medical, director
    subjects = Column(ARRAY(String), default=[])
    weekly_hours = Column(Integer, default=0)
    room_number = Column(String(10))
    telegram_id = Column(BigInteger)
    whatsapp_phone = Column(String(20))
    is_active = Column(Boolean, default=True)

    schedule_slots = relationship("ScheduleSlot", back_populates="teacher", foreign_keys="ScheduleSlot.teacher_id")
    substitutions = relationship("ScheduleSlot", back_populates="substitute", foreign_keys="ScheduleSlot.substitute_id")
    tasks = relationship("Task", back_populates="assignee")


class ScheduleSlot(Base):
    __tablename__ = "schedule_slots"
    id = Column(Integer, primary_key=True)
    class_name = Column(String(10), nullable=False)
    subject = Column(String(100))
    teacher_id = Column(Integer, ForeignKey("employees.id"))
    teacher_name = Column(String(200))
    room = Column(String(20))
    day_of_week = Column(Integer)   # 1=Mon, 5=Fri
    lesson_number = Column(Integer)
    start_time = Column(String(10))
    end_time = Column(String(10))
    substitute_id = Column(Integer, ForeignKey("employees.id"))
    is_cancelled = Column(Boolean, default=False)
    substitution_date = Column(Date)

    teacher = relationship("Employee", back_populates="schedule_slots", foreign_keys=[teacher_id])
    substitute = relationship("Employee", back_populates="substitutions", foreign_keys=[substitute_id])


class Attendance(Base):
    __tablename__ = "attendance"
    id = Column(Integer, primary_key=True)
    class_name = Column(String(10), nullable=False)
    date = Column(Date, nullable=False, server_default=func.current_date())
    present = Column(Integer)
    absent = Column(Integer)
    total = Column(Integer)
    absent_names = Column(ARRAY(String), default=[])
    note = Column(Text)
    raw_message = Column(Text)
    is_correction = Column(Boolean, default=False)
    reported_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class Task(Base):
    __tablename__ = "tasks"
    id = Column(Integer, primary_key=True)
    title = Column(String(500), nullable=False)
    description = Column(Text)
    assignee_id = Column(Integer, ForeignKey("employees.id"))
    assignee_name = Column(String(200))
    created_by = Column(String(100), default="director")
    # status: todo, in_progress, done, cancelled, needs_review
    status = Column(String(20), default="todo")
    # priority: normal, high, urgent
    priority = Column(String(20), default="normal")
    # source: whatsapp, voice, manual
    source = Column(String(20), default="manual")
    incident_type = Column(String(50))
    deadline = Column(Date)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    assignee = relationship("Employee", back_populates="tasks")


class WhatsAppMessage(Base):
    __tablename__ = "whatsapp_messages"
    id = Column(Integer, primary_key=True)
    message_id = Column(String(100), unique=True, index=True)
    sender_phone = Column(String(20), index=True)
    sender_name = Column(String(200))
    sender_id = Column(Integer, ForeignKey("employees.id"), nullable=True)  # null = unknown sender (UC-76)
    content = Column(Text)
    media_type = Column(String(30))   # text, image, audio, sticker, video, document
    category = Column(String(50))     # ATTENDANCE, INCIDENT, CORRECTION, TEACHER_ABSENCE, etc.
    confidence = Column(Float)
    lang = Column(String(10))         # ru, kk, mixed
    # status: processed, needs_review, ambiguous, duplicate, error, irrelevant, media
    status = Column(String(30), default="processed", index=True)
    extracted_data = Column(JSONB)    # parsed payload from NLP
    review_note = Column(Text)        # reason for needs_review
    received_at = Column(DateTime(timezone=True), server_default=func.now())

    sender = relationship("Employee", foreign_keys=[sender_id])


class Room(Base):
    __tablename__ = "rooms"
    id = Column(Integer, primary_key=True)
    room = Column(String(10), unique=True, nullable=False)
    floor = Column(Integer)
    capacity = Column(Integer)
    subject = Column(String(100))
    homeroom_class = Column(String(10))
    teacher_name = Column(String(200))


class PlannedAssessment(Base):
    """ТЖБ / БЖБ (тоқсандық және бөлім бойынша жиынтық бағалау) — из листа «БЖБ кестесі»."""
    __tablename__ = "planned_assessments"
    id = Column(Integer, primary_key=True)
    grade_label = Column(String(20), nullable=False)
    subject = Column(String(200), nullable=False)
    kind = Column(String(20), nullable=False)
    assessment_date = Column(Date, nullable=False)
    source_sheet = Column(String(80), default="БЖБ кестесі")
