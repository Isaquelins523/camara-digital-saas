"use client";

import React, { useMemo } from "react";
import { encodeQrCodeMatrix } from "@/lib/qrcode";

export interface QrSvgPreviewProps {
  value: string;
  size?: number;
  title?: string;
  className?: string;
}

/**
 * Renderiza QR Code ISO/IEC 18004 diretamente como `<svg>` inline em JSX (zero tags `<img>`).
 */
export function QrSvgPreview({
  value,
  size = 160,
  title,
  className,
}: QrSvgPreviewProps) {
  const { viewBoxSize, pathD } = useMemo(() => {
    const margin = 2;
    const matrix = encodeQrCodeMatrix(value);
    const cmds: string[] = [];
    for (let r = 0; r < matrix.size; r++) {
      for (let c = 0; c < matrix.size; c++) {
        if (matrix.modules[r * matrix.size + c] === 1) {
          cmds.push(`M${c + margin},${r + margin}h1v1h-1z`);
        }
      }
    }
    return {
      viewBoxSize: matrix.size + margin * 2,
      pathD: cmds.join(""),
    };
  }, [value]);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
      width={size}
      height={size}
      role="img"
      aria-label={title ?? `QR Code ${value}`}
      className={className}
    >
      <rect width={viewBoxSize} height={viewBoxSize} fill="#ffffff" />
      <path d={pathD} fill="#0f172a" />
    </svg>
  );
}
