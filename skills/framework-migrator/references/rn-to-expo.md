# React Native (Bare) → Expo (Managed Workflow) Migration Reference

## Target Directory Structure (Best Practice)

```
my-app/
├── app/                    # Expo Router file-based routing
│   ├── _layout.tsx         # Root layout (navigation shell)
│   ├── index.tsx           # / (home screen)
│   ├── (tabs)/
│   │   ├── _layout.tsx     # Tab navigator layout
│   │   ├── index.tsx
│   │   └── profile.tsx
│   └── (auth)/
│       ├── login.tsx
│       └── register.tsx
├── components/
│   ├── ui/
│   └── features/
├── hooks/
├── lib/
├── store/
├── constants/
│   └── Colors.ts
├── assets/
│   ├── fonts/
│   └── images/
├── app.json                # Expo config
├── babel.config.js
├── tsconfig.json
└── package.json
```

## Key Transformations

### Navigation
| React Navigation (bare) | Expo Router |
|---|---|
| `NavigationContainer` | Built-in (Expo Router handles it) |
| `createStackNavigator()` | `app/` directory structure |
| `createBottomTabNavigator()` | `(tabs)/` route group |
| `navigation.navigate('Screen')` | `router.push('/path')` or `<Link href="/path">` |
| `useNavigation()` | `useRouter()` from `expo-router` |
| `useRoute()` | `useLocalSearchParams()` from `expo-router` |
| `route.params.id` | `useLocalSearchParams().id` |

### app.json (Expo Config)
```json
{
  "expo": {
    "name": "MyApp",
    "slug": "my-app",
    "version": "1.0.0",
    "scheme": "myapp",
    "web": { "bundler": "metro" },
    "plugins": ["expo-router"],
    "experiments": { "typedRoutes": true }
  }
}
```

### Package Swaps
| Remove | Add |
|---|---|
| `@react-navigation/native`, `@react-navigation/stack` | `expo-router` |
| `react-native-screens`, `react-native-safe-area-context` | Included via Expo |
| `metro.config.js` (custom) | Expo default metro config |

### Scripts in package.json
```json
{
  "scripts": {
    "start": "expo start",
    "android": "expo start --android",
    "ios": "expo start --ios",
    "web": "expo start --web",
    "build:android": "eas build --platform android",
    "build:ios": "eas build --platform ios"
  }
}
```

## Common Gotchas
- Native modules with `android/` and `ios/` folders: Expo Go won't run them — use dev builds (`expo-dev-client`)
- `react-native link` is not used in Expo managed workflow
- Custom native code must use Expo Config Plugins or switch to Expo bare workflow
- Font loading: use `expo-font` with `useFonts()` hook
- Image: replace `<Image>` from RN with `<Image>` from `expo-image` for better performance
