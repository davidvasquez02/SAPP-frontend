/**
 * Recorta a `maximo` decimales lo que se escribe en un campo numérico: "7.555" queda "7.55". Un valor sin decimales,
 * vacío o en notación científica se devuelve igual (de lo demás se encarga la validación del puntaje).
 */
export const limitarDecimales = (valor: string, maximo = 2): string => {
  if (/e/i.test(valor)) return valor
  const punto = valor.search(/[.,]/)
  return punto === -1 ? valor : valor.slice(0, punto + 1 + maximo)
}
