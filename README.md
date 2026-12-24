# Unither UI

> A reusable Liquid Glass visual foundation for Unither applications.

**Unither UI** is a standalone, zero-business-logic React + TypeScript design system built around Liquid Glass surfaces, 6 curated Light/Dark palettes, Vazirmatn RTL typography, floating island navigation, specular highlights, micro-animations, and accessible overlays.

Use it as the shared visual foundation for web applications and Mini Apps such as **Image Compressor**, **Weather**, **Dictionary**, **OCR**, and **PDF Tools**.

---

## Architecture

```text
Unither-UI/
├── public/
│   └── assets/
│       └── unither-mark.svg    # Neutral Unither geometric mark
├── src/
│   ├── animations/             # Animation class constants & stagger helpers
│   ├── components/             # 22+ reusable Liquid Glass components
│   ├── layouts/                # AppShell, PageHeader, Section, SplitLayout
│   ├── showcase/               # Interactive 4-tab visual showcase
│   ├── styles/                 # Modular Tailwind v4 + CSS variable layers
│   │   ├── animations.css      # Compositor-only keyframes & prefers-reduced-motion
│   │   ├── controls.css        # Buttons, tabs, toggles, icon badges, accordions
│   │   ├── layout.css          # RTL base rules, scrollbars, safe-area clearances
│   │   ├── palettes.css        # All 6 curated palettes (Light & Dark)
│   │   ├── surfaces.css        # .unither-bg, .glass-panel, .liquid-island, .liquid-modal
│   │   └── unither.css         # Master stylesheet entry
│   ├── themes/                 # UnitherProvider, useUnitherTheme & DOM sync helpers
│   ├── tokens/                 # Colors, typography, spacing/radii, blurs & motion
│   ├── utils/                  # cn, Persian digit/time helpers, clipboard copy
│   ├── App.tsx                 # Showcase root wrapped in UnitherProvider
│   ├── index.ts                # Public barrel export
│   └── main.tsx                # Showcase entry point
├── .gitignore
├── index.html                  # RTL Persian entry with anti-FOUC theme script
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```

---

## Installation & Showcase

```bash
cd Unither-UI
npm install
npm run dev
```

Available scripts:

- `npm run dev` — starts the interactive showcase on port `5173`.
- `npm run typecheck` — runs strict TypeScript validation (`tsc --noEmit`).
- `npm run build` — builds the production showcase bundle into `dist/`.
- `npm run preview` — previews the built showcase bundle on port `4173`.

The showcase includes four interactive tabs:

1. **مبانی (Foundations):** Live Light/Dark toggle, 6px beveled Liquid Glass palette picker, active color & chart series swatches, glass surfaces, Vazirmatn typography scale, border radii, and motion demos.
2. **اجزا (Components):** All button variants/sizes/states, badges, icon badges, feature cards, inputs, selects, textareas, number steppers, segmented controls, toggle switches, collapsible sections, spinners, skeletons, and empty states.
3. **مودال‌ها (Overlays):** Live triggers for `Modal` (`sm`/`md`), `ConfirmDialog` (normal & destructive), `ResultDialog` (headline, body, copy button, extra action), `Toast`, `LoadingOverlay`, and palette-synced `ConfettiBurst`.
4. **چیدمان (Layouts):** Inline `BottomNavIsland` preview, `SplitLayout` example (Image Compressor), metric glass cards (Weather), and `FeatureCard` launcher grid (Image Compressor, Weather, Dictionary, OCR, PDF Tools).

---

## Integrating into a New Unither App

1. Add `Unither-UI` to your React 19 + Tailwind CSS v4 project (for example via `"@unither/ui": "file:../Unither-UI"` or by copying `src/` into your project).
2. Configure `<html lang="fa" dir="rtl" class="dark">` in your app's `index.html` (copy the anti-FOUC inline script from `Unither-UI/index.html` to prevent theme flashing).
3. Import the stylesheet once in your app entry:

```ts
import '@unither/ui/styles.css';
```

4. Wrap your app in `UnitherProvider` and `AppShell`:

