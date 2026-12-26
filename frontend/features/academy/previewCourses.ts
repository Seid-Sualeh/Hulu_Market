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

export interface PreviewCourseVideo {
  title: string;
  url: string;
}

export type PhaseIconKey = "globe" | "code" | "layout" | "server" | "rocket";

export interface PreviewCourseTopic {
  title: string;
  videos: PreviewCourseVideo[];
  notesUrl: string;
}

export interface PreviewCoursePhase {
  phaseNumber: number;
  title: string;
  shortDescription: string;
  iconKey: PhaseIconKey;
  coverImageUrl?: string | null;
  topics: PreviewCourseTopic[];
}

function createPreviewTopics(
  titles: string[],
  videosByTopic: Record<string, PreviewCourseVideo[]> = {}
): PreviewCourseTopic[] {
  return titles.map((title) => ({
    title,
    videos: videosByTopic[title] ?? [],
    notesUrl: "",
  }));
}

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
  courseId?: number;
  price?: number;
  coverImageUrl?: string | null;
  slug?: string;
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
  phases?: PreviewCoursePhase[];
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
    slug: "full-stack-web-development",
    title: "Full-Stack Web Development",
    category: "Full-Stack Development",
    shortDescription:
      "Design complete web platforms from frontend UI to REST APIs and relational database persistence.",
    instructorPlaceholder: "Instructor TBA · Engineering Track",
    level: "Intermediate",
    language: "English",
    phasesCount: 5,
    duration: "6 Months",
    status: "Active",
    artworkVariant: "fullstack",
    summary:
      "Follow a structured path from web foundations to full-stack applications, using HTML, CSS, Bootstrap, JavaScript, Node.js, Express, MySQL, and React.",
    phases: [
      {
        phaseNumber: 1,
        title: "Building Static Websites with HTML, CSS & Bootstrap",
        shortDescription:
          "Learn how web pages are structured with HTML, styled with CSS, and built faster with Bootstrap. Get familiar with VS Code and browser developer tools along the way.",
        iconKey: "globe",
        topics: createPreviewTopics(
          [
            "How the Web Works",
            "HTML Fundamentals",
            "CSS Fundamentals",
            "Bootstrap Framework",
            "VS Code and Browser Developer Tools",
          ],
          {
            "HTML Fundamentals": [
              {
                title: "Basic HTML Part 1 Introduction to htlm",
                url: "https://youtu.be/PPSSTZiWWB0?si=az3eRopun3SM03Am",
              },
              {
                title: "Basic HTML Part 2",
                url: "https://youtu.be/HKswQcYX0SA?si=w3um9jZVASUXwDel",
              },
              {
                title: "Basic HTML Part 3",
                url: "https://youtu.be/HKswQcYX0SA?si=w3um9jZVASUXwDel",
              },
              {
                title: "Basic HTML Part 4",
                url: "https://youtu.be/HKswQcYX0SA?si=w3um9jZVASUXwDel",
              },
              {
                title: "Basic HTML Part 5",
                url: "https://youtu.be/HKswQcYX0SA?si=w3um9jZVASUXwDel",
              },
              {
                title: "Basic HTML Part 6",
                url: "https://youtu.be/HKswQcYX0SA?si=w3um9jZVASUXwDel",
              },
            ],
          },
        ),
      },
      {
        phaseNumber: 2,
        title: "Learn Coding with JavaScript",
        shortDescription:
          "Build JavaScript foundations and learn to add dynamic behavior to websites with modern language features and browser APIs.",
        iconKey: "code",
        topics: createPreviewTopics([
          "JavaScript Fundamentals",
          "Variables and Data Types",
          "Functions and Events",
          "DOM Manipulation",
          "Modern JavaScript Syntax",
        ]),
      },
      {
        phaseNumber: 3,
        title: "Node, Express, MySQL and React.js",
        shortDescription:
          "Explore the technologies used to build full-stack applications, from React interfaces and Node.js services to Express APIs and MySQL data.",
        iconKey: "server",
        topics: createPreviewTopics([
          "Node.js Fundamentals",
          "Express.js",
          "MySQL Database Basics",
          "React.js Fundamentals",
          "Connecting Frontend and Backend",
        ]),
      },
      {
        phaseNumber: 4,
        title: "The Project Phase: Building Full-Stack Applications",
        shortDescription:
          "Bring frontend and backend skills together in practical applications, planning features and integrating the pieces into a complete project.",
        iconKey: "layout",
        topics: createPreviewTopics([
          "Project Planning",
          "Frontend Application",
          "Backend API",
          "Database Integration",
          "Testing and Deployment",
        ]),
      },
      {
        phaseNumber: 5,
        title: "Abe Garage Project: Auto Repair Shop Application",
        shortDescription:
          "Build a full-stack application for an auto repair shop to organize staff, customers, orders, and services, then prepare the project for deployment.",
        iconKey: "rocket",
        topics: createPreviewTopics([
          "Auto Repair Shop Requirements",
          "Staff and Customer Management",
          "Orders and Services",
          "Full-Stack Project Build",
          "Application Deployment",
        ]),
      },
    ],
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

export function getPreviewCourseBySlug(slug: string): PreviewCourseItem | undefined {
  return PREVIEW_COURSES.find((course) => course.slug === slug);
}
