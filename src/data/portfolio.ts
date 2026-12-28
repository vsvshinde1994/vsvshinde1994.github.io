export interface PortfolioLink {
  label: string;
  href: string;
  external?: boolean;
  download?: boolean;
}

export interface ExperienceItem {
  company: string;
  role: string;
  period: string;
  location: string;
  summary?: string;
  highlights: string[];
  tags: string[];
}

export interface ProjectItem {
  id: string;
  title: string;
  subtitle: string;
  problem: string;
  architecture: string;
  outcome: string;
  tags: string[];
  githubUrl?: string;
  liveUrl?: string;
  status?: string;
}

export interface SkillGroup {
  category: string;
  description: string;
  skills: string[];
}

export interface EducationItem {
  degree: string;
  institution: string;
  period: string;
  location: string;
}

export interface PortfolioData {
  profile: {
    name: string;
    shortLocation: string;
    availabilityLabel: string;
    eyebrow: string;
    headline: string;
    subheadline: string;
    valueProp: string;
    email: string;
    phoneDisplay: string;
    phoneHref: string;
    resumeUrl: string;
    githubUrl: string;
    linkedinUrl: string;
    siteTitle: string;
    siteDescription: string;
    targetRoles: string;
  };
  metrics: {
    value: string;
    label: string;
  }[];
  experience: ExperienceItem[];
  education: EducationItem;
  projects: ProjectItem[];
  skills: SkillGroup[];
  footerNote: string;
}

/**
 * Single source of truth for all portfolio content.
 * Updated via the Site Content & CV Sync Agent — review PR diffs before merging.
 */
