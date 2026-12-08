// Basic concepts help (odd/tasks/e14-wix-parity.md S5), after "CONCEPTOS BÁSICOS" of the coach's gym
// PDF: what RIR, RPE and tempo mean, with her examples.

export type Concept = { term: string; title: string; text: string; examples: string[] };

export const CONCEPTS: Concept[] = [
  {
    term: "RIR",
    title: "Repeticiones en reserva",
    text: "Las repeticiones que te guardas antes de llegar al fallo muscular. Siempre haces las repeticiones indicadas; el RIR cambia la intensidad.",
    examples: [
      "RIR 1: haces 10 sentadillas con un peso con el que podrías hacer 11.",
      "RIR 2: con el mismo ejemplo, podrías hacer 2 más.",
      "RIR 0: no te guardas ninguna repetición, vas al fallo. ¡Máximo esfuerzo!",
    ],
  },
  {
    term: "RPE",
    title: "Esfuerzo percibido",
    text: "Otra forma de medir la intensidad, en una escala del 0 al 10: 0 es reposo y 10 un esfuerzo máximo, equivalente a RIR 0. Es el número que anotas en cada serie.",
    examples: ["RPE 10 equivale a RIR 0: no te queda ninguna repetición."],
  },
  {
    term: "Tempo",
    title: "Velocidad de cada fase",
    text: "Cuántos segundos dura cada fase del movimiento. Por ejemplo, una sentadilla con tempo 3-1-2-0:",
    examples: ["Bajas en 3 segundos.", "Pausa de 1 segundo abajo.", "Subes en 2 segundos.", "Sin pausa arriba: empiezas la siguiente repetición."],
  },
];

// Every logged set asks for the RPE, so the help shows on any day with exercises.
export function showsConcepts(exercises: unknown[]): boolean {
  return exercises.length > 0;
}
