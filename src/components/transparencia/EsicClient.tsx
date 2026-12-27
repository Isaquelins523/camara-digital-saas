"use client";

import React, { useState } from "react";
import { CheckCircle2, FileSearch, Send } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { Badge } from "@/components/ui/Badge";
import { formatDateBR } from "@/lib/format";
import { labelEsicStatus } from "@/lib/labels";

interface EsicLookupResult {
  protocolNumber: string;
  requesterCpfMasked: string;
  subject: string;
  status: string;
  responseText: string | null;
  dueDate: string;
  respondedAt: string | null;
  createdAt: string;
}

export function EsicClient({
  stats,
}: {
  stats: { total: number; answered: number; open: number };
}) {
  const [requesterName, setRequesterName] = useState("");
  const [requesterEmail, setRequesterEmail] = useState("");
  const [cpf, setCpf] = useState("");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdProtocol, setCreatedProtocol] = useState<string | null>(null);

  const [lookupProtocol, setLookupProtocol] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<EsicLookupResult | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    setCreatedProtocol(null);
    try {
      const res = await fetch("/api/transparencia/esic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requesterName,
          requesterEmail,
          cpf,
          subject,
          description,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error ?? "Erro ao registrar pedido e-SIC.");
        return;
      }
      setCreatedProtocol(data.request.protocolNumber);
      setLookupProtocol(data.request.protocolNumber);
      setRequesterName("");
      setRequesterEmail("");
      setCpf("");
      setSubject("");
      setDescription("");
    } catch {
      setSubmitError("Falha de comunicação ao enviar pedido e-SIC.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    if (!lookupProtocol.trim()) return;
    setLookupLoading(true);
    setLookupError(null);
    setLookupResult(null);
    try {
      const res = await fetch(
        `/api/transparencia/esic?protocol=${encodeURIComponent(lookupProtocol.trim())}`
      );
      const data = await res.json();
      if (!res.ok) {
        setLookupError(data.error ?? "Protocolo não encontrado.");
        return;
      }
      setLookupResult(data.request);
    } catch {
      setLookupError("Falha ao consultar protocolo e-SIC.");
    } finally {
      setLookupLoading(false);
    }
  }

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-12">
      <Card className="lg:col-span-7">
        <CardHeader>
          <CardTitle className="text-lg">Registrar Pedido de Acesso à Informação (LAI)</CardTitle>
          <CardDescription>
            Prazo legal de resposta: até 20 dias (prorrogáveis por +10 dias mediante justificativa).
            Seu CPF é automaticamente mascarado conforme a LGPD.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {createdProtocol && (
            <AlertBanner variant="success" title="Pedido e-SIC registrado!" className="mb-4">
              Anote seu protocolo exclusivo: <strong className="font-mono">{createdProtocol}</strong>
              . Use-o no painel ao lado para acompanhar a resposta.
            </AlertBanner>
          )}
          {submitError && (
            <AlertBanner variant="danger" title="Não foi possível enviar" className="mb-4">
              {submitError}
            </AlertBanner>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Nome completo"
                value={requesterName}
                onChange={(e) => setRequesterName(e.target.value)}
                required
                placeholder="Ex.: Maria da Silva"
              />
              <Input
                label="E-mail para resposta"
                type="email"
                value={requesterEmail}
                onChange={(e) => setRequesterEmail(e.target.value)}
                required
                placeholder="cidadao@email.com"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="CPF (será mascarado pela LGPD)"
                value={cpf}
                onChange={(e) => setCpf(e.target.value)}
                required
                placeholder="000.000.000-00"
              />
              <Input
                label="Assunto do pedido"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                required
                placeholder="Ex.: Cópia de contrato administrativo"
              />
            </div>

            <div>
              <label htmlFor="esic-description" className="mb-1.5 block text-sm font-semibold text-ink">
                Especificação da informação solicitada
              </label>
              <textarea
                id="esic-description"
                rows={4}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Descreva com clareza o documento, período ou informação pública desejada..."
                className="w-full rounded-lg border border-line bg-surface-elevated p-3 text-sm text-ink"
              />
            </div>

            <Button type="submit" disabled={submitting} variant="primary" size="lg">
              <Send className="h-4 w-4" aria-hidden="true" />
              {submitting ? "Registrando pedido..." : "Protocolar Pedido no e-SIC"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-6 lg:col-span-5">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileSearch className="h-5 w-5 text-civic-800" aria-hidden="true" />
              Consultar Protocolo e-SIC
            </CardTitle>
            <CardDescription>
              Consulta individual por protocolo (ex.: <code>ESIC-2026-0001</code>).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleLookup} className="flex gap-2">
              <input
                type="text"
                value={lookupProtocol}
                onChange={(e) => setLookupProtocol(e.target.value)}
                placeholder="ESIC-2026-0001"
                aria-label="Número do protocolo e-SIC"
                className="min-h-[44px] flex-1 rounded-lg border border-line bg-white px-3 text-sm font-mono uppercase text-ink"
              />
              <Button type="submit" disabled={lookupLoading} variant="secondary">
                {lookupLoading ? "Buscando..." : "Consultar"}
              </Button>
            </form>

            {lookupError && (
              <AlertBanner variant="warning" title="Protocolo não localizado">
                {lookupError}
              </AlertBanner>
            )}

            {lookupResult && (
              <div className="space-y-2 rounded-lg border border-civic-200 bg-civic-50/50 p-4 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-civic-950">
                    {lookupResult.protocolNumber}
                  </span>
                  <Badge variant={lookupResult.status === "ANSWERED" ? "green" : "yellow"}>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {labelEsicStatus(lookupResult.status)}
                  </Badge>
                </div>
                <p className="font-semibold text-ink">{lookupResult.subject}</p>
                <p className="text-xs text-ink-muted">
                  Solicitante (LGPD): {lookupResult.requesterCpfMasked} • Prazo:{" "}
                  {formatDateBR(lookupResult.dueDate)}
                </p>
                {lookupResult.responseText ? (
                  <div className="mt-2 rounded border border-emerald-200 bg-white p-3 text-xs leading-relaxed text-ink">
                    <p className="font-bold text-emerald-900">
                      Resposta Oficial ({formatDateBR(lookupResult.respondedAt)}):
                    </p>
                    <p className="mt-1">{lookupResult.responseText}</p>
                  </div>
                ) : (
                  <p className="text-xs text-ink-muted">
                    Pedido em tramitação dentro do prazo legal.
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Estatísticas Consolidadas do e-SIC</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-surface-muted/70 p-3">
              <p className="text-xl font-extrabold text-civic-950">{stats.total}</p>
              <p className="text-xs text-ink-muted">Total</p>
            </div>
            <div className="rounded-lg bg-emerald-50 p-3">
              <p className="text-xl font-extrabold text-emerald-800">{stats.answered}</p>
              <p className="text-xs text-emerald-900">Respondidos</p>
            </div>
            <div className="rounded-lg bg-amber-50 p-3">
              <p className="text-xl font-extrabold text-amber-800">{stats.open}</p>
              <p className="text-xs text-amber-900">Em Aberto</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