```tsx
import { Grid2x2, Settings } from 'lucide-react';
import { useState } from 'react';
import {
  AppLogo,
  AppShell,
  Button,
  GlassCard,
  PageHeader,
  ThemeToggle,
  UnitherProvider,
  useUnitherTheme,
} from '@unither/ui';

function MyApp() {
  const { theme, toggleTheme } = useUnitherTheme();
  const [tab, setTab] = useState<'tools' | 'settings'>('tools');

  return (
    <AppShell
      title="نام اپلیکیشن"
      logo={<AppLogo size="sm" />}
      headerActions={<ThemeToggle theme={theme} onToggle={toggleTheme} />}
      activeNavId={tab}
      onSelectNav={setTab}
      navItems={[
        { id: 'tools', label: 'ابزارها', icon: <Grid2x2 /> },
        { id: 'settings', label: 'تنظیمات', icon: <Settings /> },
      ]}
    >
      <div className="space-y-5 animate-view-enter">
        <PageHeader title="خوش آمدید" subtitle="ساخته‌شده بر پایه Unither UI" />
        <GlassCard className="space-y-4">
          <p className="text-sm text-theme-secondary leading-7">
            محتوای اختصاصی اپلیکیشن شما بدون تغییر در پایه بصری مشترک اینجا قرار می‌گیرد.
          </p>
          <Button variant="primary">شروع عملیات</Button>
        </GlassCard>
      </div>
    </AppShell>
  );
}

export default function Root() {
  return (
    <UnitherProvider defaultTheme="dark" defaultPalette="cyan">
      <MyApp />
    </UnitherProvider>
  );
}
```

---

## Curated Palettes

All 6 palettes ship with distinct Light and Dark tokens synchronized across canvas mesh gradients, glass surfaces, islands, modals, buttons, tinted cards, chart series, and celebration bursts:

| ID | Name | Dark Canvas | Light Canvas |
| --- | --- | --- | --- |
| `cyan` | فیروزه‌ای (default) | `#070b14` | `#eef4fb` |
| `violet` | بنفش شب | `#0c0817` | `#f4f1fb` |
| `rose` | صورتی رز | `#140910` | `#fbf1f5` |
| `emerald` | سبز زمردی | `#06120e` | `#eef7f3` |
| `amber` | نارنجی کهربایی | `#140c06` | `#fcf5ec` |
| `crimson` | قرمز یاقوتی | `#15080a` | `#fbf0f1` |

---

## Included Components & Layouts

- **Layout:** `AppShell`, `HeaderIsland`, `BottomNavIsland`, `PageHeader`, `Section`, `SplitLayout`
- **Surfaces:** `GlassCard` (`panel`, `subtle`, `accent-stage`, `accent-tile`, `island`, `modal`, `tinted-0..3`), `FeatureCard`, `EmptyState`
- **Actions:** `Button` (`primary`, `ghost`, `confirm`, `soft-danger`, `solid-danger`, `icon`), `CopyButton`, `ThemeToggle`, `ThemeSwitcher`
- **Inputs & Selectors:** `GlassInput`, `GlassTextarea`, `GlassSelect`, `GlassNumberStepper`, `SegmentedControl`, `ToggleSwitch`, `CollapsibleSection`, `PalettePicker`
- **Indicators & Brand:** `Badge`, `IconBadge`, `OfflineBadge`, `AppLogo`, `Spinner`, `Skeleton`
- **Overlays & Feedback:** `Modal`, `ConfirmDialog`, `ResultDialog`, `Toast`, `LoadingOverlay`, `ConfettiBurst`

---

## Compatibility & Standards

- **Self-Hosted Persian Font:** Bundles **Vazirmatn** (weights 400–900) via `@fontsource/vazirmatn` so typography renders reliably offline with zero external CDN dependency.
- **RTL & Persian Utilities:** `direction: rtl`, `font-feature-settings: "ss01", "tnum"`, and `toPersianDigits` / `toEnglishDigits` / `formatPersianTime` helpers are included.
- **Safe Area Support:** `safe-top-offset`, `safe-bottom-offset`, `main-top-clearance`, `main-bottom-clearance`, and `app-viewport-min-h` honor `env(safe-area-inset-*)` and optional `--unither-safe-top`, `--unither-content-safe-top`, `--unither-safe-bottom`, `--unither-content-safe-bottom`, and `--unither-viewport-stable-height` CSS variables.
- **Accessibility:** Keyboard focus trapping in `Modal`, Escape-to-close support, `aria-*` semantics on switches/tabs/dialogs, 40px+ touch targets, and full `prefers-reduced-motion` support.
