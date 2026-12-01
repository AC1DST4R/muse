import { useEffect, useState } from 'react';
import { CheckCircle2, Info, TriangleAlert, UploadCloud } from 'lucide-react';
import { useApp } from './store';
import { AuthGate } from './components/AuthGate';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { HomeView } from './components/HomeView';
import { LibraryView } from './components/LibraryView';
import { PlaylistView } from './components/PlaylistView';
import { SearchView } from './components/SearchView';
import { FavoritesView } from './components/FavoritesView';
import { PlayerBar } from './components/PlayerBar';
import { NowPlayingPanel } from './components/NowPlayingPanel';
import { ContextMenu } from './components/ContextMenu';
import { Modals } from './components/Modals';
import { cn } from './lib/utils';

function Toasts() {
  const { toasts } = useApp();
  if (!toasts.length) return null;
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={cn('toast', `toast--${toast.tone}`)}>
          {toast.tone === 'success' ? (
            <CheckCircle2 size={16} />
          ) : toast.tone === 'error' ? (
            <TriangleAlert size={16} />
          ) : (
            <Info size={16} />
          )}
          <span>{toast.message}</span>
        </div>
      ))}
    </div>
  );
}

function CurrentView() {
  const { view } = useApp();
  switch (view.kind) {
    case 'library':
      return <LibraryView />;
    case 'search':
      return <SearchView />;
    case 'favorites':
      return <FavoritesView />;
    case 'playlist':
      return <PlaylistView key={view.id} playlistId={view.id} />;
    default:
      return <HomeView />;
  }
}

export default function App() {
  const { user, ready, rightPanel, importFiles } = useApp();
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    let depth = 0;
    const onDragEnter = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      depth += 1;
      setDragging(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    };
    const onDragLeave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!event.dataTransfer?.files.length) return;
      event.preventDefault();
      depth = 0;
      setDragging(false);
      void importFiles(Array.from(event.dataTransfer.files));
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [importFiles]);

  if (!user) {
    return (
      <>
        <AuthGate />
        <Toasts />
      </>
    );
  }

  return (
    <div className={cn('shell', rightPanel && 'has-panel')}>
      <Sidebar />
      <main className="main">
        <TopBar />
        <div className="content">
          {ready ? <CurrentView /> : <div className="boot"><span className="spinner" /> Loading your library…</div>}
        </div>
      </main>
      {rightPanel ? <NowPlayingPanel /> : null}
      <PlayerBar />
      <ContextMenu />
      <Modals />
      <Toasts />
      {dragging ? (
        <div className="dropzone">
          <div className="dropzone__card">
            <UploadCloud size={34} />
            <strong>Drop your audio here</strong>
            <span>MP3, FLAC, M4A, OGG, OPUS, WAV, AIFF — tags and artwork come along.</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
