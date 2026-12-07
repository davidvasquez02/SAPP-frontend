import { RUTA_ADMINISTRACION } from '../../modules/administracionAcademica/rutas'
import { RUTA_PROYECTOS } from '../../modules/trabajos-grado/rutas'
import { CalendarDays, GraduationCap, ScrollText, UsersRound } from 'lucide-react'

interface SidebarModuleIconProps {
  modulePath: string
  className?: string
}

const iconPaths: Record<string, React.ReactNode> = {
  [RUTA_ADMINISTRACION]: (
    <>
      <path d="m3 9 9-6 9 6M4 21h16M6 10v7M12 10v7M18 10v7M3 9h18" />
    </>
  ),
  '/creditos-condonables': (
    <>
      <rect width="20" height="14" x="2" y="5" rx="2" />
      <path d="M2 10h20M6 15h2" />
      <path d="M17 2v3M14.5 3.5h5" />
    </>
  ),
  '/solicitudes': (
    <>
      <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="M12 11h4M12 16h4M8 11h.01M8 16h.01" />
    </>
  ),
  '/matricula': (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M7 3v4m10-4v4M3 10h18m-13 5 3 3 5-5" />
    </>
  ),
  '/admisiones': (
    <>
      <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
      <polyline points="14 2 14 8 20 8" />
      <circle cx="10" cy="13" r="2" />
      <path d="M6 20a4 4 0 0 1 8 0" />
    </>
  ),
  '/coordinacion/reportes': (
    <>
      <path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6A2 2 0 0 1 18.46 20H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" />
    </>
  ),
  '/coordinacion/profesores': (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M19 8v6M22 11h-6" />
    </>
  ),
  '/coordinacion/plantillas-correo': (
    <>
      <rect width="20" height="16" x="2" y="4" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </>
  ),
  '/coordinacion/grupos-investigacion': (
    <>
      <path d="M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2" />
      <path d="M6.453 15h11.094" />
      <path d="M8.5 2h7" />
    </>
  ),
  '/coordinacion/rubrica-evaluacion': (
    <>
      <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
      <polyline points="14 2 14 8 20 8" />
      <path d="m9 15 2 2 4-4" />
    </>
  ),
  '/coordinacion/banco-evaluadores': (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ),
  '/coordinacion/pqrs': (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01" />
    </>
  ),
  '/coordinacion/roles': (
    <>
      <circle cx="7.5" cy="15.5" r="5.5" />
      <path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3" />
    </>
  ),
}

const lucideIcons = {
  [RUTA_PROYECTOS]: GraduationCap,
  '/coordinacion/estudiantes': UsersRound,
  '/actas': ScrollText,
  '/fechas': CalendarDays,
} as const

export const SidebarModuleIcon = ({
  modulePath,
  className = 'sidebar__module-icon',
}: SidebarModuleIconProps) => {
  const paths = iconPaths[modulePath]

  if (!paths) {
    const ModuleIcon = lucideIcons[modulePath as keyof typeof lucideIcons]

    return ModuleIcon ? <ModuleIcon className={className} /> : null
  }

  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      aria-hidden="true"
    >
      {paths}
    </svg>
  )
}
