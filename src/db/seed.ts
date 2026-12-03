import 'dotenv/config';
import { and, eq, inArray } from 'drizzle-orm';
import { db, pool, schema, withTransaction } from './index.ts';

type DeptSeed = {
  code: string;
  name: string;
  description: string;
};

type EmployeeSeed = {
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string;
  location: string;
  departmentCode: string;
  designation: string;
  joiningDate: string;
  employmentStatus: 'active' | 'on_leave' | 'archived';
  weeklyCapacityHours: number;
  bio: string;
  archivedAt: Date | null;
};

type SkillSeed = {
  name: string;
  category:
    | 'Engineering'
    | 'Product'
    | 'Design'
    | 'Data'
    | 'Leadership'
    | 'Operations';
  description: string;
};

const DEPARTMENTS: DeptSeed[] = [
  {
    code: 'ENG',
    name: 'Engineering',
    description:
      'Core platform architecture, backend APIs, web applications, and cloud infrastructure.',
  },
  {
    code: 'AID',
    name: 'Artificial Intelligence & Data',
    description:
      'Applied machine learning, natural language processing, analytics pipelines, and decision intelligence.',
  },
  {
    code: 'PRD',
    name: 'Product & Design',
    description:
      'Product strategy, user experience research, interface design systems, and accessibility.',
  },
  {
    code: 'HRS',
    name: 'Human Resources',
    description:
      'Talent acquisition, people operations, learning enablement, and workplace culture.',
  },
  {
    code: 'MKT',
    name: 'Marketing',
    description:
      'Brand communications, product marketing, customer advocacy, and growth campaigns.',
  },
  {
    code: 'OPS',
    name: 'Operations',
    description:
      'Business operations, delivery governance, vendor coordination, and process reliability.',
  },
];

const EMPLOYEES: EmployeeSeed[] = [
  // Engineering (5 employees: 4 active, 1 archived)
  {
    employeeCode: 'KS-1001',
    fullName: 'Aarav Deshmukh',
    email: 'aarav.deshmukh@example.com',
    phone: '+1-555-0101',
    location: 'Bengaluru',
    departmentCode: 'ENG',
    designation: 'Principal Platform Engineer',
    joiningDate: '2022-03-14',
    employmentStatus: 'active',
    weeklyCapacityHours: 40,
    bio: 'Leads core backend architecture, API reliability, and PostgreSQL performance tuning.',
    archivedAt: null,
  },
  {
    employeeCode: 'KS-1002',
    fullName: 'Meera Nair',
    email: 'meera.nair@example.com',
    phone: '+1-555-0102',
    location: 'Bengaluru',
    departmentCode: 'ENG',
    designation: 'Senior Frontend Engineer',
    joiningDate: '2023-01-09',
    employmentStatus: 'active',
    weeklyCapacityHours: 40,
    bio: 'Specialises in React component architecture, accessible design systems, and TypeScript tooling.',
    archivedAt: null,
  },
  {
    employeeCode: 'KS-1003',
    fullName: 'Rohan Kulkarni',
    email: 'rohan.kulkarni@example.com',
    phone: '+1-555-0103',
    location: 'Pune',
    departmentCode: 'ENG',
    designation: 'Backend Software Engineer',
    joiningDate: '2024-06-03',
    employmentStatus: 'active',
    weeklyCapacityHours: 40,
    bio: 'Builds Node.js and Java microservices with focus on automated integration testing.',
    archivedAt: null,
  },
  {
    employeeCode: 'KS-1004',
    fullName: 'Ananya Chatterjee',
    email: 'ananya.chatterjee@example.com',
    phone: '+1-555-0104',
    location: 'Hyderabad',
    departmentCode: 'ENG',
    designation: 'Cloud Infrastructure Engineer',
    joiningDate: '2023-08-21',
    employmentStatus: 'active',
    weeklyCapacityHours: 40,
    bio: 'Manages containerised deployments, CI/CD workflows, and cloud environment security.',
    archivedAt: null,
  },
  {
    employeeCode: 'KS-1005',
    fullName: 'Vikramaditya Rao',
    email: 'vikramaditya.rao@example.com',
    phone: '+1-555-0105',
    location: 'Chennai',
    departmentCode: 'ENG',
    designation: 'Software Engineer',
    joiningDate: '2021-11-15',
    employmentStatus: 'archived',
    weeklyCapacityHours: 40,
    bio: 'Former core services contributor; record retained in archive for historical project continuity.',
    archivedAt: new Date('2026-09-30T12:00:00Z'),
  },

  // Artificial Intelligence & Data (4 employees: 3 active, 1 on_leave)
  {
    employeeCode: 'KS-1006',
    fullName: 'Diya Sengupta',
    email: 'diya.sengupta@example.com',
    phone: '+1-555-0106',
    location: 'Bengaluru',
    departmentCode: 'AID',
    designation: 'Lead Machine Learning Engineer',
    joiningDate: '2022-07-04',
    employmentStatus: 'active',
    weeklyCapacityHours: 40,
    bio: 'Designs applied machine learning workflows, evaluation benchmarks, and NLP pipelines.',
    archivedAt: null,
  },
  {
    employeeCode: 'KS-1007',
    fullName: 'Kabir Malhotra',
    email: 'kabir.malhotra@example.com',
    phone: '+1-555-0107',
    location: 'Gurugram',
    departmentCode: 'AID',
    designation: 'Senior Data Analyst',
    joiningDate: '2023-04-17',
    employmentStatus: 'active',
    weeklyCapacityHours: 40,
    bio: 'Translates operational SQL datasets into clear executive dashboards and cohort metrics.',
    archivedAt: null,
  },
  {
    employeeCode: 'KS-1008',
    fullName: 'Sneha Iyer',
    email: 'sneha.iyer@example.com',
    phone: '+1-555-0108',
    location: 'Chennai',
    departmentCode: 'AID',
    designation: 'Associate NLP Specialist',
    joiningDate: '2025-01-20',
    employmentStatus: 'active',
    weeklyCapacityHours: 40,
    bio: 'Focuses on text classification pipelines, Python data preprocessing, and model evaluation.',
    archivedAt: null,
  },
  {
    employeeCode: 'KS-1009',
    fullName: 'Arjun Subramanian',
    email: 'arjun.subramanian@example.com',
    phone: '+1-555-0109',
    location: 'Bengaluru',
    departmentCode: 'AID',
    designation: 'Data Visualisation Engineer',
    joiningDate: '2023-10-02',
    employmentStatus: 'on_leave',
    weeklyCapacityHours: 40,
    bio: 'Creates interactive reporting views and self-service analytics models.',
    archivedAt: null,
  },

  // Product & Design (3 active employees)
  {
    employeeCode: 'KS-1010',
    fullName: 'Nandini Verma',
    email: 'nandini.verma@example.com',
    phone: '+1-555-0110',
    location: 'Mumbai',
    departmentCode: 'PRD',
    designation: 'Lead Product Designer',
    joiningDate: '2022-09-12',
    employmentStatus: 'active',
    weeklyCapacityHours: 40,
    bio: 'Stewards KARYASETU design language, usability testing, and cross-functional UX reviews.',
    archivedAt: null,
  },
  {
    employeeCode: 'KS-1011',
    fullName: 'Siddharth Joshi',
    email: 'siddharth.joshi@example.com',
    phone: '+1-555-0111',
    location: 'Pune',
    departmentCode: 'PRD',
    designation: 'Senior Product Manager',
    joiningDate: '2023-02-06',
    employmentStatus: 'active',
    weeklyCapacityHours: 40,
    bio: 'Drives roadmap prioritisation, customer discovery, and measurable outcome alignment.',
    archivedAt: null,
  },
  {
    employeeCode: 'KS-1012',
    fullName: 'Tara Krishnan',
    email: 'tara.krishnan@example.com',
    phone: '+1-555-0112',
    location: 'Bengaluru',
    departmentCode: 'PRD',
    designation: 'UX Researcher & Designer',
    joiningDate: '2024-09-02',
    employmentStatus: 'active',
    weeklyCapacityHours: 40,
    bio: 'Conducts structured workflow interviews, prototype validation, and accessibility audits.',
    archivedAt: null,
  },

  // Human Resources (3 active employees)
  {
    employeeCode: 'KS-1013',
    fullName: 'Priya Menon',
    email: 'priya.menon@example.com',
    phone: '+1-555-0113',
    location: 'Mumbai',
    departmentCode: 'HRS',
    designation: 'People Operations Lead',
    joiningDate: '2022-05-09',
    employmentStatus: 'active',
    weeklyCapacityHours: 40,
    bio: 'Oversees onboarding programs, workforce wellbeing policies, and competency frameworks.',
    archivedAt: null,
  },
  {
    employeeCode: 'KS-1014',
    fullName: 'Karan Kapoor',
    email: 'karan.kapoor@example.com',
    phone: '+1-555-0114',
    location: 'Delhi NCR',
    departmentCode: 'HRS',
    designation: 'Learning & Development Specialist',
    joiningDate: '2024-01-15',
    employmentStatus: 'active',
    weeklyCapacityHours: 40,
    bio: 'Designs internal mentorship cohorts, skill-gap workshops, and career progression rubrics.',
    archivedAt: null,
  },
  {
    employeeCode: 'KS-1015',
    fullName: 'Ishita Banerjee',
    email: 'ishita.banerjee@example.com',
    phone: '+1-555-0115',
    location: 'Kolkata',
    departmentCode: 'HRS',
    designation: 'Talent Mobility Partner',
    joiningDate: '2024-11-04',
    employmentStatus: 'active',
    weeklyCapacityHours: 36,
    bio: 'Connects internal project openings with emerging employee capabilities and growth plans.',
    archivedAt: null,
  },

  // Marketing (3 active employees)
  {
    employeeCode: 'KS-1016',
    fullName: 'Devika Sharma',
    email: 'devika.sharma@example.com',
    phone: '+1-555-0116',
    location: 'Mumbai',
    departmentCode: 'MKT',
    designation: 'Product Marketing Manager',
    joiningDate: '2023-05-22',
    employmentStatus: 'active',
    weeklyCapacityHours: 40,
    bio: 'Shapes enterprise positioning, release storytelling, and sales enablement collateral.',
    archivedAt: null,
  },
  {
    employeeCode: 'KS-1017',
    fullName: 'Aditya Prakash',
    email: 'aditya.prakash@example.com',
    phone: '+1-555-0117',
    location: 'Gurugram',
    departmentCode: 'MKT',
    designation: 'Marketing Analytics Specialist',
    joiningDate: '2024-03-11',
    employmentStatus: 'active',
    weeklyCapacityHours: 40,
    bio: 'Measures campaign attribution, funnel conversion trends, and audience segmentation.',
    archivedAt: null,
  },
  {
    employeeCode: 'KS-1018',
    fullName: 'Rhea Dsouza',
    email: 'rhea.dsouza@example.com',
    phone: '+1-555-0118',
    location: 'Pune',
    departmentCode: 'MKT',
    designation: 'Brand & Content Strategist',
    joiningDate: '2025-02-03',
    employmentStatus: 'active',
    weeklyCapacityHours: 40,
    bio: 'Produces technical case studies, editorial guides, and visual campaign briefs.',
    archivedAt: null,
  },

  // Operations (3 active employees)
  {
    employeeCode: 'KS-1019',
    fullName: 'Nikhil Bansal',
    email: 'nikhil.bansal@example.com',
    phone: '+1-555-0119',
    location: 'Bengaluru',
    departmentCode: 'OPS',
    designation: 'Operations & Delivery Lead',
    joiningDate: '2022-08-08',
    employmentStatus: 'active',
    weeklyCapacityHours: 40,
    bio: 'Coordinates cross-department delivery capacity, quarterly planning, and SLA tracking.',
    archivedAt: null,
  },
  {
    employeeCode: 'KS-1020',
    fullName: 'Pooja Deshpande',
    email: 'pooja.deshpande@example.com',
    phone: '+1-555-0120',
    location: 'Hyderabad',
    departmentCode: 'OPS',
    designation: 'Business Operations Analyst',
    joiningDate: '2024-04-08',
    employmentStatus: 'active',
    weeklyCapacityHours: 40,
    bio: 'Builds operational KPI models, resource forecasts, and process automation playbooks.',
    archivedAt: null,
  },
  {
    employeeCode: 'KS-1021',
    fullName: 'Manish Tiwari',
    email: 'manish.tiwari@example.com',
    phone: '+1-555-0121',
    location: 'Delhi NCR',
    departmentCode: 'OPS',
    designation: 'Program Coordinator',
    joiningDate: '2025-03-17',
    employmentStatus: 'active',
    weeklyCapacityHours: 40,
    bio: 'Supports milestone governance, risk registers, and multi-team operational readiness.',
    archivedAt: null,
  },
];

