import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { ScrollText, UsersRound } from "lucide-react";
import { BackButton, ModuleLayout } from "../../components";
import { ROLES, hasAnyRole } from "../../auth/roleGuards";
import { useAuth } from "../../context/Auth";
import { etiquetaPrograma } from "../../shared/domain/programaAcademico";
import { addEvaluadorConvocatoria, downloadDocumentosAspirantesConvocatoria, getConvocatoriasAdmision, getDocentesEvaluadores, getEvaluadoresConvocatoria, removeEvaluadorConvocatoria } from "../../modules/admisiones/api/convocatoriaAdmisionService";
import { downloadBlobFile } from "../../shared/files/base64FileUtils";
import type { ConvocatoriaAdmisionDto, DocenteEvaluadorOption, EvaluadorConvocatoriaDto } from "../../modules/admisiones/api/convocatoriaAdmisionTypes";
import { getInscripcionesByConvocatoria } from "../../modules/admisiones/api/inscripcionAdmisionService";
import type { InscripcionAdmisionDto } from "../../modules/admisiones/api/types";
import type { AspiranteCreateResponseDto } from "../../modules/admisiones/api/aspiranteCreateTypes";
import { CreateAspiranteModal } from "../../modules/admisiones/components/CreateAspiranteModal/CreateAspiranteModal";
import { CargarAspirantesExcelModal } from "../../modules/admisiones/components/CargarAspirantesExcelModal/CargarAspirantesExcelModal";
import type { ResultadoCargueAspirantes } from "../../modules/admisiones/components/CargarAspirantesExcelModal/CargarAspirantesExcelModal";
import { CreateEstudianteModal } from "../../modules/admisiones/components/CreateEstudianteModal/CreateEstudianteModal";
import { EvaluadoresConvocatoriaDialog } from "../../modules/admisiones/components/EvaluadoresConvocatoriaDialog";
import { EditConvocatoriaModal } from "../../modules/admisiones/components/EditConvocatoriaModal";
import StudentCard from "../../modules/admisiones/components/StudentCard/StudentCard";
import { isConvocatoriaVigente } from "../../modules/admisiones/utils/convocatoriaEstado";
import { getNombreCompletoAspirante } from "../../modules/admisiones/utils/aspiranteNombre";
import { getAspiranteFotoSrc } from "../../modules/admisiones/utils/aspiranteFoto";
import {
  filterAspirantes,
  paginateAspirantes,
} from "../../modules/admisiones/utils/aspirantesList";
import { resolveProgramaIdFromInscripciones } from "../../modules/admisiones/utils/resolveProgramaId";
import "./ConvocatoriaDetallePage.css";

/** "2026-03-05" -> "05/03/2026"; si no tiene ese formato se deja como llega. */
const formatFechaCorta = (value: string) => {
  const [anio, mes, dia] = (value.trim().split(/[ T]/)[0] ?? "").split("-");
  return anio && mes && dia ? `${dia}/${mes}/${anio}` : value;
};

const normalizeEstado = (estado?: string | null) =>
  (estado ?? "").trim().toUpperCase().replaceAll(" ", "_");

type ToastFeedback = {
  message: string;
  tone: "success" | "warning";
};

