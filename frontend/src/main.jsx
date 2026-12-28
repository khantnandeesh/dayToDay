import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ThemeProvider } from 'next-themes';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { Toaster } from '@/components/ui/sonner';
import { AuthProvider } from '@/context/auth';
import { DialogsProvider } from '@/context/dialogs';
import './index.css';

// Older versions kept the session token here.
for (const key of ['token', 'user', 'admin_token', 'admin_user']) localStorage.removeItem(key);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <BrowserRouter>
        <AuthProvider>
          <DialogsProvider>
            <App />
          </DialogsProvider>
        </AuthProvider>
      </BrowserRouter>
      <Toaster position="bottom-right" />
    </ThemeProvider>
  </StrictMode>
);
