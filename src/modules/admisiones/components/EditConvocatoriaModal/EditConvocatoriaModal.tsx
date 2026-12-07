import { useState } from 'react'
import type { ConvocatoriaAdmisionDto, EvaluadorConvocatoriaDto } from '../../api/convocatoriaAdmisionTypes'
import { ConvocatoriaDatosForm } from '../EditConvocatoriaFechasModal/ConvocatoriaDatosForm'
import EvaluadoresPanel, { type EvaluadoresManagement } from '../EvaluadoresConvocatoriaDialog/EvaluadoresPanel'
import './EditConvocatoriaModal.css'

type Seccion = 'datos' | 'evaluadores'

interface EditConvocatoriaModalProps {
  open: boolean
  convocatoria: ConvocatoriaAdmisionDto | null
  evaluadores: EvaluadorConvocatoriaDto[]
  evaluadoresLoading: boolean
  evaluadoresError: string | null
  onRetryEvaluadores: () => void
  management: EvaluadoresManagement
  onClose: () => void
  /** Se guardaron las fechas, los cupos o las observaciones. Los cambios de evaluadores se aplican al instante. */
  onSaved: (message: string) => void
}

/** Edición de una convocatoria: sus datos y los miembros del comité, mientras no se haya iniciado la evaluación. */
export const EditConvocatoriaModal = ({ open, convocatoria, ...resto }: EditConvocatoriaModalProps) => {
  if (!open || !convocatoria) return null
  // El contenido se monta solo mientras está abierto: cada vez que se abre empieza en la pestaña de datos.
  return <EditConvocatoriaContenido convocatoria={convocatoria} {...resto} />
}

type EditConvocatoriaContenidoProps = Omit<EditConvocatoriaModalProps, 'open' | 'convocatoria'> & {
  convocatoria: ConvocatoriaAdmisionDto
}

const EditConvocatoriaContenido = ({
  convocatoria,
  evaluadores,
  evaluadoresLoading,
  evaluadoresError,
  onRetryEvaluadores,
  management,
  onClose,
  onSaved,
}: EditConvocatoriaContenidoProps) => {
  const [seccion, setSeccion] = useState<Seccion>('datos')

  const bloqueada = convocatoria.editable === false

  return (
    <div className="edit-convocatoria-modal__backdrop" role="presentation">
      <section
        className="edit-convocatoria-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-convocatoria-modal-title"
      >
        <header className="edit-convocatoria-modal__header">
          <div>
            <h2 id="edit-convocatoria-modal-title">Editar convocatoria</h2>
            <p>{convocatoria.programa} · {convocatoria.periodo}</p>
          </div>
          <button type="button" aria-label="Cerrar" onClick={onClose}>×</button>
        </header>

        <div className="edit-convocatoria-modal__tabs" role="tablist" aria-label="Secciones de la convocatoria">
          <button
            type="button"
            role="tab"
            id="edit-convocatoria-tab-datos"
            aria-selected={seccion === 'datos'}
            aria-controls="edit-convocatoria-panel-datos"
            onClick={() => setSeccion('datos')}
          >
            Datos
          </button>
          <button
            type="button"
            role="tab"
            id="edit-convocatoria-tab-evaluadores"
            aria-selected={seccion === 'evaluadores'}
            aria-controls="edit-convocatoria-panel-evaluadores"
            onClick={() => setSeccion('evaluadores')}
          >
            Evaluadores
          </button>
        </div>

        {/* Los dos paneles quedan montados: al cambiar de pestaña no se pierde lo escrito en los datos. */}
        <div
          role="tabpanel"
          id="edit-convocatoria-panel-datos"
          aria-labelledby="edit-convocatoria-tab-datos"
          hidden={seccion !== 'datos'}
        >
          <ConvocatoriaDatosForm convocatoria={convocatoria} locked={bloqueada} onCancel={onClose} onSuccess={onSaved} />
        </div>

        <div
          role="tabpanel"
          id="edit-convocatoria-panel-evaluadores"
          aria-labelledby="edit-convocatoria-tab-evaluadores"
          hidden={seccion !== 'evaluadores'}
        >
          <EvaluadoresPanel
            evaluadores={evaluadores}
            loading={evaluadoresLoading}
            error={evaluadoresError}
            onRetry={onRetryEvaluadores}
            management={management}
          />
          <footer className="edit-convocatoria-modal__footer">
            <button type="button" onClick={onClose}>Cerrar</button>
          </footer>
        </div>
      </section>
    </div>
  )
}
