import { useEffect, useRef, useState } from 'react'
import { getSolicitudDocumentosAdjuntos } from '../../modules/solicitudes/api/solicitudDocumentosService'
import type { SolicitudAcademicaDto } from '../../modules/solicitudes/api/types'
import type { SolicitudDocumentoAdjuntoDto } from '../../modules/solicitudes/types/documentosAdjuntos'
import DocumentosAdjuntos from '../../modules/solicitudes/components/DocumentosAdjuntos/DocumentosAdjuntos'
import { formatFechaSolicitudDocumental } from './solicitudesDocumentales'
import { describirActaAprobacion } from './trabajoInvestigacion'

interface SolicitudDocumentosCardProps {
  solicitud: SolicitudAcademicaDto
  active: boolean
  /** Muestra el acta en la que se aprobó la solicitud. */
  mostrarActa?: boolean
}

const SolicitudDocumentosCard = ({ solicitud, active, mostrarActa = false }: SolicitudDocumentosCardProps) => {
  const [documentos, setDocumentos] = useState<SolicitudDocumentoAdjuntoDto[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const loadedRef = useRef(false)
  const codigoTipoTramite = solicitud.tipoTramiteCodigo?.trim() ?? ''
  const actaAprobacion = mostrarActa ? describirActaAprobacion(solicitud) : null

  useEffect(() => {
    if (!active || loadedRef.current || !codigoTipoTramite) return
    let ignore = false
    getSolicitudDocumentosAdjuntos({ tramiteId: solicitud.id, codigoTipoTramite })
      .then((data) => {
        if (ignore) return
        setDocumentos(data)
        loadedRef.current = true
      })
      .catch((err: unknown) => {
        if (ignore) return
        loadedRef.current = true
        setError(err instanceof Error ? err.message : 'No fue posible cargar los documentos de esta solicitud.')
      })
      .finally(() => {
        if (!ignore) setIsLoading(false)
      })
    return () => { ignore = true }
  }, [active, codigoTipoTramite, solicitud.id, retry])

  return (
    <article className="estudiante-detalle__tab-card">
      <header className="estudiante-detalle__tab-card-header">
        <h3>{solicitud.tipoSolicitud || 'Solicitud académica'} · #{solicitud.id}</h3>
        <span className="estudiante-detalle__badge estudiante-detalle__badge--neutral">{solicitud.estado}</span>
      </header>
      <div className="estudiante-detalle__tab-card-meta">
        <p>Fecha de registro: {formatFechaSolicitudDocumental(solicitud.fechaRegistro)}</p>
        {mostrarActa ? (
          <p>Acta de aprobación: {actaAprobacion ?? 'Sin acta asociada'}</p>
        ) : null}
      </div>
      {codigoTipoTramite ? (
        <DocumentosAdjuntos
          documentos={documentos}
          isLoading={isLoading}
          error={error}
          onRetry={() => {
            loadedRef.current = false
            setIsLoading(true)
            setError(null)
            setRetry((value) => value + 1)
          }}
        />
      ) : (
        <p className="estudiante-detalle__mini-status">Esta solicitud no tiene un tipo de trámite asociado para consultar sus documentos.</p>
      )}
    </article>
  )
}

export default SolicitudDocumentosCard
