import React, { useState, useRef, useEffect, useMemo } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useLang } from "@/hooks/useLang";
import { useCreateProject, useProjectTypes, useProjectCast, useProject, useCategories, useSubcategories, useProjectCompanies, useCreateProjectCompany, projectsKeys, useCreateSubcategory, useProjectsPaginated } from "@/hooks/queries";
import { useQueryClient } from "@tanstack/react-query";
import ReactQuill from "react-quill-new";
import "react-quill-new/dist/quill.snow.css";
import CastSocialLinks from "@/components/CastSocialLinks";
import SocialLinkIcons from "@/components/SocialLinkIcons";
import UploadProgressOverlay from "@/components/UploadProgressOverlay";
import { useUploadProgress } from "@/hooks/useUploadProgress";
import { needsUpload, uploadThumbnailToR2, uploadDataUrlToR2Cached, uploadDataUrlToR2, uploadFileToR2, runWithConcurrency, assertNoLocalUrls } from "@/utils/r2Upload";

import { useAutoTranslatePair } from "@/hooks/useAutoTranslatePair";
import { stripHtml } from "@/utils/translateText";
import TranslateButton from "@/components/TranslateButton";
import { Autocomplete, TextField, Chip, Avatar } from "@mui/material";
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors, DragOverlay, useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy, arrayMove, horizontalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
    Plus, X, ArrowLeft, CheckCircle, AlertCircle,
    Trash2, Edit, MapPin, Users, Layers, Loader2,
    Image as ImageIcon, Video, Code, Upload, GripVertical,
    Camera, User, FileText, Info, Copy, Target, Check, Download,
    Building2, UserRound
} from "lucide-react";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { Calendar } from "lucide-react";
import { createCategory } from "@/api/requests/categoriesService";
import { createType } from "@/api/requests/typesService";
import { createCast } from "@/api/requests/castService";
import { togglePublishProject } from "@/api/requests/projectsService";
import { showAlert } from "@/utils/swal";
import ImportMaterialsModal from "@/components/ImportMaterialsModal";
import MaterialLightbox from "@/components/MaterialLightbox";
import IconPicker from "@/components/IconPicker";
import { getSameOriginMediaUrl } from "@/utils/proxy";
import { downloadMedia } from "@/utils/mediaDownload";

interface Material {
  _id?: string;
    type: "photo" | "bulk" | "video" | "before_after" | "text" | "html";
  order: number;
  caption?: any;
  description?: any;
  url?: string;
  mimeType?: string;
  size?: number;
  originalName?: string;
    thumbnail?: string | { url: string; mimeType?: string; size?: number; originalName?: string };
    items?: (PhotoMaterialItem | VideoMaterialItem)[];
  textContent?: any;
  htmlContent?: any;
    before?: { url: string; label?: any; type?: string; mimeType?: string; originalName?: string; size?: number };
    after?: { url: string; label?: any; type?: string; mimeType?: string; originalName?: string; size?: number };
}

interface PhotoMaterialItem {
    url: string;
    mimeType?: string;
    size?: number;
    originalName?: string;
    type?: "photo";
}

interface VideoMaterialItem {
    url: string;
    mimeType?: string;
    size?: number;
    originalName?: string;
    thumbnail?: string;
    caption?: any;
    type?: "video";
    _file?: File;
}

interface Cast {
    _id?: string;
    name: string;
    title: string[];
    order: number;
    clientId?: string;
    socialLinks?: { platform: string; url: string }[];
    photo?: any;
}

type PhotoItem = { url: string; mimeType?: string; size?: number; originalName?: string; type?: string };

