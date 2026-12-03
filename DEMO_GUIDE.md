# KARYASETU — Demo Guide (3–5 Minutes)

## Purpose
This guide provides a simple demonstration sequence for evaluators and recruiters to see KARYASETU in action across all three user roles.

**Estimated time:** 3–5 minutes
**Requirements:** `npm run dev` running with demo mode

---

## 🎯 Overview

KARYASETU is a workforce intelligence platform with 8 integrated modules. This demo shows how three different roles interact with the system.

---

## 📋 Preconditions

1. Start the demo server: `npm run dev`
2. Wait for the embedded PostgreSQL to initialize (a few seconds on first run)
3. The app will show a yellow **DEMO MODE** banner

---

## 👤 Demonstration Sequence

### Part 1 — Administrator (2 minutes)

**Login:** `admin@demo.karyasetu` / `DemoAdmin!2026`

**Actions to demonstrate:**
- [ ] **Landing page** — Observe the KARYASETU homepage with hero, showcase, and Three.js visual
- [ ] **Dashboard overview** — Executive KPIs: workforce count, skill coverage, goal completion, utilization
- [ ] **Employee Directory** — Browse employees with KS- codes (KS-20001 through KS-20004), search/filter
- [ ] **Growth Plans** — Create a new goal with milestones (show milestone-based learning journey)
- [ ] **Audit History** — View append-only audit logs (admin-only, immutable)
- [ ] **User management** — Observe the ability to create/manage user accounts

**Key talking points:**
- "As an administrator, I have full access to all eight modules"
- "Employee codes are automatically generated in KS-### format"
- "Audit history is append-only — enforced by both application code and a PostgreSQL trigger"
- "All dashboard data reads live from the backend API"

---

### Part 2 — Manager (1 minute)

**Login:** `manager@demo.karyasetu` / `DemoManager!2026`

**Actions to demonstrate:**
- [ ] **Login** — Note the role-based redirect
- [ ] **Department-scoped dashboard** — Fewer profiles (Engineering dept in demo), tailored KPIs
- [ ] **Recognition Hub** — Create a peer recognition (show moderation workflow)
- [ ] **Opportunity Matcher** — View skill-based matches for team members
- [ ] **Notice restrictions** — Audit History is disabled; Employee Directory is restricted

**Key talking points:**
- "Managers see a department-scoped view of their team"
- "Audit History is admin-only — managers cannot access organization-wide audit logs"
- "Employee Directory is restricted for managers — only their own department"
- "Rule-based opportunity matching aligns skills with internal project roles"

---

### Part 3 — Employee (1 minute)

**Login:** `employee@demo.karyasetu` / `DemoEmployee!2026`

**Actions to demonstrate:**
- [ ] **Login** — Note the role-based redirect
- [ ] **Self-scoped dashboard** — Personal growth data, own profile
- [ ] **Growth Plans** — View personal goals and milestones
- [ ] **Opportunity Matcher** — See skill-based matches available to employees
- [ ] **Notice restrictions** — Employee Directory is disabled; Audit History is disabled

**Key talking points:**
- "Employees have self-scoped access — only their own profile and data"
- "Employee Directory and Audit History are admin-only for governance"
- "Growth plans are personalized for individual development"
- "Opportunity matching uses verified skill sets to suggest internal projects"

---

## 🔑 Key Demo Highlights

| Feature | Role to Show | Time |
|---------|--------------|------|
| KS- employee code generation | Admin | 20 sec |
| Role-based module access | All three | 30 sec |
| Append-only audit history | Admin | 20 sec |
| Department scoping (manager) | Manager | 20 sec |
| Self-scoped data (employee) | Employee | 20 sec |
| Growth plans with milestones | Admin/Employee | 30 sec |
| Rule-based opportunity matching | Manager/Employee | 30 sec |
| Recognition moderation | Manager | 30 sec |
| Privacy-safe aggregates | All | 20 sec |
| Navigation between 8 modules | All | 30 sec |

**Total:** ~3–5 minutes

---

## ⚠️ What to Expect

- **DEMO MODE banner** will appear at the bottom of every page — this is expected
- **Data is ephemeral** — resets when the server restarts
- **Some modules may show sample data** — this is the seeded demo workforce
- **401 errors when navigating restricted modules** — correct RBAC behavior
- **Loading states** appear while API data fetches

---

## 📸 Screenshot Prompts (for evaluator notes)

During the demo, note the following UI elements:

1. **Landing page** — KARYASETU geometric monogram, hero text, Three.js visual
2. **Dashboard KPI cards** — Midnight Navy/Deep Blue/ Electric Yellow color palette
3. **Employee table** — KS- code column, department filter, pagination
4. **Skills gap matrix** — Current vs. Target met percentages, severity coloring
5. **Goal milestone view** — Structured paths with target competencies
6. **Opportunity match cards** — Explainable fit scores (e.g., "100.0 MATCH")
7. **Recognition feed** — Approved contributions with author names
8. **Audit log table** — Append-only entries, actor, action, target, when
9. **Responsive design** — Toggle between browser widths (1920×1080, 768×1024, 375×667)

---

## 🛠 Technical Notes for Evaluators

- **No external database needed** — embedded PostgreSQL handles everything
- **All three demo accounts work immediately** — no onboarding required
- **RBAC enforcement is backend-only** — the frontend reflects server-enforced permissions
- **scrypt password hashing** — no default or shared passwords in production flow
- **98 automated tests** pass across 14 test files — demonstrates production readiness
- **TypeScript strict mode** — `tsc --noEmit` passes with no errors
- **Production build** — `vite build` completes successfully

---

## 🎓 Evaluation Checklist

- [ ] All three demo accounts log in successfully
- [ ] Administrator sees all 8 modules unrestricted
- [ ] Manager sees department-scoped view with restrictions
- [ ] Employee sees self-scoped data with restrictions
- [ ] KS- employee code format is consistent
- [ ] Growth plans support milestone-based learning
- [ ] Opportunity matching shows explainable fit scores
- [ ] Audit history is append-only and admin-only
- [ ] Color palette matches KARYASETU brand (Midnight Navy #101B35, Deep Blue #243B63, Electric Yellow #F2C94C, Soft Gold #F8E7A1, Light Neutral #E8EDF5)
- [ ] responsive design works across breakpoints
- [ ] No JavaScript errors in browser console
- [ ] All 98 automated tests pass
- [ ] Production build completes successfully

---