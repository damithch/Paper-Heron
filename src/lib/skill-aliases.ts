/**
 * Starter alias list: spellings that mean the same skill ("same"), and skills that are
 * related but never count as the term itself ("related"). The key is the canonical name
 * that master CV bullets use in their `skills` tags. Holds no personal data.
 * Seed it with `npm run db:seed-aliases`; it grows from use in later phases.
 */
export type AliasEntry = { same?: string[]; related?: string[] };

export const skillAliases: Record<string, AliasEntry> = {
  // Languages
  JavaScript: { same: ["JS", "ECMAScript", "ES6"], related: ["TypeScript"] },
  TypeScript: { same: ["TS"], related: ["JavaScript"] },
  Python: { same: ["Python 3", "Python3"] },
  Java: { same: ["Java SE", "Core Java"], related: ["Kotlin", "Spring Boot"] },
  Kotlin: { related: ["Java", "Android"] },
  "C#": { same: ["CSharp", "C Sharp"], related: [".NET"] },
  Go: { same: ["Golang"] },
  Dart: { related: ["Flutter"] },
  SQL: { same: ["Structured Query Language"], related: ["PostgreSQL", "MySQL"] },
  Bash: { same: ["Shell scripting", "Shell", "sh"], related: ["Linux"] },
  HTML: { same: ["HTML5"] },
  CSS: { same: ["CSS3"], related: ["Tailwind CSS", "Bootstrap"] },

  // Web and backend
  "Node.js": { same: ["Node", "NodeJS", "Node JS"], related: ["Express"] },
  Express: { same: ["Express.js", "ExpressJS"], related: ["Node.js"] },
  React: { same: ["React.js", "ReactJS"], related: ["Next.js", "React Native"] },
  "Next.js": { same: ["Next", "NextJS", "Next JS"], related: ["React"] },
  Angular: { same: ["Angular 2+", "AngularJS"] },
  Vite: { related: ["React"] },
  "Tailwind CSS": { same: ["Tailwind", "TailwindCSS"], related: ["CSS"] },
  Bootstrap: { related: ["CSS"] },
  "Spring Boot": { same: ["Spring", "SpringBoot", "Spring Framework"], related: ["Java"] },
  ".NET": { same: ["dotnet", "ASP.NET", "ASP.NET Core", ".NET Core"], related: ["C#"] },
  "REST APIs": { same: ["REST", "RESTful APIs", "RESTful", "REST API"] },
  GraphQL: {},
  Swagger: { same: ["OpenAPI"], related: ["REST APIs"] },
  JWT: { same: ["JSON Web Tokens", "JWT authentication"], related: ["Authentication"] },
  Authentication: { same: ["Auth", "Authorization", "AuthN", "AuthZ"], related: ["JWT", "OAuth", "Better Auth"] },
  OAuth: { same: ["OAuth 2.0", "OAuth2"], related: ["Authentication"] },
  "Better Auth": { related: ["Authentication"] },
  Microservices: { same: ["Microservice architecture"], related: ["Service-Oriented Architecture"] },
  "Service-Oriented Architecture": { same: ["SOA"], related: ["Microservices"] },
  "Clean Architecture": {},
  "Object-Oriented Programming": { same: ["OOP", "Object Oriented Programming"] },
  ORM: { same: ["Object-Relational Mapping"], related: ["Drizzle ORM", "Prisma"] },
  "Drizzle ORM": { same: ["Drizzle"], related: ["ORM"] },
  Prisma: { related: ["ORM"] },
  Stripe: { same: ["Stripe API"], related: ["Payments"] },
  Payments: { same: ["Payment processing", "Payment gateway"] },

  // Mobile
  "React Native": { related: ["React", "Expo"] },
  Expo: { related: ["React Native"] },
  Flutter: { related: ["Dart"] },
  Android: { same: ["Android development"], related: ["Android Studio", "Kotlin"] },
  "Android Studio": { related: ["Android"] },

  // Data
  PostgreSQL: { same: ["Postgres", "psql", "Postgre"], related: ["SQL", "Neon", "Supabase"] },
  MySQL: { related: ["SQL"] },
  Oracle: { same: ["Oracle Database", "Oracle DB"], related: ["SQL"] },
  MongoDB: { same: ["Mongo"], related: ["NoSQL"] },
  NoSQL: { related: ["MongoDB", "Firebase"] },
  Redis: {},
  Supabase: { related: ["PostgreSQL"] },
  Neon: { same: ["Neon Postgres"], related: ["PostgreSQL"] },
  Firebase: { same: ["Firestore", "Firebase Auth"], related: ["NoSQL"] },
  pgvector: { related: ["PostgreSQL", "Vector embeddings"] },
  "Excel/CSV import": { same: ["CSV import", "Excel import"] },

  // DevOps and cloud
  Docker: { same: ["Containers", "Containerization", "Docker Compose"], related: ["Kubernetes"] },
  Kubernetes: { same: ["K8s", "k8s", "Container orchestration"], related: ["Docker", "Helm"] },
  Helm: { related: ["Kubernetes"] },
  "CI/CD": {
    same: ["Continuous integration", "Continuous delivery", "Continuous deployment", "CI", "CD", "CI CD"],
    related: ["GitHub Actions", "Jenkins"],
  },
  "GitHub Actions": { same: ["GH Actions"], related: ["CI/CD"] },
  Jenkins: { related: ["CI/CD"] },
  GitLab: { same: ["GitLab CI"], related: ["CI/CD", "Git"] },
  Git: { same: ["Version control"], related: ["GitHub"] },
  GitHub: { related: ["Git"] },
  AWS: { same: ["Amazon Web Services"], related: ["Cloud"] },
  Azure: { same: ["Microsoft Azure"], related: ["Cloud"] },
  GCP: { same: ["Google Cloud", "Google Cloud Platform"], related: ["Cloud"] },
  Cloud: { same: ["Cloud computing", "Cloud-native"] },
  Vercel: { related: ["Cloud", "Serverless"] },
  Serverless: { same: ["AWS Lambda", "Serverless functions"], related: ["Cloud"] },
  Terraform: { same: ["Infrastructure as Code", "IaC"] },
  Ansible: { related: ["Terraform"] },
  Linux: { same: ["Unix", "Ubuntu"], related: ["Bash"] },
  Nginx: {},
  Prometheus: { related: ["Monitoring"] },
  Grafana: { related: ["Monitoring"] },
  Monitoring: { same: ["Observability", "Logging"] },
  "Cron jobs": { same: ["Cron", "Scheduled jobs"] },

  // AI
  "AI integration": { same: ["AI", "Generative AI", "GenAI", "LLM", "LLMs"] },
  MCP: { same: ["Model Context Protocol"], related: ["AI integration"] },
  RAG: { same: ["Retrieval-Augmented Generation", "Retrieval Augmented Generation"], related: ["Vector embeddings"] },
  "Vector embeddings": { same: ["Embeddings", "Semantic search"], related: ["RAG", "pgvector"] },
  Gemini: { same: ["Google Gemini", "Gemini AI"], related: ["AI integration"] },
  "Machine learning": { same: ["ML"], related: ["AI integration"] },

  // Tools and ways of working
  Telegram: { same: ["Telegram Bot API", "Telegram bot"] },
  "VS Code": { same: ["Visual Studio Code"] },
  Trello: {},
  Jira: {},
  "Jupyter Notebook": { same: ["Jupyter"] },
  Agile: { same: ["Scrum", "Agile methodology"] },
  "Remote work": { same: ["Remote", "Remote collaboration"] },

  // Soft skills
  "Problem solving": { same: ["Problem-solving"] },
  Communication: { same: ["Communication skills"] },
  "Team collaboration": { same: ["Teamwork", "Team player", "Collaboration"] },
  "Self learning": { same: ["Self-learning", "Fast learner", "Quick learner"] },
  "Client communication": { same: ["Client-facing", "Stakeholder communication"] },
};

/** Flattened rows for the skill_aliases table. The canonical name is also an alias of itself. */
export function aliasRows(): { skill: string; alias: string; relation: "same" | "related" }[] {
  const rows: { skill: string; alias: string; relation: "same" | "related" }[] = [];
  for (const [skill, entry] of Object.entries(skillAliases)) {
    rows.push({ skill, alias: skill, relation: "same" });
    for (const alias of entry.same ?? []) rows.push({ skill, alias, relation: "same" });
    for (const alias of entry.related ?? []) rows.push({ skill, alias, relation: "related" });
  }
  return rows;
}

export const canonicalSkills = Object.keys(skillAliases);
