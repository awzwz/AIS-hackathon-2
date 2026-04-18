import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
})

// Returns { date, records: [...], summary: { total_present, total_absent, classes_reported } }
export const attendance = {
  list: (date) => api.get('/attendance/', { params: date ? { target_date: date } : {} }),
  cafeteria: () => api.get('/attendance/summary/cafeteria'),
}

// Tasks — returns array
export const tasks = {
  list: (params) => api.get('/tasks/', { params }),
  create: (data) => api.post('/tasks/', data),
  update: (id, data) => api.patch(`/tasks/${id}`, data),
  delete: (id) => api.delete(`/tasks/${id}`),
}

// ТЖБ / БЖБ — GET params: grade_label, class_name, month (YYYY-MM)
export const plannedAssessments = {
  list: (params) => api.get('/planned-assessments/', { params }),
}

// Schedule
// today → { date, day_name, slots: [...], substitutions_count }
// list → array with query params class_name / day_of_week
export const schedule = {
  today: () => api.get('/schedule/today'),
  byClass: (cls, day) => api.get('/schedule/', { params: { class_name: cls, day_of_week: day } }),
  byTeacher: (id, day) => api.get('/schedule/', { params: { teacher_id: id, day_of_week: day } }),
}

// Substitution
// POST /substitution/ with { teacher_name, absence_date } → { absent_teacher, date, results: [...], assigned, cancelled }
export const substitution = {
  run: (data) => api.post('/substitution/', {
    teacher_name: data.teacher_name,
    absence_date: data.date,
  }),
  today: () => api.get('/substitution/today'),
}

export const employees = {
  list: () => api.get('/employees/'),
  get: (id) => api.get(`/employees/${id}`),
}

// Voice — backend proxies to nlp-service
// POST /voice/transcribe (multipart) → { transcript, tasks_created, tasks: [...] }
// POST /voice/text (form) → { tasks_created, tasks: [...] }
export const voice = {
  transcribe: (formData) => api.post('/voice/transcribe', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60000,
  }),
  fromText: (text) => {
    const fd = new FormData()
    fd.append('text', text)
    return api.post('/voice/text', fd, { timeout: 30000 })
  },
}

// RAG
export const rag = {
  query: (question, simplify = false) => api.post('/rag/query', { question, simplify }),
  index: () => api.post('/rag/index'),
}

// WhatsApp message feed (UC-26, UC-64, UC-69, UC-72)
export const messages = {
  list: (params) => api.get('/messages/', { params }),
  needsReview: () => api.get('/messages/needs-review'),
  stats: () => api.get('/messages/stats'),
  resolve: (id, status, note) => api.patch(`/messages/${id}`, { status, review_note: note }),
}

export default api
