import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Pencil, Plus, Target, Trash2 } from 'lucide-react'
import {
  createGoal,
  deleteGoal,
  getGoals,
  updateGoal,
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
import { formatDateOnly } from '../utils/dateOnly.js'
import './ProductivityPages.css'

function GoalsPage() {
  const navigate = useNavigate()
  const [goals, setGoals] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editingGoal, setEditingGoal] = useState(null)
  const [isSaving, setIsSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleteError, setDeleteError] = useState('')
  const [isDeleting, setIsDeleting] = useState(false)
  const [feedback, setFeedback] = useState('')
  const deleteInFlightRef = useRef(false)

  const loadGoals = useCallback(async () => {
    setIsLoading(true)
    setLoadError('')
    try {
      const response = await getGoals()
      setGoals(response.goals)
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : 'Goals could not be loaded.',
      )
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadGoals()
  }, [loadGoals])

  function openCreate() {
    setEditingGoal(null)
    setFormOpen(true)
  }

  function openEdit(goal) {
    setEditingGoal(goal)
    setFormOpen(true)
  }

  async function handleSave(fields) {
    setIsSaving(true)
    try {
      if (editingGoal) {
        await updateGoal(editingGoal.id, fields)
        setFeedback('Goal changes saved.')
      } else {
        await createGoal(fields)
        setFeedback('Goal created.')
      }
      setFormOpen(false)
      await loadGoals()
    } finally {
      setIsSaving(false)
    }
  }

  async function handleDelete() {
    if (!deleteTarget || deleteInFlightRef.current) {
      return
    }
    deleteInFlightRef.current = true
    setDeleteError('')
    setIsDeleting(true)
    try {
      await deleteGoal(deleteTarget.id)
      setDeleteTarget(null)
      setFeedback('Goal deleted.')
      await loadGoals()
    } catch (error) {
      setDeleteError(
        error instanceof Error ? error.message : 'Goal could not be deleted.',
      )
    } finally {
      deleteInFlightRef.current = false
      setIsDeleting(false)
    }
  }

  return (
    <>
      <section className="productivity-heading">
        <div>
          <p className="section-heading__eyebrow">YOUR PERSONAL SPACE / GOALS</p>
          <h1>Goals</h1>
          <p>Turn the things that matter into steady, trackable progress.</p>
        </div>
        <Button icon={<Plus aria-hidden="true" />} onClick={openCreate}>
          New goal
        </Button>
      </section>

      {feedback && (
        <p aria-live="polite" className="productivity-feedback" role="status">
          {feedback}
        </p>
      )}

      {isLoading ? (
        <div aria-live="polite" className="productivity-loading" role="status">
          Loading your goals…
        </div>
      ) : loadError ? (
        <ErrorState
          action={
            <Button onClick={loadGoals} variant="secondary">
              Try again
            </Button>
          }
          description={loadError}
          title="Goals couldn’t be loaded"
        />
      ) : goals.length === 0 ? (
        <EmptyState
          action={
            <Button icon={<Plus aria-hidden="true" />} onClick={openCreate}>
              Create your first goal
            </Button>
          }
          description="Add a personal goal to organize related tasks and see your progress."
          icon={<Target />}
          title="No goals yet"
        />
      ) : (
        <div className="goal-grid">
          {goals.map((goal) => (
            <Card className="goal-card" key={goal.id} variant="interactive">
              <div className="goal-card__topline">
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
                <span className="mono goal-card__dates">
                  {goal.targetDate
                    ? `TARGET ${formatDateOnly(goal.targetDate)}`
                    : 'NO TARGET DATE'}
                </span>
              </div>
              <h2>
                <Link to={`/goals/${goal.id}`}>{goal.title}</Link>
              </h2>
              <p className="goal-card__description">
                {goal.description || 'No description added.'}
              </p>
              <div className="goal-card__date-range">
                <span>Starts {formatDateOnly(goal.startDate)}</span>
                <span>{goal.completedTaskCount} / {goal.totalTaskCount} tasks</span>
              </div>
              <ProgressBar
                label="Goal progress"
                showValue
                value={goal.progress}
              />
              <div className="goal-card__actions">
                <Button
                  icon={<ArrowRight aria-hidden="true" />}
                  iconPosition="end"
                  onClick={() => navigate(`/goals/${goal.id}`)}
                  size="sm"
                  variant="secondary"
                >
                  View goal
                </Button>
                <Button
                  aria-label={`Edit goal: ${goal.title}`}
                  className="goal-card__action-icon goal-card__action-icon--edit"
                  icon={<Pencil aria-hidden="true" />}
                  onClick={(event) => {
                    event.stopPropagation()
                    openEdit(goal)
                  }}
                  size="icon"
                  title="Edit goal"
                  variant="ghost"
                >
                  <span className="sr-only">Edit goal</span>
                </Button>
                <Button
                  aria-label={`Delete goal: ${goal.title}`}
                  className="goal-card__action-icon goal-card__action-icon--delete"
                  icon={<Trash2 aria-hidden="true" />}
                  onClick={(event) => {
                    event.stopPropagation()
                    setDeleteError('')
                    setDeleteTarget(goal)
                  }}
                  size="icon"
                  title="Delete goal"
                  variant="ghost"
                >
                  <span className="sr-only">Delete goal</span>
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        description="Set a title and optional dates for this personal goal."
        onClose={() => setFormOpen(false)}
        open={formOpen}
        title={editingGoal ? 'Edit goal' : 'Create a goal'}
      >
        <GoalForm
          goal={editingGoal}
          isSaving={isSaving}
          onCancel={() => setFormOpen(false)}
          onSubmit={handleSave}
        />
      </Modal>

      <ConfirmDialog
        busy={isDeleting}
        description={`Delete “${deleteTarget?.title || 'goal'}” and all associated tasks and task reminder records? This cannot be undone.`}
        error={deleteError}
        onCancel={() => {
          setDeleteTarget(null)
          setDeleteError('')
        }}
        onConfirm={handleDelete}
        open={Boolean(deleteTarget)}
        confirmLabel="Delete Goal"
        title={`Delete “${deleteTarget?.title || 'goal'}”?`}
      />
    </>
  )
}

export default GoalsPage
