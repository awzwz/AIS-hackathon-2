import { useEffect, useState } from 'react'
import { tasks, employees } from '../api'
import { format } from 'date-fns'
import { ru } from 'date-fns/locale'

const STATUS_OPTIONS = [
  { value: '', label: 'Статус: Все' },
  { value: 'todo', label: 'Новая' },
  { value: 'in_progress', label: 'В процессе' },
  { value: 'done', label: 'Готово' },
]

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
    <>
      {/* Actions & Filters Bar */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 space-y-4 md:space-y-0 relative z-10">
        <div className="flex flex-wrap gap-3">
          {/* Status Filter */}
          <div className="relative">
            <select
              value={filter}
              onChange={e => setFilter(e.target.value)}
              className="appearance-none bg-surface-container-lowest text-on-surface text-sm font-medium py-2.5 pl-4 pr-10 rounded-lg shadow-[0_4px_12px_-4px_rgba(5,52,92,0.06)] border border-outline-variant/15 focus:outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer"
            >
              {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <span className="material-symbols-outlined absolute right-3 top-2.5 text-on-surface-variant pointer-events-none" data-icon="expand_more">expand_more</span>
          </div>
          <button onClick={load} className="text-on-surface-variant hover:text-primary transition-colors flex items-center justify-center p-2 rounded-lg bg-surface-container-lowest border border-outline-variant/15 shadow-[0_4px_12px_-4px_rgba(5,52,92,0.06)]">
             <span className={`material-symbols-outlined ${loading ? 'animate-spin' : ''}`} data-icon="refresh">refresh</span>
          </button>
        </div>
        <button 
          onClick={() => setShowNew(true)}
          className="bg-gradient-to-br from-primary to-primary-container text-white px-6 py-2.5 rounded-lg text-sm font-bold shadow-[0_8px_16px_-6px_rgba(84,80,193,0.4)] hover:shadow-[0_12px_20px_-8px_rgba(84,80,193,0.5)] transition-all flex items-center"
        >
          <span className="material-symbols-outlined mr-2 text-sm" data-icon="add">add</span>
          Новая задача
        </button>
      </div>

      {showNew && (
        <NewTaskForm
          employees={empList}
          onSaved={() => { setShowNew(false); load() }}
          onCancel={() => setShowNew(false)}
        />
      )}

      {/* Task Grid */}
      {items.length === 0 && !loading && (
        <div className="text-center py-12 text-on-surface-variant text-sm">Нет задач</div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {items.map(t => (
          <TaskCard key={t.id} task={t} onStatusChange={changeStatus} />
        ))}
      </div>
    </>
  )
}

function TaskCard({ task: t, onStatusChange }) {
  const isUrgent = t.priority === 'urgent';
  const isHigh = t.priority === 'high';
  const isNormal = t.priority === 'normal';

  let cardClasses = "bg-surface-container-lowest rounded-xl p-6 shadow-[0_8px_20px_-8px_rgba(5,52,92,0.05)] flex flex-col h-full border border-outline-variant/10";
  let badgeClasses = "text-secondary-dim bg-secondary-container/50";
  let priorityLabel = "Нормальный";
  
  if (isUrgent) {
    cardClasses = "bg-error-container/10 rounded-xl p-6 relative border border-error-container/30 shadow-[0_12px_24px_-8px_rgba(249,115,134,0.15)] flex flex-col h-full";
    badgeClasses = "text-on-error-container bg-error-container/20";
    priorityLabel = "Срочно";
  } else if (isHigh) {
    badgeClasses = "text-[#005a3c] bg-tertiary-container/30";
    priorityLabel = "Высокий приоритет";
  }

  return (
    <div className={cardClasses}>
      <div className="flex justify-between items-start mb-4">
        <div>
          <span className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full inline-block mb-3 ${badgeClasses}`}>
            {priorityLabel}
          </span>
          <h3 className={`text-base font-bold text-on-surface leading-tight ${isUrgent ? 'text-xl' : ''}`}>
            {t.title}
            {t.status === 'done' && <span className="ml-2 text-tertiary">✓</span>}
          </h3>
        </div>
      </div>
      <p className="text-xs text-on-surface-variant mb-6 flex-grow line-clamp-3">
        {t.description || <span className="italic opacity-50">Нет описания</span>}
      </p>
      <div className="flex items-center justify-between mt-auto pt-4 border-t border-outline-variant/10">
        <div className="flex items-center">
          <div className="w-6 h-6 rounded-full bg-surface-container-high flex items-center justify-center mr-2 text-[10px] font-bold text-primary">
            {t.assignee_name ? t.assignee_name.substring(0, 2).toUpperCase() : '?'}
          </div>
          <span className="text-[11px] font-medium text-on-surface-variant">{t.assignee_name || 'Не назначено'}</span>
        </div>
        <div className="flex items-center space-x-2">
          {t.deadline && (
             <div className={`flex items-center text-[11px] font-medium ${isUrgent ? 'text-error-dim' : 'text-on-surface-variant'}`}>
               <span className="material-symbols-outlined text-sm mr-1" data-icon="calendar_today">calendar_today</span>
               {format(new Date(t.deadline), 'dd MMM', { locale: ru })}
             </div>
          )}
          <select
            value={t.status}
            onChange={e => onStatusChange(t.id, e.target.value)}
            className="appearance-none bg-surface-container-lowest text-xs font-semibold text-on-surface py-1.5 pl-3 pr-6 rounded-full border border-outline-variant/20 shadow-sm focus:outline-none focus:ring-1 focus:ring-primary/30 cursor-pointer"
          >
            <option value="todo">Новая</option>
            <option value="in_progress">В процессе</option>
            <option value="done">Готово</option>
          </select>
        </div>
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
    <div className="fixed inset-0 z-[100] flex items-center justify-center px-4 bg-slate-900/40 backdrop-blur-sm">
      <form onSubmit={submit} className="bg-surface-container-lowest w-full max-w-lg rounded-2xl shadow-[0_24px_48px_-12px_rgba(5,52,92,0.15)] overflow-hidden flex flex-col border border-outline-variant/10">
        <div className="px-6 py-5 border-b border-outline-variant/10 flex justify-between items-center bg-surface/50">
          <h3 className="text-lg font-bold text-on-surface">Создать новую задачу</h3>
          <button type="button" onClick={onCancel} className="text-on-surface-variant hover:text-on-surface transition-colors p-1 rounded-full hover:bg-surface-container-high">
            <span className="material-symbols-outlined" data-icon="close">close</span>
          </button>
        </div>
        <div className="p-6 space-y-5">
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">Название задачи</label>
            <input
              required
              value={form.title}
              onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              className="w-full bg-surface-container-low border-b border-outline rounded-t-md px-4 py-2.5 text-sm text-on-surface focus:outline-none focus:border-primary focus:bg-surface-container-highest transition-colors placeholder-on-surface-variant/50" 
              placeholder="Напр., Проверить оценки за 3 квартал" 
              type="text"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">Описание</label>
            <textarea
              value={form.description}
              onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
              className="w-full bg-surface-container-low border-b border-outline rounded-t-md px-4 py-2.5 text-sm text-on-surface focus:outline-none focus:border-primary focus:bg-surface-container-highest transition-colors placeholder-on-surface-variant/50 resize-none h-24" 
              placeholder="Кратко опишите задачу..."
            ></textarea>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">Исполнитель</label>
              <select
                value={form.assignee_id}
                onChange={e => setForm(f => ({ ...f, assignee_id: e.target.value }))}
                className="w-full bg-surface-container-low border-b border-outline rounded-t-md px-4 py-2.5 text-sm text-on-surface focus:outline-none focus:border-primary focus:bg-surface-container-highest transition-colors appearance-none"
              >
                <option value="">Выберите...</option>
                {employees.map(e => (
                  <option key={e.id} value={e.id}>{e.full_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">Крайний срок</label>
              <input
                type="date"
                value={form.deadline}
                onChange={e => setForm(f => ({ ...f, deadline: e.target.value }))}
                className="w-full bg-surface-container-low border-b border-outline rounded-t-md px-4 py-2.5 text-sm text-on-surface focus:outline-none focus:border-primary focus:bg-surface-container-highest transition-colors"
                title="deadline"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">Приоритет</label>
            <div className="flex space-x-3">
              <label className={`flex-1 text-center py-2 px-3 rounded-lg border text-sm font-medium cursor-pointer transition-colors ${form.priority === 'normal' ? 'border-outline-variant text-[#05345c] bg-surface-container-low' : 'border-outline-variant/30 text-on-surface-variant hover:bg-surface-container-low'}`}>
                <input className="sr-only" name="priority" type="radio" checked={form.priority === 'normal'} onChange={() => setForm(f => ({ ...f, priority: 'normal' }))}/> Нормальный
              </label>
              <label className={`flex-1 text-center py-2 px-3 rounded-lg border text-sm font-medium cursor-pointer transition-colors ${form.priority === 'high' ? 'border-tertiary-container text-[#005a3c] bg-tertiary-container/10' : 'border-outline-variant/30 text-on-surface-variant hover:bg-surface-container-low'}`}>
                <input className="sr-only" name="priority" type="radio" checked={form.priority === 'high'} onChange={() => setForm(f => ({ ...f, priority: 'high' }))}/> Высокий
              </label>
              <label className={`flex-1 text-center py-2 px-3 rounded-lg border text-sm font-medium cursor-pointer transition-colors ${form.priority === 'urgent' ? 'border-error-container/50 text-error-dim bg-error-container/10' : 'border-outline-variant/30 text-on-surface-variant hover:bg-surface-container-low'}`}>
                <input className="sr-only" name="priority" type="radio" checked={form.priority === 'urgent'} onChange={() => setForm(f => ({ ...f, priority: 'urgent' }))}/> Срочно
              </label>
            </div>
          </div>
        </div>
        <div className="px-6 py-4 border-t border-outline-variant/10 bg-surface/50 flex justify-end space-x-3">
          <button type="button" onClick={onCancel} className="px-5 py-2 text-sm font-semibold text-on-surface-variant hover:text-on-surface transition-colors">Отмена</button>
          <button type="submit" disabled={saving} className="bg-gradient-to-br from-primary to-primary-container text-white px-6 py-2 rounded-lg text-sm font-bold shadow-md hover:shadow-lg transition-all disabled:opacity-50">
            {saving ? 'Создание...' : 'Создать задачу'}
          </button>
        </div>
      </form>
    </div>
  )
}
