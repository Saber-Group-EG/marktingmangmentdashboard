import { useMemo } from "react";
import { Check, Film, Image as ImageIcon, Loader2 } from "lucide-react";
import { useProject } from "@/hooks/queries";
import { useLang } from "@/hooks/useLang";
import { cn } from "@/utils/cn";
import { getProxiedCoverUrl } from "@/utils/proxy";
import { extractProjectMediaItems, getProjectLocalizedTitle, type ProjectMediaCandidate } from "../utils/projectSource";

interface ProjectVideoPickerProps {
    projectId: string;
    selectedUrls: string[];
    onToggle: (candidate: ProjectMediaCandidate) => void;
    disabled?: boolean;
}

const tr = (t: (key: string) => string, key: string, fallback: string): string => {
    const value = t(key);
    return !value || value === key ? fallback : value;
};

const ProjectVideoPicker = ({ projectId, selectedUrls, onToggle, disabled = false }: ProjectVideoPickerProps) => {
    const { t, lang } = useLang();
    const { data: project, isLoading, isError } = useProject(projectId);
    const projectTitle = project ? getProjectLocalizedTitle(project) : { ar: "", en: "" };
    const media = useMemo(() => extractProjectMediaItems(project?.material, projectId, projectTitle), [project?.material, projectId, projectTitle]);
    const selected = useMemo(() => new Set(selectedUrls), [selectedUrls]);

    const title = projectTitle;
    const projectLabel = ((lang === "ar" ? title.ar : title.en) || title.en || title.ar).trim();
    const selectedCount = media.filter((item) => selected.has(item.url)).length;

    if (isLoading) {
        return (
            <div className="text-light-500 dark:text-dark-400 flex items-center justify-center gap-2 py-10 text-sm">
                <Loader2
                    size={18}
                    className="animate-spin"
                />
                {tr(t, "loading_project_data", "Loading project data...")}
            </div>
        );
    }

    if (isError) {
        return <p className="text-danger-500 py-8 text-center text-sm">{tr(t, "project_load_failed", "Failed to load project media")}</p>;
    }

    return (
        <div className="border-light-200/70 dark:border-dark-700/70 dark:bg-dark-900/60 rounded-2xl border bg-white/80 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                    <h3 className="text-light-900 dark:text-dark-50 truncate text-sm font-semibold">
                        {tr(t, "step_select_media", "Step 2 — Select photos & videos")}
                    </h3>
                    <p className="text-light-600 dark:text-dark-300 mt-0.5 truncate text-xs">
                        {projectLabel
                            ? `${projectLabel} · ${tr(t, "select_media_hint", "Tap a photo or video to add or remove it from the group.")}`
                            : tr(t, "select_media_hint", "Tap a photo or video to add or remove it from the group.")}
                    </p>
                </div>
                <span className="border-light-200 bg-light-50 text-light-700 dark:border-dark-600 dark:bg-dark-800 dark:text-dark-200 rounded-full border px-2.5 py-1 text-xs font-semibold">
                    {selectedCount} / {media.length}
                </span>
            </div>

            {media.length === 0 ? (
                <p className="text-light-600 dark:text-dark-300 py-8 text-center text-sm">
                    {tr(t, "no_project_media", "This project has no photos or videos.")}
                </p>
            ) : (
                <ul className="grid max-h-[460px] grid-cols-2 gap-3 overflow-y-auto p-0.5 sm:grid-cols-3">
                    {media.map((item, index) => {
                        const isSelected = selected.has(item.url);
                        const label =
                            (item.originalName || "").trim() ||
                            `${item.type === "photo" ? tr(t, "photo", "Photo") : tr(t, "video", "Video")} ${index + 1}`;
                        const poster = item.thumbnail ? getProxiedCoverUrl(item.thumbnail, { width: 320, quality: 60 }) : "";
                        const photoPreview = item.type === "photo" ? getProxiedCoverUrl(item.url, { width: 320, quality: 60 }) : "";

                        return (
                            <li key={`${item.url}-${index}`}>
                                <button
                                    type="button"
                                    onClick={() => onToggle(item)}
                                    disabled={disabled}
                                    aria-pressed={isSelected}
                                    className={cn(
                                        "group relative block w-full overflow-hidden rounded-xl border text-start transition-all disabled:opacity-60",
                                        isSelected
                                            ? "border-light-500 ring-light-500/50 dark:border-secdark-700 dark:ring-secdark-700/50 ring-2"
                                            : "border-light-200 hover:border-light-300 dark:border-dark-700 dark:hover:border-dark-600",
                                    )}
                                >
                                    <span className="bg-dark-950 relative block aspect-video w-full overflow-hidden">
                                        {photoPreview ? (
                                            <img
                                                src={photoPreview}
                                                alt=""
                                                loading="lazy"
                                                className="h-full w-full object-cover"
                                            />
                                        ) : poster ? (
                                            <img
                                                src={poster}
                                                alt=""
                                                loading="lazy"
                                                className="h-full w-full object-cover"
                                            />
                                        ) : (
                                            <video
                                                src={item.url}
                                                preload="metadata"
                                                muted
                                                playsInline
                                                className="h-full w-full object-cover"
                                            />
                                        )}
                                        <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                            {item.type === "photo" ? <ImageIcon size={10} /> : <Film size={10} />}
                                            {item.type === "photo" ? tr(t, "photo", "Photo") : tr(t, "video", "Video")}
                                        </span>
                                        {isSelected && (
                                            <span className="bg-light-500 dark:bg-secdark-700 absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full text-white shadow">
                                                <Check size={14} />
                                            </span>
                                        )}
                                    </span>
                                    <span className="text-light-700 dark:text-dark-200 block truncate px-2 py-1.5 text-[11px] font-medium">
                                        {label}
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
};

export default ProjectVideoPicker;
