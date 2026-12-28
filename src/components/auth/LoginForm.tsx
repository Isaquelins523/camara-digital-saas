"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  Car,
  Gavel,
  KeyRound,
  Lock,
  LogIn,
  ShieldCheck,
  Tv,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { labelPtBr } from "@/lib/labels";

const DEMO_ACCOUNTS = [
  { label: "Presidente da Câmara", email: "presidente@camaraangical.pi.gov.br", role: "PRESIDENT" },
  { label: "Vereadora (Comissões / Plenário)", email: "francisca.sousa@camaraangical.pi.gov.br", role: "BOARD_MEMBER" },
  { label: "Vereador (Plenário)", email: "pedro.henrique@camaraangical.pi.gov.br", role: "COUNCILOR" },
  { label: "Secretaria Legislativa", email: "secretaria@camaraangical.pi.gov.br", role: "LEGISLATIVE_SECRETARY" },
  { label: "Controle Interno (PNTP)", email: "controle@camaraangical.pi.gov.br", role: "INTERNAL_CONTROL" },
  { label: "Patrimônio & Frota", email: "patrimonio@camaraangical.pi.gov.br", role: "ASSET_FLEET_MANAGER" },
  { label: "Administrador da Câmara", email: "admin@camaraangical.pi.gov.br", role: "CHAMBER_ADMIN" },
];