const SortablePhotoItem: React.FC<{ item: PhotoItem; index: number; onRemove: (i: number) => void; removeLabel: string; downloadLabel: string; otherGroups?: { label: string; index: number }[]; onMoveToGroup?: (itemIndex: number, targetGroupIndex: number) => void }> = ({ item, index, onRemove, removeLabel, downloadLabel, otherGroups, onMoveToGroup }) => {
    const { attributes, listeners, setNodeRef, transform, isDragging } = useSortable({ id: `${item.originalName || item.url}-${index}` });
    const style = { transform: CSS.Transform.toString(transform), transition: undefined, zIndex: isDragging ? 50 : undefined, opacity: isDragging ? 0.5 : 1 };
    const [showMoveMenu, setShowMoveMenu] = useState(false);
    const moveMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!showMoveMenu) return;
        const handler = (e: MouseEvent) => {
            if (moveMenuRef.current && !moveMenuRef.current.contains(e.target as Node)) {
                setShowMoveMenu(false);
            }
        };
        document.addEventListener("mousedown", handler);
        return () => document.removeEventListener("mousedown", handler);
    }, [showMoveMenu]);

    return (
        <div ref={setNodeRef} style={style} {...attributes} {...listeners} className="flex items-center gap-3 border border-light-200 dark:border-dark-700 rounded-lg p-2 shadow-sm hover:shadow-md cursor-grab active:cursor-grabbing touch-none">
            <GripVertical className="w-4 h-4 shrink-0 text-light-400 dark:text-dark-500" />
            <img src={item.url} alt={item.originalName || `Photo ${index + 1}`} className="shrink-0 w-12 h-12 object-cover rounded pointer-events-none" />
            <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-light-900 dark:text-dark-50 truncate">{item.originalName || `Photo ${index + 1}`}</div>
                <div className="text-xs text-light-500 dark:text-dark-400">#{index + 1}</div>
            </div>
            {otherGroups && otherGroups.length > 0 && onMoveToGroup && (
                <div className="relative shrink-0 pointer-events-auto" ref={moveMenuRef}>
                    <button type="button" onClick={(e) => { e.stopPropagation(); setShowMoveMenu(!showMoveMenu); }} onPointerDown={(e) => e.stopPropagation()} className="p-1.5 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/30 text-blue-500 transition-colors" title="Move to another group" aria-label="Move to another group">
                        <Layers className="w-4 h-4" />
                    </button>
                    {showMoveMenu && (
                        <div className="absolute right-0 top-full mt-1 z-50 bg-white dark:bg-dark-800 border border-light-200 dark:border-dark-700 rounded-lg shadow-lg py-1 min-w-[180px]">
                            <div className="px-3 py-1.5 text-xs font-medium text-light-500 dark:text-dark-400 border-b border-light-200 dark:border-dark-700">Move to group</div>
                            {otherGroups.map((g) => (
                                <button key={g.index} type="button" onClick={(e) => { e.stopPropagation(); onMoveToGroup(index, g.index); setShowMoveMenu(false); }} className="w-full text-left px-3 py-2 text-sm text-light-700 dark:text-dark-300 hover:bg-light-100 dark:hover:bg-dark-700 transition-colors">
                                    {g.label}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}
            <button type="button" onClick={(e) => { e.stopPropagation(); downloadMedia({ url: item.url, fileName: item.originalName, mimeType: item.mimeType, fallbackName: `photo-${index + 1}` }); }} onPointerDown={(e) => e.stopPropagation()} className="shrink-0 p-1.5 rounded-lg hover:bg-primary-50 dark:hover:bg-primary-950/30 text-primary-500 transition-colors pointer-events-auto" title={downloadLabel} aria-label={downloadLabel}>
                <Download className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => onRemove(index)} className="shrink-0 p-1.5 rounded-lg hover:bg-danger-50 dark:hover:bg-danger-950/30 text-danger-500 transition-colors pointer-events-auto" title={removeLabel} aria-label={removeLabel}>
                <X className="w-4 h-4" />
            </button>
        </div>
    );
};

type SortableVideoItemProps = {
    item: VideoMaterialItem;
    index: number;
    onRemove: (i: number) => void;
    onThumbnailUpload: (index: number, file: File) => void;
    onRemoveThumbnail: (index: number) => void;
    onFrameSelect: (index: number, dataUrl: string) => void;
    onFrameSelectForCover: (dataUrl: string) => void;
    removeLabel: string;
    downloadLabel: string;
    materialCaption?: any;
    materialDescription?: any;
    otherGroups?: { label: string; index: number }[];
    onMoveToGroup?: (itemIndex: number, targetGroupIndex: number) => void;
};

const VideoFrameSelector: React.FC<{ videoUrl: string; onSelect: (dataUrl: string) => void; onSelectForCover?: (dataUrl: string) => void; onClose: () => void }> = ({ videoUrl, onSelect, onSelectForCover, onClose }) => {
    const videoRef = React.useRef<HTMLVideoElement>(null);
    const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
    const [currentTime, setCurrentTime] = React.useState(0);
    const [duration, setDuration] = React.useState(0);

    // Use proxy URL to avoid CORS taint on canvas
    const proxyVideoUrl = React.useMemo(() => {
        if (videoUrl.startsWith("blob:") || videoUrl.startsWith("data:")) return videoUrl;
        return videoUrl.replace(/^https?:\/\/upload\.ats\.sabergroup-eg\.com/, '/r2-proxy');
    }, [videoUrl]);

    const formatTime = (s: number) => {
        const m = Math.floor(s / 60);
        const sec = Math.floor(s % 60);
        const ms = Math.floor((s % 1) * 10);
        return `${m}:${String(sec).padStart(2, "0")}.${ms}`;
    };

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-2 sm:p-4" onClick={onClose}>
            <div className="bg-dark-900 rounded-xl sm:rounded-2xl shadow-2xl w-full h-full max-w-[95vw] sm:max-w-[85vw] md:max-w-4xl max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-dark-700 shrink-0">
                    <h3 className="text-sm sm:text-base font-semibold text-dark-50">Select Thumbnail Frame</h3>
                    <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-dark-700 text-dark-400 transition-colors"><X className="w-5 h-5" /></button>
                </div>
                <div className="flex-1 flex flex-col p-3 sm:p-5 gap-3 sm:gap-4 overflow-hidden min-h-0">
                    <div className="flex-1 min-h-0 rounded-lg sm:rounded-xl overflow-hidden bg-black flex items-center justify-center">
                        <video
                            ref={videoRef}
                            src={proxyVideoUrl}
                            className="max-w-full max-h-full rounded-lg"
                            controls
                            muted
                            preload="auto"
                            autoPlay={false}
                            playsInline={false}
                            onTimeUpdate={() => setCurrentTime(videoRef.current?.currentTime || 0)}
                            onLoadedMetadata={() => setDuration(videoRef.current?.duration || 0)}
                        />
                    </div>

                    <div className="shrink-0 space-y-2">
                        <input
                            type="range"
                            min={0}
                            max={duration || 0}
                            step={0.1}
                            value={currentTime}
                            onChange={(e) => {
                                const time = parseFloat(e.target.value);
                                setCurrentTime(time);
                                if (videoRef.current) videoRef.current.currentTime = time;
                            }}
                            className="w-full h-2 bg-dark-600 rounded-lg appearance-none cursor-pointer accent-primary-500"
                        />
                        <div className="flex justify-between text-xs text-dark-400">
                            <span>{formatTime(currentTime)}</span>
                            <span>{formatTime(duration)}</span>
                        </div>
                    </div>

                    <div className="shrink-0 flex justify-end gap-2 sm:gap-3">
                        <button
                            onClick={onClose}
                            className="px-4 sm:px-5 py-2 sm:py-2.5 bg-dark-700 hover:bg-dark-600 text-dark-200 rounded-lg text-xs sm:text-sm font-medium transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={async () => {
                                const video = videoRef.current;
                                if (!video) return;
                                const time = video.currentTime;
                                if (!video.videoWidth || !video.videoHeight) {
                                    try {
                                        await video.play();
                                        await new Promise((r) => setTimeout(r, 200));
                                        video.pause();
                                        video.currentTime = time;
                                        await new Promise((r) => {
                                            const handler = () => { video.removeEventListener("seeked", handler); r(null); };
                                            video.addEventListener("seeked", handler);
                                            setTimeout(r, 1000);
                                        });
                                        await new Promise((r) => setTimeout(r, 100));
                                    } catch { /* ignore */ }
                                }
                                const w = video.videoWidth;
                                const h = video.videoHeight;
                                if (!w || !h) return;
                                const canvas = canvasRef.current || document.createElement("canvas");
                                canvasRef.current = canvas;
                                canvas.width = w;
                                canvas.height = h;
                                const ctx = canvas.getContext("2d");
                                if (!ctx) return;
                                ctx.drawImage(video, 0, 0, w, h);
                                onSelectForCover?.(canvas.toDataURL("image/jpeg", 0.85));
                            }}
                            className="px-4 sm:px-5 py-2 sm:py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs sm:text-sm font-medium transition-colors flex items-center gap-2"
                        >
                            <Camera className="w-4 h-4" />
                            <span className="hidden sm:inline">Capture for Main Cover</span>
                            <span className="sm:hidden">Cover</span>
                        </button>
                        <button
                            onClick={async () => {
                                const video = videoRef.current;
                                if (!video) return;
                                const time = video.currentTime;
                                if (!video.videoWidth || !video.videoHeight) {
                                    try {
                                        await video.play();
                                        await new Promise((r) => setTimeout(r, 200));
                                        video.pause();
                                        video.currentTime = time;
                                        await new Promise((r) => {
                                            const handler = () => { video.removeEventListener("seeked", handler); r(null); };
                                            video.addEventListener("seeked", handler);
                                            setTimeout(r, 1000);
                                        });
                                        await new Promise((r) => setTimeout(r, 100));
                                    } catch { /* ignore */ }
                                }
                                const w = video.videoWidth;
                                const h = video.videoHeight;
                                if (!w || !h) return;
                                const canvas = canvasRef.current || document.createElement("canvas");
                                canvasRef.current = canvas;
                                canvas.width = w;
                                canvas.height = h;
                                const ctx = canvas.getContext("2d");
                                if (!ctx) return;
                                ctx.drawImage(video, 0, 0, w, h);
                                onSelect(canvas.toDataURL("image/jpeg", 0.85));
                            }}
                            className="px-4 sm:px-5 py-2 sm:py-2.5 bg-primary-500 hover:bg-primary-600 text-white rounded-lg text-xs sm:text-sm font-medium transition-colors flex items-center gap-2"
                        >
                            <Camera className="w-4 h-4" />
                            <span className="hidden sm:inline">Capture for Thumbnail</span>
                            <span className="sm:hidden">Thumbnail</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

const SortableVideoItem: React.FC<SortableVideoItemProps> = ({ item, index, onRemove, onThumbnailUpload, onRemoveThumbnail, onFrameSelect, onFrameSelectForCover, removeLabel, downloadLabel, materialCaption, materialDescription, otherGroups, onMoveToGroup }) => {
    const { attributes, listeners, setNodeRef, transform, isDragging } = useSortable({ id: `${item.originalName || item.url}-${index}` });
    const style = { transform: CSS.Transform.toString(transform), transition: undefined, zIndex: isDragging ? 50 : undefined, opacity: isDragging ? 0.5 : 1 };
    const thumbUrl = item.thumbnail || undefined;
    const caption = materialCaption || "";
    const description = materialDescription || "";
    const [showFrameSelector, setShowFrameSelector] = React.useState(false);
    const [showMoveMenu, setShowMoveMenu] = React.useState(false);
    const moveMenuRef = React.useRef<HTMLDivElement>(null);

    React.useEffect(() => {
        if (!showMoveMenu) return;
        const handler = (e: MouseEvent) => {
            if (moveMenuRef.current && !moveMenuRef.current.contains(e.target as Node)) {
                setShowMoveMenu(false);
            }
        };
        document.addEventListener("mousedown", handler);
        return () => document.removeEventListener("mousedown", handler);
    }, [showMoveMenu]);

    return (
        <>
        <div ref={setNodeRef} style={style} {...attributes} {...listeners} className="flex items-center gap-3 border border-light-200 dark:border-dark-700 rounded-lg p-2 shadow-sm hover:shadow-md cursor-grab active:cursor-grabbing touch-none">
            <GripVertical className="w-4 h-4 shrink-0 text-light-400 dark:text-dark-500" />
            {thumbUrl ? (
                <img src={thumbUrl} alt={item.originalName || `Video ${index + 1}`} className="shrink-0 w-12 h-12 object-cover rounded pointer-events-none" />
            ) : (
                <video src={item.url} className="shrink-0 w-12 h-12 object-cover rounded pointer-events-none" muted preload="metadata" />
            )}
            <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-light-900 dark:text-dark-50 truncate">{item.originalName || `Video ${index + 1}`}</div>
                <div className="text-xs text-light-500 dark:text-dark-400">
                    #{index + 1}
                    {caption && <span className="ml-1 text-light-600 dark:text-dark-300">— {caption}</span>}
                </div>
                {description && (
                    <div className="text-xs text-light-400 dark:text-dark-500 truncate mt-0.5">{description}</div>
                )}
            </div>
            <button type="button" onClick={() => setShowFrameSelector(true)} onPointerDown={(e) => e.stopPropagation()} className="shrink-0 p-1.5 rounded-lg hover:bg-primary-50 dark:hover:bg-primary-950/30 text-primary-500 transition-colors pointer-events-auto" title="Select frame from video" aria-label="Select frame from video">
                <Video className="w-4 h-4" />
            </button>
            {thumbUrl ? (
                <button type="button" onClick={() => onRemoveThumbnail(index)} className="shrink-0 p-1.5 rounded-lg hover:bg-warning-50 dark:hover:bg-warning-950/30 text-warning-500 transition-colors pointer-events-auto" title="Remove thumbnail" aria-label="Remove thumbnail">
                    <ImageIcon className="w-4 h-4" />
                </button>
            ) : (
                <label className="shrink-0 p-1.5 rounded-lg hover:bg-primary-50 dark:hover:bg-primary-950/30 text-primary-500 transition-colors pointer-events-auto cursor-pointer" title="Upload thumbnail" aria-label="Upload thumbnail">
                    <Upload className="w-4 h-4" />
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onThumbnailUpload(index, f); e.target.value = ""; }} />
                </label>
            )}
            {otherGroups && otherGroups.length > 0 && onMoveToGroup && (
                <div className="relative shrink-0 pointer-events-auto" ref={moveMenuRef}>
                    <button type="button" onClick={(e) => { e.stopPropagation(); setShowMoveMenu(!showMoveMenu); }} onPointerDown={(e) => e.stopPropagation()} className="p-1.5 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/30 text-blue-500 transition-colors" title="Move to another group" aria-label="Move to another group">
                        <Layers className="w-4 h-4" />
                    </button>
                    {showMoveMenu && (
                        <div className="absolute right-0 top-full mt-1 z-50 bg-white dark:bg-dark-800 border border-light-200 dark:border-dark-700 rounded-lg shadow-lg py-1 min-w-[180px]">
                            <div className="px-3 py-1.5 text-xs font-medium text-light-500 dark:text-dark-400 border-b border-light-200 dark:border-dark-700">Move to group</div>
                            {otherGroups.map((g) => (
                                <button key={g.index} type="button" onClick={(e) => { e.stopPropagation(); onMoveToGroup(index, g.index); setShowMoveMenu(false); }} className="w-full text-left px-3 py-2 text-sm text-light-700 dark:text-dark-300 hover:bg-light-100 dark:hover:bg-dark-700 transition-colors">
                                    {g.label}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}
            <button type="button" onClick={(e) => { e.stopPropagation(); downloadMedia({ url: item.url, fileName: item.originalName, mimeType: item.mimeType, fallbackName: `video-${index + 1}` }); }} onPointerDown={(e) => e.stopPropagation()} className="shrink-0 p-1.5 rounded-lg hover:bg-primary-50 dark:hover:bg-primary-950/30 text-primary-500 transition-colors pointer-events-auto" title={downloadLabel} aria-label={downloadLabel}>
                <Download className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => onRemove(index)} className="shrink-0 p-1.5 rounded-lg hover:bg-danger-50 dark:hover:bg-danger-950/30 text-danger-500 transition-colors pointer-events-auto" title={removeLabel} aria-label={removeLabel}>
                <X className="w-4 h-4" />
            </button>
        </div>
        {showFrameSelector && (
            <VideoFrameSelector videoUrl={item.url} onSelect={(dataUrl) => { onFrameSelect(index, dataUrl); setShowFrameSelector(false); }} onSelectForCover={(dataUrl) => { onFrameSelectForCover(dataUrl); setShowFrameSelector(false); }} onClose={() => setShowFrameSelector(false)} />
        )}
        </>
    );
};

const DraggableItemThumb: React.FC<{
    id: string;
    url: string;
    isVideo?: boolean;
    thumbnail?: string;
    label: string;
    onRemove: () => void;
    onPreview?: () => void;
    otherGroups?: { label: string; index: number }[];
    onMoveToGroup?: (targetGroupIndex: number) => void;
}> = ({ id, url, isVideo, thumbnail, label, onRemove, onPreview, otherGroups, onMoveToGroup }) => {
    const { attributes, listeners, setNodeRef, transform, isDragging } = useSortable({ id, data: { url, isVideo, thumbnail, label } });
    const style = {
        transform: CSS.Transform.toString(transform),
        transition: undefined,
        zIndex: isDragging ? 50 : undefined,
        opacity: isDragging ? 0.4 : 1,
    };
    const [showMoveMenu, setShowMoveMenu] = useState(false);
    const moveMenuRef = useRef<HTMLDivElement>(null);
    const pointerStartRef = useRef<{ x: number; y: number } | null>(null);

    useEffect(() => {
        if (!showMoveMenu) return;
        const handler = (e: MouseEvent) => {
            if (moveMenuRef.current && !moveMenuRef.current.contains(e.target as Node)) {
                setShowMoveMenu(false);
            }
        };
        document.addEventListener("mousedown", handler);
        return () => document.removeEventListener("mousedown", handler);
    }, [showMoveMenu]);

    const handlePointerDown = (e: React.PointerEvent) => {
        pointerStartRef.current = { x: e.clientX, y: e.clientY };
    };

    const handlePointerUp = (e: React.PointerEvent) => {
        if (!pointerStartRef.current) return;
        const dx = e.clientX - pointerStartRef.current.x;
        const dy = e.clientY - pointerStartRef.current.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        pointerStartRef.current = null;
        if (dist < 5) {
            onPreview?.();
        }
    };

    return (
        <div
            ref={setNodeRef}
            style={style}
            {...attributes}
            {...listeners}
            onPointerDown={(e) => { handlePointerDown(e); (listeners?.onPointerDown as any)?.(e); }}
            onPointerUp={(e) => { handlePointerUp(e); (listeners?.onPointerUp as any)?.(e); }}
            className="group relative shrink-0 w-24 h-24 rounded-lg overflow-hidden border border-light-200 dark:border-dark-700 cursor-grab active:cursor-grabbing shadow-sm hover:shadow-md transition-shadow touch-none"
        >
            {isVideo ? (
                thumbnail ? (
                    <img src={thumbnail} alt={label} className="w-full h-full object-cover pointer-events-none" />
                ) : (
                    <video src={url} className="w-full h-full object-cover pointer-events-none" muted preload="metadata" />
                )
            ) : (
                <img src={url} alt={label} className="w-full h-full object-cover pointer-events-none" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
            <div className="absolute bottom-0 left-0 right-0 p-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                <div className="text-[10px] text-white font-medium truncate drop-shadow">{label}</div>
            </div>
            <div className="absolute top-1 right-1 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                {otherGroups && otherGroups.length > 0 && onMoveToGroup && (
                    <div className="relative" ref={moveMenuRef}>
                        <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setShowMoveMenu(!showMoveMenu); }}
                            onPointerDown={(e) => e.stopPropagation()}
                            className="p-1 rounded-md bg-black/50 hover:bg-blue-600 text-white transition-colors"
                            title="Move to group"
                        >
                            <Layers className="w-3 h-3" />
                        </button>
                        {showMoveMenu && (
                            <div className="absolute right-0 top-full mt-1 z-50 bg-white dark:bg-dark-800 border border-light-200 dark:border-dark-700 rounded-lg shadow-lg py-1 min-w-[160px]">
                                <div className="px-2 py-1 text-[10px] font-medium text-light-500 dark:text-dark-400 border-b border-light-200 dark:border-dark-700">Move to</div>
                                {otherGroups.map((g) => (
                                    <button
                                        key={g.index}
                                        type="button"
                                        onClick={(e) => { e.stopPropagation(); onMoveToGroup(g.index); setShowMoveMenu(false); }}
                                        className="w-full text-left px-3 py-1.5 text-xs text-light-700 dark:text-dark-300 hover:bg-light-100 dark:hover:bg-dark-700 transition-colors"
                                    >
                                        {g.label}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                )}
                <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onRemove(); }}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="p-1 rounded-md bg-black/50 hover:bg-danger-600 text-white transition-colors"
                    title="Remove"
                >
                    <X className="w-3 h-3" />
                </button>
            </div>
        </div>
    );
};

const STORAGE_KEY = "addproject_draft";

const SortableMaterialGroup: React.FC<{
    id: string;
    children: (dragHandleProps: { listeners?: Record<string, any>; attributes?: Record<string, any> }) => React.ReactNode;
}> = ({ id, children }) => {
    const { attributes, listeners, setNodeRef, transform, isDragging } = useSortable({ id });
    const style: React.CSSProperties = {
        transform: CSS.Transform.toString(transform),
        transition: undefined,
        zIndex: isDragging ? 50 : undefined,
        opacity: isDragging ? 0.5 : 1,
    };
    return (
        <div ref={setNodeRef} style={style}>
            {children({ listeners, attributes })}
        </div>
    );
};

const DroppableGroupContent: React.FC<{
    groupId: string;
    children: React.ReactNode;
    className?: string;
}> = ({ groupId, children, className }) => {
    const { setNodeRef, isOver } = useDroppable({ id: groupId });
    return (
        <div ref={setNodeRef} className={className} style={isOver ? { outline: "2px dashed #6366f1", outlineOffset: "-2px", borderRadius: "0.5rem" } : undefined}>
            {children}
        </div>
    );
};

const materialsCollisionDetection = (args: any): any[] => {
    const { droppableContainers, pointerCoordinates } = args;
    if (!pointerCoordinates) return closestCenter(args);

    const within = droppableContainers.filter((c: any) => {
        const r = c.rect?.current || c.rect;
        if (!r) return false;
        return pointerCoordinates.x >= r.left && pointerCoordinates.x <= r.right && pointerCoordinates.y >= r.top && pointerCoordinates.y <= r.bottom;
    });

    if (within.length > 0) {
        within.sort((a: any, b: any) => {
            const ra = a.rect?.current || a.rect;
            const rb = b.rect?.current || b.rect;
            if (!ra || !rb) return 0;
            return (ra.width * ra.height) - (rb.width * rb.height);
        });
        return [{ id: within[0].id, data: within[0].data }];
    }

    return closestCenter(args);
};

const AddProject: React.FC = () => {
    const { t, lang } = useLang();
    const navigate = useNavigate();
    const tr = (key: string, fallback: string) => {
        const v = t(key);
        return !v || v === key ? fallback : v;
    };

    const localizedToString = (value: any): string => {
        if (!value) return "";
        if (typeof value === "string") return value;
        if (typeof value === "object") return value[lang] || value.en || value.ar || "";
        return "";
    };

    const extractBackendError = (err: any): string => {
        const data = err?.response?.data;
        if (!data) return err?.message || "Failed to create project";
        const base = data.message || "Failed to create project";
        const details = data.details;
        if (Array.isArray(details) && details.length > 0) {
            const msgs = details.map((d: any) => d.message || d.msg || "").filter(Boolean);
            if (msgs.length > 0) return `${base}<br><br>${msgs.join("<br>")}`;
        }
        return base;
    };

    const toLocalizedString = (value: any): { ar: string; en: string } => {
        if (value && typeof value === "object") {
            return { ar: value.ar ?? "", en: value.en ?? "" };
        }
        return { ar: value || "", en: value || "" };
    };

    const localizeSideLabel = (side: any): any => {
        if (!side) return side;
        return { ...side, label: toLocalizedString(side.label) };
    };
    
    const getDefaultFormState = () => ({
        name: { ar: "", en: "" },
        description: { ar: "", en: "" },
        location: { ar: "", en: "" },
        published: false,
        categories: [] as string[],
        subcategories: [] as string[],
        tagsEn: [] as string[],
        tagsAr: [] as string[],
        types: [] as string[],
        publishAt: null as Date | null,
        shootedAt: null as Date | null,
        parentProject: null as any,
        company: [] as any[],
        materials: [] as Material[],
        cast: [] as Cast[],
        mainCover: null as any,
        icon: "",
        isFeatured: false,
        isHero: false,
        hideClientName: false,
        internalLayout: null as number | null,
    });

    const mutation = useCreateProject();
    const queryClient = useQueryClient();
    // Replace useProjectCategories with useCategories
    const { data: projectCategoriesResponse } = useCategories({ type: "project" });
    const projectCategories = projectCategoriesResponse?.categories || [];
    const { data: projectSubcategoriesResponse } = useSubcategories({});
    const projectSubcategories = projectSubcategoriesResponse?.subcategories || [];
    const { data: projectTypes = [] } = useProjectTypes();
    const { data: projectCast = []} = useProjectCast();
    const { data: projectCompanies = [] } = useProjectCompanies();
    const [cloneProjectId, setCloneProjectId] = useState("");

    const { data: allProjectsPaginated, isLoading: isLoadingAllProjects } = useProjectsPaginated({ PageCount: "all" });

    const allProjects = useMemo(() => {
        return allProjectsPaginated?.data || [];
    }, [allProjectsPaginated]);

    const localizedName = (value: any): string => {
        if (!value) return "";
        if (typeof value === "string") return value;
        if (typeof value === "number") return String(value);
        if (typeof value === "object") {
            if ("en" in value || "ar" in value) return value.en || value.ar || "";
            if ("name" in value) return localizedName(value.name);
            if ("title" in value) return localizedName(value.title);
            return "";
        }
        return "";
    };

    const isLoadingCloneProjects = isLoadingAllProjects;
    const isLoadingParentProjects = isLoadingAllProjects;
    const { data: cloneSourceProject } = useProject(cloneProjectId || undefined, { enabled: !!cloneProjectId });
    const [form, setForm] = useState<any>(() => {
        const defaults = getDefaultFormState();
        try {
            const draft = localStorage.getItem(STORAGE_KEY);
            if (draft) {
                const parsed = JSON.parse(draft);
                if (parsed.publishAt) {
                    parsed.publishAt = new Date(parsed.publishAt);
                }
                if (parsed.shootedAt) {
                    parsed.shootedAt = new Date(parsed.shootedAt);
                }
                return {
                    ...defaults,
                    ...parsed,
                    name: { ...defaults.name, ...(parsed.name || {}) },
                    description: { ...defaults.description, ...(parsed.description || {}) },
                    location: { ...defaults.location, ...(parsed.location || {}) },
                    categories: Array.isArray(parsed.categories) ? parsed.categories : defaults.categories,
                    subcategories: Array.isArray(parsed.subcategories) ? parsed.subcategories : defaults.subcategories,
                    tagsEn: Array.isArray(parsed.tagsEn) ? parsed.tagsEn : defaults.tagsEn,
                    tagsAr: Array.isArray(parsed.tagsAr) ? parsed.tagsAr : defaults.tagsAr,
                    types: Array.isArray(parsed.types) ? parsed.types : defaults.types,
                    materials: Array.isArray(parsed.materials) ? parsed.materials : defaults.materials,
                    cast: Array.isArray(parsed.cast) ? parsed.cast : defaults.cast,
                };
            }
        } catch {
            // ignore corrupted draft
        }
        return defaults;
    });
    
    const [newTag, setNewTag] = useState("");
    const [newTagAr, setNewTagAr] = useState("");
    const [newCategory, setNewCategory] = useState("");
    const [newCategoryAr, setNewCategoryAr] = useState("");
    const [newType, setNewType] = useState("");
    const [newTypeAr, setNewTypeAr] = useState("");
    const [catAutocompleteKey, setCatAutocompleteKey] = useState(0);
    const [newSubcategory, setNewSubcategory] = useState<Record<string, string>>({});
    const [newSubcategoryAr, setNewSubcategoryAr] = useState<Record<string, string>>({});
    const [collapsedCategories, setCollapsedCategories] = useState<Set<string>>(new Set());
    const [subcatKeysByParent, setSubcatKeysByParent] = useState<Record<string, number>>({});
    const [typeAutocompleteKey, setTypeAutocompleteKey] = useState(0);
    // const [tagAutocompleteKey, setTagAutocompleteKey] = useState(0);
    const [validationErrors, setValidationErrors] = useState<{ tags?: string; categories?: string; subcategories?: string; types?: string }>({});
    const [newCompanyEn, setNewCompanyEn] = useState("");
    const [newCompanyAr, setNewCompanyAr] = useState("");
    const [newCompanyField, setNewCompanyField] = useState("");
    const [newCompanyFieldAr, setNewCompanyFieldAr] = useState("");
    const [newCompanyLogo, setNewCompanyLogo] = useState("");
    const [newCompanyKind, setNewCompanyKind] = useState<"brand" | "person">("brand");
    const [activeTab, setActiveTab] = useState<"basic" | "sectors" | "materials" | "cast" | "media">("basic");

    // Resolve string type IDs to full type objects once projectTypes loads
    useEffect(() => {
        if (!projectTypes.length || !form.types.length) return;
        const resolved = form.types.map((t: any) => {
            if (typeof t !== "string") return t;
            return projectTypes.find((pt: any) => (pt._id || pt.id) === t) || t;
        });
        const hasChanges = resolved.some((r: any, i: number) => r !== form.types[i]);
        if (hasChanges) {
            setForm((prev: any) => ({ ...prev, types: resolved }));
        }
    }, [projectTypes, form.types]);

    // Persist form draft to localStorage (strip heavy media to avoid quota issues)
    useEffect(() => {
        try {
            const toSave = {
                ...form,
                materials: (form.materials || []).map((m: any) => {
                    if (!m) return m;
                    const stripped: any = { ...m };
                    // Strip blob URLs (pending uploads) — they can't survive a page refresh anyway
                    if (needsUpload(stripped.url)) stripped.url = "";
                    if (needsUpload(stripped.thumbnail)) stripped.thumbnail = "";
                    if (stripped.before && needsUpload(stripped.before.url)) stripped.before = { ...stripped.before, url: "" };
                    if (stripped.after && needsUpload(stripped.after.url)) stripped.after = { ...stripped.after, url: "" };
                    // Strip items with pending uploads
                    if (Array.isArray(stripped.items)) {
                        stripped.items = stripped.items.map((it: any) => {
                            if (!it) return it;
                            const clean: any = { ...it };
                            if (needsUpload(clean.url)) clean.url = "";
                            if (needsUpload(clean.thumbnail)) clean.thumbnail = "";
                            if (clean._file) delete clean._file;
                            return clean;
                        });
                    }
                    if (stripped._file) delete stripped._file;
                    return stripped;
                }),
                mainCover: form.mainCover && needsUpload(form.mainCover.url) ? null : form.mainCover,
            };
            if (toSave.publishAt instanceof Date) {
                toSave.publishAt = toSave.publishAt.toISOString();
            }
            localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
        } catch {
            // ignore storage errors (e.g. quota exceeded)
        }
    }, [form]);

    const [editingMaterial, setEditingMaterial] = useState<Material | null>(null);
    const [editingMaterialIndex, setEditingMaterialIndex] = useState<number | null>(null);
    const [activeDragItem, setActiveDragItem] = useState<{ id: string; url: string; isVideo: boolean; thumbnail?: string; label: string } | null>(null);
    const [lightboxItem, setLightboxItem] = useState<{ url: string; label: string; isVideo?: boolean } | null>(null);
    const crossGroupDragTargetRef = useRef<{ toGroupIdx: number; toItemIdx: number } | null>(null);
    const draggedItemIdRef = useRef<string | null>(null);
    const [showImportModal, setShowImportModal] = useState(false);

    const [editingCast, setEditingCast] = useState<Cast | null>(null);
    const [castModalMode, setCastModalMode] = useState<"add" | "edit">("add");
    const [editingCastIndex, setEditingCastIndex] = useState<number | null>(null);
    const [draggedCastIndex, setDraggedCastIndex] = useState<number | null>(null);
    const [newMembersRows, setNewMembersRows] = useState<Cast[]>([]);
    const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "success" | "error">("idle");
    const fileInputRef = useRef<HTMLInputElement>(null);
    const displayImgRef = useRef<HTMLImageElement | null>(null);
    const loadedImgRef = useRef<HTMLImageElement | null>(null);
    const [mainCoverMeta, setMainCoverMeta] = useState<{ width: number; height: number } | null>(null);
    const [cropEnabled, setCropEnabled] = useState(false);
    const [cropCenter, setCropCenter] = useState<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
    const [zoom, setZoom] = useState(1);
    const [croppedPreview, setCroppedPreview] = useState<string | null>(null);
    const [overlayStyle, setOverlayStyle] = useState<React.CSSProperties>({});
    const [isDragging, setIsDragging] = useState(false);
    const isDraggingRef = useRef(false);
    const dragStartRef = useRef<{ x: number; y: number; center: { x: number; y: number } }>({ x: 0, y: 0, center: { x: 0.5, y: 0.5 } });
    const coverAspectRatio = form.isHero ? 16 / 9 : 4 / 5;
    const coverAspectClass = form.isHero ? "aspect-[16/9]" : "aspect-[4/5]";
    const [coverPickerMaterialIdx, setCoverPickerMaterialIdx] = useState<number | null>(null);
    const coverPickerRef = useRef<HTMLDivElement>(null);

    // Close picker on outside click
    useEffect(() => {
        if (coverPickerMaterialIdx === null) return;
        const handler = (e: MouseEvent) => {
            if (coverPickerRef.current && !coverPickerRef.current.contains(e.target as Node)) {
                setCoverPickerMaterialIdx(null);
            }
        };
        document.addEventListener("mousedown", handler);
        return () => document.removeEventListener("mousedown", handler);
    }, [coverPickerMaterialIdx]);

    const [showCoverPicker, setShowCoverPicker] = useState(false);
    const coverPickerAllRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!showCoverPicker) return;
        const handler = (e: MouseEvent) => {
            if (coverPickerAllRef.current && !coverPickerAllRef.current.contains(e.target as Node)) {
                setShowCoverPicker(false);
            }
        };
        document.addEventListener("mousedown", handler);
        return () => document.removeEventListener("mousedown", handler);
    }, [showCoverPicker]);

    // Submission progress UI state
    const [uploadModalOpen, setUploadModalOpen] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [uploadLabel, setUploadLabel] = useState("");
    const [, setUploadedSteps] = useState(0);
    const [, setTotalSteps] = useState(0);
    const [estimatedSecondsLeft, setEstimatedSecondsLeft] = useState<number | null>(null);

    // Photo selection upload progress overlay
    const photoUpload = useUploadProgress();
    const photoSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

    // Do NOT auto-prefill `form.cast` from `projectCast` — users must add members manually
    const [selectedExistingCast, setSelectedExistingCast] = useState<any[]>([]);
    const [selectedCastTitles, setSelectedCastTitles] = useState<Record<string, string[]>>({});

    const nameEnToAr = useAutoTranslatePair(form.name?.en || "", form.name?.ar || "", "ar", (t) => setForm((prev: any) => ({ ...prev, name: { ...prev.name, ar: t } })));
    const nameArToEn = useAutoTranslatePair(form.name?.ar || "", form.name?.en || "", "en", (t) => setForm((prev: any) => ({ ...prev, name: { ...prev.name, en: t } })));
    const descEnToAr = useAutoTranslatePair(form.description?.en || "", form.description?.ar || "", "ar", (t) => setForm((prev: any) => ({ ...prev, description: { ...prev.description, ar: t } })));
    const descArToEn = useAutoTranslatePair(form.description?.ar || "", form.description?.en || "", "en", (t) => setForm((prev: any) => ({ ...prev, description: { ...prev.description, en: t } })));
    const locEnToAr = useAutoTranslatePair(form.location?.en || "", form.location?.ar || "", "ar", (t) => setForm((prev: any) => ({ ...prev, location: { ...prev.location, ar: t } })));
    const locArToEn = useAutoTranslatePair(form.location?.ar || "", form.location?.en || "", "en", (t) => setForm((prev: any) => ({ ...prev, location: { ...prev.location, en: t } })));
    const companyEnToAr = useAutoTranslatePair(newCompanyEn, newCompanyAr, "ar", setNewCompanyAr);
    const companyArToEn = useAutoTranslatePair(newCompanyAr, newCompanyEn, "en", setNewCompanyEn);
    const tagEnToAr = useAutoTranslatePair(newTag, newTagAr, "ar", setNewTagAr);
    const tagArToEn = useAutoTranslatePair(newTagAr, newTag, "en", setNewTag);
    const catEnToAr = useAutoTranslatePair(newCategory, newCategoryAr, "ar", setNewCategoryAr);
    const catArToEn = useAutoTranslatePair(newCategoryAr, newCategory, "en", setNewCategory);
    const typeEnToAr = useAutoTranslatePair(newType, newTypeAr, "ar", setNewTypeAr);
    const typeArToEn = useAutoTranslatePair(newTypeAr, newType, "en", setNewType);
    const matCaptionEnToAr = useAutoTranslatePair(editingMaterial?.caption?.en || "", editingMaterial?.caption?.ar || "", "ar", (t) => setEditingMaterial((prev) => (prev ? { ...prev, caption: { ...prev.caption, ar: t } } : prev)));
    const matCaptionArToEn = useAutoTranslatePair(editingMaterial?.caption?.ar || "", editingMaterial?.caption?.en || "", "en", (t) => setEditingMaterial((prev) => (prev ? { ...prev, caption: { ...prev.caption, en: t } } : prev)));
    const matTextEnToAr = useAutoTranslatePair(stripHtml(editingMaterial?.textContent?.en || ""), editingMaterial?.textContent?.ar || "", "ar", (t) => setEditingMaterial((prev) => (prev ? { ...prev, textContent: { ...prev.textContent, ar: t } } : prev)));
    const matTextArToEn = useAutoTranslatePair(stripHtml(editingMaterial?.textContent?.ar || ""), editingMaterial?.textContent?.en || "", "en", (t) => setEditingMaterial((prev) => (prev ? { ...prev, textContent: { ...prev.textContent, en: t } } : prev)));
    const matBeforeEnToAr = useAutoTranslatePair(editingMaterial?.before?.label?.en || "", editingMaterial?.before?.label?.ar || "", "ar", (t) => setEditingMaterial((prev) => (prev ? { ...prev, before: { ...prev.before, url: prev.before?.url || "", label: { ...prev.before?.label, ar: t } } } : prev)));
    const matBeforeArToEn = useAutoTranslatePair(editingMaterial?.before?.label?.ar || "", editingMaterial?.before?.label?.en || "", "en", (t) => setEditingMaterial((prev) => (prev ? { ...prev, before: { ...prev.before, url: prev.before?.url || "", label: { ...prev.before?.label, en: t } } } : prev)));
    const matAfterEnToAr = useAutoTranslatePair(editingMaterial?.after?.label?.en || "", editingMaterial?.after?.label?.ar || "", "ar", (t) => setEditingMaterial((prev) => (prev ? { ...prev, after: { ...prev.after, url: prev.after?.url || "", label: { ...prev.after?.label, ar: t } } } : prev)));
    const matAfterArToEn = useAutoTranslatePair(editingMaterial?.after?.label?.ar || "", editingMaterial?.after?.label?.en || "", "en", (t) => setEditingMaterial((prev) => (prev ? { ...prev, after: { ...prev.after, url: prev.after?.url || "", label: { ...prev.after?.label, en: t } } } : prev)));
    const matDescEnToAr = useAutoTranslatePair(editingMaterial?.description?.en || "", editingMaterial?.description?.ar || "", "ar", (t) => setEditingMaterial((prev) => (prev ? { ...prev, description: { ...prev.description, ar: t } } : prev)));
    const matDescArToEn = useAutoTranslatePair(editingMaterial?.description?.ar || "", editingMaterial?.description?.en || "", "en", (t) => setEditingMaterial((prev) => (prev ? { ...prev, description: { ...prev.description, en: t } } : prev)));

    const parseTitles = (raw: any): string[] => {
        if (!raw) return [];
        const arr = Array.isArray(raw) ? raw : [raw];
        return arr.flatMap((v: any) => {
            const s = String(v || "").trim();
            if (!s) return [];
            return s.includes(",") ? s.split(",").map((x: string) => x.trim()).filter(Boolean) : [s];
        });
    };

    const getOptionLabel = (value: any): string => {
        if (typeof value === "string") return value;
        if (!value || typeof value !== "object") return "";
        const name = value.name;
        if (name && typeof name === "object") return name.en || name.ar || "";
        if (value.en || value.ar) return value.en || value.ar || "";
        return name || value.title || value.label || value.value || value._id || value.id || "";
    };

    const getOptionValue = (value: any): string => {
        if (typeof value === "string") return value.trim();
        if (!value || typeof value !== "object") return "";
        return value._id || value.id || value.name || value.title || value.value || "";
    };

    // company names may be localized objects {en, ar} — resolve to a display string
    const getCompanyLabel = (opt: any): string => {
        if (!opt) return "";
        if (typeof opt === "string") return opt;
        const name = opt.name;
        if (name && typeof name === "object") return name.en || name.ar || name || "";
        return getOptionLabel(opt);
    };

    // const makeLocalizedName = (en: string, ar: string): { en: string; ar: string } => ({ en: en.trim(), ar: ar.trim() });

    // const normalizeArrayField = (arr: any[] = []): { en: string; ar: string }[] => {
    //     const seen = new Set<string>();
    //     const result: { en: string; ar: string }[] = [];
    //     for (const item of arr || []) {
    //         let en = "";
    //         let ar = "";
    //         if (typeof item === "string") {
    //             en = item.trim();
    //         } else if (item && typeof item === "object") {
    //             const name = item.name;
    //             if (name && typeof name === "object") {
    //                 en = String(name.en || "").trim();
    //                 ar = String(name.ar || "").trim();
    //             } else if (item.en !== undefined || item.ar !== undefined) {
    //                 en = String(item.en || "").trim();
    //                 ar = String(item.ar || "").trim();
    //             } else {
    //                 en = getOptionLabel(item).trim();
    //             }
    //         }
    //         if (!en) continue;
    //         const key = `${en.toLowerCase()}__${ar.toLowerCase()}`;
    //         if (seen.has(key)) continue;
    //         seen.add(key);
    //         result.push({ en, ar });
    //     }
    //     return result;
    // };

    const resolveTaxonomyIds = async (items: any[], kind: "category" | "type"): Promise<string[]> => {
        const options = kind === "category" ? projectCategories : projectTypes;
        const resolved: string[] = [];
        for (const item of items || []) {
            // If the item already has a valid _id (e.g. selected from dropdown), use it directly
            const existingId = getOptionValue(item);
            if (existingId && /^[0-9a-fA-F]{24}$/.test(String(existingId))) {
                resolved.push(String(existingId));
                continue;
            }
            const label = getOptionLabel(item).trim();
            if (!label) continue;
            const existing = options.find((o: any) => getOptionLabel(o).toLowerCase() === label.toLowerCase());
            if (existing && getOptionValue(existing)) {
                resolved.push(getOptionValue(existing));
                continue;
            }
            const ar = item && typeof item === "object" ? String(item.ar || "").trim() : "";
            const created = kind === "category"
                ? await createCategory({ name: { en: label, ar }, type: "project" })
                : await createType({ name: { en: label, ar } });
            const createdId = (created as any)?._id || (created as any)?.id;
            if (createdId) resolved.push(createdId);
        }
        return resolved.filter(Boolean);
    };

    const isSameOption = (a: any, b: any): boolean => {
        const aId = a && typeof a === "object" ? String(a._id || a.id || "").trim() : "";
        const bId = b && typeof b === "object" ? String(b._id || b.id || "").trim() : "";
        if (aId && bId) return aId === bId;

        return getOptionLabel(a).trim().toLowerCase() === getOptionLabel(b).trim().toLowerCase();
    };

    const taxonomyAutocompleteSx = {
        fontFamily: "inherit",
        "& .MuiOutlinedInput-root": {
            minHeight: "2.5rem",
            borderRadius: "0.75rem",
            backgroundColor: "var(--color-white)",
            fontFamily: "inherit",
            "& .MuiOutlinedInput-notchedOutline": {
                borderColor: "var(--color-light-200)",
            },
            "&:hover .MuiOutlinedInput-notchedOutline": {
                borderColor: "var(--color-light-300)",
            },
            "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
                borderColor: "var(--color-light-500)",
            },
        },
        "& .MuiInputBase-input, & .MuiAutocomplete-input": {
            color: "var(--color-light-900)",
            fontSize: "0.875rem",
            fontFamily: "inherit",
            textTransform: "none",
        },
        "& .MuiInputBase-input::placeholder, & .MuiAutocomplete-input::placeholder": {
            color: "var(--color-light-400)",
            opacity: 1,
        },
        "& .MuiChip-root": {
            borderRadius: "0.5rem",
            backgroundColor: "var(--color-light-100)",
            color: "var(--color-light-700)",
            border: "1px solid var(--color-light-200)",
            height: "1.6rem",
            fontFamily: "inherit",
        },
        "& .MuiChip-label": {
            fontFamily: "inherit",
            textTransform: "none",
        },
        "& .MuiChip-deleteIcon": {
            color: "var(--color-light-500)",
        },
        "& .MuiAutocomplete-popupIndicator, & .MuiAutocomplete-clearIndicator": {
            color: "var(--color-light-500)",
        },
        ".dark & .MuiOutlinedInput-root": {
            backgroundColor: "var(--color-dark-900)",
        },
        ".dark & .MuiOutlinedInput-root .MuiOutlinedInput-notchedOutline": {
            borderColor: "var(--color-dark-700)",
        },
        ".dark & .MuiOutlinedInput-root:hover .MuiOutlinedInput-notchedOutline": {
            borderColor: "var(--color-dark-600)",
        },
        ".dark & .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline": {
            borderColor: "var(--color-secdark-700)",
        },
        ".dark & .MuiInputBase-input, .dark & .MuiAutocomplete-input": {
            color: "var(--color-dark-50)",
            fontFamily: "inherit",
        },
        ".dark & .MuiInputBase-input::placeholder, .dark & .MuiAutocomplete-input::placeholder": {
            color: "var(--color-dark-500)",
            opacity: 1,
        },
        ".dark & .MuiChip-root": {
            backgroundColor: "var(--color-dark-800)",
            color: "var(--color-dark-200)",
            borderColor: "var(--color-dark-700)",
            fontFamily: "inherit",
        },
        ".dark & .MuiChip-deleteIcon": {
            color: "var(--color-dark-400)",
        },
        ".dark & .MuiAutocomplete-popupIndicator, .dark & .MuiAutocomplete-clearIndicator": {
            color: "var(--color-dark-400)",
        },
    };

    const taxonomyAutocompleteSlotProps = {
        paper: {
            sx: {
                fontFamily: "inherit",
                mt: "0.5rem",
                borderRadius: "0.9rem",
                border: "1px solid var(--color-light-200)",
                backgroundColor: "var(--color-light-50)",
                color: "var(--color-light-900)",
                boxShadow: "0 20px 40px rgba(17, 24, 39, 0.12)",
                overflow: "hidden",
                "& .MuiAutocomplete-listbox": {
                    padding: "0.4rem",
                    maxHeight: "18rem",
                },
                "& .MuiAutocomplete-option": {
                    fontFamily: "inherit",
                    fontSize: "0.875rem",
                    textTransform: "none",
                    borderRadius: "0.625rem",
                    minHeight: "2.25rem",
                    color: "var(--color-light-900)",
                    transition: "background-color 160ms ease, color 160ms ease",
                },
                "& .MuiAutocomplete-option.Mui-focused": {
                    backgroundColor: "var(--color-light-100)",
                },
                "& .MuiAutocomplete-option[aria-selected='true']": {
                    backgroundColor: "var(--color-light-200)",
                    color: "var(--color-light-800)",
                    fontWeight: 600,
                },
                "& .MuiAutocomplete-option[aria-selected='true'].Mui-focused": {
                    backgroundColor: "var(--color-light-300)",
                },
                "& .MuiAutocomplete-noOptions": {
                    fontFamily: "inherit",
                    fontSize: "0.875rem",
                    color: "var(--color-light-500)",
                },
                ".dark &": {
                    borderColor: "var(--color-dark-700)",
                    backgroundColor: "var(--color-dark-900)",
                    color: "var(--color-dark-50)",
                    boxShadow: "0 20px 48px rgba(0, 0, 0, 0.45)",
                },
                ".dark & .MuiAutocomplete-option": {
                    color: "var(--color-dark-100, var(--color-dark-50))",
                },
                ".dark & .MuiAutocomplete-option.Mui-focused": {
                    backgroundColor: "var(--color-dark-800)",
                },
                ".dark & .MuiAutocomplete-option[aria-selected='true']": {
                    backgroundColor: "rgba(185, 28, 28, 0.24)",
                    color: "var(--color-dark-50)",
                },
                ".dark & .MuiAutocomplete-option[aria-selected='true'].Mui-focused": {
                    backgroundColor: "rgba(185, 28, 28, 0.36)",
                },
                ".dark & .MuiAutocomplete-noOptions": {
                    color: "var(--color-dark-400)",
                },
            },
        },
        popper: {
            sx: {
                zIndex: 1400,
            },
        },
    };

    const emptyForm = () => ({
        ...getDefaultFormState(),
        order: 0,
    });

    const resetCloneSelection = () => {
        setCloneProjectId("");
        setForm(emptyForm());
    };

    const applyCloneData = (source: any) => {
        if (!source) return;

        const rawParent: any = source.parentProject;
        let parentInitial: any = null;
        if (rawParent) {
            if (typeof rawParent === "object") {
                parentInitial = rawParent;
            } else {
                parentInitial = rawParent;
            }
        }

        const rawCompany: any = source.company;
        let companyInitial: any[] = [];
        if (Array.isArray(rawCompany)) {
            companyInitial = rawCompany.map((c: any) => {
                // Handle new format: { companyId: {...}, isHidden: bool }
                if (c && typeof c === "object" && c.companyId) {
                    const companyData = typeof c.companyId === "object" ? c.companyId : null;
                    const companyId = companyData?._id || companyData?.id || c.companyId;
                    return {
                        ...companyData,
                        _id: companyId,
                        isHidden: c.isHidden === true,
                    };
                }
                // Handle legacy format: string ID
                if (typeof c === "string") {
                    const found = projectCompanies.find((pc: any) => (pc._id || pc.id) === c);
                    return found || c;
                }
                // Handle legacy object with _id/id
                if (typeof c === "object" && (c._id || c.id)) {
                    const cid = c._id || c.id;
                    const found = cid ? projectCompanies.find((pc: any) => (pc._id || pc.id) === cid) : null;
                    return { ...(found || c), isHidden: c.isHidden === true };
                }
                return c;
            }).filter(Boolean);
        } else if (rawCompany) {
            if (typeof rawCompany === "string") {
                const found = projectCompanies.find((pc: any) => (pc._id || pc.id) === rawCompany);
                companyInitial = [found || rawCompany];
            } else if (typeof rawCompany === "object") {
                // Handle new format
                if (rawCompany.companyId) {
                    const companyData = typeof rawCompany.companyId === "object" ? rawCompany.companyId : null;
                    const companyId = companyData?._id || companyData?.id || rawCompany.companyId;
                    companyInitial = [{
                        ...companyData,
                        _id: companyId,
                        isHidden: rawCompany.isHidden === true,
                    }];
                } else {
                    const cid = rawCompany._id || rawCompany.id;
                    const found = cid ? projectCompanies.find((pc: any) => (pc._id || pc.id) === cid) : null;
                    companyInitial = [{ ...(found || rawCompany), isHidden: rawCompany.isHidden === true }];
                }
            }
        }

        const rawCast = source.cast || [];
        const toTitleArray = (v: any): string[] => Array.isArray(v) ? v.filter(Boolean) : v ? [String(v)] : [];
        const mappedCast = (Array.isArray(rawCast) ? rawCast : []).map((c: any, idx: number) => {
            if (!c) return { name: "", title: [], order: idx + 1 };

            if (typeof c === "string") {
                const found = projectCast.find((pc: any) => (pc._id || pc.id) === c || pc.name === c);
                return {
                    _id: found?._id || undefined,
                    name: found?.name || c,
                    title: toTitleArray((found as any)?.title),
                    socialLinks: (found as any)?.socialLinks || [],
                    photo: (found as any)?.photo || null,
                    order: idx + 1,
                };
            }

            if (typeof c === "object") {
                if (c.castId) {
                    const castEntry = c.castId;
                    if (typeof castEntry === "string") {
                        const found = projectCast.find((pc: any) => (pc._id || pc.id) === castEntry || pc.name === castEntry);
                        return {
                            _id: found?._id,
                            name: found?.name || castEntry,
                            title: toTitleArray((found as any)?.title),
                            socialLinks: (found as any)?.socialLinks || [],
                            photo: (found as any)?.photo || null,
                            order: c.order || idx + 1,
                        };
                    }
                    if (typeof castEntry === "object") {
                        const found = projectCast.find((pc: any) => (pc._id || pc.id) === (castEntry._id || castEntry.id) || pc.name === castEntry.name);
                        return {
                            _id: castEntry._id || found?._id,
                            name: castEntry.name || found?.name || "",
                            title: toTitleArray(castEntry.title || (found as any)?.title),
                            socialLinks: castEntry.socialLinks || (found as any)?.socialLinks || [],
                            photo: castEntry.photo || (found as any)?.photo || null,
                            order: c.order || idx + 1,
                        };
                    }
                }

                if (c.name) {
                    const found = projectCast.find((pc: any) => (pc._id || pc.id) === (c._id || c.id) || pc.name === c.name);
                    return {
                        _id: c._id || found?._id,
                        name: c.name,
                        title: toTitleArray(c.title || (found as any)?.title),
                        socialLinks: c.socialLinks?.length ? c.socialLinks : (found as any)?.socialLinks || [],
                        photo: c.photo || (found as any)?.photo || null,
                        order: c.order || idx + 1,
                    };
                }

                const found = projectCast.find((pc: any) => pc._id === c._id || pc.id === c._id || pc._id === c.id || pc.name === c.name);
                return { ...(found || {}), ...c, title: toTitleArray(c.title || (found as any)?.title), order: c.order || idx + 1 };
            }

            return { name: String(c), title: [], order: idx + 1 };
        }).sort((a: any, b: any) => (a.order || 0) - (b.order || 0));

        const srcName = source.localizedName ?? source.name;
        const srcDesc = source.localizedDescription ?? source.description;
        const srcLoc = source.localizedLocation ?? source.location;

        setForm({
            name: toLocalizedString(srcName),
            description: toLocalizedString(srcDesc),
            location: toLocalizedString(srcLoc),
            order: Number(source.order) || 0,
            published: source.published || false,
            publishAt: source.publishedAt ? new Date(source.publishedAt) : null,
            categories: source.categories || [],
            subcategories: source.subcategories || [],
            tagsEn: source.tagsEn || [],
            tagsAr: source.tagsAr || [],
            types: source.types || [],
            materials: [],
            cast: mappedCast,
            mainCover: null,
            parentProject: parentInitial,
            company: companyInitial,
            icon: source.icon || "",
            isFeatured: !!source.isFeatured,
            isHero: !!source.isHero,
            hideClientName: !!source.hideClientName,
            internalLayout: source.internalLayout ?? null,
        });
    };

    useEffect(() => {
        if (!cloneProjectId || !cloneSourceProject) return;
        applyCloneData(cloneSourceProject);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cloneProjectId, cloneSourceProject]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const { name, value, type } = e.target;
        if (type === "checkbox") {
            const checked = (e.target as HTMLInputElement).checked;
            setForm({ ...form, [name]: checked });
        } else {
            setForm({ ...form, [name]: value });
        }
    };

    // Tag Management
    // const existingTags = React.useMemo(() => {
    //     const tagSet = new Set<string>();
    //     (allProjects || []).forEach((p: any) => {
    //         (p.tags || []).forEach((t: any) => {
    //             const label = getOptionLabel(t);
    //             if (label) tagSet.add(label.toLowerCase());
    //         });
    //     });
    //     const tags: { en: string; ar: string }[] = [];
    //     tagSet.forEach((label) => {
    //         (allProjects || []).forEach((p: any) => {
    //             (p.tags || []).forEach((t: any) => {
    //                 const l = getOptionLabel(t);
    //                 if (l && l.toLowerCase() === label) {
    //                     const existing = tags.find((x) => x.en.toLowerCase() === label);
    //                     if (!existing) {
    //                         tags.push(typeof t === "object" && t.en ? { en: t.en, ar: t.ar || "" } : { en: l, ar: "" });
    //                     }
    //                 }
    //             });
    //         });
    //     });
    //     return tags.sort((a, b) => a.en.localeCompare(b.en));
    // }, [allProjects]);

    // const handleSelectExistingTag = (enValue: string) => {
    //     if (!enValue) return;
    //     const tag = existingTags.find((t) => t.en === enValue);
    //     if (!tag) return;
    //     const currentTagsEn = form.tagsEn || [];
    //     const currentTagsAr = form.tagsAr || [];
    //     const alreadyAdded = currentTagsEn.some((t: string) => t.toLowerCase() === tag.en.toLowerCase());
    //     if (!alreadyAdded) {
    //         setForm({ ...form, tagsEn: [...currentTagsEn, tag.en], tagsAr: [...currentTagsAr, tag.ar || ""] });
    //     }
    // };

    const handleAddTag = () => {
        const enInput = newTag.trim();
        const arInput = newTagAr.trim();
        if (!enInput && !arInput) return;
        const enParts = enInput ? enInput.split(/[,،]/).map((s) => s.trim()).filter(Boolean) : [];
        const arParts = arInput ? arInput.split(/[,،]/).map((s) => s.trim()).filter(Boolean) : [];
        setValidationErrors((prev) => ({ ...prev, tags: undefined }));
        const newEnTags: string[] = [];
        const newArTags: string[] = [];
        const maxLen = Math.max(enParts.length, arParts.length);
        for (let i = 0; i < maxLen; i++) {
            const en = enParts[i] || "";
            const ar = arParts[i] || "";
            if (en) {
                const alreadyAdded = newEnTags.some((t) => t.toLowerCase() === en.toLowerCase());
                if (!alreadyAdded) newEnTags.push(en);
            }
            if (ar) {
                const alreadyAdded = newArTags.some((t) => t.toLowerCase() === ar.toLowerCase());
                if (!alreadyAdded) newArTags.push(ar);
            }
        }
        if (newEnTags.length > 0 || newArTags.length > 0) {
            setForm((prev: any) => {
                const currentTagsEn = prev.tagsEn || [];
                const currentTagsAr = prev.tagsAr || [];
                const filteredNewEn = newEnTags.filter((en) => !currentTagsEn.some((t: string) => t.toLowerCase() === en.toLowerCase()));
                const filteredNewAr = newArTags.filter((ar) => !currentTagsAr.some((t: string) => t.toLowerCase() === ar.toLowerCase()));
                return { ...prev, tagsEn: [...currentTagsEn, ...filteredNewEn], tagsAr: [...currentTagsAr, ...filteredNewAr] };
            });
        }
        setNewTag("");
        setNewTagAr("");
    };

    const handleRemoveTag = (index: number) => {
        setForm((prev: any) => {
            const newTagsEn = [...(prev.tagsEn || [])];
            newTagsEn.splice(index, 1);
            return { ...prev, tagsEn: newTagsEn };
        });
    };

    const handleRemoveTagAr = (index: number) => {
        setForm((prev: any) => {
            const newTagsAr = [...(prev.tagsAr || [])];
            newTagsAr.splice(index, 1);
            return { ...prev, tagsAr: newTagsAr };
        });
    };

    const handleRemoveCategory = (cat: any) => {
        setForm((prev: any) => ({ ...prev, categories: (prev.categories || []).filter((c: any) => !isSameOption(c, cat)) }));
    };

    const handleRemoveType = (type: any) => {
        setForm((prev: any) => ({ ...prev, types: (prev.types || []).filter((t: any) => !isSameOption(t, type)) }));
    };

    const handleAddCategory = () => {
        const enInput = newCategory.trim();
        const arInput = newCategoryAr.trim();
        if (!enInput) return;
        const enParts = enInput.split(/[,،]/).map((s) => s.trim()).filter(Boolean);
        const arParts = arInput ? arInput.split(/[,،]/).map((s) => s.trim()).filter(Boolean) : [];
        if (arParts.length === 0) {
            setValidationErrors((prev) => ({ ...prev, categories: "Arabic translations are required for all sectors" }));
            return;
        }
        if (enParts.length !== arParts.length) {
            setValidationErrors((prev) => ({ ...prev, categories: `Count mismatch: ${enParts.length} EN items but ${arParts.length} AR items` }));
            return;
        }
        setValidationErrors((prev) => ({ ...prev, categories: undefined }));
        const newCats: any[] = [];
        for (let i = 0; i < enParts.length; i++) {
            const en = enParts[i];
            const ar = arParts[i];
            if (!en || !ar) continue;
            const alreadyAdded = newCats.some((c: any) => getOptionLabel(c).toLowerCase() === en.toLowerCase());
            if (alreadyAdded) continue;
            newCats.push({ en, ar });
        }
        if (newCats.length > 0) {
            setForm((prev: any) => {
                const filteredNew = newCats.filter((c: any) => !(prev.categories || []).some((existing: any) => getOptionLabel(existing).toLowerCase() === getOptionLabel(c).toLowerCase()));
                return { ...prev, categories: [...(prev.categories || []), ...filteredNew] };
            });
        }
        setNewCategory("");
        setNewCategoryAr("");
    };

    const handleAddType = () => {
        const enInput = newType.trim();
        const arInput = newTypeAr.trim();
        if (!enInput) return;
        const enParts = enInput.split(/[,،]/).map((s) => s.trim()).filter(Boolean);
        const arParts = arInput ? arInput.split(/[,،]/).map((s) => s.trim()).filter(Boolean) : [];
        if (arParts.length === 0) {
            setValidationErrors((prev) => ({ ...prev, types: "Arabic translations are required for all types" }));
            return;
        }
        if (enParts.length !== arParts.length) {
            setValidationErrors((prev) => ({ ...prev, types: `Count mismatch: ${enParts.length} EN items but ${arParts.length} AR items` }));
            return;
        }
        setValidationErrors((prev) => ({ ...prev, types: undefined }));
        const newTypes: any[] = [];
        for (let i = 0; i < enParts.length; i++) {
            const en = enParts[i];
            const ar = arParts[i];
            if (!en || !ar) continue;
            const alreadyAdded = newTypes.some((t: any) => getOptionLabel(t).toLowerCase() === en.toLowerCase());
            if (alreadyAdded) continue;
            newTypes.push({ en, ar });
        }
        if (newTypes.length > 0) {
            setForm((prev: any) => {
                const filteredNew = newTypes.filter((t: any) => !(prev.types || []).some((existing: any) => getOptionLabel(existing).toLowerCase() === getOptionLabel(t).toLowerCase()));
                return { ...prev, types: [...(prev.types || []), ...filteredNew] };
            });
        }
        setNewType("");
        setNewTypeAr("");
    };

    const handleSelectExistingCategory = (value: string) => {
        const idx = Number(value);
        const selected = projectCategories[idx];
        if (!selected) return;
        setForm((prev: any) => {
            if ((prev.categories || []).some((c: any) => isSameOption(c, selected))) return prev;
            return { ...prev, categories: [...(prev.categories || []), selected] };
        });
    };

    const handleRemoveSubcategory = (sub: any) => {
        setForm((prev: any) => ({ ...prev, subcategories: (prev.subcategories || []).filter((s: any) => !isSameOption(s, sub)) }));
    };

    const createSubcategoryMutation = useCreateSubcategory();

    const handleAddSubcategory = (parentId: string) => {
        const en = (newSubcategory[parentId] || "").trim();
        const ar = (newSubcategoryAr[parentId] || "").trim();
        if (!en || !ar) {
            setValidationErrors((prev) => ({ ...prev, subcategories: "Both EN and AR names are required" }));
            return;
        }
        if (!parentId) {
            setValidationErrors((prev) => ({ ...prev, subcategories: "Please select a sector first" }));
            return;
        }
        createSubcategoryMutation.mutate(
            { name: { en, ar }, parentCategory: parentId },
            {
                onSuccess: (created) => {
                    setForm((prev: any) => ({ ...prev, subcategories: [...(prev.subcategories || []), created] }));
                    setNewSubcategory((prev) => ({ ...prev, [parentId]: "" }));
                    setNewSubcategoryAr((prev) => ({ ...prev, [parentId]: "" }));
                    setValidationErrors((prev) => ({ ...prev, subcategories: undefined }));
                },
                onError: (e: any) => {
                    setValidationErrors((prev) => ({ ...prev, subcategories: e?.response?.data?.message || "Failed to create subsector" }));
                },
            },
        );
    };

    const handleSelectExistingSubcategory = (value: string) => {
        const idx = Number(value);
        const selected = projectSubcategories[idx];
        if (!selected) return;
        setForm((prev: any) => {
            if ((prev.subcategories || []).some((s: any) => isSameOption(s, selected))) return prev;
            return { ...prev, subcategories: [...(prev.subcategories || []), selected] };
        });
    };

    const handleSelectExistingType = (value: string) => {
        const idx = Number(value);
        const selected = projectTypes[idx];
        if (!selected) return;
        setForm((prev: any) => {
            if ((prev.types || []).some((t: any) => isSameOption(t, selected))) return prev;
            return { ...prev, types: [...(prev.types || []), selected] };
        });
    };

    const createCompanyMutation = useCreateProjectCompany();

    const handleCompanyLogoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            await photoUpload.run({
                title: "Uploading logo...",
                label: file.name,
                task: async () => {
                    const dataUrl = await readFileAsDataUrl(file);
                    const uploaded = await uploadDataUrlToR2(dataUrl, {
                        fileName: file.name || `company-${Date.now()}.jpg`,
                        resourceType: "image",
                    });
                    setNewCompanyLogo(uploaded.url);
                },
            });
        } catch (e: any) {
            console.error("Failed to upload company logo:", e);
        } finally {
            e.target.value = "";
        }
    };

    const handleAddCompany = async () => {
        const en = newCompanyEn.trim();
        const ar = newCompanyAr.trim();
        if (!en || !ar) return;
        try {
            const created = await createCompanyMutation.mutateAsync({
                name: { en, ar },
                field: newCompanyField.trim() || undefined,
                fieldAr: newCompanyFieldAr.trim() || undefined,
                logo: newCompanyLogo || undefined,
                kind: newCompanyKind,
                isHidden: false,
            });
            setForm((prev: any) => ({ ...prev, company: [...(prev.company || []), created] }));
            setNewCompanyEn("");
            setNewCompanyAr("");
            setNewCompanyField("");
            setNewCompanyFieldAr("");
            setNewCompanyLogo("");
            setNewCompanyKind("brand");
        } catch (e: any) {
            console.error("Failed to create company:", e);
        }
    };

    const readFileAsDataUrl = (file: File): Promise<string> =>
        new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result as string);
            reader.onerror = () => reject(new Error("Failed to read file"));
            reader.readAsDataURL(file);
        });

    const isPhotoMaterialType = (type?: string): boolean => type === "photo" || type === "bulk";
    const isVideoBulkType = (material: any): boolean => {
        if (material?.type !== "bulk") return false;
        const items = buildVideoItems(material);
        return items.length > 0 && (items[0]?.mimeType || "").startsWith("video/");
    };


    const buildPhotoItems = (material: Partial<Material>): PhotoMaterialItem[] => {
        const merged: PhotoMaterialItem[] = [];

        if (material.url) {
            merged.push({
                url: material.url,
                mimeType: material.mimeType,
                originalName: material.originalName,
                size: material.size,
                type: "photo",
            });
        }

        if (Array.isArray(material.items)) {
            material.items
                .filter((item): item is PhotoMaterialItem => !!item?.url)
                .forEach((item) => {
                    merged.push({
                        url: item.url,
                        mimeType: item.mimeType || material.mimeType,
                        originalName: item.originalName,
                        size: item.size,
                        type: "photo",
                    });
                });
        }

        const seen = new Set<string>();
        return merged.filter((item) => {
            const key = item.url.trim();
            if (!key || seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    };

    const buildVideoItems = (material: Partial<Material>): VideoMaterialItem[] => {
        const merged: VideoMaterialItem[] = [];

        if (material.url && material.type === "video") {
            const primaryItem: any = Array.isArray(material.items) ? material.items[0] : undefined;
            const primaryThumb = primaryItem?.thumbnail
                ? (typeof primaryItem.thumbnail === "string" ? primaryItem.thumbnail : primaryItem.thumbnail?.url)
                : (typeof material.thumbnail === "string" ? material.thumbnail : material.thumbnail?.url);
            merged.push({
                url: material.url,
                mimeType: material.mimeType,
                originalName: material.originalName,
                size: material.size,
                thumbnail: primaryThumb,
                type: "video",
                _file: primaryItem?._file || (material as any)._file,
            });
        }

        if (Array.isArray(material.items)) {
            material.items
                .filter((item): item is VideoMaterialItem => !!item?.url)
                .forEach((item: any, idx: number) => {
                    if (material.url && material.type === "video" && idx === 0) return;
                    const rawThumb = typeof item.thumbnail === "string" ? item.thumbnail : item.thumbnail?.url;
                    merged.push({
                        url: item.url,
                        mimeType: item.mimeType || material.mimeType,
                        originalName: item.originalName,
                        size: item.size,
                        thumbnail: rawThumb,
                        type: "video",
                        _file: item._file,
                    });
                });
        }

        const seen = new Set<string>();
        return merged.filter((item) => {
            const key = item.url.trim();
            if (!key || seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    };

    const normalizeVideoMaterial = (material: Material): Material => {
        if (material.type !== "video" && material.type !== "bulk") {
            return material;
        }

        const items = buildVideoItems(material);
        const primary = items[0];

        return {
            ...material,
            items,
            url: primary?.url || "",
            mimeType: primary?.mimeType || material.mimeType,
            originalName: primary?.originalName || material.originalName,
            size: primary?.size || material.size,
        };
    };

    const normalizePhotoMaterial = (material: Material): Material => {
        if (!isPhotoMaterialType(material.type)) {
            return material;
        }

        const items = buildPhotoItems(material);
        const primary = items[0];

        return {
            ...material,
            type: "photo",
            items,
            url: primary?.url || "",
            mimeType: primary?.mimeType || material.mimeType,
            originalName: primary?.originalName || material.originalName,
            size: primary?.size || material.size,
        };
    };

    // Material Management
    const handleAddMaterial = () => {
        const newMaterial: Material = {
            type: "photo",
            order: form.materials.length + 1,
            caption: { ar: "", en: "" },
            url: "",
            mimeType: "image/jpeg",
            items: [],
        };
        setForm({
            ...form,
            materials: [...form.materials, newMaterial],
        });
        setEditingMaterial(newMaterial);
        setEditingMaterialIndex(form.materials.length);
    };

    const handleEditMaterial = (material: Material, index: number) => {
        let normalized = { ...material };
        if (material.type === "video" || (material.type === "bulk" && isVideoBulkType(material))) {
            normalized = normalizeVideoMaterial(normalized);
        } else if (isPhotoMaterialType(material.type)) {
            normalized = normalizePhotoMaterial(normalized);
        }
        setEditingMaterial(normalized);
        setEditingMaterialIndex(index);
    };

    const handleSaveMaterial = () => {
        if (editingMaterial) {
            let materialToSave = editingMaterial;
            if (editingMaterial.type === "video" || (editingMaterial.type === "bulk" && isVideoBulkType(editingMaterial))) {
                materialToSave = normalizeVideoMaterial(editingMaterial);
            } else if (isPhotoMaterialType(editingMaterial.type)) {
                materialToSave = normalizePhotoMaterial(editingMaterial);
            }
            if (editingMaterialIndex !== null) {
                setForm({
                    ...form,
                    materials: form.materials.map((m: Material, idx: number) =>
                        idx === editingMaterialIndex ? materialToSave : m
                    ),
                });
            } else {
                setForm({
                    ...form,
                    materials: [...form.materials, { ...materialToSave, order: form.materials.length + 1 }],
                });
            }
            setEditingMaterial(null);
            setEditingMaterialIndex(null);
        }
    };

    const handleMaterialFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || []);
        if (!files.length || !editingMaterial) return;

        try {
            await photoUpload.run({
                title: editingMaterial.type === "photo" ? "Uploading photo..." : "Uploading video...",
                label: files.length > 1 ? `${files.length} files` : files[0].name,
                task: async () => {
                    if (editingMaterial.type === "photo") {
                        const uploadedItems: PhotoMaterialItem[] = await Promise.all(
                            files.map(async (file) => {
                                return {
                                    url: await readFileAsDataUrl(file),
                                    mimeType: file.type,
                                    size: file.size,
                                    originalName: file.name,
                                    type: "photo" as const,
                                };
                            })
                        );

                        uploadedItems.forEach((item) => {
                            uploadDataUrlToR2Cached(item.url, {
                                resourceType: "image",
                                fileName: item.originalName || "project-photo.jpg",
                            }).catch(() => {});
                        });

                        setEditingMaterial((prev) => {
                            if (!prev || prev.type !== "photo") return prev;
                            const items = [...buildPhotoItems(prev), ...uploadedItems];
                            const primary = items[0];
                            return {
                                ...prev,
                                items,
                                url: primary?.url || "",
                                mimeType: primary?.mimeType || prev.mimeType,
                                size: primary?.size || prev.size,
                                originalName: primary?.originalName || prev.originalName,
                            };
                        });
                    } else if (editingMaterial.type === "video" || editingMaterial.type === "bulk") {
                        const uploadedItems: VideoMaterialItem[] = files.map((file) => {
                            const objectUrl = URL.createObjectURL(file);
                            return {
                                url: objectUrl,
                                mimeType: file.type,
                                size: file.size,
                                originalName: file.name,
                                type: "video" as const,
                                _file: file,
                            };
                        });

                        setEditingMaterial((prev) => {
                            if (!prev || (prev.type !== "video" && prev.type !== "bulk")) return prev;
                            const existingItems = buildVideoItems(prev);
                            const items = [...existingItems, ...uploadedItems];
                            const primary = items[0];
                            return {
                                ...prev,
                                items,
                                url: primary?.url || "",
                                mimeType: primary?.mimeType || prev.mimeType,
                                size: primary?.size || prev.size,
                                originalName: primary?.originalName || prev.originalName,
                            };
                        });
                    } else {
                        const file = files[0];
                        const dataUrl = await readFileAsDataUrl(file);
                        uploadDataUrlToR2Cached(dataUrl, {
                            resourceType: "video",
                            fileName: file.name,
                        }).catch(() => {});
                        setEditingMaterial((prev) =>
                            prev
                                ? {
                                      ...prev,
                                      url: dataUrl,
                                      mimeType: file.type,
                                      size: file.size,
                                      originalName: file.name,
                                  }
                                : prev
                        );
                    }
                },
            });
        } catch {
            // Ignore file read errors and keep the current editor state unchanged.
        } finally {
            e.target.value = "";
        }
    };

    const handleRemovePhotoItem = (itemIndex: number) => {
        setEditingMaterial((prev) => {
            if (!prev || prev.type !== "photo") return prev;
            const items = buildPhotoItems(prev).filter((_, idx) => idx !== itemIndex);
            const primary = items[0];
            return {
                ...prev,
                items,
                url: primary?.url || "",
                mimeType: primary?.mimeType,
                originalName: primary?.originalName,
                size: primary?.size,
            };
        });
    };

    const handleRemoveVideoItem = (itemIndex: number) => {
        setEditingMaterial((prev) => {
            if (!prev || (prev.type !== "video" && prev.type !== "bulk")) return prev;
            const items = buildVideoItems(prev).filter((_, idx) => idx !== itemIndex);
            const primary = items[0];
            return {
                ...prev,
                items,
                thumbnail: primary?.thumbnail ? { url: primary.thumbnail } : undefined,
                url: primary?.url || "",
                mimeType: primary?.mimeType,
                originalName: primary?.originalName,
                size: primary?.size,
            };
        });
    };

    const handleVideoItemThumbnailUpload = (itemIndex: number, file: File) => {
        setEditingMaterial((prev) => {
            if (!prev || (prev.type !== "video" && prev.type !== "bulk")) return prev;
            const thumbUrl = URL.createObjectURL(file);
            const items = buildVideoItems(prev).map((item, idx) => {
                if (idx !== itemIndex) return item;
                return { ...item, thumbnail: thumbUrl };
            });
            const primary = items[0];
            return {
                ...prev,
                items,
                thumbnail: thumbUrl,
                url: primary?.url || "",
                mimeType: primary?.mimeType,
                originalName: primary?.originalName,
                size: primary?.size,
            };
        });
    };

    const handleRemoveVideoItemThumbnail = (itemIndex: number) => {
        setEditingMaterial((prev) => {
            if (!prev || (prev.type !== "video" && prev.type !== "bulk")) return prev;
            const items = buildVideoItems(prev).map((item, idx) => {
                if (idx !== itemIndex) return item;
                return { ...item, thumbnail: undefined };
            });
            const primary = items[0];
            return {
                ...prev,
                items,
                thumbnail: itemIndex === 0 ? undefined : prev.thumbnail,
                url: primary?.url || "",
                mimeType: primary?.mimeType,
                originalName: primary?.originalName,
                size: primary?.size,
            };
        });
    };

    const handleVideoItemFrameSelect = (itemIndex: number, dataUrl: string) => {
        setEditingMaterial((prev) => {
            if (!prev || (prev.type !== "video" && prev.type !== "bulk")) return prev;
            const items = buildVideoItems(prev).map((item, idx) => {
                if (idx !== itemIndex) return item;
                return { ...item, thumbnail: dataUrl };
            });
            const primary = items[0];
            return {
                ...prev,
                items,
                thumbnail: dataUrl,
                url: primary?.url || "",
                mimeType: primary?.mimeType,
                originalName: primary?.originalName,
                size: primary?.size,
            };
        });
    };

    const handleCaptureFrameForCover = (dataUrl: string) => {
        void applyMainCover(
            {
                url: dataUrl,
                mimeType: "image/jpeg",
                originalName: "frame-from-video",
                size: 0,
            },
            { enableCrop: true },
        );
        showAlert(tr("imported_to_cover", "Frame imported as main cover"), "success");
    };

    const handleResetProject = () => {
        localStorage.removeItem(STORAGE_KEY);
        setForm(getDefaultFormState());
        setEditingMaterial(null);
        setEditingMaterialIndex(null);
        setSaveStatus("idle");
        showAlert(tr("project_reset", "Project data has been cleared"), "success");
    };

    const handleVideoItemReorder = (newItems: VideoMaterialItem[]) => {
        setEditingMaterial((prev) => {
            if (!prev || (prev.type !== "video" && prev.type !== "bulk")) return prev;
            const primary = newItems[0];
            return {
                ...prev,
                items: newItems,
                url: primary?.url || "",
                mimeType: primary?.mimeType,
                originalName: primary?.originalName,
                size: primary?.size,
            };
        });
    };

    const handlePhotoItemReorder = (newItems: PhotoMaterialItem[]) => {
        setEditingMaterial((prev) => {
            if (!prev || prev.type !== "photo") return prev;
            const primary = newItems[0];
            return {
                ...prev,
                items: newItems,
                url: primary?.url || "",
                mimeType: primary?.mimeType,
                originalName: primary?.originalName,
                size: primary?.size,
            };
        });
    };

    const handleMovePhotoToGroup = (itemIndex: number, targetGroupIndex: number) => {
        if (editingMaterialIndex === null || !editingMaterial) return;
        const items = buildPhotoItems(editingMaterial);
        const itemToMove = items[itemIndex];
        if (!itemToMove) return;

        const targetMaterial = form.materials[targetGroupIndex];
        if (!targetMaterial) return;

        const remainingItems = items.filter((_, idx) => idx !== itemIndex);
        const targetItems = buildPhotoItems(targetMaterial);

        const updatedEditingMaterial: Material = {
            ...editingMaterial,
            type: editingMaterial.type,
            items: remainingItems,
            url: remainingItems[0]?.url || "",
            mimeType: remainingItems[0]?.mimeType,
            originalName: remainingItems[0]?.originalName,
            size: remainingItems[0]?.size,
        };

        const updatedTargetMaterial: Material = {
            ...targetMaterial,
            type: targetMaterial.type,
            items: [...targetItems, itemToMove],
            url: [...targetItems, itemToMove][0]?.url || "",
            mimeType: [...targetItems, itemToMove][0]?.mimeType,
            originalName: [...targetItems, itemToMove][0]?.originalName,
            size: [...targetItems, itemToMove][0]?.size,
        };

        setForm((prev: any) => ({
            ...prev,
            materials: prev.materials.map((m: Material, idx: number) => {
                if (idx === editingMaterialIndex) return updatedEditingMaterial;
                if (idx === targetGroupIndex) return updatedTargetMaterial;
                return m;
            }),
        }));

        setEditingMaterial(updatedEditingMaterial);
    };

    const handleMoveVideoToGroup = (itemIndex: number, targetGroupIndex: number) => {
        if (editingMaterialIndex === null || !editingMaterial) return;
        const items = buildVideoItems(editingMaterial);
        const itemToMove = items[itemIndex];
        if (!itemToMove) return;

        const targetMaterial = form.materials[targetGroupIndex];
        if (!targetMaterial) return;

        const remainingItems = items.filter((_, idx) => idx !== itemIndex);
        const targetItems = buildVideoItems(targetMaterial);

        const updatedEditingMaterial: Material = {
            ...editingMaterial,
            type: editingMaterial.type,
            items: remainingItems,
            url: remainingItems[0]?.url || "",
            mimeType: remainingItems[0]?.mimeType,
            originalName: remainingItems[0]?.originalName,
            size: remainingItems[0]?.size,
            thumbnail: remainingItems[0]?.thumbnail ? { url: remainingItems[0].thumbnail } : undefined,
        };

        const allTargetItems = [...targetItems, itemToMove];
        const updatedTargetMaterial: Material = {
            ...targetMaterial,
            type: targetMaterial.type,
            items: allTargetItems,
            url: allTargetItems[0]?.url || "",
            mimeType: allTargetItems[0]?.mimeType,
            originalName: allTargetItems[0]?.originalName,
            size: allTargetItems[0]?.size,
            thumbnail: allTargetItems[0]?.thumbnail ? { url: allTargetItems[0].thumbnail } : undefined,
        };

        setForm((prev: any) => ({
            ...prev,
            materials: prev.materials.map((m: Material, idx: number) => {
                if (idx === editingMaterialIndex) return updatedEditingMaterial;
                if (idx === targetGroupIndex) return updatedTargetMaterial;
                return m;
            }),
        }));

        setEditingMaterial(updatedEditingMaterial);
    };



    const handleFlatItemRemove = (groupIndex: number, itemLocalIndex: number) => {
        const material = form.materials[groupIndex];
        if (!material) return;
        const isVideo = material.type === "video" || (material.type === "bulk" && isVideoBulkType(material));
        const isPhoto = !isVideo && isPhotoMaterialType(material.type);

        if (isPhoto) {
            const items = buildPhotoItems(material).filter((_, idx) => idx !== itemLocalIndex);
            const primary = items[0];
            setForm((prev: any) => ({
                ...prev,
                materials: prev.materials.map((m: Material, idx: number) => {
                    if (idx !== groupIndex) return m;
                    return { ...m, items, url: primary?.url || "", mimeType: primary?.mimeType, originalName: primary?.originalName, size: primary?.size };
                }),
            }));
        } else if (isVideo) {
            const items = buildVideoItems(material).filter((_, idx) => idx !== itemLocalIndex);
            const primary = items[0];
            setForm((prev: any) => ({
                ...prev,
                materials: prev.materials.map((m: Material, idx: number) => {
                    if (idx !== groupIndex) return m;
                    return { ...m, items, url: primary?.url || "", mimeType: primary?.mimeType, originalName: primary?.originalName, size: primary?.size, thumbnail: primary?.thumbnail ? { url: primary.thumbnail } : undefined };
                }),
            }));
        }
    };

    const handleFlatItemMoveToGroup = (fromGroupIndex: number, itemLocalIndex: number, toGroupIndex: number, toItemIndex?: number) => {
        const fromMaterial = form.materials[fromGroupIndex];
        const toMaterial = form.materials[toGroupIndex];
        if (!fromMaterial || !toMaterial) {
            return;
        }

        const isFromVideo = fromMaterial.type === "video" || (fromMaterial.type === "bulk" && isVideoBulkType(fromMaterial));
        const isFromPhoto = !isFromVideo && isPhotoMaterialType(fromMaterial.type);

        if (isFromVideo) {
            const fromItems = buildVideoItems(fromMaterial);
            const itemToMove = fromItems[itemLocalIndex];
            if (!itemToMove) return;
            const remainingFrom = fromItems.filter((_, idx) => idx !== itemLocalIndex);
            const toItems = buildVideoItems(toMaterial);
            const insertIdx = toItemIndex !== undefined && toItemIndex <= toItems.length ? toItemIndex : toItems.length;
            const newToItems = [...toItems.slice(0, insertIdx), itemToMove, ...toItems.slice(insertIdx)];
            const primaryFrom = remainingFrom[0];
            const primaryTo = newToItems[0];
            setForm((prev: any) => ({
                ...prev,
                materials: prev.materials.map((m: Material, idx: number) => {
                    if (idx === fromGroupIndex) return { ...m, items: remainingFrom, url: primaryFrom?.url || "", mimeType: primaryFrom?.mimeType, originalName: primaryFrom?.originalName, size: primaryFrom?.size, thumbnail: primaryFrom?.thumbnail ? { url: primaryFrom.thumbnail } : undefined };
                    if (idx === toGroupIndex) return { ...m, items: newToItems, url: primaryTo?.url || "", mimeType: primaryTo?.mimeType, originalName: primaryTo?.originalName, size: primaryTo?.size, thumbnail: primaryTo?.thumbnail ? { url: primaryTo.thumbnail } : undefined };
                    return m;
                }),
            }));
        } else if (isFromPhoto) {
            const fromItems = buildPhotoItems(fromMaterial);
            const itemToMove = fromItems[itemLocalIndex];
            if (!itemToMove) return;
            const remainingFrom = fromItems.filter((_, idx) => idx !== itemLocalIndex);
            const toItems = buildPhotoItems(toMaterial);
            const insertIdx = toItemIndex !== undefined && toItemIndex <= toItems.length ? toItemIndex : toItems.length;
            const newToItems = [...toItems.slice(0, insertIdx), itemToMove, ...toItems.slice(insertIdx)];
            const primaryFrom = remainingFrom[0];
            const primaryTo = newToItems[0];
            setForm((prev: any) => ({
                ...prev,
                materials: prev.materials.map((m: Material, idx: number) => {
                    if (idx === fromGroupIndex) return { ...m, items: remainingFrom, url: primaryFrom?.url || "", mimeType: primaryFrom?.mimeType, originalName: primaryFrom?.originalName, size: primaryFrom?.size };
                    if (idx === toGroupIndex) return { ...m, items: newToItems, url: primaryTo?.url || "", mimeType: primaryTo?.mimeType, originalName: primaryTo?.originalName, size: primaryTo?.size };
                    return m;
                }),
            }));
        }
    };

    const clearDropIndicators = () => {
        document.querySelectorAll("[data-drop-gap]").forEach((el) => {
            const htmlEl = el as HTMLElement;
            htmlEl.style.marginLeft = "";
            htmlEl.style.marginRight = "";
            htmlEl.removeAttribute("data-drop-gap");
        });
    };

    const applyDropIndicator = (toGroupIdx: number, toItemIdx: number) => {
        const groupContainer = document.querySelector(`[data-group-container="${toGroupIdx}"]`);
        if (!groupContainer) return;
        const itemEls = groupContainer.querySelectorAll("[data-sortable-item]");
        const targetEl = itemEls[toItemIdx] as HTMLElement | undefined;
        if (targetEl) {
            targetEl.style.marginLeft = "100px";
            targetEl.style.transition = "margin 150ms ease";
            targetEl.setAttribute("data-drop-gap", "true");
        } else if (itemEls.length > 0) {
            const lastEl = itemEls[itemEls.length - 1] as HTMLElement;
            lastEl.style.marginRight = "100px";
            lastEl.style.transition = "margin 150ms ease";
            lastEl.setAttribute("data-drop-gap", "true");
        }
    };

    const handleFlatDragEnd = (event: any) => {
        const { active, over } = event;
        const activeId = String(active.id);
        const overId = String(over?.id || 'null');

        if (!over || active.id === over.id) {
            return;
        }

        const groupMatch = activeId.match(/^mat-group-(\d+)$/);
        if (groupMatch) {
            const overGroupMatch = overId.match(/^mat-group-(\d+)$/);
            if (overGroupMatch) {
                const fromIdx = parseInt(groupMatch[1]);
                const toIdx = parseInt(overGroupMatch[1]);
                if (fromIdx !== toIdx) {
                    setForm((prev: any) => ({
                        ...prev,
                        materials: arrayMove(prev.materials, fromIdx, toIdx),
                    }));
                }
            }
            return;
        }

        const activeMatch = activeId.match(/^group-(\d+)-item-(\d+)$/);
        if (!activeMatch) {
            return;
        }

        const fromGroupIdx = parseInt(activeMatch[1]);
        const fromItemIdx = parseInt(activeMatch[2]);

        const placeholderMatch = overId.match(/^cross-group-placeholder-(\d+)$/);
        if (placeholderMatch && crossGroupDragTargetRef.current) {
            const toGroupIdx = crossGroupDragTargetRef.current.toGroupIdx;
            const toItemIdx = crossGroupDragTargetRef.current.toItemIdx;
            if (fromGroupIdx !== toGroupIdx) {
                handleFlatItemMoveToGroup(fromGroupIdx, fromItemIdx, toGroupIdx, toItemIdx);
            }
            setActiveDragItem(null);
            clearDropIndicators(); crossGroupDragTargetRef.current = null;
            return;
        }

        const overGroupMatch = overId.match(/^group-(\d+)$/);
        if (overGroupMatch) {
            const toGroupIdx = parseInt(overGroupMatch[1]);
            if (fromGroupIdx !== toGroupIdx) {
                handleFlatItemMoveToGroup(fromGroupIdx, fromItemIdx, toGroupIdx);
            }
            setActiveDragItem(null);
            clearDropIndicators(); crossGroupDragTargetRef.current = null;
            return;
        }

        const overItemMatch = overId.match(/^group-(\d+)-item-(\d+)$/);
        if (overItemMatch) {
            const toGroupIdx = parseInt(overItemMatch[1]);
            const toItemIdx = parseInt(overItemMatch[2]);

            if (fromGroupIdx === toGroupIdx) {
                const material = form.materials[fromGroupIdx];
                if (!material) return;
                const isVideo = material.type === "video" || (material.type === "bulk" && isVideoBulkType(material));
                const isPhoto = !isVideo && isPhotoMaterialType(material.type);

                if (isPhoto) {
                    const items = arrayMove(buildPhotoItems(material), fromItemIdx, toItemIdx);
                    const primary = items[0];
                    setForm((prev: any) => ({
                        ...prev,
                        materials: prev.materials.map((m: Material, idx: number) => {
                            if (idx !== fromGroupIdx) return m;
                            return { ...m, items, url: primary?.url || "", mimeType: primary?.mimeType, originalName: primary?.originalName, size: primary?.size };
                        }),
                    }));
                } else if (isVideo) {
                    const items = arrayMove(buildVideoItems(material), fromItemIdx, toItemIdx);
                    const primary = items[0];
                    setForm((prev: any) => ({
                        ...prev,
                        materials: prev.materials.map((m: Material, idx: number) => {
                            if (idx !== fromGroupIdx) return m;
                            return { ...m, items, url: primary?.url || "", mimeType: primary?.mimeType, originalName: primary?.originalName, size: primary?.size, thumbnail: primary?.thumbnail ? { url: primary.thumbnail } : undefined };
                        }),
                    }));
                }
            } else {
                handleFlatItemMoveToGroup(fromGroupIdx, fromItemIdx, toGroupIdx, toItemIdx);
            }
            setActiveDragItem(null);
            clearDropIndicators(); crossGroupDragTargetRef.current = null;
            return;
        }

        const overGroupMatch2 = overId.match(/^group-(\d+)$/);
        if (overGroupMatch2) {
            const toGroupIdx = parseInt(overGroupMatch2[1]);
            if (fromGroupIdx === toGroupIdx) {
                const material = form.materials[fromGroupIdx];
                if (!material) return;
                const isVideo = material.type === "video" || (material.type === "bulk" && isVideoBulkType(material));

                if (isVideo) {
                    const items = buildVideoItems(material);
                    if (fromItemIdx < items.length - 1) {
                        const reordered = arrayMove(items, fromItemIdx, items.length - 1);
                        const primary = reordered[0];
                        setForm((prev: any) => ({
                            ...prev,
                            materials: prev.materials.map((m: Material, idx: number) => {
                                if (idx !== fromGroupIdx) return m;
                                return { ...m, items: reordered, url: primary?.url || "", mimeType: primary?.mimeType, originalName: primary?.originalName, size: primary?.size, thumbnail: primary?.thumbnail ? { url: primary.thumbnail } : undefined };
                            }),
                        }));
                    }
                } else if (isPhotoMaterialType(material.type)) {
                    const items = buildPhotoItems(material);
                    if (fromItemIdx < items.length - 1) {
                        const reordered = arrayMove(items, fromItemIdx, items.length - 1);
                        const primary = reordered[0];
                        setForm((prev: any) => ({
                            ...prev,
                            materials: prev.materials.map((m: Material, idx: number) => {
                                if (idx !== fromGroupIdx) return m;
                                return { ...m, items: reordered, url: primary?.url || "", mimeType: primary?.mimeType, originalName: primary?.originalName, size: primary?.size };
                            }),
                        }));
                    }
                }
            } else {
                handleFlatItemMoveToGroup(fromGroupIdx, fromItemIdx, toGroupIdx);
            }
            setActiveDragItem(null);
            clearDropIndicators(); crossGroupDragTargetRef.current = null;
        }
    };

    const handleBeforeAfterUpload = async (e: React.ChangeEvent<HTMLInputElement>, which: 'before' | 'after') => {
        const file = e.target.files?.[0];
        if (!file || !editingMaterial) return;
        try {
            await photoUpload.run({
                title: "Uploading photo...",
                label: file.name,
                task: async () => {
                    const dataUrl = await readFileAsDataUrl(file);
                    uploadDataUrlToR2Cached(dataUrl, {
                        resourceType: "image",
                        fileName: file.name,
                    }).catch(() => {});
                    setEditingMaterial({
                        ...editingMaterial,
                        [which]: {
                            ...((editingMaterial as any)[which] || {}),
                            url: dataUrl,
                            mimeType: file.type,
                            originalName: file.name,
                            size: file.size,
                            label: which === 'before' ? { ar: 'قبل', en: 'Before' } : { ar: 'بعد', en: 'After' },
                            type: 'photo',
                        },
                    } as any);
                },
            });
        } catch {
            // ignore
        }
    };

    const handleDeleteMaterial = (materialId?: string | null, index?: number) => {
        setForm((prev: any) => {
            let nextMaterials: Material[] = [];

            if (materialId) {
                // remove by _id for existing materials
                nextMaterials = prev.materials.filter((m: Material) => String(m._id || "") !== String(materialId));
            } else if (typeof index === "number") {
                // remove by index for newly-added materials without an _id
                nextMaterials = prev.materials.filter((_: any, i: number) => i !== index);
            } else {
                // nothing to delete
                return prev;
            }

            // reassign order numbers
            nextMaterials = nextMaterials.map((m: Material, idx: number) => ({ ...m, order: idx + 1 }));

            return {
                ...prev,
                materials: nextMaterials,
            };
        });
    };



    // Cast Management
    const getCastPhotoUrl = (photo: any): string => {
        if (!photo) return "";
        if (typeof photo === "string") return photo;
        return photo.url || photo.publicId || "";
    };

    const handleCastPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !editingCast) return;
        try {
            await photoUpload.run({
                title: "Uploading photo...",
                label: file.name,
                task: async () => {
                    const dataUrl = await readFileAsDataUrl(file);
                    setEditingCast((prev) =>
                        prev
                            ? { ...prev, photo: { url: dataUrl, mimeType: file.type, originalName: file.name, size: file.size } }
                            : prev
                    );
                },
            });
        } catch {
            // ignore
        }
        if (e.target) e.target.value = "";
    };

    const handleCastRowPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>, rIdx: number) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            await photoUpload.run({
                title: "Uploading photo...",
                label: file.name,
                task: async () => {
                    const dataUrl = await readFileAsDataUrl(file);
                    setNewMembersRows((prev) =>
                        prev.map((p, i) => (i === rIdx ? { ...p, photo: { url: dataUrl, mimeType: file.type, originalName: file.name, size: file.size } } : p))
                    );
                },
            });
        } catch {
            // ignore
        }
        if (e.target) e.target.value = "";
    };

    const handleAddCast = () => {
        const nextOrder = form.cast.length + 1;
        setCastModalMode("add");
        setEditingCastIndex(null);
        setEditingCast({
            name: "",
            title: [],
            order: nextOrder,
            socialLinks: [],
        });
        setNewMembersRows([{ name: "", title: [], order: nextOrder, socialLinks: [], photo: null }]);
        setSelectedExistingCast([]);
    };

    const handleEditCast = (cast: Cast, index: number) => {
        setCastModalMode("edit");
        setEditingCastIndex(index);
        setEditingCast({
            ...cast,
            title: cast.title || [],
            socialLinks: cast.socialLinks || [],
            photo: cast.photo || null,
        });
    };

    const handleSaveCast = () => {
        if (!editingCast) return;

        if (castModalMode === "edit") {
            // Update member at its list position (works for both saved and unsaved members)
            if (editingCastIndex === null) return;
            setForm((prev: any) => ({
                ...prev,
                cast: prev.cast.map((c: Cast, i: number) => (i === editingCastIndex ? { ...c, ...editingCast } : c)),
            }));
            setEditingCast(null);
            queryClient.invalidateQueries({ queryKey: projectsKeys.cast() });
            return;
        }

        // Add selected existing members (as full objects for UI, but mark them)
        const existing = selectedExistingCast || [];
        const rows = (newMembersRows || []).filter((r) => (r.name || "").trim());

        if (existing.length || rows.length) {
            setForm((prev: any) => {
                const next = [...prev.cast];
                existing.forEach((ex) => {
                    const castId = ex._id || ex.id;
                    const titles = selectedCastTitles[castId] || (Array.isArray(ex.title) ? ex.title : ex.title ? [ex.title] : []);
                    next.push({
                        _id: castId,
                        name: ex.name || "",
                        title: titles,
                        order: next.length + 1,
                        socialLinks: ex.socialLinks || [],
                        photo: ex.photo || null,
                        __existing: true,
                    });
                });

                rows.forEach((r) => {
                    next.push({ name: r.name, title: r.title || [], order: next.length + 1, socialLinks: r.socialLinks || [], photo: r.photo || null });
                });

                return { ...prev, cast: next };
            });

            setSelectedExistingCast([]);
            setNewMembersRows([]);
            setEditingCast(null);
            queryClient.invalidateQueries({ queryKey: projectsKeys.cast() });
            return;
        }

        // Add single (fallback)
        setForm((prev: any) => ({
            ...prev,
            cast: [...prev.cast, { ...editingCast, order: prev.cast.length + 1 }],
        }));
        setEditingCast(null);
        queryClient.invalidateQueries({ queryKey: projectsKeys.cast() });
    };

    const handleDeleteCast = (castIndex: number) => {
        setForm((prev: any) => {
            const nextCast = prev.cast.filter((_: Cast, idx: number) => idx !== castIndex);
            return {
                ...prev,
                cast: nextCast.map((c: Cast, idx: number) => ({ ...c, order: idx + 1 })),
            };
        });
    };

    

    const handleCastDragStart = (index: number) => {
        setDraggedCastIndex(index);
    };

    const handleCastDragOver = (e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
    };

    const handleCastDrop = (targetIndex: number) => {
        if (draggedCastIndex === null || draggedCastIndex === targetIndex) {
            setDraggedCastIndex(null);
            return;
        }

        setForm((prev: any) => {
            const nextCast = [...prev.cast];
            const [moved] = nextCast.splice(draggedCastIndex, 1);
            nextCast.splice(targetIndex, 0, moved);
            return {
                ...prev,
                cast: nextCast.map((c: Cast, idx: number) => ({ ...c, order: idx + 1 })),
            };
        });

        setDraggedCastIndex(null);
    };

    const handleCastDragEnd = () => {
        setDraggedCastIndex(null);
    };

    // Main Cover Management
    const loadCoverImage = async (url: string): Promise<HTMLImageElement> => {
        const load = (src: string) =>
            new Promise<HTMLImageElement>((resolve, reject) => {
                const img = new Image();
                img.onload = () => resolve(img);
                img.onerror = () => reject(new Error("Failed to load cover image"));
                img.src = src;
            });

        if (!url || url.startsWith("data:") || url.startsWith("blob:")) {
            return load(url);
        }

        // Remote R2 files must go through the same-origin proxy so the canvas
        // stays untainted and the crop preview can be generated.
        try {
            const response = await fetch(getSameOriginMediaUrl(url));
            if (!response.ok) throw new Error(`Cover fetch failed (${response.status})`);
            const blob = await response.blob();
            const objectUrl = URL.createObjectURL(blob);
            try {
                return await load(objectUrl);
            } finally {
                URL.revokeObjectURL(objectUrl);
            }
        } catch {
            return load(url);
        }
    };

    const applyMainCover = async (
        cover: { url: string; mimeType?: string; originalName?: string; size?: number },
        options?: { enableCrop?: boolean },
    ) => {
        setForm((prev: any) => ({ ...prev, mainCover: cover }));
        setCroppedPreview(null);
        setCropCenter({ x: 0.5, y: 0.5 });
        setZoom(1);
        setOverlayStyle({});

        try {
            const img = await loadCoverImage(cover.url);
            loadedImgRef.current = img;
            setMainCoverMeta({ width: img.naturalWidth, height: img.naturalHeight });
            setCropEnabled(options?.enableCrop !== false);
        } catch {
            loadedImgRef.current = null;
            setMainCoverMeta(null);
            setCropEnabled(false);
        }
    };

    const handleSelectCoverFromMaterial = (item: { url?: string; mimeType?: string; originalName?: string; size?: number }) => {
        if (!item.url) return;
        void applyMainCover(
            {
                url: item.url,
                mimeType: item.mimeType || "image/jpeg",
                originalName: item.originalName || "cover-from-material",
                size: item.size || 0,
            },
            { enableCrop: true },
        );
        setShowCoverPicker(false);
    };

    const handleMainCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            await photoUpload.run({
                title: "Uploading photo...",
                label: file.name,
                task: async () => {
                    const dataUrl = await readFileAsDataUrl(file);
                    await applyMainCover(
                        {
                            url: dataUrl,
                            mimeType: file.type,
                            originalName: file.name,
                            size: file.size,
                        },
                        { enableCrop: true },
                    );
                },
            });
        } catch {
            // ignore
        }
    };

    const handleRemoveMainCover = () => {
        setForm({ ...form, mainCover: null });
        loadedImgRef.current = null;
        setMainCoverMeta(null);
        setCroppedPreview(null);
        setCropEnabled(false);
        setOverlayStyle({});
    };

    const updateOverlayStyle = () => {
        if (!form.mainCover || !displayImgRef.current || !mainCoverMeta) return;
        const imgEl = displayImgRef.current;
        const rect = imgEl.getBoundingClientRect();
        const containerW = rect.width;
        const containerH = rect.height;
        const imgAspect = mainCoverMeta.width / mainCoverMeta.height;
        const containerAspect = containerW / containerH;
        let displayedW: number, displayedH: number, offsetX: number, offsetY: number;
        if (imgAspect > containerAspect) {
            displayedW = containerW;
            displayedH = containerW / imgAspect;
            offsetX = 0;
            offsetY = (containerH - displayedH) / 2;
        } else {
            displayedH = containerH;
            displayedW = containerH * imgAspect;
            offsetX = (containerW - displayedW) / 2;
            offsetY = 0;
        }
        const scale = displayedW / mainCoverMeta.width;
        const naturalW = mainCoverMeta.width;
        const naturalH = mainCoverMeta.height;
        const aspectRatio = coverAspectRatio;
        let cropNatW: number, cropNatH: number;
        if (naturalW / naturalH > aspectRatio) {
            cropNatH = naturalH / zoom;
            cropNatW = cropNatH * aspectRatio;
        } else {
            cropNatW = naturalW / zoom;
            cropNatH = cropNatW / aspectRatio;
        }
        const cx = clamp(cropCenter.x, 0, 1) * naturalW;
        const cy = clamp(cropCenter.y, 0, 1) * naturalH;
        let sx = cx - cropNatW / 2;
        let sy = cy - cropNatH / 2;
        sx = clamp(sx, 0, naturalW - cropNatW);
        sy = clamp(sy, 0, naturalH - cropNatH);
        const left = offsetX + sx * scale;
        const top = offsetY + sy * scale;
        setOverlayStyle({ left: `${left}px`, top: `${top}px`, width: `${cropNatW * scale}px`, height: `${cropNatH * scale}px` });
    };

    const generateCropPreview = () => {
        if (!form.mainCover || !loadedImgRef.current || !mainCoverMeta) return;
        const img = loadedImgRef.current;
        const naturalW = mainCoverMeta.width;
        const naturalH = mainCoverMeta.height;
        const aspectRatio = coverAspectRatio;
        let cropNatW: number, cropNatH: number;
        if (naturalW / naturalH > aspectRatio) {
            cropNatH = naturalH / zoom;
            cropNatW = cropNatH * aspectRatio;
        } else {
            cropNatW = naturalW / zoom;
            cropNatH = cropNatW / aspectRatio;
        }
        const cx = clamp(cropCenter.x, 0, 1) * naturalW;
        const cy = clamp(cropCenter.y, 0, 1) * naturalH;
        let sx = Math.round(cx - cropNatW / 2);
        let sy = Math.round(cy - cropNatH / 2);
        sx = Math.max(0, Math.min(sx, Math.round(naturalW - cropNatW)));
        sy = Math.max(0, Math.min(sy, Math.round(naturalH - cropNatH)));

        const canvas = document.createElement('canvas');
        const maxSize = 1200;
        let outW = Math.round(cropNatW);
        let outH = Math.round(cropNatH);
        if (outW > maxSize) { outH = Math.round(outH * maxSize / outW); outW = maxSize; }
        if (outH > maxSize) { outW = Math.round(outW * maxSize / outH); outH = maxSize; }
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        try {
            ctx.drawImage(img, sx, sy, cropNatW, cropNatH, 0, 0, outW, outH);
            const dataUrl = canvas.toDataURL(form.mainCover.mimeType || 'image/jpeg', 0.9);
            setCroppedPreview(dataUrl);
            setForm((prev: any) => ({ ...prev, mainCover: { ...prev.mainCover, croppedUrl: dataUrl, crop: { center: cropCenter, zoom } } }));
        } catch {
            setCroppedPreview(null);
            setForm((prev: any) => ({ ...prev, mainCover: { ...prev.mainCover, croppedUrl: undefined, crop: { center: cropCenter, zoom } } }));
        }
    };

    const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

    const onPointerMoveWindow = (ev: PointerEvent) => {
        if (!isDraggingRef.current || !displayImgRef.current || !mainCoverMeta) return;
        const dx = ev.clientX - dragStartRef.current.x;
        const dy = ev.clientY - dragStartRef.current.y;
        const rect = displayImgRef.current.getBoundingClientRect();
        const imgAspect = mainCoverMeta.width / mainCoverMeta.height;
        const containerAspect = rect.width / rect.height;
        let displayedW: number;
        if (imgAspect > containerAspect) {
            displayedW = rect.width;
        } else {
            displayedW = rect.height * imgAspect;
        }
        const scale = displayedW / mainCoverMeta.width;
        const deltaNaturalX = dx / scale;
        const deltaNaturalY = dy / scale;
        const newCenterX = clamp((dragStartRef.current.center.x * mainCoverMeta.width + deltaNaturalX) / mainCoverMeta.width, 0, 1);
        const newCenterY = clamp((dragStartRef.current.center.y * mainCoverMeta.height + deltaNaturalY) / mainCoverMeta.height, 0, 1);
        setCropCenter({ x: newCenterX, y: newCenterY });
    };

    const onPointerUpWindow = () => {
        if (!isDraggingRef.current) return;
        isDraggingRef.current = false;
        setIsDragging(false);
        window.removeEventListener('pointermove', onPointerMoveWindow);
        window.removeEventListener('pointerup', onPointerUpWindow);
    };

    const handleOverlayPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!cropEnabled || !displayImgRef.current || !mainCoverMeta) return;
        e.preventDefault();
        e.stopPropagation();
        isDraggingRef.current = true;
        setIsDragging(true);
        dragStartRef.current = { x: e.clientX, y: e.clientY, center: { ...cropCenter } };
        window.addEventListener('pointermove', onPointerMoveWindow);
        window.addEventListener('pointerup', onPointerUpWindow);
    };

    const handleImageClickToCenter = (e: React.MouseEvent<HTMLImageElement>) => {
        if (!cropEnabled || !displayImgRef.current || !mainCoverMeta || isDraggingRef.current) return;
        const rect = displayImgRef.current.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const scale = rect.width / mainCoverMeta.width;
        const naturalX = px / scale;
        const naturalY = py / scale;
        setCropCenter({ x: clamp(naturalX / mainCoverMeta.width, 0, 1), y: clamp(naturalY / mainCoverMeta.height, 0, 1) });
    };

    useEffect(() => {
        if (cropEnabled) {
            // update overlay and preview when crop values change
            updateOverlayStyle();
            generateCropPreview();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [cropEnabled, cropCenter.x, cropCenter.y, zoom, mainCoverMeta, form.mainCover?.url, form.isHero]);
const handleDateChange = (date: Date | null) => {
    setForm({ ...form, publishAt: date });
};
const handleShootedAtChange = (date: Date | null) => {
    setForm({ ...form, shootedAt: date });
};
    useEffect(() => {
        const onResize = () => updateOverlayStyle();
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mainCoverMeta, form.mainCover?.url, cropCenter, zoom, form.isHero]);

 const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!(form.name?.en && form.name.en.trim()) || !(form.name?.ar && form.name.ar.trim())) {
        alert("English and Arabic project names are required");
        return;
    }

    setSaveStatus("saving");

    try {
        // Preserve File references before deep-clone (JSON.stringify destroys them)
        const fileRefs = new Map<string, File>();
        if (Array.isArray(form.materials)) {
            form.materials.forEach((m: any, mi: number) => {
                if (m?._file) fileRefs.set(`material:${mi}:_file`, m._file);
                if (Array.isArray(m?.items)) {
                    m.items.forEach((it: any, ii: number) => {
                        if (it?._file) fileRefs.set(`material:${mi}:item:${ii}:_file`, it._file);
                    });
                }
            });
        }

        // shallow clone for inspection
        const clone = JSON.parse(JSON.stringify(form));

        // Restore File references onto cloned materials
        if (Array.isArray(clone.materials)) {
            clone.materials.forEach((m: any, mi: number) => {
                const ref = fileRefs.get(`material:${mi}:_file`);
                if (ref) m._file = ref;
                if (Array.isArray(m?.items)) {
                    m.items.forEach((it: any, ii: number) => {
                        const ref = fileRefs.get(`material:${mi}:item:${ii}:_file`);
                        if (ref) it._file = ref;
                    });
                }
            });
        }

        // precompute how many asset uploads we will perform (local blob:/data:-URL based)
        let uploadsCount = 0;
        if (clone.mainCover) {
            const coverSrc = clone.mainCover.croppedUrl || clone.mainCover.url;
            if (needsUpload(coverSrc)) uploadsCount += 1;
        }

        if (Array.isArray(clone.materials)) {
            clone.materials.forEach((m: any) => {
                if (isPhotoMaterialType(m.type)) {
                    const items = buildPhotoItems(m);
                    items.forEach((it) => {
                        if (needsUpload(it.url)) uploadsCount += 1;
                    });
                }
                if (m.type === "video" && m.url && needsUpload(m.url)) uploadsCount += 1;
                const mThumbUrl = typeof m.thumbnail === 'string' ? m.thumbnail : m.thumbnail?.url;
                if (mThumbUrl && needsUpload(mThumbUrl)) uploadsCount += 1;
                if (m.before?.url && needsUpload(m.before.url)) uploadsCount += 1;
                if (m.after?.url && needsUpload(m.after.url)) uploadsCount += 1;
            });
        }

        if (Array.isArray(clone.cast)) {
            clone.cast.forEach((c: any) => {
                const photoUrl = c && (typeof c.photo === "string" ? c.photo : c.photo?.url);
                if (photoUrl && needsUpload(photoUrl)) uploadsCount += 1;
            });
        }

        const total = uploadsCount + 1; // +1 for final submission step
        setTotalSteps(total);
        setUploadedSteps(0);
        setUploadProgress(0);
        setUploadModalOpen(true);
        const startTime = Date.now();
        setEstimatedSecondsLeft(null);
        setUploadLabel("Uploading assets...");

        let completedSteps = 0;
        const updateProgress = (label?: string) => {
            completedSteps += 1;
            setUploadedSteps(completedSteps);
            const pct = Math.round((completedSteps / total) * 100);
            setUploadProgress(pct);
            if (label) setUploadLabel(label);

            const elapsed = (Date.now() - startTime) / 1000;
            const avg = elapsed / Math.max(1, completedSteps);
            const remaining = Math.max(0, Math.round((total - completedSteps) * avg));
            setEstimatedSecondsLeft(remaining);
        };

        const uploadAssetIfNeeded = async (
            asset: { url?: string; mimeType?: string; size?: number; originalName?: string; _file?: File },
            resourceType: "image" | "video",
            fallbackFileName: string,
        ) => {
            if (!asset?.url || !needsUpload(asset.url)) {
                return asset;
            }

            let uploaded;
            if (asset._file) {
                uploaded = await uploadFileToR2(asset._file, {
                    resourceType,
                    fileName: asset.originalName || fallbackFileName,
                });
            } else {
                uploaded = await uploadThumbnailToR2(asset.url, {
                    resourceType,
                    fileName: asset.originalName || fallbackFileName,
                });
            }

            // count this uploaded step
            updateProgress();

            return {
                ...asset,
                url: uploaded.url,
                mimeType: uploaded.mimeType || asset.mimeType,
                size: uploaded.size || asset.size,
                originalName: uploaded.originalName || asset.originalName || fallbackFileName,
            };
        };

        // upload full main cover (original image before crop)
        if (clone.mainCover) {
            const fullCoverSource = form.mainCover?.url || clone.mainCover.url;
            const uploadedFullCover = await uploadAssetIfNeeded(
                { url: fullCoverSource, mimeType: clone.mainCover.mimeType, originalName: clone.mainCover.originalName, size: clone.mainCover.size },
                "image",
                clone.mainCover.originalName || `full-main-cover-${Date.now()}.jpg`,
            );
            clone.fullMainCover = uploadedFullCover;
        }

        // upload main cover if needed
        if (clone.mainCover) {
            const coverUploadSource = clone.mainCover.croppedUrl || clone.mainCover.url;
            const uploadedMainCover = await uploadAssetIfNeeded(
                { ...clone.mainCover, url: coverUploadSource },
                "image",
                clone.mainCover.originalName || `main-cover-${Date.now()}.jpg`,
            );

            clone.mainCover = {
                ...clone.mainCover,
                ...uploadedMainCover,
                url: uploadedMainCover.url,
            };

            // remove cropping preview data that backend validation may reject
            delete clone.mainCover.croppedUrl;
            delete clone.mainCover.crop;
        }

        // Process materials sequentially to cap total concurrent uploads at 3
        if (Array.isArray(clone.materials)) {
            const processedMaterials: any[] = [];
            for (let materialIndex = 0; materialIndex < clone.materials.length; materialIndex++) {
                const m = clone.materials[materialIndex];
                    const copy: any = { ...m };

                        if (copy.type === "bulk" && isVideoBulkType(copy)) {
                            let normalizedVideoItems = buildVideoItems(copy).map((item) => ({
                                url: item.url,
                                mimeType: item.mimeType,
                                originalName: item.originalName,
                                size: item.size,
                                thumbnail: item.thumbnail,
                                type: "video" as const,
                                _file: (item as any)._file,
                            }));

                            normalizedVideoItems = await runWithConcurrency(
                                normalizedVideoItems, 3,
                                async (item, itemIndex) => {
                                    const uploadedItem = await uploadAssetIfNeeded(
                                        item,
                                        "video",
                                        item.originalName || `project-video-${materialIndex + 1}-${itemIndex + 1}.mp4`,
                                    );
                                    let uploadedThumb = item.thumbnail;
                                    if (item.thumbnail && needsUpload(item.thumbnail)) {
                                        const thumbResult = await uploadThumbnailToR2(item.thumbnail, {
                                            resourceType: "image",
                                            fileName: `video-thumb-${materialIndex + 1}-${itemIndex + 1}.jpg`,
                                        });
                                        uploadedThumb = thumbResult.url;
                                    }
                                    return {
                                        ...item,
                                        ...uploadedItem,
                                        thumbnail: uploadedThumb,
                                        type: "video",
                                    };
                                },
                            );

                            copy.items = normalizedVideoItems;
                            copy.url = normalizedVideoItems[0]?.url || copy.url;
                            copy.mimeType = normalizedVideoItems[0]?.mimeType || copy.mimeType;
                            copy.originalName = normalizedVideoItems[0]?.originalName || copy.originalName;
                            copy.size = normalizedVideoItems[0]?.size || copy.size;
                            copy.type = normalizedVideoItems.length > 1 ? "bulk" : "video";
                        } else if (copy.type === "video" && copy.url) {
                            // Check if material has multiple video items (type was "video" but had bulk items)
                            const videoItems = buildVideoItems(copy);
                            if (videoItems.length > 1) {
                                let normalizedVideoItems = videoItems.map((item) => ({
                                    url: item.url,
                                    mimeType: item.mimeType,
                                    originalName: item.originalName,
                                    size: item.size,
                                    thumbnail: item.thumbnail,
                                    type: "video" as const,
                                    _file: (item as any)._file,
                                }));

                                normalizedVideoItems = await runWithConcurrency(
                                    normalizedVideoItems, 3,
                                    async (item, itemIndex) => {
                                        const uploadedItem = await uploadAssetIfNeeded(
                                            item,
                                            "video",
                                            item.originalName || `project-video-${materialIndex + 1}-${itemIndex + 1}.mp4`,
                                        );
                                        let uploadedThumb = item.thumbnail;
                                        // Thumbnails picked from a file are blob URLs — they must be uploaded too
                                        // (needsUpload covers both `blob:` and `data:` sources).
                                        if (item.thumbnail && needsUpload(item.thumbnail)) {
                                            const thumbResult = await uploadThumbnailToR2(item.thumbnail, {
                                                resourceType: "image",
                                                fileName: `video-thumb-${materialIndex + 1}-${itemIndex + 1}.jpg`,
                                            });
                                            uploadedThumb = thumbResult.url;
                                        }
                                        return {
                                            ...item,
                                            ...uploadedItem,
                                            thumbnail: uploadedThumb,
                                            type: "video",
                                        };
                                    },
                                );

                                copy.items = normalizedVideoItems;
                                copy.url = normalizedVideoItems[0]?.url || copy.url;
                                copy.mimeType = normalizedVideoItems[0]?.mimeType || copy.mimeType;
                                copy.originalName = normalizedVideoItems[0]?.originalName || copy.originalName;
                                copy.size = normalizedVideoItems[0]?.size || copy.size;
                                copy.type = "bulk";
                            } else {
                                const videoFile = buildVideoItems(copy)[0] as any;
                                const uploadedVideo = await uploadAssetIfNeeded(
                                    { ...copy, _file: videoFile?._file },
                                    "video",
                                    copy.originalName || `project-video-${materialIndex + 1}.mp4`,
                                );

                                copy.url = uploadedVideo.url;
                                copy.mimeType = uploadedVideo.mimeType || copy.mimeType;
                                copy.originalName = uploadedVideo.originalName || copy.originalName;
                                copy.size = uploadedVideo.size || copy.size;

                                if (!copy.thumbnail && videoItems[0]?.thumbnail) {
                                    copy.thumbnail = videoItems[0].thumbnail;
                                }
                                const thumbAsset = typeof copy.thumbnail === 'string' ? { url: copy.thumbnail } : copy.thumbnail;
                                if (thumbAsset?.url) {
                                    const uploadedThumb = await uploadAssetIfNeeded(
                                        thumbAsset,
                                        "image",
                                        thumbAsset.originalName || `project-video-thumb-${materialIndex + 1}.jpg`,
                                    );
                                    copy.thumbnail = uploadedThumb.url;
                                }
                            }
                    } else if (isPhotoMaterialType(copy.type)) {
                        let normalizedItems = buildPhotoItems(copy).map((item) => ({
                            url: item.url,
                            mimeType: item.mimeType,
                            originalName: item.originalName,
                            size: item.size,
                            type: "photo",
                        }));

                        normalizedItems = await Promise.all(
                            normalizedItems.map(async (item, itemIndex) => {
                                const uploadedItem = await uploadAssetIfNeeded(
                                    item,
                                    "image",
                                    item.originalName || `project-photo-${materialIndex + 1}-${itemIndex + 1}.jpg`,
                                );

                                return {
                                    ...item,
                                    ...uploadedItem,
                                    type: "photo",
                                };
                            }),
                        );

                        copy.url = normalizedItems[0]?.url || copy.url;
                        copy.mimeType = normalizedItems[0]?.mimeType || copy.mimeType;
                        copy.originalName = normalizedItems[0]?.originalName || copy.originalName;
                        copy.size = normalizedItems[0]?.size || copy.size;
                        copy.items = normalizedItems;
                        copy.type = normalizedItems.length > 1 ? "bulk" : "photo";
                    }

                    if (copy.before?.url) {
                        const uploadedBefore = await uploadAssetIfNeeded(
                            copy.before,
                            "image",
                            copy.before.originalName || `before-${materialIndex + 1}.jpg`,
                        );
                        copy.before = { ...copy.before, ...uploadedBefore };
                    }

                    if (copy.after?.url) {
                        const uploadedAfter = await uploadAssetIfNeeded(
                            copy.after,
                            "image",
                            copy.after.originalName || `after-${materialIndex + 1}.jpg`,
                        );
                        copy.after = { ...copy.after, ...uploadedAfter };
                    }

                    if (copy.before) {
                        const { url, label, type } = copy.before;
                        copy.before = { url, label: toLocalizedString(label), type };
                    }
                    if (copy.after) {
                        const { url, label, type } = copy.after;
                        copy.after = { url, label: toLocalizedString(label), type };
                    }

                    if (Array.isArray(copy.items)) {
                        copy.items = copy.items.map((item: any) => {
                            const cleanItem: any = { ...item };
                            delete cleanItem._id;
                            delete cleanItem._file;
                            cleanItem.caption = cleanItem.caption ? toLocalizedString(cleanItem.caption) : undefined;
                            cleanItem.before = cleanItem.before ? localizeSideLabel(cleanItem.before) : cleanItem.before;
                            cleanItem.after = cleanItem.after ? localizeSideLabel(cleanItem.after) : cleanItem.after;
                            return cleanItem;
                        });
                    }

                    if (copy._file) delete copy._file;

                    if (copy.caption) copy.caption = toLocalizedString(copy.caption);
                    if (copy.textContent) copy.textContent = toLocalizedString(copy.textContent);
                    if (copy.htmlContent) copy.htmlContent = toLocalizedString(copy.htmlContent);

                    processedMaterials.push(copy);
            }
            clone.materials = processedMaterials;

            clone.materials = clone.materials.map((material: any, index: number) => {
                if (!material) return { order: index + 1 };

                const getThumbUrl = (thumb: any) => {
                    if (!thumb) return undefined;
                    const url = typeof thumb === 'string' ? thumb : (thumb.url || thumb.publicId || undefined);
                    if (!url) return undefined;
                    // Never send a local (blob:/data:) thumbnail to the API
                    if (needsUpload(url)) return "";
                    return url;
                };

                // Keep `items` only for bulk materials; strip for others
                if (material.type === "bulk") {
                    return {
                        ...material,
                        items: Array.isArray(material.items) ? material.items : [],
                        thumbnail: getThumbUrl(material.thumbnail),
                        order: index + 1,
                    };
                }

                const { items, thumbnail, ...rest } = material || {};
                return {
                    ...rest,
                    thumbnail: getThumbUrl(thumbnail),
                    order: index + 1,
                };
            });
        }

        // Prepare cast for submission: pre-create new members via API, then send castId (string) + order
        if (Array.isArray(clone.cast)) {
            const processedCast: any[] = [];
            for (let ci = 0; ci < clone.cast.length; ci++) {
                const c = clone.cast[ci];
                    if (!c) { processedCast.push(c); continue; }
                    if (typeof c === "string") { processedCast.push({ castId: c }); continue; }

                    const socialLinks = (c.socialLinks || [])
                        .filter((l: any) => l && (l.platform || "").trim() && (l.url || "").trim())
                        .map((l: any) => ({ platform: (l.platform || "").trim(), url: (l.url || "").trim() }));

                    let photo: any = c.photo || null;
                    let photoUrl = typeof photo === "string" ? photo : photo?.url;
                    if (photoUrl && needsUpload(photoUrl)) {
                        const uploaded = await uploadThumbnailToR2(photoUrl, {
                            resourceType: "image",
                            fileName: (photo && photo.originalName) || `cast-photo-${Date.now()}.jpg`,
                        });
                        updateProgress();
                        photo = uploaded.url;
                    } else if (photo && typeof photo === "object" && !photoUrl && photo.publicId) {
                        photo = photo.publicId;
                    } else {
                        photo = photoUrl || null;
                    }

                    // Existing member — send its Cast id via castId
                    if ((c.__existing || c._id || c.id) && (c._id || c.id)) {
                        const titleStr = Array.isArray(c.title) ? c.title.join(", ") : (c.title || "");
                        processedCast.push({ castId: c._id || c.id, title: titleStr, order: Number(c.order) || 0 });
                        continue;
                    }

                    // New member — pre-create via API, then use returned _id as castId
                    const created = await createCast({
                        name: c.name || "",
                        title: Array.isArray(c.title) ? c.title : c.title ? [c.title] : [],
                        photo: photo || undefined,
                        socialLinks: socialLinks.length ? socialLinks : undefined,
                    });
                    const titleStrNew = Array.isArray(c.title) ? c.title.join(", ") : (c.title || "");
                    processedCast.push({ castId: created._id, title: titleStrNew, order: Number(c.order) || 0 });
            }
            clone.cast = processedCast;
        }

        const submitData = {
            name: toLocalizedString(clone.name),
            description: toLocalizedString(clone.description),
            location: toLocalizedString(clone.location),
            order: clone.order,
            published: clone.published,
            publishedAt: clone.publishAt ? new Date(clone.publishAt).toISOString() : undefined,
            shootedAt: clone.shootedAt ? new Date(clone.shootedAt).toISOString() : undefined,
            categories: await resolveTaxonomyIds(clone.categories, "category"),
            subcategories: clone.subcategories ? clone.subcategories.map((s: any) => getOptionValue(s)).filter(Boolean) : [],
            tagsEn: clone.tagsEn || [],
            tagsAr: clone.tagsAr || [],
            types: await resolveTaxonomyIds(clone.types, "type"),
            material: clone.materials,
            cast: clone.cast,
            mainCover: clone.mainCover,
            fullMainCover: clone.fullMainCover,
            parentProject: getOptionValue(clone.parentProject) || undefined,
            company: (clone.company || []).map((c: any) => ({
                companyId: getOptionValue(c),
                isHidden: c.isHidden === true,
            })).filter((c: any) => c.companyId),
            icon: clone.icon || null,
            isFeatured: !!clone.isFeatured,
            isHero: !!clone.isHero,
            hideClientName: !!clone.hideClientName,
            internalLayout: clone.internalLayout ?? null,
        };

        // Hard guard — a local (blob:/data:) URL must never reach the API
        assertNoLocalUrls(submitData, "project create payload");

        // final submission step (use mutateAsync to await completion and update progress)
        setUploadLabel("Submitting project...");
        const created = await mutation.mutateAsync(submitData as any);

        // Auto-publish the newly created project
        const projectId = (created as any)?.id || (created as any)?._id;
        if (projectId) {
            try {
                setUploadLabel("Publishing project...");
                await togglePublishProject(projectId);
            } catch {
                // Silently ignore publish errors — project was created successfully
            }
        }

        // mark final step complete
        updateProgress();

        setSaveStatus("success");
        localStorage.removeItem(STORAGE_KEY);
        setTimeout(() => {
            // close modal and navigate to created project if available
            setUploadModalOpen(false);
            navigate(projectId ? `/projects/${projectId}` : "/projects");
        }, 900);
    } catch (error: any) {
        console.error("Project submission failed:", error);
        setSaveStatus("error");
        setUploadModalOpen(false);
        showAlert(extractBackendError(error), "error");
        setTimeout(() => setSaveStatus("idle"), 3000);
    }
};

    const handleFormKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
        if (e.key !== "Enter") return;

        // don't intercept when editing a material or cast modal is open
        if (editingMaterial || editingCast) return;

        const target = e.target as HTMLElement | null;
        // allow Enter inside textareas, contenteditable elements, or fields that add values on Enter
        if (target && (target.tagName === "TEXTAREA" || target.getAttribute?.("contenteditable") === "true" || target.hasAttribute?.("data-enter-add") || target.closest?.(".MuiAutocomplete-root"))) {
            return;
        }

        e.preventDefault();

        const order: Array<"basic" | "sectors" | "materials" | "cast" | "media"> = ["basic", "sectors", "materials", "cast", "media"];
        const idx = order.indexOf(activeTab);
        if (idx === -1) return;

        if (idx < order.length - 1) {
            setActiveTab(order[idx + 1]);
        } else {
            // on final step — do nothing (prevent form submit)
        }
    };

    const formatBytes = (bytes: number) => {
        if (!bytes) return "N/A";
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(1024));
        return `${(bytes / Math.pow(1024, i)).toFixed(2)} ${sizes[i]}`;
    };



    const formatTimeShort = (secs: number) => {
        const s = Math.max(0, Math.round(secs || 0));
        if (s === 0) return "0s";
        if (s < 60) return `${s}s`;
        const m = Math.floor(s / 60);
        const r = s % 60;
        return `${m}m ${r}s`;
    };

    const isSaving = mutation.isPending || saveStatus === "saving";

    return (
        <>
        <div className="min-h-screen bg-light-50 dark:bg-dark-950">
            {/* Header Section */}
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
                <div className="relative rounded-2xl bg-light-50/5 dark:bg-dark-950/70 border border-light-100 dark:border-dark-800 p-6 lg:p-8 shadow-xl overflow-hidden">
                    <div className="relative z-10">
                        <div className="flex items-start justify-between gap-4">
                            <div>
                                <div className="flex items-center gap-2 mb-2">
                                    <Link to="/projects" className="text-light-500 dark:text-secdark-500 hover:text-light-600 dark:hover:text-secdark-400 transition-colors">
                                        <ArrowLeft className="w-5 h-5" />
                                    </Link>
                                        <span className="inline-block px-3 py-1 rounded-full bg-white/10 text-xs uppercase tracking-wider text-light-400 dark:text-dark-300">
                                         {tr("create_new", "Create New")}
                                     </span>
                                </div>
                                <h1 className="mt-2 text-3xl sm:text-4xl font-semibold text-light-900 dark:text-dark-50 leading-tight">
                                    {tr("add_new_project", "Add New Project")}
                                </h1>
                                <p className="mt-2 text-sm text-light-600 dark:text-dark-400 max-w-2xl">
                                    {tr("create_project_subtitle", "Create a new project with complete details including materials, team members, and media")}
                                </p>
                            </div>

                            <div className="flex items-center gap-3">
                                <Link to="/projects" className="btn-ghost inline-flex items-center gap-2">
                                    <ArrowLeft className="w-4 h-4" />
                                    {tr("back", "Back")}
                                </Link>
                                <button type="button" onClick={handleResetProject} className="btn-ghost inline-flex items-center gap-2 text-danger-500 hover:bg-danger-50 dark:hover:bg-danger-950/30">
                                    <Trash2 className="w-4 h-4" />
                                    {tr("reset_project", "Reset Project")}
                                </button>
                            </div>
                        </div>

                        {/* Quick Stats */}
                        <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-4">
                            <div className="p-3 rounded-lg bg-white/5 dark:bg-dark-800/40 border border-light-100 dark:border-dark-700">
                                <div className="text-xs text-light-400 dark:text-dark-400 uppercase">{tr("videos_count", "Videos")}</div>
                                <div className="mt-1 text-lg font-bold text-light-700 dark:text-secdark-500">
                                    {form.materials.reduce((count: number, m: Material) => {
                                        if (m.type === "video") return count + 1;
                                        if (m.type === "bulk" && isVideoBulkType(m)) return count + buildVideoItems(m).length;
                                        return count;
                                    }, 0)}
                                </div>
                            </div>
                            <div className="p-3 rounded-lg bg-white/5 dark:bg-dark-800/40 border border-light-100 dark:border-dark-700">
                                <div className="text-xs text-light-400 dark:text-dark-400 uppercase">{tr("photos_count", "Photos")}</div>
                                <div className="mt-1 text-lg font-bold text-light-700 dark:text-secdark-500">
            {form.materials.reduce((count: number, m: Material) => {
                if (m.type === "video") return count + 1;
                if (m.type === "bulk" && isVideoBulkType(m)) return count + buildVideoItems(m).length;
                return count + buildPhotoItems(m).length;
            }, 0)}
                                </div>
                            </div>
                            <div className="p-3 rounded-lg bg-white/5 dark:bg-dark-800/40 border border-light-100 dark:border-dark-700">
                                <div className="text-xs text-light-400 dark:text-dark-400 uppercase">BTS</div>
                                <div className="mt-1 text-lg font-bold text-light-700 dark:text-secdark-500">
                                    {form.materials.filter((m: Material) => {
                                        const caption = localizedToString(m.caption) || "";
                                        return caption.toLowerCase().includes("bts");
                                    }).length}
                                </div>
                            </div>
                            <div className="p-3 rounded-lg bg-white/5 dark:bg-dark-800/40 border border-light-100 dark:border-dark-700">
                                <div className="text-xs text-light-400 dark:text-dark-400 uppercase">{tr("team_members_count", "Team Members")}</div>
                                <div className="mt-1 text-lg font-bold text-light-700 dark:text-secdark-500">{form.cast.length}</div>
                            </div>
                            <div className="p-3 rounded-lg bg-white/5 dark:bg-dark-800/40 border border-light-100 dark:border-dark-700">
                                <div className="text-xs text-light-400 dark:text-dark-400 uppercase">{tr("categories_label", "Sectors")}</div>
                                <div className="mt-1 text-lg font-bold text-light-700 dark:text-secdark-500">{form.categories.length}</div>
                            </div>
                            <div className="p-3 rounded-lg bg-white/5 dark:bg-dark-800/40 border border-light-100 dark:border-dark-700">
                                <div className="text-xs text-light-400 dark:text-dark-400 uppercase">{tr("subcategories_label", "Sub Sectors")}</div>
                                <div className="mt-1 text-lg font-bold text-light-700 dark:text-secdark-500">{form.subcategories.length}</div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Tab Navigation */}
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex gap-2 border-b border-light-200 dark:border-dark-800 mb-6">
                    <button
                        onClick={() => setActiveTab("basic")}
                        className={`px-4 py-2 text-sm font-medium transition-colors ${
                            activeTab === "basic"
                                ? "text-light-500 dark:text-secdark-500 border-b-2 border-light-500 dark:border-secdark-500"
                                : "text-light-600 dark:text-dark-400 hover:text-light-700 dark:hover:text-dark-300"
                        }`}
                    >
                        <Info className="w-4 h-4 inline mr-2" />
                        {tr("basic_info", "Basic Info")}
                    </button>
                    <button
                        onClick={() => setActiveTab("sectors")}
                        className={`px-4 py-2 text-sm font-medium transition-colors ${
                            activeTab === "sectors"
                                ? "text-light-500 dark:text-secdark-500 border-b-2 border-light-500 dark:border-secdark-500"
                                : "text-light-600 dark:text-dark-400 hover:text-light-700 dark:hover:text-dark-300"
                        }`}
                    >
                        <Target className="w-4 h-4 inline mr-2" />
                        {tr("sectors_tab", "Sectors")} ({form.categories.length})
                    </button>
                    <button
                        onClick={() => setActiveTab("materials")}
                        className={`px-4 py-2 text-sm font-medium transition-colors ${
                            activeTab === "materials"
                                ? "text-light-500 dark:text-secdark-500 border-b-2 border-light-500 dark:border-secdark-500"
                                : "text-light-600 dark:text-dark-400 hover:text-light-700 dark:hover:text-dark-300"
                        }`}
                    >
                        <Layers className="w-4 h-4 inline mr-2" />
                        {tr("materials_count", "Materials")} ({form.materials.length})
                    </button>
                    <button
                        onClick={() => setActiveTab("cast")}
                        className={`px-4 py-2 text-sm font-medium transition-colors ${
                            activeTab === "cast"
                                ? "text-light-500 dark:text-secdark-500 border-b-2 border-light-500 dark:border-secdark-500"
                                : "text-light-600 dark:text-dark-400 hover:text-light-700 dark:hover:text-dark-300"
                        }`}
                    >
                        <Users className="w-4 h-4 inline mr-2" />
                        {tr("cast_and_crew", "Cast & Crew")} ({form.cast.length})
                    </button>
                    <button
                        onClick={() => setActiveTab("media")}
                        className={`px-4 py-2 text-sm font-medium transition-colors ${
                            activeTab === "media"
                                ? "text-light-500 dark:text-secdark-500 border-b-2 border-light-500 dark:border-secdark-500"
                                : "text-light-600 dark:text-dark-400 hover:text-light-700 dark:hover:text-dark-300"
                        }`}
                    >
                        <Camera className="w-4 h-4 inline mr-2" />
                        {tr("main_cover", "Main Cover")}
                    </button>
                </div>
            </div>

            {/* Form Content */}
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
                <form onKeyDown={handleFormKeyDown}>
                    {/* Basic Information Tab */}
{activeTab === "basic" && (
    <div className="space-y-6">
        <div className="card p-6">
            <div className="flex items-center justify-between mb-1">
                <h2 className="text-lg font-semibold text-light-900 dark:text-dark-50">{tr("clone_from_existing", "Clone from Existing Project")}</h2>
                <Copy className="w-5 h-5 text-light-400 dark:text-dark-500" />
            </div>
            <p className="text-sm text-light-600 dark:text-dark-400 mb-4">
                {tr("clone_description", "Select an existing project to copy all of its data into this form. Materials are not copied.")}
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
                <Autocomplete
                    options={allProjects}
                    value={cloneSourceProject || null}
                    onChange={(_, v) => {
                        const id = v ? ((v as any)._id || v.id) : "";
                        setCloneProjectId(id);
                    }}
                    getOptionLabel={(opt) => getOptionLabel(opt)}
                    isOptionEqualToValue={(o: any, v: any) => {
                        const oId = (o && (o._id || o.id)) || "";
                        const vId = (v && (v._id || v.id)) || "";
                        if (oId && vId) return String(oId) === String(vId);
                        return getOptionLabel(o) === getOptionLabel(v);
                    }}
                    renderInput={(params) => <TextField {...params} placeholder={isLoadingCloneProjects ? tr("searching", "Searching...") : tr("select_project_to_clone", "Select a project to clone...")} size="small" />}
                    sx={taxonomyAutocompleteSx}
                    slotProps={taxonomyAutocompleteSlotProps}
                    loading={isLoadingCloneProjects}
                    className="w-full"
                    noOptionsText={isLoadingCloneProjects ? tr("searching", "Searching...") : tr("no_results", "No results")}
                />
                <button
                    type="button"
                    onClick={resetCloneSelection}
                    disabled={!cloneProjectId}
                    className="btn-ghost inline-flex items-center justify-center gap-2 shrink-0 disabled:opacity-50"
                >
                    <X className="w-4 h-4" />
                    {tr("clear", "Clear")}
                </button>
            </div>
            {cloneSourceProject && (
                <div className="mt-3 flex items-center gap-2 text-sm text-danger-500 dark:text-danger-400">
                    <CheckCircle className="w-4 h-4" />
                    {tr("cloned_from", "Cloned from")} &quot;{getOptionLabel(cloneSourceProject)}&quot; — {tr("materials_not_copied", "materials and main cover were not copied.")}
                </div>
            )}
        </div>
        <div className="card p-6">
            <h2 className="text-lg font-semibold text-light-900 dark:text-dark-50 mb-4">{tr("basic_information", "Basic Information")}</h2>
            <div className="space-y-4">
                <div>
                    <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">
                        {tr("project_name_en", "Project Name (English) *")}
                    </label>
                    <input
                        type="text"
                        value={form.name?.en || ""}
                        onChange={(e) => setForm({ ...form, name: { ...form.name, en: e.target.value } })}
                        required
                        className="input w-full"
                        placeholder={tr("enter_project_name_en", "Enter project name (English)")}
                    />
                    <div className="mt-1.5">
                        <TranslateButton onClick={nameEnToAr.translate} isTranslating={nameEnToAr.isTranslating} disabled={!form.name?.en?.trim()} />
                    </div>
                    <label className="block mt-3 mb-2 text-sm font-medium text-light-700 dark:text-dark-300">
                        {tr("project_name_ar", "Project Name (Arabic) *")}
                    </label>
                    <input
                        type="text"
                        dir="rtl"
                        value={form.name?.ar || ""}
                        onChange={(e) => setForm({ ...form, name: { ...form.name, ar: e.target.value } })}
                        required
                        className="input w-full"
                        placeholder="أدخل اسم المشروع (بالعربية)"
                    />
                    <div className="mt-1.5">
                        <TranslateButton onClick={nameArToEn.translate} isTranslating={nameArToEn.isTranslating} disabled={!form.name?.ar?.trim()} label="Translate" />
                    </div>
                </div>

                <div>
                    <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">
                        {tr("description_en", "Description (English)")}
                    </label>
                    <textarea
                        value={form.description?.en || ""}
                        onChange={(e) => setForm({ ...form, description: { ...form.description, en: e.target.value } })}
                        rows={4}
                        className="input w-full resize-y min-h-[100px]"
                        placeholder={tr("describe_project_en", "Describe the project... (English)")}
                    />
                    <div className="mt-1.5">
                        <TranslateButton onClick={descEnToAr.translate} isTranslating={descEnToAr.isTranslating} disabled={!form.description?.en?.trim()} />
                    </div>
                    <label className="block mt-3 mb-2 text-sm font-medium text-light-700 dark:text-dark-300">
                        {tr("description_ar", "Description (Arabic)")}
                    </label>
                    <textarea
                        dir="rtl"
                        value={form.description?.ar || ""}
                        onChange={(e) => setForm({ ...form, description: { ...form.description, ar: e.target.value } })}
                        rows={4}
                        className="input w-full resize-y min-h-[100px]"
                        placeholder="وصف المشروع (بالعربية)"
                    />
                    <div className="mt-1.5">
                        <TranslateButton onClick={descArToEn.translate} isTranslating={descArToEn.isTranslating} disabled={!form.description?.ar?.trim()} label="Translate" />
                    </div>
                </div>

                <div>
                    <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">
                        {tr("location_en", "Location (English)")}
                    </label>
                    <div className="relative">
                        <MapPin className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-light-400 dark:text-dark-500" />
                        <input
                            type="text"
                            value={form.location?.en || ""}
                            onChange={(e) => setForm({ ...form, location: { ...form.location, en: e.target.value } })}
                            className="input w-full pl-9"
                            placeholder={tr("location_placeholder", "e.g., Cairo, Egypt")}
                        />
                    </div>
                    <div className="mt-1.5">
                        <TranslateButton onClick={locEnToAr.translate} isTranslating={locEnToAr.isTranslating} disabled={!form.location?.en?.trim()} />
                    </div>
                    <label className="block mt-3 mb-2 text-sm font-medium text-light-700 dark:text-dark-300">
                        {tr("location_ar", "Location (Arabic)")}
                    </label>
                    <div className="relative">
                        <MapPin className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-light-400 dark:text-dark-500" />
                        <input
                            type="text"
                            dir="rtl"
                            value={form.location?.ar || ""}
                            onChange={(e) => setForm({ ...form, location: { ...form.location, ar: e.target.value } })}
                            className="input w-full pl-9"
                            placeholder="مثال: القاهرة، مصر"
                        />
                    </div>
                    <div className="mt-1.5">
                        <TranslateButton onClick={locArToEn.translate} isTranslating={locArToEn.isTranslating} disabled={!form.location?.ar?.trim()} label="Translate" />
                    </div>
                </div>

                <div>
                    <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">
                        {tr("parent_project", "Parent Project")}
                    </label>
                    <Autocomplete
                        options={allProjects}
                        value={form.parentProject || null}
                        onChange={(_, v) => setForm((prev: any) => ({ ...prev, parentProject: v }))}
                        getOptionLabel={(opt) => getOptionLabel(opt)}
                        isOptionEqualToValue={(o: any, v: any) => {
                            const oId = (o && (o._id || o.id)) || "";
                            const vId = (v && (v._id || v.id)) || "";
                            if (oId && vId) return String(oId) === String(vId);
                            return getOptionLabel(o) === getOptionLabel(v);
                        }}
                        renderInput={(params) => <TextField {...params} placeholder={isLoadingParentProjects ? tr("searching", "Searching...") : tr("optional_parent_project", "Optional parent project")} size="small" />}
                        sx={taxonomyAutocompleteSx}
                        slotProps={taxonomyAutocompleteSlotProps}
                        loading={isLoadingParentProjects}
                        noOptionsText={isLoadingParentProjects ? tr("searching", "Searching...") : tr("no_results", "No results")}
                    />
                </div>

                <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pt-2">
                    <div className="flex items-center gap-3">
                        <input
                            type="checkbox"
                            name="isFeatured"
                            id="isFeatured"
                            checked={!!form.isFeatured}
                            onChange={handleChange}
                            className="w-4 h-4 rounded border-light-300 dark:border-dark-600 text-light-500 dark:text-secdark-500 focus:ring-light-500 dark:focus:ring-secdark-500"
                        />
                        <label htmlFor="isFeatured" className="text-sm text-light-700 dark:text-dark-300">
                            {tr("is_featured", "Featured")}
                        </label>
                    </div>
                    <div className="flex items-center gap-3">
                        <input
                            type="checkbox"
                            name="isHero"
                            id="isHero"
                            checked={!!form.isHero}
                            onChange={handleChange}
                            className="w-4 h-4 rounded border-light-300 dark:border-dark-600 text-light-500 dark:text-secdark-500 focus:ring-light-500 dark:focus:ring-secdark-500"
                        />
                        <label htmlFor="isHero" className="text-sm text-light-700 dark:text-dark-300">
                            {tr("is_hero", "Hero")}
                        </label>
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3">
                    {!form.isFeatured && (
                        <div className="sm:col-span-2">
                            <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">
                                {tr("icon", "Icon")}
                            </label>
                            <IconPicker
                                value={form.icon}
                                onChange={(name) => setForm({ ...form, icon: name })}
                                noneLabel={tr("none", "None")}
                            />
                        </div>
                    )}
                    <div>
                        <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">
                            {tr("internal_layout", "Internal Layout")}
                        </label>
                        <select
                            value={form.internalLayout ?? ""}
                            onChange={(e) => setForm({ ...form, internalLayout: e.target.value === "" ? null : Number(e.target.value) })}
                            className="input w-full"
                        >
                            <option value="">{tr("none", "None")}</option>
                            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                                <option key={n} value={n}>{n}</option>
                            ))}
                        </select>
                    </div>
                </div>

