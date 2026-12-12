import { BotonVolver } from "./BotonVolver";
import { EnlaceCapitulo } from "./EnlaceCapitulo";
import styles from "./FinCapitulo.module.css";

type Destino = { href: string; numero: string | number | null };

function Flecha({ izquierda }: { izquierda: boolean }) {
  return (
    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={izquierda ? "M20 12H4m7-7-7 7 7 7" : "M4 12h16m-7-7 7 7-7 7"} />
    </svg>
  );
}

// Cada fuente conoce sus enlaces. El pie queda fuera de la zona que alterna
// los controles, y en modo paginado nunca tapa la última imagen.
export function FinCapitulo({
  actual, anterior, siguiente, volverHref, rtl, alFinal, children,
}: {
  actual: string | number | null;
  anterior?: Destino | null;
  siguiente?: Destino | null;
  volverHref: string;
  rtl: boolean;
  alFinal: boolean;
  children?: React.ReactNode;
}) {
  return (
    <footer className={styles.pie}>
      {alFinal && (
        <p className={styles.fin}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="m8 12 2.7 2.7L16 9.4" />
          </svg>
          Fin del capítulo {actual}
        </p>
      )}
      <nav aria-label="Navegación de capítulos" className={styles.acciones} data-rtl={rtl}>
        {anterior && (
          <EnlaceCapitulo href={anterior.href} className={styles.anterior}>
            <Flecha izquierda={!rtl} />
            <span className="sr-only">Capítulo anterior </span>
            <span className="truncate">{anterior.numero}</span>
          </EnlaceCapitulo>
        )}
        <BotonVolver href={volverHref} className={siguiente ? styles.volver : styles.principal}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M8 6h12M8 12h12M8 18h12M4 6h.1M4 12h.1M4 18h.1" />
          </svg>
          <span className={siguiente ? "sr-only sm:not-sr-only" : undefined}>Volver</span>
        </BotonVolver>
        {siguiente && (
          <EnlaceCapitulo href={siguiente.href} className={styles.principal}>
            <span className="truncate">
              {siguiente.numero != null && siguiente.numero !== "" ? (
                <>Capítulo <span className="sr-only">siguiente </span>{siguiente.numero}</>
              ) : "Siguiente capítulo"}
            </span>
            <Flecha izquierda={rtl} />
          </EnlaceCapitulo>
        )}
      </nav>
      {children && <p className={styles.credito}>{children}</p>}
    </footer>
  );
}
