import { useCallback, useEffect, useState } from 'react'
import { FileSelectButton } from '../../../../components/FileSelectButton/FileSelectButton'
import { getChecklistDocumentos } from '../../../../api/documentChecklistService'
import type { DocumentChecklistItemDto } from '../../../../api/documentChecklistTypes'
import type { DocumentUploadResponseDto } from '../../../../api/documentUploadTypes'
import type { ApiResponse } from '../../../../api/types'
import { HttpError, httpPost } from '../../../../shared/http/httpClient'
import { isPdfFile, PDF_FILE_ACCEPT } from '../../../../shared/files/pdfFile'
import { fileToBase64 } from '../../../../utils/fileToBase64'
import { sha256Hex } from '../../../../utils/sha256'
import { esCartaRespuestasTg } from '../../utils/documentosSolicitud'
import './AdjuntosPendientes.css'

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
    <section className="adjuntos-pendientes" aria-label="Adjuntos pendientes">
      <h3>Adjuntos pendientes</h3>
      {error && <p className="adjuntos-pendientes__message adjuntos-pendientes__message--error" role="alert">{error}</p>}
      {cargado && <p className="adjuntos-pendientes__message" role="status">{cargado}</p>}
      {pendientes.length > 0 ? (
        <form onSubmit={event => { event.preventDefault(); void cargar() }}>
          <div className="adjuntos-pendientes__fields">
            <label className="adjuntos-pendientes__field">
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
              <div className="adjuntos-pendientes__field">
                <span>Archivo PDF pendiente</span>
                <div className="adjuntos-pendientes__picker">
                  <FileSelectButton
                    key={tipoId}
                    accept={PDF_FILE_ACCEPT}
                    aria-label="Archivo PDF pendiente"
                    disabled={saving}
                    onChange={event => setFile(event.target.files?.[0] ?? null)}
                  >
                    Seleccionar PDF
                  </FileSelectButton>
                  {file && <span className="adjuntos-pendientes__filename" role="status">{file.name}</span>}
                </div>
              </div>
            )}
          </div>
          <div className="adjuntos-pendientes__actions">
            <button type="submit" className="adjuntos-pendientes__action" disabled={!file || saving}>
              {saving ? 'Cargando PDF...' : 'Adjuntar PDF'}
            </button>
          </div>
        </form>
      ) : error && (
        <div className="adjuntos-pendientes__actions">
          <button type="button" className="adjuntos-pendientes__action" onClick={() => void consultar()}>
            Reintentar consulta
          </button>
        </div>
      )}
    </section>
  )
}
