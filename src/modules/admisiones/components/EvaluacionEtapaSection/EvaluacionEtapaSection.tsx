import { useState } from 'react'
import type { EvaluacionAdmisionItem, EtapaEvaluacion } from '../../types/evaluacionAdmisionTypes'
import {
  getPromedioPuntajeReglas,
  getPromedioRangoLabel,
} from '../../utils/promedioPuntajeGuide'
import { limitarDecimales } from '../../utils/limitarDecimales'
import { esTotalCalculado, sumarAspectos } from '../../utils/totalesEvaluacion'
import './EvaluacionEtapaSection.css'

export type EvaluacionDraft = {
  puntajeAspirante?: number
  observaciones?: string
}

interface EvaluacionEtapaSectionProps {
  title: string
  etapa: EtapaEvaluacion
  items: EvaluacionAdmisionItem[]
  drafts: Record<number, EvaluacionDraft>
  errorsByRow: Record<number, string | null>
  modifiedByRow?: Record<number, boolean>
  isSavingBulk?: boolean
  onChangeDraft: (id: number, changes: EvaluacionDraft) => void
  onSaveBulk?: () => Promise<void>
  isReadOnly?: boolean
  showObservations?: boolean
  /** Columna de consideraciones (criterios). Solo es visual: los datos siguen llegando del servicio. */
  showConsideraciones?: boolean
}

const parseConsideraciones = (value: string): unknown => {
  const trimmed = value.trim()

  if (!(trimmed.startsWith('{') || trimmed.startsWith('['))) {
    return value
  }

  try {
    return JSON.parse(trimmed)
  } catch {
    return value
  }
}

const Consideraciones = ({ value, contentId }: { value: string; contentId: string }) => {
  const [isExpanded, setIsExpanded] = useState(false)
  const parsed = parseConsideraciones(value)

  const content = (() => {
    if (typeof parsed === 'string') {
      return <p className="evaluacion-etapa-section__consideraciones">{parsed}</p>
    }

    const renderValue = (entry: unknown): string => {
      if (entry === null) return 'null'
      if (typeof entry === 'string' || typeof entry === 'number' || typeof entry === 'boolean') return String(entry)
      try {
        return JSON.stringify(entry) ?? String(entry)
      } catch {
        return String(entry)
      }
    }

    if (Array.isArray(parsed)) {
      const promedioPuntajeReglas = getPromedioPuntajeReglas(parsed)
      if (promedioPuntajeReglas) {
        return (
          <div className="evaluacion-etapa-section__score-guide">
            <p className="evaluacion-etapa-section__score-guide-title">Promedio → puntos</p>
            <ul aria-label="Puntaje según promedio de pregrado">
              {promedioPuntajeReglas.map((regla) => (
                <li key={`${regla.promedioMin}-${regla.promedioMax}-${regla.puntos}`}>
                  <span>{getPromedioRangoLabel(regla)}</span>
                  <strong>{regla.puntos} pts</strong>
                </li>
              ))}
            </ul>
          </div>
        )
      }

      return (
        <ol className="evaluacion-etapa-section__criteria-list">
          {parsed.map((entry, index) => <li key={index}>{renderValue(entry)}</li>)}
        </ol>
      )
    }

    if (parsed && typeof parsed === 'object') {
      return (
        <dl className="evaluacion-etapa-section__criteria-list">
          {Object.entries(parsed).map(([key, entry]) => (
            <div key={key}><dt>{key}</dt><dd>{renderValue(entry)}</dd></div>
          ))}
        </dl>
      )
    }

    return <p className="evaluacion-etapa-section__consideraciones">{value}</p>
  })()

  return (
    <div className={`evaluacion-etapa-section__criteria${isExpanded ? ' evaluacion-etapa-section__criteria--expanded' : ''}`}>
      <button
        type="button"
        className="evaluacion-etapa-section__criteria-toggle"
        aria-expanded={isExpanded}
        aria-controls={contentId}
        onClick={() => setIsExpanded((current) => !current)}
      >
        {isExpanded ? 'Ocultar criterios' : 'Ver criterios'}
      </button>
      <div id={contentId} className="evaluacion-etapa-section__criteria-content">
        {content}
      </div>
    </div>
  )
}

