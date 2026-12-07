import { useState } from 'react'
import { downloadBase64File } from '../../../shared/files/base64FileUtils'
import { descargarCorreccionesJurado } from './api'
import './DescargarCorreccionesJurado.css'

interface DescargarCorreccionesJuradoProps {
  solicitudId: number
  evaluacionId: number
}

const DescargarCorreccionesJurado = ({ solicitudId, evaluacionId }: DescargarCorreccionesJuradoProps) => {
  const [descargando, setDescargando] = useState(false)
  const [error, setError] = useState(false)

  const descargar = async () => {
    setDescargando(true)
    setError(false)
    try {
      const archivo = await descargarCorreccionesJurado(solicitudId, evaluacionId)
      downloadBase64File(archivo.contenidoBase64, archivo.mimeType, archivo.nombreArchivo)
    } catch {
      setError(true)
    } finally {
      setDescargando(false)
    }
  }

  return (
    <div className="descargar-correcciones-jurado">
      <button type="button" disabled={descargando} onClick={() => void descargar()}>
        {descargando ? 'Descargando PDF…' : 'Descargar PDF de correcciones'}
      </button>
      {error && <small role="alert">No fue posible descargar el PDF de correcciones.</small>}
    </div>
  )
}

export default DescargarCorreccionesJurado
