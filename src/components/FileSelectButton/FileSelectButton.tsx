import { useId } from 'react'
import type { InputHTMLAttributes, ReactNode } from 'react'
import { MAXIMO_MB } from '../../shared/files/limiteArchivos'
import './FileSelectButton.css'

interface FileSelectButtonProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'children' | 'type'> {
  children: ReactNode
  /** false cuando la pantalla ya muestra el límite de tamaño junto al botón. */
  mostrarLimite?: boolean
}

export const FileSelectButton = ({ children, id, disabled, mostrarLimite = true, ...inputProps }: FileSelectButtonProps) => {
  const generatedId = useId()
  const inputId = id ?? generatedId

  return (
    <label className={`file-select-button${disabled ? ' file-select-button--disabled' : ''}`} htmlFor={inputId}>
      <input {...inputProps} id={inputId} type="file" disabled={disabled} />
      <span>{children}</span>
      {mostrarLimite ? <small className="file-select-button__limite">máx. {MAXIMO_MB} MB</small> : null}
    </label>
  )
}