<div className="space-y-3 pt-2">
                    <div className="flex items-center gap-3">
                        <input
                            type="checkbox"
                            name="published"
                            id="published"
                            checked={form.published}
                            onChange={handleChange}
                            className="w-4 h-4 rounded border-light-300 dark:border-dark-600 text-light-500 dark:text-secdark-500 focus:ring-light-500 dark:focus:ring-secdark-500"
                        />
                        <label htmlFor="published" className="text-sm text-light-700 dark:text-dark-300">
                            {tr("schedule_publish", "Schedule for publishing (if unchecked, project will be published immediately)")}
                        </label>
                    </div>
                    
                    {form.published && (
                        <div className="ml-7 mt-2">
                            <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">
                                {tr("publish_date_time", "Publish Date & Time")}
                            </label>
                            <div className="relative">
                                <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-light-400 dark:text-dark-500 z-10" />
                                <DatePicker
                                    selected={form.publishAt}
                                    onChange={handleDateChange}
                                    showTimeSelect
                                    dateFormat="MMMM d, yyyy h:mm aa"
                                    placeholderText={tr("select_datetime", "Select date and time to publish")}
                                    minDate={new Date()}
                                    className="input w-full pl-10"
                                    timeIntervals={15}
                                    timeCaption={tr("time_label", "Time")}
                                    showYearDropdown
                                    showMonthDropdown
                                    yearDropdownItemNumber={30}
                                    scrollableYearDropdown
                                    calendarClassName="dark:bg-dark-800 dark:text-dark-50"
                                    popperClassName="z-50"
                                />
                            </div>
                            <p className="mt-1 text-xs text-light-500 dark:text-dark-400">
                                {tr("auto_publish_note", "The project will be automatically published at the selected date and time")}
                            </p>
                        </div>
                    )}

                    <div className="mt-3">
                        <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">
                            {tr("shoot_date", "Shoot Date")}
                        </label>
                        <div className="relative">
                            <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-light-400 dark:text-dark-500 z-10" />
                            <DatePicker
                                selected={form.shootedAt}
                                onChange={handleShootedAtChange}
                                dateFormat="MMMM d, yyyy"
                                placeholderText={tr("select_shoot_date", "Select the shoot date")}
                                className="input w-full pl-10"
                                showYearDropdown
                                showMonthDropdown
                                yearDropdownItemNumber={30}
                                scrollableYearDropdown
                                calendarClassName="!bg-white dark:!bg-dark-800 !border-light-200 dark:!border-dark-600 !rounded-lg shadow-lg"
                                dayClassName={(date) =>
                                    date.toDateString() === new Date().toDateString()
                                        ? "!bg-primary-500 !text-white !rounded-full"
                                        : "!text-light-700 dark:!text-dark-200 hover:!bg-light-100 dark:hover:!bg-dark-700 !rounded-full"
                                }
                                popperClassName="!z-50"
                                wrapperClassName="w-full"
                            />
                        </div>
                        <p className="mt-1 text-xs text-light-500 dark:text-dark-400">
                            {tr("shoot_date_note", "The date when the project was shot or will be shot")}
                        </p>
                    </div>
                </div>
            </div>
        </div>

                            <div className="card p-6">
                                <h2 className="text-lg font-semibold text-light-900 dark:text-dark-50 mb-4">{tr("categories_and_tags", "Sectors & Tags")}</h2>
                                <div className="space-y-6">
                                    <div>
                                        <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">
                                            {tr("project_companies", "Project Companies")}
                                        </label>
                                        <Autocomplete
                                            multiple
                                            options={projectCompanies}
                                            value={form.company || []}
                                            onChange={(_, v) => setForm({ ...form, company: v || [] })}
                                            getOptionLabel={(opt) => getCompanyLabel(opt)}
                                            isOptionEqualToValue={(o: any, v: any) => {
                                                const oId = (o && (o._id || o.id)) || "";
                                                const vId = (v && (v._id || v.id)) || "";
                                                if (oId && vId) return String(oId) === String(vId);
                                                return getCompanyLabel(o) === getCompanyLabel(v);
                                            }}
                                            renderInput={(params) => <TextField {...params} placeholder={tr("select_company", "Select project companies")} size="small" />}
                                            sx={taxonomyAutocompleteSx}
                                            slotProps={taxonomyAutocompleteSlotProps}
                                            renderTags={(value, getTagProps) =>
                                                value.map((option, index) => {
                                                    const label = getCompanyLabel(option);
                                                    const initial = label ? label.charAt(0).toUpperCase() : "?";
                                                    const companyId = option._id || option.id;
                                                    return (
                                                        <Chip
                                                            key={companyId || index}
                                                            label={
                                                                <span className="flex items-center gap-1.5">
                                                                    {option.logo ? (
                                                                        <img src={option.logo} alt="" className="w-4 h-4 rounded object-contain" />
                                                                    ) : (
                                                                        <Avatar sx={{ width: 20, height: 20, fontSize: 11 }}>{initial}</Avatar>
                                                                    )}
                                                                    <span>{label}</span>
                                                                    {option.field && <span className="text-[10px] text-light-500 dark:text-dark-400">({option.field})</span>}
                                                                </span>
                                                            }
                                                            size="small"
                                                            {...getTagProps({ index })}
                                                            onDelete={(e) => {
                                                                e.stopPropagation();
                                                                const newCompanies = (form.company || []).filter((c: any) => (c._id || c.id) !== companyId);
                                                                setForm({ ...form, company: newCompanies });
                                                            }}
                                                        />
                                                    );
                                                })
                                            }
                                        />

                                        {(form.company || []).length > 0 && (
                                            <div className="mt-3 space-y-2">
                                                <p className="text-xs font-medium text-light-700 dark:text-dark-300">{tr("selected_companies_visibility", "Selected Companies Visibility")}</p>
                                                {(form.company || []).map((comp: any, idx: number) => {
                                                    const companyId = comp._id || comp.id || comp.companyId;
                                                    const label = getCompanyLabel(comp);
                                                    const isHidden = comp.isHidden === true;
                                                    return (
                                                        <div key={companyId || idx} className="flex items-center gap-3 p-3 bg-light-50 dark:bg-dark-800 rounded-xl border border-light-200 dark:border-dark-700 transition-all hover:border-light-300 dark:hover:border-dark-600">
                                                            {comp.logo ? (
                                                                <img src={comp.logo} alt="" className="w-8 h-8 rounded-lg object-contain bg-white dark:bg-dark-700 p-1" />
                                                            ) : (
                                                                <div className="w-8 h-8 rounded-lg bg-light-100 dark:bg-dark-700 flex items-center justify-center">
                                                                    <Avatar sx={{ width: 24, height: 24, fontSize: 12 }}>{label?.charAt(0)?.toUpperCase() || "?"}</Avatar>
                                                                </div>
                                                            )}
                                                            <div className="flex-1 min-w-0">
                                                                <span className="text-sm font-medium text-light-900 dark:text-dark-50 truncate block">{label}</span>
                                                                {comp.field && <span className="text-xs text-light-500 dark:text-dark-400">{comp.field}</span>}
                                                            </div>
                                                            <label className="flex items-center gap-2 cursor-pointer shrink-0">
                                                                <span className="relative">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={isHidden}
                                                                        onChange={() => {
                                                                            const newCompanies = (form.company || []).map((c: any) =>
                                                                                (c._id || c.id || c.companyId) === companyId ? { ...c, isHidden: !isHidden } : c
                                                                            );
                                                                            setForm({ ...form, company: newCompanies });
                                                                        }}
                                                                        className="peer sr-only"
                                                                    />
                                                                    <span className={`inline-block w-10 h-6 rounded-full transition-all duration-200 ease-in-out ${
                                                                        isHidden
                                                                            ? 'bg-red-500 border-red-500'
                                                                            : 'bg-light-200 dark:bg-dark-600 border-light-300 dark:border-dark-500'
                                                                    } border-2`}>
                                                                        <span className={`inline-block w-4 h-4 rounded-full bg-white shadow-md transform transition-transform duration-200 ease-in-out ${
                                                                            isHidden ? 'translate-x-5' : 'translate-x-0'
                                                                        }`} />
                                                                    </span>
                                                                </span>
                                                                <span className={`text-sm font-medium transition-colors duration-200 ${isHidden ? 'text-red-600 dark:text-red-400' : 'text-light-700 dark:text-dark-300'}`}>
                                                                    {tr("company_is_hidden_label", "Hidden")}
                                                                </span>
                                                            </label>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}

                                        <div className="mt-4 border-t border-light-200 dark:border-dark-700 pt-4">
                                            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.08em] text-light-500 dark:text-dark-400">
                                                {tr("or_create_company", "Or create a new company")}
                                            </p>
                                            <div className="grid gap-3 sm:grid-cols-2">
                                                <div>
                                                    <input
                                                        type="text"
                                                        value={newCompanyEn}
                                                        onChange={(e) => setNewCompanyEn(e.target.value)}
                                                        className="input w-full"
                                                        placeholder={tr("company_name_en", "Company name (EN)...")}
                                                    />
                                                    <div className="mt-1">
                                                        <TranslateButton onClick={companyEnToAr.translate} isTranslating={companyEnToAr.isTranslating} disabled={!newCompanyEn.trim()} />
                                                    </div>
                                                </div>
                                                <div>
                                                    <input
                                                        type="text"
                                                        dir="rtl"
                                                        value={newCompanyAr}
                                                        onChange={(e) => setNewCompanyAr(e.target.value)}
                                                        className="input w-full"
                                                        placeholder={tr("company_name_ar", "Company name (AR)...")}
                                                    />
                                                    <div className="mt-1">
                                                        <TranslateButton onClick={companyArToEn.translate} isTranslating={companyArToEn.isTranslating} disabled={!newCompanyAr.trim()} label="Translate" />
                                                    </div>
                                                </div>
                                                <input
                                                    type="text"
                                                    value={newCompanyField}
                                                    onChange={(e) => setNewCompanyField(e.target.value)}
                                                    className="input w-full"
                                                    placeholder={tr("company_field", "Field (e.g. Production)...")}
                                                />
                                                <input
                                                    type="text"
                                                    dir="rtl"
                                                    value={newCompanyFieldAr}
                                                    onChange={(e) => setNewCompanyFieldAr(e.target.value)}
                                                    className="input w-full"
                                                    placeholder={tr("project_company_field_ar", "Field (Arabic)...")}
                                                />
                                                <div className="mb-2">
                                                    <label className="block mb-1.5 text-sm font-medium text-light-700 dark:text-dark-300">
                                                        {tr("company_kind", "Type")}
                                                    </label>
                                                    <div className="inline-flex rounded-xl border border-light-200 bg-light-100 p-1 dark:border-dark-700 dark:bg-dark-700">
                                                        {(["brand", "person"] as const).map((kind) => (
                                                            <button
                                                                key={kind}
                                                                type="button"
                                                                onClick={() => setNewCompanyKind(kind)}
                                                                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                                                                    newCompanyKind === kind
                                                                        ? "bg-white text-light-900 shadow-sm dark:bg-dark-800 dark:text-dark-50"
                                                                        : "text-light-500 hover:text-light-800 dark:text-dark-400 dark:hover:text-dark-100"
                                                                }`}
                                                            >
                                                                {kind === "brand" ? <Building2 size={14} /> : <UserRound size={14} />}
                                                                {tr(kind === "brand" ? "company_kind_brand" : "company_kind_person", kind === "brand" ? "Brand" : "Person")}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <input
                                                        type="file"
                                                        accept="image/*"
                                                        onChange={handleCompanyLogoSelect}
                                                        className="input w-full flex-1"
                                                    />
                                                    {newCompanyLogo && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setNewCompanyLogo("")}
                                                            className="btn-ghost text-xs shrink-0"
                                                        >
                                                            <X size={14} />
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="mt-3 flex items-center gap-3">
                                                {newCompanyLogo && (
                                                    <img
                                                        src={newCompanyLogo}
                                                        alt={tr("company_logo_alt", "Company logo")}
                                                        className="h-10 w-10 rounded-lg border border-light-200 object-cover dark:border-dark-700"
                                                    />
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={handleAddCompany}
                                                    disabled={createCompanyMutation.isPending}
                                                    className="btn-secondary flex items-center gap-2 disabled:opacity-50"
                                                >
                                                    {createCompanyMutation.isPending ? (
                                                        <Loader2 size={14} className="animate-spin" />
                                                    ) : (
                                                        <Plus size={14} />
                                                    )}
                                                    {tr("add_company", "Add Company")}
                                                </button>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-3">
                                        <input
                                            type="checkbox"
                                            name="hideClientName"
                                            id="hideClientName"
                                            checked={!!form.hideClientName}
                                            onChange={handleChange}
                                            className="w-4 h-4 rounded border-light-300 dark:border-dark-600 text-light-500 dark:text-secdark-500 focus:ring-light-500 dark:focus:ring-secdark-500"
                                        />
                                        <label htmlFor="hideClientName" className="text-sm text-light-700 dark:text-dark-300">
                                            {tr("hide_client_name", "Hide Client Name")}
                                        </label>
                                    </div>

                                    <div>
                                        <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">{tr("tags_label", "Tags")}</label>
                                        <p className="text-xs text-light-400 dark:text-dark-500 mt-1">{tr("tags_hint", "Keywords related to the project that make it easier to search")}</p>
                                        <div className="flex flex-wrap gap-2 mb-2">
                                            {(form.tagsEn || []).map((tag: string, idx: number) => (
                                                <span key={`en-${tag}-${idx}`} className="inline-flex items-center gap-1 px-2 py-1 bg-light-100 dark:bg-dark-800 text-light-700 dark:text-dark-300 rounded-md text-sm">
                                                    #{tag}
                                                    <button type="button" onClick={() => handleRemoveTag(idx)}>
                                                        <X className="w-3 h-3" />
                                                    </button>
                                                </span>
                                            ))}
                                            {(form.tagsAr || []).map((tag: string, idx: number) => (
                                                <span key={`ar-${tag}-${idx}`} className="inline-flex items-center gap-1 px-2 py-1 bg-light-100 dark:bg-dark-800 text-light-700 dark:text-dark-300 rounded-md text-sm" dir="rtl">
                                                    #{tag}
                                                    <button type="button" onClick={() => handleRemoveTagAr(idx)}>
                                                        <X className="w-3 h-3" />
                                                    </button>
                                                </span>
                                            ))}
                                        </div>
                                        {/* <Autocomplete
                                            key={tagAutocompleteKey}
                                            options={existingTags}
                                            getOptionLabel={(opt) => opt.ar ? `${opt.en} / ${opt.ar}` : opt.en}
                                            isOptionEqualToValue={(opt, val) => opt.en === val.en}
                                            value={null}
                                            onChange={(_e, val) => {
                                                if (val) {
                                                    handleSelectExistingTag(val.en);
                                                    setTagAutocompleteKey((k) => k + 1);
                                                }
                                            }}
                                            renderInput={(params) => (
                                                <TextField {...params} placeholder={tr("select_existing_tag", "Search existing tags...")} size="small" />
                                            )}
                                            sx={taxonomyAutocompleteSx}
                                            slotProps={taxonomyAutocompleteSlotProps}
                                            size="small"
                                            className="mb-2"
                                        /> */}
                                        <div className="space-y-2">
                                            <div className="flex gap-2 items-center">
                                                <input
                                                    type="text"
                                                    value={newTag}
                                                    onChange={(e) => setNewTag(e.target.value)}
                                                    onKeyPress={(e) => e.key === "Enter" && (e.preventDefault(), handleAddTag())}
                                                    data-enter-add
                                                    className="input w-full"
                                                    placeholder={tr("add_tag_hint", "en1,en2,en3...")}
                                                />
                                                <TranslateButton onClick={tagEnToAr.translate} isTranslating={tagEnToAr.isTranslating} disabled={!newTag.trim()} />
                                            </div>
                                            <div className="flex gap-2 items-center">
                                                <input
                                                    type="text"
                                                    dir="rtl"
                                                    value={newTagAr}
                                                    onChange={(e) => setNewTagAr(e.target.value)}
                                                    onKeyPress={(e) => e.key === "Enter" && (e.preventDefault(), handleAddTag())}
                                                    data-enter-add
                                                    className="input w-full"
                                                    placeholder={tr("add_tag_ar_hint", "ar1,ar2,ar3...")}
                                                />
                                                <TranslateButton onClick={tagArToEn.translate} isTranslating={tagArToEn.isTranslating} disabled={!newTagAr.trim()} label="Translate" />
                                            </div>
                                            {validationErrors.tags && (
                                                <p className="text-xs text-danger-500">{validationErrors.tags}</p>
                                            )}
                                            <button type="button" onClick={handleAddTag} className="btn-secondary">{tr("add", "Add")}</button>
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">{tr("project_types", "Project Types")}</label>
                                        <p className="text-xs text-light-400 dark:text-dark-500 mt-1">{tr("types_hint", "The technical terms that describe the work done in the project")}</p>
                                        <div className="flex flex-wrap gap-2 mb-2">
                                            {form.types.map((type: any, idx: number) => {
                                                const typeName = type?.name;
                                                const typeEn = typeName && typeof typeName === "object" ? typeName.en : (type?.en || getOptionLabel(type));
                                                const typeAr = typeName && typeof typeName === "object" ? typeName.ar : (type?.ar || "");
                                                return (
                                                    <span key={getOptionValue(type) || `${typeEn}-${idx}`} className="inline-flex items-center gap-1 px-2 py-1 bg-light-100 dark:bg-dark-800 text-light-700 dark:text-dark-300 rounded-md text-sm">
                                                        {typeEn}{typeAr ? ` / ${typeAr}` : ""}
                                                        <button type="button" onClick={() => handleRemoveType(type)} className="hover:text-light-500 dark:hover:text-secdark-500">
                                                            <X className="w-3 h-3" />
                                                        </button>
                                                    </span>
                                                );
                                            })}
                                        </div>
                                        <Autocomplete
                                            key={typeAutocompleteKey}
                                            options={projectTypes}
                                            getOptionLabel={(opt) => {
                                                const name = (opt as any)?.name;
                                                if (name && typeof name === "object") {
                                                    const en = name.en || "";
                                                    const ar = name.ar || "";
                                                    if (en && ar) return `${en} / ${ar}`;
                                                    return en || ar;
                                                }
                                                return getOptionLabel(opt);
                                            }}
                                            isOptionEqualToValue={(opt, val) => getOptionValue(opt) === getOptionValue(val)}
                                            value={null}
                                            onChange={(_e, val) => {
                                                if (val) {
                                                    handleSelectExistingType(String(projectTypes.indexOf(val)));
                                                    setTypeAutocompleteKey((k) => k + 1);
                                                }
                                            }}
                                            renderOption={(props, option) => {
                                                const name = (option as any)?.name;
                                                const en = name && typeof name === "object" ? name.en || "" : getOptionLabel(option);
                                                const ar = name && typeof name === "object" ? name.ar || "" : "";
                                                return (
                                                    <li {...props} key={option._id || en}>
                                                        {en}{ar ? ` / ${ar}` : ""}
                                                    </li>
                                                );
                                            }}
                                            renderInput={(params) => (
                                                <TextField {...params} placeholder={tr("select_existing_type", "Search existing types...")} size="small" />
                                            )}
                                            sx={taxonomyAutocompleteSx}
                                            slotProps={taxonomyAutocompleteSlotProps}
                                            size="small"
                                            className="mb-2"
                                        />
                                        <div className="space-y-2">
                                            <div className="flex gap-2 items-center">
                                                <input
                                                    type="text"
                                                    value={newType}
                                                    onChange={(e) => setNewType(e.target.value)}
                                                    onKeyPress={(e) => e.key === "Enter" && (e.preventDefault(), handleAddType())}
                                                    data-enter-add
                                                    className="input w-full"
                                                    placeholder={tr("add_type_hint", "en1,en2,en3...")}
                                                />
                                                <TranslateButton onClick={typeEnToAr.translate} isTranslating={typeEnToAr.isTranslating} disabled={!newType.trim()} />
                                            </div>
                                            <div className="flex gap-2 items-center">
                                                <input
                                                    type="text"
                                                    dir="rtl"
                                                    value={newTypeAr}
                                                    onChange={(e) => setNewTypeAr(e.target.value)}
                                                    onKeyPress={(e) => e.key === "Enter" && (e.preventDefault(), handleAddType())}
                                                    data-enter-add
                                                    className="input w-full"
                                                    placeholder={tr("add_type_ar_hint", "ar1,ar2,ar3...")}
                                                />
                                                <TranslateButton onClick={typeArToEn.translate} isTranslating={typeArToEn.isTranslating} disabled={!newTypeAr.trim()} label="Translate" />
                                            </div>
                                            {validationErrors.types && (
                                                <p className="text-xs text-danger-500">{validationErrors.types}</p>
                                            )}
                                            <button type="button" onClick={handleAddType} className="btn-secondary">{tr("add", "Add")}</button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Sectors Tab */}
                    {activeTab === "sectors" && (
                        <div className="space-y-6">
                            <div className="card p-6">
                                <h2 className="text-lg font-semibold text-light-900 dark:text-dark-50 mb-4">{tr("sectors_tab", "Sectors")}</h2>
                                <div className="space-y-6">
                                    <div>
                                        <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">
                                            {tr("categories_label", "Sectors")}
                                        </label>
                                        <p className="text-xs text-light-400 dark:text-dark-500 mt-1">{tr("categories_hint", "The field or industry that the project or client belongs to")}</p>
                                        <Autocomplete
                                            key={catAutocompleteKey}
                                            options={projectCategories}
                                            getOptionLabel={(opt) => {
                                                const label = getOptionLabel(opt);
                                                const name = opt?.name;
                                                const ar = name && typeof name === "object" ? (name as any).ar : undefined;
                                                return ar ? `${label} / ${ar}` : label;
                                            }}
                                            isOptionEqualToValue={(opt, val) => getOptionValue(opt) === getOptionValue(val)}
                                            value={null}
                                            onChange={(_e, val) => {
                                                if (val) {
                                                    handleSelectExistingCategory(String(projectCategories.indexOf(val)));
                                                    setCatAutocompleteKey((k) => k + 1);
                                                }
                                            }}
                                            renderInput={(params) => (
                                                <TextField {...params} placeholder={tr("select_existing_category", "Search existing sectors...")} size="small" />
                                            )}
                                            sx={taxonomyAutocompleteSx}
                                            slotProps={taxonomyAutocompleteSlotProps}
                                            size="small"
                                            className="mb-2"
                                        />
                                        <div className="space-y-2">
                                            <div className="flex gap-2 items-center">
                                                <input
                                                    type="text"
                                                    value={newCategory}
                                                    onChange={(e) => setNewCategory(e.target.value)}
                                                    onKeyPress={(e) => e.key === "Enter" && (e.preventDefault(), handleAddCategory())}
                                                    data-enter-add
                                                    className="input w-full"
                                                    placeholder={tr("add_category_hint", "en1,en2,en3...")}
                                                />
                                                <TranslateButton onClick={catEnToAr.translate} isTranslating={catEnToAr.isTranslating} disabled={!newCategory.trim()} />
                                            </div>
                                            <div className="flex gap-2 items-center">
                                                <input
                                                    type="text"
                                                    dir="rtl"
                                                    value={newCategoryAr}
                                                    onChange={(e) => setNewCategoryAr(e.target.value)}
                                                    onKeyPress={(e) => e.key === "Enter" && (e.preventDefault(), handleAddCategory())}
                                                    data-enter-add
                                                    className="input w-full"
                                                    placeholder={tr("add_category_ar_hint", "ar1,ar2,ar3...")}
                                                />
                                                <TranslateButton onClick={catArToEn.translate} isTranslating={catArToEn.isTranslating} disabled={!newCategoryAr.trim()} label="Translate" />
                                            </div>
                                            {validationErrors.categories && (
                                                <p className="text-xs text-danger-500">{validationErrors.categories}</p>
                                            )}
                                            <button type="button" onClick={handleAddCategory} className="btn-secondary">{tr("add", "Add")}</button>
                                        </div>
                                    </div>

                                    {form.categories.length > 0 && (
                                        <div className="border-t border-light-200 dark:border-dark-700 pt-4">
                                            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-light-500 dark:text-dark-400 mb-3">{tr("add_subsector_by_category", "Add Sub Sector by Category")}</p>
                                            <div className="space-y-4">
                                                {form.categories.map((cat: any, catIdx: number) => {
                                                    const catId = getOptionValue(cat) || `cat-${catIdx}`;
                                                    const isExpanded = !collapsedCategories.has(catId);
                                                    const availableSubcats = projectSubcategories.filter((s: any) => {
                                                        return s.parentCategory === catId;
                                                    });
                                                    return (
                                                        <div key={catId} className="rounded-xl border border-light-200/80 dark:border-dark-700/80 overflow-hidden">
                                                            <div
                                                                role="button"
                                                                tabIndex={0}
                                                                onClick={() => setCollapsedCategories(prev => {
                                                                    const next = new Set(prev);
                                                                    if (next.has(catId)) next.delete(catId); else next.add(catId);
                                                                    return next;
                                                                })}
                                                                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setCollapsedCategories(prev => { const next = new Set(prev); if (next.has(catId)) next.delete(catId); else next.add(catId); return next; }); } }}
                                                                className="w-full flex items-center justify-between px-4 py-3 bg-light-50/80 dark:bg-dark-800/60 hover:bg-light-100 dark:hover:bg-dark-800 transition-colors cursor-pointer"
                                                            >
                                                                <div className="flex items-center gap-2">
                                                                    <span className="text-sm font-semibold text-light-900 dark:text-dark-50">
                                                                        #{getOptionLabel(cat)}
                                                                        {cat && typeof cat === "object" && (cat.ar || (cat.name && typeof cat.name === "object" && (cat.name as any).ar)) && (cat.ar || (cat.name && typeof cat.name === "object" && (cat.name as any).ar) || "").trim() ? (
                                                                            <span className="opacity-70"> / #{cat.ar || (cat.name && typeof cat.name === "object" ? (cat.name as any).ar : "")}</span>
                                                                        ) : null}
                                                                    </span>
                                                                    <button type="button" onClick={(e) => { e.stopPropagation(); handleRemoveCategory(cat); }} className="text-light-400 hover:text-danger-500 dark:text-dark-500 dark:hover:text-danger-400">
                                                                        <X className="w-3.5 h-3.5" />
                                                                    </button>
                                                                </div>
                                                                <svg className={`w-4 h-4 text-light-400 dark:text-dark-500 transition-transform ${isExpanded ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                                                            </div>
                                                            {isExpanded && (
                                                                <div className="px-4 py-3 space-y-3 bg-white dark:bg-dark-900/40">
                                                                    {(() => {
                                                                        const selectedSubcats = form.subcategories.filter((s: any) => {
                                                                            const sid = getOptionValue(s);
                                                                            const full = projectSubcategories.find((ps: any) => (ps._id || ps.id) === sid);
                                                                            return full && full.parentCategory === catId;
                                                                        });
                                                                        return selectedSubcats.length > 0 ? (
                                                                            <div className="flex flex-wrap gap-2">
                                                                                {selectedSubcats.map((sub: any, subIdx: number) => (
                                                                                    <span key={getOptionValue(sub) || `${subIdx}`} className="inline-flex items-center gap-1 px-2 py-1 bg-light-100 dark:bg-dark-800 text-light-700 dark:text-dark-300 rounded-md text-sm">
                                                                                        #{getOptionLabel(sub)}
                                                                                        {sub && typeof sub === "object" && (sub.ar || (sub.name && typeof sub.name === "object" && (sub.name as any).ar)) && (sub.ar || (sub.name && typeof sub.name === "object" && (sub.name as any).ar) || "").trim() ? (
                                                                                            <span className="opacity-70"> / #{sub.ar || (sub.name && typeof sub.name === "object" ? (sub.name as any).ar : "")}</span>
                                                                                        ) : null}
                                                                                        <button type="button" onClick={() => handleRemoveSubcategory(sub)} className="hover:text-light-500 dark:hover:text-secdark-500">
                                                                                            <X className="w-3 h-3" />
                                                                                        </button>
                                                                                    </span>
                                                                                ))}
                                                                            </div>
                                                                        ) : null;
                                                                    })()}
                                                                    <Autocomplete
                                                                        key={subcatKeysByParent[catId] || 0}
                                                                        options={availableSubcats}
                                                                        getOptionLabel={(opt) => {
                                                                            const label = getOptionLabel(opt);
                                                                            const name = opt?.name;
                                                                            const ar = name && typeof name === "object" ? (name as any).ar : undefined;
                                                                            return ar ? `${label} / ${ar}` : label;
                                                                        }}
                                                                        isOptionEqualToValue={(opt, val) => getOptionValue(opt) === getOptionValue(val)}
                                                                        value={null}
                                                                        onChange={(_e, val) => {
                                                                            if (val && !form.subcategories.some((cs: any) => getOptionValue(cs) === getOptionValue(val))) {
                                                                                handleSelectExistingSubcategory(String(projectSubcategories.indexOf(val)));
                                                                                setSubcatKeysByParent(prev => ({ ...prev, [catId]: (prev[catId] || 0) + 1 }));
                                                                            }
                                                                        }}
                                                                        renderOption={(props, option) => {
                                                                            const isSelected = form.subcategories.some((cs: any) => getOptionValue(cs) === getOptionValue(option));
                                                                            return (
                                                                                <li {...props} key={getOptionValue(option)}>
                                                                                    <div className="flex items-center justify-between w-full">
                                                                                        <span>{getOptionLabel(option)}{option && typeof option === "object" && ((option as any).ar || (option.name && typeof option.name === "object" && (option.name as any).ar)) ? ` / ${(option as any).ar || (option.name && typeof option.name === "object" ? (option.name as any).ar : "")}` : ""}</span>
                                                                                        {isSelected && <Check className="w-4 h-4 text-primary-500 ml-2" />}
                                                                                    </div>
                                                                                </li>
                                                                            );
                                                                        }}
                                                                        renderInput={(params) => (
                                                                            <TextField {...params} placeholder={tr("select_existing_subcategory", "Search existing sub sectors...")} size="small" />
                                                                        )}
                                                                        sx={taxonomyAutocompleteSx}
                                                                        slotProps={taxonomyAutocompleteSlotProps}
                                                                        size="small"
                                                                    />
                                                                    <div className="space-y-2">
                                                                        <div className="flex gap-2 items-center">
                                                                            <input
                                                                                type="text"
                                                                                value={newSubcategory[catId] || ""}
                                                                                onChange={(e) => setNewSubcategory((prev) => ({ ...prev, [catId]: e.target.value }))}
                                                                                onKeyPress={(e) => e.key === "Enter" && (e.preventDefault(), handleAddSubcategory(catId))}
                                                                                data-enter-add
                                                                                className="input w-full"
                                                                                placeholder={tr("add_subsector_hint", "New sub sector (EN)...")}
                                                                            />
                                                                        </div>
                                                                        <div className="flex gap-2 items-center">
                                                                            <input
                                                                                type="text"
                                                                                dir="rtl"
                                                                                value={newSubcategoryAr[catId] || ""}
                                                                                onChange={(e) => setNewSubcategoryAr((prev) => ({ ...prev, [catId]: e.target.value }))}
                                                                                onKeyPress={(e) => e.key === "Enter" && (e.preventDefault(), handleAddSubcategory(catId))}
                                                                                data-enter-add
                                                                                className="input w-full"
                                                                                placeholder={tr("add_subsector_ar_hint", "اسم الفئة الفرعية (AR)...")}
                                                                            />
                                                                        </div>
                                                                        {validationErrors.subcategories && (
                                                                            <p className="text-xs text-danger-500">{validationErrors.subcategories}</p>
                                                                        )}
                                                                        <button type="button" onClick={() => handleAddSubcategory(catId)} disabled={createSubcategoryMutation.isPending} className="w-full py-3 rounded-xl bg-red-500 hover:bg-red-600 text-white font-semibold text-sm transition-colors disabled:opacity-50">
                                                                            {createSubcategoryMutation.isPending ? <Loader2 size={16} className="animate-spin inline mr-2" /> : <Plus size={16} className="inline mr-2" />}
                                                                            {tr("add_subsector", "Add Sub Sector")}
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Materials Tab */}
                    {activeTab === "materials" && (
                        <div className="space-y-6">
                            <div className="card p-6">
                                <div className="flex justify-between items-center mb-4">
                                    <h2 className="text-lg font-semibold text-light-900 dark:text-dark-50">{tr("materials_and_media", "Materials & Media")}</h2>
                                    <div className="flex items-center gap-2">
                                        <button type="button" onClick={() => setShowImportModal(true)} className="btn-secondary inline-flex items-center gap-2">
                                            <Layers className="w-4 h-4" />
                                            Import from other project
                                        </button>
                                        <button type="button" onClick={handleAddMaterial} className="btn-primary inline-flex items-center gap-2">
                                            <Plus className="w-4 h-4" />
                                            {tr("add_material", "Add Material")}
                                        </button>
                                    </div>
                                </div>

                                <DndContext sensors={photoSensors} collisionDetection={materialsCollisionDetection}
                                    onDragStart={(event) => {
                                        const { active } = event;
                                        const activeId = String(active.id);
                                        if (activeId.startsWith("mat-group-")) return;
                                        const data = active.data.current as any;
                                        if (!data) return;
                                        crossGroupDragTargetRef.current = null;
                                        draggedItemIdRef.current = String(active.id);
                                        setActiveDragItem({ id: String(active.id), url: data.url, isVideo: data.isVideo, thumbnail: data.thumbnail, label: data.label });
                                    }}
                                    onDragOver={(event) => {
                                        const { active, over } = event;
                                        const activeId = String(active.id);
                                        const overId = over ? String(over.id) : "";
                                        if (activeId.startsWith("mat-group-") || overId.startsWith("mat-group-")) return;
                                        const activeMatch = activeId.match(/^group-(\d+)-item-(\d+)$/);
                                        if (!activeMatch) {
                                            if (crossGroupDragTargetRef.current !== null) {
                                                clearDropIndicators();
                                                crossGroupDragTargetRef.current = null;
                                            }
                                            return;
                                        }
                                        const fromGroupIdx = parseInt(activeMatch[1]);
                                        let next: { toGroupIdx: number; toItemIdx: number } | null = null;
                                        const overItemMatch = overId.match(/^group-(\d+)-item-(\d+)$/);
                                        if (overItemMatch) {
                                            const toGroupIdx = parseInt(overItemMatch[1]);
                                            const toItemIdx = parseInt(overItemMatch[2]);
                                            if (fromGroupIdx !== toGroupIdx) {
                                                next = { toGroupIdx, toItemIdx };
                                            }
                                        } else {
                                            const overGroupMatch = overId.match(/^group-(\d+)$/);
                                            if (overGroupMatch) {
                                                const toGroupIdx = parseInt(overGroupMatch[1]);
                                                if (fromGroupIdx !== toGroupIdx) {
                                                    const toMaterial = form.materials[toGroupIdx];
                                                    if (toMaterial) {
                                                        const isToVideo = toMaterial.type === "video" || (toMaterial.type === "bulk" && isVideoBulkType(toMaterial));
                                                        const toItems = isToVideo ? buildVideoItems(toMaterial) : buildPhotoItems(toMaterial);
                                                        next = { toGroupIdx, toItemIdx: toItems.length };
                                                    }
                                                }
                                            }
                                        }
                                        const prev = crossGroupDragTargetRef.current;
                                        const changed = (next === null) !== (prev === null) || (next !== null && prev !== null && (next.toGroupIdx !== prev.toGroupIdx || next.toItemIdx !== prev.toItemIdx));
                                        if (changed) {
                                            clearDropIndicators();
                                            crossGroupDragTargetRef.current = next;
                                            if (next) {
                                                applyDropIndicator(next.toGroupIdx, next.toItemIdx);
                                            }
                                        }
                                    }}
                                    onDragEnd={(event) => { crossGroupDragTargetRef.current = null; draggedItemIdRef.current = null; setActiveDragItem(null); handleFlatDragEnd(event); requestAnimationFrame(() => clearDropIndicators()); }}
                                >
                                    <DragOverlay dropAnimation={null}>
                                        {activeDragItem ? (
                                            <div className="shrink-0 w-24 h-24 rounded-lg overflow-hidden border-2 border-primary-400 shadow-2xl opacity-90 pointer-events-none">
                                                {activeDragItem.isVideo ? (
                                                    activeDragItem.thumbnail ? (
                                                        <img src={activeDragItem.thumbnail} alt={activeDragItem.label} className="w-full h-full object-cover" />
                                                    ) : (
                                                        <video src={activeDragItem.url} className="w-full h-full object-cover" muted preload="metadata" />
                                                    )
                                                ) : (
                                                    <img src={activeDragItem.url} alt={activeDragItem.label} className="w-full h-full object-cover" />
                                                )}
                                                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                                                <div className="absolute bottom-0 left-0 right-0 p-1.5">
                                                    <div className="text-[10px] text-white font-medium truncate drop-shadow">{activeDragItem.label}</div>
                                                </div>
                                            </div>
                                        ) : null}
                                    </DragOverlay>
                                    <SortableContext items={form.materials.map((_: Material, i: number) => `mat-group-${i}`)} strategy={verticalListSortingStrategy}>
                                    <div className="space-y-4">
                                        {form.materials.map((material: Material, idx: number) => {
                                            const isVideo = material.type === "video" || (material.type === "bulk" && isVideoBulkType(material));
                                            const isPhoto = !isVideo && isPhotoMaterialType(material.type);
                                            const isBa = material.type === "before_after";
                                            const isText = material.type === "text";
                                            const isHtml = material.type === "html";

                                            let items: { id: string; url: string; isVideo: boolean; thumbnail?: string; label: string }[] = [];

                                            if (isPhoto) {
                                                items = buildPhotoItems(material).map((it, i) => ({
                                                    id: `group-${idx}-item-${i}`,
                                                    url: it.url,
                                                    isVideo: false,
                                                    label: it.originalName || `Photo ${i + 1}`,
                                                }));
                                            } else if (isVideo) {
                                                items = buildVideoItems(material).map((it, i) => ({
                                                    id: `group-${idx}-item-${i}`,
                                                    url: it.url,
                                                    isVideo: true,
                                                    thumbnail: typeof it.thumbnail === "string" ? it.thumbnail : (it.thumbnail && typeof it.thumbnail === "object" ? (it.thumbnail as any).url : undefined),
                                                    label: it.originalName || `Video ${i + 1}`,
                                                }));
                                            }

                                            const otherGroups = form.materials
                                                .map((m: Material, gIdx: number) => ({ material: m, gIdx }))
                                                .filter(({ material: mat, gIdx }: { material: Material; gIdx: number }) => gIdx !== idx && ((isPhoto && isPhotoMaterialType(mat.type)) || (isVideo && (mat.type === "video" || (mat.type === "bulk" && isVideoBulkType(mat))))));

                                            return (
                                                <SortableMaterialGroup key={material._id || `mat-${idx}`} id={`mat-group-${idx}`}>
                                                {({ listeners, attributes }) => (
                                                <div className="border border-light-200 dark:border-dark-700 rounded-xl overflow-hidden">
                                                    <div className="flex items-center justify-between px-4 py-3 bg-light-50 dark:bg-dark-800/50 border-b border-light-200 dark:border-dark-700">
                                                        <div className="flex items-center gap-3 min-w-0">
                                                            <span {...listeners} {...attributes} className="h-7 w-7 inline-flex items-center justify-center rounded-lg border border-light-200 dark:border-dark-700 bg-white/70 dark:bg-dark-900/50 text-light-500 dark:text-dark-400 cursor-grab active:cursor-grabbing" title={tr("drag_to_reorder", "Drag to reorder")}>
                                                                <GripVertical className="w-3.5 h-3.5" />
                                                            </span>
                                                            {isPhoto && <ImageIcon className="w-4 h-4 text-light-500 shrink-0" />}
                                                            {isVideo && <Video className="w-4 h-4 text-light-500 shrink-0" />}
                                                            {isBa && <Camera className="w-4 h-4 text-light-500 shrink-0" />}
                                                            {isText && <FileText className="w-4 h-4 text-light-500 shrink-0" />}
                                                            {isHtml && <Code className="w-4 h-4 text-light-500 shrink-0" />}
                                                            <span className="text-sm font-semibold text-light-900 dark:text-dark-50">
                                                                {localizedToString(material.caption) || `${material.type.toUpperCase()} #${material.order}`}
                                                            </span>
                                                            <span className="text-xs text-light-500 dark:text-dark-400">
                                                                {items.length > 0 && `${items.length} ${items.length === 1 ? "item" : "items"}`}
                                                            </span>
                                                        </div>
                                                        <div className="flex items-center gap-1.5 shrink-0">
                                                            <button type="button" onClick={() => handleEditMaterial(material, idx)} className="p-1.5 rounded-lg hover:bg-light-100 dark:hover:bg-dark-700 text-light-600 dark:text-dark-400 transition-colors" title={tr("edit", "Edit")}>
                                                                <Edit className="w-4 h-4" />
                                                            </button>
                                                            <button type="button" onClick={() => handleDeleteMaterial(material._id, idx)} className="p-1.5 rounded-lg hover:bg-danger-50 dark:hover:bg-danger-950/30 text-danger-500 transition-colors" title={tr("delete", "Delete")}>
                                                                <Trash2 className="w-4 h-4" />
                                                            </button>
                                                        </div>
                                                    </div>

                                                    <DroppableGroupContent groupId={`group-${idx}`} className="p-3">
                                                        {isBa ? (
                                                            <div className="flex gap-4">
                                                                {material.before?.url && (
                                                                    <div className="relative w-32 h-32 shrink-0 rounded-lg overflow-hidden border border-light-200 dark:border-dark-700">
                                                                        <img src={material.before.url} alt="Before" className="w-full h-full object-cover" />
                                                                        <div className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/60 text-[10px] text-white font-medium">Before</div>
                                                                    </div>
                                                                )}
                                                                {material.after?.url && (
                                                                    <div className="relative w-32 h-32 shrink-0 rounded-lg overflow-hidden border border-light-200 dark:border-dark-700">
                                                                        <img src={material.after.url} alt="After" className="w-full h-full object-cover" />
                                                                        <div className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/60 text-[10px] text-white font-medium">After</div>
                                                                    </div>
                                                                )}
                                                                {!material.before?.url && !material.after?.url && (
                                                                    <div className="text-xs text-light-500 dark:text-dark-400 py-4">No images uploaded yet</div>
                                                                )}
                                                            </div>
                                                        ) : isText ? (
                                                            <div className="text-xs text-light-600 dark:text-dark-300 max-h-20 overflow-auto break-words">
                                                                {localizedToString(material.textContent) || <span className="text-light-400 dark:text-dark-500 italic">No text content</span>}
                                                            </div>
                                                        ) : isHtml ? (
                                                            <div className="text-xs text-light-600 dark:text-dark-300 max-h-20 overflow-auto break-words">
                                                                {localizedToString(material.htmlContent) || <span className="text-light-400 dark:text-dark-500 italic">No HTML content</span>}
                                                            </div>
                                                        ) : items.length > 0 ? (
                                                            <SortableContext items={items.map((it) => it.id)} strategy={horizontalListSortingStrategy}>
                                                                <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin" data-group-container={idx}>
                                                                    {items.map((item) => (
                                                                        <div key={item.id} data-sortable-item>
                                                                        <DraggableItemThumb
                                                                            id={item.id}
                                                                            url={item.url}
                                                                            isVideo={item.isVideo}
                                                                            thumbnail={item.thumbnail}
                                                                            label={item.label}
                                                                            onRemove={() => handleFlatItemRemove(idx, items.indexOf(item))}
                                                                            onPreview={() => setLightboxItem({ url: item.url, label: item.label, isVideo: item.isVideo })}
                                                                            otherGroups={otherGroups.map((g: { material: Material; gIdx: number }) => ({
                                                                                label: localizedToString(g.material.caption) || `Group ${g.gIdx + 1}`,
                                                                                index: g.gIdx,
                                                                            }))}
                                                                            onMoveToGroup={(toIdx) => handleFlatItemMoveToGroup(idx, items.indexOf(item), toIdx)}
                                                                        />
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            </SortableContext>
                                                        ) : (
                                                            <div className="flex items-center justify-center h-24 text-light-400 dark:text-dark-500">
                                                                {isPhoto ? <ImageIcon className="w-8 h-8 opacity-30" /> : <Video className="w-8 h-8 opacity-30" />}
                                                            </div>
                                                        )}
                                                    </DroppableGroupContent>
                                                </div>
                                                )}
                                                </SortableMaterialGroup>
                                            );
                                        })}
                                    </div>
                                    </SortableContext>

                                    {form.materials.length === 0 && (
                                        <div className="text-center py-8 text-light-500 dark:text-dark-400">
                                            No materials yet. Click &quot;{tr("add_material", "Add Material")}&quot; to get started.
                                        </div>
                                    )}
                                </DndContext>
                            </div>
                        </div>
                    )}

                    {/* Cast Tab */}
                    {activeTab === "cast" && (
                        <div className="space-y-6">
                            <div className="card p-6">
                                <div className="flex justify-between items-center mb-4">
                                    <h2 className="text-lg font-semibold text-light-900 dark:text-dark-50">{tr("cast_and_crew", "Cast & Crew")}</h2>
                                    <div className="flex items-center gap-2">
                                            <button type="button" onClick={handleAddCast} className="btn-primary inline-flex items-center gap-2">
                                                <Plus className="w-4 h-4" />
                                                {tr("add_member", "Add Member")}
                                            </button>
                                        </div>
                                </div>

                                <div className="space-y-3">
                                    {form.cast.map((member: Cast, idx: number) => (
                                        <div
                                            key={member._id || idx}
                                            draggable
                                            onDragStart={() => handleCastDragStart(idx)}
                                            onDragOver={(e) => handleCastDragOver(e)}
                                            onDrop={() => handleCastDrop(idx)}
                                            onDragEnd={handleCastDragEnd}
                                            className={`border border-light-200 dark:border-dark-700 rounded-lg p-4 transition-all cursor-grab active:cursor-grabbing hover:shadow-md ${
                                                draggedCastIndex === idx
                                                    ? "opacity-60 ring-2 ring-light-400 dark:ring-secdark-500"
                                                    : ""
                                            }`}
                                        >
                                            <div className="flex items-start justify-between">
                                                <div className="flex items-start gap-3">
                                                    <span className="inline-flex mt-0.5 h-8 w-8 items-center justify-center rounded-lg border border-light-200 dark:border-dark-700 bg-white/70 dark:bg-dark-900/40 text-light-500 dark:text-dark-400">
                                                        <GripVertical className="w-4 h-4" />
                                                    </span>
                                                    <div>
                                                    <div className="flex items-center gap-2 mb-1">
                                                        {(() => {
                                                            const memberPhotoUrl = getCastPhotoUrl(member.photo);
                                                            if (memberPhotoUrl) {
                                                                return <img src={memberPhotoUrl} alt={member.name} className="w-8 h-8 rounded-full object-cover" />;
                                                            }
                                                            return <User className="w-4 h-4 text-light-500" />;
                                                        })()}
                                                        <span className="font-medium text-light-900 dark:text-dark-50">{member.name}</span>
                                                        {(member.title || []).length > 0 && (
                                                            <div className="flex flex-wrap gap-1">
                                                                {(member.title || []).map((t: string, tIdx: number) => (
                                                                    <span key={tIdx} className="inline-flex items-center rounded-full border border-light-200 bg-light-50 px-2 py-0.5 text-xs font-medium text-light-700 dark:border-dark-600 dark:bg-dark-800 dark:text-dark-200">{t}</span>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="mb-1">
                                                        <SocialLinkIcons links={member.socialLinks} size={14} className="!gap-1.5" />
                                                    </div>
                                                    <div className="text-xs text-light-400 dark:text-dark-500">{tr("order_label", "Order:")} {member.order}</div>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <button type="button" onClick={() => handleEditCast(member, idx)} title={tr("edit", "Edit")} aria-label={tr("edit_team_member", "Edit cast member")} className="p-2 rounded-lg hover:bg-light-100 dark:hover:bg-dark-800 text-light-600 dark:text-dark-400 transition-colors">
                                                        <Edit className="w-4 h-4" />
                                                    </button>
                                                    <button type="button" onClick={() => handleDeleteCast(idx)} title={tr("delete", "Delete")} aria-label={tr("delete_team_member", "Delete cast member")} className="p-2 rounded-lg hover:bg-danger-50 dark:hover:bg-danger-950/30 text-danger-500 transition-colors">
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                    {form.cast.length === 0 && (
                                        <div className="text-center py-8 text-light-500 dark:text-dark-400">
                                            No team members yet. Click &quot;{tr("add_member", "Add Member")}&quot; to add cast or crew.
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Main Cover Tab */}
                    {activeTab === "media" && (
                        <div className="space-y-6">
                            <div className="card p-6">
                                <h2 className="text-lg font-semibold text-light-900 dark:text-dark-50 mb-4">{tr("main_cover_image", "Main Cover Image")}</h2>
                                
                                {form.mainCover ? (
                                    <div className="space-y-4">
                                        <div className="flex items-center justify-between gap-4">
                                            <div className="flex items-center gap-3">
                                                <div className="rounded-md text-sm px-2 py-1 bg-light-100 dark:bg-dark-800 text-light-700 dark:text-dark-300">{tr("current_cover", "Current Cover")}</div>
                                                <div className="text-sm text-light-600 dark:text-dark-400">{form.mainCover.originalName}</div>
                                            </div>
                                            <div className="flex items-center gap-3">
                                                <button
                                                    type="button"
                                                    onClick={() => setCropEnabled(!cropEnabled)}
                                                    className={`btn-secondary ${cropEnabled ? "ring-2 ring-primary-500" : ""}`}
                                                >
                                                    {cropEnabled ? tr("exit_crop", "Exit Crop") : tr("enable_crop", "Enable Crop")}
                                                </button>
                                                <label className="inline-flex items-center gap-2 text-sm">
                                                </label>
                                                <div className="relative" ref={coverPickerAllRef}>
                                                    <button type="button" onClick={() => setShowCoverPicker(!showCoverPicker)} className="btn-secondary">
                                                        <ImageIcon className="w-4 h-4 inline mr-2" />{tr("import_from_materials", "Import from Materials")}
                                                    </button>
                                                    {showCoverPicker && (
                                                        <div className="absolute right-0 top-full mt-1 z-50 w-80 max-h-96 overflow-auto rounded-xl border border-light-200 dark:border-dark-700 bg-white dark:bg-dark-900 shadow-xl p-3">
                                                            <div className="text-xs font-semibold text-light-500 dark:text-dark-400 mb-2">{tr("select_photo_from_materials", "Select a photo from your materials")}</div>
                                                             {(() => {
                                                                const allPhotos: { url: string; mimeType?: string; originalName?: string; size?: number }[] = [];
                                                                form.materials.forEach((m: any) => {
                                                                    if (m.type === "video" || (m.type === "bulk" && isVideoBulkType(m))) return;
                                                                    buildPhotoItems(m).forEach((item) => {
                                                                        if (item.url) allPhotos.push(item);
                                                                    });
                                                                });
                                                                if (allPhotos.length === 0) return <div className="text-sm text-light-500 dark:text-dark-400 py-2">{tr("no_photos_available", "No photos in materials yet")}</div>;
                                                                return (
                                                                    <div className="grid grid-cols-3 gap-2">
                                                                        {allPhotos.map((item, pIdx) => (
                                                                            <button
                                                                                key={pIdx}
                                                                                type="button"
                                                                                onClick={() => handleSelectCoverFromMaterial(item)}
                                                                                className="relative aspect-square rounded-lg overflow-hidden border border-light-200 dark:border-dark-700 hover:border-primary-500 transition-colors group"
                                                                            >
                                                                                <img src={item.url} alt={item.originalName || `Photo ${pIdx + 1}`} className="w-full h-full object-cover" />
                                                                                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center">
                                                                                    <ImageIcon className="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow" />
                                                                                </div>
                                                                            </button>
                                                                        ))}
                                                                    </div>
                                                                );
                                                            })()}
                                                        </div>
                                                    )}
                                                </div>
                                                <button type="button" onClick={() => fileInputRef.current?.click()} className="btn-secondary">
                                                    <Upload className="w-4 h-4 inline mr-2" />{tr("replace", "Replace")}
                                                </button>
                                                <button type="button" onClick={handleRemoveMainCover} className="btn-danger">
                                                    <Trash2 className="w-4 h-4 inline mr-2" />{tr("remove", "Remove")}
                                                </button>
                                            </div>
                                        </div>

                                        {cropEnabled ? (
                                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
                                                <div className="col-span-2">
                                                    <div className="rounded-lg overflow-hidden border border-light-200 dark:border-dark-700 relative bg-black/5">
                                                        <img
                                                            ref={(el) => { displayImgRef.current = el; }}
                                                            src={form.mainCover.url}
                                                            alt={tr("main_cover_alt", "Main Cover")}
                                                            className="w-full h-auto max-h-[420px] object-contain block"
                                                            onLoad={(event) => {
                                                                const img = event.currentTarget;
                                                                const coverUrl = form.mainCover.url;
                                                                if (img.naturalWidth && img.naturalHeight) {
                                                                    setMainCoverMeta((prev) => prev || { width: img.naturalWidth, height: img.naturalHeight });
                                                                    if (!loadedImgRef.current) {
                                                                        loadedImgRef.current = img;
                                                                        if (coverUrl && !coverUrl.startsWith("data:") && !coverUrl.startsWith("blob:")) {
                                                                            void loadCoverImage(coverUrl)
                                                                                .then((proxiedImg) => {
                                                                                    loadedImgRef.current = proxiedImg;
                                                                                    setMainCoverMeta({ width: proxiedImg.naturalWidth, height: proxiedImg.naturalHeight });
                                                                                })
                                                                                .catch(() => { /* keep the DOM image fallback */ });
                                                                        }
                                                                    }
                                                                }
                                                                setTimeout(updateOverlayStyle, 20);
                                                            }}
                                                            onClick={(e) => handleImageClickToCenter(e)}
                                                        />
                                                        <div
                                                            style={{ ...overlayStyle, touchAction: 'none', cursor: isDragging ? 'grabbing' : 'grab' }}
                                                            className="absolute border-2 border-white/80"
                                                            onPointerDown={(e) => handleOverlayPointerDown(e)}
                                                        />
                                                    </div>
                                                    <div className="mt-3 flex items-center gap-3">
                                                        <label className="text-xs text-light-500 dark:text-dark-400">{tr("zoom_label", "Zoom")}</label>
                                                        <input type="range" min={1} max={3} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-full" />
                                                        <button type="button" onClick={() => { setZoom(1); setCropCenter({ x: 0.5, y: 0.5 }); }} className="btn-ghost">{tr("reset", "Reset")}</button>
                                                    </div>

                                                    <div className="mt-2 text-sm text-light-500 dark:text-dark-400">
                                                        {form.isHero
                                                            ? tr("crop_help_text_hero", "Drag the box on the image to position the 16:9 hero crop. Use the zoom slider to scale.")
                                                            : tr("crop_help_text", "Drag the square on the image to position the 4:5 crop. Use the zoom slider to scale.")}
                                                    </div>
                                                </div>

                                                <div className="col-span-1">
                                                    <div className={`rounded-lg border border-light-200 dark:border-dark-700 overflow-hidden w-full ${coverAspectClass} bg-white/5 flex items-center justify-center`}>
                                                        {croppedPreview ? (
                                                            <img src={croppedPreview} alt={tr("cropped_preview_alt", "Cropped preview")} className="w-full h-full object-cover" />
                                                        ) : (
                                                            <div className="text-sm text-light-500 dark:text-dark-400 p-4">
                                                                {form.isHero
                                                                    ? tr("cropped_preview_16_9", "Cropped preview (16:9)")
                                                                    : tr("cropped_preview_4_5", "Cropped preview (4:5)")}
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="mt-3 flex gap-2">
                                                        <button type="button" onClick={() => { generateCropPreview(); }} className="btn-secondary">{tr("preview", "Preview")}</button>
                                                    </div>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="space-y-4">
                                                <div className="rounded-lg overflow-hidden border border-light-200 dark:border-dark-700">
                                                    <div className={`max-w-sm mx-auto ${coverAspectClass} overflow-hidden rounded`}>
                                                        <img src={form.mainCover.croppedUrl || form.mainCover.url} alt={tr("main_cover_alt", "Main Cover")} className="w-full h-full object-cover" />
                                                    </div>
                                                </div>
                                                <div className="grid grid-cols-2 gap-4 text-sm">
                                                    <div>
                                                        <span className="text-light-500 dark:text-dark-400">{tr("file_name", "File Name:")}</span>
                                                        <span className="ml-2 text-light-900 dark:text-dark-50">{form.mainCover.originalName}</span>
                                                    </div>
                                                  
                                                    <div>
                                                        <span className="text-light-500 dark:text-dark-400">{tr("size_label", "Size:")}</span>
                                                        <span className="ml-2 text-light-900 dark:text-dark-50">{form.mainCover.size ? formatBytes(form.mainCover.size) : "N/A"}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <div className="text-center py-12 border-2 border-dashed border-light-200 dark:border-dark-700 rounded-lg">
                                        <Camera className="w-12 h-12 text-light-400 dark:text-dark-500 mx-auto mb-3" />
                                        <p className="text-light-600 dark:text-dark-400 mb-4 mr-2">{tr("no_main_cover_set", "No main cover image set")}</p>
                                        <div className="flex items-center justify-center gap-3">
                                            <button
                                                type="button"
                                                onClick={() => fileInputRef.current?.click()}
                                                className="btn-primary inline-flex items-center gap-2"
                                            >
                                                <Upload className="w-4 h-4 inline mr-2" />
                                                {tr("upload_cover_image", "Upload Cover Image")}
                                            </button>
                                            <div className="relative" ref={coverPickerAllRef}>
                                                <button
                                                    type="button"
                                                    onClick={() => setShowCoverPicker(!showCoverPicker)}
                                                    className="btn-secondary inline-flex items-center gap-2"
                                                >
                                                    <ImageIcon className="w-4 h-4" />
                                                    {tr("import_from_materials", "Import from Materials")}
                                                </button>
                                                {showCoverPicker && (
                                                    <div className="absolute left-1/2 -translate-x-1/2 top-full mt-1 z-50 w-80 max-h-96 overflow-auto rounded-xl border border-light-200 dark:border-dark-700 bg-white dark:bg-dark-900 shadow-xl p-3">
                                                        <div className="text-xs font-semibold text-light-500 dark:text-dark-400 mb-2">{tr("select_photo_from_materials", "Select a photo from your materials")}</div>
                                                         {(() => {
                                                             const allPhotos: { url: string; mimeType?: string; originalName?: string; size?: number }[] = [];
                                                             form.materials.forEach((m: any) => {
                                                                 if (m.type === "video" || (m.type === "bulk" && isVideoBulkType(m))) return;
                                                                 buildPhotoItems(m).forEach((item) => {
                                                                     if (item.url) allPhotos.push(item);
                                                                 });
                                                             });
                                                            if (allPhotos.length === 0) return <div className="text-sm text-light-500 dark:text-dark-400 py-2">{tr("no_photos_available", "No photos in materials yet")}</div>;
                                                            return (
                                                                <div className="grid grid-cols-3 gap-2">
                                                                    {allPhotos.map((item, pIdx) => (
                                                                        <button
                                                                            key={pIdx}
                                                                            type="button"
                                                                            onClick={() => handleSelectCoverFromMaterial(item)}
                                                                            className="relative aspect-square rounded-lg overflow-hidden border border-light-200 dark:border-dark-700 hover:border-primary-500 transition-colors group"
                                                                        >
                                                                            <img src={item.url} alt={item.originalName || `Photo ${pIdx + 1}`} className="w-full h-full object-cover" />
                                                                            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center">
                                                                                <ImageIcon className="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow" />
                                                                            </div>
                                                                        </button>
                                                                    ))}
                                                                </div>
                                                            );
                                                        })()}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                )}
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept="image/*"
                                    onChange={handleMainCoverUpload}
                                    className="hidden"
                                />
                            </div>
                        </div>
                    )}

                    {/* Action Buttons */}
<div className="flex items-center justify-between gap-4 pt-8 mt-8 border-t border-light-200 dark:border-dark-800">
    <Link to="/projects" className="btn-ghost">
        {tr("cancel", "Cancel")}
    </Link>
    
    <div className="flex items-center gap-3">
        {activeTab !== "media" ? (
   <button
    type="button"
    onClick={() => {
        const order: Array<"basic" | "sectors" | "materials" | "cast" | "media"> = ["basic", "sectors", "materials", "cast", "media"];
        const idx = order.indexOf(activeTab);
        const next = idx >= 0 && idx < order.length - 1 ? order[idx + 1] : "media";
        setActiveTab(next); // TypeScript now knows next is of the correct type
    }}
    className="btn-primary inline-flex items-center gap-2"
>
    <Plus className="w-4 h-4" />
    {tr("next", "Next")}
</button>
) : (
    <button
        type="button"  // Change from "submit" to "button"
        onClick={handleSubmit}  // Call handleSubmit directly
        disabled={isSaving}
        className={`inline-flex items-center gap-2 min-w-[120px] justify-center rounded-lg px-4 py-2 transition-colors ${
            isSaving
                ? "bg-light-100 dark:bg-dark-800 text-light-700 dark:text-dark-200 border border-light-200 dark:border-dark-700 cursor-not-allowed"
                : "btn-primary"
        }`}
    >
        {saveStatus === "saving" && (
            <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
        )}
        {saveStatus === "success" && <CheckCircle className="w-4 h-4" />}
        {saveStatus === "error" && <AlertCircle className="w-4 h-4" />}
        {saveStatus === "idle" && <CheckCircle className="w-4 h-4" />}
        {saveStatus === "saving" && tr("creating", "Creating...")}
        {saveStatus === "success" && tr("created", "Created!")}
        {saveStatus === "error" && tr("failed", "Failed!")}
        {saveStatus === "idle" && tr("create_project", "Create Project")}
    </button>
)}
    </div>
</div>
                </form>
            </div>

            {uploadModalOpen && (
                <div className="fixed inset-0 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" style={{ zIndex: 9999 }}>
                    <div className="bg-white dark:bg-dark-800 rounded-xl max-w-md w-full p-6">
                        <h3 className="text-lg font-semibold text-light-900 dark:text-dark-50">{tr("creating_project", "Creating project")}</h3>
                        <div className="mt-2 text-sm text-light-600 dark:text-dark-400">{uploadLabel || tr("working", "Working...")}</div>

                        <div className="mt-4 w-full bg-light-100 dark:bg-dark-700 h-3 rounded-full overflow-hidden">
                            <div className="h-3 bg-light-500 dark:bg-secdark-500 transition-all" style={{ width: `${uploadProgress}%` }} />
                        </div>

                        <div className="mt-3 flex items-center justify-between text-xs text-light-500 dark:text-dark-400">
                            <div>{uploadProgress}%</div>
                            <div>{estimatedSecondsLeft !== null ? `${formatTimeShort(estimatedSecondsLeft)} ${tr("remaining", "remaining")}` : tr("estimating", "Estimating...")}</div>
                        </div>
                    </div>
                </div>
            )}

            {/* Photo Upload Progress Overlay */}
            <UploadProgressOverlay
                open={photoUpload.open}
                progress={photoUpload.progress}
                estimatedSecondsLeft={photoUpload.estimatedSecondsLeft}
                title={photoUpload.title}
                label={photoUpload.label}
            />

            <ImportMaterialsModal
                open={showImportModal}
                onClose={() => setShowImportModal(false)}
                onImport={(imported) => {
                    setForm((prev: any) => ({
                        ...prev,
                        materials: [...prev.materials, ...imported.map((m, i) => ({ ...m, order: prev.materials.length + i + 1 }))],
                    }));
                }}
                localizedToString={localizedToString}
            />

            {/* Material Edit Modal */}
            {editingMaterial && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
                    <div className="bg-white dark:bg-dark-800 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                        <div className="sticky top-0 bg-white dark:bg-dark-800 border-b border-light-200 dark:border-dark-700 p-4 flex justify-between items-center">
                            <h3 className="text-lg font-semibold text-light-900 dark:text-dark-50">
                                {editingMaterial._id ? tr("edit_material", "Edit Material") : tr("add_material", "Add Material")}
                            </h3>
                            <button onClick={() => setEditingMaterial(null)} className="p-1 hover:bg-light-100 dark:hover:bg-dark-700 rounded">
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <div className="p-4 space-y-4">
                            <div>
                                <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">{tr("type_label", "Type")}</label>
                                <select
                                    value={editingMaterial.type}
                                    onChange={(e) => setEditingMaterial({ ...editingMaterial, type: e.target.value as any })}
                                    className="input w-full"
                                >
                                    <option value="photo">{tr("photo", "Photo")}</option>
                                    <option value="video">{tr("video", "Video")}</option>
                                    <option value="before_after">{tr("before_after", "Before/After")}</option>
                                    <option value="text">{tr("text", "Text")}</option>
                                </select>
                            </div>
                            
                            <div>
                                <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">{tr("title_en", "Title (English)")}</label>
                                <input
                                    type="text"
                                    value={editingMaterial.caption?.en || ""}
                                    onChange={(e) => setEditingMaterial({ ...editingMaterial, caption: { ...editingMaterial.caption, en: e.target.value } })}
                                    className="input w-full"
                                    placeholder={tr("optional_caption_en", "Optional caption (English)")}
                                />
                                <div className="mt-1.5">
                                    <TranslateButton onClick={matCaptionEnToAr.translate} isTranslating={matCaptionEnToAr.isTranslating} disabled={!editingMaterial?.caption?.en?.trim()} />
                                </div>
                                <label className="block mt-3 mb-2 text-sm font-medium text-light-700 dark:text-dark-300">{tr("title_ar", "Title (Arabic)")}</label>
                                <input
                                    type="text"
                                    dir="rtl"
                                    value={editingMaterial.caption?.ar || ""}
                                    onChange={(e) => setEditingMaterial({ ...editingMaterial, caption: { ...editingMaterial.caption, ar: e.target.value } })}
                                    className="input w-full"
                                    placeholder="عنوان اختياري (بالعربية)"
                                />
                                <div className="mt-1.5">
                                    <TranslateButton onClick={matCaptionArToEn.translate} isTranslating={matCaptionArToEn.isTranslating} disabled={!editingMaterial?.caption?.ar?.trim()} label="Translate" />
                                </div>
                            </div>

                            <div>
                                    <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">
                                        {tr("description_en", "Description (English)")}
                                    </label>
                                    <textarea
                                        rows={4}
                                        value={editingMaterial.description?.en || ""}
                                        onInput={(e) => { const t = e.currentTarget; t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; }}
                                        onChange={(e) =>
                                            setEditingMaterial({
                                                ...editingMaterial,
                                                description: {
                                                    ...editingMaterial.description,
                                                    en: e.target.value,
                                                },
                                            })
                                        }
                                        className="input w-full resize-none overflow-hidden min-h-[100px]"
                                        placeholder={t("material_description_en") || "Optional description (English)"}
                                    />
                                    <div className="mt-1.5">
                                        <TranslateButton onClick={matDescEnToAr.translate} isTranslating={matDescEnToAr.isTranslating} disabled={!editingMaterial?.description?.en?.trim()} />
                                    </div>
                                    <label className="block mt-3 mb-2 text-sm font-medium text-light-700 dark:text-dark-300">
                                        {tr("description_ar", "Description (Arabic)")}
                                    </label>
                                    <textarea
                                        dir="rtl"
                                        rows={4}
                                        value={editingMaterial.description?.ar || ""}
                                        onInput={(e) => { const t = e.currentTarget; t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; }}
                                        onChange={(e) =>
                                            setEditingMaterial({
                                                ...editingMaterial,
                                                description: {
                                                    ...editingMaterial.description,
                                                    ar: e.target.value,
                                                },
                                            })
                                        }
                                        className="input w-full resize-none overflow-hidden min-h-[100px]"
                                        placeholder={t("material_description_ar") || "وصف اختياري (بالعربية)"}
                                    />
                                    <div className="mt-1.5">
                                        <TranslateButton onClick={matDescArToEn.translate} isTranslating={matDescArToEn.isTranslating} disabled={!editingMaterial?.description?.ar?.trim()} label="Translate" />
                                    </div>
                                </div>

                            {(editingMaterial.type === "photo" || editingMaterial.type === "video" || editingMaterial.type === "bulk") && (
                                <>
                                    <div>
                                        <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">
                                            {editingMaterial.type === "photo" ? tr("upload_photos", "Upload photos") : tr("upload_file", "Upload file")}
                                        </label>
                                        <input
                                            type="file"
                                            accept={editingMaterial.type === "photo" ? "image/*" : "video/*"}
                                            multiple={editingMaterial.type === "photo" || editingMaterial.type === "video" || editingMaterial.type === "bulk"}
                                            onChange={handleMaterialFileUpload}
                                            className="input w-full"
                                        />
                                    </div>

                                    {editingMaterial.type === "photo" && (() => {
                                        const groupedPhotoItems = buildPhotoItems(editingMaterial);
                                        if (groupedPhotoItems.length === 0) return null;

                                        const otherPhotoGroups = form.materials
                                            .map((m: Material, idx: number) => ({ material: m, idx }))
                                            .filter(({ material: m, idx: i }: { material: Material; idx: number }) => i !== editingMaterialIndex && isPhotoMaterialType(m.type));

                                        return (
                                            <div className="mt-3">
                                                <div className="text-xs text-light-500 dark:text-dark-400 mb-2">
                                                    {groupedPhotoItems.length} {groupedPhotoItems.length === 1 ? tr("photo", "photo") : tr("photos", "photos")} {tr("grouped_under_title", "grouped under this title")}
                                                </div>
                                                <DndContext sensors={photoSensors} collisionDetection={closestCenter} onDragEnd={(event) => {
                                                    const { active, over } = event;
                                                    if (over && active.id !== over.id) {
                                                        const oldIndex = groupedPhotoItems.findIndex((it, i) => `${it.originalName || it.url}-${i}` === active.id);
                                                        const newIndex = groupedPhotoItems.findIndex((it, i) => `${it.originalName || it.url}-${i}` === over.id);
                                                        if (oldIndex !== -1 && newIndex !== -1) {
                                                            handlePhotoItemReorder(arrayMove(groupedPhotoItems, oldIndex, newIndex));
                                                        }
                                                    }
                                                }}>
                                                    <SortableContext items={groupedPhotoItems.map((it, i) => `${it.originalName || it.url}-${i}`)} strategy={verticalListSortingStrategy}>
                                                        <div className="space-y-2">
                                                            {groupedPhotoItems.map((item, itemIndex) => (
                                                                <SortablePhotoItem
                                                                    key={`${item.originalName || item.url}-${itemIndex}`}
                                                                    item={item}
                                                                    index={itemIndex}
                                                                    onRemove={handleRemovePhotoItem}
                                                                    removeLabel={tr("remove_photo", "Remove photo")}
                                                                    downloadLabel={tr("download_full_quality", "Download full quality")}
                                                                    otherGroups={otherPhotoGroups.map((g: { material: Material; idx: number }) => ({
                                                                        label: localizedToString(g.material.caption) || `Group ${g.idx + 1}`,
                                                                        index: g.idx,
                                                                    }))}
                                                                    onMoveToGroup={handleMovePhotoToGroup}
                                                                />
                                                            ))}
                                                        </div>
                                                    </SortableContext>
                                                </DndContext>
                                            </div>
                                        );
                                    })()}

                                    {(() => {
                                        const matType = editingMaterial.type;
                                        const isVideoType = matType === "video" || matType === "bulk";
                                        if (!isVideoType) return null;
                                        const videoItems = buildVideoItems(editingMaterial);
                                        if (videoItems.length === 0) return null;

                                        const otherVideoGroups = form.materials
                                            .map((m: Material, idx: number) => ({ material: m, idx }))
                                            .filter(({ material: m, idx: i }: { material: Material; idx: number }) => i !== editingMaterialIndex && (m.type === "video" || (m.type === "bulk" && isVideoBulkType(m))));

                                        return (
                                            <div className="mt-3">
                                                {videoItems.length > 1 && (
                                                    <div className="text-xs text-light-500 dark:text-dark-400 mb-2">
                                                        {videoItems.length} {tr("videos", "videos")} {tr("grouped_under_title", "grouped under this title")}
                                                    </div>
                                                )}
                                                <DndContext sensors={photoSensors} collisionDetection={closestCenter} onDragEnd={(event) => {
                                                    const { active, over } = event;
                                                    if (over && active.id !== over.id) {
                                                        const oldIndex = videoItems.findIndex((it, i) => `${it.originalName || it.url}-${i}` === active.id);
                                                        const newIndex = videoItems.findIndex((it, i) => `${it.originalName || it.url}-${i}` === over.id);
                                                        if (oldIndex !== -1 && newIndex !== -1) {
                                                            handleVideoItemReorder(arrayMove(videoItems, oldIndex, newIndex));
                                                        }
                                                    }
                                                }}>
                                                    <SortableContext items={videoItems.map((it, i) => `${it.originalName || it.url}-${i}`)} strategy={verticalListSortingStrategy}>
                                                        <div className="space-y-2">
                                                            {videoItems.map((item, itemIndex) => (
                                                                <SortableVideoItem
                                                                    key={`${item.originalName || item.url}-${itemIndex}`}
                                                                    item={item}
                                                                    index={itemIndex}
                                                                    onRemove={handleRemoveVideoItem}
                                                                    onThumbnailUpload={handleVideoItemThumbnailUpload}
                                                                    onRemoveThumbnail={handleRemoveVideoItemThumbnail}
                                                                    onFrameSelect={handleVideoItemFrameSelect}
                                                                    onFrameSelectForCover={handleCaptureFrameForCover}
                                                                    removeLabel={tr("remove_video", "Remove video")}
                                                                    downloadLabel={tr("download_full_quality", "Download full quality")}
                                                                    materialCaption={localizedToString(editingMaterial?.caption)}
                                                                    materialDescription={localizedToString(editingMaterial?.description)}
                                                                    otherGroups={otherVideoGroups.map((g: { material: Material; idx: number }) => ({
                                                                        label: localizedToString(g.material.caption) || `Group ${g.idx + 1}`,
                                                                        index: g.idx,
                                                                    }))}
                                                                    onMoveToGroup={handleMoveVideoToGroup}
                                                                />
                                                            ))}
                                                        </div>
                                                    </SortableContext>
                                                </DndContext>
                                            </div>
                                        );
                                    })()}

                                    {(() => {
                                        const isVidType = editingMaterial.type === "video" || (editingMaterial.type === "bulk" && isVideoBulkType(editingMaterial));
                                        if (!isVidType) return null;
                                        return null;
                                    })()}
                                  
                                </>
                            )}

                            {editingMaterial.type === "text" && (
                                <div>
                                    <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">{tr("text_content_en", "Text Content (English)")}</label>
                                    <div className="project-quill rounded-xl overflow-hidden border border-light-200 dark:border-dark-700">
                                        <ReactQuill
                                            theme="snow"
                                            value={editingMaterial.textContent?.en || ""}
                                            onChange={(value) => setEditingMaterial({ ...editingMaterial, textContent: { ...editingMaterial.textContent, en: value } })}
                                            placeholder={tr("enter_text_content_en", "Enter your text content here... (English)")}
                                        />
                                    </div>
                                    <div className="mt-1.5">
                                        <TranslateButton onClick={matTextEnToAr.translate} isTranslating={matTextEnToAr.isTranslating} disabled={!editingMaterial?.textContent?.en?.trim()} />
                                    </div>
                                    <label className="block mt-3 mb-2 text-sm font-medium text-light-700 dark:text-dark-300">{tr("text_content_ar", "Text Content (Arabic)")}</label>
                                    <div className="project-quill rounded-xl overflow-hidden border border-light-200 dark:border-dark-700">
                                        <ReactQuill
                                            theme="snow"
                                            value={editingMaterial.textContent?.ar || ""}
                                            onChange={(value) => setEditingMaterial({ ...editingMaterial, textContent: { ...editingMaterial.textContent, ar: value } })}
                                            placeholder="أدخل محتوى النص هنا (بالعربية)"
                                        />
                                    </div>
                                    <div className="mt-1.5">
                                        <TranslateButton onClick={matTextArToEn.translate} isTranslating={matTextArToEn.isTranslating} disabled={!editingMaterial?.textContent?.ar?.trim()} label="Translate" />
                                    </div>
                                </div>
                            )}

                        

                            {editingMaterial.type === "before_after" && (
                                <>
                                    <div>
                                        <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">{tr("before_image", "Before Image")}</label>
                                        <input
                                            type="file"
                                            accept="image/*"
                                            onChange={(e) => handleBeforeAfterUpload(e, 'before')}
                                            className="input w-full"
                                        />

                                        {editingMaterial.before?.url && (
                                            <div className="mt-3">
                                                <img src={editingMaterial.before.url} alt={tr("before_preview_alt", "Before preview")} className="w-full h-40 object-cover rounded" />
                                                <div className="mt-2 text-xs text-light-500 dark:text-dark-400">{tr("file_label", "File:")} {editingMaterial.before.originalName || tr("uploaded_image", "Uploaded image")}</div>
                                            </div>
                                        )}
                                        <div className="grid grid-cols-2 gap-2 mt-3">
                                            <div>
                                                <input
                                                    type="text"
                                                    value={editingMaterial.before?.label?.en || ""}
                                                    onChange={(e) =>
                                                        setEditingMaterial({
                                                            ...editingMaterial,
                                                            before: { ...(editingMaterial.before as any), label: { ...((editingMaterial.before as any)?.label || {}), en: e.target.value } },
                                                        } as any)
                                                    }
                                                    className="input w-full"
                                                    placeholder={tr("before_label_en", "Before label (EN)")}
                                                />
                                                <div className="mt-1">
                                                    <TranslateButton onClick={matBeforeEnToAr.translate} isTranslating={matBeforeEnToAr.isTranslating} disabled={!editingMaterial?.before?.label?.en?.trim()} />
                                                </div>
                                            </div>
                                            <div>
                                                <input
                                                    type="text"
                                                    dir="rtl"
                                                    value={editingMaterial.before?.label?.ar || ""}
                                                    onChange={(e) =>
                                                        setEditingMaterial({
                                                            ...editingMaterial,
                                                            before: { ...(editingMaterial.before as any), label: { ...((editingMaterial.before as any)?.label || {}), ar: e.target.value } },
                                                        } as any)
                                                    }
                                                    className="input w-full"
                                                    placeholder="قبل (AR)"
                                                />
                                                <div className="mt-1">
                                                    <TranslateButton onClick={matBeforeArToEn.translate} isTranslating={matBeforeArToEn.isTranslating} disabled={!editingMaterial?.before?.label?.ar?.trim()} label="Translate" />
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">{tr("after_image", "After Image")}</label>
                                        <input
                                            type="file"
                                            accept="image/*"
                                            onChange={(e) => handleBeforeAfterUpload(e, 'after')}
                                            className="input w-full"
                                        />

                                        {editingMaterial.after?.url && (
                                            <div className="mt-3">
                                                <img src={editingMaterial.after.url} alt={tr("after_preview_alt", "After preview")} className="w-full h-40 object-cover rounded" />
                                                <div className="mt-2 text-xs text-light-500 dark:text-dark-400">{tr("file_label", "File:")} {editingMaterial.after.originalName || tr("uploaded_image", "Uploaded image")}</div>
                                            </div>
                                        )}
                                        <div className="grid grid-cols-2 gap-2 mt-3">
                                            <div>
                                                <input
                                                    type="text"
                                                    value={editingMaterial.after?.label?.en || ""}
                                                    onChange={(e) =>
                                                        setEditingMaterial({
                                                            ...editingMaterial,
                                                            after: { ...(editingMaterial.after as any), label: { ...((editingMaterial.after as any)?.label || {}), en: e.target.value } },
                                                        } as any)
                                                    }
                                                    className="input w-full"
                                                    placeholder={tr("after_label_en", "After label (EN)")}
                                                />
                                                <div className="mt-1">
                                                    <TranslateButton onClick={matAfterEnToAr.translate} isTranslating={matAfterEnToAr.isTranslating} disabled={!editingMaterial?.after?.label?.en?.trim()} />
                                                </div>
                                            </div>
                                            <div>
                                                <input
                                                    type="text"
                                                    dir="rtl"
                                                    value={editingMaterial.after?.label?.ar || ""}
                                                    onChange={(e) =>
                                                        setEditingMaterial({
                                                            ...editingMaterial,
                                                            after: { ...(editingMaterial.after as any), label: { ...((editingMaterial.after as any)?.label || {}), ar: e.target.value } },
                                                        } as any)
                                                    }
                                                    className="input w-full"
                                                    placeholder="بعد (AR)"
                                                />
                                                <div className="mt-1">
                                                    <TranslateButton onClick={matAfterArToEn.translate} isTranslating={matAfterArToEn.isTranslating} disabled={!editingMaterial?.after?.label?.ar?.trim()} label="Translate" />
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                </>
                            )}

                            <div className="flex justify-end gap-2 pt-4">
                                <button onClick={() => setEditingMaterial(null)} className="btn-ghost">{tr("cancel", "Cancel")}</button>
                                <button onClick={handleSaveMaterial} className="btn-primary">{tr("save_material", "Save Material")}</button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            

            {/* Cast Edit Modal */}
            {editingCast && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" onClick={() => setEditingCast(null)}>
                    <div className="bg-white dark:bg-dark-800 rounded-xl max-w-md w-full" onClick={(e) => e.stopPropagation()}>
                        <div className="border-b border-light-200 dark:border-dark-700 p-4 flex justify-between items-center">
                            <h3 className="text-lg font-semibold text-light-900 dark:text-dark-50">
                                {castModalMode === "edit" ? tr("edit_team_member", "Edit Team Member") : tr("add_team_member", "Add Team Member")}
                            </h3>
                            <button onClick={() => setEditingCast(null)} className="p-1 hover:bg-light-100 dark:hover:bg-dark-700 rounded">
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <div className="p-4 space-y-4 max-h-[70vh] overflow-y-auto">

                                    {castModalMode === "edit" ? (
                                <>
                                    <div>
                                        <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">{tr("name_label", "Name")}</label>
                                        <input
                                            type="text"
                                            value={editingCast.name}
                                            onChange={(e) => setEditingCast({ ...editingCast, name: e.target.value })}
                                            className="input w-full"
                                            placeholder={tr("full_name", "Full name")}
                                        />
                                    </div>
                                    <div>
                                        <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">{tr("title_role", "Title/Role")}</label>
                                        <input
                                            type="text"
                                            value={(editingCast.title || []).join(", ")}
                                            onChange={(e) => setEditingCast({ ...editingCast, title: e.target.value.split(/\s*,\s*/).filter(s => s !== "") })}
                                            className="input w-full"
                                            placeholder={tr("title_role_placeholder", "e.g., Creative Director, Photographer")}
                                        />
                                    </div>
                                    <CastSocialLinks
                                        value={editingCast.socialLinks || []}
                                        onChange={(links) => setEditingCast({ ...editingCast, socialLinks: links })}
                                    />
                                    <div>
                                        <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">{tr("photo_label", "Photo")}</label>
                                        {(() => {
                                            const photoUrl = getCastPhotoUrl(editingCast.photo);
                                            if (photoUrl) {
                                                return (
                                                    <div className="flex items-center gap-3 mb-2">
                                                        <img src={photoUrl} alt={editingCast.name || "Member"} className="w-16 h-16 rounded-full object-cover border border-light-200 dark:border-dark-700" />
                                                        <button type="button" onClick={() => setEditingCast({ ...editingCast, photo: null })} className="btn-ghost">{tr("remove", "Remove")}</button>
                                                    </div>
                                                );
                                            }
                                            return null;
                                        })()}
                                        <input type="file" accept="image/*" onChange={handleCastPhotoUpload} className="input w-full" />
                                    </div>
                                </>
                            ) : (
                                        <div>
                                            <label className="block mb-2 text-sm font-medium text-light-700 dark:text-dark-300">{tr("members_label", "Members")}</label>
                                            <p className="text-xs text-light-500 dark:text-dark-400 mb-2">{tr("members_hint", "Select existing members or add new ones below. Use")} <span className="font-medium">{tr("add_member", "Add Member")}</span> {tr("to_append_rows", "to append rows.")}</p>

                                            <Autocomplete
                                                multiple
                                                disablePortal
                                                filterSelectedOptions
                                                options={projectCast}
                                                value={selectedExistingCast}
                                                onChange={(_, val) => {
                                                    setSelectedExistingCast(val as any[]);
                                                    const newTitles: Record<string, string[]> = {};
                                                    (val as any[]).forEach((m: any) => {
                                                        const mid = m._id || m.id;
                                                        if (!selectedCastTitles[mid]) {
                                                            const titles = parseTitles(m.title);
                                                            newTitles[mid] = titles.length === 1 ? titles : [];
                                                        }
                                                    });
                                                    if (Object.keys(newTitles).length) {
                                                        setSelectedCastTitles((prev) => ({ ...prev, ...newTitles }));
                                                    }
                                                }}
                                                getOptionLabel={getOptionLabel}
                                                isOptionEqualToValue={(o, v) => (o._id || o.id) === (v._id || v.id)}
                                                className="w-full mb-3"
                                                sx={taxonomyAutocompleteSx}
                                                slotProps={taxonomyAutocompleteSlotProps}
                                                renderOption={(props, option: any) => (
                                                    <li {...props} className="flex items-center gap-3 px-3 py-2">
                                                        {(() => {
                                                            const optionPhotoUrl = getCastPhotoUrl(option.photo);
                                                            if (optionPhotoUrl) {
                                                                return <img src={optionPhotoUrl} alt={getOptionLabel(option)} className="w-8 h-8 rounded-full object-cover shrink-0" />;
                                                            }
                                                            return (
                                                                <div className="w-8 h-8 rounded-full bg-light-100 dark:bg-dark-800 flex items-center justify-center text-sm font-medium text-light-700 dark:text-dark-200 shrink-0">
                                                                    {getOptionLabel(option).charAt(0).toUpperCase()}
                                                                </div>
                                                            );
                                                        })()}
                                                        <div className="flex-1">
                                                            <div className="font-medium text-sm text-light-900 dark:text-dark-50">{getOptionLabel(option)}</div>
                                                            {(() => {
                                                                const titles = parseTitles(option.title);
                                                                return titles.length > 0 ? (
                                                                    <div className="text-xs text-light-500 dark:text-dark-400">{titles.join(", ")}</div>
                                                                ) : null;
                                                            })()}
                                                        </div>
                                                    </li>
                                                )}
                                                renderTags={(value: any[], getTagProps) =>
                                                    value.map((option, index) => {
                                                        const label = getOptionLabel(option);
                                                        const initial = label ? label.charAt(0).toUpperCase() : "?";
                                                        const optionPhotoUrl = getCastPhotoUrl(option.photo);
                                                        return (
                                                            <Chip
                                                                label={label}
                                                                avatar={
                                                                    optionPhotoUrl ? (
                                                                        <Avatar src={optionPhotoUrl} sx={{ width: 20, height: 20 }}>{initial}</Avatar>
                                                                    ) : (
                                                                        <Avatar sx={{ width: 20, height: 20, fontSize: 12 }}>{initial}</Avatar>
                                                                    )
                                                                }
                                                                size="small"
                                                                {...getTagProps({ index })}
                                                            />
                                                        );
                                                    })
                                                }
                                                renderInput={(params) => <TextField {...params} placeholder={tr("search_existing_members", "Search existing members")} size="small" />}
                                            />

                                            {selectedExistingCast.length > 0 && (
                                                <div className="mb-3 space-y-2">
                                                    <p className="text-xs font-medium text-light-700 dark:text-dark-300">{tr("select_titles_for_members", "Select titles for each member:")}</p>
                                                    {selectedExistingCast.map((member: any) => {
                                                        const memberId = member._id || member.id;
                                                        const availableTitles = parseTitles(member.title);
                                                        const selected = selectedCastTitles[memberId] || availableTitles;
                                                        if (availableTitles.length === 0) return null;
                                                        return (
                                                            <div key={memberId} className="pl-2 border-l-2 border-light-200 dark:border-dark-700">
                                                                <div className="text-xs font-medium text-light-600 dark:text-dark-400 mb-1">{member.name || getOptionLabel(member)}</div>
                                                                <div className="flex flex-wrap gap-1">
                                                                    {availableTitles.map((t: string) => {
                                                                        const isSelected = selected.includes(t);
                                                                        return (
                                                                            <button
                                                                                key={t}
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    setSelectedCastTitles((prev) => {
                                                                                        const current = prev[memberId] || availableTitles;
                                                                                        const next = isSelected ? current.filter((x: string) => x !== t) : [...current, t];
                                                                                        return { ...prev, [memberId]: next };
                                                                                    });
                                                                                }}
                                                                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium border transition-colors ${
                                                                                    isSelected
                                                                                        ? "bg-red-100 border-red-300 text-red-700 dark:bg-red-900/30 dark:border-red-700 dark:text-red-300"
                                                                                        : "bg-light-50 border-light-200 text-light-500 dark:bg-dark-800 dark:border-dark-700 dark:text-dark-400"
                                                                                }`}
                                                                            >
                                                                                {t}
                                                                            </button>
                                                                        );
                                                                    })}
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}

                                            {newMembersRows.map((row, rIdx) => (
                                                <div key={rIdx} className="mb-3">
                                                    <div className="grid grid-cols-12 gap-2 items-center mb-2">
                                                        <input
                                                            type="text"
                                                            value={row.name}
                                                            onChange={(e) => setNewMembersRows((prev) => prev.map((p, i) => (i === rIdx ? { ...p, name: e.target.value } : p)))}
                                                            className="input col-span-7"
                                                            placeholder={tr("full_name", "Full name")}
                                                        />
                                                        <input
                                                            type="text"
                                                            value={(row.title || []).join(", ")}
                                                            onChange={(e) => setNewMembersRows((prev) => prev.map((p, i) => (i === rIdx ? { ...p, title: e.target.value.split(/\s*,\s*/).filter(s => s !== "") } : p)))}
                                                            className="input col-span-4"
                                                            placeholder={tr("title_role_optional", "Title/Role (optional)")}
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() => setNewMembersRows((prev) => prev.filter((_, i) => i !== rIdx))}
                                                            className="p-2 rounded hover:bg-light-100 dark:hover:bg-dark-800 text-danger-500"
                                                            title={tr("remove", "Remove")}
                                                        >
                                                            <X className="w-4 h-4" />
                                                        </button>
                                                    </div>
                                                    <CastSocialLinks
                                                        value={row.socialLinks || []}
                                                        onChange={(links) => setNewMembersRows((prev) => prev.map((p, i) => (i === rIdx ? { ...p, socialLinks: links } : p)))}
                                                    />
                                                    <div className="mt-2">
                                                        {(() => {
                                                            const rowPhotoUrl = getCastPhotoUrl(row.photo);
                                                            if (rowPhotoUrl) {
                                                                return (
                                                                    <div className="flex items-center gap-2 mb-2">
                                                                        <img src={rowPhotoUrl} alt={row.name || "Member"} className="w-10 h-10 rounded-full object-cover border border-light-200 dark:border-dark-700" />
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setNewMembersRows((prev) => prev.map((p, i) => (i === rIdx ? { ...p, photo: null } : p)))}
                                                                            className="btn-ghost text-xs"
                                                                        >
                                                                            {tr("remove", "Remove")}
                                                                        </button>
                                                                    </div>
                                                                );
                                                            }
                                                            return null;
                                                        })()}
                                                        <input type="file" accept="image/*" onChange={(e) => handleCastRowPhotoUpload(e, rIdx)} className="input w-full" />
                                                    </div>
                                                </div>
                                            ))}

                                            <div className="flex gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => setNewMembersRows((prev) => [...prev, { name: "", title: [], order: form.cast.length + prev.length + 1, socialLinks: [], photo: null }])}
                                                    className="btn-secondary"
                                                >
                                                    <Plus className="w-4 h-4 inline mr-2" />
                                                    {tr("add_member", "Add Member")}
                                                </button>
                                            </div>
                                        </div>
                            )}
                            <div className="flex justify-end gap-2 pt-4">
                                <button onClick={() => setEditingCast(null)} className="btn-ghost">{tr("cancel", "Cancel")}</button>
                                <button onClick={handleSaveCast} className="btn-primary">{castModalMode === "edit" ? tr("save_member", "Save Member") : tr("save_members", "Save Members")}</button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>

        {lightboxItem && (
            <MaterialLightbox
                url={lightboxItem.url}
                label={lightboxItem.label}
                isVideo={lightboxItem.isVideo}
                onClose={() => setLightboxItem(null)}
            />
        )}
    </>
    );
};

export default AddProject;