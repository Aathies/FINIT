import { useCallback, useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock3,
  Plus,
  Target,
} from 'lucide-react'
import { useAuth } from '../auth/AuthContext.jsx'
import Badge from '../components/common/Badge.jsx'
import Button from '../components/common/Button.jsx'
import Card from '../components/common/Card.jsx'
import EmptyState from '../components/common/EmptyState.jsx'
import ErrorState from '../components/common/ErrorState.jsx'
import ProgressBar from '../components/common/ProgressBar.jsx'
import {
  completeTask,
  getGoals,
  getTasks,
  updateTask,
} from '../services/api.js'
import {
  formatDateOnly,
  formatReminderTime,
  getDateOnlyInTimezone,
} from '../utils/dateOnly.js'
import { calculateGoalProgressByGoal } from '../utils/goalProgress.js'
import { springTransition } from '../utils/motion.js'
import './ProductivityPages.css'

function addDateOnlyDays(value, days) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10)
}

function formatWeekDate(value) {
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
    weekday: 'long',
  }).format(new Date(Date.UTC(year, month - 1, day)))
}

function DashboardPage() {
  const { user } = useAuth()
  const shouldReduceMotion = useReducedMotion()
  const today = getDateOnlyInTimezone(new Date(), user?.timezone)
  const [selectedDate, setSelectedDate] = useState(today)
  const [goals, setGoals] = useState([])
  const [tasks, setTasks] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [taskActionError, setTaskActionError] = useState('')
  const [taskActionMessage, setTaskActionMessage] = useState('')
  const [workingTaskActions, setWorkingTaskActions] = useState({})
  const [customDueDates, setCustomDueDates] = useState({})
  const inFlightTaskActions = useRef(new Set())

  const loadDashboard = useCallback(async () => {
    setIsLoading(true)
    setError('')
    try {
      const [goalResponse, taskResponse] = await Promise.all([
        getGoals(),
        getTasks(),
      ])
      setGoals(goalResponse.goals)
      setTasks(taskResponse.tasks)
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Your dashboard could not be loaded.',
      )
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadDashboard()
  }, [loadDashboard])

  const tomorrow = addDateOnlyDays(today, 1)
  const goalsWithProgress = calculateGoalProgressByGoal(goals, tasks)
  const activeGoals = goalsWithProgress.filter((goal) => goal.status === 'active')
  const completedGoals = goalsWithProgress.filter((goal) => goal.status === 'completed')
  const pendingTasks = tasks.filter((task) => task.status === 'pending')
  const completedTasks = tasks.filter((task) => task.status === 'completed')
  const todayTasks = tasks
    .filter((task) => task.dueDate === today)
    .sort((left, right) => left.title.localeCompare(right.title))
  const overdueTasks = tasks
    .filter(
      (task) =>
        task.status === 'pending' && task.dueDate && task.dueDate < today,
    )
    .sort((left, right) => left.dueDate.localeCompare(right.dueDate))
  const weekDays = Array.from({ length: 7 }, (_, index) => {
    const date = addDateOnlyDays(today, index)
    const [year, month, day] = date.split('-').map(Number)
    return {
      date,
      day: String(day),
      label: new Intl.DateTimeFormat(undefined, {
        timeZone: 'UTC',
        weekday: 'short',
      }).format(new Date(Date.UTC(year, month - 1, day))),
      taskCount: tasks.filter((task) => task.dueDate === date).length,
    }
  })
  const allUpcomingTasks = tasks
    .filter(
      (task) =>
        typeof task.dueDate === 'string' &&
        task.dueDate >= today,
    )
    .sort(
      (left, right) =>
        left.dueDate.localeCompare(right.dueDate) ||
        left.title.localeCompare(right.title),
    )
  const visibleUpcomingTasks = selectedDate
    ? allUpcomingTasks.filter((task) => task.dueDate === selectedDate)
    : allUpcomingTasks

  async function handleCompleteOverdueTask(task) {
    if (inFlightTaskActions.current.has(task.id)) {
      return
    }
    inFlightTaskActions.current.add(task.id)
    setTaskActionError('')
    setTaskActionMessage('')
    setWorkingTaskActions((current) => ({ ...current, [task.id]: 'complete' }))
    try {
      const response = await completeTask(task.id)
      setTasks((currentTasks) =>
        currentTasks.map((currentTask) =>
          currentTask.id === response.task.id
            ? { ...currentTask, ...response.task }
            : currentTask,
        ),
      )
      setTaskActionMessage(`${task.title} marked completed.`)
    } catch (actionError) {
      setTaskActionError(
        actionError instanceof Error
          ? actionError.message
          : 'The overdue task could not be completed.',
      )
    } finally {
      inFlightTaskActions.current.delete(task.id)
      setWorkingTaskActions((current) => {
        const next = { ...current }
        delete next[task.id]
        return next
      })
    }
  }

  async function handleReschedule(task, dueDate, actionName) {
    if (!dueDate || dueDate < today) {
      setTaskActionError('Choose today or a future date to reschedule this task.')
      return
    }
    if (inFlightTaskActions.current.has(task.id)) {
      return
    }
    inFlightTaskActions.current.add(task.id)

    setTaskActionError('')
    setTaskActionMessage('')
    setWorkingTaskActions((current) => ({
      ...current,
      [task.id]: actionName,
    }))
    try {
      const response = await updateTask(task.id, { dueDate })
      setTasks((currentTasks) =>
        currentTasks.map((currentTask) =>
          currentTask.id === response.task.id
            ? { ...currentTask, ...response.task }
            : currentTask,
        ),
      )
      setCustomDueDates((current) => ({ ...current, [task.id]: '' }))
      setTaskActionMessage(`${task.title} rescheduled.`)
    } catch (actionError) {
      setTaskActionError(
        actionError instanceof Error
          ? actionError.message
          : 'The task could not be rescheduled.',
      )
    } finally {
      inFlightTaskActions.current.delete(task.id)
      setWorkingTaskActions((current) => {
        const next = { ...current }
        delete next[task.id]
        return next
      })
    }
  }

  return (
    <>
      <section className="productivity-heading dashboard-heading">
        <div>
          <p className="section-heading__eyebrow">YOUR PERSONAL SPACE</p>
          <h1>Welcome, {user?.name}.</h1>
          <p>Make a little progress on what matters today.</p>
        </div>
        <div className="productivity-actions">
          <Link className="button button--secondary" to="/goals">
            <span className="button__content">
              <Target aria-hidden="true" />
              Goals
            </span>
          </Link>
          <Link className="button button--primary" to="/tasks">
            <span className="button__content">
              <Plus aria-hidden="true" />
              New task
            </span>
          </Link>
        </div>
      </section>

      {isLoading ? (
        <div aria-live="polite" className="productivity-loading" role="status">
          Gathering your goals and tasks…
        </div>
      ) : error ? (
        <ErrorState
          action={
            <Button onClick={loadDashboard} variant="secondary">
              Try again
            </Button>
          }
          description={error}
          title="Dashboard couldn’t be loaded"
        />
      ) : (
        <>
          <section aria-label="Account statistics" className="dashboard-stats">
            <StatCard label="Active goals" value={activeGoals.length} icon={<Target />} />
            <StatCard
              label="Completed goals"
              value={completedGoals.length}
              icon={<CheckCircle2 />}
              variant="success"
            />
            <StatCard label="Pending tasks" value={pendingTasks.length} icon={<Circle />} />
            <StatCard
              label="Completed tasks"
              value={completedTasks.length}
              icon={<CheckCircle2 />}
              variant="success"
            />
            <StatCard label="Due today" value={todayTasks.length} icon={<Clock3 />} />
            <StatCard
              label="Overdue"
              value={overdueTasks.length}
              icon={<Clock3 />}
              variant={overdueTasks.length ? 'warning' : 'default'}
            />
          </section>

          <div className="dashboard-columns">
            <section className="productivity-section">
              <div className="productivity-section__heading">
                <div>
                  <p className="section-heading__eyebrow">KEEP MOVING</p>
                  <h2>Active goals</h2>
                </div>
                <Link className="productivity-text-link" to="/goals">
                  All goals <ArrowRight aria-hidden="true" />
                </Link>
              </div>
              {activeGoals.length ? (
                <div className="dashboard-goals">
                  {activeGoals.slice(0, 4).map((goal) => (
                    <Card className="dashboard-goal" key={goal.id} variant="interactive">
                      <div className="dashboard-goal__title">
                        <Link to={`/goals/${goal.id}`}>{goal.title}</Link>
                        <span className="mono">
                          <Odometer value={`${goal.progress}%`} />
                        </span>
                      </div>
                      <p>
                        {goal.completedTaskCount} of {goal.totalTaskCount} tasks complete
                      </p>
                      <ProgressBar
                        label={`${goal.title} progress`}
                        value={goal.progress}
                      />
                    </Card>
                  ))}
                </div>
              ) : (
                <EmptyState
                  action={
                    <Link className="button button--secondary" to="/goals">
                      <span className="button__content">Create a goal</span>
                    </Link>
                  }
                  description="Create a goal to see its task progress here."
                  icon={<Target />}
                  title="No active goals"
                />
              )}
            </section>

            <section className="productivity-section">
              <div className="productivity-section__heading">
                <div>
                  <p className="section-heading__eyebrow">{formatDateOnly(today)}</p>
                  <h2>Today</h2>
                </div>
                <Link className="productivity-text-link" to="/tasks">
                  All tasks <ArrowRight aria-hidden="true" />
                </Link>
              </div>
              {todayTasks.length ? (
                <div className="dashboard-task-list">
                  {todayTasks.slice(0, 5).map((task) => (
                    <TaskPreview
                      key={task.id}
                      task={task}
                      timezone={user?.timezone}
                    />
                  ))}
                </div>
              ) : (
                <EmptyState
                  description="Tasks with today’s due date will show up here."
                  title="Nothing due today"
                />
              )}
            </section>
          </div>

          <section aria-labelledby="dashboard-week-title" className="productivity-section dashboard-week">
            <div className="productivity-section__heading">
              <div>
                <p className="section-heading__eyebrow">LOOKING AHEAD</p>
                <h2 id="dashboard-week-title">Next 7 days</h2>
              </div>
              <div className="dashboard-week__actions">
                <Button
                  aria-pressed={!selectedDate}
                  onClick={() => setSelectedDate(null)}
                  size="sm"
                  type="button"
                  variant={selectedDate ? 'secondary' : 'primary'}
                >
                  All tasks
                </Button>
                <Link className="productivity-text-link" to="/tasks">
                  Manage tasks <ArrowRight aria-hidden="true" />
                </Link>
              </div>
            </div>
            <Card className="dashboard-week__selector">
              <div className="dashboard-week__days" role="group" aria-label="Select a date">
                {weekDays.map((day) => {
                  const isSelected = selectedDate === day.date
                  return (
                    <motion.button
                      aria-label={`${day.date === today ? 'Today, ' : ''}${day.label} ${day.day}: ${day.taskCount} ${day.taskCount === 1 ? 'task' : 'tasks'}`}
                      aria-pressed={isSelected}
                      className={`dashboard-week__day${isSelected ? ' is-selected' : ''}${day.taskCount ? ' has-tasks' : ''}`}
                      key={day.date}
                      onClick={() =>
                        setSelectedDate((current) =>
                          current === day.date ? null : day.date,
                        )
                      }
                      transition={shouldReduceMotion ? { duration: 0 } : springTransition}
                      type="button"
                      whileTap={shouldReduceMotion ? undefined : { scale: 0.97 }}
                    >
                      {isSelected && (
                        <motion.span
                          aria-hidden="true"
                          className="dashboard-week__day-pill"
                          layoutId={
                            shouldReduceMotion ? undefined : 'dashboard-week-date-pill'
                          }
                          transition={springTransition}
                        />
                      )}
                      <span>{day.label}</span>
                      <strong>{day.day}</strong>
                      <small>
                        {day.taskCount} {day.taskCount === 1 ? 'task' : 'tasks'}
                      </small>
                    </motion.button>
                  )
                })}
              </div>
            </Card>

            <Card className="dashboard-week__tasks-card">
              <div className="dashboard-week__tasks-heading">
                <h3>
                  {selectedDate
                    ? `Tasks for ${formatWeekDate(selectedDate)}`
                    : 'All upcoming tasks'}
                </h3>
                <span className="mono">
                  {visibleUpcomingTasks.length}{' '}
                  {visibleUpcomingTasks.length === 1 ? 'TASK' : 'TASKS'}
                </span>
              </div>
              {visibleUpcomingTasks.length ? (
                <div className="dashboard-week-task-list">
                  {visibleUpcomingTasks.map((task) => (
                    <Link
                      className="dashboard-week-task"
                      key={task.id}
                      to="/tasks"
                    >
                      <span
                        aria-hidden="true"
                        className={`dashboard-week-task__status${task.status === 'completed' ? ' is-completed' : ''}`}
                      >
                        {task.status === 'completed' ? (
                          <CheckCircle2 />
                        ) : (
                          <Circle />
                        )}
                      </span>
                      <span className="dashboard-week-task__details">
                        <strong>{task.title}</strong>
                        <span>
                          {task.priority} priority
                          {formatReminderTime(
                            task.reminderTime,
                            user?.timezone,
                            task.dueDate,
                          ) &&
                            ` · Reminder ${formatReminderTime(
                              task.reminderTime,
                              user?.timezone,
                              task.dueDate,
                            )}`}
                        </span>
                      </span>
                      <time
                        className="dashboard-week-task__due"
                        dateTime={task.dueDate}
                      >
                        Due {formatDateOnly(task.dueDate)}
                        {formatReminderTime(
                          task.reminderTime,
                          user?.timezone,
                          task.dueDate,
                        ) &&
                          ` · Reminder ${formatReminderTime(
                            task.reminderTime,
                            user?.timezone,
                            task.dueDate,
                          )}`}
                      </time>
                      <Badge
                        variant={task.status === 'completed' ? 'success' : 'default'}
                      >
                        {task.status}
                      </Badge>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="dashboard-week__empty">
                  {selectedDate
                    ? 'No tasks are due on this date.'
                    : 'No tasks are scheduled in the next seven days.'}
                </p>
              )}
            </Card>
          </section>

          <section className="productivity-section">
            <div className="productivity-section__heading">
              <div>
                <p className="section-heading__eyebrow">NEEDS ATTENTION</p>
                <h2>Overdue tasks</h2>
              </div>
              <Badge variant={overdueTasks.length ? 'warning' : 'success'}>
                {overdueTasks.length} pending overdue
              </Badge>
            </div>
            {taskActionError && (
              <p className="auth-error productivity-alert" role="alert">
                {taskActionError}
              </p>
            )}
            {taskActionMessage && (
              <p aria-live="polite" className="productivity-feedback" role="status">
                {taskActionMessage}
              </p>
            )}
            {overdueTasks.length ? (
              <div className="dashboard-overdue-list">
                {overdueTasks.map((task) => {
                  const action = workingTaskActions[task.id]
                  return (
                    <article className="dashboard-overdue-task" key={task.id}>
                      <div className="dashboard-overdue-task__details">
                        <div className="dashboard-overdue-task__title">
                          <Link to="/tasks">{task.title}</Link>
                          <Badge variant="error">Overdue</Badge>
                        </div>
                        <span>
                          Due {formatDateOnly(task.dueDate)} · {task.priority} priority
                          {formatReminderTime(
                            task.reminderTime,
                            user?.timezone,
                            task.dueDate,
                          ) &&
                            ` · Reminder ${formatReminderTime(
                              task.reminderTime,
                              user?.timezone,
                              task.dueDate,
                            )}`}
                        </span>
                      </div>
                      <Button
                        disabled={Boolean(action)}
                        icon={<CheckCircle2 aria-hidden="true" />}
                        loading={action === 'complete'}
                        onClick={() => handleCompleteOverdueTask(task)}
                        size="sm"
                        variant="secondary"
                      >
                        Complete
                      </Button>
                      <div className="dashboard-overdue-task__controls">
                        <Button
                          disabled={Boolean(action)}
                          loading={action === 'today'}
                          onClick={() => handleReschedule(task, today, 'today')}
                          size="sm"
                          variant="ghost"
                        >
                          Today
                        </Button>
                        <Button
                          disabled={Boolean(action)}
                          loading={action === 'tomorrow'}
                          onClick={() => handleReschedule(task, tomorrow, 'tomorrow')}
                          size="sm"
                          variant="ghost"
                        >
                          Tomorrow
                        </Button>
                        <div className="dashboard-overdue-task__custom">
                          <input
                            aria-label={`Choose a new date for ${task.title}`}
                            className="field__input"
                            disabled={Boolean(action)}
                            min={today}
                            onChange={(event) =>
                              setCustomDueDates((current) => ({
                                ...current,
                                [task.id]: event.target.value,
                              }))
                            }
                            type="date"
                            value={customDueDates[task.id] || ''}
                          />
                          <Button
                            disabled={Boolean(action) || !customDueDates[task.id]}
                            loading={action === 'custom'}
                            onClick={() =>
                              handleReschedule(
                                task,
                                customDueDates[task.id],
                                'custom',
                              )
                            }
                            size="sm"
                            variant="secondary"
                          >
                            Reschedule
                          </Button>
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            ) : (
              <EmptyState
                description="Pending tasks past their due date will appear here. You can complete or reschedule them without changing their goal progress."
                title="You’re all caught up"
              />
            )}
          </section>
        </>
      )}
    </>
  )
}

function StatCard({ icon, label, value, variant = 'default' }) {
  return (
    <Card className={`dashboard-stat dashboard-stat--${variant}`}>
      <div aria-hidden="true" className="dashboard-stat__icon">
        {icon}
      </div>
      <div>
        <span>{label}</span>
        <strong><Odometer value={value} /></strong>
      </div>
    </Card>
  )
}

function Odometer({ value }) {
  const shouldReduceMotion = useReducedMotion()
  const characters = String(value)

  return (
    <span aria-label={characters} className="odometer">
      <span aria-hidden="true" className="odometer__digits">
        {Array.from(characters).map((character, index) =>
          /\d/.test(character) ? (
            <span className="odometer__digit" key={index}>
              <motion.span
                animate={{ y: `-${Number(character) * 10}%` }}
                className="odometer__track"
                initial={false}
                transition={shouldReduceMotion ? { duration: 0 } : springTransition}
              >
                {Array.from({ length: 10 }, (_, digit) => (
                  <span key={digit}>{digit}</span>
                ))}
              </motion.span>
            </span>
          ) : (
            <span className="odometer__symbol" key={index}>
              {character}
            </span>
          ),
        )}
      </span>
    </span>
  )
}

function TaskPreview({ overdue = false, upcoming = false, task, timezone }) {
  const reminderLabel = formatReminderTime(
    task.reminderTime,
    timezone,
    task.dueDate,
  )

  return (
    <Link className="dashboard-task" to="/tasks">
      <span className="dashboard-task__status">
        {task.status === 'completed' ? (
          <CheckCircle2 aria-hidden="true" />
        ) : (
          <Circle aria-hidden="true" />
        )}
      </span>
      <span className="dashboard-task__content">
        <strong>{task.title}</strong>
        <span>
          {overdue || upcoming
            ? `Due ${formatDateOnly(task.dueDate)}${
                reminderLabel
                  ? ` · Reminder ${reminderLabel}`
                  : ''
              }`
            : reminderLabel
              ? `${task.priority} priority · Reminder ${reminderLabel}`
              : task.priority}
        </span>
      </span>
      <Badge
        variant={
          overdue ? 'error' : task.status === 'completed' ? 'success' : 'default'
        }
      >
        {overdue ? 'Overdue' : upcoming ? 'Upcoming' : task.status}
      </Badge>
    </Link>
  )
}

export default DashboardPage
