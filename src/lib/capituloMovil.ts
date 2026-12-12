import { isAndroidApp } from "./appVersion";

// Los enlaces de lectura pueden caducar. Solo compartimos el próximo capítulo
// en memoria y durante un minuto. Nunca se guarda progreso al prepararlo.
type Preparado = { clave: string; vence: number; datos: Promise<unknown> };
let preparado: Preparado | undefined;

export function prepararCapitulo<T>(clave: string, cargar: () => Promise<T>) {
  if (preparado?.clave === clave && preparado.vence > Date.now()) return preparado.datos as Promise<T>;
  const entrada = { clave, vence: Date.now() + 60000, datos: cargar() };
  preparado = entrada;
  const olvidar = () => { if (preparado === entrada) preparado = undefined; };
  entrada.datos.catch(olvidar);
  setTimeout(olvidar, 60000);
  return entrada.datos;
}

export async function abrirCapitulo<T>(clave: string, cargar: () => Promise<T>): Promise<T> {
  if (isAndroidApp() && preparado?.clave === clave && preparado.vence > Date.now()) {
    const entrada = preparado;
    preparado = undefined;
    try { return await entrada.datos as T; } catch { /* Reintentar con la carga habitual. */ }
  }
  return cargar();
}
