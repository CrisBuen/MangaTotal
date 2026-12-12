import { isAndroidApp } from "./appVersion";
import { esConexionLenta } from "./androidCache";

const CLAVE = "mangatotal:rendimiento:v1";
export type AjustesMovil = { limite: 0 | 250 | 500; siguiente: boolean };

export function ajustesMovil(): AjustesMovil {
  try {
    const datos = JSON.parse(localStorage.getItem(CLAVE) || "{}");
    return { limite: datos.limite === 0 || datos.limite === 500 ? datos.limite : 250, siguiente: datos.siguiente === true };
  } catch {
    return { limite: 250, siguiente: false };
  }
}

export function guardarAjustesMovil(datos: AjustesMovil) {
  localStorage.setItem(CLAVE, JSON.stringify(datos));
}

export function conexionMovil() {
  return typeof navigator === "undefined" ? undefined :
    (navigator as Navigator & { connection?: EventTarget & { type?: string; saveData?: boolean } }).connection;
}

export function paginasPorDelante(rapido: boolean) {
  if (!isAndroidApp() || document.hidden || navigator.onLine === false || esConexionLenta()) return 0;
  const tipo = conexionMovil()?.type;
  if (tipo === "wifi" || tipo === "ethernet") return rapido ? 8 : 5;
  // Algunos WebView informan 4g incluso en WiFi. Ante la duda, gastar menos datos.
  return rapido ? 4 : 2;
}
