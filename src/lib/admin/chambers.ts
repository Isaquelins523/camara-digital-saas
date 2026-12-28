import { Prisma, type UserRole } from "@prisma/client";
import { z } from "zod";
import { hashPassword } from "@/lib/auth";
import { buildDefaultPntpCriteria } from "@/lib/pntp/default-criteria";
import { prisma } from "@/lib/prisma";
import {
  isLocalOrIpHost,
  isValidChamberSlug,
  normalizeHostHeader,
} from "@/lib/tenant-edge";

export class AdminChamberServiceError extends Error {
  readonly status: 400 | 404 | 409;

  constructor(message: string, status: 400 | 404 | 409) {
    super(message);
    this.name = "AdminChamberServiceError";
    this.status = status;
  }
}

export const DEFAULT_LEGISLATIVE_PERIODS = [
  { start: "02-01", end: "07-15", label: "1º Período Legislativo" },
  { start: "08-01", end: "12-20", label: "2º Período Legislativo" },
] as const;

export const DEFAULT_TRIBUNE_TIMES = {
  retificacaoAtaMin: 3,
  questaoOrdemMin: 3,
  aparteMin: 3,
  requerimentoMin: 5,
  encaminhamentoMin: 5,
  grandeExpedienteMin: 5,
  consideracoesFinaisMin: 5,
  discussaoPlMin: 10,
  orcamentoContasCassacaoMin: 15,
  leaderBonusFraction: 0.3333,
} as const;

export const DEFAULT_PERMANENT_COMMITTEES = [
  {
    code: "CLJRF",
    name: "Comissão de Legislação, Justiça e Redação Final",
    description:
      "Manifesta-se obrigatoriamente em 1º lugar sobre constitucionalidade, legalidade, técnica legislativa e redação final de todas as proposições.",
    type: "PERMANENT" as const,
    orderIndex: 1,
    isMandatoryFirst: true,
  },
  {
    code: "CFO",
    name: "Comissão de Finanças e Orçamento",
    description:
      "Opina sobre matéria financeira, orçamentária (PPA, LDO, LOA), tributária, subsídios e julgamento das contas do Poder Executivo.",
    type: "PERMANENT" as const,
    orderIndex: 2,
    isMandatoryFirst: false,
  },
  {
    code: "COSPA",
    name: "Comissão de Obras, Serviços Públicos, Agroindústria, Comércio e Turismo",
    description:
      "Analisa proposições sobre obras municipais, estradas vicinais, serviços públicos, desenvolvimento rural, comércio e turismo.",
    type: "PERMANENT" as const,
    orderIndex: 3,
    isMandatoryFirst: false,
  },
  {
    code: "CESAS",
    name: "Comissão de Educação, Saúde e Assistência Social",
    description:
      "Opina sobre políticas públicas municipais de educação, saúde, saneamento, cultura, esportes e assistência social.",
    type: "PERMANENT" as const,
    orderIndex: 4,
    isMandatoryFirst: false,
  },
] as const;

export const DEFAULT_PLENARY_WIFI_CIDRS = [
  "127.0.0.1/32",
  "::1/128",
  "192.168.10.0/24",
] as const;

