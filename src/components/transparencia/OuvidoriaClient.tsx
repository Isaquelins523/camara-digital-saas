"use client";

import React, { useState } from "react";
import { CheckCircle2, MessageSquarePlus, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { AlertBanner } from "@/components/ui/AlertBanner";
import { Badge } from "@/components/ui/Badge";
import { formatDateBR } from "@/lib/format";
import { labelPtBr } from "@/lib/labels";

interface OuvidoriaLookupResult {
  protocolNumber: string;
  type: string;
  isAnonymous: boolean;
  subject: string;
  status: string;
  responseText: string | null;
  respondedAt: string | null;
  createdAt: string;
}

export function OuvidoriaClient({
  stats,
}: {
  stats: { total: number; responded: number; pending: number };
}) {
  const [type, setType] = useState("SUGESTAO");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [citizenName, setCitizenName] = useState("");
  const [citizenEmail, setCitizenEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdProtocol, setCreatedProtocol] = useState<string | null>(null);

  const [lookupProtocol, setLookupProtocol] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<OuvidoriaLookupResult | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    setCreatedProtocol(null);
    try {
      const res = await fetch("/api/transparencia/ouvidoria", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          isAnonymous,
          citizenName: isAnonymous ? null : citizenName,
          citizenEmail: isAnonymous ? null : citizenEmail,
          subject,
          description,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error ?? "Erro ao registrar manifestação.");
        return;
      }
      setCreatedProtocol(data.manifestation.protocolNumber);
      setLookupProtocol(data.manifestation.protocolNumber);
      setCitizenName("");
      setCitizenEmail("");
      setSubject("");
      setDescription("");
    } catch {
      setSubmitError("Falha de comunicação ao registrar manifestação na Ouvidoria.");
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
        `/api/transparencia/ouvidoria?protocol=${encodeURIComponent(lookupProtocol.trim())}`
      );
      const data = await res.json();
      if (!res.ok) {
        setLookupError(data.error ?? "Protocolo não encontrado.");
        return;
      }
      setLookupResult(data.manifestation);
    } catch {
      setLookupError("Falha ao consultar protocolo da Ouvidoria.");
    } finally {
      setLookupLoading(false);
    }
  }

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-12">
      <Card className="lg:col-span-7">
        <CardHeader>
          <CardTitle className="text-lg">Enviar Manifestação à Ouvidoria Legislativa</CardTitle>
          <CardDescription>
            Canal independente do e-SIC (PNTP Dimensão 14). Recebe elogios, sugestões,
            reclamações, solicitações e denúncias — com opção de sigilo/anonimato.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {createdProtocol && (
            <AlertBanner variant="success" title="Manifestação protocolada!" className="mb-4">
              Protocolo exclusivo da Ouvidoria:{" "}
              <strong className="font-mono">{createdProtocol}</strong>.
            </AlertBanner>
          )}
          {submitError && (
            <AlertBanner variant="danger" title="Erro no envio" className="mb-4">
              {submitError}
            </AlertBanner>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ouv-type" className="mb-1.5 block text-sm font-semibold text-ink">
                  Tipo de manifestação
                </label>
                <select
                  id="ouv-type"
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-line bg-white px-3 text-sm text-ink"
                >
                  <option value="SUGESTAO">Sugestão</option>
                  <option value="ELOGIO">Elogio</option>
                  <option value="RECLAMACAO">Reclamação</option>
                  <option value="SOLICITACAO">Solicitação</option>
                  <option value="DENUNCIA">Denúncia</option>
                </select>
              </div>

              <div className="flex items-end pb-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-ink">
                  <input
                    type="checkbox"
                    checked={isAnonymous}
                    onChange={(e) => setIsAnonymous(e.target.checked)}
                    className="h-4 w-4 rounded border-line"
                  />
                  Enviar como manifestação anônima
                </label>
              </div>
            </div>

            {!isAnonymous && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Seu nome"
                  value={citizenName}
                  onChange={(e) => setCitizenName(e.target.value)}
                  required={!isAnonymous}
                  placeholder="Ex.: João Pereira"
                />
                <Input
                  label="E-mail (opcional)"
                  type="email"
                  value={citizenEmail}
                  onChange={(e) => setCitizenEmail(e.target.value)}
                  placeholder="cidadao@email.com"
                />
              </div>
            )}

            <Input
              label="Assunto"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
              placeholder="Resumo da sua manifestação"
            />

            <div>
              <label htmlFor="ouv-description" className="mb-1.5 block text-sm font-semibold text-ink">
                Relato detalhado
              </label>
              <textarea
                id="ouv-description"
                rows={4}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Descreva sua sugestão, elogio, reclamação ou denúncia..."
                className="w-full rounded-lg border border-line bg-surface-elevated p-3 text-sm text-ink"
              />
            </div>

            <Button type="submit" disabled={submitting} variant="secondary" size="lg">
              <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
              {submitting ? "Enviando..." : "Registrar na Ouvidoria"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-6 lg:col-span-5">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Search className="h-5 w-5 text-legislative-700" aria-hidden="true" />
              Acompanhar Protocolo da Ouvidoria
            </CardTitle>
            <CardDescription>
              Consulta por protocolo (ex.: <code>OUV-2026-0001</code>).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleLookup} className="flex gap-2">
              <input
                type="text"
                value={lookupProtocol}
                onChange={(e) => setLookupProtocol(e.target.value)}
                placeholder="OUV-2026-0001"
                aria-label="Número do protocolo da Ouvidoria"
                className="min-h-[44px] flex-1 rounded-lg border border-line bg-white px-3 text-sm font-mono uppercase text-ink"
              />
              <Button type="submit" disabled={lookupLoading} variant="primary">
                {lookupLoading ? "Buscando..." : "Consultar"}
              </Button>
            </form>

            {lookupError && (
              <AlertBanner variant="warning" title="Protocolo não encontrado">
                {lookupError}
              </AlertBanner>
            )}

            {lookupResult && (
              <div className="space-y-2 rounded-lg border border-legislative-100 bg-legislative-50/50 p-4 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-legislative-800">
                    {lookupResult.protocolNumber}
                  </span>
                  <Badge variant={lookupResult.status === "RESPONDED" ? "green" : "yellow"}>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {labelPtBr(lookupResult.status)}
                  </Badge>
                </div>
                <p className="text-xs font-bold uppercase text-ink-muted">
                  {labelPtBr(lookupResult.type)} {lookupResult.isAnonymous ? "• Anônima" : ""}
                </p>
                <p className="font-semibold text-ink">{lookupResult.subject}</p>
                {lookupResult.responseText ? (
                  <div className="mt-2 rounded border border-emerald-200 bg-white p-3 text-xs leading-relaxed text-ink">
                    <p className="font-bold text-emerald-900">
                      Resposta da Ouvidoria ({formatDateBR(lookupResult.respondedAt)}):
                    </p>
                    <p className="mt-1">{lookupResult.responseText}</p>
                  </div>
                ) : (
                  <p className="text-xs text-ink-muted">
                    Manifestação recebida em {formatDateBR(lookupResult.createdAt)} e em análise.
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Resumo da Ouvidoria</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-surface-muted/70 p-3">
              <p className="text-xl font-extrabold text-civic-950">{stats.total}</p>
              <p className="text-xs text-ink-muted">Recebidas</p>
            </div>
            <div className="rounded-lg bg-emerald-50 p-3">
              <p className="text-xl font-extrabold text-emerald-800">{stats.responded}</p>
              <p className="text-xs text-emerald-900">Respondidas</p>
            </div>
            <div className="rounded-lg bg-amber-50 p-3">
              <p className="text-xl font-extrabold text-amber-800">{stats.pending}</p>
              <p className="text-xs text-amber-900">Em Análise</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
