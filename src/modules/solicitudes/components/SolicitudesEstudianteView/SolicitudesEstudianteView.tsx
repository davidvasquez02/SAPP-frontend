import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../../../context/Auth'
import { BackButton } from '../../../../components'
import { FileSelectButton } from '../../../../components/FileSelectButton/FileSelectButton'
import { uploadDocument } from '../../../../api/documentUploadService'
import { fileToBase64 } from '../../../../utils/fileToBase64'
import { sha256Hex } from '../../../../utils/sha256'
import { HttpError } from '../../../../shared/http/httpClient'
import { isPdfFile, PDF_FILE_ACCEPT } from '../../../../shared/files/pdfFile'
import SolicitudEstudianteForm, {
  type SolicitudEstudianteInitialValues,
  type SolicitudEstudiantePayload,
} from '../SolicitudEstudianteForm/SolicitudEstudianteForm'
import SolicitudesTable from '../SolicitudesTable/SolicitudesTable'
import {
  createSolicitudAcademica,
  getSolicitudesAcademicasByEstudiante,
  previsualizarSolicitudCredito,
} from '../../api/solicitudesAcademicasService'
import { getTiposSolicitud } from '../../api/tipoSolicitudService'
import { getEstadosSolicitudCatalog } from '../../api/estadoSolicitudService'
import type { SolicitudEstudianteRowDto, SolicitudTableRow, TipoSolicitudDto } from '../../types'
import {
  DEFAULT_ESTADOS_SOLICITUD_CATALOG,
  getEstadosPresentesEnSolicitudes,
  normalizeEstadoSolicitud,
  type EstadoSolicitudCatalogItem,
} from '../../utils/estadoSolicitud'
import SolicitudesFiltersBar from '../SolicitudesFiltersBar/SolicitudesFiltersBar'
import { compareSolicitudesDesc } from '../../utils/ordenSolicitudes'
import '../DocumentosAdjuntos/AdjuntosPendientes.css'
import './SolicitudesEstudianteView.css'

interface AdjuntoPendiente {
  id: number
  nombre: string
  file: File
  error: string | null
}

interface CargaPendiente {
  solicitudId: number
  archivos: AdjuntoPendiente[]
}

const PAGE_SIZE = 10
const identityTipoSolicitud = (tipo: TipoSolicitudDto) => tipo

interface SolicitudesEstudianteViewProps {
  includeTipoSolicitudIds?: readonly number[]
  excludeTipoSolicitudIds?: ReadonlySet<number>
  detailPath?: (solicitudId: number) => string
  transformTipoSolicitud?: (tipo: TipoSolicitudDto) => TipoSolicitudDto
  filterSolicitud?: (solicitud: SolicitudTableRow) => boolean
  showAllEstadoOptions?: boolean
}