const EvaluacionEtapaSection = ({
  title,
  etapa,
  items,
  drafts,
  errorsByRow,
  modifiedByRow = {},
  isSavingBulk = false,
  onChangeDraft,
  onSaveBulk,
  isReadOnly = false,
  showObservations = true,
  showConsideraciones = true,
}: EvaluacionEtapaSectionProps) => {
  const hasItems = items.length > 0
  // El total (hoja de vida, o el del evaluador en la entrevista) no se digita: se calcula con los demás aspectos y va al final.
  const aspectos = items.filter((item) => !esTotalCalculado(item))
  const totales = items.filter(esTotalCalculado)
  const totalCalculado = sumarAspectos(items, drafts)
  const hasChanges = Object.values(modifiedByRow).some(Boolean)
  const hasErrors = Object.entries(errorsByRow).some(
    ([id, errorMessage]) => modifiedByRow[Number(id)] && Boolean(errorMessage),
  )

  return (
    <section className="evaluacion-etapa-section" data-etapa={etapa}>
      <h2 className="evaluacion-etapa-section__title">{title}</h2>
      {!hasItems && (
        <p className="evaluacion-etapa-section__empty">
          No hay componentes de evaluación disponibles para esta etapa.
        </p>
      )}
      {hasItems && (
        <div className="evaluacion-etapa-section__table-wrapper sapp-table-shell">
          <table className="evaluacion-etapa-section__table sapp-table">
            <thead>
              <tr>
                <th>Aspecto</th>
                {showConsideraciones ? <th>Consideraciones</th> : null}
                <th className="evaluacion-etapa-section__th-max">Puntaje máx.</th>
                <th className="evaluacion-etapa-section__th-nota">Nota</th>
                {showObservations ? <th>Observaciones</th> : null}
              </tr>
            </thead>
            <tbody>
              {aspectos.map((item) => {
                const draft = drafts[item.id]
                const errorMessage = errorsByRow[item.id]
                const hasDraftScore = draft && Object.prototype.hasOwnProperty.call(draft, 'puntajeAspirante')
                const puntajeValue = hasDraftScore ? draft.puntajeAspirante ?? '' : item.puntajeAspirante ?? ''
                const observacionesValue = draft?.observaciones ?? item.observaciones ?? ''
                const isModified = Boolean(modifiedByRow[item.id])
                const noteId = `${etapa}-${item.id}-nota`
                const observationsId = `${etapa}-${item.id}-observaciones`
                const errorId = `${noteId}-error`
                const considerationsId = `${etapa}-${item.id}-consideraciones`

                return (
                  <tr key={item.id} className={isModified ? 'evaluacion-etapa-section__row--modified' : ''}>
                    <td data-label="Aspecto" className="evaluacion-etapa-section__aspecto">{item.aspecto}</td>
                    {showConsideraciones ? (
                      <td data-label="Consideraciones">
                        {item.consideraciones ? (
                          <Consideraciones value={item.consideraciones} contentId={considerationsId} />
                        ) : (
                          <span className="evaluacion-etapa-section__text-muted">-</span>
                        )}
                      </td>
                    ) : null}
                    <td data-label="Puntaje máximo" className="evaluacion-etapa-section__cell-max">{item.puntajeMax}</td>
                    <td className="evaluacion-etapa-section__cell-nota">
                      <div className="evaluacion-etapa-section__field evaluacion-etapa-section__nota-field">
                        <label htmlFor={noteId}>Nota</label>
                        <input
                          id={noteId}
                          className="evaluacion-etapa-section__input evaluacion-etapa-section__nota-input"
                          type="number"
                          min={0}
                          max={item.puntajeMax}
                          step="0.01"
                          inputMode="decimal"
                          aria-invalid={Boolean(errorMessage)}
                          aria-describedby={errorMessage ? errorId : undefined}
                          value={puntajeValue}
                          disabled={isReadOnly}
                          onWheel={(event) => event.currentTarget.blur()}
                          onChange={(event) => {
                            // Máximo dos decimales: una tercera cifra decimal no se acepta ni al escribir ni al pegar.
                            const value = limitarDecimales(event.target.value)
                            const parsed = value === '' ? undefined : Number(value)
                            onChangeDraft(item.id, { puntajeAspirante: parsed })
                          }}
                        />
                        {errorMessage && (
                          <span id={errorId} className="evaluacion-etapa-section__error">{errorMessage}</span>
                        )}
                      </div>
                    </td>
                    {showObservations ? (
                      <td data-label="Observaciones">
                        <label className="evaluacion-etapa-section__mobile-label" htmlFor={observationsId}>Observaciones</label>
                        <textarea
                          id={observationsId}
                          className="evaluacion-etapa-section__textarea"
                          rows={2}
                          value={observacionesValue}
                          disabled={isReadOnly}
                          onChange={(event) =>
                            onChangeDraft(item.id, { observaciones: event.target.value })
                          }
                        />
                      </td>
                    ) : null}
                  </tr>
                )
              })}
              {totales.map((total) => (
                <tr key={total.id} className="evaluacion-etapa-section__row--total">
                  <td data-label="Aspecto" className="evaluacion-etapa-section__aspecto">
                    <strong>Total</strong>
                    <span className="evaluacion-etapa-section__total-note">{total.aspecto}</span>
                  </td>
                  {showConsideraciones ? (
                    <td data-label="Consideraciones">
                      <span className="evaluacion-etapa-section__text-muted">Cálculo automático</span>
                    </td>
                  ) : null}
                  <td data-label="Puntaje máximo" className="evaluacion-etapa-section__cell-max">{total.puntajeMax}</td>
                  <td className="evaluacion-etapa-section__cell-nota">
                    <output className="evaluacion-etapa-section__total-value" aria-label={`Total de ${total.aspecto}`}>
                      {totalCalculado.toLocaleString('es-CO', { maximumFractionDigits: 2 })}
                    </output>
                  </td>
                  {showObservations ? <td data-label="Observaciones" /> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {hasItems && onSaveBulk && (
        <div className="evaluacion-etapa-section__footer">
          <button
            className="evaluacion-etapa-section__button"
            type="button"
            disabled={!hasChanges || hasErrors || isSavingBulk || isReadOnly}
            onClick={onSaveBulk}
          >
            {isSavingBulk ? 'Guardando...' : 'Guardar'}
          </button>
        </div>
      )}
    </section>
  )
}

export default EvaluacionEtapaSection
