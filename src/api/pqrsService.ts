import { httpDelete, httpGet, httpPost, httpPut } from '../shared/http/httpClient'
import type { ApiResponse } from './types'

export type EstadoPqrs = 'NUEVO' | 'EN_REVISION' | 'RESUELTO'

export interface PqrsAdjuntoEnvio {
  nombreArchivo: string
  mimeType: string
  contenidoBase64: string
}

export interface PqrsCrearRequest {
  descripcion: string
  pantalla: string
  rolActivo?: string
  adjuntos: PqrsAdjuntoEnvio[]
}

export interface PqrsResumenDto {
  id: number
  radicado: string
  nombreUsuario: string
  correoUsuario: string | null
  rolActivo: string | null
  descripcion: string
  estado: EstadoPqrs
  fechaCreacion: string
  cantidadAdjuntos: number
}

export interface PqrsDetalleDto extends Omit<PqrsResumenDto, 'cantidadAdjuntos'> {
  pantalla: string | null
  fechaActualizacion: string
  adjuntos: { id: number; nombreArchivo: string; mimeType: string; tamanoBytes: number }[]
  mensajes: { id: number; autorNombre: string; texto: string; interna: boolean; fecha: string }[]
}

export interface PqrsDestinatarioDto {
  id: number
  correo: string
}

const BASE = '/sapp/pqrs'
const ADMIN = `${BASE}/admin`

export const crearPqrs = async (request: PqrsCrearRequest): Promise<{ id: number; radicado: string }> =>
  (await httpPost<ApiResponse<{ id: number; radicado: string }>>(BASE, request)).data

export const listarPqrs = async (estado?: EstadoPqrs): Promise<PqrsResumenDto[]> =>
  (await httpGet<ApiResponse<PqrsResumenDto[]>>(`${ADMIN}/tickets${estado ? `?estado=${estado}` : ''}`)).data ?? []

export const obtenerPqrs = async (id: number): Promise<PqrsDetalleDto> =>
  (await httpGet<ApiResponse<PqrsDetalleDto>>(`${ADMIN}/tickets/${id}`)).data

export const descargarAdjuntoPqrs = async (id: number, adjuntoId: number) =>
  (await httpGet<ApiResponse<{ nombreArchivo: string; mimeType: string; contenidoBase64: string }>>(
    `${ADMIN}/tickets/${id}/adjuntos/${adjuntoId}`,
  )).data

export const cambiarEstadoPqrs = async (id: number, estado: EstadoPqrs): Promise<PqrsDetalleDto> =>
  (await httpPut<ApiResponse<PqrsDetalleDto>>(`${ADMIN}/tickets/${id}/estado`, { estado })).data

export const responderPqrs = async (id: number, texto: string): Promise<PqrsDetalleDto> =>
  (await httpPost<ApiResponse<PqrsDetalleDto>>(`${ADMIN}/tickets/${id}/respuestas`, { texto })).data

export const anotarPqrs = async (id: number, texto: string): Promise<PqrsDetalleDto> =>
  (await httpPost<ApiResponse<PqrsDetalleDto>>(`${ADMIN}/tickets/${id}/notas`, { texto })).data

export const listarDestinatariosPqrs = async (): Promise<PqrsDestinatarioDto[]> =>
  (await httpGet<ApiResponse<PqrsDestinatarioDto[]>>(`${ADMIN}/destinatarios`)).data ?? []

export const agregarDestinatarioPqrs = async (correo: string): Promise<PqrsDestinatarioDto> =>
  (await httpPost<ApiResponse<PqrsDestinatarioDto>>(`${ADMIN}/destinatarios`, { correo })).data

export const eliminarDestinatarioPqrs = async (id: number): Promise<void> => {
  await httpDelete<ApiResponse<null>>(`${ADMIN}/destinatarios/${id}`)
}
