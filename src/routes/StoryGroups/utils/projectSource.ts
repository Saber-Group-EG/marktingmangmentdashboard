import type { Project } from "@/api/interfaces/projectInterface";
import type { StoryGroup, StoryGroupCover, StoryLocalizedText } from "@/api/interfaces/storyGroupInterface";

// transformProject keeps the raw localized payload at runtime but the Project
// type does not declare it, so widen it structurally for this feature only.
export type ProjectSource = Project & {
    localizedName?: unknown;
    coverImage?: unknown;
    company?: unknown;
};

export type ProjectMediaType = "photo" | "video";

export interface ProjectMediaCandidate {
    url: string;
    type: ProjectMediaType;
    mimeType?: string;
    size?: number;
    originalName?: string;
    thumbnail?: string;
    projectId?: string;
    projectName?: { ar: string; en: string };
}

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord | null =>
    value && typeof value === "object" && !Array.isArray(value) ? (value as UnknownRecord) : null;

const asString = (value: unknown): string => (typeof value === "string" ? value : "");

// Company names arrive either as plain strings or as { en, ar } / { name }
// objects depending on how the reference was populated, so every shape is read.
const readDisplayName = (value: unknown): string => {
    const direct = asString(value).trim();
    if (direct) return direct;
    const record = asRecord(value);
    if (!record) return "";
    return readDisplayName(record.en) || readDisplayName(record.ar) || readDisplayName(record.name);
};

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;

const looksLikeObjectId = (value: string): boolean => OBJECT_ID_RE.test(value);

const readEntityId = (value: unknown): string => {
    const direct = asString(value).trim();
    if (direct && looksLikeObjectId(direct)) return direct;
    const record = asRecord(value);
    return asString(record?._id).trim() || asString(record?.id).trim();
};

const readOrder = (value: UnknownRecord | null): number => {
    const order = value?.order;
    return typeof order === "number" && Number.isFinite(order) ? order : 0;
};

const readThumbnail = (value: UnknownRecord): string | undefined => {
    const thumbnail = asString(value.thumbnail).trim();
    if (thumbnail) return thumbnail;
    const nested = asRecord(value.thumbnail);
    return nested ? asString(nested.url).trim() || undefined : undefined;
};

const resolveMediaType = (record: UnknownRecord, inheritedMime?: unknown): ProjectMediaType | null => {
    if (record.type === "video") return "video";
    if (record.type === "photo" || record.type === "before_after") return "photo";
    const mimeType = asString(record.mimeType).trim() || asString(inheritedMime).trim();
    if (mimeType.startsWith("video/")) return "video";
    if (mimeType.startsWith("image/")) return "photo";
    return null;
};

const toCandidate = (record: UnknownRecord, type: ProjectMediaType, inheritedMime?: unknown, projectId?: string, projectName?: { ar: string; en: string }): ProjectMediaCandidate | null => {
    const url = asString(record.url).trim();
    if (!url) return null;

    const candidate: ProjectMediaCandidate = { url, type };
    const mimeType = asString(record.mimeType).trim() || asString(inheritedMime).trim();
    if (mimeType) candidate.mimeType = mimeType;
    if (typeof record.size === "number" && Number.isFinite(record.size)) candidate.size = record.size;
    const originalName = asString(record.originalName).trim();
    if (originalName) candidate.originalName = originalName;
    const thumbnail = readThumbnail(record);
    if (thumbnail) candidate.thumbnail = thumbnail;
    if (projectId) candidate.projectId = projectId;
    if (projectName) candidate.projectName = projectName;
    return candidate;
};

/**
 * Flattens `project.material` into a de-duplicated list of photo and video
 * entries: top level typed entries plus every entry nested inside an `items[]`
 * group — the same shape PreviewProject uses to render a project's media.
 */
