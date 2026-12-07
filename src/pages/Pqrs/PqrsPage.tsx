import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  agregarDestinatarioPqrs,
  eliminarDestinatarioPqrs,
  listarDestinatariosPqrs,
  listarPqrs,
  obtenerPqrs,
  type EstadoPqrs,
  type PqrsDestinatarioDto,
  type PqrsDetalleDto,
  type PqrsResumenDto,
} from '../../api/pqrsService'
import { BackButton, ModuleLayout } from '../../components'
import { ESTADOS, etiquetaEstado, formatFecha, mensajeDe } from './formato'
import { PqrsDetalle } from './PqrsDetalle'
import './PqrsPage.css'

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
  const volver = () => {
    setError(null)
    setParams({})
  }

  return (
    <ModuleLayout title="Solicitudes de ayuda">
      <section className="pqrs">
        {ticketId != null ? (
          <>
            <BackButton onClick={volver}>Volver a las solicitudes</BackButton>
            {error ? <p className="pqrs__error" role="alert">{error}</p> : null}
            {abierto ? (
              <PqrsDetalle
                key={abierto.id}
                ticket={abierto}
                onCambio={(actualizado) => { setDetalle(actualizado); void cargar(filtro) }}
              />
            ) : error ? null : <p className="pqrs__vacio" role="status">Cargando solicitud…</p>}
          </>
        ) : (
          <>
            <div className="pqrs__pestanas" role="tablist" aria-label="Solicitudes de ayuda">
              <button type="button" role="tab" aria-selected={seccion === 'solicitudes'} onClick={() => setSeccion('solicitudes')}>Solicitudes</button>
              <button type="button" role="tab" aria-selected={seccion === 'correos'} onClick={() => setSeccion('correos')}>Correos de aviso</button>
            </div>

            {seccion === 'correos' ? <Destinatarios /> : (
              <>
                {error ? <p className="pqrs__error" role="alert">{error}</p> : null}

                <div className="sapp-filters-panel pqrs__filtros">
                  <label className="sapp-filter-field">
                    <span>Estado</span>
                    <select value={filtro} onChange={(event) => setFiltro(event.target.value as EstadoPqrs | '')}>
                      <option value="">Todas</option>
                      {ESTADOS.map((estado) => <option key={estado.id} value={estado.id}>{estado.label}</option>)}
                    </select>
                  </label>
                </div>

                {cargando ? <p className="pqrs__vacio" role="status">Cargando solicitudes…</p> : null}
                {!cargando && tickets.length === 0 ? <p className="pqrs__vacio">No hay solicitudes.</p> : null}
                {!cargando && tickets.length > 0 ? (
                  <div className="sapp-table-shell">
                    <table className="sapp-table">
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
                              <button type="button" className="sapp-document-action" onClick={() => setParams({ ticket: String(ticket.id) })}>Ver</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </>
            )}
          </>
        )}
      </section>
    </ModuleLayout>
  )
}

export default PqrsPage
