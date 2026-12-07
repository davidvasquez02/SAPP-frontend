export const MAXIMO_ADJUNTOS = 3
export const MAXIMO_BYTES = 5 * 1024 * 1024
export const TIPOS_PERMITIDOS: readonly string[] = ['application/pdf', 'image/jpeg', 'image/png']

type Archivo = Pick<File, 'name' | 'size' | 'type'>

/**
 * Suma los archivos nuevos a los ya elegidos respetando los límites (3 archivos PDF, JPG o PNG de 5 MB). Los que no
 * cumplen se descartan y `error` explica el primer motivo.
 */
export const agregarArchivos = <T extends Archivo>(actuales: T[], nuevos: T[]): { archivos: T[]; error: string | null } => {
  const archivos = [...actuales]
  let error: string | null = null
  for (const archivo of nuevos) {
    if (!TIPOS_PERMITIDOS.includes(archivo.type)) {
      error ??= `${archivo.name}: solo se admiten PDF, JPG o PNG.`
    } else if (archivo.size > MAXIMO_BYTES) {
      error ??= `${archivo.name}: supera los 5 MB.`
    } else if (archivos.length >= MAXIMO_ADJUNTOS) {
      error ??= `Puede adjuntar máximo ${MAXIMO_ADJUNTOS} archivos.`
    } else {
      archivos.push(archivo)
    }
  }
  return { archivos, error }
}

export const formatearTamano = (bytes: number): string =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`
