export function createSingleSubmissionGuard() {
  let submitted = false

  return (action) => {
    if (submitted) {
      return null
    }

    submitted = true
    return action()
  }
}
