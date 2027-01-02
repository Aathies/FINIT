import { useEffect, useId, useState } from 'react'
import { useAuth } from '../../auth/AuthContext.jsx'
import Button from '../common/Button.jsx'
import { Input, Select, Textarea } from '../common/FormControls.jsx'
import {
  formatDateOnly,
  formatTimezoneIndicator,
  getEffectiveTimezone,
} from '../../utils/dateOnly.js'

const EMPTY_TASK = {
  title: '',
  description: '',
  dueDate: '',
  reminderTime: '',
  priority: 'medium',
  goalId: '',
}

function TaskForm({ defaultGoalId = '', goals, isSaving, onCancel, onSubmit, task }) {
  const { user } = useAuth()
  const reminderToggleId = useId()
  const [values, setValues] = useState(EMPTY_TASK)
  const [error, setError] = useState('')
  const timezone = getEffectiveTimezone(user?.timezone)

  useEffect(() => {
    setValues(
      task
        ? {
            title: task.title || '',
            description: task.description || '',
            dueDate: task.dueDate || '',
            reminderTime: task.reminderTime || '',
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
        reminderTime: values.reminderTime || null,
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
          onChange={(event) => {
            update('dueDate', event.target.value)
            if (!event.target.value) {
              update('reminderTime', '')
            }
          }}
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
      <div className="task-reminder-setting">
        <label
          className="task-reminder-setting__toggle"
          htmlFor={reminderToggleId}
        >
          <input
            checked={Boolean(values.reminderTime)}
            disabled={!values.dueDate}
            id={reminderToggleId}
            onChange={(event) =>
              update('reminderTime', event.target.checked ? '08:00' : '')
            }
            type="checkbox"
          />
          <span>
            <strong>Email reminder</strong>
            <span>
              Send one reminder on the due date at a time you choose.
            </span>
          </span>
        </label>
        {!values.dueDate && (
          <p className="task-reminder-setting__hint">
            Set a due date to enable a scheduled reminder.
          </p>
        )}
        {values.reminderTime && (
          <Input
            helperText={`Enter 24-hour local time (HH:mm). Timezone: ${formatTimezoneIndicator(timezone, values.dueDate, values.reminderTime)}. On ${formatDateOnly(values.dueDate)}. Past dates or times are not sent.`}
            lang="en-GB"
            label="Reminder time"
            onChange={(event) => update('reminderTime', event.target.value)}
            required
            step={60}
            type="time"
            value={values.reminderTime}
          />
        )}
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
