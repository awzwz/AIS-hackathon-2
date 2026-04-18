import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import Dashboard from './pages/Dashboard'
import Attendance from './pages/Attendance'
import Tasks from './pages/Tasks'
import Schedule from './pages/Schedule'
import AIAssistant from './pages/AIAssistant'
import Assessments from './pages/Assessments'
import Layout from './components/Layout'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/attendance" element={<Attendance />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/schedule" element={<Schedule />} />
          <Route path="/assessments" element={<Assessments />} />
          <Route path="/ai" element={<AIAssistant />} />
          {/* Mock placeholders for SYSTEM links */}
          <Route path="/profile" element={<div className="p-10 font-inter">Профиль</div>} />
          <Route path="/settings" element={<div className="p-10 font-inter">Настройки</div>} />
          <Route path="/support" element={<div className="p-10 font-inter">Поддержка</div>} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
