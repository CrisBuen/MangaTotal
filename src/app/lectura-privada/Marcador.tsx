"use client";

import { useEffect, useRef, useState } from "react";
import { abrirCapitulo, lectorAndroid } from "./lectorAndroid";
import type { ReaderPage } from "@/components/reader/types";
import CapituloLocal, { abrirArchivos } from "./CapituloLocal";
import { useOpcionesBiblioteca } from "@/components/library/MenuBiblioteca";
import { useActualizaciones } from "@/components/library/ActualizacionesBiblioteca";

type Capitulo = { numero: string; exclusivo: boolean; pagina?: number };
type Props = {
  id: string; base: string; cuenta: number; guardada: boolean; ultimo?: string;
  capitulos: Capitulo[]; continuar: boolean;
  cambiar: (accion: "agregar" | "quitar" | "avance", numero?: string, pagina?: number) => Promise<void>;
};

export default function Marcador({ id, base, cuenta, guardada, ultimo, capitulos, cambiar, continuar }: Props) {
  const { usuario } = useActualizaciones();
  const { opciones, favorito } = useOpcionesBiblioteca("lectura");
  const clave = "codearc-" + id;
  const estrella = opciones.favoritos.includes(clave);
  const [guardado, setGuardado] = useState(guardada);
  const [numero, setNumero] = useState(ultimo ?? capitulos.at(-1)?.numero);
  const [paginas, setPaginas] = useState(() => Object.fromEntries(capitulos.map(c => [c.numero, c.pagina])));
  const [valor, setValor] = useState(String(numero && paginas[numero] || 1));
  const [ocupado, setOcupado] = useState(false);
  const [archivos, mostrar] = useState<ReaderPage[]>([]);
  const [mensaje, setMensaje] = useState("");
  const pagina = Number(valor);
  const valido = Number.isInteger(pagina) && pagina >= 1 && pagina <= 9999;
  const [nativo, habilitar] = useState(false);
  const carga = useRef<AbortController | null>(null);
  const automatico = useRef(continuar);
  useEffect(() => {
    habilitar(!!lectorAndroid()?.abrir);
    return () => carga.current?.abort();
  }, []);
  async function leer() {
    const puente = lectorAndroid();
    if (!puente || !numero || !valido || usuario !== cuenta || carga.current) return;
    const control = new AbortController();
    carga.current = control;
    setOcupado(true);
    setMensaje("Preparando capítulo…");
    try {
      mostrar(await abrirCapitulo(puente, cuenta, id, numero, control.signal));
      setMensaje("");
    } catch (e) {
      setMensaje(e instanceof Error && e.message === "Cancelado" ? "" :
        "No se pudo abrir el capítulo completo. Revisá tu acceso en Code Arc o reintentá.");
    } finally {
      carga.current = null;
      setOcupado(false);
    }
  }
  useEffect(() => {
    if (!automatico.current || !nativo || usuario !== cuenta || !numero) return;
    automatico.current = false;
    void leer();
  }, [nativo, usuario, cuenta, numero]);
  const boton = "min-h-11 rounded-xl border border-line px-4 text-sm font-semibold disabled:opacity-50";

  async function ejecutar(accion: "agregar" | "quitar" | "avance" | "estrella") {
    setOcupado(true);
    setMensaje("");
    try {
      if (accion === "avance" && numero && valido) {
        await cambiar("avance", numero, pagina);
        setPaginas(prev => ({ ...prev, [numero]: pagina }));
        setMensaje("Guardado · Cap. " + numero + " · Pág. " + pagina);
      } else if (accion === "quitar") {
        await cambiar("quitar");
        setGuardado(false);
        if (estrella) favorito(clave);
      } else {
        if (!guardado && !(accion === "estrella" && estrella)) {
          await cambiar("agregar");
          setGuardado(true);
        }
        if (accion === "estrella") favorito(clave);
      }
    } catch {
      setMensaje("No se pudo guardar. Volvé a intentarlo.");
    } finally { setOcupado(false); }
  }

  if (archivos.length && numero && usuario === cuenta) return <div data-lector-local="">
    <CapituloLocal paginas={archivos} inicio={pagina} numero={numero} clave={clave + ":" + cuenta + ":" + numero}
      guardar={async n => {
        try {
          await cambiar("avance", numero, n);
          setPaginas(prev => ({ ...prev, [numero]: n }));
          setMensaje("Guardado · Cap. " + numero + " · Pág. " + n);
        } catch (err) { setMensaje("No se pudo guardar el avance."); throw err; }
      }}
      cerrar={n => { setValor(String(n)); mostrar([]); }} />
  </div>;
  return <>
    <div className="flex flex-wrap gap-2">
      <button className={boton} disabled={ocupado || usuario !== cuenta} onClick={() => ejecutar(guardado ? "quitar" : "agregar")}>
        {guardado ? "Quitar de biblioteca" : "+ Biblioteca"}
      </button>
      <button className={boton + " text-accent-ink"} disabled={ocupado || usuario !== cuenta} aria-pressed={estrella} onClick={() => ejecutar("estrella")}>
        {estrella ? "★ En favoritos" : "☆ Favoritos"}
      </button>
    </div>
    {numero ? <section id="marcador" className="space-y-4 rounded-2xl border border-line p-4">
      <h2 className="text-lg font-bold">{ultimo ? "Continuar leyendo" : "Empezar a leer"}</h2>
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-1 flex-col gap-1 text-sm">Capítulo
          <select className={boton + " bg-canvas"} value={numero} disabled={ocupado} onChange={e => {
            const n = e.target.value;
            setNumero(n); setValor(String(paginas[n] ?? 1)); setMensaje("");
          }}>
            {capitulos.map(c => <option key={c.numero} value={c.numero}>{c.numero}{c.exclusivo ? " · Exclusivo" : ""}{paginas[c.numero] ? " · Pág. " + paginas[c.numero] : ""}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">Página
          <input className={boton + " w-24 bg-canvas"} type="number" min="1" max="9999" disabled={ocupado} value={valor} onChange={e => { setValor(e.target.value); setMensaje(""); }} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        {nativo && <button disabled={ocupado || !valido || usuario !== cuenta} onClick={leer}
          className={boton + " w-full bg-violet-700 text-white"}>Leer en MangaTotal · Cap. {numero}</button>}
        <button className={boton} disabled={ocupado || !valido} onClick={() => ejecutar("avance")}>Guardar avance</button>
        {valido && !ocupado && <a href={base + "reader/" + id + "/" + numero + "/paginated/" + pagina}
          onClick={() => ejecutar("avance")} target="_blank" rel="noopener noreferrer"
          className={boton + " inline-flex items-center"}>Leer en Code Arc ↗</a>}
      </div>
      <label className={boton + " inline-flex cursor-pointer items-center text-accent-ink"}>
        Abrir CBZ, ZIP o imágenes del capítulo
        <input type="file" className="sr-only" multiple disabled={ocupado || !valido}
          accept=".cbz,.zip,image/jpeg,image/png,image/webp,image/avif" onChange={async e => {
            const lista = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (!lista.length) return;
            setOcupado(true);
            try { mostrar(await abrirArchivos(lista)); }
            catch { setMensaje("No se pudo abrir. Usá imágenes o un CBZ/ZIP sin contraseña de hasta 128 MB y 400 páginas."); }
            finally { setOcupado(false); }
          }} />
      </label>
      <p className="text-sm text-subtle">Los archivos se leen solo en este dispositivo. Se guarda el avance automáticamente. Para continuar, volvé a elegir el archivo del capítulo.</p>
      <p className="text-sm text-accent-ink" role="status">{mensaje}</p>
      <p className="text-sm text-subtle">Al abrir el lector externo se guarda la página elegida. Cuando termines, actualizá el marcador aquí. Code Arc gestiona la verificación y los capítulos exclusivos.</p>
    </section> : <p>{mensaje || "Sin capítulos disponibles."}</p>}
  </>;
}
