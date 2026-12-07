import assert from 'node:assert/strict'
import test from 'node:test'
import { MAXIMO_BYTES, agregarArchivos, formatearTamano } from '../src/modules/pqrs/adjuntos.ts'

const archivo = (name: string, type = 'image/png', size = 1000) => ({ name, type, size })

test('admite hasta tres PDF o imágenes de máximo 5 MB', () => {
  const r = agregarArchivos([], [archivo('a.png'), archivo('b.pdf', 'application/pdf'), archivo('c.jpg', 'image/jpeg', MAXIMO_BYTES)])
  assert.equal(r.archivos.length, 3)
  assert.equal(r.error, null)
})

test('descarta lo que no cumple y explica el primer motivo', () => {
  const r = agregarArchivos([], [archivo('a.exe', 'application/x-msdownload'), archivo('b.png', 'image/png', MAXIMO_BYTES + 1), archivo('c.png')])
  assert.deepEqual(r.archivos.map((a) => a.name), ['c.png'])
  assert.match(r.error ?? '', /a\.exe: solo se admiten/)
})

test('no pasa de tres al ir sumando', () => {
  const tres = [archivo('1.png'), archivo('2.png'), archivo('3.png')]
  const r = agregarArchivos(tres, [archivo('4.png')])
  assert.equal(r.archivos.length, 3)
  assert.match(r.error ?? '', /máximo 3/)
})

test('muestra el tamaño en KB o MB', () => {
  assert.equal(formatearTamano(10), '1 KB')
  assert.equal(formatearTamano(2048), '2 KB')
  assert.equal(formatearTamano(MAXIMO_BYTES), '5.0 MB')
})
