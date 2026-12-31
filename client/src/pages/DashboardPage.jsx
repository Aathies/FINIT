import { useCallback, useEffect, useState } from 'react'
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
import TaskPilotLayout from '../components/productivity/TaskPilotLayout.jsx'
import { getGoals, getTasks } from '../services/api.js'
import { formatDateOnly, getDateOnlyInTimezone } from '../utils/dateOnly.js'
import './ProductivityPages.css'

function DashboardPage() {
  const { user } = useAuth()
  const [goals, setGoals] = useState([])
  const [tasks, setTasks] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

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

  const today = getDateOnlyInTimezone(new Date(), user?.timezone || 'UTC')
  const activeGoals = goals.filter((goal) => goal.status === 'active')
  const completedGoals = goals.filter((goal) => goal.status === 'completed')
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

  return (
    <TaskPilotLayout>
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
                    <Card className="dashboard-goal" key={goal.id}>
                      <div className="dashboard-goal__title">
                        <Link to={`/goals/${goal.id}`}>{goal.title}</Link>
                        <span className="mono">{goal.progress}%</span>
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
                    <TaskPreview key={task.id} task={task} />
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

          <section className="productivity-section">
            <div className="productivity-section__heading">
              <div>
                <p className="section-heading__eyebrow">NEEDS ATTENTION</p>
                <h2>Overdue tasks</h2>
              </div>
              <Badge variant={overdueTasks.length ? 'warning' : 'success'}>
                {overdueTasks.length} {overdueTasks.length === 1 ? 'task' : 'tasks'}
              </Badge>
            </div>
            {overdueTasks.length ? (
              <div className="dashboard-task-list">
                {overdueTasks.slice(0, 5).map((task) => (
                  <TaskPreview key={task.id} task={task} overdue />
                ))}
              </div>
            ) : (
              <EmptyState
                description="Pending tasks past their due date will appear here."
                title="You’re all caught up"
              />
            )}
          </section>
        </>
      )}
    </TaskPilotLayout>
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
        <strong>{value}</strong>
      </div>
    </Card>
  )
}

function TaskPreview({ overdue = false, task }) {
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
        <span>{overdue ? `Due ${formatDateOnly(task.dueDate)}` : task.priority}</span>
      </span>
      <Badge variant={overdue ? 'error' : task.status === 'completed' ? 'success' : 'default'}>
        {overdue ? 'Overdue' : task.status}
      </Badge>
    </Link>
  )
}

export default DashboardPage
