export type IdiomaEvaluadorCandidato = 'ES' | 'EN'

export interface EvaluadorCandidatoDto {
  id: number
  nombre: string
  tratamiento: string | null
  tratamientoEn: string | null
  correo: string
  institucion: string | null
  externo: boolean
  idioma: IdiomaEvaluadorCandidato
  areasInvestigacion: string | null
  googleScholar: string | null
  notas: string | null
  activo: boolean
  fechaRegistro: string
}

export interface EvaluadorCandidatoRequest {
  nombre: string
  tratamiento?: string
  correo: string
  institucion?: string
  externo: boolean
  idioma: IdiomaEvaluadorCandidato
  areasInvestigacion?: string
  googleScholar?: string
  notas?: string
}
