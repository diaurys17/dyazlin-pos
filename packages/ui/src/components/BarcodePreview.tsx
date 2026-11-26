import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';

export function renderBarcodeSvgString(code: string): string {
  if (typeof document === 'undefined') return '';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  try {
    JsBarcode(svg, code, {
      format: 'CODE128',
      width: 1.5,
      height: 36,
      displayValue: true,
      fontSize: 10,
      margin: 2,
    });
    return svg.outerHTML;
  } catch {
    return `<svg xmlns="http://www.w3.org/2000/svg"><text x="4" y="14" font-size="10">${code}</text></svg>`;
  }
}

export function BarcodePreview({ code, className = '' }: { code: string; className?: string }) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !code) return;
    try {
      JsBarcode(svgRef.current, code, {
        format: 'CODE128',
        width: 1.5,
        height: 34,
        displayValue: true,
        fontSize: 11,
        margin: 2,
        background: 'transparent',
      });
    } catch {
      // ignore invalid chars while typing
    }
  }, [code]);

  return <svg ref={svgRef} className={className} />;
}
