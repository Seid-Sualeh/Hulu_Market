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

export interface SubmitInstructorApplicationInput {
  fullName: string;
  headline: string;
  biography: string;
  expertiseCategories: string[];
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
