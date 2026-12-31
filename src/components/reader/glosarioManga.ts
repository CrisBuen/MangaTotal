// Las palabras ambiguas solo se sustituyen en mensajes completos. Por ejemplo,
// «rank» puede referirse al rango de un cazador o a una posición en una lista.
const mensajes = new Map(Object.entries({
  "grandpa": "Abuelo",
  "we're here": "Ya llegamos",
  "grandpa we're here": "Abuelo, ya llegamos",
  "grandpa, we're here": "Abuelo, ya llegamos",
  "level up": "Subida de nivel",
  "you have leveled up": "Has subido de nivel",
  "you leveled up": "Has subido de nivel",
  "you've leveled up": "Has subido de nivel",
  "i leveled up": "He subido de nivel",
  "skill acquired": "Habilidad adquirida",
  "new skill acquired": "Nueva habilidad adquirida",
  "passive skill": "Habilidad pasiva",
  "active skill": "Habilidad activa",
  "skill points": "Puntos de habilidad",
  "stat points": "Puntos de atributo",
  "experience points": "Puntos de experiencia",
  "status window": "Ventana de estado",
  "quest complete": "Misión completada",
  "quest completed": "Misión completada",
  "quest failed": "Misión fallida",
  "hidden quest": "Misión oculta",
  "daily quest": "Misión diaria",
  "dungeon cleared": "Mazmorra completada",
  "dungeon break": "Ruptura de mazmorra",
  "guild master": "Líder del gremio",
  "demon king": "Rey demonio",
  "demon lord": "Señor de los demonios",
  "sword master": "Maestro de la espada",
  "martial arts": "Artes marciales",
  "heavenly demon": "Demonio celestial",
  "young master": "Joven amo",
  "sect leader": "Líder de la secta",
  "mana core": "Núcleo de maná",
  "magic stone": "Piedra mágica",
  "insufficient mana": "Maná insuficiente",
  "not enough mana": "Maná insuficiente",
  "cooldown": "Tiempo de reutilización",
  "my skill is still on cooldown": "Mi habilidad aún no está disponible",
  "don't you dare die on me": "Ni se te ocurra morirte",
  "don't get in my way": "No te interpongas en mi camino",
  "did you really think i'd fall for that": "De verdad creíste que iba a caer en eso",
  "don't tell me you're afraid of a slime": "No me digas que le tienes miedo a un slime",
}));

export function mensajeManga(original: string) {
  const clave = original.trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
  const cuerpo = clave.replace(/[.!?]+$/, "");
  const fin = clave.slice(cuerpo.length);
  let texto = mensajes.get(cuerpo);
  const rango = /^([a-es]|ss|sss)[ -]rank hunter$/.exec(cuerpo);
  if (rango) texto = "Cazador de rango " + rango[1].toUpperCase();
  const puntos = /^you (?:gained|earned) (\d+) (?:exp|xp|experience points)$/.exec(cuerpo);
  if (puntos) texto = "Has ganado " + puntos[1] + (puntos[1] === "1" ? " punto" : " puntos") + " de experiencia";
  if (!texto) return;
  return (fin.includes("?") ? "¿" : fin.includes("!") ? "¡" : "") + texto + fin;
}

export function revisarManga(original: string, frase: string) {
  // Corregir solo traducciones del término presente en el mismo globo.
  if (/\bmana\b/i.test(original)) frase = frase.replace(/\bmana\b/gi, "maná");
  if (/\bguild master\b/i.test(original)) frase = frase.replace(/\b(?:amo del gremio|guild master)\b/gi, "líder del gremio");
  if (/\b(?:dungeons?|mazmorras?)\b/i.test(original)) frase = frase.replace(/\bdungeon(s?)\b/gi, "mazmorra$1");
  return frase.endsWith("?") && !frase.includes("¿") ? "¿" + frase : frase;
}

export async function traducirDialogos(originales: string[], motor: (a: string[]) => Promise<string[]>) {
  const pendientes: string[] = [];
  const directos = originales.map(s => {
    const local = mensajeManga(s);
    if (!local) pendientes.push(s);
    return local;
  });
  const resultados = pendientes.length ? await motor(pendientes) : [];
  let j = 0;
  return directos.map((texto, i) => texto ?? revisarManga(originales[i], resultados[j++]));
}
