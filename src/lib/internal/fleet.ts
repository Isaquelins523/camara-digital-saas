import type {
  AlertSeverity,
  FuelAlertType,
  FuelType,
  Prisma,
  UserRole,
  VehicleStatus,
} from "@prisma/client";
import { z } from "zod";
import { createAuditLog } from "@/lib/audit";
import type { ExportColumn } from "@/lib/export";
import { formatCurrencyBRL, formatDateBR, formatDateTimeBR, maskCpf, normalizeSearchText } from "@/lib/format";
import { assertChamberId, prisma } from "@/lib/prisma";
import { hasPermission, isSafeUploadOrHttpUrl } from "@/lib/rbac";

export const VEHICLE_STATUS_LABELS: Record<VehicleStatus, string> = {
  ACTIVE: "Ativo",
  MAINTENANCE: "Em Manutenção",
  INACTIVE: "Inativo",
};

export const FUEL_TYPE_LABELS: Record<FuelType, string> = {
  GASOLINA: "Gasolina",
  ETANOL: "Etanol",
  DIESEL: "Diesel",
  FLEX: "Flex",
};

export const FUEL_ALERT_TYPE_LABELS: Record<FuelAlertType, string> = {
  OVER_TANK_CAPACITY: "Acima da Capacidade do Tanque",
  OUT_OF_RANGE_KML: "Consumo (km/L) Fora da Faixa",
  ODOMETER_ROLLBACK: "Tentativa de Regressão de Hodômetro",
  WEEKEND_FUELING: "Abastecimento em Fim de Semana",
  MULTIPLE_DAILY_FUELING: "Múltiplos Abastecimentos no Mesmo Dia",
  MONTHLY_QUOTA_EXCEEDED: "Cota Mensal Excedida",
};

export const createVehicleSchema = z
  .object({
    plate: z.string().trim().min(6, "Placa inválida.").max(12),
    brand: z.string().trim().min(2, "Marca é obrigatória.").max(80),
    model: z.string().trim().min(1, "Modelo é obrigatório.").max(120),
    year: z.coerce.number().int().min(1980).max(2100),
    fuelType: z.enum(["GASOLINA", "ETANOL", "DIESEL", "FLEX"]),
    tankCapacityLiters: z.coerce.number().positive("Capacidade do tanque deve ser positiva."),
    expectedMinKmPerLiter: z.coerce.number().positive("Consumo mínimo deve ser positivo."),
    expectedMaxKmPerLiter: z.coerce.number().positive("Consumo máximo deve ser positivo."),
    currentOdometerKm: z.coerce.number().int().min(0, "Hodômetro não pode ser negativo.").default(0),
    monthlyQuotaLiters: z.coerce.number().positive("Cota mensal deve ser positiva."),
    department: z.string().trim().min(2, "Departamento é obrigatório.").max(160),
    status: z.enum(["ACTIVE", "MAINTENANCE", "INACTIVE"]).default("ACTIVE"),
    isPublic: z.boolean().default(true),
  })
  .superRefine((val, ctx) => {
    if (val.expectedMinKmPerLiter > val.expectedMaxKmPerLiter) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["expectedMaxKmPerLiter"],
        message: "Consumo máximo (km/L) deve ser maior ou igual ao mínimo.",
      });
    }
  });

export const updateVehicleSchema = z.object({
  brand: z.string().trim().min(2).max(80).optional(),
  model: z.string().trim().min(1).max(120).optional(),
  year: z.coerce.number().int().min(1980).max(2100).optional(),
  fuelType: z.enum(["GASOLINA", "ETANOL", "DIESEL", "FLEX"]).optional(),
  tankCapacityLiters: z.coerce.number().positive().optional(),
  expectedMinKmPerLiter: z.coerce.number().positive().optional(),
  expectedMaxKmPerLiter: z.coerce.number().positive().optional(),
  monthlyQuotaLiters: z.coerce.number().positive().optional(),
  department: z.string().trim().min(2).max(160).optional(),
  status: z.enum(["ACTIVE", "MAINTENANCE", "INACTIVE"]).optional(),
  isPublic: z.boolean().optional(),
});

