import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { X, Upload, Images, Search, Check, Loader2, ArrowLeft, ZoomIn, ZoomOut, Crop, Trash2, UserRound } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useProjects } from "@/hooks/queries";
import { getProjectById } from "@/api/requests/projectsService";
import type { CastMember } from "@/api/requests/castService";
import type { Project } from "@/api/interfaces/projectInterface";
import { uploadDataUrlToR2 } from "@/utils/r2Upload";
import { getSameOriginMediaUrl } from "@/utils/proxy";

type Tr = (key: string, fallback: string) => string;

type CastPhotoModalProps = {
    member: CastMember;
    currentPhoto: string;
    saving: boolean;
    tr: Tr;
    onClose: () => void;
    onSave: (url: string) => void;
};

const OUTPUT_SIZE = 800; // px, square JPEG stored as the member's photo
const MAX_ZOOM = 3;

const isVideoUrl = (url: string) => /\.(mp4|webm|ogg|mov|m4v)(\?|$)/i.test(url);

// Every still image in a project: cover, photo sections, bulk items and before/after sides.
const projectPhotos = (project: Project): string[] => {
    const urls: string[] = [];
    const add = (url?: string, type?: string) => {
        if (!url || type === "video" || isVideoUrl(url) || urls.includes(url)) return;
        urls.push(url);
    };
    add(project.mainCover?.url);
    for (const m of project.material || []) {
        if (m.type === "before_after") {
            add(m.before?.url, m.before?.type);
            add(m.after?.url, m.after?.type);
        } else if (Array.isArray(m.items) && m.items.length) {
            for (const item of m.items as Array<{ url?: string; type?: string; before?: { url?: string; type?: string }; after?: { url?: string; type?: string } }>) {
                if (item.type === "before_after") {
                    add(item.before?.url, item.before?.type);
                    add(item.after?.url, item.after?.type);
                } else {
                    add(item.url, item.type);
                }
            }
        } else if (m.type === "photo") {
            add(m.url);
        }
    }
    return urls;
};

const castIds = (project: Project): string[] =>
    (project.cast || []).map((c) => {
        const ref = (c as { castId?: unknown }).castId ?? c;
        if (typeof ref === "string") return ref;
        const obj = ref as { _id?: string; id?: string } | null;
        return obj?._id || obj?.id || "";
    });

const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = () => reject(new Error("Failed to read file"));
        reader.readAsDataURL(file);
    });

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

