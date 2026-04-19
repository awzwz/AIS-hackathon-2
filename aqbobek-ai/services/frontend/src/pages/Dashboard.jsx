import { useEffect, useState } from 'react'
import { attendance as attendanceApi, tasks, messages } from '../api'
import { format, formatDistanceToNow } from 'date-fns'
import { ru } from 'date-fns/locale'
import { ResponsiveContainer, BarChart, Bar, XAxis, Tooltip } from 'recharts'

export default function Dashboard() {
  const [attSummary, setAttSummary]  = useState({ total_present: 0, total_absent: 0, classes_reported: 0 })
  const [taskStats, setTaskStats]    = useState({ todo: 0, urgent: 0 })
  const [msgStats, setMsgStats]      = useState({ today: 0, needs_review: 0 })
  const [chartData, setChartData]    = useState([])

  const load = () => {
    attendanceApi.list().then(r => setAttSummary(r.data.summary || { total_present: 0, total_absent: 0, classes_reported: 0 })).catch(() => {})

    tasks.list({ limit: 200 }).then(r => {
      const all = r.data
      setTaskStats({
        todo:   all.filter(t => t.status === 'todo').length,
        urgent: all.filter(t => t.priority === 'urgent' && t.status !== 'done').length,
      })
    }).catch(() => {})

    attendanceApi.list().then(r => {
      setChartData((r.data.records || []).slice(0, 7).map(a => ({
        name: a.class_name,
        present: a.present || 0,
        absent:  a.absent  || 0,
      })))
    }).catch(() => {})

    messages.stats().then(r => setMsgStats(r.data)).catch(() => {})
  }

  useEffect(() => { load() }, [])

  return (
    <>
      {/* Needs Review Alert Banner */}
      {msgStats?.needs_review > 0 && <ReviewAlert count={msgStats.needs_review} onResolved={load} />}

      {/* Stat Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-surface-container-lowest rounded-xl p-6 shadow-[0_8px_30px_rgb(0,0,0,0.02)] border border-outline-variant/15 flex flex-col justify-between hover:-translate-y-1 transition-transform cursor-pointer relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-tertiary-container/20 rounded-bl-full -mr-8 -mt-8 transition-transform group-hover:scale-110"></div>
          <div className="flex justify-between items-start mb-4 relative z-10">
            <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Присутствуют сегодня</span>
            <span className="material-symbols-outlined text-tertiary" data-icon="how_to_reg">how_to_reg</span>
          </div>
          <div className="relative z-10">
            <h4 className="text-3xl font-black tracking-tighter text-on-surface">{attSummary?.total_present || 0}</h4>
            <p className="text-sm text-tertiary mt-1 font-medium flex items-center">
              <span className="material-symbols-outlined text-[16px] mr-1" data-icon="trending_up">trending_up</span> Классов: {attSummary?.classes_reported || 0}
            </p>
          </div>
        </div>
        <div className="bg-surface-container-lowest rounded-xl p-6 shadow-[0_8px_30px_rgb(0,0,0,0.02)] border border-outline-variant/15 flex flex-col justify-between hover:-translate-y-1 transition-transform cursor-pointer relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-error-container/10 rounded-bl-full -mr-8 -mt-8 transition-transform group-hover:scale-110"></div>
          <div className="flex justify-between items-start mb-4 relative z-10">
            <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Отсутствуют</span>
            <span className="material-symbols-outlined text-error" data-icon="person_off">person_off</span>
          </div>
          <div className="relative z-10">
            <h4 className="text-3xl font-black tracking-tighter text-on-surface">{attSummary?.total_absent || 0}</h4>
            <p className="text-sm text-error mt-1 font-medium flex items-center">
              <span className="material-symbols-outlined text-[16px] mr-1" data-icon="trending_up">trending_up</span> учеников
            </p>
          </div>
        </div>
        <div className="bg-surface-container-lowest rounded-xl p-6 shadow-[0_8px_30px_rgb(0,0,0,0.02)] border border-outline-variant/15 flex flex-col justify-between hover:-translate-y-1 transition-transform cursor-pointer relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-primary-container/10 rounded-bl-full -mr-8 -mt-8 transition-transform group-hover:scale-110"></div>
          <div className="flex justify-between items-start mb-4 relative z-10">
            <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Задачи в процессе</span>
            <span className="material-symbols-outlined text-primary" data-icon="pending_actions">pending_actions</span>
          </div>
          <div className="relative z-10">
            <h4 className="text-3xl font-black tracking-tighter text-on-surface">{taskStats?.todo || 0}</h4>
            <p className="text-sm text-on-surface-variant mt-1 font-medium flex items-center">
              <span className="material-symbols-outlined text-[16px] mr-1" data-icon="schedule">schedule</span> Срочных: {taskStats?.urgent || 0}
            </p>
          </div>
        </div>
        <div className="bg-surface-container-lowest rounded-xl p-6 shadow-[0_8px_30px_rgb(0,0,0,0.02)] border border-outline-variant/15 flex flex-col justify-between hover:-translate-y-1 transition-transform cursor-pointer relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-tertiary-fixed-dim/20 rounded-bl-full -mr-8 -mt-8 transition-transform group-hover:scale-110"></div>
          <div className="flex justify-between items-start mb-4 relative z-10">
            <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">WhatsApp сегодня</span>
            <span className="material-symbols-outlined text-tertiary-dim" data-icon="chat">chat</span>
          </div>
          <div className="relative z-10">
            <h4 className="text-3xl font-black tracking-tighter text-on-surface">{msgStats?.today || 0}</h4>
            <p className="text-sm text-tertiary-dim mt-1 font-medium flex items-center">
              <span className="material-symbols-outlined text-[16px] mr-1" data-icon="mark_chat_read">mark_chat_read</span> На проверке: {msgStats?.needs_review || 0}
            </p>
          </div>
        </div>
      </div>

      {/* Main Split Content */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
        {/* Left Column (Chart & Tasks) */}
        <div className="xl:col-span-2 space-y-8">
          
          {/* Attendance Chart Card */}
          <div className="bg-surface-container-lowest rounded-2xl p-8 shadow-[0_8px_30px_rgb(0,0,0,0.02)] border border-outline-variant/15">
            <div className="flex justify-between items-center mb-8">
              <div>
                <h3 className="text-lg font-bold text-on-surface tracking-tight">Обзор посещаемости классов</h3>
                <p className="text-sm text-on-surface-variant mt-1">Ежедневная статистика по параллелям</p>
              </div>
              <button onClick={load} className="text-sm font-semibold text-primary hover:text-primary-dim flex items-center">
                Обновить данные <span className="material-symbols-outlined text-[18px] ml-1" data-icon="refresh">refresh</span>
              </button>
            </div>
            
            {/* Recharts Bar Chart replacing pseudo HTML chart */}
            <div className="h-64 relative font-inter">
              {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#8e9eb7' }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{fill: '#f8f9ff'}} contentStyle={{borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(5,52,92,0.08)'}} />
                    <Bar dataKey="present" name="Присутствуют" fill="url(#grad1)" radius={[4,4,0,0]} />
                    <defs>
                      <linearGradient id="grad1" x1="0" y1="1" x2="0" y2="0">
                        <stop offset="0%" stopColor="#8c88fd" stopOpacity={0.8}/>
                        <stop offset="100%" stopColor="#5450c1" />
                      </linearGradient>
                    </defs>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex items-center justify-center h-full text-sm text-on-surface-variant">Нет данных для графика</div>
              )}
            </div>
          </div>

          <RecentTasks />
        </div>

        {/* Right Column (WhatsApp Feed) */}
        <div className="xl:col-span-1">
          <WAFeed />
        </div>
      </div>
    </>
  )
}

