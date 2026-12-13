import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initSomnielLogin } from './somniel/SomnielLogin';

// Somniel Login: complete any returning OAuth sign-in / restore session.
// Additive and non-blocking; existing sign-in flows are untouched.
initSomnielLogin();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
