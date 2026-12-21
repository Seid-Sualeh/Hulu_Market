/**
 * TEMPORARY DESIGN-PREVIEW DATA ONLY — Hulu Market Academy (Phase 1B)
 *
 * This isolated dataset is strictly for demonstrating the Hulu Market Academy
 * Course Catalogue UI prototype.
 *
 * It is NOT connected to any backend API, database table, or live marketplace
 * inventory, and must be replaced by real backend course data once authorized
 * in a future phase.
 */

export const ACADEMY_CATEGORIES = [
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

export type AcademyCategory = (typeof ACADEMY_CATEGORIES)[number];

export type PreviewCourseLevel = "Beginner" | "Intermediate" | "Advanced";
export type PreviewCourseStatus = "Active" | "Inactive";

export type CourseArtworkVariant =
  | "web"
  | "fullstack"
  | "mobile"
  | "design"
  | "programming"
  | "database"
  | "language"
  | "math"
  | "digital"
  | "business"
  | "academic"
  | "health"
  | "islamic";

export interface PreviewCourseItem {
  id: string;
  title: string;
  category: AcademyCategory;
  shortDescription: string;
  instructorPlaceholder: string;
  level: PreviewCourseLevel;
  language: string;
  phasesCount: number;
  duration: string;
  status: PreviewCourseStatus;
  artworkVariant: CourseArtworkVariant;
  summary: string;
}

export const PREVIEW_COURSES: PreviewCourseItem[] = [
  {
    id: "preview-modern-web-dev",
    title: "Modern Frontend Web Development",
    category: "Web Development",
    shortDescription:
      "Build responsive websites using semantic HTML, modern CSS layouts, and interactive JavaScript.",
    instructorPlaceholder: "Instructor TBA · Web Faculty",
    level: "Beginner",
    language: "English & Amharic",
    phasesCount: 4,
    duration: "8 Weeks",
    status: "Active",
    artworkVariant: "web",
    summary:
      "A structured introduction to responsive web interfaces, accessibility, and component-driven UI engineering.",
  },
  {
    id: "preview-fullstack-web-dev",
    title: "Full-Stack Web Application Engineering",
    category: "Full-Stack Development",
    shortDescription:
      "Design complete web platforms from frontend UI to REST APIs and relational database persistence.",
    instructorPlaceholder: "Instructor TBA · Engineering Track",
    level: "Intermediate",
    language: "English",
    phasesCount: 6,
    duration: "6 Months",
    status: "Active",
    artworkVariant: "fullstack",
    summary:
      "End-to-end engineering track covering TypeScript, modern React, server architecture, and deployment readiness.",
  },
  {
    id: "preview-mobile-app-dev",
    title: "Cross-Platform Mobile App Development",
    category: "Mobile App Development",
    shortDescription:
      "Create fast, mobile-first Android and iOS applications with clean navigation and offline support.",
    instructorPlaceholder: "Instructor TBA · Mobile Studio",
    level: "Intermediate",
    language: "English",
    phasesCount: 5,
    duration: "12 Weeks",
    status: "Inactive",
    artworkVariant: "mobile",
    summary:
      "Learn mobile UI patterns, state management, device APIs, and app store preparation step by step.",
  },
  {
    id: "preview-ui-ux-design",
    title: "Product UI/UX Design Foundations",
    category: "UI/UX Design",
    shortDescription:
      "Master user research, wireframing, visual hierarchy, and accessible design systems.",
    instructorPlaceholder: "Instructor TBA · Design Lab",
    level: "Beginner",
    language: "English & Amharic",
    phasesCount: 4,
    duration: "6 Weeks",
    status: "Active",
    artworkVariant: "design",
    summary:
      "Hands-on design principles for crafting intuitive mobile and web experiences with clean typography and color contrast.",
  },
  {
    id: "preview-programming-fundamentals",
    title: "Programming Fundamentals & Problem Solving",
    category: "Programming Fundamentals",
    shortDescription:
      "Start from zero with variables, control flow, functions, data structures, and algorithmic thinking.",
    instructorPlaceholder: "Instructor TBA · Core CS",
    level: "Beginner",
    language: "Amharic & English",
    phasesCount: 3,
    duration: "4 Weeks",
    status: "Active",
    artworkVariant: "programming",
    summary:
      "Ideal starting point for learners entering software development, focusing on clear logic and debugging habits.",
  },
  {
    id: "preview-database-administration",
    title: "Database Administration & SQL Mastery",
    category: "Database Administration",
    shortDescription:
      "Relational schema design, query optimization, indexing, backups, and production database reliability.",
    instructorPlaceholder: "Instructor TBA · Data Systems",
    level: "Intermediate",
    language: "English",
    phasesCount: 4,
    duration: "3 Months",
    status: "Active",
    artworkVariant: "database",
    summary:
      "Practical database engineering covering MySQL internals, transactions, security hardening, and performance tuning.",
  },
  {
    id: "preview-language-learning",
    title: "Practical English & Communication Skills",
    category: "Language Learning",
    shortDescription:
      "Improve everyday speaking, workplace writing, and comprehension for academic and career growth.",
    instructorPlaceholder: "Instructor TBA · Language Center",
    level: "Beginner",
    language: "English & Amharic",
    phasesCount: 4,
    duration: "8 Weeks",
    status: "Active",
    artworkVariant: "language",
    summary:
      "Structured vocabulary, grammar in context, and real-world communication exercises for Ethiopian learners.",
  },
  {
    id: "preview-applied-mathematics",
    title: "Applied Mathematics for Computing & Business",
    category: "Mathematics",
    shortDescription:
      "Strengthen algebra, discrete math, probability, and analytical problem-solving skills.",
    instructorPlaceholder: "Instructor TBA · Math Department",
    level: "Intermediate",
    language: "English",
    phasesCount: 4,
    duration: "10 Weeks",
    status: "Inactive",
    artworkVariant: "math",
    summary:
      "Clear, step-by-step mathematical foundations supporting software engineering, data analysis, and finance.",
  },
  {
    id: "preview-computer-digital-skills",
    title: "Essential Computer & Digital Productivity",
    category: "Computer and Digital Skills",
    shortDescription:
      "Build confidence with office tools, cloud documents, spreadsheets, and online digital safety.",
    instructorPlaceholder: "Instructor TBA · Digital Literacy",
    level: "Beginner",
    language: "Amharic",
    phasesCount: 3,
    duration: "3 Weeks",
    status: "Active",
    artworkVariant: "digital",
    summary:
      "Practical computer fluency for students, job seekers, and small business teams working in modern digital environments.",
  },
  {
    id: "preview-business-entrepreneurship",
    title: "Digital Business & Entrepreneurship",
    category: "Business and Entrepreneurship",
    shortDescription:
      "Learn market validation, digital commerce operations, pricing strategy, and customer trust.",
    instructorPlaceholder: "Instructor TBA · Business Track",
    level: "Intermediate",
    language: "Amharic & English",
    phasesCount: 4,
    duration: "6 Weeks",
    status: "Active",
    artworkVariant: "business",
    summary:
      "Designed for Ethiopian founders and online sellers building sustainable digital businesses.",
  },
  {
    id: "preview-academic-professional",
    title: "Career Readiness & Professional Training",
    category: "Academic and Professional Training",
    shortDescription:
      "Develop research methods, technical writing, portfolio presentation, and interview preparation.",
    instructorPlaceholder: "Instructor TBA · Career Mentors",
    level: "Advanced",
    language: "English",
    phasesCount: 3,
    duration: "4 Weeks",
    status: "Inactive",
    artworkVariant: "academic",
    summary:
      "Prepare for university projects, remote roles, and professional certifications with structured guidance.",
  },
  {
    id: "preview-health-education",
    title: "Community Health & Wellness Foundations",
    category: "Health Education",
    shortDescription:
      "Evidence-based public health awareness, preventive care principles, and family wellness education.",
    instructorPlaceholder: "Instructor TBA · Health Educators",
    level: "Beginner",
    language: "Amharic & English",
    phasesCount: 3,
    duration: "5 Weeks",
    status: "Active",
    artworkVariant: "health",
    summary:
      "Accessible, community-focused health literacy modules presented in clear, practical language.",
  },
  {
    id: "preview-islamic-general-ed",
    title: "Foundational Ethics & General Studies",
    category: "Islamic and General Education",
    shortDescription:
      "Explore foundational ethical principles, historical literacy, and balanced personal development.",
    instructorPlaceholder: "Instructor TBA · General Studies",
    level: "Beginner",
    language: "Amharic & Arabic/English",
    phasesCount: 4,
    duration: "8 Weeks",
    status: "Active",
    artworkVariant: "islamic",
    summary:
      "Structured introductory study modules supporting thoughtful learning, character, and community values.",
  },
];

export function filterPreviewCourses(
  courses: PreviewCourseItem[],
  selectedCategory: "All" | AcademyCategory,
  searchQuery: string
): PreviewCourseItem[] {
  const q = searchQuery.trim().toLowerCase();
  return courses.filter((course) => {
    const matchesCategory =
      selectedCategory === "All" || course.category === selectedCategory;
    if (!matchesCategory) return false;
    if (!q) return true;
    return (
      course.title.toLowerCase().includes(q) ||
      course.category.toLowerCase().includes(q) ||
      course.shortDescription.toLowerCase().includes(q)
    );
  });
}
