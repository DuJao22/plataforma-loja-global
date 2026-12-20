import { useState } from 'react';
import type { PlacaEditorialConfig, SilhuetaEditorial } from '../data/produtos';

interface ProdutoMidiaProps {
  imagem?: string;
  alt: string;
  nome: string;
  codigo?: string;
  placaEditorial?: PlacaEditorialConfig;
  compacto?: boolean;
  className?: string;
  imgClassName?: string;
  loading?: 'lazy' | 'eager';
}

function SilhuetaSvg({
  silhueta,
  cor,
  destaque,
  compacto,
}: {
  silhueta: SilhuetaEditorial;
  cor: string;
  destaque: string;
  compacto?: boolean;
}) {
  const strokeWidth = compacto ? 1.8 : 1.15;

  switch (silhueta) {
    case 'vestido-envelope':
      return (
        <svg viewBox="0 0 200 260" fill="none" className="w-full h-full" aria-hidden="true">
          <path
            d="M78 42 C82 54, 118 54, 122 42 L144 54 L154 114 L138 118 L128 74 L124 106 L146 218 C118 224, 82 224, 54 218 L76 106 L72 74 L62 118 L46 114 L56 54 Z"
            fill={destaque}
            fillOpacity="0.22"
            stroke={cor}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
          <path d="M78 42 L112 104" stroke={cor} strokeWidth={strokeWidth} />
          <path d="M122 42 L88 104" stroke={cor} strokeWidth={strokeWidth} strokeOpacity="0.55" />
          <path d="M74 106 L126 106" stroke={cor} strokeWidth={strokeWidth} />
          <path d="M122 106 L132 132 M122 106 L112 138" stroke={cor} strokeWidth={strokeWidth} strokeLinecap="round" />
        </svg>
      );

    case 'blusa-tricot':
      return (
        <svg viewBox="0 0 200 260" fill="none" className="w-full h-full" aria-hidden="true">
          <path
            d="M76 58 C82 70, 118 70, 124 58 L158 76 L168 176 L146 178 L138 106 L136 196 L64 196 L62 106 L54 178 L32 176 L42 76 Z"
            fill={destaque}
            fillOpacity="0.24"
            stroke={cor}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
          {[80, 92, 104, 116, 128].map((x) => (
            <line
              key={x}
              x1={x}
              y1="74"
              x2={x}
              y2="192"
              stroke={cor}
              strokeWidth={strokeWidth * 0.65}
              strokeOpacity="0.32"
            />
          ))}
        </svg>
      );

    case 'calca-reta':
      return (
        <svg viewBox="0 0 200 260" fill="none" className="w-full h-full" aria-hidden="true">
          <path
            d="M66 42 L134 42 L144 218 L108 218 L100 102 L92 218 L56 218 Z"
            fill={destaque}
            fillOpacity="0.22"
            stroke={cor}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
          <line x1="65" y1="58" x2="135" y2="58" stroke={cor} strokeWidth={strokeWidth} />
          <line x1="100" y1="42" x2="100" y2="102" stroke={cor} strokeWidth={strokeWidth * 0.8} strokeOpacity="0.6" />
          <line x1="80" y1="64" x2="73" y2="214" stroke={cor} strokeWidth={strokeWidth * 0.65} strokeOpacity="0.4" />
          <line x1="120" y1="64" x2="127" y2="214" stroke={cor} strokeWidth={strokeWidth * 0.65} strokeOpacity="0.4" />
        </svg>
      );

    case 'camisa-estruturada':
      return (
        <svg viewBox="0 0 200 260" fill="none" className="w-full h-full" aria-hidden="true">
          <path
            d="M78 46 L100 62 L122 46 L158 64 L170 166 L146 170 L138 100 L136 196 C114 206, 86 206, 64 196 L62 100 L54 170 L30 166 L42 64 Z"
            fill={destaque}
            fillOpacity="0.2"
            stroke={cor}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
          <path d="M78 46 L86 70 L100 62 L114 70 L122 46" stroke={cor} strokeWidth={strokeWidth} strokeLinejoin="round" />
          <line x1="100" y1="62" x2="100" y2="202" stroke={cor} strokeWidth={strokeWidth * 0.75} strokeOpacity="0.55" />
          <circle cx="100" cy="88" r="1.8" fill={cor} />
          <circle cx="100" cy="116" r="1.8" fill={cor} />
          <circle cx="100" cy="144" r="1.8" fill={cor} />
          <circle cx="100" cy="172" r="1.8" fill={cor} />
        </svg>
      );

    case 'saia-midi':
      return (
        <svg viewBox="0 0 200 260" fill="none" className="w-full h-full" aria-hidden="true">
          {/* Regata superior */}
          <path
            d="M76 38 L86 38 L88 54 C94 60, 106 60, 112 54 L114 38 L124 38 L130 98 L70 98 Z"
            fill={destaque}
            fillOpacity="0.2"
            stroke={cor}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
          {/* Saia midi evasê */}
          <path
            d="M70 112 L130 112 L152 220 C122 226, 78 226, 48 220 Z"
            fill={destaque}
            fillOpacity="0.28"
            stroke={cor}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
          <line x1="68" y1="122" x2="132" y2="122" stroke={cor} strokeWidth={strokeWidth * 0.85} />
          <line x1="88" y1="124" x2="78" y2="218" stroke={cor} strokeWidth={strokeWidth * 0.65} strokeOpacity="0.35" />
          <line x1="112" y1="124" x2="122" y2="218" stroke={cor} strokeWidth={strokeWidth * 0.65} strokeOpacity="0.35" />
        </svg>
      );

    case 'blazer-alongado':
      return (
        <svg viewBox="0 0 200 260" fill="none" className="w-full h-full" aria-hidden="true">
          <path
            d="M76 42 L100 108 L124 42 L158 58 L166 154 L144 156 L138 92 L140 198 L60 198 L62 92 L56 156 L34 154 L42 58 Z"
            fill={destaque}
            fillOpacity="0.22"
            stroke={cor}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
          <path d="M76 42 L68 78 L86 92 L100 108 L114 92 L132 78 L124 42" stroke={cor} strokeWidth={strokeWidth} strokeLinejoin="round" />
          <line x1="100" y1="108" x2="100" y2="198" stroke={cor} strokeWidth={strokeWidth * 0.8} />
          <line x1="72" y1="154" x2="90" y2="154" stroke={cor} strokeWidth={strokeWidth * 0.85} />
          <line x1="110" y1="154" x2="128" y2="154" stroke={cor} strokeWidth={strokeWidth * 0.85} />
        </svg>
      );

    case 'regata-alfaiataria':
      return (
        <svg viewBox="0 0 200 260" fill="none" className="w-full h-full" aria-hidden="true">
          <path
            d="M70 52 L84 52 L86 78 L114 78 L116 52 L130 52 L136 96 L134 198 L66 198 L64 96 Z"
            fill={destaque}
            fillOpacity="0.24"
            stroke={cor}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
          <line x1="100" y1="78" x2="100" y2="198" stroke={cor} strokeWidth={strokeWidth * 0.75} strokeOpacity="0.55" />
          <line x1="84" y1="88" x2="80" y2="192" stroke={cor} strokeWidth={strokeWidth * 0.65} strokeOpacity="0.32" />
          <line x1="116" y1="88" x2="120" y2="192" stroke={cor} strokeWidth={strokeWidth * 0.65} strokeOpacity="0.32" />
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 200 260" fill="none" className="w-full h-full" aria-hidden="true">
          <rect
            x="64"
            y="48"
            width="72"
            height="164"
            rx="4"
            fill={destaque}
            fillOpacity="0.2"
            stroke={cor}
            strokeWidth={strokeWidth}
          />
        </svg>
      );
  }
}