const ConvocatoriaDetallePage = () => {
  const { convocatoriaId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { session } = useAuth();

  const [inscripciones, setInscripciones] = useState<InscripcionAdmisionDto[]>(
    [],
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastFeedback | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [excelAspirantes, setExcelAspirantes] = useState<File | null>(null);
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const [aspirantesQuery, setAspirantesQuery] = useState("");
  const [aspirantesPage, setAspirantesPage] = useState(1);
  const [selectedAspirante, setSelectedAspirante] =
    useState<InscripcionAdmisionDto | null>(null);
  const [createdAspiranteIds, setCreatedAspiranteIds] = useState<Set<number>>(
    () => new Set(),
  );
  const [convocatoria, setConvocatoria] =
    useState<ConvocatoriaAdmisionDto | null>(null);
  const [isEvaluadoresOpen, setIsEvaluadoresOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [evaluadores, setEvaluadores] = useState<EvaluadorConvocatoriaDto[]>([]);
  const [evaluadoresLoading, setEvaluadoresLoading] = useState(false);
  const [evaluadoresError, setEvaluadoresError] = useState<string | null>(null);
  const [candidatos, setCandidatos] = useState<DocenteEvaluadorOption[]>([]);
  const [candidatosLoading, setCandidatosLoading] = useState(false);
  const [candidatosError, setCandidatosError] = useState<string | null>(null);
  const [evaluadoresBusy, setEvaluadoresBusy] = useState(false);
  const [evaluadoresActionError, setEvaluadoresActionError] = useState<string | null>(null);

  const { periodoAcademico, periodoLabel, programaNombre, programaId, cupos } =
    useMemo(() => {
      return (
        (location.state as {
          periodoAcademico?: string;
          periodoLabel?: string;
          programaNombre?: string;
          programaId?: number;
          cupos?: number;
        } | null) ?? {}
      );
    }, [location.state]);

  const resolvedProgramaId = useMemo(() => {
    if (typeof programaId === "number") {
      return programaId;
    }

    return resolveProgramaIdFromInscripciones(inscripciones);
  }, [inscripciones, programaId]);

  const canCreateAspirante =
    session?.kind === "SAPP" &&
    hasAnyRole(session.user.roles, [
      ROLES.COORDINACION,
      ROLES.SECRETARIA,
      ROLES.ADMIN,
    ]);
  const canViewEvaluadores =
    session?.kind === "SAPP" &&
    hasAnyRole(session.user.roles, [ROLES.COORDINACION]);
  const canEditConvocatoria =
    session?.kind === "SAPP" &&
    hasAnyRole(session.user.roles, [ROLES.COORDINACION, ROLES.ADMIN]);

  const parsedConvocatoriaId = useMemo(() => {
    if (!convocatoriaId) {
      return null;
    }

    const convocatoriaIdNumber = Number(convocatoriaId);
    return Number.isNaN(convocatoriaIdNumber) ? null : convocatoriaIdNumber;
  }, [convocatoriaId]);

  const periodoConvocatoria =
    periodoLabel ??
    periodoAcademico ??
    inscripciones[0]?.periodoAcademico ??
    convocatoria?.periodo ??
    null;
  const programaConvocatoria =
    programaNombre ??
    inscripciones[0]?.programaAcademico ??
    convocatoria?.programa ??
    null;
  const programaNombrePresentacion =
    etiquetaPrograma({ id: resolvedProgramaId ?? undefined, nombre: programaConvocatoria ?? "" }) || null;

  const cuposConvocatoria =
    convocatoria?.cupos ?? (typeof cupos === "number" ? cupos : null);
  const cuposExcedidos =
    typeof cuposConvocatoria === "number" &&
    inscripciones.length >= cuposConvocatoria;
  const convocatoriaCerrada = convocatoria
    ? !convocatoria.vigente || !isConvocatoriaVigente(convocatoria)
    : false;
  const aspirantesAdmitidos = useMemo(
    () =>
      inscripciones.filter(
        (inscripcion) => normalizeEstado(inscripcion.estado) === "ADMITIDO",
      ),
    [inscripciones],
  );
  const summaryStats = useMemo(() => {
    const admitidos = inscripciones.filter(
      (inscripcion) => normalizeEstado(inscripcion.estado) === "ADMITIDO",
    ).length;
    const enEvaluacion = inscripciones.filter((inscripcion) => {
      const estado = normalizeEstado(inscripcion.estado);
      return (
        estado.includes("EVALUACION") ||
        estado.includes("REVISION") ||
        estado.includes("VALIDACION") ||
        estado.includes("POR_VALIDAR")
      );
    }).length;
    const noAdmitidos = inscripciones.filter((inscripcion) => {
      const estado = normalizeEstado(inscripcion.estado);
      return estado.includes("RECHAZADO") || estado.includes("NO_ADMITIDO");
    }).length;

    return [
      {
        label: "Aspirantes inscritos",
        value: inscripciones.length,
        icon: "users",
        tone: "primary",
      },
      { label: "Admitidos", value: admitidos, icon: "✓", tone: "success" },
      { label: "En evaluación", value: enEvaluacion, icon: "◷", tone: "info" },
      { label: "No admitidos", value: noAdmitidos, icon: "×", tone: "danger" },
    ];
  }, [inscripciones]);
  const filteredInscripciones = useMemo(
    () => filterAspirantes(inscripciones, aspirantesQuery),
    [aspirantesQuery, inscripciones],
  );
  const aspirantesPagination = useMemo(
    () => paginateAspirantes(filteredInscripciones, aspirantesPage),
    [aspirantesPage, filteredInscripciones],
  );

  const loadInscripciones = useCallback(async () => {
    if (!convocatoriaId) {
      setError("Convocatoria inválida.");
      return;
    }

    const convocatoriaIdNumber = Number(convocatoriaId);

    if (Number.isNaN(convocatoriaIdNumber)) {
      setError("Convocatoria inválida.");
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const [data, convocatorias] = await Promise.all([
        getInscripcionesByConvocatoria(convocatoriaIdNumber),
        getConvocatoriasAdmision(),
      ]);
      setInscripciones(data);
      setConvocatoria(
        convocatorias.find((item) => item.id === convocatoriaIdNumber) ?? null,
      );
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "No fue posible cargar las inscripciones.";
      const normalizedMessage = message.toLowerCase();
      const isEmptyInscripcionesResponse =
        normalizedMessage.includes("inscrip") &&
        (normalizedMessage.includes("no hay") ||
          normalizedMessage.includes("no existe") ||
          normalizedMessage.includes("sin registros"));

      if (isEmptyInscripcionesResponse) {
        setInscripciones([]);
        setError(null);
      } else {
        setError(message);
      }
    } finally {
      setIsLoading(false);
    }
  }, [convocatoriaId]);

  useEffect(() => {
    if (!convocatoriaId) {
      setError("Convocatoria inválida.");
      return;
    }

    const convocatoriaIdNumber = Number(convocatoriaId);
    if (Number.isNaN(convocatoriaIdNumber)) {
      setError("Convocatoria inválida.");
      return;
    }

    loadInscripciones();
  }, [convocatoriaId, loadInscripciones]);

  useEffect(() => {
    if (!toast) return;

    const timeoutId = window.setTimeout(() => setToast(null), 5_000);
    return () => window.clearTimeout(timeoutId);
  }, [toast]);

  const handleRowClick = (inscripcion: InscripcionAdmisionDto) => {
    if (!convocatoriaId) {
      return;
    }

    navigate(
      `/admisiones/convocatoria/${convocatoriaId}/inscripcion/${inscripcion.id}`,
      {
        state: {
          nombreAspirante: inscripcion.nombreAspirante,
          periodoAcademico: inscripcion.periodoAcademico,
          inscripcionId: inscripcion.id,
          inscripcionEstado: inscripcion.estado,
        },
      },
    );
  };

  const handleCreated = useCallback(
    (created: AspiranteCreateResponseDto) => {
      const aspiranteNombre = getNombreCompletoAspirante(created) || "nuevo aspirante";
      setToast({
        tone: "success",
        message: `Se creó al aspirante ${aspiranteNombre} de manera correcta.`,
      });
      setIsCreateModalOpen(false);
      loadInscripciones();
    },
    [loadInscripciones],
  );

  const handleExcelFinished = useCallback(
    ({ creados, fallidos }: ResultadoCargueAspirantes) => {
      setToast({
        tone: fallidos > 0 ? "warning" : "success",
        message:
          fallidos > 0
            ? `Cargue del Excel: se crearon ${creados} aspirante(s) y ${fallidos} no se pudieron crear.`
            : `Cargue exitoso de ${creados} aspirante(s).`,
      });
      loadInscripciones();
    },
    [loadInscripciones],
  );

  const handleDownloadDocumentos = useCallback(async () => {
    if (!parsedConvocatoriaId || isDownloadingZip) return;
    setIsDownloadingZip(true);
    try {
      const file = await downloadDocumentosAspirantesConvocatoria(parsedConvocatoriaId);
      downloadBlobFile(file.blob, file.filename || `aspirantes-convocatoria-${parsedConvocatoriaId}.zip`);
    } catch (downloadError) {
      setToast({
        tone: "warning",
        message:
          downloadError instanceof Error
            ? downloadError.message
            : "No fue posible descargar los documentos de los aspirantes.",
      });
    } finally {
      setIsDownloadingZip(false);
    }
  }, [isDownloadingZip, parsedConvocatoriaId]);

  const handleOpenExcelAspirantes = useCallback(() => {
    if (!convocatoria || convocatoriaCerrada) {
      window.alert("No es posible cargar aspirantes porque la convocatoria está cerrada.");
      return;
    }

    if (cuposExcedidos) {
      window.alert(
        `No es posible crear más aspirantes: la convocatoria alcanzó su cupo máximo (${cuposConvocatoria}).`,
      );
      return;
    }

    excelInputRef.current?.click();
  }, [convocatoria, convocatoriaCerrada, cuposConvocatoria, cuposExcedidos]);

  const handleOpenCreateAspirante = useCallback(() => {
    if (!convocatoria || convocatoriaCerrada) {
      window.alert(
        "No es posible crear aspirantes porque la convocatoria está cerrada.",
      );
      return;
    }

    if (cuposExcedidos) {
      window.alert(
        `No es posible crear más aspirantes: la convocatoria alcanzó su cupo máximo (${cuposConvocatoria}).`,
      );
      return;
    }

    setIsCreateModalOpen(true);
  }, [convocatoria, convocatoriaCerrada, cuposConvocatoria, cuposExcedidos]);

  const loadEvaluadores = useCallback(async () => {
    if (!parsedConvocatoriaId) {
      setEvaluadoresError("Convocatoria inválida.");
      return;
    }

    setEvaluadoresLoading(true);
    setEvaluadoresError(null);

    try {
      setEvaluadores(await getEvaluadoresConvocatoria(parsedConvocatoriaId));
    } catch (err) {
      setEvaluadores([]);
      setEvaluadoresError(
        err instanceof Error
          ? err.message
          : "No fue posible consultar los evaluadores de la convocatoria.",
      );
    } finally {
      setEvaluadoresLoading(false);
    }
  }, [parsedConvocatoriaId]);

  // Los miembros del comité se pueden cambiar mientras la evaluación no se haya iniciado para ningún aspirante.
  const evaluadoresEditables = convocatoria?.editable !== false;

  const loadCandidatos = useCallback(async () => {
    setCandidatosLoading(true);
    setCandidatosError(null);
    try {
      setCandidatos(await getDocentesEvaluadores());
    } catch (err) {
      setCandidatos([]);
      setCandidatosError(err instanceof Error ? err.message : "No fue posible cargar los docentes.");
    } finally {
      setCandidatosLoading(false);
    }
  }, []);

  const handleOpenEditar = useCallback(() => {
    setIsEditOpen(true);
    setEvaluadoresActionError(null);
    void loadEvaluadores();
    if (evaluadoresEditables) void loadCandidatos();
  }, [evaluadoresEditables, loadCandidatos, loadEvaluadores]);

  const handleOpenEvaluadores = useCallback(() => {
    setIsEvaluadoresOpen(true);
    setEvaluadoresActionError(null);
    void loadEvaluadores();
    if (evaluadoresEditables) void loadCandidatos();
  }, [evaluadoresEditables, loadCandidatos, loadEvaluadores]);

  const runEvaluadoresAction = useCallback(
    async (action: () => Promise<void>) => {
      setEvaluadoresBusy(true);
      setEvaluadoresActionError(null);
      try {
        await action();
        await loadEvaluadores();
      } catch (err) {
        setEvaluadoresActionError(err instanceof Error ? err.message : "No fue posible actualizar los evaluadores.");
      } finally {
        setEvaluadoresBusy(false);
      }
    },
    [loadEvaluadores],
  );

  const handleAddEvaluador = useCallback(
    (uuid: string) => {
      if (!parsedConvocatoriaId) return;
      void runEvaluadoresAction(() => addEvaluadorConvocatoria(parsedConvocatoriaId, uuid));
    },
    [parsedConvocatoriaId, runEvaluadoresAction],
  );

  const handleRemoveEvaluador = useCallback(
    (asignacionId: number) => void runEvaluadoresAction(() => removeEvaluadorConvocatoria(asignacionId)),
    [runEvaluadoresAction],
  );

  return (
    <ModuleLayout title="Admisiones">
      <section className="admission-detail-page convocatoria-detalle">
        <BackButton to="/admisiones">Volver a convocatorias</BackButton>

        <header className="admission-detail-header convocatoria-detalle__header">
          <div className="admission-detail-header__content">
            <p className="admission-detail-header__eyebrow">
              Convocatoria de admisión
            </p>
            <h1 className="admission-detail-header__title convocatoria-detalle__title">
              Aspirantes inscritos
            </h1>

            {programaNombrePresentacion ? (
              <p className="convocatoria-detalle__program-name">
                {programaNombrePresentacion}
              </p>
            ) : null}

            <div className="convocatoria-detalle__metadata" aria-label="Datos de la convocatoria">
              {periodoConvocatoria ? (
                <span className="convocatoria-detalle__metadata-item">
                  <span>Período académico</span>
                  <strong>{periodoConvocatoria}</strong>
                </span>
              ) : null}
              {convocatoria ? (
                <>
                  <span className="convocatoria-detalle__metadata-item">
                    <span>Inscripciones</span>
                    <strong>
                      {formatFechaCorta(convocatoria.fechaInicio)} – {formatFechaCorta(convocatoria.fechaFin)}
                    </strong>
                  </span>
                  <span className="convocatoria-detalle__metadata-item">
                    <span>Cupos</span>
                    <strong>{convocatoria.cupos}</strong>
                  </span>
                </>
              ) : null}
            </div>

          </div>

          {convocatoriaCerrada || canCreateAspirante || canViewEvaluadores || canEditConvocatoria ? (
            <div className="convocatoria-detalle__actions">
              {convocatoriaCerrada ? (
                <aside className="convocatoria-detalle__closed-notice">
                  <ScrollText aria-hidden="true" />
                  <div>
                    <strong>Inscripciones cerradas</strong>
                    <p>
                      El registro de nuevos aspirantes no está disponible para
                      esta convocatoria.
                    </p>
                  </div>
                </aside>
              ) : null}
              {convocatoriaCerrada && canCreateAspirante ? (
                <button
                  type="button"
                  className="convocatoria-detalle__create-button"
                  onClick={() => void handleDownloadDocumentos()}
                  disabled={isDownloadingZip || !parsedConvocatoriaId}
                  aria-busy={isDownloadingZip}
                >
                  {isDownloadingZip ? "Preparando descarga..." : "Descargar documentos de aspirantes"}
                </button>
              ) : null}
              {!convocatoriaCerrada && canCreateAspirante ? <>
                <button
                  type="button"
                  className="convocatoria-detalle__create-button"
                  onClick={handleOpenCreateAspirante}
                  disabled={
                    !resolvedProgramaId ||
                    !parsedConvocatoriaId ||
                    !convocatoria ||
                    isLoading ||
                    cuposExcedidos
                  }
                >
                  Crear aspirante
                </button>
                <button
                  type="button"
                  className="convocatoria-detalle__evaluators-button"
                  onClick={handleOpenExcelAspirantes}
                  disabled={
                    !resolvedProgramaId ||
                    !parsedConvocatoriaId ||
                    !convocatoria ||
                    isLoading ||
                    cuposExcedidos
                  }
                >
                  Cargar Excel de aspirantes
                </button>
                <input
                  ref={excelInputRef}
                  type="file"
                  data-file-drop="off"
                  accept=".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  hidden
                  onChange={(event) => {
                    const elegido = event.target.files?.[0] ?? null;
                    // Se limpia el input para poder volver a elegir el mismo archivo.
                    event.target.value = "";
                    if (elegido) setExcelAspirantes(elegido);
                  }}
                />
              </> : null}
              {canEditConvocatoria ? (
                <button
                  type="button"
                  className="convocatoria-detalle__evaluators-button"
                  onClick={handleOpenEditar}
                  disabled={!parsedConvocatoriaId || !convocatoria || isLoading || convocatoria.editable === false}
                  title={
                    convocatoria?.editable === false
                      ? "La evaluación ya se inició: la convocatoria ya no se puede editar."
                      : undefined
                  }
                >
                  Editar convocatoria
                </button>
              ) : null}
              {canViewEvaluadores ? (
                <button
                  type="button"
                  className="convocatoria-detalle__evaluators-button"
                  onClick={handleOpenEvaluadores}
                  disabled={!parsedConvocatoriaId || evaluadoresLoading}
                >
                  Ver evaluadores
                </button>
              ) : null}
              {(!resolvedProgramaId || !parsedConvocatoriaId) &&
                !isLoading &&
                !error ? (
                <p className="convocatoria-detalle__status convocatoria-detalle__status--error">
                  No se pudo determinar el programa o el identificador de la
                  convocatoria.
                </p>
              ) : null}
              {cuposExcedidos && !convocatoriaCerrada ? (
                <aside
                  className="convocatoria-detalle__capacity-notice"
                  aria-live="polite"
                >
                  <span className="convocatoria-detalle__capacity-icon" aria-hidden="true">
                    !
                  </span>
                  <div>
                    <strong>Cupo completo</strong>
                    <p>
                      Se registraron los {cuposConvocatoria} aspirantes
                      disponibles para esta convocatoria.
                    </p>
                  </div>
                </aside>
              ) : null}
            </div>
          ) : null}
        </header>

        {!isLoading && !error ? (
          <div
            className="admission-stats-grid"
            aria-label="Resumen de aspirantes"
          >
            {summaryStats.map((stat) => {
              return (
              <article
                key={stat.label}
                className={`admission-stat-card admission-stat-card--${stat.tone}`}
              >
                <span className="admission-stat-card__icon" aria-hidden="true">
                  {stat.icon === "users" ? (
                    <UsersRound size={20} strokeWidth={2.4} />
                  ) : stat.icon}
                </span>
                <div>
                  <strong>{stat.value}</strong>
                  <span>{stat.label}</span>
                </div>
              </article>
            )})}
          </div>
        ) : null}

        {!isLoading && !error && convocatoriaCerrada && canCreateAspirante ? (
          <section className="convocatoria-detalle__admitir-panel" aria-labelledby="crear-estudiantes-title">
            <div>
              <p className="admission-detail-header__eyebrow">✓ Convocatoria cerrada</p>
              <h2 id="crear-estudiantes-title">Crear estudiantes admitidos</h2>
            </div>
            {aspirantesAdmitidos.length === 0 ? (
              <p>No hay aspirantes con estado ADMITIDO en esta convocatoria.</p>
            ) : (
              <>
                <div className="convocatoria-detalle__table-wrap">
                <table className="convocatoria-detalle__table">
                  <thead><tr><th>Aspirante</th><th>Documento</th><th>Acción</th></tr></thead>
                  <tbody>
                    {aspirantesAdmitidos.map((aspirante) => {
                      const wasCreated = createdAspiranteIds.has(aspirante.aspiranteId);
                      const alreadyExistsAsEstudiante = aspirante.idPersona != null;
                      const cannotCreateEstudiante =
                        alreadyExistsAsEstudiante || wasCreated;
                      return (
                        <tr key={aspirante.id}>
                          <td>{aspirante.nombreAspirante}</td>
                          <td>{aspirante.numeroDocumento ?? aspirante.cedula ?? "—"}</td>
                          <td>
                            {cannotCreateEstudiante ? (
                              <span className="convocatoria-detalle__student-created">
                                <span aria-hidden="true">✓</span> Estudiante creado
                              </span>
                            ) : (
                              <button type="button" className="convocatoria-detalle__student-button" onClick={() => setSelectedAspirante(aspirante)}>
                                Crear estudiante
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>
                <div className="convocatoria-detalle__admitted-cards">
                {aspirantesAdmitidos.map((aspirante) => {
                  const cannotCreateEstudiante =
                    aspirante.idPersona != null ||
                    createdAspiranteIds.has(aspirante.aspiranteId);
                  return (
                    <article className="convocatoria-detalle__admitted-card" key={aspirante.id}>
                      <strong>{aspirante.nombreAspirante}</strong>
                      <div>
                        <span>Documento</span>
                        <b>{aspirante.numeroDocumento ?? aspirante.cedula ?? "—"}</b>
                      </div>
                      {cannotCreateEstudiante ? (
                        <span className="convocatoria-detalle__student-created">
                          <span aria-hidden="true">✓</span> Estudiante creado
                        </span>
                      ) : (
                        <button type="button" className="convocatoria-detalle__student-button" onClick={() => setSelectedAspirante(aspirante)}>
                          Crear estudiante
                        </button>
                      )}
                    </article>
                  );
                })}
                </div>
              </>
            )}
          </section>
        ) : null}

        {isLoading ? (
          <div className="convocatoria-detalle__skeletons" aria-hidden="true">
            {Array.from({ length: 6 }).map((_, index) => (
              <div
                key={`skeleton-${index}`}
                className="convocatoria-detalle__skeleton"
              />
            ))}
          </div>
        ) : null}

        {error ? (
          <div className="convocatoria-detalle__status convocatoria-detalle__status--error">
            <p>{error}</p>
            <button
              className="convocatoria-detalle__retry"
              type="button"
              onClick={loadInscripciones}
            >
              Reintentar
            </button>
          </div>
        ) : null}

        {!isLoading && !error ? (
          <section
            className="applicants-board"
            aria-labelledby="applicants-board-title"
          >
            <div className="applicants-board-header">
              <h2 id="applicants-board-title">Listado de aspirantes</h2>
              {inscripciones.length > 0 ? (
                <label className="applicants-board-search">
                  <span className="sr-only">Buscar aspirante por nombre o código de inscripción</span>
                  <span className="applicants-board-search__icon" aria-hidden="true">⌕</span>
                  <input
                    type="search"
                    value={aspirantesQuery}
                    placeholder="Buscar por nombre o código de inscripción"
                    onChange={(event) => {
                      setAspirantesQuery(event.target.value);
                      setAspirantesPage(1);
                    }}
                  />
                </label>
              ) : null}
            </div>

            {inscripciones.length === 0 ? (
              <div className="convocatoria-detalle__empty">
                <span aria-hidden="true">👤</span>
                <p>No hay aspirantes inscritos en esta convocatoria.</p>
              </div>
            ) : filteredInscripciones.length === 0 ? (
              <div className="convocatoria-detalle__empty">
                <span aria-hidden="true">⌕</span>
                <p>No hay aspirantes que coincidan con la búsqueda.</p>
              </div>
            ) : (
              <>
                <p className="applicants-board-results" aria-live="polite">
                  Mostrando {aspirantesPagination.start}–{aspirantesPagination.end} de{' '}
                  {filteredInscripciones.length} aspirantes
                </p>
                <div
                  className="convocatoria-detalle__grid"
                  aria-label="Aspirantes inscritos"
                >
                  {aspirantesPagination.items.map((inscripcion) => (
                    <StudentCard
                      key={inscripcion.id}
                      inscripcion={inscripcion}
                      photoUrl={getAspiranteFotoSrc(inscripcion.foto)}
                      onClick={() => handleRowClick(inscripcion)}
                    />
                  ))}
                </div>
                {aspirantesPagination.pageCount > 1 ? (
                  <nav className="applicants-pagination" aria-label="Paginación de aspirantes">
                    <button
                      type="button"
                      onClick={() => setAspirantesPage(aspirantesPagination.page - 1)}
                      disabled={aspirantesPagination.page === 1}
                    >
                      Anterior
                    </button>
                    <span>
                      Página <strong>{aspirantesPagination.page}</strong> de{' '}
                      {aspirantesPagination.pageCount}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAspirantesPage(aspirantesPagination.page + 1)}
                      disabled={aspirantesPagination.page === aspirantesPagination.pageCount}
                    >
                      Siguiente
                    </button>
                  </nav>
                ) : null}
              </>
            )}
          </section>
        ) : null}
      </section>

      {toast ? (
        <div
          className={`convocatoria-detalle__toast convocatoria-detalle__toast--${toast.tone}`}
          role="status"
          aria-live="polite"
        >
          <span className="convocatoria-detalle__toast-icon" aria-hidden="true">
            {toast.tone === "success" ? "✓" : "!"}
          </span>
          <p>{toast.message}</p>
          <button type="button" aria-label="Cerrar notificación" onClick={() => setToast(null)}>
            ×
          </button>
        </div>
      ) : null}

      <CreateAspiranteModal
        open={isCreateModalOpen && Boolean(convocatoria) && !convocatoriaCerrada}
        onClose={() => setIsCreateModalOpen(false)}
        programaId={resolvedProgramaId}
        convocatoriaAdmisionId={parsedConvocatoriaId}
        onCreated={handleCreated}
      />
      <CargarAspirantesExcelModal
        file={excelAspirantes}
        convocatoriaAdmisionId={parsedConvocatoriaId}
        cuposDisponibles={
          typeof cuposConvocatoria === "number" ? Math.max(0, cuposConvocatoria - inscripciones.length) : null
        }
        onClose={() => setExcelAspirantes(null)}
        onFinished={handleExcelFinished}
      />
      <CreateEstudianteModal
        aspirante={selectedAspirante}
        onClose={() => setSelectedAspirante(null)}
        onCreated={(estudiante) => {
          setCreatedAspiranteIds((current) => new Set(current).add(estudiante.idAspirante));
          if (estudiante.advertenciaRolIam) {
            setToast({
              tone: "warning",
              message: `Estudiante ${estudiante.codigoEstudianteUis} creado correctamente. ${estudiante.advertenciaRolIam}`,
            });
          } else {
            setToast({
              tone: "success",
              message: `Estudiante ${estudiante.codigoEstudianteUis} creado correctamente.`,
            });
          }
        }}
      />
      <EditConvocatoriaModal
        open={isEditOpen}
        convocatoria={convocatoria}
        evaluadores={evaluadores}
        evaluadoresLoading={evaluadoresLoading}
        evaluadoresError={evaluadoresError}
        onRetryEvaluadores={() => void loadEvaluadores()}
        management={{
          editable: evaluadoresEditables,
          candidatos,
          candidatosLoading,
          candidatosError,
          busy: evaluadoresBusy,
          actionError: evaluadoresActionError,
          onAdd: handleAddEvaluador,
          onRemove: handleRemoveEvaluador,
        }}
        onClose={() => setIsEditOpen(false)}
        onSaved={(message) => {
          setIsEditOpen(false);
          setToast({ tone: "success", message });
          void loadInscripciones();
        }}
      />
      <EvaluadoresConvocatoriaDialog
        open={isEvaluadoresOpen}
        evaluadores={evaluadores}
        loading={evaluadoresLoading}
        error={evaluadoresError}
        onClose={() => setIsEvaluadoresOpen(false)}
        onRetry={() => void loadEvaluadores()}
        management={{
          editable: evaluadoresEditables,
          candidatos,
          candidatosLoading,
          candidatosError,
          busy: evaluadoresBusy,
          actionError: evaluadoresActionError,
          onAdd: handleAddEvaluador,
          onRemove: handleRemoveEvaluador,
        }}
      />
    </ModuleLayout>
  );
};

export default ConvocatoriaDetallePage;
