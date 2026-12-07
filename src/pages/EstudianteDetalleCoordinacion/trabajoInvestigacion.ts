import type { SolicitudAcademicaDto } from '../../modules/solicitudes/api/types'
import type { TipoProgramaAcademico } from '../../shared/domain/programaAcademico'
import { formatFechaSolicitudDocumental } from './solicitudesDocumentales.ts'

/**
 * Solicitudes que forman el trabajo de investigación del estudiante: el envío de tema, la propuesta y la defensa
 * (trabajo de investigación en maestría, tesis en doctorado) y el examen de candidatura doctoral.
 */
export const TIPOS_SOLICITUD_TRABAJO_INVESTIGACION: readonly string[] = [
  'TEMA_T',
  'PROP_TI_MISI',
  'DEF_TI_MISI',
  'PROP_TESIS_DCC',
  'DEF_TESIS_DCC',
  'CAND_DOCTORAL',
]

/** Cómo se llama este trabajo según el programa: en doctorado es la tesis; en maestría, el trabajo de investigación. */
export const etiquetaTrabajoInvestigacion = (programa: TipoProgramaAcademico | null): string =>
  programa === 'doctorado' ? 'Tesis Doctoral' : 'Trabajo de Investigación'

export const esSolicitudDeTrabajoInvestigacion = (solicitud: Pick<SolicitudAcademicaDto, 'tipoSolicitudCodigo'>): boolean =>
  TIPOS_SOLICITUD_TRABAJO_INVESTIGACION.includes((solicitud.tipoSolicitudCodigo ?? '').trim().toUpperCase())

type DatosActa = Pick<
  SolicitudAcademicaDto,
  'actaId' | 'actaCodigo' | 'actaNombre' | 'actaFechaCreacion' | 'actaTipoConsejo' | 'referenciaActa'
>

/**
 * El acta en la que se aprobó la solicitud ("Acta 12 · Consejo · 5 de marzo de 2026"). Los trámites de trabajo de grado
 * pueden traer una referencia libre en lugar de un acta cargada: en ese caso se muestra esa referencia. Sin ninguna de las
 * dos devuelve null.
 */
export const describirActaAprobacion = (solicitud: DatosActa): string | null => {
  const nombre = (solicitud.actaNombre ?? '').trim() || (solicitud.actaCodigo ?? '').trim()
  if (solicitud.actaId != null || nombre) {
    const partes = [nombre || `Acta #${solicitud.actaId}`]
    if (solicitud.actaTipoConsejo != null) partes.push(solicitud.actaTipoConsejo ? 'Consejo' : 'Comité')
    if (solicitud.actaFechaCreacion) partes.push(formatFechaSolicitudDocumental(solicitud.actaFechaCreacion))
    return partes.join(' · ')
  }
  const referencia = (solicitud.referenciaActa ?? '').trim()
  return referencia ? `Referencia: ${referencia}` : null
}