const FQDN_REGEX =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export function normalizeCustomDomain(raw?: string | null): string | null {
  if (raw === undefined || raw === null) {
    return null;
  }

  const trimmed = raw.trim();
  if (trimmed === "") {
    return null;
  }

  if (/\s/.test(trimmed)) {
    throw new AdminChamberServiceError("Domínio personalizado inválido.", 400);
  }

  let candidate = trimmed.replace(/^https?:\/\//i, "");
  const slashIdx = candidate.indexOf("/");
  if (slashIdx !== -1) {
    candidate = candidate.slice(0, slashIdx);
  }
  candidate = candidate.replace(/\/+$/, "");

  if (!candidate || candidate.includes(":")) {
    throw new AdminChamberServiceError("Domínio personalizado inválido.", 400);
  }

  const normalized = normalizeHostHeader(candidate);
  if (!normalized || isLocalOrIpHost(normalized) || !FQDN_REGEX.test(normalized)) {
    throw new AdminChamberServiceError("Domínio personalizado inválido.", 400);
  }

  return normalized;
}

const optionalFiniteNumber = (schema: z.ZodNumber) =>
  z.preprocess(
    (value) => (value === "" || value === null || value === undefined ? undefined : value),
    schema.optional()
  );

export const provisionChamberSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, "Informe o nome da Câmara (mínimo 3 caracteres).")
    .max(200),
  officialName: z
    .string()
    .trim()
    .min(3, "Informe o nome oficial da Câmara (mínimo 3 caracteres).")
    .max(250),
  cnpj: z.string().trim().min(14, "Informe um CNPJ válido.").max(20),
  municipality: z.string().trim().min(2, "Informe o município.").max(120),
  state: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Informe a sigla da UF com 2 letras."),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .refine(
      (value) => isValidChamberSlug(value),
      "Slug inválido. Utilize apenas letras minúsculas, números e hífens."
    ),
  customDomain: z.string().nullable().optional(),
  address: z.string().trim().min(3, "Informe o endereço completo.").max(300),
  phone: z.string().trim().min(6, "Informe o telefone institucional.").max(40),
  email: z.string().trim().toLowerCase().email("Informe um e-mail institucional válido."),
  dpoName: z.string().trim().min(2, "Informe o nome do Encarregado (DPO).").max(150),
  dpoEmail: z.string().trim().toLowerCase().email("Informe um e-mail válido para o DPO."),
  councilorsCount: z.coerce
    .number()
    .int("O número de vereadores deve ser inteiro.")
    .min(5, "O número mínimo de vereadores é 5.")
    .max(55, "O número máximo de vereadores é 55.")
    .default(9),
  plenaryLatitude: optionalFiniteNumber(
    z.coerce.number().min(-90, "Latitude inválida.").max(90, "Latitude inválida.")
  ),
  plenaryLongitude: optionalFiniteNumber(
    z.coerce.number().min(-180, "Longitude inválida.").max(180, "Longitude inválida.")
  ),
  plenaryRadiusMeters: optionalFiniteNumber(
    z.coerce
      .number()
      .int("O raio deve ser um número inteiro em metros.")
      .min(10, "Raio mínimo de 10 metros.")
      .max(5000, "Raio máximo de 5000 metros.")
  ),
  plenaryWifiCidrs: z.array(z.string().trim().min(1)).optional(),
  createDefaultCommittees: z.boolean().default(true),
  adminUser: z.object({
    name: z.string().trim().min(2, "Informe o nome do administrador.").max(150),
    email: z.string().trim().toLowerCase().email("Informe um e-mail válido para o administrador."),
    password: z
      .string()
      .min(8, "A senha do administrador deve ter no mínimo 8 caracteres."),
  }),
});

export const updateChamberAdminSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, "Informe o nome da Câmara (mínimo 3 caracteres).")
    .max(200)
    .optional(),
  customDomain: z.string().nullable().optional(),
  isActive: z.boolean().optional(),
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

export type ProvisionChamberInput = z.input<typeof provisionChamberSchema>;
export type UpdateChamberAdminInput = z.input<typeof updateChamberAdminSchema>;

export interface AdminAuditContext {
  ipAddress?: string | null;
  userAgent?: string | null;
  actorRole?: UserRole | null;
}

function getZodErrorMessage(error: z.ZodError): string {
  const issue = error.issues[0];
  return issue?.message || "Dados inválidos enviados na requisição.";
}

function isPrismaUniqueError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
  );
}

