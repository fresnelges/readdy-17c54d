import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import AppShell from '@/pages/client/apps/components/AppShell';
import { useAppData, localId, formatShortDate } from '@/lib/appStorage';

type Priority = 'low' | 'normal' | 'high';
type TaskStatus = 'todo' | 'done';
type EventType = 'cours' | 'examen' | 'rdv' | 'revision';

interface Task {
  id: string;
  title: string;
  description: string;
  subject: string;
  due: string;
  priority: Priority;
  status: TaskStatus;
  estimate: number;
}

interface PlannerEvent {
  id: string;
  title: string;
  date: string;
  time: string;
  type: EventType;
  repeat: 'none' | 'week';
}

interface TasksState {
  tasks: Task[];
  events: PlannerEvent[];
}

const todayIso = () => new Date().toISOString().slice(0, 10);
const shiftDays = (iso: string, days: number) => {
  const date = new Date(`${iso}T12:00:00`);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
};

const TASKS_SEED: TasksState = {
  tasks: [
    {
      id: 'task_1',
      title: 'Réviser le chapitre dérivées',
      description: 'Revoir les règles de dérivation et refaire les exercices 4 à 9.',
      subject: 'Mathématiques',
      due: shiftDays(todayIso(), 1),
      priority: 'high',
      status: 'todo',
      estimate: 90,
    },
    {
      id: 'task_2',
      title: 'Rendre le rapport de physique',
      description: 'Mise en forme des résultats et conclusion.',
      subject: 'Physique',
      due: shiftDays(todayIso(), 3),
      priority: 'normal',
      status: 'todo',
      estimate: 120,
    },
    {
      id: 'task_3',
      title: 'Fiches de complexité algorithmique',
      description: 'Préparer une fiche récapitulative des complexités usuelles.',
      subject: 'Informatique',
      due: shiftDays(todayIso(), -1),
      priority: 'normal',
      status: 'todo',
      estimate: 45,
    },
  ],
  events: [
    { id: 'evt_1', title: 'Cours d’analyse', date: todayIso(), time: '09:00', type: 'cours', repeat: 'week' },
    { id: 'evt_2', title: 'Examen de mécanique', date: shiftDays(todayIso(), 5), time: '14:00', type: 'examen', repeat: 'none' },
    { id: 'evt_3', title: 'Séance de révision', date: shiftDays(todayIso(), 2), time: '18:30', type: 'revision', repeat: 'none' },
  ],
};

const PRIORITY_LABEL: Record<Priority, string> = { low: 'Basse', normal: 'Normale', high: 'Haute' };
const EVENT_LABEL: Record<EventType, string> = {
  cours: 'Cours',
  examen: 'Examen',
  rdv: 'Rendez-vous',
  revision: 'Révision',
};

