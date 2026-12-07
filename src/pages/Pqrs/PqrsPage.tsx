import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  agregarDestinatarioPqrs,
  anotarPqrs,
  cambiarEstadoPqrs,
  descargarAdjuntoPqrs,
  eliminarDestinatarioPqrs,
  listarDestinatariosPqrs,
  listarPqrs,
  obtenerPqrs,
  responderPqrs,
  type EstadoPqrs,
  type PqrsDestinatarioDto,
  type PqrsDetalleDto,
  type PqrsResumenDto,
} from '../../api/pqrsService'
import { ModuleLayout } from '../../components'
import { formatearTamano } from '../../modules/pqrs/adjuntos'
import { downloadBase64File, openBase64InNewTab } from '../../shared/files/base64FileUtils'
import './PqrsPage.css'

const ESTADOS: { id: EstadoPqrs; label: string }[] = [
  { id: 'NUEVO', label: 'Nuevo' },
  { id: 'EN_REVISION', label: 'En revisión' },
  { id: 'RESUELTO', label: 'Resuelto' },
]
const etiquetaEstado = (estado: EstadoPqrs) => ESTADOS.find((e) => e.id === estado)?.label ?? estado
const formatFecha = (value: string) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })
}
const mensajeDe = (error: unknown, porDefecto: string) => (error instanceof Error ? error.message : porDefecto)
const Estado = ({ estado }: { estado: EstadoPqrs }) => (
  <span className={`pqrs__estado pqrs__estado--${estado.toLowerCase()}`}>{etiquetaEstado(estado)}</span>
)

