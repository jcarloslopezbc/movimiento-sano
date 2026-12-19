import { saveProgram, type RawInput } from "@/features/program/application/edit-program";
import { saveOffer } from "@/features/program/application/edit-sale";
import type { Program } from "@/features/program/domain/program";
import { type OfferInput, parseOfferInput } from "@/features/program/domain/sale";

import type { AssistantTool } from "../application/ports";
import type { AssistantToolDeps } from "./build-assistant-tools";
import { type Args, bool, defineTool, error, failureMessage, id, int, num, type Props, type RawValue, requireIds, savedOutcome, str } from "./kit";

// Changes that only run after the coach presses "Confirmar" (S6). `run` validates and proposes,
// `execute` performs the change through the same use cases as the admin. Confirming transfers and
// manual grants have no tool: they stay in the Pagos screen.

const OFFER_FIELDS: Props = {
  title: str("Offer title"),
  periods: int("Sale periods the offer covers; leave out for the whole program"),
  priceMxn: num("Price in MXN, up to two decimals"),
  accessMonths: int("Months of access"),
  isActive: bool("Whether the offer is on sale"),
};
const OFFER_KEYS = Object.keys(OFFER_FIELDS);

const mxn = (amount: number) => `$${amount.toLocaleString("es-MX")}`;
const text = (value: unknown): string => (value === null || value === undefined ? "" : String(value));

function patch(args: Args, fields: string[]): Record<string, RawValue> {
  return Object.fromEntries(fields.filter((field) => args.has(field)).map((field) => [field, args.raw[field]]));
}