const SKILLS: SkillSeed[] = [
  { name: 'Python', category: 'Engineering', description: 'Scripting, backend services, and data/ML tooling in Python.' },
  { name: 'TypeScript', category: 'Engineering', description: 'Type-safe frontend and Node.js backend application engineering.' },
  { name: 'Java', category: 'Engineering', description: 'Enterprise backend services, concurrency, and JVM ecosystems.' },
  { name: 'SQL', category: 'Data', description: 'Relational querying, aggregations, window functions, and query tuning.' },
  { name: 'React', category: 'Engineering', description: 'Component architecture, state management, and accessible web UI.' },
  { name: 'Node.js', category: 'Engineering', description: 'Server-side JavaScript runtime, Express APIs, and async services.' },
  { name: 'Machine Learning', category: 'Data', description: 'Supervised/unsupervised modelling, evaluation, and feature engineering.' },
  { name: 'Data Analysis', category: 'Data', description: 'Exploratory analysis, statistical reasoning, and metric validation.' },
  { name: 'NLP', category: 'Data', description: 'Text processing, classification, embeddings, and language pipelines.' },
  { name: 'Data Visualisation', category: 'Data', description: 'Clear analytical charts, executive reporting, and visual storytelling.' },
  { name: 'PostgreSQL', category: 'Engineering', description: 'Schema design, indexing, transactions, and relational integrity.' },
  { name: 'Docker', category: 'Engineering', description: 'Container packaging, multi-stage builds, and local/cloud parity.' },
  { name: 'Cloud Fundamentals', category: 'Engineering', description: 'Cloud compute, managed databases, IAM, and observability basics.' },
  { name: 'API Development', category: 'Engineering', description: 'RESTful API contracts, validation, pagination, and error handling.' },
  { name: 'Git', category: 'Engineering', description: 'Version control workflows, code review, branching, and release hygiene.' },
  { name: 'Communication', category: 'Leadership', description: 'Clear written and verbal alignment across technical and business teams.' },
  { name: 'Leadership', category: 'Leadership', description: 'Mentoring peers, setting direction, and fostering accountable teams.' },
  { name: 'Problem-Solving', category: 'Operations', description: 'Structured root-cause diagnosis and pragmatic trade-off resolution.' },
  { name: 'Project Management', category: 'Operations', description: 'Milestone scoping, risk tracking, and predictable delivery cadence.' },
  { name: 'UI/UX', category: 'Design', description: 'User research, wireframing, interaction hierarchy, and usability.' },
  { name: 'Collaboration', category: 'Product', description: 'Cross-functional partnership across engineering, product, and operations.' },
  { name: 'Product Strategy', category: 'Product', description: 'Outcome roadmapping, user discovery, and prioritisation frameworks.' },
];

const DEPT_TARGETS: Array<{
  departmentCode: string;
  skillName: string;
  targetProficiency: number;
  targetCoveragePct: number;
}> = [
  { departmentCode: 'ENG', skillName: 'TypeScript', targetProficiency: 4, targetCoveragePct: 80 },
  { departmentCode: 'ENG', skillName: 'PostgreSQL', targetProficiency: 4, targetCoveragePct: 75 },
  { departmentCode: 'ENG', skillName: 'API Development', targetProficiency: 4, targetCoveragePct: 85 },
  { departmentCode: 'ENG', skillName: 'Docker', targetProficiency: 3, targetCoveragePct: 75 },
  { departmentCode: 'ENG', skillName: 'Cloud Fundamentals', targetProficiency: 3, targetCoveragePct: 75 },

  { departmentCode: 'AID', skillName: 'Python', targetProficiency: 4, targetCoveragePct: 90 },
  { departmentCode: 'AID', skillName: 'SQL', targetProficiency: 4, targetCoveragePct: 85 },
  { departmentCode: 'AID', skillName: 'Machine Learning', targetProficiency: 4, targetCoveragePct: 75 },
  { departmentCode: 'AID', skillName: 'NLP', targetProficiency: 3, targetCoveragePct: 60 },
  { departmentCode: 'AID', skillName: 'Data Visualisation', targetProficiency: 4, targetCoveragePct: 75 },

  { departmentCode: 'PRD', skillName: 'UI/UX', targetProficiency: 4, targetCoveragePct: 85 },
  { departmentCode: 'PRD', skillName: 'Product Strategy', targetProficiency: 4, targetCoveragePct: 80 },
  { departmentCode: 'PRD', skillName: 'Collaboration', targetProficiency: 4, targetCoveragePct: 90 },
  { departmentCode: 'PRD', skillName: 'Data Analysis', targetProficiency: 3, targetCoveragePct: 70 },

  { departmentCode: 'HRS', skillName: 'Communication', targetProficiency: 4, targetCoveragePct: 90 },
  { departmentCode: 'HRS', skillName: 'Leadership', targetProficiency: 4, targetCoveragePct: 75 },
  { departmentCode: 'HRS', skillName: 'Data Analysis', targetProficiency: 3, targetCoveragePct: 65 },

  { departmentCode: 'MKT', skillName: 'Communication', targetProficiency: 4, targetCoveragePct: 90 },
  { departmentCode: 'MKT', skillName: 'Data Visualisation', targetProficiency: 3, targetCoveragePct: 70 },
  { departmentCode: 'MKT', skillName: 'Collaboration', targetProficiency: 4, targetCoveragePct: 85 },

  { departmentCode: 'OPS', skillName: 'Project Management', targetProficiency: 4, targetCoveragePct: 90 },
  { departmentCode: 'OPS', skillName: 'Problem-Solving', targetProficiency: 4, targetCoveragePct: 90 },
  { departmentCode: 'OPS', skillName: 'SQL', targetProficiency: 3, targetCoveragePct: 65 },
];

