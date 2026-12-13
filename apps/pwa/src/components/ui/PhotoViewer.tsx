import { useEffect, useRef, useState } from "react";
import { PiCaretLeftBold, PiCaretRightBold, PiXBold } from "react-icons/pi";

export interface ViewerPhoto {
  id: string;
  url: string;
  caption?: string | null;
}

export interface PhotoViewerProps {
  photos: ViewerPhoto[];
  index: number | null;
  onClose: () => void;
  onIndexChange: (index: number) => void;
}

export function PhotoViewer({
  photos,
  index,
  onClose,
  onIndexChange,
}: PhotoViewerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const photo = index !== null ? photos[index] : undefined;
  const open = photo !== undefined;
  const count = photos.length;
  const hasMany = photos.length > 1;
  const controlClass =
    "z-10 rounded-full bg-black/60 p-2 text-white hover:bg-black/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-white";
  const showNext = () => {
    if (index === null) return;
    onIndexChange((index + 1) % count);
  };

  const showPrevious = () => {
    if (index === null) return;
    onIndexChange((index - 1 + count) % count);
  };

  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const failed = photo !== undefined && failedUrl === photo.url;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (index !== null && photo === undefined) onClose();
  }, [index, photo, onClose]);

  return (
    <dialog
      className="m-auto max-h-none max-w-none overflow-hidden bg-transparent p-0 backdrop:bg-black/85"
      ref={dialogRef}
      aria-label="Photo viewer"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") showNext();
        else if (e.key === "ArrowLeft") showPrevious();
      }}
    >
      {photo && (
        <figure className="flex flex-col items-center gap-3">
          <div className="relative">
            {/* Close button, top-right */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close photo"
              className={`absolute top-2 right-2 ${controlClass}`}
            >
              <PiXBold className="h-5 w-5" />
            </button>
            {hasMany && (
              <>
                <button
                  type="button"
                  onClick={showPrevious}
                  aria-label="Previous photo"
                  className={`absolute left-2 top-1/2 -translate-y-1/2 ${controlClass}`}
                >
                  <PiCaretLeftBold className="h-6 w-6" />
                </button>

                <button
                  type="button"
                  onClick={showNext}
                  aria-label="Next photo"
                  className={`absolute right-2 top-1/2 -translate-y-1/2 ${controlClass}`}
                >
                  <PiCaretRightBold className="h-6 w-6" />
                </button>
              </>
            )}

            {failed ? (
              <div className="flex aspect-square w-[min(80vw,24rem)] items-center justify-center rounded-lg border border-white/20 p-6 text-center text-sm text-white/80">
                This photo couldn't be loaded. The link may have expired —
                reload the page to try again.
              </div>
            ) : (
              <img
                src={photo.url}
                alt={photo.caption || "Service photo"}
                className="block max-h-[80dvh] max-w-[calc(100vw-2rem)] rounded-lg object-contain"
                onError={() => setFailedUrl(photo.url)}
              />
            )}
          </div>

          {hasMany && (
            <p className="text-xs text-white/70" aria-live="polite">
              {index! + 1} / {photos.length}
            </p>
          )}

          {/* Caption, if present */}
          {photo.caption && (
            <figcaption className="max-w-prose text-center text-sm text-white/90">
              {photo.caption}
            </figcaption>
          )}
        </figure>
      )}
    </dialog>
  );
}
