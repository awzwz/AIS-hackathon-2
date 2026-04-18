import { useEffect, useState, useMemo } from 'react'
import { format, parseISO } from 'date-fns'
import { ru } from 'date-fns/locale'
import { BookMarked, Loader2 } from 'lucide-react'
import { plannedAssessments } from '../api'

const CLASSES = ['', '7А', '7В', '7С', '8А', '8В', '8С', '8Д', '9А', '9В', '10А', '10В', '11А', '11В']

export default function Assessments() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [className, setClassName] = useState('7А')
  const [month, setMonth] = useState(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  })

  useEffect(() => {
    setLoading(true)
    setError(null)
    const params = { month }
    if (className) params.class_name = className
    plannedAssessments
      .list(params)
      .then((r) => setRows(Array.isArray(r.data) ? r.data : []))
      .catch((e) => {
        setRows([])
        setError(e.response?.data?.detail || e.message || 'Ошибка загрузки')
      })
      .finally(() => setLoading(false))
  }, [className, month])

  const byDate = useMemo(() => {
    const m = {}
    for (const r of rows) {
      const d = r.assessment_date
      if (!m[d]) m[d] = []
      m[d].push(r)
    }
    return Object.keys(m)
      .sort()
      .map((d) => ({ date: d, items: m[d] }))
  }, [rows])

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-3 rounded-xl bg-violet-50 text-violet-600">
            <BookMarked size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">ТЖБ / БЖБ</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              План из листа «БЖБ кестесі» (по параллели класса)
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs text-gray-500">
            Класс
            <select
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              className="min-w-[7rem] text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              {CLASSES.map((c) => (
                <option key={c || 'all'} value={c}>
                  {c || 'Все (по месяцу)'}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-gray-500">
            Месяц
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="text-sm border border-gray-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </label>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {loading ? (
        <div className="card flex items-center justify-center gap-2 py-16 text-gray-500">
          <Loader2 className="animate-spin" size={20} />
          Загрузка…
        </div>
      ) : !rows.length ? (
        <div className="card text-center py-12 text-gray-400">Нет записей за выбранный период</div>
      ) : (
        <div className="space-y-6">
          {byDate.map(({ date, items }) => (
            <section key={date} className="card overflow-hidden p-0">
              <div className="border-b border-gray-100 bg-gray-50 px-4 py-2">
                <h2 className="text-sm font-semibold text-gray-800">
                  {format(parseISO(date), 'd MMMM yyyy, EEEE', { locale: ru })}
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-gray-500 border-b border-gray-100">
                      <th className="px-4 py-2 font-medium">Параллель</th>
                      <th className="px-4 py-2 font-medium">Предмет</th>
                      <th className="px-4 py-2 font-medium">Тип</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((r) => (
                      <tr key={r.id} className="border-b border-gray-50 last:border-0 hover:bg-gray-50/80">
                        <td className="px-4 py-2.5 text-gray-700">{r.grade_label} класс</td>
                        <td className="px-4 py-2.5 text-gray-900">{r.subject}</td>
                        <td className="px-4 py-2.5 text-gray-600">{r.kind_title}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