const EMPLOYEE_SKILLS: Array<{
  employeeCode: string;
  skillName: string;
  proficiencyLevel: number;
  yearsExperience: string;
}> = [
  // KS-1001 Aarav
  { employeeCode: 'KS-1001', skillName: 'TypeScript', proficiencyLevel: 5, yearsExperience: '5.5' },
  { employeeCode: 'KS-1001', skillName: 'Node.js', proficiencyLevel: 5, yearsExperience: '6.0' },
  { employeeCode: 'KS-1001', skillName: 'PostgreSQL', proficiencyLevel: 5, yearsExperience: '5.0' },
  { employeeCode: 'KS-1001', skillName: 'API Development', proficiencyLevel: 5, yearsExperience: '6.0' },
  { employeeCode: 'KS-1001', skillName: 'Docker', proficiencyLevel: 4, yearsExperience: '4.0' },
  { employeeCode: 'KS-1001', skillName: 'Leadership', proficiencyLevel: 4, yearsExperience: '3.5' },

  // KS-1002 Meera
  { employeeCode: 'KS-1002', skillName: 'React', proficiencyLevel: 5, yearsExperience: '4.5' },
  { employeeCode: 'KS-1002', skillName: 'TypeScript', proficiencyLevel: 4, yearsExperience: '4.0' },
  { employeeCode: 'KS-1002', skillName: 'UI/UX', proficiencyLevel: 4, yearsExperience: '3.5' },
  { employeeCode: 'KS-1002', skillName: 'Git', proficiencyLevel: 4, yearsExperience: '4.5' },
  { employeeCode: 'KS-1002', skillName: 'Collaboration', proficiencyLevel: 4, yearsExperience: '4.0' },

  // KS-1003 Rohan
  { employeeCode: 'KS-1003', skillName: 'Java', proficiencyLevel: 4, yearsExperience: '3.0' },
  { employeeCode: 'KS-1003', skillName: 'Node.js', proficiencyLevel: 3, yearsExperience: '2.0' },
  { employeeCode: 'KS-1003', skillName: 'TypeScript', proficiencyLevel: 3, yearsExperience: '1.5' },
  { employeeCode: 'KS-1003', skillName: 'PostgreSQL', proficiencyLevel: 3, yearsExperience: '2.0' },
  { employeeCode: 'KS-1003', skillName: 'API Development', proficiencyLevel: 3, yearsExperience: '2.5' },
  { employeeCode: 'KS-1003', skillName: 'Git', proficiencyLevel: 4, yearsExperience: '3.0' },

  // KS-1004 Ananya
  { employeeCode: 'KS-1004', skillName: 'Docker', proficiencyLevel: 5, yearsExperience: '4.0' },
  { employeeCode: 'KS-1004', skillName: 'Cloud Fundamentals', proficiencyLevel: 5, yearsExperience: '4.5' },
  { employeeCode: 'KS-1004', skillName: 'Python', proficiencyLevel: 3, yearsExperience: '2.5' },
  { employeeCode: 'KS-1004', skillName: 'PostgreSQL', proficiencyLevel: 3, yearsExperience: '2.0' },
  { employeeCode: 'KS-1004', skillName: 'Git', proficiencyLevel: 4, yearsExperience: '4.0' },

  // KS-1005 Vikramaditya (archived)
  { employeeCode: 'KS-1005', skillName: 'Java', proficiencyLevel: 4, yearsExperience: '4.0' },
  { employeeCode: 'KS-1005', skillName: 'SQL', proficiencyLevel: 3, yearsExperience: '3.0' },

  // KS-1006 Diya
  { employeeCode: 'KS-1006', skillName: 'Python', proficiencyLevel: 5, yearsExperience: '5.5' },
  { employeeCode: 'KS-1006', skillName: 'Machine Learning', proficiencyLevel: 5, yearsExperience: '5.0' },
  { employeeCode: 'KS-1006', skillName: 'NLP', proficiencyLevel: 4, yearsExperience: '3.5' },
  { employeeCode: 'KS-1006', skillName: 'SQL', proficiencyLevel: 4, yearsExperience: '4.0' },
  { employeeCode: 'KS-1006', skillName: 'Leadership', proficiencyLevel: 4, yearsExperience: '2.5' },

  // KS-1007 Kabir
  { employeeCode: 'KS-1007', skillName: 'SQL', proficiencyLevel: 5, yearsExperience: '4.5' },
  { employeeCode: 'KS-1007', skillName: 'Data Analysis', proficiencyLevel: 5, yearsExperience: '4.5' },
  { employeeCode: 'KS-1007', skillName: 'Data Visualisation', proficiencyLevel: 4, yearsExperience: '3.5' },
  { employeeCode: 'KS-1007', skillName: 'Python', proficiencyLevel: 3, yearsExperience: '2.0' },
  { employeeCode: 'KS-1007', skillName: 'Communication', proficiencyLevel: 4, yearsExperience: '4.0' },

  // KS-1008 Sneha
  { employeeCode: 'KS-1008', skillName: 'Python', proficiencyLevel: 4, yearsExperience: '2.0' },
  { employeeCode: 'KS-1008', skillName: 'NLP', proficiencyLevel: 3, yearsExperience: '1.5' },
  { employeeCode: 'KS-1008', skillName: 'Machine Learning', proficiencyLevel: 3, yearsExperience: '1.5' },
  { employeeCode: 'KS-1008', skillName: 'Data Analysis', proficiencyLevel: 3, yearsExperience: '2.0' },
  { employeeCode: 'KS-1008', skillName: 'Git', proficiencyLevel: 3, yearsExperience: '2.0' },

  // KS-1009 Arjun (on_leave)
  { employeeCode: 'KS-1009', skillName: 'Data Visualisation', proficiencyLevel: 5, yearsExperience: '4.0' },
  { employeeCode: 'KS-1009', skillName: 'SQL', proficiencyLevel: 4, yearsExperience: '3.5' },
  { employeeCode: 'KS-1009', skillName: 'React', proficiencyLevel: 3, yearsExperience: '2.0' },

  // KS-1010 Nandini
  { employeeCode: 'KS-1010', skillName: 'UI/UX', proficiencyLevel: 5, yearsExperience: '5.5' },
  { employeeCode: 'KS-1010', skillName: 'Collaboration', proficiencyLevel: 5, yearsExperience: '5.0' },
  { employeeCode: 'KS-1010', skillName: 'Product Strategy', proficiencyLevel: 4, yearsExperience: '3.5' },
  { employeeCode: 'KS-1010', skillName: 'Communication', proficiencyLevel: 5, yearsExperience: '5.0' },

  // KS-1011 Siddharth
  { employeeCode: 'KS-1011', skillName: 'Product Strategy', proficiencyLevel: 5, yearsExperience: '5.0' },
  { employeeCode: 'KS-1011', skillName: 'Collaboration', proficiencyLevel: 5, yearsExperience: '5.0' },
  { employeeCode: 'KS-1011', skillName: 'Data Analysis', proficiencyLevel: 4, yearsExperience: '3.5' },
  { employeeCode: 'KS-1011', skillName: 'Project Management', proficiencyLevel: 4, yearsExperience: '4.0' },

  // KS-1012 Tara
  { employeeCode: 'KS-1012', skillName: 'UI/UX', proficiencyLevel: 4, yearsExperience: '2.5' },
  { employeeCode: 'KS-1012', skillName: 'Communication', proficiencyLevel: 4, yearsExperience: '3.0' },
  { employeeCode: 'KS-1012', skillName: 'Collaboration', proficiencyLevel: 4, yearsExperience: '2.5' },
  { employeeCode: 'KS-1012', skillName: 'React', proficiencyLevel: 2, yearsExperience: '1.0' },

  // KS-1013 Priya
  { employeeCode: 'KS-1013', skillName: 'Leadership', proficiencyLevel: 5, yearsExperience: '6.0' },
  { employeeCode: 'KS-1013', skillName: 'Communication', proficiencyLevel: 5, yearsExperience: '6.0' },
  { employeeCode: 'KS-1013', skillName: 'Problem-Solving', proficiencyLevel: 4, yearsExperience: '5.0' },

  // KS-1014 Karan
  { employeeCode: 'KS-1014', skillName: 'Communication', proficiencyLevel: 4, yearsExperience: '3.5' },
  { employeeCode: 'KS-1014', skillName: 'Leadership', proficiencyLevel: 3, yearsExperience: '2.5' },
  { employeeCode: 'KS-1014', skillName: 'Data Analysis', proficiencyLevel: 3, yearsExperience: '2.0' },

  // KS-1015 Ishita
  { employeeCode: 'KS-1015', skillName: 'Collaboration', proficiencyLevel: 4, yearsExperience: '3.0' },
  { employeeCode: 'KS-1015', skillName: 'Communication', proficiencyLevel: 4, yearsExperience: '3.0' },
  { employeeCode: 'KS-1015', skillName: 'Project Management', proficiencyLevel: 3, yearsExperience: '2.0' },

  // KS-1016 Devika
  { employeeCode: 'KS-1016', skillName: 'Communication', proficiencyLevel: 5, yearsExperience: '4.5' },
  { employeeCode: 'KS-1016', skillName: 'Product Strategy', proficiencyLevel: 4, yearsExperience: '3.0' },
  { employeeCode: 'KS-1016', skillName: 'Collaboration', proficiencyLevel: 4, yearsExperience: '4.0' },

  // KS-1017 Aditya
  { employeeCode: 'KS-1017', skillName: 'Data Analysis', proficiencyLevel: 4, yearsExperience: '3.0' },
  { employeeCode: 'KS-1017', skillName: 'Data Visualisation', proficiencyLevel: 4, yearsExperience: '2.5' },
  { employeeCode: 'KS-1017', skillName: 'SQL', proficiencyLevel: 3, yearsExperience: '2.0' },

  // KS-1018 Rhea
  { employeeCode: 'KS-1018', skillName: 'Communication', proficiencyLevel: 4, yearsExperience: '3.0' },
  { employeeCode: 'KS-1018', skillName: 'UI/UX', proficiencyLevel: 3, yearsExperience: '1.5' },
  { employeeCode: 'KS-1018', skillName: 'Collaboration', proficiencyLevel: 4, yearsExperience: '2.5' },

  // KS-1019 Nikhil
  { employeeCode: 'KS-1019', skillName: 'Project Management', proficiencyLevel: 5, yearsExperience: '5.5' },
  { employeeCode: 'KS-1019', skillName: 'Problem-Solving', proficiencyLevel: 5, yearsExperience: '5.5' },
  { employeeCode: 'KS-1019', skillName: 'Leadership', proficiencyLevel: 4, yearsExperience: '4.0' },
  { employeeCode: 'KS-1019', skillName: 'SQL', proficiencyLevel: 3, yearsExperience: '2.5' },

  // KS-1020 Pooja
  { employeeCode: 'KS-1020', skillName: 'SQL', proficiencyLevel: 4, yearsExperience: '3.0' },
  { employeeCode: 'KS-1020', skillName: 'Data Analysis', proficiencyLevel: 4, yearsExperience: '3.0' },
  { employeeCode: 'KS-1020', skillName: 'Problem-Solving', proficiencyLevel: 4, yearsExperience: '3.0' },
  { employeeCode: 'KS-1020', skillName: 'Project Management', proficiencyLevel: 3, yearsExperience: '2.5' },

  // KS-1021 Manish
  { employeeCode: 'KS-1021', skillName: 'Project Management', proficiencyLevel: 4, yearsExperience: '3.0' },
  { employeeCode: 'KS-1021', skillName: 'Problem-Solving', proficiencyLevel: 3, yearsExperience: '2.0' },
  { employeeCode: 'KS-1021', skillName: 'Communication', proficiencyLevel: 4, yearsExperience: '2.5' },
];

