import Button from '../common/Button.jsx'
import Modal from '../common/Modal.jsx'

function ConfirmDialog({
  busy = false,
  description,
  error,
  onCancel,
  onConfirm,
  open,
  confirmLabel = 'Delete',
  title,
}) {
  return (
    <Modal
      description={description}
      footer={
        <>
          <Button disabled={busy} onClick={onCancel} variant="secondary">
            Cancel
          </Button>
          <Button
            loading={busy}
            onClick={onConfirm}
            variant="destructive"
          >
            {confirmLabel}
          </Button>
        </>
      }
      onClose={onCancel}
      open={open}
      title={title}
    >
      {error && (
        <p className="auth-error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  )
}

export default ConfirmDialog
