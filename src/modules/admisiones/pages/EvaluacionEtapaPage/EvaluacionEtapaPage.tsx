import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { useOutletContext, useParams } from 'react-router-dom'
import { BackButton, ModuleLayout } from '../../../../components'
import { canManagePosgrados, isEvaluadorAdmision } from '../../../../auth/roleGuards'
import { useAuth } from '../../../../context/Auth'
import { getEstadoEntrevista } from '../../utils/estadoEntrevista'
import { base64ToBlob, downloadBase64File, openBase64InNewTab } from '../../../../shared/files/base64FileUtils'
import { excluirEvaluadorDeEntrevista, updateEvaluacionRegistroPuntaje } from '../../api/evaluacionAdmisionService'
import EvaluacionEtapaSection, {
  type EvaluacionDraft,
} from '../../components/EvaluacionEtapaSection/EvaluacionEtapaSection'
import type { EvaluacionAdmisionItem, EtapaEvaluacion } from '../../types/evaluacionAdmisionTypes'
import { groupByEvaluador } from '../../utils/groupByEvaluador'
import { esTotalCalculado, promediarTotales, sumarAspectos } from '../../utils/totalesEvaluacion'
import './EvaluacionEtapaPage.css'
import type { InscripcionDetalleOutletContext } from '../../../../pages/InscripcionAdmisionDetalle/InscripcionAdmisionDetallePage'
import { evaluacionCache, cargarHojaVidaDocumento } from './evaluacionPrefetchCache'
import { getEvaluacionAdmisionInfo } from '../../api/evaluacionAdmisionService'
import { clearEvaluationDrafts, getEvaluationDrafts, setEvaluationDrafts } from '../../utils/evaluacionDraftStore'

interface EvaluacionEtapaPageProps {
  title: string
  etapa: EtapaEvaluacion
  embedded?: boolean
}

interface HojaVidaPreviewDocument {
  base64: string
  mimeType: string
  filename: string
}

const ResponsiveInterviewGroup = ({ label, children }: { label: string; children: ReactNode }) => {
  const [isExpanded, setIsExpanded] = useState(true)
  const contentId = `entrevista-grupo-${useId()}`

  return (
    <section className={`evaluacion-etapa-page__group${isExpanded ? ' evaluacion-etapa-page__group--expanded' : ''}`}>
      <h2 className="evaluacion-etapa-page__group-title">{label}</h2>
      <button
        type="button"
        className="evaluacion-etapa-page__group-toggle"
        aria-expanded={isExpanded}
        aria-controls={contentId}
        onClick={() => setIsExpanded((current) => !current)}
      >
        <span>{label}</span>
        <span aria-hidden="true">▾</span>
      </button>
      <div id={contentId} className="evaluacion-etapa-page__group-content">
        {children}
      </div>
    </section>
  )
}

const buildValidationMessage = (
  puntajeAspirante: number | undefined,
  puntajeMax: number,
): string | null => {
  if (puntajeAspirante === undefined || Number.isNaN(puntajeAspirante)) {
    return 'Ingrese un número'
  }

  if (puntajeAspirante < 0) {
    return 'El puntaje no puede ser negativo'
  }

  if (Number(puntajeAspirante.toFixed(2)) !== puntajeAspirante) {
    return 'Ingrese un puntaje con máximo dos decimales'
  }

  if (puntajeAspirante > puntajeMax) {
    return 'No puede superar el puntaje máximo'
  }

  return null
}

