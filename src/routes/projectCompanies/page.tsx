import { useState, useMemo, KeyboardEvent, ChangeEvent } from "react";
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy, arrayMove } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Edit2, Trash2, Check, X, Loader2, Building2, GripVertical, UserRound } from "lucide-react";
import { useLang } from "@/hooks/useLang";
import { showConfirm } from "@/utils/swal";
import {
    useProjectCompanies,
    useCreateProjectCompany,
    useUpdateProjectCompany,
    useDeleteProjectCompany,
    useReorderProjectCompanies,
    projectCompaniesKeys,
} from "@/hooks/queries";
import type { ProjectCompany } from "@/api/requests/projectCompaniesService";
import UploadProgressOverlay from "@/components/UploadProgressOverlay";
import AdjustPhoto from "@/components/AdjustPhoto";
import { useUploadProgress } from "@/hooks/useUploadProgress";
import { uploadDataUrlToR2 } from "@/utils/r2Upload";

const getCompanyNameEn = (company: ProjectCompany): string => {
    const name = company.name;
    if (!name) return "";
    return typeof name === "string" ? name : name.en || "";
};

const getCompanyNameAr = (company: ProjectCompany): string => {
    const name = company.name;
    if (!name) return "";
    return typeof name === "string" ? "" : name.ar || "";
};

const getCompanyLogoUrl = (logo: any): string => {
    if (!logo) return "";
    if (typeof logo === "string") return logo;
    return logo.url || logo.publicId || "";
};

const orderByValue = (company: ProjectCompany): number =>
    typeof company.order === "number" && Number.isFinite(company.order) ? company.order : Number.MAX_SAFE_INTEGER;

const compareByOrder = (a: ProjectCompany, b: ProjectCompany): number => {
    const aOrder = orderByValue(a);
    const bOrder = orderByValue(b);
    if (aOrder !== bOrder) return aOrder - bOrder;
    return getCompanyNameEn(a).localeCompare(getCompanyNameEn(b));
};

type ApiErrorShape = { response?: { data?: { message?: string } } };

const getApiErrorMessage = (error: unknown, fallback: string): string => {
    const message = (error as ApiErrorShape | null | undefined)?.response?.data?.message;
    return typeof message === "string" && message.trim() ? message : fallback;
};

const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = () => reject(new Error("Failed to read file"));
        reader.readAsDataURL(file);
    });

type CompanyKind = "brand" | "person";

