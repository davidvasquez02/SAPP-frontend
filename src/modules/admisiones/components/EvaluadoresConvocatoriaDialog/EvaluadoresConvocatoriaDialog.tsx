import { useEffect, useRef } from 'react'
import type { EvaluadorConvocatoriaDto } from '../../api/convocatoriaAdmisionTypes'
import EvaluadoresPanel, { type EvaluadoresManagement } from './EvaluadoresPanel'
import './EvaluadoresConvocatoriaDialog.css'

export type { EvaluadoresManagement }

interface EvaluadoresConvocatoriaDialogProps {
  open: boolean
  evaluadores: EvaluadorConvocatoriaDto[]
  loading: boolean
  error: string | null
  onClose: () => void
  onRetry: () => void
  management?: EvaluadoresManagement
}

const EvaluadoresConvocatoriaDialog = ({
  open,
  evaluadores,
  loading,
  error,
  onClose,
  onRetry,
  management,
}: EvaluadoresConvocatoriaDialogProps) => {
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return

    previousFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.requestAnimationFrame(() => previousFocusRef.current?.focus())
    }
  }, [open])

  if (!open) return null

  return (
    <div
      className="evaluadores-convocatoria-dialog__backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="evaluadores-convocatoria-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="evaluadores-convocatoria-title"
        aria-describedby="evaluadores-convocatoria-description"
      >
        <header className="evaluadores-convocatoria-dialog__header">
          <div>
            <p>Convocatoria de admisión</p>
            <h2 id="evaluadores-convocatoria-title">Evaluadores de la convocatoria</h2>
            <span id="evaluadores-convocatoria-description">
              {management
                ? 'Miembros del comité que evalúan esta convocatoria. El coordinador y el director de escuela son fijos.'
                : 'Consulta las personas asignadas para evaluar esta convocatoria.'}
            </span>
          </div>
          <button type="button" aria-label="Cerrar" autoFocus onClick={onClose}>×</button>
        </header>

        <EvaluadoresPanel
          evaluadores={evaluadores}
          loading={loading}
          error={error}
          onRetry={onRetry}
          management={management}
        />

        <footer>
          <button type="button" onClick={onClose}>Cerrar</button>
        </footer>
      </section>
    </div>
  )
}

export default EvaluadoresConvocatoriaDialog
