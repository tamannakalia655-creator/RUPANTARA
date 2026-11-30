import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, Images, X } from 'lucide-react';
import { SafeImage } from './SafeImage';

export interface MediaGalleryImage {
  id?: string;
  url: string;
  alt?: string;
  isPrimary?: boolean;
}

interface MediaGalleryProps {
  images: MediaGalleryImage[];
  title: string;
  aspectClass?: string;
  enableLightbox?: boolean;
}

export function MediaGallery({
  images,
  title,
  aspectClass = 'aspect-[4/3]',
  enableLightbox = true,
}: MediaGalleryProps) {
  const validImages = images.filter((img) => Boolean(img?.url));
  const [activeIdx, setActiveIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const gallerySignature = validImages.map((img) => img.url).join('|');
  useEffect(() => {
    setActiveIdx(0);
  }, [gallerySignature]);

  useEffect(() => {
    if (!lightboxOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setLightboxOpen(false);
      if (e.key === 'ArrowRight' && validImages.length > 1) {
        setActiveIdx((i) => (i + 1) % validImages.length);
      }
      if (e.key === 'ArrowLeft' && validImages.length > 1) {
        setActiveIdx((i) => (i - 1 + validImages.length) % validImages.length);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen, validImages.length]);

  if (validImages.length === 0) return null;

  const safeIdx = Math.min(activeIdx, validImages.length - 1);
  const current = validImages[safeIdx];
  const hasMultiple = validImages.length > 1;

  const goPrev = () => setActiveIdx((i) => (i - 1 + validImages.length) % validImages.length);
  const goNext = () => setActiveIdx((i) => (i + 1) % validImages.length);

  return (
    <div className="space-y-3">
      {/* Main Display Frame */}
      <div className={`relative ${aspectClass} bg-[#EFE7D8] border border-[#29251F]/12 overflow-hidden group`}>
        <SafeImage
          src={current.url}
          alt={current.alt || title}
          className="w-full h-full object-cover transition-opacity duration-300"
        />

        {/* Photo Counter Pill */}
        {hasMultiple && (
          <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#10231C]/82 text-[#F8F7F4] text-[11px] font-medium backdrop-blur-xs">
            <Images className="w-3.5 h-3.5 text-[#C8A253]" />
            <span className="tabular-nums">
              {safeIdx + 1} / {validImages.length}
            </span>
          </div>
        )}

        {/* Fullscreen Lightbox Trigger */}
        {enableLightbox && (
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            aria-label="View full-size gallery"
            className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-[#FFFFFF]/90 hover:bg-[#FFFFFF] text-[#10231C] border border-[#1B3B2F]/20 text-[11px] font-medium shadow-xs transition-colors"
          >
            <Expand className="w-3.5 h-3.5" />
            <span>View Full</span>
          </button>
        )}

        {/* Prev / Next Navigation Controls */}
        {hasMultiple && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous image"
              className="absolute left-3 top-1/2 -translate-y-1/2 p-2 bg-[#FFFFFF]/88 hover:bg-[#FFFFFF] text-[#10231C] border border-[#1B3B2F]/20 shadow-xs transition-opacity sm:opacity-85 sm:group-hover:opacity-100"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next image"
              className="absolute right-3 top-1/2 -translate-y-1/2 p-2 bg-[#FFFFFF]/88 hover:bg-[#FFFFFF] text-[#10231C] border border-[#1B3B2F]/20 shadow-xs transition-opacity sm:opacity-85 sm:group-hover:opacity-100"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* Multi-Image Thumbnail Strip */}
      {hasMultiple && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-[#58635D]">
            <span>Gallery ({validImages.length} saved photos)</span>
            {current.alt && <span className="truncate max-w-[65%] text-right">{current.alt}</span>}
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-5 gap-2.5">
            {validImages.map((img, idx) => {
              const isSelected = idx === safeIdx;
              return (
                <button
                  key={img.id || `${img.url}-${idx}`}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  aria-label={`View photo ${idx + 1} of ${validImages.length}`}
                  className={`relative aspect-[4/3] overflow-hidden border transition-all bg-[#EFE7D8] ${
                    isSelected
                      ? 'border-[#A64B35] ring-2 ring-[#A64B35]/35 opacity-100'
                      : 'border-[#29251F]/15 opacity-75 hover:opacity-100 hover:border-[#1B3B2F]/45'
                  }`}
                >
                  <SafeImage
                    src={img.url}
                    alt={img.alt || `${title} photo ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                  {idx === 0 && (
                    <span className="absolute bottom-1 left-1 px-1.5 py-0.5 bg-[#10231C]/85 text-[#C8A253] text-[9px] uppercase tracking-wider font-semibold">
                      Primary
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Fullscreen Museum Lightbox */}
      {lightboxOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0D1A15]/92 backdrop-blur-xs flex flex-col items-center justify-center p-4 sm:p-8"
          role="dialog"
          aria-modal="true"
          aria-label={`${title} image gallery`}
          onClick={() => setLightboxOpen(false)}
        >
          <div
            className="w-full max-w-5xl flex flex-col items-center gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between text-[#F8F7F4]">
              <div className="min-w-0">
                <p className="font-serif text-lg sm:text-xl truncate">{title}</p>
                <p className="text-xs text-[#C8A253] tabular-nums">
                  Photo {safeIdx + 1} of {validImages.length}
                  {current.alt ? ` · ${current.alt}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label="Close full-size gallery"
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative w-full max-h-[72vh] flex items-center justify-center bg-black/30 border border-white/10 overflow-hidden">
              <SafeImage
                src={current.url}
                alt={current.alt || title}
                className="max-h-[72vh] w-auto max-w-full object-contain"
              />
              {hasMultiple && (
                <>
                  <button
                    type="button"
                    onClick={goPrev}
                    aria-label="Previous image"
                    className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/60 hover:bg-black/80 text-white"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    aria-label="Next image"
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-black/60 hover:bg-black/80 text-white"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            {hasMultiple && (
              <div className="flex items-center gap-2 overflow-x-auto max-w-full py-1">
                {validImages.map((img, idx) => (
                  <button
                    key={img.id || `${img.url}-lb-${idx}`}
                    type="button"
                    onClick={() => setActiveIdx(idx)}
                    className={`w-16 h-12 shrink-0 overflow-hidden border transition-all ${
                      idx === safeIdx
                        ? 'border-[#C8A253] ring-2 ring-[#C8A253]/50 opacity-100'
                        : 'border-white/20 opacity-60 hover:opacity-100'
                    }`}
                  >
                    <SafeImage
                      src={img.url}
                      alt={img.alt || `${title} thumbnail ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