export const createDriverSchema = z.object({
  name: z.string().trim().min(3, "Nome do motorista é obrigatório.").max(160),
  cpf: z.string().trim().min(11).max(20).optional(),
  cpfMasked: z.string().trim().min(11).max(20).optional(),
  cnhNumber: z.string().trim().min(5, "Número da CNH é obrigatório.").max(30),
  cnhCategory: z.string().trim().min(1, "Categoria da CNH é obrigatória.").max(10),
  cnhExpiresAt: z.coerce.date(),
  isActive: z.boolean().default(true),
});

export const updateDriverSchema = z.object({
  name: z.string().trim().min(3).max(160).optional(),
  cnhCategory: z.string().trim().min(1).max(10).optional(),
  cnhExpiresAt: z.coerce.date().optional(),
  isActive: z.boolean().optional(),
});

export const createFuelLogSchema = z.object({
  vehicleId: z.string().trim().min(1, "Veículo é obrigatório."),
  driverId: z.string().trim().min(1, "Motorista é obrigatório."),
  contractId: z.string().trim().optional().nullable(),
  requisitionNumber: z.string().trim().min(2).max(60).optional(),
  stationName: z.string().trim().min(2, "Posto de combustível é obrigatório.").max(160),
  fuelType: z.enum(["GASOLINA", "ETANOL", "DIESEL", "FLEX"]),
  liters: z.coerce.number().positive("Litros deve ser maior que zero."),
  unitPrice: z.coerce.number().positive("Valor unitário deve ser maior que zero."),
  odometerKm: z.coerce.number().int().positive("Hodômetro deve ser positivo."),
  invoiceNumber: z.string().trim().max(80).optional().nullable(),
  odometerPhotoUrl: z.preprocess(
    (val) => {
      if (val === undefined) return undefined;
      if (val === null) return null;
      if (typeof val === "string") {
        const trimmed = val.trim();
        return trimmed === "" ? null : trimmed;
      }
      return val;
    },
    z
      .string()
      .max(500)
      .refine(
        isSafeUploadOrHttpUrl,
        "Informe uma URL segura (/api/uploads/... ou http(s)://...) para o comprovante."
      )
      .nullable()
      .optional()
  ),
  fueledAt: z.coerce.date().optional(),
});

export const resolveFuelAlertSchema = z.object({
  resolvedNote: z
    .string()
    .trim()
    .min(3, "Informe a justificativa/providência para resolução do alerta.")
    .max(1000),
});

export function normalizeDriverCpf(input: { cpf?: string; cpfMasked?: string }): string {
  const raw = input.cpfMasked?.trim() || input.cpf?.trim() || "";
  if (!raw) return "***.***.***-**";
  if (raw.includes("*")) return raw;
  return maskCpf(raw);
}

export function getFortalezaDateParts(date: Date): {
  year: number;
  month: number;
  day: number;
  isWeekend: boolean;
  dayStart: Date;
  dayEnd: Date;
  monthStart: Date;
  monthEnd: Date;
} {
  const dateStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Fortaleza",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

  const [yearStr, monthStr, dayStr] = dateStr.split("-");
  const year = Number.parseInt(yearStr, 10);
  const month = Number.parseInt(monthStr, 10);
  const day = Number.parseInt(dayStr, 10);

  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Fortaleza",
    weekday: "short",
  }).format(date);

  const isWeekend = weekday === "Sat" || weekday === "Sun";
  const dayStart = new Date(`${yearStr}-${monthStr}-${dayStr}T00:00:00-03:00`);
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

  const monthStart = new Date(`${yearStr}-${monthStr}-01T00:00:00-03:00`);
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextMonthYear = month === 12 ? year + 1 : year;
  const monthEnd = new Date(
    `${String(nextMonthYear).padStart(4, "0")}-${String(nextMonth).padStart(2, "0")}-01T00:00:00-03:00`
  );

  return {
    year,
    month,
    day,
    isWeekend,
    dayStart,
    dayEnd,
    monthStart,
    monthEnd,
  };
}

export interface DetectedFuelAnomaly {
  alertType: FuelAlertType;
  severity: AlertSeverity;
  title: string;
  description: string;
}