const AdjustPhoto = ({ src, tr, onBack, onConfirm, busy }: {
    src: string; tr: Tr; onBack: () => void; onConfirm: (dataUrl: string) => void; busy: boolean;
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
                {natural && (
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
                )}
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

/* ------------------------------------------------------------------ */

const CastPhotoModal = ({ member, currentPhoto, saving, tr, onClose, onSave }: CastPhotoModalProps) => {
    // Someone with a photo starts on it (adjust or remove); otherwise on upload.
    const [tab, setTab] = useState<"current" | "upload" | "project">(currentPhoto ? "current" : "upload");
    const [confirmRemove, setConfirmRemove] = useState(false);
    const [search, setSearch] = useState("");
    const [openProject, setOpenProject] = useState<Project | null>(null);
    const [adjusting, setAdjusting] = useState("");
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);

    // Loaded only when the project tab is opened; cached by react-query afterwards.
    const { data: projects = [], isLoading } = useProjects({ PageCount: "all" }, { enabled: tab === "project" });

    // Projects this person appears in come first, then the rest; only projects with photos.
    const list = useMemo(() => {
        const q = search.trim().toLowerCase();
        return (Array.isArray(projects) ? projects : [])
            .map((p) => ({ project: p, photos: projectPhotos(p), featured: castIds(p).includes(member._id) }))
            .filter((p) => p.photos.length > 0 && (!q || (p.project.name || "").toLowerCase().includes(q)))
            .sort((a, b) => Number(b.featured) - Number(a.featured));
    }, [projects, search, member._id]);

    // The opened project is fetched in full so every photo shows, not only what the list carried.
    // (Fetched directly: the shared project hook would reuse the list copy without refetching.)
    const { data: fullProject, isFetching: loadingProject } = useQuery({
        queryKey: ["cast-photo-project", openProject?.id],
        queryFn: () => getProjectById(openProject?.id || ""),
        enabled: Boolean(openProject?.id),
        staleTime: 5 * 60 * 1000,
    });
    const openPhotos = useMemo(() => {
        if (!openProject) return [];
        const urls = projectPhotos(openProject);
        if (fullProject && fullProject.id === openProject.id) {
            for (const url of projectPhotos(fullProject)) if (!urls.includes(url)) urls.push(url);
        }
        return urls;
    }, [openProject, fullProject]);
    const coverUrl = openProject?.mainCover?.url || fullProject?.mainCover?.url || "";

    const pickFile = async (file?: File) => {
        if (!file) return;
        setError("");
        try {
            setAdjusting(await readFileAsDataUrl(file));
        } catch {
            setError(tr("photo_upload_failed", "Failed to upload photo"));
        }
    };

    // Upload only the cropped square, then store its URL on the member.
    const saveCropped = async (dataUrl: string) => {
        setUploading(true);
        setError("");
        try {
            const uploaded = await uploadDataUrlToR2(dataUrl, {
                fileName: `cast-${member._id}-${Date.now()}.jpg`,
                resourceType: "image",
            });
            onSave(uploaded.url);
        } catch {
            setError(tr("photo_upload_failed", "Failed to upload photo"));
        } finally {
            setUploading(false);
        }
    };

    const tabClass = (active: boolean) =>
        `inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
            active ? "bg-light-500 text-white" : "text-light-700 hover:bg-light-100 dark:text-dark-300 dark:hover:bg-dark-700"
        }`;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
            <div
                role="dialog"
                aria-modal="true"
                className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-dark-800"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center justify-between gap-4 border-b border-light-200 px-6 py-4 dark:border-dark-700">
                    <div className="flex min-w-0 items-center gap-3">
                        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-full border border-light-200 bg-light-100 dark:border-dark-700 dark:bg-dark-700">
                            {currentPhoto && <img src={currentPhoto} alt={member.name} className="h-full w-full object-cover" />}
                        </div>
                        <div className="min-w-0">
                            <h3 className="truncate text-lg font-semibold text-light-900 dark:text-dark-50">{member.name}</h3>
                            <p className="text-sm text-light-600 dark:text-dark-400">
                                {adjusting ? tr("cast_photo_adjust", "Adjust how the photo shows") : tr("cast_change_photo", "Change photo")}
                            </p>
                        </div>
                    </div>
                    <button type="button" onClick={onClose} aria-label={tr("close", "Close")} className="btn-ghost rounded-lg p-2">
                        <X size={18} />
                    </button>
                </div>

                {!adjusting && (
                    <div className="flex flex-wrap gap-2 px-6 pt-4">
                        {currentPhoto && (
                            <button type="button" className={tabClass(tab === "current")} onClick={() => setTab("current")}>
                                <UserRound size={16} />
                                {tr("cast_photo_current", "Current photo")}
                            </button>
                        )}
                        <button type="button" className={tabClass(tab === "upload")} onClick={() => setTab("upload")}>
                            <Upload size={16} />
                            {tr("cast_photo_upload", "Upload")}
                        </button>
                        <button type="button" className={tabClass(tab === "project")} onClick={() => setTab("project")}>
                            <Images size={16} />
                            {tr("cast_photo_from_project", "From a project")}
                        </button>
                    </div>
                )}

                <div className="min-h-[340px] flex-1 overflow-y-auto px-6 py-4">
                    {adjusting ? (
                        <AdjustPhoto
                            src={adjusting}
                            tr={tr}
                            busy={uploading || saving}
                            onBack={() => setAdjusting("")}
                            onConfirm={saveCropped}
                        />
                    ) : tab === "current" && currentPhoto ? (
                        <div className="flex flex-col items-center gap-5 py-4">
                            <div className="h-48 w-48 overflow-hidden rounded-full border-4 border-light-200 bg-light-100 dark:border-dark-700 dark:bg-dark-700">
                                <img src={currentPhoto} alt={member.name} className="h-full w-full object-cover object-[50%_25%]" />
                            </div>
                            {confirmRemove ? (
                                <div className="flex flex-col items-center gap-3">
                                    <p className="text-sm text-light-700 dark:text-dark-300">{tr("cast_photo_remove_confirm", "Remove this photo? Initials will show instead.")}</p>
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setConfirmRemove(false)}
                                            className="rounded-lg border border-light-300 px-4 py-2 text-sm font-medium text-light-700 hover:bg-light-50 dark:border-dark-600 dark:text-dark-200 dark:hover:bg-dark-700"
                                        >
                                            {tr("cancel", "Cancel")}
                                        </button>
                                        <button
                                            type="button"
                                            disabled={saving}
                                            onClick={() => onSave("")}
                                            className="inline-flex items-center gap-2 rounded-lg bg-light-500 px-4 py-2 text-sm font-medium text-white hover:bg-light-600 disabled:opacity-50"
                                        >
                                            {saving ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                                            {tr("cast_photo_remove", "Remove photo")}
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div className="flex flex-wrap justify-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setAdjusting(currentPhoto)}
                                        className="inline-flex items-center gap-2 rounded-lg bg-light-500 px-4 py-2 text-sm font-medium text-white hover:bg-light-600"
                                    >
                                        <Crop size={16} />
                                        {tr("cast_photo_adjust_crop", "Adjust crop")}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setTab("upload")}
                                        className="inline-flex items-center gap-2 rounded-lg border border-light-300 px-4 py-2 text-sm font-medium text-light-700 hover:bg-light-50 dark:border-dark-600 dark:text-dark-200 dark:hover:bg-dark-700"
                                    >
                                        <Upload size={16} />
                                        {tr("cast_photo_replace", "Replace photo")}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setConfirmRemove(true)}
                                        className="inline-flex items-center gap-2 rounded-lg border border-light-300 px-4 py-2 text-sm font-medium text-light-600 hover:bg-light-50 dark:border-dark-600 dark:text-light-400 dark:hover:bg-dark-700"
                                    >
                                        <Trash2 size={16} />
                                        {tr("cast_photo_remove", "Remove photo")}
                                    </button>
                                </div>
                            )}
                        </div>
                    ) : tab === "upload" ? (
                        <label className="flex h-64 cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-light-300 text-light-600 transition-colors hover:border-light-500 hover:bg-light-50 dark:border-dark-600 dark:text-dark-300 dark:hover:bg-dark-700/50">
                            <Upload size={28} />
                            <span className="text-sm font-medium">{tr("cast_photo_choose_file", "Choose a photo from your device")}</span>
                            <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                    pickFile(e.target.files?.[0]);
                                    e.target.value = "";
                                }}
                            />
                        </label>
                    ) : openProject ? (
                        <div>
                            <button
                                type="button"
                                onClick={() => setOpenProject(null)}
                                className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-light-700 hover:text-light-900 dark:text-dark-300 dark:hover:text-dark-50"
                            >
                                <ArrowLeft size={16} className="rtl:rotate-180" />
                                {openProject.name}
                                <span className="font-normal text-light-500 dark:text-dark-400">
                                    · {openPhotos.length} {tr("cast_photo_photos", "photos")}
                                </span>
                                {loadingProject && <Loader2 size={14} className="animate-spin" />}
                            </button>
                            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                                {openPhotos.map((url) => (
                                    <button
                                        key={url}
                                        type="button"
                                        onClick={() => setAdjusting(url)}
                                        className="relative aspect-square overflow-hidden rounded-xl border-2 border-transparent transition-all hover:border-light-400"
                                    >
                                        <img src={url} alt="" loading="lazy" className="h-full w-full object-cover object-top" />
                                        {url === coverUrl && (
                                            <span className="absolute start-1.5 top-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                                {tr("cast_photo_cover", "Cover")}
                                            </span>
                                        )}
                                    </button>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <div>
                            <div className="relative mb-3">
                                <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-light-500 dark:text-dark-400" />
                                <input
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder={tr("cast_photo_search_projects", "Search projects...")}
                                    className="input w-full ps-9"
                                />
                            </div>
                            {isLoading ? (
                                <div className="flex justify-center py-16 text-light-500">
                                    <Loader2 className="animate-spin" />
                                </div>
                            ) : list.length === 0 ? (
                                <p className="py-16 text-center text-sm text-light-600 dark:text-dark-400">
                                    {tr("cast_photo_no_projects", "No projects with photos found.")}
                                </p>
                            ) : (
                                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                                    {list.map(({ project, photos, featured }) => (
                                        <button
                                            key={project.id}
                                            type="button"
                                            onClick={() => setOpenProject(project)}
                                            className="group overflow-hidden rounded-xl border border-light-200 text-start transition-colors hover:border-light-400 dark:border-dark-700 dark:hover:border-dark-500"
                                        >
                                            <div className="aspect-[4/3] overflow-hidden bg-light-100 dark:bg-dark-700">
                                                <img
                                                    src={photos[0]}
                                                    alt=""
                                                    loading="lazy"
                                                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                                />
                                            </div>
                                            <div className="p-2.5">
                                                <p className="truncate text-sm font-medium text-light-900 dark:text-dark-50">{project.name}</p>
                                                <p className="text-xs text-light-600 dark:text-dark-400">
                                                    {featured
                                                        ? tr("cast_photo_featured", "Features this person")
                                                        : `${photos.length} ${tr("cast_photo_photos", "photos")}`}
                                                </p>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                    {error && !adjusting && <p className="mt-4 text-center text-sm text-light-600">{error}</p>}
                </div>
            </div>
        </div>
    );
};

export default CastPhotoModal;
