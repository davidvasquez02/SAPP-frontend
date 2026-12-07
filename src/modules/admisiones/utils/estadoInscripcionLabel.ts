export const getEstadoInscripcionLabel = (estado?: string | null): string => {
  const label = (estado ?? '').trim().replaceAll('_', ' ')
  const normalized = label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  if (['ENCONST', 'EN CONSTRUCCION', 'POR CARGAR DOCUMENTOS'].includes(normalized)) {
    return 'POR CARGAR DOCUMENTOS'
  }
  return label
}
