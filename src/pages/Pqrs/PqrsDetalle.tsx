import { useState } from 'react'
import {
  anotarPqrs,
  cambiarEstadoPqrs,
  descargarAdjuntoPqrs,
  responderPqrs,
  type PqrsDetalleDto,
} from '../../api/pqrsService'
import { formatRoleDisplay } from '../../modules/auth/roles/activeRole'
import { formatearTamano } from '../../modules/pqrs/adjuntos'
import { downloadBase64File, openBase64InNewTab } from '../../shared/files/base64FileUtils'
import { ESTADOS, formatFecha, mensajeDe } from './formato'

const iniciales = (nombre: string) =>
  nombre.trim().split(/\s+/).slice(0, 2).map((parte) => parte.charAt(0).toUpperCase()).join('')

interface PqrsDetalleProps {
  ticket: PqrsDetalleDto
  onCambio: (ticket: PqrsDetalleDto) => void
}

export const PqrsDetalle = ({ ticket, onCambio }: PqrsDetalleProps) => {
  const [texto, setTexto] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const ejecutar = async (accion: () => Promise<PqrsDetalleDto>, exito: string) => {
    setOcupado(true)
    setError(null)
    setAviso(null)
    try {
      onCambio(await accion())
      setAviso(exito)
      return true
    } catch (err) {
      setError(mensajeDe(err, 'No fue posible completar la acción.'))
      return false
    } finally {
      setOcupado(false)
    }
  }

  const enviarTexto = async (accion: typeof responderPqrs, exito: string) => {
    if (await ejecutar(() => accion(ticket.id, texto), exito)) setTexto('')
  }

  const abrirAdjunto = async (adjuntoId: number, accion: 'ver' | 'descargar') => {
    setError(null)
    try {
      const archivo = await descargarAdjuntoPqrs(ticket.id, adjuntoId)
      if (accion === 'ver') openBase64InNewTab(archivo.contenidoBase64, archivo.mimeType, archivo.nombreArchivo)
      else downloadBase64File(archivo.contenidoBase64, archivo.mimeType, archivo.nombreArchivo)
    } catch (err) {
      setError(mensajeDe(err, 'No fue posible abrir el archivo.'))
    }
  }

  return (
    <article className="pqrs-detalle" aria-label={`Solicitud ${ticket.radicado}`}>
      <header className="pqrs-detalle__header">
        <div>
          <p>Solicitud de ayuda · {formatFecha(ticket.fechaCreacion)}</p>
          <h2>{ticket.radicado}</h2>
        </div>
        <div className="pqrs-detalle__estados" role="group" aria-label="Estado de la solicitud">
          {ESTADOS.map((estado) => (
            <button
              key={estado.id}
              type="button"
              className={`pqrs-detalle__estado pqrs-detalle__estado--${estado.id.toLowerCase()}`}
              aria-pressed={ticket.estado === estado.id}
              disabled={ocupado}
              onClick={() => {
                if (ticket.estado !== estado.id) {
                  void ejecutar(() => cambiarEstadoPqrs(ticket.id, estado.id), 'Estado actualizado.')
                }
              }}
            >
              {estado.label}
            </button>
          ))}
        </div>
      </header>

      <section className="pqrs-detalle__solicitante" aria-label="Datos del solicitante">
        <div className="pqrs-detalle__persona">
          <span className="pqrs-detalle__avatar" aria-hidden="true">{iniciales(ticket.nombreUsuario)}</span>
          <div>
            <strong>{ticket.nombreUsuario}</strong>
            {ticket.correoUsuario ? <a href={`mailto:${ticket.correoUsuario}`}>{ticket.correoUsuario}</a> : null}
          </div>
        </div>
        <dl>
          <div>
            <dt>Rol</dt>
            <dd>{ticket.rolActivo ? formatRoleDisplay(ticket.rolActivo) : '—'}</dd>
          </div>
          <div>
            <dt>Enviada desde</dt>
            <dd>{ticket.pantalla || '—'}</dd>
          </div>
        </dl>
      </section>

      <section className="pqrs-detalle__bloque" aria-labelledby="pqrs-mensaje">
        <h3 id="pqrs-mensaje">Mensaje</h3>
        <p className="pqrs-detalle__texto">{ticket.descripcion}</p>

        {ticket.adjuntos.length > 0 ? (
          <ul className="pqrs-detalle__adjuntos" aria-label="Archivos adjuntos">
            {ticket.adjuntos.map((adjunto) => (
              <li key={adjunto.id}>
                <span className="pqrs-detalle__tipo" aria-hidden="true">
                  {adjunto.mimeType === 'application/pdf' ? 'PDF' : 'IMG'}
                </span>
                <div>
                  <strong>{adjunto.nombreArchivo}</strong>
                  <small>{formatearTamano(adjunto.tamanoBytes)}</small>
                </div>
                <button type="button" className="sapp-document-action" onClick={() => void abrirAdjunto(adjunto.id, 'ver')}>Ver</button>
                <button type="button" className="sapp-document-action" onClick={() => void abrirAdjunto(adjunto.id, 'descargar')}>Descargar</button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {ticket.mensajes.length > 0 ? (
        <section className="pqrs-detalle__bloque" aria-labelledby="pqrs-seguimiento">
          <h3 id="pqrs-seguimiento">Seguimiento</h3>
          <ol className="pqrs-detalle__seguimiento">
            {ticket.mensajes.map((mensaje) => (
              <li key={mensaje.id} className={mensaje.interna ? 'pqrs-detalle__nota' : undefined}>
                <span aria-hidden="true" />
                <div>
                  <strong>{mensaje.interna ? 'Nota interna' : 'Respuesta enviada'}</strong>
                  <small>{mensaje.autorNombre} · {formatFecha(mensaje.fecha)}</small>
                  <p className="pqrs-detalle__texto">{mensaje.texto}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <section className="pqrs-detalle__bloque" aria-labelledby="pqrs-responder">
        <h3 id="pqrs-responder">Responder</h3>
        <textarea
          rows={4}
          maxLength={4000}
          aria-label="Respuesta o nota"
          placeholder="Escriba la respuesta o una nota interna"
          value={texto}
          disabled={ocupado}
          onChange={(event) => setTexto(event.target.value)}
        />
        {error ? <p className="pqrs__error" role="alert">{error}</p> : null}
        {aviso ? <p className="pqrs__exito" role="status">{aviso}</p> : null}
        <div className="pqrs-detalle__acciones">
          <button
            type="button"
            className="pqrs__secundario"
            disabled={ocupado || !texto.trim()}
            onClick={() => void enviarTexto(anotarPqrs, 'Nota guardada.')}
          >
            Guardar nota interna
          </button>
          <button
            type="button"
            className="pqrs__primario"
            disabled={ocupado || !texto.trim()}
            onClick={() => void enviarTexto(responderPqrs, 'Respuesta enviada por correo.')}
          >
            Responder al usuario
          </button>
        </div>
      </section>
    </article>
  )
}
