import { formatNombrePersona } from '../../shared/utils/formatNombrePersona'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { RUTA_PROYECTOS, rutaNivelProyecto } from '../../modules/trabajos-grado/rutas'
import { ScrollText } from 'lucide-react'
import { BackButton, ModuleLayout } from '../../components'
import { canManagePosgrados, hasAnyRole } from '../../auth/roleGuards'
import { useAuth } from '../../context/Auth'
import {
  firmarDocumentosSolicitudAcademica,
  getHistorialHomologaciones,
  getHistorialSolicitudAcademica,
  getSolicitudAcademicaById,
  getSolicitudesAcademicasByEstudiante,
  getSolicitudesAcademicasAsignadas,
} from '../../modules/solicitudes/api/solicitudesAcademicasService'
import {
  cambiarEstadoSolicitud,
  enviarSolicitudAComite,
  type SolicitudEstadoTarget,
} from '../../modules/solicitudes/api/solicitudCambioEstadoService'
import { getSolicitudDocumentosAdjuntos } from '../../modules/solicitudes/api/solicitudDocumentosService'
import { getActas } from '../../modules/actas/api'
import type { ActaDto } from '../../modules/actas/types'
import AdjuntosPendientes from '../../modules/solicitudes/components/DocumentosAdjuntos/AdjuntosPendientes'
import DocumentosAdjuntos from '../../modules/solicitudes/components/DocumentosAdjuntos/DocumentosAdjuntos'
import StatusBadge from '../../modules/solicitudes/components/StatusBadge/StatusBadge'
import type { HomologacionHistorialDto, SolicitudAcademicaDto, SolicitudHistorialDto } from '../../modules/solicitudes/api/types'
import type { SolicitudDocumentoAdjuntoDto } from '../../modules/solicitudes/types/documentosAdjuntos'
import { normalizeEstadoSolicitud } from '../../modules/solicitudes/utils/estadoSolicitud'
import { isTipoCreditoCondonable } from '../../modules/solicitudes/utils/creditoCondonable'
import {
  estaAsignadaSolicitudAlUsuario,
  puedeFirmarDocumentosSolicitud,
} from '../../modules/solicitudes/utils/firmaSolicitud'
import {
  esExamenCandidaturaDoctoral,
  getAprobacionTrabajoGradoLabel,
  isTipoTrabajoGrado,
  tieneProcesoEvaluacionTg,
} from '../../modules/trabajos-grado/constants'
import ProcesoEvaluacionPanel from '../../modules/trabajos-grado/evaluacion/ProcesoEvaluacionPanel'
import ProcesoEvaluacionEstudiante from '../../modules/trabajos-grado/evaluacion/ProcesoEvaluacionEstudiante'
import AjustesEstudiantePanel from '../../modules/trabajos-grado/evaluacion/AjustesEstudiantePanel'
import { AvisoFirma } from '../../modules/solicitudes/components/AvisoFirma/AvisoFirma'
import { EnviosTemaPanel } from '../../modules/trabajos-grado/EnviosTemaPanel'
import { TIPO_TEMA_TRABAJO_GRADO_ID } from '../../modules/trabajos-grado/constants'
import { getProcesoEvaluacion } from '../../modules/trabajos-grado/evaluacion/api'
import type { ProcesoEvaluacionTg } from '../../modules/trabajos-grado/evaluacion/types'
import './SolicitudDetallePage.css'

const getErrorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback

const formatDate = (value: string | null) => {
  if (!value) {
    return '—'
  }

  const [year, month, day] = value.split('-')
  return `${day}/${month}/${year}`
}

const formatHistoryDate = (value: string) => {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/)
  if (!match) return value
  const [, year, month, day, hour, minute, second] = match
  return `${day}/${month}/${year}, ${hour}:${minute}${second ? `:${second}` : ''}`
}

function referenciaDelHistorial(historial: SolicitudHistorialDto[], estadoDestino: 'ENVIADA_CONSEJO' | 'JUR_POR_DESIG') {
  let fecha = ''
  let referencia = ''
  for (const evento of historial) {
    if (evento.estadoNuevoSigla !== estadoDestino || evento.fecha < fecha) continue
    const texto = evento.detalle?.match(/^\s*(?:Observaciones:\s*)?Referencia:\s*([\s\S]*)$/i)?.[1].trim()
    if (texto) {
      fecha = evento.fecha
      referencia = texto
    }
  }
  return referencia
}

