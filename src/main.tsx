import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {shelveExpiredSession} from './utils/examDrafts';
import {loadExamStore} from './utils/examStore';

shelveExpiredSession();

// Kho đề có thể nằm ở IndexedDB, phải đọc xong trước khi App lấy state ban đầu
void loadExamStore().then(() => {
  createRoot(document.getElementById('root')!).render(<App />);
});
