import { Material } from "./materialInterface";
import { CastMember } from "./castInterface";
import { CoverMedia } from "./coverMediaInterface";
import { ProjectCompany } from "../requests/projectCompaniesService";

export interface Project {
  id: string;
  name: string;
  description?: string;
  clientId?: string;
  parentProject?: string;
  rootOnly?: boolean;
  published?: boolean;
  order?: number;
  type?: string;
  category?: string;
  tag?: string;
  location?: string;
  subProjects?: Project[];
  client?: any;
  // Optional arrays used throughout the UI
  categories?: string[];
  tagsEn?: string[];
  tagsAr?: string[];
  types?: string[];
  // Media/materials associated with the project
  material?: Material[];
  // Cast / team members
  cast?: CastMember[];
  // Main cover/hero media
  mainCover?: CoverMedia;
  // Full main cover (original image before crop)
  fullMainCover?: CoverMedia;
  // Soft-delete flag
  deleted?: boolean;
  // Mongoose version key (if present)
  __v?: number;
  // Creator info
  createdBy?: { fullName?: string; name?: string; _id?: string } | string;
  createdAt?: string;
  updatedAt?: string;
  // Display extras
  icon?: string | null;
  isFeatured?: boolean;
  isHero?: boolean;
  hideClientName?: boolean;
  internalLayout?: number | null;
  // Project companies (multiple)
  company?: ProjectCompany[];
  // Shoot date
  shootedAt?: string;
  // Insights
  insights?: {
    accountsReached?: string;
    engagementRate?: string;
    ordersAndMessages?: string;
    impressions?: string;
  };
  // Localized fields
  localizedName?: { en: string; ar: string };
  localizedDescription?: { en: string; ar: string };
  localizedLocation?: { en: string; ar: string };
  // Client info (populated)
  clientName?: string;
  clientNameAr?: string;
}

export interface Material {
  _id?: string;
  id?: string;
  type?: 'photo' | 'video' | 'before_after' | 'text' | 'html' | 'bulk' | string;
  url?: string;
  thumbnail?: string;
  caption?: string;
  items?: MaterialPhotoItem[];
  textContent?: string;
  htmlContent?: string;
  before?: { url?: string; label?: string; type?: string };
  after?: { url?: string; label?: string; type?: string };
  mimeType?: string;
  size?: number;
  originalName?: string;
  order?: number;
  label?: string;
  description?: { en: string; ar: string } | string;
  viewStyle?: string;
}

export interface MaterialPhotoItem {
  url?: string;
  mimeType?: string;
  originalName?: string;
  size?: number;
  type?: 'photo';
}

export interface CastMember {
  _id?: string;
  id?: string;
  name?: string;
  title?: string[];
  order?: number;
  socialLinks?: { platform: string; url: string }[];
  photo?: any;
  [key: string]: any;
}

export interface CoverMedia {
  url?: string;
  mimeType?: string;
  originalName?: string;
  size?: number;
  croppedUrl?: string;
}

export interface ProjectCreate {
  name: string;
  description?: string;
  clientId?: string;
  parentProject?: string;
  type?: string;
  category?: string;
  tag?: string;
  location?: string;
  icon?: string | null;
  isFeatured?: boolean;
  isHero?: boolean;
  hideClientName?: boolean;
  internalLayout?: number | null;
  company?: Array<{ id: string; isHidden?: boolean }>; // Array of company objects with isHidden flag
  shootedAt?: string;
  insights?: {
    accountsReached?: string;
    engagementRate?: string;
    ordersAndMessages?: string;
    impressions?: string;
  };
}

export interface ProjectUpdate extends Partial<ProjectCreate> {}