export function detectFuelAnomalies(params: {
  vehiclePlate: string;
  tankCapacityLiters: number;
  expectedMinKmPerLiter: number;
  expectedMaxKmPerLiter: number;
  monthlyQuotaLiters: number;
  liters: number;
  calculatedKmPerLiter: number | null;
  fueledAt: Date;
  sameDayExistingCount: number;
  monthlyLitersBefore: number;
}): DetectedFuelAnomaly[] {
  const anomalies: DetectedFuelAnomaly[] = [];
  const { isWeekend } = getFortalezaDateParts(params.fueledAt);

  if (params.liters > params.tankCapacityLiters) {
    anomalies.push({
      alertType: "OVER_TANK_CAPACITY",
      severity: "RED",
      title: `Abastecimento acima do tanque (${params.vehiclePlate})`,
      description: `Registrados ${params.liters.toFixed(2)} L, acima da capacidade nominal de ${params.tankCapacityLiters.toFixed(2)} L do veículo ${params.vehiclePlate}.`,
    });
  }

  if (
    params.calculatedKmPerLiter !== null &&
    (params.calculatedKmPerLiter < params.expectedMinKmPerLiter ||
      params.calculatedKmPerLiter > params.expectedMaxKmPerLiter)
  ) {
    anomalies.push({
      alertType: "OUT_OF_RANGE_KML",
      severity: "RED",
      title: `Consumo fora da faixa em ${params.vehiclePlate} (${params.calculatedKmPerLiter.toFixed(2)} km/L)`,
      description: `Consumo calculado de ${params.calculatedKmPerLiter.toFixed(2)} km/L está fora da faixa esperada (${params.expectedMinKmPerLiter.toFixed(1)} a ${params.expectedMaxKmPerLiter.toFixed(1)} km/L).`,
    });
  }

  if (isWeekend) {
    anomalies.push({
      alertType: "WEEKEND_FUELING",
      severity: "ORANGE",
      title: `Abastecimento em fim de semana (${params.vehiclePlate})`,
      description: `Abastecimento efetuado em fim de semana (${formatDateTimeBR(params.fueledAt)}) para o veículo ${params.vehiclePlate}. Requer conferência de justificativa institucional.`,
    });
  }

  if (params.sameDayExistingCount >= 1) {
    anomalies.push({
      alertType: "MULTIPLE_DAILY_FUELING",
      severity: "ORANGE",
      title: `Múltiplos abastecimentos no mesmo dia (${params.vehiclePlate})`,
      description: `Foram registrados ${params.sameDayExistingCount + 1} abastecimentos no mesmo dia para o veículo ${params.vehiclePlate}.`,
    });
  }

  const totalMonthLiters = params.monthlyLitersBefore + params.liters;
  if (totalMonthLiters > params.monthlyQuotaLiters) {
    anomalies.push({
      alertType: "MONTHLY_QUOTA_EXCEEDED",
      severity: "RED",
      title: `Cota mensal excedida (${params.vehiclePlate})`,
      description: `Volume acumulado no mês (${totalMonthLiters.toFixed(2)} L) ultrapassou a cota mensal autorizada de ${params.monthlyQuotaLiters.toFixed(2)} L para ${params.vehiclePlate}.`,
    });
  }

  return anomalies;
}

export interface ContractFuelBalance {
  contractId: string;
  contractNumber: string;
  supplierName: string;
  object: string;
  status: string;
  totalValue: number;
  consumedValue: number;
  remainingBalance: number;
}

export async function getChamberContractsWithFuelBalance(
  chamberIdInput: string,
  tx?: Prisma.TransactionClient
): Promise<ContractFuelBalance[]> {
  const chamberId = assertChamberId(chamberIdInput);
  const db = tx ?? prisma;

  const [contracts, grouped] = await Promise.all([
    db.contract.findMany({
      where: { chamberId },
      orderBy: [{ status: "asc" }, { startDate: "desc" }],
    }),
    db.fuelLog.groupBy({
      by: ["contractId"],
      where: { chamberId, contractId: { not: null } },
      _sum: { totalValue: true },
    }),
  ]);

  const consumedMap = new Map<string, number>();
  for (const row of grouped) {
    if (row.contractId) {
      consumedMap.set(row.contractId, Number(row._sum.totalValue ?? 0));
    }
  }

  return contracts.map((c) => {
    const totalValue = Number(c.totalValue);
    const consumedValue = Number((consumedMap.get(c.id) ?? 0).toFixed(2));
    return {
      contractId: c.id,
      contractNumber: c.contractNumber,
      supplierName: c.supplierName,
      object: c.object,
      status: c.status,
      totalValue,
      consumedValue,
      remainingBalance: Number((totalValue - consumedValue).toFixed(2)),
    };
  });
}

