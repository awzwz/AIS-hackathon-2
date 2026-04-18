import { useEffect, useState } from 'react'
import { schedule, employees, substitution } from '../api'
import { format } from 'date-fns'
import { ru } from 'date-fns/locale'
import { AlertCircle, Shuffle } from 'lucide-react'

const DAYS = ['', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']
const CLASSES = ['7А','7В','7С','8А','8В','8С','8Д','9А','9В','10А','10В','11А','11В']

export default function Schedule() {
  const [todaySlots, setTodaySlots] = useState([])
  const [viewMode, setViewMode] = useState('today') // today | class | substitution
  const [selectedClass, setSelectedClass] = useState('7А')
  const [classSlots, setClassSlots] = useState([])
  const [empList, setEmpList] = useState([])
  const [loading, setLoading] = useState(false)

  // Backend: day_of_week 1=Пн … 5=Пт (isoweekday). Вс/Сб → показываем понедельник.
  const raw = new Date().getDay() // 0=Вс … 6=Сб
  const todayDow = raw === 0 ? 1 : raw === 6 ? 1 : raw

  useEffect(() => {
    employees.list().then(r => setEmpList(r.data)).catch(() => {})
    schedule.today().then(r => setTodaySlots(r.data.slots || [])).catch(() => {})
  }, [])

  useEffect(() => {
    if (viewMode === 'class') {
      schedule.byClass(selectedClass, todayDow)
        .then(r => setClassSlots(Array.isArray(r.data) ? r.data : r.data.slots || []))
        .catch(() => {})
    }
  }, [viewMode, selectedClass])

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Расписание</h1>
          <p className="text-sm text-gray-500">{format(new Date(), 'EEEE, d MMMM', { locale: ru })}</p>
        </div>
        <div className="flex gap-2">
          {['today', 'class', 'substitution'].map(m => (
            <button
              key={m}
              onClick={() => setViewMode(m)}
              className={viewMode === m ? 'btn-primary text-sm' : 'btn-secondary text-sm'}
            >
              {{ today: 'Сегодня', class: 'По классу', substitution: 'Замена' }[m]}
            </button>
          ))}
        </div>
      </div>

      {viewMode === 'today' && <TodayView slots={todaySlots} />}
      {viewMode === 'class' && (
        <ClassView
          slots={classSlots}
          selectedClass={selectedClass}
          onClassChange={setSelectedClass}
        />
      )}
      {viewMode === 'substitution' && (
        <SubstitutionView employees={empList} />
      )}
    </div>
  )
}

