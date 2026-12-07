import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { createConvocatoriaAdmision, createConvocatoriasAdmisionEnLote } from '../../api/convocatoriaAdmisionService'
import type {
  ConvocatoriaAdmisionDto,
  CreateConvocatoriaRequest,
} from '../../api/convocatoriaAdmisionTypes'
import type { ProfesorOption } from '../../mock/profesores.mock'
import { assignProfesoresToConvocatoria } from '../../services/convocatoriaProfesoresMockService'
import { ensurePeriodoForAdmision } from '../../services/ensurePeriodoService'
import type { ApiResponse } from '../../../../api/types'
import { httpGet } from '../../../../shared/http/httpClient'
import { fetchProfesores } from '../../services/profesoresMockService'
import './CreateConvocatoriaModal.css'
import { formatProgramaAcademico } from '../../../../shared/domain/programaAcademico'
import { getConvocatoriaCreateErrorMessage } from '../../utils/convocatoriaCreateError'

type ProgramaOption = {
  programaId: number
  programa: string
}

type PendingAssignment = {
  convocatoriaId: number
  profesoresUuid: string[]
}

type CreateConvocatoriaModalProps = {
  open: boolean
  convocatorias: ConvocatoriaAdmisionDto[]
  initialProgramaId?: number | null
  onClose: () => void
  onRefreshConvocatorias: () => Promise<ConvocatoriaAdmisionDto[]>
  onSuccess: (message: string) => void
}

type SubmitStep = 'idle' | 'verifying_periodo' | 'creating_periodo' | 'creating_convocatoria' | 'done'

type FormState = {
  programaId: string
  anio: string
  semestre: '1' | '2'
  cupos: string
  fechaInicio: string
  fechaFin: string
}

type FormErrors = Partial<Record<keyof FormState, string>> & {
  general?: string
  warning?: string
}

const PROGRAMAS_CREACION_CONJUNTA = [1, 2] as const
const OPCION_AMBOS_PROGRAMAS = 'ambos'

const nowYear = new Date().getFullYear()

const getDefaultDatesForSemester = (anio: number, semestre: 1 | 2) =>
  semestre === 1
    ? { inicio: `${anio}-01-01`, fin: `${anio}-06-30` }
    : { inicio: `${anio}-07-01`, fin: `${anio}-12-31` }

const initialDates = getDefaultDatesForSemester(nowYear, 1)

const AUTOMATIC_EVALUATORS = [
  { id: 'coordinador-posgrados', label: 'Coordinador Posgrados' },
  { id: 'director-escuela', label: 'Director de Escuela' },
] as const

const AUTOMATIC_EVALUATOR_PERSON_NAMES = ['Luis Carlos Gomez Florez', 'Fabio Martinez Carillo'] as const

const normalizeName = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()

const automaticEvaluatorPersonNames = new Set(AUTOMATIC_EVALUATOR_PERSON_NAMES.map(normalizeName))

const PROGRAMAS_ENDPOINT = '/sapp/programaAcademico'

type ProgramaAcademicoBackend = {
  id: number
  nombre: string
  nivel?: string | null
  codigoUis?: string | null
  codigo_uis?: string | null
  codigoIdp?: string | null
  codigo_idp?: string | null
  codigoNombre?: string | null
}

const buildProgramaLabel = (programa: ProgramaAcademicoBackend): string =>
  formatProgramaAcademico(programa)

const getProgramasAdmision = async (): Promise<ProgramaOption[]> => {
  const response = await httpGet<ApiResponse<ProgramaAcademicoBackend[]>>(PROGRAMAS_ENDPOINT)

  if (!response.ok) {
    throw new Error(response.message || 'No fue posible cargar los programas académicos.')
  }

  return (response.data ?? [])
    .map((programa) => ({
      programaId: programa.id,
      programa: buildProgramaLabel(programa),
    }))
    .sort((a, b) => a.programa.localeCompare(b.programa, 'es'))
}

const initialFormState: FormState = {
  programaId: '',
  anio: String(nowYear),
  semestre: '1',
  cupos: '12',
  fechaInicio: initialDates.inicio,
  fechaFin: initialDates.fin,
}