const KindToggle = ({
    value,
    onChange,
    labels,
    disabled,
}: {
    value: CompanyKind;
    onChange: (kind: CompanyKind) => void;
    labels: { brand: string; person: string };
    disabled?: boolean;
}) => (
    <div className="inline-flex rounded-xl border border-light-200 bg-light-100 p-1 dark:border-dark-700 dark:bg-dark-700">
        {(["brand", "person"] as const).map((kind) => (
            <button
                key={kind}
                type="button"
                disabled={disabled}
                onClick={() => onChange(kind)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-50 ${
                    value === kind
                        ? "bg-white text-light-900 shadow-sm dark:bg-dark-800 dark:text-dark-50"
                        : "text-light-500 hover:text-light-800 dark:text-dark-400 dark:hover:text-dark-100"
                }`}
            >
                {kind === "brand" ? <Building2 size={14} /> : <UserRound size={14} />}
                {labels[kind]}
            </button>
        ))}
    </div>
);

type SortableCompanyRowProps = {
    company: ProjectCompany;
    reorderLabel: string;
    disabled: boolean;
    isReordering: boolean;
    onEdit: (company: ProjectCompany) => void;
    onRemove: (company: ProjectCompany) => void;
    personLabel: string;
};

const SortableCompanyRow = ({
    company,
    reorderLabel,
    disabled,
    isReordering,
    onEdit,
    onRemove,
    personLabel,
}: SortableCompanyRowProps) => {
    const isPerson = company.kind === "person";
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
        id: company._id,
        disabled,
    });

    const nameEn = getCompanyNameEn(company);
    const nameAr = getCompanyNameAr(company);
    const logoUrl = getCompanyLogoUrl(company.logo);

    return (
        <div
            ref={setNodeRef}
            style={{
                transform: CSS.Transform.toString(transform),
                transition,
                zIndex: isDragging ? 50 : undefined,
                opacity: isDragging ? 0.5 : 1,
            }}
            className="group flex flex-col gap-3 rounded-2xl border border-light-200/80 bg-white px-4 py-3 text-light-900 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md dark:border-dark-700/80 dark:bg-dark-800 dark:text-dark-50 sm:flex-row sm:items-center sm:justify-between"
        >
            <div className="flex w-full min-w-0 items-center gap-3">
                <button
                    type="button"
                    aria-label={reorderLabel}
                    disabled={disabled}
                    {...attributes}
                    {...listeners}
                    className={`btn-ghost touch-none shrink-0 rounded-lg p-1.5 ${
                        disabled ? "cursor-not-allowed opacity-40" : "cursor-grab active:cursor-grabbing"
                    }`}
                >
                    {isReordering ? <Loader2 size={14} className="animate-spin" /> : <GripVertical size={14} />}
                </button>
                <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden border border-light-200 bg-light-100 dark:border-dark-700 dark:bg-dark-700 ${
                        isPerson ? "rounded-full" : "rounded-xl"
                    }`}
                >
                    {logoUrl ? (
                        <img src={logoUrl} alt={nameEn} className="h-full w-full object-cover" />
                    ) : isPerson ? (
                        <UserRound size={18} className="text-light-500 dark:text-dark-400" />
                    ) : (
                        <Building2 size={18} className="text-light-500 dark:text-dark-400" />
                    )}
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                    <span className="flex items-center gap-2 text-sm font-semibold break-words">
                        {nameEn}
                        {isPerson && (
                            <span className="rounded-full bg-light-100 px-2 py-0.5 text-[11px] font-medium text-light-600 dark:bg-dark-700 dark:text-dark-300">
                                {personLabel}
                            </span>
                        )}
                    </span>
                    {nameAr && (
                        <span dir="rtl" className="text-sm break-words text-light-600 dark:text-dark-300">
                            {nameAr}
                        </span>
                    )}
                    {company.field && (
                        <span className="text-xs break-words text-light-500 dark:text-dark-400">{company.field}</span>
                    )}
                </div>
            </div>
            <div className="flex shrink-0 items-center gap-2 self-end sm:self-auto">
                <button onClick={() => onEdit(company)} className="btn-ghost flex items-center gap-2 rounded-xl">
                    <Edit2 size={14} />
                </button>
                <button
                    onClick={() => onRemove(company)}
                    className="btn-ghost text-danger-500 flex items-center gap-2 rounded-xl"
                >
                    <Trash2 size={14} />
                </button>
            </div>
        </div>
    );
};

const ProjectCompaniesPage = () => {
    const { t } = useLang();
    const tr = (key: string, fallback: string) => {
        const value = t(key);
        return !value || value === key ? fallback : value;
    };
    const kindLabels = {
        brand: tr("company_kind_brand", "Brand"),
        person: tr("company_kind_person", "Person"),
    };
    const kindHint = tr(
        "company_kind_hint",
        "Person: doctors, presenters... show on the website with their photo, name and field.",
    );

    // Add form states
    const [inputNameEn, setInputNameEn] = useState("");
    const [inputNameAr, setInputNameAr] = useState("");
    const [inputField, setInputField] = useState("");
    const [inputFieldAr, setInputFieldAr] = useState("");
    const [inputLogo, setInputLogo] = useState("");
    const [inputKind, setInputKind] = useState<CompanyKind>("brand");

    // Edit modal states
    const [editingCompany, setEditingCompany] = useState<ProjectCompany | null>(null);
    const [editNameEn, setEditNameEn] = useState("");
    const [editNameAr, setEditNameAr] = useState("");
    const [editField, setEditField] = useState("");
    const [editFieldAr, setEditFieldAr] = useState("");
    // Crop step for a person's photo (new upload or adjusting the current one)
    const [cropping, setCropping] = useState<{ src: string; target: "input" | "edit" } | null>(null);
    const [cropBusy, setCropBusy] = useState(false);
    const [editLogo, setEditLogo] = useState("");
    const [editKind, setEditKind] = useState<CompanyKind>("brand");

    const [error, setError] = useState("");

    const { data: companies, isLoading } = useProjectCompanies();
    const allCompanies = useMemo(() => [...(companies || [])].sort(compareByOrder), [companies]);

    const nextOrder = useMemo(
        () =>
            allCompanies.reduce(
                (max, c) =>
                    typeof c.order === "number" && Number.isFinite(c.order) ? Math.max(max, c.order) : max,
                -1,
            ) + 1,
        [allCompanies],
    );

    const createProjectCompanyMutation = useCreateProjectCompany();
    const updateProjectCompanyMutation = useUpdateProjectCompany();
    const deleteProjectCompanyMutation = useDeleteProjectCompany();
    const reorderMutation = useReorderProjectCompanies();

    const queryClient = useQueryClient();
    const dragSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

    const isReordering = reorderMutation.isPending;
    const isSaving =
        createProjectCompanyMutation.isPending || updateProjectCompanyMutation.isPending || isReordering;
    const canReorder = !isSaving;
    const logoUpload = useUploadProgress();

    const handleLogoSelect = async (
        e: ChangeEvent<HTMLInputElement>,
        setLogo: (url: string) => void,
        cropTarget?: "input" | "edit",
    ) => {
        const file = e.target.files?.[0];
        if (!file) return;
        // A person's photo goes through the crop step first, like the team photos.
        if (cropTarget) {
            try {
                setCropping({ src: await readFileAsDataUrl(file), target: cropTarget });
            } catch {
                setError(tr("logo_upload_failed", "Failed to upload logo"));
            } finally {
                e.target.value = "";
            }
            return;
        }
        try {
            await logoUpload.run({
                title: tr("uploading_logo", "Uploading logo..."),
                label: file.name,
                task: async () => {
                    const dataUrl = await readFileAsDataUrl(file);
                    const uploaded = await uploadDataUrlToR2(dataUrl, {
                        fileName: file.name || `company-${Date.now()}.jpg`,
                        resourceType: "image",
                    });
                    setLogo(uploaded.url);
                },
            });
        } catch (e: any) {
            setError(e?.message || tr("logo_upload_failed", "Failed to upload logo"));
        } finally {
            e.target.value = "";
        }
    };

    const saveCrop = async (dataUrl: string) => {
        if (!cropping) return;
        setCropBusy(true);
        try {
            const uploaded = await uploadDataUrlToR2(dataUrl, { fileName: `person-${Date.now()}.jpg`, resourceType: "image" });
            (cropping.target === "input" ? setInputLogo : setEditLogo)(uploaded.url);
            setCropping(null);
        } catch (e: any) {
            setError(e?.message || tr("logo_upload_failed", "Failed to upload logo"));
        } finally {
            setCropBusy(false);
        }
    };

    const handleAdd = () => {
        const nameEn = (inputNameEn || "").trim();
        const nameAr = (inputNameAr || "").trim();

        if (!nameEn) {
            setError(tr("project_company_name_en_required", "English name is required"));
            return;
        }
        if (!nameAr) {
            setError(tr("project_company_name_ar_required", "Arabic name is required"));
            return;
        }

        setError("");
        createProjectCompanyMutation.mutate(
            {
                name: { en: nameEn, ar: nameAr },
                field: (inputField || "").trim() || undefined,
                fieldAr: (inputFieldAr || "").trim() || undefined,
                logo: inputLogo || undefined,
                kind: inputKind,
                order: nextOrder,
            },
            {
                onSuccess: () => {
                    setInputNameEn("");
                    setInputNameAr("");
                    setInputField("");
                    setInputFieldAr("");
                    setInputLogo("");
                    setInputKind("brand");
                },
                onError: (e: any) => {
                    setError(e?.response?.data?.message || "Failed to create company");
                },
            },
        );
    };

    const handleCreateKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Enter") {
            e.preventDefault();
            handleAdd();
        }
    };

    const openEditModal = (company: ProjectCompany) => {
        setEditingCompany(company);
        setEditNameEn(getCompanyNameEn(company));
        setEditNameAr(getCompanyNameAr(company));
        setEditField(company.field || "");
        setEditFieldAr(company.fieldAr || "");
        setEditLogo(getCompanyLogoUrl(company.logo));
        setEditKind(company.kind === "person" ? "person" : "brand");
        setError("");
    };

    const closeEditModal = () => {
        setEditingCompany(null);
        setEditNameEn("");
        setEditNameAr("");
        setEditField("");
        setEditFieldAr("");
        setEditLogo("");
        setEditKind("brand");
        setError("");
    };

    const handleEditKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "Enter") {
            e.preventDefault();
            saveEdit();
        }
    };

    const saveEdit = async () => {
        const nameEn = (editNameEn || "").trim();
        const nameAr = (editNameAr || "").trim();

        if (!nameEn) {
            setError(tr("project_company_name_en_required", "English name is required"));
            return;
        }
        if (!nameAr) {
            setError(tr("project_company_name_ar_required", "Arabic name is required"));
            return;
        }
        if (!editingCompany) return;

        try {
            setError("");
            await updateProjectCompanyMutation.mutateAsync({
                id: editingCompany._id,
                data: {
                    name: { en: nameEn, ar: nameAr },
                    field: (editField || "").trim() || undefined,
                    fieldAr: (editFieldAr || "").trim(),
                    logo: editLogo || undefined,
                    kind: editKind,
                    order: editingCompany.order ?? null,
                },
            });
            closeEditModal();
        } catch (e: any) {
            setError(e?.response?.data?.message || "Failed to update company");
        }
    };

    const handleDragEnd = async ({ active, over }: DragEndEvent) => {
        if (!over || active.id === over.id || !canReorder) return;

        const previousList = allCompanies;
        const oldIndex = previousList.findIndex((c) => c._id === active.id);
        const newIndex = previousList.findIndex((c) => c._id === over.id);
        if (oldIndex < 0 || newIndex < 0) return;

        const reordered = arrayMove(previousList, oldIndex, newIndex).map((company, index) => ({
            ...company,
            order: index + 1,
        }));

        queryClient.setQueriesData<ProjectCompany[]>({ queryKey: projectCompaniesKeys.lists() }, (previous) =>
            previous ? reordered : previous,
        );

        try {
            await reorderMutation.mutateAsync(reordered.map((company) => company._id));
        } catch (e) {
            setError(getApiErrorMessage(e, "Failed to update order"));
            queryClient.invalidateQueries({ queryKey: projectCompaniesKeys.lists() });
        }
    };

    const remove = async (company: ProjectCompany) => {
        const confirmed = await showConfirm(
            tr("confirm_delete_project_company", "Delete this company?"),
            t("yes") || "Yes",
            t("no") || "No",
        );
        if (!confirmed) return;

        try {
            setError("");
            await deleteProjectCompanyMutation.mutateAsync(company._id);
        } catch (e: any) {
            setError(e?.response?.data?.message || "Failed to delete company");
        }
    };

    return (
        <div className="space-y-6 px-4 sm:px-6 lg:px-8">
            {/* Header Section */}
            <section className="relative overflow-hidden rounded-3xl border border-light-200/70 bg-white/90 p-6 shadow-sm dark:border-dark-700/70 dark:bg-dark-900/65 sm:p-8">
                <div className="absolute -top-20 -right-10 h-52 w-52 rounded-full bg-light-400/20 blur-3xl dark:bg-light-500/10" />
                <div className="absolute -bottom-24 -left-10 h-56 w-56 rounded-full bg-secdark-700/15 blur-3xl dark:bg-secdark-700/20" />
                <div className="relative flex flex-col gap-2">
                    <span className="inline-flex w-fit items-center rounded-full border border-light-300/70 bg-white/80 px-3 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-light-700 dark:border-dark-600 dark:bg-dark-900/70 dark:text-dark-200">
                        Portfolio Studio
                    </span>
                    <h1 className="title text-2xl sm:text-3xl">{tr("Project Company", "Project Company")}</h1>
                    <p className="text-light-600 dark:text-dark-300 text-sm sm:text-base">
                        {tr("cast_company_page_sub", "Manage companies shown on projects.")}
                    </p>
                </div>
            </section>

            {/* Stats Section */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-2xl border border-light-200/70 bg-white/90 p-4 shadow-sm dark:border-dark-700/70 dark:bg-dark-900/60">
                    <p className="text-light-600 dark:text-dark-300 text-xs uppercase tracking-[0.08em]">{tr("total_companies", "Total Companies")}</p>
                    <p className="text-light-900 dark:text-dark-50 mt-2 text-2xl font-semibold">{allCompanies.length}</p>
                </div>
            </section>

            {error && (
                <div className="rounded-lg border border-danger-200 bg-danger-50 px-4 py-3 text-danger-700 dark:border-danger-800 dark:bg-danger-900/20 dark:text-danger-200">
                    {error}
                </div>
            )}

            {/* Add Company Form Section */}
            <section className="relative overflow-hidden rounded-3xl border border-light-200/70 bg-gradient-to-br from-light-50 via-white to-light-100/60 p-5 shadow-sm dark:border-dark-700/70 dark:from-dark-900/60 dark:via-dark-900/30 dark:to-dark-800/60 sm:p-6">
                <div className="pointer-events-none absolute -top-16 -right-10 h-44 w-44 rounded-full bg-light-300/40 blur-3xl dark:bg-dark-700/40" />
                <div className="relative mb-5">
                    <h2 className="text-lg font-semibold text-light-900 dark:text-dark-50">{tr("project_company_add", "Add Company")}</h2>
                    <p className="text-sm text-light-600 dark:text-dark-300">
                        {tr("project_company_add_sub", "Create a new company shown on projects.")}
                    </p>
                </div>

                <div className="relative grid gap-4 lg:grid-cols-2">
                    <div>
                        <label className="mb-1.5 block text-sm font-medium text-light-700 dark:text-dark-300">
                            {tr("project_company_name_en", "Name (English)")} <span className="text-red-500">*</span>
                        </label>
                        <input
                            value={inputNameEn}
                            onChange={(e) => setInputNameEn(e.target.value)}
                            onKeyDown={handleCreateKeyDown}
                            placeholder={tr("project_company_name_en", "Name (English)")}
                            disabled={isSaving}
                            className="input w-full disabled:opacity-50"
                        />
                    </div>

                    <div>
                        <label className="mb-1.5 block text-sm font-medium text-light-700 dark:text-dark-300">
                            {tr("project_company_name_ar", "Name (Arabic)")} <span className="text-red-500">*</span>
                        </label>
                        <input
                            value={inputNameAr}
                            onChange={(e) => setInputNameAr(e.target.value)}
                            onKeyDown={handleCreateKeyDown}
                            placeholder={tr("project_company_name_ar", "Name (Arabic)")}
                            disabled={isSaving}
                            className="input w-full disabled:opacity-50"
                            dir="rtl"
                        />
                    </div>

                    <div>
                        <label className="mb-1.5 block text-sm font-medium text-light-700 dark:text-dark-300">
                            {tr("project_company_field", "Field")}
                        </label>
                        <input
                            value={inputField}
                            onChange={(e) => setInputField(e.target.value)}
                            onKeyDown={handleCreateKeyDown}
                            placeholder={tr("project_company_field", "Field")}
                            disabled={isSaving}
                            className="input w-full disabled:opacity-50"
                        />
                    </div>

                    <div>
                        <label className="mb-1.5 block text-sm font-medium text-light-700 dark:text-dark-300">
                            {tr("project_company_field_ar", "Field (Arabic)")}
                        </label>
                        <input
                            value={inputFieldAr}
                            onChange={(e) => setInputFieldAr(e.target.value)}
                            onKeyDown={handleCreateKeyDown}
                            placeholder={tr("project_company_field_ar", "Field (Arabic)")}
                            disabled={isSaving}
                            className="input w-full disabled:opacity-50"
                            dir="rtl"
                        />
                    </div>

                    <div>
                        <label className="mb-1.5 block text-sm font-medium text-light-700 dark:text-dark-300">
                            {tr("company_kind", "Type")}
                        </label>
                        <KindToggle value={inputKind} onChange={setInputKind} labels={kindLabels} disabled={isSaving} />
                        <p className="mt-1.5 text-xs text-light-500 dark:text-dark-400">{kindHint}</p>
                    </div>

                    <div>
                        <label className="mb-1.5 block text-sm font-medium text-light-700 dark:text-dark-300">
                            {inputKind === "person" ? tr("project_company_photo", "Photo") : tr("project_company_logo", "Logo")}
                        </label>
                        <div className="mb-2 flex items-center gap-3">
                            {inputLogo ? (
                                <img
                                    src={inputLogo}
                                    alt={tr("project_company_logo", "Logo")}
                                    className={`h-12 w-12 border border-light-200 object-cover dark:border-dark-700 ${inputKind === "person" ? "rounded-full" : "rounded-xl"}`}
                                />
                            ) : (
                                <div className={`flex h-12 w-12 items-center justify-center bg-light-100 text-light-500 dark:bg-dark-700 dark:text-dark-400 ${inputKind === "person" ? "rounded-full" : "rounded-xl"}`}>
                                    {inputKind === "person" ? <UserRound size={20} /> : <Building2 size={20} />}
                                </div>
                            )}
                            {inputLogo && inputKind === "person" && (
                                <button
                                    type="button"
                                    onClick={() => setCropping({ src: inputLogo, target: "input" })}
                                    className="btn-ghost text-xs"
                                >
                                    {tr("adjust_crop", "Adjust crop")}
                                </button>
                            )}
                            {inputLogo && (
                                <button
                                    type="button"
                                    onClick={() => setInputLogo("")}
                                    className="btn-ghost text-xs"
                                >
                                    {tr("remove_logo", "Remove")}
                                </button>
                            )}
                        </div>
                        <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => handleLogoSelect(e, setInputLogo, inputKind === "person" ? "input" : undefined)}
                            disabled={isSaving}
                            className="input w-full disabled:opacity-50"
                        />
                    </div>

                    <div className="flex items-end">
                        <button
                            onClick={handleAdd}
                            disabled={isSaving}
                            className="btn-primary h-[42px] w-full justify-center rounded-xl disabled:opacity-50 lg:w-auto lg:px-8"
                        >
                            {isSaving ? (
                                <Loader2 size={16} className="animate-spin" />
                            ) : (
                                <Plus size={16} />
                            )}
                            <span>{tr("project_company_add", "Add Company")}</span>
                        </button>
                    </div>
                </div>
            </section>

            {/* Companies List Section */}
            <div className="rounded-3xl border border-light-200/70 bg-white/90 p-5 shadow-sm dark:border-dark-700/70 dark:bg-dark-900/65 sm:p-6">
                <div className="mb-4">
                    <h2 className="text-light-900 dark:text-dark-50 text-lg font-semibold">{tr("project_companies", "Project Companies")}</h2>
                </div>

                {isLoading ? (
                    <div className="flex items-center justify-center py-12">
                        <Loader2 className="text-light-500 h-8 w-8 animate-spin" />
                    </div>
                ) : allCompanies.length > 0 ? (
                    <DndContext
                        sensors={dragSensors}
                        collisionDetection={closestCenter}
                        onDragEnd={handleDragEnd}
                    >
                        <SortableContext
                            items={allCompanies.map((company) => company._id)}
                            strategy={verticalListSortingStrategy}
                        >
                            <div className="space-y-2">
                                {allCompanies.map((company) => (
                                    <SortableCompanyRow
                                        key={company._id}
                                        company={company}
                                        reorderLabel={tr("reorder_company", "Reorder company")}
                                        disabled={!canReorder}
                                        isReordering={isReordering}
                                        onEdit={openEditModal}
                                        onRemove={remove}
                                        personLabel={kindLabels.person}
                                    />
                                ))}
                            </div>
                        </SortableContext>
                    </DndContext>
                ) : (
                    <p className="text-sm text-light-600 dark:text-dark-300">
                        {tr("no_project_companies", "No project companies defined yet.")}
                    </p>
                )}
            </div>

            {/* Edit Company Modal */}
            {editingCompany && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) closeEditModal();
                    }}
                >
                    <div className="relative w-full max-w-2xl rounded-2xl bg-white shadow-xl dark:bg-dark-800">
                        {/* Modal Header */}
                        <div className="flex items-center justify-between border-b border-light-200 px-6 py-4 dark:border-dark-700">
                            <div>
                                <h3 className="text-xl font-semibold text-light-900 dark:text-dark-50">
                                    {tr("edit_company", "Edit Company")}
                                </h3>
                                <p className="mt-1 text-sm text-light-500 dark:text-dark-400">
                                    {tr("edit_company_sub", "Update company details")}
                                </p>
                            </div>
                            <button
                                onClick={closeEditModal}
                                className="rounded-lg p-1 text-light-400 hover:bg-light-100 hover:text-light-600 dark:text-dark-500 dark:hover:bg-dark-700 dark:hover:text-dark-300"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        {/* Modal Body */}
                        <div className="max-h-[70vh] space-y-5 overflow-y-auto p-6">
                            {error && (
                                <div className="rounded-lg border border-danger-200 bg-danger-50 px-4 py-3 text-danger-700 dark:border-danger-800 dark:bg-danger-900/20 dark:text-danger-200">
                                    {error}
                                </div>
                            )}

                            <div className="grid gap-5 md:grid-cols-2">
                                <div>
                                    <label className="mb-2 block text-sm font-medium text-light-700 dark:text-dark-300">
                                        {tr("project_company_name_en", "Name (English)")} <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        value={editNameEn}
                                        onChange={(e) => setEditNameEn(e.target.value)}
                                        onKeyDown={handleEditKeyDown}
                                        className="w-full rounded-lg border border-light-300 px-4 py-2 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-dark-600 dark:bg-dark-700 dark:text-light-100"
                                        placeholder={tr("project_company_name_en", "Name (English)")}
                                    />
                                </div>

                                <div>
                                    <label className="mb-2 block text-sm font-medium text-light-700 dark:text-dark-300">
                                        {tr("project_company_name_ar", "Name (Arabic)")} <span className="text-red-500">*</span>
                                    </label>
                                    <input
                                        value={editNameAr}
                                        onChange={(e) => setEditNameAr(e.target.value)}
                                        onKeyDown={handleEditKeyDown}
                                        className="w-full rounded-lg border border-light-300 px-4 py-2 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-dark-600 dark:bg-dark-700 dark:text-light-100"
                                        placeholder={tr("project_company_name_ar", "Name (Arabic)")}
                                        dir="rtl"
                                    />
                                </div>

                                <div>
                                    <label className="mb-2 block text-sm font-medium text-light-700 dark:text-dark-300">
                                        {tr("project_company_field", "Field")}
                                    </label>
                                    <input
                                        value={editField}
                                        onChange={(e) => setEditField(e.target.value)}
                                        onKeyDown={handleEditKeyDown}
                                        className="w-full rounded-lg border border-light-300 px-4 py-2 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-dark-600 dark:bg-dark-700 dark:text-light-100"
                                        placeholder={tr("project_company_field", "Field")}
                                    />
                                </div>

                                <div>
                                    <label className="mb-2 block text-sm font-medium text-light-700 dark:text-dark-300">
                                        {tr("project_company_field_ar", "Field (Arabic)")}
                                    </label>
                                    <input
                                        value={editFieldAr}
                                        onChange={(e) => setEditFieldAr(e.target.value)}
                                        onKeyDown={handleEditKeyDown}
                                        className="w-full rounded-lg border border-light-300 px-4 py-2 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-dark-600 dark:bg-dark-700 dark:text-light-100"
                                        placeholder={tr("project_company_field_ar", "Field (Arabic)")}
                                        dir="rtl"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="mb-2 block text-sm font-medium text-light-700 dark:text-dark-300">
                                    {tr("company_kind", "Type")}
                                </label>
                                <KindToggle value={editKind} onChange={setEditKind} labels={kindLabels} />
                                <p className="mt-1.5 text-xs text-light-500 dark:text-dark-400">{kindHint}</p>
                            </div>

                            <div>
                                <label className="mb-2 block text-sm font-medium text-light-700 dark:text-dark-300">
                                    {editKind === "person" ? tr("project_company_photo", "Photo") : tr("project_company_logo", "Logo")}
                                </label>
                                <div className="mb-2 flex items-center gap-3">
                                    {editLogo ? (
                                        <img
                                            src={editLogo}
                                            alt={tr("project_company_logo", "Logo")}
                                            className={`h-14 w-14 border border-light-200 object-cover dark:border-dark-700 ${editKind === "person" ? "rounded-full" : "rounded-xl"}`}
                                        />
                                    ) : (
                                        <div className={`flex h-14 w-14 items-center justify-center bg-light-100 text-light-500 dark:bg-dark-700 dark:text-dark-400 ${editKind === "person" ? "rounded-full" : "rounded-xl"}`}>
                                            {editKind === "person" ? <UserRound size={22} /> : <Building2 size={22} />}
                                        </div>
                                    )}
                                    {editLogo && editKind === "person" && (
                                        <button
                                            type="button"
                                            onClick={() => setCropping({ src: editLogo, target: "edit" })}
                                            className="btn-ghost text-xs"
                                        >
                                            {tr("adjust_crop", "Adjust crop")}
                                        </button>
                                    )}
                                    {editLogo && (
                                        <button
                                            type="button"
                                            onClick={() => setEditLogo("")}
                                            className="btn-ghost text-xs"
                                        >
                                            {tr("remove_logo", "Remove")}
                                        </button>
                                    )}
                                </div>
                                <input
                                    type="file"
                                    accept="image/*"
                                    onChange={(e) => handleLogoSelect(e, setEditLogo, editKind === "person" ? "edit" : undefined)}
                                    className="input w-full"
                                />
                            </div>
                        </div>

                        {/* Modal Footer */}
                        <div className="flex justify-end gap-3 border-t border-light-200 px-6 py-4 dark:border-dark-700">
                            <button
                                onClick={closeEditModal}
                                className="rounded-lg border border-light-300 px-4 py-2 text-sm font-medium text-light-700 transition-colors hover:bg-light-50 dark:border-dark-600 dark:text-dark-300 dark:hover:bg-dark-700"
                            >
                                {tr("cancel", "Cancel")}
                            </button>
                            <button
                                onClick={saveEdit}
                                disabled={isSaving}
                                className="rounded-lg bg-primary-500 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-600 disabled:opacity-50"
                            >
                                {isSaving ? (
                                    <div className="flex items-center gap-2">
                                        <Loader2 size={16} className="animate-spin" />
                                        <span>{tr("saving", "Saving...")}</span>
                                    </div>
                                ) : (
                                    <div className="flex items-center gap-2">
                                        <Check size={16} />
                                        <span>{tr("save_changes", "Save Changes")}</span>
                                    </div>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Crop a person's photo, with a preview of how the website shows it */}
            {cropping && (
                <div
                    className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
                    onClick={(e) => {
                        if (e.target === e.currentTarget && !cropBusy) setCropping(null);
                    }}
                >
                    <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl dark:bg-dark-800">
                        <h3 className="mb-4 text-lg font-semibold text-light-900 dark:text-dark-50">
                            {tr("crop_person_photo", "Crop photo")}
                        </h3>
                        <AdjustPhoto
                            src={cropping.src}
                            tr={tr}
                            busy={cropBusy}
                            onBack={() => setCropping(null)}
                            onConfirm={saveCrop}
                            preview={(circle) => {
                                const isInput = cropping.target === "input";
                                const name = (isInput ? inputNameEn : editNameEn) || tr("project_company_name_en", "Name");
                                const field = isInput ? inputField : editField;
                                return (
                                    <div className="flex w-[260px] flex-col gap-4 rounded-2xl border border-light-200 bg-[#fafafa] p-5 text-neutral-800">
                                        <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                                            {tr("cast_photo_preview", "On the website")}
                                        </p>
                                        <div className="flex items-center gap-3">
                                            {circle(56, true)}
                                            <div className="min-w-0">
                                                <p className="truncate text-sm font-bold capitalize text-neutral-700">{name}</p>
                                                {field && <p className="truncate text-xs capitalize text-neutral-500">{field}</p>}
                                            </div>
                                        </div>
                                        <div className="flex flex-col items-center gap-2 rounded-xl bg-[#05060a] p-4">
                                            {circle(120)}
                                            <p className="text-xs text-neutral-400">
                                                {tr("cast_photo_preview_tap", "Opens in colour when tapped")}
                                            </p>
                                        </div>
                                    </div>
                                );
                            }}
                        />
                    </div>
                </div>
            )}

            <UploadProgressOverlay
                open={logoUpload.open}
                progress={logoUpload.progress}
                estimatedSecondsLeft={logoUpload.estimatedSecondsLeft}
                title={logoUpload.title || tr("uploading_logo", "Uploading logo...")}
                label={logoUpload.label}
            />
        </div>
    );
};

export default ProjectCompaniesPage;
