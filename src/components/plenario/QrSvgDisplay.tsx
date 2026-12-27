"use client";

import React, { useMemo } from "react";
import { encodeQrCodeMatrix } from "@/lib/qrcode";

export function QrSvgDisplay({
  value,
  size = 200,
  title = "QR Code de Presença no Plenário",
  className = "",
}: {
  value: string;
  size?: number;
  title?: string;
  className?: string;
}) {
  const qrData = useMemo(() => {
    try {
      const { size: matrixSize, modules } = encodeQrCodeMatrix(value);
      const margin = 2;
      const viewBoxSize = matrixSize + margin * 2;
      const commands: string[] = [];
      for (let r = 0; r < matrixSize; r++) {
        for (let c = 0; c < matrixSize; c++) {
          if (modules[r * matrixSize + c] === 1) {
            commands.push(`M${c + margin},${r + margin}h1v1h-1z`);
          }
        }
      }
      return { viewBoxSize, pathD: commands.join("") };
    } catch {
      return null;
    }
  }, [value]);

  if (!qrData) {
    return null;
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${qrData.viewBoxSize} ${qrData.viewBoxSize}`}
      width={size}
      height={size}
      role="img"
      aria-label={title}
      className={className}
    >
      <rect width={qrData.viewBoxSize} height={qrData.viewBoxSize} fill="#ffffff" />
      <path d={qrData.pathD} fill="#0f172a" />
    </svg>
  );
}
