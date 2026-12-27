"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, LogIn, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { labelPtBr } from "@/lib/labels";

const DEMO_ACCOUNTS = [
  { label: "Presidente da Câmara", email: "presidente@camaraangical.pi.gov.br", role: "PRESIDENT" },
  { label: "Vereadora (Comissões / PWA)", email: "francisca.sousa@camaraangical.pi.gov.br", role: "BOARD_MEMBER" },
  { label: "Vereador (Plenário / PWA)", email: "pedro.henrique@camaraangical.pi.gov.br", role: "COUNCILOR" },
  { label: "Secretaria Legislativa", email: "secretaria@camaraangical.pi.gov.br", role: "LEGISLATIVE_SECRETARY" },
  { label: "Controle Interno (PNTP)", email: "controle@camaraangical.pi.gov.br", role: "INTERNAL_CONTROL" },
  { label: "Patrimônio & Frota", email: "patrimonio@camaraangical.pi.gov.br", role: "ASSET_FLEET_MANAGER" },
  { label: "Administrador da Câmara", email: "admin@camaraangical.pi.gov.br", role: "CHAMBER_ADMIN" },
];

export function LoginForm({
  chamberSlug,
  chamberName,
  nextPath,
  initialError,
  showDemoAccounts = false,
}: {
  chamberSlug: string;
  chamberName: string;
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
        nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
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
    <div className={showDemoAccounts ? "grid gap-6 lg:grid-cols-12" : "mx-auto max-w-xl"}>
      <Card className={showDemoAccounts ? "lg:col-span-7" : undefined}>
        <CardHeader>
          <div className="flex items-center gap-2 text-civic-800">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
            <CardTitle>Acesso ao Sistema Legislativo & Gestão</CardTitle>
          </div>
          <CardDescription>
            Ambiente isolado da <strong>{chamberName}</strong> ({chamberSlug}).
          </CardDescription>
        </CardHeader>
        <CardContent>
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
        </CardContent>
      </Card>

      {showDemoAccounts && (
        <Card className="lg:col-span-5">
          <CardHeader>
            <div className="flex items-center gap-2 text-legislative-700">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              <CardTitle className="text-base">Perfis RBAC — Ambiente de Homologação</CardTitle>
            </div>
            <CardDescription>
              Selecione um perfil para preencher as credenciais locais de desenvolvimento (senha:{" "}
              <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-xs">
                Camara@2026
              </code>
              ).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => fillDemo(acc.email)}
                className="flex w-full items-center justify-between rounded-lg border border-line bg-surface-muted/40 px-3 py-2.5 text-left text-xs transition-colors hover:border-civic-600 hover:bg-civic-50"
              >
                <div>
                  <p className="font-bold text-ink">{acc.label}</p>
                  <p className="text-ink-muted">{acc.email}</p>
                </div>
                <span className="rounded bg-civic-100 px-2 py-0.5 text-[10px] font-bold text-civic-900">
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
