import { Check, CheckCheck, Clock3, Pencil, Trash2 } from 'lucide-react'
import Badge from '../common/Badge.jsx'
import Button from '../common/Button.jsx'
import Card from '../common/Card.jsx'
import EmptyState from '../common/EmptyState.jsx'
import { formatDateOnly } from '../../utils/dateOnly.js'

function TaskList({
  emptyDescription = 'Add a task to start moving this goal forward.',
  onComplete,
  onDelete,
  onEdit,
  onUndo,
  tasks,
  today,
  workingId,
}) {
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
      {tasks.map((task) => {
        const overdue =
          task.status === 'pending' && task.dueDate && task.dueDate < today
        return (
          <Card className={`task-row${task.status === 'completed' ? ' is-complete' : ''}`} key={task.id}>
            <div className="task-row__check">
              <Button
                aria-label={
                  task.status === 'completed'
                    ? `Reopen ${task.title}`
                    : `Complete ${task.title}`
                }
                disabled={workingId === task.id}
                icon={
                  task.status === 'completed' ? (
                    <CheckCheck aria-hidden="true" />
                  ) : (
                    <Check aria-hidden="true" />
                  )
                }
                onClick={() =>
                  task.status === 'completed'
                    ? onUndo(task)
                    : onComplete(task)
                }
                size="icon"
                variant={task.status === 'completed' ? 'primary' : 'secondary'}
              />
            </div>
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
                <Badge variant={task.status === 'completed' ? 'success' : 'primary'}>
                  {task.status}
                </Badge>
                {overdue && <Badge variant="error">Overdue</Badge>}
              </div>
              {task.description && <p className="task-row__description">{task.description}</p>}
              <div className="task-row__meta">
                <span className={overdue ? 'is-overdue' : ''}>
                  <Clock3 aria-hidden="true" />
                  {formatDateOnly(task.dueDate)}
                </span>
                {task.goalTitle && (
                  <span className="task-row__goal">{task.goalTitle}</span>
                )}
              </div>
            </div>
            <div className="task-row__actions">
              <Button
                aria-label={`Edit ${task.title}`}
                disabled={workingId === task.id}
                icon={<Pencil aria-hidden="true" />}
                onClick={() => onEdit(task)}
                size="icon"
                variant="ghost"
              />
              <Button
                aria-label={`Delete ${task.title}`}
                disabled={workingId === task.id}
                icon={<Trash2 aria-hidden="true" />}
                onClick={() => onDelete(task)}
                size="icon"
                variant="ghost"
              />
            </div>
          </Card>
        )
      })}
    </div>
  )
}

export default TaskList
