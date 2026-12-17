# Apexaora Contracting

Apexaora Contracting – Building a Better Tomorrow. A building contractor in the UAE.

This repository holds the company's two apps. Each folder is a separate app with its own `package.json`, lockfile and tools:

| Folder                 | App                                                                                                                   | Stack       |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------- |
| [`erp/`](erp/)         | The ERP: the dashboard staff sign in to, from the first enquiry to handover and maintenance. [README](erp/README.md)  | React, Vite |
| [`website/`](website/) | The public website: services, projects, cost estimator, client portal preview, enquiries. [README](website/README.md) | Next.js     |

## Run them

Install and run each app from its own folder, starting from the repository's root.

The ERP (Node.js 24 or later), on http://localhost:5173:

```bash
cd erp
npm install
npm run dev
```

The website (Node.js 20.9 or later), on http://localhost:3000:

```bash
cd website
npm install
npm run dev
```

## Checks

CI (`.github/workflows/ci.yml`) runs three jobs: `checks` and `e2e` for the ERP, in `erp/`, and `website` for the website, in `website/`.

## Hosting

Each app is a separate project on the host. On Vercel, import this repository twice and set each project's **Root Directory**:

| Project | Root Directory | Settings                                                           |
| ------- | -------------- | ------------------------------------------------------------------ |
| ERP     | `erp`          | `erp/vercel.json`                                                  |
| Website | `website`      | the variables in [`website/README.md`](website/README.md#settings) |
