/**
 * RBAC por Perfil — Câmara Digital SaaS
 * Arquivo isomórfico (sem imports Node-only) para uso em Middleware, Server e Client Components.
 */

export type AppUserRole =
  | "SUPER_ADMIN"
  | "CHAMBER_ADMIN"
  | "PRESIDENT"
  | "BOARD_MEMBER"
  | "COUNCILOR"
  | "LEGISLATIVE_SECRETARY"
  | "LEGAL_COUNSEL"
  | "INTERNAL_CONTROL"
  | "TRANSPARENCY_EDITOR"
  | "ASSET_FLEET_MANAGER";

export type Permission =
  | "chamber:manage"
  | "users:manage"
  | "legislative:protocol"
  | "legislative:triage"
  | "legislative:dispatch"
  | "legislative:committee_vote"
  | "legislative:committee_avocate"
  | "legislative:amendment_create"
  | "legislative:agenda_manage"
  | "legislative:agenda_lock_override"
  | "plenary:manage_session"
  | "plenary:checkin"
  | "plenary:vote"
  | "plenary:contingency_vote"
  | "plenary:minutes_finalize"
  | "transparency:manage"
  | "transparency:declare_non_occurrence"
  | "pntp:alerts_view"
  | "pntp:alerts_escalate"
  | "assets:manage"
  | "fleet:manage"
  | "audit:view";

const ALL_PERMISSIONS: Permission[] = [
  "chamber:manage",
  "users:manage",
  "legislative:protocol",
  "legislative:triage",
  "legislative:dispatch",
  "legislative:committee_vote",
  "legislative:committee_avocate",
  "legislative:amendment_create",
  "legislative:agenda_manage",
  "legislative:agenda_lock_override",
  "plenary:manage_session",
  "plenary:checkin",
  "plenary:vote",
  "plenary:contingency_vote",
  "plenary:minutes_finalize",
  "transparency:manage",
  "transparency:declare_non_occurrence",
  "pntp:alerts_view",
  "pntp:alerts_escalate",
  "assets:manage",
  "fleet:manage",
  "audit:view",
];

export const ROLE_PERMISSIONS: Record<AppUserRole, readonly Permission[]> = {
  SUPER_ADMIN: ALL_PERMISSIONS,
  CHAMBER_ADMIN: [
    "chamber:manage",
    "users:manage",
    "legislative:protocol",
    "legislative:triage",
    "legislative:agenda_manage",
    "plenary:manage_session",
    "plenary:minutes_finalize",
    "transparency:manage",
    "transparency:declare_non_occurrence",
    "pntp:alerts_view",
    "assets:manage",
    "fleet:manage",
    "audit:view",
  ],
  PRESIDENT: [
    "legislative:dispatch",
    "legislative:committee_avocate",
    "legislative:amendment_create",
    "legislative:agenda_manage",
    "legislative:agenda_lock_override",
    "plenary:manage_session",
    "plenary:checkin",
    "plenary:vote",
    "plenary:contingency_vote",
    "plenary:minutes_finalize",
    "pntp:alerts_view",
    "audit:view",
  ],
  BOARD_MEMBER: [
    "legislative:protocol",
    "legislative:committee_vote",
    "legislative:amendment_create",
    "legislative:agenda_manage",
    "plenary:manage_session",
    "plenary:checkin",
    "plenary:vote",
    "plenary:contingency_vote",
    "pntp:alerts_view",
  ],
  COUNCILOR: [
    "legislative:protocol",
    "legislative:committee_vote",
    "legislative:amendment_create",
    "plenary:checkin",
    "plenary:vote",
  ],
  LEGISLATIVE_SECRETARY: [
    "legislative:protocol",
    "legislative:triage",
    "legislative:agenda_manage",
    "plenary:manage_session",
    "plenary:contingency_vote",
    "plenary:minutes_finalize",
    "transparency:manage",
    "pntp:alerts_view",
  ],
  LEGAL_COUNSEL: [
    "legislative:triage",
    "pntp:alerts_view",
    "audit:view",
  ],
  INTERNAL_CONTROL: [
    "legislative:triage",
    "transparency:manage",
    "transparency:declare_non_occurrence",
    "pntp:alerts_view",
    "pntp:alerts_escalate",
    "assets:manage",
    "fleet:manage",
    "audit:view",
  ],
  TRANSPARENCY_EDITOR: [
    "transparency:manage",
    "transparency:declare_non_occurrence",
    "pntp:alerts_view",
  ],
  ASSET_FLEET_MANAGER: [
    "assets:manage",
    "fleet:manage",
    "pntp:alerts_view",
  ],
};