export const portfolio: PortfolioData = {
  "profile": {
    "name": "Vishal Shinde",
    "shortLocation": "Pune, IN",
    "availabilityLabel": "Open to Senior / Staff / Lead Frontend roles",
    "eyebrow": "Sr. Staff Software Development Engineer · 10+ Years · Pune",
    "headline": "Senior Frontend & UI Architecture Engineer",
    "subheadline": "React, TypeScript, Design Systems & GenAI Workflows",
    "valueProp": "I architect high-throughput enterprise cloud security interfaces, reusable design systems, and secure full-stack workflows—turning complex product surfaces into fast, maintainable web applications.",
    "email": "vsvshinde15@gmail.com",
    "phoneDisplay": "+91 9518516315",
    "phoneHref": "tel:+919518516315",
    "resumeUrl": "./Vishal_Shinde_Resume.pdf",
    "githubUrl": "https://github.com/vsvshinde1994",
    "linkedinUrl": "https://www.linkedin.com/in/vishal-shinde15/",
    "siteTitle": "Vishal Shinde — Senior Frontend & UI Architecture Engineer",
    "siteDescription": "Interactive portfolio of Vishal Shinde, Sr. Staff Software Development Engineer. Updated chat agent interface with transparent background and cached owner authentication.",
    "targetRoles": "Currently exploring Senior, Staff, and Lead Frontend / UI Architecture opportunities. Ask the chatbot anything about my background!"
  },
  "metrics": [
    {
      "value": "10+ yrs",
      "label": "Frontend & UI Architecture"
    },
    {
      "value": "~25–30%",
      "label": "UI Delivery & Bundle Gains"
    },
    {
      "value": "Ex-Zscaler",
      "label": "Enterprise Cloud Security UI"
    }
  ],
  "experience": [
    {
      "company": "Zscaler",
      "role": "Sr. Staff Software Development Engineer",
      "period": "06/2021 – Present",
      "location": "Pune, India",
      "summary": "Leading frontend architecture and reusable platform components for enterprise Data Security Posture Management (DSPM) workflows.",
      "highlights": [
        "Migrated core product surfaces to Nimbus Core with responsive design tokens, file upload flows, and localization (i18n), cutting duplicated UI code by ~30% and accelerating cross-team delivery by ~25%.",
        "Architected and scaled the DSPM Investigation Query Builder Wrapper supporting complex predicates, resource types, and schema-driven validations, reducing query-related defects by ~25%.",
        "Owned foundational modules—User Management, Asset Inventory, JWT-based Authentication, and context-aware Session Management—hardening state reliability across high-traffic security workflows.",
        "Integrated Sentry error observability and tuned Webpack code-splitting/bundling pipelines to trim initial bundle overhead by ~20% and surface regressions earlier in release cycles.",
        "Championed AI-assisted engineering workflows (Cursor, Claude Code) for refactoring, code reviews, and test scaffolding, boosting day-to-day PR velocity by ~20–25%."
      ],
      "tags": [
        "React",
        "TypeScript",
        "Nimbus Core",
        "Design Tokens",
        "DSPM",
        "Webpack",
        "Sentry",
        "i18n"
      ]
    },
    {
      "company": "CodeAstu Technologies",
      "role": "Software Developer",
      "period": "09/2019 – 06/2021",
      "location": "Pune, India",
      "highlights": [
        "Spearheaded end-to-end delivery of core healthcare modules from the ground up, including Drug Basket, Prescription, User Account, and Authentication flows.",
        "Engineered a Node.js BFF (Backend for Frontend) layer to secure upstream API calls and aggregate payloads, reducing client-perceived API response times by ~25%.",
        "Partnered with backend and product teams to integrate RESTful APIs and ensure responsive, reliable UX across desktop and mobile viewports."
      ],
      "tags": [
        "React",
        "Redux",
        "Node.js BFF",
        "REST APIs",
        "Responsive UI"
      ]
    },
    {
      "company": "MangoApps",
      "role": "Software Developer",
      "period": "03/2018 – 08/2019",
      "location": "Pune, India",
      "highlights": [
        "Delivered and maintained collaboration modules including Advanced Search, Embed Post, and Template workflows across the enterprise suite.",
        "Built a reusable, drop-in search and filtering architecture from scratch, reducing integration effort for adjacent modules by ~30%.",
        "Reduced JavaScript bundle size by ~20–25% via code optimization and shared component extraction while raising stability with unit tests and structured code reviews."
      ],
      "tags": [
        "React",
        "JavaScript",
        "Search Architecture",
        "Unit Testing"
      ]
    },
    {
      "company": "Webonise Lab",
      "role": "Front-end Engineer",
      "period": "08/2016 – 03/2018",
      "location": "Pune, India",
      "highlights": [
        "Engineered a responsive, cross-browser web platform for a leading international aircraft brokerage and aviation consulting firm.",
        "Built a fast React Aircraft Search & Filter experience, streamlining multi-criteria discovery and improving user search efficiency by ~25%.",
        "Optimized front-end assets and collaborated closely with designers to deliver pixel-accurate, accessible interfaces."
      ],
      "tags": [
        "React",
        "SCSS/SASS",
        "Accessibility",
        "Asset Optimization"
      ]
    }
  ],
  "education": {
    "degree": "B.E. (Information Technology)",
    "institution": "Pune Institute of Computer Technology (PICT)",
    "period": "2012 – 2016",
    "location": "Pune, India"
  },
  "projects": [
    {
      "id": "gemini-rag-eval",
      "title": "gemini-rag-eval",
      "subtitle": "Full-Stack GenAI / RAG Evaluation App",
      "problem": "Teams shipping Retrieval-Augmented Generation workflows struggle to objectively detect hallucinations, citation drift, and prompt regressions before deployment.",
      "architecture": "Structured evaluation pipeline built with Next.js, TypeScript, and Gemini models to run repeatable dataset checks, inspect retrieved context alongside model output, and score groundedness.",
      "outcome": "Replaces ad-hoc manual prompt checking with deterministic, side-by-side regression runs—designed to cut eval turnaround time by ~30%.",
      "tags": [
        "Next.js",
        "TypeScript",
        "Gemini API",
        "RAG",
        "Evaluation"
      ],
      "githubUrl": "https://github.com/vsvshinde1994",
      "status": "Featured AI Project"
    },
    {
      "id": "enrichment-lookup-coordinator",
      "title": "Enrichment-Lookup-Coordinator",
      "subtitle": "Quota-Aware Coordination System",
      "problem": "Security and threat-intelligence enrichments frequently hit third-party rate limits, causing duplicate requests, stalled queues, and inconsistent lookup states under concurrent load.",
      "architecture": "Full-stack lookup coordinator managing queued enrichment jobs, lease expiration timers, idempotent deduplication, and provider quota enforcement across concurrent workers.",
      "outcome": "Prevents redundant upstream calls under burst traffic and ensures predictable, auditable processing without exhausting external API budgets.",
      "tags": [
        "TypeScript",
        "Node.js",
        "Concurrency",
        "Leases & Queues",
        "Idempotency"
      ],
      "githubUrl": "https://github.com/vsvshinde1994/Enrichment-Lookup-Coordinator",
      "status": "Open Source Repo"
    },
    {
      "id": "investigation-query-builder",
      "title": "Investigation Query Builder Wrapper",
      "subtitle": "Enterprise DSPM Architecture Case Study",
      "problem": "Security analysts needed to compose deeply nested policy and investigation filters across heterogeneous data resources without fighting fragile, form-specific logic.",
      "architecture": "Config-driven React/TypeScript wrapper abstracting predicate trees, resource selectors, and declarative validation rules behind a single composable API.",
      "outcome": "Standardized filter UX across DSPM workflows, cutting duplicated validation logic by ~30% and lowering query-related UI bugs by ~25%.",
      "tags": [
        "React",
        "TypeScript",
        "Schema Validation",
        "Enterprise UI"
      ],
      "status": "Architecture Case Study"
    },
    {
      "id": "nimbus-core-migration",
      "title": "Nimbus Core Design System Migration",
      "subtitle": "Component Library & Token Architecture",
      "problem": "Inconsistent styling, scattered primitives, and rigid theming slowed feature velocity and increased maintenance cost across multiple enterprise cloud UI surfaces.",
      "architecture": "Incremental migration to Nimbus Core backed by responsive design tokens, Storybook documentation, accessible component contracts, and i18n-ready primitives.",
      "outcome": "Improved visual consistency across modules, accelerating reusable feature delivery by ~25% and trimming duplicate component CSS/JS overhead.",
      "tags": [
        "Design Systems",
        "Design Tokens",
        "Storybook",
        "i18n",
        "SCSS"
      ],
      "status": "Platform Case Study"
    }
  ],
  "skills": [
    {
      "category": "Frontend Core",
      "description": "Daily production stack for complex web apps",
      "skills": [
        "React.js",
        "Next.js",
        "TypeScript",
        "Redux",
        "JavaScript (ESNext)",
        "SCSS / SASS",
        "Semantic HTML5"
      ]
    },
    {
      "category": "Architecture & Systems",
      "description": "Patterns for scale, security, and maintainability",
      "skills": [
        "Design Systems (Nimbus Core)",
        "Responsive Design Tokens",
        "Query Builder Architecture",
        "Node.js BFF",
        "JWT Auth & Session Mgmt",
        "i18n / Localization",
        "RESTful APIs"
      ]
    },
    {
      "category": "AI / Full-Stack",
      "description": "Modern engineering & GenAI workflows",
      "skills": [
        "GenAI & RAG Evaluation",
        "Cursor",
        "Claude Code",
        "Node.js",
        "Prompt & Eval Pipelines",
        "Concurrency & Queues"
      ]
    },
    {
      "category": "Tooling & Quality",
      "description": "Performance, reliability, and CI/CD discipline",
      "skills": [
        "Webpack",
        "Playwright",
        "Storybook",
        "Sentry",
        "ESLint",
        "NPM",
        "Bitbucket (CI/CD)",
        "JIRA"
      ]
    }
  ],
  "footerNote": "Built with Next.js, TypeScript, and Tailwind CSS · Static export deployed via GitHub Actions."
};
