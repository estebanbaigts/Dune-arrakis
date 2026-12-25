import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import '@fontsource/ibarra-real-nova/latin-500.css';
import '@fontsource/ibarra-real-nova/latin-700.css';
import '@fontsource/b612/latin-400.css';
import './styles/site.css';
import './styles/film.css';
import { App } from './app/App';

// at once: a page opened again finds its place only if it already has its whole height when the browser looks for it
flushSync(() => createRoot(document.getElementById('root')!).render(<App />));