export async function computeContractFuelBalance(
  chamberIdInput: string,
  contractId: string,
  tx?: Prisma.TransactionClient
): Promise<ContractFuelBalance | null> {
  const chamberId = assertChamberId(chamberIdInput);
  const db = tx ?? prisma;

  const contract = await db.contract.findFirst({
    where: { id: contractId, chamberId },
  });
  if (!contract) return null;

  const sumAgg = await db.fuelLog.aggregate({
    where: { chamberId, contractId },
    _sum: { totalValue: true },
  });

  const totalValue = Number(contract.totalValue);
  const consumedValue = Number(Number(sumAgg._sum.totalValue ?? 0).toFixed(2));
  return {
    contractId: contract.id,
    contractNumber: contract.contractNumber,
    supplierName: contract.supplierName,
    object: contract.object,
    status: contract.status,
    totalValue,
    consumedValue,
    remainingBalance: Number((totalValue - consumedValue).toFixed(2)),
  };
}

async function generateNextRequisitionNumber(
  chamberId: string,
  year: number,
  tx: Prisma.TransactionClient
): Promise<string> {
  const prefix = `REQ-COMB-${year}-`;
  const existing = await tx.fuelLog.findMany({
    where: { chamberId, requisitionNumber: { startsWith: prefix } },
    select: { requisitionNumber: true },
  });
  let maxSeq = 0;
  for (const row of existing) {
    const parsed = Number.parseInt(row.requisitionNumber.slice(prefix.length), 10);
    if (Number.isFinite(parsed) && parsed > maxSeq) {
      maxSeq = parsed;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}

export interface CreateFuelLogSuccess {
  ok: true;
  fuelLog: Awaited<ReturnType<typeof prisma.fuelLog.create>>;
  alerts: Awaited<ReturnType<typeof prisma.fuelAlert.create>>[];
  contractBalance: ContractFuelBalance | null;
}

export interface CreateFuelLogFailure {
  ok: false;
  status: number;
  code: string;
  error: string;
}

/**
 * Registra abastecimento com travas antifraude atômicas, segregação de função,
 * cálculo de km/L, atualização de saldo contratual e geração sincronizada de alertas.
 */
export async function createFuelLogWithAntifraud(params: {
  chamberId: string;
  session: {
    userId: string;
    role: UserRole;
    name: string;
  };
  input: z.infer<typeof createFuelLogSchema>;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<CreateFuelLogSuccess | CreateFuelLogFailure> {
  const chamberId = assertChamberId(params.chamberId);

  if (!hasPermission(params.session.role, "fleet:manage")) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN_ROLE",
      error: "Perfil sem permissão para autorizar abastecimentos.",
    };
  }

  const fueledAt = params.input.fueledAt ?? new Date();

  const [vehicle, driver, actorUser] = await Promise.all([
    prisma.vehicle.findFirst({
      where: { id: params.input.vehicleId, chamberId },
    }),
    prisma.driver.findFirst({
      where: { id: params.input.driverId, chamberId },
    }),
    prisma.user.findFirst({
      where: { id: params.session.userId, chamberId },
      select: { id: true, name: true, cpfMasked: true },
    }),
  ]);

  if (!vehicle) {
    return {
      ok: false,
      status: 404,
      code: "VEHICLE_NOT_FOUND",
      error: "Veículo não encontrado nesta Câmara.",
    };
  }

  if (!driver) {
    return {
      ok: false,
      status: 404,
      code: "DRIVER_NOT_FOUND",
      error: "Motorista não encontrado nesta Câmara.",
    };
  }

  // 1) Bloqueia veículo inativo ou em manutenção
  if (vehicle.status !== "ACTIVE") {
    return {
      ok: false,
      status: 400,
      code: "VEHICLE_NOT_ACTIVE",
      error: `Veículo ${vehicle.plate} encontra-se ${VEHICLE_STATUS_LABELS[vehicle.status]} e não pode receber abastecimento.`,
    };
  }

  // 2) Bloqueia motorista inativo ou com CNH vencida
  if (!driver.isActive) {
    return {
      ok: false,
      status: 400,
      code: "DRIVER_INACTIVE",
      error: `Motorista ${driver.name} está inativo no cadastro da frota.`,
    };
  }
  if (driver.cnhExpiresAt.getTime() < fueledAt.getTime()) {
    return {
      ok: false,
      status: 400,
      code: "DRIVER_CNH_EXPIRED",
      error: `CNH nº ${driver.cnhNumber} do motorista ${driver.name} está vencida desde ${formatDateBR(driver.cnhExpiresAt)}.`,
    };
  }

  // 4) Segregação de funções (gestor autorizador não pode ser o próprio motorista)
  const actorNameNorm = normalizeSearchText(actorUser?.name ?? params.session.name);
  const driverNameNorm = normalizeSearchText(driver.name);
  const sameCpf =
    Boolean(actorUser?.cpfMasked && driver.cpfMasked) &&
    actorUser!.cpfMasked!.trim() !== "***.***.***-**" &&
    actorUser!.cpfMasked!.trim() === driver.cpfMasked.trim();

  if (actorNameNorm === driverNameNorm || sameCpf) {
    return {
      ok: false,
      status: 400,
      code: "SEGREGATED_DUTY_VIOLATION",
      error:
        "Violação de segregação de funções: o gestor que autoriza o abastecimento não pode ser o mesmo motorista.",
    };
  }

  // 3) Bloqueio rigoroso de regressão de hodômetro (422 + AuditLog imutável)
  if (params.input.odometerKm <= vehicle.currentOdometerKm) {
    await createAuditLog({
      chamberId,
      userId: params.session.userId,
      userRole: params.session.role,
      action: "FUEL_ODOMETER_ROLLBACK_REJECTED",
      entityType: "Vehicle",
      entityId: vehicle.id,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      payload: {
        vehiclePlate: vehicle.plate,
        driverId: driver.id,
        driverName: driver.name,
        attemptedOdometerKm: params.input.odometerKm,
        currentOdometerKm: vehicle.currentOdometerKm,
        requisitionNumber: params.input.requisitionNumber ?? null,
      },
    });

    return {
      ok: false,
      status: 422,
      code: "FUEL_ODOMETER_ROLLBACK_REJECTED",
      error: `Hodômetro informado (${params.input.odometerKm} km) não pode ser menor ou igual ao hodômetro atual do veículo (${vehicle.currentOdometerKm} km).`,
    };
  }

  // Valida contrato vinculado (se fornecido, exige pertencimento à mesma Câmara; senão tenta localizar contrato de combustível ativo)
  let resolvedContractId: string | null = null;
  if (params.input.contractId) {
    const contract = await prisma.contract.findFirst({
      where: { id: params.input.contractId, chamberId },
      select: { id: true, status: true },
    });
    if (!contract) {
      return {
        ok: false,
        status: 404,
        code: "CONTRACT_NOT_FOUND",
        error: "Contrato informado não encontrado nesta Câmara.",
      };
    }
    if (contract.status !== "ACTIVE" && contract.status !== "ADDENDUM") {
      return {
        ok: false,
        status: 400,
        code: "CONTRACT_NOT_ACTIVE",
        error: "O contrato selecionado não está ativo para novos abastecimentos.",
      };
    }
    resolvedContractId = contract.id;
  } else {
    const activeFuelContract = await prisma.contract.findFirst({
      where: {
        chamberId,
        status: { in: ["ACTIVE", "ADDENDUM"] },
        OR: [
          { object: { contains: "combust", mode: "insensitive" } },
          { contractNumber: { contains: "COMB", mode: "insensitive" } },
        ],
      },
      orderBy: { startDate: "desc" },
      select: { id: true },
    });
    resolvedContractId = activeFuelContract?.id ?? null;
  }

  const { year, dayStart, dayEnd, monthStart, monthEnd } = getFortalezaDateParts(fueledAt);
  const totalValueNum = Number((params.input.liters * params.input.unitPrice).toFixed(2));

  try {
    const txResult = await prisma.$transaction(async (tx) => {
      // Lock otimista atômico garantindo ausência de regressão concorrente
      const freshVehicle = await tx.vehicle.findFirst({
        where: { id: vehicle.id, chamberId },
      });

      if (!freshVehicle || params.input.odometerKm <= freshVehicle.currentOdometerKm) {
        return { rollbackAttempt: true as const, currentKm: freshVehicle?.currentOdometerKm ?? vehicle.currentOdometerKm };
      }

      const odometerUpdate = await tx.vehicle.updateMany({
        where: {
          id: vehicle.id,
          chamberId,
          status: "ACTIVE",
          currentOdometerKm: freshVehicle.currentOdometerKm,
        },
        data: {
          currentOdometerKm: params.input.odometerKm,
        },
      });

      if (odometerUpdate.count === 0) {
        throw new Error("CONCURRENT_ODOMETER_CONFLICT");
      }

      const previousOdometerKm = freshVehicle.currentOdometerKm;
      const distanceKm = params.input.odometerKm - previousOdometerKm;
      const calculatedKmPerLiter =
        params.input.liters > 0
          ? Number((distanceKm / params.input.liters).toFixed(2))
          : null;

      const [sameDayExistingCount, monthlyAgg, requisitionNumber] = await Promise.all([
        tx.fuelLog.count({
          where: {
            chamberId,
            vehicleId: vehicle.id,
            fueledAt: { gte: dayStart, lt: dayEnd },
          },
        }),
        tx.fuelLog.aggregate({
          where: {
            chamberId,
            vehicleId: vehicle.id,
            fueledAt: { gte: monthStart, lt: monthEnd },
          },
          _sum: { liters: true },
        }),
        params.input.requisitionNumber
          ? Promise.resolve(params.input.requisitionNumber.trim().toUpperCase())
          : generateNextRequisitionNumber(chamberId, year, tx),
      ]);

      const anomalies = detectFuelAnomalies({
        vehiclePlate: freshVehicle.plate,
        tankCapacityLiters: freshVehicle.tankCapacityLiters,
        expectedMinKmPerLiter: freshVehicle.expectedMinKmPerLiter,
        expectedMaxKmPerLiter: freshVehicle.expectedMaxKmPerLiter,
        monthlyQuotaLiters: freshVehicle.monthlyQuotaLiters,
        liters: params.input.liters,
        calculatedKmPerLiter,
        fueledAt,
        sameDayExistingCount,
        monthlyLitersBefore: Number(monthlyAgg._sum.liters ?? 0),
      });

      const fuelLog = await tx.fuelLog.create({
        data: {
          chamberId,
          vehicleId: vehicle.id,
          driverId: driver.id,
          contractId: resolvedContractId,
          requisitionNumber,
          stationName: params.input.stationName,
          fuelType: params.input.fuelType,
          liters: params.input.liters,
          unitPrice: params.input.unitPrice.toFixed(3),
          totalValue: totalValueNum.toFixed(2),
          odometerKm: params.input.odometerKm,
          previousOdometerKm,
          distanceKm,
          calculatedKmPerLiter,
          invoiceNumber: params.input.invoiceNumber ?? null,
          odometerPhotoUrl: params.input.odometerPhotoUrl ?? null,
          authorizedByUserId: params.session.userId,
          fueledAt,
          hasAnomaly: anomalies.length > 0,
        },
      });

      const createdAlerts = [];
      for (const anomaly of anomalies) {
        const fuelAlert = await tx.fuelAlert.create({
          data: {
            chamberId,
            fuelLogId: fuelLog.id,
            vehicleId: vehicle.id,
            alertType: anomaly.alertType,
            severity: anomaly.severity,
            description: anomaly.description,
          },
        });
        createdAlerts.push(fuelAlert);

        await tx.pntpAlertNotification.create({
          data: {
            chamberId,
            sourceType: "FUEL_ANOMALY",
            sourceId: fuelAlert.id,
            severity: anomaly.severity,
            title: anomaly.title,
            message: anomaly.description,
            channel: "PANEL",
            recipientRole: "INTERNAL_CONTROL",
            escalatedToInternalControl: anomaly.severity === "RED",
          },
        });
      }

      await tx.auditLog.create({
        data: {
          chamberId,
          userId: params.session.userId,
          userRole: params.session.role,
          action: "FUEL_LOG_CREATED",
          entityType: "FuelLog",
          entityId: fuelLog.id,
          ipAddress: params.ipAddress ?? null,
          userAgent: params.userAgent ?? null,
          payloadJson: {
            requisitionNumber,
            vehicleId: vehicle.id,
            vehiclePlate: freshVehicle.plate,
            driverId: driver.id,
            contractId: resolvedContractId,
            liters: params.input.liters,
            totalValue: totalValueNum,
            previousOdometerKm,
            odometerKm: params.input.odometerKm,
            calculatedKmPerLiter,
            anomaliesCount: anomalies.length,
          },
        },
      });

      const contractBalance = resolvedContractId
        ? await computeContractFuelBalance(chamberId, resolvedContractId, tx)
        : null;

      return {
        rollbackAttempt: false as const,
        fuelLog,
        alerts: createdAlerts,
        contractBalance,
      };
    });

    if (txResult.rollbackAttempt) {
      await createAuditLog({
        chamberId,
        userId: params.session.userId,
        userRole: params.session.role,
        action: "FUEL_ODOMETER_ROLLBACK_REJECTED",
        entityType: "Vehicle",
        entityId: vehicle.id,
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
        payload: {
          attemptedOdometerKm: params.input.odometerKm,
          currentOdometerKm: txResult.currentKm,
        },
      });

      return {
        ok: false,
        status: 422,
        code: "FUEL_ODOMETER_ROLLBACK_REJECTED",
        error: `Hodômetro informado (${params.input.odometerKm} km) não pode ser menor ou igual ao hodômetro atual (${txResult.currentKm} km).`,
      };
    }

    return {
      ok: true,
      fuelLog: txResult.fuelLog,
      alerts: txResult.alerts,
      contractBalance: txResult.contractBalance,
    };
  } catch (err) {
    if (err instanceof Error && err.message === "CONCURRENT_ODOMETER_CONFLICT") {
      return {
        ok: false,
        status: 409,
        code: "CONCURRENT_ODOMETER_CONFLICT",
        error: "Conflito de atualização concorrente no hodômetro do veículo. Tente novamente.",
      };
    }
    throw err;
  }
}

export const FUEL_LOG_EXPORT_COLUMNS: ExportColumn[] = [
  { key: "requisitionNumber", header: "Requisição", width: 18 },
  { key: "fueledAtLabel", header: "Data/Hora", width: 18 },
  { key: "vehiclePlate", header: "Placa", width: 12 },
  { key: "vehicleModel", header: "Veículo", width: 24 },
  { key: "driverName", header: "Motorista", width: 24 },
  { key: "stationName", header: "Posto", width: 24 },
  { key: "fuelTypeLabel", header: "Combustível", width: 14 },
  { key: "litersLabel", header: "Litros", width: 12 },
  { key: "totalValueLabel", header: "Valor Total", width: 16 },
  { key: "odometerLabel", header: "Hodômetro", width: 14 },
  { key: "kmlLabel", header: "km/L", width: 10 },
  { key: "anomalyLabel", header: "Anomalia", width: 12 },
];

export function formatFuelLogExportRow(log: {
  requisitionNumber: string;
  fueledAt: Date;
  fuelType: FuelType;
  liters: number;
  totalValue: Prisma.Decimal | number | string;
  odometerKm: number;
  calculatedKmPerLiter: number | null;
  stationName: string;
  hasAnomaly: boolean;
  vehicle: { plate: string; model: string };
  driver: { name: string };
}) {
  return {
    requisitionNumber: log.requisitionNumber,
    fueledAtLabel: formatDateTimeBR(log.fueledAt),
    vehiclePlate: log.vehicle.plate,
    vehicleModel: log.vehicle.model,
    driverName: log.driver.name,
    stationName: log.stationName,
    fuelTypeLabel: FUEL_TYPE_LABELS[log.fuelType],
    litersLabel: log.liters.toFixed(2),
    totalValueLabel: formatCurrencyBRL(log.totalValue),
    odometerLabel: `${log.odometerKm} km`,
    kmlLabel: log.calculatedKmPerLiter !== null ? log.calculatedKmPerLiter.toFixed(2) : "—",
    anomalyLabel: log.hasAnomaly ? "SIM" : "NÃO",
  };
}