export const CreateConvocatoriaModal = ({
  open,
  convocatorias,
  initialProgramaId,
  onClose,
  onRefreshConvocatorias,
  onSuccess,
}: CreateConvocatoriaModalProps) => {
  const [formState, setFormState] = useState<FormState>(initialFormState)
  const [errors, setErrors] = useState<FormErrors>({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isLoadingOptions, setIsLoadingOptions] = useState(false)
  const [profesores, setProfesores] = useState<ProfesorOption[]>([])
  const [selectedProfesores, setSelectedProfesores] = useState<ProfesorOption[]>([])
  const [pendingAssignment, setPendingAssignment] = useState<PendingAssignment | null>(null)
  const [datesTouched, setDatesTouched] = useState(false)
  const [submitStep, setSubmitStep] = useState<SubmitStep>('idle')
  const [submitNote, setSubmitNote] = useState<string | null>(null)

  const [programas, setProgramas] = useState<ProgramaOption[]>([])

  useEffect(() => {
    if (!open) {
      return
    }

    let active = true

    const loadOptions = async () => {
      setIsLoadingOptions(true)
      try {
        const [profesoresData, programasData] = await Promise.all([
          fetchProfesores(),
          getProgramasAdmision(),
        ])

        if (!active) {
          return
        }

        const fallbackProgramas = convocatorias
          .map((convocatoria) => ({ programaId: convocatoria.programaId, programa: convocatoria.programa }))
          .filter((item, index, all) => all.findIndex((current) => current.programaId === item.programaId) === index)

        const resolvedProgramas = programasData.length > 0 ? programasData : fallbackProgramas
        const nextYear = new Date().getFullYear()
        const defaultDates = getDefaultDatesForSemester(nextYear, 1)

        const selectableProfesores = profesoresData.filter(
          (profesor) => !automaticEvaluatorPersonNames.has(normalizeName(profesor.nombre))
        )

        setProfesores(selectableProfesores)
        setProgramas(resolvedProgramas)
        const initialPrograma = resolvedProgramas.find(
          (programa) => programa.programaId === initialProgramaId
        ) ?? resolvedProgramas[0]
        setFormState({
          ...initialFormState,
          programaId: initialPrograma ? String(initialPrograma.programaId) : '',
          anio: String(nextYear),
          fechaInicio: defaultDates.inicio,
          fechaFin: defaultDates.fin,
        })
        setSelectedProfesores([])
        setPendingAssignment(null)
        setErrors({})
        setDatesTouched(false)
        setSubmitStep('idle')
        setSubmitNote(null)
      } catch {
        if (!active) {
          return
        }

        setErrors({ general: 'No fue posible cargar el catálogo de profesores.' })
      } finally {
        if (active) {
          setIsLoadingOptions(false)
          setIsSubmitting(false)
        }
      }
    }

    loadOptions()

    return () => {
      active = false
    }
  }, [convocatorias, initialProgramaId, open])

  useEffect(() => {
    if (!open) {
      return
    }

    const onEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) {
        onClose()
      }
    }

    window.addEventListener('keydown', onEsc)
    return () => window.removeEventListener('keydown', onEsc)
  }, [isSubmitting, onClose, open])

  useEffect(() => {
    if (datesTouched) {
      return
    }

    const anio = Number(formState.anio)
    const semestre = formState.semestre === '2' ? 2 : 1
    if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) {
      return
    }

    const defaultDates = getDefaultDatesForSemester(anio, semestre)
    setFormState((prev) => ({ ...prev, fechaInicio: defaultDates.inicio, fechaFin: defaultDates.fin }))
  }, [datesTouched, formState.anio, formState.semestre])

  if (!open) {
    return null
  }

  const validate = (): FormErrors => {
    const nextErrors: FormErrors = {}
    const cupos = Number(formState.cupos)
    const anio = Number(formState.anio)

    if (!formState.programaId) {
      nextErrors.programaId = 'Seleccione un programa.'
    }

    if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) {
      nextErrors.anio = 'Ingrese un año válido entre 2000 y 2100.'
    }

    if (!Number.isFinite(cupos) || cupos <= 0) {
      nextErrors.cupos = 'Los cupos deben ser mayores a 0.'
    }

    if (!formState.fechaInicio) {
      nextErrors.fechaInicio = 'La fecha de inicio es obligatoria.'
    }

    if (!formState.fechaFin) {
      nextErrors.fechaFin = 'La fecha de fin es obligatoria.'
    }

    if (formState.fechaInicio && formState.fechaFin && formState.fechaFin < formState.fechaInicio) {
      nextErrors.fechaFin = 'La fecha de fin no puede ser menor a la fecha de inicio.'
    }

    return nextErrors
  }

  const handleField = (field: keyof FormState, value: string) => {
    setFormState((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => ({ ...prev, [field]: undefined, general: undefined, warning: undefined }))
  }

  const handleDateField = (field: 'fechaInicio' | 'fechaFin', value: string) => {
    setDatesTouched(true)
    handleField(field, value)
  }

  const handleAddProfesor = (selectedUuid: string) => {
    if (!selectedUuid) {
      return
    }

    const profesor = profesores.find((item) => item.uuid === selectedUuid)
    if (!profesor) {
      return
    }

    setSelectedProfesores((prev) => {
      if (prev.some((item) => item.uuid === profesor.uuid)) {
        return prev
      }

      return [...prev, profesor]
    })

  }

  const handleRemoveProfesor = (profesorUuid: string) => {
    setSelectedProfesores((prev) => prev.filter((item) => item.uuid !== profesorUuid))
    setErrors((prev) => ({ ...prev, warning: undefined }))
  }

  const resolveCreatedConvocatoriaId = async (
    request: CreateConvocatoriaRequest,
    created?: ConvocatoriaAdmisionDto | void
  ): Promise<number> => {
    if (created && typeof created === 'object' && 'id' in created && created.id) {
      return created.id
    }

    const updated = await onRefreshConvocatorias()

    const match = updated
      .filter(
        (item) =>
          item.programaId === request.programaId &&
          item.periodoId === request.periodoId &&
          item.fechaInicio.split(' ')[0] === request.fechaInicio &&
          item.fechaFin.split(' ')[0] === request.fechaFin
      )
      .sort((a, b) => b.id - a.id)[0]

    if (!match) {
      throw new Error('Convocatoria creada, pero no se pudo resolver el identificador retornado.')
    }

    return match.id
  }

  const runAssignProfesores = async (convocatoriaId: number, profesoresUuid: string[]) => {
    await assignProfesoresToConvocatoria({ convocatoriaId, profesoresUuid })
    setPendingAssignment(null)
  }

  const permiteCreacionConjunta = PROGRAMAS_CREACION_CONJUNTA.every(
    id => programas.some(programa => programa.programaId === id),
  )

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()

    if (pendingAssignment) {
      try {
        setIsSubmitting(true)
        await runAssignProfesores(pendingAssignment.convocatoriaId, pendingAssignment.profesoresUuid)
        await onRefreshConvocatorias()
        onSuccess('Convocatoria creada y profesores asociados correctamente.')
        onClose()
      } catch (error) {
        setErrors({
          warning:
            error instanceof Error
              ? `Convocatoria creada, pero no se pudieron asignar profesores. ${error.message}`
              : 'Convocatoria creada, pero no se pudieron asignar profesores.',
        })
      } finally {
        setIsSubmitting(false)
      }
      return
    }

    const formErrors = validate()

    if (Object.keys(formErrors).length > 0) {
      setErrors(formErrors)
      return
    }

    const anio = Number(formState.anio)
    const semestre = formState.semestre === '2' ? 2 : 1

    try {
      setIsSubmitting(true)
      setSubmitNote(null)
      setSubmitStep('verifying_periodo')

      const ensured = await ensurePeriodoForAdmision({
        anio,
        semestre,
        fechaInicioDefault: formState.fechaInicio,
        fechaFinDefault: formState.fechaFin,
        descripcion: `Fechas admisiones ${anio}-${semestre} (auto)`,
      })

      if (ensured.existed) {
        setSubmitNote(`Se usó el periodo existente ${ensured.label}.`)
      } else {
        setSubmitStep('creating_periodo')
        setSubmitNote(`Se creó el periodo ${ensured.label} y se asociaron fechas para admisiones.`)
      }

      setSubmitStep('creating_convocatoria')

      // TODO: separar fechas del periodo académico de fechas de convocatoria cuando UX lo requiera.
      const payload: CreateConvocatoriaRequest = {
        programaId: Number(formState.programaId),
        periodoId: ensured.periodoId,
        cupos: Number(formState.cupos),
        fechaInicio: formState.fechaInicio,
        fechaFin: formState.fechaFin,
        observaciones: '',
      }

      const profesoresUuid = selectedProfesores.map((profesor) => profesor.uuid)
      if (formState.programaId === OPCION_AMBOS_PROGRAMAS) {
        const convocatorias = PROGRAMAS_CREACION_CONJUNTA.map(programaId => ({ ...payload, programaId }))
        await createConvocatoriasAdmisionEnLote(convocatorias, profesoresUuid)
        setSubmitStep('done')
        await onRefreshConvocatorias()
        onSuccess('Convocatorias de MISI y DCC creadas correctamente.')
        onClose()
        return
      }

      const created = await createConvocatoriaAdmision(payload)
      const convocatoriaId = await resolveCreatedConvocatoriaId(payload, created)

      if (profesoresUuid.length > 0) {
        try {
          await runAssignProfesores(convocatoriaId, profesoresUuid)
        } catch (error) {
          setPendingAssignment({ convocatoriaId, profesoresUuid })
          setErrors({
            warning:
              error instanceof Error
                ? `Convocatoria creada, pero no se pudieron asignar profesores. ${error.message}`
                : 'Convocatoria creada, pero no se pudieron asignar profesores.',
          })
          return
        }
      }

      setSubmitStep('done')
      await onRefreshConvocatorias()
      onSuccess(
        profesoresUuid.length > 0
          ? 'Convocatoria creada y profesores asociados correctamente.'
          : 'Convocatoria creada correctamente.'
      )
      onClose()
    } catch (error) {
      setSubmitStep('idle')
      setErrors({
        general: getConvocatoriaCreateErrorMessage(error, periodoSeleccionado),
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const availableProfesores = profesores.filter(
    (profesor) => !selectedProfesores.some((selected) => selected.uuid === profesor.uuid)
  )

  const periodoSeleccionado = `${formState.anio}-${formState.semestre}`

  return (
    <div className="create-convocatoria-modal" role="dialog" aria-modal="true">
      <button
        type="button"
        className="create-convocatoria-modal__backdrop"
        aria-label="Cerrar modal"
        onClick={onClose}
        disabled={isSubmitting}
      />

      <div className="create-convocatoria-modal__dialog">
        <div className="create-convocatoria-modal__header">
          <h2>Nueva convocatoria</h2>
        </div>

        <form className="create-convocatoria-modal__form" onSubmit={handleSubmit}>
          <label className="create-convocatoria-modal__field">
            Programa
            <select
              value={formState.programaId}
              onChange={(event) => handleField('programaId', event.target.value)}
              disabled={isSubmitting || isLoadingOptions || Boolean(pendingAssignment)}
            >
              <option value="">Seleccione...</option>
              {permiteCreacionConjunta && <option value={OPCION_AMBOS_PROGRAMAS}>Maestría y Doctorado</option>}
              {programas.map((programa) => (
                <option key={programa.programaId} value={programa.programaId}>
                  {programa.programa}
                </option>
              ))}
            </select>
            {errors.programaId ? (
              <span className="create-convocatoria-modal__error">{errors.programaId}</span>
            ) : null}
          </label>
          {formState.programaId === OPCION_AMBOS_PROGRAMAS && (
            <p className="create-convocatoria-modal__program-notice">
              Ambas convocatorias usarán las mismas fechas, cupos y docentes adicionales.
            </p>
          )}

          <label className="create-convocatoria-modal__field create-convocatoria-modal__year">
            Año
            <input
              type="number"
              min={2000}
              max={2100}
              value={formState.anio}
              onChange={(event) => handleField('anio', event.target.value)}
              disabled={isSubmitting || Boolean(pendingAssignment)}
            />
            {errors.anio ? (
              <span className="create-convocatoria-modal__error">{errors.anio}</span>
            ) : null}
          </label>

          <label className="create-convocatoria-modal__field">
            Semestre
            <select
              value={formState.semestre}
              onChange={(event) => handleField('semestre', event.target.value as '1' | '2')}
              disabled={isSubmitting || Boolean(pendingAssignment)}
            >
              <option value="1">1</option>
              <option value="2">2</option>
            </select>
          </label>

          <p className="create-convocatoria-modal__field create-convocatoria-modal__hint-block">
            Período seleccionado: <strong>{periodoSeleccionado}</strong>
          </p>

          <label className="create-convocatoria-modal__field">
            Cupos
            <input
              type="number"
              min={1}
              value={formState.cupos}
              onChange={(event) => handleField('cupos', event.target.value)}
              disabled={isSubmitting || Boolean(pendingAssignment)}
            />
            {errors.cupos ? (
              <span className="create-convocatoria-modal__error">{errors.cupos}</span>
            ) : null}
          </label>

          <label className="create-convocatoria-modal__field">
            Fecha inicio
            <input
              type="date"
              value={formState.fechaInicio}
              onChange={(event) => handleDateField('fechaInicio', event.target.value)}
              disabled={isSubmitting || Boolean(pendingAssignment)}
            />
            {errors.fechaInicio ? (
              <span className="create-convocatoria-modal__error">{errors.fechaInicio}</span>
            ) : null}
          </label>

          <label className="create-convocatoria-modal__field">
            Fecha fin
            <input
              type="date"
              value={formState.fechaFin}
              onChange={(event) => handleDateField('fechaFin', event.target.value)}
              disabled={isSubmitting || Boolean(pendingAssignment)}
            />
            {errors.fechaFin ? (
              <span className="create-convocatoria-modal__error">{errors.fechaFin}</span>
            ) : null}
          </label>

          <div className="create-convocatoria-modal__field create-convocatoria-modal__field--full">
            <span>Evaluadores</span>
            <div className="create-convocatoria-modal__profesor-picker">
              <select
                value=""
                onChange={(event) => handleAddProfesor(event.target.value)}
                disabled={isSubmitting || isLoadingOptions || Boolean(pendingAssignment)}
              >
                <option value="">Seleccione un evaluador adicional...</option>
                {availableProfesores.map((profesor) => (
                  <option key={profesor.uuid} value={profesor.uuid}>
                    {profesor.nombre}
                    {profesor.email ? ` (${profesor.email})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="create-convocatoria-modal__chips" aria-label="Evaluadores seleccionados">
              {AUTOMATIC_EVALUATORS.map((evaluador) => (
                <div
                  key={evaluador.id}
                  className="create-convocatoria-modal__chip create-convocatoria-modal__chip--automatic"
                >
                  <span className="create-convocatoria-modal__automatic-icon" aria-hidden="true">✓</span>
                  <div>
                    <strong>{evaluador.label}</strong>
                    <small>Evaluador incluido automáticamente</small>
                  </div>
                  <span className="create-convocatoria-modal__automatic-badge">Incluido</span>
                </div>
              ))}
              {selectedProfesores.length === 0 ? (
                <span className="create-convocatoria-modal__hint">
                  Puede agregar evaluadores adicionales desde el selector.
                </span>
              ) : (
                selectedProfesores.map((profesor) => (
                  <div key={profesor.uuid} className="create-convocatoria-modal__chip">
                    <div>
                      <strong>{profesor.nombre}</strong>
                      {profesor.email ? <small>{profesor.email}</small> : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveProfesor(profesor.uuid)}
                      disabled={isSubmitting || Boolean(pendingAssignment)}
                    >
                      Quitar
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {isSubmitting ? (
            <div className="create-convocatoria-modal__status create-convocatoria-modal__field--full" role="status">
              <p>{submitStep === 'verifying_periodo' ? 'Verificando periodo…' : 'Verificando periodo...'}</p>
              <p>{submitStep === 'creating_periodo' ? 'Creando periodo (si aplica)…' : 'Creando periodo (si aplica)...'}</p>
              <p>{submitStep === 'creating_convocatoria' ? 'Creando convocatoria…' : 'Creando convocatoria...'}</p>
              <p>{submitStep === 'done' ? 'Listo' : 'Listo'}</p>
            </div>
          ) : null}

          {submitNote ? <p className="create-convocatoria-modal__note create-convocatoria-modal__field--full">{submitNote}</p> : null}

          {errors.warning ? (
            <p className="create-convocatoria-modal__warning">{errors.warning}</p>
          ) : null}

          {errors.general ? (
            <p className="create-convocatoria-modal__error create-convocatoria-modal__error--general">
              {errors.general}
            </p>
          ) : null}

          <div className="create-convocatoria-modal__actions">
            <button
              type="button"
              className="create-convocatoria-modal__button create-convocatoria-modal__button--ghost"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancelar
            </button>
            <button type="submit" className="create-convocatoria-modal__button" disabled={isSubmitting}>
              {isSubmitting
                ? pendingAssignment
                  ? 'Reintentando...'
                  : 'Creando...'
                : pendingAssignment
                  ? 'Reintentar asignación'
                  : 'Crear convocatoria'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