const OPPORTUNITIES: Array<{
  title: string;
  opportunityType: 'role' | 'project' | 'mentorship';
  departmentCode: string;
  description: string;
  weeklyHoursRequired: number;
  startDate: string;
  status: 'open' | 'filled' | 'closed';
  skills: Array<{
    skillName: string;
    minProficiency: number;
    requirementType: 'required' | 'preferred';
  }>;
}> = [
  {
    title: 'Junior AI Research Project',
    opportunityType: 'project',
    departmentCode: 'AID',
    description:
      'Assist the applied AI team in benchmarking document classification and structured information extraction pipelines.',
    weeklyHoursRequired: 10,
    startDate: '2026-12-14',
    status: 'open',
    skills: [
      { skillName: 'Python', minProficiency: 3, requirementType: 'required' },
      { skillName: 'Machine Learning', minProficiency: 3, requirementType: 'required' },
      { skillName: 'NLP', minProficiency: 3, requirementType: 'preferred' },
      { skillName: 'Data Analysis', minProficiency: 3, requirementType: 'preferred' },
    ],
  },
  {
    title: 'Internal Dashboard Development',
    opportunityType: 'project',
    departmentCode: 'ENG',
    description:
      'Build modular operational reporting views with responsive tables, accessible filters, and SQL-backed endpoints.',
    weeklyHoursRequired: 12,
    startDate: '2026-12-07',
    status: 'open',
    skills: [
      { skillName: 'React', minProficiency: 4, requirementType: 'required' },
      { skillName: 'TypeScript', minProficiency: 4, requirementType: 'required' },
      { skillName: 'Data Visualisation', minProficiency: 3, requirementType: 'preferred' },
      { skillName: 'API Development', minProficiency: 3, requirementType: 'preferred' },
    ],
  },
  {
    title: 'Backend API Modernisation',
    opportunityType: 'project',
    departmentCode: 'ENG',
    description:
      'Refactor legacy REST handlers into schema-validated Node.js and PostgreSQL services with transactional audit guarantees.',
    weeklyHoursRequired: 15,
    startDate: '2026-12-10',
    status: 'open',
    skills: [
      { skillName: 'Node.js', minProficiency: 4, requirementType: 'required' },
      { skillName: 'PostgreSQL', minProficiency: 4, requirementType: 'required' },
      { skillName: 'API Development', minProficiency: 4, requirementType: 'required' },
      { skillName: 'Docker', minProficiency: 3, requirementType: 'preferred' },
    ],
  },
  {
    title: 'Data Analytics Initiative',
    opportunityType: 'project',
    departmentCode: 'AID',
    description:
      'Establish cross-department workforce capacity and retention reporting datasets with verified SQL quality checks.',
    weeklyHoursRequired: 8,
    startDate: '2027-01-05',
    status: 'open',
    skills: [
      { skillName: 'SQL', minProficiency: 4, requirementType: 'required' },
      { skillName: 'Data Analysis', minProficiency: 4, requirementType: 'required' },
      { skillName: 'Data Visualisation', minProficiency: 3, requirementType: 'required' },
      { skillName: 'Communication', minProficiency: 3, requirementType: 'preferred' },
    ],
  },
  {
    title: 'UI/UX Improvement Project',
    opportunityType: 'project',
    departmentCode: 'PRD',
    description:
      'Audit enterprise navigation flows, keyboard accessibility, and high-density table ergonomics across internal tools.',
    weeklyHoursRequired: 10,
    startDate: '2026-12-15',
    status: 'open',
    skills: [
      { skillName: 'UI/UX', minProficiency: 4, requirementType: 'required' },
      { skillName: 'Collaboration', minProficiency: 4, requirementType: 'required' },
      { skillName: 'React', minProficiency: 3, requirementType: 'preferred' },
      { skillName: 'Communication', minProficiency: 3, requirementType: 'preferred' },
    ],
  },
  {
    title: 'Technical Mentorship Programme',
    opportunityType: 'mentorship',
    departmentCode: 'ENG',
    description:
      'Pair senior engineers with emerging builders for structured code review, architecture coaching, and career growth.',
    weeklyHoursRequired: 4,
    startDate: '2027-01-12',
    status: 'open',
    skills: [
      { skillName: 'Leadership', minProficiency: 4, requirementType: 'required' },
      { skillName: 'Communication', minProficiency: 4, requirementType: 'required' },
      { skillName: 'TypeScript', minProficiency: 4, requirementType: 'preferred' },
      { skillName: 'Python', minProficiency: 4, requirementType: 'preferred' },
    ],
  },
];

