import type { CustomizationConfig } from '../types';
import { MotifSvg } from './MotifSvg';

interface PaletteSpec {
  baseBg: string;
  fabricTone: string;
  fabricShade: string;
  motifStroke: string;
  accent: string;
  borderBand: string;
}

export const COLOR_PALETTES: Record<CustomizationConfig['colorCombination'], PaletteSpec> = {
  'Terracotta & Ivory': {
    baseBg: '#F4ECE0',
    fabricTone: '#F7F1E6',
    fabricShade: '#E6D8C5',
    motifStroke: '#A64B35',
    accent: '#C5A15B',
    borderBand: '#A64B35',
  },
  'Maroon & Gold': {
    baseBg: '#F2E9DF',
    fabricTone: '#692C36',
    fabricShade: '#4F1E26',
    motifStroke: '#E7C986',
    accent: '#F7F1E6',
    borderBand: '#C5A15B',
  },
  'Black & Cream': {
    baseBg: '#EFEAE2',
    fabricTone: '#F6F1E7',
    fabricShade: '#DFD6C7',
    motifStroke: '#29251F',
    accent: '#A64B35',
    borderBand: '#29251F',
  },
  'Earthy Brown & Beige': {
    baseBg: '#EDE5D8',
    fabricTone: '#E8DCCB',
    fabricShade: '#D2C0A8',
    motifStroke: '#6B4226',
    accent: '#A64B35',
    borderBand: '#6B4226',
  },
  'Earthy Green & Ivory': {
    baseBg: '#ECF0E8',
    fabricTone: '#F5F2EA',
    fabricShade: '#DCE3D5',
    motifStroke: '#46583E',
    accent: '#C5A15B',
    borderBand: '#53634A',
  },
};

function artStyleToSvgKey(style: CustomizationConfig['artStyle']) {
  switch (style) {
    case 'Saura Tribal Motifs':
      return 'saura-dancers' as const;
    case 'Geometric Tribal Patterns':
      return 'tribal-diamond' as const;
    case 'Terracotta-Inspired Patterns':
      return 'terracotta-wave' as const;
    case 'Traditional Floral Patterns':
      return 'lotus-mandala' as const;
    case 'Pattachitra-Inspired Motifs':
      return 'pattachitra-border' as const;
  }
}

function artStyleCenterKey(style: CustomizationConfig['artStyle']) {
  switch (style) {
    case 'Saura Tribal Motifs':
      return 'tree-of-life' as const;
    case 'Geometric Tribal Patterns':
      return 'pipili-sunburst' as const;
    case 'Terracotta-Inspired Patterns':
      return 'saura-sun' as const;
    case 'Traditional Floral Patterns':
      return 'lotus-mandala' as const;
    case 'Pattachitra-Inspired Motifs':
      return 'lotus-mandala' as const;
  }
}

interface ProductPreviewCanvasProps {
  config: CustomizationConfig;
}

