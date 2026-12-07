import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { FileSelectButton, ModuleLayout } from "../../components";
import { crearActa, eliminarActa, getActas, getDocumentoActa, reemplazarDocumentoActa } from "../../modules/actas/api";
import type { ActaDto, CrearActaRequest, DocumentoActaRequest } from "../../modules/actas/types";
import { downloadBase64File, openBase64InNewTab } from "../../shared/files/base64FileUtils";
import { canPreviewSolicitudDocument } from "../../modules/solicitudes/utils/solicitudDocumentFile";
import "./ActasPage.css";
import { MAXIMO_BYTES_ARCHIVO } from "../../shared/files/limiteArchivos";

const getFileExtension = (mimeType: string): string => {
  const normalized = mimeType.toLowerCase().split(";", 1)[0].trim();
  if (normalized === "application/pdf") return "pdf";
  if (normalized === "application/msword") return "doc";
  if (normalized === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return "docx";
  return "bin";
};

const getFileTypeLabel = (mimeType: string): string => {
  const normalized = mimeType.toLowerCase().split(";", 1)[0].trim();
  if (normalized === "application/pdf") return "PDF";
  if (normalized === "application/msword" || normalized === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return "Word";
  return "Archivo";
};

const PAGE_SIZE = 10;
const MAX_FILE_SIZE = MAXIMO_BYTES_ARCHIVO;
const SUCCESS_MESSAGE_DURATION_MS = 5_000;
// Las actas se manejan en Word mientras están abiertas (sin firmar) y solo pasan a PDF
// cuando se cierran (coordinador y director de escuela firman) -- ver sesión de pruebas
// 19/oct. El sistema de firmas y el estado abierta/cerrada quedan para una versión
// posterior; por ahora solo se amplía el formato aceptado.
const TIPOS_ARCHIVO_ACTA_PERMITIDOS = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
];
const ARCHIVOS_ACTA_ACCEPT = "application/pdf,.pdf,.docx,.doc,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword";

type FileAction = "view" | "download";
const actionIconPaths = {
  view: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  download: "M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4",
  replace: "M20 7H4m4-4L4 7l4 4m-4 6h16m-4-4 4 4-4 4",
  delete: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5",
};

interface ActaActionButtonProps {
  action: keyof typeof actionIconPaths;
  label: string;
  hint?: string;
  disabled: boolean;
  onClick: React.MouseEventHandler<HTMLButtonElement>;
}

const ActaActionButton = ({ action, label, hint = label, disabled, onClick }: ActaActionButtonProps) => (
  <span className="actas-table__action">
    <button type="button" className="actas-table__action-button" data-action={action} aria-label={label} disabled={disabled} onClick={onClick}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d={actionIconPaths[action]} />
      </svg>
    </button>
    <span className="actas-table__action-hint" aria-hidden="true">{hint}</span>
  </span>
);
type TipoActa = "COMITE" | "CONSEJO";
type TipoActaFilter = "" | TipoActa;
const FORMATO_CODIGO_ACTA = /^(\d{4})_(\d{4})\d{4}_ACTA_NO\. (\d+)$/i;
const FORMATO_NOMBRE_ANTERIOR = /^(\d{4})_\d{8}_ACTA_NO\. (\d+)_.+$/i;
const FORMATO_CODIGO_ANTERIOR = /^(?:ACTA_(?:COMITE|CONSEJO)_|ACT-)(\d+)-\d{4}$/i;
const caracteresNoPermitidosEnArchivo = /[<>:"/\\|?*]/g;

const getColombiaToday = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${value.year}-${value.month}-${value.day}`;
};

const formatDate = (value: string) => {
  const [year, month, day] = value.split("-");
  return year && month && day ? `${day}/${month}/${year}` : value;
};

const formatSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const getActaYear = (acta: ActaDto) =>
  acta.codigo.match(FORMATO_CODIGO_ACTA)?.[2] ?? acta.codigo.match(/-(\d{4})$/)?.[1] ?? "";

const getActaCode = (acta: ActaDto) => acta.codigo.replace(/-\d{4}$/, "");

// El contrato histórico usa null para las actas de Comité Asesor. Normalizarlo
// aquí evita que la etiqueta de la tabla y el filtro interpreten tipos distintos.
const isActaConsejo = (acta: ActaDto) => acta.tipoConsejo === true;

const getActaOrder = (acta: ActaDto) => {
  const codigo = acta.codigo.match(FORMATO_CODIGO_ACTA);
  if (codigo) return { numero: codigo[3], consecutivo: Number(codigo[1]) };

  const nombre = acta.nombre.match(FORMATO_NOMBRE_ANTERIOR);
  if (nombre) return { numero: nombre[2], consecutivo: Number(nombre[1]) };

  return { numero: acta.codigo.match(FORMATO_CODIGO_ANTERIOR)?.[1] ?? "", consecutivo: Infinity };
};

const compareActas = (a: ActaDto, b: ActaDto) => {
  const ordenA = getActaOrder(a);
  const ordenB = getActaOrder(b);
  const byNumero = ordenB.numero.localeCompare(ordenA.numero, "es", { numeric: true });
  if (byNumero !== 0) return byNumero;
  if (ordenA.consecutivo !== ordenB.consecutivo) return ordenA.consecutivo - ordenB.consecutivo;

  const byCode = getActaCode(b).localeCompare(getActaCode(a), "es", {
    numeric: true,
    sensitivity: "base",
  });
  if (byCode !== 0) return byCode;

  const byYear = getActaYear(b).localeCompare(getActaYear(a));
  return byYear || b.codigo.localeCompare(a.codigo, "es", { numeric: true, sensitivity: "base" });
};

const fileToBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.onerror = () => reject(new Error("No fue posible leer el archivo seleccionado."));
    reader.readAsDataURL(file);
  });

const getChecksum = async (file: File) => {
  const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
};

const prepararDocumentoActa = async (file: File): Promise<DocumentoActaRequest> => ({
  contenidoBase64: await fileToBase64(file),
  mimeType: file.type || "application/pdf",
  tamanoBytes: file.size,
  checksum: await getChecksum(file),
});

const validarArchivoActa = (file: File | null): string | null => {
  if (!file) return null;
  if (!TIPOS_ARCHIVO_ACTA_PERMITIDOS.includes(file.type)) return "El archivo del acta debe estar en formato PDF o Word.";
  if (file.size > MAX_FILE_SIZE) return "El archivo no puede superar 5 MB.";
  return null;
};

const ActasPage = () => {
  const [actas, setActas] = useState<ActaDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [tipoFilter, setTipoFilter] = useState<TipoActaFilter>("");
  const [page, setPage] = useState(1);
  const [nombre, setNombre] = useState("");
  const [consecutivo, setConsecutivo] = useState("");
  const [fechaActa, setFechaActa] = useState(getColombiaToday);
  const [numeroActa, setNumeroActa] = useState("");
  const [tipoActa, setTipoActa] = useState<TipoActa>("COMITE");
  const [observaciones, setObservaciones] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileAction, setFileAction] = useState<{ actaId: number; action: FileAction } | null>(null);
  const [deletingActaId, setDeletingActaId] = useState<number | null>(null);
  const [actaToDelete, setActaToDelete] = useState<ActaDto | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const cancelDeleteButtonRef = useRef<HTMLButtonElement>(null);
  const [actaToReplace, setActaToReplace] = useState<ActaDto | null>(null);
  const [replacementFile, setReplacementFile] = useState<File | null>(null);
  const [replacementError, setReplacementError] = useState<string | null>(null);
  const [isReplacing, setIsReplacing] = useState(false);
  const replacementTrigger = useRef<HTMLButtonElement>(null);
  const cancelReplacementButton = useRef<HTMLButtonElement>(null);

  const loadActas = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getActas();
      setActas([...data].sort(compareActas));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "No fue posible cargar las actas.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadActas();
  }, []);

  useEffect(() => {
    if (!success) return;

    const timeoutId = window.setTimeout(() => setSuccess(null), SUCCESS_MESSAGE_DURATION_MS);
    return () => window.clearTimeout(timeoutId);
  }, [success]);

  useEffect(() => {
    if (!actaToDelete) return;

    cancelDeleteButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && deletingActaId === null) setActaToDelete(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [actaToDelete, deletingActaId]);

  useEffect(() => {
    if (!actaToReplace) return;
    const trigger = replacementTrigger.current;
    cancelReplacementButton.current?.focus();
    return () => trigger?.focus();
  }, [actaToReplace]);

  const consecutivoFormateado = consecutivo.padStart(4, "0");
  const nombreActa = nombre.trim();
  const codigo = `${consecutivoFormateado}_${fechaActa.replaceAll("-", "")}_ACTA_NO. ${numeroActa}`;
  const nombreCompleto = `${codigo}_${nombreActa.replace(caracteresNoPermitidosEnArchivo, "_")}`;
  const tieneFormatoCompleto = consecutivo !== "" && nombreActa !== "" && FORMATO_CODIGO_ACTA.test(codigo);
  const years = useMemo(
    () => Array.from(new Set(actas.map(getActaYear).filter(Boolean))).sort().reverse(),
    [actas],
  );
  const filteredActas = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("es");
    return actas.filter(
      (acta) =>
        (!yearFilter || getActaYear(acta) === yearFilter) &&
        (!tipoFilter || isActaConsejo(acta) === (tipoFilter === "CONSEJO")) &&
        (!term ||
          acta.nombre.toLocaleLowerCase("es").includes(term) ||
          acta.codigo.toLocaleLowerCase("es").includes(term)),
    );
  }, [actas, search, tipoFilter, yearFilter]);
  const totalPages = Math.max(1, Math.ceil(filteredActas.length / PAGE_SIZE));
  const visibleActas = filteredActas.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => setPage(1), [search, tipoFilter, yearFilter]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const handleFileAction = async (acta: ActaDto, action: FileAction) => {
    setError(null);
    setFileAction({ actaId: acta.id, action });
    try {
      const document = await getDocumentoActa(acta.id);
      if (!document.contenidoBase64) {
        throw new Error("El acta todavía no tiene un archivo disponible.");
      }

      const mimeType = document.mimeType || acta.mimeType || "application/pdf";
      const extension = getFileExtension(mimeType);
      const codigoNuevo = FORMATO_CODIGO_ACTA.test(acta.codigo);
      const nombreDocumento = codigoNuevo ? `${acta.codigo}_${acta.nombre}` : acta.nombre;
      const filename = codigoNuevo || FORMATO_NOMBRE_ANTERIOR.test(acta.nombre)
        ? `${nombreDocumento.replace(caracteresNoPermitidosEnArchivo, "_")}.${extension}`
        : document.nombreArchivo || `${acta.codigo}.${extension}`;
      if (action === "view") {
        openBase64InNewTab(document.contenidoBase64, mimeType, filename);
      } else {
        downloadBase64File(document.contenidoBase64, mimeType, filename);
      }
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "No fue posible obtener el archivo del acta.");
    } finally {
      setFileAction(null);
    }
  };

  const handleDelete = async (acta: ActaDto) => {
    setDeleteError(null);
    setSuccess(null);
    setDeletingActaId(acta.id);
    try {
      await eliminarActa(acta.id);
      setActas((currentActas) => currentActas.filter((currentActa) => currentActa.id !== acta.id));
      setSuccess(`El acta ${acta.codigo} fue eliminada correctamente.`);
      setActaToDelete(null);
    } catch (requestError) {
      setDeleteError(requestError instanceof Error ? requestError.message : "No fue posible eliminar el acta.");
    } finally {
      setDeletingActaId(null);
    }
  };

  const handleFile = (event: ChangeEvent<HTMLInputElement>, replacing = false) => {
    const selected = event.target.files?.[0] ?? null;
    const validationError = validarArchivoActa(selected);
    const setSelectedFile = replacing ? setReplacementFile : setFile;
    const setFileError = replacing ? setReplacementError : setError;
    setFileError(validationError);
    setSelectedFile(validationError ? null : selected);
    if (validationError) event.target.value = "";
  };

  const handleReplace = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!actaToReplace || !replacementFile || isReplacing) return;
    setReplacementError(null);
    setSuccess(null);
    setIsReplacing(true);
    try {
      const payload = await prepararDocumentoActa(replacementFile);
      const { mimeType, tamanoBytes, checksum, documentoContenidoId } =
        await reemplazarDocumentoActa(actaToReplace.id, payload);
      setActas((current) => current.map((acta) => acta.id === actaToReplace.id
        ? { ...acta, mimeType, tamanoBytes, checksum, documentoContenidoId }
        : acta));
      setActaToReplace(null);
      setReplacementFile(null);
      setSuccess(`Se reemplazó el documento del acta ${actaToReplace.codigo}.`);
    } catch (requestError) {
      setReplacementError(requestError instanceof Error ? requestError.message : "No fue posible reemplazar el documento del acta.");
    } finally {
      setIsReplacing(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (!tieneFormatoCompleto) {
      setError("Complete el consecutivo, la fecha, el número y el nombre del acta.");
      return;
    }
    if (!file) {
      setError("Seleccione un archivo PDF o Word.");
      return;
    }

    setIsSaving(true);
    try {
      const payload: CrearActaRequest = {
        nombre: nombreActa,
        codigo,
        fechaCreacion: getColombiaToday(),
        observaciones: observaciones.trim(),
        tipoConsejo: tipoActa === "CONSEJO",
        ...await prepararDocumentoActa(file),
      };
      await crearActa(payload);
      setSuccess(`El acta ${codigo} fue creada correctamente.`);
      setNombre("");
      setConsecutivo("");
      setFechaActa(getColombiaToday());
      setNumeroActa("");
      setTipoActa("COMITE");
      setObservaciones("");
      setFile(null);
      setShowForm(false);
      await loadActas();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No fue posible crear el acta.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ModuleLayout title="Actas">
      <section className="actas-page">
        <header className="actas-page__hero">
          <div><h1>Gestión de actas</h1></div>
          <button type="button" className="actas-page__primary" onClick={() => setShowForm((value) => !value)}>
            {showForm ? "Cancelar carga" : "+ Cargar acta"}
          </button>
        </header>

        {error ? <p className="actas-page__message actas-page__message--error" role="alert">{error}</p> : null}
        {success ? <p className="actas-page__message actas-page__message--success" role="status">{success}</p> : null}

        {showForm ? (
          <form className="actas-form" onSubmit={handleSubmit}>
            <div className="actas-form__heading"><h2>Nueva acta</h2><p>La fecha de creación se asignará automáticamente: {formatDate(getColombiaToday())}.</p></div>
            <label><span>Tipo de acta *</span><select value={tipoActa} onChange={(event) => setTipoActa(event.target.value as TipoActa)} required><option value="COMITE">Comité Asesor de Posgrados</option><option value="CONSEJO">Consejo Académico</option></select></label>
            <section className="actas-form__identificacion actas-form__wide" aria-labelledby="actas-datos">
              <h3 id="actas-datos">Datos del acta</h3>
              <div className="actas-form__segmentos">
                <div>
                  <label>
                    <span>Consecutivo *</span>
                    <input aria-describedby="actas-consecutivo-ayuda" inputMode="numeric" maxLength={4} value={consecutivo} onChange={(event) => setConsecutivo(event.target.value.replace(/\D/g, ""))} required />
                  </label>
                  <small id="actas-consecutivo-ayuda">Ej. 0002</small>
                </div>
                <div>
                  <label>
                    <span>Fecha del acta *</span>
                    <input aria-describedby="actas-fecha-ayuda" type="date" value={fechaActa} onChange={(event) => setFechaActa(event.target.value)} required />
                  </label>
                  <small id="actas-fecha-ayuda">Fecha de la sesión</small>
                </div>
                <div>
                  <label>
                    <span>Número del acta *</span>
                    <span className="actas-form__numero">
                      <span aria-hidden="true">ACTA_NO.</span>
                      <input aria-describedby="actas-numero-ayuda" inputMode="numeric" value={numeroActa} onChange={(event) => setNumeroActa(event.target.value.replace(/\D/g, ""))} required />
                    </span>
                  </label>
                  <small id="actas-numero-ayuda">Ej. 15</small>
                </div>
                <div>
                  <label>
                    <span>Nombre del acta *</span>
                    <input aria-describedby="actas-nombre-ayuda" value={nombre} onChange={(event) => setNombre(event.target.value)} required />
                  </label>
                  <small id="actas-nombre-ayuda">{tipoActa === "CONSEJO" ? "Ej. Consejo Académico" : "Ej. Comité de Posgrados"}</small>
                </div>
              </div>
              <p className="actas-form__vista-previa">
                <strong>Nombre generado:</strong>{" "}
                <code>{tieneFormatoCompleto ? nombreCompleto : "0002_20260717_ACTA_NO. 15_Comité de Posgrados"}</code>
                {!tieneFormatoCompleto ? <small>Ejemplo</small> : null}
              </p>
            </section>
            <label className="actas-form__wide"><span>Observaciones</span><textarea rows={3} value={observaciones} onChange={(event) => setObservaciones(event.target.value)} placeholder="Información adicional del acta" /></label>
            <div className="actas-form__wide actas-form__file" role="group" aria-labelledby="actas-file-label">
              <span id="actas-file-label">Archivo del acta (PDF o Word, máximo 5 MB) *</span>
              <FileSelectButton accept={ARCHIVOS_ACTA_ACCEPT} mostrarLimite={false} onChange={handleFile}>
                {file ? "Reemplazar archivo" : "Seleccionar archivo"}
              </FileSelectButton>
              <small className={file ? undefined : "actas-form__file-empty"}>
                {file ? `${file.name} · ${formatSize(file.size)}` : "Sin archivo seleccionado"}
              </small>
            </div>
            <div className="actas-form__actions"><button className="actas-page__primary" type="submit" disabled={isSaving}>{isSaving ? "Procesando archivo..." : "Crear acta"}</button></div>
          </form>
        ) : null}

        <section className="actas-list" aria-labelledby="actas-list-title">
          <div className="actas-list__heading"><h2 id="actas-list-title">Listado de actas</h2></div>
          <div className="sapp-filters-panel">
            <label className="sapp-filter-field"><span>Buscar por nombre o código</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Ej. ACT-001" /></label>
            <label className="sapp-filter-field"><span>Año</span><select value={yearFilter} onChange={(event) => setYearFilter(event.target.value)}><option value="">Todos</option>{years.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
            <label className="sapp-filter-field"><span>Tipo de acta</span><select value={tipoFilter} onChange={(event) => setTipoFilter(event.target.value as TipoActaFilter)}><option value="">Todos</option><option value="COMITE">Comité Asesor de Posgrados</option><option value="CONSEJO">Consejo Académico</option></select></label>
          </div>
          {isLoading ? <p className="actas-page__empty" role="status">Cargando actas...</p> : null}
          {!isLoading && !error && visibleActas.length === 0 ? <p className="actas-page__empty">No hay actas que coincidan con los filtros.</p> : null}
          {!isLoading && visibleActas.length > 0 ? <div className="sapp-table-shell actas-table-shell"><table className="sapp-table actas-table"><thead><tr><th>Código</th><th>Tipo</th><th>Nombre</th><th>Año</th><th>Fecha de creación</th><th>Observaciones</th><th>Archivo</th><th>Acciones</th></tr></thead><tbody>{visibleActas.map((acta) => {
            const isViewing = fileAction?.actaId === acta.id && fileAction.action === "view";
            const isDownloading = fileAction?.actaId === acta.id && fileAction.action === "download";
            const isDeleting = deletingActaId === acta.id;
            const actionsDisabled = fileAction !== null || deletingActaId !== null || isReplacing;
            return <tr key={acta.id}>
              <td className="actas-table__code" data-label="Código"><strong>{acta.codigo}</strong></td>
              <td className="actas-table__type" data-label="Tipo de acta">{isActaConsejo(acta) ? "Consejo Académico" : "Comité Asesor de Posgrados"}</td>
              <td className="actas-table__name" data-label="Nombre del acta">{acta.nombre}</td>
              <td className="actas-table__year" data-label="Año">{getActaYear(acta) || "—"}</td>
              <td className="actas-table__date" data-label="Fecha de creación">{formatDate(acta.fechaCreacion)}</td>
              <td className="actas-table__observations" data-label="Observaciones">{acta.observaciones ? <span className="actas-table__observations-text" title={acta.observaciones}>{acta.observaciones}</span> : "—"}</td>
              <td className="actas-table__document" data-label="Tipo y tamaño del archivo"><span className="actas-table__file">{getFileTypeLabel(acta.mimeType)} · {formatSize(acta.tamanoBytes)}</span></td>
              <td className="actas-table__action-cell" data-label="Acciones">
                <div className="actas-table__actions">
                  <ActaActionButton action="view" label={isViewing ? "Abriendo..." : "Ver"} hint={canPreviewSolicitudDocument(acta.mimeType) ? undefined : "Vista previa no disponible"} disabled={actionsDisabled || !canPreviewSolicitudDocument(acta.mimeType)} onClick={() => void handleFileAction(acta, "view")} />
                  <ActaActionButton action="download" label={isDownloading ? "Descargando..." : "Descargar"} disabled={actionsDisabled} onClick={() => void handleFileAction(acta, "download")} />
                  <ActaActionButton action="replace" label="Reemplazar documento" disabled={actionsDisabled} onClick={(event) => {
                    replacementTrigger.current = event.currentTarget;
                    setReplacementFile(null);
                    setReplacementError(null);
                    setActaToReplace(acta);
                  }} />
                  <ActaActionButton action="delete" label={isDeleting ? "Eliminando..." : "Eliminar"} disabled={actionsDisabled} onClick={() => { setDeleteError(null); setActaToDelete(acta); }} />
                </div>
              </td>
            </tr>;
          })}</tbody></table></div> : null}
          {totalPages > 1 ? <nav className="actas-pagination" aria-label="Paginación de actas"><button type="button" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Anterior</button><span>Página {page} de {totalPages}</span><button type="button" disabled={page === totalPages} onClick={() => setPage((value) => value + 1)}>Siguiente</button></nav> : null}
        </section>

        {actaToReplace ? (
          <div className="actas-delete-modal" role="dialog" aria-modal="true" aria-labelledby="actas-replace-title" onKeyDown={(event) => {
            if (event.key === "Escape" && !isReplacing) setActaToReplace(null);
            if (event.key !== "Tab") return;
            const controls = event.currentTarget.querySelectorAll<HTMLElement>("form input:enabled, form button:enabled");
            const first = controls[0];
            const last = controls[controls.length - 1];
            if (!first || (event.shiftKey ? event.target === first : event.target === last)) {
              event.preventDefault();
              (event.shiftKey ? last : first)?.focus();
            }
          }}>
            <button className="actas-delete-modal__backdrop" type="button" tabIndex={-1} aria-label="Cancelar reemplazo" disabled={isReplacing} onClick={() => setActaToReplace(null)} />
            <form className="actas-delete-modal__dialog actas-replace-form" onSubmit={handleReplace} aria-busy={isReplacing}>
              <div className="actas-delete-modal__content">
                <h2 id="actas-replace-title">Reemplazar documento</h2>
                <dl className="actas-delete-modal__details">
                  <div><dt>Acta</dt><dd>{actaToReplace.nombre}</dd></div>
                  <div><dt>Código</dt><dd>{actaToReplace.codigo}</dd></div>
                </dl>
                <div className="actas-form__file" role="group" aria-labelledby="actas-replace-file">
                  <span id="actas-replace-file">Archivo nuevo (PDF o Word, máximo 5 MB)</span>
                  <FileSelectButton accept={ARCHIVOS_ACTA_ACCEPT} mostrarLimite={false} disabled={isReplacing} onChange={(event) => handleFile(event, true)}>
                    {replacementFile ? "Cambiar archivo" : "Seleccionar archivo"}
                  </FileSelectButton>
                  {replacementFile ? <small>{replacementFile.name} · {formatSize(replacementFile.size)}</small> : null}
                </div>
                {replacementError ? <p className="actas-delete-modal__error" role="alert">{replacementError}</p> : null}
              </div>
              <div className="actas-delete-modal__actions">
                <button ref={cancelReplacementButton} type="button" className="actas-delete-modal__cancel" disabled={isReplacing} onClick={() => setActaToReplace(null)}>Cancelar</button>
                <button type="submit" className="actas-page__primary" disabled={!replacementFile || isReplacing}>{isReplacing ? "Reemplazando..." : "Confirmar reemplazo"}</button>
              </div>
            </form>
          </div>
        ) : null}

        {actaToDelete ? (
          <div className="actas-delete-modal" role="dialog" aria-modal="true" aria-labelledby="actas-delete-title" aria-describedby="actas-delete-description">
            <button className="actas-delete-modal__backdrop" type="button" aria-label="Cancelar eliminación" disabled={deletingActaId !== null} onClick={() => setActaToDelete(null)} />
            <section className="actas-delete-modal__dialog">
              <button className="actas-delete-modal__close" type="button" aria-label="Cerrar" disabled={deletingActaId !== null} onClick={() => setActaToDelete(null)}>×</button>
              <div className="actas-delete-modal__icon" aria-hidden="true">!</div>
              <div className="actas-delete-modal__content">
                <h2 id="actas-delete-title">Eliminar acta</h2>
                <p id="actas-delete-description">Esta acción eliminará permanentemente el acta y no se puede deshacer.</p>
                <dl className="actas-delete-modal__details">
                  <div><dt>Acta</dt><dd>{actaToDelete.nombre}</dd></div>
                  <div><dt>Código</dt><dd>{actaToDelete.codigo}</dd></div>
                </dl>
                {deleteError ? <p className="actas-delete-modal__error" role="alert">{deleteError}</p> : null}
              </div>
              <div className="actas-delete-modal__actions">
                <button ref={cancelDeleteButtonRef} type="button" className="actas-delete-modal__cancel" disabled={deletingActaId !== null} onClick={() => setActaToDelete(null)}>Cancelar</button>
                <button type="button" className="actas-delete-modal__confirm" disabled={deletingActaId !== null} onClick={() => void handleDelete(actaToDelete)}>{deletingActaId !== null ? "Eliminando..." : "Sí, eliminar acta"}</button>
              </div>
            </section>
          </div>
        ) : null}
      </section>
    </ModuleLayout>
  );
};

export default ActasPage;
