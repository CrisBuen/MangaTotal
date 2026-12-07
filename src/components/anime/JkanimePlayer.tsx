"use client";

import Hls from "hls.js";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FuenteAnimeExterna } from "@/lib/animeExternos";
import { navegarAtrasInteligente, registrarFlusherProgreso } from "@/lib/navegacionEstado";
import {
  activarReproductorHorizontalAndroid,
  activarPantallaCompleta,
  enAppAndroid,
  pantallaCompletaEsTotal,
  salirReproductorHorizontalAndroid,
  salirPantallaCompleta,
} from "@/lib/pantalla";

interface Fuente {
  id: string;
  label: string;
  kind: "hls" | "mp4" | "embed";
  unavailable?: boolean;
}

interface CalidadHentaitv {
  id: number;
  label: string;
}

interface SubtituloHentaitv {
  id: string;
  label: string;
  lang: string;
  url: string;
}

interface Reproduccion {
  guest?: boolean;
  external_id: string;
  slug: string;
  series_title: string;
  cover_url: string | null;
  total_episodes: number | null;
  episode_id: string;
  episode_number: string;
  episode_title: string;
  poster_url: string | null;
  sources: Fuente[];
  selected_source: string;
  aviso?: string | null;
  url_original?: string;
  playback:
    | { kind: "hls"; url: string }
    | { kind: "mp4"; url: string }
    | { kind: "embed"; url: string };
}

const OCULTAR_CONTROLES_MS = 5000;
const GUARDAR_CADA_SEGUNDOS = 10;
const ESPERA_INICIAL_VIDEO_MS = 10_000;
const PRIORIDAD_FAILOVER_EMBED = [
  "voe",
  "streamwish",
  "mega",
  "mp4upload",
  "mixdrop",
  "streamtape",
  "filemoon",
  "vidhide",
  "doodstream",
];