const Destinatarios = () => {
  const [destinatarios, setDestinatarios] = useState<PqrsDestinatarioDto[]>([])
  const [correo, setCorreo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    listarDestinatariosPqrs()
      .then(setDestinatarios)
      .catch((err: unknown) => setError(mensajeDe(err, 'No fue posible cargar los correos.')))
  }, [])

  const ejecutar = async (accion: () => Promise<void>, porDefecto: string) => {
    setOcupado(true)
    setError(null)
    try {
      await accion()
      setDestinatarios(await listarDestinatariosPqrs())
    } catch (err) {
      setError(mensajeDe(err, porDefecto))
    } finally {
      setOcupado(false)
    }
  }

  const agregar = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void ejecutar(async () => {
      await agregarDestinatarioPqrs(correo)
      setCorreo('')
    }, 'No fue posible agregar el correo.')
  }

  return (
    <div className="pqrs__tarjeta">
      <form className="pqrs__agregar" onSubmit={agregar}>
        <label>
          <span>Correo</span>
          <input type="email" required value={correo} disabled={ocupado} onChange={(event) => setCorreo(event.target.value)} />
        </label>
        <button type="submit" className="pqrs__primario" disabled={ocupado || !correo.trim()}>Agregar</button>
      </form>
      {error ? <p className="pqrs__error" role="alert">{error}</p> : null}
      {destinatarios.length === 0 ? (
        <p className="pqrs__vacio">No hay correos configurados: nadie recibe el aviso de las solicitudes nuevas.</p>
      ) : (
        <ul className="pqrs__correos">
          {destinatarios.map((destinatario) => (
            <li key={destinatario.id}>
              <span>{destinatario.correo}</span>
              <button
                type="button"
                className="pqrs__secundario"
                disabled={ocupado}
                onClick={() => void ejecutar(() => eliminarDestinatarioPqrs(destinatario.id), 'No fue posible quitar el correo.')}
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

interface DetalleProps {
  ticket: PqrsDetalleDto
  onCambio: (ticket: PqrsDetalleDto) => void
  onCerrar: () => void
}

const Detalle = ({ ticket, onCambio, onCerrar }: DetalleProps) => {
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
    <article className="pqrs__tarjeta pqrs__detalle" aria-label={`Solicitud ${ticket.radicado}`}>
      <header className="pqrs__detalle-cabecera">
        <h2>{ticket.radicado}</h2>
        <label>
          <span>Estado</span>
          <select
            value={ticket.estado}
            disabled={ocupado}
            onChange={(event) => void ejecutar(() => cambiarEstadoPqrs(ticket.id, event.target.value as EstadoPqrs), 'Estado actualizado.')}
          >
            {ESTADOS.map((estado) => <option key={estado.id} value={estado.id}>{estado.label}</option>)}
          </select>
        </label>
        <button type="button" className="pqrs__secundario" onClick={onCerrar}>Cerrar</button>
      </header>

      <dl className="pqrs__datos">
        <div><dt>De</dt><dd>{ticket.nombreUsuario}</dd></div>
        <div><dt>Correo</dt><dd>{ticket.correoUsuario || '—'}</dd></div>
        <div><dt>Rol</dt><dd>{ticket.rolActivo || '—'}</dd></div>
        <div><dt>Pantalla</dt><dd>{ticket.pantalla || '—'}</dd></div>
        <div><dt>Fecha</dt><dd>{formatFecha(ticket.fechaCreacion)}</dd></div>
      </dl>

      <p className="pqrs__descripcion">{ticket.descripcion}</p>

      {ticket.adjuntos.length > 0 ? (
        <ul className="pqrs__adjuntos">
          {ticket.adjuntos.map((adjunto) => (
            <li key={adjunto.id}>
              <span>{adjunto.nombreArchivo} · {formatearTamano(adjunto.tamanoBytes)}</span>
              <button type="button" className="sapp-document-action" onClick={() => void abrirAdjunto(adjunto.id, 'ver')}>Ver</button>
              <button type="button" className="sapp-document-action" onClick={() => void abrirAdjunto(adjunto.id, 'descargar')}>Descargar</button>
            </li>
          ))}
        </ul>
      ) : null}

      {ticket.mensajes.length > 0 ? (
        <ol className="pqrs__mensajes">
          {ticket.mensajes.map((mensaje) => (
            <li key={mensaje.id} className={mensaje.interna ? 'pqrs__mensaje pqrs__mensaje--nota' : 'pqrs__mensaje'}>
              <strong>{mensaje.interna ? 'Nota interna' : 'Respuesta enviada'}</strong>
              <span>{mensaje.autorNombre} · {formatFecha(mensaje.fecha)}</span>
              <p>{mensaje.texto}</p>
            </li>
          ))}
        </ol>
      ) : null}

      <label className="pqrs__respuesta">
        <span>Respuesta o nota</span>
        <textarea rows={4} maxLength={4000} value={texto} disabled={ocupado} onChange={(event) => setTexto(event.target.value)} />
      </label>
      {error ? <p className="pqrs__error" role="alert">{error}</p> : null}
      {aviso ? <p className="pqrs__exito" role="status">{aviso}</p> : null}
      <div className="pqrs__acciones">
        <button
          type="button"
          className="pqrs__secundario"
          disabled={ocupado || !texto.trim()}
          onClick={() => void ejecutar(() => anotarPqrs(ticket.id, texto), 'Nota guardada.').then((ok) => ok && setTexto(''))}
        >
          Guardar nota interna
        </button>
        <button
          type="button"
          className="pqrs__primario"
          disabled={ocupado || !texto.trim()}
          onClick={() => void ejecutar(() => responderPqrs(ticket.id, texto), 'Respuesta enviada por correo.').then((ok) => ok && setTexto(''))}
        >
          Responder al usuario
        </button>
      </div>
    </article>
  )
}

const PqrsPage = () => {
  const [params, setParams] = useSearchParams()
  const [seccion, setSeccion] = useState<'solicitudes' | 'correos'>('solicitudes')
  const [filtro, setFiltro] = useState<EstadoPqrs | ''>('')
  const [tickets, setTickets] = useState<PqrsResumenDto[]>([])
  const [detalle, setDetalle] = useState<PqrsDetalleDto | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // el enlace del correo de aviso abre directamente la solicitud (?ticket=ID)
  const ticketId = Number(params.get('ticket')) || null

  const cargar = useCallback(async (estado: EstadoPqrs | '') => {
    try {
      setTickets(await listarPqrs(estado || undefined))
      setError(null)
    } catch (err) {
      setError(mensajeDe(err, 'No fue posible cargar las solicitudes.'))
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => {
    void cargar(filtro)
  }, [cargar, filtro])

  useEffect(() => {
    if (ticketId == null) return
    let vigente = true
    obtenerPqrs(ticketId)
      .then((data) => { if (vigente) setDetalle(data) })
      .catch((err: unknown) => { if (vigente) setError(mensajeDe(err, 'No fue posible abrir la solicitud.')) })
    return () => { vigente = false }
  }, [ticketId])

  const abierto = detalle && detalle.id === ticketId ? detalle : null

  return (
    <ModuleLayout title="Solicitudes de ayuda">
      <section className="pqrs">
        <div className="pqrs__pestanas" role="tablist" aria-label="Solicitudes de ayuda">
          <button type="button" role="tab" aria-selected={seccion === 'solicitudes'} onClick={() => setSeccion('solicitudes')}>Solicitudes</button>
          <button type="button" role="tab" aria-selected={seccion === 'correos'} onClick={() => setSeccion('correos')}>Correos de aviso</button>
        </div>

        {seccion === 'correos' ? <Destinatarios /> : (
          <>
            {error ? <p className="pqrs__error" role="alert">{error}</p> : null}

            {abierto ? (
              <Detalle
                key={abierto.id}
                ticket={abierto}
                onCambio={(actualizado) => { setDetalle(actualizado); void cargar(filtro) }}
                onCerrar={() => setParams({})}
              />
            ) : null}

            <label className="pqrs__filtro">
              <span>Estado</span>
              <select value={filtro} onChange={(event) => setFiltro(event.target.value as EstadoPqrs | '')}>
                <option value="">Todas</option>
                {ESTADOS.map((estado) => <option key={estado.id} value={estado.id}>{estado.label}</option>)}
              </select>
            </label>

            {cargando ? <p className="pqrs__vacio" role="status">Cargando solicitudes…</p> : null}
            {!cargando && tickets.length === 0 ? <p className="pqrs__vacio">No hay solicitudes.</p> : null}
            {!cargando && tickets.length > 0 ? (
              <div className="pqrs__tabla">
                <table>
                  <thead>
                    <tr><th>Radicado</th><th>Fecha</th><th>Usuario</th><th>Solicitud</th><th>Adjuntos</th><th>Estado</th><th>Acciones</th></tr>
                  </thead>
                  <tbody>
                    {tickets.map((ticket) => (
                      <tr key={ticket.id}>
                        <td>{ticket.radicado}</td>
                        <td>{formatFecha(ticket.fechaCreacion)}</td>
                        <td>{ticket.nombreUsuario}</td>
                        <td className="pqrs__resumen">{ticket.descripcion}</td>
                        <td>{ticket.cantidadAdjuntos}</td>
                        <td><Estado estado={ticket.estado} /></td>
                        <td>
                          <button type="button" className="pqrs__secundario" onClick={() => setParams({ ticket: String(ticket.id) })}>Ver</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </>
        )}
      </section>
    </ModuleLayout>
  )
}

export default PqrsPage