export async function provisionNewChamber(
  input: ProvisionChamberInput,
  actorUserId: string,
  context?: AdminAuditContext
) {
  const parsedResult = provisionChamberSchema.safeParse(input);
  if (!parsedResult.success) {
    throw new AdminChamberServiceError(getZodErrorMessage(parsedResult.error), 400);
  }

  const data = parsedResult.data;
  if (!isValidChamberSlug(data.slug)) {
    throw new AdminChamberServiceError(
      "Slug inválido. Utilize apenas letras minúsculas, números e hífens.",
      400
    );
  }

  const normalizedCustomDomain = normalizeCustomDomain(data.customDomain);

  const existingBySlug = await prisma.chamber.findUnique({
    where: { slug: data.slug },
    select: { id: true },
  });
  if (existingBySlug) {
    throw new AdminChamberServiceError(
      "Já existe uma Câmara cadastrada com este slug.",
      409
    );
  }

  if (normalizedCustomDomain !== null) {
    const existingByDomain = await prisma.chamber.findFirst({
      where: {
        customDomain: { equals: normalizedCustomDomain, mode: "insensitive" },
      },
      select: { id: true },
    });
    if (existingByDomain) {
      throw new AdminChamberServiceError(
        "Já existe uma Câmara cadastrada com este domínio personalizado.",
        409
      );
    }
  }

  const passwordHash = await hashPassword(data.adminUser.password);

  try {
    return await prisma.$transaction(async (tx) => {
      const chamber = await tx.chamber.create({
        data: {
          slug: data.slug,
          customDomain: normalizedCustomDomain,
          name: data.name,
          officialName: data.officialName,
          cnpj: data.cnpj,
          municipality: data.municipality,
          state: data.state,
          address: data.address,
          phone: data.phone,
          email: data.email,
          dpoName: data.dpoName,
          dpoEmail: data.dpoEmail,
          isActive: true,
        },
      });

      await tx.chamberRegimentConfig.create({
        data: {
          chamberId: chamber.id,
          councilorsCount: data.councilorsCount,
          legislativePeriodsJson:
            DEFAULT_LEGISLATIVE_PERIODS as unknown as Prisma.InputJsonValue,
          tribuneTimesJson: DEFAULT_TRIBUNE_TIMES as unknown as Prisma.InputJsonValue,
          plenaryLatitude: data.plenaryLatitude ?? -5.8266,
          plenaryLongitude: data.plenaryLongitude ?? -42.7397,
          plenaryRadiusMeters: data.plenaryRadiusMeters ?? 150,
          plenaryWifiCidrs:
            data.plenaryWifiCidrs && data.plenaryWifiCidrs.length > 0
              ? data.plenaryWifiCidrs
              : [...DEFAULT_PLENARY_WIFI_CIDRS],
        },
      });

      let createdCommitteesCount = 0;
      if (data.createDefaultCommittees) {
        await tx.committee.createMany({
          data: DEFAULT_PERMANENT_COMMITTEES.map((committee) => ({
            chamberId: chamber.id,
            code: committee.code,
            name: committee.name,
            description: committee.description,
            type: committee.type,
            orderIndex: committee.orderIndex,
            isMandatoryFirst: committee.isMandatoryFirst,
            isActive: true,
          })),
        });
        createdCommitteesCount = DEFAULT_PERMANENT_COMMITTEES.length;
      }

      const defaultCriteria = buildDefaultPntpCriteria(chamber.id);
      await tx.pntpCriterion.createMany({
        data: defaultCriteria,
      });
      const createdCriteriaCount = defaultCriteria.length;

      const adminUser = await tx.user.create({
        data: {
          chamberId: chamber.id,
          name: data.adminUser.name,
          email: data.adminUser.email,
          passwordHash,
          role: "CHAMBER_ADMIN",
          isActive: true,
        },
        select: {
          id: true,
          chamberId: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          createdAt: true,
        },
      });

      await tx.auditLog.create({
        data: {
          chamberId: chamber.id,
          userId: actorUserId,
          userRole: context?.actorRole ?? "SUPER_ADMIN",
          action: "CHAMBER_PROVISIONED",
          entityType: "Chamber",
          entityId: chamber.id,
          ipAddress: context?.ipAddress ?? null,
          userAgent: context?.userAgent ?? null,
          payloadJson: {
            slug: chamber.slug,
            customDomain: chamber.customDomain,
            councilorsCount: data.councilorsCount,
            createdCommitteesCount,
            createdCriteriaCount,
            adminUserId: adminUser.id,
            adminEmail: adminUser.email,
          },
        },
      });

      return {
        chamber,
        adminUser,
        createdCommitteesCount,
        createdCriteriaCount,
      };
    });
  } catch (error) {
    if (error instanceof AdminChamberServiceError) {
      throw error;
    }
    if (isPrismaUniqueError(error)) {
      throw new AdminChamberServiceError(
        "Já existe uma Câmara ou usuário administrador com os identificadores informados.",
        409
      );
    }
    throw error;
  }
}