function TodayView({ slots }) {
  const byLesson = {}
  slots.forEach(s => {
    if (!byLesson[s.lesson_number]) byLesson[s.lesson_number] = []
    byLesson[s.lesson_number].push(s)
  })

  const lessonNumbers = Object.keys(byLesson).sort((a, b) => a - b)

  if (!lessonNumbers.length) {
    return <div className="card text-center py-10 text-gray-400">Нет данных расписания</div>
  }

  return (
    <div className="space-y-3">
      {lessonNumbers.map(n => (
        <div key={n} className="card">
          <div className="flex items-center gap-3 mb-3">
            <span className="bg-primary-light text-primary font-bold text-sm px-3 py-1 rounded-full">
              Урок {n}
            </span>
            <span className="text-xs text-gray-400">{byLesson[n][0]?.start_time}–{byLesson[n][0]?.end_time}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {byLesson[n].map(s => (
              <SlotCard key={s.id} slot={s} />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function SlotCard({ slot: s }) {
  const isSub = !!s.substitute_id
  const isCancelled = s.is_cancelled

  return (
    <div className={`rounded-lg px-3 py-2 text-sm ${
      isCancelled ? 'bg-red-50 border border-red-200' :
      isSub       ? 'bg-yellow-50 border border-yellow-200' :
                    'bg-gray-50 border border-gray-100'
    }`}>
      <p className="font-medium text-gray-800">{s.class_name}</p>
      <p className="text-xs text-gray-600">{s.subject}</p>
      <p className="text-xs text-gray-400 truncate">{s.teacher_name}</p>
      {isCancelled && <p className="text-xs text-red-500 mt-0.5">Отменён</p>}
      {isSub && <p className="text-xs text-yellow-600 mt-0.5">Замена: {s.substitute_name}</p>}
      {s.room && <p className="text-xs text-gray-400">каб. {s.room}</p>}
    </div>
  )
}

function ClassView({ slots, selectedClass, onClassChange }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        {CLASSES.map(c => (
          <button
            key={c}
            onClick={() => onClassChange(c)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              selectedClass === c ? 'bg-primary text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {c}
          </button>
        ))}
      </div>
      {slots.length === 0
        ? <div className="card text-center py-8 text-gray-400">Нет уроков для {selectedClass}</div>
        : (
          <div className="card overflow-hidden p-0">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500">Урок</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500">Время</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500">Предмет</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500">Учитель</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500">Каб.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {slots.map(s => (
                  <tr key={s.id} className={s.is_cancelled ? 'bg-red-50' : ''}>
                    <td className="px-4 py-2.5 font-medium text-gray-700">{s.lesson_number}</td>
                    <td className="px-4 py-2.5 text-gray-500 text-xs">{s.start_time}–{s.end_time}</td>
                    <td className="px-4 py-2.5 text-gray-800">{s.subject}</td>
                    <td className="px-4 py-2.5 text-gray-600 text-xs">{s.teacher_name}</td>
                    <td className="px-4 py-2.5 text-gray-400 text-xs">{s.room}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      }
    </div>
  )
}

function SubstitutionView({ employees: empList }) {
  const [teacherText, setTeacherText] = useState('')
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const run = async () => {
    if (!teacherText.trim()) return
    setLoading(true)
    setError('')
    setResult(null)
    try {
      const r = await substitution.run({
        teacher_name: teacherText.trim(),
        date: format(new Date(), 'yyyy-MM-dd'),
      })
      // Backend returns { absent_teacher, date, results, assigned, cancelled }
      setResult({
        teacher: { full_name: r.data.absent_teacher },
        date: r.data.date,
        results: r.data.results || [],
      })
    } catch (e) {
      setError(e.response?.data?.detail || 'Ошибка при поиске замены')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="card">
        <h2 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
          <Shuffle size={18} className="text-primary" />
          Автоматический подбор замены
        </h2>
        <p className="text-sm text-gray-500 mb-4">
          Введите имя заболевшего учителя — система найдёт свободных коллег по предметам на сегодня.
        </p>
        <div className="flex gap-2">
          <input
            value={teacherText}
            onChange={e => setTeacherText(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && run()}
            placeholder="Например: Арыстанғалиқызы или Есалина"
            className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <button onClick={run} disabled={loading || !teacherText.trim()} className="btn-primary text-sm">
            {loading ? 'Поиск...' : 'Найти замену'}
          </button>
        </div>
        {error && (
          <div className="mt-3 flex items-center gap-2 text-red-600 text-sm">
            <AlertCircle size={16} />
            {error}
          </div>
        )}
      </div>

      {result && <SubstitutionResult result={result} />}
    </div>
  )
}

function SubstitutionResult({ result }) {
  const { teacher, date, results } = result
  const assigned = results?.filter(r => r.status === 'assigned') || []
  const cancelled = results?.filter(r => r.status === 'cancelled') || []

  return (
    <div className="card space-y-3">
      <div>
        <h3 className="font-semibold text-gray-800">
          Результат замены — {teacher?.full_name}
        </h3>
        <p className="text-xs text-gray-400">{date}</p>
      </div>

      {assigned.length > 0 && (
        <div>
          <p className="text-sm font-medium text-green-700 mb-2">✅ Назначено ({assigned.length})</p>
          <div className="space-y-2">
            {assigned.map((r, i) => (
              <div key={i} className="bg-green-50 rounded-lg px-3 py-2 text-sm">
                <span className="font-medium">Урок {r.lesson_number}</span>
                <span className="text-gray-600"> · {r.class_name} · {r.subject}</span>
                <span className="text-green-700 ml-2">→ {r.substitute_name}</span>
                {r.room && <span className="text-gray-400 ml-2">каб. {r.room}</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {cancelled.length > 0 && (
        <div>
          <p className="text-sm font-medium text-red-600 mb-2">❌ Нет замены ({cancelled.length})</p>
          <div className="space-y-1">
            {cancelled.map((r, i) => (
              <div key={i} className="bg-red-50 rounded-lg px-3 py-2 text-sm text-red-700">
                Урок {r.lesson_number} · {r.class_name} · {r.subject} — отменён
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
