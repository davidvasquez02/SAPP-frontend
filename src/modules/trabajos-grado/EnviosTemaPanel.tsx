import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { getSolicitudesAcademicasByEstudiante } from '../solicitudes/api/solicitudesAcademicasService'
import type { SolicitudAcademicaDto } from '../solicitudes/api/types'
import StatusBadge from '../solicitudes/components/StatusBadge/StatusBadge'
import { enviosDeTema, ordinalEnvio } from './envioTema'
import './EnviosTemaPanel.css'

/** Para coordinación: si es la primera vez que el estudiante envía el tema y, si no, las solicitudes anteriores. */
export const EnviosTemaPanel = ({ solicitud }: { solicitud: SolicitudAcademicaDto }) => {
  const { pathname } = useLocation()
  const [envios, setEnvios] = useState<SolicitudAcademicaDto[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let vigente = true
    getSolicitudesAcademicasByEstudiante(solicitud.estudianteId)
      .then((solicitudes) => { if (vigente) setEnvios(enviosDeTema(solicitudes)) })
      .catch(() => { if (vigente) setError(true) })
    return () => { vigente = false }
  }, [solicitud.estudianteId])

  const anteriores = envios?.filter((envio) => envio.id < solicitud.id) ?? []

  return (
    <section className="envios-tema" aria-label="Historial de envíos de tema">
      <header>
        <h3>Envío de tema</h3>
        {envios ? <span className="envios-tema__numero">{ordinalEnvio(anteriores.length + 1)}</span> : null}
      </header>
      {error ? <p role="alert">No fue posible consultar los envíos anteriores.</p> : null}
      {!envios && !error ? <p role="status">Consultando envíos anteriores…</p> : null}

      {anteriores.length > 0 ? (
        <>
          <div className="envios-tema__motivo">
            <strong>Motivo de este nuevo envío</strong>
            <p>{solicitud.observaciones?.trim() || 'Sin motivo registrado.'}</p>
          </div>
          <ul>
            {anteriores.map((envio, indice) => (
              <li key={envio.id}>
                <div>
                  <strong>{ordinalEnvio(indice + 1)} · Solicitud #{envio.id}</strong>
                  <small>{envio.fechaRegistro}</small>
                  {envio.motivoRechazo?.trim() ? <p>Motivo de rechazo: {envio.motivoRechazo}</p> : null}
                </div>
                <StatusBadge estado={envio.estadoSigla || envio.estado} programaAcademico={envio.programaAcademico} />
                <Link className="sapp-document-action" to={pathname.replace(/\d+\/?$/, String(envio.id))}>Ver solicitud</Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  )
}