export const ROLE_LABELS: Record<AppUserRole, string> = {
  SUPER_ADMIN: "Super Administrador (SaaS)",
  CHAMBER_ADMIN: "Administrador da Câmara",
  PRESIDENT: "Presidente da Câmara",
  BOARD_MEMBER: "Membro da Mesa Diretora",
  COUNCILOR: "Vereador(a)",
  LEGISLATIVE_SECRETARY: "Secretaria Legislativa",
  LEGAL_COUNSEL: "Procuradoria Jurídica",
  INTERNAL_CONTROL: "Controle Interno",
  TRANSPARENCY_EDITOR: "Gestor de Transparência",
  ASSET_FLEET_MANAGER: "Gestor de Patrimônio e Frota",
};

/**
 * Prefixos de rotas internas protegidas e perfis autorizados.
 * ATENÇÃO PNTP 1.1: /transparencia, /painel-tv, /mapa-do-site e / são SEMPRE públicas (sem login).
 */
export const PROTECTED_ROUTE_ROLES: Array<{
  prefix: string;
  roles: readonly AppUserRole[];
}> = [
  {
    prefix: "/admin",
    roles: ["SUPER_ADMIN", "CHAMBER_ADMIN", "INTERNAL_CONTROL"],
  },
  {
    prefix: "/vereador",
    roles: ["SUPER_ADMIN", "PRESIDENT", "BOARD_MEMBER", "COUNCILOR"],
  },
  {
    prefix: "/mesa",
    roles: ["SUPER_ADMIN", "CHAMBER_ADMIN", "PRESIDENT", "BOARD_MEMBER", "LEGISLATIVE_SECRETARY"],
  },
  {
    prefix: "/legislativo",
    roles: [
      "SUPER_ADMIN",
      "CHAMBER_ADMIN",
      "PRESIDENT",
      "BOARD_MEMBER",
      "COUNCILOR",
      "LEGISLATIVE_SECRETARY",
      "LEGAL_COUNSEL",
      "INTERNAL_CONTROL",
    ],
  },
  {
    prefix: "/alertas",
    roles: [
      "SUPER_ADMIN",
      "CHAMBER_ADMIN",
      "PRESIDENT",
      "BOARD_MEMBER",
      "LEGISLATIVE_SECRETARY",
      "LEGAL_COUNSEL",
      "INTERNAL_CONTROL",
      "TRANSPARENCY_EDITOR",
      "ASSET_FLEET_MANAGER",
    ],
  },
  {
    prefix: "/patrimonio",
    roles: ["SUPER_ADMIN", "CHAMBER_ADMIN", "INTERNAL_CONTROL", "ASSET_FLEET_MANAGER"],
  },
  {
    prefix: "/frota",
    roles: ["SUPER_ADMIN", "CHAMBER_ADMIN", "INTERNAL_CONTROL", "ASSET_FLEET_MANAGER"],
  },
  {
    prefix: "/dashboard/legislativo",
    roles: [
      "SUPER_ADMIN",
      "CHAMBER_ADMIN",
      "PRESIDENT",
      "BOARD_MEMBER",
      "COUNCILOR",
      "LEGISLATIVE_SECRETARY",
      "LEGAL_COUNSEL",
      "INTERNAL_CONTROL",
    ],
  },
  {
    prefix: "/api/legislativo",
    roles: [
      "SUPER_ADMIN",
      "CHAMBER_ADMIN",
      "PRESIDENT",
      "BOARD_MEMBER",
      "COUNCILOR",
      "LEGISLATIVE_SECRETARY",
      "LEGAL_COUNSEL",
      "INTERNAL_CONTROL",
    ],
  },
  {
    prefix: "/api/plenario/vereador",
    roles: ["SUPER_ADMIN", "PRESIDENT", "BOARD_MEMBER", "COUNCILOR"],
  },
  {
    prefix: "/api/plenario/mesa",
    roles: ["SUPER_ADMIN", "CHAMBER_ADMIN", "PRESIDENT", "BOARD_MEMBER", "LEGISLATIVE_SECRETARY"],
  },
  {
    prefix: "/dashboard/pntp",
    roles: [
      "SUPER_ADMIN",
      "CHAMBER_ADMIN",
      "PRESIDENT",
      "BOARD_MEMBER",
      "LEGISLATIVE_SECRETARY",
      "LEGAL_COUNSEL",
      "INTERNAL_CONTROL",
      "TRANSPARENCY_EDITOR",
      "ASSET_FLEET_MANAGER",
    ],
  },
  {
    prefix: "/api/pntp",
    roles: [
      "SUPER_ADMIN",
      "CHAMBER_ADMIN",
      "PRESIDENT",
      "BOARD_MEMBER",
      "LEGISLATIVE_SECRETARY",
      "LEGAL_COUNSEL",
      "INTERNAL_CONTROL",
      "TRANSPARENCY_EDITOR",
      "ASSET_FLEET_MANAGER",
    ],
  },
  {
    prefix: "/dashboard/patrimonio",
    roles: ["SUPER_ADMIN", "CHAMBER_ADMIN", "INTERNAL_CONTROL", "ASSET_FLEET_MANAGER"],
  },
  {
    prefix: "/api/patrimonio",
    roles: ["SUPER_ADMIN", "CHAMBER_ADMIN", "INTERNAL_CONTROL", "ASSET_FLEET_MANAGER"],
  },
  {
    prefix: "/dashboard/combustivel",
    roles: ["SUPER_ADMIN", "CHAMBER_ADMIN", "INTERNAL_CONTROL", "ASSET_FLEET_MANAGER"],
  },
  {
    prefix: "/api/combustivel",
    roles: ["SUPER_ADMIN", "CHAMBER_ADMIN", "INTERNAL_CONTROL", "ASSET_FLEET_MANAGER"],
  },
  {
    prefix: "/dashboard/admin",
    roles: ["SUPER_ADMIN"],
  },
  {
    prefix: "/api/admin",
    roles: ["SUPER_ADMIN"],
  },
  {
    prefix: "/dashboard/configuracoes",
    roles: ["SUPER_ADMIN", "CHAMBER_ADMIN"],
  },
  {
    prefix: "/api/configuracoes",
    roles: ["SUPER_ADMIN", "CHAMBER_ADMIN"],
  },
  {
    prefix: "/dashboard/noticias",
    roles: [
      "SUPER_ADMIN",
      "CHAMBER_ADMIN",
      "LEGISLATIVE_SECRETARY",
      "TRANSPARENCY_EDITOR",
    ],
  },
  {
    prefix: "/api/noticias",
    roles: [
      "SUPER_ADMIN",
      "CHAMBER_ADMIN",
      "LEGISLATIVE_SECRETARY",
      "TRANSPARENCY_EDITOR",
    ],
  },
  {
    prefix: "/dashboard",
    roles: [
      "SUPER_ADMIN",
      "CHAMBER_ADMIN",
      "PRESIDENT",
      "BOARD_MEMBER",
      "COUNCILOR",
      "LEGISLATIVE_SECRETARY",
      "LEGAL_COUNSEL",
      "INTERNAL_CONTROL",
      "TRANSPARENCY_EDITOR",
      "ASSET_FLEET_MANAGER",
    ],
  },
];

