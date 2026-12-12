"use client";

import { useEffect, useState } from "react";
import { ajustesMovil, guardarAjustesMovil, type AjustesMovil } from "@/lib/rendimientoAndroid";
import { ajustarPortadas, bytesPortadas, cancelarPortadas } from "@/lib/cachePortadas";
import { Surface } from "@/components/ui/Surface";

export function AjustesRendimiento() {
  const [config, setConfig] = useState(ajustesMovil);
  const [bytes, setBytes] = useState<number>();
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");
  useEffect(() => {
    void bytesPortadas().then(setBytes).catch(() => setAviso("El almacenamiento local no está disponible."));
  }, []);

  async function aplicar(datos: AjustesMovil, limpiar = false) {
    setOcupado(true);
    setAviso("");
    try {
      guardarAjustesMovil(datos);
      setConfig(datos);
      if (limpiar || datos.limite === 0) cancelarPortadas();
      await ajustarPortadas(undefined, limpiar);
      setBytes(await bytesPortadas());
      if (limpiar) setAviso("Caché de carátulas vaciada.");
    } catch {
      setAviso("No se pudo actualizar el almacenamiento local.");
    } finally {
      setOcupado(false);
    }
  }

  return <section>
    <h2 className="mb-5 font-display text-2xl font-bold">Rendimiento en este dispositivo</h2>
    <Surface className="space-y-4 p-5">
      <label className="flex flex-wrap items-center justify-between gap-3 text-sm font-bold">
        Caché de carátulas y miniaturas
        <select className="min-h-11 rounded-md border border-line bg-panel px-3" disabled={ocupado}
          value={config.limite} onChange={e => void aplicar({ ...config, limite: Number(e.target.value) as AjustesMovil["limite"] })}>
          <option value={0}>Desactivada</option>
          <option value={250}>250 MB</option>
          <option value={500}>500 MB</option>
        </select>
      </label>
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="text-subtle">{bytes === undefined ? "Calculando…" : (bytes / 1048576).toFixed(1) + " MB usados"}</span>
        <button type="button" disabled={ocupado || !bytes} className="min-h-11 font-semibold text-accent-ink disabled:opacity-50"
          onClick={() => void aplicar(config, true)}>Vaciar caché</button>
      </div>
      <label className="flex items-center justify-between gap-4 border-t border-line pt-4">
        <span><strong className="text-sm">Preparar el siguiente capítulo</strong>
          <span className="mt-1 block text-sm text-subtle">Al llegar al 85 % en fuentes compatibles. Puede usar datos móviles. Se pausa con señal lenta o ahorro de datos.</span>
        </span>
        <input type="checkbox" className="h-5 w-5 shrink-0 accent-[var(--accent)]" disabled={ocupado}
          checked={config.siguiente} onChange={e => void aplicar({ ...config, siguiente: e.target.checked })} />
      </label>
      {aviso && <p role="status" className="text-sm text-subtle">{aviso}</p>}
    </Surface>
  </section>;
}