const SolicitudDetallePage = () => {
  const location = useLocation()
  const navigate = useNavigate()
  const { solicitudId, nivel } = useParams<{ solicitudId: string; nivel: string }>()
  const { session } = useAuth()
  const roles = useMemo(() => (session?.kind === 'SAPP' ? session.user.roles : []), [session])
  const isCoordinador = canManagePosgrados(roles)
  const isEstudiante = hasAnyRole(roles, ['ESTUDIANTE'])
  const estudianteId = session?.kind === 'SAPP'
    ? (session.user.estudiante?.id ?? session.user.detalle.estudiante?.id ?? null)
    : null
  const debeValidarPropiedadEstudiante = isEstudiante && !isCoordinador
  const usuarioSappId = session?.kind === 'SAPP' ? session.user.id : null
  const processActasRequestedRef = useRef(false)

  const [solicitud, setSolicitud] = useState<SolicitudAcademicaDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [historialHomologaciones, setHistorialHomologaciones] = useState<HomologacionHistorialDto[]>([])
  const [showHistorialHomologaciones, setShowHistorialHomologaciones] = useState(false)
  const [historialLoading, setHistorialLoading] = useState(false)
  const [historialError, setHistorialError] = useState<string | null>(null)
  const [historialSolicitud, setHistorialSolicitud] = useState<SolicitudHistorialDto[]>([])
  const [historialSolicitudLoading, setHistorialSolicitudLoading] = useState(false)
  const [historialSolicitudError, setHistorialSolicitudError] = useState<string | null>(null)
  const [documentos, setDocumentos] = useState<SolicitudDocumentoAdjuntoDto[]>([])
  const [docsLoading, setDocsLoading] = useState(false)
  const [docsError, setDocsError] = useState<string | null>(null)
  const [isUpdatingEstado, setIsUpdatingEstado] = useState(false)
  const [detallePendiente, setDetallePendiente] = useState(false)
  const [updateError, setUpdateError] = useState<string | null>(null)
  const [updateSuccess, setUpdateSuccess] = useState<string | null>(null)
  const [showConsejoConfirmation, setShowConsejoConfirmation] = useState(false)
  const [showActaSelection, setShowActaSelection] = useState(false)
  const [actas, setActas] = useState<ActaDto[]>([])
  const [selectedActaId, setSelectedActaId] = useState('')
  const [actasLoading, setActasLoading] = useState(false)
  const [actasError, setActasError] = useState<string | null>(null)
  const [referenciaActa, setReferenciaActa] = useState('')
  const [pendingEnviarConsejo, setPendingEnviarConsejo] = useState<boolean | undefined>()
  const [showRejectionDialog, setShowRejectionDialog] = useState(false)
  const [rejectionReason, setRejectionReason] = useState('')
  const [rejectionReasonError, setRejectionReasonError] = useState<string | null>(null)
  const [isSigning, setIsSigning] = useState(false)
  const [signError, setSignError] = useState<string | null>(null)
  const [signSuccess, setSignSuccess] = useState<string | null>(null)
  const [isAssignedToCurrentUser, setIsAssignedToCurrentUser] = useState(false)
  const [isSignedAssignmentConsumed, setIsSignedAssignmentConsumed] = useState(false)
  const [procesoEvaluacion, setProcesoEvaluacion] = useState<ProcesoEvaluacionTg | null>(null)

  const lecturaHistorial = useRef(0)
  const cargarHistorial = useCallback(async (id: number, mostrarCarga = false) => {
    const lectura = ++lecturaHistorial.current
    if (mostrarCarga) setHistorialSolicitudLoading(true)
    setHistorialSolicitudError(null)
    try {
      const cambios = await getHistorialSolicitudAcademica(id)
      if (lectura === lecturaHistorial.current) setHistorialSolicitud(cambios)
    } catch (error) {
      if (lectura === lecturaHistorial.current) {
        setHistorialSolicitudError(getErrorMessage(error, 'No fue posible cargar el histórico de cambios.'))
      }
    } finally {
      if (lectura === lecturaHistorial.current) setHistorialSolicitudLoading(false)
    }
  }, [])

  useEffect(() => {
    const parsedId = Number(solicitudId ?? '')
    if (Number.isNaN(parsedId)) {
      setError('ID inválido')
      setLoading(false)
      return
    }

    let mounted = true
    setLoading(true)
    setError(null)
    setSolicitud(null)
    setDetallePendiente(false)
    setUpdateError(null)
    setUpdateSuccess(null)
    setHistorialHomologaciones([])
    setShowHistorialHomologaciones(false)
    setHistorialError(null)
    setHistorialSolicitud([])
    setHistorialSolicitudLoading(true)
    setHistorialSolicitudError(null)

    const solicitudRequest = debeValidarPropiedadEstudiante
      ? estudianteId == null
        ? Promise.reject(new Error('No fue posible validar el estudiante de la sesión.'))
        : getSolicitudesAcademicasByEstudiante(estudianteId).then((solicitudes) => {
            const solicitudPropia = solicitudes.find((item) => item.id === parsedId)

            if (!solicitudPropia) {
              throw new Error('No tienes permiso para consultar esta solicitud.')
            }

            return solicitudPropia
          })
      : getSolicitudAcademicaById(parsedId)

    solicitudRequest
      .then((response) => {
        if (!mounted) return
        setSolicitud(response)
        setIsSignedAssignmentConsumed(false)
        setLoading(false)
        void cargarHistorial(response.id)
      })
      .catch((fetchError) => {
        if (mounted) {
          setError(fetchError instanceof Error ? fetchError.message : 'No fue posible cargar la solicitud.')
          setLoading(false)
          setHistorialSolicitudLoading(false)
        }
      })

    return () => {
      mounted = false
      lecturaHistorial.current++
    }
  }, [cargarHistorial, debeValidarPropiedadEstudiante, estudianteId, solicitudId])

  useEffect(() => {
    const parsedId = Number(solicitudId ?? '')
    if (usuarioSappId == null || !Number.isInteger(parsedId)) {
      setIsAssignedToCurrentUser(false)
      return
    }

    let mounted = true
    getSolicitudesAcademicasAsignadas(usuarioSappId)
      .then((asignadas) => {
        if (mounted) setIsAssignedToCurrentUser(asignadas.some((item) => item.id === parsedId))
      })
      .catch(() => {
        if (mounted) setIsAssignedToCurrentUser(false)
      })

    return () => {
      mounted = false
    }
  }, [solicitudId, usuarioSappId])

  useEffect(() => {
    if (
      solicitud == null ||
      (!isCoordinador && !isEstudiante) ||
      !tieneProcesoEvaluacionTg(solicitud.tipoSolicitudCodigo)
    ) {
      setProcesoEvaluacion(null)
      return
    }

    let mounted = true
    getProcesoEvaluacion(solicitud.id)
      .then((proceso) => {
        if (mounted) setProcesoEvaluacion(proceso)
      })
      .catch(() => {
        // El proceso puede no existir antes de la aprobación. En ese caso se
        // conservan los datos que entregue el detalle de la solicitud.
        if (mounted) setProcesoEvaluacion(null)
      })

    return () => {
      mounted = false
    }
  }, [isCoordinador, isEstudiante, solicitud])

  const loadDocumentos = useCallback(async (tramiteId: number, codigoTipoTramite: string) => {
    setDocsLoading(true)
    setDocsError(null)

    try {
      const response = await getSolicitudDocumentosAdjuntos({ tramiteId, codigoTipoTramite })
      setDocumentos(response)
    } catch (documentsError) {
      setDocsError(
        documentsError instanceof Error ? documentsError.message : 'No fue posible cargar los documentos adjuntos.',
      )
    } finally {
      setDocsLoading(false)
    }
  }, [])

  const solicitudTramiteId = solicitud?.id
  const codigoTipoTramite = solicitud?.tipoTramiteCodigo?.trim()

  useEffect(() => {
    if (solicitudTramiteId == null) {
      setDocumentos([])
      setDocsError(null)
      setDocsLoading(false)
      return
    }

    if (!codigoTipoTramite) {
      setDocumentos([])
      setDocsLoading(false)
      setDocsError('No fue posible determinar el código del tipo de trámite para consultar los documentos.')
      return
    }

    void loadDocumentos(solicitudTramiteId, codigoTipoTramite)
  }, [codigoTipoTramite, loadDocumentos, solicitudTramiteId])

  const currentEstado = normalizeEstadoSolicitud(solicitud?.estadoSigla || solicitud?.estado)
  const estadoAntesDeResolver = `${solicitud?.estadoSigla ?? ''} ${solicitud?.estado ?? ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
  const estabaEnConsejo = estadoAntesDeResolver.includes('CONSEJO')
  const estabaEnComite =
    !estabaEnConsejo && (currentEstado === 'ENVIADA' || estadoAntesDeResolver.includes('COMITE'))
  const estabaEnInstanciaResolutiva = estabaEnComite || estabaEnConsejo
  const showMotivosCredito = isTipoCreditoCondonable(solicitud?.tipoSolicitudCodigo)
  const canResolveSolicitud = isCoordinador && estabaEnInstanciaResolutiva
  // EN_VALIDACION_COORDINACION es el estado de intake, antes de que el comite la vea (ver SolicitudesAcademicaService#enviarAComite).
  const canEnviarAComite = isCoordinador && currentEstado === 'EN_VALIDACION_COORDINACION'
  const approvalButtonLabel = getAprobacionTrabajoGradoLabel(
    solicitud?.tipoSolicitudId,
    solicitud?.estadoSigla,
    solicitud?.estado,
  )
  const personaAsignadaId = solicitud?.solicitudCreditoCondonable?.personaAsignadaId
  const estaAsignadaAlUsuario = estaAsignadaSolicitudAlUsuario({
    personaAsignadaId,
    personaSesionId: session?.user.persona.id,
    incluidaEnSolicitudesAsignadas: isAssignedToCurrentUser,
  })
  const canSignAllDocuments = puedeFirmarDocumentosSolicitud({
    estaAsignadaAlUsuario: !isSignedAssignmentConsumed && estaAsignadaAlUsuario,
    estado: solicitud?.estado,
    estadoSigla: solicitud?.estadoSigla,
  })
  const showActaAsociada = currentEstado === 'APROBADA' && solicitud?.actaId != null
  const showProcesoEvaluacion =
    isCoordinador &&
    tieneProcesoEvaluacionTg(solicitud?.tipoSolicitudCodigo) &&
    !['EN_VALIDACION_COORDINACION', 'ENVIADA', 'EN_REVISION', 'ENVIADA_COMITE', 'ENVIADA_CONSEJO', 'RECHAZADA'].includes(
      solicitud?.estadoSigla?.trim().toLocaleUpperCase() ?? '',
    )
  const showAjustesEstudiante =
    isEstudiante &&
    solicitud != null &&
    [4, 5, 6, 7, 8, 9].includes(solicitud.tipoSolicitudId)
  const solicitudEnAjustes =
    solicitud?.estadoId === 16 || solicitud?.estadoSigla?.trim().toLocaleUpperCase() === 'EN_AJUSTES'
  const tituloTrabajo = solicitud?.tituloTrabajo?.trim() || procesoEvaluacion?.titulo?.trim() || ''
  const resumenTrabajo = solicitud?.resumenTrabajo?.trim() || procesoEvaluacion?.resumen?.trim() || ''
  const esCandidaturaDoctoral = esExamenCandidaturaDoctoral(
    solicitud?.tipoSolicitudId,
    solicitud?.tipoSolicitudCodigo,
  )
  const showDatosTrabajo = Boolean(tituloTrabajo || (!esCandidaturaDoctoral && resumenTrabajo))
  const esSolicitudTrabajoGrado = tieneProcesoEvaluacionTg(solicitud?.tipoSolicitudCodigo)
  const fichaProyecto = esSolicitudTrabajoGrado || isTipoTrabajoGrado(solicitud?.tipoSolicitudId)
  const mostrarReferencias = esSolicitudTrabajoGrado && !['EN_VALIDACION_COORDINACION', 'ENVIADA'].includes(currentEstado)
  const referenciaComite = mostrarReferencias && referenciaDelHistorial(historialSolicitud, 'ENVIADA_CONSEJO')
  const decisionConsejo = mostrarReferencias && currentEstado !== 'ENVIADA_CONSEJO' && referenciaDelHistorial(historialSolicitud, 'JUR_POR_DESIG')
  const categoria = showMotivosCredito ? 'Crédito condonable' : fichaProyecto ? 'Proyecto de grado' : 'Solicitud general'
  const tituloSeccion = showMotivosCredito ? 'Información del crédito condonable' : fichaProyecto ? 'Información del proyecto' : 'Información de la solicitud'
  // Un trabajo de grado APLAZADA es un estado final (ver FlujoTrabajoGrado.esEstadoFinal): el
  // estudiante no puede seguir avanzando esta misma solicitud, pero puede radicar un reintento
  // enlazado a esta (solicitudBaseId) -- ver sesión de pruebas 19/oct, "trabajo aplazado".
  const showCrearReintento = isEstudiante && esSolicitudTrabajoGrado && currentEstado === 'APLAZADA'
  const handleCrearReintento = () => {
    if (!solicitud) return
    navigate(nivel ? rutaNivelProyecto(nivel) : RUTA_PROYECTOS, {
      state: {
        tipoSolicitudId: solicitud.tipoSolicitudId,
        tituloTrabajo: tituloTrabajo || undefined,
        resumenTrabajo: resumenTrabajo || undefined,
        solicitudBaseId: solicitud.id,
      },
    })
  }
  const isHomologacion = solicitud?.tipoSolicitudCodigo?.trim().toLocaleUpperCase() === 'HOMOLOG'
  const showHistorialAction = isCoordinador && isHomologacion && !['APROBADA', 'RECHAZADA'].includes(currentEstado)

  const handleToggleHistorial = async () => {
    if (showHistorialHomologaciones) {
      setShowHistorialHomologaciones(false)
      return
    }

    setShowHistorialHomologaciones(true)
    if (historialHomologaciones.length > 0 || historialLoading) return

    setHistorialLoading(true)
    setHistorialError(null)
    try {
      setHistorialHomologaciones(await getHistorialHomologaciones())
    } catch (historyError) {
      setHistorialError(getErrorMessage(historyError, 'No fue posible cargar el historial de homologaciones.'))
    } finally {
      setHistorialLoading(false)
    }
  }

  const refreshSolicitud = useCallback(async ({ recargarDocumentos = true }: { recargarDocumentos?: boolean } = {}) => {
    if (!solicitud) return
    const [refreshed] = await Promise.all([
      getSolicitudAcademicaById(solicitud.id),
      cargarHistorial(solicitud.id),
    ])
    setSolicitud(refreshed)
    const codigo = refreshed.tipoTramiteCodigo?.trim()
    if (recargarDocumentos && codigo) await loadDocumentos(refreshed.id, codigo)
  }, [cargarHistorial, loadDocumentos, solicitud])

  useEffect(() => {
    if (!showProcesoEvaluacion || actas.length > 0 || actasLoading || processActasRequestedRef.current) return
    processActasRequestedRef.current = true
    setActasLoading(true)
    getActas()
      .then(setActas)
      .catch(() => setActas([]))
      .finally(() => setActasLoading(false))
  }, [actas.length, actasLoading, showProcesoEvaluacion])

  const handleFirmarDocumentos = async () => {
    if (!solicitud) {
      return
    }

    let firmaCompletada = false
    setIsSigning(true)
    setSignError(null)
    setSignSuccess(null)

    try {
      await firmarDocumentosSolicitudAcademica(solicitud.id)
      firmaCompletada = true
      // Una firma exitosa consume la asignación actual. El detalle actualizado
      // confirmará después quién es el siguiente responsable del trámite.
      setIsAssignedToCurrentUser(false)
      setIsSignedAssignmentConsumed(true)
      setDocsLoading(true)
      setDocsError(null)

      const solicitudActualizada = await getSolicitudAcademicaById(solicitud.id)
      setHistorialSolicitud(await getHistorialSolicitudAcademica(solicitudActualizada.id))
      const codigoTipoTramiteActualizado = solicitudActualizada.tipoTramiteCodigo?.trim()

      if (!codigoTipoTramiteActualizado) {
        throw new Error('No fue posible determinar el tipo de trámite para actualizar los documentos.')
      }

      const documentosActualizados = await getSolicitudDocumentosAdjuntos({
        tramiteId: solicitudActualizada.id,
        codigoTipoTramite: codigoTipoTramiteActualizado,
      })

      setSolicitud(solicitudActualizada)
      setIsSignedAssignmentConsumed(false)
      setDocumentos(documentosActualizados)
      setSignSuccess(
        'Se firmaron únicamente los documentos que requieren tu firma y la información fue actualizada correctamente.',
      )
    } catch (signingError) {
      setSignError(
        firmaCompletada
          ? getErrorMessage(
            signingError,
            'Los documentos fueron firmados, pero no fue posible actualizar la información en pantalla.',
          )
          : getErrorMessage(signingError, 'No fue posible firmar los documentos de la solicitud.'),
      )
    } finally {
      setDocsLoading(false)
      setIsSigning(false)
    }
  }

  const isSolicitudOtra = solicitud?.tipoSolicitudId === 11

  const actualizarTrasDecision = async () => {
    setIsUpdatingEstado(true)
    setUpdateError(null)
    try {
      await refreshSolicitud({ recargarDocumentos: false })
      setDetallePendiente(false)
    } catch {
      setDetallePendiente(true)
      setUpdateError('El cambio quedó guardado. No fue posible consultar el detalle actualizado.')
    } finally {
      setIsUpdatingEstado(false)
    }
  }

  const handleResolverSolicitud = async (
    target: Extract<SolicitudEstadoTarget, 'APROBADA' | 'RECHAZADA'>,
    enviarConsejo?: boolean,
    actaId?: number,
    observaciones?: string,
    referenciaActaAprobacion?: string,
  ) => {
    // Ajuste #1 (iteracion 2): el boton Rechazar tambien vive en el bloque de
    // EN_VALIDACION_COORDINACION (canEnviarAComite), no solo en comite/consejo
    // (canResolveSolicitud) -- este guard se quedaba solo con el segundo y el rechazo no
    // hacia nada desde coordinacion.
    if (!solicitud || (!canResolveSolicitud && !canEnviarAComite)) {
      return
    }

    setIsUpdatingEstado(true)
    setUpdateError(null)
    setUpdateSuccess(null)

    try {
      await cambiarEstadoSolicitud(solicitud.id, target, {
        enviarConsejo,
        actaId,
        observaciones,
        referenciaActa: referenciaActaAprobacion,
      })

      await actualizarTrasDecision()
      setUpdateSuccess('Estado actualizado correctamente')
    } catch (updateEstadoError) {
      setUpdateError(getErrorMessage(updateEstadoError, 'No fue posible actualizar el estado de la solicitud.'))
    } finally {
      setIsUpdatingEstado(false)
    }
  }

  const handleEnviarAComiteClick = async () => {
    if (!solicitud || !canEnviarAComite) {
      return
    }

    setIsUpdatingEstado(true)
    setUpdateError(null)
    setUpdateSuccess(null)

    try {
      await enviarSolicitudAComite(solicitud.id)

      await actualizarTrasDecision()
      setUpdateSuccess('Solicitud enviada al comité asesor')
    } catch (enviarAComiteError) {
      setUpdateError(getErrorMessage(enviarAComiteError, 'No fue posible enviar la solicitud a comité.'))
    } finally {
      setIsUpdatingEstado(false)
    }
  }

  const openActaSelection = async (enviarConsejo?: boolean) => {
    setPendingEnviarConsejo(enviarConsejo)
    setSelectedActaId('')
    setActas([])
    setActasError(null)
    setShowActaSelection(true)
    setActasLoading(true)

    try {
      const response = await getActas()
      setActas(
        response.filter((acta) =>
          estabaEnConsejo ? acta.tipoConsejo === true : (acta.tipoConsejo === null || acta.tipoConsejo === false),
        ),
      )
    } catch (actasFetchError) {
      setActasError(getErrorMessage(actasFetchError, 'No fue posible consultar las actas disponibles.'))
    } finally {
      setActasLoading(false)
    }
  }

  const handleApproveClick = () => {
    if (isSolicitudOtra && estabaEnComite) {
      setShowConsejoConfirmation(true)
      return
    }

    if (esSolicitudTrabajoGrado) {
      // Ajuste #5: estos trámites no exigen un acta ya cargada en el sistema (nomenclatura
      // oficial aún sin confirmar, ver #4) -- aceptan una referencia de texto libre, opcional.
      setReferenciaActa('')
      setActasError(null)
      setShowActaSelection(true)
      return
    }

    void openActaSelection()
  }

  const handleConsejoDecision = (enviarConsejo: boolean) => {
    setShowConsejoConfirmation(false)
    void openActaSelection(enviarConsejo)
  }

  const handleConfirmApproval = () => {
    if (esSolicitudTrabajoGrado) {
      setShowActaSelection(false)
      void handleResolverSolicitud('APROBADA', pendingEnviarConsejo, undefined, undefined, referenciaActa.trim() || undefined)
      return
    }

    const actaId = Number(selectedActaId)
    if (!Number.isInteger(actaId) || actaId <= 0) {
      setActasError('Debes seleccionar el acta asociada a la aprobación.')
      return
    }

    setShowActaSelection(false)
    void handleResolverSolicitud('APROBADA', pendingEnviarConsejo, actaId)
  }

  const handleRejectClick = () => {
    setRejectionReason('')
    setRejectionReasonError(null)
    setShowRejectionDialog(true)
  }

  const handleConfirmRejection = () => {
    const motivo = rejectionReason.trim()
    if (!motivo) {
      setRejectionReasonError('Debes indicar el motivo del rechazo.')
      return
    }

    setShowRejectionDialog(false)
    void handleResolverSolicitud('RECHAZADA', undefined, undefined, motivo)
  }

  return (
    <ModuleLayout title="Detalle de solicitud">
      <section className={`solicitud-detalle-page${esSolicitudTrabajoGrado ? ' solicitud-detalle-page--trabajo-grado' : ''}`}>
        <BackButton
          to={location.pathname.startsWith('/creditos-condonables')
            ? '/creditos-condonables'
            : nivel
              ? rutaNivelProyecto(nivel)
              : '/solicitudes'}
          state={{ refreshAt: Date.now() }}
        >
          Volver a {location.pathname.startsWith('/creditos-condonables')
            ? 'créditos condonables'
            : nivel
              ? 'proyectos de investigación'
              : 'solicitudes'}
        </BackButton>

        {loading ? (
          <p className="solicitud-detalle-page__status">Cargando solicitud...</p>
        ) : error ? (
          <p className="solicitud-detalle-page__status solicitud-detalle-page__status--error">{error}</p>
        ) : !solicitud ? (
          <p className="solicitud-detalle-page__status">Solicitud no encontrada.</p>
        ) : (
          <>
            <header className="solicitud-detalle-page__header">
              <div>
                <p>{categoria} · Solicitud {solicitud.id}</p>
                <h2>{solicitud.tipoSolicitud}</h2>
              </div>
              <StatusBadge
                estado={solicitud.estadoSigla || solicitud.estado}
                programaAcademico={solicitud.programaAcademico}
              />
            </header>

            <dl className="solicitud-detalle-page__grid" aria-label="Datos generales">
              <div>
                <dt>Estudiante</dt>
                <dd>
                  {formatNombrePersona(solicitud.estudiante)}
                  {solicitud.codigoEstudianteUis && <small>Código {solicitud.codigoEstudianteUis}</small>}
                </dd>
              </div>
              <div>
                <dt>Programa académico</dt>
                <dd>{solicitud.programaAcademico}</dd>
              </div>
              <div>
                <dt>Fecha de registro</dt>
                <dd>{formatDate(solicitud.fechaRegistro)}</dd>
              </div>
              <div>
                <dt>Fecha de resolución</dt>
                <dd>{formatDate(solicitud.fechaResolucion)}</dd>
              </div>
            </dl>

            {isCoordinador && solicitud.tipoSolicitudId === TIPO_TEMA_TRABAJO_GRADO_ID && (
              <EnviosTemaPanel key={solicitud.id} solicitud={solicitud} />
            )}

            <section className="solicitud-detalle-page__ficha" aria-labelledby="informacion-solicitud">
              <h3 id="informacion-solicitud">{tituloSeccion}</h3>
              <dl>
                {showDatosTrabajo && (
                  <>
                    <div>
                      <dt>Título</dt>
                      <dd>{tituloTrabajo || 'Sin título registrado.'}</dd>
                    </div>
                    {!esCandidaturaDoctoral && (
                      <div>
                        <dt>Resumen</dt>
                        <dd>{resumenTrabajo || 'Sin resumen registrado.'}</dd>
                      </div>
                    )}
                  </>
                )}
                <div>
                  <dt>{currentEstado === 'RECHAZADA' ? 'Motivo de rechazo' : 'Observaciones'}</dt>
                  <dd>
                    {currentEstado === 'RECHAZADA'
                      ? solicitud.motivoRechazo?.trim() || 'Sin motivo de rechazo registrado.'
                      : solicitud.observaciones?.trim() || 'Sin observaciones.'}
                  </dd>
                </div>
                {referenciaComite && (
                  <div>
                    <dt>Referencia del comité</dt>
                    <dd>{referenciaComite}</dd>
                  </div>
                )}
                {decisionConsejo && (
                  <div>
                    <dt>Decisión del consejo</dt>
                    <dd>{decisionConsejo}</dd>
                  </div>
                )}
                {showMotivosCredito && (
                  <div>
                    <dt>Motivos para la solicitud del crédito condonable</dt>
                    <dd>
                      {solicitud.motivosCreditoCondonable?.length ? (
                        <ul className="solicitud-detalle-page__motivos-list">
                          {solicitud.motivosCreditoCondonable.map((motivo, index) => (
                            <li key={`${motivo}-${index}`}>{motivo}</li>
                          ))}
                        </ul>
                      ) : (
                        'Sin motivos registrados.'
                      )}
                    </dd>
                  </div>
                )}
              </dl>
            </section>

            {showCrearReintento && (
              <section className="solicitud-detalle-page__signature-actions">
                <p>Este trabajo quedó aplazado. Podés radicar un nuevo intento a partir de esta solicitud.</p>
                <button
                  className="solicitud-detalle-page__save"
                  type="button"
                  onClick={handleCrearReintento}
                >
                  Crear reintento
                </button>
              </section>
            )}

            {/* los trámites de trabajo de grado no se firman en el sistema */}
            {(showAjustesEstudiante || (isEstudiante && estudianteId === solicitud.estudianteId && esSolicitudTrabajoGrado
              && currentEstado === 'EN_VALIDACION_COORDINACION')) && <AvisoFirma modo="ESTUDIANTE" />}

            {showAjustesEstudiante && (
              <AjustesEstudiantePanel
                solicitudId={solicitud.id}
                codigoTipoTramite={solicitud.tipoTramiteCodigo?.trim() ?? ''}
                usuarioCargaId={usuarioSappId}
                enAjustes={solicitudEnAjustes}
                onUploaded={refreshSolicitud}
              />
            )}

            {showActaAsociada && (
              <section className="solicitud-detalle-page__acta" aria-labelledby="acta-asociada-title">
                <div className="solicitud-detalle-page__acta-heading">
                  <span className="solicitud-detalle-page__acta-icon" aria-hidden="true">
                    <ScrollText size={22} strokeWidth={1.8} />
                  </span>
                  <div>
                    <h3 id="acta-asociada-title">Acta asociada</h3>
                  </div>
                </div>
                <dl className="solicitud-detalle-page__acta-details">
                  <div>
                    <dt>Código</dt>
                    <dd>{solicitud.actaCodigo || 'Sin código'}</dd>
                  </div>
                  <div>
                    <dt>Fecha del acta</dt>
                    <dd>{formatDate(solicitud.actaFechaCreacion ?? null)}</dd>
                  </div>
                  <div>
                    <dt>Nombre</dt>
                    <dd>{solicitud.actaNombre || 'Sin nombre'}</dd>
                  </div>
                  <div>
                    <dt>Instancia</dt>
                    <dd>{solicitud.actaTipoConsejo === true ? 'Consejo Académico' : 'Comité Asesor de Posgrados'}</dd>
                  </div>
                </dl>
              </section>
            )}

            {solicitud.tipoSolicitudCodigo?.trim().toLocaleUpperCase() === 'HOMOLOG' && (
              <section className="solicitud-detalle-page__homologaciones" aria-labelledby="homologaciones-title">
                <div className="solicitud-detalle-page__section-heading">
                  <h3 id="homologaciones-title">Materias solicitadas para homologación</h3>
                  {showHistorialAction && (
                    <button
                      className="solicitud-detalle-page__history-button"
                      type="button"
                      aria-expanded={showHistorialHomologaciones}
                      aria-controls="historial-homologaciones"
                      onClick={() => void handleToggleHistorial()}
                    >
                      {showHistorialHomologaciones ? 'Ocultar historial' : 'Ver historial de homologaciones'}
                    </button>
                  )}
                </div>
                {solicitud.solicitudHomologacionesAsignaturas?.length ? (
                  <div className="solicitud-detalle-page__table-wrapper">
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">Materia de origen</th>
                          <th scope="col">Materia de destino</th>
                        </tr>
                      </thead>
                      <tbody>
                        {solicitud.solicitudHomologacionesAsignaturas.map((homologacion) => (
                          <tr key={homologacion.id}>
                            <td data-label="Materia de origen">
                              <strong>{homologacion.asignaturaOrigenNombre}</strong>
                              <span>{homologacion.asignaturaOrigenCodigo || 'Sin código'}</span>
                            </td>
                            <td data-label="Materia de destino">
                              <strong>{homologacion.asignaturaDestinoNombre}</strong>
                              <span>{homologacion.asignaturaDestinoCodigo || 'Sin código'}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p>No hay materias de homologación registradas.</p>
                )}
                {showHistorialAction && showHistorialHomologaciones && (
                  <div id="historial-homologaciones" className="solicitud-detalle-page__history" aria-live="polite">
                    <div>
                      <h4>Homologaciones anteriores</h4>
                    </div>
                    {historialLoading ? (
                      <p>Cargando historial...</p>
                    ) : historialError ? (
                      <p className="solicitud-detalle-page__status solicitud-detalle-page__status--error" role="alert">
                        {historialError}
                      </p>
                    ) : historialHomologaciones.length === 0 ? (
                      <p>No se encontraron homologaciones anteriores.</p>
                    ) : (
                      <div className="solicitud-detalle-page__table-wrapper">
                        <table>
                          <thead>
                            <tr>
                              <th scope="col">Materia de origen</th>
                              <th scope="col">Materia homologada</th>
                              <th scope="col">Fecha</th>
                              <th scope="col">Estado</th>
                              <th scope="col">Acta</th>
                            </tr>
                          </thead>
                          <tbody>
                            {historialHomologaciones.map((homologacion) => (
                              <tr key={homologacion.id}>
                                <td><strong>{homologacion.asignaturaOrigenNombre}</strong><span>{homologacion.asignaturaOrigenCodigo || 'Sin código'}</span></td>
                                <td><strong>{homologacion.asignaturaDestinoNombre}</strong><span>{homologacion.asignaturaDestinoCodigo || 'Sin código'}</span></td>
                                <td>{formatDate(homologacion.fechaHomologacion)}</td>
                                <td>{homologacion.activa ? 'Activa' : 'Inactiva'}</td>
                                <td><strong>{homologacion.actaCodigo || 'Sin acta asociada'}</strong>{homologacion.actaNombre && <span>{homologacion.actaNombre}</span>}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            {(canResolveSolicitud || canEnviarAComite || updateError || updateSuccess) && (
              <>
                <section className="solicitud-detalle-page__estado-editor">
                  {canResolveSolicitud && !detallePendiente && (
                    <>
                      <h3>Resolver solicitud</h3>
                      <div className="solicitud-detalle-page__estado-controls">
                        <button
                          className="solicitud-detalle-page__decision solicitud-detalle-page__decision--approve"
                          type="button"
                          onClick={handleApproveClick}
                          disabled={isUpdatingEstado}
                        >
                          {isUpdatingEstado ? 'Procesando...' : approvalButtonLabel}
                        </button>
                        <button
                          className="solicitud-detalle-page__decision solicitud-detalle-page__decision--reject"
                          type="button"
                          onClick={handleRejectClick}
                          disabled={isUpdatingEstado}
                        >
                          {isUpdatingEstado ? 'Procesando...' : 'Rechazar'}
                        </button>
                      </div>
                    </>
                  )}
                  {canEnviarAComite && !detallePendiente && (
                    <>
                      <h3>Validación de coordinación</h3>
                      <p>La solicitud está en validación de coordinación. Confirmá que está completa para enviarla al comité asesor de posgrados.</p>
                      <div className="solicitud-detalle-page__estado-controls">
                        <button
                          className="solicitud-detalle-page__decision solicitud-detalle-page__decision--approve"
                          type="button"
                          onClick={handleEnviarAComiteClick}
                          disabled={isUpdatingEstado}
                        >
                          {isUpdatingEstado ? 'Procesando...' : 'Enviar a comité'}
                        </button>
                        <button
                          className="solicitud-detalle-page__decision solicitud-detalle-page__decision--reject"
                          type="button"
                          onClick={handleRejectClick}
                          disabled={isUpdatingEstado}
                        >
                          {isUpdatingEstado ? 'Procesando...' : 'Rechazar'}
                        </button>
                      </div>
                    </>
                  )}
                  {updateError && (
                    <p className="solicitud-detalle-page__status solicitud-detalle-page__status--error">{updateError}</p>
                  )}
                  {detallePendiente && (
                    <button type="button" disabled={isUpdatingEstado} onClick={() => void actualizarTrasDecision()}>Actualizar detalle</button>
                  )}
                  {updateSuccess && <p className="solicitud-detalle-page__success">{updateSuccess}</p>}
                </section>

              </>
            )}

            <DocumentosAdjuntos
              mostrarCantidad
              documentos={documentos}
              isLoading={docsLoading}
              error={docsError}
              onRetry={() => {
                const codigoTipoTramite = solicitud.tipoTramiteCodigo?.trim()
                if (codigoTipoTramite) {
                  void loadDocumentos(solicitud.id, codigoTipoTramite)
                }
              }}
            />

            {isEstudiante && estudianteId === solicitud.estudianteId && esSolicitudTrabajoGrado
              && currentEstado === 'EN_VALIDACION_COORDINACION' && solicitud.tipoTramiteCodigo && (
                <AdjuntosPendientes
                  key={solicitud.id}
                  solicitudId={solicitud.id}
                  codigoTipoTramite={solicitud.tipoTramiteCodigo}
                  onUploaded={() => void loadDocumentos(solicitud.id, solicitud.tipoTramiteCodigo ?? '')}
                />
              )}

            {(canSignAllDocuments || signError || signSuccess) && (
              <section className="solicitud-detalle-page__signature-actions">
                {canSignAllDocuments && (
                  <button
                    className="solicitud-detalle-page__save"
                    type="button"
                    onClick={handleFirmarDocumentos}
                    disabled={isSigning}
                  >
                    {isSigning ? 'Firmando documentos...' : 'Firmar documentos'}
                  </button>
                )}
                {signError && (
                  <p className="solicitud-detalle-page__status solicitud-detalle-page__status--error" role="alert">
                    {signError}
                  </p>
                )}
                {signSuccess && <p className="solicitud-detalle-page__success">{signSuccess}</p>}
              </section>
            )}

            {isEstudiante && procesoEvaluacion && currentEstado !== 'EN_VALIDACION_COORDINACION' && (
              <ProcesoEvaluacionEstudiante solicitudId={solicitud.id} proceso={procesoEvaluacion} />
            )}

            {showProcesoEvaluacion && (
              <ProcesoEvaluacionPanel
                solicitudId={solicitud.id}
                documentos={documentos}
                actas={actas}
                onUpdated={refreshSolicitud}
                // Solo agregar un evaluador conserva los documentos ya cargados.
                onJuradoAdded={() => refreshSolicitud({ recargarDocumentos: false })}
              />
            )}

            <section className="solicitud-detalle-page__change-history" aria-labelledby="historial-solicitud-title">
              <h3 id="historial-solicitud-title">
                {esSolicitudTrabajoGrado ? 'Histórico de cambios de la solicitud' : 'Histórico de cambios'}
              </h3>
              {historialSolicitudLoading ? (
                <p role="status">Cargando histórico...</p>
              ) : historialSolicitudError ? (
                <p className="solicitud-detalle-page__status solicitud-detalle-page__status--error" role="alert">
                  {historialSolicitudError}{' '}
                  <button type="button" onClick={() => void cargarHistorial(solicitud.id, true)}>Actualizar histórico</button>
                </p>
              ) : historialSolicitud.length === 0 ? (
                <p>No hay cambios de estado registrados.</p>
              ) : (
                <ol>
                  {historialSolicitud.map((item, index) => (
                    <li key={`${item.estadoNuevoSigla}-${item.fecha}-${index}`}>
                      <span aria-hidden="true" />
                      <div>
                        <strong>{item.estadoNuevo || item.estadoNuevoSigla}</strong>
                        <small>{formatHistoryDate(item.fecha)}</small>
                        {item.responsable && <p><b>Responsable:</b> {item.responsable}</p>}
                        {item.detalle && <p>{item.detalle}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            {showConsejoConfirmation && (
              <div
                className="solicitud-detalle-page__modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="consejo-confirmation-title"
              >
                <button
                  className="solicitud-detalle-page__modal-backdrop"
                  type="button"
                  aria-label="Cancelar aprobación"
                  onClick={() => setShowConsejoConfirmation(false)}
                />
                <div className="solicitud-detalle-page__modal-dialog">
                  <h3 id="consejo-confirmation-title">¿Requiere aprobación del Consejo Académico?</h3>
                  <p>
                    Indica si esta solicitud de tipo OTRA debe enviarse al Consejo Académico antes de continuar.
                  </p>
                  <div className="solicitud-detalle-page__modal-actions">
                    <button
                      className="solicitud-detalle-page__decision solicitud-detalle-page__decision--approve"
                      type="button"
                      onClick={() => handleConsejoDecision(true)}
                    >
                      Sí, enviar al Consejo
                    </button>
                    <button
                      className="solicitud-detalle-page__save"
                      type="button"
                      onClick={() => handleConsejoDecision(false)}
                    >
                      No, aprobar directamente
                    </button>
                    <button
                      className="solicitud-detalle-page__back"
                      type="button"
                      onClick={() => setShowConsejoConfirmation(false)}
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              </div>
            )}

            {showActaSelection && (
              <div
                className="solicitud-detalle-page__modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="acta-selection-title"
              >
                <button
                  className="solicitud-detalle-page__modal-backdrop"
                  type="button"
                  aria-label="Cancelar aprobación"
                  onClick={() => setShowActaSelection(false)}
                />
                <div className="solicitud-detalle-page__modal-dialog">
                  {esSolicitudTrabajoGrado ? (
                    <>
                      <h3 id="acta-selection-title">Aprobar solicitud</h3>
                      {currentEstado === 'ENVIADA_CONSEJO' ? (
                        <>
                          <p>
                            Este trámite no exige un acta ya cargada en el sistema. Podés dejar la decisión del
                            consejo en texto libre — es opcional.
                          </p>
                          <label className="solicitud-detalle-page__field">
                            <span>Decisión del consejo (opcional)</span>
                            <textarea
                              value={referenciaActa}
                              rows={4}
                              onChange={(event) => setReferenciaActa(event.target.value)}
                              placeholder="Ej: aprobado por el consejo de posgrados del 5 de noviembre"
                            />
                          </label>
                        </>
                      ) : (
                        <>
                          <p>
                            Este trámite no exige un acta ya cargada en el sistema. Podés dejar una referencia libre
                            (número de sesión, fecha, lo que tengas a mano) — es opcional.
                          </p>
                          <label className="solicitud-detalle-page__field">
                            <span>Referencia (opcional)</span>
                            <input
                              value={referenciaActa}
                              onChange={(event) => setReferenciaActa(event.target.value)}
                              placeholder="Ej: sesión de comité del 5 de noviembre"
                            />
                          </label>
                        </>
                      )}
                      <div className="solicitud-detalle-page__modal-actions">
                        <button
                          className="solicitud-detalle-page__decision solicitud-detalle-page__decision--approve"
                          type="button"
                          onClick={handleConfirmApproval}
                        >
                          Aprobar
                        </button>
                        <button
                          className="solicitud-detalle-page__back"
                          type="button"
                          onClick={() => setShowActaSelection(false)}
                        >
                          Cancelar
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <h3 id="acta-selection-title">Seleccionar acta asociada</h3>
                      <p>
                        La solicitud estaba en {estabaEnConsejo ? 'Consejo Académico' : 'Comité Asesor de Posgrados'}.
                        Selecciona un acta de esa instancia para registrar la aprobación.
                      </p>

                      {actasLoading ? (
                        <p role="status">Consultando actas...</p>
                      ) : (
                        <label className="solicitud-detalle-page__field">
                          <span>Acta *</span>
                          <select
                            value={selectedActaId}
                            onChange={(event) => {
                              setSelectedActaId(event.target.value)
                              setActasError(null)
                            }}
                            disabled={actas.length === 0}
                          >
                            <option value="">Selecciona un acta</option>
                            {actas.map((acta) => (
                              <option key={acta.id} value={acta.id}>
                                {acta.codigo} — {acta.nombre}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}

                      {!actasLoading && actas.length === 0 && !actasError && (
                        <p className="solicitud-detalle-page__status solicitud-detalle-page__status--error" role="alert">
                          No hay actas disponibles para esta instancia.
                        </p>
                      )}
                      {actasError && (
                        <p className="solicitud-detalle-page__status solicitud-detalle-page__status--error" role="alert">
                          {actasError}
                        </p>
                      )}

                      <div className="solicitud-detalle-page__modal-actions">
                        <button
                          className="solicitud-detalle-page__decision solicitud-detalle-page__decision--approve"
                          type="button"
                          onClick={handleConfirmApproval}
                          disabled={actasLoading || !selectedActaId}
                        >
                          Aprobar con acta
                        </button>
                        <button
                          className="solicitud-detalle-page__back"
                          type="button"
                          onClick={() => setShowActaSelection(false)}
                        >
                          Cancelar
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {showRejectionDialog && (
              <div
                className="solicitud-detalle-page__modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="rejection-title"
              >
                <button
                  className="solicitud-detalle-page__modal-backdrop"
                  type="button"
                  aria-label="Cancelar rechazo"
                  onClick={() => setShowRejectionDialog(false)}
                />
                <div className="solicitud-detalle-page__modal-dialog">
                  <h3 id="rejection-title">Motivo de rechazo</h3>
                  <p>Explica por qué se rechaza la solicitud. El motivo será visible en su detalle.</p>
                  <label className="solicitud-detalle-page__field">
                    <span>Motivo *</span>
                    <textarea
                      value={rejectionReason}
                      rows={4}
                      maxLength={1000}
                      autoFocus
                      onChange={(event) => {
                        setRejectionReason(event.target.value)
                        setRejectionReasonError(null)
                      }}
                      aria-invalid={Boolean(rejectionReasonError)}
                      aria-describedby={rejectionReasonError ? 'rejection-reason-error' : undefined}
                    />
                  </label>
                  {rejectionReasonError && (
                    <p
                      id="rejection-reason-error"
                      className="solicitud-detalle-page__status solicitud-detalle-page__status--error"
                      role="alert"
                    >
                      {rejectionReasonError}
                    </p>
                  )}
                  <div className="solicitud-detalle-page__modal-actions">
                    <button
                      className="solicitud-detalle-page__decision solicitud-detalle-page__decision--reject"
                      type="button"
                      onClick={handleConfirmRejection}
                    >
                      Confirmar rechazo
                    </button>
                    <button
                      className="solicitud-detalle-page__back"
                      type="button"
                      onClick={() => setShowRejectionDialog(false)}
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </ModuleLayout>
  )
}

export default SolicitudDetallePage
