import { AlertTriangle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from './Button'
import { Field, inputClass } from './Field'
import { InlineError } from './Feedback'
import { Modal } from './Modal'

interface ConfirmDialogProps {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  danger?: boolean
  requireCode?: boolean
  confirmationText?: string
  loading?: boolean
  error?: string
  onClose: () => void
  onConfirm: (code: string) => void
}

export function ConfirmDialog({ open, title, description, confirmLabel = 'Confirmar', danger = false, requireCode = false, confirmationText = '', loading = false, error = '', onClose, onConfirm }: ConfirmDialogProps) {
  const [code, setCode] = useState('')
  const [confirmation, setConfirmation] = useState('')
  useEffect(() => { if (open) { setCode(''); setConfirmation('') } }, [open])
  const blocked = (requireCode && !code.trim()) || (confirmationText !== '' && confirmation !== confirmationText)
  return (
    <Modal open={open} title={title} description={description} onClose={onClose} closeDisabled={loading} size="small" footer={<><Button onClick={onClose} disabled={loading}>Cancelar</Button><Button variant={danger ? 'danger' : 'primary'} onClick={() => onConfirm(code)} disabled={blocked} loading={loading}>{confirmLabel}</Button></>}>
      <div className={danger ? 'confirm-warning danger' : 'confirm-warning'}><AlertTriangle size={20} aria-hidden="true" /><p>Revisa la operación antes de continuar. Esta acción puede modificar información de forma permanente.</p></div>
      {confirmationText ? <Field id="confirm-phrase" label={`Escribe «${confirmationText}» para confirmar`} required><input id="confirm-phrase" className={inputClass} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="off" /></Field> : null}
      {requireCode ? <Field id="confirm-master-code" label="Código maestro" required><input id="confirm-master-code" type="password" className={inputClass} value={code} onChange={(event) => setCode(event.target.value)} autoComplete="current-password" /></Field> : null}
      <InlineError message={error} />
    </Modal>
  )
}
