#!/usr/bin/env python3
"""
Полный перенос данных из Excel (нагрузка + расписание) в data/seed/*.json
и опционально в PostgreSQL (очистка employees/rooms/schedule_slots + вставка).

Запуск из корня репозитория aqbobek-ai:
  pip install openpyxl psycopg2-binary
  python scripts/import_school_xlsx.py --write-json \\
    --workload ../нагрузка\ учителей\ для\ хакатона\ 2025-2026.xlsx \\
    --schedule ../для\ хакатона\ расписание.xlsx

Применить к БД (URL синхронный, без +asyncpg):
  python scripts/import_school_xlsx.py --write-json --database-url postgresql://aqbobek:PASSWORD@localhost:5432/aqbobek
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import date
from pathlib import Path
from typing import Any, Optional

try:
    import openpyxl
except ImportError:
    print("Установите: pip install openpyxl", file=sys.stderr)
    raise

from difflib import SequenceMatcher


def _ratio(a: str, b: str) -> int:
    if not a or not b:
        return 0
    return int(100 * SequenceMatcher(None, a.lower(), b.lower()).ratio())


def _partial_ratio(short: str, long: str) -> int:
    s, ln = short.lower(), long.lower()
    if len(s) > len(ln):
        s, ln = ln, s
    if not s:
        return 0
    best = 0
    w = len(s)
    for i in range(max(1, len(ln) - w + 1)):
        chunk = ln[i : i + w]
        best = max(best, int(100 * SequenceMatcher(None, s, chunk).ratio()))
    return best

# --- пути по умолчанию (родительская папка aqbobek-ai = «AIS hackaton 2 step») ---
AQ_ROOT = Path(__file__).resolve().parents[1]
STEP_ROOT = AQ_ROOT.parent


def _find_workbook(kind: str) -> Path:
    """kind: 'workload' | 'schedule'"""
    all_x = list(STEP_ROOT.glob("*.xlsx"))
    if kind == "workload":
        picks = [p for p in all_x if "агрузк" in p.name.replace("й", "й") or "нагрузк" in p.name.lower()]
    else:
        picks = [p for p in all_x if "расписан" in p.name.lower() or "кест" in p.name.lower()]
    if not picks:
        raise FileNotFoundError(f"Не найден xlsx ({kind}) в {STEP_ROOT}: {[p.name for p in all_x]}")
    return sorted(picks, key=lambda p: p.stat().st_mtime, reverse=True)[0]


def norm_class(s: str) -> str:
    if not s:
        return ""
    t = str(s).strip().replace(" ", "").upper()
    t = t.replace("A", "А").replace("B", "В").replace("C", "С").replace("D", "Д")
    t = re.sub(r"(\d)([АВСД])", r"\1\2", t)
    return t


def norm_time_cell(s: str) -> tuple[str, str]:
    """Первый интервал вида 08.00–08.45 или 16:00-16:15 из строки."""
    s = str(s).strip().replace("–", "-").replace("—", "-")
    m = re.search(
        r"(\d{1,2})[.:](\d{2})\s*-\s*(\d{1,2})[.:](\d{2})",
        s,
    )
    if not m:
        return "", ""
    h1, m1, h2, m2 = m.groups()
    return f"{int(h1):02d}:{m1}", f"{int(h2):02d}:{m2}"


def _lesson_num_from_cell(cell: Any) -> Optional[int]:
    if isinstance(cell, int) and 1 <= cell <= 14:
        return cell
    if isinstance(cell, str):
        first = cell.split("\n")[0].strip()
        if first.isdigit():
            return int(first)
    return None


def split_subject_teacher(cell: str) -> tuple[str, str]:
    """Грубое разделение «предмет / краткое ФИО» для отображения."""
    s = re.sub(r"\s+", " ", str(cell).strip())
    if not s or s.lower() in ("none", "nan"):
        return "", ""
    if "Түскі ас" in s or "Таңғы ас" in s or "Үй жұмыс" in s:
        return s, ""
    parts = s.split()
    if len(parts) < 2:
        return s, ""
    last = parts[-1]
    if re.match(r"^[А-ЯЁA-ZӘҒҚҢӨҰҮҺІ]\.([А-ЯЁA-ZӘҒҚҢӨҰҮҺІ]\.)?$", last) and len(parts) >= 2:
        teacher = parts[-2] + " " + parts[-1]
        subject = " ".join(parts[:-2]).strip()
        return subject or s, teacher
    if len(parts) >= 3 and re.match(r"^[А-ЯЁA-Z]\.$", parts[-1]):
        teacher = parts[-2] + " " + parts[-1]
        subject = " ".join(parts[:-2]).strip()
        return subject or s, teacher
    return s, ""


def is_day_row(val: Any) -> Optional[int]:
    if not isinstance(val, str):
        return None
    v = val.strip().lower()
    mapping = [
        ("дүйсенбі", 1),
        ("понедельник", 1),
        ("сейсенбі", 2),
        ("вторник", 2),
        ("сәрсенбі", 3),
        ("среда", 3),
        ("бейсенбі", 4),
        ("четвер", 4),
        ("жұма", 5),
        ("пятница", 5),
    ]
    for key, d in mapping:
        if key in v:
            return d
    return None


def is_skip_row(col1: Any, col2: Any) -> bool:
    if col1 is None:
        return True
    s = str(col1).strip().lower()
    if not s:
        return True
    if "таңғы ас" in s or "түскі ас" in s or "полдник" in s or "үй жұмыс" in s:
        return True
    if col2 is None and not re.search(r"\d{1,2}[.:]\d{2}", s):
        return True
    return False


def parse_bell_sheet(ws) -> list[dict[str, Any]]:
    """Лист «күн тәртібі»: номер урока в A (в т.ч. многострочная ячейка), время в B."""
    times: list[dict[str, Any]] = []
    seen: set[int] = set()
    for r in range(1, ws.max_row + 1):
        num = ws.cell(r, 1).value
        tim = ws.cell(r, 2).value
        if tim is None or str(tim).strip() == "":
            continue
        n = _lesson_num_from_cell(num)
        if n is None or n in seen:
            continue
        st, en = norm_time_cell(str(tim))
        if st and en:
            times.append({"lesson_number": n, "start": st, "end": en})
            seen.add(n)
    # строка без номера (или nbsp), но с интервалом 16:15–17:30 — 10-й урок / Үй жұмысы
    for r in range(1, ws.max_row + 1):
        num = ws.cell(r, 1).value
        tim = ws.cell(r, 2).value
        num_s = "" if num is None else str(num).replace("\xa0", "").strip()
        if num_s or not tim:
            continue
        st, en = norm_time_cell(str(tim))
        if st and en and 10 not in seen and int(st.split(":")[0]) >= 16:
            times.append({"lesson_number": 10, "start": st, "end": en})
            seen.add(10)
            break
    times.sort(key=lambda x: x["lesson_number"])
    return times


def parse_workload(wb) -> tuple[list[dict], list[dict]]:
    ws = wb["Жүктеме 2025-2026"]
    employees: list[dict] = []
    r = 4
    while r <= ws.max_row:
        num = ws.cell(r, 1).value
        name = ws.cell(r, 2).value
        if isinstance(num, (int, float)) and int(num) == num and name and str(name).strip():
            tid = int(num)
            r0 = r
            rows_in_block = [r0]
            r += 1
            while r <= ws.max_row:
                n2 = ws.cell(r, 1).value
                name2 = ws.cell(r, 2).value
                if isinstance(n2, (int, float)) and int(n2) == n2 and name2 and str(name2).strip():
                    break
                rows_in_block.append(r)
                r += 1
            subjects: list[str] = []
            weekly = 0
            for br in rows_in_block:
                subj = ws.cell(br, 4).value
                if subj and str(subj).strip():
                    subjects.append(str(subj).strip())
                wk = ws.cell(br, 21).value
                if isinstance(wk, (int, float)) and int(wk) == wk:
                    weekly = max(weekly, int(wk))
            employees.append(
                {
                    "id": tid,
                    "full_name": str(name).strip(),
                    "role": "teacher",
                    "weekly_hours": weekly,
                    "telegram_id": None,
                    "whatsapp_phone": None,
                    "is_active": True,
                    "room_number": None,
                    "subjects": list(dict.fromkeys(subjects)),
                }
            )
            continue
        r += 1

    # Кабинеттер
    rooms: list[dict] = []
    if "Кабинеттер тізімі" in wb.sheetnames:
        rs = wb["Кабинеттер тізімі"]
        for row in range(2, rs.max_row + 2):
            room = rs.cell(row, 2).value
            if room is None or str(room).strip() == "":
                continue
            room_s = str(room).strip()
            if not re.match(r"^\d+$", room_s):
                continue
            rooms.append(
                {
                    "room": room_s,
                    "floor": int(rs.cell(row, 3).value) if rs.cell(row, 3).value not in (None, "") else None,
                    "capacity": int(rs.cell(row, 4).value) if isinstance(rs.cell(row, 4).value, (int, float)) else None,
                    "homeroom_class": norm_class(str(rs.cell(row, 5).value)) if rs.cell(row, 5).value else None,
                    "teacher_name": str(rs.cell(row, 6).value).strip() if rs.cell(row, 6).value else None,
                    "subject": str(rs.cell(row, 7).value).strip() if rs.cell(row, 7).value else None,
                }
            )
    return employees, rooms


def attach_rooms_to_employees(employees: list[dict], rooms: list[dict]) -> None:
    for e in employees:
        fn = e["full_name"].split()[0] if e["full_name"] else ""
        best = None
        best_sc = 0
        for room in rooms:
            tn = room.get("teacher_name") or ""
            if not tn:
                continue
            sc = _partial_ratio(fn, tn)
            if sc > best_sc:
                best_sc = sc
                best = room["room"]
        if best_sc >= 75:
            e["room_number"] = best


def resolve_teacher_id(teacher_hint: str, employees: list[dict]) -> Optional[int]:
    if not teacher_hint or len(teacher_hint) < 2:
        return None
    hint = teacher_hint.strip().lower()
    best_id = None
    best = 0
    for e in employees:
        fn = e["full_name"].lower()
        for q in (fn, fn.split()[0] if fn else ""):
            if not q:
                continue
            sc = max(_ratio(hint, q), _partial_ratio(hint, q), _partial_ratio(q, hint))
            if sc > best:
                best = sc
                best_id = e["id"]
    return best_id if best >= 68 else None


def parse_schedule_grid(path: Path, employees: list[dict]) -> list[dict]:
    wb = openpyxl.load_workbook(path, data_only=True)
    ws = wb["сабақ кестесі"]
    # (content_col, room_col, class_name)
    left = [
        (3, 4, "7А"),
        (5, 6, "7В"),
        (7, 8, "7С"),
        (9, 10, "8А"),
        (11, 12, "8В"),
        (13, 14, "8С"),
        (15, 16, "8Д"),
        (17, 18, "9А"),
        (19, 20, "9В"),
        (21, 22, "10А"),
        (23, 24, "10В"),
    ]
    right = [(27, 28, "11А"), (29, 30, "11В")]
    slots: list[dict] = []
    sid = 1
    day = 1
    for r in range(1, ws.max_row + 1):
        a1 = ws.cell(r, 1).value
        d = is_day_row(a1)
        if d is not None:
            day = d
            continue
        col2 = ws.cell(r, 2).value
        if is_skip_row(a1, col2):
            continue
        if not isinstance(col2, (int, float)) or int(col2) != col2:
            continue
        lesson_num = int(col2)
        st, en = norm_time_cell(str(a1))
        if not st:
            continue

        def add_slot(class_name: str, cell_txt: Any, room_cell: Any):
            nonlocal sid
            if cell_txt is None or str(cell_txt).strip() in ("", "None", "\xa0"):
                return
            txt = str(cell_txt).strip()
            if "Түскі ас" in txt or "Таңғы ас" in txt:
                return
            room = room_cell
            room_s = str(room).strip() if room is not None and str(room).strip() not in ("None", "\xa0") else ""
            if re.match(r"^\d+(\.\d+)?$", room_s):
                room_s = str(int(float(room_s))) if room_s.replace(".", "", 1).isdigit() else room_s
            subj, tshort = split_subject_teacher(txt)
            tid = resolve_teacher_id(tshort or txt, employees)
            disp_teacher = tshort or ""
            slots.append(
                {
                    "id": sid,
                    "class_name": class_name,
                    "room": room_s or None,
                    "day_of_week": day,
                    "lesson_number": lesson_num,
                    "start_time": st,
                    "end_time": en,
                    "subject": subj[:100] if subj else txt[:100],
                    "teacher_id": tid,
                    "teacher_name": disp_teacher[:200] if disp_teacher else (txt[:200] if not tid else ""),
                }
            )
            sid += 1

        for cc, rc, cname in left:
            add_slot(cname, ws.cell(r, cc).value, ws.cell(r, rc).value)

        lr = ws.cell(r, 26).value
        lesson_right = int(lr) if isinstance(lr, (int, float)) and int(lr) == lr else lesson_num
        t25 = ws.cell(r, 25).value
        st2, en2 = norm_time_cell(str(t25)) if t25 else (st, en)
        if not st2:
            st2, en2 = st, en
        for cc, rc, cname in right:
            cell_txt = ws.cell(r, cc).value
            if cell_txt is None or str(cell_txt).strip() in ("", "None", "\xa0"):
                continue
            txt = str(cell_txt).strip()
            if "Түскі ас" in txt or "Таңғы ас" in txt:
                continue
            room = ws.cell(r, rc).value
            room_s = str(room).strip() if room is not None and str(room).strip() not in ("None", "\xa0") else ""
            if re.match(r"^\d+(\.\d+)?$", room_s):
                room_s = str(int(float(room_s)))
            subj, tshort = split_subject_teacher(txt)
            tid = resolve_teacher_id(tshort or txt, employees)
            slots.append(
                {
                    "id": sid,
                    "class_name": cname,
                    "room": room_s or None,
                    "day_of_week": day,
                    "lesson_number": lesson_right,
                    "start_time": st2,
                    "end_time": en2,
                    "subject": (subj or txt)[:100],
                    "teacher_id": tid,
                    "teacher_name": (tshort or "")[:200] if tshort else ("" if tid else txt[:200]),
                }
            )
            sid += 1
    return slots


def add_service_staff(employees: list[dict]) -> None:
    """Завхоз / секретарь / медсестра — как в прежнем сиде."""
    mx = max(e["id"] for e in employees) if employees else 0
    tail = [
        (mx + 1, "Завхоз", "technical", [], 0),
        (mx + 2, "Секретарь", "admin", [], 0),
        (mx + 3, "Медсестра", "medical", [], 0),
    ]
    for tid, name, role, subs, wh in tail:
        if any(e["id"] == tid for e in employees):
            continue
        employees.append(
            {
                "id": tid,
                "full_name": name,
                "role": role,
                "subjects": subs,
                "weekly_hours": wh,
                "telegram_id": None,
                "whatsapp_phone": None,
                "is_active": True,
                "room_number": None,
            }
        )


def mark_director(employees: list[dict]) -> None:
    for e in employees:
        if "байдирахманова" in e["full_name"].lower() and "б.с" in e["full_name"].lower():
            e["role"] = "director"
            break


# Цвета легенды листа «БЖБ кестесі» (ARGB без префикса FF)
_BJB_RGB_KIND = {
    "92D050": "TJB",
    "95B3D7": "BJB_1",
    "B1A0C7": "BJB_2",
    "FABF8F": "BJB_3",
}


def _fill_kind(cell) -> Optional[str]:
    fg = cell.fill.fgColor
    if fg.type != "rgb" or not fg.rgb:
        return None
    s = str(fg.rgb).upper()
    if len(s) == 8 and s.startswith("FF"):
        s = s[2:]
    return _BJB_RGB_KIND.get(s)


def _month_num_from_cell(val: Any) -> Optional[int]:
    if not val:
        return None
    t = str(val).strip().lower()
    if "қаңтар" in t or "qanjar" in t:
        return 1
    if "ақпан" in t or "aqpan" in t:
        return 2
    if "наурыз" in t or "naur" in t:
        return 3
    return None


def _month_for_col(ws, month_row: int, col: int) -> int:
    m = 1
    for cc in range(1, col + 1):
        v = ws.cell(month_row, cc).value
        mn = _month_num_from_cell(v)
        if mn is not None:
            m = mn
    return m


def _find_bjb_blocks(ws) -> list[tuple[int, str]]:
    """Список (строка заголовка параллели, метка '7' из '7 класстар')."""
    blocks: list[tuple[int, str]] = []
    for r in range(1, min(ws.max_row + 1, 120)):
        for c in range(1, 15):
            v = ws.cell(r, c).value
            if not v or not isinstance(v, str):
                continue
            vl = v.lower()
            if "класстар" in vl or "класс" in vl:
                m = re.search(r"(\d+)", v.strip())
                if m:
                    blocks.append((r, m.group(1)))
                break
    return blocks


def parse_bjb_assessments(schedule_path: Path) -> list[dict[str, Any]]:
    """Парсинг листа «БЖБ кестесі»: цвет ячейки → ТЖБ / БЖБ1–3, дата из шапки месяца + строки дней."""
    wb = openpyxl.load_workbook(schedule_path, data_only=False)
    if "БЖБ кестесі" not in wb.sheetnames:
        return []
    ws = wb["БЖБ кестесі"]
    blocks = _find_bjb_blocks(ws)
    out: list[dict[str, Any]] = []
    seen: set[tuple[str, str, str, str]] = set()
    pid = 1
    year = 2026
    for i, (hdr_row, grade) in enumerate(blocks):
        next_hdr = blocks[i + 1][0] if i + 1 < len(blocks) else ws.max_row + 1
        month_row = hdr_row + 2
        date_row = hdr_row + 3
        legend_row = next_hdr
        for scan in range(hdr_row + 4, next_hdr):
            v4 = ws.cell(scan, 4).value
            if v4 and isinstance(v4, str) and "Тоқсандық" in v4:
                legend_row = scan
                break
        for sr in range(hdr_row + 4, legend_row):
            subj = ws.cell(sr, 2).value
            if not subj or not str(subj).strip():
                continue
            subject = str(subj).strip()
            for col in range(3, min(ws.max_column + 1, 55)):
                day_val = ws.cell(date_row, col).value
                if not isinstance(day_val, (int, float)):
                    continue
                day = int(day_val)
                if day < 1 or day > 31:
                    continue
                kind = _fill_kind(ws.cell(sr, col))
                if not kind:
                    continue
                month = _month_for_col(ws, month_row, col)
                try:
                    ad = date(year, month, day)
                except ValueError:
                    continue
                key = (grade, subject, kind, str(ad))
                if key in seen:
                    continue
                seen.add(key)
                out.append(
                    {
                        "id": pid,
                        "grade_label": grade,
                        "subject": subject[:200],
                        "kind": kind,
                        "assessment_date": ad.isoformat(),
                        "source_sheet": "БЖБ кестесі",
                    }
                )
                pid += 1
    return out


def write_json(out_dir: Path, employees, rooms, lesson_times, slots, planned: list) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "employees.json").write_text(
        json.dumps(employees, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    payload = {"rooms": rooms, "lesson_times": lesson_times, "schedule_slots": slots}
    (out_dir / "schedule.json").write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"Записано: {out_dir / 'employees.json'} ({len(employees)} сотр.)")
    print(f"Записано: {out_dir / 'schedule.json'} ({len(rooms)} каб., {len(lesson_times)} слотов времени, {len(slots)} слотов расписания)")
    (out_dir / "planned_assessments.json").write_text(
        json.dumps({"planned_assessments": planned}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"Записано: {out_dir / 'planned_assessments.json'} ({len(planned)} записей ТЖБ/БЖБ)")


def apply_database(database_url: str, employees, rooms, slots, planned: list) -> None:
    try:
        import psycopg2
        from psycopg2.extras import execute_batch
    except ImportError:
        print("Для --database-url: pip install psycopg2-binary", file=sys.stderr)
        raise
    conn = psycopg2.connect(database_url)
    conn.autocommit = False
    try:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM tasks")
            cur.execute("DELETE FROM planned_assessments")
            cur.execute("DELETE FROM schedule_slots")
            cur.execute("DELETE FROM rooms")
            cur.execute("DELETE FROM employees")
            emp_rows = [
                (
                    e["id"],
                    e["full_name"],
                    e.get("role", "teacher"),
                    e.get("subjects") or [],
                    e.get("weekly_hours", 0),
                    e.get("room_number"),
                    e.get("telegram_id"),
                    e.get("whatsapp_phone"),
                    e.get("is_active", True),
                )
                for e in employees
            ]
            execute_batch(
                cur,
                """INSERT INTO employees (id, full_name, role, subjects, weekly_hours, room_number, telegram_id, whatsapp_phone, is_active)
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                emp_rows,
            )
            for r in rooms:
                cur.execute(
                    """INSERT INTO rooms (room, floor, capacity, subject, homeroom_class, teacher_name)
                       VALUES (%s,%s,%s,%s,%s,%s)""",
                    (
                        r["room"],
                        r.get("floor"),
                        r.get("capacity"),
                        r.get("subject"),
                        r.get("homeroom_class"),
                        r.get("teacher_name"),
                    ),
                )
            slot_rows = [
                (
                    s["id"],
                    s["class_name"],
                    s.get("subject"),
                    s.get("teacher_id"),
                    s.get("teacher_name"),
                    s.get("room"),
                    s["day_of_week"],
                    s["lesson_number"],
                    s.get("start_time"),
                    s.get("end_time"),
                )
                for s in slots
            ]
            execute_batch(
                cur,
                """INSERT INTO schedule_slots (id, class_name, subject, teacher_id, teacher_name, room, day_of_week, lesson_number, start_time, end_time)
                   VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                slot_rows,
            )
            if planned:
                prow = [
                    (
                        p["id"],
                        p["grade_label"],
                        p["subject"],
                        p["kind"],
                        p["assessment_date"],
                        p.get("source_sheet", "БЖБ кестесі"),
                    )
                    for p in planned
                ]
                execute_batch(
                    cur,
                    """INSERT INTO planned_assessments (id, grade_label, subject, kind, assessment_date, source_sheet)
                       VALUES (%s,%s,%s,%s,%s,%s)""",
                    prow,
                )
            for tbl in ("employees", "schedule_slots", "rooms", "planned_assessments"):
                cur.execute(
                    f"SELECT setval(pg_get_serial_sequence('{tbl}', 'id'), (SELECT COALESCE(MAX(id), 1) FROM {tbl}))"
                )
        conn.commit()
        print("БД обновлена: tasks, planned_assessments очищены; employees/rooms/schedule_slots (+ТЖБ/БЖБ) перезаписаны.")
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--workload", type=Path, help="нагрузка …xlsx")
    ap.add_argument("--schedule", type=Path, help="расписание …xlsx")
    ap.add_argument("--write-json", action="store_true", help="Писать data/seed/*.json")
    ap.add_argument("--out-dir", type=Path, default=AQ_ROOT / "data" / "seed")
    ap.add_argument("--database-url", type=str, help="postgresql://… применить к БД")
    args = ap.parse_args()

    wl = args.workload or _find_workbook("workload")
    sc = args.schedule or _find_workbook("schedule")
    print("Файл нагрузки:", wl)
    print("Файл расписания:", sc)

    wb_wl = openpyxl.load_workbook(wl, data_only=True)
    employees, rooms = parse_workload(wb_wl)
    attach_rooms_to_employees(employees, rooms)
    mark_director(employees)
    add_service_staff(employees)

    wb_s = openpyxl.load_workbook(sc, data_only=True)
    if "күн тәртібі" in wb_s.sheetnames:
        bell_ws = wb_s["күн тәртібі"]
    else:
        bell_ws = wb_wl["Күн тәртібі"]
    lesson_times = parse_bell_sheet(bell_ws)
    slots = parse_schedule_grid(sc, employees)
    planned = parse_bjb_assessments(sc)

    if args.write_json:
        write_json(args.out_dir, employees, rooms, lesson_times, slots, planned)

    if args.database_url:
        apply_database(args.database_url, employees, rooms, slots, planned)


if __name__ == "__main__":
    main()
