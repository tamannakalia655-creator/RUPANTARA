import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export interface LightboxRevisionItem {
  id: string;
  imageUrl: string;
  title: string;
  label?: string;
}

interface ImageLightboxModalProps {
  isOpen: boolean;
  imageUrl: string | null;
  title?: string;
  subtitle?: string;
  promptText?: string;
  onClose: () => void;
  onDownload?: () => void;
  revisions?: LightboxRevisionItem[];
  onSelectRevision?: (item: LightboxRevisionItem) => void;
}

const ZOOM_STEPS = [1, 1.5, 2] as const;

export function ImageLightboxModal({
  isOpen,
  imageUrl,
  title = 'Generated AI Design',
  subtitle,
  promptText,
  onClose,
  onDownload,
  revisions,
  onSelectRevision,
}: ImageLightboxModalProps) {
  const [zoomIndex, setZoomIndex] = useState<number>(0);

  const activeRevIndex =
    revisions && imageUrl ? revisions.findIndex((r) => r.imageUrl === imageUrl) : -1;
  const hasMultiple = Boolean(revisions && revisions.length > 1 && onSelectRevision);

  useEffect(() => {
    if (!isOpen) {
      setZoomIndex(0);
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        setZoomIndex((idx) => Math.min(ZOOM_STEPS.length - 1, idx + 1));
      } else if (e.key === '-') {
        setZoomIndex((idx) => Math.max(0, idx - 1));
      } else if (e.key === '0') {
        setZoomIndex(0);
      } else if (hasMultiple && revisions && onSelectRevision && activeRevIndex >= 0) {
        if (e.key === 'ArrowLeft') {
          const prevIdx = (activeRevIndex - 1 + revisions.length) % revisions.length;
          onSelectRevision(revisions[prevIdx]);
          setZoomIndex(0);
        } else if (e.key === 'ArrowRight') {
          const nextIdx = (activeRevIndex + 1) % revisions.length;
          onSelectRevision(revisions[nextIdx]);
          setZoomIndex(0);
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, hasMultiple, revisions, onSelectRevision, activeRevIndex]);

  if (!isOpen || !imageUrl) return null;

  const zoom = ZOOM_STEPS[zoomIndex];

  function handleFallbackDownload() {
    if (onDownload) {
      onDownload();
      return;
    }
    if (!imageUrl) return;
    const slug = (title || 'rupantara-design')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const ext = imageUrl.startsWith('data:image/png')
      ? 'png'
      : imageUrl.startsWith('data:image/webp')
        ? 'webp'
        : 'jpg';
    const link = document.createElement('a');
    link.href = imageUrl;
    link.download = `rupantara-${slug}.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Full-size view: ${title}`}
      className="fixed inset-0 z-[120] bg-[#1C1814]/92 backdrop-blur-sm flex flex-col text-[#FBF8F2]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Top Toolbar */}
      <div className="shrink-0 px-4 sm:px-6 py-3.5 border-b border-[#FBF8F2]/12 bg-[#1C1814]/85 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-serif text-xl sm:text-2xl text-[#FBF8F2] truncate">{title}</h3>
          {subtitle && (
            <p className="text-[11px] font-mono text-[#E7C986]/90 truncate">{subtitle}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Zoom Controls */}
          <div className="inline-flex items-center border border-[#FBF8F2]/20 bg-[#29251F]/80">
            <button
              type="button"
              disabled={zoomIndex === 0}
              onClick={() => setZoomIndex((idx) => Math.max(0, idx - 1))}
              aria-label="Zoom out"
              className="px-2.5 py-2 text-xs text-[#FBF8F2] hover:bg-[#FBF8F2]/10 disabled:opacity-40 transition-colors"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomIndex(0)}
              className="px-2.5 py-2 text-[11px] font-mono text-[#FBF8F2] hover:bg-[#FBF8F2]/10 border-x border-[#FBF8F2]/15 tabular-nums whitespace-nowrap"
              title="Reset to full view"
            >
              {zoom === 1 ? 'Fit' : `${zoom}x`}
            </button>
            <button
              type="button"
              disabled={zoomIndex === ZOOM_STEPS.length - 1}
              onClick={() => setZoomIndex((idx) => Math.min(ZOOM_STEPS.length - 1, idx + 1))}
              aria-label="Zoom in"
              className="px-2.5 py-2 text-xs text-[#FBF8F2] hover:bg-[#FBF8F2]/10 disabled:opacity-40 transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleFallbackDownload}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#A64B35] text-[#FBF8F2] text-xs font-medium hover:bg-[#8A3B28] transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Download
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close full-size viewer"
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#FBF8F2]/25 text-xs text-[#FBF8F2] hover:border-[#E7C986] hover:text-[#E7C986] transition-colors whitespace-nowrap"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">Close</span>
          </button>
        </div>
      </div>

      {/* Main Uncropped Full-Image Stage */}
      <div
        className="relative flex-1 min-h-0 overflow-auto flex items-center justify-center p-4 sm:p-8"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {hasMultiple && revisions && onSelectRevision && activeRevIndex >= 0 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const prevIdx = (activeRevIndex - 1 + revisions.length) % revisions.length;
                onSelectRevision(revisions[prevIdx]);
                setZoomIndex(0);
              }}
              aria-label="Previous generated image"
              className="fixed left-3 sm:left-6 top-1/2 -translate-y-1/2 z-20 p-2.5 bg-[#29251F]/85 border border-[#FBF8F2]/20 text-[#FBF8F2] hover:border-[#E7C986] hover:text-[#E7C986] transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const nextIdx = (activeRevIndex + 1) % revisions.length;
                onSelectRevision(revisions[nextIdx]);
                setZoomIndex(0);
              }}
              aria-label="Next generated image"
              className="fixed right-3 sm:right-6 top-1/2 -translate-y-1/2 z-20 p-2.5 bg-[#29251F]/85 border border-[#FBF8F2]/20 text-[#FBF8F2] hover:border-[#E7C986] hover:text-[#E7C986] transition-colors"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}

        <div
          className={`flex items-center justify-center ${
            zoom === 1 ? 'w-full h-full' : 'm-auto'
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          <img
            src={imageUrl}
            alt={title}
            onClick={() => setZoomIndex((idx) => (idx === 0 ? 1 : 0))}
            className={`border border-[#C5A15B]/35 bg-[#29251F] shadow-2xl transition-transform duration-200 ${
              zoom === 1
                ? 'max-w-[92vw] max-h-[76vh] w-auto h-auto object-contain cursor-zoom-in'
                : 'cursor-zoom-out'
            }`}
            style={
              zoom > 1
                ? {
                    maxWidth: 'none',
                    maxHeight: 'none',
                    width: `${Math.round(zoom * 82)}vmin`,
                    height: 'auto',
                  }
                : undefined
            }
          />
        </div>
      </div>

      {/* Bottom Prompt / Revision Footer */}
      {(promptText || hasMultiple) && (
        <div className="shrink-0 px-4 sm:px-6 py-3 border-t border-[#FBF8F2]/12 bg-[#1C1814]/90 flex flex-wrap items-center justify-between gap-3 text-xs">
          {promptText ? (
            <p className="text-[#F7F1E6]/75 max-w-4xl line-clamp-2 leading-relaxed">
              <span className="text-[#E7C986] font-medium inline-flex items-center gap-1 mr-1.5">
                <Maximize2 className="w-3 h-3" />
                Full Uncropped View ·
              </span>
              {promptText}
            </p>
          ) : (
            <span className="text-[#F7F1E6]/70">Click image to toggle zoom · Press Esc to close</span>
          )}

          {hasMultiple && revisions && onSelectRevision && (
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {revisions.map((rev, idx) => {
                const selected = rev.imageUrl === imageUrl;
                return (
                  <button
                    key={rev.id}
                    type="button"
                    onClick={() => {
                      onSelectRevision(rev);
                      setZoomIndex(0);
                    }}
                    className={`px-2.5 py-1 text-[11px] font-mono border transition-colors whitespace-nowrap ${
                      selected
                        ? 'border-[#E7C986] bg-[#E7C986]/20 text-[#FBF8F2]'
                        : 'border-[#FBF8F2]/20 text-[#F7F1E6]/70 hover:text-[#FBF8F2]'
                    }`}
                  >
                    {rev.label || `v${idx + 1}`}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
