import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './context/Auth'
import './styles/globals.css'
import './shared/files/fileDrop.css'
import { installFileDrop } from './shared/files/fileDrop'
import { installLimiteArchivos } from './shared/files/limiteArchivos'
import { AvisoArchivoGrande } from './shared/files/AvisoArchivoGrande'
import App from './app/App'

const savedTheme = window.localStorage.getItem('sapp-theme')
const initialTheme = savedTheme === 'dark' || savedTheme === 'light' ? savedTheme : 'light'

document.body.classList.remove('light', 'dark')
document.body.classList.add(initialTheme)
document.body.style.colorScheme = initialTheme
window.localStorage.setItem('sapp-theme', initialTheme)

// Los documentos también se pueden cargar arrastrándolos desde el explorador de archivos.
installFileDrop()
// Límite de tamaño para todo lo que se carga.
installLimiteArchivos()

createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <AuthProvider>
      <App />
      <AvisoArchivoGrande />
    </AuthProvider>
  </BrowserRouter>,
)
