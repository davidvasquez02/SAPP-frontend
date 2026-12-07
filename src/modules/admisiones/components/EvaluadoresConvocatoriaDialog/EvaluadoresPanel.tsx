import { useState } from 'react'
import type { DocenteEvaluadorOption, EvaluadorConvocatoriaDto } from '../../api/convocatoriaAdmisionTypes'
import './EvaluadoresConvocatoriaDialog.css'

/** Gestión de los miembros del comité: solo se ofrece mientras la evaluación no se haya iniciado. */
export interface EvaluadoresManagement {
  /** false cuando la evaluación ya se inició: solo se muestra el aviso. */
  editable: boolean
  candidatos: DocenteEvaluadorOption[]
  candidatosLoading: boolean
  candidatosError: string | null
  busy: boolean
  actionError: string | null
  onAdd: (uuid: string) => void
  onRemove: (asignacionId: number) => void
}

interface EvaluadoresPanelProps {
  evaluadores: EvaluadorConvocatoriaDto[]
  loading: boolean
  error: string | null
  onRetry: () => void
  management?: EvaluadoresManagement
}

/** Lista de evaluadores de una convocatoria y, si se puede, agregar o quitar miembros del comité. */
const EvaluadoresPanel = ({ evaluadores, loading, error, onRetry, management }: EvaluadoresPanelProps) => {
  const [selectedUuid, setSelectedUuid] = useState('')
  const [confirmingId, setConfirmingId] = useState<number | null>(null)

  const canEdit = management?.editable === true
  // Se ofrecen los docentes que todavía no están en el comité (el servidor también rechaza duplicados).
  const nombresAsignados = new Set(evaluadores.map((evaluador) => evaluador.evaluador.trim()))
  const disponibles = (management?.candidatos ?? []).filter((docente) => !nombresAsignados.has(docente.nombre))

  return (
    <div className="evaluadores-convocatoria-dialog__content" aria-live="polite">
      {loading ? <p role="status">Consultando evaluadores…</p> : null}

      {!loading && error ? (
        <div className="evaluadores-convocatoria-dialog__error" role="alert">
          <p>{error}</p>
          <button type="button" onClick={onRetry}>Reintentar</button>
        </div>
      ) : null}

      {!loading && !error && evaluadores.length === 0 ? (
        <p className="evaluadores-convocatoria-dialog__empty">
          No hay evaluadores registrados para esta convocatoria.
        </p>
      ) : null}

      {!loading && !error && evaluadores.length > 0 ? (
        <>
          <p className="evaluadores-convocatoria-dialog__count">
            {evaluadores.length} evaluador{evaluadores.length === 1 ? '' : 'es'} asignado{evaluadores.length === 1 ? '' : 's'}
          </p>
          <ul className="evaluadores-convocatoria-dialog__list">
            {evaluadores.map((evaluador) => (
              <li key={evaluador.id}>
                <div className="evaluadores-convocatoria-dialog__person">
                  <strong>{evaluador.evaluador.trim() || 'Nombre no disponible'}</strong>
                  <span>{evaluador.programa || 'Programa no disponible'}</span>
                  {evaluador.fijo ? <em className="evaluadores-convocatoria-dialog__tag">Miembro fijo</em> : null}
                </div>
                {canEdit && !evaluador.fijo ? (
                  confirmingId === evaluador.id ? (
                    <div className="evaluadores-convocatoria-dialog__confirm" role="group" aria-label="Confirmar">
                      <button
                        type="button"
                        className="evaluadores-convocatoria-dialog__danger"
                        disabled={management?.busy}
                        onClick={() => {
                          setConfirmingId(null)
                          management?.onRemove(evaluador.id)
                        }}
                      >
                        Quitar
                      </button>
                      <button type="button" disabled={management?.busy} onClick={() => setConfirmingId(null)}>
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="evaluadores-convocatoria-dialog__remove"
                      disabled={management?.busy}
                      onClick={() => setConfirmingId(evaluador.id)}
                      aria-label={`Quitar a ${evaluador.evaluador.trim()}`}
                    >
                      Quitar
                    </button>
                  )
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {management && !management.editable ? (
        <p className="evaluadores-convocatoria-dialog__locked" role="note">
          La evaluación ya se inició para al menos un aspirante: los evaluadores ya no se pueden modificar.
        </p>
      ) : null}

      {canEdit ? (
        <form
          className="evaluadores-convocatoria-dialog__add"
          onSubmit={(event) => {
            event.preventDefault()
            if (!selectedUuid) return
            management?.onAdd(selectedUuid)
            setSelectedUuid('')
          }}
        >
          <label htmlFor="evaluadores-convocatoria-docente">Agregar docente al comité</label>
          <div className="evaluadores-convocatoria-dialog__add-row">
            <select
              id="evaluadores-convocatoria-docente"
              value={selectedUuid}
              disabled={management?.busy || management?.candidatosLoading}
              onChange={(event) => setSelectedUuid(event.target.value)}
            >
              <option value="">
                {management?.candidatosLoading ? 'Cargando docentes…' : 'Seleccione un docente'}
              </option>
              {disponibles.map((docente) => (
                <option key={docente.uuid} value={docente.uuid}>
                  {docente.nombre}
                </option>
              ))}
            </select>
            <button type="submit" disabled={!selectedUuid || management?.busy}>
              {management?.busy ? 'Guardando…' : 'Agregar'}
            </button>
          </div>
          {management?.candidatosError ? (
            <p className="evaluadores-convocatoria-dialog__field-error" role="alert">{management.candidatosError}</p>
          ) : null}
        </form>
      ) : null}

      {management?.actionError ? (
        <p className="evaluadores-convocatoria-dialog__field-error" role="alert">{management.actionError}</p>
      ) : null}
    </div>
  )
}

export default EvaluadoresPanel
