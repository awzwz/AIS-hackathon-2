import { useEffect, useState } from 'react'
import { schedule, employees, substitution } from '../api'
import { format } from 'date-fns'
import { ru } from 'date-fns/locale'

const CLASSES = ['7А','7В','7С','8А','8В','8С','8Д','9А','9В','10А','10В','11А','11В']

export default function Schedule() {
  const [todaySlots, setTodaySlots] = useState([])
  const [viewMode, setViewMode] = useState('today') // today | class | substitution
  const [selectedClass, setSelectedClass] = useState('7А')
  const [classSlots, setClassSlots] = useState([])
  const [empList, setEmpList] = useState([])
  const [loading, setLoading] = useState(false)

  const raw = new Date().getDay()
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
    <>
      {/* Header & Tabs */}
      <div className="mb-10">
        <h2 className="text-4xl font-bold tracking-tight text-on-surface mb-2">Основное расписание</h2>
        <p className="text-sm font-medium text-on-surface-variant uppercase tracking-widest">
           {format(new Date(), 'EEEE, d MMMM Y', { locale: ru })}
        </p>
        <div className="mt-8 flex space-x-6 border-b border-surface-container-highest/50 pb-px overflow-x-auto">
          <button 
            onClick={() => setViewMode('today')}
            className={`${viewMode === 'today' ? 'text-primary border-primary' : 'text-on-surface-variant hover:text-on-surface border-transparent'} font-bold border-b-2 pb-3 px-1 text-sm tracking-tight transition-colors whitespace-nowrap`}
          >
            Сегодня
          </button>
          <button 
            onClick={() => setViewMode('class')}
            className={`${viewMode === 'class' ? 'text-primary border-primary' : 'text-on-surface-variant hover:text-on-surface border-transparent'} font-medium border-b-2 pb-3 px-1 text-sm tracking-tight transition-colors whitespace-nowrap`}
          >
            По классам
          </button>
          <button 
            onClick={() => setViewMode('substitution')}
            className={`${viewMode === 'substitution' ? 'text-primary border-primary' : 'text-on-surface-variant hover:text-on-surface border-transparent'} font-medium border-b-2 pb-3 px-1 text-sm tracking-tight transition-colors flex items-center space-x-1 whitespace-nowrap`}
          >
            <span>Замены</span>
          </button>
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
    </>
  )
}

