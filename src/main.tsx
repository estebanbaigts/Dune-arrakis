import { createRoot } from 'react-dom/client';
import '@fontsource/ibarra-real-nova/latin-500.css';
import '@fontsource/ibarra-real-nova/latin-700.css';
import '@fontsource/b612/latin-400.css';
import './styles/site.css';
import { App } from './app/App';

createRoot(document.getElementById('root')!).render(<App />);