export default function ZifekTasksPage() {
  const { user } = useAuth();
  const storage = useAppData<TasksState>('client_tasks', TASKS_SEED, { scope: 'user', userId: user?.id });
  const { data, setData, ready } = storage;

  const [view, setView] = useState<'tasks' | 'day' | 'week' | 'month'>('tasks');
  const [cursor, setCursor] = useState(todayIso());
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [showEventForm, setShowEventForm] = useState(false);
  const [reminderState, setReminderState] = useState<'unknown' | 'granted' | 'denied'>('unknown');
  const [notice, setNotice] = useState<string | null>(null);

  const [taskDraft, setTaskDraft] = useState({
    title: '',
    description: '',
    subject: '',
    due: todayIso(),
    priority: 'normal' as Priority,
    estimate: 60,
  });
  const [eventDraft, setEventDraft] = useState({
    title: '',
    date: todayIso(),
    time: '09:00',
    type: 'cours' as EventType,
    repeat: 'none' as 'none' | 'week',
  });

  useEffect(() => {
    if (typeof Notification !== 'undefined') {
      setReminderState(Notification.permission === 'granted' ? 'granted' : Notification.permission === 'denied' ? 'denied' : 'unknown');
    }
  }, []);

  const tasks = data.tasks;
  const events = data.events;

  const overdue = useMemo(
    () => tasks.filter((task) => task.status === 'todo' && task.due < todayIso()),
    [tasks],
  );
  const upcoming = useMemo(
    () =>
      tasks
        .filter((task) => task.status === 'todo' && task.due >= todayIso())
        .sort((a, b) => a.due.localeCompare(b.due))
        .slice(0, 5),
    [tasks],
  );

  const addTask = () => {
    if (!taskDraft.title.trim()) return;
    const task: Task = {
      id: localId('task'),
      title: taskDraft.title.trim(),
      description: taskDraft.description.trim(),
      subject: taskDraft.subject.trim(),
      due: taskDraft.due,
      priority: taskDraft.priority,
      status: 'todo',
      estimate: Number(taskDraft.estimate) || 60,
    };
    setData((prev) => ({ ...prev, tasks: [task, ...prev.tasks] }));
    setTaskDraft({ title: '', description: '', subject: '', due: todayIso(), priority: 'normal', estimate: 60 });
    setShowTaskForm(false);
  };

  const addEvent = () => {
    if (!eventDraft.title.trim()) return;
    const event: PlannerEvent = {
      id: localId('evt'),
      title: eventDraft.title.trim(),
      date: eventDraft.date,
      time: eventDraft.time,
      type: eventDraft.type,
      repeat: eventDraft.repeat,
    };
    setData((prev) => ({ ...prev, events: [event, ...prev.events] }));
    setEventDraft({ title: '', date: cursor, time: '09:00', type: 'cours', repeat: 'none' });
    setShowEventForm(false);
  };

  const toggleTask = (id: string) => {
    setData((prev) => ({
      ...prev,
      tasks: prev.tasks.map((task) => (task.id === id ? { ...task, status: task.status === 'done' ? 'todo' : 'done' } : task)),
    }));
  };

  const removeTask = (id: string) => {
    setData((prev) => ({ ...prev, tasks: prev.tasks.filter((task) => task.id !== id) }));
  };

  const removeEvent = (id: string) => {
    setData((prev) => ({ ...prev, events: prev.events.filter((event) => event.id !== id) }));
  };

  const askReminders = async () => {
    if (typeof Notification === 'undefined') {
      setNotice("Les notifications ne sont pas disponibles sur cet appareil.");
      return;
    }
    const permission = await Notification.requestPermission();
    setReminderState(permission === 'granted' ? 'granted' : 'denied');
    if (permission === 'granted') {
      setNotice('Rappels activés. Ils fonctionnent même sans connexion, tant que l’application est ouverte.');
      const next = upcoming[0];
      if (next) {
        const target = new Date(`${next.due}T09:00:00`).getTime() - Date.now();
        if (target > 0 && target < 60 * 60 * 1000) {
          window.setTimeout(() => {
            new Notification('Zifek Tasks', { body: `À faire : ${next.title}` });
          }, target);
        }
      }
    } else {
      setNotice('Les rappels restent désactivés. Vous pouvez les autoriser dans les réglages du navigateur.');
    }
  };

  // ── Calendrier ──
  const weekDays = useMemo(() => {
    const base = new Date(`${cursor}T12:00:00`);
    const weekday = (base.getDay() + 6) % 7;
    const start = shiftDays(cursor, -weekday);
    return Array.from({ length: 7 }, (_, i) => shiftDays(start, i));
  }, [cursor]);

  const monthCells = useMemo(() => {
    const base = new Date(`${cursor}T12:00:00`);
    const first = new Date(base.getFullYear(), base.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const start = shiftDays(first.toISOString().slice(0, 10), -offset);
    return Array.from({ length: 42 }, (_, i) => shiftDays(start, i));
  }, [cursor]);

  const eventsOn = (date: string) => events.filter((event) => event.date === date);
  const tasksOn = (date: string) => tasks.filter((task) => task.due === date);

  const renderDayCell = (date: string, compact = false) => {
    const isToday = date === todayIso();
    const dayEvents = eventsOn(date);
    const dayTasks = tasksOn(date);
    return (
      <button
        key={date}
        onClick={() => setCursor(date)}
        className={`text-left rounded-lg border p-2 min-h-[74px] transition-colors cursor-pointer ${
          isToday ? 'border-primary-300 bg-primary-50/50' : 'border-background-200/50 bg-background-50 hover:bg-background-100/60'
        } ${compact ? 'min-h-[62px]' : ''}`}
      >
        <div className="flex items-center justify-between">
          <span className={`text-[11px] font-semibold ${isToday ? 'text-primary-800' : 'text-foreground-700'}`}>
            {new Date(`${date}T12:00:00`).getDate()}
          </span>
          {dayTasks.length > 0 && (
            <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-secondary-100 text-secondary-900 font-medium">
              {dayTasks.length}
            </span>
          )}
        </div>
        <div className="mt-1 space-y-0.5">
          {dayEvents.slice(0, 2).map((event) => (
            <p key={event.id} className="text-[9px] text-foreground-600 truncate">
              <i className="ri-time-line mr-0.5"></i>
              {event.time} {event.title}
            </p>
          ))}
          {dayEvents.length > 2 && <p className="text-[9px] text-foreground-400">+{dayEvents.length - 2}</p>}
        </div>
      </button>
    );
  };

  return (
    <AppShell
      slug="zifek-tasks"
      sync={{
        offline: storage.offline,
        syncing: storage.syncing,
        pending: storage.pending,
        syncError: storage.syncError,
        onSync: storage.forceSync,
      }}
      headerExtra={
        <button
          onClick={askReminders}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
            reminderState === 'granted' ? 'bg-accent-100 text-accent-900' : 'bg-background-100 text-foreground-600 hover:bg-background-200/70'
          }`}
        >
          <i className={reminderState === 'granted' ? 'ri-notification-3-line' : 'ri-notification-off-line'}></i>
          {reminderState === 'granted' ? 'Rappels actifs' : 'Activer les rappels'}
        </button>
      }
    >
      {!ready ? (
        <div className="flex items-center justify-center py-20">
          <i className="ri-loader-4-line animate-spin text-2xl text-foreground-400"></i>
        </div>
      ) : (
        <div className="space-y-5">
          {notice && (
            <div className="flex items-start gap-2 px-4 py-2.5 rounded-lg bg-secondary-100/70 text-secondary-900 text-xs">
              <i className="ri-information-line mt-0.5"></i>
              <span className="flex-1">{notice}</span>
              <button onClick={() => setNotice(null)} className="cursor-pointer" title="Fermer">
                <i className="ri-close-line"></i>
              </button>
            </div>
          )}

          {/* Indicateurs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'À faire', value: tasks.filter((t) => t.status === 'todo').length, icon: 'ri-checkbox-blank-circle-line', tone: 'bg-background-100 text-foreground-700' },
              { label: 'En retard', value: overdue.length, icon: 'ri-alarm-warning-line', tone: 'bg-accent-100 text-accent-900' },
              { label: 'Terminées', value: tasks.filter((t) => t.status === 'done').length, icon: 'ri-checkbox-circle-line', tone: 'bg-secondary-100 text-secondary-900' },
              { label: 'Événements', value: events.length, icon: 'ri-calendar-event-line', tone: 'bg-primary-100 text-primary-800' },
            ].map((stat) => (
              <div key={stat.label} className="bg-background-50 border border-background-200/50 rounded-lg p-3.5">
                <div className={`w-8 h-8 rounded-lg ${stat.tone} flex items-center justify-center mb-2`}>
                  <i className={`${stat.icon} text-sm`}></i>
                </div>
                <p className="text-lg font-bold text-foreground-950 leading-none">{stat.value}</p>
                <p className="text-[11px] text-foreground-500 mt-1">{stat.label}</p>
              </div>
            ))}
          </div>

          {/* Barre d'outils */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-0.5 bg-background-100 rounded-full p-1 w-fit">
              {[
                { key: 'tasks', label: 'Tâches', icon: 'ri-list-check' },
                { key: 'day', label: 'Jour', icon: 'ri-sun-line' },
                { key: 'week', label: 'Semaine', icon: 'ri-calendar-2-line' },
                { key: 'month', label: 'Mois', icon: 'ri-calendar-line' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setView(tab.key as typeof view)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    view === tab.key ? 'bg-background-50 text-foreground-900' : 'text-foreground-500 hover:text-foreground-700'
                  }`}
                >
                  <i className={tab.icon}></i>
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowTaskForm((v) => !v)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-foreground-950 text-background-50 text-xs font-medium whitespace-nowrap cursor-pointer hover:bg-foreground-800"
              >
                <i className="ri-add-line"></i>
                Nouvelle tâche
              </button>
              <button
                onClick={() => setShowEventForm((v) => !v)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-medium whitespace-nowrap cursor-pointer hover:bg-background-200/70"
              >
                <i className="ri-calendar-event-line"></i>
                Événement
              </button>
            </div>
          </div>

          {/* Formulaires */}
          {showTaskForm && (
            <div className="bg-background-50 border border-background-200/60 rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                value={taskDraft.title}
                onChange={(e) => setTaskDraft({ ...taskDraft, title: e.target.value })}
                placeholder="Titre de la tâche"
                className="md:col-span-2 px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300"
              />
              <textarea
                value={taskDraft.description}
                onChange={(e) => setTaskDraft({ ...taskDraft, description: e.target.value })}
                rows={2}
                placeholder="Détails (facultatif)"
                className="md:col-span-2 px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300 resize-y"
              />
              <input
                value={taskDraft.subject}
                onChange={(e) => setTaskDraft({ ...taskDraft, subject: e.target.value })}
                placeholder="Matière"
                className="px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300"
              />
              <input
                type="date"
                value={taskDraft.due}
                onChange={(e) => setTaskDraft({ ...taskDraft, due: e.target.value })}
                className="px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300"
              />
              <select
                value={taskDraft.priority}
                onChange={(e) => setTaskDraft({ ...taskDraft, priority: e.target.value as Priority })}
                className="px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300 cursor-pointer"
              >
                {(Object.keys(PRIORITY_LABEL) as Priority[]).map((priority) => (
                  <option key={priority} value={priority}>
                    Priorité {PRIORITY_LABEL[priority]}
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={5}
                  step={5}
                  value={taskDraft.estimate}
                  onChange={(e) => setTaskDraft({ ...taskDraft, estimate: Number(e.target.value) })}
                  className="w-24 px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300"
                />
                <span className="text-xs text-foreground-500">min estimées</span>
                <button
                  onClick={addTask}
                  className="ml-auto px-4 py-2 rounded-full bg-accent-500 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  Ajouter
                </button>
              </div>
            </div>
          )}

          {showEventForm && (
            <div className="bg-background-50 border border-background-200/60 rounded-xl p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
              <input
                value={eventDraft.title}
                onChange={(e) => setEventDraft({ ...eventDraft, title: e.target.value })}
                placeholder="Titre de l’événement"
                className="md:col-span-2 px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300"
              />
              <select
                value={eventDraft.type}
                onChange={(e) => setEventDraft({ ...eventDraft, type: e.target.value as EventType })}
                className="px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300 cursor-pointer"
              >
                {(Object.keys(EVENT_LABEL) as EventType[]).map((type) => (
                  <option key={type} value={type}>
                    {EVENT_LABEL[type]}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={eventDraft.date}
                onChange={(e) => setEventDraft({ ...eventDraft, date: e.target.value })}
                className="px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300"
              />
              <input
                type="time"
                value={eventDraft.time}
                onChange={(e) => setEventDraft({ ...eventDraft, time: e.target.value })}
                className="px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300"
              />
              <select
                value={eventDraft.repeat}
                onChange={(e) => setEventDraft({ ...eventDraft, repeat: e.target.value as 'none' | 'week' })}
                className="px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300 cursor-pointer"
              >
                <option value="none">Une seule fois</option>
                <option value="week">Chaque semaine</option>
              </select>
              <button
                onClick={addEvent}
                className="px-4 py-2 rounded-full bg-accent-500 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer md:col-span-2"
              >
                Ajouter l’événement
              </button>
            </div>
          )}

          {/* Contenu */}
          {view === 'tasks' ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 bg-background-50 border border-background-200/50 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-background-200/50 flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-foreground-500">Mes tâches</span>
                  <span className="text-[11px] text-foreground-400">{tasks.length} au total</span>
                </div>
                {tasks.length === 0 ? (
                  <p className="text-xs text-foreground-400 px-4 py-8 text-center">Aucune tâche. Ajoutez votre première échéance.</p>
                ) : (
                  <ul className="divide-y divide-background-200/40">
                    {[...tasks]
                      .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || a.due.localeCompare(b.due))
                      .map((task) => {
                        const late = task.status === 'todo' && task.due < todayIso();
                        return (
                          <li key={task.id} className="flex items-start gap-3 px-4 py-3 group">
                            <button
                              onClick={() => toggleTask(task.id)}
                              className="mt-0.5 flex-shrink-0 cursor-pointer"
                              title={task.status === 'done' ? 'Marquer à faire' : 'Marquer terminée'}
                            >
                              <i
                                className={`text-lg ${
                                  task.status === 'done' ? 'ri-checkbox-circle-fill text-accent-600' : 'ri-checkbox-blank-circle-line text-foreground-300'
                                }`}
                              ></i>
                            </button>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className={`text-sm font-medium ${task.status === 'done' ? 'line-through text-foreground-400' : 'text-foreground-900'}`}>
                                  {task.title}
                                </p>
                                {task.priority === 'high' && task.status === 'todo' && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-primary-100 text-primary-800 text-[9px] font-bold">Priorité haute</span>
                                )}
                                {late && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-accent-100 text-accent-900 text-[9px] font-bold">En retard</span>
                                )}
                              </div>
                              {task.description && <p className="text-[11px] text-foreground-500 mt-0.5 line-clamp-1">{task.description}</p>}
                              <p className="text-[10px] text-foreground-400 mt-1">
                                {task.subject || 'Général'} · {formatShortDate(task.due)} · {task.estimate} min
                              </p>
                            </div>
                            <button
                              onClick={() => removeTask(task.id)}
                              className="opacity-0 group-hover:opacity-100 w-7 h-7 rounded flex items-center justify-center text-foreground-400 hover:text-red-600 cursor-pointer flex-shrink-0"
                              title="Supprimer"
                            >
                              <i className="ri-delete-bin-line text-xs"></i>
                            </button>
                          </li>
                        );
                      })}
                  </ul>
                )}
              </div>

              <div className="space-y-4">
                <div className="bg-background-50 border border-background-200/50 rounded-xl p-4">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-foreground-500 mb-2">Échéances proches</h3>
                  {upcoming.length === 0 ? (
                    <p className="text-xs text-foreground-400">Rien à venir. Profitez-en.</p>
                  ) : (
                    <ul className="space-y-2">
                      {upcoming.map((task) => (
                        <li key={task.id} className="flex items-start gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-accent-500 mt-1.5 flex-shrink-0"></span>
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-foreground-800 truncate">{task.title}</p>
                            <p className="text-[10px] text-foreground-400">{formatShortDate(task.due)}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="bg-background-50 border border-background-200/50 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-background-200/50 flex items-center justify-between">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-foreground-500">Événements</h3>
                    <span className="text-[11px] text-foreground-400">{events.length}</span>
                  </div>
                  <ul className="divide-y divide-background-200/40 max-h-64 overflow-y-auto">
                    {events.length === 0 && <li className="text-xs text-foreground-400 px-4 py-4">Aucun événement.</li>}
                    {[...events].sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)).map((event) => (
                      <li key={event.id} className="flex items-center gap-2 px-4 py-2.5 group">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-foreground-800 truncate">{event.title}</p>
                          <p className="text-[10px] text-foreground-400">
                            {EVENT_LABEL[event.type]} · {formatShortDate(event.date)} · {event.time}
                            {event.repeat === 'week' ? ' · hebdo' : ''}
                          </p>
                        </div>
                        <button
                          onClick={() => removeEvent(event.id)}
                          className="opacity-0 group-hover:opacity-100 w-6 h-6 rounded flex items-center justify-center text-foreground-400 hover:text-red-600 cursor-pointer"
                          title="Supprimer"
                        >
                          <i className="ri-close-line text-xs"></i>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-background-50 border border-background-200/50 rounded-xl p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setCursor(view === 'day' ? shiftDays(cursor, -1) : view === 'week' ? shiftDays(cursor, -7) : shiftDays(cursor, -30))}
                    className="w-8 h-8 rounded-full hover:bg-background-100 flex items-center justify-center text-foreground-500 cursor-pointer"
                    title="Précédent"
                  >
                    <i className="ri-arrow-left-s-line"></i>
                  </button>
                  <button onClick={() => setCursor(todayIso())} className="px-3 py-1.5 rounded-full bg-background-100 text-foreground-700 text-xs font-medium whitespace-nowrap cursor-pointer">
                    Aujourd’hui
                  </button>
                  <button
                    onClick={() => setCursor(view === 'day' ? shiftDays(cursor, 1) : view === 'week' ? shiftDays(cursor, 7) : shiftDays(cursor, 30))}
                    className="w-8 h-8 rounded-full hover:bg-background-100 flex items-center justify-center text-foreground-500 cursor-pointer"
                    title="Suivant"
                  >
                    <i className="ri-arrow-right-s-line"></i>
                  </button>
                </div>
                <p className="text-sm font-semibold text-foreground-900">
                  {new Date(`${cursor}T12:00:00`).toLocaleDateString('fr-FR', {
                    month: 'long',
                    year: 'numeric',
                    day: view === 'month' ? undefined : 'numeric',
                  })}
                </p>
              </div>

              {view === 'day' ? (
                <div className="space-y-2">
                  {eventsOn(cursor).length === 0 && tasksOn(cursor).length === 0 ? (
                    <p className="text-xs text-foreground-400 py-8 text-center">Rien de prévu ce jour.</p>
                  ) : (
                    <>
                      {eventsOn(cursor)
                        .sort((a, b) => a.time.localeCompare(b.time))
                        .map((event) => (
                          <div key={event.id} className="flex items-center gap-3 p-3 rounded-lg bg-secondary-100/60">
                            <span className="text-xs font-bold text-secondary-900 w-12 flex-shrink-0">{event.time}</span>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-foreground-900 truncate">{event.title}</p>
                              <p className="text-[10px] text-foreground-500">{EVENT_LABEL[event.type]}</p>
                            </div>
                          </div>
                        ))}
                      {tasksOn(cursor).map((task) => (
                        <div key={task.id} className="flex items-center gap-3 p-3 rounded-lg bg-background-100/70">
                          <i className="ri-checkbox-blank-circle-line text-foreground-400"></i>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-foreground-900 truncate">{task.title}</p>
                            <p className="text-[10px] text-foreground-500">Échéance · {task.estimate} min</p>
                          </div>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              ) : view === 'week' ? (
                <div className="grid grid-cols-7 gap-1.5">
                  {weekDays.map((date) => (
                    <div key={date}>
                      <p className="text-[10px] font-semibold text-foreground-500 text-center mb-1">
                        {new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short' })}
                      </p>
                      {renderDayCell(date)}
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-7 gap-1 mb-1">
                    {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((day) => (
                      <p key={day} className="text-[10px] font-semibold text-foreground-500 text-center">
                        {day}
                      </p>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1">{monthCells.map((date) => renderDayCell(date, true))}</div>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}