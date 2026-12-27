/**
 * Utilitários de formatação institucional (pt-BR), LGPD e busca normalizada (PNTP 1.4).
 */

export function formatCurrencyBRL(value: number | string | { toString(): string }): string {
  const num = typeof value === "number" ? value : Number(value.toString());
  if (!Number.isFinite(num)) return "R$ 0,00";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(num);
}

export function formatDateBR(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Fortaleza",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

export function formatDateTimeBR(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Fortaleza",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

/**
 * Mascara CPF conforme LGPD (PNTP Dim. 15): mantém apenas os 6 dígitos centrais.
 * Ex: "123.456.789-01" -> "***.456.789-**"
 */
export function maskCpf(cpf: string): string {
  const digits = cpf.replace(/\D/g, "");
  if (digits.length !== 11) {
    return "***.***.***-**";
  }
  return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
}

const DAYS_OF_WEEK_PLURAL = [
  "domingos",
  "segundas-feiras",
  "terças-feiras",
  "quartas-feiras",
  "quintas-feiras",
  "sextas-feiras",
  "sábados",
];

export function formatSessionDayOfWeek(dayOfWeek: number | null | undefined): string {
  if (typeof dayOfWeek !== "number" || dayOfWeek < 0 || dayOfWeek > 6) {
    return "sextas-feiras";
  }
  return DAYS_OF_WEEK_PLURAL[dayOfWeek];
}

function singularizePtWord(word: string): string {
  if (word.length <= 3) return word;
  // Palavras invariáveis comuns terminadas em -s
  if (word === "mes" || word === "pais" || word === "onibus" || word === "lapis") {
    return word;
  }
  if (word.endsWith("oes") || word.endsWith("aes") || word.endsWith("aos")) {
    return `${word.slice(0, -3)}ao`;
  }
  if (word.endsWith("eis") && word.length > 4) {
    return `${word.slice(0, -3)}el`;
  }
  if (word.endsWith("is") && word.length > 4 && !word.endsWith("ais")) {
    return `${word.slice(0, -2)}il`;
  }
  if (word.endsWith("ais") && word.length > 4) {
    return `${word.slice(0, -2)}l`;
  }
  if (word.endsWith("ns") && word.length > 3) {
    return `${word.slice(0, -2)}m`;
  }
  if ((word.endsWith("res") || word.endsWith("zes") || word.endsWith("ses")) && word.length > 4) {
    return word.slice(0, -2);
  }
  if (word.endsWith("s") && !word.endsWith("ss")) {
    return word.slice(0, -1);
  }
  return word;
}

/**
 * Normaliza texto para busca global insensível a acentos, maiúsculas e plural simples (PNTP 1.4).
 */
export function normalizeSearchText(input: string): string {
  const cleaned = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");

  if (!cleaned) return "";

  return cleaned
    .split(" ")
    .map((token) => (/^[a-z]+$/.test(token) ? singularizePtWord(token) : token))
    .join(" ");
}