export function hasPermission(role: AppUserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function getRequiredRolesForPath(pathname: string): readonly AppUserRole[] | null {
  for (const rule of PROTECTED_ROUTE_ROLES) {
    if (pathname === rule.prefix || pathname.startsWith(`${rule.prefix}/`)) {
      return rule.roles;
    }
  }
  return null;
}

export function canAccessPath(role: AppUserRole, pathname: string): boolean {
  const required = getRequiredRolesForPath(pathname);
  if (!required) return true;
  return required.includes(role);
}

export const UPLOAD_CATEGORY_PERMISSIONS = {
  "chamber-logo": ["chamber:manage", "users:manage"],
  "councilor-photo": ["chamber:manage", "users:manage"],
  "proposition-pdf": [
    "legislative:protocol",
    "legislative:triage",
    "legislative:agenda_manage",
    "plenary:minutes_finalize",
  ],
  "minutes-pdf": [
    "legislative:protocol",
    "legislative:triage",
    "legislative:agenda_manage",
    "plenary:minutes_finalize",
  ],
  "opinion-pdf": [
    "legislative:protocol",
    "legislative:triage",
    "legislative:agenda_manage",
    "plenary:minutes_finalize",
  ],
  "act-pdf": [
    "legislative:protocol",
    "legislative:triage",
    "legislative:agenda_manage",
    "plenary:minutes_finalize",
  ],
  "procurement-pdf": ["transparency:manage"],
  "contract-pdf": ["transparency:manage"],
  "fiscal-pdf": ["transparency:manage"],
  "fuel-receipt": ["fleet:manage"],
  "news-cover": ["chamber:manage", "transparency:manage", "legislative:protocol"],
  "organic-law-pdf": ["chamber:manage"],
  "internal-regiment-pdf": ["chamber:manage"],
} as const satisfies Record<string, readonly Permission[]>;

export type UploadCategoryKey = keyof typeof UPLOAD_CATEGORY_PERMISSIONS;

export function canUploadCategory(role: AppUserRole, category: string): boolean {
  const requiredPermissions =
    UPLOAD_CATEGORY_PERMISSIONS[category as UploadCategoryKey];
  if (!requiredPermissions) return false;
  return requiredPermissions.some((permission) => hasPermission(role, permission));
}

const SAFE_LOCAL_UPLOAD_URL_REGEX =
  /^\/api\/uploads\/[a-zA-Z0-9_-]{1,64}\/(chamber-logo|councilor-photo|proposition-pdf|minutes-pdf|opinion-pdf|act-pdf|procurement-pdf|contract-pdf|fiscal-pdf|fuel-receipt|news-cover|organic-law-pdf|internal-regiment-pdf)\/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|pdf)$/;

