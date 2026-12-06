import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import App from './App';
import { AuthProvider } from './lib/auth/AuthProvider';
import './index.css';

document.documentElement.dataset.theme =
  localStorage.getItem('sf-theme') === 'dark' ? 'dark' : 'light';
const queryClient = new QueryClient();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
        <Toaster theme="dark" />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