export function confirmTools({ content }: AssistantToolDeps): AssistantTool[] {
  async function findProgram(programId: string): Promise<Program | null> {
    return (await content.listPrograms()).find((program) => program.id === programId) ?? null;
  }

  function publishTool(publish: boolean): AssistantTool {
    const name = publish ? "publish_program" : "unpublish_program";
    const verb = publish ? "Publicar" : "Despublicar";
    return defineTool({
      name,
      description: publish
        ? "Proposes publishing a program so students can see it. Runs only after the coach confirms."
        : "Proposes unpublishing a program, hiding it from students. Runs only after the coach confirms.",
      kind: "confirm",
      properties: { programId: id("Program id") },
      required: ["programId"],
      run: async (args) => {
        const invalid = requireIds(args, ["programId"]);
        if (invalid) return error(invalid);
        const program = await findProgram(args.raw.programId as string);
        if (!program) return error("Program not found.");
        if (program.isPublished === publish) return error(publish ? "The program is already published." : "The program is already unpublished.");
        return { status: "needs_confirmation", proposal: { summary: `${verb} el programa «${program.title}»`, input: { programId: program.id } } };
      },
      execute: async (args) => {
        const invalid = requireIds(args, ["programId"]);
        if (invalid) return error(invalid);
        const program = await findProgram(args.raw.programId as string);
        if (!program) return error("Program not found.");
        const raw = { ...program, durationWeeks: String(program.durationWeeks), monthsPerPeriod: String(program.monthsPerPeriod), weeksPerBlock: String(program.weeksPerBlock), isPublished: publish };
        return savedOutcome(await saveProgram(content, raw as RawInput<never>, program.id), () => `${publish ? "Programa publicado" : "Programa despublicado"}: «${program.title}»`);
      },
    });
  }

  const currentOffer = async (programId: string, offerId: string) => (await content.listOffers(programId)).find((offer) => offer.id === offerId) ?? null;

  function storedOffer(offer: OfferInput): Record<string, RawValue> {
    return { title: offer.title, periods: text(offer.periods), priceMxn: String(offer.priceMxn), accessMonths: String(offer.accessMonths), isActive: offer.isActive };
  }

  return [
    publishTool(true),
    publishTool(false),
    defineTool({
      name: "update_offer",
      description: "Proposes changing an offer (typically its price in MXN). Runs only after the coach confirms.",
      kind: "confirm",
      properties: { programId: id("Program id"), offerId: id("Offer id"), ...OFFER_FIELDS },
      required: ["programId", "offerId"],
      run: async (args) => {
        const invalid = requireIds(args, ["programId", "offerId"]);
        if (invalid) return error(invalid);
        const offer = await currentOffer(args.raw.programId as string, args.raw.offerId as string);
        if (!offer) return error("Offer not found.");
        const changes = patch(args, OFFER_KEYS);
        const parsed = parseOfferInput({ ...storedOffer(offer), ...changes });
        if (!parsed.ok) return error(failureMessage({ status: "invalid", errors: parsed.errors }));
        const next = parsed.value;
        // The card must show everything Confirm will apply (S6), not only the price.
        const changed = [
          next.priceMxn !== offer.priceMxn ? `precio de ${mxn(offer.priceMxn)} a ${mxn(next.priceMxn)}` : null,
          next.title !== offer.title ? `título a «${next.title}»` : null,
          next.periods !== offer.periods ? `periodos de ${text(offer.periods) || "todos"} a ${text(next.periods) || "todos"}` : null,
          next.accessMonths !== offer.accessMonths ? `meses de acceso de ${offer.accessMonths} a ${next.accessMonths}` : null,
          next.isActive !== offer.isActive ? (next.isActive ? "activarla" : "desactivarla") : null,
        ].filter((item): item is string => item !== null);
        const summary =
          changed.length === 1 && next.priceMxn !== offer.priceMxn
            ? `Cambiar el precio de la oferta «${offer.title}» de ${mxn(offer.priceMxn)} a ${mxn(next.priceMxn)}`
            : changed.length === 0
              ? `Actualizar la oferta «${offer.title}» (sin cambios)`
              : `Actualizar la oferta «${offer.title}»: ${changed.join("; ")}`;
        return { status: "needs_confirmation", proposal: { summary, input: { programId: offer.programId, offerId: offer.id, ...changes } } };
      },
      execute: async (args) => {
        const invalid = requireIds(args, ["programId", "offerId"]);
        if (invalid) return error(invalid);
        const offer = await currentOffer(args.raw.programId as string, args.raw.offerId as string);
        if (!offer) return error("Offer not found.");
        const raw = { ...storedOffer(offer), ...patch(args, OFFER_KEYS) };
        return savedOutcome(await saveOffer(content, offer.programId, raw, offer.id), () => `Oferta «${text(raw.title)}» actualizada`);
      },
    }),
    defineTool({
      name: "create_offer",
      description: "Proposes a new sale offer for a program. Runs only after the coach confirms.",
      kind: "confirm",
      properties: { programId: id("Program id"), ...OFFER_FIELDS },
      required: ["programId", "title", "priceMxn", "accessMonths"],
      run: async (args) => {
        const invalid = requireIds(args, ["programId"]);
        if (invalid) return error(invalid);
        const parsed = parseOfferInput({ isActive: true, ...patch(args, OFFER_KEYS) });
        if (!parsed.ok) return error(failureMessage({ status: "invalid", errors: parsed.errors }));
        const program = await findProgram(args.raw.programId as string);
        if (!program) return error("Program not found.");
        const summary = `Crear la oferta «${parsed.value.title}» del programa «${program.title}» a ${mxn(parsed.value.priceMxn)}`;
        return { status: "needs_confirmation", proposal: { summary, input: { programId: program.id, ...patch(args, OFFER_KEYS) } } };
      },
      execute: async (args) => {
        const invalid = requireIds(args, ["programId"]);
        if (invalid) return error(invalid);
        const raw: Record<string, RawValue> = { isActive: true, ...patch(args, OFFER_KEYS) };
        return savedOutcome(await saveOffer(content, args.raw.programId as string, raw), () => `Oferta «${text(raw.title)}» creada`);
      },
    }),
  ];
}
