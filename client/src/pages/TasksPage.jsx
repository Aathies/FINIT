import { useCallback, useEffect, useRef, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { useAuth } from '../auth/AuthContext.jsx'
import {
  completeTask,
  createTask,
  deleteTask,
  getGoals,
  getTasks,
  undoTask,
  updateTask,
} from '../services/api.js'
import Button from '../components/common/Button.jsx'
import EmptyState from '../components/common/EmptyState.jsx'
import ErrorState from '../components/common/ErrorState.jsx'
import Modal from '../components/common/Modal.jsx'
import { Input, Select } from '../components/common/FormControls.jsx'
import ConfirmDialog from '../components/productivity/ConfirmDialog.jsx'
import TaskForm from '../components/productivity/TaskForm.jsx'
import TaskList from '../components/productivity/TaskList.jsx'
import TaskPilotLayout from '../components/productivity/TaskPilotLayout.jsx'
import { getDateOnlyInTimezone } from '../utils/dateOnly.js'
import './ProductivityPages.css'

const INITIAL_FILTERS = { status: '', priority: '', goalId: '' }

function TasksPage() {
  const { user } = useAuth()
  const [tasks, setTasks] = useState([])
  const [goals, setGoals] = useState([])
  const [filters, setFilters] = useState(INITIAL_FILTERS)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingTask, setEditingTask] = useState(null)
  const [isSaving, setIsSaving] = useState(false)
  const [workingTaskId, setWorkingTaskId] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleteError, setDeleteError] = useState('')
  const [isDeleting, setIsDeleting] = useState(false)
  const requestVersion = useRef(0)

  const loadTasks = useCallback(async () => {
    const requestId = ++requestVersion.current
    setIsLoading(true)
    setLoadError('')
    try {
      const response = await getTasks({ ...filters, search })
      if (requestId !== requestVersion.current) {
        return
      }
      const goalNames = new Map(goals.map((goal) => [goal.id, goal.title]))
      setTasks(
        response.tasks.map((task) => ({
          ...task,
          goalTitle: task.goalId ? goalNames.get(task.goalId) : undefined,
        })),
      )
    } catch (error) {
      if (requestId !== requestVersion.current) {
        return
      }
      setLoadError(
        error instanceof Error ? error.message : 'Tasks could not be loaded.',
      )
    } finally {
      if (requestId === requestVersion.current) {
        setIsLoading(false)
      }
    }
  }, [filters, goals, search])

  useEffect(() => {
    getGoals()
      .then((response) => setGoals(response.goals))
      .catch((error) => {
        setLoadError(
          error instanceof Error ? error.message : 'Goals could not be loaded.',
        )
        setIsLoading(false)
      })
  }, [])

  useEffect(() => {
    void loadTasks()
  }, [loadTasks])

  async function handleSave(fields) {
    setIsSaving(true)
    try {
      if (editingTask) {
        await updateTask(editingTask.id, fields)
        setFeedback('Task changes saved.')
      } else {
        await createTask(fields)
        setFeedback('Task created.')
      }
      setIsFormOpen(false)
      setEditingTask(null)
      await loadTasks()
    } finally {
      setIsSaving(false)
    }
  }

  async function handleTaskStatus(task, complete) {
    setWorkingTaskId(task.id)
    setLoadError('')
    try {
      if (complete) {
        await completeTask(task.id)
      } else {
        await undoTask(task.id)
      }
      await loadTasks()
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : 'Task status could not be updated.',
      )
    } finally {
      setWorkingTaskId('')
    }
  }

  async function handleDelete() {
    if (!deleteTarget) {
      return
    }
    setDeleteError('')
    setIsDeleting(true)
    try {
      await deleteTask(deleteTarget.id)
      setDeleteTarget(null)
      setFeedback('Task deleted.')
      await loadTasks()
    } catch (error) {
      setDeleteError(
        error instanceof Error ? error.message : 'Task could not be deleted.',
      )
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <TaskPilotLayout>
      <section className="productivity-heading">
        <div>
          <p className="section-heading__eyebrow">YOUR PERSONAL SPACE / TASKS</p>
          <h1>Tasks</h1>
          <p>Keep your next steps clear, focused and moving forward.</p>
        </div>
        <Button
          icon={<Plus aria-hidden="true" />}
          onClick={() => {
            setEditingTask(null)
            setIsFormOpen(true)
          }}
        >
          New task
        </Button>
      </section>

      {feedback && (
        <p aria-live="polite" className="productivity-feedback" role="status">
          {feedback}
        </p>
      )}

      <form
        className="task-filters"
        onSubmit={(event) => {
          event.preventDefault()
          setSearch(searchInput.trim())
        }}
      >
        <Input
          aria-label="Search tasks"
          className="task-filters__search"
          onChange={(event) => setSearchInput(event.target.value)}
          placeholder="Search tasks"
          prefixIcon={<Search aria-hidden="true" />}
          type="search"
          value={searchInput}
        />
        <Select
          aria-label="Filter by status"
          onChange={(event) =>
            setFilters((current) => ({ ...current, status: event.target.value }))
          }
          placeholder="All statuses"
          value={filters.status}
        >
          <option value="pending">Pending</option>
          <option value="completed">Completed</option>
        </Select>
        <Select
          aria-label="Filter by priority"
          onChange={(event) =>
            setFilters((current) => ({ ...current, priority: event.target.value }))
          }
          placeholder="All priorities"
          value={filters.priority}
        >
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </Select>
        <Select
          aria-label="Filter by goal"
          onChange={(event) =>
            setFilters((current) => ({ ...current, goalId: event.target.value }))
          }
          placeholder="All goals"
          value={filters.goalId}
        >
          <option value="none">Personal tasks</option>
          {goals.map((goal) => (
            <option key={goal.id} value={goal.id}>
              {goal.title}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>

      {loadError && (
        <p className="auth-error productivity-alert" role="alert">
          {loadError}
        </p>
      )}

      {isLoading ? (
        <div aria-live="polite" className="productivity-loading" role="status">
          Loading your tasks…
        </div>
      ) : loadError && tasks.length === 0 ? (
        <ErrorState
          action={
            <Button onClick={loadTasks} variant="secondary">
              Try again
            </Button>
          }
          description={loadError}
          title="Tasks couldn’t be loaded"
        />
      ) : tasks.length === 0 ? (
        <EmptyState
          action={
            <Button
              icon={<Plus aria-hidden="true" />}
              onClick={() => setIsFormOpen(true)}
            >
              Create a task
            </Button>
          }
          description="Try changing the filters or add a task to get started."
          title="No matching tasks"
        />
      ) : (
        <TaskList
          onComplete={(task) => handleTaskStatus(task, true)}
          onDelete={(task) => {
            setDeleteError('')
            setDeleteTarget(task)
          }}
          onEdit={(task) => {
            setEditingTask(task)
            setIsFormOpen(true)
          }}
          onUndo={(task) => handleTaskStatus(task, false)}
          tasks={tasks}
          today={getDateOnlyInTimezone(new Date(), user?.timezone || 'UTC')}
          workingId={workingTaskId}
        />
      )}

      <Modal
        description="Add a personal task or connect it to one of your goals."
        onClose={() => {
          setIsFormOpen(false)
          setEditingTask(null)
        }}
        open={isFormOpen}
        title={editingTask ? 'Edit task' : 'Create a task'}
      >
        <TaskForm
          goals={goals}
          isSaving={isSaving}
          onCancel={() => {
            setIsFormOpen(false)
            setEditingTask(null)
          }}
          onSubmit={handleSave}
          task={editingTask}
        />
      </Modal>

      <ConfirmDialog
        busy={isDeleting}
        description={`Delete “${deleteTarget?.title || 'task'}”? This cannot be undone.`}
        error={deleteError}
        onCancel={() => {
          setDeleteTarget(null)
          setDeleteError('')
        }}
        onConfirm={handleDelete}
        open={Boolean(deleteTarget)}
        title="Delete task?"
      />
    </TaskPilotLayout>
  )
}

export default TasksPage