export const extractProjectMediaItems = (materials: unknown, projectId?: string, projectName?: { ar: string; en: string }): ProjectMediaCandidate[] => {
    if (!Array.isArray(materials)) return [];

    const sorted = [...materials].sort((a, b) => readOrder(asRecord(a)) - readOrder(asRecord(b)));
    const merged: ProjectMediaCandidate[] = [];

    sorted.forEach((rawMaterial) => {
        const material = asRecord(rawMaterial);
        if (!material) return;

        const children = Array.isArray(material.items) ? material.items.map(asRecord).filter((child): child is UnknownRecord => child !== null) : [];

        if (children.length > 0) {
            children.forEach((child) => {
                const type = resolveMediaType(child, material.mimeType);
                if (!type) return;
                const candidate = toCandidate(child, type, material.mimeType, projectId, projectName);
                if (candidate) merged.push(candidate);
            });
            return;
        }

        const type = resolveMediaType(material);
        if (!type) return;
        const candidate = toCandidate(material, type, undefined, projectId, projectName);
        if (candidate) merged.push(candidate);
    });

    const seen = new Set<string>();
    return merged.filter((candidate) => {
        if (seen.has(candidate.url)) return false;
        seen.add(candidate.url);
        return true;
    });
};

export const getProjectLocalizedTitle = (project: Project): { ar: string; en: string } => {
    const source = project as ProjectSource;
    const raw = asRecord(source.localizedName);
    const ar = raw ? asString(raw.ar).trim() : "";
    const en = raw ? asString(raw.en).trim() : "";
    const plain = asString(project.name).trim();

    if (ar && en) return { ar, en };
    if (ar) return { ar, en: en || ar || plain };
    if (en) return { ar: ar || en || plain, en };
    return { ar: plain, en: plain };
};

export interface ProjectCompanyRef {
    _id?: string;
    id?: string;
    name?: unknown;
}

/** Maps project-company id -> display name, for projects that store only the id. */
export const buildCompanyNameMap = (companies: ProjectCompanyRef[]): Map<string, string> => {
    const map = new Map<string, string>();
    companies.forEach((company) => {
        const id = asString(company._id).trim() || asString(company.id).trim();
        const name = readDisplayName(company.name);
        if (id && name && !map.has(id)) map.set(id, name);
    });
    return map;
};

export const getProjectCompanyName = (project: Project, companyNames?: ReadonlyMap<string, string>): string => {
    const company = (project as ProjectSource).company;
    // Populated references carry the name inline; bare references fall back to
    // the companies list fetched separately by the picker.
    const inlineName = readDisplayName(company);
    if (inlineName && !looksLikeObjectId(inlineName)) return inlineName;
    const companyId = readEntityId(company);
    return (companyId && companyNames?.get(companyId)) || "";
};

export const getProjectCoverUrl = (project: Project): string => {
    const source = project as ProjectSource;
    const fromCoverImage = asString(asRecord(source.coverImage)?.url).trim();
    return asString(project.mainCover?.url).trim() || asString(project.fullMainCover?.url).trim() || fromCoverImage;
};

export const storyGroupTitleForLang = (title: StoryGroup["title"], lang: "en" | "ar"): string => {
    const primary = lang === "ar" ? title.ar : title.en;
    const fallback = lang === "ar" ? title.en : title.ar;
    return (primary || fallback || "").trim();
};

export const toSubtitlePayload = (subtitle: StoryLocalizedText): StoryLocalizedText | undefined => {
    const payload: StoryLocalizedText = {};
    const ar = (subtitle.ar || "").trim();
    const en = (subtitle.en || "").trim();
    if (ar) payload.ar = ar;
    if (en) payload.en = en;
    return payload.ar || payload.en ? payload : undefined;
};

export const toCoverPayload = (cover: StoryGroupCover): StoryGroupCover | undefined => {
    const url = (cover.url || "").trim();
    if (!/^https?:\/\//i.test(url)) return undefined;
    const payload: StoryGroupCover = { url };
    if (cover.mimeType) payload.mimeType = cover.mimeType;
    if (typeof cover.size === "number") payload.size = cover.size;
    if (cover.originalName) payload.originalName = cover.originalName;
    return payload;
};
