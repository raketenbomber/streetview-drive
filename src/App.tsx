import { AppShell } from './app/AppShell';
import { PlatformProvider } from './app/PlatformProvider';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { NoticeProvider } from './components/Notices/NoticeProvider';

export default function App() {
  return (
    <ErrorBoundary>
      <NoticeProvider>
        <PlatformProvider>
          <AppShell />
        </PlatformProvider>
      </NoticeProvider>
    </ErrorBoundary>
  );
}