export async function updateChamberAdmin(
  chamberId: string,
  input: UpdateChamberAdminInput,
  actorUserId: string,
  context?: AdminAuditContext
) {
  const parsedResult = updateChamberAdminSchema.safeParse(input);
  if (!parsedResult.success) {
    throw new AdminChamberServiceError(getZodErrorMessage(parsedResult.error), 400);
  }

  const data = parsedResult.data;

  const existing = await prisma.chamber.findUnique({
    where: { id: chamberId },
  });
  if (!existing) {
    throw new AdminChamberServiceError("Câmara não encontrada.", 404);
  }

  let normalizedCustomDomain: string | null | undefined = undefined;
  if (data.customDomain !== undefined) {
    normalizedCustomDomain = normalizeCustomDomain(data.customDomain);
    if (normalizedCustomDomain !== null) {
      const domainConflict = await prisma.chamber.findFirst({
        where: {
          customDomain: { equals: normalizedCustomDomain, mode: "insensitive" },
          id: { not: chamberId },
        },
        select: { id: true },
      });
      if (domainConflict) {
        throw new AdminChamberServiceError(
          "Já existe outra Câmara utilizando este domínio personalizado.",
          409
        );
      }
    }
  }

  try {
    return await prisma.$transaction(async (tx) => {
      if (data.isActive === false) {
        const actor = await tx.user.findUnique({
          where: { id: actorUserId },
          select: { chamberId: true },
        });
        if (actor?.chamberId === chamberId) {
          throw new AdminChamberServiceError(
            "Não é permitido suspender a Câmara à qual sua conta de administrador está vinculada.",
            409
          );
        }
      }

      const updateData: Prisma.ChamberUpdateInput = {};
      if (data.name !== undefined) updateData.name = data.name;
      if (normalizedCustomDomain !== undefined) {
        updateData.customDomain = normalizedCustomDomain;
      }
      if (data.isActive !== undefined) updateData.isActive = data.isActive;
      if (data.primaryColor !== undefined) updateData.primaryColor = data.primaryColor;
      if (data.secondaryColor !== undefined) {
        updateData.secondaryColor = data.secondaryColor;
      }
      if (data.accentColor !== undefined) updateData.accentColor = data.accentColor;

      const chamber = await tx.chamber.update({
        where: { id: chamberId },
        data: updateData,
      });

      let revokedSessionsCount = 0;
      if (data.isActive === false) {
        const revoked = await tx.userSession.updateMany({
          where: { chamberId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        revokedSessionsCount = revoked.count;
      }

      const action =
        data.isActive === false
          ? "CHAMBER_SUSPENDED"
          : existing.isActive === false && data.isActive === true
            ? "CHAMBER_REACTIVATED"
            : "CHAMBER_ADMIN_UPDATED";

      await tx.auditLog.create({
        data: {
          chamberId,
          userId: actorUserId,
          userRole: context?.actorRole ?? "SUPER_ADMIN",
          action,
          entityType: "Chamber",
          entityId: chamberId,
          ipAddress: context?.ipAddress ?? null,
          userAgent: context?.userAgent ?? null,
          payloadJson: {
            updatedFields: Object.keys(updateData),
            isActive: chamber.isActive,
            customDomain: chamber.customDomain,
            revokedSessionsCount,
          },
        },
      });

      return {
        chamber,
        revokedSessionsCount,
      };
    });
  } catch (error) {
    if (error instanceof AdminChamberServiceError) {
      throw error;
    }
    if (isPrismaUniqueError(error)) {
      throw new AdminChamberServiceError(
        "Já existe outra Câmara utilizando este domínio personalizado.",
        409
      );
    }
    throw error;
  }
}
