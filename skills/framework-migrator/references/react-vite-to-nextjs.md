# React/Vite → Next.js (App Router) Migration Reference

## Target Directory Structure (Best Practice)

```
my-app/
├── app/
│   ├── layout.tsx          # Root layout (replaces index.html + App.tsx)
│   ├── page.tsx            # Home route (replaces src/pages/index or Home.tsx)
│   ├── globals.css
│   ├── (auth)/             # Route group for auth pages
│   │   ├── login/page.tsx
│   │   └── register/page.tsx
│   ├── dashboard/
│   │   ├── layout.tsx      # Nested layout
│   │   └── page.tsx
│   └── api/                # API routes (replaces Express/fetch proxy)
│       └── [...route]/route.ts
├── components/
│   ├── ui/                 # Primitives (Button, Input, Modal...)
│   └── features/           # Feature-specific composed components
├── lib/
│   ├── utils.ts
│   └── api.ts              # API client/fetch helpers
├── hooks/                  # Custom React hooks
├── store/                  # Zustand / Redux / Jotai store files
├── types/                  # Shared TypeScript types/interfaces
├── public/                 # Static assets (was: public/ in Vite)
├── middleware.ts            # Next.js middleware (auth guards, redirects)
├── next.config.ts
├── tsconfig.json
├── tailwind.config.ts      # If Tailwind is used
├── .env.local              # Local env vars (never committed)
├── .env.example
└── package.json
```

## Key Transformations

### Routing
| React Router | Next.js App Router |
|---|---|
| `<Routes><Route path="/" element={<Home/>}/>` | `app/page.tsx` |
| `<Route path="/about" element={<About/>}/>` | `app/about/page.tsx` |
| `<Route path="/user/:id" element={<User/>}/>` | `app/user/[id]/page.tsx` |
| `useNavigate()` | `useRouter()` from `next/navigation` |
| `useParams()` | `useParams()` from `next/navigation` |
| `<Link to="/path">` | `<Link href="/path">` from `next/link` |
| `<Navigate to="/" />` | `redirect('/')` from `next/navigation` |

### Component Boundaries
- All components default to **Server Components** in Next.js App Router
- Add `"use client"` directive to components that use:
  - React hooks (`useState`, `useEffect`, `useContext`, etc.)
  - Browser APIs (`window`, `localStorage`, `document`)
  - Event handlers (`onClick`, `onChange`, etc.)
  - Third-party client libs (animation, charting, etc.)

### Entry Point
| Vite | Next.js |
|---|---|
| `index.html` + `main.tsx` | `app/layout.tsx` (root layout) |
| `<div id="root">` | Handled by Next.js runtime |
| `ReactDOM.createRoot(...).render(<App/>)` | Not needed |

### Environment Variables
| Vite | Next.js |
|---|---|
| `VITE_API_URL` | `NEXT_PUBLIC_API_URL` |
| `import.meta.env.VITE_*` | `process.env.NEXT_PUBLIC_*` (client) |
| Server-only: not available | `process.env.SECRET_KEY` (server only) |

All `VITE_` prefixed vars must be renamed to `NEXT_PUBLIC_` and all usages
(`import.meta.env.VITE_X`) rewritten to `process.env.NEXT_PUBLIC_X`.

### Image Handling
Replace `<img src="...">` with Next.js `<Image>` from `next/image` for automatic
optimization. Add `width` and `height` props or use `fill` with a positioned parent.

### Data Fetching
| Pattern | Next.js Equivalent |
|---|---|
| `useEffect` + `fetch` in component | Server Component `async` function with `fetch` |
| React Query / SWR for client data | Keep as-is with `"use client"` |
| Axios in component | `lib/api.ts` fetch wrapper, called from Server Component |

### Package Swaps
| Remove | Add |
|---|---|
| `vite`, `@vitejs/plugin-react` | `next` |
| `react-router-dom` | Built-in App Router |
| `vite-plugin-*` (most) | Next.js plugins or middleware |

### Scripts in package.json
```json
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "next lint"
  }
}
```

### next.config.ts Template
```typescript
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [], // add external image domains here
  },
  // Add any rewrites/redirects previously in vite.config
}

export default nextConfig
```

## Common Gotchas
- `localStorage` / `sessionStorage` must be in `"use client"` components or `useEffect`
- Dynamic imports: use `next/dynamic` with `{ ssr: false }` for client-only libs
- CSS Modules work the same; global CSS must be imported only in `app/layout.tsx`
- Tailwind: config is the same, but import in `globals.css` not `main.tsx`
- `process.env` vars without `NEXT_PUBLIC_` are server-side only (invisible to browser)
