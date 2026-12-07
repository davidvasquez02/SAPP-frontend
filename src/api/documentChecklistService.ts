import { httpGet } from '../shared/http/httpClient'
import type { DocumentChecklistItemDto } from './documentChecklistTypes'
import type { ApiResponse } from './types'

interface ChecklistParams {
  codigoTipoTramite: string | number
  tramiteId: number
  incluirContenido?: boolean
}

export const getChecklistDocumentos = async ({
  codigoTipoTramite,
  tramiteId,
  incluirContenido,
}: ChecklistParams): Promise<DocumentChecklistItemDto[]> => {
  const qs = new URLSearchParams({
    codigoTipoTramite: String(codigoTipoTramite),
    tramiteId: String(tramiteId),
  })

  if (incluirContenido != null) qs.set('incluirContenido', String(incluirContenido))

  const parsed = await httpGet<ApiResponse<DocumentChecklistItemDto[]>>(
    `/sapp/document?${qs.toString()}`,
  )

  if (!parsed.ok) {
    throw new Error(parsed.message || 'Consulta fallida')
  }

  return parsed.data
}