export function LoginForm({
  chamberSlug,
  chamberName,
  municipality,
  state,
  nextPath,
  initialError,
  showDemoAccounts = false,
}: {
  chamberSlug: string;
  chamberName: string;
  municipality?: string;
  state?: string;
  nextPath?: string;
  initialError?: string;
  showDemoAccounts?: boolean;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(
    initialError === "wrong_chamber"
      ? "Sua sessão anterior pertencia a outra Câmara Municipal. Faça login novamente."
      : null
  );
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, chamberSlug }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Não foi possível autenticar.");
        return;
      }

      const target =
        nextPath &&
        /^\/(?!\/|\\)/.test(nextPath) &&
        !nextPath.includes("\\") &&
        !/[\u0000-\u001F\u007F]/.test(nextPath)
          ? nextPath
          : data.redirectTo || "/dashboard";

      router.push(target);
      router.refresh();
    } catch {
      setError("Erro de conexão ao tentar autenticar.");
    } finally {
      setLoading(false);
    }
  }

  function fillDemo(demoEmail: string) {
    setEmail(demoEmail);
    setPassword("Camara@2026");
    setError(null);
  }

  return (
    <div className="space-y-6">
      {/* Split-Screen Institucional no Desktop / Visual App Limpo no Mobile */}
      <div className="grid overflow-hidden rounded-3xl border border-line bg-surface-elevated shadow-elevated lg:grid-cols-12">
        {/* Painel Esquerdo Institucional (Desktop) */}
        <div className="bg-civic-hero relative hidden flex-col justify-between p-9 text-white lg:col-span-5 lg:flex">
          <div
            className="bg-civic-grid pointer-events-none absolute inset-0 opacity-60"
            aria-hidden="true"
          />
          <div className="relative space-y-6">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 text-white ring-1 ring-white/20 backdrop-blur-sm">
                <Building2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <p className="text-base font-extrabold tracking-tight text-white">
                  {chamberName}
                </p>
                {municipality && (
                  <p className="text-xs text-slate-300">
                    {municipality}
                    {state ? ` — ${state}` : ""}
                  </p>
                )}
              </div>
            </div>

            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-white">
                Ambiente Institucional Integrado
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-200/90">
                Acesso exclusivo para vereadores, Mesa Diretora, Secretaria Legislativa, Controle
                Interno e gestores administrativos.
              </p>
            </div>

            <ul className="space-y-3 text-sm text-slate-100">
              <li className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/10 text-sky-300">
                  <Gavel className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>Sistema Legislativo, Comissões e Atas</span>
              </li>
              <li className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/10 text-emerald-300">
                  <Tv className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>Plenário ao Vivo, Presença e Votação Nominal</span>
              </li>
              <li className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/10 text-sky-300">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>Central de Controle PNTP 2026 — Selo Diamante</span>
              </li>
              <li className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/10 text-amber-300">
                  <Car className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>Gestão de Patrimônio e Frota Oficial</span>
              </li>
            </ul>
          </div>

          <div className="relative mt-8 rounded-2xl border border-white/15 bg-white/[0.06] p-4 text-xs leading-relaxed text-slate-200">
            <p className="flex items-center gap-2 font-bold text-white">
              <Lock className="h-4 w-4 text-emerald-300" aria-hidden="true" />
              Trilha de Auditoria Imutável
            </p>
            <p className="mt-1 text-slate-300">
              Todas as operações autenticadas, votos e despachos são registrados com identificação
              de usuário, data e hora.
            </p>
          </div>
        </div>

        {/* Coluna Direita: Formulário de Autenticação */}
        <div className="flex flex-col justify-center p-6 sm:p-10 lg:col-span-7">
          {/* Identidade Compacta no Mobile / App PWA */}
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-civic-900 text-white shadow-sm">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-extrabold tracking-tight text-civic-950">
                Acesso Interno
              </h1>
              <p className="truncate text-xs text-ink-muted">{chamberName}</p>
            </div>
          </div>

          <div className="mb-6 hidden lg:block">
            <div className="inline-flex items-center gap-2 rounded-full border border-civic-200/80 bg-civic-50 px-3 py-1 text-xs font-semibold text-civic-900">
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Autenticação Institucional
            </div>
            <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-civic-950">
              Entrar na Plataforma
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              O Portal da Transparência é público e dispensa login. Informe suas credenciais
              institucionais abaixo.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {error && (
              <AlertBanner variant="danger" title="Falha na autenticação">
                {error}
              </AlertBanner>
            )}

            <Input
              label="E-mail institucional"
              type="email"
              name="email"
              autoComplete="email"
              required
              placeholder="nome@camara.gov.br"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />

            <Input
              label="Senha"
              type="password"
              name="password"
              autoComplete="current-password"
              required
              placeholder="Digite sua senha"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />

            <Button type="submit" size="lg" className="w-full" disabled={loading}>
              <LogIn className="h-5 w-5" aria-hidden="true" />
              {loading ? "Validando credenciais..." : "Entrar no Sistema"}
            </Button>
          </form>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-xs text-ink-muted">
            <span>Cidadão? A consulta pública não requer senha.</span>
            <Link
              href="/transparencia"
              className="font-bold text-legislative-700 hover:underline"
            >
              Ir para a Transparência →
            </Link>
          </div>
        </div>
      </div>

      {/* Perfis de Demonstração (apenas em ambiente de desenvolvimento / homologação) */}
      {showDemoAccounts && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-legislative-700">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              <CardTitle className="text-base">Perfis de Acesso — Ambiente de Homologação</CardTitle>
            </div>
            <CardDescription>
              Selecione um perfil para preencher automaticamente as credenciais de teste (senha:{" "}
              <code className="rounded-md bg-surface-muted px-1.5 py-0.5 font-mono text-xs text-ink">
                Camara@2026
              </code>
              ).
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => fillDemo(acc.email)}
                className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-muted/40 px-3.5 py-2.5 text-left text-xs transition-all hover:border-civic-500 hover:bg-civic-50/70"
              >
                <div className="min-w-0">
                  <p className="truncate font-bold text-ink">{acc.label}</p>
                  <p className="truncate text-ink-muted">{acc.email}</p>
                </div>
                <span className="shrink-0 rounded-full bg-civic-100 px-2 py-0.5 text-[10px] font-bold text-civic-900">
                  {labelPtBr(acc.role)}
                </span>
              </button>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
