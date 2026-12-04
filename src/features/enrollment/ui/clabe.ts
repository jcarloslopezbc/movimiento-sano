// A CLABE (18 digits) is easier to read and type in groups of four (Stitch "Compra y Periodos").
export function groupClabe(clabe: string): string {
  return /^\d{18}$/.test(clabe) ? clabe.replace(/(\d{4})(?=\d)/g, "$1 ") : clabe;
}
