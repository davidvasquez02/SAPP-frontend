import type { ConvocatoriaAdmisionDto } from '../../api/convocatoriaAdmisionTypes'
import { ConvocatoriaDatosForm } from './ConvocatoriaDatosForm'
import './EditConvocatoriaFechasModal.css'

interface EditConvocatoriaFechasModalProps {
  convocatoria: ConvocatoriaAdmisionDto | null
  onClose: () => void
  onSuccess: (message: string) => void
}

export const EditConvocatoriaFechasModal = ({
  convocatoria,
  onClose,
  onSuccess,
}: EditConvocatoriaFechasModalProps) => {
  if (!convocatoria) return null

  return (
    <div className="edit-convocatoria-fechas-modal__backdrop" role="presentation">
      <section
        className="edit-convocatoria-fechas-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-convocatoria-fechas-title"
      >
        <header className="edit-convocatoria-fechas-modal__header">
          <div>
            <h2 id="edit-convocatoria-fechas-title">Editar convocatoria</h2>
            <p>{convocatoria.programa} · {convocatoria.periodo}</p>
          </div>
          <button type="button" aria-label="Cerrar" onClick={onClose}>×</button>
        </header>

        <ConvocatoriaDatosForm convocatoria={convocatoria} onCancel={onClose} onSuccess={onSuccess} />
      </section>
    </div>
  )
}
