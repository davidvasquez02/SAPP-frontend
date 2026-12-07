import { Link } from 'react-router-dom'
import './AvisoFirma.css'

/** SISTEMA: la firma se recoge en el sistema. ESTUDIANTE: se sube ya firmado. GENERAL: aún no se elige el trámite. */
export type ModoFirma = 'SISTEMA' | 'ESTUDIANTE' | 'GENERAL'

const CONTENIDO: Record<ModoFirma, { titulo: string; texto: string }> = {
  SISTEMA: {
    titulo: 'Esta solicitud se firma en el sistema',
    texto: 'No imprimas ni subas firmados los documentos que se generan aquí: llevan la firma de tu perfil y luego pasan a firma de tu director y la coordinación.',
  },
  ESTUDIANTE: {
    titulo: 'Sube los documentos ya firmados',
    texto: 'Esta solicitud no se envía a firma por el sistema. Los documentos que requieran firma deben llevarla antes de cargarlos.',
  },
  GENERAL: {
    titulo: 'Ten en cuenta las firmas',
    texto: 'Crédito condonable y su renovación se firman en el sistema. En las demás solicitudes debes subir los documentos ya firmados.',
  },
}

export const AvisoFirma = ({ modo }: { modo: ModoFirma }) => (
  <div className={`aviso-firma aviso-firma--${modo.toLowerCase()}`} role="note">
    <span className="aviso-firma__icono" aria-hidden="true">{modo === 'SISTEMA' ? '✓' : '!'}</span>
    <div>
      <strong>{CONTENIDO[modo].titulo}</strong>
      <p>{CONTENIDO[modo].texto}</p>
      {modo === 'SISTEMA' ? <Link to="/perfil">Revisar mi firma</Link> : null}
    </div>
  </div>
)
