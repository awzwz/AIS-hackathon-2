import { NavLink, Outlet } from 'react-router-dom';

const NAV = [
  { to: '/',           label: 'Дашборд',      icon: 'dashboard' },
  { to: '/attendance', label: 'Посещаемость',  icon: 'how_to_reg' },
  { to: '/tasks',      label: 'Задачи',        icon: 'assignment_turned_in' },
  { to: '/schedule',   label: 'Расписание',    icon: 'calendar_month' },
  { to: '/ai',         label: 'AI-Помощник',   icon: 'auto_awesome' },
];

const SYSTEM_NAV = [
  { to: '/profile',    label: 'Профиль',      icon: 'account_circle' },
  { to: '/settings',   label: 'Настройки',    icon: 'settings' },
  { to: '/support',    label: 'Поддержка',    icon: 'help_outline' },
];

export default function Layout() {
  const activeClass = "flex items-center space-x-3 px-4 py-3 rounded-lg bg-white/90 text-[#5450c1] shadow-[0_4px_12px_rgba(5,52,92,0.04)] font-bold scale-[1.02] transition-transform font-inter tracking-tight text-sm";
  const defaultClass = "flex items-center space-x-3 px-4 py-3 rounded-lg text-[#3d618c] opacity-70 hover:opacity-100 hover:bg-white/50 transition-all duration-300 font-inter tracking-tight text-sm font-medium";

  return (
    <div className="bg-background text-on-background min-h-screen flex antialiased">
      {/* SideNavBar */}
      <nav className="hidden md:flex h-screen w-72 fixed left-0 top-0 z-50 bg-slate-50/80 backdrop-blur-xl flex-col py-8 px-6 space-y-2 shadow-[24px_0_40px_-12px_rgba(5,52,92,0.06)] border-r border-outline-variant/15">
        <div className="flex items-center space-x-3 mb-10 px-2">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary to-primary-container flex items-center justify-center text-on-primary font-bold shadow-sm">
            <span className="material-symbols-outlined" data-icon="school">school</span>
          </div>
          <div>
            <h1 className="text-2xl font-black tracking-tighter text-[#05345c] mb-1">AI-Завуч</h1>
            <p className="text-xs text-on-surface-variant font-medium tracking-wide">Административный интеллект</p>
          </div>
        </div>

        <div className="flex-1 space-y-1">
          {NAV.map(item => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => isActive ? activeClass : defaultClass}
            >
              {({ isActive }) => (
                <>
                  <span className={`material-symbols-outlined text-lg ${isActive ? 'fill' : ''}`} data-icon={item.icon}>{item.icon}</span>
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          ))}

          <div className="pt-8 pb-2">
            <p className="px-4 text-[10px] uppercase tracking-widest text-on-surface-variant/60 font-bold">СИСТЕМА</p>
          </div>

          {SYSTEM_NAV.map(item => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => isActive ? activeClass : defaultClass}
            >
              {({ isActive }) => (
                <>
                  <span className={`material-symbols-outlined text-lg ${isActive ? 'fill' : ''}`} data-icon={item.icon}>{item.icon}</span>
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>

        <div className="mt-auto bg-surface-container-high rounded-xl p-4 flex items-center justify-between border border-outline-variant/20 shadow-sm mb-2">
          <div className="flex items-center space-x-3">
            <div className="w-8 h-8 rounded-full bg-primary-container flex items-center justify-center text-primary-fixed font-bold text-xs">
              АД
            </div>
            <div>
              <p className="text-xs font-bold text-on-surface">Админ</p>
              <p className="text-[10px] text-on-surface-variant">Требует проверки</p>
            </div>
          </div>
        </div>
      </nav>

      {/* Main Content Wrapper */}
      <div className="flex-1 md:ml-72 flex flex-col min-h-screen relative">
        {/* TopNavBar */}
        <header className="sticky top-0 w-full z-40 bg-[#f8f9ff]/90 backdrop-blur-md border-b border-outline-variant/15 flex justify-between items-center px-12 py-6">
          <div className="flex items-center">
            <h2 className="font-inter text-xl font-bold tracking-tight text-on-surface">Обзор</h2>
          </div>
          <div className="flex items-center space-x-6">
            <div className="text-right hidden sm:block">
              <p className="text-sm font-bold text-on-surface">Сегодня</p>
              <p className="text-xs text-on-surface-variant">Режим онлайн</p>
            </div>
            <div className="flex items-center space-x-2">
              <button className="p-2 text-[#3d618c] hover:bg-[#eff4ff] rounded-full transition-colors relative group">
                <span className="material-symbols-outlined" data-icon="notifications">notifications</span>
                <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 bg-error-container rounded-full border-2 border-surface-bright"></span>
              </button>
              <button className="p-2 text-[#3d618c] hover:bg-[#eff4ff] rounded-full transition-colors group">
                <span className="material-symbols-outlined" data-icon="settings">settings</span>
              </button>
              <div className="w-10 h-10 rounded-full bg-surface-container-highest border border-outline-variant/30 overflow-hidden ml-2 flex items-center justify-center cursor-pointer hover:shadow-md transition-shadow">
                 <span className="material-symbols-outlined" data-icon="person">person</span>
              </div>
            </div>
          </div>
        </header>

        {/* Main Canvas */}
        <main className="flex-1 p-8 md:p-12 max-w-7xl mx-auto w-full space-y-10">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