const DEVELOPMENT_GOALS: Array<{
  employeeCode: string;
  title: string;
  description: string;
  targetSkillName: string;
  sourceOpportunityTitle: string | null;
  status: 'not_started' | 'in_progress' | 'completed' | 'paused';
  dueDate: string;
  milestones: Array<{
    title: string;
    notes: string;
    isCompleted: boolean;
    completedAt: Date | null;
  }>;
}> = [
  {
    employeeCode: 'KS-1003',
    title: 'Master PostgreSQL Indexing & Transactional Patterns',
    description:
      'Strengthen relational query tuning and transaction isolation skills to support Backend API Modernisation.',
    targetSkillName: 'PostgreSQL',
    sourceOpportunityTitle: 'Backend API Modernisation',
    status: 'in_progress',
    dueDate: '2027-02-28',
    milestones: [
      {
        title: 'Complete query execution plan workshop',
        notes: 'Reviewed EXPLAIN ANALYZE on composite B-tree indexes.',
        isCompleted: true,
        completedAt: new Date('2026-11-10T10:00:00Z'),
      },
      {
        title: 'Implement transactional audit wrapper in staging service',
        notes: 'Verified rollback behaviour under constraint failure.',
        isCompleted: true,
        completedAt: new Date('2026-11-22T15:30:00Z'),
      },
      {
        title: 'Lead peer review on API pagination indexes',
        notes: 'Scheduled for next sprint review.',
        isCompleted: false,
        completedAt: null,
      },
    ],
  },
  {
    employeeCode: 'KS-1008',
    title: 'Advance Applied NLP Evaluation Benchmarks',
    description:
      'Build repeatable precision/recall evaluation suites for multi-label classification models.',
    targetSkillName: 'NLP',
    sourceOpportunityTitle: 'Junior AI Research Project',
    status: 'in_progress',
    dueDate: '2027-01-31',
    milestones: [
      {
        title: 'Curate stratified validation dataset',
        notes: 'Balanced 5 domain categories with zero leakage.',
        isCompleted: true,
        completedAt: new Date('2026-11-18T11:15:00Z'),
      },
      {
        title: 'Benchmark baseline classifier against transformer embeddings',
        notes: 'Drafting comparison matrix.',
        isCompleted: false,
        completedAt: null,
      },
    ],
  },
  {
    employeeCode: 'KS-1012',
    title: 'Build Interactive React Prototypes for UX Validation',
    description:
      'Bridge Figma specifications and accessible React component implementations.',
    targetSkillName: 'React',
    sourceOpportunityTitle: 'UI/UX Improvement Project',
    status: 'in_progress',
    dueDate: '2027-03-15',
    milestones: [
      {
        title: 'Complete TypeScript + React accessibility module',
        notes: 'Focused on keyboard navigation and ARIA grid patterns.',
        isCompleted: true,
        completedAt: new Date('2026-11-05T09:00:00Z'),
      },
      {
        title: 'Ship interactive table filter prototype',
        notes: 'In design critique.',
        isCompleted: false,
        completedAt: null,
      },
      {
        title: 'Run usability test sessions with 5 internal users',
        notes: 'Pending prototype sign-off.',
        isCompleted: false,
        completedAt: null,
      },
    ],
  },
  {
    employeeCode: 'KS-1002',
    title: 'Expand Data Visualisation Engineering Craft',
    description:
      'Develop responsive SVG and tabular analytical components for internal telemetry.',
    targetSkillName: 'Data Visualisation',
    sourceOpportunityTitle: 'Internal Dashboard Development',
    status: 'completed',
    dueDate: '2026-11-25',
    milestones: [
      {
        title: 'Standardise tabular-numerals chart layout grid',
        notes: 'Adopted across reporting templates.',
        isCompleted: true,
        completedAt: new Date('2026-11-04T14:00:00Z'),
      },
      {
        title: 'Deliver accessible high-contrast chart palette',
        notes: 'Verified WCAG AA contrast across all series.',
        isCompleted: true,
        completedAt: new Date('2026-11-20T16:45:00Z'),
      },
    ],
  },
  {
    employeeCode: 'KS-1014',
    title: 'Apply Workforce Data Analysis to L&D Cohort Impact',
    description:
      'Measure skill progression outcomes before and after structured mentorship cohorts.',
    targetSkillName: 'Data Analysis',
    sourceOpportunityTitle: 'Data Analytics Initiative',
    status: 'not_started',
    dueDate: '2027-04-01',
    milestones: [
      {
        title: 'Define cohort baseline & 90-day skill delta metric',
        notes: '',
        isCompleted: false,
        completedAt: null,
      },
      {
        title: 'Partner with AI & Data team on SQL cohort view',
        notes: '',
        isCompleted: false,
        completedAt: null,
      },
    ],
  },
  {
    employeeCode: 'KS-1004',
    title: 'Formalise Engineering Mentorship Coaching Skills',
    description:
      'Prepare structured onboarding and architecture review playbooks for mentees.',
    targetSkillName: 'Leadership',
    sourceOpportunityTitle: 'Technical Mentorship Programme',
    status: 'paused',
    dueDate: '2027-05-01',
    milestones: [
      {
        title: 'Draft cloud infrastructure onboarding checklist',
        notes: 'Paused briefly during Q4 cloud migration window.',
        isCompleted: false,
        completedAt: null,
      },
    ],
  },
];

const WORKLOAD_TASKS: Array<{
  employeeCode: string;
  title: string;
  projectArea: string;
  estimatedHours: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'assigned' | 'in_progress' | 'completed';
  dueDate: string;
}> = [
  // KS-1001 Aarav — intentionally above 40h active capacity to test imbalance indicator
  {
    employeeCode: 'KS-1001',
    title: 'Core PostgreSQL Connection Pool Hardening',
    projectArea: 'Platform Reliability',
    estimatedHours: '18.0',
    priority: 'critical',
    status: 'in_progress',
    dueDate: '2026-12-06',
  },
  {
    employeeCode: 'KS-1001',
    title: 'API Gateway Auth Middleware Review',
    projectArea: 'Security Architecture',
    estimatedHours: '16.0',
    priority: 'high',
    status: 'in_progress',
    dueDate: '2026-12-09',
  },
  {
    employeeCode: 'KS-1001',
    title: 'Q4 Schema Migration Governance Audit',
    projectArea: 'Data Integrity',
    estimatedHours: '14.0',
    priority: 'high',
    status: 'assigned',
    dueDate: '2026-12-12',
  },
  // KS-1002 Meera
  {
    employeeCode: 'KS-1002',
    title: 'Directory Table Keyboard Navigation Refinement',
    projectArea: 'Design System',
    estimatedHours: '16.0',
    priority: 'high',
    status: 'in_progress',
    dueDate: '2026-12-08',
  },
  {
    employeeCode: 'KS-1002',
    title: 'Profile Component Responsive Audit',
    projectArea: 'Employee 360',
    estimatedHours: '12.0',
    priority: 'medium',
    status: 'assigned',
    dueDate: '2026-12-14',
  },
  // KS-1003 Rohan
  {
    employeeCode: 'KS-1003',
    title: 'Validation Error Code Standardisation',
    projectArea: 'Backend APIs',
    estimatedHours: '20.0',
    priority: 'medium',
    status: 'in_progress',
    dueDate: '2026-12-11',
  },
  {
    employeeCode: 'KS-1003',
    title: 'Unit Test Suite for Employee Filters',
    projectArea: 'Quality Engineering',
    estimatedHours: '10.0',
    priority: 'low',
    status: 'completed',
    dueDate: '2026-11-28',
  },
  // KS-1006 Diya — elevated active hours (46h)
  {
    employeeCode: 'KS-1006',
    title: 'Skill Taxonomy Normalisation Model',
    projectArea: 'Applied AI',
    estimatedHours: '24.0',
    priority: 'critical',
    status: 'in_progress',
    dueDate: '2026-12-07',
  },
  {
    employeeCode: 'KS-1006',
    title: 'NLP Pipeline Latency Benchmarking',
    projectArea: 'AI Research',
    estimatedHours: '22.0',
    priority: 'high',
    status: 'assigned',
    dueDate: '2026-12-12',
  },
  // KS-1007 Kabir
  {
    employeeCode: 'KS-1007',
    title: 'Department Coverage SQL Views',
    projectArea: 'Workforce Analytics',
    estimatedHours: '18.0',
    priority: 'medium',
    status: 'in_progress',
    dueDate: '2026-12-10',
  },
  // KS-1010 Nandini
  {
    employeeCode: 'KS-1010',
    title: 'KARYASETU Navigation Hierarchy Specs',
    projectArea: 'Product Design',
    estimatedHours: '20.0',
    priority: 'high',
    status: 'in_progress',
    dueDate: '2026-12-08',
  },
  // KS-1019 Nikhil
  {
    employeeCode: 'KS-1019',
    title: 'Cross-Department Capacity Planning Review',
    projectArea: 'Operations',
    estimatedHours: '22.0',
    priority: 'high',
    status: 'in_progress',
    dueDate: '2026-12-09',
  },
  {
    employeeCode: 'KS-1020',
    title: 'Quarterly Delivery SLA Scorecard',
    projectArea: 'Operations',
    estimatedHours: '16.0',
    priority: 'medium',
    status: 'assigned',
    dueDate: '2026-12-15',
  },
];