export function ProdutoMidia({
  imagem,
  alt,
  nome,
  codigo,
  placaEditorial,
  compacto = false,
  className = '',
  imgClassName = '',
  loading = 'lazy',
}: ProdutoMidiaProps) {
  const [falhou, setFalhou] = useState(false);

  if (imagem && !falhou) {
    return (
      <div className={`relative w-full h-full overflow-hidden bg-surface ${className}`}>
        <img
          src={imagem}
          alt={alt}
          loading={loading}
          referrerPolicy="no-referrer"
          onError={() => setFalhou(true)}
          className={`w-full h-full object-cover object-top ${imgClassName}`}
        />
      </div>
    );
  }

  const config: PlacaEditorialConfig = placaEditorial ?? {
    silhueta: 'vestido-envelope',
    fundoHex: '#F1F0EC',
    tracoHex: '#232321',
    destaqueHex: '#B8B4AA',
    tecidoEtiqueta: 'Acervo Ateliê',
  };

  return (
    <div
      className={`relative w-full h-full overflow-hidden flex flex-col justify-between ${
        compacto ? 'p-2' : 'p-4 md:p-5'
      } ${className}`}
      style={{
        backgroundColor: config.fundoHex,
        backgroundImage:
          'repeating-linear-gradient(45deg, rgba(20,20,19,0.018) 0px, rgba(20,20,19,0.018) 1px, transparent 1px, transparent 10px)',
      }}
      role="img"
      aria-label={alt || nome}
    >
      {!compacto && (
        <div className="flex items-center justify-between text-[11px] tracking-[0.06em] uppercase" style={{ color: config.tracoHex }}>
          <span className="opacity-70">{codigo ?? 'ATELIÊ'}</span>
          <span
            className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
            style={{ backgroundColor: config.tracoHex }}
            aria-hidden="true"
          />
        </div>
      )}

      <div className="flex-1 flex items-center justify-center min-h-0">
        <div className={`${compacto ? 'w-12 h-16' : 'w-[76%] max-w-[190px] aspect-[200/260]'} transition-transform duration-500 ease-out`}>
          <SilhuetaSvg
            silhueta={config.silhueta}
            cor={config.tracoHex}
            destaque={config.destaqueHex}
            compacto={compacto}
          />
        </div>
      </div>

      {!compacto && (
        <div
          className="pt-2.5 border-t flex items-center justify-between gap-2 text-[11px]"
          style={{ borderColor: `${config.tracoHex}22`, color: config.tracoHex }}
        >
          <span className="truncate opacity-80">{config.tecidoEtiqueta}</span>
          <span className="font-display italic text-[13px] opacity-85 shrink-0">{config.rotuloPlaca ?? 'Demo'}</span>
        </div>
      )}
    </div>
  );
}
