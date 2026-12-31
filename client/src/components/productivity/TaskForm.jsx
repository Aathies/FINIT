import { useEffect, useState } from 'react'
import Button from '../common/Button.jsx'
import { Input, Select, Textarea } from '../common/FormControls.jsx'

const EMPTY_TASK = {
  title: '',
  description: '',
  dueDate: '',
  priority: 'medium',
  goalId: '',
}

function TaskForm({ defaultGoalId = '', goals, isSaving, onCancel, onSubmit, task }) {
  const [values, setValues] = useState(EMPTY_TASK)
  const [error, setError] = useState('')

  useEffect(() => {
    setValues(
      task
        ? {
            title: task.title || '',
            description: task.description || '',
            dueDate: task.dueDate || '',
            priority: task.priority || 'medium',
            goalId: task.goalId || '',
          }
        : { ...EMPTY_TASK, goalId: defaultGoalId },
    )
    setError('')
  }, [defaultGoalId, task])

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    try {
      await onSubmit({
        ...values,
        dueDate: values.dueDate || null,
        goalId: values.goalId || null,
      })
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : 'Task could not be saved.',
      )
    }
  }

  return (
    <form className="productivity-form" onSubmit={handleSubmit}>
      <Input
        autoFocus
        label="Task title"
        maxLength={160}
        onChange={(event) => update('title', event.target.value)}
        required
        value={values.title}
      />
      <Textarea
        label="Description"
        maxLength={2000}
        onChange={(event) => update('description', event.target.value)}
        rows={3}
        value={values.description}
      />
      <div className="productivity-form__columns">
        <Input
          label="Due date"
          onChange={(event) => update('dueDate', event.target.value)}
          type="date"
          value={values.dueDate}
        />
        <Select
          label="Priority"
          onChange={(event) => update('priority', event.target.value)}
          value={values.priority}
        >
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </Select>
      </div>
      <Select
        label="Goal"
        onChange={(event) => update('goalId', event.target.value)}
        placeholder="Personal task (no goal)"
        value={values.goalId}
      >
        {goals.map((goal) => (
          <option key={goal.id} value={goal.id}>
            {goal.title}
          </option>
        ))}
      </Select>
      {error && (
        <p className="auth-error" role="alert">
          {error}
        </p>
      )}
      <div className="productivity-form__actions">
        <Button onClick={onCancel} type="button" variant="secondary">
          Cancel
        </Button>
        <Button loading={isSaving} type="submit">
          {task ? 'Save changes' : 'Create task'}
        </Button>
      </div>
    </form>
  )
}

export default TaskForm