// ─── Review queue ──────────────────────────────────────────────────────────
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
      <div onClick={() => { setOpen(true); load() }} className="cursor-pointer bg-error-container/10 border border-error-container/30 rounded-xl p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center space-y-4 sm:space-y-0 hover:bg-error-container/20 transition-colors">
        <div className="flex items-start space-x-4">
          <div className="p-2 bg-error-container text-on-error rounded-lg mt-0.5">
            <span className="material-symbols-outlined" data-icon="error">error</span>
          </div>
          <div>
            <h3 className="text-error-dim font-bold text-lg tracking-tight">{count} пунктов требуют проверки</h3>
            <p className="text-sm text-error-dim/80 mt-1">Необработанные сообщения от AI-Завуча.</p>
          </div>
        </div>
        <button className="bg-surface-container-lowest text-error-dim px-4 py-2 rounded-lg border border-error-container/30 font-semibold text-sm shadow-sm transition-colors">
          Проверить сейчас
        </button>
      </div>
    )
  }

  return (
    <div className="bg-error-container/5 border border-error-container/30 rounded-xl p-5 space-y-4">
      <div className="flex justify-between items-center mb-2">
        <h3 className="text-error-dim font-bold text-lg tracking-tight flex items-center gap-2">
           <span className="material-symbols-outlined" data-icon="error">error</span>
           Очередь проверки ({items.length})
        </h3>
        <button onClick={() => setOpen(false)} className="text-sm font-semibold text-error-dim hover:opacity-70">Скрыть</button>
      </div>
      {items.length === 0 && <p className="text-sm text-error-dim/80">Нет элементов</p>}
      <div className="space-y-3">
        {items.map(m => (
          <div key={m.id} className="bg-surface-container-lowest p-4 rounded-xl shadow-sm border border-error-container/30 border-l-4 border-l-error">
            <div className="flex justify-between items-start mb-2">
              <h5 className="text-sm font-bold text-on-surface">{m.sender_name || m.sender_phone}</h5>
              <span className="text-[10px] text-on-surface-variant font-medium opacity-50">{m.category}</span>
            </div>
            <p className="text-xs text-on-surface-variant italic mb-3">"{m.content}"</p>
            {m.review_note && <p className="text-xs text-error-dim mb-3">⚠️ {m.review_note}</p>}
            <div className="flex space-x-2">
              <button onClick={() => resolve(m.id, 'processed')} className="flex-1 bg-surface-container text-primary-dim text-xs font-bold py-1.5 rounded-md hover:bg-surface-variant transition-colors">✓ Обработать</button>
              <button onClick={() => resolve(m.id, 'irrelevant')} className="px-3 bg-surface-container text-on-surface-variant text-xs font-bold py-1.5 rounded-md hover:bg-surface-variant transition-colors">Игнорировать</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ─── WhatsApp message feed ────────────────────────────────────────────
function WAFeed() {
  const [feed, setFeed] = useState([])

  useEffect(() => {
    messages.list({ limit: 20 }).then(r => setFeed(r.data)).catch(() => {})
  }, [])

  return (
    <div className="bg-surface-container-low rounded-2xl p-6 h-[calc(100vh-12rem)] flex flex-col sticky top-32 border border-outline-variant/15">
      <div className="flex justify-between items-center mb-6">
        <div className="flex items-center space-x-2">
          <div className="w-8 h-8 bg-[#25D366] rounded-full flex items-center justify-center text-white">
            <span className="material-symbols-outlined text-[18px]" data-icon="chat">chat</span>
          </div>
          <h3 className="text-lg font-bold text-on-surface tracking-tight">Живая лента</h3>
        </div>
        <span className="text-xs font-bold text-on-surface-variant bg-surface-container px-2 py-1 rounded-md">В реальном времени</span>
      </div>

      <div className="flex-1 overflow-y-auto space-y-4 pr-2 custom-scrollbar">
        {feed.length === 0 && <p className="text-sm text-on-surface-variant text-center py-6">Нет сообщений</p>}
        {feed.map(m => {
          let styleClasses = "border-outline-variant/15";
          let icon = "robot_2";
          let statusText = "Обработано AI";
          
          if (m.status === 'needs_review' || m.status === 'ambiguous') {
             styleClasses = "border-error-container/30 border-l-4 border-l-error";
             icon = "error";
             statusText = "Требует проверки";
          } else if (m.category !== 'IRRELEVANT') {
             styleClasses = "border-tertiary-container/50 border-l-4 border-l-tertiary";
             icon = "robot_2";
             statusText = `AI записал: ${m.category}`;
          }

          return (
            <div key={m.id} className={`bg-surface-container-lowest p-4 rounded-xl shadow-sm border ${styleClasses}`}>
              <div className="flex justify-between items-start mb-2">
                <h5 className="text-sm font-bold text-on-surface truncate pr-2" title={m.sender_name || m.sender_phone}>{m.sender_name || m.sender_phone}</h5>
                <span className="text-[10px] text-on-surface-variant font-medium shrink-0">
                  {m.received_at ? formatDistanceToNow(new Date(m.received_at), { locale: ru, addSuffix: true }) : ''}
                </span>
              </div>
              <p className="text-xs text-on-surface-variant italic mb-2 line-clamp-2">"{m.content}"</p>
              
              <div className="bg-surface-container/50 px-3 py-2 rounded-lg flex items-center space-x-2">
                <span className="material-symbols-outlined text-primary-dim text-[14px]" data-icon={icon}>{icon}</span>
                <span className="text-xs text-primary-dim font-semibold">{statusText}</span>
              </div>
            </div>
          )
        })}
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

  const getPriorityInfo = (t) => {
    if (t.priority === 'urgent') return { class: 'bg-error-container/10 text-error-dim', label: 'Срочно', iconClass: 'bg-error-container/20 text-error-dim', icon: 'priority_high' }
    if (t.priority === 'high') return { class: 'bg-error-container/10 text-error-dim', label: 'Высокий', iconClass: 'bg-surface-container-high text-primary', icon: 'description' }
    return { class: 'bg-surface-variant text-on-surface-variant', label: 'Нормальный', iconClass: 'bg-tertiary-container/30 text-tertiary', icon: 'check_circle' }
  }

  const STATUS_LABELS = { todo: 'Новая', in_progress: 'Ожидает', done: 'Готово' }

  return (
    <div className="bg-surface-container-lowest rounded-2xl p-8 shadow-[0_8px_30px_rgb(0,0,0,0.02)] border border-outline-variant/15">
      <div className="flex justify-between items-center mb-6">
        <h3 className="text-lg font-bold text-on-surface tracking-tight">Последние задачи</h3>
        <button className="p-2 hover:bg-surface-container rounded-full text-on-surface-variant transition-colors">
          <span className="material-symbols-outlined" data-icon="more_horiz">more_horiz</span>
        </button>
      </div>

      <div className="space-y-4">
        {items.length === 0 && <p className="text-sm text-on-surface-variant py-6">Нет задач</p>}
        {items.map(t => {
          const info = getPriorityInfo(t);
          return (
            <div key={t.id} className="flex items-center justify-between p-4 rounded-xl hover:bg-surface-container-low transition-colors border border-transparent hover:border-outline-variant/20">
              <div className="flex items-center space-x-4 min-w-0 pr-2">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${info.iconClass}`}>
                  <span className="material-symbols-outlined text-[20px]" data-icon={info.icon}>{info.icon}</span>
                </div>
                <div className="min-w-0">
                  <h4 className={`text-sm font-bold text-on-surface truncate ${t.status === 'done' ? 'line-through text-on-surface-variant/70' : ''}`}>
                    {t.title}
                  </h4>
                  <p className="text-xs text-on-surface-variant mt-0.5 truncate">
                    {t.assignee_name || 'Не назначено'} • {STATUS_LABELS[t.status] || t.status}
                  </p>
                </div>
              </div>
              <span className={`px-3 py-1 flex-shrink-0 text-xs font-bold rounded-full ${info.class}`}>
                {info.label}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
