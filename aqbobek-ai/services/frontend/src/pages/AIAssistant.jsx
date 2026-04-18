import { useState, useRef, useEffect } from 'react'
import { Mic, Send, BookOpen, StopCircle, CheckCircle, Loader } from 'lucide-react'
import { voice, rag, tasks, employees } from '../api'

const TABS = [
  { id: 'voice', label: '🎤 Голосовые задачи', icon: Mic },
  { id: 'rag',   label: '📋 Законодательство', icon: BookOpen },
]

export default function AIAssistant() {
  const [tab, setTab] = useState('voice')

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-gray-900">AI Ассистент</h1>

      <div className="flex gap-2 border-b border-gray-200 pb-0">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
              tab === t.id
                ? 'border-primary text-primary'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'voice' && <VoiceTasksTab />}
      {tab === 'rag'   && <RAGTab />}
    </div>
  )
}

// ─── VOICE TASKS ─────────────────────────────────────────────────────────────

function VoiceTasksTab() {
  const [recording, setRecording] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [extractedTasks, setExtractedTasks] = useState([])
  const [savedIds, setSavedIds] = useState([])
  const [textInput, setTextInput] = useState('')
  const [empList, setEmpList] = useState([])
  const [error, setError] = useState('')

  const mediaRef = useRef(null)
  const chunksRef = useRef([])

  useEffect(() => {
    employees.list().then(r => setEmpList(r.data)).catch(() => {})
  }, [])

  const startRecording = async () => {
    setError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream)
      chunksRef.current = []
      mr.ondataavailable = e => chunksRef.current.push(e.data)
      mr.onstop = async () => {
        stream.getTracks().forEach(t => t.stop())
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' })
        await processAudio(blob)
      }
      mr.start()
      mediaRef.current = mr
      setRecording(true)
    } catch (e) {
      setError('Нет доступа к микрофону')
    }
  }

  const stopRecording = () => {
    mediaRef.current?.stop()
    setRecording(false)
  }

  const processAudio = async (blob) => {
    setProcessing(true)
    setExtractedTasks([])
    setTranscript('')
    try {
      const fd = new FormData()
      fd.append('audio', blob, 'recording.webm')
      // Backend /voice/transcribe auto-saves tasks to DB and returns them
      const r = await voice.transcribe(fd)
      setTranscript(r.data.transcript || '')
      setExtractedTasks(r.data.tasks || [])
      if (r.data.tasks?.length) setSavedIds(r.data.tasks.map(t => t.id))
    } catch (e) {
      setError('Ошибка обработки аудио: ' + (e.response?.data?.detail || e.message))
    } finally {
      setProcessing(false)
    }
  }

  const processText = async () => {
    if (!textInput.trim()) return
    setProcessing(true)
    setExtractedTasks([])
    setSavedIds([])
    setError('')
    try {
      // Backend /voice/text auto-saves tasks to DB
      const r = await voice.fromText(textInput.trim())
      setExtractedTasks(r.data.tasks || [])
      if (r.data.tasks?.length) setSavedIds(r.data.tasks.map(t => t.id))
    } catch (e) {
      setError('Ошибка: ' + (e.response?.data?.detail || e.message))
    } finally {
      setProcessing(false)
    }
  }

  const saveAll = () => {
    // Tasks are auto-saved by backend on transcribe/text endpoints
    // This is a no-op kept for UI compatibility
  }

  const updateTask = (idx, field, value) => {
    setExtractedTasks(prev => prev.map((t, i) => i === idx ? { ...t, [field]: value } : t))
  }

  return (
    <div className="space-y-5">
      {/* Record / Text input */}
      <div className="card space-y-4">
        <h2 className="font-semibold text-gray-800">Голосовые задачи директора</h2>
        <p className="text-sm text-gray-500">
          Продиктуйте задачи — AI разобьёт их по исполнителям и срокам автоматически.
        </p>

        {/* Voice button */}
        <div className="flex items-center gap-3">
          {!recording ? (
            <button
              onClick={startRecording}
              disabled={processing}
              className="flex items-center gap-2 bg-red-500 hover:bg-red-600 text-white px-5 py-3 rounded-xl font-medium transition-colors disabled:opacity-50"
            >
              <Mic size={20} />
              Начать запись
            </button>
          ) : (
            <button
              onClick={stopRecording}
              className="flex items-center gap-2 bg-gray-800 text-white px-5 py-3 rounded-xl font-medium animate-pulse"
            >
              <StopCircle size={20} />
              Остановить
            </button>
          )}

          {processing && (
            <div className="flex items-center gap-2 text-primary text-sm">
              <Loader size={16} className="animate-spin" />
              Обработка...
            </div>
          )}
        </div>

        {/* Text fallback */}
        <div className="border-t border-gray-100 pt-3">
          <p className="text-xs text-gray-400 mb-2">Или введите текст вручную:</p>
          <div className="flex gap-2">
            <textarea
              value={textInput}
              onChange={e => setTextInput(e.target.value)}
              placeholder="Айгерим, подготовь актовый зал к хакатону. Назкен, закажи воду и бейджи до пятницы."
              rows={2}
              className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
            />
            <button
              onClick={processText}
              disabled={processing || !textInput.trim()}
              className="btn-primary self-end text-sm flex items-center gap-1.5"
            >
              <Send size={14} />
              Извлечь
            </button>
          </div>
        </div>

        {error && <p className="text-red-500 text-sm">{error}</p>}
      </div>

      {/* Transcript */}
      {transcript && (
        <div className="card">
          <h3 className="text-sm font-medium text-gray-600 mb-2">Транскрипт:</h3>
          <p className="text-sm text-gray-800 bg-gray-50 rounded-lg p-3">{transcript}</p>
        </div>
      )}

      {/* Extracted tasks */}
      {extractedTasks.length > 0 && (
        <div className="card space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-gray-800">
              Извлечено задач: {extractedTasks.length}
            </h3>
            {savedIds.length === 0 ? (
              <button onClick={saveAll} className="btn-primary text-sm flex items-center gap-1.5">
                <CheckCircle size={15} />
                Сохранить все
              </button>
            ) : (
              <span className="text-green-600 text-sm flex items-center gap-1.5">
                <CheckCircle size={15} />
                Сохранено {savedIds.length} задач
              </span>
            )}
          </div>

          <div className="space-y-3">
            {extractedTasks.map((t, i) => (
              <ExtractedTaskCard
                key={i}
                task={t}
                index={i}
                employees={empList}
                saved={savedIds.length > 0}
                onUpdate={updateTask}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function ExtractedTaskCard({ task: t, index, employees: empList, saved, onUpdate }) {
  const PRIORITY_COLORS = { urgent: 'border-red-400', high: 'border-yellow-400', normal: 'border-blue-300' }

  return (
    <div className={`border-l-4 ${PRIORITY_COLORS[t.priority] || 'border-gray-200'} pl-4 py-2`}>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div>
          <label className="text-xs text-gray-400">Исполнитель</label>
          {saved ? (
            <p className="font-medium text-gray-800">{t.assignee_name || '—'}</p>
          ) : (
            <select
              value={t.assignee_id || ''}
              onChange={e => {
                const emp = empList.find(em => em.id === parseInt(e.target.value))
                onUpdate(index, 'assignee_id', e.target.value ? parseInt(e.target.value) : null)
                if (emp) onUpdate(index, 'assignee_name', emp.full_name)
              }}
              className="w-full border border-gray-200 rounded px-2 py-1 text-xs focus:outline-none mt-0.5"
            >
              <option value="">{t.assignee_name || 'Не назначен'}</option>
              {empList.map(e => (
                <option key={e.id} value={e.id}>{e.full_name}</option>
              ))}
            </select>
          )}
        </div>
        <div>
          <label className="text-xs text-gray-400">Дедлайн</label>
          <p className="text-gray-700">{t.deadline_text || t.deadline_date || 'Не указан'}</p>
        </div>
      </div>
      <div className="mt-2">
        <label className="text-xs text-gray-400">Задача</label>
        {saved ? (
          <p className="text-sm text-gray-800">{t.task_description}</p>
        ) : (
          <input
            value={t.task_description || ''}
            onChange={e => onUpdate(index, 'task_description', e.target.value)}
            className="w-full border border-gray-200 rounded px-2 py-1 text-sm focus:outline-none mt-0.5"
          />
        )}
      </div>
      <div className="flex items-center gap-3 mt-1.5">
        <select
          value={t.priority || 'normal'}
          disabled={saved}
          onChange={e => onUpdate(index, 'priority', e.target.value)}
          className="text-xs border border-gray-200 rounded px-2 py-0.5 focus:outline-none disabled:opacity-60"
        >
          <option value="normal">Обычный</option>
          <option value="high">Высокий</option>
          <option value="urgent">Срочно</option>
        </select>
        {t.assignee_id && (
          <span className="text-xs text-green-600">ID найден: #{t.assignee_id}</span>
        )}
      </div>
    </div>
  )
}

// ─── RAG ─────────────────────────────────────────────────────────────────────

function RAGTab() {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'Здравствуйте! Я AI-ассистент по законодательству РК в сфере образования. Задайте вопрос по приказам МОН РК №500, МЗ РК №76, №110 или №130.',
    }
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [simplify, setSimplify] = useState(false)
  const bottomRef = useRef(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const send = async () => {
    const q = input.trim()
    if (!q || loading) return
    setInput('')
    setMessages(prev => [...prev, { role: 'user', text: q }])
    setLoading(true)
    try {
      const r = await rag.query(q, simplify)
      const { answer, sources, context_used } = r.data
      let text = answer
      if (sources?.length > 0) {
        text += `\n\n📄 Источники: ${sources.join(', ')}`
      }
      setMessages(prev => [...prev, { role: 'assistant', text }])
    } catch (e) {
      setMessages(prev => [...prev, {
        role: 'assistant',
        text: 'Ошибка при обращении к базе знаний. Проверьте что RAG-сервис запущен и документы проиндексированы.'
      }])
    } finally {
      setLoading(false)
    }
  }

  const QUICK = [
    'Что говорит приказ №130 о рабочем времени учителя?',
    'Нормы санитарных требований к классам (Приказ №76)',
    'Сколько часов в неделю по алгебре в 9 классе?',
    'Требования к расписанию уроков по СанПиН',
  ]

  return (
    <div className="space-y-4">
      <div className="card flex flex-col h-[420px]">
        {/* Messages */}
        <div className="flex-1 overflow-y-auto space-y-3 mb-3">
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-xl px-4 py-3 text-sm whitespace-pre-wrap ${
                m.role === 'user'
                  ? 'bg-primary text-white'
                  : 'bg-gray-100 text-gray-800'
              }`}>
                {m.text}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="bg-gray-100 rounded-xl px-4 py-3 flex items-center gap-2 text-sm text-gray-500">
                <Loader size={14} className="animate-spin" />
                Поиск по документам...
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div className="flex items-center gap-2 border-t border-gray-100 pt-3">
          <label className="flex items-center gap-1.5 text-xs text-gray-500 shrink-0">
            <input
              type="checkbox"
              checked={simplify}
              onChange={e => setSimplify(e.target.checked)}
              className="rounded"
            />
            Упрощённо
          </label>
          <input
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && send()}
            placeholder="Задайте вопрос по законодательству..."
            className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <button
            onClick={send}
            disabled={loading || !input.trim()}
            className="btn-primary text-sm p-2.5"
          >
            <Send size={15} />
          </button>
        </div>
      </div>

      {/* Quick questions */}
      <div>
        <p className="text-xs text-gray-400 mb-2">Быстрые вопросы:</p>
        <div className="flex flex-wrap gap-2">
          {QUICK.map(q => (
            <button
              key={q}
              onClick={() => { setInput(q); }}
              className="text-xs bg-gray-100 hover:bg-gray-200 text-gray-600 px-3 py-1.5 rounded-full transition-colors"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      <IndexButton />
    </div>
  )
}

function IndexButton() {
  const [indexing, setIndexing] = useState(false)
  const [done, setDone] = useState(false)

  const index = async () => {
    setIndexing(true)
    setDone(false)
    await rag.index().catch(() => {})
    setIndexing(false)
    setDone(true)
  }

  return (
    <button
      onClick={index}
      disabled={indexing}
      className="btn-secondary text-sm flex items-center gap-1.5"
    >
      <BookOpen size={15} />
      {indexing ? 'Индексация...' : done ? '✅ Проиндексировано' : 'Переиндексировать документы'}
    </button>
  )
}
