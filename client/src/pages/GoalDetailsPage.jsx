import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Plus, Sparkles } from 'lucide-react'
import {
  completeTask,
  createTask,
  deleteGoal,
  deleteTask,
  generateFastGoalPlan,
  generateGoalPlan,
  getGoal,
  undoTask,
  updateGoal,
  updateTask,
} from '../services/api.js'
import Badge from '../components/common/Badge.jsx'
import Button from '../components/common/Button.jsx'
import Card from '../components/common/Card.jsx'
import EmptyState from '../components/common/EmptyState.jsx'
import ErrorState from '../components/common/ErrorState.jsx'
import Modal from '../components/common/Modal.jsx'
import ProgressBar from '../components/common/ProgressBar.jsx'
import ConfirmDialog from '../components/productivity/ConfirmDialog.jsx'
import GoalForm from '../components/productivity/GoalForm.jsx'
import TaskForm from '../components/productivity/TaskForm.jsx'
import TaskList from '../components/productivity/TaskList.jsx'
import TaskPilotLayout from '../components/productivity/TaskPilotLayout.jsx'
import { useAuth } from '../auth/AuthContext.jsx'
import { getDateOnlyInTimezone, formatDateOnly } from '../utils/dateOnly.js'
import './ProductivityPages.css'

function GoalDetailsPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [goal, setGoal] = useState(null)
  const [tasks, setTasks] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [isEditingGoal, setIsEditingGoal] = useState(false)
  const [isTaskFormOpen, setIsTaskFormOpen] = useState(false)
  const [editingTask, setEditingTask] = useState(null)
  const [isSaving, setIsSaving] = useState(false)
  const [workingTaskId, setWorkingTaskId] = useState('')
  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false)
  const [isGeneratingFastPlan, setIsGeneratingFastPlan] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleteError, setDeleteError] = useState('')
  const [isDeleting, setIsDeleting] = useState(false)
  const planRequestKey = useRef(null)
  const fastPlanRequestKey = useRef(null)
  const planInFlightRef = useRef(false)

  const loadGoal = useCallback(async () => {
    setIsLoading(true)
    setError('')
    try {
      const response = await getGoal(id)
      setGoal(response.goal)
      setTasks(
        response.tasks.map((task) => ({ ...task, goalTitle: response.goal.title })),
      )
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : 'Goal could not be loaded.',
      )
    } finally {
      setIsLoading(false)
    }
  }, [id])

  useEffect(() => {
    void loadGoal()
  }, [loadGoal])

  async function handleGoalSave(fields) {
    setIsSaving(true)
    try {
      await updateGoal(id, fields)
      setIsEditingGoal(false)
      setFeedback('Goal changes saved.')
      await loadGoal()
    } finally {
      setIsSaving(false)
    }
  }

  async function handleTaskSave(fields) {
    setIsSaving(true)
    try {
      if (editingTask) {
        await updateTask(editingTask.id, fields)
        setFeedback('Task changes saved.')
      } else {
        await createTask({ ...fields, goalId: goal.id })
        setFeedback('Task created.')
      }
      setIsTaskFormOpen(false)
      setEditingTask(null)
      await loadGoal()
    } finally {
      setIsSaving(false)
    }
  }

  async function handleTaskStatus(task, complete) {
    setWorkingTaskId(task.id)
    setError('')
    try {
      if (complete) {
        await completeTask(task.id)
      } else {
        await undoTask(task.id)
      }
      await loadGoal()
    } catch (actionError) {
      setError(
        actionError instanceof Error ? actionError.message : 'Task could not be updated.',
      )
    } finally {
      setWorkingTaskId('')
    }
  }

  async function handleGeneratePlan() {
    if (planInFlightRef.current) {
      return
    }

    async function handleGenerateFastPlan() {
      if (planInFlightRef.current) {
        return
      }

      planInFlightRef.current = true
      setIsGeneratingFastPlan(true)
      setError('')
      setFeedback('')
      fastPlanRequestKey.current ||= globalThis.crypto.randomUUID()
      try {
        const response = await generateFastGoalPlan(
          goal.id,
          fastPlanRequestKey.current,
        )
        fastPlanRequestKey.current = null
        setFeedback(
          `${response.tasks.length} Fast AI-generated ${
            response.tasks.length === 1 ? 'task' : 'tasks'
          } added to this goal.`,
        )
        await loadGoal()
      } catch (planError) {
        setError(
          planError instanceof Error
            ? planError.message
            : 'Fast AI Generator could not create a plan.',
        )
      } finally {
        planInFlightRef.current = false
        setIsGeneratingFastPlan(false)
      }
    }

    planInFlightRef.current = true
    setIsGeneratingPlan(true)
    setError('')
    setFeedback('')
    planRequestKey.current ||= globalThis.crypto.randomUUID()
    try {
      const response = await generateGoalPlan(goal.id, planRequestKey.current)
      planRequestKey.current = null
      setFeedback(
        `${response.tasks.length} AI-generated ${
          response.tasks.length === 1 ? 'task' : 'tasks'
        } added to this goal.`,
      )
      await loadGoal()
    } catch (planError) {
      setError(
        planError instanceof Error
          ? planError.message
          : 'The AI plan could not be generated.',
      )
    } finally {
      planInFlightRef.current = false
      setIsGeneratingPlan(false)
    }
  }

  async function handleDeleteGoal() {
    setDeleteError('')
    setIsDeleting(true)
    try {
      await deleteGoal(id)
      navigate('/goals', { replace: true })
    } catch (deleteFailure) {
      setDeleteError(
        deleteFailure instanceof Error
          ? deleteFailure.message
          : 'Goal could not be deleted.',
      )
    } finally {
      setIsDeleting(false)
    }
  }

  async function handleDeleteTask() {
    if (!deleteTarget) {
      return
    }
    setDeleteError('')
    setIsDeleting(true)
    try {
      await deleteTask(deleteTarget.id)
      setDeleteTarget(null)
      setFeedback('Task deleted.')
      await loadGoal()
    } catch (deleteFailure) {
      setDeleteError(
        deleteFailure instanceof Error
          ? deleteFailure.message
          : 'Task could not be deleted.',
      )
    } finally {
      setIsDeleting(false)
    }
  }

  if (isLoading) {
    return (
      <TaskPilotLayout>
        <div aria-live="polite" className="productivity-loading" role="status">
          Loading goal…
        </div>
      </TaskPilotLayout>
    )
  }

  if (error && !goal) {
    return (
      <TaskPilotLayout>
        <ErrorState
          action={
            <div className="productivity-form__actions">
              <Button onClick={loadGoal} variant="secondary">
                Try again
              </Button>
              <Link className="button button--ghost" to="/goals">
                Back to goals
              </Link>
            </div>
          }
          description={error}
          title="Goal couldn’t be loaded"
        />
      </TaskPilotLayout>
    )
  }

  return (
    <TaskPilotLayout>
      <Link className="productivity-back-link" to="/goals">
        <ArrowLeft aria-hidden="true" /> All goals
      </Link>

      {error && (
        <p className="auth-error productivity-alert" role="alert">
          {error}
        </p>
      )}
      {feedback && (
        <p aria-live="polite" className="productivity-feedback" role="status">
          {feedback}
        </p>
      )}

      <section className="goal-detail-heading">
        <div>
          <p className="section-heading__eyebrow">YOUR PERSONAL SPACE / GOAL</p>
          <div className="goal-detail-heading__title">
            <h1>{goal.title}</h1>
            <Badge
              variant={
                goal.status === 'completed'
                  ? 'success'
                  : goal.status === 'archived'
                    ? 'outline'
                    : 'primary'
              }
            >
              {goal.status}
            </Badge>
          </div>
          <p>{goal.description || 'No description added.'}</p>
          <div className="goal-detail-heading__dates">
            <span>Starts {formatDateOnly(goal.startDate)}</span>
            <span>Target {formatDateOnly(goal.targetDate)}</span>
          </div>
        </div>
        <div className="productivity-actions">
          <Button
            icon={<Sparkles aria-hidden="true" />}
            disabled={isGeneratingFastPlan}
            loading={isGeneratingPlan}
            onClick={handleGeneratePlan}
            variant="secondary"
          >
            {isGeneratingPlan ? 'Generating plan…' : 'Generate AI Plan'}
          </Button>
          <Button
            disabled={isGeneratingPlan}
            icon={<Sparkles aria-hidden="true" />}
            loading={isGeneratingFastPlan}
            onClick={handleGenerateFastPlan}
            variant="secondary"
          >
            {isGeneratingFastPlan ? 'Generating fast plan…' : 'Fast AI Generator'}
          </Button>
          <Button
            icon={<Plus aria-hidden="true" />}
            onClick={() => {
              setEditingTask(null)
              setIsTaskFormOpen(true)
            }}
          >
            Add task
          </Button>
          <Button onClick={() => setIsEditingGoal(true)} variant="secondary">
            Edit goal
          </Button>
          <Button
            onClick={() => {
              setDeleteError('')
              setDeleteTarget({ id: goal.id, title: goal.title, type: 'goal' })
            }}
            variant="ghost"
          >
            Delete goal
          </Button>
        </div>
        {isGeneratingPlan && (
          <p aria-live="polite" className="productivity-feedback" role="status">
            Analyzing your goal and building your schedule…
          </p>
        )}
        {isGeneratingFastPlan && (
          <p aria-live="polite" className="productivity-feedback" role="status">
            Fast AI Generator is building your schedule…
          </p>
        )}
      </section>

      <Card className="goal-progress-card" variant="highlighted">
        <div className="goal-progress-card__summary">
          <div>
            <p className="section-heading__eyebrow">GOAL PROGRESS</p>
            <h2>{goal.progress}% complete</h2>
          </div>
          <p>
            <strong>{goal.completedTaskCount}</strong> completed of{' '}
            <strong>{goal.totalTaskCount}</strong> tasks
          </p>
        </div>
        <ProgressBar
          label="Goal progress"
          size="lg"
          value={goal.progress}
        />
      </Card>

      <section className="productivity-section">
        <div className="productivity-section__heading">
          <div>
            <p className="section-heading__eyebrow">THE NEXT STEPS</p>
            <h2>Tasks</h2>
          </div>
          <span className="mono productivity-section__count">
            {tasks.length} {tasks.length === 1 ? 'TASK' : 'TASKS'}
          </span>
        </div>
        {tasks.length ? (
          <TaskList
            onComplete={(task) => handleTaskStatus(task, true)}
            onDelete={(task) => {
              setDeleteError('')
              setDeleteTarget({ ...task, type: 'task' })
            }}
            onEdit={(task) => {
              setEditingTask(task)
              setIsTaskFormOpen(true)
            }}
            onUndo={(task) => handleTaskStatus(task, false)}
            tasks={tasks}
            today={getDateOnlyInTimezone(new Date(), user?.timezone || 'UTC')}
            workingId={workingTaskId}
          />
        ) : (
          <EmptyState
            action={
              <Button
                icon={<Plus aria-hidden="true" />}
                onClick={() => setIsTaskFormOpen(true)}
              >
                Add the first task
              </Button>
            }
            description="Tasks in this goal count toward its progress."
            title="No tasks in this goal"
          />
        )}
      </section>

      <Modal
        description="Update the title, dates or status for this goal."
        onClose={() => setIsEditingGoal(false)}
        open={isEditingGoal}
        title="Edit goal"
      >
        <GoalForm
          goal={goal}
          isSaving={isSaving}
          onCancel={() => setIsEditingGoal(false)}
          onSubmit={handleGoalSave}
        />
      </Modal>

      <Modal
        description="Add a task to this goal. Its completion updates goal progress."
        onClose={() => {
          setIsTaskFormOpen(false)
          setEditingTask(null)
        }}
        open={isTaskFormOpen}
        title={editingTask ? 'Edit task' : 'Add a task'}
      >
        <TaskForm
          defaultGoalId={goal.id}
          goals={[goal]}
          isSaving={isSaving}
          onCancel={() => {
            setIsTaskFormOpen(false)
            setEditingTask(null)
          }}
          onSubmit={handleTaskSave}
          task={editingTask}
        />
      </Modal>

      <ConfirmDialog
        busy={isDeleting}
        description={
          deleteTarget?.type === 'goal'
            ? 'Goals with tasks cannot be deleted. Delete or move those tasks first.'
            : `Delete “${deleteTarget?.title || 'task'}”? This cannot be undone.`
        }
        error={deleteError}
        onCancel={() => {
          setDeleteTarget(null)
          setDeleteError('')
        }}
        onConfirm={
          deleteTarget?.type === 'goal' ? handleDeleteGoal : handleDeleteTask
        }
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.type === 'goal'
            ? `Delete “${goal.title}”?`
            : 'Delete task?'
        }
      />
    </TaskPilotLayout>
  )
}

export default GoalDetailsPage
