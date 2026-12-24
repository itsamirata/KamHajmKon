import { UnitherProvider } from './themes/index.ts';
import { CompressorApp } from './features/compressor/CompressorApp.tsx';

export default function App() {
  return (
    <UnitherProvider defaultTheme="dark" defaultPalette="cyan">
      <CompressorApp />
    </UnitherProvider>
  );
}
