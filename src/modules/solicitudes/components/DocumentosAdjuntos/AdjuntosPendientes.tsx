import { useCallback, useEffect, useState } from 'react'
import { getChecklistDocumentos } from '../../../../api/documentChecklistService'
import type { DocumentChecklistItemDto } from '../../../../api/documentChecklistTypes'
import type { DocumentUploadResponseDto } from '../../../../api/documentUploadTypes'
import type { ApiResponse } from '../../../../api/types'
import { HttpError, httpPost } from '../../../../shared/http/httpClient'
import { isPdfFile, PDF_FILE_ACCEPT } from '../../../../shared/files/pdfFile'
import { fileToBase64 } from '../../../../utils/fileToBase64'
import { sha256Hex } from '../../../../utils/sha256'
import { esCartaRespuestasTg } from '../../utils/documentosSolicitud'

interface AdjuntosPendientesProps {
  solicitudId: number
  codigoTipoTramite: string
  onUploaded: () => void
}

export default function AdjuntosPendientes({ solicitudId, codigoTipoTramite, onUploaded }: AdjuntosPendientesProps) {
  const [pendientes, setPendientes] = useState<DocumentChecklistItemDto[]>([])
  const [tipoId, setTipoId] = useState<number | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [cargado, setCargado] = useState('')
  const [saving, setSaving] = useState(false)

  const consultar = useCallback(async () => {
    setError('')
    try {
      const items = await getChecklistDocumentos({ tramiteId: solicitudId, codigoTipoTramite, incluirContenido: false })
      setPendientes(items.filter(item => !item.documentoCargado && !esCartaRespuestasTg(item.codigoTipoDocumentoTramite)))
    } catch (error) {
      setError(error instanceof Error ? error.message : 'No fue posible consultar los documentos pendientes.')
    }
  }, [codigoTipoTramite, solicitudId])

  useEffect(() => { void consultar() }, [consultar])

  const cargar = async () => {
    if (saving || tipoId == null || !file) return
    if (!isPdfFile(file) || file.size === 0) {
      setError('Selecciona un PDF con contenido.')
      return
    }
    setSaving(true)
    setError('')
    setCargado('')
    try {
      const response = await httpPost<ApiResponse<DocumentUploadResponseDto>>(
        `/sapp/document/solicitudes/${solicitudId}/pendiente`,
        {
          tipoDocumentoTramiteId: tipoId,
          nombreArchivo: file.name,
          contenidoBase64: await fileToBase64(file),
          mimeType: 'application/pdf',
          tamanoBytes: file.size,
          checksum: await sha256Hex(await file.arrayBuffer()),
        },
      )
      if (!response.ok || !response.data?.id) {
        throw new Error(response.message || 'El servidor no confirmó el documento.')
      }
      setPendientes(items => items.filter(item => item.idTipoDocumentoTramite !== tipoId))
      setTipoId(null)
      setFile(null)
      setCargado('Documento confirmado.')
      onUploaded()
    } catch (error) {
      setError(error instanceof HttpError && error.status === 413
        ? 'El servidor rechazó el archivo por su tamaño.'
        : error instanceof Error ? error.message : 'No fue posible adjuntar el documento.')
    } finally {
      setSaving(false)
    }
  }

  if (pendientes.length === 0 && !error && !cargado) return null
  return (
    <section className="solicitud-detalle-page__signature-actions" aria-label="Adjuntos pendientes">
      <h3>Adjuntos pendientes</h3>
      {error && <p role="alert">{error}</p>}
      {cargado && <p role="status">{cargado}</p>}
      {pendientes.length > 0 ? (
        <form onSubmit={event => { event.preventDefault(); void cargar() }}>
          <label>
            Tipo de documento pendiente
            <select value={tipoId ?? ''} disabled={saving} onChange={event => {
              setTipoId(event.target.value ? Number(event.target.value) : null)
              setFile(null)
            }}>
              <option value="">Selecciona el documento</option>
              {pendientes.map(item => (
                <option key={item.idTipoDocumentoTramite} value={item.idTipoDocumentoTramite}>
                  {item.nombreTipoDocumentoTramite}
                </option>
              ))}
            </select>
          </label>
          {tipoId != null && (
            <label>
              Archivo PDF pendiente
              <input key={tipoId} type="file" accept={PDF_FILE_ACCEPT} disabled={saving}
                onChange={event => setFile(event.target.files?.[0] ?? null)} />
            </label>
          )}
          <button type="submit" className="solicitud-detalle-page__save" disabled={!file || saving}>
            {saving ? 'Cargando PDF...' : 'Adjuntar PDF'}
          </button>
        </form>
      ) : error && <button type="button" onClick={() => void consultar()}>Reintentar consulta</button>}
    </section>
  )
}