const SolicitudesEstudianteView = ({
  includeTipoSolicitudIds,
  excludeTipoSolicitudIds,
  detailPath = (solicitudId) => `/solicitudes/${solicitudId}`,
  transformTipoSolicitud = identityTipoSolicitud,
  filterSolicitud,
  showAllEstadoOptions = false,
}: SolicitudesEstudianteViewProps) => {
  const navigate = useNavigate()
  const location = useLocation()
  // "Crear reintento" en SolicitudDetallePage manda esto por location.state para abrir el
  // formulario ya en modo FORM, con el tipo de trámite fijo y el título/resumen prellenados.
  // Se captura una sola vez al montar (no se lee location.state en cada render): si quedara
  // vivo en el historial, reabrir "Agregar solicitud" a mano después seguiría mostrando el
  // aviso de reintento con datos viejos.
  const [reintentoState] = useState(() => location.state as SolicitudEstudianteInitialValues | null)
  useEffect(() => {
    // Limpia el state de navegación una vez consumido (reintentoState ya quedó capturado
    // arriba); el path no cambia, así que esto no dispara una recarga de la vista.
    if (reintentoState?.solicitudBaseId != null && location.state === reintentoState) {
      const { pathname, search, hash } = location
      navigate({ pathname, search, hash }, { replace: true, state: null })
    }
  }, [navigate, location, reintentoState])
  const { session } = useAuth()
  const estudianteId =
    session && session.kind === 'SAPP' && 'estudiante' in session.user
      ? session.user.estudiante?.id ?? null
      : null
  const [viewMode, setViewMode] = useState<'LIST' | 'FORM'>(reintentoState?.solicitudBaseId != null ? 'FORM' : 'LIST')
  const [tiposSolicitud, setTiposSolicitud] = useState<TipoSolicitudDto[]>([])
  const [rows, setRows] = useState<SolicitudEstudianteRowDto[]>([])
  const [estadoId, setEstadoId] = useState<number | null>(null)
  const [tipoSolicitudId, setTipoSolicitudId] = useState<number | null>(null)
  const [estadosCatalog, setEstadosCatalog] = useState<EstadoSolicitudCatalogItem[]>(DEFAULT_ESTADOS_SOLICITUD_CATALOG)
  const [loading, setLoading] = useState(true)
  const [loadingTipos, setLoadingTipos] = useState(false)
  const [saving, setSaving] = useState(false)
  const [cargaPendiente, setCargaPendiente] = useState<CargaPendiente | null>(null)
  const guardandoRef = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [formSuccess, setFormSuccess] = useState<string | null>(null)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [currentPage, setCurrentPage] = useState(1)

  const usuarioSappId = session && session.kind === 'SAPP' ? session.user.id : null
  const telefonoEstudiante = session?.user.persona.telefono ?? ''
  const correoEstudiante =
    session?.user.persona.emailInstitucional ?? session?.user.email ?? session?.user.persona.emailPersonal ?? ''

  const loadSolicitudes = useCallback(async (targetEstudianteId: number) => {
    const solicitudes = await getSolicitudesAcademicasByEstudiante(targetEstudianteId)
    setRows(
      solicitudes.filter((solicitud) => {
        if (includeTipoSolicitudIds && !includeTipoSolicitudIds.includes(solicitud.tipoSolicitudId)) {
          return false
        }
        if (filterSolicitud && !filterSolicitud(solicitud)) return false
        return !excludeTipoSolicitudIds?.has(solicitud.tipoSolicitudId)
      }),
    )
  }, [excludeTipoSolicitudIds, filterSolicitud, includeTipoSolicitudIds])

  useEffect(() => {
    let mounted = true

    if (estudianteId === null) {
      setLoading(false)
      setError('No hay estudianteId en sesión')
      return () => {
        mounted = false
      }
    }

    setLoading(true)
    setError(null)

    loadSolicitudes(estudianteId).catch((fetchError) => {
      if (!mounted) {
        return
      }
      setError(fetchError instanceof Error ? fetchError.message : 'No fue posible cargar tus solicitudes.')
    })
      .finally(() => {
        if (!mounted) {
          return
        }
        setLoading(false)
      })

    return () => {
      mounted = false
    }
  }, [estudianteId, loadSolicitudes, location.key])

  useEffect(() => {
    let mounted = true

    Promise.all([getTiposSolicitud(), getEstadosSolicitudCatalog()])
      .then(([tipos, estados]) => {
        if (!mounted) {
          return
        }

        setTiposSolicitud(
          tipos.filter((tipo) => {
            if (includeTipoSolicitudIds && !includeTipoSolicitudIds.includes(tipo.id)) {
              return false
            }
            return !excludeTipoSolicitudIds?.has(tipo.id)
          }).map(transformTipoSolicitud),
        )
        if (estados.length > 0) {
          setEstadosCatalog(estados)
        }
      })
      .catch((fetchError) => {
        if (mounted) {
          setCatalogError(fetchError instanceof Error ? fetchError.message : 'No fue posible cargar filtros de solicitudes.')
        }
      })

    return () => {
      mounted = false
    }
  }, [excludeTipoSolicitudIds, includeTipoSolicitudIds, transformTipoSolicitud])

  useEffect(() => {
    if (viewMode !== 'FORM') {
      return
    }

    let mounted = true
    setLoadingTipos(true)
    setFormError(null)

    getTiposSolicitud()
      .then((tipos) => {
        if (mounted) {
          setTiposSolicitud(
            tipos.filter((tipo) => {
              if (includeTipoSolicitudIds && !includeTipoSolicitudIds.includes(tipo.id)) {
                return false
              }
              return !excludeTipoSolicitudIds?.has(tipo.id)
            }).map(transformTipoSolicitud),
          )
        }
      })
      .catch((fetchError) => {
        if (mounted) {
          setFormError(fetchError instanceof Error ? fetchError.message : 'No fue posible cargar tipos de solicitud.')
        }
      })
      .finally(() => {
        if (mounted) {
          setLoadingTipos(false)
        }
      })

    return () => {
      mounted = false
    }
  }, [excludeTipoSolicitudIds, includeTipoSolicitudIds, transformTipoSolicitud, viewMode])

  const guardarAdjuntos = async (carga: CargaPendiente, usuarioId: number) => {
    const pendientes: AdjuntoPendiente[] = []
    for (const documento of carga.archivos) {
      const { file } = documento
      try {
        const checksum = await sha256Hex(await file.arrayBuffer())
        const respuesta = await uploadDocument({
          tipoDocumentoTramiteId: documento.id,
          nombreArchivo: file.name,
          tramiteId: carga.solicitudId,
          usuarioCargaId: usuarioId,
          aspiranteCargaId: null,
          contenidoBase64: await fileToBase64(file),
          mimeType: file.type || 'application/pdf',
          tamanoBytes: file.size,
          checksum,
        })
        if (!Number.isInteger(respuesta?.id) || respuesta.id <= 0) {
          throw new Error('El servidor no confirmó el registro del archivo.')
        }
      } catch (error) {
        const mensaje = error instanceof HttpError && error.status === 413
          ? 'El servidor rechazó el archivo por su tamaño.'
          : error instanceof Error ? error.message : 'No fue posible cargar el archivo.'
        pendientes.push({ ...documento, error: mensaje })
      }
    }

    if (pendientes.length > 0) {
      setCargaPendiente({ ...carga, archivos: pendientes })
      return
    }

    setCargaPendiente(null)
    setFormSuccess('Solicitud y documentos registrados correctamente.')
    setCurrentPage(1)
    setViewMode('LIST')
    if (estudianteId !== null) {
      await loadSolicitudes(estudianteId).catch(error => {
        setError(error instanceof Error ? error.message : 'No fue posible actualizar el listado.')
      })
    }
  }

  const handleRegisterSolicitud = async (payload: SolicitudEstudiantePayload) => {
    if (guardandoRef.current || cargaPendiente) return
    if (estudianteId === null || usuarioSappId === null) {
      setFormError('No hay información de usuario en sesión')
      return
    }

    guardandoRef.current = true
    setSaving(true)
    setFormError(null)
    setFormSuccess(null)
    try {
      const solicitud = await createSolicitudAcademica({
        estudianteId,
        tipoSolicitudId: payload.tipoSolicitudId,
        tituloTrabajo: payload.tituloTrabajo,
        resumenTrabajo: payload.resumenTrabajo,
        solicitudBaseId: payload.solicitudBaseId,
        fechaResolucion: null,
        observaciones: payload.observaciones || '',
        modalidadId: payload.modalidadId ?? undefined,
        motivosCreditoCondonable:
          payload.motivosCreditoCondonable.length > 0 ? payload.motivosCreditoCondonable : undefined,
        solicitudHomologacionesAsignaturas:
          payload.solicitudHomologacionesAsignaturas.length > 0
            ? payload.solicitudHomologacionesAsignaturas
            : undefined,
      })
      if (!solicitud?.id) {
        throw new Error('El servidor no devolvió el identificador de la solicitud. Consulta el listado antes de volver a radicar.')
      }
      const archivos = payload.documentos.flatMap(({ id, nombre, file }) =>
        file ? [{ id, nombre, file, error: null }] : [],
      )
      await guardarAdjuntos({ solicitudId: solicitud.id, archivos }, usuarioSappId)
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : 'No fue posible registrar la solicitud.')
      throw saveError
    } finally {
      guardandoRef.current = false
      setSaving(false)
    }
  }

  const reintentarAdjuntos = async () => {
    if (!cargaPendiente || usuarioSappId === null || guardandoRef.current) return
    guardandoRef.current = true
    setSaving(true)
    try {
      await guardarAdjuntos(cargaPendiente, usuarioSappId)
    } finally {
      guardandoRef.current = false
      setSaving(false)
    }
  }

  const rowsDelTipoSeleccionado = useMemo(
    () => rows.filter((row) => (tipoSolicitudId === null ? true : row.tipoSolicitudId === tipoSolicitudId)),
    [rows, tipoSolicitudId],
  )
  const estadosDisponibles = useMemo(
    () => showAllEstadoOptions
      ? estadosCatalog
      : getEstadosPresentesEnSolicitudes(estadosCatalog, rowsDelTipoSeleccionado),
    [estadosCatalog, rowsDelTipoSeleccionado, showAllEstadoOptions],
  )
  const estadoIdActivo = estadosDisponibles.some((estado) => estado.id === estadoId) ? estadoId : null

  const filteredRows = rows
    .filter((row) => {
      if (estadoIdActivo === null) {
        return true
      }

      const normalized = normalizeEstadoSolicitud(row.estadoSigla || row.estado)
      if (normalized === 'UNKNOWN') {
        return false
      }

      return estadosCatalog.some((estado) => estado.id === estadoIdActivo && estado.sigla === normalized)
    })
    .filter((row) => (tipoSolicitudId === null ? true : row.tipoSolicitudId === tipoSolicitudId))
    .sort(compareSolicitudesDesc)

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE))
  const safeCurrentPage = Math.min(currentPage, totalPages)
  const startIndex = (safeCurrentPage - 1) * PAGE_SIZE
  const paginatedRows = filteredRows.slice(startIndex, startIndex + PAGE_SIZE)

  return (
    <section className="solicitudes-estudiante-view">
      {viewMode === 'FORM' && !cargaPendiente && !saving ? (
        <BackButton onClick={() => setViewMode('LIST')}>Volver al listado</BackButton>
      ) : null}
      <header className="solicitudes-estudiante-view__header">
        {/* <h3>{viewMode === 'LIST' ? 'Mis solicitudes' : 'Nueva solicitud'}</h3> */}
        {viewMode === 'LIST' ? (
          <button
            className="solicitudes-estudiante-view__primary"
            onClick={() => {
              setFormError(null)
              setFormSuccess(null)
              setViewMode('FORM')
            }}
            type="button"
          >
            Agregar solicitud
          </button>
        ) : null}
      </header>

      {loading ? (
        <p className="solicitudes-estudiante-view__status">Cargando información...</p>
      ) : error ? (
        <p className="solicitudes-estudiante-view__status solicitudes-estudiante-view__status--error">{error}</p>
      ) : cargaPendiente ? (
        <section className="adjuntos-pendientes" aria-label="Documentos pendientes de carga">
          <h3>Adjuntos pendientes</h3>
          <p className="adjuntos-pendientes__message" role="status">
            La solicitud #{cargaPendiente.solicitudId} está radicada. Reintenta los archivos pendientes.
          </p>
          <ul className="adjuntos-pendientes__list">
            {cargaPendiente.archivos.map((documento, index) => (
              <li className="adjuntos-pendientes__item" key={index}>
                <div className="adjuntos-pendientes__file-details">
                  <strong>{documento.nombre}</strong>
                  <p className="adjuntos-pendientes__filename">{documento.file.name}</p>
                  {documento.error && <p className="adjuntos-pendientes__message adjuntos-pendientes__message--error" role="alert">{documento.error}</p>}
                </div>
                <FileSelectButton
                  accept={PDF_FILE_ACCEPT}
                  aria-label={'Reemplazar PDF de ' + documento.nombre}
                  disabled={saving}
                  onChange={event => {
                    const file = event.target.files?.[0]
                    if (!file) return
                    setCargaPendiente(actual => actual && ({
                      ...actual,
                      archivos: actual.archivos.map((adjunto, posicion) => {
                        if (posicion !== index) return adjunto
                        return isPdfFile(file)
                          ? { ...adjunto, file, error: null }
                          : { ...adjunto, error: 'Selecciona un archivo PDF para reemplazar el original.' }
                      }),
                    }))
                  }}
                >
                  Reemplazar PDF
                </FileSelectButton>
              </li>
            ))}
          </ul>
          <div className="adjuntos-pendientes__actions">
            <button type="button" className="adjuntos-pendientes__action" disabled={saving} onClick={() => void reintentarAdjuntos()}>
              {saving ? 'Cargando documentos...' : 'Reintentar carga'}
            </button>
          </div>
        </section>
      ) : viewMode === 'LIST' ? (
        <>
          {formSuccess && <p role="status">{formSuccess}</p>}
          <SolicitudesFiltersBar
            estadoId={estadoIdActivo}
            tipoSolicitudId={tipoSolicitudId}
            estadosCatalog={estadosDisponibles}
            tiposSolicitud={tiposSolicitud}
            disabled={loading}
            onChange={({ estadoId: nextEstadoId, tipoSolicitudId: nextTipoSolicitudId }) => {
              setEstadoId(nextEstadoId)
              setTipoSolicitudId(nextTipoSolicitudId)
              setCurrentPage(1)
            }}
          />
          {catalogError && <p className="solicitudes-estudiante-view__status">{catalogError}</p>}
          {filteredRows.length === 0 ? (
            <p className="solicitudes-estudiante-view__status">No hay resultados con los filtros seleccionados.</p>
          ) : (
            <>
              <SolicitudesTable mode="ESTUDIANTE" rows={paginatedRows} onRowClick={(solicitudId) => navigate(detailPath(solicitudId))} />
              <footer className="solicitudes-estudiante-view__pagination" aria-label="Paginación de solicitudes">
                <button
                  type="button"
                  onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                  disabled={safeCurrentPage <= 1}
                >
                  Anterior
                </button>
                <span>Página {safeCurrentPage} de {totalPages}</span>
                <button
                  type="button"
                  onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                  disabled={safeCurrentPage >= totalPages}
                >
                  Siguiente
                </button>
              </footer>
            </>
          )}
        </>
      ) : loadingTipos ? (
        <p className="solicitudes-estudiante-view__status">Cargando tipos de solicitud...</p>
      ) : (
        <>
          {formError && (
            <p className="solicitudes-estudiante-view__status solicitudes-estudiante-view__status--error">{formError}</p>
          )}
          <SolicitudEstudianteForm
            tipos={tiposSolicitud}
            estudianteId={estudianteId as number}
            programaId={session?.kind === 'SAPP' ? session.user.estudiante?.programaId : undefined}
            telefonoEstudiante={telefonoEstudiante}
            correoEstudiante={correoEstudiante}
            initialValues={reintentoState?.solicitudBaseId != null ? reintentoState : undefined}
            onPreviewCreditoCondonable={async (previewPayload) =>
              previsualizarSolicitudCredito({
                estudianteId: previewPayload.estudianteId,
                tipoSolicitudId: previewPayload.tipoSolicitudId,
                observaciones: previewPayload.observaciones,
                modalidadId: previewPayload.modalidadId,
                motivosCreditoCondonable: previewPayload.motivosCreditoCondonable,
                ciudadExpedicionDocumento: previewPayload.ciudadExpedicionDocumento,
                actividadesCreditoCondonable: previewPayload.actividadesCreditoCondonable,
                periodoAcademicoInicioCreditoCon: previewPayload.periodoAcademicoInicioCreditoCon,
                direccionEstudiante: previewPayload.direccionEstudiante,
                telefonoEstudiante: previewPayload.telefonoEstudiante,
                correoEstudiante: previewPayload.correoEstudiante,
                intensidadHorariaSemanal: previewPayload.intensidadHorariaSemanal,
                horasSemestre: previewPayload.horasSemestre,
                solicitudHomologacionesAsignaturas: [],
              })
            }
            onSubmit={handleRegisterSolicitud}
          />
          {saving && <p className="solicitudes-estudiante-view__status">Registrando solicitud...</p>}
        </>
      )}
    </section>
  )
}

export default SolicitudesEstudianteView