function siguienteFuenteAlternativa(
  sources: Fuente[],
  fallidas: Set<string>
): Fuente | null {
  // Mediafire abre una página de descarga y no un reproductor embebido,
  // así que se excluye del cambio automático (sigue disponible al clic manual).
  const disponibles = sources.filter(
    (item) => !fallidas.has(item.id) && item.label.trim().toLowerCase() !== "mediafire"
  );
  if (disponibles.length === 0) return null;

  const siguienteNativa = disponibles.find((item) => item.kind !== "embed");
  if (siguienteNativa) return siguienteNativa;

  const embeds = disponibles.filter((item) => item.kind === "embed");
  if (embeds.length > 0) {
    embeds.sort((a, b) => {
      const ia = PRIORIDAD_FAILOVER_EMBED.indexOf(a.label.trim().toLowerCase());
      const ib = PRIORIDAD_FAILOVER_EMBED.indexOf(b.label.trim().toLowerCase());
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
    return embeds[0];
  }
  return disponibles[0];
}

function reloj(segundos: number): string {
  if (!Number.isFinite(segundos) || segundos < 0) return "0:00";
  const total = Math.floor(segundos);
  const horas = Math.floor(total / 3600);
  const minutos = Math.floor((total % 3600) / 60);
  const resto = total % 60;
  return horas > 0
    ? `${horas}:${String(minutos).padStart(2, "0")}:${String(resto).padStart(2, "0")}`
    : `${minutos}:${String(resto).padStart(2, "0")}`;
}

function pistaSubtituloHentaitvPermitida(url: string): boolean {
  try {
    const pista = new URL(url);
    return (
      pista.protocol === "https:" &&
      pista.hostname === "octopusmanifest.org" &&
      !pista.port &&
      !pista.username &&
      !pista.password &&
      pista.pathname.toLowerCase().endsWith(".vtt")
    );
  } catch {
    return false;
  }
}

interface CueSubtitulo {
  start: number;
  end: number;
  text: string;
}

function parseVttTime(str: string): number {
  const s = str.replace(",", ".");
  const parts = s.split(":");
  if (parts.length === 3) {
    return parseFloat(parts[0]) * 3600 + parseFloat(parts[1]) * 60 + parseFloat(parts[2]);
  }
  if (parts.length === 2) {
    return parseFloat(parts[0]) * 60 + parseFloat(parts[1]);
  }
  return parseFloat(s) || 0;
}

function parseWebVTT(vttText: string): CueSubtitulo[] {
  const lines = vttText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const cues: CueSubtitulo[] = [];
  let i = 0;
  while (i < lines.length) {
    const timeLine = lines[i];
    const match = timeLine.match(/((?:\d+:)?\d+:\d+(?:\.\d+)?)\s*-->\s*((?:\d+:)?\d+:\d+(?:\.\d+)?)/);
    if (match) {
      const start = parseVttTime(match[1]);
      const end = parseVttTime(match[2]);
      i++;
      const textLines: string[] = [];
      while (i < lines.length && lines[i].trim() !== "") {
        textLines.push(lines[i].trim());
        i++;
      }
      if (textLines.length > 0) {
        cues.push({
          start,
          end,
          text: textLines.join("\n").replace(/<[^>]+>/g, ""),
        });
      }
    } else {
      i++;
    }
  }
  return cues;
}

function soporteVp9Hentaitv(): boolean {
  return (
    typeof MediaSource !== "undefined" &&
    MediaSource.isTypeSupported(
      'video/mp4; codecs="vp09.00.41.08.00.01.01.01.00,mp4a.40.2"'
    )
  );
}

function manifestHentaitvParaDispositivo(url: string): string {
  if (!soporteVp9Hentaitv()) return url;
  const manifest = new URL(url, window.location.origin);
  manifest.searchParams.set("codec", "vp9");
  return `${manifest.pathname}${manifest.search}${manifest.hash}`;
}

interface ReproductorAnimeExternoProps {
  slug: string;
  episode: string;
  source: FuenteAnimeExterna;
  sourceName: string;
}

export function ReproductorAnimeExterno({
  slug,
  episode,
  source,
  sourceName,
}: ReproductorAnimeExternoProps) {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const dataRef = useRef<Reproduccion | null>(null);
  const currentRef = useRef(0);
  const durationRef = useRef(0);
  const lastSavedRef = useRef(0);
  const progresoListoRef = useRef(false);
  const cargaRef = useRef(0);
  const fuentesFallidasRef = useRef<Set<string>>(new Set());
  const seleccionManualRef = useRef(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastUiUpdateRef = useRef(0);

  const [data, setData] = useState<Reproduccion | null>(null);
  const [loading, setLoading] = useState(true);
  const [mediaReady, setMediaReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [avisoFuente, setAvisoFuente] = useState<string | null>(null);
  const [startPosition, setStartPosition] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [sourcesVisible, setSourcesVisible] = useState(false);
  const [calidadesHentaitv, setCalidadesHentaitv] = useState<CalidadHentaitv[]>([]);
  const [calidadHentaitv, setCalidadHentaitv] = useState(-1);
  const [subtitulosHentaitv, setSubtitulosHentaitv] = useState<SubtituloHentaitv[]>([]);
  const [subtituloHentaitv, setSubtituloHentaitv] = useState("off");
  const [ajustesHentaitvVisible, setAjustesHentaitvVisible] = useState(false);
  const [cueActiva, setCueActiva] = useState("");
  const cuesHentaitvRef = useRef<CueSubtitulo[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [androidPlayer, setAndroidPlayer] = useState(false);

  const guardarProgreso = useCallback((position: number, total: number, apertura = false): Promise<void> => {
    const info = dataRef.current;
    // load()/destroy() también emiten pause y timeupdate en cero. Hasta
    // restaurar el reloj no deben reemplazar el progreso que vino de la API.
    if (!info || info.guest || (!progresoListoRef.current && !apertura)) return Promise.resolve();
    const pos = Math.max(0, Math.round(position));
    const dur = Math.max(0, Math.round(total));
    lastSavedRef.current = pos;
    return fetch("/api/anime/externo/progreso", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source,
        external_id: info.external_id,
        slug: info.slug,
        title: info.series_title,
        cover_url: info.cover_url,
        total_episodes: info.total_episodes,
        episode_id: info.episode_id,
        episode_number: info.episode_number,
        episode_title: info.episode_title,
        position_seconds: pos,
        duration_seconds: dur,
      }),
      keepalive: true,
    })
      .then(() => undefined)
      .catch(() => undefined);
  }, [source]);

  const cargar = useCallback(
    async (sourceId?: string, positionOverride?: number, manual = false) => {
      const carga = ++cargaRef.current;
      seleccionManualRef.current = manual;
      guardarProgreso(currentRef.current, durationRef.current);
      progresoListoRef.current = false;
      videoRef.current?.pause();
      setLoading(true);
      setMediaReady(false);
      setError(null);
      setCalidadesHentaitv([]);
      setCalidadHentaitv(-1);
      setSubtitulosHentaitv([]);
      setSubtituloHentaitv("off");
      setAjustesHentaitvVisible(false);
      setCueActiva("");
      cuesHentaitvRef.current = [];
      try {
        const params = new URLSearchParams();
        if (sourceId) params.set("source", sourceId);
        const suffix = params.size ? `?${params}` : "";
        const res = await fetch(
          `/api/anime/${source}/${encodeURIComponent(slug)}/${encodeURIComponent(episode)}${suffix}`,
          { cache: "no-store" }
        );
        const next = await res.json();
        if (carga !== cargaRef.current) return;
        if (!res.ok) throw new Error(next?.error ?? "No se pudo cargar el episodio");

        let inicio = Math.max(0, positionOverride ?? 0);
        let registrarApertura = false;
        if (positionOverride === undefined && next.guest !== true) {
          const progressParams = new URLSearchParams({
            source,
            id: next.external_id,
            episode_id: next.episode_id,
          });
          const progressRes = await fetch(
            `/api/anime/externo/progreso?${progressParams}`,
            { cache: "no-store" }
          );
          if (!progressRes.ok) throw new Error("No se pudo recuperar el minuto guardado. Reintentá para conservar tu progreso.");
          const progress = await progressRes.json();
          const posicionGuardada = Math.max(0, Number(progress.position_seconds) || 0);
          const duracionGuardada = Math.max(0, Number(progress.duration_seconds) || 0);
          inicio = progress.completed ? 0 : posicionGuardada;
          registrarApertura =
            !progress.completed && posicionGuardada === 0 && duracionGuardada === 0;
        }
        if (carga !== cargaRef.current) return;

        dataRef.current = next as Reproduccion;
        currentRef.current = inicio;
        durationRef.current = 0;
        lastSavedRef.current = inicio;
        setStartPosition(inicio);
        setCurrentTime(inicio);
        setData(next as Reproduccion);
        // Crea el historial apenas se abre el episodio. Así también queda
        // registrado si la persona sale antes del primer guardado periódico.
        if (registrarApertura) guardarProgreso(0, 0, true);
        if (next.playback.kind === "embed") setMediaReady(false);
      } catch (err) {
        if (carga === cargaRef.current) setError(err instanceof Error ? err.message : "No se pudo cargar el episodio");
      } finally {
        if (carga === cargaRef.current) setLoading(false);
      }
    },
    [episode, guardarProgreso, slug, source]
  );

  useEffect(() => {
    fuentesFallidasRef.current.clear();
    setAvisoFuente(null);
    void cargar();
    return () => { cargaRef.current += 1; };
  }, [cargar]);

  useEffect(() => {
    if (!avisoFuente) return;
    const timer = setTimeout(() => setAvisoFuente(null), 7000);
    return () => clearTimeout(timer);
  }, [avisoFuente]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !data || data.playback.kind === "embed") return;

    progresoListoRef.current = false;
    hlsRef.current?.destroy();
    hlsRef.current = null;
    video.pause();
    video.removeAttribute("src");
    video.load();
    setMediaReady(false);
    setPlaying(false);
    const carga = cargaRef.current;

    let falloProcesado = false;
    const manejarFalloAntesDeIniciar = (mensaje: string, bloqueoRed = false) => {
      if (carga !== cargaRef.current || falloProcesado) return;
      falloProcesado = true;
      terminarEspera();

      const actual = data.sources.find((item) => item.id === data.selected_source);
      const actualLabel = actual?.label ?? data.selected_source;
      const esDesuOMagi =
        source === "jkanime" && /^(desu|magi)$/i.test(actualLabel.trim());

      // Si el usuario no eligió manualmente esta fuente (carga inicial o cambio
      // automático) y el CDN falla/se bloquea antes de iniciar, probamos directo
      // otro servidor. Cuando falla Desu, descartamos también Magi porque ambos
      // comparten el mismo host (nika.playmudos.com) en lugar de esperar doble timeout.
      if (!progresoListoRef.current && source !== "hentaitv" && data.sources.length > 1) {
        fuentesFallidasRef.current.add(data.selected_source);
        if (esDesuOMagi) {
          for (const item of data.sources) {
            if (/^(desu|magi)$/i.test(item.label.trim())) {
              fuentesFallidasRef.current.add(item.id);
            }
          }
        }

        if (!seleccionManualRef.current) {
          const siguiente = siguienteFuenteAlternativa(data.sources, fuentesFallidasRef.current);
          if (siguiente) {
            const etiquetaFallida = esDesuOMagi ? "Desu/Magi" : actualLabel;
            setAvisoFuente(
              bloqueoRed
                ? `${etiquetaFallida} está bloqueado en tu red. Cambiando a ${siguiente.label}…`
                : `${etiquetaFallida} no respondió. Cambiando a ${siguiente.label}…`
            );
            void cargar(siguiente.id, currentRef.current, false);
            return;
          }
        }
      }

      if (esDesuOMagi && bloqueoRed) {
        setError(
          `${actualLabel} está bloqueado en tu red (tu operador bloquea nika.playmudos.com). Probá VOE, Streamwish o Mega.`
        );
      } else {
        setError(mensaje);
      }
      setControlsVisible(true);
    };

    let espera: ReturnType<typeof setTimeout> | null = setTimeout(() => {
      manejarFalloAntesDeIniciar(
        "El reproductor no pudo abrir el video a tiempo. Código: media-timeout."
      );
    }, ESPERA_INICIAL_VIDEO_MS);

    const terminarEspera = () => {
      if (!espera) return;
      clearTimeout(espera);
      espera = null;
    };

    let inicioAplicado = false;
    const iniciar = () => {
      if (carga !== cargaRef.current || inicioAplicado || video.readyState < 1 || !Number.isFinite(video.duration) || video.duration <= 0) return;
      const objetivo = Math.min(startPosition, Math.max(0, video.duration - 1));
      if (video.seeking) return;
      if (Math.abs(video.currentTime - objetivo) > 0.5) {
        try {
          video.currentTime = objetivo;
        } catch {
          // Algunos WebView aún no admiten seek al recibir los metadatos.
          // canplay/durationchange vuelven a intentarlo sin perder el marcador.
          return;
        }
        if (video.seeking || Math.abs(video.currentTime - objetivo) > 0.5) return;
      }
      inicioAplicado = true;
      progresoListoRef.current = true;
      terminarEspera();
      currentRef.current = video.currentTime;
      durationRef.current = video.duration;
      setCurrentTime(video.currentTime);
      setDuration(video.duration);
      setMediaReady(true);
      void video.play().catch(() => setControlsVisible(true));
    };
    const errorNativo = () => {
      manejarFalloAntesDeIniciar("El dispositivo rechazó el video. Código: media-error.");
    };

    // MANIFEST_PARSED puede llegar con duration=NaN/0: no significa que el
    // video esté listo para saltar al minuto guardado. Restaurar una sola vez
    // con metadatos reales, y esperar seeked antes de habilitar el guardado.
    video.addEventListener("loadedmetadata", iniciar);
    video.addEventListener("durationchange", iniciar);
    video.addEventListener("canplay", iniciar);
    video.addEventListener("seeked", iniciar);
    if (data.playback.kind === "mp4") {
      video.src = data.playback.url;
      video.addEventListener("error", errorNativo, { once: true });
      video.load();
    } else if (Hls.isSupported()) {
      const hls = new Hls({
        // Se mantiene sin worker para que Tauri y Capacitor usen el mismo
        // contexto autenticado al pedir el manifiesto a MangaTotal.
        enableWorker: false,
        lowLatencyMode: false,
        startPosition,
        manifestLoadingTimeOut: 8_000,
        manifestLoadingMaxRetry: source === "jkanime" ? 0 : 1,
        levelLoadingTimeOut: 6_000,
        levelLoadingMaxRetry: source === "jkanime" ? 0 : 1,
        fragLoadingTimeOut: 6_000,
        fragLoadingMaxRetry: source === "jkanime" ? 0 : 1,
        ...(source === "jkanime"
          ? {
              fragLoadPolicy: {
                default: {
                  maxTimeToFirstByteMs: 6_000,
                  maxLoadTimeMs: 8_000,
                  timeoutRetry: { maxNumRetry: 1, retryDelayMs: 300, maxRetryDelayMs: 500 },
                  errorRetry: { maxNumRetry: 1, retryDelayMs: 300, maxRetryDelayMs: 500 },
                },
              },
              levelLoadPolicy: {
                default: {
                  maxTimeToFirstByteMs: 6_000,
                  maxLoadTimeMs: 8_000,
                  timeoutRetry: { maxNumRetry: 1, retryDelayMs: 300, maxRetryDelayMs: 500 },
                  errorRetry: { maxNumRetry: 1, retryDelayMs: 300, maxRetryDelayMs: 500 },
                },
              },
            }
          : {}),
        // HentaiTV publica muchas pistas VTT en el maestro, pero su reproductor
        // oficial las deja fuera del parser de hls.js. Hacer lo mismo evita que
        // una pista opcional inválida detenga un episodio que ya cargó bien.
        ...(source === "hentaitv"
          ? {
              enableWebVTT: false,
              enableIMSC1: false,
              enableCEA708Captions: false,
              renderTextTracksNatively: false,
            }
          : {}),
      });
      hlsRef.current = hls;
      hls.on(Hls.Events.MEDIA_ATTACHED, () => {
        const manifest =
          source === "hentaitv"
            ? manifestHentaitvParaDispositivo(data.playback.url)
            : data.playback.url;
        hls.loadSource(manifest);
      });
      hls.on(Hls.Events.MANIFEST_PARSED, (_event, manifestData) => {
        if (source === "hentaitv") {
          setCalidadesHentaitv(
            manifestData.levels.map((level, index) => ({
              id: index,
              label:
                level.height > 0
                  ? `${level.height}p`
                  : level.name || `${Math.round(level.bitrate / 1000)} kbps`,
            }))
          );
          const pistas = manifestData.subtitleTracks
            .filter((track) => pistaSubtituloHentaitvPermitida(track.url))
            .map((track, index) => ({
              id: String(index),
              label: track.name || track.lang || `Subtítulo ${index + 1}`,
              lang: track.lang || "und",
              url: track.url,
            }));
          setSubtitulosHentaitv(pistas);

          const pistaEsp = pistas.find(
            (p) =>
              p.lang.toLowerCase().startsWith("es") ||
              p.label.toLowerCase().includes("spanish") ||
              p.label.toLowerCase().includes("español")
          );
          if (pistaEsp) {
            void activarSubtituloHentaitv(pistaEsp.id, pistas);
          }
        }
      });
      hls.on(Hls.Events.ERROR, (_event, details) => {
        const esSubtituloOpcionalHentaitv =
          source === "hentaitv" &&
          details.details === "levelParsingError" &&
          (details.parent === "subtitle" ||
            Boolean(details.url && /\.(?:vtt|srt|ass)(?:[?#]|$)/i.test(details.url)));
        if (esSubtituloOpcionalHentaitv) return;

        // Cuando un operador de internet bloquea nika.playmudos.com con certificado
        // de portal cautivo, el navegador aborta en ~100ms con HTTP status 0.
        // Cambiamos de inmediato en vez de agotar el timeout de 10 segundos.
        const bloqueoRed =
          details.type === Hls.ErrorTypes.NETWORK_ERROR &&
          (!details.response || !details.response.code || details.response.code === 0);
        if (details.fatal || (!progresoListoRef.current && source === "jkanime" && bloqueoRed)) {
          manejarFalloAntesDeIniciar(
            `Esta fuente dejó de responder. Código: ${details.details || details.type}.`,
            bloqueoRed
          );
        }
      });
      hls.attachMedia(video);
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      // Safari/iOS no siempre tiene MediaSource, pero sí HLS nativo real.
      // Chromium y WebView2 pueden responder "maybe" y fallar al reproducir,
      // por eso esta comprobación debe quedar después de hls.js.
      video.src = data.playback.url;
      video.addEventListener("error", errorNativo, { once: true });
    } else {
      manejarFalloAntesDeIniciar("Este dispositivo no admite reproducción HLS.");
    }

    return () => {
      // Guardar antes de desmontar; los eventos del vaciado posterior ya no
      // deben convertir el último minuto visto en un cero.
      guardarProgreso(currentRef.current, durationRef.current);
      progresoListoRef.current = false;
      terminarEspera();
      video.removeEventListener("loadedmetadata", iniciar);
      video.removeEventListener("durationchange", iniciar);
      video.removeEventListener("canplay", iniciar);
      video.removeEventListener("seeked", iniciar);
      video.removeEventListener("error", errorNativo);
      hlsRef.current?.destroy();
      hlsRef.current = null;
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [cargar, data, guardarProgreso, source, startPosition]);

  // Para reproductores embebidos (iframes en sandbox), registramos el tiempo
  // transcurrido mientras la pestaña está visible y sincronizamos periódicamente
  // para conservar los minutos exactos y el historial al igual que en HLS.
  useEffect(() => {
    if (!data || data.playback.kind !== "embed" || !mediaReady) return;
    progresoListoRef.current = true;
    const duracionEstimada = durationRef.current > 0 ? durationRef.current : 24 * 60;
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      currentRef.current += 1;
      setCurrentTime(currentRef.current);
      if (currentRef.current % GUARDAR_CADA_SEGUNDOS === 0) {
        guardarProgreso(currentRef.current, duracionEstimada);
      }
    }, 1000);
    return () => {
      clearInterval(timer);
      guardarProgreso(currentRef.current, duracionEstimada);
    };
  }, [data, mediaReady, guardarProgreso]);



  useEffect(() => {
    const nativa = pantallaCompletaEsTotal();
    const android = enAppAndroid();
    setNativeFullscreen(nativa);
    setAndroidPlayer(android);
    if (nativa) {
      if (android) void activarReproductorHorizontalAndroid();
      else void activarPantallaCompleta();
      setIsFullscreen(true);
    } else {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }

    const cambio = () => {
      if (!nativa) setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", cambio);
    return () => {
      document.removeEventListener("fullscreenchange", cambio);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (android) void salirReproductorHorizontalAndroid();
      else void salirPantallaCompleta();
    };
  }, []);

  useEffect(() => {
    const flush = () => {
      void guardarProgreso(currentRef.current, durationRef.current);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    const quitarFlusher = registrarFlusherProgreso(flush);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      quitarFlusher();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [guardarProgreso]);

  const mostrarControles = useCallback(() => {
    if (androidPlayer) setSourcesVisible(false);
    setControlsVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(
      () => setControlsVisible(false),
      OCULTAR_CONTROLES_MS
    );
  }, [androidPlayer]);

  /** En Android el selector es una capa propia: no vuelve a abrir controles. */
  const mostrarFuentesAndroid = useCallback(() => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    setControlsVisible(false);
    setSourcesVisible(true);
  }, []);

  const alternarControles = () => {
    if (androidPlayer && sourcesVisible) {
      mostrarControles();
      return;
    }
    if (controlsVisible) {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      setControlsVisible(false);
    } else {
      mostrarControles();
    }
  };

  const alternarPlay = () => {
    const video = videoRef.current;
    if (!video || !progresoListoRef.current) return;
    if (video.paused) void video.play().catch(() => {});
    else video.pause();
    mostrarControles();
  };

  const cambiarFuente = async (nextSource: Fuente) => {
    if (!data) return;
    if (nextSource.id === data.selected_source) {
      if (androidPlayer) setSourcesVisible(false);
      return;
    }
    fuentesFallidasRef.current.delete(nextSource.id);
    setAvisoFuente(null);
    const position = currentRef.current;
    guardarProgreso(position, durationRef.current);
    if (androidPlayer) setSourcesVisible(false);
    await cargar(nextSource.id, position, true);
    if (androidPlayer) {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      setControlsVisible(false);
    } else {
      mostrarControles();
    }
  };

  const cambiarTiempo = (value: number) => {
    const video = videoRef.current;
    if (!video || !progresoListoRef.current) return;
    video.currentTime = value;
    currentRef.current = value;
    setCurrentTime(value);
    if (cuesHentaitvRef.current.length > 0) {
      const activas = cuesHentaitvRef.current.filter(
        (c) => c.start <= value && value <= c.end
      );
      setCueActiva(activas.length > 0 ? activas.map((c) => c.text).join("\n") : "");
    }
    mostrarControles();
  };

  const cambiarVolumen = (value: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = value;
    video.muted = value === 0;
    setVolume(value);
    setMuted(value === 0);
  };

  const cambiarCalidadHentaitv = (value: number) => {
    const hls = hlsRef.current;
    if (!hls || source !== "hentaitv") return;
    hls.currentLevel = value;
    setCalidadHentaitv(value);
    mostrarControles();
  };

  const activarSubtituloHentaitv = useCallback(
    async (id: string, lista = subtitulosHentaitv) => {
      setSubtituloHentaitv(id);
      if (id === "off") {
        cuesHentaitvRef.current = [];
        setCueActiva("");
        return;
      }
      const sub = lista.find((s) => s.id === id);
      if (!sub) return;
      try {
        // Pedir vía proxy seguro para evitar bloqueo CORS y desfase en Android WebView
        let res = await fetch(`/api/anime/hentaitv/subtitulo?url=${encodeURIComponent(sub.url)}`);
        if (!res.ok) {
          res = await fetch(sub.url);
        }
        if (res.ok) {
          const text = await res.text();
          const cues = parseWebVTT(text);
          cuesHentaitvRef.current = cues;
          const pos = currentRef.current;
          const activas = cues.filter((c) => c.start <= pos && pos <= c.end);
          setCueActiva(activas.length > 0 ? activas.map((c) => c.text).join("\n") : "");
        }
      } catch {
        cuesHentaitvRef.current = [];
        setCueActiva("");
      }
    },
    [subtitulosHentaitv]
  );

  const cambiarSubtituloHentaitv = (value: string) => {
    if (source !== "hentaitv") return;
    void activarSubtituloHentaitv(value);
    mostrarControles();
  };

  const alternarMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
    mostrarControles();
  };

  const alternarFullscreen = async () => {
    if (androidPlayer) {
      if (isFullscreen) await salirReproductorHorizontalAndroid();
      else await activarReproductorHorizontalAndroid();
    } else if (isFullscreen) await salirPantallaCompleta();
    else await activarPantallaCompleta();
    if (nativeFullscreen) setIsFullscreen((value) => !value);
    mostrarControles();
  };

  const volver = async () => {
    await Promise.race([
      guardarProgreso(currentRef.current, durationRef.current),
      new Promise<void>((resolve) => setTimeout(resolve, 600)),
    ]);
    if (androidPlayer) await salirReproductorHorizontalAndroid();
    else await salirPantallaCompleta();
    navegarAtrasInteligente(router, `/explorar/${source}/${slug}`, { evitarLector: true });
  };

  const esNativo = data?.playback.kind === "hls" || data?.playback.kind === "mp4";
  const esEmbed = data?.playback.kind === "embed";

  const marcarVistoYSalir = async () => {
    await Promise.race([
      guardarProgreso(24 * 60, 24 * 60),
      new Promise<void>((resolve) => setTimeout(resolve, 600)),
    ]);
    if (androidPlayer) await salirReproductorHorizontalAndroid();
    else await salirPantallaCompleta();
    navegarAtrasInteligente(router, `/explorar/${source}/${slug}`, { evitarLector: true });
  };

  if (esEmbed && data) {
    return (
      <div
        className={`fixed inset-0 z-[100] flex h-[100dvh] w-[100dvw] flex-col overflow-hidden bg-black text-white ${
          androidPlayer ? "android-anime-horizontal" : ""
        }`}
        data-od-id={`${source}-native-player`}
      >
        {/* En reproductores embebidos las barras van fuera del iframe (flex-col)
            para no tapar los botones de play, volumen o pantalla completa del
            servidor externo y mantener el selector de fuentes visible también en Android. */}
        <div
          className="relative z-40 shrink-0 border-b border-white/10 bg-black/95 px-3 pb-2 sm:px-6"
          style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={volver}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/20 bg-black/45 text-lg hover:border-line-strong"
              aria-label="Volver a episodios"
            >
              ←
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-sm font-bold sm:text-lg">
                {data.series_title}
              </p>
              <p className="truncate font-mono text-[11px] tracking-[0.06em] text-white/65">
                {`Episodio ${data.episode_number} · ${data.sources.find((s) => s.id === data.selected_source)?.label ?? "Fuente"}`}
              </p>
            </div>
            <button
              type="button"
              onClick={alternarFullscreen}
              className="min-h-10 rounded-md border border-white/20 bg-black/45 px-3 font-mono text-[11px] font-bold tracking-[0.1em] hover:border-line-strong"
            >
              {isFullscreen ? "Salir" : "Pantalla completa"}
            </button>
          </div>
        </div>

        <div className="relative min-h-0 flex-1 w-full bg-black">
          {/* Omitimos el atributo sandbox porque proveedores como VOE
              (loritrainingstate.com/blocked) y VidHide (morencius.com/sandboxed.html)
              rechazan cualquier iframe con sandbox; los reproductores son provistos
              directamente por cada fuente externa sin pasar video por Vercel ni R2. */}
          <iframe
            key={data.playback.url}
            src={data.playback.url}
            title={`${data.selected_source} · ${data.episode_title}`}
            className="h-full w-full border-0"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            referrerPolicy="no-referrer"
            allowFullScreen
            onLoad={() => setMediaReady(true)}
          />

          {(loading || !mediaReady) && !error && (
            <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center bg-black/55">
              <div className="text-center">
                <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-white/25 border-t-accent" />
                <p className="mt-4 font-mono text-[11px] font-bold tracking-[0.16em] text-white/70">
                  Preparando episodio
                </p>
              </div>
            </div>
          )}
        </div>

        <div
          className="relative z-40 shrink-0 border-t border-white/10 bg-black/95 px-3 pt-2 sm:px-6"
          style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}
        >
          {(avisoFuente || data.aviso) && !error && (
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-accent/40 bg-accent/15 px-3 py-1.5 font-mono text-[11px] text-white/90">
              <span>{data.aviso || avisoFuente}</span>
              {data.aviso && data.url_original && (
                <a
                  href={data.url_original}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 font-bold text-accent underline"
                >
                  Abrir en {sourceName} ↗
                </a>
              )}
            </div>
          )}

          {error && (
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-400/35 bg-red-950/75 px-3 py-2 text-xs sm:text-sm">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => {
                  const mismoEpisodio = data.slug === slug && data.episode_number === episode;
                  void cargar(mismoEpisodio ? data.selected_source : undefined, mismoEpisodio ? currentRef.current : undefined, false);
                }}
                className="font-mono text-[11px] font-bold text-white underline"
              >
                Reintentar
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <span className="font-mono text-[11px] tabular-nums text-white/75">
              Tiempo en reproducción: {reloj(currentTime)}
            </span>
            <button
              type="button"
              onClick={() => void marcarVistoYSalir()}
              className="rounded border border-white/20 bg-white/10 px-2.5 py-1 font-mono text-[11px] font-bold text-white/90 hover:border-line-strong hover:bg-white/20"
              title="Marcar este episodio como terminado"
            >
              ✓ Marcar visto
            </button>
          </div>

          {source !== "hentaitv" && data.sources.length > 1 && (
            <div className="mt-2 border-t border-white/10 pt-2">
              <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <span className="shrink-0 font-mono text-[11px] font-bold tracking-[0.06em] text-white/45">
                  Fuentes
                </span>
                {data.sources.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void cambiarFuente(item)}
                    title={item.unavailable ? "Este servidor no respondió o restringe su inserción" : undefined}
                    className={`min-h-9 shrink-0 rounded-md border px-3.5 font-mono text-[11px] font-bold tracking-[0.08em] transition ${
                      item.id === data.selected_source
                        ? "border-accent bg-accent text-black"
                        : item.unavailable
                          ? "border-white/10 bg-white/[0.03] text-white/45 hover:border-white/25 hover:text-white/80"
                          : "border-white/20 bg-white/5 text-white hover:border-line-strong"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <p className="mt-1 font-mono text-[10px] tracking-[0.08em] text-white/40">
            Reproducción provista por {sourceName} · MangaTotal no aloja el video
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`fixed inset-0 z-[100] h-[100dvh] w-[100dvw] overflow-hidden bg-black text-white ${
        androidPlayer ? "android-anime-horizontal" : ""
      }`}
      onPointerMove={(event) => {
        // Mover el mouse nunca abre las capas. Si el usuario ya las abrió con
        // un clic, el movimiento solo renueva sus cinco segundos de actividad.
        if (controlsVisible && event.pointerType === "mouse") mostrarControles();
      }}
      data-od-id={`${source}-native-player`}
    >
      {data?.poster_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={data.poster_url}
          alt=""
          className="absolute inset-0 h-full w-full scale-105 object-cover opacity-25 blur-2xl"
          referrerPolicy="no-referrer"
        />
      )}

      <div className="absolute inset-0 flex items-center justify-center bg-black">
        {esNativo && (
          <video
            ref={videoRef}
            className="h-full w-full object-contain"
            poster={data.poster_url ?? undefined}
            crossOrigin={source === "hentaitv" ? "anonymous" : undefined}
            playsInline
            preload="auto"
            onClick={alternarControles}
            onPlay={() => {
              setPlaying(true);
              guardarProgreso(currentRef.current, durationRef.current);
              mostrarControles();
            }}
            onPause={() => {
              setPlaying(false);
              guardarProgreso(currentRef.current, durationRef.current);
              mostrarControles();
            }}
            onLoadedMetadata={(event) => {
              const total = event.currentTarget.duration;
              setDuration(Number.isFinite(total) ? total : 0);
              durationRef.current = Number.isFinite(total) ? total : 0;
            }}
            onTimeUpdate={(event) => {
              if (!progresoListoRef.current) return;
              const position = event.currentTarget.currentTime;
              const total = event.currentTarget.duration;
              currentRef.current = position;
              durationRef.current = Number.isFinite(total) ? total : 0;

              if (source === "hentaitv" && cuesHentaitvRef.current.length > 0) {
                const activas = cuesHentaitvRef.current.filter(
                  (c) => position >= c.start && position <= c.end
                );
                const texto = activas.length > 0 ? activas.map((c) => c.text).join("\n") : "";
                setCueActiva((prev) => (prev !== texto ? texto : prev));
              }

              const ahora = performance.now();
              // El WebView no necesita redibujar el reproductor cuatro veces
              // por segundo. Los refs conservan precisión para progreso/salida.
              if (!androidPlayer || ahora - lastUiUpdateRef.current >= 500) {
                lastUiUpdateRef.current = ahora;
                setCurrentTime(position);
                setDuration(durationRef.current);
              }
              if (Math.abs(position - lastSavedRef.current) >= GUARDAR_CADA_SEGUNDOS) {
                guardarProgreso(position, durationRef.current);
              }
            }}
            onEnded={() => {
              setPlaying(false);
              guardarProgreso(durationRef.current, durationRef.current);
              setControlsVisible(true);
            }}
          />
        )}

        {/* Subtítulos sincronizados con el audio/video sin desfase ni fallos de capas en Android y PC */}
        {source === "hentaitv" && cueActiva && (
          <div
            className={`pointer-events-none absolute inset-x-4 z-30 flex justify-center text-center transition-all duration-150 ${
              controlsVisible ? "bottom-24 sm:bottom-28" : "bottom-6 sm:bottom-10"
            }`}
          >
            <span
              className="inline-block max-w-2xl rounded-md bg-black/85 px-4 py-1.5 font-sans text-sm sm:text-base md:text-lg font-bold text-white shadow-2xl backdrop-blur-sm leading-snug tracking-wide border border-white/10"
              style={{
                textShadow: "0 2px 4px rgba(0,0,0,1), 0 0 4px rgba(0,0,0,1)",
                whiteSpace: "pre-line",
              }}
            >
              {cueActiva}
            </span>
          </div>
        )}
      </div>

      {(loading || !mediaReady) && !error && (
        <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center bg-black/55">
          <div className="text-center">
            <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-white/25 border-t-accent" />
            <p className="mt-4 font-mono text-[11px] font-bold tracking-[0.16em] text-white/70">
              Preparando episodio
            </p>
          </div>
        </div>
      )}

      {esNativo && controlsVisible && mediaReady && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            alternarPlay();
          }}
          className="absolute left-1/2 top-1/2 z-30 grid h-20 w-20 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-white/20 bg-black/70 text-3xl shadow-2xl transition-colors hover:bg-accent hover:text-black"
          aria-label={playing ? "Pausar" : "Reproducir"}
        >
          {playing ? "Ⅱ" : "▶"}
        </button>
      )}

      <div
        className={`absolute inset-x-0 top-0 z-40 bg-black/90 px-3 pb-4 transition-opacity sm:px-6 ${
          controlsVisible ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={volver}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-white/20 bg-black/45 text-xl  hover:border-line-strong"
            aria-label="Volver a episodios"
          >
            ←
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-base font-bold sm:text-xl">
              {data?.series_title ?? sourceName}
            </p>
            <p className="truncate font-mono text-[11px] tracking-[0.06em] text-white/65">
              {data ? `Episodio ${data.episode_number} · ${data.sources.find((s) => s.id === data.selected_source)?.label ?? "Fuente"}` : "Cargando"}
            </p>
          </div>
          <button
            type="button"
            onClick={alternarFullscreen}
            className="min-h-11 rounded-md border border-white/20 bg-black/45 px-3 font-mono text-[11px] font-bold tracking-[0.1em]  hover:border-line-strong"
          >
            {isFullscreen ? "Salir" : "Pantalla completa"}
          </button>
        </div>
      </div>

      <div
        className={`absolute inset-x-0 bottom-0 z-40 bg-black/90 transition-opacity ${
          androidPlayer ? "px-4 pt-10" : "px-3 pt-16 sm:px-6"
        } ${
          controlsVisible ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
        onClick={(event) => event.stopPropagation()}
      >
        {avisoFuente && !error && (
          <div className="mb-3 rounded-md border border-accent/40 bg-accent/15 px-4 py-2 font-mono text-[11px] text-white/90">
            {avisoFuente}
          </div>
        )}

        {error && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-400/35 bg-red-950/75 px-4 py-3 text-sm">
            <span>{error}</span>
            <div className="flex items-center gap-3">
              {source !== "hentaitv" && data && (() => {
                const alternativa = siguienteFuenteAlternativa(data.sources, fuentesFallidasRef.current);
                if (!alternativa || alternativa.id === data.selected_source) return null;
                return (
                  <button
                    type="button"
                    onClick={() => void cambiarFuente(alternativa)}
                    className="rounded bg-accent px-2.5 py-1 font-mono text-[11px] font-bold text-black"
                  >
                    Abrir {alternativa.label}
                  </button>
                );
              })()}
              <button
                type="button"
                onClick={() => {
                  const mismoEpisodio = data?.slug === slug && data?.episode_number === episode;
                  if (mismoEpisodio && data?.selected_source) {
                    fuentesFallidasRef.current.delete(data.selected_source);
                  }
                  void cargar(mismoEpisodio ? data?.selected_source : undefined, mismoEpisodio ? currentRef.current : undefined, false);
                }}
                className="font-mono text-[11px] font-bold text-white underline"
              >
                Reintentar
              </button>
            </div>
          </div>
        )}

        {esNativo && (
          <>
            <input
              type="range"
              min={0}
              max={Math.max(duration, 1)}
              step={0.1}
              value={Math.min(currentTime, Math.max(duration, 1))}
              onChange={(event) => cambiarTiempo(Number(event.target.value))}
              className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
              aria-label="Progreso del episodio"
            />
            <div className="mt-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {!androidPlayer && (
                  <>
                    <button
                      type="button"
                      onClick={alternarPlay}
                      className="grid h-11 w-11 place-items-center rounded-full border border-white/20 bg-white/10 text-lg hover:border-line-strong"
                      aria-label={playing ? "Pausar" : "Reproducir"}
                    >
                      {playing ? "Ⅱ" : "▶"}
                    </button>
                    <button
                      type="button"
                      onClick={alternarMute}
                      className="grid h-11 w-11 place-items-center rounded-full border border-white/20 bg-white/10 text-base hover:border-line-strong"
                      aria-label={muted ? "Activar sonido" : "Silenciar"}
                    >
                      {muted ? "×" : "♪"}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={muted ? 0 : volume}
                      onChange={(event) => cambiarVolumen(Number(event.target.value))}
                      className="hidden w-24 accent-[var(--accent)] sm:block"
                      aria-label="Volumen"
                    />
                  </>
                )}
                <span className="font-mono text-[11px] tabular-nums text-white/75">
                  {reloj(currentTime)} / {reloj(duration)}
                </span>
              </div>

              {source === "hentaitv" && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setAjustesHentaitvVisible((prev) => !prev);
                    }}
                    className={`grid h-8 w-8 sm:h-9 sm:w-9 place-items-center rounded-full border text-sm sm:text-base transition ${
                      ajustesHentaitvVisible
                        ? "border-accent bg-accent text-black font-bold"
                        : "border-white/25 bg-black/60 text-white/80 hover:border-line-strong hover:text-white"
                    }`}
                    title="Ajustes (calidad y subtítulos)"
                    aria-label="Ajustes de calidad y subtítulos"
                  >
                    ⚙
                  </button>

                  {ajustesHentaitvVisible && (
                    <div
                      className="absolute bottom-full right-0 mb-3 w-64 sm:w-72 rounded-xl border border-white/20 bg-black/95 p-4 shadow-2xl backdrop-blur-md z-50 animate-in fade-in zoom-in-95 duration-150"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-between pb-2 border-b border-white/10 mb-3">
                        <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-white">
                          Ajustes
                        </span>
                        <button
                          type="button"
                          onClick={() => setAjustesHentaitvVisible(false)}
                          className="text-white/60 hover:text-white text-xs px-1"
                          aria-label="Cerrar ajustes"
                        >
                          ✕
                        </button>
                      </div>

                      <div className="space-y-3">
                        <div>
                          <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-white/60">
                            Subtítulos
                          </label>
                          <select
                            value={subtituloHentaitv}
                            onChange={(event) => cambiarSubtituloHentaitv(event.target.value)}
                            className="h-9 w-full rounded-lg border border-white/20 bg-white/5 px-2.5 font-mono text-xs font-semibold text-white outline-none focus:border-accent"
                            aria-label="Subtítulos de HentaiTV"
                          >
                            <option value="off" className="bg-black text-white">Desactivados</option>
                            {subtitulosHentaitv.map((subtitulo) => (
                              <option key={subtitulo.id} value={subtitulo.id} className="bg-black text-white">
                                {subtitulo.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="mb-1 block font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-white/60">
                            Calidad
                          </label>
                          <select
                            value={calidadHentaitv}
                            onChange={(event) => cambiarCalidadHentaitv(Number(event.target.value))}
                            className="h-9 w-full rounded-lg border border-white/20 bg-white/5 px-2.5 font-mono text-xs font-semibold text-white outline-none focus:border-accent"
                            aria-label="Calidad de HentaiTV"
                          >
                            <option value={-1} className="bg-black text-white">Automática</option>
                            {calidadesHentaitv.map((calidad) => (
                              <option key={calidad.id} value={calidad.id} className="bg-black text-white">
                                {calidad.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        {!androidPlayer && source !== "hentaitv" && (data?.sources.length ?? 0) > 1 && (
          <div className="mt-3 border-t border-white/15 pt-3">
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <span className="shrink-0 font-mono text-[11px] font-bold tracking-[0.06em] text-white/45">
                Fuentes
              </span>
              {data?.sources.map((source) => (
                <button
                  key={source.id}
                  type="button"
                  onClick={() => void cambiarFuente(source)}
                  className={`min-h-10 shrink-0 rounded-md border px-4 font-mono text-[11px] font-bold tracking-[0.08em] transition ${
                    source.id === data.selected_source
                      ? "border-accent bg-accent text-black"
                      : "border-white/20 bg-white/5 text-white hover:border-line-strong"
                  }`}
                >
                  {source.label}
                </button>
              ))}
            </div>
            <p className="mt-2 font-mono text-[11px] tracking-[0.1em] text-white/40">
              Reproducción provista por {sourceName} · MangaTotal no aloja el video
            </p>
          </div>
        )}
      </div>

      {androidPlayer && sourcesVisible && source !== "hentaitv" && (data?.sources.length ?? 0) > 1 && (
        <div
          className="absolute inset-x-0 bottom-0 z-50 border-t border-white/20 bg-black/95 px-4 pt-5"
          style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
          onClick={(event) => event.stopPropagation()}
          data-od-id={`${source}-android-sources`}
        >
          <div className="flex items-center gap-2 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <span className="shrink-0 pr-1 font-mono text-[11px] font-bold tracking-[0.06em] text-white/55">
              Fuentes
            </span>
            {data?.sources.map((source) => (
              <button
                key={source.id}
                type="button"
                onClick={() => void cambiarFuente(source)}
                className={`min-h-11 shrink-0 rounded-md border px-4 font-mono text-[11px] font-bold tracking-[0.08em] transition ${
                  source.id === data.selected_source
                    ? "border-accent bg-accent text-black"
                    : "border-white/25 bg-white/5 text-white"
                }`}
              >
                {source.label}
              </button>
            ))}
          </div>
          <p className="font-mono text-[11px] tracking-[0.1em] text-white/40">
            Reproducción provista por {sourceName} · MangaTotal no aloja el video
          </p>
        </div>
      )}

      {!controlsVisible && !sourcesVisible && source !== "hentaitv" && (data?.sources.length ?? 0) > 1 && (
        <button
          type="button"
          onClick={androidPlayer ? mostrarFuentesAndroid : mostrarControles}
          className="absolute bottom-4 right-3 z-50 min-h-11 rounded-full border border-white/20 bg-black/35 px-4 font-mono text-[11px] font-bold tracking-[0.1em] text-white/60  hover:border-line-strong hover:text-white"
          style={{ marginBottom: "env(safe-area-inset-bottom)" }}
        >
          Fuentes
        </button>
      )}
    </div>
  );
}

export function JkanimePlayer({ slug, episode }: { slug: string; episode: string }) {
  return (
    <ReproductorAnimeExterno
      slug={slug}
      episode={episode}
      source="jkanime"
      sourceName="JKAnime"
    />
  );
}
