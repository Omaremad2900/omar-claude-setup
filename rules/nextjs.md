---
description: Next.js App Router patterns — enforced on all components, pages, and route handlers
paths:
  - "**/next.config.*"
  - "**/app/**/page.tsx"
  - "**/app/**/layout.tsx"
  - "**/app/**/route.ts"
  - "**/middleware.ts"
  - "**/pages/_app.tsx"
  - "**/pages/api/**"
---

# Next.js Rules

## Server vs Client component boundary

- Default to Server Components. Only add `'use client'` when you need:
  - Browser APIs (window, document, localStorage)
  - Event handlers (onClick, onChange, onSubmit)
  - React hooks (useState, useEffect, useContext)
  - Third-party client-only libraries
- Place `'use client'` at the leaf of the component tree — never higher than necessary.
- Never import a Server Component inside a Client Component directly. Pass as `children` prop instead.
- Never use `async/await` in Client Components for data fetching — use Server Components or React Query.

## Data fetching

- Fetch data in Server Components, not in useEffect.
- Use `fetch()` with Next.js cache options (`{ cache: 'force-cache' }` / `{ next: { revalidate: N } }`).
- For mutations, use Server Actions — not client-side API calls where avoidable.
- Never fetch in a layout unless the data is truly needed by every child route.

## Images and links

- Always use `next/image` (`<Image>`) over raw `<img>`. Set explicit `width` and `height` or use `fill`.
- Always use `next/link` (`<Link>`) for internal navigation — never `<a href>` for same-origin routes.
- Add `priority` prop to the largest above-the-fold image (LCP element).

## Route handlers (app/api/\*\*/route.ts)

- Every protected route handler must verify auth in the first 5 lines — no exceptions.
- Check auth before doing ANY database read or write.
- Return typed responses: always use `NextResponse.json()` with explicit status codes.
- Never expose raw error messages or stack traces: return a generic message to the client, log the detail server-side via ctx.logger.
- Validate request body with Zod before accessing any field — never trust `req.json()` shape.

## Metadata and SEO

- Every `page.tsx` must export a `metadata` object or `generateMetadata` function.
- Minimum required: `title` and `description`. Add `openGraph` for public-facing pages.
- Dynamic routes must use `generateMetadata` — never hardcode titles in dynamic pages.

## Error and loading states

- Every route segment that fetches data must have a co-located `error.tsx` and `loading.tsx`.
- `error.tsx` must be a Client Component (`'use client'`) — Next.js requires this.
- `loading.tsx` should use skeleton components, not spinners alone.

## Forbidden patterns

- No `dangerouslySetInnerHTML` without explicit DOMPurify sanitization — treat as a security block.
- No `eval()` or `new Function()` anywhere.
- No direct `process.env` access in components — read env vars in a central `lib/config.ts` and import from there.
- No `export const dynamic = 'force-dynamic'` without a comment explaining why static generation is impossible.
- No `useEffect` with an empty dependency array just to run code on mount — use Server Components or Server Actions instead.
