import { useEffect, useState, type FormEvent } from 'react'
import { updateConvocatoriaAdmision } from '../../api/convocatoriaAdmisionService'
import type { ConvocatoriaAdmisionDto, UpdateConvocatoriaRequest } from '../../api/convocatoriaAdmisionTypes'
import './EditConvocatoriaFechasModal.css'

interface ConvocatoriaDatosFormProps {
  convocatoria: ConvocatoriaAdmisionDto
  /** true cuando la evaluación ya se inició: los datos se ven pero no se pueden cambiar. */
  locked?: boolean
  onCancel: () => void
  onSuccess: (message: string) => void
}

const toDateInputValue = (value: string) => value.trim().split(/[ T]/)[0] ?? ''

/** Fechas, cupos y observaciones de una convocatoria. */
export const ConvocatoriaDatosForm = ({ convocatoria, locked = false, onCancel, onSuccess }: ConvocatoriaDatosFormProps) => {
  const [fechaInicio, setFechaInicio] = useState('')
  const [fechaFin, setFechaFin] = useState('')
  const [cupos, setCupos] = useState('')
  const [observaciones, setObservaciones] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    setFechaInicio(toDateInputValue(convocatoria.fechaInicio))
    setFechaFin(toDateInputValue(convocatoria.fechaFin))
    setCupos(String(convocatoria.cupos ?? ''))
    setObservaciones(convocatoria.observaciones ?? '')
    setError(null)
  }, [convocatoria])

  const initialFechaInicio = toDateInputValue(convocatoria.fechaInicio)
  const initialFechaFin = toDateInputValue(convocatoria.fechaFin)
  const initialCupos = String(convocatoria.cupos ?? '')
  const initialObservaciones = convocatoria.observaciones ?? ''
  const hasChanges =
    fechaInicio !== initialFechaInicio ||
    fechaFin !== initialFechaFin ||
    cupos.trim() !== initialCupos ||
    observaciones.trim() !== initialObservaciones.trim()
  const disabled = isSubmitting || locked

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError(null)

    if (!fechaInicio || !fechaFin) {
      setError('Las fechas de inicio y fin son obligatorias.')
      return
    }

    if (fechaFin < fechaInicio) {
      setError('La fecha de fin no puede ser anterior a la fecha de inicio.')
      return
    }

    const cuposNumero = Number(cupos)
    if (!Number.isInteger(cuposNumero) || cuposNumero < 1) {
      setError('Los cupos deben ser un número entero mayor o igual a 1.')
      return
    }

    // Solo se envía lo que cambió.
    const request: UpdateConvocatoriaRequest = {}
    if (fechaInicio !== initialFechaInicio) request.fechaInicio = fechaInicio
    if (fechaFin !== initialFechaFin) request.fechaFin = fechaFin
    if (cupos.trim() !== initialCupos) request.cupos = cuposNumero
    if (observaciones.trim() !== initialObservaciones.trim()) request.observaciones = observaciones.trim()

    if (Object.keys(request).length === 0) {
      setError('Modifique al menos un dato antes de guardar.')
      return
    }

    setIsSubmitting(true)
    try {
      await updateConvocatoriaAdmision(convocatoria.id, request)
      onSuccess('Convocatoria actualizada correctamente.')
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'No fue posible actualizar la convocatoria.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <div className="edit-convocatoria-fechas-modal__fields">
        <label>
          Fecha de inicio
          <input
            type="date"
            value={fechaInicio}
            onChange={(event) => setFechaInicio(event.target.value)}
            disabled={disabled}
          />
        </label>
        <label>
          Fecha de fin
          <input
            type="date"
            value={fechaFin}
            min={fechaInicio || undefined}
            onChange={(event) => setFechaFin(event.target.value)}
            disabled={disabled}
          />
        </label>
        <label>
          Cupos
          <input
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            value={cupos}
            onChange={(event) => setCupos(event.target.value)}
            disabled={disabled}
          />
        </label>
        <label className="edit-convocatoria-fechas-modal__field--wide">
          Observaciones
          <textarea
            rows={3}
            value={observaciones}
            onChange={(event) => setObservaciones(event.target.value)}
            disabled={disabled}
          />
        </label>
      </div>

      {locked ? (
        <p className="edit-convocatoria-fechas-modal__error" role="note">
          La evaluación ya se inició para al menos un aspirante: la convocatoria ya no se puede editar.
        </p>
      ) : null}
      {error ? <p className="edit-convocatoria-fechas-modal__error" role="alert">{error}</p> : null}

      <footer className="edit-convocatoria-fechas-modal__actions">
        <button type="button" className="edit-convocatoria-fechas-modal__cancel" onClick={onCancel} disabled={isSubmitting}>
          {locked ? 'Cerrar' : 'Cancelar'}
        </button>
        {locked ? null : (
          <button type="submit" disabled={isSubmitting || !hasChanges}>
            {isSubmitting ? 'Guardando...' : 'Guardar cambios'}
          </button>
        )}
      </footer>
    </form>
  )
}
