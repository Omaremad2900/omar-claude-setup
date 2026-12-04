# Vue 3 + Vite → Nuxt 3 Migration Reference

## Target Directory Structure (Best Practice)

```
my-app/
├── app.vue                 # Root component (replaces App.vue)
├── pages/                  # File-based routing (replaces router/index.ts)
│   ├── index.vue           # / route
│   ├── about.vue           # /about route
│   └── user/
│       └── [id].vue        # /user/:id route
├── components/
│   ├── ui/                 # Auto-imported primitives
│   └── features/           # Feature components
├── composables/            # Auto-imported composables (replaces src/composables)
├── stores/                 # Pinia stores (auto-imported)
├── layouts/
│   ├── default.vue         # Default layout
│   └── auth.vue            # Auth layout
├── middleware/             # Route middleware
│   └── auth.ts
├── server/
│   ├── api/                # Server API routes
│   │   └── users.get.ts
│   └── middleware/
├── plugins/                # Nuxt plugins
├── assets/                 # Processed by Vite (CSS, fonts)
├── public/                 # Static files (not processed)
├── utils/                  # Auto-imported utilities
├── types/
├── .env
├── .env.example
├── nuxt.config.ts
└── package.json
```

## Key Transformations

### Routing
| Vue Router | Nuxt File-Based Router |
|---|---|
| `router/index.ts` with `createRouter` | Delete — use `pages/` directory |
| `<RouterView />` in App.vue | `<NuxtPage />` in app.vue |
| `<RouterLink to="/path">` | `<NuxtLink to="/path">` |
| `useRouter()`, `useRoute()` | Same, auto-imported |
| Dynamic `:id` param | `[id].vue` filename |
| Nested routes | Nested `pages/` directories |

### Auto-Imports
Nuxt auto-imports everything from `components/`, `composables/`, `utils/`, and `stores/`.
Remove all manual import statements for these. Keep explicit imports for third-party packages.

### Env Variables
| Vue/Vite | Nuxt 3 |
|---|---|
| `VITE_API_URL` | `NUXT_PUBLIC_API_URL` |
| `import.meta.env.VITE_*` | `useRuntimeConfig().public.*` |
| Server-only env | `useRuntimeConfig().*` (no `public`) |

Define in `nuxt.config.ts`:
```typescript
export default defineNuxtConfig({
  runtimeConfig: {
    // Server-only
    secretKey: process.env.NUXT_SECRET_KEY,
    public: {
      // Exposed to client
      apiUrl: process.env.NUXT_PUBLIC_API_URL,
    }
  }
})
```

### Data Fetching
| Vue Pattern | Nuxt 3 Equivalent |
|---|---|
| `onMounted` + `fetch`/`axios` | `useFetch('/api/...')` or `useAsyncData` |
| Pinia action with API call | Keep Pinia, call `$fetch` inside action |
| Axios instance | `$fetch` (built-in, or `useFetch` in components) |

### Package Swaps
| Remove | Add |
|---|---|
| `vite`, `@vitejs/plugin-vue` | `nuxt` |
| `vue-router` | Built-in Nuxt router |
| `@vueuse/head` | `useHead()` built-in composable |

### Scripts in package.json
```json
{
  "scripts": {
    "dev": "nuxt dev",
    "build": "nuxt build",
    "start": "node .output/server/index.mjs",
    "generate": "nuxt generate",
    "preview": "nuxt preview"
  }
}
```

### nuxt.config.ts Template
```typescript
export default defineNuxtConfig({
  devtools: { enabled: true },
  modules: [
    '@pinia/nuxt',
    '@nuxtjs/tailwindcss', // if Tailwind used
  ],
  css: ['~/assets/css/main.css'],
  runtimeConfig: {
    public: {}
  }
})
```

## Common Gotchas
- `<script setup>` is preferred in Nuxt 3 — keep or convert Options API to Composition API
- `app.vue` replaces the root `App.vue` — must include `<NuxtPage />` or `<NuxtLayout>`
- Layouts wrap pages via `definePageMeta({ layout: 'auth' })` in the page component
- Server routes in `server/api/` follow `name.method.ts` convention (`users.get.ts`)
- Pinia stores in `stores/` are auto-imported — no need to import `defineStore`
