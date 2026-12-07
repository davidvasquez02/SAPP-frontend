import type { EstadoPqrs } from '../../api/pqrsService'

export const ESTADOS: { id: EstadoPqrs; label: string }[] = [
  { id: 'NUEVO', label: 'Nuevo' },
  { id: 'EN_REVISION', label: 'En revisión' },
  { id: 'RESUELTO', label: 'Resuelto' },
]

export const etiquetaEstado = (estado: EstadoPqrs) => ESTADOS.find((e) => e.id === estado)?.label ?? estado

export const formatFecha = (value: string) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })
}

export const mensajeDe = (error: unknown, porDefecto: string) => (error instanceof Error ? error.message : porDefecto)
