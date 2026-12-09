import axiosInstance from "../axios";

export interface ProjectCompany {
    _id: string;
    name: { en: string; ar: string } | string;
    logo?: string;
    field?: string;
    fieldAr?: string;
    // "person" (doctor, presenter...) shows on the website as a photo with name and field
    kind?: "brand" | "person";
    isHidden?: boolean;
    order?: number;
    createdAt?: string;
    updatedAt?: string;
}

export interface ProjectCompanyInput {
    name: { en: string; ar: string };
    logo?: string;
    field?: string;
    fieldAr?: string;
    kind?: "brand" | "person";
    isHidden?: boolean;
    order?: number | null;
}

const extractProjectCompanies = (payload: any): ProjectCompany[] => {
    if (Array.isArray(payload?.companies)) return payload.companies as ProjectCompany[];
    if (Array.isArray(payload?.data?.companies)) return payload.data.companies as ProjectCompany[];
    if (Array.isArray(payload?.projectCompanies)) return payload.projectCompanies as ProjectCompany[];
    if (Array.isArray(payload?.results)) return payload.results as ProjectCompany[];
    if (Array.isArray(payload?.data)) return payload.data as ProjectCompany[];
    if (Array.isArray(payload)) return payload as ProjectCompany[];
    return [];
};

export const getProjectCompanies = async (): Promise<ProjectCompany[]> => {
    const response = await axiosInstance.get("/project-companies", {
        params: { PageCount: "all" },
    });
    return extractProjectCompanies(response.data);
};

export const createProjectCompany = async (data: ProjectCompanyInput): Promise<ProjectCompany> => {
    const response = await axiosInstance.post("/project-companies", data);
    const raw = response.data?.company || response.data?.data || response.data;
    return raw as ProjectCompany;
};

export const updateProjectCompany = async (
    id: string,
    data: Partial<ProjectCompanyInput>,
): Promise<ProjectCompany> => {
    const response = await axiosInstance.put(`/project-companies/${id}`, data);
    const raw = response.data?.company || response.data?.data || response.data;
    return raw as ProjectCompany;
};

export const deleteProjectCompany = async (id: string): Promise<void> => {
    await axiosInstance.delete(`/project-companies/${id}`);
};

export const reorderProjectCompanies = async (orderedIds: string[]): Promise<{ success: true; orderedIds: string[] }> => {
    await axiosInstance.patch(
        "/project-companies/reorder",
        { items: orderedIds.map((id, index) => ({ id, order: index })) },
        { headers: { "x-silent": "1" } },
    );
    return { success: true, orderedIds };
};
