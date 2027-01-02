import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, CalendarDays, Plus, Sparkles } from 'lucide-react'
import {
  applyTaskChanges,
  completeTask,
  createTask,
  deleteGoal,
  deleteTask,
  exportCalendar,
  generateGoalPlan,
  getGoal,
  proposeTaskReschedule,
  proposeTaskChanges,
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
import { Input, Textarea } from '../components/common/FormControls.jsx'
import ConfirmDialog from '../components/productivity/ConfirmDialog.jsx'
import GoalForm from '../components/productivity/GoalForm.jsx'
import TaskForm from '../components/productivity/TaskForm.jsx'
import TaskList from '../components/productivity/TaskList.jsx'
import { useAuth } from '../auth/AuthContext.jsx'
import { getDateOnlyInTimezone, formatDateOnly } from '../utils/dateOnly.js'
import { downloadBlob } from '../utils/downloadBlob.js'
import { calculateGoalProgress } from '../utils/goalProgress.js'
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
  const [calendarExportError, setCalendarExportError] = useState('')
  const [isExportingCalendar, setIsExportingCalendar] = useState(false)
  const [isEditingGoal, setIsEditingGoal] = useState(false)
  const [isTaskFormOpen, setIsTaskFormOpen] = useState(false)
  const [editingTask, setEditingTask] = useState(null)
  const [isSaving, setIsSaving] = useState(false)
  const [workingTaskIds, setWorkingTaskIds] = useState(() => new Set())
  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false)
  const [isPlanDialogOpen, setIsPlanDialogOpen] = useState(false)
  const [requestedTaskCount, setRequestedTaskCount] = useState('')
  const [planInstructions, setPlanInstructions] = useState('')
  const [planDialogError, setPlanDialogError] = useState('')
  const [isTaskChangeDialogOpen, setIsTaskChangeDialogOpen] = useState(false)
  const [taskChangeInstructions, setTaskChangeInstructions] = useState('')
  const [taskChangeProposal, setTaskChangeProposal] = useState(null)
  const [taskChangeApprovalToken, setTaskChangeApprovalToken] = useState('')
  const [taskChangeError, setTaskChangeError] = useState('')
  const [isPreviewingTaskChanges, setIsPreviewingTaskChanges] = useState(false)
  const [isApplyingTaskChanges, setIsApplyingTaskChanges] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleteError, setDeleteError] = useState('')
  const [isDeleting, setIsDeleting] = useState(false)
  const [rescheduleTask, setRescheduleTask] = useState(null)
  const [rescheduleDate, setRescheduleDate] = useState('')
  const [rescheduleInstructions, setRescheduleInstructions] = useState('')
  const [rescheduleProposal, setRescheduleProposal] = useState(null)
  const [rescheduleApprovalToken, setRescheduleApprovalToken] = useState('')
  const [rescheduleError, setRescheduleError] = useState('')
  const [isProposingReschedule, setIsProposingReschedule] = useState(false)
  const [isApplyingReschedule, setIsApplyingReschedule] = useState(false)
  const planRequestKey = useRef(null)
  const planInFlightRef = useRef(false)
  const deleteInFlightRef = useRef(false)
  const rescheduleInFlightRef = useRef(false)
  const inFlightTaskIds = useRef(new Set())

  const loadGoal = useCallback(async () => {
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

  const { completedTaskCount, totalTaskCount, progress: goalProgress } =
    calculateGoalProgress(tasks)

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
    if (inFlightTaskIds.current.has(task.id)) {
      return
    }
    inFlightTaskIds.current.add(task.id)
    setWorkingTaskIds((current) => new Set(current).add(task.id))
    setError('')
    try {
      const response = complete
        ? await completeTask(task.id)
        : await undoTask(task.id)
      setTasks((currentTasks) =>
        currentTasks.map((currentTask) =>
          currentTask.id === response.task.id
            ? { ...currentTask, ...response.task }
            : currentTask,
        ),
      )
    } catch (actionError) {
      setError(
        actionError instanceof Error ? actionError.message : 'Task could not be updated.',
      )
    } finally {
      inFlightTaskIds.current.delete(task.id)
      setWorkingTaskIds((current) => {
        const next = new Set(current)
        next.delete(task.id)
        return next
      })
    }
  }

  function openPlanDialog() {
    setPlanDialogError('')
    setIsPlanDialogOpen(true)
  }

  async function handlePlanSubmit(event) {
    event.preventDefault()
    if (planInFlightRef.current) {
      return
    }

    planInFlightRef.current = true
    setIsGeneratingPlan(true)
    setPlanDialogError('')
    setFeedback('')
    planRequestKey.current ||= globalThis.crypto.randomUUID()
    const options = {
      ...(requestedTaskCount ? { taskCount: Number(requestedTaskCount) } : {}),
      ...(planInstructions.trim()
        ? { instructions: planInstructions.trim() }
        : {}),
    }
    try {
      const response = await generateGoalPlan(
        goal.id,
        planRequestKey.current,
        options,
      )
      planRequestKey.current = null
      setIsPlanDialogOpen(false)
      setFeedback(
        `${response.tasks.length} AI-generated ${
          response.tasks.length === 1 ? 'task' : 'tasks'
        } added to this goal.`,
      )
      await loadGoal()
    } catch (planError) {
      setPlanDialogError(
        planError instanceof Error
          ? planError.message
          : 'The task plan could not be generated.',
      )
    } finally {
      planInFlightRef.current = false
      setIsGeneratingPlan(false)
    }
  }

  async function handleTaskChangeSubmit(event) {
    event.preventDefault()
    setTaskChangeError('')
    setTaskChangeProposal(null)
    setTaskChangeApprovalToken('')
    setIsPreviewingTaskChanges(true)
    try {
      const response = await proposeTaskChanges({
        goalId: goal.id,
        instructions: taskChangeInstructions.trim(),
      })
      setTaskChangeProposal(response.changes)
      setTaskChangeApprovalToken(response.approvalToken)
    } catch (proposalError) {
      setTaskChangeError(
        proposalError instanceof Error
          ? proposalError.message
          : 'A task-change preview could not be created.',
      )
    } finally {
      setIsPreviewingTaskChanges(false)
    }
  }

  async function handleApplyTaskChanges() {
    setTaskChangeError('')
    setIsApplyingTaskChanges(true)
    try {
      const response = await applyTaskChanges({
        goalId: goal.id,
        approvalToken: taskChangeApprovalToken,
      })
      setIsTaskChangeDialogOpen(false)
      setTaskChangeProposal(null)
      setTaskChangeApprovalToken('')
      setTaskChangeInstructions('')
      setFeedback(`${response.appliedChanges} approved task changes applied.`)
      await loadGoal()
    } catch (applyError) {
      setTaskChangeError(
        applyError instanceof Error
          ? applyError.message
          : 'The approved task changes could not be applied.',
      )
    } finally {
      setIsApplyingTaskChanges(false)
    }
  }

  function closeTaskChangeDialog() {
    setIsTaskChangeDialogOpen(false)
    setTaskChangeProposal(null)
    setTaskChangeApprovalToken('')
    setTaskChangeError('')
  }

  function openRescheduleDialog(task) {
    setRescheduleTask(task)
    setRescheduleDate('')
    setRescheduleInstructions('')
    setRescheduleProposal(null)
    setRescheduleApprovalToken('')
    setRescheduleError('')
  }

  function closeRescheduleDialog() {
    if (rescheduleInFlightRef.current) {
      return
    }
    setRescheduleTask(null)
    setRescheduleProposal(null)
    setRescheduleApprovalToken('')
    setRescheduleError('')
  }

  async function handleRescheduleProposal(event) {
    event.preventDefault()
    if (!rescheduleTask || rescheduleInFlightRef.current) {
      return
    }
    const today = getDateOnlyInTimezone(new Date(), user?.timezone)
    if (!rescheduleDate || rescheduleDate < today) {
      setRescheduleError('Choose today or a future date.')
      return
    }

    rescheduleInFlightRef.current = true
    setRescheduleError('')
    setRescheduleProposal(null)
    setRescheduleApprovalToken('')
    setIsProposingReschedule(true)
    try {
      const response = await proposeTaskReschedule({
        goalId: goal.id,
        taskId: rescheduleTask.id,
        newDate: rescheduleDate,
        instructions: rescheduleInstructions.trim(),
      })
      setRescheduleProposal(response)
      setRescheduleApprovalToken(response.approvalToken)
    } catch (proposalError) {
      setRescheduleError(
        proposalError instanceof Error
          ? proposalError.message
          : 'An AI reschedule preview could not be created.',
      )
    } finally {
      rescheduleInFlightRef.current = false
      setIsProposingReschedule(false)
    }
  }

  async function handleApplyReschedule() {
    if (!rescheduleApprovalToken || rescheduleInFlightRef.current) {
      return
    }
    rescheduleInFlightRef.current = true
    setRescheduleError('')
    setIsApplyingReschedule(true)
    try {
      const response = await applyTaskChanges({
        goalId: goal.id,
        approvalToken: rescheduleApprovalToken,
      })
      const changedCount = response.appliedChanges
      const taskTitle = rescheduleTask?.title || 'Task'
      setRescheduleTask(null)
      setRescheduleProposal(null)
      setRescheduleApprovalToken('')
      setFeedback(
        `${taskTitle} rescheduled. ${changedCount} approved ${
          changedCount === 1 ? 'change was' : 'changes were'
        } applied.`,
      )
      await loadGoal()
    } catch (applyError) {
      setRescheduleError(
        applyError instanceof Error
          ? applyError.message
          : 'The approved schedule changes could not be applied.',
      )
    } finally {
      rescheduleInFlightRef.current = false
      setIsApplyingReschedule(false)
    }
  }

  async function handleDeleteGoal() {
    if (deleteInFlightRef.current) {
      return
    }
    deleteInFlightRef.current = true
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
      deleteInFlightRef.current = false
      setIsDeleting(false)
    }
  }

  async function handleCalendarExport() {
    setCalendarExportError('')
    setIsExportingCalendar(true)
    try {
      const calendar = await exportCalendar(goal.id)
      downloadBlob(calendar, 'finit-goal-calendar.ics')
      setFeedback('Goal calendar export downloaded.')
    } catch (exportError) {
      setCalendarExportError(
        exportError instanceof Error
          ? exportError.message
          : 'Goal calendar export could not be downloaded.',
      )
    } finally {
      setIsExportingCalendar(false)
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
      <div aria-live="polite" className="productivity-loading" role="status">
        Loading goal…
      </div>
    )
  }

  if (error && !goal) {
    return (
      <ErrorState
        action={
          <div className="productivity-form__actions">
            <Button onClick={loadGoal} variant="secondary">
              Try again
            </Button>
            <Link className="productivity-back-link" to="/goals">
              <ArrowLeft aria-hidden="true" />
              All goals
            </Link>
          </div>
        }
        description={error}
        title="Goal couldn’t be loaded"
      />
    )
  }

  return (
    <>
      <Link className="productivity-back-link" to="/goals">
        <ArrowLeft aria-hidden="true" /> All goals
      </Link>

      {error && (
        <p className="auth-error productivity-alert" role="alert">
          {error}
        </p>
      )}
      {calendarExportError && (
        <p className="auth-error productivity-alert" role="alert">
          {calendarExportError}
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
            disabled={isExportingCalendar}
            icon={<CalendarDays aria-hidden="true" />}
            loading={isExportingCalendar}
            onClick={handleCalendarExport}
            variant="secondary"
          >
            Export calendar
          </Button>
          <Button
            icon={<Sparkles aria-hidden="true" />}
            disabled={isGeneratingPlan}
            loading={isGeneratingPlan}
            onClick={openPlanDialog}
            variant="secondary"
          >
            Generate AI Plan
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
      </section>

      <Card className="goal-progress-card" variant="highlighted">
        <div className="goal-progress-card__summary">
          <div>
            <p className="section-heading__eyebrow">GOAL PROGRESS</p>
            <h2>{goalProgress}% complete</h2>
          </div>
          <p>
            <strong>{completedTaskCount}</strong> completed of{' '}
            <strong>{totalTaskCount}</strong> tasks
          </p>
        </div>
        <ProgressBar
          label="Goal progress"
          size="lg"
          value={goalProgress}
        />
      </Card>

      <section className="productivity-section">
        <div className="productivity-section__heading">
          <div>
            <p className="section-heading__eyebrow">THE NEXT STEPS</p>
            <h2>Tasks</h2>
          </div>
          <div className="productivity-actions">
            <span className="mono productivity-section__count">
              {tasks.length} {tasks.length === 1 ? 'TASK' : 'TASKS'}
            </span>
            <Button
              icon={<Sparkles aria-hidden="true" />}
              onClick={() => {
                setTaskChangeInstructions('')
                setTaskChangeProposal(null)
                setTaskChangeApprovalToken('')
                setTaskChangeError('')
                setIsTaskChangeDialogOpen(true)
              }}
              variant="secondary"
            >
              Ask AI to adjust tasks
            </Button>
          </div>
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
            onRescheduleWithAi={openRescheduleDialog}
            onUndo={(task) => handleTaskStatus(task, false)}
            tasks={tasks}
            today={getDateOnlyInTimezone(new Date(), user?.timezone)}
            workingIds={workingTaskIds}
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
        description="Set an exact task count and optional position-specific instructions. Cloudflare AI prepares the plan, which is saved only after backend validation."
        onClose={() => setIsPlanDialogOpen(false)}
        open={isPlanDialogOpen}
        title="Generate AI Plan"
      >
        <form className="productivity-form" onSubmit={handlePlanSubmit}>
          <Input
            helperText="Optional. Leave blank to let the planner choose a suitable count. Maximum 25."
            id="requested-task-count"
            label="Exact number of tasks"
            max={25}
            min={1}
            onChange={(event) => setRequestedTaskCount(event.target.value)}
            type="number"
            value={requestedTaskCount}
          />
          <Textarea
            helperText="For example: “Task 12 should be Email Verification. The last task should be Video Generation.”"
            id="plan-instructions"
            label="Task positions and additional instructions"
            maxLength={2000}
            onChange={(event) => setPlanInstructions(event.target.value)}
            value={planInstructions}
          />
          {planDialogError && (
            <p className="auth-error" role="alert">
              {planDialogError}
            </p>
          )}
          <div className="productivity-form__actions">
            <Button
              onClick={() => setIsPlanDialogOpen(false)}
              type="button"
              variant="ghost"
            >
              Cancel
            </Button>
            <Button loading={isGeneratingPlan} type="submit">
              Generate AI Plan
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        description="Preview AI-proposed additions, changes, rescheduling, and removals. Nothing is applied until you approve it."
        onClose={closeTaskChangeDialog}
        open={isTaskChangeDialogOpen}
        title="Adjust tasks with AI"
      >
        <form className="productivity-form" onSubmit={handleTaskChangeSubmit}>
          <Textarea
            helperText="Use the task numbers shown in this goal. Completed tasks cannot be changed."
            id="task-change-instructions"
            label="What should change?"
            maxLength={2000}
            onChange={(event) => {
              setTaskChangeInstructions(event.target.value)
              setTaskChangeProposal(null)
              setTaskChangeApprovalToken('')
            }}
            required
            value={taskChangeInstructions}
          />
          {taskChangeError && (
            <p className="auth-error" role="alert">
              {taskChangeError}
            </p>
          )}
          <Button loading={isPreviewingTaskChanges} type="submit" variant="secondary">
            Preview changes
          </Button>
          {taskChangeProposal && (
            <>
              <ol aria-label="Proposed task changes" className="task-change-preview">
                {taskChangeProposal.map((change, index) => (
                  <li key={`${change.taskId || 'new'}-${index}`}>
                    <strong>
                      {change.action === 'add'
                        ? 'Add task'
                        : `${change.action[0].toUpperCase()}${change.action.slice(1)} task ${change.taskNumber}`}
                    </strong>
                    {change.before && <p>Before: {change.before.title}</p>}
                    {change.after && (
                      <p>
                        After: {change.after.title} — due{' '}
                        {change.after.dueDate || 'date not set'}
                      </p>
                    )}
                    {!change.after && <p>This task will be removed.</p>}
                    {change.reason && <p>{change.reason}</p>}
                  </li>
                ))}
              </ol>
              <div className="productivity-form__actions">
                <Button
                  onClick={closeTaskChangeDialog}
                  type="button"
                  variant="ghost"
                >
                  Discard preview
                </Button>
                <Button
                  disabled={!taskChangeApprovalToken}
                  loading={isApplyingTaskChanges}
                  onClick={handleApplyTaskChanges}
                  type="button"
                >
                  Approve and apply
                </Button>
              </div>
            </>
          )}
        </form>
      </Modal>

      <Modal
        description="Choose when you want to complete this overdue task. Nothing changes until you approve the AI proposal."
        onClose={closeRescheduleDialog}
        open={Boolean(rescheduleTask)}
        title="Reschedule with AI"
      >
        {rescheduleTask && (
          <form className="productivity-form" onSubmit={handleRescheduleProposal}>
            <div className="task-reschedule-request">
              <strong>{rescheduleTask.title}</strong>
              <span>
                Original due date: {formatDateOnly(rescheduleTask.dueDate)}
              </span>
            </div>
            <Input
              helperText="Choose today or a future date in your timezone."
              id="reschedule-requested-date"
              label="When do you want to complete this task?"
              max={goal.targetDate || undefined}
              min={getDateOnlyInTimezone(new Date(), user?.timezone)}
              onChange={(event) => {
                setRescheduleDate(event.target.value)
                setRescheduleProposal(null)
                setRescheduleApprovalToken('')
              }}
              required
              type="date"
              value={rescheduleDate}
            />
            <Textarea
              helperText="Optional. By default, only this task moves. Ask to replan remaining tasks if you want other incomplete tasks adjusted."
              id="reschedule-instructions"
              label="Optional instructions"
              maxLength={2000}
              onChange={(event) => {
                setRescheduleInstructions(event.target.value)
                setRescheduleProposal(null)
                setRescheduleApprovalToken('')
              }}
              value={rescheduleInstructions}
            />
            {rescheduleError && (
              <p className="auth-error" role="alert">
                {rescheduleError}
              </p>
            )}
            <div className="productivity-form__actions">
              <Button
                disabled={isProposingReschedule || isApplyingReschedule}
                onClick={closeRescheduleDialog}
                type="button"
                variant="ghost"
              >
                Cancel
              </Button>
              <Button
                loading={isProposingReschedule}
                type="submit"
                variant="secondary"
              >
                Preview AI changes
              </Button>
            </div>
            {rescheduleProposal && (
              <section
                aria-label="AI rescheduling proposal"
                className="task-reschedule-preview"
              >
                <div className="task-reschedule-preview__heading">
                  <h3>Review proposed changes</h3>
                  <Badge variant="primary">
                    {rescheduleProposal.scope === 'selected-task'
                      ? 'Selected task only'
                      : 'Multiple tasks'}
                  </Badge>
                </div>
                <div className="task-reschedule-preview__table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Task</th>
                        <th scope="col">Previous date</th>
                        <th scope="col">Proposed date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rescheduleProposal.changes.map((change) => (
                        <tr key={change.taskId}>
                          <th scope="row">{change.before.title}</th>
                          <td>{formatDateOnly(change.before.dueDate)}</td>
                          <td>{formatDateOnly(change.after.dueDate)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {rescheduleProposal.changes.some((change) => change.reason) && (
                  <div>
                    <h4>AI explanation</h4>
                    <ul>
                      {rescheduleProposal.changes
                        .filter((change) => change.reason)
                        .map((change) => (
                          <li key={change.taskId}>
                            <strong>{change.before.title}:</strong> {change.reason}
                          </li>
                        ))}
                    </ul>
                  </div>
                )}
                <div>
                  <h4>Scheduling conflicts</h4>
                  {rescheduleProposal.conflicts.length ? (
                    <ul>
                      {rescheduleProposal.conflicts.map((conflict) => (
                        <li key={conflict.taskId}>
                          <strong>{conflict.taskTitle}:</strong>{' '}
                          {conflict.explanation}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>No scheduling conflicts were reported.</p>
                  )}
                </div>
                <div>
                  <h4>Tasks that stay unchanged</h4>
                  {rescheduleProposal.unchangedTasks.length ? (
                    <ul>
                      {rescheduleProposal.unchangedTasks.map((task) => (
                        <li key={task.taskId}>
                          {task.title} — {formatDateOnly(task.dueDate)}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>No other tasks in this goal.</p>
                  )}
                </div>
                <div className="productivity-form__actions">
                  <Button
                    disabled={isApplyingReschedule}
                    onClick={closeRescheduleDialog}
                    type="button"
                    variant="ghost"
                  >
                    Reject changes
                  </Button>
                  <Button
                    disabled={!rescheduleApprovalToken}
                    loading={isApplyingReschedule}
                    onClick={handleApplyReschedule}
                    type="button"
                  >
                    Approve changes
                  </Button>
                </div>
              </section>
            )}
          </form>
        )}
      </Modal>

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
            ? `Delete “${goal.title}” and all associated tasks and task reminder records? This cannot be undone.`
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
        confirmLabel={deleteTarget?.type === 'goal' ? 'Delete Goal' : 'Delete'}
        title={
          deleteTarget?.type === 'goal'
            ? `Delete “${goal.title}”?`
            : 'Delete task?'
        }
      />
    </>
  )
}

export default GoalDetailsPage