/**
 * Valida se a URL é um caminho local seguro (`/api/uploads/<chamberId>/<category>/<safeFilename>`)
 * ou uma URL HTTP/HTTPS externa válida, rejeitando esquemas perigosos (`javascript:`, `data:`, etc.)
 * e tentativas de path traversal.
 */
export function isSafeUploadOrHttpUrl(val: string): boolean {
  if (typeof val !== "string") return false;
  if (/[\u0000-\u001F\u007F]/.test(val)) return false;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (trimmed.includes("\\")) return false;

  if (SAFE_LOCAL_UPLOAD_URL_REGEX.test(trimmed)) {
    return true;
  }

  if (trimmed.startsWith("/")) {
    return false;
  }

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Valida exclusivamente URLs externas HTTP/HTTPS com hostname não-vazio,
 * rejeitando esquemas perigosos (`javascript:`, `data:`, `vbscript:`, `file:`),
 * caminhos relativos, protocol-relative (`//evil.com`) e caracteres de controle.
 */
export function isSafeHttpUrl(value: string): boolean {
  if (typeof value !== "string") return false;
  if (/[\u0000-\u001F\u007F]/.test(value)) return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 500) {
    return false;
  }

  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function getRoleLabel(role: AppUserRole): string {
  return ROLE_LABELS[role] ?? role;
}

export function getDefaultHomeForRole(role: AppUserRole): string {
  switch (role) {
    case "COUNCILOR":
      return "/dashboard";
    case "PRESIDENT":
    case "BOARD_MEMBER":
    case "LEGISLATIVE_SECRETARY":
    case "INTERNAL_CONTROL":
    case "TRANSPARENCY_EDITOR":
    case "ASSET_FLEET_MANAGER":
    case "LEGAL_COUNSEL":
    case "CHAMBER_ADMIN":
    case "SUPER_ADMIN":
    default:
      return "/dashboard";
  }
}
