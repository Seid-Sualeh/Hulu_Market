export type InstructorApplicationStatus = "pending" | "approved" | "rejected";
export type InstructorProfileStatus = "approved" | "suspended";

export const ACADEMY_EXPERTISE_CATEGORIES = [
  "Web Development",
  "Full-Stack Development",
  "Mobile App Development",
  "UI/UX Design",
  "Programming Fundamentals",
  "Database Administration",
  "Language Learning",
  "Mathematics",
  "Computer and Digital Skills",
  "Business and Entrepreneurship",
  "Academic and Professional Training",
  "Health Education",
  "Islamic and General Education",
] as const;

export const ACADEMY_OTHER_CATEGORY = "Other";

export interface SubmitInstructorApplicationInput {
  fullName: string;
  headline: string;
  biography: string;
  expertiseCategories: string[];
  otherExpertiseCategory?: string | null;
  portfolioUrl?: string | null;
  ownershipDeclared: boolean;
}

export interface InstructorApplicationRecord {
  id: number;
  userId: number;
  fullName: string;
  headline: string;
  biography: string;
  expertiseCategories: string[];
  portfolioUrl: string | null;
  ownershipDeclared: boolean;
  declaredAt: string | null;
  status: InstructorApplicationStatus;
  reviewedBy?: number | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminInstructorApplicationSummary extends InstructorApplicationRecord {
  applicantEmail: string;
  applicantFirstName: string;
  applicantLastName: string;
  instructorProfileStatus: InstructorProfileStatus | null;
}

export interface InstructorProfileSummary {
  id: number;
  userId: number;
  applicationId: number;
  status: InstructorProfileStatus;
  approvedAt: string;
  suspendedAt: string | null;
  suspensionReason: string | null;
}

export interface AcademyAuditLogRecord {
  id: number;
  actorId: number;
  actorRole: "user" | "admin";
  action: string;
  targetType: string;
  targetId: number;
  targetUserId: number;
  note: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

// ============================================================================
// PHASE 2: COURSE AUTHORING & CURRICULUM TYPES
// ============================================================================

export type CourseLevel = "Beginner" | "Intermediate" | "Advanced";
export type CourseStatus =
  | "draft"
  | "pending_review"
  | "active"
  | "inactive"
  | "rejected"
  | "withdrawn";

export const COURSE_ARTWORK_VARIANTS = [
  "web",
  "fullstack",
  "mobile",
  "design",
  "programming",
  "database",
  "language",
  "math",
  "digital",
  "business",
  "academic",
  "health",
  "islamic",
] as const;

export type CourseArtworkVariant = (typeof COURSE_ARTWORK_VARIANTS)[number];

export const PHASE_ICON_KEYS = ["globe", "code", "layout", "server", "rocket"] as const;
export type PhaseIconKey = (typeof PHASE_ICON_KEYS)[number];

export interface AcademyLearningResourceRecord {
  id: number;
  courseId: number;
  topicId: number;
  title: string;
  originalFilename: string;
  fileFormat: string;
  mimeType: string;
  fileSizeBytes: number;
  resourceNumber: number;
  checksumSha256: string;
  createdAt: string;
  updatedAt: string;
}

export interface AcademyVideoRecord {
  id: number;
  courseId: number;
  topicId: number;
  videoNumber: number;
  title: string;
  description: string | null;
  url: string;
  youtubeVideoId: string;
  createdAt: string;
  updatedAt: string;
}

export interface AcademyTopicRecord {
  id: number;
  courseId: number;
  phaseId: number;
  topicNumber: number;
  title: string;
  description: string | null;
  videos: AcademyVideoRecord[];
  resources: AcademyLearningResourceRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface AcademyPhaseRecord {
  id: number;
  courseId: number;
  phaseNumber: number;
  title: string;
  shortDescription: string;
  iconKey: PhaseIconKey;
  coverImageUrl?: string | null;
  topics: AcademyTopicRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface AcademyCourseRecord {
  id: number;
  instructorId: number;
  title: string;
  slug: string;
  category: string;
  shortDescription: string;
  summary: string;
  learningObjectives: string[];
  level: CourseLevel;
  language: string;
  duration: string;
  artworkVariant: CourseArtworkVariant;
  coverImageUrl?: string | null;
  price: number;
  ownershipDeclared: boolean;
  declaredAt: string | null;
  status: CourseStatus;
  currentVersion: number;
  approvedVersionId?: number | null;
  hasEditableUpdateDraft?: boolean;
  hasPendingSubmission?: boolean;
  latestRejectionReason?: string | null;
  phasesCount?: number;
  phases?: AcademyPhaseRecord[];
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// PHASE 3: MODERATION & IMMUTABLE COURSE VERSIONS
// ============================================================================

export type CourseUpdateType = "initial" | "correction" | "scope_expansion";
export type CourseVersionModerationStatus =
  | "draft"
  | "pending_review"
  | "approved"
  | "rejected"
  | "withdrawn";

export interface AcademyCourseVersionRecord {
  id: number;
  courseId: number;
  versionNumber: number;
  updateType: CourseUpdateType;
  changeSummary: string | null;
  title: string;
  category: string;
  shortDescription: string;
  summary: string;
  learningObjectives: string[];
  level: CourseLevel;
  language: string;
  duration: string;
  artworkVariant: CourseArtworkVariant;
  coverImageUrl?: string | null;
  price: number;
  curriculumSnapshot: AcademyPhaseRecord[];
  moderationStatus: CourseVersionModerationStatus;
  submittedBy: number;
  submittedAt: string | null;
  reviewedBy?: number | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
}
