import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {shelveExpiredSession} from './utils/examDrafts';

shelveExpiredSession();

createRoot(document.getElementById('root')!).render(<App />);