export function ProductPreviewCanvas({ config }: ProductPreviewCanvasProps) {
  const palette = COLOR_PALETTES[config.colorCombination];
  const borderMotif = artStyleToSvgKey(config.artStyle);
  const centerMotif = artStyleCenterKey(config.artStyle);
  const densityCount = config.motifDensity === 'Subtle' ? 2 : config.motifDensity === 'Balanced' ? 3 : 4;

  const isBorderPlacement =
    config.placement === 'Saree Border' || config.placement === 'Cushion Border';
  const isPalluPlacement = config.placement === 'Saree Pallu';
  const isFullPlacement = config.placement === 'Full Fabric Pattern';
  const isSleevePlacement = config.placement === 'Sleeve Design';
  const isCenterPlacement =
    config.placement === 'Front Panel' || config.placement === 'Bag Centre';

  return (
    <div
      className="relative w-full aspect-[4/3] border border-[#29251F]/12 overflow-hidden flex items-center justify-center transition-colors duration-300"
      style={{ backgroundColor: palette.baseBg }}
    >
      {/* Subtle studio linen grid texture */}
      <div
        className="absolute inset-0 opacity-25 pointer-events-none"
        style={{
          backgroundImage:
            'radial-gradient(rgba(41,37,31,0.12) 1px, transparent 1px)',
          backgroundSize: '18px 18px',
        }}
      />

      {/* Interactive Product Silhouette */}
      <div className="relative z-10 w-[84%] h-[82%] flex items-center justify-center">
        {config.productType === 'Saree' && (
          <div className="relative w-full h-full max-w-[460px] flex shadow-xl border border-[#29251F]/15 overflow-hidden">
            {/* Saree main draped pleats */}
            <div
              className="relative flex-1 h-full flex flex-col justify-between transition-colors duration-300"
              style={{
                background: `linear-gradient(105deg, ${palette.fabricTone} 0%, ${palette.fabricShade} 35%, ${palette.fabricTone} 65%, ${palette.fabricShade} 100%)`,
              }}
            >
              {/* Top Border */}
              <div
                className="w-full py-1.5 px-2 flex items-center justify-around border-b"
                style={{
                  backgroundColor: isBorderPlacement || isFullPlacement ? `${palette.borderBand}22` : `${palette.borderBand}10`,
                  borderColor: `${palette.borderBand}66`,
                }}
              >
                {Array.from({ length: densityCount }).map((_, idx) => (
                  <MotifSvg
                    key={`top-${idx}`}
                    svgKey={borderMotif}
                    stroke={palette.motifStroke}
                    accent={palette.accent}
                    className="h-6 w-14"
                  />
                ))}
              </div>

              {/* Body Area */}
              <div className="flex-1 flex flex-wrap items-center justify-center gap-4 p-4">
                {isFullPlacement ? (
                  Array.from({ length: densityCount * 2 }).map((_, idx) => (
                    <MotifSvg
                      key={`body-${idx}`}
                      svgKey={centerMotif}
                      stroke={palette.motifStroke}
                      accent={palette.accent}
                      className="w-11 h-11 opacity-85"
                    />
                  ))
                ) : (
                  <div className="flex items-center gap-6 opacity-75">
                    <MotifSvg
                      svgKey={centerMotif}
                      stroke={palette.motifStroke}
                      accent={palette.accent}
                      className="w-12 h-12"
                    />
                    {config.motifDensity !== 'Subtle' && (
                      <MotifSvg
                        svgKey={centerMotif}
                        stroke={palette.motifStroke}
                        accent={palette.accent}
                        className="w-12 h-12"
                      />
                    )}
                  </div>
                )}
              </div>

              {/* Bottom Wide Border */}
              <div
                className="w-full py-2.5 px-2 flex items-center justify-around border-t-2"
                style={{
                  backgroundColor: isBorderPlacement ? `${palette.borderBand}30` : `${palette.borderBand}18`,
                  borderColor: palette.borderBand,
                }}
              >
                {Array.from({ length: densityCount }).map((_, idx) => (
                  <MotifSvg
                    key={`bot-${idx}`}
                    svgKey={borderMotif}
                    stroke={palette.motifStroke}
                    accent={palette.accent}
                    className={isBorderPlacement ? 'h-9 w-20' : 'h-7 w-16'}
                  />
                ))}
              </div>
            </div>

            {/* Saree Pallu Drape Panel */}
            <div
              className="w-[36%] h-full border-l-2 flex flex-col items-center justify-between p-3 transition-all duration-300"
              style={{
                backgroundColor: isPalluPlacement ? `${palette.borderBand}28` : palette.fabricShade,
                borderColor: palette.borderBand,
              }}
            >
              <MotifSvg
                svgKey={borderMotif}
                stroke={palette.motifStroke}
                accent={palette.accent}
                className="w-full h-8"
              />
              <MotifSvg
                svgKey={centerMotif}
                stroke={palette.motifStroke}
                accent={palette.accent}
                className={isPalluPlacement ? 'w-28 h-28' : 'w-20 h-20 opacity-85'}
              />
              <MotifSvg
                svgKey={borderMotif}
                stroke={palette.motifStroke}
                accent={palette.accent}
                className="w-full h-8"
              />
            </div>
          </div>
        )}

        {config.productType === 'Dupatta' && (
          <div
            className="relative w-full max-w-[440px] h-[64%] shadow-lg border-y-4 flex flex-col justify-between p-4 transition-colors duration-300"
            style={{
              background: `linear-gradient(90deg, ${palette.fabricTone}, ${palette.fabricShade}, ${palette.fabricTone})`,
              borderColor: palette.borderBand,
            }}
          >
            <div className="flex items-center justify-between border-b pb-2" style={{ borderColor: `${palette.borderBand}55` }}>
              {Array.from({ length: densityCount }).map((_, i) => (
                <MotifSvg key={i} svgKey={borderMotif} stroke={palette.motifStroke} accent={palette.accent} className="h-7 w-20" />
              ))}
            </div>
            <div className="flex items-center justify-around py-2">
              {Array.from({ length: isFullPlacement ? densityCount + 1 : 2 }).map((_, i) => (
                <MotifSvg
                  key={i}
                  svgKey={centerMotif}
                  stroke={palette.motifStroke}
                  accent={palette.accent}
                  className={isCenterPlacement || isPalluPlacement ? 'w-16 h-16' : 'w-12 h-12 opacity-80'}
                />
              ))}
            </div>
            <div className="flex items-center justify-between border-t pt-2" style={{ borderColor: `${palette.borderBand}55` }}>
              {Array.from({ length: densityCount }).map((_, i) => (
                <MotifSvg key={i} svgKey={borderMotif} stroke={palette.motifStroke} accent={palette.accent} className="h-7 w-20" />
              ))}
            </div>
          </div>
        )}

        {config.productType === 'Kurti' && (
          <div className="relative flex items-start justify-center w-full h-full">
            {/* Left Sleeve */}
            <div
              className="w-16 h-32 mt-6 -mr-2 border border-[#29251F]/15 flex flex-col justify-end p-1.5 shadow-sm -rotate-12 transition-colors duration-300"
              style={{ backgroundColor: palette.fabricShade }}
            >
              <div
                className="w-full py-1 border-t-2 flex justify-center"
                style={{
                  borderColor: palette.borderBand,
                  backgroundColor: isSleevePlacement ? `${palette.borderBand}30` : 'transparent',
                }}
              >
                <MotifSvg svgKey={borderMotif} stroke={palette.motifStroke} accent={palette.accent} className="w-12 h-6" />
              </div>
            </div>

            {/* Main Kurti Body */}
            <div
              className="relative z-10 w-44 h-full max-h-[290px] border border-[#29251F]/20 shadow-lg flex flex-col items-center justify-between py-4 px-3 transition-colors duration-300"
              style={{ backgroundColor: palette.fabricTone }}
            >
              {/* Neckline + Yoke */}
              <div className="w-16 h-4 rounded-b-full border-b-2 border-x-2" style={{ borderColor: palette.borderBand }} />
              <div
                className="w-full border p-2 flex flex-col items-center gap-1"
                style={{
                  borderColor: `${palette.borderBand}66`,
                  backgroundColor: isCenterPlacement ? `${palette.borderBand}20` : 'transparent',
                }}
              >
                <MotifSvg
                  svgKey={centerMotif}
                  stroke={palette.motifStroke}
                  accent={palette.accent}
                  className={isCenterPlacement ? 'w-20 h-20' : 'w-14 h-14'}
                />
              </div>
              {isFullPlacement && (
                <div className="flex gap-3">
                  <MotifSvg svgKey={centerMotif} stroke={palette.motifStroke} accent={palette.accent} className="w-10 h-10 opacity-75" />
                  <MotifSvg svgKey={centerMotif} stroke={palette.motifStroke} accent={palette.accent} className="w-10 h-10 opacity-75" />
                </div>
              )}
              {/* Hem Border */}
              <div className="w-full border-t-2 pt-1.5 flex justify-center" style={{ borderColor: palette.borderBand }}>
                <MotifSvg svgKey={borderMotif} stroke={palette.motifStroke} accent={palette.accent} className="w-36 h-7" />
              </div>
            </div>

            {/* Right Sleeve */}
            <div
              className="w-16 h-32 mt-6 -ml-2 border border-[#29251F]/15 flex flex-col justify-end p-1.5 shadow-sm rotate-12 transition-colors duration-300"
              style={{ backgroundColor: palette.fabricShade }}
            >
              <div
                className="w-full py-1 border-t-2 flex justify-center"
                style={{
                  borderColor: palette.borderBand,
                  backgroundColor: isSleevePlacement ? `${palette.borderBand}30` : 'transparent',
                }}
              >
                <MotifSvg svgKey={borderMotif} stroke={palette.motifStroke} accent={palette.accent} className="w-12 h-6" />
              </div>
            </div>
          </div>
        )}

        {config.productType === 'Tote Bag' && (
          <div className="relative flex flex-col items-center">
            {/* Bag Straps */}
            <div
              className="w-28 h-16 border-t-[6px] border-x-[6px] rounded-t-full -mb-2"
              style={{ borderColor: palette.borderBand }}
            />
            {/* Canvas Body */}
            <div
              className="w-56 h-56 border-2 shadow-xl p-4 flex flex-col items-center justify-between transition-colors duration-300"
              style={{
                backgroundColor: palette.fabricTone,
                borderColor: `${palette.borderBand}88`,
              }}
            >
              <MotifSvg svgKey={borderMotif} stroke={palette.motifStroke} accent={palette.accent} className="w-full h-7" />
              <MotifSvg
                svgKey={centerMotif}
                stroke={palette.motifStroke}
                accent={palette.accent}
                className={config.motifDensity === 'Rich' ? 'w-32 h-32' : 'w-26 h-26'}
              />
              <MotifSvg svgKey={borderMotif} stroke={palette.motifStroke} accent={palette.accent} className="w-full h-7" />
            </div>
          </div>
        )}

        {(config.productType === 'Cushion Cover' ||
          config.productType === 'Terracotta Wall Decor' ||
          config.productType === 'Wall Art' ||
          config.productType === 'Jewellery' ||
          config.productType === 'Lifestyle Product') && (
          <div
            className={`${
              config.productType === 'Jewellery' ? 'w-52 h-52 rounded-full' : 'w-60 h-60'
            } border-4 shadow-xl p-4 flex flex-col items-center justify-between transition-colors duration-300`}
            style={{
              backgroundColor:
                config.productType === 'Terracotta Wall Decor' ? '#9E4732' : palette.fabricTone,
              borderColor: palette.borderBand,
            }}
          >
            <MotifSvg
              svgKey={borderMotif}
              stroke={config.productType === 'Terracotta Wall Decor' ? '#F7F1E6' : palette.motifStroke}
              accent={palette.accent}
              className="w-full h-8"
            />
            <div className="flex items-center justify-center gap-2">
              <MotifSvg
                svgKey={centerMotif}
                stroke={config.productType === 'Terracotta Wall Decor' ? '#F7F1E6' : palette.motifStroke}
                accent={palette.accent}
                className="w-28 h-28"
              />
            </div>
            <MotifSvg
              svgKey={borderMotif}
              stroke={config.productType === 'Terracotta Wall Decor' ? '#F7F1E6' : palette.motifStroke}
              accent={palette.accent}
              className="w-full h-8"
            />
          </div>
        )}
      </div>

      {/* Subtle Bottom Live Spec Caption */}
      <div className="absolute bottom-3 inset-x-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#29251F]/80 bg-[#FBF8F2]/90 backdrop-blur-xs px-3 py-2 border border-[#29251F]/10">
        <span className="font-medium">
          {config.productType} · {config.artStyle}
        </span>
        <span className="text-[#665D52]">
          {config.colorCombination} · {config.placement}
        </span>
      </div>
    </div>
  );
}
