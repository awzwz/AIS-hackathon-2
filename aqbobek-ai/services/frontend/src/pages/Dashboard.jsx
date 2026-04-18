import { useEffect, useState } from 'react'
import { Users, ClipboardList, AlertTriangle, CheckCircle, RefreshCw, MessageSquare } from 'lucide-react'
import { attendance as attendanceApi, tasks, messages } from '../api'
import { format, formatDistanceToNow } from 'date-fns'
import { ru } from 'date-fns/locale'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'

function StatCard({ icon: Icon, label, value, sub, color = 'blue' }) {
  const colors = {
    blue:   'bg-blue-50 text-blue-600',
    green:  'bg-green-50 text-green-600',
    yellow: 'bg-yellow-50 text-yellow-600',
    red:    'bg-red-50 text-red-600',
  }
  return (
    <div className="card flex items-center gap-4">
      <div className={`p-3 rounded-xl ${colors[color]}`}>
        <Icon size={22} />
      </div>
      <div>
        <p className="text-sm text-gray-500">{label}</p>
        <p className="text-2xl font-bold text-gray-900">{value ?? '—'}</p>
        {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  )
}

export default function Dashboard() {
  const [attSummary, setAttSummary]  = useState(null)
  const [taskStats, setTaskStats]    = useState(null)
  const [chartData, setChartData]    = useState([])
  const [msgStats, setMsgStats]      = useState(null)
  const today = format(new Date(), 'd MMMM yyyy', { locale: ru })

  const load = () => {
    attendanceApi.list().then(r => setAttSummary(r.data.summary || null)).catch(() => {})

    tasks.list({ limit: 200 }).then(r => {
      const all = r.data
      setTaskStats({
        total:  all.length,
        todo:   all.filter(t => t.status === 'todo').length,
        urgent: all.filter(t => t.priority === 'urgent' && t.status !== 'done').length,
        done:   all.filter(t => t.status === 'done').length,
      })
    }).catch(() => {})

    attendanceApi.list().then(r => {
      setChartData((r.data.records || []).slice(0, 13).map(a => ({
        name: a.class_name,
        present: a.present || 0,
        absent:  a.absent  || 0,
      })))
    }).catch(() => {})

    messages.stats().then(r => setMsgStats(r.data)).catch(() => {})
  }

  useEffect(() => { load() }, [])

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Дашборд</h1>
          <p className="text-sm text-gray-500">{today}</p>
        </div>
        <button onClick={load} className="btn-secondary text-sm flex items-center gap-1.5">
          <RefreshCw size={14} />
          Обновить
        </button>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          icon={Users} label="Присутствует" color="green"
          value={attSummary?.total_present}
          sub={`Классов: ${attSummary?.classes_reported ?? 0}`}
        />
        <StatCard
          icon={AlertTriangle} label="Отсутствует" color="yellow"
          value={attSummary?.total_absent}
          sub="учеников"
        />
        <StatCard
          icon={ClipboardList} label="Задач в работе" color="blue"
          value={taskStats?.todo}
          sub={`Срочных: ${taskStats?.urgent ?? 0}`}
        />
        <StatCard
          icon={MessageSquare} label="WhatsApp сегодня" color="blue"
          value={msgStats?.today}
          sub={msgStats?.needs_review ? `На проверке: ${msgStats.needs_review}` : undefined}
        />
      </div>

      {/* Review queue alert (UC-72) */}
      {msgStats?.needs_review > 0 && <ReviewAlert count={msgStats.needs_review} onResolved={load} />}

      {/* Attendance chart */}
      {chartData.length > 0 && (
        <div className="card">
          <h2 className="text-base font-semibold text-gray-800 mb-4">Посещаемость по классам</h2>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={chartData} margin={{ top: 0, right: 10, left: -10, bottom: 0 }}>
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="present" name="Присутствуют" fill="#22C55E" radius={[4,4,0,0]} />
              <Bar dataKey="absent"  name="Отсутствуют"  fill="#F87171" radius={[4,4,0,0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-5">
        <WAFeed />
        <RecentTasks />
      </div>
    </div>
  )
}

// ─── Review queue (UC-72) ──────────────────────────────────────────────────

function ReviewAlert({ count, onResolved }) {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState([])

  const load = () => {
    messages.needsReview().then(r => setItems(r.data)).catch(() => {})
  }

  const resolve = async (id, status) => {
    await messages.resolve(id, status).catch(() => {})
    load()
    onResolved()
  }

  if (!open) {
    return (
      <div
        className="card cursor-pointer border-yellow-300 border bg-yellow-50 flex items-center gap-3"
        onClick={() => { setOpen(true); load() }}
      >
        <AlertTriangle size={20} className="text-yellow-600 shrink-0" />
        <p className="text-sm font-medium text-yellow-800">
          {count} сообщений требуют проверки — нажмите для просмотра
        </p>
      </div>
    )
  }

  return (
    <div className="card border-yellow-300 border space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-yellow-800 flex items-center gap-2">
          <AlertTriangle size={18} />
          Очередь проверки ({items.length})
        </h3>
        <button onClick={() => setOpen(false)} className="text-gray-400 text-xs hover:text-gray-600">Скрыть</button>
      </div>
      {items.length === 0 && <p className="text-sm text-gray-400">Нет элементов</p>}
      {items.map(m => (
        <div key={m.id} className="border border-yellow-200 rounded-lg p-3 bg-white space-y-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs text-gray-400">{m.sender_name} · {m.category} · {m.confidence ? `${(m.confidence*100).toFixed(0)}%` : ''}</p>
              <p className="text-sm text-gray-800 mt-0.5">«{m.content}»</p>
              {m.review_note && <p className="text-xs text-yellow-700 mt-0.5">⚠️ {m.review_note}</p>}
            </div>
          </div>
          <div className="flex gap-2 mt-2">
            <button onClick={() => resolve(m.id, 'processed')} className="btn-primary text-xs py-1 px-2">✓ Обработано</button>
            <button onClick={() => resolve(m.id, 'irrelevant')} className="btn-secondary text-xs py-1 px-2">Игнорировать</button>
          </div>
        </div>
      ))}
    </div>
  )
}

// ─── WhatsApp message feed (UC-26) ────────────────────────────────────────────

const CATEGORY_COLORS = {
  ATTENDANCE:      'badge-green',
  CORRECTION:      'badge-blue',
  INCIDENT:        'badge-red',
  TEACHER_ABSENCE: 'badge-yellow',
  TASK_DONE:       'badge-green',
  REQUEST:         'badge-gray',
  IRRELEVANT:      'badge-gray',
}

const STATUS_ICONS = {
  processed:    '✅',
  needs_review: '⚠️',
  ambiguous:    '❓',
  duplicate:    '🔁',
  error:        '❌',
  irrelevant:   '—',
  media:        '📎',
}

function WAFeed() {
  const [feed, setFeed] = useState([])
  const [loading, setLoading] = useState(false)

  const load = () => {
    setLoading(true)
    messages.list({ limit: 20 }).then(r => setFeed(r.data)).finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [])

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-base font-semibold text-gray-800 flex items-center gap-2">
          <MessageSquare size={16} className="text-green-500" />
          WhatsApp лента
        </h2>
        <button onClick={load} className="p-1 rounded text-gray-400 hover:text-gray-600">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      <div className="space-y-2 max-h-72 overflow-y-auto">
        {feed.length === 0 && <p className="text-sm text-gray-400 text-center py-6">Нет сообщений</p>}
        {feed.map(m => (
          <div key={m.id} className={`rounded-lg px-3 py-2 text-xs ${m.status === 'needs_review' || m.status === 'ambiguous' ? 'bg-yellow-50' : 'bg-gray-50'}`}>
            <div className="flex items-center justify-between gap-2 mb-0.5">
              <span className="font-medium text-gray-700 truncate">{m.sender_name || m.sender_phone}</span>
              <div className="flex items-center gap-1 shrink-0">
                {m.category && m.category !== 'IRRELEVANT' && (
                  <span className={`badge text-[10px] py-0 px-1.5 ${CATEGORY_COLORS[m.category] || 'badge-gray'}`}>{m.category}</span>
                )}
                <span title={m.status}>{STATUS_ICONS[m.status] || ''}</span>
                <span className="text-gray-300">
                  {m.received_at ? formatDistanceToNow(new Date(m.received_at), { locale: ru, addSuffix: true }) : ''}
                </span>
              </div>
            </div>
            <p className="text-gray-600 line-clamp-2">{m.content}</p>
          </div>
        ))}
      </div>
    </div>
  )
}

// ─── Recent tasks ─────────────────────────────────────────────────────────────

function RecentTasks() {
  const [items, setItems] = useState([])
  useEffect(() => {
    tasks.list({ limit: 8 }).then(r => setItems(r.data)).catch(() => {})
  }, [])

  const PRIORITY_BADGES = { urgent: 'badge-red', high: 'badge-yellow', normal: 'badge-blue' }
  const STATUS_BADGES   = { todo: 'badge-gray', in_progress: 'badge-yellow', done: 'badge-green' }
  const STATUS_LABELS   = { todo: 'Новая', in_progress: 'В работе', done: 'Готово' }

  return (
    <div className="card">
      <h2 className="text-base font-semibold text-gray-800 mb-3">Последние задачи</h2>
      <div className="space-y-2">
        {items.length === 0 && <p className="text-sm text-gray-400 text-center py-6">Нет задач</p>}
        {items.map(t => (
          <div key={t.id} className="flex items-start justify-between gap-2 py-2 border-b border-gray-50 last:border-0">
            <div className="min-w-0">
              <p className="text-sm font-medium text-gray-800 truncate">{t.title}</p>
              <p className="text-xs text-gray-400">{t.assignee_name || 'Не назначено'}</p>
            </div>
            <div className="flex gap-1 shrink-0">
              <span className={`badge ${PRIORITY_BADGES[t.priority] || 'badge-gray'} text-[10px]`}>
                {t.priority === 'urgent' ? 'Срочно' : t.priority === 'high' ? 'Высокий' : ''}
              </span>
              <span className={`badge ${STATUS_BADGES[t.status] || 'badge-gray'} text-[10px]`}>
                {STATUS_LABELS[t.status] || t.status}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
