---
description: Expo / React Native patterns — enforced on all mobile screens, components, and navigation
paths:
  - "**/app.json"
  - "**/app.config.ts"
  - "**/app.config.js"
  - "**/eas.json"
  - "**/metro.config.js"
  - "**/app/(tabs)/**"
  - "**/*.native.tsx"
  - "**/*.ios.tsx"
  - "**/*.android.tsx"
---

# Expo / React Native Rules

## Project setup

- Use **Expo SDK 52+** with **Expo Router v4** — never bare React Native unless explicitly required.
- TypeScript strict mode on. No `any`. No `@ts-ignore` without a comment explaining why.
- Use **NativeWind v4** for styling — never StyleSheet.create() unless NativeWind can't cover it.
- All env vars must go through `expo-constants` / `app.config.ts` — never `process.env` directly in components.

## Navigation (Expo Router)

- Use file-based routing under `app/` — never a manual `NavigationContainer`.
- Named routes only via `router.push('/path')` or `<Link href="/path">` — never pass raw strings without type checking.
- Tab layouts: `app/(tabs)/_layout.tsx`. Stack layouts: `app/(stack)/_layout.tsx`.
- Modal screens: use the `modal` presentation option in layout — don't create custom modal components for navigation.
- Always define `<Stack.Screen options={{ title: '...' }}>` for every screen — no untitled screens.

## Components

- Always use `<View>`, `<Text>`, `<Pressable>` from React Native — never `<div>`, `<p>`, `<button>` (web only).
- For lists: always use `<FlatList>` or `<FlashList>` — never `<ScrollView>` + `.map()` on large datasets.
- Images: always use `<Image>` from `expo-image` — not `react-native`'s Image — for caching and performance.
- Text: all user-visible text must be inside a `<Text>` component — strings outside Text crash on iOS.
- Pressable hitslop: add `hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}` on all small touch targets.

## Styling (NativeWind v4)

- Use Tailwind class names directly: `className="flex-1 bg-white p-4"`.
- For conditional styles: use template literals or `clsx()` — not nested style objects.
- Safe area: always wrap root layout with `<SafeAreaProvider>` and use `useSafeAreaInsets()` or `<SafeAreaView>`.
- Keyboard: wrap forms in `<KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>`.

## Data fetching

- Use the same API client pattern as the web app (Axios instance from `packages/shared` or `lib/api.ts`).
- Auth token storage: use `expo-secure-store` — never `AsyncStorage` for sensitive data.
- Use React Query (`@tanstack/react-query`) for server state — not raw `useEffect` + `fetch`.
- Offline support: set `staleTime` and `gcTime` on queries; use `NetInfo` to detect connectivity.

## Auth

- Store JWT in `expo-secure-store` — not in memory (lost on app background) and not in AsyncStorage (not encrypted).
- Implement token refresh in the Axios interceptor — don't let screens handle 401s individually.
- Use `useAuth()` hook for auth state — never read from storage directly in components.
- Protect screens at the layout level with a redirect in `_layout.tsx` — not per-screen checks.

## Push Notifications

- Use `expo-notifications` for both iOS and Android — never use FCM/APNs SDKs directly in Expo managed workflow.
- Request permissions with `Notifications.requestPermissionsAsync()` — always check the result before registering.
- Push token must be sent to your backend for storage — do this in `useAuth` after login, not on every mount.
- Handle notification received while app is in foreground AND background AND killed — all three states differ.

## Performance

- Use `React.memo()` on list item components — `FlatList` re-renders every item otherwise.
- Use `useCallback()` on functions passed as props to memoized children.
- Heavy computations (image processing, crypto): offload to `expo-task-manager` or a background fetch — never block the JS thread.
- Avoid anonymous functions in JSX (`onPress={() => ...}`) inside lists — extract to named handlers.

## EAS Build & OTA

- `eas.json` must have three profiles: `development`, `preview`, `production`.
- OTA updates (`eas update`): never push breaking native changes via OTA — only JS/asset changes.
- `app.json`: `bundleIdentifier` (iOS) and `package` (Android) must be set and must match App Store/Play Store.
- Always set `runtimeVersion` policy to `"appVersion"` to prevent OTA mismatches.

## Forbidden patterns

- No `useEffect` with empty deps just to fetch data on mount — use React Query.
- No `ScrollView` wrapping a `FlatList` — nested scroll views cause performance and gesture conflicts.
- No `expo-font` manual loading — use `useFonts()` hook with Splash Screen kept visible until loaded.
- No platform-specific code inline without `Platform.OS` check — it will crash on the other platform.
- No `require()` for dynamic image paths — Expo bundler requires static `require()` calls.
- No `console.log` with sensitive data (tokens, passwords) — React Native logs are visible in Metro and device logs.
