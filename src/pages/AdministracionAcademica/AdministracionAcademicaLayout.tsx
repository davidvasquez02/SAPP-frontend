import { NavLink, Outlet } from 'react-router-dom'
import { ModuleLayout } from '../../components'
import { EmbeddedModuleContext } from '../../components/ModuleLayout/EmbeddedModuleContext'
import { SidebarModuleIcon } from '../../components/Sidebar/SidebarModuleIcon'
import { SECCIONES_ADMINISTRACION } from '../../modules/administracionAcademica/rutas'
import { ROLES, hasAnyRole } from '../../auth/roleGuards'
import { useAuth } from '../../context/Auth'
import './AdministracionAcademicaLayout.css'

const AdministracionAcademicaLayout = () => {
  const { session } = useAuth()
  const esAdmin = session?.kind === 'SAPP' && hasAnyRole(session.user.roles, [ROLES.ADMIN])
  const secciones = SECCIONES_ADMINISTRACION.filter((seccion) => !seccion.soloAdmin || esAdmin)

  return (
  <ModuleLayout title="Administración académica" compactOnMobile>
    <div className="administracion-academica">
      <nav className="administracion-academica__nav" aria-label="Administración académica">
        <p className="administracion-academica__caption">Gestionar</p>
        {secciones.map(({ to, label, icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) =>
            `administracion-academica__link${isActive ? ' administracion-academica__link--active' : ''}`
          }>
            <SidebarModuleIcon modulePath={icon} className="administracion-academica__icon" />
            <span><strong>{label}</strong></span>
          </NavLink>
        ))}
      </nav>
      <div className="administracion-academica__content">
        <EmbeddedModuleContext.Provider value={true}>
          <Outlet />
        </EmbeddedModuleContext.Provider>
      </div>
    </div>
  </ModuleLayout>
  )
}

export default AdministracionAcademicaLayout
