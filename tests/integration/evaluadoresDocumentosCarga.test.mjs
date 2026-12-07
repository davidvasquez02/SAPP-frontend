import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { preview } from 'vite'

// npm run build primero. APIs sintéticas; sin registros, invitaciones o correos reales.
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.SAPP_PLAYWRIGHT_MODULE || 'playwright')
const routePath = '/proyectos-investigacion/doctorado/solicitudes/42'

test('solo agregar evaluadores reutiliza documentos; las demás acciones conservan su recarga', { timeout: 120000 }, async t => {
  const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
  t.after(() => new Promise((resolve, reject) => {
    server.httpServer.close(error => error ? reject(error) : resolve())
    server.httpServer.closeAllConnections()
  }))
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  const browser = await chromium.launch({ headless: true, channel: process.env.SAPP_BROWSER_CHANNEL || 'msedge' })
  t.after(() => browser.close())

  const scenario = async (run, { student = false, failDocuments = false, validarProyecto = false, cartaName = null, jurados = [], estadoInicial } = {}) => {
    const context = await browser.newContext({ acceptDownloads: true })
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    const state = {
      documentsGets: 0, processGets: 0, historyGets: 0, mutations: 0, failDocuments,
      fileId: 101, fileName: 'tesis-original.pdf', cartaName, uploads: [],
      proceso: { id: 9, solicitudAcademicaId: 42, tipoSolicitudCodigo: 'DEF_TESIS_DCC', codigoDocumentoPrincipal: 'ANX-26', titulo: 'Tesis de prueba', programa: 'Doctorado',
        estadoSolicitud: estadoInicial ?? (validarProyecto ? 'EN_VALIDACION_COORDINACION' : student ? 'EN_AJUSTES' : 'JUR_POR_DESIG'), documentoEvaluarId: 101, documentoEvaluarNombre: 'tesis-original.pdf',
        fechaLimiteEvaluacion: '2027-12-01', jurados },
    }
    const solicitud = () => ({ id: 42, estudianteId: 10, estudiante: 'Estudiante de prueba', codigoEstudianteUis: '20260001', programaAcademico: 'Doctorado', tipoSolicitudId: 9, tipoSolicitudCodigo: 'DEF_TESIS_DCC', tipoSolicitud: 'Defensa de tesis doctoral', tipoTramiteCodigo: '1008', estadoId: student ? (state.proceso.estadoSolicitud === 'EN_AJUSTES' ? 16 : 21) : 15, estadoSigla: state.proceso.estadoSolicitud, estado: state.proceso.estadoSolicitud, fechaRegistro: '2026-10-16', fechaResolucion: null, observaciones: null })
    const errors = []
    const historial = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/*', async route => {
      const request = route.request()
      const url = new URL(request.url())
      const reply = (data, status = 200) => route.fulfill({ status, json: { ok: status < 400, data, message: status < 400 ? 'Consulta exitosa' : 'Error documental de prueba' } })
      if (url.pathname.endsWith('/inicio')) return reply({
        id: 100, uuid: '11111111-1111-1111-1111-111111111111', username: 'prueba', firstName: 'Persona', lastName: 'Prueba', fullName: 'Persona Prueba', email: 'persona@example.test', attributes: {}, roles: [], clientRoles: [student ? 'ESTUDIANTE_POSGRADOS' : 'COORDINADOR_POSGRADOS'],
        detalle: { aspirante: null, docente: null, estudiante: student ? { id: 10, programaId: 1, codigoEstudianteUis: '20260001' } : null, persona: { id: 100, firstName: 'Persona', lastName: 'Prueba', fullName: 'Persona Prueba', email: 'persona@example.test', attributes: {} } },
      })
      if (url.pathname.endsWith('/solicitudesAcademicas/42')) return reply(solicitud())
      if (url.pathname.endsWith('/solicitudesAcademicas/estudiante')) return reply([solicitud()])
      if (validarProyecto && request.method() === 'PUT' && (
        url.pathname.endsWith('/42/enviarAComite') || url.pathname.endsWith('/cambioEstado/42')
      )) {
        const destinos = { EN_VALIDACION_COORDINACION: 'ENVIADA', ENVIADA: 'ENVIADA_CONSEJO', ENVIADA_CONSEJO: 'JUR_POR_DESIG' }
        const destino = destinos[state.proceso.estadoSolicitud]
        const referencia = url.searchParams.get('referenciaActa')
        state.proceso.estadoSolicitud = destino
        historial.push({ estadoNuevoSigla: destino, estadoNuevo: destino, fecha: `2026-11-17T16:4${historial.length}:00`,
          responsable: 'Coordinación', detalle: referencia && `Observaciones: Referencia: ${referencia}` })
        return reply(null)
      }
      if (url.pathname.endsWith('/solicitudesAcademicas/42/historial')) {
        state.historyGets++
        if (validarProyecto) return reply(historial)
        return reply(state.mutations ? [{ estadoNuevoSigla: state.proceso.estadoSolicitud, estadoNuevo: 'Jurado actualizado', fecha: '2026-10-16T10:00:00', responsable: 'Coordinación', detalle: `Cambio ${state.mutations}` }] : [])
      }
      if (url.pathname.endsWith('/document')) {
        if (request.method() === 'POST') {
          const payload = request.postDataJSON()
          state.uploads.push(payload.tipoDocumentoTramiteId)
          if (payload.tipoDocumentoTramiteId === 38) {
            state.cartaName = payload.nombreArchivo
            return reply({ id: 103 })
          }
          state.proceso.estadoSolicitud = 'AJUSTES_RECIB'
          state.proceso.documentoEvaluarId = 102
          state.proceso.documentoEvaluarNombre = payload.nombreArchivo
          state.mutations++
          state.fileId = 102
          state.fileName = payload.nombreArchivo
          return reply({ id: state.fileId })
        }
        state.documentsGets++
        if (state.failDocuments) return reply(null, 502)
        return reply([{ idTipoDocumentoTramite: 37, codigoTipoDocumentoTramite: 'ANX-26', nombreTipoDocumentoTramite: 'Tesis', descripcionTipoDocumentoTramite: 'Documento de tesis', obligatorioTipoDocumentoTramite: true, documentoCargado: true,
          documentoUploadedResponse: { idDocumento: state.fileId, nombreArchivoDocumento: state.fileName, mimeTypeDocumentoContenido: 'application/pdf', base64DocumentoContenido: 'JVBERi0xLjQKJSVFT0YK' } },
          { idTipoDocumentoTramite: 38, codigoTipoDocumentoTramite: 'CARTA_RESPUESTAS_TG', nombreTipoDocumentoTramite: 'Carta de respuestas', obligatorioTipoDocumentoTramite: false, documentoCargado: Boolean(state.cartaName), documentoUploadedResponse: state.cartaName ? { idDocumento: 103, nombreArchivoDocumento: state.cartaName, mimeTypeDocumentoContenido: 'application/pdf', base64DocumentoContenido: 'JVBERi0xLjQKJSVFT0YK' } : null }])
      }
      if (url.pathname.endsWith('/procesoEvaluacionTg/catalogos')) return reply({ modalidades: [], estadosInvitacion: [], momentos: [], conceptos: [], resultados: [] })
      if (url.pathname.endsWith('/procesoEvaluacionTg/solicitud/42')) { state.processGets++; return reply(state.proceso) }
      const rubrica = url.pathname.match(/\/evaluaciones\/(\d+)\/rubrica$/)
      if (rubrica) return reply({ nombreArchivo: `rubrica-${rubrica[1]}.pdf`, mimeType: 'application/pdf', contenidoBase64: 'JVBERi0=' })
      if (url.pathname.endsWith('/procesoEvaluacionTg/solicitud/42/evaluaciones/101/correcciones')) {
        return reply({ nombreArchivo: 'comentarios-del-jurado.pdf', mimeType: 'application/pdf', contenidoBase64: 'JVBERi0xLjc=' })
      }
      if (url.pathname.includes('/procesoEvaluacionTg/solicitud/42/documento-evaluar/')) {
        errors.push('La defensa no debe enviar una asignación manual del documento')
        return reply(null, 400)
      }
      if (url.pathname.endsWith('/procesoEvaluacionTg/solicitud/42/jurados')) {
        const payload = request.postDataJSON()
        assert.equal('documentoEvaluarId' in payload, false)
        state.mutations++
        state.proceso.estadoSolicitud = 'JUR_INVITADO'
        state.proceso.documentoEvaluarId = state.fileId
        state.proceso.documentoEvaluarNombre = state.fileName
        state.proceso.jurados.push({ ...payload.jurados[0], id: state.mutations, activo: true, estadoInvitacion: 'PENDIENTE', estadoInvitacionCodigo: 'PENDIENTE', evaluaciones: [] })
        return reply(state.proceso)
      }
      const jurado = url.pathname.match(/\/jurados\/(\d+)(\/reenviar-invitacion)?$/)
      if (jurado) {
        state.mutations++
        const item = state.proceso.jurados.find(item => item.id === Number(jurado[1]))
        if (request.method() === 'PUT') Object.assign(item, request.postDataJSON())
        if (request.method() === 'DELETE') item.activo = false
        return reply(state.proceso)
      }
      if (['fetch', 'xhr'].includes(request.resourceType())) return reply([])
      if (url.origin !== origin) return route.abort()
      return route.continue()
    })
    try {
      await page.goto(`${origin}${routePath}`)
      await run(page, state)
      assert.deepEqual(errors, [])
    } catch (error) {
      console.error(await page.locator('body').innerText(), errors)
      throw error
    } finally { await context.close() }
  }

  await t.test('cada concepto descarga su rúbrica desde la misma tarjeta en escritorio y móvil', async () => {
    const concepto = { momentoCodigo: 'CONCEPTO_DOCUMENTO', momentoNombre: 'Concepto del documento', conceptoNombre: 'Favorable' }
    const jurados = [{ id: 1, nombre: 'Evaluador de prueba', activo: true, estadoInvitacion: 'ACEPTADA', evaluaciones: [
      { ...concepto, id: 102, ronda: 2, rubricaNombreArchivo: 'corregida.pdf' },
      { ...concepto, id: 101, ronda: 1, rubricaNombreArchivo: 'inicial.pdf' },
    ] }]
    await scenario(async page => {
      const seccion = page.getByRole('region', { name: 'Jurados evaluadores' })
      const tarjetas = seccion.getByRole('article')
      await tarjetas.first().waitFor()
      assert.equal(await seccion.getByRole('columnheader', { name: 'Rúbrica', exact: true }).count(), 0)
      for (const [index, ronda, width] of [[0, 'Inicial', 1280], [1, 'Tras las correcciones', 390]]) {
        await page.setViewportSize({ width, height: 900 })
        const tarjeta = tarjetas.nth(index)
        assert.ok(await tarjeta.getByText(ronda, { exact: true }).isVisible())
        const boton = tarjeta.getByRole('button', { name: `Descargar rúbrica de Concepto del documento (${ronda})` })
        const caja = await boton.boundingBox()
        assert.equal(caja.width, index === 0 ? 32 : 44)
        assert.ok(caja.x + caja.width <= width)
        const descarga = page.waitForEvent('download')
        await boton.click()
        assert.equal((await descarga).suggestedFilename(), `rubrica-${101 + index}.pdf`)
      }
    }, { jurados })
  })

  await t.test('estudiante y coordinación descargan el PDF antes de enviar a ajustes', async () => {
    const jurados = [{ id: 1, nombre: 'Evaluador de prueba', activo: true, estadoInvitacion: 'ACEPTADA', evaluaciones: [
      { id: 101, ronda: 1, momentoCodigo: 'CONCEPTO_DOCUMENTO', momentoNombre: 'Concepto del documento',
        conceptoNombre: 'Favorable con observaciones', observaciones: 'Revisar referencias', correccionesDisponible: true },
    ] }]
    for (const [student, width] of [[true, 390], [false, 1280]]) {
      await scenario(async page => {
        await page.setViewportSize({ width, height: 900 })
        const region = page.getByRole('region', { name: student ? 'Resultado de la evaluación' : 'Jurados evaluadores' })
        const boton = region.getByRole('button', { name: 'Descargar PDF de correcciones' })
        const [descarga] = await Promise.all([page.waitForEvent('download'), boton.click()])
        assert.equal(descarga.suggestedFilename(), 'comentarios-del-jurado.pdf')
      }, { student, jurados, estadoInicial: 'EN_EVALUACION' })
    }
  })

  await t.test('las decisiones de coordinación actualizan la ficha y un único histórico en la misma página', async () => {
    await scenario(async (page, state) => {
      const ficha = page.getByRole('region', { name: 'Información del proyecto' })
      const historico = page.getByRole('region', { name: 'Histórico de cambios de la solicitud' })
      const decision = 'Evaluadores propuestos:\n\n1. Ana\n2. Juan'
      const documento = await page.evaluateHandle(() => document)
      await page.getByRole('button', { name: 'Enviar a comité' }).click()
      await historico.getByText('ENVIADA', { exact: true }).waitFor()
      assert.equal(await ficha.getByText('Referencia del comité').count(), 0)
      await page.getByRole('button', { name: /Aprobar/ }).click()
      await page.getByLabel('Referencia (opcional)').fill('Acta 4')
      await page.getByRole('dialog').getByRole('button', { name: 'Aprobar', exact: true }).click()
      await ficha.getByText('Acta 4', { exact: true }).waitFor()
      await historico.getByText('ENVIADA_CONSEJO', { exact: true }).waitFor()
      assert.equal(await ficha.getByText('Decisión del consejo').count(), 0)
      await page.getByRole('button', { name: /Aprobar/ }).click()
      await page.getByLabel('Decisión del consejo (opcional)').fill(decision)
      await page.getByRole('dialog').getByRole('button', { name: 'Aprobar', exact: true }).click()
      await historico.getByText('JUR_POR_DESIG', { exact: true }).waitFor()
      await page.getByRole('heading', { name: 'Proceso de evaluación' }).waitFor()
      assert.equal(await ficha.getByText('Decisión del consejo').locator('..').locator('dd').textContent(), decision)
      assert.equal(await ficha.getByText('Acta 4', { exact: true }).count(), 1)
      assert.equal(await page.getByRole('heading', { name: /Histórico de cambios/ }).count(), 1)
      assert.equal(state.historyGets, 4)
      assert.ok(await documento.evaluate(inicial => inicial === document))
    }, { validarProyecto: true })
  })

  const completarJurado = async (page, nombre) => {
    const form = page.locator('.evaluacion-tg__form-card')
    await form.getByLabel('Nombre *', { exact: true }).fill(nombre)
    await form.getByLabel('Correo *', { exact: true }).fill(`${nombre.toLowerCase()}@example.test`)
    await form.getByLabel('Institución *', { exact: true }).fill('Universidad de prueba')
    return form
  }

  await t.test('solo agregar omite documentos; reemplazar, reenviar y retirar sí consultan', async () => {
    await scenario(async (page, state) => {
      await page.locator('.documentos-adjuntos__filename').filter({ hasText: 'tesis-original.pdf' }).waitFor()
      await page.getByRole('button', { name: 'Agregar evaluador' }).waitFor()
      const initialDocs = state.documentsGets
      const initialProcess = state.processGets
      const initialHistory = state.historyGets
      for (const nombre of ['EvaluadorUno', 'EvaluadorDos']) {
        await page.getByRole('button', { name: 'Agregar evaluador' }).click()
        const form = await completarJurado(page, nombre)
        await form.getByText(/documento principal.*ANX-26/).waitFor()
        assert.equal(await form.getByLabel('Documento a evaluar *').count(), 0)
        await form.getByRole('button', { name: 'Guardar jurado', exact: true }).click()
        await page.getByRole('status').filter({ hasText: 'Jurado registrado e invitación enviada.' }).waitFor()
        await page.getByRole('row').filter({ hasText: nombre }).waitFor()
        assert.equal(state.documentsGets, initialDocs)
      }
      const firstRow = page.getByRole('row').filter({ hasText: 'EvaluadorUno' })
      const acciones = firstRow.locator('td[data-label="Acciones"]')
      const reenviar = acciones.getByRole('button', { name: 'Reenviar', exact: true })
      const reemplazar = acciones.getByRole('button', { name: 'Reemplazar', exact: true })
      const retirar = acciones.getByRole('button', { name: 'Retirar', exact: true })
      const indicacion = nombre => acciones.locator('.evaluacion-tg__row-action-hint').filter({ hasText: nombre })
      const cajas = await Promise.all([reenviar, reemplazar, retirar].map(boton => boton.boundingBox()))
      assert.ok(cajas.every(caja => caja.y === cajas[0].y))
      assert.equal(await indicacion('Reenviar').isVisible(), false)
      await reenviar.hover()
      await indicacion('Reenviar').waitFor()
      await reenviar.focus()
      await page.keyboard.press('Tab')
      await indicacion('Reemplazar').waitFor()
      await page.keyboard.press('Tab')
      await indicacion('Retirar').waitFor()
      const desktop = page.viewportSize()
      await page.setViewportSize({ width: 390, height: 960 })
      for (const boton of [reenviar, reemplazar, retirar]) {
        const caja = await boton.boundingBox()
        assert.ok(caja.width >= 44 && caja.height >= 44)
      }
      await page.setViewportSize(desktop)
      await reemplazar.click()
      const form = await completarJurado(page, 'Reemplazo')
      await form.getByRole('button', { name: 'Reemplazar e invitar' }).click()
      await page.getByRole('status').filter({ hasText: 'El jurado fue reemplazado' }).waitFor()
      assert.equal(state.documentsGets, initialDocs + 1)
      const row = page.getByRole('row').filter({ hasText: 'Reemplazo' })
      await row.getByRole('button', { name: 'Reenviar', exact: true }).click()
      await page.getByRole('status').filter({ hasText: 'Invitación reenviada.' }).waitFor()
      assert.equal(state.documentsGets, initialDocs + 2)
      assert.equal(await page.getByRole('button', { name: 'Enviar recordatorios', exact: true }).count(), 0)
      await row.getByRole('button', { name: 'Retirar', exact: true }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Sí, retirar jurado', exact: true }).click()
      await page.getByRole('status').filter({ hasText: 'Jurado retirado.' }).waitFor()
      assert.equal(state.documentsGets, initialDocs + 3)
      assert.ok(state.processGets > initialProcess)
      assert.equal(initialHistory, 1)
      assert.equal(state.historyGets, initialHistory + 5)
      await page.getByText('Cambio 5', { exact: true }).waitFor()
      assert.equal(await page.getByRole('button', { name: 'Descargar tesis-original.pdf', exact: true }).isEnabled(), true)
      const download = page.waitForEvent('download')
      await page.getByRole('button', { name: 'Descargar tesis-original.pdf', exact: true }).click()
      assert.equal((await download).suggestedFilename(), 'tesis-original.pdf')
    })
  })

  await t.test('el reintento documental explícito sigue consultando el servicio', async () => {
    await scenario(async (page, state) => {
      await page.locator('.documentos-adjuntos').getByText('Error documental de prueba').waitFor()
      const before = state.documentsGets
      state.failDocuments = false
      await page.locator('.documentos-adjuntos').getByRole('button', { name: 'Reintentar', exact: true }).click()
      await page.locator('.documentos-adjuntos__filename').filter({ hasText: 'tesis-original.pdf' }).waitFor()
      assert.equal(state.documentsGets, before + 1)
    }, { failDocuments: true })
  })

  await t.test('la carta se muestra como adjunto únicamente si existe, para estudiante y coordinación', async () => {
    for (const student of [true, false]) {
      for (const cartaName of [null, 'carta.pdf']) {
        await scenario(async page => {
          const adjuntos = page.locator('.documentos-adjuntos')
          await adjuntos.getByText('tesis-original.pdf', { exact: true }).waitFor()
          assert.equal(await adjuntos.getByText('Carta de respuestas', { exact: true }).count(), cartaName ? 1 : 0)
          if (cartaName) {
            await adjuntos.getByRole('button', { name: 'Ver carta.pdf', exact: true }).waitFor()
            const download = page.waitForEvent('download')
            await adjuntos.getByRole('button', { name: 'Descargar carta.pdf', exact: true }).click()
            assert.equal((await download).suggestedFilename(), 'carta.pdf')
          }
        }, { student, cartaName })
      }
    }
  })

  await t.test('subir una versión corregida sí recarga la lista y muestra el archivo nuevo', async () => {
    await scenario(async (page, state) => {
      const panel = page.locator('.ajustes-estudiante')
      const trabajo = panel.locator('article').filter({ has: page.getByRole('heading', { name: 'Nuevo archivo para tesis-original.pdf' }) })
      const carta = panel.locator('article').filter({ has: page.getByRole('heading', { name: 'Carta de respuestas a las observaciones' }) })
      await trabajo.waitFor()
      assert.equal(await panel.locator('button').count(), 1)
      const before = state.documentsGets
      const navigations = []
      page.on('framenavigated', frame => { if (frame === page.mainFrame()) navigations.push(frame.url()) })
      await trabajo.getByLabel('Seleccionar archivo').setInputFiles({ name: 'tesis-corregida.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') })
      await carta.getByLabel('Seleccionar archivo').setInputFiles({ name: 'carta.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') })
      assert.deepEqual(state.uploads, [])
      await panel.getByRole('button', { name: 'Guardar correcciones', exact: true }).click()
      await page.locator('.documentos-adjuntos__filename').filter({ hasText: 'tesis-corregida.pdf' }).waitFor()
      assert.ok(state.documentsGets > before)
      await page.locator('.documentos-adjuntos__filename').filter({ hasText: 'carta.pdf' }).waitFor()
      assert.equal(state.proceso.documentoEvaluarId, 102)
      assert.equal(state.proceso.estadoSolicitud, 'AJUSTES_RECIB')
      assert.deepEqual(state.uploads, [38, 37])
      assert.deepEqual(navigations, [])
      await page.getByText('AJUSTES RECIBIDOS', { exact: true }).first().waitFor()
      assert.equal(await panel.locator('input[type=file]').count(), 0)
      assert.equal(await panel.getByRole('button', { name: 'Guardar correcciones' }).count(), 0)
    }, { student: true })
  })
})
