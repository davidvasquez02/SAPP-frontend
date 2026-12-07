import assert from 'node:assert/strict'
import test from 'node:test'
import {
  TIPOS_SOLICITUD_TRABAJO_INVESTIGACION,
  describirActaAprobacion,
  etiquetaTrabajoInvestigacion,
  esSolicitudDeTrabajoInvestigacion,
} from '../src/pages/EstudianteDetalleCoordinacion/trabajoInvestigacion.ts'

test('las solicitudes de trabajo de investigación son tema, propuestas, defensas y examen de candidatura', () => {
  assert.deepEqual([...TIPOS_SOLICITUD_TRABAJO_INVESTIGACION].sort(), [
    'CAND_DOCTORAL', 'DEF_TESIS_DCC', 'DEF_TI_MISI', 'PROP_TESIS_DCC', 'PROP_TI_MISI', 'TEMA_T',
  ])
  for (const codigo of TIPOS_SOLICITUD_TRABAJO_INVESTIGACION) {
    assert.equal(esSolicitudDeTrabajoInvestigacion({ tipoSolicitudCodigo: codigo }), true)
  }
  assert.equal(esSolicitudDeTrabajoInvestigacion({ tipoSolicitudCodigo: ' def_ti_misi ' }), true)
  for (const codigo of ['CRED_COND', 'RENOV_CRED_COND', 'GRADO', '', 'otra']) {
    assert.equal(esSolicitudDeTrabajoInvestigacion({ tipoSolicitudCodigo: codigo }), false)
  }
})

test('la pestaña se llama Tesis Doctoral en doctorado y Trabajo de Investigación en maestría', () => {
  assert.equal(etiquetaTrabajoInvestigacion('doctorado'), 'Tesis Doctoral')
  assert.equal(etiquetaTrabajoInvestigacion('maestria'), 'Trabajo de Investigación')
  assert.equal(etiquetaTrabajoInvestigacion(null), 'Trabajo de Investigación')
})

test('el acta de aprobación muestra nombre, tipo de órgano y fecha', () => {
  assert.equal(
    describirActaAprobacion({ actaId: 4, actaNombre: 'Acta 12', actaCodigo: 'A-12', actaTipoConsejo: true, actaFechaCreacion: '2026-03-05' }),
    'Acta 12 · Consejo · 5 de marzo de 2026',
  )
  assert.equal(
    describirActaAprobacion({ actaId: 5, actaNombre: null, actaCodigo: 'A-13', actaTipoConsejo: false, actaFechaCreacion: null }),
    'A-13 · Comité',
  )
  assert.equal(describirActaAprobacion({ actaId: 6 }), 'Acta #6')
})

test('sin acta se muestra la referencia libre, y sin ninguna de las dos no hay nada que mostrar', () => {
  assert.equal(describirActaAprobacion({ referenciaActa: ' Acta 7 de 2026 ' }), 'Referencia: Acta 7 de 2026')
  assert.equal(describirActaAprobacion({}), null)
  assert.equal(describirActaAprobacion({ actaId: null, actaNombre: '  ', referenciaActa: '  ' }), null)
})
