import { useEffect, useState } from 'react'
import { Plus, RefreshCw, Filter } from 'lucide-react'
import { tasks, employees } from '../api'
import { format } from 'date-fns'

const STATUS_OPTIONS = [
  { value: '', label: 'Все статусы' },
  { value: 'todo', label: 'Новые' },
  { value: 'in_progress', label: 'В работе' },
  { value: 'done', label: 'Готово' },
]

const PRIORITY_COLORS = {
  urgent: 'border-l-4 border-red-500',
  high:   'border-l-4 border-yellow-400',
  normal: 'border-l-4 border-blue-300',
}

const PRIORITY_LABELS = { urgent: 'Срочно', high: 'Высокий', normal: 'Обычный' }
const PRIORITY_BADGES = {
  urgent: 'badge-red',
  high:   'badge-yellow',
  normal: 'badge-blue',
}

const STATUS_BADGES = {
  todo:        { cls: 'badge-gray',   label: 'Новая' },
  in_progress: { cls: 'badge-yellow', label: 'В работе' },
  done:        { cls: 'badge-green',  label: 'Готово' },
}

const SOURCE_LABELS = { whatsapp: '💬 WA', voice: '🎤 Voice', manual: '✏️ Manual' }

export default function Tasks() {
  const [items, setItems] = useState([])
  const [empList, setEmpList] = useState([])
  const [filter, setFilter] = useState('')
  const [loading, setLoading] = useState(false)
  const [showNew, setShowNew] = useState(false)

  const load = () => {
    setLoading(true)
    tasks.list(filter ? { status: filter } : {})
      .then(r => setItems(r.data))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    employees.list().then(r => setEmpList(r.data)).catch(() => {})
  }, [])

  useEffect(() => { load() }, [filter])

  const changeStatus = async (id, status) => {
    await tasks.update(id, { status })
    load()
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-gray-900">Задачи</h1>
        <div className="flex items-center gap-2">
          <select
            value={filter}
            onChange={e => setFilter(e.target.value)}
            className="text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none"
          >
            {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <button onClick={load} className="btn-secondary flex items-center gap-1.5 text-sm">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
          <button onClick={() => setShowNew(true)} className="btn-primary flex items-center gap-1.5 text-sm">
            <Plus size={15} />
            Новая задача
          </button>
        </div>
      </div>

      {showNew && (
        <NewTaskForm
          employees={empList}
          onSaved={() => { setShowNew(false); load() }}
          onCancel={() => setShowNew(false)}
        />
      )}

      <div className="space-y-3">
        {items.length === 0 && !loading && (
          <div className="card text-center py-10 text-gray-400">Задач не найдено</div>
        )}
        {items.map(t => (
          <TaskCard key={t.id} task={t} onStatusChange={changeStatus} />
        ))}
      </div>
    </div>
  )
}

function TaskCard({ task: t, onStatusChange }) {
  return (
    <div className={`card ${PRIORITY_COLORS[t.priority] || ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className={`badge ${PRIORITY_BADGES[t.priority] || 'badge-gray'}`}>
              {PRIORITY_LABELS[t.priority] || t.priority}
            </span>
            <span className={`badge ${STATUS_BADGES[t.status]?.cls || 'badge-gray'}`}>
              {STATUS_BADGES[t.status]?.label || t.status}
            </span>
            {t.source && (
              <span className="text-xs text-gray-400">{SOURCE_LABELS[t.source] || t.source}</span>
            )}
          </div>

          <h3 className="font-medium text-gray-900">{t.title}</h3>

          {t.description && (
            <p className="text-sm text-gray-500 mt-1 line-clamp-2">{t.description}</p>
          )}

          <div className="flex items-center gap-4 mt-2 text-xs text-gray-400">
            {t.assignee_name && <span>👤 {t.assignee_name}</span>}
            {t.deadline && <span>📅 {t.deadline}</span>}
            {t.incident_type && <span>🔧 {t.incident_type}</span>}
            <span>{t.created_at ? format(new Date(t.created_at), 'dd.MM HH:mm') : ''}</span>
          </div>
        </div>

        {/* Quick status change */}
        <select
          value={t.status}
          onChange={e => onStatusChange(t.id, e.target.value)}
          className="shrink-0 text-xs border border-gray-200 rounded-lg px-2 py-1 focus:outline-none"
        >
          <option value="todo">Новая</option>
          <option value="in_progress">В работе</option>
          <option value="done">Готово</option>
        </select>
      </div>
    </div>
  )
}

function NewTaskForm({ employees, onSaved, onCancel }) {
  const [form, setForm] = useState({
    title: '', description: '', assignee_id: '', priority: 'normal', deadline: ''
  })
  const [saving, setSaving] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (!form.title.trim()) return
    setSaving(true)
    await tasks.create({
      ...form,
      assignee_id: form.assignee_id ? parseInt(form.assignee_id) : null,
      source: 'manual',
    }).catch(() => {})
    setSaving(false)
    onSaved()
  }

  return (
    <form onSubmit={submit} className="card space-y-3">
      <h2 className="font-semibold text-gray-800">Новая задача</h2>
      <input
        required
        placeholder="Название задачи"
        value={form.title}
        onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
        className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
      />
      <textarea
        placeholder="Описание (необязательно)"
        value={form.description}
        onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
        rows={2}
        className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
      />
      <div className="grid grid-cols-3 gap-3">
        <select
          value={form.assignee_id}
          onChange={e => setForm(f => ({ ...f, assignee_id: e.target.value }))}
          className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none"
        >
          <option value="">Исполнитель...</option>
          {employees.map(e => (
            <option key={e.id} value={e.id}>{e.full_name}</option>
          ))}
        </select>
        <select
          value={form.priority}
          onChange={e => setForm(f => ({ ...f, priority: e.target.value }))}
          className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none"
        >
          <option value="normal">Обычный</option>
          <option value="high">Высокий</option>
          <option value="urgent">Срочно</option>
        </select>
        <input
          type="date"
          value={form.deadline}
          onChange={e => setForm(f => ({ ...f, deadline: e.target.value }))}
          className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none"
        />
      </div>
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onCancel} className="btn-secondary text-sm">Отмена</button>
        <button type="submit" disabled={saving} className="btn-primary text-sm">
          {saving ? 'Создание...' : 'Создать'}
        </button>
      </div>
    </form>
  )
}
