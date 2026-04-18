import { useEffect, useState } from 'react'
import { RefreshCw, AlertCircle } from 'lucide-react'
import { attendance } from '../api'
import { format } from 'date-fns'
import { ru } from 'date-fns/locale'

export default function Attendance() {
  const [records, setRecords]         = useState([])
  const [summary, setSummary]         = useState(null)
  const [missingReports, setMissing]  = useState([])
  const [date, setDate]               = useState(format(new Date(), 'yyyy-MM-dd'))
  const [loading, setLoading]         = useState(false)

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

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-gray-900">Посещаемость</h1>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={date}
            max={format(new Date(), 'yyyy-MM-dd')}
            onChange={e => setDate(e.target.value)}
            className="text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <button onClick={load} className="btn-secondary flex items-center gap-1.5 text-sm">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            Обновить
          </button>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-3 gap-4">
        <div className="card text-center">
          <p className="text-xs text-gray-500 mb-1">Классов отчиталось</p>
          <p className="text-3xl font-bold text-gray-900">{records.length}</p>
        </div>
        <div className="card text-center">
          <p className="text-xs text-gray-500 mb-1">Присутствуют</p>
          <p className="text-3xl font-bold text-green-600">{totalPresent}</p>
        </div>
        <div className="card text-center">
          <p className="text-xs text-gray-500 mb-1">Отсутствуют</p>
          <p className="text-3xl font-bold text-red-500">{totalAbsent}</p>
        </div>
      </div>

      {/* UC-27: Missing reports warning */}
      {missingReports.length > 0 && (
        <div className="card border border-orange-200 bg-orange-50 flex items-start gap-3">
          <AlertCircle size={18} className="text-orange-500 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-medium text-orange-800">
              Ещё не отчитались {missingReports.length} {missingReports.length === 1 ? 'класс' : 'классов'}:
            </p>
            <p className="text-sm text-orange-700 mt-0.5">{missingReports.join(', ')}</p>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="card overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Класс</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Присутствуют</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Отсутствуют</th>
                <th className="text-center px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Итого</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Отсутствующие</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Время</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {records.length === 0 && (
                <tr><td colSpan={6} className="text-center py-10 text-gray-400">Нет данных за этот день</td></tr>
              )}
              {records.map(r => (
                <tr key={r.class_name} className="hover:bg-gray-50/50">
                  <td className="px-4 py-3 font-semibold text-gray-800">
                    {r.class_name}
                    {r.is_correction && <span className="ml-1 text-[10px] text-blue-500" title="Исправлено">✏️</span>}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className="font-medium text-green-600">{r.present ?? '—'}</span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    {r.absent > 0
                      ? <span className="font-medium text-red-500">{r.absent}</span>
                      : <span className="text-gray-400">0</span>
                    }
                  </td>
                  <td className="px-4 py-3 text-center text-gray-600">{r.total ?? '—'}</td>
                  <td className="px-4 py-3 text-gray-500 text-xs max-w-xs">
                    {r.absent_names?.length > 0
                      ? r.absent_names.join(', ')
                      : <span className="text-gray-300">—</span>
                    }
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-400">
                    {r.reported_at ? format(new Date(r.reported_at), 'HH:mm') : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cafeteria */}
      <CafeteriaSummary />
    </div>
  )
}

function CafeteriaSummary() {
  const [data, setData] = useState(null)
  useEffect(() => {
    attendance.cafeteria().then(r => setData(r.data)).catch(() => {})
  }, [])

  if (!data) return null

  return (
    <div className="card">
      <h2 className="text-base font-semibold text-gray-800 mb-4">🍽 Сводка для столовой</h2>
      <div className="flex gap-8 mb-4">
        <div>
          <p className="text-xs text-gray-500">Всего порций</p>
          <p className="text-2xl font-bold text-gray-900">{data.total_portions}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500">Не придут</p>
          <p className="text-2xl font-bold text-red-500">{data.total_absent}</p>
        </div>
      </div>
      {data.breakdown?.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
          {data.breakdown.map(b => (
            <div key={b.class_name} className="bg-gray-50 rounded-lg px-3 py-2 text-sm">
              <span className="font-medium text-gray-700">{b.class_name}</span>
              <span className="text-gray-400 ml-2">{b.portions} порц.</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
