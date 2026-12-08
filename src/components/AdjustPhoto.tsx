import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ArrowLeft, Check, Loader2, ZoomIn, ZoomOut } from "lucide-react";
import { getSameOriginMediaUrl } from "@/utils/proxy";

type Tr = (key: string, fallback: string) => string;

const OUTPUT_SIZE = 800; // px, square JPEG
const MAX_ZOOM = 3;

/* ------------------------------------------------------------------ */
/* Adjust step: drag to position, slider to zoom, live circle previews */
/* ------------------------------------------------------------------ */

// Position of the image's top-left corner inside a square frame of `frame` px, at `scale` px per source px.
type Crop = { x: number; y: number; scale: number };

const clampCrop = (crop: Crop, w: number, h: number, frame: number): Crop => ({
    scale: crop.scale,
    x: Math.min(0, Math.max(frame - w * crop.scale, crop.x)),
    y: Math.min(0, Math.max(frame - h * crop.scale, crop.y)),
});

// Renders the image cropped the same way inside a circle of `size` px.
const CropCircle = ({ src, crop, frame, size, natural, grayscale }: {
    src: string; crop: Crop; frame: number; size: number; natural: { w: number; h: number }; grayscale?: boolean;
}) => {
    const k = size / frame;
    return (
        <div className="relative shrink-0 overflow-hidden rounded-full bg-dark-900" style={{ width: size, height: size }}>
            <img
                src={src}
                alt=""
                draggable={false}
                className={`absolute max-w-none select-none ${grayscale ? "grayscale" : ""}`}
                style={{ left: crop.x * k, top: crop.y * k, width: natural.w * crop.scale * k, height: natural.h * crop.scale * k }}
            />
        </div>
    );
};

// `preview` draws the "how it looks on the website" panel; it gets a function that renders the
// current crop as a circle of any size. Without it, the team-list preview is shown.
export type CropPreview = (circle: (size: number, grayscale?: boolean) => ReactNode) => ReactNode;