// Privacy discipline:
// - 'aggregate_only' check-ins ALWAYS have note: null and zero personal identifiers.
// - 'manager_visible' check-ins contain strictly work-related capacity notes (never medical/diagnostic info).
// - At least 3 check-ins per department so >= 3 threshold aggregate analytics can be tested cleanly.
const WORKLOAD_CHECKINS: Array<{
  employeeCode: string;
  weekStartDate: string;
  regularHours: string;
  overtimeHours: string;
  energyLevel: number;
  note: string | null;
  privacyLevel: 'aggregate_only' | 'manager_visible';
}> = [
  // Engineering (4 active check-ins)
  {
    employeeCode: 'KS-1001',
    weekStartDate: '2026-11-23',
    regularHours: '40.0',
    overtimeHours: '9.5',
    energyLevel: 2,
    note: 'Database migration reviews and cross-team incident drills added overtime.',
    privacyLevel: 'manager_visible',
  },
  {
    employeeCode: 'KS-1002',
    weekStartDate: '2026-11-23',
    regularHours: '38.0',
    overtimeHours: '2.0',
    energyLevel: 4,
    note: null,
    privacyLevel: 'aggregate_only',
  },
  {
    employeeCode: 'KS-1003',
    weekStartDate: '2026-11-23',
    regularHours: '40.0',
    overtimeHours: '0.0',
    energyLevel: 4,
    note: 'Steady sprint pace with good pairing support.',
    privacyLevel: 'manager_visible',
  },
  {
    employeeCode: 'KS-1004',
    weekStartDate: '2026-11-23',
    regularHours: '40.0',
    overtimeHours: '5.5',
    energyLevel: 3,
    note: null,
    privacyLevel: 'aggregate_only',
  },

  // AI & Data (3 active check-ins)
  {
    employeeCode: 'KS-1006',
    weekStartDate: '2026-11-23',
    regularHours: '40.0',
    overtimeHours: '8.0',
    energyLevel: 2,
    note: 'Parallel model evaluation deadlines required extra evening runs.',
    privacyLevel: 'manager_visible',
  },
  {
    employeeCode: 'KS-1007',
    weekStartDate: '2026-11-23',
    regularHours: '39.0',
    overtimeHours: '1.5',
    energyLevel: 4,
    note: null,
    privacyLevel: 'aggregate_only',
  },
  {
    employeeCode: 'KS-1008',
    weekStartDate: '2026-11-23',
    regularHours: '38.5',
    overtimeHours: '0.0',
    energyLevel: 5,
    note: 'Balanced research sprint and clear deliverables.',
    privacyLevel: 'manager_visible',
  },

  // Product & Design (3 active check-ins)
  {
    employeeCode: 'KS-1010',
    weekStartDate: '2026-11-23',
    regularHours: '40.0',
    overtimeHours: '3.0',
    energyLevel: 4,
    note: 'Design system review cycle went smoothly.',
    privacyLevel: 'manager_visible',
  },
  {
    employeeCode: 'KS-1011',
    weekStartDate: '2026-11-23',
    regularHours: '40.0',
    overtimeHours: '4.0',
    energyLevel: 3,
    note: null,
    privacyLevel: 'aggregate_only',
  },
  {
    employeeCode: 'KS-1012',
    weekStartDate: '2026-11-23',
    regularHours: '37.5',
    overtimeHours: '0.0',
    energyLevel: 4,
    note: null,
    privacyLevel: 'aggregate_only',
  },

  // Human Resources (3 active check-ins)
  {
    employeeCode: 'KS-1013',
    weekStartDate: '2026-11-23',
    regularHours: '39.0',
    overtimeHours: '1.0',
    energyLevel: 4,
    note: 'Onboarding batch completed on schedule.',
    privacyLevel: 'manager_visible',
  },
  {
    employeeCode: 'KS-1014',
    weekStartDate: '2026-11-23',
    regularHours: '38.0',
    overtimeHours: '0.0',
    energyLevel: 4,
    note: null,
    privacyLevel: 'aggregate_only',
  },
  {
    employeeCode: 'KS-1015',
    weekStartDate: '2026-11-23',
    regularHours: '35.0',
    overtimeHours: '0.0',
    energyLevel: 5,
    note: null,
    privacyLevel: 'aggregate_only',
  },

  // Marketing (3 active check-ins)
  {
    employeeCode: 'KS-1016',
    weekStartDate: '2026-11-23',
    regularHours: '40.0',
    overtimeHours: '2.5',
    energyLevel: 4,
    note: 'Release messaging sign-off completed ahead of launch.',
    privacyLevel: 'manager_visible',
  },
  {
    employeeCode: 'KS-1017',
    weekStartDate: '2026-11-23',
    regularHours: '39.0',
    overtimeHours: '0.0',
    energyLevel: 4,
    note: null,
    privacyLevel: 'aggregate_only',
  },
  {
    employeeCode: 'KS-1018',
    weekStartDate: '2026-11-23',
    regularHours: '38.0',
    overtimeHours: '1.0',
    energyLevel: 4,
    note: null,
    privacyLevel: 'aggregate_only',
  },

  // Operations (3 active check-ins)
  {
    employeeCode: 'KS-1019',
    weekStartDate: '2026-11-23',
    regularHours: '40.0',
    overtimeHours: '7.0',
    energyLevel: 3,
    note: 'Quarter-end capacity coordination increased meeting load.',
    privacyLevel: 'manager_visible',
  },
  {
    employeeCode: 'KS-1020',
    weekStartDate: '2026-11-23',
    regularHours: '40.0',
    overtimeHours: '1.0',
    energyLevel: 4,
    note: null,
    privacyLevel: 'aggregate_only',
  },
  {
    employeeCode: 'KS-1021',
    weekStartDate: '2026-11-23',
    regularHours: '39.0',
    overtimeHours: '0.0',
    energyLevel: 4,
    note: null,
    privacyLevel: 'aggregate_only',
  },
];

const WORKLOAD_FOLLOWUPS: Array<{
  employeeCode: string;
  actionType:
    | 'task_rebalance'
    | 'scope_adjustment'
    | 'checkin_meeting'
    | 'recovery_time';
  notes: string;
  status: 'planned' | 'in_progress' | 'completed';
  resolvedAt: Date | null;
}> = [
  {
    employeeCode: 'KS-1001',
    actionType: 'task_rebalance',
    notes:
      'Shift Q4 schema audit task hours to secondary platform reviewer to bring active load within 40h capacity.',
    status: 'in_progress',
    resolvedAt: null,
  },
  {
    employeeCode: 'KS-1006',
    actionType: 'scope_adjustment',
    notes:
      'Stagger NLP pipeline benchmarking deadline by 5 business days after taxonomy model sign-off.',
    status: 'planned',
    resolvedAt: null,
  },
  {
    employeeCode: 'KS-1019',
    actionType: 'checkin_meeting',
    notes:
      'Hold capacity alignment review with Operations analysts to delegate recurring SLA reporting.',
    status: 'completed',
    resolvedAt: new Date('2026-11-27T11:00:00Z'),
  },
];

