import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { crearPqrs } from '../../api/pqrsService'
import { useAuth } from '../../context/Auth'
import { agregarArchivos, formatearTamano } from '../../modules/pqrs/adjuntos'
import { FileSelectButton } from '../FileSelectButton/FileSelectButton'
import './AyudaPqrs.css'

const aBase64 = (archivo: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const resultado = String(reader.result)
      resolve(resultado.slice(resultado.indexOf(',') + 1))
    }
    reader.onerror = () => reject(new Error(`No fue posible leer ${archivo.name}.`))
    reader.readAsDataURL(archivo)
  })

/** Botón "?" siempre disponible: abre un panel para reportar un caso o pedir soporte. */
export const AyudaPqrs = () => {
  const { session } = useAuth()
  const { pathname } = useLocation()
  const [abierto, setAbierto] = useState(false)
  const [descripcion, setDescripcion] = useState('')
  const [archivos, setArchivos] = useState<File[]>([])
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [radicado, setRadicado] = useState<string | null>(null)

  useEffect(() => {
    if (!abierto) return
    const cerrarConEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAbierto(false)
    }
    window.addEventListener('keydown', cerrarConEscape)
    return () => window.removeEventListener('keydown', cerrarConEscape)
  }, [abierto])

  if (session?.kind !== 'SAPP') return null

  const elegirArchivos = (event: ChangeEvent<HTMLInputElement>) => {
    const resultado = agregarArchivos(archivos, Array.from(event.target.files ?? []))
    event.target.value = ''
    setArchivos(resultado.archivos)
    setError(resultado.error)
  }

  const enviar = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!descripcion.trim()) {
      setError('Escriba lo que quiere reportar.')
      return
    }
    setEnviando(true)
    setError(null)
    try {
      const adjuntos = await Promise.all(
        archivos.map(async (archivo) => ({
          nombreArchivo: archivo.name,
          mimeType: archivo.type,
          contenidoBase64: await aBase64(archivo),
        })),
      )
      const creado = await crearPqrs({
        descripcion: descripcion.trim(),
        pantalla: pathname,
        rolActivo: session.user.roles[0],
        adjuntos,
      })
      setRadicado(creado.radicado)
      setDescripcion('')
      setArchivos([])
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No fue posible enviar la solicitud.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      <button
        type="button"
        className="ayuda-pqrs__boton"
        aria-label="Soporte técnico"
        title="Soporte técnico"
        aria-expanded={abierto}
        onClick={() => setAbierto((valor) => !valor)}
      >
        ?
      </button>

      {abierto ? (
        <div
          className="ayuda-pqrs__fondo"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setAbierto(false)
          }}
        >
          <aside className="ayuda-pqrs__panel" role="dialog" aria-modal="true" aria-labelledby="ayuda-pqrs-titulo">
            <header className="ayuda-pqrs__cabecera">
              <h2 id="ayuda-pqrs-titulo">Soporte técnico</h2>
              <button type="button" aria-label="Cerrar" onClick={() => setAbierto(false)}>×</button>
            </header>

            <div className="ayuda-pqrs__alcance" role="note">
              <span className="ayuda-pqrs__alcance-icono" aria-hidden="true">i</span>
              <div>
                <strong>Solo para errores del sistema</strong>
                <p>
                  Use este formulario únicamente para reportar fallas de la plataforma. Si tiene dudas o inconvenientes
                  sobre procesos, trámites o reglas académicas, comuníquese directamente con Coordinación.
                </p>
              </div>
            </div>

            {radicado ? (
              <div className="ayuda-pqrs__enviada" role="status">
                <p>Solicitud enviada.</p>
                <p>Radicado: <strong>{radicado}</strong></p>
                <button type="button" className="ayuda-pqrs__secundario" onClick={() => setRadicado(null)}>
                  Enviar otra
                </button>
              </div>
            ) : (
              <form className="ayuda-pqrs__formulario" onSubmit={(event) => void enviar(event)}>
                <label>
                  <span>¿Qué necesita reportar?</span>
                  <textarea
                    rows={7}
                    maxLength={4000}
                    value={descripcion}
                    disabled={enviando}
                    autoFocus
                    onChange={(event) => setDescripcion(event.target.value)}
                  />
                </label>

                <FileSelectButton
                  accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                  multiple
                  mostrarLimite={false}
                  disabled={enviando}
                  onChange={elegirArchivos}
                >
                  Adjuntar archivos
                </FileSelectButton>
                <small>Hasta 3 archivos PDF, JPG o PNG de 5 MB.</small>

                {archivos.length > 0 ? (
                  <ul className="ayuda-pqrs__archivos">
                    {archivos.map((archivo, indice) => (
                      <li key={`${archivo.name}-${indice}`}>
                        <span>{archivo.name} · {formatearTamano(archivo.size)}</span>
                        <button
                          type="button"
                          aria-label={`Quitar ${archivo.name}`}
                          disabled={enviando}
                          onClick={() => setArchivos((actuales) => actuales.filter((_, i) => i !== indice))}
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}

                {error ? <p className="ayuda-pqrs__error" role="alert">{error}</p> : null}

                <button type="submit" className="ayuda-pqrs__enviar" disabled={enviando}>
                  {enviando ? 'Enviando…' : 'Enviar'}
                </button>
              </form>
            )}
          </aside>
        </div>
      ) : null}
    </>
  )
}
