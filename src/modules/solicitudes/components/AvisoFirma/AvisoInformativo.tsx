import type { ReactNode } from 'react'
import './AvisoFirma.css'

/** Aviso informativo del sistema: ícono "i", título y contenido. */
export const AvisoInformativo = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <div className="aviso-firma" role="note">
    <span className="aviso-firma__icono" aria-hidden="true">i</span>
    <div>
      <strong>{titulo}</strong>
      {children}
    </div>
  </div>
)
