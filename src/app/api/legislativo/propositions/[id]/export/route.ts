import { NextResponse, type NextRequest } from "next/server";
import { requireApiChamberContext } from "@/lib/api-auth";
import { exportDataset, type ExportFormat } from "@/lib/export";
import { formatDateBR, formatDateTimeBR } from "@/lib/format";
import { labelPtBr } from "@/lib/labels";
import { prisma } from "@/lib/prisma";
import { PROPOSITION_TYPE_LABELS } from "@/lib/legislative/regiment-helpers";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireApiChamberContext();
  if ("errorResponse" in ctx) return ctx.errorResponse;

  const { id } = await context.params;
  const search = request.nextUrl.searchParams;
  const docType = search.get("type") === "opinion" ? "opinion" : "autograph";
  const reviewId = search.get("reviewId");
  const rawFormat = search.get("format") ?? "pdf";
  const format: ExportFormat =
    rawFormat === "csv" || rawFormat === "xlsx" || rawFormat === "json" || rawFormat === "pdf"
      ? rawFormat
      : "pdf";

  const proposition = await prisma.proposition.findFirst({
    where: { id, chamberId: ctx.chamberId },
    include: {
      committeeReviews: {
        include: {
          committee: true,
          rapporteur: { select: { parliamentaryName: true } },
          memberVotes: {
            include: { councilor: { select: { parliamentaryName: true, party: true } } },
          },
        },
      },
    },
  });

  if (!proposition) {
    return NextResponse.json({ error: "Proposição não encontrada nesta Câmara." }, { status: 404 });
  }

  const typeLabel = PROPOSITION_TYPE_LABELS[proposition.type] ?? proposition.type;

  if (docType === "opinion") {
    const review = reviewId
      ? proposition.committeeReviews.find((r) => r.id === reviewId)
      : proposition.committeeReviews[0];

    if (!review) {
      return NextResponse.json(
        { error: "Parecer de comissão não encontrado para esta proposição." },
        { status: 404 }
      );
    }

    const rows =
      review.memberVotes.length > 0
        ? review.memberVotes.map((v) => ({
            membro: `${v.councilor.parliamentaryName} (${v.councilor.party})`,
            voto: labelPtBr(v.vote),
            justificativa: v.justification,
            data: formatDateTimeBR(v.votedAt),
          }))
        : [
            {
              membro: review.rapporteur?.parliamentaryName ?? "Relatoria",
              voto: labelPtBr(review.opinionResult ?? review.status),
              justificativa: review.opinionText ?? "Parecer em elaboração",
              data: formatDateTimeBR(review.concludedAt ?? review.assignedAt),
            },
          ];

    const result = exportDataset({
      format,
      title: `Parecer ${review.committee.code} — ${typeLabel} nº ${proposition.number}/${proposition.year}`,
      chamberName: ctx.chamber.name,
      updatedAtLabel: formatDateTimeBR(review.concludedAt ?? review.updatedAt),
      filtersSummary: `Protocolo: ${proposition.protocolNumber} | Resultado: ${labelPtBr(review.opinionResult ?? review.status)}`,
      columns: [
        { key: "membro", header: "Vereador / Membro", width: 26 },
        { key: "voto", header: "Voto", width: 20 },
        { key: "justificativa", header: "Fundamentação", width: 42 },
        { key: "data", header: "Registrado em", width: 18 },
      ],
      rows,
    });

    return new NextResponse(new Uint8Array(result.buffer), {
      status: 200,
      headers: {
        "Content-Type": result.contentType,
        "Content-Disposition": `attachment; filename="parecer-${review.committee.code}-${proposition.protocolNumber}.${result.extension}"`,
      },
    });
  }

  // Autógrafo
  const result = exportDataset({
    format,
    title: `Autógrafo ${proposition.autographNumber ?? "MINUTA"} — ${typeLabel} nº ${proposition.number}/${proposition.year}`,
    chamberName: ctx.chamber.name,
    updatedAtLabel: formatDateTimeBR(proposition.autographSentAt ?? proposition.updatedAt),
    filtersSummary: `Protocolo: ${proposition.protocolNumber} | Aprovação: ${formatDateBR(
      proposition.approvedAt
    )} | Prazo Sanção/Veto: ${formatDateBR(proposition.sanctionDeadlineAt)}`,
    columns: [
      { key: "campo", header: "Campo Institucional", width: 26 },
      { key: "conteudo", header: "Conteúdo Oficial", width: 64 },
    ],
    rows: [
      { campo: "Autógrafo Nº", conteudo: proposition.autographNumber ?? "Aguardando expedição" },
      { campo: "Proposição", conteudo: `${typeLabel} nº ${proposition.number}/${proposition.year}` },
      { campo: "Protocolo", conteudo: proposition.protocolNumber },
      { campo: "Autoria", conteudo: proposition.authorName },
      { campo: "Ementa", conteudo: proposition.summary },
      { campo: "Texto Aprovado", conteudo: proposition.fullText },
      { campo: "Expedição ao Executivo", conteudo: formatDateTimeBR(proposition.autographSentAt) },
      { campo: "Prazo Sanção/Veto (15d úteis)", conteudo: formatDateBR(proposition.sanctionDeadlineAt) },
    ],
  });

  return new NextResponse(new Uint8Array(result.buffer), {
    status: 200,
    headers: {
      "Content-Type": result.contentType,
      "Content-Disposition": `attachment; filename="autografo-${proposition.protocolNumber}.${result.extension}"`,
    },
  });
}
