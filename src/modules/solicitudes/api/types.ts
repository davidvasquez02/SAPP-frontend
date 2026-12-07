import type { ApiResponse } from '../../../api/types'

export type { ApiResponse }

export interface TipoSolicitudDto {
  id: number
  codigoNombre: string | null
  tramiteId?: number | null
  tipoTramiteId?: number | null
  nombre?: string | null
}


export interface EstadoSolicitudDto {
  id: number
  nombre: string
  sigla: string
}

export interface SolicitudAcademicaDto {
  id: number
  actaId?: number | null
  actaCodigo?: string | null
  actaNombre?: string | null
  actaFechaCreacion?: string | null
  actaTipoConsejo?: boolean | null
  /** Referencia libre de la aprobación en los trámites de trabajo de grado, en vez de un acta cargada. */
  referenciaActa?: string | null
  estudianteId: number
  estudiante: string
  codigoEstudianteUis: string
  programaAcademico: string
  tipoSolicitudId: number
  tipoSolicitudCodigo: string
  tipoSolicitud: string
  tipoTramiteCodigo?: string | null
  estadoId: number
  estadoSigla: string
  estado: string
  fechaRegistro: string
  fechaResolucion: string | null
  observaciones: string | null
  motivoRechazo?: string | null
  motivosCreditoCondonable?: string[] | null
  solicitudHomologacionesAsignaturas?: SolicitudHomologacionAsignaturaDetalleDto[] | null
  tituloTrabajo?: string | null
  resumenTrabajo?: string | null
  solicitudCreditoCondonable?: SolicitudCreditoCondonableDetalleDto | null
}

export interface SolicitudCreditoCondonableDetalleDto {
  id: number
  modalidadId: number
  modalidadNombre: string
  personaAsignadaId: number | null
  personaAsignadaNombre: string | null
  solicitudAcademicaId: number
}

export interface SolicitudHomologacionAsignaturaDetalleDto {
  id: number
  asignaturaOrigenId: number
  asignaturaOrigenCodigo: string | null
  asignaturaOrigenNombre: string
  asignaturaDestinoId: number
  asignaturaDestinoCodigo: string | null
  asignaturaDestinoNombre: string
}

export interface HomologacionHistorialDto extends SolicitudHomologacionAsignaturaDetalleDto {
  fechaHomologacion: string
  activa: boolean
  actaId: number | null
  actaCodigo: string | null
  actaNombre: string | null
}

export interface SolicitudHistorialDto {
  estadoNuevoSigla: string
  estadoNuevo: string
  fecha: string
  responsable: string | null
  detalle: string | null
}

export interface CreateSolicitudRequestDto {
  estudianteId: number
  tipoSolicitudId: number
  fechaResolucion: string | null
  observaciones: string
  modalidadId?: number
  motivosCreditoCondonable?: string[]
  solicitudHomologacionesAsignaturas?: SolicitudHomologacionAsignaturaRequestDto[]
  tituloTrabajo?: string
  resumenTrabajo?: string
  solicitudBaseId?: number
}

export interface CreateSolicitudResponseDto {
  id: number
  tipoTramiteCodigo?: string | null
}

export interface PreviewSolicitudCreditoRequestDto {
  estudianteId: number
  tipoSolicitudId: number
  observaciones: string
  modalidadId: number
  motivosCreditoCondonable?: string[]
  ciudadExpedicionDocumento: string
  actividadesCreditoCondonable?: string[]
  periodoAcademicoInicioCreditoCon?: string
  direccionEstudiante?: string
  telefonoEstudiante?: string
  correoEstudiante?: string
  intensidadHorariaSemanal?: number
  horasSemestre?: number
  solicitudHomologacionesAsignaturas: SolicitudHomologacionAsignaturaRequestDto[]
}

export interface PreviewSolicitudCreditoResponseDto {
  tipoDocumentoId?: number
  tipoDocumentoCodigo?: string
  tipoDocumentoNombre?: string
  plantillaSigla?: string
  base64DocumentoContenido: string
  mimeTypeDocumentoContenido: string
}

export type SolicitudHomologacionAsignaturaRequestDto =
  | {
      asignatura_origen_id: number
      asignatura_destino_id: number
    }
  | {
      nombreAsignaturaExterna: string
      codigoAsignaturaExterna: string
      asignatura_destino_id: number
    }

export interface ModalidadContraprestacionDto {
  id: number
  nombre: string
}

export interface AsignaturaCatalogoDto {
  id: number
  codigo: string | null
  nombre: string
}

export interface AsignaturaExternaDto extends AsignaturaCatalogoDto {
  activo: boolean
}
