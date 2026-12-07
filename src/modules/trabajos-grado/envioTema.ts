import type { SolicitudAcademicaDto } from '../solicitudes/api/types'
import { TIPO_TEMA_TRABAJO_GRADO_ID } from './constants'

const ESTADOS_CERRADOS = new Set(['APROBADA', 'RECHAZADA', 'NO_APROBADA', 'APLAZADA'])

/** Envíos de tema del estudiante, del primero al último. */
export const enviosDeTema = (solicitudes: SolicitudAcademicaDto[]): SolicitudAcademicaDto[] =>
  solicitudes.filter((solicitud) => solicitud.tipoSolicitudId === TIPO_TEMA_TRABAJO_GRADO_ID).sort((a, b) => a.id - b.id)

export const envioEnTramite = (envios: SolicitudAcademicaDto[]): SolicitudAcademicaDto | undefined =>
  envios.find((envio) => !ESTADOS_CERRADOS.has(envio.estadoSigla))

export const ordinalEnvio = (numero: number): string =>
  ['Primer envío', 'Segundo envío', 'Tercer envío'][numero - 1] ?? `Envío n.º ${numero}`
