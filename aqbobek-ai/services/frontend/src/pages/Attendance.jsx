import { useEffect, useState } from 'react'
import { attendance } from '../api'
import { format } from 'date-fns'

export default function Attendance() {
  const [records, setRecords]         = useState([])
  const [summary, setSummary]         = useState(null)
  const [missingReports, setMissing]  = useState([])
  const [date, setDate]               = useState(format(new Date(), 'yyyy-MM-dd'))
  const [loading, setLoading]         = useState(false)
  const [searchTerm, setSearchTerm]   = useState('')

  const load = () => {
    setLoading(true)
    Promise.all([
      attendance.list(date),
      attendance.cafeteria(),
    ]).then(([r1, r2]) => {
      setRecords(r1.data.records || [])
      setSummary(r1.data.summary || null)
      setMissing(r2.data.missing_reports || [])
    }).finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [date])

  const totalPresent = summary?.total_present ?? records.reduce((s, r) => s + (r.present || 0), 0)
  const totalAbsent  = summary?.total_absent  ?? records.reduce((s, r) => s + (r.absent  || 0), 0)
  
  const filteredRecords = records.filter(r => 
    r.class_name?.toLowerCase().includes(searchTerm.toLowerCase()) || 
    (r.absent_names && r.absent_names.some(n => n.toLowerCase().includes(searchTerm.toLowerCase())))
  )

  return (
    <>
      <div className="flex justify-between items-center mb-10">
        <div className="flex items-center space-x-4 bg-surface-container-lowest p-2 rounded-xl border border-outline-variant/20 shadow-sm">
          <div className="flex items-center px-3 space-x-2 text-on-surface">
            <span className="material-symbols-outlined text-outline" data-icon="calendar_today">calendar_today</span>
            <input
              type="date"
              value={date}
              max={format(new Date(), 'yyyy-MM-dd')}
              onChange={e => setDate(e.target.value)}
              className="bg-transparent text-sm font-medium border-none p-0 focus:ring-0 text-on-surface outline-none cursor-pointer"
            />
          </div>
          <div className="h-5 w-px bg-outline-variant/30"></div>
          <button 
            onClick={() => setDate(format(new Date(), 'yyyy-MM-dd'))} 
            className="px-4 py-1.5 text-sm font-medium text-primary hover:bg-surface-container-low rounded-lg transition-colors flex items-center space-x-1"
          >
            <span>Сегодня</span>
          </button>
        </div>
        <button 
          onClick={load} 
          className="bg-surface-container-lowest border border-outline-variant/20 shadow-sm hover:shadow-md hover:bg-surface-container-low transition-all text-primary px-5 py-2.5 rounded-lg font-medium text-sm flex items-center space-x-2"
        >
          <span className={`material-symbols-outlined text-[20px] ${loading ? 'animate-spin' : ''}`} data-icon="refresh">refresh</span>
          <span>Обновить данные</span>
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-10">
        <div className="bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant/15 shadow-[0_8px_24px_-12px_rgba(5,52,92,0.06)] relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 rounded-full -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>
          <div className="flex justify-between items-start mb-6 relative z-10">
            <div>
              <p className="text-xs uppercase tracking-[0.05em] font-bold text-on-surface-variant mb-1">Отчитавшиеся классы</p>
              <h3 className="text-4xl font-extrabold tracking-tight text-on-surface">{records.length}<span className="text-lg text-outline font-medium ml-1">/ 45</span></h3>
            </div>
            <div className="w-12 h-12 rounded-xl bg-surface-container-low flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-2xl" data-icon="fact_check">fact_check</span>
            </div>
          </div>
          <div className="flex items-center space-x-2 relative z-10">
            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-tertiary-container text-on-tertiary-container">
              <span className="material-symbols-outlined text-[12px]" data-icon="arrow_upward">arrow_upward</span>
            </span>
            <span className="text-sm font-medium text-tertiary">{Math.round((records.length / 45) * 100) || 0}% завершено</span>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant/15 shadow-[0_8px_24px_-12px_rgba(5,52,92,0.06)] relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-32 h-32 bg-tertiary/5 rounded-full -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>
          <div className="flex justify-between items-start mb-6 relative z-10">
            <div>
              <p className="text-xs uppercase tracking-[0.05em] font-bold text-on-surface-variant mb-1">Присутствующие ученики</p>
              <h3 className="text-4xl font-extrabold tracking-tight text-on-surface">{totalPresent}</h3>
            </div>
            <div className="w-12 h-12 rounded-xl bg-tertiary-fixed/30 flex items-center justify-center text-tertiary-dim">
              <span className="material-symbols-outlined text-2xl" data-icon="groups">groups</span>
            </div>
          </div>
        </div>

        <div className="bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant/15 shadow-[0_8px_24px_-12px_rgba(5,52,92,0.06)] relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-32 h-32 bg-error/5 rounded-full -mr-10 -mt-10 transition-transform group-hover:scale-110"></div>
          <div className="flex justify-between items-start mb-6 relative z-10">
            <div>
              <p className="text-xs uppercase tracking-[0.05em] font-bold text-on-surface-variant mb-1">Отсутствующие ученики</p>
              <h3 className="text-4xl font-extrabold tracking-tight text-on-surface">{totalAbsent}</h3>
            </div>
            <div className="w-12 h-12 rounded-xl bg-error-container/30 flex items-center justify-center text-error">
              <span className="material-symbols-outlined text-2xl" data-icon="person_off">person_off</span>
            </div>
          </div>
        </div>
      </div>

      {/* Missing Reports Banner */}
      {missingReports.length > 0 && (
        <div className="bg-[#fff7ed] border-l-4 border-[#f97316] rounded-r-xl p-5 mb-10 flex items-start space-x-4 shadow-sm">
          <span className="material-symbols-outlined text-[#f97316] mt-0.5" data-icon="warning">warning</span>
          <div>
            <h4 className="text-sm font-bold text-[#9a3412] mb-1">Отсутствующие отчеты о посещаемости</h4>
            <p className="text-sm text-[#c2410c]">Следующие классы не сдали отчет о посещаемости за сегодня: <strong className="font-bold">{missingReports.join(', ')}</strong>.</p>
          </div>
          <button className="ml-auto bg-[#ffedd5] hover:bg-[#fed7aa] text-[#c2410c] text-xs font-bold px-4 py-2 rounded-lg transition-colors border border-[#fdba74] shrink-0">
            Отправить напоминание
          </button>
        </div>
      )}

      {/* Detailed Table Section */}
      <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/15 shadow-[0_8px_24px_-12px_rgba(5,52,92,0.06)] overflow-hidden mb-12">
        <div className="px-6 py-5 border-b border-outline-variant/15 flex flex-col sm:flex-row justify-between items-center bg-surface-bright gap-4">
          <h3 className="text-lg font-bold text-on-surface">Разбивка по классам</h3>
          <div className="relative w-full sm:w-auto">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline-variant" data-icon="search">search</span>
            <input 
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="pl-10 pr-4 py-2 bg-surface-container-low border-b-2 border-transparent focus:border-primary focus:bg-surface-container-lowest outline-none rounded-t-md text-sm w-full sm:w-64 transition-all text-on-surface placeholder-outline" 
              placeholder="Поиск класса или ученика..." 
              type="text"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
           <table className="w-full text-left border-collapse min-w-[800px]">
            <thead>
              <tr className="bg-surface-container-low/50 text-xs uppercase tracking-wider text-on-surface-variant font-bold border-b border-outline-variant/15">
                <th className="px-6 py-4 font-bold">Класс</th>
                <th className="px-6 py-4 font-bold text-center">Присутствуют</th>
                <th className="px-6 py-4 font-bold text-center">Отсутствуют</th>
                <th className="px-6 py-4 font-bold text-center">Всего</th>
                <th className="px-6 py-4 font-bold w-1/3">Отсутствующие ученики</th>
                <th className="px-6 py-4 font-bold">Время отчета</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan="6" className="text-center py-12 text-on-surface-variant">Нет данных за этот день</td>
                </tr>
              ) : (
                filteredRecords.map(r => (
                  <tr key={r.class_name} className="border-b border-outline-variant/10 hover:bg-surface-container-highest/30 transition-colors">
                    <td className="px-6 py-4 font-bold text-on-surface">
                      {r.class_name}
                      {r.is_correction && <span className="ml-1 text-[10px] text-primary" title="Исправлено">✏️</span>}
                    </td>
                    <td className="px-6 py-4 text-center font-medium text-tertiary">{r.present ?? '—'}</td>
                    <td className="px-6 py-4 text-center font-medium">
                      {r.absent > 0 ? <span className="text-error">{r.absent}</span> : <span className="text-on-surface-variant">0</span>}
                    </td>
                    <td className="px-6 py-4 text-center font-medium text-on-surface-variant">{r.total ?? '—'}</td>
                    <td className={`px-6 py-4 text-xs ${!r.absent_names || r.absent_names.length === 0 ? 'text-on-surface-variant italic' : 'text-on-surface-variant'}`}>
                       {r.absent_names && r.absent_names.length > 0 ? r.absent_names.join(', ') : 'Нет'}
                    </td>
                    <td className="px-6 py-4 text-on-surface-variant text-xs">
                       {r.reported_at ? format(new Date(r.reported_at), 'HH:mm') : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <CafeteriaSummary date={date} />
    </>
  )
}

function CafeteriaSummary({ date }) {
  const [data, setData] = useState(null)

  useEffect(() => {
    attendance.cafeteria(date).then(r => setData(r.data)).catch(() => {})
  }, [date])

  if (!data) return null
  
  return (
    <div>
      <h3 className="text-xl font-bold text-on-surface mb-6 flex items-center">
        <span className="material-symbols-outlined mr-2 text-primary" data-icon="restaurant">restaurant</span>
        Логистика столовой
      </h3>
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 md:col-span-4 bg-gradient-to-br from-[#5450c1] to-[#8c88fd] rounded-2xl p-8 text-white shadow-lg relative overflow-hidden flex flex-col justify-center">
          <div className="absolute -right-10 -bottom-10 opacity-20 transform rotate-12 pointer-events-none">
             <span className="material-symbols-outlined text-[120px]" data-icon="lunch_dining">lunch_dining</span>
          </div>
          <div className="relative z-10">
            <p className="text-white/80 text-sm uppercase tracking-wider font-bold mb-2">Всего порций требуется</p>
            <h2 className="text-6xl font-black tracking-tighter mb-4">{data.total_portions || 0}</h2>
            <div className="bg-white/20 backdrop-blur-sm rounded-lg p-3 inline-block border border-white/30">
               <p className="text-sm font-medium flex items-center">
                 <span className="material-symbols-outlined text-[16px] mr-1" data-icon="block">block</span>
                 Не придут: {data.total_absent || 0}
               </p>
            </div>
          </div>
        </div>

        <div className="col-span-12 md:col-span-8 bg-surface-container-lowest rounded-2xl p-6 border border-outline-variant/15 shadow-sm">
          <h4 className="text-sm uppercase tracking-wider font-bold text-on-surface-variant mb-4">Резервирование по классам</h4>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
             {data.breakdown && data.breakdown.length > 0 ? (
               data.breakdown.map(b => (
                 <div key={b.class_name} className="bg-surface-container-low rounded-xl p-4 border border-outline-variant/20">
                    <p className="text-xs font-bold text-on-surface-variant mb-1">{b.class_name}</p>
                    <p className="text-2xl font-bold text-on-surface mb-2">{b.portions}</p>
                 </div>
               ))
             ) : (
               <p className="text-sm text-on-surface-variant col-span-4 py-4">Нет подробных данных</p>
             )}
          </div>
        </div>
      </div>
    </div>
  )
}