const EvaluacionEtapaPage = ({ title, etapa, embedded = false }: EvaluacionEtapaPageProps) => {
  const { session } = useAuth()
  const { convocatoriaId, inscripcionId } = useParams()
  const { isEstadoFinal = false } = useOutletContext<InscripcionDetalleOutletContext>()
  const [items, setItems] = useState<EvaluacionAdmisionItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Record<number, EvaluacionDraft>>({})
  const [modifiedByRow, setModifiedByRow] = useState<Record<number, boolean>>({})
  const [errorsByRow, setErrorsByRow] = useState<Record<number, string | null>>({})
  const [savingBulk, setSavingBulk] = useState(false)
  const [saveMessage, setSaveMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const [exclusion, setExclusion] = useState<{ evaluadorId: number; motivo: string } | null>(null)
  const [guardandoExclusion, setGuardandoExclusion] = useState(false)
  const [pdfViewerUrl, setPdfViewerUrl] = useState<string | null>(null)
  const [isPdfPreviewExpanded, setIsPdfPreviewExpanded] = useState(false)
  const [hojaVidaPreviewDoc, setHojaVidaPreviewDoc] = useState<HojaVidaPreviewDocument | null>(null)
  const [hojaVidaDocStatus, setHojaVidaDocStatus] = useState<'idle' | 'loading' | 'ready' | 'missing' | 'error'>('idle')
  const [hojaVidaDocMessage, setHojaVidaDocMessage] = useState<string | null>(null)
  const isEntrevista = etapa === 'ENTREVISTA'
  const isHojaDeVida = etapa === 'HOJA_DE_VIDA'
  const inscripcionIdNumber = useMemo(
    () => (inscripcionId ? Number(inscripcionId) : NaN),
    [inscripcionId],
  )
  const roles = useMemo(() => (session?.kind === 'SAPP' ? session.user.roles : []), [session])
  const puedeGestionarEvaluadores = canManagePosgrados(roles)
  const isEvaluadorOnly = isEvaluadorAdmision(roles) && !puedeGestionarEvaluadores

  const usuarioId = session?.user.id

  const belongsToCurrentUser = useCallback(
    (item: EvaluacionAdmisionItem) =>
      usuarioId != null && item.evaluadorId === usuarioId,
    [usuarioId],
  )

  const shouldIncludeByProfesor = useCallback((item: EvaluacionAdmisionItem) => {
    if (!isEvaluadorOnly || !isEntrevista) {
      return true
    }

    return belongsToCurrentUser(item)
  }, [belongsToCurrentUser, isEntrevista, isEvaluadorOnly])

  const loadEvaluacion = useCallback(async () => {
    if (!inscripcionId || Number.isNaN(inscripcionIdNumber)) {
      setError('Inscripción inválida.')
      setLoading(false)
      return
    }

    const cacheKey = `${inscripcionIdNumber}-${etapa}`
    const restoreDrafts = (loadedItems: EvaluacionAdmisionItem[]) => {
      const savedDrafts = { ...getEvaluationDrafts(inscripcionIdNumber, etapa) }
      const excluidos = new Set(loadedItems.filter(item => item.motivoExclusion).map(item => item.evaluadorId))
      if (excluidos.size > 0) {
        loadedItems.forEach(item => {
          if (excluidos.has(item.evaluadorId)) delete savedDrafts[item.id]
        })
        setEvaluationDrafts(inscripcionIdNumber, etapa, savedDrafts)
      }
      setDrafts(savedDrafts)
      setModifiedByRow(Object.fromEntries(loadedItems.map((item) => [item.id, Boolean(savedDrafts[item.id])])))
      setErrorsByRow(Object.fromEntries(loadedItems.map((item) => {
        const saved = savedDrafts[item.id]
        return [item.id, saved && Object.prototype.hasOwnProperty.call(saved, 'puntajeAspirante')
          ? buildValidationMessage(saved.puntajeAspirante, item.puntajeMax)
          : null]
      })))
    }
    const cachedItems = evaluacionCache.get(cacheKey)
    if (cachedItems && !isEvaluadorOnly) {
      const visibleItems = cachedItems.filter(shouldIncludeByProfesor)
      setItems(visibleItems)
      restoreDrafts(visibleItems)
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    try {
      const data = await getEvaluacionAdmisionInfo(inscripcionIdNumber, etapa)
      evaluacionCache.set(cacheKey, data)
      const visibleItems = data.filter(shouldIncludeByProfesor)
      setItems(visibleItems)
      restoreDrafts(visibleItems)
    } catch (errorResponse) {
      const message =
        errorResponse instanceof Error
          ? errorResponse.message
          : 'No fue posible cargar la evaluación.'
      setError(message)
    } finally {
      setLoading(false)
    }
  }, [etapa, inscripcionId, inscripcionIdNumber, shouldIncludeByProfesor, isEvaluadorOnly])

  useEffect(() => {
    void loadEvaluacion()
  }, [loadEvaluacion])

  useEffect(() => {
    if (!isHojaDeVida) {
      return
    }

    let active = true

    const loadHojaVidaDoc = async () => {
      if (Number.isNaN(inscripcionIdNumber)) {
        setHojaVidaDocStatus('error')
        setHojaVidaDocMessage('Inscripción inválida para cargar documento de hoja de vida.')
        return
      }

      setHojaVidaDocStatus('loading')
      setHojaVidaDocMessage(null)
      setHojaVidaPreviewDoc(null)

      try {
        const resolvedDoc = await cargarHojaVidaDocumento(inscripcionIdNumber)
        if (!active) return
        if (!resolvedDoc) {
          setHojaVidaDocStatus('missing')
          setHojaVidaDocMessage('No se encontró documento de hoja de vida para previsualizar.')
          return
        }

        setHojaVidaPreviewDoc(resolvedDoc)
        setHojaVidaDocStatus('ready')
      } catch (errorResponse) {
        if (!active) return
        setHojaVidaDocStatus('error')
        setHojaVidaDocMessage(
          errorResponse instanceof Error
            ? errorResponse.message
            : 'No fue posible cargar el documento de hoja de vida.',
        )
      }
    }

    loadHojaVidaDoc()
    return () => { active = false }
  }, [inscripcionIdNumber, isHojaDeVida])

  useEffect(() => {
    if (!hojaVidaPreviewDoc) {
      setPdfViewerUrl(null)
      return
    }

    const blob = base64ToBlob(hojaVidaPreviewDoc.base64, hojaVidaPreviewDoc.mimeType)
    const url = URL.createObjectURL(blob)
    setPdfViewerUrl(url)

    return () => URL.revokeObjectURL(url)
  }, [hojaVidaPreviewDoc])

  const hasUnsavedChanges = useMemo(
    () => Object.values(modifiedByRow).some(Boolean),
    [modifiedByRow],
  )

  useEffect(() => {
    if (!hasUnsavedChanges) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [hasUnsavedChanges])

  const normalizeObservaciones = (value: string | null | undefined): string | null => {
    if (!value) return null
    const trimmed = value.trim()
    return trimmed.length > 0 ? trimmed : null
  }

  const isDraftModified = (item: EvaluacionAdmisionItem, draft: EvaluacionDraft): boolean => {
    const hasDraftScore = Object.prototype.hasOwnProperty.call(draft, 'puntajeAspirante')
    const puntajeFromDraft = hasDraftScore ? draft.puntajeAspirante : item.puntajeAspirante
    const observacionesFromDraft = draft.observaciones ?? item.observaciones ?? ''
    return (
      puntajeFromDraft !== item.puntajeAspirante ||
      (!isHojaDeVida &&
        normalizeObservaciones(observacionesFromDraft) !== normalizeObservaciones(item.observaciones))
    )
  }

  const handleChangeDraft = (id: number, changes: EvaluacionDraft) => {
    const item = items.find((current) => current.id === id)
    if (!item || (isEntrevista && !belongsToCurrentUser(item))) return

    setDrafts((prev) => {
      const nextDraft = {
        ...prev[id],
        ...changes,
      }
      const modified = isDraftModified(item, nextDraft)

      setModifiedByRow((prevModified) => ({
        ...prevModified,
        [id]: modified,
      }))

      const nextDrafts = {
        ...prev,
        [id]: nextDraft,
      }
      if (!modified) delete nextDrafts[id]
      setEvaluationDrafts(inscripcionIdNumber, etapa, nextDrafts)
      return nextDrafts
    })

    if (Object.prototype.hasOwnProperty.call(changes, 'puntajeAspirante')) {
      const puntajeForValidation = changes.puntajeAspirante
      const validation = buildValidationMessage(puntajeForValidation, item.puntajeMax)
      setErrorsByRow((prev) => ({
        ...prev,
        [id]: validation,
      }))
    }
  }

  const handleSaveBulk = async () => {
    const changedItems = items.filter(
      (item) => modifiedByRow[item.id] && (!isEntrevista || belongsToCurrentUser(item)),
    )
    if (changedItems.length === 0) return

    const hasValidationErrors = changedItems.some((item) => {
      const draft = drafts[item.id]
      const score = Object.prototype.hasOwnProperty.call(draft ?? {}, 'puntajeAspirante')
        ? draft?.puntajeAspirante
        : item.puntajeAspirante ?? undefined
      return buildValidationMessage(score, item.puntajeMax) !== null
    })
    if (hasValidationErrors) {
      window.alert('Hay filas con errores de validación. Revise los puntajes antes de actualizar.')
      return
    }

    const payload = changedItems.map((item) => {
      const draft = drafts[item.id]
      return {
        id: item.id,
        puntajeAspirante: draft?.puntajeAspirante ?? item.puntajeAspirante,
        observaciones: isHojaDeVida
          ? null
          : normalizeObservaciones(draft?.observaciones ?? item.observaciones ?? ''),
      }
    })

    setSavingBulk(true)
    setSaveMessage(null)
    try {
      await updateEvaluacionRegistroPuntaje(payload)
      clearEvaluationDrafts(inscripcionIdNumber, etapa)
      evaluacionCache.delete(`${inscripcionIdNumber}-${etapa}`)
      await loadEvaluacion()
      setSaveMessage({ kind: 'success', text: 'Calificación guardada correctamente.' })
    } catch (errorResponse) {
      const message =
        errorResponse instanceof Error ? errorResponse.message : 'No fue posible actualizar.'
      setSaveMessage({ kind: 'error', text: message })
    } finally {
      setSavingBulk(false)
    }
  }

  const entrevistaItems = useMemo(
    () => items.filter((item) => item.etapaEvaluacion === 'ENTREVISTA'),
    [items],
  )
  const resumenEntrevista = useMemo(
    () => entrevistaItems.find((item) => item.codigo === 'ENTREV'),
    [entrevistaItems],
  )
  const itemsSinResumen = useMemo(
    () => entrevistaItems.filter((item) => item.codigo !== 'ENTREV'),
    [entrevistaItems],
  )
  const gruposEntrevista = useMemo(
    () => groupByEvaluador(itemsSinResumen).sort((a, b) =>
      Number(b.items.every(belongsToCurrentUser)) - Number(a.items.every(belongsToCurrentUser)),
    ),
    [itemsSinResumen, belongsToCurrentUser],
  )

  // Promedio de los totales de cada evaluador, calculado con lo que se ve (incluidos los cambios sin guardar). Al guardar,
  // el backend recalcula el mismo valor.
  const totalEntrevista = useMemo(
    () => promediarTotales(gruposEntrevista
      .filter(grupo => !grupo.items.some(item => item.motivoExclusion))
      .map(grupo => sumarAspectos(grupo.items, drafts))),
    [gruposEntrevista, drafts],
  )

  const confirmarExclusion = async () => {
    if (!exclusion?.motivo.trim() || guardandoExclusion) return
    setGuardandoExclusion(true)
    setSaveMessage(null)
    try {
      await excluirEvaluadorDeEntrevista(inscripcionIdNumber, exclusion.evaluadorId, exclusion.motivo.trim())
      evaluacionCache.delete(`${inscripcionIdNumber}-${etapa}`)
      setExclusion(null)
      await loadEvaluacion()
      setSaveMessage({ kind: 'success', text: 'Evaluador excluido del cálculo de la entrevista.' })
    } catch (error) {
      setSaveMessage({ kind: 'error', text: error instanceof Error ? error.message : 'No fue posible excluir al evaluador.' })
    } finally {
      setGuardandoExclusion(false)
    }
  }

  const content = (
    <section
      className={`evaluacion-etapa-page${embedded ? ' evaluacion-etapa-page--embedded' : ''}`}
    >
      {!embedded ? (
        <>
          <BackButton to={`/admisiones/convocatoria/${convocatoriaId}/inscripcion/${inscripcionId}`}>
            Volver a inscripción
          </BackButton>
          <div className="evaluacion-etapa-page__header">
            <h1 className="evaluacion-etapa-page__title">{title}</h1>
          </div>
        </>
      ) : null}

      {loading && <p className="evaluacion-etapa-page__status">Cargando evaluación...</p>}
      {!loading && !error && isEntrevista && isEvaluadorOnly && usuarioId != null && (
        <p className="evaluacion-etapa-page__status" role="status">
          <strong>Tu entrevista: {getEstadoEntrevista(items, usuarioId).label}</strong>
          {getEstadoEntrevista(items, usuarioId).total > 0 &&
            ` · ${getEstadoEntrevista(items, usuarioId).completos} de ${getEstadoEntrevista(items, usuarioId).total} registros calificados`}
          {hasUnsavedChanges ? ' · Tienes cambios sin guardar.' : ''}
        </p>
      )}
      {!loading && error && (
        <p className="evaluacion-etapa-page__status evaluacion-etapa-page__status--error">
          {error}
        </p>
      )}

      {!loading && !error && !isEntrevista && (
        <div
          className={`evaluacion-etapa-page__content-grid ${
            isHojaDeVida ? 'evaluacion-etapa-page__content-grid--hoja-vida' : ''
          }`}
        >
          <div className="evaluacion-etapa-page__main-panel">
            {saveMessage ? <p role="status" className={`evaluacion-etapa-page__save-message evaluacion-etapa-page__save-message--${saveMessage.kind}`}>{saveMessage.text}</p> : null}
            <EvaluacionEtapaSection
              title={`Componentes de ${title.toLowerCase()}`}
              etapa={etapa}
              items={items}
              drafts={drafts}
              errorsByRow={errorsByRow}
              modifiedByRow={modifiedByRow}
              isSavingBulk={savingBulk}
              onChangeDraft={handleChangeDraft}
              onSaveBulk={handleSaveBulk}
              isReadOnly={isEstadoFinal}
              showObservations={!isHojaDeVida}
              showConsideraciones={isHojaDeVida}
            />
          </div>
          {isHojaDeVida && (
            <aside className="evaluacion-etapa-page__pdf-panel" aria-label="Documento hoja de vida">
              <div className="evaluacion-etapa-page__pdf-toolbar">
                <h3 className="evaluacion-etapa-page__pdf-title">Hoja de vida (PDF)</h3>
                <div className="evaluacion-etapa-page__pdf-actions">
                  <button
                    type="button"
                    className="sapp-document-action evaluacion-etapa-page__pdf-action"
                    disabled={!hojaVidaPreviewDoc}
                    onClick={() => {
                      if (!hojaVidaPreviewDoc) return
                      openBase64InNewTab(
                        hojaVidaPreviewDoc.base64,
                        hojaVidaPreviewDoc.mimeType,
                        hojaVidaPreviewDoc.filename,
                      )
                    }}
                  >
                    Abrir PDF
                  </button>
                  <button
                    type="button"
                    className="sapp-document-action evaluacion-etapa-page__pdf-action"
                    disabled={!hojaVidaPreviewDoc}
                    onClick={() => {
                      if (!hojaVidaPreviewDoc) return
                      downloadBase64File(
                        hojaVidaPreviewDoc.base64,
                        hojaVidaPreviewDoc.mimeType,
                        hojaVidaPreviewDoc.filename,
                      )
                    }}
                  >
                    Descargar
                  </button>
                </div>
              </div>
              {hojaVidaDocStatus === 'loading' && (
                <p className="evaluacion-etapa-page__pdf-message">Cargando documento...</p>
              )}
              {hojaVidaDocStatus === 'missing' && (
                <p className="evaluacion-etapa-page__pdf-message">{hojaVidaDocMessage}</p>
              )}
              {hojaVidaDocStatus === 'error' && (
                <p className="evaluacion-etapa-page__pdf-message evaluacion-etapa-page__pdf-message--error">
                  {hojaVidaDocMessage || 'No fue posible cargar el documento.'}
                </p>
              )}
              {hojaVidaDocStatus === 'ready' && pdfViewerUrl && (
                <div className={`evaluacion-etapa-page__pdf-preview${isPdfPreviewExpanded ? ' evaluacion-etapa-page__pdf-preview--expanded' : ''}`}>
                  <button
                    type="button"
                    className="evaluacion-etapa-page__pdf-preview-toggle"
                    aria-expanded={isPdfPreviewExpanded}
                    aria-controls="hoja-vida-pdf-preview"
                    onClick={() => setIsPdfPreviewExpanded((current) => !current)}
                  >
                    {isPdfPreviewExpanded ? 'Ocultar previsualización' : 'Mostrar previsualización'}
                  </button>
                  <div id="hoja-vida-pdf-preview" className="evaluacion-etapa-page__pdf-preview-content">
                  <iframe src={pdfViewerUrl} title="Previsualización de hoja de vida" className="evaluacion-etapa-page__pdf-viewer" />
                  </div>
                </div>
              )}
            </aside>
          )}
        </div>
      )}
      {!loading && !error && isEntrevista && entrevistaItems.length === 0 && (
        <p className="evaluacion-etapa-page__status">
          {isEvaluadorOnly
            ? 'No tienes aspectos asignados para esta entrevista.'
            : 'No hay evaluaciones de entrevista.'}
        </p>
      )}
      {!loading && !error && isEntrevista && entrevistaItems.length > 0 && (
        <div className="evaluacion-etapa-page__groups">
          {saveMessage ? <p role="status" className={`evaluacion-etapa-page__save-message evaluacion-etapa-page__save-message--${saveMessage.kind}`}>{saveMessage.text}</p> : null}
          {gruposEntrevista.map((grupo) => {
            const evaluadorId = grupo.items[0].evaluadorId
            const motivoExclusion = grupo.items.find(item => item.motivoExclusion)?.motivoExclusion
            const pendiente = grupo.items.some(item => !esTotalCalculado(item) && !item.fechaRegistro && item.puntajeAspirante == null)
            const puedeExcluir = puedeGestionarEvaluadores && !isEstadoFinal && evaluadorId != null && !motivoExclusion && pendiente
            return (
            <ResponsiveInterviewGroup key={grupo.evaluadorKey} label={grupo.evaluadorLabel}>
              {motivoExclusion && <p className="evaluacion-etapa-page__status">Excluido de la entrevista. Motivo: {motivoExclusion}</p>}
              {puedeExcluir && (exclusion && exclusion.evaluadorId === evaluadorId ? (
                <form className="evaluacion-etapa-page__exclusion" onSubmit={event => {
                  event.preventDefault()
                  void confirmarExclusion()
                }}>
                  <label>
                    Motivo de exclusión
                    <textarea value={exclusion.motivo} maxLength={1000} required
                      onChange={event => setExclusion({ evaluadorId, motivo: event.target.value })} />
                  </label>
                  <div className="evaluacion-etapa-page__exclusion-actions">
                    <button className="evaluacion-etapa-page__exclusion-button" type="button"
                      disabled={guardandoExclusion} onClick={() => setExclusion(null)}>
                      Cancelar
                    </button>
                    <button className="evaluacion-etapa-page__exclusion-button evaluacion-etapa-page__exclusion-button--primary"
                      type="submit" disabled={!exclusion.motivo.trim() || guardandoExclusion}>
                      Confirmar exclusión
                    </button>
                  </div>
                </form>
              ) : (
                <div className="evaluacion-etapa-page__exclusion-toolbar">
                  <button className="evaluacion-etapa-page__exclusion-button" type="button"
                    disabled={guardandoExclusion} onClick={() => setExclusion({ evaluadorId, motivo: '' })}>
                    Excluir evaluador
                  </button>
                </div>
              ))}
              <EvaluacionEtapaSection
                title="Componentes evaluados"
                etapa={etapa}
                items={grupo.items}
                drafts={drafts}
                errorsByRow={errorsByRow}
                modifiedByRow={modifiedByRow}
                isSavingBulk={savingBulk}
                onChangeDraft={handleChangeDraft}
                onSaveBulk={grupo.items.every(belongsToCurrentUser) ? handleSaveBulk : undefined}
                isReadOnly={Boolean(motivoExclusion) || isEstadoFinal || !grupo.items.every(belongsToCurrentUser)}
                showConsideraciones={false}
              />
            </ResponsiveInterviewGroup>
            )
          })}
          {resumenEntrevista && (
            <section className="evaluacion-etapa-page__summary evaluacion-etapa-page__summary--total" aria-labelledby="total-entrevista-title">
              <h2 id="total-entrevista-title" className="evaluacion-etapa-page__summary-title">Total entrevista</h2>
              <div className="evaluacion-etapa-page__summary-grid">
                <div>
                  <p className="evaluacion-etapa-page__summary-label">Puntaje (promedio de los evaluadores)</p>
                  <output className="evaluacion-etapa-page__summary-value evaluacion-etapa-page__summary-value--total">
                    {totalEntrevista.toLocaleString('es-CO', { maximumFractionDigits: 2 })}
                  </output>
                </div>
                <div>
                  <p className="evaluacion-etapa-page__summary-label">Puntaje máximo</p>
                  <p className="evaluacion-etapa-page__summary-value">{resumenEntrevista.puntajeMax}</p>
                </div>
                <div>
                  <p className="evaluacion-etapa-page__summary-label">Cómo se calcula</p>
                  <p className="evaluacion-etapa-page__summary-value">
                    {resumenEntrevista.consideraciones || 'Promedio de los totales de cada evaluador.'}
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      )}
    </section>
  )

  if (embedded) {
    return content
  }

  return <ModuleLayout title="Admisiones">{content}</ModuleLayout>
}

export default EvaluacionEtapaPage
