import {
  Bell,
  CalendarDays,
  Check,
  CheckCheck,
  Clock3,
  Pencil,
  Trash2,
} from 'lucide-react'
import Badge from '../common/Badge.jsx'
import Button from '../common/Button.jsx'
import Card from '../common/Card.jsx'
import EmptyState from '../common/EmptyState.jsx'
import { useAuth } from '../../auth/AuthContext.jsx'
import { formatDateOnly, formatReminderTime } from '../../utils/dateOnly.js'
import { formatTaskNumber } from '../../utils/taskNumber.js'

function TaskList({
  emptyDescription = 'Add a task to start moving this goal forward.',
  onComplete,
  onDelete,
  onEdit,
  onRescheduleWithAi,
  onUndo,
  tasks,
  today,
  workingIds,
}) {
  const { user } = useAuth()
  if (tasks.length === 0) {
    return (
      <EmptyState
        description={emptyDescription}
        title="No tasks found"
      />
    )
  }

  return (
    <div className="task-list">
      {tasks.map((task, index) => {
        const overdue =
          task.status === 'pending' && task.dueDate && task.dueDate < today
        const reminderTime = formatReminderTime(
          task.reminderTime,
          user?.timezone,
          task.dueDate,
        )
        const taskStatus =
          task.status === 'completed'
            ? 'Completed'
            : overdue
              ? 'Overdue'
              : task.dueDate === today
                ? 'Today'
                : task.dueDate && task.dueDate > today
                  ? 'Upcoming'
                  : 'Pending'
        return (
          <Card
            className={`task-row${task.status === 'completed' ? ' is-complete' : ''}`}
            key={task.id}
            variant="interactive"
          >
            <span className="task-row__number">
              {formatTaskNumber(index)}
            </span>
            <div className="task-row__content">
              <div className="task-row__titleline">
                <h3>{task.title}</h3>
                <Badge
                  variant={
                    task.priority === 'high'
                      ? 'warning'
                      : task.priority === 'low'
                        ? 'outline'
                        : 'default'
                  }
                >
                  {task.priority}
                </Badge>
                <Badge
                  variant={
                    task.status === 'completed'
                      ? 'success'
                      : overdue
                        ? 'error'
                        : 'primary'
                  }
                >
                  {taskStatus}
                </Badge>
              </div>
              {task.description && <p className="task-row__description">{task.description}</p>}
              <div className="task-row__meta">
                <span className={overdue ? 'is-overdue' : ''}>
                  <Clock3 aria-hidden="true" />
                  {formatDateOnly(task.dueDate)}
                </span>
                {reminderTime && (
                  <span className="task-row__reminder">
                    <Bell aria-hidden="true" />
                    Reminder {reminderTime}
                  </span>
                )}
                {task.goalTitle && (
                  <span className="task-row__goal">{task.goalTitle}</span>
                )}
              </div>
            </div>
            <div className="task-row__actions">
              {overdue && onRescheduleWithAi && (
                <Button
                  disabled={workingIds.has(task.id)}
                  icon={<CalendarDays aria-hidden="true" />}
                  onClick={() => onRescheduleWithAi(task)}
                  size="sm"
                  variant="secondary"
                >
                  Reschedule with AI
                </Button>
              )}
              <Button
                aria-label={`Edit ${task.title}`}
                disabled={workingIds.has(task.id)}
                icon={<Pencil aria-hidden="true" />}
                onClick={() => onEdit(task)}
                size="icon"
                variant="ghost"
              />
              <Button
                aria-label={`Delete ${task.title}`}
                disabled={workingIds.has(task.id)}
                icon={<Trash2 aria-hidden="true" />}
                onClick={() => onDelete(task)}
                size="icon"
                variant="ghost"
              />
            </div>
            <div className="task-row__check">
              <Button
                aria-label={
                  task.status === 'completed'
                    ? `Reopen ${task.title}`
                    : `Complete ${task.title}`
                }
                icon={
                  task.status === 'completed' ? (
                    <CheckCheck aria-hidden="true" />
                  ) : (
                    <Check aria-hidden="true" />
                  )
                }
                loading={workingIds.has(task.id)}
                onClick={() =>
                  task.status === 'completed'
                    ? onUndo(task)
                    : onComplete(task)
                }
                size="sm"
                variant={task.status === 'completed' ? 'primary' : 'secondary'}
              >
                {task.status === 'completed' ? 'Completed' : 'Complete'}
              </Button>
            </div>
          </Card>
        )
      })}
    </div>
  )
}

export default TaskList
