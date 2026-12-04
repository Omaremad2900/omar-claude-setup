# Create React App → Vite + React Migration Reference

## Target Directory Structure (Best Practice)

```
my-app/
├── src/
│   ├── main.tsx            # Entry point (replaces index.tsx)
│   ├── App.tsx
│   ├── pages/              # Route-level components
│   ├── components/
│   │   ├── ui/
│   │   └── features/
│   ├── hooks/
│   ├── lib/
│   ├── store/
│   ├── types/
│   └── assets/             # Moved from public/ (processed by Vite)
├── public/                 # Only truly static files (favicon, robots.txt)
├── index.html              # Moved to root (not public/)
├── vite.config.ts
├── tsconfig.json
├── tsconfig.node.json
├── .env
├── .env.example
└── package.json
```

## Key Transformations

### Entry Point
```typescript
// src/main.tsx
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
```

`index.html` moves to root and references entry:
```html
<script type="module" src="/src/main.tsx"></script>
```

### Environment Variables
| CRA | Vite |
|---|---|
| `REACT_APP_API_URL` | `VITE_API_URL` |
| `process.env.REACT_APP_*` | `import.meta.env.VITE_*` |

All `process.env.REACT_APP_*` usages must be rewritten to `import.meta.env.VITE_*`.

### Absolute Imports / Path Aliases
```typescript
// vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
```

### Package Swaps
| Remove | Add |
|---|---|
| `react-scripts` | `vite`, `@vitejs/plugin-react` |
| `@types/react-scripts` | — |

### Scripts in package.json
```json
{
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "preview": "vite preview",
    "lint": "eslint src --ext ts,tsx"
  }
}
```

## Common Gotchas
- `index.html` must be in the project root, not `public/`
- SVG imports: CRA's `ReactComponent` import pattern doesn't work — use `vite-plugin-svgr`
- Jest → Vitest: CRA uses Jest; swap test setup to Vitest for consistency with Vite
- `process.env.NODE_ENV` still works in Vite but prefer `import.meta.env.MODE`
- CRA's service worker (`serviceWorker.ts`) should be removed or replaced with `vite-plugin-pwa`
