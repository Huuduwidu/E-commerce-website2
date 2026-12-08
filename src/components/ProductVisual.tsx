import React, { useState } from 'react';
import type { Product } from '../types/store';

interface ProductVisualProps {
  product: Pick<Product, 'name' | 'sku' | 'imageUrl' | 'schematicKey' | 'category'>;
  className?: string;
}

function SchematicArtwork({
  schematicKey,
  sku,
  name,
}: {
  schematicKey?: string;
  sku: string;
  name: string;
}) {
  return (
    <div className="w-full h-full bg-[#F4F4F5] flex flex-col justify-between p-5 select-none relative overflow-hidden">
      <div className="flex items-center justify-between text-[11px] font-mono-tabular text-zinc-500">
        <span>ELEVATION / {sku}</span>
        <span>SCALE 1:10</span>
      </div>
      <div className="flex-1 flex items-center justify-center py-2">
        {schematicKey === 'acoustic_panel' ? (
          <svg
            viewBox="0 0 240 160"
            className="w-4/5 h-4/5 text-zinc-800"
            fill="none"
            aria-label={name}
          >
            <rect x="44" y="16" width="152" height="128" stroke="currentColor" strokeWidth="1.25" />
            {[60, 76, 92, 108, 124, 140, 156, 172].map((x) => (
              <line
                key={x}
                x1={x}
                y1="24"
                x2={x}
                y2="136"
                stroke="currentColor"
                strokeWidth="2.5"
              />
            ))}
            <line x1="28" y1="16" x2="28" y2="144" stroke="#71717A" strokeWidth="0.75" strokeDasharray="3 3" />
            <line x1="44" y1="152" x2="196" y2="152" stroke="#71717A" strokeWidth="0.75" strokeDasharray="3 3" />
          </svg>
        ) : schematicKey === 'brass_shelf' ? (
          <svg
            viewBox="0 0 240 160"
            className="w-4/5 h-4/5 text-zinc-800"
            fill="none"
            aria-label={name}
          >
            <path
              d="M36 52 H204 V104 H184 V64 H36 V52 Z"
              stroke="currentColor"
              strokeWidth="1.5"
              fill="#E4E4E7"
              fillOpacity="0.45"
            />
            <line x1="56" y1="64" x2="56" y2="112" stroke="currentColor" strokeWidth="1.25" />
            <circle cx="56" cy="84" r="3" stroke="#0F766E" strokeWidth="1.25" />
            <circle cx="194" cy="84" r="3" stroke="#0F766E" strokeWidth="1.25" />
            <line x1="36" y1="126" x2="204" y2="126" stroke="#71717A" strokeWidth="0.75" strokeDasharray="3 3" />
          </svg>
        ) : (
          <svg
            viewBox="0 0 240 160"
            className="w-4/5 h-4/5 text-zinc-800"
            fill="none"
            aria-label={name}
          >
            <rect x="108" y="16" width="24" height="128" stroke="currentColor" strokeWidth="1.5" />
            <rect
              x="114"
              y="24"
              width="12"
              height="112"
              stroke="#0F766E"
              strokeWidth="1"
              fill="#FFFFFF"
            />
            <line x1="92" y1="16" x2="92" y2="144" stroke="#71717A" strokeWidth="0.75" strokeDasharray="3 3" />
            <line x1="148" y1="16" x2="148" y2="144" stroke="#71717A" strokeWidth="0.75" strokeDasharray="3 3" />
          </svg>
        )}
      </div>
      <div className="flex items-center justify-between text-[11px] font-mono-tabular text-zinc-400">
        <span>SPECIFICATION DRAWING</span>
        <span>MM</span>
      </div>
    </div>
  );
}

export const ProductVisual: React.FC<ProductVisualProps> = ({ product, className = '' }) => {
  const [failed, setFailed] = useState(false);

  const resolvedUrl =
    product.imageUrl === 'svg:acoustic_panel' || product.schematicKey === 'acoustic_panel'
      ? '/src/assets/images/product_sora_acoustic_1796703697029.jpg'
      : product.imageUrl === 'svg:brass_shelf' || product.schematicKey === 'brass_shelf'
      ? '/src/assets/images/product_kanso_shelf_1796703895566.jpg'
      : product.imageUrl === 'svg:linear_sconce' || product.schematicKey === 'linear_sconce'
      ? '/src/assets/images/product_shoji_sconce_1796703895018.jpg'
      : product.imageUrl;

  const isSchematic =
    resolvedUrl.startsWith('svg:') ||
    (Boolean(product.schematicKey) &&
      product.schematicKey !== 'acoustic_panel' &&
      product.schematicKey !== 'brass_shelf' &&
      product.schematicKey !== 'linear_sconce');

  if (isSchematic) {
    return (
      <div className={`w-full h-full ${className}`}>
        <SchematicArtwork
          schematicKey={product.schematicKey || resolvedUrl.replace('svg:', '')}
          sku={product.sku}
          name={product.name}
        />
      </div>
    );
  }

  if (failed || !resolvedUrl) {
    return (
      <div
        className={`w-full h-full bg-zinc-100 flex flex-col items-center justify-center p-6 text-center ${className}`}
      >
        <span className="font-mono-tabular text-xs text-zinc-400 mb-1">{product.sku}</span>
        <span className="text-sm font-medium text-zinc-700">{product.name}</span>
        <span className="text-xs text-zinc-500 mt-1">{product.category}</span>
      </div>
    );
  }

  return (
    <img
      src={resolvedUrl}
      alt={product.name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
};
