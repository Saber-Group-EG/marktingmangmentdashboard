import { getSameOriginMediaUrl } from "./proxy";

const MIME_EXTENSIONS: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/avif": ".avif",
    "video/mp4": ".mp4",
    "video/quicktime": ".mov",
    "video/webm": ".webm",
    "video/x-matroska": ".mkv",
    "application/pdf": ".pdf",
};

const URL_EXTENSION_PATTERN = /\.([a-z0-9]{2,5})(?:$|[?#])/i;

export interface DownloadableMedia {
    url?: string;
    fileName?: string;
    mimeType?: string;
    fallbackName?: string;
}

/**
 * Media is stored on R2. Routing it through the same-origin proxy makes the
 * `download` attribute work and lets the browser stream the original file
 * instead of loading the whole file into memory.
 */
export function toDownloadHref(url: string): string {
    return getSameOriginMediaUrl(url);
}

function extensionFromUrl(url: string): string {
    if (!url || url.startsWith("data:") || url.startsWith("blob:")) return "";
    try {
        const path = new URL(url, window.location.origin).pathname;
        const match = path.match(URL_EXTENSION_PATTERN);
        return match ? `.${match[1].toLowerCase()}` : "";
    } catch {
        return "";
    }
}

function extensionFromMime(mimeType?: string): string {
    if (!mimeType) return "";
    return MIME_EXTENSIONS[mimeType.toLowerCase().split(";")[0].trim()] || "";
}

export function buildDownloadFileName(media: DownloadableMedia, fallbackName = "media"): string {
    const url = media.url || "";
    const rawName = (media.fileName || "").trim();
    let name = rawName;

    if (!name) {
        try {
            const path = new URL(url, window.location.origin).pathname;
            name = decodeURIComponent(path.split("/").pop() || "");
        } catch {
            name = "";
        }
    }

    name = name.replace(/[\\/:*?"<>|]+/g, "-").trim();
    if (!name) name = media.fallbackName || fallbackName;

    const hasExtension = /\.[a-z0-9]{2,5}$/i.test(name);
    if (!hasExtension) {
        const extension = extensionFromUrl(url) || extensionFromMime(media.mimeType);
        if (extension) name += extension;
    }

    return name;
}

/** Triggers a single browser download for the original (full-quality) file. */
export function downloadMedia(media: DownloadableMedia): boolean {
    if (!media?.url) return false;

    const anchor = document.createElement("a");
    anchor.href = toDownloadHref(media.url);
    anchor.download = buildDownloadFileName(media);
    anchor.rel = "noopener";
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    return true;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Downloads several files one by one. Browsers throttle simultaneous downloads,
 * so each click is spaced out and duplicate names are made unique.
 */
export async function downloadMediaBatch(
    files: DownloadableMedia[],
    options?: { delayMs?: number; onProgress?: (done: number, total: number) => void },
): Promise<number> {
    const validFiles = files.filter((file) => !!file?.url);
    if (!validFiles.length) return 0;

    const usedNames = new Map<string, number>();
    const delayMs = options?.delayMs ?? 350;
    let done = 0;

    for (const file of validFiles) {
        const name = buildDownloadFileName(file);
        const seen = usedNames.get(name) || 0;
        usedNames.set(name, seen + 1);

        const uniqueName = seen === 0 ? name : name.replace(/(\.[a-z0-9]{2,5})?$/i, `-${seen + 1}$1`);

        const anchor = document.createElement("a");
        anchor.href = toDownloadHref(file.url as string);
        anchor.download = uniqueName;
        anchor.rel = "noopener";
        anchor.style.display = "none";
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();

        done += 1;
        options?.onProgress?.(done, validFiles.length);

        if (done < validFiles.length) {
            await wait(delayMs);
        }
    }

    return done;
}