const RECOGNITIONS: Array<{
  recipientEmployeeCode: string;
  category:
    | 'delivery_impact'
    | 'technical_craft'
    | 'collaboration'
    | 'mentorship'
    | 'innovation';
  title: string;
  message: string;
  relatedGoalTitle: string | null;
  relatedTaskTitle: string | null;
  moderationStatus: 'approved' | 'flagged' | 'hidden';
  moderationReason: string | null;
  moderatedAt: Date | null;
}> = [
  {
    recipientEmployeeCode: 'KS-1001',
    category: 'technical_craft',
    title: 'Zero-Downtime Connection Pool Hardening',
    message:
      'Designed clean lazy pooling and timeout safeguards that eliminated idle connection drops under peak load.',
    relatedGoalTitle: null,
    relatedTaskTitle: 'Core PostgreSQL Connection Pool Hardening',
    moderationStatus: 'approved',
    moderationReason: null,
    moderatedAt: null,
  },
  {
    recipientEmployeeCode: 'KS-1002',
    category: 'delivery_impact',
    title: 'Accessible Data Visualisation Component Suite',
    message:
      'Shipped high-contrast, tabular-numeral reporting primitives adopted across internal dashboards.',
    relatedGoalTitle: 'Expand Data Visualisation Engineering Craft',
    relatedTaskTitle: null,
    moderationStatus: 'approved',
    moderationReason: null,
    moderatedAt: null,
  },
  {
    recipientEmployeeCode: 'KS-1003',
    category: 'technical_craft',
    title: 'Comprehensive Employee Filter Test Suite',
    message:
      'Delivered thorough pagination and query validation coverage ahead of schedule.',
    relatedGoalTitle: 'Master PostgreSQL Indexing & Transactional Patterns',
    relatedTaskTitle: 'Unit Test Suite for Employee Filters',
    moderationStatus: 'approved',
    moderationReason: null,
    moderatedAt: null,
  },
  {
    recipientEmployeeCode: 'KS-1006',
    category: 'innovation',
    title: 'Structured Skill Taxonomy Normalisation',
    message:
      'Created deterministic skill mapping rules that improved departmental skill gap visibility.',
    relatedGoalTitle: null,
    relatedTaskTitle: 'Skill Taxonomy Normalisation Model',
    moderationStatus: 'approved',
    moderationReason: null,
    moderatedAt: null,
  },
  {
    recipientEmployeeCode: 'KS-1010',
    category: 'collaboration',
    title: 'Unified Navigation Architecture Alignment',
    message:
      'Partnered seamlessly with Engineering and Product teams to streamline workspace navigation.',
    relatedGoalTitle: null,
    relatedTaskTitle: 'KARYASETU Navigation Hierarchy Specs',
    moderationStatus: 'approved',
    moderationReason: null,
    moderatedAt: null,
  },
  {
    recipientEmployeeCode: 'KS-1013',
    category: 'mentorship',
    title: 'Structured Onboarding Enablement',
    message:
      'Guided new cross-functional hires through clear 30-60-90 day capability milestones.',
    relatedGoalTitle: null,
    relatedTaskTitle: null,
    moderationStatus: 'approved',
    moderationReason: null,
    moderatedAt: null,
  },
  {
    recipientEmployeeCode: 'KS-1019',
    category: 'delivery_impact',
    title: 'Predictable Q4 Capacity Planning Cadence',
    message:
      'Balanced delivery commitments across six departments with transparent workload reporting.',
    relatedGoalTitle: null,
    relatedTaskTitle: 'Cross-Department Capacity Planning Review',
    moderationStatus: 'approved',
    moderationReason: null,
    moderatedAt: null,
  },
  {
    recipientEmployeeCode: 'KS-1007',
    category: 'collaboration',
    title: 'Self-Service Department Analytics Views',
    message:
      'Simplified SQL coverage views so department leads can track target readiness accurately.',
    relatedGoalTitle: null,
    relatedTaskTitle: 'Department Coverage SQL Views',
    moderationStatus: 'approved',
    moderationReason: null,
    moderatedAt: null,
  },
  {
    recipientEmployeeCode: 'KS-1016',
    category: 'collaboration',
    title: 'Cross-Team Launch Narrative Alignment',
    message:
      'Coordinated concise release documentation across Product, Operations, and Engineering.',
    relatedGoalTitle: null,
    relatedTaskTitle: null,
    moderationStatus: 'flagged',
    moderationReason:
      'Pending editorial verification of project scope attribution.',
    moderatedAt: new Date('2026-11-28T09:30:00Z'),
  },
  {
    recipientEmployeeCode: 'KS-1021',
    category: 'delivery_impact',
    title: 'Duplicate Operational Shoutout Entry',
    message:
      'Recognised for milestone coordination during quarterly operational review.',
    relatedGoalTitle: null,
    relatedTaskTitle: null,
    moderationStatus: 'hidden',
    moderationReason:
      'Hidden after moderator review because a consolidated team recognition was published separately.',
    moderatedAt: new Date('2026-11-29T10:15:00Z'),
  },
];

