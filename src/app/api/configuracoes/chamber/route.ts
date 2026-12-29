import { NextResponse, type NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireApiChamberContext } from "@/lib/api-auth";
import { createAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { isSafeHttpUrl, isSafeUploadOrHttpUrl } from "@/lib/rbac";
import { extractClientIp } from "@/lib/tenant";
import { deleteLocalUploadIfOwned, parseLocalUploadUrl } from "@/lib/uploads";

export const dynamic = "force-dynamic";

const DEFAULT_RADAR_URL = "https://radardatransparencia.atricon.org.br/";

const optionalNullableString = (max: number) =>
  z.preprocess((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    if (typeof val === "string") {
      const trimmed = val.trim();
      return trimmed === "" ? null : trimmed;
    }
    return val;
  }, z.string().max(max).nullable().optional());

const optionalNullableUrl = z.preprocess((val) => {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (typeof val === "string") {
    const trimmed = val.trim();
    return trimmed === "" ? null : trimmed;
  }
  return val;
}, z.string().max(500).refine(isSafeHttpUrl, "Informe uma URL válida (iniciando com http:// ou https://).").nullable().optional());

const optionalNullableEmail = z.preprocess((val) => {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (typeof val === "string") {
    const trimmed = val.trim().toLowerCase();
    return trimmed === "" ? null : trimmed;
  }
  return val;
}, z.string().email("Informe um e-mail válido.").max(180).nullable().optional());

const optionalNullableSafeUrl = z.preprocess((val) => {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (typeof val === "string") {
    const trimmed = val.trim();
    return trimmed === "" ? null : trimmed;
  }
  return val;
}, z.string().max(500).refine(isSafeUploadOrHttpUrl, "Informe uma URL de arquivo válida (/api/uploads/... ou http(s)://...).").nullable().optional());

const updateChamberSettingsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, "O nome da Câmara deve ter no mínimo 3 caracteres.")
    .max(200)
    .optional(),
  officialName: z
    .string()
    .trim()
    .min(3, "O nome oficial deve ter no mínimo 3 caracteres.")
    .max(250)
    .optional(),
  cnpj: z.string().trim().min(14, "Informe um CNPJ válido.").max(20).optional(),
  municipality: z.string().trim().min(2, "Informe o município.").max(120).optional(),
  state: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Informe a sigla da UF com 2 letras.")
    .optional(),
  address: z.string().trim().min(3, "Informe o endereço completo.").max(300).optional(),
  phone: z.string().trim().min(6, "Informe o telefone institucional.").max(40).optional(),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Informe um e-mail institucional válido.")
    .optional(),
  officeHours: optionalNullableString(200),
  websiteUrl: optionalNullableUrl,
  instagramUrl: optionalNullableUrl,
  officialGazetteUrl: optionalNullableUrl,
  esicEmail: optionalNullableEmail,
  ouvidoriaEmail: optionalNullableEmail,
  organicLawUrl: optionalNullableSafeUrl,
  internalRegimentUrl: optionalNullableSafeUrl,
  radarUrl: optionalNullableUrl,
  youtubeChannelUrl: optionalNullableUrl,
  logoUrl: optionalNullableSafeUrl,
  dpoName: z
    .string()
    .trim()
    .min(2, "Informe o nome do Encarregado (DPO).")
    .max(150)
    .optional(),
  dpoEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email("Informe um e-mail válido para o DPO.")
    .optional(),
  dpoPhone: optionalNullableString(40),
  primaryColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Cor primária inválida (use formato #RRGGBB).")
    .optional(),
  secondaryColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Cor secundária inválida (use formato #RRGGBB).")
    .optional(),
  accentColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Cor de destaque inválida (use formato #RRGGBB).")
    .optional(),
});

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await requireApiChamberContext("chamber:manage");
    if ("errorResponse" in ctx) {
      return ctx.errorResponse;
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Corpo da requisição inválido." },
        { status: 400 }
      );
    }

    const parsed = updateChamberSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dados institucionais inválidos." },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const previousLogoUrl = ctx.chamber.logoUrl;
    const previousOrganicLawUrl = ctx.chamber.organicLawUrl;
    const previousInternalRegimentUrl = ctx.chamber.internalRegimentUrl;
    const updateData: Prisma.ChamberUpdateInput = {};

    if (data.name !== undefined) updateData.name = data.name;
    if (data.officialName !== undefined) updateData.officialName = data.officialName;
    if (data.cnpj !== undefined) updateData.cnpj = data.cnpj;
    if (data.municipality !== undefined) updateData.municipality = data.municipality;
    if (data.state !== undefined) updateData.state = data.state;
    if (data.address !== undefined) updateData.address = data.address;
    if (data.phone !== undefined) updateData.phone = data.phone;
    if (data.email !== undefined) updateData.email = data.email;
    if (data.officeHours !== undefined) updateData.officeHours = data.officeHours;
    if (data.websiteUrl !== undefined) updateData.websiteUrl = data.websiteUrl;
    if (data.instagramUrl !== undefined) updateData.instagramUrl = data.instagramUrl;
    if (data.officialGazetteUrl !== undefined) {
      updateData.officialGazetteUrl = data.officialGazetteUrl;
    }
    if (data.esicEmail !== undefined) updateData.esicEmail = data.esicEmail;
    if (data.ouvidoriaEmail !== undefined) {
      updateData.ouvidoriaEmail = data.ouvidoriaEmail;
    }
    if (data.organicLawUrl !== undefined) {
      updateData.organicLawUrl = data.organicLawUrl;
    }
    if (data.internalRegimentUrl !== undefined) {
      updateData.internalRegimentUrl = data.internalRegimentUrl;
    }
    if (data.youtubeChannelUrl !== undefined) {
      updateData.youtubeChannelUrl = data.youtubeChannelUrl;
    }

    // radarUrl é String não-anulável no schema: se omitido ou vazio/null, preserva atual ou default
    if (data.radarUrl !== undefined) {
      updateData.radarUrl =
        data.radarUrl ?? (ctx.chamber.radarUrl || DEFAULT_RADAR_URL);
    }

    let dpoChanged = false;
    if (data.dpoName !== undefined) {
      updateData.dpoName = data.dpoName;
      if (data.dpoName !== ctx.chamber.dpoName) dpoChanged = true;
    }
    if (data.dpoEmail !== undefined) {
      updateData.dpoEmail = data.dpoEmail;
      if (data.dpoEmail !== ctx.chamber.dpoEmail) dpoChanged = true;
    }
    if (data.dpoPhone !== undefined) {
      updateData.dpoPhone = data.dpoPhone;
      if (data.dpoPhone !== ctx.chamber.dpoPhone) dpoChanged = true;
    }
    if (dpoChanged) {
      updateData.privacyPolicyUpdatedAt = new Date();
    }

    if (data.primaryColor !== undefined) updateData.primaryColor = data.primaryColor;
    if (data.secondaryColor !== undefined) {
      updateData.secondaryColor = data.secondaryColor;
    }
    if (data.accentColor !== undefined) updateData.accentColor = data.accentColor;
    if (data.logoUrl !== undefined) updateData.logoUrl = data.logoUrl;

    const chamber = await prisma.chamber.update({
      where: { id: ctx.chamberId },
      data: updateData,
    });

    if (
      data.logoUrl !== undefined &&
      previousLogoUrl &&
      previousLogoUrl !== chamber.logoUrl
    ) {
      const parsedOldLogo = parseLocalUploadUrl(previousLogoUrl, ctx.chamberId);
      if (parsedOldLogo?.category === "chamber-logo") {
        await deleteLocalUploadIfOwned(previousLogoUrl, ctx.chamberId).catch(
          () => undefined
        );
      }
    }

    if (
      data.organicLawUrl !== undefined &&
      previousOrganicLawUrl &&
      previousOrganicLawUrl !== chamber.organicLawUrl
    ) {
      const parsedOldOrganic = parseLocalUploadUrl(previousOrganicLawUrl, ctx.chamberId);
      if (parsedOldOrganic?.category === "organic-law-pdf") {
        await deleteLocalUploadIfOwned(previousOrganicLawUrl, ctx.chamberId).catch(
          () => undefined
        );
      }
    }

    if (
      data.internalRegimentUrl !== undefined &&
      previousInternalRegimentUrl &&
      previousInternalRegimentUrl !== chamber.internalRegimentUrl
    ) {
      const parsedOldRegiment = parseLocalUploadUrl(
        previousInternalRegimentUrl,
        ctx.chamberId
      );
      if (parsedOldRegiment?.category === "internal-regiment-pdf") {
        await deleteLocalUploadIfOwned(previousInternalRegimentUrl, ctx.chamberId).catch(
          () => undefined
        );
      }
    }

    await createAuditLog({
      chamberId: ctx.chamberId,
      userId: ctx.session.userId,
      userRole: ctx.session.role,
      action: "CHAMBER_SETTINGS_UPDATED",
      entityType: "Chamber",
      entityId: ctx.chamberId,
      ipAddress: extractClientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
      payload: {
        updatedFields: Object.keys(updateData),
        dpoChanged,
      },
    });

    return NextResponse.json({ chamber }, { status: 200 });
  } catch (error) {
    console.error("[api/configuracoes/chamber PATCH] unexpected error:", error);
    return NextResponse.json(
      { error: "Erro interno ao atualizar os dados da Câmara Municipal." },
      { status: 500 }
    );
  }
}
