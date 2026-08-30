# LinkedIn Profile API

Submission for the Engineer Hiring Challenge: a containerised HTTPS-ready API that accepts a LinkedIn profile URL and returns a structured JSON profile.

## Features

* `POST /v1/profiles` validates a LinkedIn `/in/` URL and returns profile data.
* Extracts name, headline, location, about, image, experience, education, skills, certifications, and languages when they are visible to the requester.
* Uses JSON-LD and page-section parsing, isolating LinkedIn-specific selectors in one provider module.
* Supports public pages and optional authenticated sessions; secrets are read only from environment variables or ignored local session state.
* Includes API-key protection, request throttling, health checks, Docker, Render Blueprint deployment, CI, input validation, and automated tests.

## Local setup

Requirements: Node.js 20+.

```powershell
npm install
npx playwright install chromium
Copy-Item .env.example .env
npm run dev
```

The service starts at `http://localhost:3000`. The `.env` file is ignored by Git. For profile fields only visible after sign-in, either set `LINKEDIN_EMAIL` and `LINKEDIN_PASSWORD` in `.env`, or create a local session without storing your email/password:

```powershell
npm run auth:linkedin
```

Sign in manually in the opened browser, complete any verification, return to the terminal, and press Enter. The session is stored at `.auth/linkedin.json`, which is ignored by Git.

## API documentation

### `POST /v1/profiles`

Request body:

```json
{
  "profileUrl": "https://www.linkedin.com/in/example/"
}
```

PowerShell example:

```powershell
$body = '{"profileUrl":"https://www.linkedin.com/in/example/"}'
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/v1/profiles" -ContentType "application/json" -Body $body
```

Example response schema:

```json
{
  "sourceUrl": "https://www.linkedin.com/in/example/",
  "retrievedAt": "2026-08-30T12:00:00.000Z",
  "access": "public",
  "name": "Example Person",
  "headline": "Software Engineer",
  "location": "Bengaluru, Karnataka, India",
  "about": "...",
  "profileImageUrl": "https://...",
  "experience": [{ "title": "Engineer", "company": "Example Inc.", "startDate": "2023", "endDate": "Present" }],
  "education": [{ "school": "Example University", "degree": "B.Tech" }],
  "skills": ["TypeScript"],
  "certifications": ["AWS Certified Developer"],
  "languages": ["English"]
}
```

`GET /health` returns `{ "status": "ok" }` and is used by the deployment platform.

Error responses use `400` for an invalid URL, `403` when LinkedIn refuses anonymous access, and `502` for an upstream retrieval failure.

Set `API_KEY` before public deployment. When configured, requests must contain the matching `x-api-key` header. The service also limits each IP address to 20 profile requests per minute (configure with `RATE_LIMIT_MAX_REQUESTS`).

## Approach

The HTTP layer delegates retrieval through a `ProfileProvider` interface. `LinkedInProvider` launches an isolated Playwright browser session, optionally uses an authenticated local session or backend environment variables, then gathers the profile's JSON-LD metadata and visible Experience, Education, Skills, Licenses & Certifications, and Languages sections. Section parsers return stable, normalized arrays even when individual fields are absent. Keeping the selectors and parsing logic in one provider makes routine LinkedIn markup updates localised.

## Test and quality checks

```powershell
npm run build
npm test
npm run lint
```

GitHub Actions runs the build and tests for pushes and pull requests.

## Public HTTPS deployment

The repository includes `Dockerfile` and `render.yaml` for Render.

1. Create a public GitHub repository and push this project.
2. In Render, select **New → Blueprint**, connect the repository, and apply `render.yaml`.
3. Set `API_KEY` and, if authenticated access is required, `LINKEDIN_EMAIL` and `LINKEDIN_PASSWORD` as Render secret environment variables.
4. Deploy. Render provides the public `https://…` URL and checks `/health`.

For local containers:

```powershell
docker build -t linkedin-profile-api .
docker run --rm -p 3000:3000 --env-file .env linkedin-profile-api
```

## Known limitations

* LinkedIn can change page markup, authentication flows, rate limits, or deny anonymous requests (HTTP 999). This service does not bypass access controls.
* Returned fields are limited to information visible to the public or to the authorised account.
* Automated access must comply with LinkedIn's applicable terms, user consent requirements, and privacy law.
