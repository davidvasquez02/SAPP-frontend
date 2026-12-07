import { HttpError, httpGet } from '../../../shared/http/httpClient'
import type { ApiResponse } from './types'

export type EvaluacionEstadoResult =
  | { status: 'NOT_STARTED' }
  | { status: 'STARTED' }

export async function getEvaluacionEstado(
  inscripcionId: number,
): Promise<EvaluacionEstadoResult> {
  let response: ApiResponse<unknown>
  try {
    response = await httpGet<ApiResponse<unknown>>(
      `/sapp/evaluacionAdmision/info?inscripcionId=${inscripcionId}`,
    )
  } catch (error) {
    if (error instanceof HttpError && error.status === 404 &&
        /^No se ha iniciado proceso de evaluaci[oó]n para esta inscripci[oó]n[.]?$/i.test(error.message.trim())) {
      return { status: 'NOT_STARTED' }
    }
    throw error
  }

  if (response.ok === true) {
    return { status: 'STARTED' }
  }

  if (response.ok === false && response.data == null) {
    return { status: 'NOT_STARTED' }
  }

  throw new Error(response.message || 'No fue posible validar el estado de la evaluación.')
}