async function seedDatabase() {
  const summary = await withTransaction(async (tx) => {
    const insertedCounts = {
      departments: 0,
      employees: 0,
      skillsCatalog: 0,
      departmentSkillTargets: 0,
      employeeSkills: 0,
      internalOpportunities: 0,
      opportunitySkills: 0,
      developmentGoals: 0,
      learningMilestones: 0,
      workloadTasks: 0,
      workloadCheckins: 0,
      workloadFollowups: 0,
      recognitions: 0,
    };

    // 1. Departments (unique on code & name)
    const insertedDepts = await tx
      .insert(schema.departments)
      .values(DEPARTMENTS)
      .onConflictDoNothing()
      .returning();
    insertedCounts.departments = insertedDepts.length;

    const allDepts = await tx
      .select()
      .from(schema.departments)
      .where(
        inArray(
          schema.departments.code,
          DEPARTMENTS.map((d) => d.code)
        )
      );
    const deptByCode = new Map(allDepts.map((d) => [d.code, d.id]));

    // 2. Skills Catalog (unique on name)
    const insertedSkills = await tx
      .insert(schema.skillsCatalog)
      .values(SKILLS)
      .onConflictDoNothing()
      .returning();
    insertedCounts.skillsCatalog = insertedSkills.length;

    const allSkills = await tx
      .select()
      .from(schema.skillsCatalog)
      .where(
        inArray(
          schema.skillsCatalog.name,
          SKILLS.map((s) => s.name)
        )
      );
    const skillByName = new Map(allSkills.map((s) => [s.name, s.id]));

    // 3. Employees (unique on employee_code & email)
    const employeeValues = EMPLOYEES.map((emp) => {
      const departmentId = deptByCode.get(emp.departmentCode);
      if (!departmentId) {
        throw new Error(`Missing department for code: ${emp.departmentCode}`);
      }
      return {
        employeeCode: emp.employeeCode,
        fullName: emp.fullName,
        email: emp.email,
        phone: emp.phone,
        location: emp.location,
        departmentId,
        designation: emp.designation,
        joiningDate: emp.joiningDate,
        employmentStatus: emp.employmentStatus,
        weeklyCapacityHours: emp.weeklyCapacityHours,
        avatarUrl: null,
        bio: emp.bio,
        archivedAt: emp.archivedAt,
      };
    });

    const insertedEmployees = await tx
      .insert(schema.employees)
      .values(employeeValues)
      .onConflictDoNothing()
      .returning();
    insertedCounts.employees = insertedEmployees.length;

    const allEmployees = await tx
      .select()
      .from(schema.employees)
      .where(
        inArray(
          schema.employees.employeeCode,
          EMPLOYEES.map((e) => e.employeeCode)
        )
      );
    const empByCode = new Map(allEmployees.map((e) => [e.employeeCode, e.id]));

    // 4. Department Skill Targets (unique on department_id + skill_id)
    const targetValues = DEPT_TARGETS.map((target) => {
      const departmentId = deptByCode.get(target.departmentCode);
      const skillId = skillByName.get(target.skillName);
      if (!departmentId || !skillId) {
        throw new Error(
          `Missing department/skill for target: ${target.departmentCode} / ${target.skillName}`
        );
      }
      return {
        departmentId,
        skillId,
        targetProficiency: target.targetProficiency,
        targetCoveragePct: target.targetCoveragePct,
      };
    });

    const insertedTargets = await tx
      .insert(schema.departmentSkillTargets)
      .values(targetValues)
      .onConflictDoNothing()
      .returning();
    insertedCounts.departmentSkillTargets = insertedTargets.length;

    // 5. Employee Skills (unique on employee_id + skill_id)
    const empSkillValues = EMPLOYEE_SKILLS.map((es) => {
      const employeeId = empByCode.get(es.employeeCode);
      const skillId = skillByName.get(es.skillName);
      if (!employeeId || !skillId) {
        throw new Error(
          `Missing employee/skill for assignment: ${es.employeeCode} / ${es.skillName}`
        );
      }
      return {
        employeeId,
        skillId,
        proficiencyLevel: es.proficiencyLevel,
        yearsExperience: es.yearsExperience,
      };
    });

    const insertedEmpSkills = await tx
      .insert(schema.employeeSkills)
      .values(empSkillValues)
      .onConflictDoNothing()
      .returning();
    insertedCounts.employeeSkills = insertedEmpSkills.length;

    // 6. Internal Opportunities (lookup by title + department_id for idempotency)
    const oppByTitle = new Map<string, number>();
    for (const opp of OPPORTUNITIES) {
      const departmentId = deptByCode.get(opp.departmentCode);
      if (!departmentId) {
        throw new Error(`Missing department for opportunity: ${opp.departmentCode}`);
      }

      const [existingOpp] = await tx
        .select({ id: schema.internalOpportunities.id })
        .from(schema.internalOpportunities)
        .where(
          and(
            eq(schema.internalOpportunities.title, opp.title),
            eq(schema.internalOpportunities.departmentId, departmentId)
          )
        )
        .limit(1);

      let oppId: number;
      if (existingOpp) {
        oppId = existingOpp.id;
      } else {
        const [createdOpp] = await tx
          .insert(schema.internalOpportunities)
          .values({
            title: opp.title,
            opportunityType: opp.opportunityType,
            departmentId,
            description: opp.description,
            weeklyHoursRequired: opp.weeklyHoursRequired,
            startDate: opp.startDate,
            status: opp.status,
            createdByUserId: null,
          })
          .returning({ id: schema.internalOpportunities.id });
        oppId = createdOpp.id;
        insertedCounts.internalOpportunities += 1;
      }
      oppByTitle.set(opp.title, oppId);
    }

    // 7. Opportunity Skills (unique on opportunity_id + skill_id)
    const oppSkillValues = OPPORTUNITIES.flatMap((opp) => {
      const opportunityId = oppByTitle.get(opp.title)!;
      return opp.skills.map((s) => {
        const skillId = skillByName.get(s.skillName);
        if (!skillId) {
          throw new Error(`Missing skill for opportunity: ${s.skillName}`);
        }
        return {
          opportunityId,
          skillId,
          minProficiency: s.minProficiency,
          requirementType: s.requirementType,
        };
      });
    });

    const insertedOppSkills = await tx
      .insert(schema.opportunitySkills)
      .values(oppSkillValues)
      .onConflictDoNothing()
      .returning();
    insertedCounts.opportunitySkills = insertedOppSkills.length;

    // 8. Development Goals & Learning Milestones (idempotent lookup by employee_id + title)
    const goalByKey = new Map<string, number>();
    for (const goal of DEVELOPMENT_GOALS) {
      const employeeId = empByCode.get(goal.employeeCode);
      const targetSkillId = skillByName.get(goal.targetSkillName) ?? null;
      const sourceOpportunityId = goal.sourceOpportunityTitle
        ? (oppByTitle.get(goal.sourceOpportunityTitle) ?? null)
        : null;

      if (!employeeId) {
        throw new Error(`Missing employee for goal: ${goal.employeeCode}`);
      }

      const completedCount = goal.milestones.filter((m) => m.isCompleted).length;
      const progressPct =
        goal.milestones.length > 0
          ? Math.round((completedCount / goal.milestones.length) * 100)
          : 0;

      const [existingGoal] = await tx
        .select({ id: schema.developmentGoals.id })
        .from(schema.developmentGoals)
        .where(
          and(
            eq(schema.developmentGoals.employeeId, employeeId),
            eq(schema.developmentGoals.title, goal.title)
          )
        )
        .limit(1);

      let goalId: number;
      if (existingGoal) {
        goalId = existingGoal.id;
      } else {
        const [createdGoal] = await tx
          .insert(schema.developmentGoals)
          .values({
            employeeId,
            targetSkillId,
            sourceOpportunityId,
            title: goal.title,
            description: goal.description,
            status: goal.status,
            progressPct,
            dueDate: goal.dueDate,
          })
          .returning({ id: schema.developmentGoals.id });
        goalId = createdGoal.id;
        insertedCounts.developmentGoals += 1;
      }

      goalByKey.set(`${goal.employeeCode}::${goal.title}`, goalId);

      for (let i = 0; i < goal.milestones.length; i++) {
        const ms = goal.milestones[i];
        const [existingMs] = await tx
          .select({ id: schema.learningMilestones.id })
          .from(schema.learningMilestones)
          .where(
            and(
              eq(schema.learningMilestones.goalId, goalId),
              eq(schema.learningMilestones.title, ms.title)
            )
          )
          .limit(1);

        if (!existingMs) {
          await tx.insert(schema.learningMilestones).values({
            goalId,
            title: ms.title,
            notes: ms.notes,
            isCompleted: ms.isCompleted,
            completedAt: ms.completedAt,
            sortOrder: i + 1,
          });
          insertedCounts.learningMilestones += 1;
        }
      }
    }

    // 9. Workload Tasks (idempotent lookup by employee_id + title)
    const taskByKey = new Map<string, number>();
    for (const task of WORKLOAD_TASKS) {
      const employeeId = empByCode.get(task.employeeCode);
      if (!employeeId) {
        throw new Error(`Missing employee for task: ${task.employeeCode}`);
      }

      const [existingTask] = await tx
        .select({ id: schema.workloadTasks.id })
        .from(schema.workloadTasks)
        .where(
          and(
            eq(schema.workloadTasks.employeeId, employeeId),
            eq(schema.workloadTasks.title, task.title)
          )
        )
        .limit(1);

      let taskId: number;
      if (existingTask) {
        taskId = existingTask.id;
      } else {
        const [createdTask] = await tx
          .insert(schema.workloadTasks)
          .values({
            employeeId,
            title: task.title,
            projectArea: task.projectArea,
            estimatedHours: task.estimatedHours,
            priority: task.priority,
            status: task.status,
            dueDate: task.dueDate,
          })
          .returning({ id: schema.workloadTasks.id });
        taskId = createdTask.id;
        insertedCounts.workloadTasks += 1;
      }
      taskByKey.set(`${task.employeeCode}::${task.title}`, taskId);
    }

    // 10. Workload Check-ins (unique on employee_id + week_start_date)
    const checkinValues = WORKLOAD_CHECKINS.map((ci) => {
      const employeeId = empByCode.get(ci.employeeCode);
      if (!employeeId) {
        throw new Error(`Missing employee for check-in: ${ci.employeeCode}`);
      }
      return {
        employeeId,
        weekStartDate: ci.weekStartDate,
        regularHours: ci.regularHours,
        overtimeHours: ci.overtimeHours,
        energyLevel: ci.energyLevel,
        note: ci.privacyLevel === 'aggregate_only' ? null : ci.note,
        privacyLevel: ci.privacyLevel,
      };
    });

    const insertedCheckins = await tx
      .insert(schema.workloadCheckins)
      .values(checkinValues)
      .onConflictDoNothing()
      .returning();
    insertedCounts.workloadCheckins = insertedCheckins.length;

    // 11. Workload Follow-ups (idempotent lookup by employee_id + action_type + notes)
    for (const fu of WORKLOAD_FOLLOWUPS) {
      const employeeId = empByCode.get(fu.employeeCode);
      if (!employeeId) {
        throw new Error(`Missing employee for follow-up: ${fu.employeeCode}`);
      }

      const [existingFu] = await tx
        .select({ id: schema.workloadFollowups.id })
        .from(schema.workloadFollowups)
        .where(
          and(
            eq(schema.workloadFollowups.employeeId, employeeId),
            eq(schema.workloadFollowups.actionType, fu.actionType),
            eq(schema.workloadFollowups.notes, fu.notes)
          )
        )
        .limit(1);

      if (!existingFu) {
        await tx.insert(schema.workloadFollowups).values({
          employeeId,
          managerUserId: null,
          actionType: fu.actionType,
          notes: fu.notes,
          status: fu.status,
          resolvedAt: fu.resolvedAt,
        });
        insertedCounts.workloadFollowups += 1;
      }
    }

    // 12. Recognitions (idempotent lookup by recipient_employee_id + title)
    for (const rec of RECOGNITIONS) {
      const recipientEmployeeId = empByCode.get(rec.recipientEmployeeCode);
      if (!recipientEmployeeId) {
        throw new Error(
          `Missing employee for recognition: ${rec.recipientEmployeeCode}`
        );
      }

      const relatedGoalId = rec.relatedGoalTitle
        ? (goalByKey.get(`${rec.recipientEmployeeCode}::${rec.relatedGoalTitle}`) ??
          null)
        : null;
      const relatedTaskId = rec.relatedTaskTitle
        ? (taskByKey.get(`${rec.recipientEmployeeCode}::${rec.relatedTaskTitle}`) ??
          null)
        : null;

      const [existingRec] = await tx
        .select({ id: schema.recognitions.id })
        .from(schema.recognitions)
        .where(
          and(
            eq(schema.recognitions.recipientEmployeeId, recipientEmployeeId),
            eq(schema.recognitions.title, rec.title)
          )
        )
        .limit(1);

      if (!existingRec) {
        await tx.insert(schema.recognitions).values({
          recipientEmployeeId,
          nominatorUserId: null,
          category: rec.category,
          title: rec.title,
          message: rec.message,
          relatedGoalId,
          relatedTaskId,
          moderationStatus: rec.moderationStatus,
          moderatedByUserId: null,
          moderationReason: rec.moderationReason,
          moderatedAt: rec.moderatedAt,
        });
        insertedCounts.recognitions += 1;
      }
    }

    return insertedCounts;
  });

  console.log('KARYASETU seed completed:', JSON.stringify(summary));
}

seedDatabase()
  .catch((err) => {
    console.error('KARYASETU seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
