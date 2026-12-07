import assert from 'node:assert/strict'
import test from 'node:test'
import { limitarDecimales } from '../src/modules/admisiones/utils/limitarDecimales.ts'

test('recorta a dos decimales lo que se escribe o se pega', () => {
  assert.equal(limitarDecimales('7.555'), '7.55')
  assert.equal(limitarDecimales('0.999999'), '0.99')
  assert.equal(limitarDecimales('7,555'), '7,55')
})

test('deja igual lo que ya cumple, lo vacío y lo que se está escribiendo', () => {
  assert.equal(limitarDecimales(''), '')
  assert.equal(limitarDecimales('8'), '8')
  assert.equal(limitarDecimales('8.'), '8.')
  assert.equal(limitarDecimales('8.5'), '8.5')
  assert.equal(limitarDecimales('8.25'), '8.25')
})

test('acepta otro máximo de decimales y no toca la notación científica', () => {
  assert.equal(limitarDecimales('1.2345', 3), '1.234')
  assert.equal(limitarDecimales('1.2345e-3'), '1.2345e-3')
})
