export function calculateGoalProgress(tasks) {
  const totalTaskCount = tasks.length
  const completedTaskCount = tasks.reduce(
    (count, task) => count + (task.status === 'completed' ? 1 : 0),
    0,
  )
  return {
    completedTaskCount,
    totalTaskCount,
    progress: totalTaskCount
      ? Math.round((completedTaskCount / totalTaskCount) * 100)
      : 0,
  }
}

export function calculateGoalProgressByGoal(goals, tasks) {
  const tasksByGoal = new Map()
  for (const task of tasks) {
    if (!task.goalId) {
      continue
    }
    const goalTasks = tasksByGoal.get(task.goalId) || []
    goalTasks.push(task)
    tasksByGoal.set(task.goalId, goalTasks)
  }

  return goals.map((goal) => ({
    ...goal,
    ...calculateGoalProgress(tasksByGoal.get(goal.id) || []),
  }))
}
