"use client";

import React, { useState } from "react";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AlertBanner } from "@/components/ui/AlertBanner";

export function SatisfactionSurveyClient() {
  const [rating, setRating] = useState(5);
  const [easeOfUse, setEaseOfUse] = useState(5);
  const [dataQuality, setDataQuality] = useState(5);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSuccess(false);
    setError(null);
    try {
      const res = await fetch("/api/transparencia/pesquisa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, easeOfUse, dataQuality, comment }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Erro ao registrar avaliação.");
        return;
      }
      setSuccess(true);
      setComment("");
    } catch {
      setError("Falha de comunicação ao enviar pesquisa.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {success && (
        <AlertBanner variant="success" title="Avaliação registrada!">
          Obrigado pela contribuição. Os resultados consolidados contribuem para o critério PNTP 15.1.
        </AlertBanner>
      )}
      {error && (
        <AlertBanner variant="danger" title="Erro ao enviar">
          {error}
        </AlertBanner>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="survey-rating" className="mb-1 block text-xs font-bold text-ink">
            Satisfação Geral (1 a 5)
          </label>
          <select
            id="survey-rating"
            value={rating}
            onChange={(e) => setRating(Number(e.target.value))}
            className="min-h-[44px] w-full rounded-lg border border-line bg-white px-3 text-sm"
          >
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n} — {n === 5 ? "Excelente" : n === 4 ? "Bom" : n === 3 ? "Regular" : n === 2 ? "Ruim" : "Péssimo"}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="survey-ease" className="mb-1 block text-xs font-bold text-ink">
            Facilidade de Navegação (1 a 5)
          </label>
          <select
            id="survey-ease"
            value={easeOfUse}
            onChange={(e) => setEaseOfUse(Number(e.target.value))}
            className="min-h-[44px] w-full rounded-lg border border-line bg-white px-3 text-sm"
          >
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n} estrelas
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="survey-quality" className="mb-1 block text-xs font-bold text-ink">
            Clareza dos Dados Abertos (1 a 5)
          </label>
          <select
            id="survey-quality"
            value={dataQuality}
            onChange={(e) => setDataQuality(Number(e.target.value))}
            className="min-h-[44px] w-full rounded-lg border border-line bg-white px-3 text-sm"
          >
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n} estrelas
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label htmlFor="survey-comment" className="mb-1 block text-xs font-bold text-ink">
          Comentário ou sugestão de melhoria (opcional)
        </label>
        <textarea
          id="survey-comment"
          rows={3}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Compartilhe sua avaliação sobre o Portal da Transparência..."
          className="w-full rounded-lg border border-line bg-white p-3 text-sm text-ink"
        />
      </div>

      <Button type="submit" disabled={submitting} variant="primary">
        <Star className="h-4 w-4" aria-hidden="true" />
        {submitting ? "Enviando..." : "Enviar Avaliação Cidadã"}
      </Button>
    </form>
  );
}
