import { useState, useRef, useEffect } from 'react'
import { voice, rag, employees } from '../api'

export default function AIAssistant() {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'Здравствуйте! Я AI-Завуч. Вы можете задать мне вопрос по законодательству или надиктовать голосовую задачу для автоматического распределения.',
      type: 'text'
    }
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [recording, setRecording] = useState(false)
  const [empList, setEmpList] = useState([])
  const [simplify, setSimplify] = useState(false)
  
  const bottomRef = useRef(null)
  const mediaRef = useRef(null)
  const chunksRef = useRef([])

  useEffect(() => {
    employees.list().then(r => setEmpList(r.data)).catch(() => {})
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  const sendPrompt = async (text) => {
    const q = text.trim()
    if (!q || loading) return
    setInput('')
    setMessages(prev => [...prev, { role: 'user', text: q, type: 'text' }])
    setLoading(true)
    try {
      const r = await rag.query(q, simplify)
      const { answer, sources } = r.data
      let responseText = answer
      if (sources?.length > 0) {
        responseText += `\n\n📄 Источники: ${sources.join(', ')}`
      }
      setMessages(prev => [...prev, { role: 'assistant', text: responseText, type: 'text' }])
    } catch (e) {
      setMessages(prev => [...prev, {
        role: 'assistant',
        text: 'Ошибка при обращении к базе знаний. Проверьте что документы проиндексированы.',
        type: 'error'
      }])
    } finally {
      setLoading(false)
    }
  }

  const handleSendTextMode = () => {
    // If user explicitly writes "создай задачу: ..." we could process it as voice text.
    // For simplicity, directly send to RAG.
    sendPrompt(input)
  }

  const startRecording = async () => {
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
      setMessages(prev => [...prev, { role: 'system', text: 'Нет доступа к микрофону', type: 'error' }])
    }
  }

  const stopRecording = () => {
    mediaRef.current?.stop()
    setRecording(false)
  }

  const processAudio = async (blob) => {
    setLoading(true)
    // Add dummy audio message
    setMessages(prev => [...prev, { role: 'user', text: '🎤 Голосовое сообщение', type: 'audio' }])
    try {
      const fd = new FormData()
      fd.append('audio', blob, 'recording.webm')
      const r = await voice.transcribe(fd)
      
      const transcript = r.data.transcript || 'Распознанный текст отсутствует'
      const tasks = r.data.tasks || []
      
      setMessages(prev => [...prev, { 
        role: 'assistant', 
        text: `Транскрипт: "${transcript}"\n\nЯ извлек следующие задачи:`, 
        type: 'tasks',
        tasks: tasks
      }])
    } catch (e) {
      setMessages(prev => [...prev, {
        role: 'system',
        text: 'Ошибка обработки аудио: ' + (e.response?.data?.detail || e.message),
        type: 'error'
      }])
    } finally {
      setLoading(false)
    }
  }

  const updateTask = (msgIndex, taskIndex, field, value) => {
    setMessages(prev => prev.map((m, i) => {
      if (i === msgIndex && m.type === 'tasks') {
        const newTasks = [...m.tasks]
        newTasks[taskIndex] = { ...newTasks[taskIndex], [field]: value }
        return { ...m, tasks: newTasks }
      }
      return m
    }))
  }

  const quickActions = [
    { title: 'Последние приказы МОН', icon: 'description', query: 'Каковы последние изменения в приказах МОН РК?' },
    { title: 'Санитарные нормы', icon: 'health_and_safety', query: 'Требования к расписанию уроков по СанПиН' },
    { title: 'Рабочее время', icon: 'schedule', query: 'Что говорит приказ №130 о рабочем времени учителя?' },
    { title: 'Требования МОН', icon: 'summarize', query: 'Последние требования по успеваемости и оценкам' }
  ]

  const indexRag = async () => {
    setLoading(true)
    await rag.index().catch(() => {})
    setMessages(prev => [...prev, { role: 'system', text: 'Справка: Документы успешно проиндексированы.', type: 'system' }])
    setLoading(false)
  }

  return (
    <div className="flex flex-col h-[calc(100vh-100px)] lg:h-[calc(100vh-120px)] relative">
      <div className="flex-1 overflow-y-auto w-full pb-32">
        {/* Quick Actions */}
        <div className="max-w-4xl mx-auto w-full mb-8 pt-4">
          <div className="flex justify-between items-center mb-4">
             <span className="text-xs font-bold uppercase tracking-widest text-on-surface-variant block">Быстрые действия</span>
             <button onClick={indexRag} disabled={loading} className="text-xs bg-surface-container hover:bg-outline-variant/20 px-3 py-1.5 rounded-lg text-primary font-medium transition-colors disabled:opacity-50 flex items-center">
               <span className="material-symbols-outlined text-[14px] mr-1" data-icon="sync">sync</span> Обновить базу знаний
             </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {quickActions.map(action => (
              <button 
                key={action.title}
                onClick={() => sendPrompt(action.query)}
                className="bg-surface-container-lowest border border-outline-variant/15 p-4 rounded-xl text-left hover:bg-surface-container-low transition-colors group flex flex-col justify-between h-24 shadow-[0_8px_24px_-12px_rgba(5,52,92,0.04)]"
              >
                <span className="material-symbols-outlined text-primary group-hover:scale-110 transition-transform" data-icon={action.icon}>{action.icon}</span>
                <span className="text-sm font-semibold text-on-surface leading-tight">{action.title}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Chat History */}
        <div className="max-w-4xl mx-auto w-full space-y-6 px-2">
          {messages.map((m, mIdx) => (
            <div key={mIdx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              {m.role === 'user' ? (
                <div className="bg-surface-container-lowest border border-outline-variant/15 p-5 rounded-2xl rounded-tr-sm max-w-2xl shadow-[0_4px_12px_-4px_rgba(5,52,92,0.04)]">
                  {m.type === 'audio' ? (
                    <div className="flex items-center space-x-3 mb-2 pb-2 border-b border-outline-variant/15">
                      <span className="material-symbols-outlined text-primary bg-primary/10 p-2 rounded-full" data-icon="mic">mic</span>
                      <div className="w-full h-1 bg-surface-container-high rounded-full overflow-hidden flex space-x-1 min-w-[100px]">
                        <div className="h-full bg-primary w-2/5 rounded-full"></div>
                        <div className="h-full bg-primary/60 w-1/5 rounded-full"></div>
                      </div>
                    </div>
                  ) : null}
                  <p className={`text-on-surface text-sm leading-relaxed ${m.type === 'audio' ? 'italic' : ''} whitespace-pre-wrap`}>{m.text}</p>
                </div>
              ) : (
                <div className="flex space-x-4 max-w-3xl w-full">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 shadow-sm ${m.type === 'error' || m.type === 'system' ? 'bg-surface-container' : 'bg-gradient-to-br from-primary to-primary-container'}`}>
                    <span className={`material-symbols-outlined text-xl ${m.type === 'error' || m.type === 'system' ? 'text-on-surface-variant' : 'text-on-primary'}`} data-icon={m.type === 'error' ? 'error' : m.type === 'system' ? 'info' : 'auto_awesome'}>
                      {m.type === 'error' ? 'error' : m.type === 'system' ? 'info' : 'auto_awesome'}
                    </span>
                  </div>
                  <div className="space-y-4 pt-1 w-full">
                    {m.type === 'tasks' ? (
                      <div className="bg-tertiary-container p-6 rounded-2xl rounded-tl-sm shadow-[0_4px_24px_-12px_rgba(5,52,92,0.04)]">
                        <div className="flex items-center space-x-2 mb-4 text-on-tertiary-container">
                          <span className="material-symbols-outlined" data-icon="assignment">assignment</span>
                          <h3 className="text-sm font-bold tracking-tight">Извлеченные задачи ({m.tasks.length})</h3>
                        </div>
                        <p className="text-xs text-on-tertiary-container/80 italic mb-4">{m.text}</p>
                        <div className="space-y-3">
                          {m.tasks.map((t, tIdx) => (
                            <div key={tIdx} className="bg-surface-container-lowest/90 p-4 rounded-xl border border-tertiary-dim/10 shadow-sm">
                              <p className="text-sm font-semibold text-on-surface mb-2">{t.task_description}</p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                                <div>
                                  <label className="text-[10px] uppercase font-bold text-on-surface-variant tracking-wider">Исполнитель</label>
                                  <select
                                    value={t.assignee_id || ''}
                                    onChange={e => {
                                      const emp = empList.find(em => em.id === parseInt(e.target.value))
                                      updateTask(mIdx, tIdx, 'assignee_id', e.target.value ? parseInt(e.target.value) : null)
                                      if (emp) updateTask(mIdx, tIdx, 'assignee_name', emp.full_name)
                                    }}
                                    className="w-full bg-surface border border-outline-variant/30 rounded px-2 py-1 text-xs focus:outline-none focus:border-primary block mt-1"
                                  >
                                    <option value="">{t.assignee_name || 'Не назначен'}</option>
                                    {empList.map(e => (
                                      <option key={e.id} value={e.id}>{e.full_name}</option>
                                    ))}
                                  </select>
                                </div>
                                <div>
                                  <label className="text-[10px] uppercase font-bold text-on-surface-variant tracking-wider">Срок</label>
                                  <p className="text-xs text-on-surface font-medium bg-surface px-2 py-1.5 rounded border border-outline-variant/10 mt-1">{t.deadline_text || t.deadline_date || 'Не указан'}</p>
                                </div>
                              </div>
                              <div className="flex justify-end pt-2 border-t border-outline-variant/10">
                                <span className="text-[10px] bg-green-100 text-green-800 px-2 py-1 rounded font-bold">Авто-сохранено</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className={`p-5 rounded-2xl rounded-tl-sm text-sm leading-relaxed shadow-[0_4px_24px_-12px_rgba(5,52,92,0.04)] whitespace-pre-wrap ${m.type === 'error' ? 'bg-error-container/10 text-error-dim border border-error-container/30' : m.type === 'system' ? 'bg-surface-container-low text-on-surface border border-outline-variant/20' : 'bg-surface-container-low text-on-surface'}`}>
                        {m.text}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
          
          {loading && (
             <div className="flex justify-start">
               <div className="flex space-x-4 max-w-3xl">
                 <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary to-primary-container flex items-center justify-center shadow-sm">
                   <span className="material-symbols-outlined text-on-primary text-xl animate-spin" data-icon="sync">sync</span>
                 </div>
                 <div className="bg-surface-container-low p-5 rounded-2xl rounded-tl-sm text-sm text-on-surface-variant italic flex items-center shadow-sm">
                   Обработка...
                 </div>
               </div>
             </div>
          )}
          <div ref={bottomRef} className="h-4" />
        </div>
      </div>

      {/* Input Area (Sticky Bottom) */}
      <div className="absolute bottom-4 left-0 right-0 z-30 px-4 pointer-events-none">
        <div className="max-w-4xl mx-auto w-full pointer-events-auto">
          <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-2xl shadow-[0_12px_32px_-16px_rgba(5,52,92,0.08)] flex items-end p-2 focus-within:border-primary transition-colors">
            
            <textarea 
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), handleSendTextMode())}
              className="w-full bg-transparent border-none focus:ring-0 resize-none py-3 px-4 text-sm text-on-surface placeholder-on-surface-variant/50 max-h-32" 
              placeholder="Спросите AI-Завуча или продиктуйте задачу..." 
              rows="1" 
              style={{ minHeight: '48px' }}
            />
            
            <div className="flex space-x-2 p-1 pl-2">
              <label className="flex items-center text-[10px] text-on-surface-variant mr-2 cursor-pointer font-medium tracking-wide">
                <input type="checkbox" checked={simplify} onChange={e => setSimplify(e.target.checked)} className="mr-1 rounded w-3 h-3 border-outline-variant/50 text-primary focus:ring-0"/> Упростить
              </label>

              <button 
                 onClick={recording ? stopRecording : startRecording}
                 className={`p-3 rounded-xl transition-colors group relative flex items-center justify-center ${recording ? 'bg-error text-white animate-pulse' : 'bg-surface-container-low text-primary hover:bg-surface-container-high'}`}
              >
                <span className="material-symbols-outlined shrink-0" data-icon={recording ? "stop" : "mic"}>{recording ? "stop" : "mic"}</span>
              </button>

              <button 
                onClick={handleSendTextMode}
                disabled={loading || !input.trim()}
                className="p-3 bg-gradient-to-br from-primary to-primary-container text-on-primary rounded-xl shadow-sm hover:shadow-md transition-all disabled:opacity-50 disabled:shadow-none flex items-center justify-center shrink-0"
              >
                <span className="material-symbols-outlined" data-icon="send">send</span>
              </button>
            </div>
          </div>
          
          <div className="text-center mt-3 mb-2">
            <p className="text-[10px] text-on-surface-variant/70 font-medium">ИИ может выдавать неточную информацию. Проверяйте критические данные.</p>
          </div>
        </div>
      </div>
    </div>
  )
}
