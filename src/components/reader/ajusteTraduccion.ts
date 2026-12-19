import type { Bloque } from "./traducirPagina";

// Trabajar en coordenadas del OCR, antes de aplicar la escala del teléfono.
type Grupo = Bloque & { partes: Bloque[] };

function unir(a: Grupo, b: Grupo, vertical: boolean): Grupo {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  const partes = [...a.partes, ...b.partes];
  if (vertical) partes.sort((p, q) => q.x - p.x);
  return {
    x, y, w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
    partes, texto: [...new Set(partes.map(p => p.texto))].join(" "),
  };
}

export function distribuir(bloques: Bloque[], ancho: number, alto: number, vertical: boolean) {
  const grupos: Grupo[] = [];
  for (const b of bloques) {
    const x = Math.max(0, b.x), y = Math.max(0, b.y);
    const w = Math.min(ancho, b.x + b.w) - x, h = Math.min(alto, b.y + b.h) - y;
    if (w <= 0 || h <= 0 || !b.texto.trim()) continue;
    const parte = { x, y, w, h, texto: b.texto.trim() };
    grupos.push({ ...parte, partes: [parte] });
  }

  // Dos columnas altas y próximas de un mismo diálogo pueden llegar como
  // traducciones independientes. Evitar unir rótulos de alturas distintas.
  for (let i = 0; i < grupos.length; i++) {
    for (let j = i + 1; j < grupos.length; j++) {
      const a = grupos[i], b = grupos[j];
      const dx = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const dy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      const columnas = vertical && a.h > 2 * a.w && b.h > 2 * b.w &&
        dy >= 0.78 * Math.max(a.h, b.h) && dx >= -0.55 * Math.min(a.w, b.w);
      if (!columnas && (dx <= 0 || dy <= 0)) continue;
      const combinado = unir(a, b, vertical && (columnas || dy > dx));
      // No rellenar el hueco entre dos rectángulos en forma de L.
      const area = a.w * a.h + b.w * b.h - Math.max(dx, 0) * dy;
      if (area >= combinado.w * combinado.h * 0.76 && !grupos.some((g, k) =>
        k !== i && k !== j && g.x < combinado.x + combinado.w && g.x + g.w > combinado.x &&
        g.y < combinado.y + combinado.h && g.y + g.h > combinado.y)) {
        grupos[i] = combinado;
        grupos.splice(j--, 1);
      } else if (dx > 0 && dy > 0) {
        // Si solo se cruzan las esquinas, repartir el espacio común.
        const horizontal = dx / Math.min(a.w, b.w) <= dy / Math.min(a.h, b.h);
        const eje = horizontal ? "x" : "y", lado = horizontal ? "w" : "h";
        const [p, q] = a[eje] < b[eje] ? [a, b] : [b, a];
        const corte = (Math.min(p[eje] + p[lado], q[eje] + q[lado]) + q[eje]) / 2;
        q[lado] -= corte - q[eje];
        q[eje] = corte;
        p[lado] = corte - p[eje];
      }
    }
  }
  return grupos.filter(g => g.w > 0 && g.h > 0);
}

// Medir con una sola fuente de referencia. El ajuste no fuerza al navegador
// a recalcular el diseño de la página en cada prueba de tamaño.
let medidor: CanvasRenderingContext2D | null;
export function componer(texto: string, ancho: number, alto: number) {
  if (ancho <= 0 || alto <= 0) return null;
  medidor ??= document.createElement("canvas").getContext("2d");
  if (!medidor) return null;
  medidor.font = "600 100px sans-serif";
  const palabras: string[] = [];
  const largos: number[] = [];
  // En recuadros diminutos partir cada palabra a 6 px producía más guiones
  // que texto. Estimar primero la escala a la que cabrá el párrafo.
  const base = Math.min(6, Math.sqrt(ancho * alto / (texto.length * 0.75)), alto / 1.2);
  const limite = ancho * 94 / base;
  // Solo partir palabras que ni siquiera caben enteras a la escala mínima.
  // Evitar una letra aislada al final de cada línea en columnas muy estrechas.
  for (const palabra of texto.split(/\s+/)) {
    let resto = palabra;
    while (resto.length > 4 && medidor.measureText(resto).width > limite) {
      let corte = Math.min(resto.length - 2, Math.ceil(limite / 20));
      while (corte > 2 && medidor.measureText(resto.slice(0, corte) + "-").width > limite) corte--;
      const parte = resto.slice(0, corte) + "-";
      palabras.push(parte);
      largos.push(medidor.measureText(parte).width / 100);
      resto = resto.slice(corte);
    }
    palabras.push(resto);
    largos.push(medidor.measureText(resto).width / 100);
  }
  const espacio = medidor.measureText(" ").width / 100;
  const maximo = Math.min(14, alto * 0.8, 5 + Math.sqrt(ancho * alto) * 0.11);
  const disponible = ancho * 0.94;
  function envolver(tam: number) {
    const lineas: string[] = [];
    let usado = 0;
    for (let i = 0; i < palabras.length; i++) {
      if (largos[i] * tam > disponible) return null;
      if (!usado || (usado + espacio + largos[i]) * tam > disponible) {
        lineas.push(palabras[i]);
        usado = largos[i];
      } else {
        lineas[lineas.length - 1] += " " + palabras[i];
        usado += espacio + largos[i];
      }
    }
    return lineas.length * tam * 1.12 <= alto * 0.96 ? { tam, lineas } : null;
  }
  // Mantener los tamaños habituales. Si no caben, reducir solo la letra
  // sin ampliar la caja ni sustituir la traducción por un icono.
  for (let tam = Math.floor(maximo * 2) / 2; tam >= 6; tam -= 0.5) {
    const ajuste = envolver(tam);
    if (ajuste) return ajuste;
  }
  const unaLinea = largos.reduce((s, l) => s + l + espacio, 0);
  let mejor = { tam: Math.min(maximo, disponible / unaLinea), lineas: [texto] };
  let superior = Math.min(maximo, 6);
  for (let i = 0; i < 9; i++) {
    const tam = (mejor.tam + superior) / 2;
    const ajuste = envolver(tam);
    if (ajuste) mejor = ajuste;
    else superior = tam;
  }
  return mejor;
}