const AdjustPhoto = ({ src, tr, onBack, onConfirm, busy, preview }: {
    src: string; tr: Tr; onBack: () => void; onConfirm: (dataUrl: string) => void; busy: boolean; preview?: CropPreview;
}) => {
    const frame = 280;
    const imgRef = useRef<HTMLImageElement | null>(null);
    const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
    const [crop, setCrop] = useState<Crop>({ x: 0, y: 0, scale: 1 });
    const [zoom, setZoom] = useState(1);
    const [error, setError] = useState("");
    const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
    // Same-origin copy so the canvas can read it back when saving.
    const loadSrc = getSameOriginMediaUrl(src);

    const onLoad = () => {
        const img = imgRef.current;
        if (!img) return;
        const w = img.naturalWidth, h = img.naturalHeight;
        const scale = frame / Math.min(w, h);
        setNatural({ w, h });
        setZoom(1);
        // Centred, a little above the middle on portraits so faces land in the circle.
        setCrop(clampCrop({ scale, x: (frame - w * scale) / 2, y: -(h * scale - frame) * 0.2 }, w, h, frame));
    };

    const setZoomAround = useCallback((next: number) => {
        if (!natural) return;
        setZoom(next);
        setCrop((c) => {
            const scale = (frame / Math.min(natural.w, natural.h)) * next;
            const ratio = scale / c.scale;
            const centre = frame / 2;
            return clampCrop(
                { scale, x: centre - (centre - c.x) * ratio, y: centre - (centre - c.y) * ratio },
                natural.w, natural.h, frame,
            );
        });
    }, [natural]);

    const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { px: e.clientX, py: e.clientY, x: crop.x, y: crop.y };
    };
    const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
        if (!drag.current || !natural) return;
        const d = drag.current;
        setCrop((c) => clampCrop({ ...c, x: d.x + e.clientX - d.px, y: d.y + e.clientY - d.py }, natural.w, natural.h, frame));
    };
    const onPointerUp = () => { drag.current = null; };

    const onWheel = (e: React.WheelEvent) => {
        setZoomAround(Math.min(MAX_ZOOM, Math.max(1, zoom - e.deltaY * 0.0015)));
    };

    const confirm = () => {
        const img = imgRef.current;
        if (!img || !natural) return;
        try {
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = OUTPUT_SIZE;
            const ctx = canvas.getContext("2d");
            if (!ctx) throw new Error("no canvas");
            const size = frame / crop.scale;
            ctx.drawImage(img, -crop.x / crop.scale, -crop.y / crop.scale, size, size, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
            onConfirm(canvas.toDataURL("image/jpeg", 0.9));
        } catch {
            setError(tr("cast_photo_crop_failed", "Couldn't prepare this photo. Try another one."));
        }
    };

    return (
        <div>
            <button
                type="button"
                onClick={onBack}
                className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-light-700 hover:text-light-900 dark:text-dark-300 dark:hover:text-dark-50"
            >
                <ArrowLeft size={16} className="rtl:rotate-180" />
                {tr("cast_photo_pick_another", "Pick another photo")}
            </button>

            <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start sm:justify-center">
                <div className="flex flex-col items-center gap-3">
                    {/* Drag frame: the circle shows what will be kept */}
                    <div
                        className="relative cursor-grab touch-none select-none overflow-hidden rounded-2xl bg-dark-900 active:cursor-grabbing"
                        style={{ width: frame, height: frame }}
                        onPointerDown={onPointerDown}
                        onPointerMove={onPointerMove}
                        onPointerUp={onPointerUp}
                        onPointerCancel={onPointerUp}
                        onWheel={onWheel}
                    >
                        <img
                            ref={imgRef}
                            src={loadSrc}
                            crossOrigin={loadSrc.startsWith("data:") ? undefined : "anonymous"}
                            alt=""
                            draggable={false}
                            onLoad={onLoad}
                            onError={() => setError(tr("cast_photo_load_failed", "Couldn't load this photo."))}
                            className="absolute max-w-none select-none"
                            style={
                                natural
                                    ? { left: crop.x, top: crop.y, width: natural.w * crop.scale, height: natural.h * crop.scale }
                                    : { opacity: 0 }
                            }
                        />
                        <div
                            className="pointer-events-none absolute inset-0 rounded-full"
                            style={{ boxShadow: "0 0 0 9999px rgba(0,0,0,.55)", outline: "2px solid rgba(255,255,255,.85)", outlineOffset: -2 }}
                        />
                        {!natural && !error && (
                            <div className="absolute inset-0 flex items-center justify-center text-white">
                                <Loader2 className="animate-spin" />
                            </div>
                        )}
                    </div>
                    <div className="flex w-full items-center gap-2" style={{ maxWidth: frame }}>
                        <ZoomOut size={16} className="shrink-0 text-light-600 dark:text-dark-400" />
                        <input
                            type="range"
                            min={1}
                            max={MAX_ZOOM}
                            step={0.01}
                            value={zoom}
                            disabled={!natural}
                            onChange={(e) => setZoomAround(Number(e.target.value))}
                            aria-label={tr("cast_photo_zoom", "Zoom")}
                            className="w-full accent-light-500"
                        />
                        <ZoomIn size={16} className="shrink-0 text-light-600 dark:text-dark-400" />
                    </div>
                    <p className="text-xs text-light-600 dark:text-dark-400">{tr("cast_photo_drag_hint", "Drag to position, slide to zoom")}</p>
                </div>

                {/* Live preview, as the website shows it */}
                {natural &&
                    (preview ? (
                        preview((size, grayscale) => (
                            <CropCircle src={loadSrc} crop={crop} frame={frame} size={size} natural={natural} grayscale={grayscale} />
                        ))
                    ) : (
                        <div className="flex flex-col items-center gap-4 rounded-2xl bg-dark-900 p-5 text-white">
                            <p className="text-xs font-semibold uppercase tracking-wider text-neutral-400">{tr("cast_photo_preview", "On the website")}</p>
                            <CropCircle src={loadSrc} crop={crop} frame={frame} size={150} natural={natural} />
                            <div className="flex items-center gap-3">
                                <CropCircle src={loadSrc} crop={crop} frame={frame} size={56} natural={natural} grayscale />
                                <div>
                                    <p className="text-sm font-bold">{tr("cast_photo_preview_list", "In the team list")}</p>
                                    <p className="text-xs text-neutral-400">{tr("cast_photo_preview_tap", "Opens in colour when tapped")}</p>
                                </div>
                            </div>
                        </div>
                    ))}
            </div>

            {error && <p className="mt-4 text-center text-sm text-light-600">{error}</p>}

            <div className="mt-5 flex justify-center">
                <button
                    type="button"
                    onClick={confirm}
                    disabled={!natural || busy}
                    className="inline-flex items-center gap-2 rounded-lg bg-light-500 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-light-600 disabled:opacity-50"
                >
                    {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
                    {tr("cast_photo_use", "Use this photo")}
                </button>
            </div>
        </div>
    );
};


export default AdjustPhoto;
