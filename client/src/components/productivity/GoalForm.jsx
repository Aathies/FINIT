import { useEffect, useState } from 'react'
import Button from '../common/Button.jsx'
import { Input, Select, Textarea } from '../common/FormControls.jsx'

const EMPTY_GOAL = {
  title: '',
  description: '',
  startDate: '',
  targetDate: '',
  status: 'active',
}

function GoalForm({ goal, isSaving, onCancel, onSubmit }) {
  const [values, setValues] = useState(EMPTY_GOAL)
  const [error, setError] = useState('')

  useEffect(() => {
    setValues(
      goal
        ? {
            title: goal.title || '',
            description: goal.description || '',
            startDate: goal.startDate || '',
            targetDate: goal.targetDate || '',
            status: goal.status || 'active',
          }
        : EMPTY_GOAL,
    )
    setError('')
  }, [goal])

  function update(field, value) {
    setValues((current) => ({ ...current, [field]: value }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    if (
      values.startDate &&
      values.targetDate &&
      values.startDate > values.targetDate
    ) {
      setError('Start date must be on or before the target date.')
      return
    }

    try {
      await onSubmit({
        ...values,
        startDate: values.startDate || null,
        targetDate: values.targetDate || null,
      })
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : 'Goal could not be saved.',
      )
    }
  }

  return (
    <form className="productivity-form" onSubmit={handleSubmit}>
      <Input
        autoFocus
        label="Goal title"
        maxLength={120}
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
          label="Start date"
          onChange={(event) => update('startDate', event.target.value)}
          type="date"
          value={values.startDate}
        />
        <Input
          label="Target date"
          onChange={(event) => update('targetDate', event.target.value)}
          type="date"
          value={values.targetDate}
        />
      </div>
      {goal && (
        <Select
          label="Status"
          onChange={(event) => update('status', event.target.value)}
          value={values.status}
        >
          <option value="active">Active</option>
          <option value="completed">Completed</option>
          <option value="archived">Archived</option>
        </Select>
      )}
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
          {goal ? 'Save changes' : 'Create goal'}
        </Button>
      </div>
    </form>
  )
}

export default GoalForm