function TodayView({ slots }) {
  const byLesson = {}
  slots.forEach(s => {
    if (!byLesson[s.lesson_number]) byLesson[s.lesson_number] = []
    byLesson[s.lesson_number].push(s)
  })

  const lessonNumbers = Object.keys(byLesson).sort((a, b) => a - b)

  const LESSON_NAMES = ['Нулевой урок', 'Первый урок', 'Второй урок', 'Третий урок', 'Четвертый урок', 'Пятый урок', 'Шестой урок', 'Седьмой урок']

  if (!lessonNumbers.length) {
    return <div className="text-center py-12 text-on-surface-variant text-sm">Нет данных расписания на сегодня</div>
  }

  return (
    <div className="space-y-12">
      {lessonNumbers.map(n => (
        <section key={n}>
          <div className="flex items-center space-x-4 mb-6">
            <div className="bg-surface-container-high text-on-surface font-bold w-12 h-12 rounded-xl flex items-center justify-center text-xl shadow-sm">
              {n}
            </div>
            <div>
              <h3 className="text-lg font-bold text-on-surface">{LESSON_NAMES[n] || `Урок ${n}`}</h3>
              <p className="text-xs font-medium text-on-surface-variant">{byLesson[n][0]?.start_time} - {byLesson[n][0]?.end_time}</p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {byLesson[n].map(s => (
              <SlotCard key={s.id} slot={s} />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function SlotCard({ slot: s }) {
  const isSub = !!s.substitute_id
  const isCancelled = s.is_cancelled

  if (isCancelled) {
    return (
      <div className="bg-error-container/10 rounded-xl p-5 shadow-[0_8px_24px_-8px_rgba(5,52,92,0.04)] border border-error-container/30 flex flex-col justify-between h-40 opacity-75">
        <div className="flex justify-between items-start">
          <span className="bg-surface-container text-on-surface font-bold text-sm px-2.5 py-1 rounded-lg">{s.class_name}</span>
          <span className="text-error text-xs font-bold flex items-center uppercase"><span className="material-symbols-outlined text-[14px] mr-1">cancel</span> Отменен</span>
        </div>
        <div>
          <h4 className="text-lg font-bold text-on-surface line-through decoration-error/50 truncate" title={s.subject}>{s.subject}</h4>
          <p className="text-sm text-error-dim mt-1 flex items-center truncate">
            <span className="material-symbols-outlined text-[16px] mr-1.5">person_off</span>
            {s.teacher_name}
          </p>
        </div>
      </div>
    )
  }

  if (isSub) {
    return (
      <div className="bg-surface-container-lowest rounded-xl p-5 shadow-[0_8px_24px_-8px_rgba(5,52,92,0.04)] border-l-4 border-l-[#f59e0b] border-t border-r border-b border-outline-variant/15 flex flex-col justify-between h-40 relative overflow-hidden">
        <div className="absolute top-0 right-0 bg-[#fef3c7] text-[#92400e] text-[10px] font-bold px-2 py-1 rounded-bl-lg">ЗАМЕНА</div>
        <div className="flex justify-between items-start">
           <span className="bg-surface-container text-on-surface font-bold text-sm px-2.5 py-1 rounded-lg">{s.class_name}</span>
           <span className="text-on-surface-variant text-xs font-medium flex items-center"><span className="material-symbols-outlined text-[14px] mr-1">meeting_room</span> {s.room || '—'}</span>
        </div>
        <div>
           <h4 className="text-lg font-bold text-on-surface truncate" title={s.subject}>{s.subject}</h4>
           <div className="text-sm text-[#92400e] mt-1 flex items-center font-medium bg-[#fef3c7] inline-flex px-2 py-0.5 rounded max-w-full overflow-hidden">
               <span className="material-symbols-outlined text-[16px] mr-1.5 shrink-0">swap_horiz</span>
               <span className="truncate">{s.substitute_name} (вместо {s.teacher_name.split(' ')[0]})</span>
           </div>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-surface-container-lowest rounded-xl p-5 shadow-[0_8px_24px_-8px_rgba(5,52,92,0.04)] border border-outline-variant/15 flex flex-col justify-between h-40 hover:shadow-[0_12px_32px_-8px_rgba(5,52,92,0.08)] transition-shadow">
      <div className="flex justify-between items-start">
         <span className="bg-surface-container text-on-surface font-bold text-sm px-2.5 py-1 rounded-lg">{s.class_name}</span>
         <span className="text-on-surface-variant text-xs font-medium flex items-center"><span className="material-symbols-outlined text-[14px] mr-1">meeting_room</span> {s.room || '—'}</span>
      </div>
      <div>
         <h4 className="text-lg font-bold text-on-surface truncate" title={s.subject}>{s.subject}</h4>
         <p className="text-sm text-on-surface-variant mt-1 flex items-center truncate">
            <span className="material-symbols-outlined text-[16px] mr-1.5">person</span>
            {s.teacher_name}
         </p>
      </div>
    </div>
  )
}

function ClassView({ slots, selectedClass, onClassChange }) {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 flex-wrap">
        {CLASSES.map(c => (
          <button
            key={c}
            onClick={() => onClassChange(c)}
            className={`px-4 py-2 rounded-lg text-sm font-bold transition-colors shadow-sm ${
              selectedClass === c 
                ? 'bg-gradient-to-br from-primary to-primary-container text-white border-transparent' 
                : 'bg-surface-container-lowest text-on-surface-variant border border-outline-variant/20 hover:bg-surface-container-low hover:text-on-surface'
            }`}
          >
            {c}
          </button>
        ))}
      </div>
      
      {slots.length === 0 ? (
        <div className="text-center py-12 text-on-surface-variant text-sm">Нет уроков для {selectedClass}</div>
      ) : (
        <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/15 shadow-[0_8px_24px_-12px_rgba(5,52,92,0.06)] overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-low/50 text-xs uppercase tracking-wider text-on-surface-variant font-bold border-b border-outline-variant/15">
                <th className="px-6 py-4 font-bold">Урок</th>
                <th className="px-6 py-4 font-bold">Время</th>
                <th className="px-6 py-4 font-bold">Предмет</th>
                <th className="px-6 py-4 font-bold">Учитель</th>
                <th className="px-6 py-4 font-bold text-right">Кабинет</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {slots.map(s => (
                <tr key={s.id} className={`${s.is_cancelled ? 'bg-error-container/5 hover:bg-error-container/10' : 'hover:bg-surface-container-highest/30'} border-b border-outline-variant/10 transition-colors`}>
                  <td className="px-6 py-4 font-bold text-on-surface">{s.lesson_number}</td>
                  <td className="px-6 py-4 text-on-surface-variant text-xs">{s.start_time} - {s.end_time}</td>
                  <td className={`px-6 py-4 font-medium ${s.is_cancelled ? 'text-error-dim line-through' : 'text-on-surface'}`}>{s.subject}</td>
                  <td className="px-6 py-4 text-on-surface-variant text-sm">{s.teacher_name}</td>
                  <td className="px-6 py-4 text-right">
                    <span className="bg-surface-container text-on-surface font-semibold text-xs px-2.5 py-1 rounded-md">{s.room || '—'}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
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
    <div className="space-y-6 max-w-4xl">
      <div className="bg-surface-container-lowest rounded-2xl p-8 border border-outline-variant/15 shadow-[0_8px_24px_-12px_rgba(5,52,92,0.06)]">
        <h2 className="text-xl font-bold text-on-surface mb-3 flex items-center gap-2">
          <span className="material-symbols-outlined text-primary" data-icon="swap_horiz">swap_horiz</span>
          Автоматический подбор замены
        </h2>
        <p className="text-sm text-on-surface-variant mb-6">
          Введите имя заболевшего учителя — система найдёт свободных коллег по предметам на сегодня.
        </p>
        
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
             <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-outline-variant" data-icon="search">search</span>
             <input
               value={teacherText}
               onChange={e => setTeacherText(e.target.value)}
               onKeyDown={e => e.key === 'Enter' && run()}
               placeholder="Например: Арыстанғалиқызы..."
               className="w-full pl-11 pr-4 py-3 bg-surface-container-low border border-transparent focus:border-primary outline-none text-sm text-on-surface rounded-xl transition-all shadow-sm placeholder-on-surface-variant/60"
             />
          </div>
          <button 
             onClick={run} 
             disabled={loading || !teacherText.trim()} 
             className="bg-gradient-to-br from-primary to-primary-container text-white px-8 py-3 rounded-xl text-sm font-bold shadow-md hover:shadow-lg transition-all disabled:opacity-50 disabled:shadow-none whitespace-nowrap"
          >
            {loading ? 'Поиск...' : 'Найти замену'}
          </button>
        </div>

        {error && (
          <div className="mt-4 p-4 bg-error-container/10 border border-error-container/30 rounded-xl flex items-start gap-3">
            <span className="material-symbols-outlined text-error mt-0.5" data-icon="error">error</span>
            <p className="text-sm font-medium text-error-dim pt-0.5">{error}</p>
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
    <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/15 shadow-[0_8px_24px_-12px_rgba(5,52,92,0.06)] overflow-hidden">
       <div className="bg-surface-bright px-6 py-5 border-b border-outline-variant/15">
         <h3 className="text-lg font-bold text-on-surface">
           Результат подбора: {teacher?.full_name}
         </h3>
         <p className="text-xs text-on-surface-variant font-medium mt-1">{date}</p>
       </div>

       <div className="p-6 space-y-8">
         {assigned.length > 0 && (
           <div>
             <h4 className="text-sm font-bold text-tertiary-dim uppercase tracking-wider mb-4 flex items-center gap-2">
               <span className="material-symbols-outlined text-[18px]">check_circle</span>
               Успешные замены ({assigned.length})
             </h4>
             <div className="space-y-3">
               {assigned.map((r, i) => (
                 <div key={i} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 bg-tertiary-container/10 rounded-xl border border-tertiary-container/30">
                   <div className="flex items-center gap-4 mb-2 sm:mb-0">
                     <span className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center font-bold text-xs shrink-0">{r.lesson_number}</span>
                     <div>
                       <p className="text-sm font-bold text-on-surface">{r.class_name} <span className="text-on-surface-variant font-medium mx-1">•</span> {r.subject}</p>
                       <p className="text-xs text-tertiary-dim font-medium flex items-center mt-0.5">
                         <span className="material-symbols-outlined text-[14px] mr-1">person</span>Замена: {r.substitute_name}
                       </p>
                     </div>
                   </div>
                   <div className="sm:text-right shrink-0">
                     <span className="bg-surface-container text-on-surface font-semibold text-xs px-2.5 py-1 rounded-md inline-block whitespace-nowrap">
                       <span className="material-symbols-outlined text-[12px] inline-block align-text-bottom mr-1">meeting_room</span> 
                       {r.room || '—'}
                     </span>
                   </div>
                 </div>
               ))}
             </div>
           </div>
         )}

         {cancelled.length > 0 && (
           <div>
             <h4 className="text-sm font-bold text-error-dim uppercase tracking-wider mb-4 flex items-center gap-2">
               <span className="material-symbols-outlined text-[18px]">cancel</span>
               Отмененные уроки ({cancelled.length})
             </h4>
             <div className="space-y-3">
               {cancelled.map((r, i) => (
                 <div key={i} className="flex gap-4 p-4 bg-error-container/10 rounded-xl border border-error-container/30 opacity-80">
                    <span className="w-8 h-8 rounded-full bg-error-container/30 text-error-dim flex items-center justify-center font-bold text-xs shrink-0">{r.lesson_number}</span>
                    <div className="pt-1.5">
                      <p className="text-sm font-bold text-on-surface line-through decoration-error/50">{r.class_name} • {r.subject}</p>
                      <p className="text-xs text-error-dim mt-0.5 font-medium">Нет доступных свободных учителей</p>
                    </div>
                 </div>
               ))}
             </div>
           </div>
         )}
       </div>
    </div>
  )
}
